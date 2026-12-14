// The structure tree, as a screen reader gets it, and the rules that read it. Internal: `@typfolio/dev-tools/pdf`
// exports the public part, and the structure panel bundles it. Nothing here loads pdf.js; callers pass a document.
import { TypstPdfError } from '@typfolio/core';

/** One structure element (tag), as a screen reader gets it. */
export interface PdfStructureElement {
  /** The role after pdf.js resolves the file's `/RoleMap`: `Document`, `H1`, `P`, `Table`, `TH`, `Figure`, … */
  role: string;
  /** The text drawn in the element and its children on this page, whitespace collapsed; empty when there is none. */
  text: string;
  /** The element's `/Alt`. */
  alt?: string;
  /** The element's `/Lang`. */
  lang?: string;
  /** A `Table`'s `/Summary`: what the table is about, for a reader who cannot see it. */
  summary?: string;
  /** A `TH`'s `/Scope`: whether it labels its row, its column or both. */
  scope?: 'Row' | 'Column' | 'Both';
  /** A `TH`'s `/ID`, which other cells' `headers` name. */
  id?: string;
  /** A `TH` or `TD`'s `/Headers`: the `id` of each header cell that labels it. */
  headers?: string[];
  /** A `TH` or `TD`'s `/RowSpan` and `/ColSpan`: the rows and columns it covers, when more than one. */
  rowSpan?: number;
  colSpan?: number;
  children: PdfStructureElement[];
}

/**
 * One page's part of the structure tree: the elements with content on the page and their parents. Like pdf.js, it
 * lists every row of a table and every item of a list that has content on the page, so a screen reader knows their
 * size; a row or item drawn on another page is there with no text.
 */
export interface PdfStructurePage {
  /** The page number, from 1. */
  page: number;
  /** The top of the page's tree, usually one `Document`; empty for a page without tags. */
  elements: PdfStructureElement[];
}


export type PdfStructureWarningKind = 'untagged' | 'no-headings' | 'heading-skips-level' | 'figure-without-alt' | 'table-without-headers';

export interface PdfStructureWarning {
  kind: PdfStructureWarningKind;
  /** The page it is on; absent for a problem with the whole document. */
  page?: number;
  /** The element it is about, from the pages given; absent for a problem with the whole document. */
  element?: PdfStructureElement;
  message: string;
}

/**
 * The part of a pdf.js document (`PDFDocumentProxy`, from the Node or the browser build) that `readStructure`
 * reads, so a page that already has pdf.js can pass its own document.
 */
export interface PdfStructureSource {
  numPages: number;
  getPage(number: number): Promise<{
    getStructTree(): Promise<unknown>;
    getTextContent(options: { includeMarkedContent: boolean }): Promise<{ items: unknown[] }>;
  }>;
}

// The part of pdf.js output read here.
interface PdfJsStructNode { type?: string; id?: string; role?: string; alt?: string; lang?: string; bbox?: unknown; summary?: string; scope?: string; structId?: string; headers?: unknown; rowSpan?: unknown; colSpan?: unknown; children?: PdfJsStructNode[] }
interface PdfJsTextItem { str?: string; hasEOL?: boolean; type?: string; id?: string | null; tag?: string | null; transform?: number[]; width?: number; height?: number; fontName?: string }
// More of a pdf.js page, read only when the text as drawn is collected, and only where the page has it.
interface PdfJsDrawnPage {
  getAnnotations?(): Promise<{ subtype?: string; rect?: unknown; url?: unknown; unsafeUrl?: unknown; dest?: unknown }[]>;
  getOperatorList?(): Promise<{ fnArray: ArrayLike<number>; argsArray: ArrayLike<unknown> }>;
}

/** A rectangle on a page in PDF units, origin at the bottom left: `[left, bottom, right, top]`. */
export type PdfRect = [number, number, number, number];

/** Where each element's content is drawn on its page; an element without drawn content has no entry. */
export type PdfElementBoxes = WeakMap<PdfStructureElement, PdfRect>;

/**
 * A piece of a page's text as pdf.js gives it: its text, where it is drawn, its font, and the marked-content section
 * it is in. For the models of viewers that lay the text out from the glyphs rather than from the tags (Chrome's).
 */
