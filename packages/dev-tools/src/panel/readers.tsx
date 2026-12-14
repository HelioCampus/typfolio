import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { readDrawn, type PdfStructureElement, type PdfStructurePage } from '../structure.js';
import { viewerLine, viewerNotes, viewerTable, viewerTree, type ViewerCell, type ViewerNode, type ViewerTable } from '../viewer.js';
import { chromeNotes, chromePage, chromeTable, type ChromeCell, type ChromeNode, type ChromePage, type ChromeTable } from '../viewer-chrome.js';
import type { Read } from './read.js';
import { ancestors, type TreeIndex, type TreeNode } from './tree.js';

// The article on why a developer needs this view: what stands between a PDF's tags and a screen reader. The view's
// explanation ends in a link to it.
const article = {
  title: 'PDF accessibility is missing the part HTML settled years ago',
  url: 'https://kerematam.com/posts/between-pdf-tags-and-speech/',
};

// What each viewer calls a node, in plain words: ARIA's roles, which Firefox's viewer gives, then Chrome's own.
const roleNames: Record<string, string> = {
  article: 'Article', blockquote: 'Block quote', caption: 'Caption', cell: 'Cell', code: 'Code', columnheader: 'Column header', emphasis: 'Emphasis',
  figure: 'Figure', form: 'Form', group: 'Group', heading: 'Heading', img: 'Image', link: 'Link', list: 'List', listitem: 'List item', note: 'Note',
  paragraph: 'Paragraph', row: 'Row', rowgroup: 'Row group', rowheader: 'Row header', strong: 'Strong', table: 'Table', text: 'Text',
  docIndex: 'Index', docPart: 'Part', docToc: 'Table of contents', genericContainer: 'Container', image: 'Image', listItem: 'List item',
  listMarker: 'List marker', math: 'Formula', none: 'No role', rowGroup: 'Row group', rowHeader: 'Row header', ruby: 'Ruby', rubyAnnotation: 'Ruby text',
  section: 'Section', staticText: 'Text',
};
const roleName = (role: string) => roleNames[role] ?? role;
const shown = (element: PdfStructureElement) => element.text || element.alt || '(empty)';
const listed = (elements: readonly PdfStructureElement[]) => elements.length > 0 ? elements.map(shown).join(', ') : 'None';
const short = (text: string) => text.length > 40 ? `${text.slice(0, 37)}…` : text;
const quoted = (element: PdfStructureElement) => `“${short(shown(element))}”`;
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;
const size = (rows: number, columns: number) => `${plural(rows, 'row')} · ${plural(columns, 'column')}`;
const squeeze = (text: string) => text.replace(/\s+/g, ' ').trim();

/** The table a tag is, or is in: the nearest one above it. */
const tableOf = (node: TreeNode | undefined): TreeNode | undefined =>
  node && [...ancestors(node), node].reverse().find(each => each.element.role === 'Table');

/** A cell of a viewer's grid, as both viewers' cells come down to for drawing. */
interface GridCell {
  element: PdfStructureElement;
  role: ViewerCell['role'];
  row: number;
  column: number;
  rowSpan: number;
  colSpan: number;
  text: string;
}

/** What the lines and grids of a viewer's outline share: the tags' index and the selection. */
interface Picking {
  index: TreeIndex;
  hovered?: string;
  onHover: (node: TreeNode | undefined) => void;
  onPick: (node: TreeNode) => void;
}

interface GridProps extends Picking {
  rows: number;
  cells: readonly GridCell[];
  /** The cell the selection is in, and the cells that label it. */
  selected?: GridCell;
  labels: ReadonlySet<PdfStructureElement>;
}

