// What Chrome's PDF viewer builds from a PDF's tags for a screen reader, in its tagged mode: the mode behind the
// `PdfTags` flag (chrome://flags), off by default in Chrome 158. Chrome's default mode never reads the tags: it
// builds paragraphs from the text with heuristics, so a table is paragraphs of text there whatever its tags. A model
// of the tagged mode's mapping, written from Chromium's source and checked against Chrome itself in
// tests/browser/chrome-reader-tree.spec.ts. It is one viewer's side only, as viewer.ts is Firefox's; a screen reader
// adds wording of its own.
//
// The sources, read on `main` in December 2026 (https://chromium.googlesource.com/chromium/src/+/main/):
// - pdf/pdf_accessibility_constants_helper.cc: the tags Chrome knows and the role each gets.
// - components/pdf/renderer/pdf_accessibility_tree_builder_structure.cc: the walk over the tags (`WalkStructureTree`):
//   Part and Div are passed over, a tag with nothing drawn in it is dropped (`StructureTreeHasContent`), a tag with
//   text gets a static text child (`CreateNodeWithTextContent`), and Alt is a description or an image's name.
// - pdf/pdfium/pdfium_page.cc: how the page's text is cut into runs (`CalculateTextRunInfoAt`) and filed under the
//   tags (`CalculateTextRuns`, `AssociateMarkedContentWithStructureElement`), and which drawings count as images
//   (`CalculateImages`: image XObjects only).
//
// Known gaps, where the model has less to go on than Chrome: glyph widths are shares of pdf.js's text pieces, not the
// glyphs' own boxes (see `chromeRuns`); the links Chrome makes itself of text that looks like a web address, and
// highlight annotations, cut runs too and are not modelled; and what a page draws besides its text is known only for a
// page whose operator list was read (`readDrawn` of structure.ts, as the browser spec reads every page and the panel
// the page its Readers view shows). Without it a Figure with a marked-content section that holds no text is taken to
// hold an image, where Chrome keeps only an image XObject and drops a figure drawn as paths, alt text and all, as it
// drops an SVG chart; and whether a space glyph follows a link is guessed, from the width of the gap or, at a line's
// end, from whether the link goes on. The tables and the documents of tests/browser/chrome-reader-tree.spec.ts agree
// with Chrome in full. A figure that is an image is not among them, as an image makes Chrome ask for its text
// recognition files and say so in the tree; read by hand on 8 December 2026 in Chrome 158, such a figure is a figure
// with an image under it, both named by the alt text, as modelled here.
// Internal: the structure panel bundles it. Nothing here loads pdf.js or Chrome.
import type { PdfRect, PdfStructureElement, PdfStructurePage, PdfText, PdfTextPiece } from './structure.js';

// `kAXRoleFromPdfTagTypeMap` of pdf_accessibility_constants_helper.cc, by the name chrome://accessibility prints for
// each role. A tag not in it, such as Strong, Em, Note or Aside, is a generic container (the fallback of
// `AXRoleFromPdfTagType`). Part and Div never show: their children stand in their place. Document shows as a generic
// container too (`WalkStructureTree`). Every heading is a plain heading, with no level; every TH is a row header,
// whatever its Scope.
const roles: Record<string, string> = {
  Document: 'genericContainer', Part: 'docPart', Art: 'article', Sect: 'section', Div: 'genericContainer', BlockQuote: 'blockquote', Caption: 'caption',
  TOC: 'docToc', TOCI: 'listItem', Index: 'docIndex', NonStruct: 'genericContainer', P: 'paragraph',
  H: 'heading', H1: 'heading', H2: 'heading', H3: 'heading', H4: 'heading', H5: 'heading', H6: 'heading',
  L: 'list', LI: 'listItem', Lbl: 'listMarker', LBody: 'none', Table: 'table', TR: 'row', TH: 'rowHeader', THead: 'rowGroup', TBody: 'rowGroup', TFoot: 'rowGroup',
  TD: 'cell', Span: 'staticText', Link: 'link', Ruby: 'ruby', RT: 'rubyAnnotation', Figure: 'figure', Formula: 'math', Form: 'form',
};

/** The role Chrome gives a tag. */
export const chromeRole = (role: string): string => roles[role] ?? 'genericContainer';

const squeeze = (text: string) => text.replace(/\s+/g, ' ').trim();

/** A run of text as Chrome cuts it, filed under the tag of its first character. */
export interface ChromeRun {
  /** The marked-content section of the run's first character; none when that character is outside the tags. */
  id?: string;
  /**
   * The run was cut off the end of a link and starts on whitespace PDFium made up, a line break or the space it puts
   * in a gap: that is in no tag, so neither is the run, whatever tags its text is in.
   */
  orphan?: true;
  /** The pieces of text in it, in order. */
  pieces: PdfTextPiece[];
  /** Its text, whitespace collapsed. */
  text: string;
}

// `kFontSizeMinimumFactor` and `character_distance_break_threshold_ratio` of pdfium_page.cc.
const seedFactor = 3;
const breakRatio = 2.5;