export interface PdfTextPiece {
  /** The id of the innermost marked-content section with an id; none for an artifact or for text outside the tags. */
  id?: string;
  text: string;
  /** The baseline origin and the advance, in PDF units; `height` is the font size as drawn. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** The text's rotation in radians, counterclockwise; 0 for upright text. */
  angle: number;
  /** pdf.js's name for the font. */
  font: string;
  /** Whether a line ends after it. */
  eol: boolean;
}

/**
 * A kid of an element, in the tags' order: a child element, a marked-content section of its own content (by id), or
 * an annotation it holds, such as a link's (by pdf.js's id for it).
 */
export type PdfKid = { element: PdfStructureElement } | { content: string } | { annotation: string };

/**
 * What a page draws besides its text pieces, read from pdf.js's operator list of the page (`readDrawn`): what the
 * text pieces do not say and a viewer that lays the page out from its glyphs goes by.
 */
export interface PdfDrawn {
  /** The marked-content sections an image is drawn in, on the page itself and not inside a form. */
  images: Set<string>;
  /**
   * The marked-content sections with a space glyph drawn right before their first other glyph, each with the
   * section that space is in (itself, the one before, or none): pdf.js's text does not tell a space glyph from a gap.
   */
  spaces: Map<string, string | undefined>;
}

/**
 * A document as drawn, to collect while its pages are read: what the models of the viewers need besides the tags, as
 * a viewer builds its tree from the two together.
 */
export interface PdfText {
  /** Each page's text in drawing order, by page number. */
  pieces: Map<number, PdfTextPiece[]>;
  /** The marked-content sections that hold each element's own content (not its children's), in the element's order. */
  content: WeakMap<PdfStructureElement, string[]>;
  /** Each element's kids, in the tags' order. */
  kids: WeakMap<PdfStructureElement, PdfKid[]>;
  /** The elements with a `/BBox`, as a figure has. */
  boxed: WeakSet<PdfStructureElement>;
  /** Where each page's link annotations are, in the page's order, by page number. */
  links: Map<number, PdfRect[]>;
  /** What each page draws besides its text, by page number: there for the pages `readDrawn` has read, and no others. */
  drawn: Map<number, PdfDrawn>;
}

/** An empty `PdfText` for `readDocument` to fill. */
export const collectText = (): PdfText => ({ pieces: new Map(), content: new WeakMap(), kids: new WeakMap(), boxed: new WeakSet(), links: new Map(), drawn: new Map() });

/** One page's part of `PdfText`, as `pageStructure` collects it: the document's `PdfText` and the page's number. */
export interface PdfPageText {
  text: PdfText;
  page: number;
}

function toPiece({ str, transform, width, height, fontName, hasEOL }: PdfJsTextItem, id: string | undefined): PdfTextPiece | undefined {
  if (!Array.isArray(transform) || transform.length < 6) return undefined;
  const [a, b, , , x, y] = transform;
  return {
    ...(id !== undefined ? { id } : {}),
    text: str ?? '',
    x,
    y,
    width: typeof width === 'number' && Number.isFinite(width) ? width : 0,
    height: typeof height === 'number' && Number.isFinite(height) ? height : 0,
    angle: Math.atan2(b, a),
    font: typeof fontName === 'string' ? fontName : '',
    eol: hasEOL === true,
  };
}

const union = (a: PdfRect | undefined, b: PdfRect | undefined): PdfRect | undefined =>
  !a ? b : !b ? a : [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];

// The box of a run of text: pdf.js gives its baseline origin, its advance and its font size. The share of the font
// size above and below the baseline is an estimate that fits Latin text; upright text only.
function textRect({ str, transform, width, height }: PdfJsTextItem): PdfRect | undefined {
  if (!str?.trim() || !Array.isArray(transform) || typeof width !== 'number' || typeof height !== 'number' || !(width > 0) || !(height > 0)) return undefined;
  const [, , , , x, y] = transform;
  return [x, y - height * 0.22, x + width, y + height * 0.8];
}

/** What pdf.js's `getMarkInfo()` resolves to. */
export type PdfMarkInfo = { Marked?: boolean } | Map<string, unknown> | null;

/** The catalog's `/MarkInfo /Marked` is true. */
export const isMarked = (markInfo: PdfMarkInfo): boolean =>
  (markInfo instanceof Map ? markInfo.get('Marked') : markInfo?.Marked) === true;


