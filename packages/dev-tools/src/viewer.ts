// What Firefox's PDF viewer (pdf.js) builds from a PDF's tags for a screen reader: a model of its mapping, written
// from pdf.js's structure tree layer (web/struct_tree_layer_builder.js, pdf.js 6.3) and checked against the real
// viewer in tests/browser/reader-tree.spec.ts. It is one viewer's side only. Other viewers map the same tags
// differently, and a screen reader adds wording of its own.
//
// The viewer builds an element for each tag, with the ARIA role of its table, and hangs the page's text on it. Three
// things do not come from the tag alone. A link is the link annotation's own element, which takes the tag's text and
// leaves the tag without a role. A figure with alt text and a box whose first kid is its drawing gets an image element
// in its place on the page, named by the alt text, and nothing else of the tag is read. And a tag without a role is not
// there: what is under it stands in its place, text included.
//
// Not modelled: a Formula, which the viewer turns into MathML; an annotation under a tag other than Link, such as a
// form field's; and the abbreviation of a header cell (`/Short`).
// Internal: the structure panel bundles it. Nothing here loads pdf.js.
import type { PdfKid, PdfStructureElement, PdfStructurePage, PdfText } from './structure.js';

/** A node of the tree the viewer presents: an element with an ARIA role, or text that stands between such elements. */
export interface ViewerNode {
  /** The ARIA role; `text` for text, `img` for the image the viewer stands in a figure. */
  role: string;
  /** The tag it was made from; none for text and for a figure's image. */
  element?: PdfStructureElement;
  /** A text node's text, as drawn. */
  text?: string;
  /** A heading's level. */
  level?: number;
  /** The viewer's label for it: its alt text, when its role may have a name. */
  label?: string;
  /** A table's summary, or alt text on a role that may not have a name. */
  description?: string;
  /** What else of the tag the viewer passes on. */
  lang?: string;
  rowSpan?: number;
  colSpan?: number;
  /** The header cells the viewer says describe a cell, in the viewer's order. */
  describedBy: PdfStructureElement[];
  children: ViewerNode[];
}

// pdf.js's PDF_ROLE_TO_HTML_ROLE; a role it gives no ARIA role is left out, and its children stand in its place. So is
// NonStruct, which it gives the role `none`: an element that is not there.
const roles: Record<string, string> = {
  Part: 'group', Art: 'article', Sect: 'group', Div: 'group', BlockQuote: 'blockquote', Aside: 'note', P: 'paragraph',
  H: 'heading', FENote: 'note', Sub: 'group', Em: 'emphasis', Strong: 'strong', Note: 'note', Code: 'code', Link: 'link', Annot: 'note',
  Form: 'form', L: 'list', LI: 'listitem', Table: 'table', TR: 'row', TH: 'columnheader', TD: 'cell', THead: 'rowgroup', TBody: 'rowgroup',
  TFoot: 'rowgroup', Caption: 'caption', Figure: 'figure',
};
// Roles ARIA gives no name: alt text on one becomes a description.
const unnamed = new Set(['caption', 'code', 'emphasis', 'generic', 'none', 'paragraph', 'strong']);

/** The elements with an id on the pages, first one first: a table's cells are listed on each of its pages. */
function elementsById(pages: readonly PdfStructurePage[]): Map<string, PdfStructureElement> {
  const byId = new Map<string, PdfStructureElement>();
  const visit = (element: PdfStructureElement) => {
    if (element.id !== undefined && !byId.has(element.id)) byId.set(element.id, element);
    element.children.forEach(visit);
  };
  for (const { elements } of pages) elements.forEach(visit);
  return byId;
}

/**
 * The header cells the viewer attaches to a cell: the ones its `/Headers` names, each followed by that header's own
 * headers, and so on. So a data cell under a row header also gets what labels the row header.
 */
export function attachedHeaders(element: PdfStructureElement, byId: ReadonlyMap<string, PdfStructureElement>): PdfStructureElement[] {
  const attached: PdfStructureElement[] = [];
  const visited = new Set<string>();
  const pending = [...element.headers ?? []].reverse();
  while (pending.length > 0) {
    const id = pending.pop()!;
    if (visited.has(id)) continue;
    visited.add(id);
    const header = byId.get(id);
    if (header?.role !== 'TH') continue;
    attached.push(header);
    for (let index = (header.headers?.length ?? 0) - 1; index >= 0; index -= 1) pending.push(header.headers![index]);
  }
  return attached;
}