/** A glyph as the run heuristics see it: its centre and its box, in PDF units. */
interface Glyph { piece: PdfTextPiece; cx: number; cy: number; width: number; height: number }

// The glyphs of a piece, each given its share of the piece's advance; whitespace is no glyph. A glyph's box is
// taken to reach from a fifth of the font size under the baseline to four fifths over it, as structure.ts does.
function glyphsOf(piece: PdfTextPiece): Glyph[] {
  const chars = [...piece.text];
  if (chars.length === 0 || !(piece.width > 0)) return [];
  const advance = piece.width / chars.length;
  const along = { x: Math.cos(piece.angle), y: Math.sin(piece.angle) };
  const up = { x: -along.y, y: along.x };
  const rise = piece.height * 0.29;
  return chars.flatMap((char, index) => {
    if (/\s/u.test(char)) return [];
    const at = (index + 0.5) * advance;
    return [{ piece, cx: piece.x + along.x * at + up.x * rise, cy: piece.y + along.y * at + up.y * rise, width: advance, height: piece.height }];
  });
}

// `GetDirectionFromAngle`: four directions, each a quarter turn wide.
const directionOf = (angle: number) => ((Math.round(angle / (Math.PI / 2)) % 4) + 4) % 4;
const angleOf = (dx: number, dy: number) => Math.atan2(dy, dx);
const angleBetween = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
// `GetRotatedCharWidth`: a box's extent along a direction.
const extentAlong = (angle: number, size: { width: number; height: number }) => Math.abs(Math.cos(angle) * size.width) + Math.abs(Math.sin(angle) * size.height);
const sameSize = (a: number, b: number) => Math.abs(a - b) < 0.01;

const isBlank = (text: string) => text.trim() === '';
const advanceOf = (piece: PdfTextPiece) => piece.width / Math.max(1, [...piece.text].length);
// Two pieces are on one line when their baselines are within a quarter of a glyph width of each other.
const sameLine = (a: PdfTextPiece, b: PdfTextPiece) => Math.abs(a.y - b.y) <= Math.max(advanceOf(a), advanceOf(b)) / 4;
/** Whether a piece's glyphs have their middle in the rectangle: its first and its last do. */
function within(piece: PdfTextPiece, [left, bottom, right, top]: PdfRect): boolean {
  const glyphs = glyphsOf(piece);
  return glyphs.length > 0 && [glyphs[0], glyphs.at(-1)!].every(({ cx, cy }) => cx >= left && cx <= right && cy >= bottom && cy <= top);
}
/** Where a piece's advance ends on its baseline, or a point `more` further along it. */
const endOf = (piece: PdfTextPiece, more = 0) => ({ x: piece.x + Math.cos(piece.angle) * (piece.width + more), y: piece.y + Math.sin(piece.angle) * (piece.width + more) });
/**
 * Whether a point is inside the rectangle and not on its edge. Chrome takes a link's text to be the characters with
 * their middle in the link's rectangle, and PDFium puts a character it makes up, a line break or the space of a gap,
 * at the end of the character before it, with no size (`GenerateCharInfo` of cpdf_textpage.cpp). A link on one line
 * has a rectangle that ends where its text does, so what is made up after it is on the edge, and outside.
 */
function inside({ x, y }: { x: number; y: number }, [left, bottom, right, top]: PdfRect): boolean {
  // Typst writes a wrapped link's rectangle a thousandth of a point wider than its text; an edge is nearer than that.
  const edge = 0.0005;
  return x > left + edge && x < right - edge && y > bottom + edge && y < top - edge;
}

/**
 * The page's text in the order PDFium's text page puts it (core/fpdftext/cpdf_textpage.cpp, `ProcessTextObject`),
 * which is not quite the order it is drawn in: a piece of text whose baseline is within a quarter of a glyph width of
 * the piece before it is on the same line, and takes its place on the line by its horizontal position; a piece on
 * another baseline ends the line. So a cell drawn after the cells beside it, as Typst draws a cell that spans rows,
 * is read where it stands on the line. Whitespace pdf.js makes up is left out: PDFium makes up its own.
 */
function readingOrder(pieces: readonly PdfTextPiece[]): PdfTextPiece[] {
  const ordered: PdfTextPiece[] = [];
  let line: PdfTextPiece[] = [];
  for (const piece of pieces) {
    if (isBlank(piece.text)) continue;
    const before = line.at(-1);
    if (before && !sameLine(before, piece)) {
      ordered.push(...line);
      line = [];
    }
    let at = line.length;
    while (at > 0 && piece.x < line[at - 1].x) at -= 1;
    line.splice(at, 0, piece);
  }
  ordered.push(...line);
  return ordered;
}

