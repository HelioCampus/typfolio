# @typfolio/dev-tools

## 0.9.0

### Minor Changes

- 84db977: The tags panel has a Readers view: each page as two PDF viewers present it to a screen reader, Firefox's viewer (pdf.js) and Chrome's in its tagged mode. A screen reader reads the tree a viewer builds from the tags, not the tags, and each viewer builds its own. For each viewer the view lists that tree with the role of each node, shows every table as a grid with each cell's role and the header cells the viewer attaches to it, and notes what stands out, such as headers a viewer does not read or text read under another tag. The selected tag is marked in both. The view is off until the toolbar's "Readers" button is pressed.

  Both are models of a viewer, not readings of a browser, checked in the browser tests against Firefox 157 and Chrome 158. Chrome's is the mode behind its `PdfTags` flag, off by default; Chrome's default mode does not read the tags. The package README lists what the models leave out.

  `pdfjs` as given to the panel may carry pdf.js's `OPS`, as the `pdfjs-dist` module does: the Readers view reads what a page draws with it. The structure `inspectPdf` and `readStructure` return has `rowSpan` and `colSpan` on a cell that covers more than one row or column. `dist/panel.js` grows by about 12 kB gzipped.

### Patch Changes

- ea359b5: The rows of the tags panel are 24px tall, and the button that opens or closes a tag is 24px square, up from 22px and 18px. That is the smallest pointer target WCAG 2.5.8 accepts, and what Lighthouse checks for.
- 1432994: The tags panel picks the standard veraPDF validates against from its own list instead of the browser's select: what the file declares, with a line on what that means, then the standards under PDF/UA, PDF/A and WTPDF. The arrow keys, Home, End and first letters move through it, and Escape closes the list without closing the panel. `dist/panel.js` now bundles Ark UI for it; `THIRD_PARTY_NOTICES.md` lists what that brings.

## 0.8.0

### Patch Changes

- Updated dependencies [7215f69]
  - @typfolio/core@0.8.0

## 0.7.0

### Minor Changes

- 663a6cd: A new entry, `@typfolio/dev-tools/validate`, validates a PDF against PDF/UA or PDF/A with veraPDF compiled to WebAssembly: `validatePdf(bytes, { flavour })` and `createPdfValidator({ wasm? })` return which rules failed and how often, with veraPDF's topics for each rule and, for each failed check, what was wrong (with the values found) and where, a report also carries what veraPDF logged while reading the file (`logs`), which a file can pass with, and `formatValidationReport` prints a report as text. A new command, `typfolio-validate`, does the same for files from a shell or a CI step and exits with 0, 1 or 2. `validateDeclaredPdf(bytes)` and `typfolio-validate --flavour auto` validate a file against every standard it declares in its metadata; a file that declares none is reported as not validated, not as passing. The tags panel takes a `validator` and then shows veraPDF's findings as a third view beside the tags and the page: what to validate against (first, what the file declares), a "Validate" button, and the verdict with each failed rule, which opens to its failed checks. With a validator that can read what a file declares, each PDF is validated against that as soon as it is on show, without the button, while the panel is open. The panel's "selected tag" view is gone: what it showed beyond the tag's row (its path, a cell's headers, a table's columns and summary, what it holds, its problems) now shows under the selected row, and without a validator the tags and the page share the panel. The validator is `@typfolio/verapdf-wasm`, a new optional peer dependency that is loaded only by the new entry; it is a package of its own because its binary carries Oracle's GraalVM Free Terms.

## 0.6.0

### Minor Changes

