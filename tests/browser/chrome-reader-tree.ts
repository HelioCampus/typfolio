// What Chrome's PDF viewer gives a screen reader for a tagged PDF, in its tagged mode: the tree the viewer builds from
// the tags when the `PdfTags` feature is on (off by default in Chrome 158), read out of Chrome itself. Chrome keeps
// the viewer's tree out of reach of a page and of CDP, but chrome://accessibility prints the browser-side tree of any
// tab, with the viewer's nodes under a `pdfRoot` node; this opens the PDF in one tab and reads that page in another.
// It is the viewer's side only: what a screen reader then says, and what other viewers build, it does not show.
import { existsSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { BrowserContext } from '@playwright/test';

/** Where Google Chrome is installed, by platform: the paths Playwright's `channel: 'chrome'` launches. */
export function installedChrome(): string | undefined {
  const candidates = process.platform === 'darwin'
    ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']
    : process.platform === 'win32'
      ? [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].flatMap(root => root ? [`${root}\\Google\\Chrome\\Application\\chrome.exe`] : [])
      : ['/opt/google/chrome/chrome', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable'];
  return candidates.find(path => existsSync(path));
}

/** Arguments that make Chrome build its accessibility tree without a screen reader, with the tagged PDF mode on. */
export const chromeTaggedPdf = ['--force-renderer-accessibility', '--enable-features=PdfTags'];

const squeeze = (text: string) => text.replace(/\s+/g, ' ').trim();

/**
 * The viewer's tree, as indented lines: a role, its size in pixels, then what chrome://accessibility says about it
 * that the tags could explain (name, description, heading level, the table facts Blink adds, language, HTML tag) and
 * whether it is offscreen. Inline text boxes are left out: their text is their static text's. `path` is where the PDF
 * is written for the viewer to open; the context must be one of a Chrome launched with `chromeTaggedPdf`.
 */
export async function chromeReaderTree(context: BrowserContext, bytes: Uint8Array, path: string): Promise<string> {
  await writeFile(path, bytes);
  const url = pathToFileURL(path).href;
  const pdf = await context.newPage();
  // A PDF navigation never reaches `load`: the viewer is a plugin.
  await pdf.goto(url, { waitUntil: 'commit' });
  const inspector = await context.newPage();
  await inspector.goto('chrome://accessibility');
  try {
    // The tree is printed as it is when the button is clicked, so the click is repeated until the viewer has loaded the
    // PDF (its status says so) and built the page's text.
    const deadline = Date.now() + 90_000;
    let dump: string | undefined;
    let state = 'no row of chrome://accessibility named the PDF tab';
    while (Date.now() < deadline) {
      await inspector.waitForTimeout(1000);
      if (!(await showTree(inspector, url))) continue;
      await inspector.waitForTimeout(500);
      dump = await lastDump(inspector);
      if (dump === undefined) state = 'the tree printed has no pdfRoot node';
      else if (!dump.includes('Finished loading PDF')) state = `the viewer has not finished loading the PDF; its tree starts:\n${outline(dump).split('\n').slice(0, 8).join('\n')}`;
      else if (!/ staticText .* name=/.test(dump.slice(dump.indexOf('Page 1')))) state = `the viewer has no text for page 1 yet; its tree starts:\n${outline(dump).split('\n').slice(0, 8).join('\n')}`;
      else break;
      dump = undefined;
    }
    if (dump === undefined) throw new Error(`chrome://accessibility did not show the PDF tab’s loaded tree within 90 seconds: ${state}`);
    return outline(dump);
  } finally {
    await inspector.close();
    await pdf.close();
  }
}

/**
 * Clicks "Show accessibility tree" on the PDF tab's row. The page shortens the URLs it lists, and the tab's title is the
 * file's name until the viewer has read the PDF's own, so the row is found by the file's name or by the start of its
 * URL. The page's own button for Chrome's native UI has no row, and the whole page stands in for one, so the shortest
 * row that fits is the tab's. False when no row fits yet.
 */
async function showTree(inspector: import('@playwright/test').Page, url: string): Promise<boolean> {
  const file = basename(url);
  const start = url.slice(0, 40);
  const buttons = inspector.getByRole('button', { name: /show accessibility tree/i });
  const rows = await Promise.all(Array.from({ length: await buttons.count() }, (_, position) => buttons.nth(position).evaluate((element: HTMLElement) => {
    let node: HTMLElement | null = element;
    while (node?.parentElement && !/https?:|file:|chrome:/.test(node.innerText)) node = node.parentElement;
    return node?.innerText.replace(/\s+/g, ' ') ?? '';
  })));
  let best = -1;
  rows.forEach((row, position) => {
    if (row.includes('file:') && (row.includes(file) || row.includes(start)) && (best < 0 || row.length < rows[best].length)) best = position;
  });
  if (best < 0) return false;
  await buttons.nth(best).click();
  return true;
}

/** The last tree printed that has the PDF viewer's root in it. */
async function lastDump(inspector: import('@playwright/test').Page): Promise<string | undefined> {
  const dumps = await inspector.locator('pre').allInnerTexts();
  return dumps.reverse().find(dump => / pdfRoot /.test(dump));
}

const kept = ['name', 'description', 'hierarchicalLevel', 'ariaColumnCount', 'ariaRowCount', 'tableRowIndex', 'tableCellColumnIndex', 'tableCellRowIndex', 'tableCellColumnSpan', 'tableCellRowSpan', 'tableColumnHeaderId', 'tableRowHeaderId', 'language', 'htmlTag'];

/** The `pdfRoot` subtree of a chrome://accessibility dump, reduced to one line per node. */
export function outline(dump: string): string {
  const lines = dump.split('\n');
  const start = lines.findIndex(line => / pdfRoot /.test(line));
  if (start < 0) return 'no pdfRoot in the tree';
  const depth = (line: string) => /^\++/.exec(line)?.[0].length ?? 0;
  const base = depth(lines[start]);
  const out: string[] = [];
  for (let position = start; position < lines.length; position += 1) {
    const line = lines[position];
    const level = depth(line);
    if (position > start && level <= base) break;
    const body = line.replace(/^\++/, '');
    const role = /^id#=-?\d+ (\S+)/.exec(body)?.[1] ?? '?';
    if (role === 'inlineTextBox') continue;
    const size = / size=\((-?\d+), (-?\d+)\)/.exec(body);
    const notes: string[] = [];
    for (const key of kept) {
      const match = new RegExp(` ${key}='([^']*)'| ${key}=(\\S+)`).exec(body);
      if (match) notes.push(`${key}=${match[1] !== undefined ? JSON.stringify(match[1]) : match[2]}`);
    }
    if (/ offscreen /.test(body)) notes.push('offscreen');
    out.push(`${'  '.repeat((level - base) / 2)}${role}${size ? ` ${size[1]}x${size[2]}` : ''}${notes.length > 0 ? ` ${notes.join(' ')}` : ''}`);
  }
  return out.join('\n');
}

/**
 * What the model of the viewer (dev-tools' viewer-chrome.ts) can say of a tree `chromeReaderTree` read: the nodes
 * under each page's region, without sizes, languages and offscreen marks, with each name's whitespace collapsed (the
 * viewer's text keeps the spaces and line breaks PDFium makes up between runs). The form `chromeOutline` writes.
 */
export function comparable(tree: string): string {
  const lines = tree.split('\n');
  const depth = (line: string) => /^ */.exec(line)![0].length;
  const regions = lines.flatMap((line, position) => /^\s*region \d+x\d+ name="Page \d+"/.test(line) ? [position] : []);
  const out: string[] = [];
  for (const [index, region] of regions.entries()) {
    const base = depth(lines[region]) + 2;
    if (regions.length > 1) out.push(`page ${index + 1}`);
    let any = false;
    for (let position = region + 1; position < lines.length && depth(lines[position]) >= base; position += 1) {
      any = true;
      out.push(lines[position].slice(base - (regions.length > 1 ? 2 : 0))
        .replace(/ -?\d+x-?\d+/, '')
        .replace(/ language="[^"]*"/, '')
        .replace(/ offscreen$/, '')
        .replace(/ (name|description)=("(?:[^"\\]|\\.)*")/g, (_, key: string, value: string) => ` ${key}=${JSON.stringify(squeeze((JSON.parse(value) as string).replace(/<newline>/g, ' ')))}`));
    }
    if (!any) out.push(`${regions.length > 1 ? '  ' : ''}no structure`);
  }
  return out.join('\n');
}