/** The role the viewer gives a header or data cell. `parents` are the tags above it, nearest last. */
function cellRole(element: PdfStructureElement, parents: readonly PdfStructureElement[]): string {
  if (element.role !== 'TH') return 'cell';
  if (element.scope === 'Row') return 'rowheader';
  if (element.scope === 'Column') return 'columnheader';
  return parents.at(-1)?.role === 'TR' && parents.at(-2)?.role === 'TBody' ? 'rowheader' : 'columnheader';
}

/** What the tags are read against: the header cells by id, the document as drawn, and each marked-content section's text. */
interface Reading { byId: ReadonlyMap<string, PdfStructureElement>; drawn: PdfText; textById: ReadonlyMap<string, string> }

/** The text of each marked-content section, as structure.ts puts an element's text together. */
function sectionTexts(drawn: PdfText): Map<string, string> {
  const textById = new Map<string, string>();
  for (const pieces of drawn.pieces.values()) {
    for (const { id, text, eol } of pieces) if (id !== undefined) textById.set(id, (textById.get(id) ?? '') + text + (eol ? ' ' : ''));
  }
  return textById;
}

const textNode = (text: string): ViewerNode => ({ role: 'text', text, describedBy: [], children: [] });

/** The nodes with text that follows text run together, as a screen reader gets one stretch of text. */
function joined(nodes: readonly ViewerNode[]): ViewerNode[] {
  const out: ViewerNode[] = [];
  for (const node of nodes) {
    const before = out.at(-1);
    if (node.role === 'text' && before?.role === 'text') out[out.length - 1] = textNode(before.text! + node.text!);
    else out.push(node);
  }
  return out;
}

function toViewer(element: PdfStructureElement, parents: PdfStructureElement[], reading: Reading): ViewerNode[] {
  const { byId, drawn, textById } = reading;
  // Tags that were not read with the document as drawn have their text as one piece, when they have no tags under them.
  const kids: PdfKid[] = drawn.kids.get(element)
    ?? (element.children.length > 0 ? element.children.map(child => ({ element: child })) : [{ content: '' }]);
  const textOf = (id: string) => (drawn.kids.has(element) ? textById.get(id) ?? '' : element.text);
  const alt = element.alt;

  // `#addImageInTextLayer`: the image stands in the figure's place on the page, and the walk stops there.
  const [first] = kids;
  if (element.role === 'Figure' && alt && drawn.boxed.has(element) && first && 'content' in first) {
    return [{ role: 'figure', element, describedBy: [], children: [{ role: 'img', label: alt, describedBy: [], children: [] }] }];
  }

  const level = /^H(\d+)$/.exec(element.role)?.[1];
  let role: string | undefined = level !== undefined ? 'heading' : roles[element.role];
  if (element.role === 'TH' || element.role === 'TD') role = cellRole(element, parents);
  else if (element.role === 'Caption' && parents.at(-1)?.role !== 'Table' && parents.at(-1)?.role !== 'Figure') role = undefined;

  const annotations = kids.filter(kid => 'annotation' in kid).length;
  // A Link with one annotation: the annotation's element is the link and owns the rest of the tag, whose own element
  // loses its role (`getAriaAttributes` with link ownership, as Firefox's viewer asks for it).
  const owned = element.role === 'Link' && annotations === 1;
  parents.push(element);
  const children = joined(kids.flatMap((kid): ViewerNode[] => {
    if ('element' in kid) return toViewer(kid.element, parents, reading);
    if ('content' in kid) return [textNode(textOf(kid.content))];
    // An annotation's element under a Link that keeps its role is a link of its own, named by the alt text.
    return element.role === 'Link' && !owned ? [{ role: 'link', ...(alt !== undefined ? { label: alt } : {}), describedBy: [], children: [] }] : [];
  }));
  parents.pop();
  if (owned) return [{ role: 'link', element, ...(alt !== undefined ? { label: alt } : {}), describedBy: [], children }];
  if (role === undefined) return children;
  // Alt text goes to the annotations a tag holds, when it holds any, and not to the tag's own element.
  const named = !unnamed.has(role);
  const description = element.summary ?? (!named && annotations === 0 ? alt : undefined);
  return [{
    role,
    element,
    ...(level !== undefined ? { level: Number(level) } : {}),
    ...(named && annotations === 0 && alt !== undefined ? { label: alt } : {}),
    ...(description !== undefined ? { description } : {}),
    ...(element.lang !== undefined ? { lang: element.lang } : {}),
    ...(element.rowSpan !== undefined ? { rowSpan: element.rowSpan } : {}),
    ...(element.colSpan !== undefined ? { colSpan: element.colSpan } : {}),
    describedBy: attachedHeaders(element, byId),
    children,
  }];
}

