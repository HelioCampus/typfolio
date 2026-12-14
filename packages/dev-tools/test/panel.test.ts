import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import { configure, fireEvent, waitFor, within } from '@testing-library/dom';
import { createCompiler, defineTemplate, TypstPdfError } from '@typfolio/core';
import type { PdfCompiler, PdfOptions } from '@typfolio/core';
import type { StructurePanelPdfJs, StructurePanelValidator } from '../dist/panel.js';
import type { PdfValidationReport } from '../dist/validate.js';

const root = new URL('../../../', import.meta.url);
const file = (path: string) => readFile(new URL(path, root));

// The panel is the bundle a page gets, React and all, run in jsdom. React and Ark read the DOM globals, so they are
// set before the bundle is imported. CustomEvent is jsdom's in place of Node's: jsdom dispatches only its own events.
// Ark waits for animation frames, which jsdom has only when it pretends to draw.
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'https://typfolio.test/', pretendToBeVisual: true });
const { window } = dom;
Object.assign(globalThis, {
  window, document: window.document, MutationObserver: window.MutationObserver, getComputedStyle: window.getComputedStyle.bind(window),
  requestAnimationFrame: window.requestAnimationFrame.bind(window), cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
  Node: window.Node, Element: window.Element, HTMLElement: window.HTMLElement, HTMLFormElement: window.HTMLFormElement, DocumentFragment: window.DocumentFragment, CustomEvent: window.CustomEvent,
});
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: window.navigator });
// jsdom does not scroll: Ark's select scrolls its list to the option the keys move to, and back to the top as it closes.
window.Element.prototype.scrollIntoView = () => {};
window.Element.prototype.scrollTo = () => {};
// Nor the observers Ark's list watches its button with, to stay beside it; jsdom lays nothing out, so they do nothing.
class Unobserved { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } }
Object.assign(globalThis, { ResizeObserver: Unobserved, IntersectionObserver: Unobserved });
const { mountStructureDevtools, mountStructurePanel } = await import('../dist/panel.js');
const pdfjs: StructurePanelPdfJs = await import('pdfjs-dist/legacy/build/pdf.mjs');
configure({ asyncUtilTimeout: 5000 });

let compiler!: PdfCompiler;
before(async () => {
  const wasm = await file('packages/typst-wasm/generated/compiler_bg.wasm');
  const fonts = await Promise.all(['Regular', 'Bold'].map(style => file(`fixtures/fonts/LibertinusSerif-${style}.otf`)));
  compiler = await createCompiler({ wasm, fonts });
});
after(() => compiler?.dispose());

const levels = '#set text(font: "Libertinus Serif", lang: "en")\n#set document(title: "Levels")\n';
const compileSource = async (source: string, pdf: PdfOptions = {}) => (await compiler.compile(defineTemplate({ files: { 'main.typ': levels + source } })(), { pdf })).bytes;
const headerless = () => compileSource('= Results\n#table(columns: 2, [Ada], [90], [Grace], [85])');
const withHeader = () => compileSource('= Results\n#table(columns: 2, table.header([Name], [Score]), [Ada], [90], [Grace], [85])');

/** An element to mount into, and queries over what the panel shows inside its shadow root. */
function target() {
  const element = document.createElement('div');
  document.body.append(element);
  const shadow = () => element.querySelector('[data-typfolio-panel]')?.shadowRoot ?? undefined;
  const view = () => within(shadow()!.lastElementChild as HTMLElement);
  return { element, shadow, view };
}

type View = () => ReturnType<typeof within>;

/** Opens a select's list, as the keyboard does, focus first, and gives queries over it. */
async function openList(view: View, picker: HTMLElement) {
  picker.focus();
  fireEvent.keyDown(picker, { key: 'Enter' });
  return within(await view().findByRole('listbox'));
}

/** What a screen reader calls each option of an open list, in order: the text its `aria-labelledby` names, or its own. */
const optionNames = (list: ReturnType<typeof within>) => list.getAllByRole('option').map((option: HTMLElement) => {
  const label = option.getAttribute('aria-labelledby');
  return label ? (option.getRootNode() as ShadowRoot).getElementById(label)?.textContent : option.textContent;
});

/** The option an open list's keys are on: the one the list, which has the focus, points at. */
function highlighted(view: View) {
  const list = view().getByRole('listbox');
  return (list.getRootNode() as ShadowRoot).getElementById(list.getAttribute('aria-activedescendant') ?? '')?.textContent;
}

/** Picks an option of a select, and waits for its list to close. */
async function choose(view: View, picker: HTMLElement, name: string) {
  fireEvent.click((await openList(view, picker)).getByRole('option', { name }));
  await waitFor(() => assert.ok(view().queryByRole('listbox') === null, 'the list closes'));
}

/** pdf.js, counting the documents opened and freed. */
function counted() {
  const counts = { opened: 0, destroyed: 0 };
  const wrapped: StructurePanelPdfJs = {
    getDocument(source) {
      const task = pdfjs.getDocument(source);
      counts.opened += 1;
      return { promise: task.promise, destroy: () => { counts.destroyed += 1; return task.destroy(); } };
    },
  };
  return { counts, pdfjs: wrapped };
}

test('the panel shows the tags and their problems, and a problem opens the tag it is about', async () => {
  const { element, view } = target();
  const panel = mountStructurePanel(element, { pdfjs, bytes: await headerless() });
  try {
    await view().findByText('1 problem a screen reader user would hit');
    assert.ok(view().getByText('1 page · 1 heading · 1 table · 0 figures'));
    const problem = view().getByRole('button', { name: /^Page 1: The table starting "Ada 90 Grace 85" has no header cells/ });
    // The table starts closed, marked; its cells are not listed until it is opened.
    const tableRow = view().getByRole('button', { name: /^Table.*No header cells$/ });
    assert.ok(view().queryByText('Grace') === null);
    // Nothing is selected, so no tag says more about itself.
    assert.equal(view().queryByRole('complementary', { name: 'Selected tag' }), null);

    fireEvent.click(problem);
    await waitFor(() => assert.equal(tableRow.closest('.tf-row')?.getAttribute('data-selected'), 'true'));
    // The selected tag says the rest about itself under its row, in the list.
    const details = within(view().getByRole('complementary', { name: 'Selected tag' }));
    assert.equal(view().getByRole('complementary', { name: 'Selected tag' }).previousElementSibling, tableRow.closest('.tf-row'));
    assert.ok(details.getByText('Document › Table'));
    assert.ok(details.getByText('None: no TH cells'));
    assert.ok(details.getByText('2 TR'));
    assert.ok(details.getByText(/has no header cells \(TH\), so a screen reader cannot name its columns\.$/));

    fireEvent.click(view().getByRole('button', { name: 'Expand Table' }));
    await view().findByText('Grace');
    assert.ok(view().getByRole('button', { name: 'Collapse Table' }));
  } finally {
    panel.unmount();
  }
});

test('the filter shows what it finds and the tags it is in; a PDF without problems says what that does not cover', async () => {
  const { element, view } = target();
  const panel = mountStructurePanel(element, { pdfjs, bytes: await withHeader(), theme: 'dark' });
  try {
    await view().findByText(/^No problems found in the headings, figure alt text or table headers\./);
    assert.ok(view().getByText('Columns: Name, Score'));
    assert.equal(element.querySelector('[data-typfolio-panel]')?.shadowRoot?.querySelector('.tf')?.getAttribute('data-theme'), 'dark');

    const filter = view().getByRole('searchbox', { name: 'Filter the tags by role or text' });
    fireEvent.input(filter, { target: { value: 'grace' } });
    // Found by its text: the cell, opened up to it; not the row or the table, whose text holds the cell's.
    const cell = await view().findByText('Grace');
    assert.equal(cell.closest('.tf-row')?.getAttribute('data-found'), 'true');
    assert.ok(view().queryByText('Results') === null, 'the heading has no match in it, so it is not shown');
    assert.ok(view().getByRole('button', { name: 'Collapse Table' }), 'the table is opened to show the cell');

    fireEvent.input(filter, { target: { value: 'th' } });
    // Found by role: both header cells.
    await waitFor(() => assert.equal(view().getAllByText(/^(Name|Score)$/).length, 2));

    fireEvent.input(filter, { target: { value: 'nowhere' } });
    await view().findByText('No tag matches “nowhere”.');
  } finally {
    panel.unmount();
  }
});

