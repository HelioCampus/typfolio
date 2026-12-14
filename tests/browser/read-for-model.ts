// The tags and the document as drawn, read with pdf.js as the tags panel reads them: what the models of the viewers
// (dev-tools' viewer.ts and viewer-chrome.ts) are run on in the reader specs, which hold them to the real viewers.
import { collectText, readDocument, readDrawn, type PdfMarkInfo, type PdfStructurePage, type PdfStructureSource, type PdfText } from '../../packages/dev-tools/dist/structure.js';

/**
 * `drawn` also reads pdf.js's operator list of every page, which says where images and space glyphs are: what Chrome's
 * model needs to be right about a figure drawn as paths and about the text after a link. The panel reads it for the
 * page its Readers view shows; without pdf.js's `OPS` it reads none.
 */
export async function readForModel(bytes: Uint8Array, { drawn = true } = {}): Promise<{ pages: PdfStructurePage[]; text: PdfText }> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs') as unknown as {
    OPS: Record<string, number>;
    getDocument(source: Record<string, unknown>): { promise: Promise<PdfStructureSource & { getMarkInfo(): Promise<PdfMarkInfo> }>; destroy(): Promise<void> };
  };
  const task = pdfjs.getDocument({ data: new Uint8Array(bytes), disableFontFace: true, useSystemFonts: false, isEvalSupported: false, verbosity: 0 });
  try {
    const document = await task.promise;
    const text = collectText();
    const { pages } = await readDocument(document, undefined, text);
    if (drawn) for (const page of pages) await readDrawn(document, page, text, pdfjs.OPS);
    return { pages, text };
  } finally {
    await task.destroy();
  }
}