- d97bf89: The tags panel draws the page beside the tags, with the page's pdf.js, and marks the selected tag on it. Moving over the page marks the tag under the pointer and a click selects it in the list; the page follows the selection, and a "Page" button hides it. The mark covers the tag's text or a figure's own box. The panel now keeps the pdf.js document open while it is the PDF on show, and frees it when another takes its place or the panel is removed. The tags, the page and the selected tag are divided by lines that can be dragged, or moved with the arrow keys, to resize them; a double click resets one. In a narrow panel the three stack. The devtools toolbar has a "Fill the page" button that puts the panel over the whole page, and back. A tag's row has a "Copy" button, shown on hover or focus, that copies its text or a figure's alt text. The selected tag's row shows its whole text instead of one cut-off line.
- 9256249: The structure keeps what a tagged table says about its cells: `summary` on a `Table`, `scope` (`Row`, `Column`, `Both`) and `id` on a `TH`, and `headers` on a `TH` or `TD` (the ids of the header cells that label it). The tags panel shows a header cell's scope, a table's summary, and the headers of the selected cell by their text; a table's "Columns" line no longer lists row headers.

## 0.5.0

### Patch Changes

- Updated dependencies [bdb7fc5]
  - @typfolio/core@0.5.0

## 0.4.0

### Minor Changes

- a46a755: Structure panel: a PDF's tags in the page while you work on a template.

  - `@typfolio/dev-tools/panel`: `mountStructureDevtools(options)` adds a button with the number of structure problems found (in the corner `buttonPosition` names) that opens a panel along a side of the page (`position`: bottom, top, left or right; its toolbar moves it); `mountStructurePanel(element, options)` shows the panel in an element of yours. The panel lists each page's tags in reading order, the structure warnings with the tag each is about, and the selected tag's text, alt text and language, with a filter by role or text.
  - React is bundled into the entry, so a page needs no React of its own; the page passes its own pdf.js. `THIRD_PARTY_NOTICES.md` carries React's licence.

- a46a755: Structure warnings: what a screen reader user would trip over, including what a PDF/UA-1 compile accepts.

  - `@typfolio/dev-tools/pdf`: `inspectPdf` reports `structure`, each page's tags in reading order with their text, alt text and language.
  - `@typfolio/dev-tools/pdf`: `structureWarnings(pages)` lists a table without header cells, several pages without a heading, headings that skip a level and a figure without alt text, each with its page and element. A PDF/UA-1 compile refuses the last two but accepts the first two. `checkStructure(bytes)` reads a PDF and returns them, or one `untagged` warning for a PDF that is not tagged. `readStructure(document)` reads the pages from a pdf.js document you already loaded, without loading pdf.js itself.
  - `@typfolio/dev-tools`: `check` and `checkTemplate` take `structure`, a function such as `checkStructure`. A mode whose PDF has warnings is not `ok`, and its result lists them in `structure`. The main entry still never loads pdf.js.
  - `@typfolio/dev-tools/pdf`: a heading's text no longer includes text that an artifact draws inside it.

### Patch Changes

- Updated dependencies [2815e1a]
  - @typfolio/core@0.4.0

## 0.3.0

### Minor Changes