/**
 * The runs Chrome cuts a page's text into (`CalculateTextRunInfoAt`), the text taken in PDFium's reading order. A run
 * goes on from glyph to glyph, straight through the boundaries between tags, until the font or its size changes, the
 * writing direction changes, the path from glyph to glyph turns by more than a quarter (as it does from the end of a
 * line to the start of the next), or the gap to the next glyph is more than 2.5 times the average glyph width so far
 * (an average that starts at a third of the font size). Whitespace never ends a run. Each run is then filed under the
 * marked-content section of its first glyph (`CalculateTextRuns`): text that runs on from one tag into the next is all
 * the first tag's, and the next tag is left with nothing.
 *
 * A link annotation cuts the runs too (`CalculatePageObjectTextRunBreaks`): where its text starts and where it ends,
 * its text being the first stretch of characters with their middle in the annotation's rectangle
 * (`GetUnderlyingTextRangeForRect`); `links` are those rectangles. The run after the link starts at the very next
 * character, whitespace included, and is filed under that character's tag. A space glyph has one. A line break, or
 * the space PDFium puts in a gap between two pieces of text, is made up and has none: the run that starts on it is in
 * no tag, and Chrome then reads it on with the link (see `buildPage`). `spaces` says where space glyphs are, as a
 * page's `PdfDrawn` has them; without it, a gap narrower than half the font size is taken for a space glyph.
 *
 * A link that wraps over lines has one rectangle around all of them (Chrome does not use its `/QuadPoints` here). The
 * line the link starts on is in that rectangle from its left edge, so the link's text starts there, with whatever is
 * before the link on that line, and no run is cut where the link itself starts: the link's first line stays with the
 * text before it. The text ends at the first character outside the rectangle. Typst draws a space glyph where it
 * wraps a line, and that glyph is past the rectangle's edge: the link's text ends with its first line, and the run
 * after it starts on that space, which is in the link's own section, and goes on over the next line to its end. So
 * the rest of the link, and whatever follows it on that line, is read as the link. Without `spaces`, a line that
 * wraps inside a link's rectangle is taken to end in such a space glyph.
 *
 * What this cannot see: pdf.js gives the text in pieces with one advance each, so every glyph in a piece is taken to
 * be as wide as its share of the piece, where Chrome measures each glyph's own box, which is narrower; that leaves
 * this model a little readier than Chrome to keep a run going. A run is cut only between pieces, as pdf.js already
 * cuts the text where the font changes or a gap opens: a link over a part of a piece cuts nothing here. Colour and
 * weight, which Chrome compares too, are not modelled.
 */