test('a table over a page break is one table: the rest of it says so, and the rows drawn on the other page take one line', async () => {
  const rows = Array.from({ length: 60 }, (_, index) => `[Student ${index + 1}], [${index}]`).join(', ');
  const { element, view } = target();
  const panel = mountStructurePanel(element, { pdfjs, bytes: await compileSource(`= Results\n#table(columns: 2, table.header([Name], [Score]), ${rows})`) });
  try {
    await view().findByText(/^No problems found/);
    assert.ok(view().getByText('2 pages · 1 heading · 1 table · 0 figures'));
    assert.ok(view().getByText('Continued from page 1'));
    for (const button of view().getAllByRole('button', { name: 'Expand Table' })) fireEvent.click(button);
    // pdf.js lists all of a table's rows on each page it is on: those drawn on the other page are one line.
    const folded = await view().findAllByText(/^× \d+ with no text on this page$/);
    assert.equal(folded.length, 2);
    assert.ok(view().getByText('Student 60'));
    fireEvent.click(view().getByRole('button', { name: /^Table\s*Continued from page 1$/ }));
    await within(await view().findByRole('complementary', { name: 'Selected tag' })).findByText('The table at the end of page 1');
  } finally {
    panel.unmount();
  }
});

test('a new PDF is read in place of the last, the bytes are left as they are, and no PDF says so', async () => {
  const { element, view } = target();
  const good = await withHeader();
  const copy = good.slice();
  const panel = mountStructurePanel(element, { pdfjs });
  try {
    await view().findByText('No PDF yet: the tags show once there is one.');
    panel.update({ bytes: good });
    await view().findByText(/^No problems found/);
    assert.deepEqual(good, copy);
    assert.ok(good.byteLength > 0, 'the buffer must not be detached');

    panel.update({ bytes: await headerless() });
    await view().findByText('1 problem a screen reader user would hit');
    panel.update({ bytes: undefined });
    await view().findByText('No PDF yet: the tags show once there is one.');
  } finally {
    panel.unmount();
  }
});

test('an untagged PDF says so, and bytes that are not a PDF say why they could not be read', async () => {
  const { element, view } = target();
  const panel = mountStructurePanel(element, { pdfjs, bytes: await compileSource('#lorem(20)', { tags: false }) });
  try {
    await view().findByText('The PDF is not tagged, so a screen reader gets its text with no headings, tables or figures.');
    assert.ok(view().queryByRole('searchbox') === null);
    assert.ok(view().queryByRole('region', { name: 'Tags in reading order' }) === null);

    panel.update({ bytes: new TextEncoder().encode('hello') });
    const alert = await view().findByRole('alert');
    assert.match(alert.textContent ?? '', /^The tags could not be read: ./);
  } finally {
    panel.unmount();
  }
});

test('a PDF replaced while it is read is dropped; the one on show stays open for the page view, and all are freed', async () => {
  const { counts, pdfjs: tracked } = counted();
  const { element, shadow, view } = target();
  const first = await headerless();
  const second = await withHeader();
  const panel = mountStructurePanel(element, { pdfjs: tracked, bytes: first });
  await waitFor(() => assert.equal(counts.opened, 1));
  panel.update({ bytes: second });
  await view().findByText(/^No problems found/);
  // The first PDF's problem never shows, even once its read would have finished.
  await new Promise(resolve => setTimeout(resolve, 200));
  assert.ok(view().queryByText(/problem a screen reader user would hit/) === null);
  assert.equal(counts.opened, 2);
  // The first is freed; the one on show stays open until the panel goes.
  await waitFor(() => assert.equal(counts.destroyed, 1));

  panel.unmount();
  assert.equal(counts.destroyed, 2);
  assert.equal(shadow(), undefined, 'unmount removes the panel');
  assert.equal(element.childElementCount, 0);
  panel.update({ bytes: first });
  panel.unmount();
  assert.equal(element.childElementCount, 0, 'update and unmount after unmount do nothing');
  assert.equal(counts.opened, 2);
});

test('the devtools button shows the number of problems and opens the panel along the bottom of the page', async () => {
  const devtools = mountStructureDevtools({ pdfjs, bytes: await headerless(), buttonPosition: 'top-left' });
  const host = document.body.lastElementChild!;
  const shadow = host.shadowRoot!;
  const view = within(shadow.lastElementChild as HTMLElement);
  try {
    const button = await view.findByRole('button', { name: 'Open the PDF tags panel: 1 problem' });
    assert.equal(button.getAttribute('data-position'), 'top-left');
    assert.equal(button.textContent, 'PDF tags 1');
    assert.ok(view.queryByRole('region', { name: 'PDF tags panel' }) === null, 'the panel starts closed');

    fireEvent.click(button);
    const dock = await view.findByRole('region', { name: 'PDF tags panel' });
    assert.equal(dock.getAttribute('data-side'), 'bottom', 'the panel opens along the bottom by default');
    assert.ok(shadow.activeElement === dock, 'focus moves into the panel');
    assert.ok(within(dock).getByText('1 problem a screen reader user would hit'));
    assert.ok(view.queryByRole('button', { name: /^Open the PDF tags panel/ }) === null);

    fireEvent.click(within(dock).getByRole('button', { name: 'Close the PDF tags panel' }));
    await waitFor(() => assert.ok(view.queryByRole('region', { name: 'PDF tags panel' }) === null));
    assert.ok(shadow.activeElement === button, 'focus goes back to the button');

    fireEvent.click(button);
    await view.findByRole('region', { name: 'PDF tags panel' });
    // Escape in a filter with text clears it; Escape elsewhere closes the panel.
    const filter = view.getByRole('searchbox');
    fireEvent.input(filter, { target: { value: 'x' } });
    fireEvent.keyDown(filter, { key: 'Escape' });
    assert.ok(view.getByRole('region', { name: 'PDF tags panel' }));
    fireEvent.keyDown(view.getByRole('button', { name: 'Close the PDF tags panel' }), { key: 'Escape' });
    await waitFor(() => assert.ok(view.queryByRole('region', { name: 'PDF tags panel' }) === null));

    devtools.update({ bytes: await withHeader() });
    await view.findByRole('button', { name: 'Open the PDF tags panel: no problems found' });
  } finally {
    devtools.unmount();
  }
  assert.equal(host.isConnected, false);

  const open = mountStructureDevtools({ pdfjs, initialIsOpen: true });
  try {
    const shown = within(document.body.lastElementChild!.shadowRoot!.lastElementChild as HTMLElement);
    await shown.findByText('No PDF yet: the tags show once there is one.');
    assert.ok(shown.getByRole('region', { name: 'PDF tags panel' }));
  } finally {
    open.unmount();
  }
});