/**
 * Each page's structure as the viewer builds it. `drawn` is what `readDocument` collects with the pages (from
 * `collectText`): the text each tag holds and where, which the tags alone do not say.
 */
export function viewerTree(pages: readonly PdfStructurePage[], drawn: PdfText): { page: number; nodes: ViewerNode[] }[] {
  const reading: Reading = { byId: elementsById(pages), drawn, textById: sectionTexts(drawn) };
  return pages.map(({ page, elements }) => ({ page, nodes: joined(elements.flatMap(element => toViewer(element, [], reading))) }));
}

const squeeze = (text: string) => text.replace(/\s+/g, ' ').trim();
const nameOf = (node: ViewerNode): string => node.text ?? node.label ?? node.children.map(nameOf).join('');

/**
 * A node on one line: the text beside its role, and the nodes to list under it. An element that holds text only has
 * that text beside its role; one that holds other elements has its text under it, between them, as text nodes, and
 * beside its role only its label. Text that is all whitespace is left out.
 */
export function viewerLine(node: ViewerNode): { text: string; under: ViewerNode[] } {
  if (node.role === 'text') return { text: squeeze(node.text ?? ''), under: [] };
  const holds = node.children.some(child => child.role !== 'text');
  return {
    text: node.label !== undefined ? squeeze(node.label) : holds ? '' : squeeze(nameOf(node)),
    under: holds ? node.children.filter(child => child.role !== 'text' || squeeze(child.text ?? '') !== '') : [],
  };
}

/**
 * The viewer's structure as indented lines, in the form `readerTree` of tests/browser reads out of the real viewer:
 * a role, its text in quotes, then in brackets what else the viewer says about it. An element that holds other
 * elements has its text listed under it, between them, as `text` lines. A page without structure reads
 * `no structure`.
 */
export function viewerOutline(pages: readonly PdfStructurePage[], drawn: PdfText): string {
  const lines: string[] = [];
  const write = (node: ViewerNode, depth: number) => {
    const indent = '  '.repeat(depth);
    const { text, under } = viewerLine(node);
    if (node.role === 'text') {
      lines.push(`${indent}text ${JSON.stringify(text)}`);
      return;
    }
    const notes = [
      ...(node.colSpan !== undefined ? [`colspan "${node.colSpan}"`] : []),
      ...(node.describedBy.length > 0 ? [`described by ${node.describedBy.map(header => JSON.stringify(squeeze(header.alt ?? header.text))).join(', ')}`] : []),
      ...(node.description !== undefined ? [`description ${JSON.stringify(node.description)}`] : []),
      ...(node.level !== undefined ? [`level "${node.level}"`] : []),
      ...(node.rowSpan !== undefined ? [`rowspan "${node.rowSpan}"`] : []),
      ...(node.lang !== undefined ? [`lang ${JSON.stringify(node.lang)}`] : []),
    ];
    lines.push(`${indent}${node.role}${text ? ` ${JSON.stringify(text)}` : ''}${notes.length > 0 ? ` [${notes.join('; ')}]` : ''}`);
    for (const child of under) write(child, depth + 1);
  };
  const tree = viewerTree(pages, drawn);
  for (const { page, nodes } of tree) {
    if (tree.length > 1) lines.push(`page ${page}`);
    const depth = tree.length > 1 ? 1 : 0;
    if (!nodes.some(node => node.role !== 'text')) lines.push(`${'  '.repeat(depth)}no structure`);
    else for (const node of nodes) write(node, depth);
  }
  return lines.join('\n');
}

/** A cell of a table as the viewer presents it, and where it sits. */
export interface ViewerCell {
  element: PdfStructureElement;
  role: 'columnheader' | 'rowheader' | 'cell';
  /** Its row and column, from 0, and how many of each it covers. */
  row: number;
  column: number;
  rowSpan: number;
  colSpan: number;
  /** The header cells its `/Headers` names, in the PDF's order. */
  named: PdfStructureElement[];
  /** The header cells the viewer attaches to it: the named ones and their own headers. */
  attached: PdfStructureElement[];
}

export interface ViewerTable {
  element: PdfStructureElement;
  rows: number;
  columns: number;
  cells: ViewerCell[];
  /** What stands out in how the viewer presents this table, as sentences. */
  notes: string[];
}