export function chromeRuns(drawn: readonly PdfTextPiece[], links: readonly PdfRect[] = [], spaces?: ReadonlyMap<string, string | undefined>): ChromeRun[] {
  const pieces = readingOrder(drawn);
  const runs: ChromeRun[] = [];
  let run: ChromeRun | undefined;
  let average = { width: 0, height: 0 };
  let counted = 0;
  let start: Glyph | undefined;
  let previous: Glyph | undefined;
  let direction = 0;
  // The pieces a link's text starts and ends with. A link whose text ends the page's text cuts nothing after it.
  const drawnPieces = pieces.filter(piece => glyphsOf(piece).length > 0);
  const firstOf = new Map<string, PdfTextPiece>();
  for (const piece of drawnPieces) if (piece.id !== undefined && !firstOf.has(piece.id)) firstOf.set(piece.id, piece);
  const linkStarts = new Set<PdfTextPiece>();
  // With what the run after the link is filed under: a section's id, nothing when its first character is in no
  // section, and null when that character is made up.
  const linkEnds = new Map<PdfTextPiece, string | undefined | null>();
  // The characters PDFium has between two pieces that follow each other, each with its middle: a space glyph, which
  // is in a section, or one PDFium makes up, which is in none (null) and has no size. `wraps` is whether both pieces
  // are in one link's rectangle.
  const between = (piece: PdfTextPiece, next: PdfTextPiece, wraps: boolean): { id: string | undefined | null; x: number; y: number }[] => {
    const told = spaces !== undefined && next.id !== undefined;
    if (sameLine(piece, next)) {
      const gap = (next.x - piece.x) * Math.cos(piece.angle) + (next.y - piece.y) * Math.sin(piece.angle) - piece.width;
      if (gap <= next.height / 10) return [];
      const glyph = told ? spaces.has(next.id!) : gap <= next.height / 2;
      return [glyph ? { id: told ? spaces.get(next.id!) : next.id, ...endOf(piece, gap / 2) } : { id: null, ...endOf(piece) }];
    }
    // A line's end: the space glyph drawn there, when there is one, and then the line break PDFium makes up. A space
    // is taken to be a quarter of the font size wide.
    const known = told && firstOf.get(next.id!) === next;
    const glyph = known ? spaces.has(next.id!) : wraps;
    const width = glyph ? piece.height / 4 : 0;
    return [...(glyph ? [{ id: known ? spaces.get(next.id!) : piece.id, ...endOf(piece, width / 2) }] : []), { id: null, ...endOf(piece, width) }];
  };
  for (const rect of links) {
    const from = drawnPieces.findIndex(piece => within(piece, rect));
    if (from < 0) continue;
    linkStarts.add(drawnPieces[from]);
    // The link's text goes on from character to character while each has its middle in the rectangle; the run after
    // it starts on the first that does not.
    for (let to = from; to + 1 < drawnPieces.length; to += 1) {
      const next = drawnPieces[to + 1];
      const goesOn = within(next, rect);
      const out = between(drawnPieces[to], next, goesOn).find(char => !inside(char, rect));
      if (out || !goesOn) {
        linkEnds.set(drawnPieces[to], out ? out.id : next.id);
        break;
      }
    }
  }
  const measure = (glyph: Glyph) => {
    // `AddCharSizeToAverageCharSize`: an empty box is left out.
    if (!(glyph.width > 0) || !(glyph.height > 0)) return;
    average = { width: (average.width * counted + glyph.width) / (counted + 1), height: (average.height * counted + glyph.height) / (counted + 1) };
    counted += 1;
  };
  const begin = (glyph: Glyph, id: string | undefined | null) => {
    const seed = glyph.piece.height / seedFactor;
    run = { ...(id === null ? { orphan: true as const } : id !== undefined ? { id } : {}), pieces: [glyph.piece], text: '' };
    average = { width: seed, height: seed };
    counted = 1;
    measure(glyph);
    start = previous = glyph;
    direction = directionOf(glyph.piece.angle);
  };
  const end = () => {
    if (!run) return;
    run.text = textOf(run.pieces);
    runs.push(run);
    run = undefined;
  };
  for (const piece of pieces) {
    const glyphs = glyphsOf(piece);
    if (glyphs.length === 0) continue;
    const [first] = glyphs;
    const ended = previous && linkEnds.has(previous.piece) ? previous.piece : undefined;
    if (run && previous && start) {
      const before = previous.piece;
      let cut = linkStarts.has(piece) || ended !== undefined || piece.font !== before.font || !sameSize(piece.height, before.height) || directionOf(piece.angle) !== direction;
      if (!cut) {
        const current = angleOf(first.cx - previous.cx, first.cy - previous.cy);
        if (start !== previous && angleBetween(angleOf(previous.cx - start.cx, previous.cy - start.cy), current) > Math.PI / 2) cut = true;
        else {
          // The glyph is counted into the average before the gap is measured against it, as Chrome does.
          measure(first);
          const gap = Math.hypot(first.cx - previous.cx, first.cy - previous.cy) - extentAlong(current, first) / 2 - extentAlong(current, previous) / 2;
          if (gap > breakRatio * extentAlong(current, average)) cut = true;
        }
      }
      if (cut) end();
    }
    if (!run) begin(first, ended ? linkEnds.get(ended) : piece.id);
    else run.pieces.push(piece);
    for (const glyph of glyphs) {
      if (glyph !== first || run!.pieces.length > 1) measure(glyph);
      previous = glyph;
    }
  }
  end();
  return runs;
}

// The text of the pieces of a run, in reading order: a space where a line ends or a gap opens between two pieces, as
// PDFium's text page puts one there, then collapsed.
function textOf(pieces: readonly PdfTextPiece[]): string {
  let text = '';
  let before: PdfTextPiece | undefined;
  for (const piece of pieces) {
    if (before && (Math.abs(piece.y - before.y) > piece.height / 4 || piece.x - (before.x + before.width) > piece.height / 10)) text += ' ';
    text += piece.text;
    before = piece;
  }
  return squeeze(text);
}

/** A node of the tree Chrome builds, as chrome://accessibility shows it. */
export interface ChromeNode {
  /** The role, in the name chrome://accessibility prints: `genericContainer`, `heading`, `table`, `rowHeader`, `staticText`, … */
  role: string;
  /** The tag it was made from; none for the static text under a tag with text, or for text outside the tags. */
  element?: PdfStructureElement;
  /** Its name: a static text's text, a figure's or an image's alt text. */
  name?: string;
  /** A text tag's alt text. */
  description?: string;
  /** The runs of text a static text node holds. */
  runs?: ChromeRun[];
  children: ChromeNode[];
}

/** The page a tag is on; the first page when it is on none. */
function pageOf(pages: readonly PdfStructurePage[], element: PdfStructureElement): PdfStructurePage | undefined {
  const holds = (each: PdfStructureElement): boolean => each === element || each.children.some(holds);
  return pages.find(page => page.elements.some(holds)) ?? pages[0];
}