test('the devtools panel docks to the side it is given, its toolbar moves it, and it resizes along that side', async () => {
  const devtools = mountStructureDevtools({ pdfjs, position: 'right', initialIsOpen: true });
  const view = within(document.body.lastElementChild!.shadowRoot!.lastElementChild as HTMLElement);
  const side = (name: string) => view.getByRole('button', { name: `Dock to the ${name}` });
  try {
    const dock = await view.findByRole('region', { name: 'PDF tags panel' });
    assert.equal(dock.getAttribute('data-side'), 'right');
    assert.equal(side('right').getAttribute('aria-pressed'), 'true');
    assert.equal(side('bottom').getAttribute('aria-pressed'), 'false');

    // Along the right edge, the panel is sized by its width, and the arrow key that moves its edge left widens it.
    const separator = view.getByRole('separator', { name: 'Resize the panel' });
    assert.equal(separator.getAttribute('aria-orientation'), 'vertical');
    fireEvent.keyDown(separator, { key: 'ArrowLeft' });
    await waitFor(() => assert.equal(dock.style.width, '280px', 'the smallest width it takes'));
    fireEvent.keyDown(separator, { key: 'ArrowLeft' });
    await waitFor(() => assert.equal(dock.style.width, '320px'));
    fireEvent.keyDown(separator, { key: 'ArrowRight' });
    await waitFor(() => assert.equal(dock.style.width, '280px'));

    fireEvent.click(side('top'));
    await waitFor(() => assert.equal(dock.getAttribute('data-side'), 'top'));
    assert.equal(side('top').getAttribute('aria-pressed'), 'true');
    assert.equal(separator.getAttribute('aria-orientation'), 'horizontal');
    assert.equal(dock.style.width, '', 'a height-sized side does not take the width');
    fireEvent.keyDown(separator, { key: 'ArrowDown' });
    await waitFor(() => assert.equal(dock.style.height, '140px'));

    // update moves it too; each axis keeps the size it had.
    devtools.update({ position: 'left' });
    await waitFor(() => assert.equal(dock.getAttribute('data-side'), 'left'));
    assert.equal(dock.style.width, '280px');

    // Over the whole page: no size of its own and nothing to resize; the same button, or a side, brings it back.
    const fill = view.getByRole('button', { name: 'Fill the page' });
    fireEvent.click(fill);
    await waitFor(() => assert.equal(dock.getAttribute('data-full'), 'true'));
    assert.equal(fill.getAttribute('aria-pressed'), 'true');
    assert.equal(side('left').getAttribute('aria-pressed'), 'false');
    assert.equal(dock.style.width, '');
    assert.ok(view.queryByRole('separator', { name: 'Resize the panel' }) === null);
    fireEvent.click(fill);
    await waitFor(() => assert.equal(dock.getAttribute('data-full'), 'false'));
    assert.equal(dock.getAttribute('data-side'), 'left');
    assert.equal(dock.style.width, '280px', 'the size it had');
    fireEvent.click(fill);
    await waitFor(() => assert.equal(dock.getAttribute('data-full'), 'true'));
    fireEvent.click(side('bottom'));
    await waitFor(() => assert.equal(dock.getAttribute('data-full'), 'false'));
    assert.equal(dock.getAttribute('data-side'), 'bottom');
  } finally {
    devtools.unmount();
  }
});

test('options the panel cannot use throw INVALID_REQUEST, and a failed update keeps the options before it', async () => {
  const invalid = (pattern: RegExp) => (error: unknown) => error instanceof TypstPdfError && error.code === 'INVALID_REQUEST' && pattern.test(error.message);
  const { element, view } = target();
  // @ts-expect-error: the element is required
  assert.throws(() => mountStructurePanel(null, { pdfjs }), invalid(/^mountStructurePanel: element must be the DOM element/));
  // @ts-expect-error: pdfjs is required
  assert.throws(() => mountStructurePanel(element, {}), invalid(/pdfjs must be pdf\.js/));
  // @ts-expect-error: bytes are a Uint8Array
  assert.throws(() => mountStructurePanel(element, { pdfjs, bytes: 'pdf' }), invalid(/bytes must be the PDF as a Uint8Array/));
  // @ts-expect-error: not a theme
  assert.throws(() => mountStructurePanel(element, { pdfjs, theme: 'blue' }), invalid(/theme must be/));
  // @ts-expect-error: not a side
  assert.throws(() => mountStructureDevtools({ pdfjs, position: 'middle' }), invalid(/^mountStructureDevtools: position must be 'bottom', 'top', 'left' or 'right'$/));
  // @ts-expect-error: not a corner
  assert.throws(() => mountStructureDevtools({ pdfjs, buttonPosition: 'bottom' }), invalid(/^mountStructureDevtools: buttonPosition must be/));
  assert.equal(element.childElementCount, 0, 'nothing is added for options it cannot use');

  const panel = mountStructurePanel(element, { pdfjs, bytes: await headerless() });
  try {
    // @ts-expect-error: bytes are a Uint8Array
    assert.throws(() => panel.update({ bytes: [1, 2, 3] }), invalid(/bytes must be/));
    await view().findByText('1 problem a screen reader user would hit');
  } finally {
    panel.unmount();
  }
});