export const headingLevel = (role: string): number | undefined => {
  const match = /^H([1-6])?$/.exec(role);
  return match ? Number(match[1] ?? 0) : undefined;
};

/**
 * The text of each marked-content section that has an id, by id. Text goes to its innermost section with an id;
 * an artifact's text (a running header, a page number) goes to none, as a screen reader skips it.
 */
function textByContentId(items: readonly PdfJsTextItem[], rects?: Map<string, PdfRect>, pieces?: PdfTextPiece[]): Map<string, string> {
  const byId = new Map<string, string>();
  const open: (string | null)[] = [];
  for (const item of items) {
    if (item.type === 'beginMarkedContentProps' || item.type === 'beginMarkedContent') {
      const own = typeof item.id === 'string' && item.id ? item.id : undefined;
      open.push(own ?? (item.tag === 'Artifact' ? null : open.at(-1) ?? null));
    } else if (item.type === 'endMarkedContent') open.pop();
    else if (typeof item.str === 'string') {
      const id = open.at(-1);
      if (id) byId.set(id, (byId.get(id) ?? '') + item.str + (item.hasEOL ? ' ' : ''));
      const rect = id && rects ? union(rects.get(id), textRect(item)) : undefined;
      if (id && rect) rects!.set(id, rect);
      const piece = pieces && toPiece(item, id ?? undefined);
      if (piece) pieces!.push(piece);
    }
  }
  return byId;
}

// Inline roles (ISO 32000-1 14.8.4.4, and PDF 2.0's Em, Strong and Sub): their text runs on with the text around
// them, where a block element's text is a separate run.
const inlineRoles = new Set(['Span', 'Quote', 'Note', 'Reference', 'BibEntry', 'Code', 'Link', 'Annot', 'Ruby', 'RB', 'RT', 'RP', 'Warichu', 'WT', 'WP', 'Em', 'Strong', 'Sub']);

const isElement = (node: PdfJsStructNode): boolean => typeof node.role === 'string';
const isSpan = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value > 1;

/** Where an element is drawn, to collect while its page is read: the text positions by content id, and the boxes. */
interface Placement { rects: Map<string, PdfRect>; boxes: PdfElementBoxes }

// An element's `/BBox`, as a figure has. pdf.js gives a `/Width` and `/Height` without a position as a box at the
// origin, which is not a place on the page.
function ownBox(bbox: unknown): PdfRect | undefined {
  if (!Array.isArray(bbox) || bbox.length !== 4 || !bbox.every(value => typeof value === 'number' && Number.isFinite(value))) return undefined;
  const [left, bottom, right, top] = bbox as PdfRect;
  return (left === 0 && bottom === 0) || !(right > left) || !(top > bottom) ? undefined : [left, bottom, right, top];
}

function toElement(node: PdfJsStructNode, textById: Map<string, string>, placement?: Placement, text?: PdfText): { element: PdfStructureElement; raw: string; box?: PdfRect } {
  const children: PdfStructureElement[] = [];
  const content: string[] = [];
  const kids: PdfKid[] = [];
  let raw = '';
  let box = placement ? ownBox(node.bbox) : undefined;
  for (const child of node.children ?? []) {
    if (isElement(child)) {
      const built = toElement(child, textById, placement, text);
      children.push(built.element);
      kids.push({ element: built.element });
      raw += inlineRoles.has(built.element.role) ? built.raw : ` ${built.raw} `;
      box = union(box, built.box);
    } else if (child.type === 'content' && typeof child.id === 'string') {
      raw += textById.get(child.id) ?? '';
      box = union(box, placement?.rects.get(child.id));
      content.push(child.id);
      kids.push({ content: child.id });
    } else if (child.type === 'annotation' && typeof child.id === 'string') kids.push({ annotation: child.id });
  }
  const element: PdfStructureElement = {
      role: node.role as string,
      text: raw.replace(/\s+/g, ' ').trim(),
      ...(typeof node.alt === 'string' ? { alt: node.alt } : {}),
      ...(typeof node.lang === 'string' ? { lang: node.lang } : {}),
      ...(typeof node.summary === 'string' ? { summary: node.summary } : {}),
      ...(node.scope === 'Row' || node.scope === 'Column' || node.scope === 'Both' ? { scope: node.scope } : {}),
      ...(typeof node.structId === 'string' ? { id: node.structId } : {}),
      ...(Array.isArray(node.headers) ? { headers: node.headers.filter((id): id is string => typeof id === 'string') } : {}),
      ...(isSpan(node.rowSpan) ? { rowSpan: node.rowSpan } : {}),
      ...(isSpan(node.colSpan) ? { colSpan: node.colSpan } : {}),
      children,
  };
  if (box) placement!.boxes.set(element, box);
  if (text) {
    if (content.length > 0) text.content.set(element, content);
    text.kids.set(element, kids);
    if (Array.isArray(node.bbox)) text.boxed.add(element);
  }
  return { element, raw, box };
}