function buildPage({ page, elements }: PdfStructurePage, { pieces: byPage, content, links, drawn: byDrawn }: PdfText): ChromeNode[] {
  const pieces = byPage.get(page) ?? [];
  const drawn = byDrawn.get(page);
  const runs = chromeRuns(pieces, links.get(page) ?? [], drawn?.spaces);
  const byId = new Map<string, number[]>();
  runs.forEach((run, index) => {
    if (run.id !== undefined) byId.set(run.id, [...byId.get(run.id) ?? [], index]);
  });
  const withText = new Set(pieces.filter(piece => !isBlank(piece.text)).map(piece => piece.id));
  // The runs of a tag's own content: for each marked-content section it holds, the runs filed under it.
  const runsOf = (element: PdfStructureElement): number[] => (content.get(element) ?? []).flatMap(id => byId.get(id) ?? []);
  // Chrome keeps an image drawn in a tag's own content: an image XObject on the page itself (`CalculateImages`), so not
  // a figure drawn as paths. Where what is drawn was not read, a Figure with a marked-content section without text is
  // taken to hold one.
  const hasImage = (element: PdfStructureElement): boolean => (drawn
    ? (content.get(element) ?? []).some(id => drawn.images.has(id))
    : element.role === 'Figure' && (content.get(element) ?? []).some(id => !withText.has(id)));
  const hasContent = (element: PdfStructureElement): boolean => runsOf(element).length > 0 || hasImage(element) || element.children.some(hasContent);
  const associated = new Set<number>();
  const mark = (element: PdfStructureElement) => {
    for (const index of runsOf(element)) associated.add(index);
    element.children.forEach(mark);
  };
  elements.forEach(mark);
  /** The unassociated runs from `from` on, up to the next associated one; none when the run at `from` is associated. */
  const unassociatedFrom = (from: number): number[] => {
    const range: number[] = [];
    for (let index = from; index < runs.length && !associated.has(index); index += 1) range.push(index);
    return range;
  };
  const staticText = (indices: readonly number[]): ChromeNode => {
    const held = indices.map(index => runs[index]);
    return { role: 'staticText', name: squeeze(held.map(run => run.text).join(' ')), runs: held, children: [] };
  };
  const image = (alt: string | undefined): ChromeNode => ({ role: 'image', ...(alt ? { name: alt } : {}), children: [] });

  const walk = (element: PdfStructureElement, into: ChromeNode[]) => {
    if (element.role === 'Part' || element.role === 'Div') {
      for (const child of element.children) walk(child, into);
      return;
    }
    if (!hasContent(element)) return;
    const own = runsOf(element);
    const role = chromeRole(element.role);
    const alt = element.alt || undefined;
    if (own.length > 0) {
      // Text outside the tags right after a tag's last run is read as the tag's (`FindUnassociatedTextRunRangeAtIndex`):
      // so is the run cut off a link's end that starts on a made-up line break or space, which is read on with the link.
      const node: ChromeNode = { role, element, children: [staticText([...own, ...unassociatedFrom(Math.max(...own) + 1)])] };
      if (hasImage(element)) node.children.push(image(alt));
      else if (alt) node.description = alt;
      into.push(node);
      for (const child of element.children) walk(child, node.children);
      return;
    }
    if (hasImage(element)) {
      const node: ChromeNode = element.role === 'Figure'
        ? { role: 'figure', element, ...(alt ? { name: alt } : {}), children: [image(alt)] }
        : { ...image(alt), element };
      into.push(node);
      for (const child of element.children) walk(child, node.children);
      return;
    }
    const node: ChromeNode = { role, element, ...(alt ? { description: alt } : {}), children: [] };
    into.push(node);
    for (const child of element.children) walk(child, node.children);
  };
  const nodes: ChromeNode[] = [];
  // Text outside the tags at the start of the page is a paragraph before everything (`InsertUnassociatedTextRunsAtStart`).
  const opening = unassociatedFrom(0);
  if (opening.length > 0) nodes.push({ role: 'paragraph', children: [staticText(opening)] });
  for (const element of elements) walk(element, nodes);
  return nodes;
}

/** Text of a tag that Chrome reads under another tag: the tag it is read under, the text, and why. */
export interface ChromeStray {
  /** The tag whose text it reads as; none for text Chrome puts in a paragraph of its own at the start of the page. */
  into?: PdfStructureElement;
  /** The text that went there. */
  text: string;
  /** Whether it went there with a run cut off a link's end, and not by starting close after the text before it. */
  afterLink: boolean;
}

/** A page as Chrome's tagged mode builds it. */
export interface ChromePage {
  page: number;
  nodes: ChromeNode[];
  /** The node of each tag that is in the tree. */
  byElement: Map<PdfStructureElement, ChromeNode>;
  /** The tags with text that Chrome reads under another tag, in the page's order, each with where its text went. */
  strays: Map<PdfStructureElement, ChromeStray[]>;
  /** Whether what the page draws was read (`readDrawn`): without it, which figures are images is a guess. */
  drawnRead: boolean;
}

/**
 * A page's structure as Chrome's tagged mode builds it, and the text that is not where the tags have it. `text` is
 * what `readDocument` collects with the pages: without a page's text, nothing is left to its tags and the page is empty.
 */
