import { useEffect, useState } from 'react';
import type { StructurePanelPdfJs as PanelPdfJs } from '../panel.js';
import { collectText, readDocument, type PdfElementBoxes, type PdfMarkInfo, type PdfStructurePage, type PdfStructureSource, type PdfStructureWarning, type PdfText } from '../structure.js';

export type { PanelPdfJs };

export interface Read {
  tagged: boolean;
  pages: PdfStructurePage[];
  warnings: PdfStructureWarning[];
  /** Where each element is drawn on its page. */
  boxes: PdfElementBoxes;
  /** The document as drawn: what the models of the viewers need besides the tags. */
  text: PdfText;
  /** pdf.js's `OPS`, when the page gave a pdf.js that has it: what the Readers view reads a page's drawing with. */
  ops?: Readonly<Record<string, number>>;
  /** The pdf.js document, open while this is the PDF to show, for the page view to draw from. */
  document: PdfStructureSource;
}

export interface ReadState {
  /** The newest PDF read; kept while a newer one is read. */
  read?: Read;
  reading: boolean;
  /** Why the newest PDF could not be read. */
  error?: unknown;
}

/**
 * The tags of `bytes`, read with the page's pdf.js, and their warnings. A new PDF is read in place of the one being
 * read, whose result is dropped; pdf.js gets a copy of the bytes, as it detaches the buffer it is given. The pdf.js
 * document stays open until another PDF takes its place or the panel goes, so the page view can draw its pages.
 */
export function useStructure(pdfjs: PanelPdfJs, bytes: Uint8Array | undefined): ReadState {
  const [state, setState] = useState<ReadState>({ reading: bytes !== undefined });
  useEffect(() => {
    if (bytes === undefined) {
      setState({ reading: false });
      return;
    }
    setState(previous => ({ read: previous.read, reading: true }));
    let current = true;
    let task: ReturnType<PanelPdfJs['getDocument']> | undefined;
    let destroyed = false;
    const destroy = () => {
      if (destroyed || !task) return;
      destroyed = true;
      task.destroy().catch(() => {});
    };
    (async () => {
      try {
        task = pdfjs.getDocument({ data: bytes.slice(), verbosity: 0, isEvalSupported: false, disableFontFace: true, useSystemFonts: false });
        const document = await task.promise;
        const boxes: PdfElementBoxes = new WeakMap();
        const text: PdfText = collectText();
        const read = await readDocument(document as PdfStructureSource & { getMarkInfo(): Promise<PdfMarkInfo> }, boxes, text);
        if (current) setState({ read: { ...read, boxes, text, document, ...(typeof pdfjs.OPS === 'object' && pdfjs.OPS !== null ? { ops: pdfjs.OPS } : {}) }, reading: false });
      } catch (error) {
        if (current) setState({ reading: false, error });
        destroy();
      }
    })();
    return () => {
      current = false;
      destroy();
    };
  }, [pdfjs, bytes]);
  return state;
}