const isRect = (value: unknown): value is PdfRect => Array.isArray(value) && value.length === 4 && value.every(each => typeof each === 'number' && Number.isFinite(each));

/** Where a page's link annotations are: the ones that lead somewhere, as a viewer makes links of those only. */
async function pageLinks(page: PdfJsDrawnPage): Promise<PdfRect[]> {
  if (typeof page.getAnnotations !== 'function') return [];
  const links: PdfRect[] = [];
  for (const { subtype, rect, url, unsafeUrl, dest } of await page.getAnnotations()) {
    if (subtype !== 'Link' || !isRect(rect) || !(url || unsafeUrl || dest)) continue;
    links.push([Math.min(rect[0], rect[2]), Math.min(rect[1], rect[3]), Math.max(rect[0], rect[2]), Math.max(rect[1], rect[3])]);
  }
  return links;
}

/** What a page draws besides the text pieces, from pdf.js's operator list. `prefix` is what pdf.js puts before a section's number in the ids of the page's content. */
async function pageDrawn(page: PdfJsDrawnPage, prefix: string, ops: Readonly<Record<string, number>>): Promise<PdfDrawn | undefined> {
  if (typeof page.getOperatorList !== 'function') return undefined;
  const { fnArray, argsArray } = await page.getOperatorList();
  const images = new Set<string>();
  const spaces = new Map<string, string | undefined>();
  const paintsImage = new Set(Object.entries(ops).filter(([name]) => /^paint.*Image/.test(name)).map(([, code]) => code));
  // As `textByContentId`: content belongs to its innermost section with an id, and an artifact's to none.
  const open: (string | null)[] = [];
  let forms = 0;
  // The section of the first space glyph since the last other glyph, when there is one; and the sections begun.
  let space: { id: string | undefined } | undefined;
  const begun = new Set<string>();
  for (let index = 0; index < fnArray.length; index += 1) {
    const code = fnArray[index];
    const args = argsArray[index] as unknown[] | null;
    if (code === ops.beginMarkedContentProps || code === ops.beginMarkedContent) {
      const number = code === ops.beginMarkedContentProps ? args?.[1] : undefined;
      const tag = typeof args?.[0] === 'string' ? args[0] : (args?.[0] as { name?: string } | undefined)?.name;
      open.push(typeof number === 'number' ? `${prefix}${number}` : tag === 'Artifact' ? null : open.at(-1) ?? null);
    } else if (code === ops.endMarkedContent) open.pop();
    else if (code === ops.paintFormXObjectBegin) forms += 1;
    else if (code === ops.paintFormXObjectEnd) forms -= 1;
    else if (paintsImage.has(code)) {
      const id = open.at(-1);
      if (id && forms === 0) images.add(id);
    } else if (code === ops.showText || code === ops.showSpacedText) {
      if (!Array.isArray(args?.[0])) continue;
      const id = open.at(-1) ?? undefined;
      for (const glyph of args[0] as unknown[]) {
        const unicode = (glyph as { unicode?: unknown } | null)?.unicode;
        if (typeof unicode !== 'string') continue;
        if (/^\s+$/u.test(unicode)) space ??= { id };
        else {
          if (id !== undefined && !begun.has(id)) {
            begun.add(id);
            if (space) spaces.set(id, space.id);
          }
          space = undefined;
        }
      }
    }
  }
  return { images, spaces };
}