export function chromePage(page: PdfStructurePage, text: PdfText): ChromePage {
  const nodes = buildPage(page, text);
  const owner = new Map<string, PdfStructureElement>();
  const own = (element: PdfStructureElement) => {
    for (const id of text.content.get(element) ?? []) owner.set(id, element);
    element.children.forEach(own);
  };
  page.elements.forEach(own);
  const byElement = new Map<PdfStructureElement, ChromeNode>();
  const strays = new Map<PdfStructureElement, ChromeStray[]>();
  // A static text is its tag's: the nearest node above it that was made from one.
  const visit = (node: ChromeNode, tag: PdfStructureElement | undefined) => {
    if (node.element) byElement.set(node.element, node);
    for (const run of node.runs ?? []) {
      const moved = new Map<PdfStructureElement, PdfTextPiece[]>();
      for (const piece of run.pieces) {
        const from = piece.id === undefined ? undefined : owner.get(piece.id);
        if (from && from !== tag && !isBlank(piece.text)) moved.set(from, [...moved.get(from) ?? [], piece]);
      }
      for (const [from, pieces] of moved) strays.set(from, [...strays.get(from) ?? [], { ...(tag ? { into: tag } : {}), text: textOf(pieces), afterLink: run.orphan === true }]);
    }
    for (const child of node.children) visit(child, node.element ?? tag);
  };
  for (const node of nodes) visit(node, undefined);
  return { page: page.page, nodes, byElement, strays, drawnRead: text.drawn.has(page.page) };
}

/**
 * Each page's structure as Chrome's tagged mode builds it, under the page's own node. `text` is what `readDocument`
 * collects with the pages.
 */
export function chromeTree(pages: readonly PdfStructurePage[], text: PdfText): ChromePage[] {
  return pages.map(page => chromePage(page, text));
}

const cellRoles = new Set(['cell', 'rowHeader', 'columnHeader']);
// Rows are found through row groups and plain containers; cells are a row's own children. As Blink's table layout
// (ui/accessibility/ax_table_info.cc) finds them, which is what gives the dump its table indices.
const through = new Set(['rowGroup', 'genericContainer', 'group']);

function rowsOf(table: ChromeNode): ChromeNode[] {
  const rows: ChromeNode[] = [];
  const find = (node: ChromeNode) => {
    for (const child of node.children) {
      if (child.role === 'row') rows.push(child);
      else if (through.has(child.role)) find(child);
    }
  };
  find(table);
  return rows;
}
const cellsOf = (row: ChromeNode) => row.children.filter(child => cellRoles.has(child.role));

/** The table facts chrome://accessibility prints beside a table, its rows and its cells. */
function tableFacts(nodes: readonly ChromeNode[]): Map<ChromeNode, string> {
  const facts = new Map<ChromeNode, string>();
  const visit = (node: ChromeNode) => {
    if (node.role === 'table') {
      const rows = rowsOf(node);
      facts.set(node, `ariaColumnCount=${Math.max(0, ...rows.map(row => cellsOf(row).length))} ariaRowCount=${rows.length}`);
      rows.forEach((row, rowIndex) => {
        facts.set(row, `tableRowIndex=${rowIndex}`);
        cellsOf(row).forEach((cell, column) => facts.set(cell, `tableCellColumnIndex=${column} tableCellRowIndex=${rowIndex} tableCellColumnSpan=1 tableCellRowSpan=1`));
      });
    }
    node.children.forEach(visit);
  };
  nodes.forEach(visit);
  return facts;
}

/**
 * Chrome's structure as indented lines, in the words of chrome://accessibility's tree and the form `chromeReaderTree`
 * of tests/browser reduces that tree to: a role, then its name and description in quotes and the table facts Blink
 * adds. A page Chrome builds nothing for reads `no structure`.
 */
export function chromeOutline(pages: readonly PdfStructurePage[], text: PdfText): string {
  const lines: string[] = [];
  const tree = chromeTree(pages, text);
  for (const { page, nodes } of tree) {
    const facts = tableFacts(nodes);
    const write = (node: ChromeNode, depth: number) => {
      const notes = [
        ...(node.name !== undefined ? [`name=${JSON.stringify(node.name)}`] : []),
        ...(node.description !== undefined ? [`description=${JSON.stringify(node.description)}`] : []),
        ...(facts.has(node) ? [facts.get(node)!] : []),
      ];
      lines.push(`${'  '.repeat(depth)}${node.role}${notes.length > 0 ? ` ${notes.join(' ')}` : ''}`);
      for (const child of node.children) write(child, depth + 1);
    };
    if (tree.length > 1) lines.push(`page ${page}`);
    const depth = tree.length > 1 ? 1 : 0;
    if (nodes.length === 0) lines.push(`${'  '.repeat(depth)}no structure`);
    else for (const node of nodes) write(node, depth);
  }
  return lines.join('\n');
}

/** A cell of a table as Chrome presents it, and where it sits. */
export interface ChromeCell {
  element: PdfStructureElement;
  /** A TH is a row header whatever its Scope; a TD a cell. */
  role: 'rowheader' | 'cell';
  /** Its row and column, from 0. Every cell covers one of each: Chrome reads no RowSpan or ColSpan. */
  row: number;
  column: number;
  /** Its text as Chrome has it: its own, and the text of the cells that ran into it. */
  text: string;
  /** The other cells of the table whose text ran into this one, and so are gone from the tree. */
  absorbed: PdfStructureElement[];
}