test('the bundle carries React and imports only @typfolio/core; the other entries never reach it', async () => {
  const bundle = await readFile(new URL('../dist/panel.js', import.meta.url), 'utf8');
  const imports = [...bundle.matchAll(/(?:^|[;}\s])import\s*(?:[\w*{}\s,$]+from\s*)?["'`]([^"'`]+)["'`]/g)].map(match => match[1]);
  assert.deepEqual([...new Set(imports)], ['@typfolio/core']);
  assert.equal(/\bimport\(/.test(bundle), false, 'the bundle loads nothing later');
  assert.equal(/process\.env/.test(bundle), false, 'React is bundled in its production build');
  for (const name of ['react.production.js', 'react-dom.production.js', 'react-dom-client.production.js', 'scheduler.production.js']) {
    assert.ok(bundle.includes(`@license React\n* ${name}`), `the bundle keeps the licence comment of ${name}`);
  }
  await assert.rejects(readFile(new URL('../dist/panel/view.js', import.meta.url)), { code: 'ENOENT' }, 'the unbundled modules are not in dist');
  for (const entry of ['index.js', 'pdf.js', 'structure.js']) {
    const source = await readFile(new URL(`../dist/${entry}`, import.meta.url), 'utf8');
    assert.equal(/(?:from\s*|import\(\s*)['"][^'"]*(?:panel|react)/.test(source), false, `${entry} must not import the panel or React`);
  }
});

test('a table shows its summary, a header cell its scope, and a cell the headers that label it', async () => {
  const { element, view } = target();
  const bytes = await compileSource(`= Results
#pdf.table-summary(summary: "Scores by student and term", table(columns: 3,
  table.header[Student][Autumn][Spring],
  pdf.header-cell(scope: "row")[Ada], [90], [85],
  pdf.header-cell(scope: "row")[Grace], [70], [65]))`, { standards: ['ua-1'] });
  const panel = mountStructurePanel(element, { pdfjs, bytes });
  try {
    // Row headers are not columns.
    const table = await view().findByRole('button', { name: /^Table.*Columns: Student, Autumn, Spring · Summary: Scores by student and term$/ });
    const details = () => within(view().getByRole('complementary', { name: 'Selected tag' }));
    fireEvent.click(table);
    await waitFor(() => assert.ok(details().getByText('Scores by student and term')));

    fireEvent.click(view().getByRole('button', { name: 'Expand Table' }));
    fireEvent.click(await view().findByRole('button', { name: /^TH.*scope Row.*Grace$/ }));
    await waitFor(() => assert.ok(details().getByText('Row: labels the cells of its row')));
    assert.ok(details().getByText('Student'), 'the row header is itself under the column header');
    assert.equal(view().getAllByRole('button', { name: /^TH.*scope Column/ }).length, 3);

    fireEvent.click(view().getByRole('button', { name: /^TD.*65$/ }));
    await waitFor(() => assert.ok(details().getByText('Spring, Grace')));
  } finally {
    panel.unmount();
  }
});

test('the Readers tab is off until pressed and off again on a second press, says what the view is, and the view links to the article', async () => {
  const { element, view } = target();
  const bytes = await compileSource('= Results\n#table(columns: 2, table.header[Name][Score], [Ada], [90])', { standards: ['ua-1'] });
  const panel = mountStructurePanel(element, { pdfjs, bytes });
  try {
    const tab = await view().findByRole('button', { name: 'Readers' });
    const region = () => view().queryByRole('region', { name: 'Readers' });
    assert.equal(tab.getAttribute('aria-pressed'), 'false');
    assert.ok(region() === null);

    // The question mark's hint is the tab's description, shown or not. It shows on the question mark and Escape puts it away.
    const hint = view().getByRole('tooltip', { hidden: true });
    assert.equal(tab.getAttribute('aria-describedby'), hint.id);
    assert.equal(hint.textContent, 'How Firefox’s and Chrome’s PDF viewers present each page to a screen reader.');
    assert.ok(view().queryByRole('tooltip') === null);
    fireEvent.pointerOver(within(tab).getByText('?'));
    assert.ok(await view().findByRole('tooltip') === hint);
    assert.equal(fireEvent.keyDown(tab, { key: 'Escape' }), false, 'the Escape that puts the hint away goes no further');
    await waitFor(() => assert.ok(view().queryByRole('tooltip') === null));
    // Leaving the tab puts it away too, and so does the press.
    fireEvent.pointerOver(within(tab).getByText('?'));
    assert.ok(await view().findByRole('tooltip') === hint);
    fireEvent.pointerOut(tab);
    await waitFor(() => assert.ok(view().queryByRole('tooltip') === null));
    fireEvent.pointerOver(within(tab).getByText('?'));
    assert.ok(await view().findByRole('tooltip') === hint);

    fireEvent.click(tab);
    await waitFor(() => assert.equal(tab.getAttribute('aria-pressed'), 'true'));
    assert.ok(view().queryByRole('tooltip') === null);
    // The explanation heads the view, and ends in a link to the article, which opens apart from the page.
    const lead = region()!.firstElementChild as HTMLElement;
    // Why it matters, what the view is, that there are gaps, then the article.
    assert.match(lead.textContent!, /^Valid tags can still be read wrong: .+ Below is what Firefox’s viewer and Chrome’s tagged mode .+ Expect gaps: .+ Read why: PDF accessibility is missing the part HTML settled years ago\.$/);
    const article = within(lead).getByRole('link', { name: 'PDF accessibility is missing the part HTML settled years ago' });
    assert.equal(article.getAttribute('href'), 'https://kerematam.com/posts/between-pdf-tags-and-speech/');
    assert.equal(article.getAttribute('target'), '_blank');
    assert.equal(article.getAttribute('rel'), 'noopener noreferrer');
    // The tags stay beside it, and nothing offers to hide them.
    assert.ok(view().getAllByText('Results').length > 0);
    assert.deepEqual(view().getAllByRole('button', { pressed: true }).map((button: HTMLElement) => button.textContent), ['Readers?', 'Page']);

    fireEvent.click(tab);
    await waitFor(() => assert.equal(tab.getAttribute('aria-pressed'), 'false'));
    assert.ok(region() === null);
  } finally {
    panel.unmount();
    element.remove();
  }
});

test('the Readers view shows a table as Firefox\'s viewer presents it: each cell\'s role and the headers the viewer attaches', async () => {
  const { element, view } = target();
  const bytes = await compileSource(`= Results
#pdf.table-summary(summary: "Scores by student and term", table(columns: 3,
  table.header[Student][Autumn][Spring],
  pdf.header-cell(scope: "row")[Ada], [90], [85],
  pdf.header-cell(scope: "row")[Grace], [70], [65]))`, { standards: ['ua-1'] });
  const panel = mountStructurePanel(element, { pdfjs, bytes });
  try {
    // Off until asked for.
    const toggle = await view().findByRole('button', { name: 'Readers' });
    assert.equal(toggle.getAttribute('aria-pressed'), 'false');
    assert.equal(view().queryByRole('region', { name: /as Firefox.s viewer presents it/ }), null);
    fireEvent.click(toggle);
    const readers = () => within(view().getByRole('region', { name: /as Firefox.s viewer presents it/ }));
    // The page's table is shown without a selection, with its summary as the description.
    await waitFor(() => assert.ok(readers().getByText(/^3 rows · 3 columns · description: Scores by student and term$/)));
    assert.equal(readers().getAllByRole('columnheader').length, 3);
    assert.deepEqual(readers().getAllByRole('rowheader').map((cell: HTMLElement) => cell.textContent), ['Row headerAda', 'Row headerGrace']);

    // A cell under a row header names two headers; the viewer adds the row header's own.
    fireEvent.click(readers().getByRole('button', { name: /^Cell\s*65$/ }));
    const cell = () => within(readers().getByLabelText('Selected cell'));
    await waitFor(() => assert.ok(cell().getByText('Cell, row 3, column 3')));
    assert.ok(cell().getByText('Spring, Grace'), 'what the PDF names');
    assert.ok(cell().getByText('Spring, Grace, Student'), 'what the viewer attaches');
    assert.ok(readers().getByText(/adds a header.s own headers/));
    // The cell is selected in the tags too.
    assert.ok(view().getByRole('complementary', { name: 'Selected tag' }));

    fireEvent.click(toggle);
    await waitFor(() => assert.equal(toggle.getAttribute('aria-pressed'), 'false'));
    assert.equal(view().queryByRole('region', { name: /as Firefox.s viewer presents it/ }), null);
  } finally {
    panel.unmount();
  }
});

test('the Readers view shows Chrome\'s tagged mode under Firefox: every TH a row header, the header row run together, nothing from /Headers or the summary', async () => {
  const { element, view } = target();
  const bytes = await compileSource(`= Results
#pdf.table-summary(summary: "Scores by student and term", table(columns: 3,
  table.header[Student][Autumn][Spring],
  pdf.header-cell(scope: "row")[Ada], [90], [85],
  pdf.header-cell(scope: "row")[Grace], [70], [65]))`, { standards: ['ua-1'] });
  const panel = mountStructurePanel(element, { pdfjs, bytes });
  try {
    fireEvent.click(await view().findByRole('button', { name: 'Readers' }));
    const firefox = () => within(view().getByRole('region', { name: /as Firefox.s viewer presents it/ }));
    const chrome = () => within(view().getByRole('region', { name: /as Chrome.s viewer presents it/ }));
    // The header cells sit close together, so their text runs into the first: one row header where Firefox has three column headers.
    await waitFor(() => assert.ok(chrome().getByText(/^3 rows · 3 columns$/)));
    // The lead says which Chrome this is.
    assert.ok(view().getByText(/Chrome.s tagged mode build from this page, modelled, not read from a browser\. .+ Chrome reads tags only behind its PdfTags flag, off by default/));
    assert.equal(chrome().queryAllByRole('columnheader').length, 0);
    assert.deepEqual(chrome().getAllByRole('rowheader').map((cell: HTMLElement) => cell.textContent), ['Row headerStudent Autumn Spring', 'Row headerAda', 'Row headerGrace']);
    assert.ok(chrome().getByText(/“Autumn” and “Spring” ran into “Student”/));
    assert.ok(chrome().getByText(/Every TH is a row header to Chrome/));
    assert.ok(chrome().getByText('Chrome reads no /Headers: no cell is linked to its headers.'));
    assert.ok(chrome().getByText('Chrome reads no /Summary: the table has no description.'));

    // A data cell keeps its place; the headers the PDF names are listed as not read.
    fireEvent.click(firefox().getByRole('button', { name: /^Cell\s*65$/ }));
    const cell = () => within(chrome().getByLabelText('Selected cell'));
    await waitFor(() => assert.ok(cell().getByText('Cell, row 3, column 3')));
    assert.ok(cell().getByText('Spring, Grace: not read, as Chrome ignores /Headers'));
    // A header cell that ran into another is not in the tree; the one it ran into holds its text.
    fireEvent.click(firefox().getByRole('button', { name: /^Column header\s*Spring$/ }));
    await waitFor(() => assert.ok(cell().getByText('Not in the tree: its text ran into “Student”')));
    fireEvent.click(firefox().getByRole('button', { name: /^Column header\s*Student$/ }));
    await waitFor(() => assert.ok(cell().getByText('Row header, row 1, column 1')));
    assert.ok(cell().getByText('Autumn, Spring'));
  } finally {
    panel.unmount();
  }
});

test('the Readers view shows what a link does in Chrome\'s tagged mode: the cell after a link is read on with the link', async () => {
  const { element, view } = target();
  const bytes = await compileSource('= Links\n#table(columns: 2, [#link("https://example.com")[First]], [Second], [Third], [Fourth])', { standards: ['ua-1'] });
  const panel = mountStructurePanel(element, { pdfjs, bytes });
  try {
    fireEvent.click(await view().findByRole('button', { name: 'Readers' }));
    const firefox = () => within(view().getByRole('region', { name: /as Firefox.s viewer presents it/ }));
    const chrome = () => within(view().getByRole('region', { name: /as Chrome.s viewer presents it/ }));
    // Chrome cuts the run where the link ends, and the next run starts on the gap between the cells, which is in no
    // tag: it is read on with the link. The second row runs together as any row whose cells sit close does.
    await waitFor(() => assert.ok(chrome().getByText(/^2 rows · 1 column · 2 rows · 2 columns in the tags$/)));
    assert.deepEqual(chrome().getAllByRole('cell').map((cell: HTMLElement) => cell.textContent), ['CellFirst Second', 'CellThird Fourth']);
    assert.ok(chrome().getByText('“Second” ran into “First”: Chrome reads on past the end of a link, and the cells that lost their text are gone.'));
    assert.ok(chrome().getByText('“Fourth” ran into “Third”: Chrome reads text that sits close together as one cell, and the cells that lost theirs are gone.'));
    // Firefox has the four cells.
    assert.equal(firefox().getAllByRole('cell').length, 4);
  } finally {
    panel.unmount();
  }
});

const termReport = `= Term report
Scores for the *autumn* term. See #link("https://example.com")[the method].#footnote[Scores are out of ten.]