const quote = (text: string) => `“${text.length > 40 ? `${text.slice(0, 37)}…` : text}”`;

/**
 * What stands out in how the viewer presents a page's tags, as sentences, apart from its tables (`viewerTable` has
 * those): a caption that is no caption to it, and a formula, which this model does not follow the viewer on.
 */
export function viewerNotes({ elements }: PdfStructurePage): string[] {
  const captions: PdfStructureElement[] = [];
  let formula = false;
  const visit = (element: PdfStructureElement, parent?: PdfStructureElement) => {
    if (element.role === 'Caption' && parent?.role !== 'Table' && parent?.role !== 'Figure') captions.push(element);
    if (element.role === 'Formula') formula = true;
    for (const child of element.children) visit(child, element);
  };
  for (const element of elements) visit(element);
  const notes: string[] = [];
  if (captions.length > 0) notes.push(`${captions.slice(0, 3).map(caption => quote(caption.text)).join(', ')}${captions.length > 3 ? ` and ${captions.length - 3} more` : ''} (Caption) read${captions.length === 1 ? 's' : ''} as plain text: ${captions.length === 1 ? 'it is' : 'they are'} not right under a Table or a Figure.`);
  if (formula) notes.push('A Formula is shown here as its text: the viewer itself makes MathML of it.');
  return notes;
}

/**
 * A table as the viewer presents it: each cell's role, place and headers. `pages` are all the pages read, for the
 * header cells that other cells name. Cells are placed row by row, each in the first free column, as a browser
 * places the cells of a table with spans.
 */
export function viewerTable(table: PdfStructureElement, pages: readonly PdfStructurePage[]): ViewerTable {
  const byId = elementsById(pages);
  const cells: ViewerCell[] = [];
  const taken = new Set<string>();
  let rows = 0;
  let columns = 0;
  const visit = (element: PdfStructureElement, parents: PdfStructureElement[]) => {
    for (const child of element.children) {
      // A table inside a cell is a table of its own.
      if (child.role === 'Table') continue;
      if (child.role === 'TR') {
        let column = 0;
        for (const cell of child.children) {
          if (cell.role !== 'TH' && cell.role !== 'TD') continue;
          while (taken.has(`${rows}:${column}`)) column += 1;
          const rowSpan = cell.rowSpan ?? 1;
          const colSpan = cell.colSpan ?? 1;
          for (let down = 0; down < rowSpan; down += 1) for (let across = 0; across < colSpan; across += 1) taken.add(`${rows + down}:${column + across}`);
          cells.push({
            element: cell,
            role: cellRole(cell, [...parents, element, child]) as ViewerCell['role'],
            row: rows,
            column,
            rowSpan,
            colSpan,
            named: (cell.headers ?? []).flatMap(id => byId.get(id) ?? []),
            attached: attachedHeaders(cell, byId),
          });
          column += colSpan;
          columns = Math.max(columns, column);
        }
        rows += 1;
      } else visit(child, [...parents, element]);
    }
  };
  visit(table, []);
  for (const cell of cells) rows = Math.max(rows, cell.row + cell.rowSpan);

  const notes: string[] = [];
  const headers = cells.filter(cell => cell.role !== 'cell');
  const data = cells.filter(cell => cell.role === 'cell');
  if (headers.length === 0) notes.push('No header cells: every cell is presented alone, with nothing to say which row or column it belongs to.');
  else if (data.length > 0 && data.every(cell => cell.attached.length === 0)) notes.push('No cell names its headers (/Headers), so the viewer attaches none: a screen reader is left to work them out from the rows and columns.');
  const extra = cells.find(cell => cell.attached.length > cell.named.length);
  if (extra) {
    const added = extra.attached.filter(header => !extra.named.includes(header));
    notes.push(`The viewer adds a header’s own headers to the cells it labels: ${quote(extra.element.text)} names ${extra.named.length} and gets ${extra.attached.length} (${added.map(header => quote(header.text)).join(', ')} added). A screen reader may read the extra ones on every cell.`);
  }
  const blank = cells.find(cell => cell.attached.some(header => header.text === '' && header.alt === undefined));
  if (blank) notes.push(`A header cell without text labels ${quote(blank.element.text)} and the cells like it. If it is the empty corner of the table, a data cell there (pdf.data-cell) takes it out.`);
  if (table.summary?.trim()) notes.push('The summary is presented as the table’s description.');
  return { element: table, rows, columns, cells, notes };
}