/**
 * Reads what a page draws besides its text into `text.drawn`, from pdf.js's operator list of the page, and resolves to
 * it. `page` is one of the pages `readDocument` read from `document` with `text`; `ops` is pdf.js's `OPS`, the numbers
 * of its drawing operators. Not read with the tags, because it costs: pdf.js decodes every image of the page for it.
 * Resolves to nothing, and leaves `text` as it is, for a page that is not pdf.js's own.
 */
export async function readDrawn(document: PdfStructureSource, { page, elements }: PdfStructurePage, text: PdfText, ops: Readonly<Record<string, number>>): Promise<PdfDrawn | undefined> {
  const known = text.drawn.get(page);
  if (known) return known;
  // pdf.js names a section by the page's reference and the section's number, `p12R_mc3`: any of the page's tells the rest.
  let id: string | undefined;
  eachElement([{ page, elements }], element => { id ??= text.content.get(element)?.[0]; });
  const drawn = id === undefined
    ? { images: new Set<string>(), spaces: new Map<string, string | undefined>() }
    : await pageDrawn(await document.getPage(page) as PdfJsDrawnPage, id.replace(/\d+$/, ''), ops);
  if (drawn) text.drawn.set(page, drawn);
  return drawn;
}

/**
 * A page's part of the structure tree; null when the page has none. With `boxes`, also where each element is drawn;
 * with `collect`, also the page as drawn, into its `PdfText`.
 */
export async function pageStructure(page: Awaited<ReturnType<PdfStructureSource['getPage']>>, boxes?: PdfElementBoxes, collect?: PdfPageText): Promise<PdfStructureElement[] | null> {
  const tree = await page.getStructTree() as PdfJsStructNode | null;
  if (!tree) return null;
  const { items } = await page.getTextContent({ includeMarkedContent: true });
  const placement = boxes && { rects: new Map<string, PdfRect>(), boxes };
  const pieces: PdfTextPiece[] | undefined = collect && [];
  const textById = textByContentId(items as PdfJsTextItem[], placement?.rects, pieces);
  if (collect && pieces) {
    const { text, page: number } = collect;
    text.pieces.set(number, pieces);
    text.links.set(number, await pageLinks(page as PdfJsDrawnPage));
  }
  return (tree.children ?? []).filter(isElement).map(child => toElement(child, textById, placement, collect?.text).element);
}

/** Calls `visit` on every element of every page, parents before children, in reading order. */
export function eachElement(pages: readonly PdfStructurePage[], visit: (element: PdfStructureElement, page: number) => void): void {
  const walk = (element: PdfStructureElement, page: number) => {
    visit(element, page);
    for (const child of element.children) walk(child, page);
  };
  for (const { page, elements } of pages) for (const element of elements) walk(element, page);
}

/**
 * Every page's part of the structure tree, read from a pdf.js document (`PDFDocumentProxy`) the caller already
 * has, such as one a browser page loaded with its own pdf.js. Needs nothing installed: `inspectPdf` returns the
 * same pages as `structure`.
 */
export function readStructure(document: PdfStructureSource): Promise<PdfStructurePage[]> {
  return readPages(document);
}

async function readPages(document: PdfStructureSource, boxes?: PdfElementBoxes, text?: PdfText): Promise<PdfStructurePage[]> {
  if (!document || typeof document.getPage !== 'function' || !Number.isSafeInteger(document.numPages)) {
    throw new TypstPdfError('INVALID_REQUEST', 'readStructure takes a pdf.js document (PDFDocumentProxy)');
  }
  const pages: PdfStructurePage[] = [];
  for (let page = 1; page <= document.numPages; page += 1) {
    pages.push({ page, elements: await pageStructure(await document.getPage(page), boxes, text && { text, page }) ?? [] });
    if (text && !text.pieces.has(page)) text.pieces.set(page, []);
  }
  return pages;
}

/**
 * The elements at the top of a page that go on from the previous page. pdf.js gives each page its own part of the
 * tree, so a table that runs over a page break appears on both pages, the second time without its header row.
 * Followed down the first child here and the last child there for as long as the roles match, so a new table that
 * starts a page right after another table ended the previous one is taken for its continuation.
 */