== Students
- Ada, year 2

#figure(image("/assets/chart.svg", width: 120pt, alt: "A blue bar."), caption: [Completed outcomes])`;
const compileTermReport = async () => (await compiler.compile(defineTemplate({ files: { 'main.typ': levels + termReport } })(), {
  assets: { 'assets/chart.svg': await file('fixtures/basic/chart.svg') },
  pdf: { standards: ['ua-1'] },
})).bytes;

test('the Readers view shows the whole page as each viewer presents it, and what each makes of the selected tag', async () => {
  const { element, view } = target();
  const panel = mountStructurePanel(element, { pdfjs, bytes: await compileTermReport() });
  try {
    fireEvent.click(await view().findByRole('button', { name: 'Readers' }));
    const firefox = () => within(view().getByRole('region', { name: /as Firefox.s viewer presents it/ }));
    const chrome = () => within(view().getByRole('region', { name: /as Chrome.s viewer presents it/ }));
    // Firefox's viewer has the tags as they are: the headings with their level, the link, the list, the figure as an image.
    await waitFor(() => assert.ok(firefox().getByRole('button', { name: 'Heading Term report level 1' })));
    assert.ok(firefox().getByRole('button', { name: 'Link the method' }));
    assert.ok(firefox().getByRole('button', { name: 'Heading Students level 2' }));
    assert.ok(firefox().getByRole('button', { name: 'List item • Ada, year 2' }));
    assert.ok(firefox().getByText('A blue bar.'), 'the figure\'s image, named by the alt text');
    assert.ok(firefox().getByText('“Figure 1: Completed outcomes” (Caption) reads as plain text: it is not right under a Table or a Figure.'));

    // Chrome, once what the page draws is read: the heading after the footnote's number is read on with the number and
    // is gone, and so is the figure, which is drawn as paths.
    await waitFor(() => assert.ok(chrome().getByText('“A blue bar.” (Figure) is gone from the tree, alt text and all: it is drawn as paths, and Chrome keeps only images.')));
    assert.equal(chrome().queryByText(/was not read/), null);
    assert.ok(chrome().getByRole('button', { name: 'Heading Term report' }), 'a heading has no level');
    assert.equal(chrome().queryByRole('button', { name: /^Heading Students/ }), null);
    assert.ok(chrome().getByRole('button', { name: 'Text 1 Students' }));
    assert.ok(chrome().getByRole('button', { name: 'List marker • Ada, year 2' }));
    assert.equal(chrome().queryByText('A blue bar.'), null);
    assert.ok(chrome().getByText('“Students” (H2, gone from the tree) is read with “1”: Chrome reads on past the end of a link.'));
    assert.ok(chrome().getByText('A list item’s first line is read as its marker’s text (Lbl); its body (LBody) keeps only the lines after it.'));
    assert.ok(chrome().getByText('Chrome gives headings no level: H1 to H6 read alike.'));

    // The heading selected in the tags: each viewer says what it makes of it, and Chrome where its text went.
    fireEvent.click(view().getByRole('button', { name: /^H2\s*Students/ }));
    const inFirefox = () => within(firefox().getByLabelText('The selected tag in Firefox’s viewer'));
    const inChrome = () => within(chrome().getByLabelText('The selected tag in Chrome’s viewer'));
    await waitFor(() => assert.ok(inFirefox().getByText('Presented as: Heading, level 2')));
    assert.ok(inChrome().getByText('Not in the tree: its text is read with another tag'));
    assert.ok(inChrome().getByText(/after the link before it ends/));
    assert.equal(firefox().getByRole('button', { name: 'Heading Students level 2' }).getAttribute('aria-current'), 'true');
    // The tag its text is read with opens from there, and is marked in both viewers.
    fireEvent.click(inChrome().getByRole('button', { name: '“1”' }));
    await waitFor(() => assert.equal(chrome().getByRole('button', { name: 'Text 1 Students' }).getAttribute('aria-current'), 'true'));
    assert.ok(within(view().getByRole('complementary', { name: 'Selected tag' })).getByText(/Lbl › Link › Span$/));
    // A tag without a role of its own in Firefox's viewer reads as part of what holds it.
    assert.ok(inFirefox().getByText('No element of its own: the viewer gives this Span no role, and what it holds reads as part of the link it is in'));

    // A line of a viewer's tree selects its tag.
    fireEvent.click(firefox().getByRole('button', { name: 'Link the method' }));
    await waitFor(() => assert.ok(within(view().getByRole('complementary', { name: 'Selected tag' })).getByText(/P › Link$/)));
    assert.ok(inChrome().getByText('Presented as: Link'));
  } finally {
    panel.unmount();
  }
});

test('the Readers view says so when what the page draws cannot be read, and takes a figure for an image', async () => {
  // A pdf.js without its `OPS`, as an object of the page's own that forwards to pdf.js may be.
  const { pdfjs: bare } = counted();
  const { element, view } = target();
  const panel = mountStructurePanel(element, { pdfjs: bare, bytes: await compileTermReport() });
  try {
    fireEvent.click(await view().findByRole('button', { name: 'Readers' }));
    const chrome = () => within(view().getByRole('region', { name: /as Chrome.s viewer presents it/ }));
    await waitFor(() => assert.ok(chrome().getByText(/What the page draws besides its text was not read, so a figure without text is taken to be an image/)));
    assert.ok(chrome().getByRole('button', { name: 'Figure A blue bar.' }));
    assert.equal(chrome().queryByText(/gone from the tree, alt text and all/), null);
  } finally {
    panel.unmount();
  }
});

