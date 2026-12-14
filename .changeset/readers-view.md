---
'@typfolio/dev-tools': minor
---

The tags panel has a Readers view: each page as two PDF viewers present it to a screen reader, Firefox's viewer (pdf.js) and Chrome's in its tagged mode. A screen reader reads the tree a viewer builds from the tags, not the tags, and each viewer builds its own. For each viewer the view lists that tree with the role of each node, shows every table as a grid with each cell's role and the header cells the viewer attaches to it, and notes what stands out, such as headers a viewer does not read or text read under another tag. The selected tag is marked in both. The view is off until the toolbar's "Readers" button is pressed.

Both are models of a viewer, not readings of a browser, checked in the browser tests against Firefox 157 and Chrome 158. Chrome's is the mode behind its `PdfTags` flag, off by default; Chrome's default mode does not read the tags. The package README lists what the models leave out.

`pdfjs` as given to the panel may carry pdf.js's `OPS`, as the `pdfjs-dist` module does: the Readers view reads what a page draws with it. The structure `inspectPdf` and `readStructure` return has `rowSpan` and `colSpan` on a cell that covers more than one row or column. `dist/panel.js` grows by about 12 kB gzipped.