export function continued(previous: readonly PdfStructureElement[], current: readonly PdfStructureElement[]): Set<PdfStructureElement> {
  const carried = new Set<PdfStructureElement>();
  let before = previous.at(-1);
  let after = current[0];
  while (before && after && before.role === after.role) {
    carried.add(after);
    before = before.children.at(-1);
    after = after.children[0];
  }
  return carried;
}

/** A `TH` in the table, not counting the ones of a table nested in it. */
const hasHeaderCell = (table: PdfStructureElement): boolean =>
  table.children.some(child => child.role === 'TH' || (child.role !== 'Table' && hasHeaderCell(child)));

const quote = (value: string) => `"${value.length > 60 ? `${value.slice(0, 57)}…` : value}"`;

/**
 * What a screen reader user would trip over in these pages (`inspectPdf`'s `structure`, or `readStructure`'s
 * result): several pages and no headings to move between, headings that skip a level, a figure with no alt text
 * and a table with no header cells. In reading order; empty when it finds none of these. Whether the file is
 * tagged at all is not in its pages: `checkStructure` and `inspectPdf`'s `tagged` say that.
 *
 * These are not conformance checks, and an empty result is not a verdict. A PDF/UA-1 compile already refuses
 * skipped heading levels and images without alt text; it accepts a table without header cells and a document
 * without headings, and so does a validator such as veraPDF. Whether the reading order and wording make sense
 * still needs a person.
 */
export function structureWarnings(pages: readonly PdfStructurePage[]): PdfStructureWarning[] {
  if (!Array.isArray(pages) || !pages.every(page => Array.isArray(page?.elements))) {
    throw new TypstPdfError('INVALID_REQUEST', 'structureWarnings takes the pages of a structure tree: the structure of inspectPdf, or what readStructure returns');
  }
  const warnings: PdfStructureWarning[] = [];
  let headings = 0;
  let previousLevel = 0;
  pages.forEach(({ page, elements }, index) => {
    const carried = index === 0 ? new Set<PdfStructureElement>() : continued(pages[index - 1].elements, elements);
    eachElement([{ page, elements }], element => {
      const level = headingLevel(element.role);
      if (level !== undefined) {
        headings += 1;
        if (level === 0) return;
        if (level > previousLevel + 1) {
          warnings.push({
            kind: 'heading-skips-level',
            page,
            element,
            message: previousLevel === 0
              ? `The first heading, ${quote(element.text)}, is H${level}; headings start at H1.`
              : `${quote(element.text)} is H${level} right after an H${previousLevel}, skipping a level.`,
          });
        }
        previousLevel = level;
      } else if (element.role === 'Figure' && !element.alt?.trim()) {
        warnings.push({ kind: 'figure-without-alt', page, element, message: 'A figure has no alt text, so a screen reader cannot describe it.' });
      } else if (element.role === 'Table' && !carried.has(element) && !hasHeaderCell(element)) {
        const which = element.text ? `The table starting ${quote(element.text)}` : 'A table';
        warnings.push({ kind: 'table-without-headers', page, element, message: `${which} has no header cells (TH), so a screen reader cannot name its columns.` });
      }
    });
  });
  if (pages.length > 1 && headings === 0) {
    warnings.unshift({ kind: 'no-headings', message: `${pages.length} pages and no headings, so a screen reader user cannot move between sections.` });
  }
  return warnings;
}

/**
 * A pdf.js document's pages and their warnings: one `untagged` warning when it is not tagged, else the
 * `structureWarnings` of its pages. What `checkStructure` reports, and what the panel shows. With `boxes`, also
 * where each element is drawn; with `text` (from `collectText`), also the document as drawn, for the models of the
 * viewers.
 */
export async function readDocument(document: PdfStructureSource & { getMarkInfo(): Promise<PdfMarkInfo> }, boxes?: PdfElementBoxes, text?: PdfText): Promise<{ tagged: boolean; pages: PdfStructurePage[]; warnings: PdfStructureWarning[] }> {
  const tagged = isMarked(await document.getMarkInfo());
  const pages = await readPages(document, boxes, text);
  const warnings: PdfStructureWarning[] = tagged
    ? structureWarnings(pages)
    : [{ kind: 'untagged', message: 'The PDF is not tagged, so a screen reader gets its text with no headings, tables or figures.' }];
  return { tagged, pages, warnings };
}