test('the Readers view shows one page at a time, and follows the selection and the page view', async () => {
  const { element, view } = target();
  const bytes = await compileSource('= First\nOpening words.\n#pagebreak()\n= Second\nClosing words.');
  const panel = mountStructurePanel(element, { pdfjs, bytes });
  try {
    fireEvent.click(await view().findByRole('button', { name: 'Readers' }));
    const readers = () => within(view().getByRole('region', { name: 'Readers' }));
    const firefox = () => within(view().getByRole('region', { name: /as Firefox.s viewer presents it/ }));
    const chrome = () => within(view().getByRole('region', { name: /as Chrome.s viewer presents it/ }));
    await waitFor(() => assert.ok(readers().getByText('Page 1 of 2')));
    assert.ok(firefox().getByRole('button', { name: 'Heading First level 1' }));
    assert.equal(firefox().queryByRole('button', { name: /Heading Second/ }), null);
    assert.ok(chrome().getByRole('button', { name: 'Paragraph Opening words.' }));

    fireEvent.click(readers().getByRole('button', { name: 'Next page' }));
    await waitFor(() => assert.ok(firefox().getByRole('button', { name: 'Heading Second level 1' })));
    assert.ok(chrome().getByRole('button', { name: 'Paragraph Closing words.' }));
    assert.ok(within(view().getByRole('region', { name: 'Page' })).getByText('Page 2 of 2'), 'the page view is on the same page');

    // A tag of the first page selected in the tags brings its page back.
    fireEvent.click(view().getByRole('button', { name: /^P\s*Opening words\./ }));
    await waitFor(() => assert.ok(readers().getByText('Page 1 of 2')));
    assert.equal(firefox().getByRole('button', { name: 'Paragraph Opening words.' }).getAttribute('aria-current'), 'true');
  } finally {
    panel.unmount();
  }
});

test('the page view marks the selected tag where it is drawn, follows the selection to its page, and can be hidden', async () => {
  const { element, shadow, view } = target();
  const bytes = await compileSource('= First\nOpening words.\n#pagebreak()\n= Second\n#table(columns: 2, table.header([Name], [Score]), [Ada], [90])');
  const panel = mountStructurePanel(element, { pdfjs, bytes });
  try {
    const page = () => within(view().getByRole('region', { name: 'Page' }));
    await waitFor(() => assert.ok(page().getByText('Page 1 of 2')));
    const mark = () => shadow()!.querySelector<HTMLElement>('.tf-box[data-kind="selected"]');
    // Compared as booleans: a failed comparison of a DOM element would print the whole document.
    assert.ok(mark() === null, 'nothing is marked before a tag is selected');
    const box = () => ['left', 'top', 'width', 'height'].map(side => parseFloat(mark()!.style.getPropertyValue(side)));

    fireEvent.click(view().getByRole('button', { name: /^H1.*First$/ }));
    await waitFor(() => assert.equal(mark()?.getAttribute('data-role'), 'H1'));
    const heading = box();
    assert.ok(heading.every(value => value > 0 && value < 100), `a box inside the page: ${heading}`);
    assert.ok(heading[1] < 30, 'the first heading is near the top of its page');

    // A tag of the second page brings that page.
    fireEvent.click(view().getByRole('button', { name: 'Expand Table' }));
    fireEvent.click(await view().findByRole('button', { name: /^TD.*90$/ }));
    await waitFor(() => assert.ok(page().getByText('Page 2 of 2')));
    await waitFor(() => assert.equal(mark()?.getAttribute('data-role'), 'TD'));
    const cell = box();
    // The table, selected, holds its cell.
    fireEvent.click(view().getByRole('button', { name: /^Table/ }));
    await waitFor(() => assert.equal(mark()?.getAttribute('data-role'), 'Table'));
    const table = box();
    assert.ok(table[0] <= cell[0] && table[1] <= cell[1] && table[0] + table[2] >= cell[0] + cell[2] && table[1] + table[3] >= cell[1] + cell[3], `${table} holds ${cell}`);

    fireEvent.click(page().getByRole('button', { name: 'Previous page' }));
    await waitFor(() => assert.ok(page().getByText('Page 1 of 2')));
    await waitFor(() => assert.ok(mark() === null, 'the table is not on the first page'));

    fireEvent.click(view().getByRole('button', { name: 'Page' }));
    await waitFor(() => assert.ok(view().queryByRole('region', { name: 'Page' }) === null));
  } finally {
    panel.unmount();
  }
});

test('the dividers between the tags, the page and veraPDF\'s findings move with the arrow keys and reset on a double click', async () => {
  const { element, shadow, view } = target();
  const bytes = await withHeader();
  const panel = mountStructurePanel(element, { pdfjs, bytes });
  try {
    await view().findByText(/^No problems found/);
    const share = (name: string) => Number(shadow()!.querySelector<HTMLElement>(`[data-pane="${name}"]`)!.style.flexGrow);
    // Without a validator: the tags and the page, and one divider.
    assert.deepEqual(['tree', 'page'].map(share), [5, 4]);
    assert.equal(shadow()!.querySelector('[data-pane="verapdf"]'), null);
    assert.equal(view().getAllByRole('separator').length, 1);

    // With one, veraPDF's findings are the third view.
    panel.update({ validator: scripted({ flavour: 'ua1', compliant: true, totalAssertions: 1, profile, failedRules: [] }).validator });
    const second = await view().findByRole('separator', { name: 'Resize the page and the veraPDF findings' });
    const first = view().getByRole('separator', { name: 'Resize the tags and the page' });
    const shares = () => ['tree', 'page', 'verapdf'].map(share);
    assert.deepEqual(shares(), [5, 4, 4]);
    assert.equal(first.getAttribute('aria-orientation'), 'vertical');

    // The first divider takes from the page and gives to the tags; veraPDF's findings keep their share.
    fireEvent.keyDown(first, { key: 'ArrowRight' });
    await waitFor(() => assert.ok(share('tree') > 5));
    assert.ok(Math.abs(share('tree') + share('page') - 9) < 1e-9 && share('verapdf') === 4, String(shares()));
    fireEvent.keyDown(second, { key: 'ArrowLeft' });
    await waitFor(() => assert.ok(share('verapdf') > 4));

    fireEvent.doubleClick(first);
    fireEvent.doubleClick(second);
    await waitFor(() => assert.deepEqual(shares(), [5, 4, 4]));

    // Without the page, one divider is left, between the tags and veraPDF's findings.
    fireEvent.click(view().getByRole('button', { name: 'Page' }));
    await waitFor(() => assert.ok(view().getByRole('separator', { name: 'Resize the tags and the veraPDF findings' })));
    assert.equal(view().getAllByRole('separator').length, 1);
    // And without a validator either, the tags have the panel to themselves.
    panel.update({ validator: undefined });
    await waitFor(() => assert.equal(view().queryAllByRole('separator').length, 0));
  } finally {
    panel.unmount();
  }
});

test('a tag\'s row has a button that copies its whole text', async () => {
  const { element, view } = target();
  const copied: string[] = [];
  Object.defineProperty(dom.window.navigator, 'clipboard', { configurable: true, value: { writeText: async (text: string) => { copied.push(text); } } });
  const panel = mountStructurePanel(element, { pdfjs, bytes: await withHeader() });
  try {
    await view().findByText(/^No problems found/);
    fireEvent.click(view().getByRole('button', { name: 'Copy the text of this H1' }));
    await waitFor(() => assert.deepEqual(copied, ['Results']));
    assert.ok(await view().findByText('Copied'));
    // The table's row copies the whole table's text, more than its line shows.
    fireEvent.click(view().getByRole('button', { name: 'Copy the text of this Table' }));
    await waitFor(() => assert.equal(copied[1], 'Name Score Ada 90 Grace 85'));

    // Selecting a tag leaves its row's button where it was; what shows under the row has no copy of the text.
    fireEvent.click(view().getByRole('button', { name: /^H1.*Results$/ }));
    const details = within(await view().findByRole('complementary', { name: 'Selected tag' }));
    assert.ok(details.getByText('Document › H1'));
    assert.equal(details.queryByRole('button'), null);
    fireEvent.click(view().getByRole('button', { name: 'Copy the text of this H1' }));
    await waitFor(() => assert.equal(copied[2], 'Results'));
  } finally {
    panel.unmount();
    delete (dom.window.navigator as { clipboard?: unknown }).clipboard;
  }
});