/** A viewer's grid: the cells where the viewer puts them, each with the role the viewer gives it. */
function Grid({ rows, cells, index, selected, labels, hovered, onHover, onPick }: GridProps) {
  // The cells by the row they start in; a cell that covers several rows or columns says so to the table.
  const byRow = Array.from({ length: rows }, (_, row) => cells.filter(each => each.row === row).sort((a, b) => a.column - b.column));
  return (
    <div className="tf-grid-scroll">
      <table className="tf-grid">
        <tbody>
          {byRow.map((row, position) => (
            <tr key={position}>
              {row.map(each => {
                const at = index.byElement.get(each.element);
                const Tag = each.role === 'cell' ? 'td' : 'th';
                return (
                  <Tag
                    key={each.column}
                    scope={each.role === 'columnheader' ? 'col' : each.role === 'rowheader' ? 'row' : undefined}
                    rowSpan={each.rowSpan}
                    colSpan={each.colSpan}
                    data-role={each.role}
                    data-selected={selected === each}
                    data-labels={labels.has(each.element)}
                    data-hovered={at !== undefined && at.path === hovered}
                    onMouseEnter={() => onHover(at)}
                    onMouseLeave={() => onHover(undefined)}
                  >
                    <button type="button" className="tf-grid-cell" aria-current={selected === each || undefined} onClick={() => at && onPick(at)}>
                      <span className="tf-grid-role">{roleName(each.role)}</span>
                      <span className="tf-grid-text">{each.text}</span>
                    </button>
                  </Tag>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const Notes = ({ notes, label }: { notes: readonly string[]; label: string }) => notes.length > 0 ? (
  <ul className="tf-readers-notes" aria-label={label}>
    {notes.map((note, position) => <li key={position}>{note}</li>)}
  </ul>
) : null;

/** A line of a viewer's outline: a node of the tree it builds, as the view lists it. */
interface Line {
  key: string;
  role: string;
  text: string;
  /** What else the viewer says about it, in a few words: a heading's level, a description. */
  facts: string[];
  /** The tag it was made from; none for text and for what the viewer adds itself. */
  element?: PdfStructureElement;
  /** A table, whose rows are drawn as a grid and not listed. */
  table?: PdfStructureElement;
  under: Line[];
}

const rowRoles = new Set(['row', 'rowgroup', 'rowGroup']);

function firefoxLines(nodes: readonly ViewerNode[], path: string): Line[] {
  return nodes.flatMap((node, position): Line[] => {
    const { text, under } = viewerLine(node);
    if (node.role === 'text' && !text) return [];
    const table = node.role === 'table' ? node.element : undefined;
    return [{
      key: `${path}.${position}`,
      role: node.role,
      text,
      // A table's own line gives its size and its description.
      facts: table ? [] : [
        ...(node.level !== undefined ? [`level ${node.level}`] : []),
        ...(node.description !== undefined ? [`description: ${node.description}`] : []),
        ...(node.lang !== undefined ? [`language ${node.lang}`] : []),
      ],
      ...(node.element ? { element: node.element } : {}),
      ...(table ? { table } : {}),
      under: firefoxLines(table ? under.filter(child => !rowRoles.has(child.role)) : under, `${path}.${position}`),
    }];
  });
}

/** A static text that is all a node holds besides others like it: its text stands beside the node's role. */
const isPlainText = (node: ChromeNode): boolean => node.role === 'staticText' && !node.element && node.children.length === 0;

function chromeLines(nodes: readonly ChromeNode[], path: string): Line[] {
  return nodes.flatMap((node, position): Line[] => {
    const holds = node.children.some(child => !isPlainText(child));
    const text = squeeze(node.name ?? (holds ? '' : node.children.map(child => child.name ?? '').join(' ')));
    if (isPlainText(node) && !text) return [];
    const table = node.role === 'table' ? node.element : undefined;
    const under = holds ? node.children : [];
    return [{
      key: `${path}.${position}`,
      role: node.role,
      text,
      facts: node.description !== undefined ? [`description: ${node.description}`] : [],
      ...(node.element ? { element: node.element } : {}),
      ...(table ? { table } : {}),
      under: chromeLines(table ? under.filter(child => !rowRoles.has(child.role)) : under, `${path}.${position}`),
    }];
  });
}

/** The tags the lines were made from. */
function lineElements(lines: readonly Line[], into = new Set<PdfStructureElement>()): Set<PdfStructureElement> {
  for (const line of lines) {
    if (line.element) into.add(line.element);
    lineElements(line.under, into);
  }
  return into;
}

interface OutlineProps extends Picking {
  lines: readonly Line[];
  /** The tag whose line holds the selection: the selected tag's own, or that of the nearest tag above it with one. */
  current?: PdfStructureElement;
  /** What to say about the selected tag under that line. */
  detail?: ReactNode;
  /** A table's size beside its role, and its grid under its line. */
  tableFacts: (table: PdfStructureElement) => string;
  tableBlock: (table: PdfStructureElement) => ReactNode;
}

/** A viewer's tree as nested lines: each a role, its text and what else the viewer says. A line made from a tag selects it. */
function Outline({ lines, current, detail, tableFacts, tableBlock, index, hovered, onHover, onPick }: OutlineProps) {
  const render = (line: Line): ReactNode => {
    const at = line.element && index.byElement.get(line.element);
    const isCurrent = line.element !== undefined && line.element === current;
    const facts = line.table ? [tableFacts(line.table)] : line.facts;
    const content = (
      <>
        <span className="tf-role" data-heading={line.role === 'heading'}>{roleName(line.role)}</span>
        {line.text ? <>{' '}<span className="tf-text">{line.text}</span></> : null}
        {facts.map((fact, position) => <Fragment key={position}>{' '}<span className="tf-text" data-quiet="true">{fact}</span></Fragment>)}
      </>
    );
    return (
      <li key={line.key}>
        <div className="tf-row" data-selected={isCurrent} data-current={isCurrent} data-hovered={at !== undefined && at.path === hovered}>
          {at ? (
            <button type="button" className="tf-select" aria-current={isCurrent || undefined} onClick={() => onPick(at)} onMouseEnter={() => onHover(at)} onMouseLeave={() => onHover(undefined)}>{content}</button>
          ) : <span className="tf-select">{content}</span>}
        </div>
        {isCurrent && detail ? <div className="tf-details">{detail}</div> : null}
        {line.table ? tableBlock(line.table) : null}
        {line.under.length > 0 ? <ul>{line.under.map(render)}</ul> : null}
      </li>
    );
  };
  return <ul className="tf-outline">{lines.map(render)}</ul>;
}

/**
 * What the page draws besides its text, read when the view shows the page: Chrome's viewer goes by it. `read` while
 * it is read, `none` when it cannot be: the page's pdf.js has no `OPS`, or the reading failed.
 */
function useDrawn(read: Read, page: PdfStructurePage | undefined): 'read' | 'reading' | 'none' {
  const [done, setDone] = useState<{ read: Read; page: number; failed: boolean }>();
  useEffect(() => {
    if (!page || !read.ops || read.text.drawn.has(page.page)) return;
    let current = true;
    const finish = (failed: boolean) => { if (current) setDone({ read, page: page.page, failed }); };
    readDrawn(read.document, page, read.text, read.ops).then(drawn => finish(drawn === undefined), () => finish(true));
    return () => { current = false; };
  }, [read, page]);
  if (!page || !read.ops) return 'none';
  if (read.text.drawn.has(page.page)) return 'read';
  return done?.read === read && done.page === page.page && done.failed ? 'none' : 'reading';
}

/** A viewer's node for each tag that has one. */
function nodesByElement(nodes: readonly ViewerNode[], into = new Map<PdfStructureElement, ViewerNode>()): Map<PdfStructureElement, ViewerNode> {
  for (const node of nodes) {
    if (node.element) into.set(node.element, node);
    nodesByElement(node.children, into);
  }
  return into;
}

export interface ReadersViewProps extends Picking {
  read: Read;
  /** The page shown, from 1. */
  page: number;
  /** The path of the tag selected in the tree. */
  selected?: string;
  onPage: (page: number) => void;
}

/**
 * A page as two PDF viewers present it to a screen reader, one beside or under the other: the tree each builds from
 * the tags, as lines, with each table as a grid. Firefox's reads the tags as they are, with the role it gives each
 * and the headers it attaches to a cell; Chrome's tagged mode cuts the text into runs by glyph positions, so that
 * text can end up under another tag and a tag be gone. The selected tag is marked in both, with what each makes of
 * it. Models of the viewers' mappings (viewer.ts and viewer-chrome.ts), not readings of a browser.
 */
export function ReadersView({ read, index, page, selected, hovered, onPage, onHover, onPick }: ReadersViewProps) {
  const picking: Picking = { index, hovered, onHover, onPick };
  const root = useRef<HTMLElement>(null);
  const node = selected === undefined ? undefined : index.byPath.get(selected);
  const tags = node && node.page === page ? [node, ...ancestors(node).reverse()].map(each => each.element) : [];
  const structure = read.pages.find(each => each.page === page);
  const drawn = useDrawn(read, structure);

  const firefoxPages = useMemo(() => viewerTree(read.pages, read.text), [read]);
  const firefox = useMemo(() => {
    const nodes = firefoxPages.find(each => each.page === page)?.nodes ?? [];
    const lines = firefoxLines(nodes, 'f');
    return { lines, elements: lineElements(lines), byElement: nodesByElement(nodes), notes: structure ? viewerNotes(structure) : [] };
  }, [firefoxPages, structure, page]);
  const chrome = useMemo(() => {
    const built: ChromePage | undefined = structure && chromePage(structure, read.text);
    const lines = built ? chromeLines(built.nodes, 'c') : [];
    return { built, lines, elements: lineElements(lines), notes: built && structure ? chromeNotes(built, structure, read.text) : [] };
  }, [read, structure, drawn]);
  // Each table of the page as each viewer has it, made when its grid is first drawn.
  const tables = useMemo(() => ({ firefox: new Map<PdfStructureElement, ViewerTable>(), chrome: new Map<PdfStructureElement, ChromeTable>() }), [read, structure, drawn]);
  const firefoxTable = (table: PdfStructureElement): ViewerTable => {
    if (!tables.firefox.has(table)) tables.firefox.set(table, viewerTable(table, read.pages));
    return tables.firefox.get(table)!;
  };
  const chromeTableOf = (table: PdfStructureElement): ChromeTable => {
    if (!tables.chrome.has(table)) tables.chrome.set(table, chromeTable(table, read.pages, read.text, chrome.built));
    return tables.chrome.get(table)!;
  };

  // The selected tag's table, when the selection is in one, and its cell there as Firefox's viewer has it.
  const selectedTable = tableOf(node)?.element;
  const cellIn = (table: PdfStructureElement): ViewerCell | undefined =>
    table === selectedTable && node ? firefoxTable(table).cells.find(each => [...ancestors(node), node].some(above => above.element === each.element)) : undefined;

  useEffect(() => {
    root.current?.querySelectorAll('[data-current="true"]').forEach(line => line.scrollIntoView?.({ block: 'nearest' }));
  }, [selected, page, drawn]);

  const firefoxCurrent = tags.find(tag => firefox.elements.has(tag));
  const chromeCurrent = tags.find(tag => chrome.elements.has(tag));
  const pick = (element: PdfStructureElement) => {
    const at = index.byElement.get(element);
    return at ? <button type="button" className="tf-readers-pick" onClick={() => onPick(at)}>{quoted(element)}</button> : quoted(element);
  };

  // What each viewer makes of the selected tag, shown under the line that holds it. A tag in a table that the viewer
  // has as a table is told about under the table's grid instead.
  const firefoxDetail = (): ReactNode => {
    if (!node || tags.length === 0 || (selectedTable && firefox.elements.has(selectedTable))) return undefined;
    const at = firefox.byElement.get(node.element);
    const holder = firefoxCurrent && firefox.byElement.get(firefoxCurrent);
    const image = at?.role === 'figure' ? at.children.find(child => child.role === 'img') : undefined;
    return (
      <dl aria-label="The selected tag in Firefox’s viewer">
        <dt>{node.element.role}</dt>
        <dd>
          {at
            ? `Presented as: ${roleName(at.role)}${at.level !== undefined ? `, level ${at.level}` : ''}${at.label !== undefined ? `, named “${short(at.label)}”` : ''}${image ? `, with an image named “${short(image.label ?? '')}”` : ''}`
            : `No element of its own: the viewer gives this ${node.element.role} no role, and what it holds reads as part of ${holder ? `the ${roleName(holder.role).toLowerCase()} it is in` : 'the page'}`}
        </dd>
      </dl>
    );
  };
  const chromeDetail = (): ReactNode => {
    const built = chrome.built;
    if (!node || !built || tags.length === 0 || (selectedTable && chrome.elements.has(selectedTable))) return undefined;
    const tag = node.element;
    const at = built.byElement.get(tag);
    const strays = built.strays.get(tag) ?? [];
    const inside = (element: PdfStructureElement): boolean => element.children.some(child => built.strays.has(child) || inside(child));
    const place = at ? `Presented as: ${roleName(at.role)}${at.role !== 'staticText' && at.name ? `, named “${short(at.name)}”` : ''}${at.description !== undefined ? `, description “${short(at.description)}”` : ''}`
      : tag.role === 'Part' || tag.role === 'Div' ? 'Passed over: Chrome reads what it holds in its place'
        : strays.length > 0 ? 'Not in the tree: its text is read with another tag'
          : inside(tag) ? 'Not in the tree: the text in it is read with other tags'
            : tag.role === 'Figure' && built.drawnRead && (read.text.content.get(tag)?.length ?? 0) > 0 ? 'Not in the tree: it is drawn as paths, and Chrome keeps a figure only for an image'
              : 'Not in the tree: nothing is drawn in it';
    return (
      <dl aria-label="The selected tag in Chrome’s viewer">
        <dt>{tag.role}</dt>
        <dd>{place}</dd>
        {strays.map((stray, position) => (
          <div key={position} className="tf-readers-stray">
            <dt>“{short(stray.text)}”</dt>
            <dd>{stray.into ? <>read with {pick(stray.into)}</> : 'read in a paragraph of its own'}{stray.afterLink ? ', after the link before it ends' : ''}</dd>
          </div>
        ))}
      </dl>
    );
  };

  const firefoxBlock = (element: PdfStructureElement): ReactNode => {
    const table = firefoxTable(element);
    const grid = table.cells.map(each => ({ ...each, text: shown(each.element) }));
    const cell = cellIn(element);
    return (
      <div className="tf-readers-table">
        <Grid rows={table.rows} cells={grid} selected={grid.find(each => each.element === cell?.element)} labels={new Set(cell?.attached)} {...picking} />
        {cell ? (
          <dl className="tf-readers-cell" aria-label="Selected cell">
            <dt>Presented as</dt>
            <dd>{roleName(cell.role)}, row {cell.row + 1}, column {cell.column + 1}{cell.rowSpan > 1 ? `, ${cell.rowSpan} rows` : ''}{cell.colSpan > 1 ? `, ${cell.colSpan} columns` : ''}</dd>
            <dt>Headers the PDF names</dt>
            <dd>{listed(cell.named)}</dd>
            <dt>Headers the viewer attaches</dt>
            <dd>{listed(cell.attached)}</dd>
          </dl>
        ) : <p className="tf-banner" data-tone="quiet">Select a cell to see the headers the viewer attaches to it.</p>}
        <Notes notes={table.notes} label="What stands out in this table" />
      </div>
    );
  };
  const chromeBlock = (element: PdfStructureElement): ReactNode => {
    const table = chromeTableOf(element);
    const grid = table.cells.map(each => ({ ...each, rowSpan: 1, colSpan: 1 }));
    const cell = cellIn(element);
    const chromeCell = cell && (table.cells.find(each => each.element === cell.element) ?? table.dropped.get(cell.element));
    return (
      <div className="tf-readers-table">
        <Grid rows={table.rows} cells={grid} selected={grid.find(each => each.element === chromeCell?.element)} labels={new Set()} {...picking} />
        {cell ? (
          <dl className="tf-readers-cell" aria-label="Selected cell">
            <dt>Presented as</dt>
            <dd>{chromePlace(cell, chromeCell, table.outside.get(cell.element))}</dd>
            {chromeCell && chromeCell.element === cell.element && chromeCell.absorbed.length > 0 ? (
              <>
                <dt>Holds the text of</dt>
                <dd>{listed(chromeCell.absorbed)}</dd>
              </>
            ) : null}
            <dt>Headers the PDF names</dt>
            <dd>{cell.named.length > 0 ? `${listed(cell.named)}: not read, as Chrome ignores /Headers` : 'None'}</dd>
          </dl>
        ) : <p className="tf-banner" data-tone="quiet">Select a cell to see where Chrome puts it.</p>}
        <Notes notes={table.notes} label="What stands out in this table" />
      </div>
    );
  };
  const firefoxFacts = (element: PdfStructureElement) => {
    const table = firefoxTable(element);
    return `${size(table.rows, table.columns)}${element.summary?.trim() ? ` · description: ${element.summary}` : ''}`;
  };
  const chromeFacts = (element: PdfStructureElement) => {
    const table = chromeTableOf(element);
    const tagged = firefoxTable(element);
    return `${size(table.rows, table.columns)}${table.rows !== tagged.rows || table.columns !== tagged.columns ? ` · ${size(tagged.rows, tagged.columns)} in the tags` : ''}`;
  };

  const pages = read.pages.length;
  return (
    <section ref={root} className="tf-readers" aria-label="Readers">
      <p className="tf-readers-lead">
        {'Valid tags can still be read wrong: a screen reader gets what the PDF viewer builds from them. '
          + 'Below is what Firefox’s viewer and Chrome’s tagged mode build from this page, modelled, not read from a browser. '
          + 'Expect gaps: both drop or change some of what you tagged, and Chrome reads tags only behind its PdfTags flag, off by default. '
          + 'Read why: '}
        <a href={article.url} target="_blank" rel="noopener noreferrer">{article.title}</a>
        .
      </p>
      {pages > 1 ? (
        <div className="tf-page-bar">
          <button type="button" className="tf-page-step" aria-label="Previous page" disabled={page <= 1} onClick={() => onPage(page - 1)}>‹</button>
          <span>Page {page} of {pages}</span>
          <button type="button" className="tf-page-step" aria-label="Next page" disabled={page >= pages} onClick={() => onPage(page + 1)}>›</button>
        </div>
      ) : null}
      <div className="tf-readers-viewers">
        <section className="tf-reader" role="region" aria-label="The page as Firefox’s viewer presents it">
          <h3 className="tf-reader-name">Firefox</h3>
          {firefox.lines.length === 0 ? <p className="tf-banner" data-tone="quiet">No structure on this page: the viewer has only its text.</p> : (
            <Outline lines={firefox.lines} current={firefoxCurrent} detail={firefoxDetail()} tableFacts={firefoxFacts} tableBlock={firefoxBlock} {...picking} />
          )}
          {node && tags.length > 0 && !firefoxCurrent ? <div className="tf-details">{firefoxDetail()}</div> : null}
          <Notes notes={firefox.notes} label="What stands out on this page" />
        </section>
        <section className="tf-reader" role="region" aria-label="The page as Chrome’s viewer presents it">
          <h3 className="tf-reader-name">
            Chrome, tagged mode
            {drawn === 'reading' ? <span className="tf-reading" role="status">Reading what the page draws…</span> : null}
          </h3>
          {drawn === 'none' ? (
            <p className="tf-banner" data-tone="quiet">What the page draws besides its text was not read, so a figure without text is taken to be an image, where Chrome drops one drawn as paths.</p>
          ) : null}
          {chrome.lines.length === 0 ? <p className="tf-banner" data-tone="quiet">Nothing in Chrome’s tree for this page: no text is left to its tags.</p> : (
            <Outline lines={chrome.lines} current={chromeCurrent} detail={chromeDetail()} tableFacts={chromeFacts} tableBlock={chromeBlock} {...picking} />
          )}
          {node && tags.length > 0 && !chromeCurrent ? <div className="tf-details">{chromeDetail()}</div> : null}
          <Notes notes={chrome.notes} label="What stands out on this page" />
        </section>
      </div>
    </section>
  );
}

/** Where Chrome has the selected cell: its role and place, or why it is not in the tree. */
function chromePlace(cell: ViewerCell, chromeCell: ChromeCell | undefined, outside: PdfStructureElement | undefined): string {
  if (outside) return `Not in the tree: its text is read with ${quoted(outside)}, outside the table`;
  if (!chromeCell) return 'Not in the tree: nothing is drawn in it';
  if (chromeCell.element !== cell.element) return `Not in the tree: its text ran into ${quoted(chromeCell.element)}`;
  return `${roleName(chromeCell.role)}, row ${chromeCell.row + 1}, column ${chromeCell.column + 1}`;
}