export interface ChromeTable {
  element: PdfStructureElement;
  rows: number;
  columns: number;
  cells: ChromeCell[];
  /** The table's TH and TD tags that are not in the tree, with the cell whose text theirs ran into, when it did. */
  dropped: Map<PdfStructureElement, ChromeCell | undefined>;
  /** Of those, the ones whose text Chrome reads with a tag outside the table, and that tag. */
  outside: Map<PdfStructureElement, PdfStructureElement>;
  /** What stands out in how Chrome presents this table, as sentences. */
  notes: string[];
}

const quote = (text: string) => `“${text.length > 40 ? `${text.slice(0, 37)}…` : text}”`;
const list = (items: readonly string[]) => items.length < 3 ? items.join(' and ') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
const named = (element: PdfStructureElement) => quote(element.text || element.alt || '(empty)');

/**
 * A table as Chrome's tagged mode presents it: which cells are in the tree, with what role, text and place, and
 * which are gone. `pages` are all the pages read and `text` their text as drawn, as `readDocument` collects them;
 * `built` is the table's page when the caller has it already.
 */
export function chromeTable(table: PdfStructureElement, pages: readonly PdfStructurePage[], text: PdfText, built?: ChromePage): ChromeTable {
  const page = pageOf(pages, table);
  const { nodes, strays } = built ?? (page ? chromePage(page, text) : { nodes: [], strays: new Map<PdfStructureElement, ChromeStray[]>() });
  // The table's cells in the tags, and the cell each tag under one belongs to; a table inside a cell is a table of its own.
  const tagged: PdfStructureElement[] = [];
  const cellOf = new Map<PdfStructureElement, PdfStructureElement>();
  const collect = (element: PdfStructureElement, cell?: PdfStructureElement) => {
    for (const child of element.children) {
      if (child.role === 'Table') continue;
      const own = child.role === 'TH' || child.role === 'TD' ? child : cell;
      if (own === child) tagged.push(child);
      if (own) cellOf.set(child, own);
      collect(child, own);
    }
  };
  collect(table);
  const idOwner = new Map<string, PdfStructureElement>();
  for (const [element, cell] of cellOf) for (const id of text.content.get(element) ?? []) idOwner.set(id, cell);
  for (const id of text.content.get(table) ?? []) idOwner.set(id, table);

  let node: ChromeNode | undefined;
  const find = (each: ChromeNode) => {
    if (each.element === table) node = each;
    else each.children.forEach(find);
  };
  nodes.forEach(find);
  const cells: ChromeCell[] = [];
  // The cells whose text came into another cell with a run cut off a link's end.
  const afterLink = new Set<PdfStructureElement>();
  const rows = node ? rowsOf(node) : [];
  rows.forEach((row, rowIndex) => {
    cellsOf(row).forEach((cell, column) => {
      const texts: string[] = [];
      const absorbed = new Set<PdfStructureElement>();
      const gather = (each: ChromeNode) => {
        if (each.runs) {
          texts.push(each.name ?? '');
          for (const run of each.runs) for (const piece of run.pieces) {
            const owner = piece.id === undefined ? undefined : idOwner.get(piece.id);
            if (owner && owner !== cell.element && owner !== table && !isBlank(piece.text)) {
              absorbed.add(owner);
              if (run.orphan) afterLink.add(owner);
            }
          }
        }
        each.children.forEach(gather);
      };
      gather(cell);
      cells.push({ element: cell.element!, role: cell.role === 'cell' ? 'cell' : 'rowheader', row: rowIndex, column, text: squeeze(texts.join(' ')), absorbed: [...absorbed] });
    });
  });
  const present = new Set(cells.map(cell => cell.element));
  const dropped = new Map<PdfStructureElement, ChromeCell | undefined>();
  const outside = new Map<PdfStructureElement, PdfStructureElement>();
  for (const element of tagged) {
    if (present.has(element)) continue;
    const into = cells.find(cell => cell.absorbed.includes(element));
    dropped.set(element, into);
    if (into) continue;
    // Its text, or that of a tag in it, read under a tag that is not in one of this table's cells.
    const stray = [...cellOf].flatMap(([tag, cell]) => cell === element ? strays.get(tag) ?? [] : []).find(each => each.into && !cellOf.has(each.into));
    if (stray?.into) outside.set(element, stray.into);
  }

  const notes: string[] = [];
  // Which cells ran into which, for the ones `cause` picks: by the glyphs' distance, or after a link.
  const ranInto = (cause: (absorbed: PdfStructureElement) => boolean) => cells.flatMap(cell => {
    const absorbed = cell.absorbed.filter(cause);
    return absorbed.length > 0 ? [`${list(absorbed.map(named))} ran into ${named(cell.element)}`] : [];
  });
  const near = ranInto(absorbed => !afterLink.has(absorbed));
  if (near.length > 0) notes.push(`${list(near)}: Chrome reads text that sits close together as one cell, and the cells that lost theirs are gone.`);
  const linked = ranInto(absorbed => afterLink.has(absorbed));
  if (linked.length > 0) notes.push(`${list(linked)}: Chrome reads on past the end of a link, and the cells that lost their text are gone.`);
  for (const into of new Set(outside.values())) {
    const cellsRead = [...outside].flatMap(([cell, tag]) => tag === into ? [named(cell)] : []);
    notes.push(`${list(cellsRead)} ${cellsRead.length === 1 ? 'is' : 'are'} read with ${named(into)}, outside the table, and ${cellsRead.length === 1 ? 'is' : 'are'} gone from it.`);
  }
  const empty = [...dropped].filter(([element, into]) => into === undefined && !outside.has(element)).length;
  if (empty > 0) notes.push(`${empty === 1 ? 'An empty cell is' : `${empty} empty cells are`} not in the tree, so the cells after ${empty === 1 ? 'it move' : 'them move'} a column over.`);
  if (tagged.some(cell => cell.role === 'TH' && cell.scope !== 'Row')) notes.push('Every TH is a row header to Chrome, which reads no Scope: the table has no column headers.');
  if (tagged.some(cell => cell.headers?.length)) notes.push('Chrome reads no /Headers: no cell is linked to its headers.');
  if (tagged.some(cell => cell.rowSpan !== undefined || cell.colSpan !== undefined)) notes.push('Chrome reads no /RowSpan or /ColSpan: every cell covers one row and one column.');
  if (table.summary?.trim()) notes.push('Chrome reads no /Summary: the table has no description.');
  return { element: table, rows: rows.length, columns: Math.max(0, ...rows.map(row => cellsOf(row).length)), cells, dropped, outside, notes };
}