const rule = {
  specification: 'ISO 14289-1:2014', clause: '7.2', test: 3, failedChecks: 2, message: 'Table cells shall have headers', context: 'root/document[0]/StructTreeRoot[0]',
  object: 'SETD', condition: 'hasConnectedHeader == true', tags: ['structure', 'table'],
  checks: [{ context: 'root/document[0]/StructTreeRoot[0]', error: 'TD does not contain Headers attribute' }],
};
const profile = { name: 'A profile', description: 'Rules', rules: 106 };
/** A validator that answers from a list, in a later task like one in a worker, and records what it was asked. */
function scripted(...answers: (Omit<PdfValidationReport, 'logs'> & { logs?: PdfValidationReport['logs'] } | Error)[]) {
  const calls: { bytes: Uint8Array; flavour: string }[] = [];
  const validator: StructurePanelValidator = {
    async validate(pdf, { flavour }) {
      calls.push({ bytes: pdf, flavour });
      const answer = answers[Math.min(calls.length, answers.length) - 1]!;
      if (answer instanceof Error) throw answer;
      return { logs: [], ...answer, flavour };
    },
  };
  return { calls, validator };
}

test('without a validator there is no veraPDF view; with one it is beside the tags, and its button validates against the chosen flavour', async () => {
  const bytes = await withHeader();
  const plain = target();
  const without = mountStructurePanel(plain.element, { pdfjs, bytes });
  const { element, view } = target();
  const { calls, validator } = scripted({ flavour: 'ua1', compliant: true, totalAssertions: 734, profile, failedRules: [] }, { flavour: 'ua1', compliant: false, totalAssertions: 1350, profile, failedRules: [rule] });
  const panel = mountStructurePanel(element, { pdfjs, bytes, validator });
  try {
    await plain.view().findByText('1 page · 1 heading · 1 table · 0 figures');
    assert.equal(plain.view().queryByRole('region', { name: 'veraPDF validation' }), null);

    // veraPDF's findings are a view beside the tags and the page: all three show together.
    await view().findByText('1 page · 1 heading · 1 table · 0 figures');
    assert.ok(view().getByRole('region', { name: 'Tags in reading order' }));
    assert.equal(view().queryByRole('tablist'), null);

    const region = within(await view().findByRole('region', { name: 'veraPDF validation' }));
    // Nothing is validated until asked.
    assert.ok(region.getByText('Checks the file against the standard’s machine-checkable rules, with veraPDF.'));
    assert.equal(calls.length, 0);
    const choice = region.getByRole('combobox', { name: 'What to validate against' });
    assert.equal(choice.textContent, 'PDF/UA-1');
    // The list opens in the panel's shadow root, the standards under their families, on the one chosen. Escape closes
    // the list.
    const list = await openList(view, choice);
    assert.deepEqual(optionNames(list).slice(0, 3), ['PDF/UA-1', 'PDF/UA-2', 'PDF/A-1a']);
    assert.deepEqual(list.getAllByRole('group').map(group => group.firstElementChild?.textContent), ['PDF/UA', 'PDF/A', 'WTPDF']);
    const chosen = list.getByRole('option', { name: 'PDF/UA-1' });
    assert.equal(chosen.getAttribute('aria-selected'), 'true');
    await waitFor(() => assert.equal(highlighted(view), 'PDF/UA-1'));
    fireEvent.keyDown(chosen, { key: 'Escape' });
    await waitFor(() => assert.ok(view().queryByRole('listbox') === null, 'the list closes'));
    assert.ok(view().getByRole('region', { name: 'veraPDF validation' }));

    fireEvent.click(region.getByRole('button', { name: 'Validate' }));
    await region.findByText('Passes veraPDF’s PDF/UA-1 rules (734 checks). That is a machine check: it does not show that the document is accessible.');
    assert.equal(calls.length, 1);
    assert.equal(calls[0]!.flavour, 'ua1');
    // The validator got a copy: the page's bytes are left as they are.
    assert.notEqual(calls[0]!.bytes, bytes);
    assert.deepEqual(calls[0]!.bytes, bytes);

    await choose(view, choice, 'PDF/UA-2');
    assert.equal(choice.textContent, 'PDF/UA-2');
    // Choosing a flavour does not validate; the verdict on show is still the one asked for.
    assert.equal(calls.length, 1);
    fireEvent.click(region.getByRole('button', { name: 'Validate' }));
    await region.findByText('Fails 1 rule of PDF/UA-2: 2 of 1350 checks');
    assert.equal(calls[1]!.flavour, 'ua2');
    assert.ok(region.getByText('ISO 14289-1:2014, 7.2, test 3 (2×):'));
    assert.ok(region.getByText(/Table cells shall have headers/));
    // Under the rule: its topics, each listed check with what was wrong and where, and how many are not listed.
    assert.deepEqual([...region.getByText(/Table cells shall have headers/).querySelectorAll('.tf-rule-tag')].map(tag => tag.textContent), ['structure', 'table']);
    assert.ok(region.getByText('TD does not contain Headers attribute'));
    assert.ok(region.getByText('root/document[0]/StructTreeRoot[0]'));
    assert.ok(region.getByText('… and 1 more'));
    // The tags are still there beside it, and a tag can be selected while the findings show.
    fireEvent.click(view().getByRole('button', { name: /^H1.*Results$/ }));
    assert.ok(await view().findByRole('complementary', { name: 'Selected tag' }));
    assert.ok(region.getByText('Fails 1 rule of PDF/UA-2: 2 of 1350 checks'));
  } finally {
    panel.unmount();
    without.unmount();
  }
});

test('the veraPDF select moves with the arrow keys, Home, End and first letters, and Enter picks the option it is on', async () => {
  const { element, shadow, view } = target();
  const { validator } = scripted({ flavour: 'ua1', compliant: true, totalAssertions: 1, profile, failedRules: [] });
  const panel = mountStructurePanel(element, { pdfjs, bytes: await withHeader(), validator });
  try {
    const region = within(await view().findByRole('region', { name: 'veraPDF validation' }));
    const choice = region.getByRole('combobox', { name: 'What to validate against' });
    await openList(view, choice);
    await waitFor(() => assert.equal(highlighted(view), 'PDF/UA-1'));
    // One option at a time, across the families; to either end; to the next standard that starts with a letter, the
    // same letter again to the one after it.
    const steps: [key: string, option: string][] = [['ArrowDown', 'PDF/UA-2'], ['ArrowDown', 'PDF/A-1a'], ['ArrowUp', 'PDF/UA-2'], ['End', 'WTPDF 1.0 Reuse'], ['Home', 'PDF/UA-1'], ['w', 'WTPDF 1.0 Accessibility'], ['w', 'WTPDF 1.0 Reuse']];
    for (const [key, option] of steps) {
      fireEvent.keyDown(view().getByRole('listbox'), { key });
      await waitFor(() => assert.equal(highlighted(view), option, `${key} goes to ${option}`));
    }
    fireEvent.keyDown(view().getByRole('listbox'), { key: 'Enter' });
    await waitFor(() => assert.ok(view().queryByRole('listbox') === null, 'the list closes'));
    assert.equal(choice.textContent, 'WTPDF 1.0 Reuse');
    await waitFor(() => assert.ok(shadow()!.activeElement === choice, 'the focus is back on the select'));
  } finally {
    panel.unmount();
  }
});

test('what veraPDF logged while reading the file shows with the verdict, open when the file passes', async () => {
  const { element, view } = target();
  const logs = [{ level: 'WARNING' as const, message: 'Error while parsing content stream', occurrences: 3 }];
  const { validator } = scripted({ flavour: 'ua1', compliant: true, totalAssertions: 9, profile, failedRules: [], logs }, { flavour: 'ua1', compliant: false, totalAssertions: 9, profile, failedRules: [rule], logs });
  const panel = mountStructurePanel(element, { pdfjs, bytes: await withHeader(), validator });
  try {
    const region = within(await view().findByRole('region', { name: 'veraPDF validation' }));
    fireEvent.click(region.getByRole('button', { name: 'Validate' }));
    // A pass with messages: veraPDF validated what it could read, which is said beside the verdict.
    const summary = await region.findByText('veraPDF logged 1 message while reading the file: it validated what it could read');
    assert.equal((summary.closest('details') as HTMLDetailsElement).open, true);
    assert.equal(summary.closest('details')!.querySelector('li')!.textContent, 'WARNING (3×): Error while parsing content stream');
    fireEvent.click(region.getByRole('button', { name: 'Validate' }));
    const failed = await region.findByText('veraPDF logged 1 message while reading the file');
    assert.equal((failed.closest('details') as HTMLDetailsElement).open, false);
  } finally {
    panel.unmount();
  }
});