- A template is a function that takes its data: `compile(report(data, { header: headerData }), { assets, pdf })`. One way to define a template, one way to compile it, and the same in React.

  - `@typfolio/core` (breaking): `defineTemplate({ entrypoint?, files, schema?, schemaPath?, partials? })` and `definePartial({ files, schema?, schemaPath, partials? })` take the schema and the path its file reads the data at directly; `defineInput` is removed. A template is a function: called with its data, and its partials' data by key, it returns the document to compile (`report(data)` without partials, `report()` without data). The call is typed by the schemas: a missing or unknown partial key, or data of the wrong shape, is a type error. `TemplateDefinition<T, P>` can be called with a generic `T` (an application's own export hook) without a cast.
  - `@typfolio/core` (breaking): `compile(document, { assets?, pdf?, signal?, validate? })` replaces `compile({ template, input, partials, assets, pdf }, { signal })`. Plain templates are removed: a template string, `{ entrypoint, files }` requests, `templateFromFiles`, the reserved `/input.json`, and the `PdfRequest`, `PdfTemplate`, `AnyPdfRequest`, `TemplateRequest` and `JsonValue` types. A template that reads `json("/input.json")` works with `schemaPath: 'input.json'`. Under Typfolio, `@local/typfolio`'s `input()` takes only `json.with(...)`.
  - `@typfolio/core`: `validate: false` skips the schemas (the types still apply); missing data is still an `INVALID_REQUEST`. Data passed to a template that has no `schemaPath` is an `INVALID_REQUEST` instead of being dropped.
  - `@typfolio/react` (breaking): `usePdf(document, options)`, where the document is `report(data, { header })` or `({ render, attach }) => report(...)`, and `options` is `{ client, deps?, assets?, pdf?, charts?, enabled?, validate?, onSuccess?, onError?, onSettled? }`. The `template` and `data` options are removed, and `validate` is a boolean as in core. A document value is compared by its template and its data as JSON, so one written inline does not recompile. The result type is `UsePdfResult` (was `PdfDocument`, now core's document type); `PdfData` and `AnyPdfTemplate` are removed and `PdfSource` is added. Passing the template itself, not called, is reported as `INVALID_REQUEST` through `error`.
  - `@typfolio/workers` (breaking): `client.compile(document, { assets?, pdf?, signal?, timeoutMs?, validate? })`, and batch jobs are `{ id, document, assets?, pdf?, timeoutMs?, validate? }`.
  - `@typfolio/dev-tools` (breaking): `check` and `checkTemplate` take a template made with `defineTemplate` only. `inputSchemaFiles` takes templates, partials and `{ schema, schemaPath }` pairs. An asset key with a leading slash now names the same data path.
  - `@typfolio/core`: `defineTemplate` with a `schema` but no `schemaPath` is a type error (it was refused only at runtime).
  - `@typfolio/react`: a disabled `usePdf` checks nothing, so `usePdf(report(data), { enabled: data !== undefined })` stays idle while its data loads; enabling it checks the current document.

### Patch Changes

- Updated dependencies
  - @typfolio/core@0.3.0

## 0.2.0

### Minor Changes

- 4971d15: A PDF kept up to date with its inputs, with charts drawn at the template's size; templates whose parts have data of their own, each checked by its schema.

  - `@typfolio/core`: `defineTemplate`, `definePartial` and `defineInput` describe a template whose parts read data of their own, such as a shared header with the institution and its logo. Each input pairs a Standard Schema (Zod, Valibot, ArkType, …) with the path of its JSON Schema file; the Typst file reads its data with `input(json.with("./header.schema.json"))`, a sample in the editor and the request's data under Typfolio. A request is `{ template, input, partials: { header: … } }`, typed by the schemas (`TemplateRequest`), and every `compile` (core, worker, React) type-checks it. Data is checked before compiling; data that does not match rejects with the new error code `INVALID_INPUT`, which lists the issues. Such a template compiles only the files it declares, and a file it imports without declaring it fails with a `file-not-found` diagnostic. Plain templates and `/input.json` work as before.
  - `@typfolio/core`: diagnostic codes. A diagnostic Typfolio recognises carries a `code`, the facts as fields and a one-line message linking to `docs/errors.md`: `file-not-found` (with `file`: a missing import, JSON file or image, where Typst only said "failed to load file (is a directory)") and `missing-glyph` (with `text`: a character no loaded font can draw, refused by a PDF standard). Switch on `code` rather than on messages.
  - `@typfolio/core`: a PDF standard's failure (an image without alt text, a missing glyph) reads as its message, one diagnostic per failure, instead of the binding's Rust debug text.
  - `@typfolio/core`: the Typst package every compile mounts is embedded without its comments (about 0.7 KB less in an application's bundle); the files shipped for editors keep them.
  - `@typfolio/core`: `createAttachments()` numbers the files a request carries: `add(bytes, "png")` returns `/attachments/0.png` to put in the data.
  - `@typfolio/core`, `@typfolio/dev-tools`: the sample builder draws a placeholder image for a string whose `contentMediaType` is an image, so `image(data.logo)` compiles in the editor and in checks.
  - `@typfolio/core` (breaking, types only): `PdfClient.compile` is generic so that it can check a defined template's request. A custom client whose `compile` takes only `PdfRequest` must take `AnyPdfRequest`.
  - `@typfolio/workers`: a defined template's data is checked on the calling thread, and only the data crosses to the worker. In a batch, a job whose data fails its schema is that job's error; the rest still compile.
  - `@typfolio/dev-tools`: `inputSchemaFiles(definitions, { toJSONSchema? })` gives each input's JSON Schema file by path, to write for the editor and to compare in a test; `check` takes a defined template and compiles only the files it declares.
  - `@typfolio/react` (breaking): `usePdf` is the React API. `PdfProvider`, `usePdfClient`, `usePdfCompilation` and `usePdfObjectUrl` are removed: pass the client to `usePdf` (`client` is required), use its `url`, keep submitted data in state and `enabled` for a compile on click, and call `client.compile(request)` for a one-off PDF.
  - `@typfolio/react`: new `usePdf(options)`: it builds the data (`data: ({ render, attach }) => ({ input, partials })`, rebuilt when `deps` change, typed by the template), draws the charts `render(<Chart … />)` adds, compiles, and compiles again when its inputs change. `attach(bytes, extension)` adds a file such as a logo. A defined template's schemas are checked before anything is drawn. It returns the status, the newest `result`, an object `url`, `download(fileName?)`, `rebuild()`, `cancel()` and `<AssetRenderer />`, which you render once in your tree: the charts draw in it, off the page, with your providers and CSS. Unchanged charts are not drawn again.
  - `@typfolio/react`: `usePdf` takes `validate`: throw to reject the data (for a plain template, with your schema library); nothing is drawn or compiled, and the error is reported. Where the platform has no object URLs (jsdom), `url` stays undefined instead of throwing.
  - `@typfolio/react`: `render()` returns absolute paths (`/charts/0.svg`), so a template reads a chart with `image(path)` from any of its files.
  - `@typfolio/core`, `@typfolio/dev-tools`: the sample builder expands a recursive schema one level and ends it in empty lists (it used to leave a `null` item in a list), and resolves `"$ref": "#"`.
  - `@typfolio/react`: `react-dom` (18.2 or newer) is now a peer dependency.
  - `@typfolio/core`: `createLazyCompiler(options)`, a synchronous `PdfClient` that loads its compiler on the first compile, retries a failed load, and queues calls.
  - `@typfolio/core`: `serializeSvg(svg, { fontFamily?, beforeSerialize? })` from `@typfolio/core/capture/svg`, the serializer behind `svgCapture`, for an SVG element you already hold.
  - `@typfolio/core` (breaking): `svgCapture`'s `removeSelectors` is replaced by `beforeSerialize(svg)`, and `domPngCapture`'s by `beforeRasterize(element)`. Each runs on the copy before it is written, never on the live page: `svgCapture({ beforeSerialize: svg => svg.querySelector('.tooltip')?.remove() })`.
  - `@typfolio/dev-tools`: `check` and `checkTemplate` take `assets`, the files a template reads besides its input, as a request does.
  - All packages: top-level `types` and, for subpath entries, `typesVersions`, so TypeScript projects that still use `moduleResolution: "node"` (which ignores `exports`) find the declarations.
  - `@typfolio/core`: an SVG whose clone carries its own `xmlns` attribute (Highcharts sets one) no longer serializes with the namespace declared twice, which was invalid XML.

### Patch Changes

- Updated dependencies [4971d15]
  - @typfolio/core@0.2.0

## 0.1.0

### Minor Changes

- First npm release of the Typfolio packages: the Typst WebAssembly compiler (`@typfolio/wasm`), the framework-independent PDF compiler (`@typfolio/core`), template and PDF checks for development (`@typfolio/dev-tools`), Web Worker execution (`@typfolio/workers`) and headless React bindings (`@typfolio/react`).

### Patch Changes

- Updated dependencies
  - @typfolio/core@0.1.0