const some = (items: readonly string[]) => items.length > 3 ? `${items.slice(0, 3).join('; ')}; and ${items.length - 3} more` : items.join('; ');

/**
 * What stands out in how Chrome presents a page, as sentences: text read under another tag than its own and the tags
 * that are gone for it, headings without their level, figures that are gone. What runs together inside one table is
 * left to that table's own notes (`chromeTable`).
 */
export function chromeNotes(built: ChromePage, { elements }: PdfStructurePage, text: PdfText): string[] {
  const parentOf = new Map<PdfStructureElement, PdfStructureElement>();
  const tableOf = new Map<PdfStructureElement, PdfStructureElement>();
  const all: PdfStructureElement[] = [];
  const visit = (element: PdfStructureElement, table?: PdfStructureElement) => {
    all.push(element);
    const within = element.role === 'Table' ? element : table;
    if (within) tableOf.set(element, within);
    for (const child of element.children) {
      parentOf.set(child, element);
      visit(child, within);
    }
  };
  for (const element of elements) visit(element);
  const above = (element: PdfStructureElement, other: PdfStructureElement): boolean => {
    for (let each = parentOf.get(element); each; each = parentOf.get(each)) if (each === other) return true;
    return false;
  };
  const strays = [...built.strays].flatMap(([from, each]) => each.map(stray => ({ from, ...stray })))
    .filter(({ from, into }) => !(into && tableOf.has(from) && tableOf.get(from) === tableOf.get(into)));
  const told = ({ from, into, text: moved }: (typeof strays)[number]) =>
    `${quote(moved)} (${from.role}${built.byElement.has(from) ? '' : ', gone from the tree'}) is read ${into ? `with ${named(into)}` : 'in a paragraph of its own'}`;

  const notes: string[] = [];
  const linked = strays.filter(stray => stray.afterLink);
  if (linked.length > 0) notes.push(`${some(linked.map(told))}: Chrome reads on past the end of a link.`);
  const near = strays.filter(stray => !stray.afterLink);
  // A list item's text that starts close after its marker: the same in every list, so said once.
  const marker = near.filter(({ from, into }) => into?.role === 'Lbl' && parentOf.has(into) && above(from, parentOf.get(into)!));
  if (marker.length > 0) notes.push('A list item’s first line is read as its marker’s text (Lbl); its body (LBody) keeps only the lines after it.');
  // Text of a tag read as its container's loses only the tag: left out.
  const other = near.filter(stray => !marker.includes(stray) && !(stray.into && above(stray.from, stray.into)));
  if (other.length > 0) notes.push(`${some(other.map(told))}: Chrome reads text that sits close together as one.`);
  if (all.some(element => /^H[1-6]$/.test(element.role) && built.byElement.has(element))) notes.push('Chrome gives headings no level: H1 to H6 read alike.');
  const paths = built.drawnRead
    ? all.filter(element => element.role === 'Figure' && !built.byElement.has(element) && (text.content.get(element)?.length ?? 0) > 0 && !built.strays.has(element))
    : [];
  if (paths.length > 0) notes.push(`${list(paths.map(named))} (Figure) ${paths.length === 1 ? 'is' : 'are'} gone from the tree, alt text and all: ${paths.length === 1 ? 'it is' : 'they are'} drawn as paths, and Chrome keeps only images.`);
  return notes;
}