test('once asked, a new PDF is validated too, and a validator that fails says why', async () => {
  const { element, view } = target();
  const first = await withHeader();
  const { calls, validator } = scripted({ flavour: 'ua1', compliant: true, totalAssertions: 10, profile, failedRules: [] }, new Error('veraPDF could not read the file'), { flavour: 'ua1', compliant: true, totalAssertions: 12, profile, failedRules: [] });
  const panel = mountStructurePanel(element, { pdfjs, validator });
  try {
    const region = within(await view().findByRole('region', { name: 'veraPDF validation' }));
    // No PDF, nothing to validate.
    assert.ok(region.getByText('No PDF yet.'));
    assert.equal((region.getByRole('button', { name: 'Validate' }) as HTMLButtonElement).disabled, true);

    panel.update({ bytes: first });
    await waitFor(() => assert.equal((region.getByRole('button', { name: 'Validate' }) as HTMLButtonElement).disabled, false));
    assert.equal(calls.length, 0);
    fireEvent.click(region.getByRole('button', { name: 'Validate' }));
    await region.findByText(/^Passes veraPDF’s PDF\/UA-1 rules \(10 checks\)/);

    panel.update({ bytes: await headerless() });
    assert.equal((await region.findByRole('alert')).textContent, 'veraPDF could not validate the PDF: veraPDF could not read the file');
    assert.equal(calls.length, 2);

    // The same flavour again runs again.
    fireEvent.click(region.getByRole('button', { name: 'Validate' }));
    await region.findByText(/^Passes veraPDF’s PDF\/UA-1 rules \(12 checks\)/);
    assert.equal(calls.length, 3);
    assert.equal(region.queryByRole('alert'), null);
  } finally {
    panel.unmount();
  }
});

test('a validator that reads what the file declares validates each PDF without being asked: one verdict per declared standard, or none declared', async () => {
  const { element, view } = target();
  const bytes = await withHeader();
  const { calls, validator } = scripted({ flavour: 'ua1', compliant: true, totalAssertions: 5, profile, failedRules: [] }, { flavour: 'ua1', compliant: false, totalAssertions: 7, profile, failedRules: [rule] });
  let declared: ('2a' | 'ua1')[] = ['2a', 'ua1'];
  const detected: Uint8Array[] = [];
  const panel = mountStructurePanel(element, { pdfjs, bytes, validator: { ...validator, detectFlavours: async pdf => { detected.push(pdf); return declared; } } });
  try {
    const region = within(await view().findByRole('region', { name: 'veraPDF validation' }));
    const choice = region.getByRole('combobox', { name: 'What to validate against' });
    assert.equal(choice.textContent, 'What the file declares');
    // Above the standards, with a line on what it means; the line is not part of its name.
    const list = await openList(view, choice);
    assert.deepEqual(optionNames(list).slice(0, 2), ['What the file declares', 'PDF/UA-1']);
    assert.ok(within(list.getByRole('option', { name: 'What the file declares' })).getByText('The standards named in the file’s metadata'));
    fireEvent.keyDown(list.getByRole('option', { name: 'What the file declares' }), { key: 'Escape' });
    await waitFor(() => assert.ok(view().queryByRole('listbox') === null, 'the list closes'));

    // No button was used: the PDF says what to validate it against.
    await region.findByText('The PDF declares PDF/A-2a and PDF/UA-1.');
    assert.deepEqual(calls.map(call => call.flavour), ['2a', 'ua1']);
    assert.ok(region.getByText(/^Passes veraPDF’s PDF\/A-2a rules \(5 checks\)/));
    assert.ok(region.getByText('Fails 1 rule of PDF/UA-1: 2 of 7 checks'));
    // Detection got a copy of the bytes too.
    assert.equal(detected.length, 1);
    assert.notEqual(detected[0], bytes);

    // A new PDF that declares nothing is not validated, and says so; that is not a pass.
    declared = [];
    panel.update({ bytes: await headerless() });
    await region.findByText('The PDF declares no standard in its metadata, so there is nothing to validate it against. Pick one above to validate against it anyway.');
    assert.equal(detected.length, 2);
    assert.equal(calls.length, 2);
    assert.equal(region.queryByText(/^Passes veraPDF/), null);

    // A standard picked by hand is validated against when the button is used, whatever the file declares.
    await choose(view, choice, 'PDF/UA-2');
    assert.equal(calls.length, 2);
    fireEvent.click(region.getByRole('button', { name: 'Validate' }));
    await waitFor(() => assert.equal(calls.length, 3));
    assert.equal(calls[2]!.flavour, 'ua2');
  } finally {
    panel.unmount();
  }
});

test('the devtools panel does not validate while it is closed, and validates the PDF on show when it opens', async () => {
  const { calls, validator } = scripted({ flavour: 'ua1', compliant: true, totalAssertions: 5, profile, failedRules: [] });
  const detected: Uint8Array[] = [];
  const devtools = mountStructureDevtools({ pdfjs, bytes: await withHeader(), validator: { ...validator, detectFlavours: async pdf => { detected.push(pdf); return ['ua1']; } } });
  try {
    const host = document.body.querySelector('[data-typfolio-panel]:last-of-type')!;
    const view = within(host.shadowRoot!.lastElementChild as HTMLElement);
    // The tags are read while it is closed, for the button's count; veraPDF is not asked.
    await view.findByRole('button', { name: 'Open the PDF tags panel: no problems found' });
    devtools.update({ bytes: await headerless() });
    await view.findByRole('button', { name: 'Open the PDF tags panel: 1 problem' });
    assert.deepEqual([detected.length, calls.length], [0, 0]);

    fireEvent.click(view.getByRole('button', { name: 'Open the PDF tags panel: 1 problem' }));
    const region = within(await view.findByRole('region', { name: 'veraPDF validation' }));
    await region.findByText(/^Passes veraPDF’s PDF\/UA-1 rules \(5 checks\)/);
    assert.deepEqual([detected.length, calls.length], [1, 1]);

    // Escape in the select's list closes the list, and the panel stays open; Escape again closes the panel.
    const list = await openList(() => view, region.getByRole('combobox', { name: 'What to validate against' }));
    fireEvent.keyDown(list.getByRole('option', { name: 'What the file declares' }), { key: 'Escape' });
    await waitFor(() => assert.ok(view.queryByRole('listbox') === null, 'the list closes'));
    assert.ok(view.getByRole('region', { name: 'PDF tags panel' }));
    fireEvent.keyDown(region.getByRole('combobox', { name: 'What to validate against' }), { key: 'Escape' });
    await waitFor(() => assert.ok(view.queryByRole('region', { name: 'PDF tags panel' }) === null, 'the panel closes'));
  } finally {
    devtools.unmount();
  }
});

test('a validator without a validate function is refused', async () => {
  const { element } = target();
  assert.throws(() => mountStructurePanel(element, { pdfjs, validator: {} as never }), (error: unknown) => error instanceof TypstPdfError && error.code === 'INVALID_REQUEST' && /validator must have a validate function/.test(error.message));
  assert.throws(() => mountStructurePanel(element, { pdfjs, validator: { validate: () => { throw new Error('unused'); }, detectFlavours: true } as never }), (error: unknown) => error instanceof TypstPdfError && error.code === 'INVALID_REQUEST' && /detectFlavours must be a function/.test(error.message));
});

