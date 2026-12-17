<div align="center">
<img src="docs/media/mark.svg" width="64" alt="">
<h1>Typfolio</h1>
<p><sub><b>TYPST × TYPESCRIPT × WEBASSEMBLY</b></sub></p>
<h3>Accessible PDFs, made in the browser, <i>checked anywhere.</i></h3>
<p>Typst compiled to WebAssembly turns typed data into tagged PDF/UA documents with no PDF server. veraPDF compiled to WebAssembly checks any PDF, from any tool, with no Java.</p>
<p><b>Create</b> a document from a Typst template and a JSON Schema, in the page or in Node. <b>Inspect</b> its tags the way a screen reader gets them. <b>Verify</b> it, or any other PDF, against PDF/UA and PDF/A.</p>
<p>Live demos: <a href="https://typfolio.kerematam.com/">create</a> · <a href="https://typfolio.kerematam.com/inspect">inspect</a> · <a href="https://typfolio.kerematam.com/validate">validate</a> · <a href="#packages">Packages and guides</a></p>
</div>

<table>
<tr>
<td width="33%" align="center" valign="top">
<h3>Create</h3>
<p><code>@typfolio/core</code><br><code>@typfolio/typst-wasm</code><br><code>@typfolio/react</code></p>
<hr>
<picture>
  <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="docs/media/schema-to-pdf-static-dark.svg">
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/media/schema-to-pdf-static-light.svg">
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/schema-to-pdf-dark.svg">
  <img width="300" alt="A JSON Schema with a few lines of sample data, an arrow labelled Typst WASM, and a PDF page whose heading, table and figure carry tags, labelled PDF/UA-1." src="docs/media/schema-to-pdf-light.svg">
</picture>
<br><sub>A JSON Schema in, a PDF/UA-1 document out, through Typst WASM.</sub>
<p><a href="https://typfolio.kerematam.com/#demos">Live demo</a><br><a href="#create-a-tagged-pdf">Jump to Create ↓</a></p>
</td>
<td width="33%" align="center" valign="top">
<h3>Inspect</h3>
<p>&nbsp;<br>&nbsp;<br><code>@typfolio/dev-tools</code></p>
<hr>
<picture>
  <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="docs/media/inspect-tags-static-dark.svg">
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/media/inspect-tags-static-light.svg">
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/inspect-tags-dark.svg">
  <img width="300" alt="A tag tree behind a tilted PDF page. H1, Table and Figure light up in the tree one after another while the matching heading, table and figure glow on the page." src="docs/media/inspect-tags-light.svg">
</picture>
<br><sub>The tags panel: follow a PDF tag by tag.</sub>
<p><a href="https://typfolio.kerematam.com/inspect">Live demo</a><br><a href="#inspect-the-tags">Jump to Inspect ↓</a></p>
</td>
<td width="33%" align="center" valign="top">
<h3>Verify</h3>
<p>&nbsp;<br><code>@typfolio/verapdf-wasm</code><br><code>@typfolio/dev-tools</code></p>
<hr>
<picture>
  <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="docs/media/browser-pdf-static-dark.svg">
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/media/browser-pdf-static-light.svg">
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/browser-pdf-dark.svg">
  <img width="300" alt="A browser window in which a PDF page is built, then three ticks: made in the browser, checked by veraPDF, no server and no upload." src="docs/media/browser-pdf-light.svg">
</picture>
<br><sub>Made and checked in the browser, nothing uploaded.</sub>
<p><a href="https://typfolio.kerematam.com/validate">Live demo</a><br><a href="#verify-with-verapdf">Jump to Verify ↓</a></p>
</td>
</tr>
</table>

## Create a tagged PDF

A `.typ` template and a JSON object become a real, typeset, tagged PDF inside the user's browser: `= Heading` is an H1, a `table` is a Table with TH cells, `image(alt:)` is a Figure. PDF/UA-1 and PDF/A on request, compiled in one pass with nothing to patch afterwards. Nothing is uploaded, nothing is queued, and the same packages run in Node for batch jobs and tests.

```sh
npm install @typfolio/core @typfolio/typst-wasm zod
```

```typ
// main.typ
#import "@local/typfolio:0.1.0": input
#let data = input(json.with("./report.schema.json"))

#set document(title: data.title)
= #data.title
#data.summary
```

```ts
import { createCompiler, defineTemplate } from '@typfolio/core';
import wasmUrl from '@typfolio/typst-wasm/compiler.wasm?url'; // Vite; any URL to the asset works
import mainSource from './main.typ?raw';
import { z } from 'zod'; // or any Standard Schema library: Valibot, ArkType, …

const report = defineTemplate({
  files: { 'main.typ': mainSource },
  schema: z.object({ title: z.string(), summary: z.string() }),
  schemaPath: 'report.schema.json',
});

const compiler = await createCompiler({ wasm: wasmUrl, fonts: ['/fonts/report.otf'] });
const { bytes } = await compiler.compile(
  report({ title: 'Quarterly report', summary: 'Application data goes here.' }),
  { pdf: { standards: ['ua-1'] } },
);
// bytes is the PDF: preview it, download it or upload it
```

A routed React example with direct and worker-backed pages is `npm run dev:react` ([examples/README.md](./examples/README.md)).

### Templates, schemas and checks

```text
src/report/
  main.typ              #import "@local/typfolio:0.1.0": input
                        #let data = input(json.with("./report.schema.json"))
  partials/layout.typ
  report.schema.ts      the application's schema (Zod here)
  report.schema.json    its JSON Schema, generated; editor only, never sent at runtime
  template.ts           defineTemplate
```

The application's schema does three jobs. It types the template call: `defineTemplate` checks the data with it before compiling, and any Standard Schema library works (Zod, Valibot, ArkType), Typfolio has no validator of its own. It completes the template in the editor: `inputSchemaFiles(report)` from `@typfolio/dev-tools` returns the JSON Schema for a script to write next to the template, and `input(json.with("./report.schema.json"))` returns the data at runtime but a sample built from that schema in the editor, so Tinymist completes `#data.`; the one editor setting is `"tinymist.typstExtraArgs": ["--package-path", "node_modules/@typfolio/core/typst-packages"]`. And it checks the template in CI, with nothing written to disk:

```ts
import { createTemplateChecker } from '@typfolio/dev-tools'; // installed as a devDependency

const checker = await createTemplateChecker({ wasm, fonts });
const result = await checker.check(report, { pdf: { standards: ['ua-1'] } }); // modes default to ['minimal', 'full']
// minimal: required fields only, owner = null, students = []  → catches unguarded optional data
// full:    every field present, one student               → catches fields the schema no longer has
```

A shared part with data of its own, such as a header, is a partial: `definePartial({ files, schema, schemaPath })`, listed once in the template (`partials: { header }`) and given its data by key, `report(data, { header: headerData })`. Path rules, the minimal-mode rules and the test-runner recipe are in [docs/template-authoring.md](./docs/template-authoring.md); error and diagnostic codes are in [docs/errors.md](./docs/errors.md).

### How it works

```mermaid
flowchart LR
  subgraph App["Your application"]
    T[".typ template folder + schemas"] --> R
    J["Typed data"] --> R
    A["Assets: logos, captured charts"] --> R
    R["report(data, { header })"]
  end
  R --> C
  subgraph Core["@typfolio/core"]
    C["Virtual file system<br/>template files · data at its schema path · assets · @local/typfolio"] --> W["Typst compiler (WASM)"]
    W --> P["PDF bytes + diagnostics"]
  end
  subgraph Workers["@typfolio/workers (optional)"]
    Q["Queue · pool · cancel · batch"]
  end
  R -. "same document" .-> Q --> C
```

The compiler never touches the host file system or the network. Everything a compile can see is what the document and its options mounted, plus the bundled `@local/typfolio` helper package. Fonts and the WASM are loaded from where you say: no implicit font CDN, no remote package downloads. The compiler is built from a pinned upstream revision with pinned Rust and wasm-bindgen, ships with a provenance file the tests verify, and runs under a strict Content Security Policy with `'wasm-unsafe-eval'` alone.

| Concern | What you get |
|---|---|
| Document model | `compile(report(data, { header: headerData }), { assets, pdf })`: a template called with its data and its partials' data, binary assets, PDF options. Each job is isolated; nothing leaks between compiles |
| Workers | `@typfolio/workers` keeps the UI responsive: bounded pool of web workers, FIFO queue, per-job `AbortSignal`, timeouts, hard cancellation by terminating the worker mid-compile, worker replacement and streaming batches |
| React | `usePdf` from `@typfolio/react`: a PDF kept up to date with its data, like a query, with charts drawn at the PDF's size, over either client |
| Deterministic output | With a fixed creation timestamp the bytes are identical on every run, so a PDF can be snapshot-tested like any other build artifact |
| Browser capture | Turn a live chart (SVG) or DOM region (PNG via html2canvas) into an asset with mandatory alt text, so what the user sees on screen lands in the PDF; only possible because compilation happens in the page |

### Why not a PDF library

We had to ship PDFs that meet accessibility standards: tagged, PDF/UA-1, and checked. Our first version was a server-side JavaScript pipeline: pdfmake drew the pages, and since none of the JavaScript PDF libraries we looked at builds the structure tree for you,[^1] a pdf-lib post-processor rewrote the bytes afterwards to add the tags. It could only ever produce paragraphs, never headings or tables, because which text is a heading is not in the bytes any more, and it still failed WCAG 1.3.1. Structure has to be written where the meaning still exists, in the source, and compiled in one pass. Typst does that: a heading is a heading, a table a table, and its PDF/UA-1 export refuses what breaks the standard's rules. As WASM it compiles the same report in the browser in the same time as on a server, with nothing uploaded. Typfolio adds the developer side: a typed contract between data and template, editor completion for that data, and checks that catch a drifted template before a user does.

[^1]: Checked in October 2026 against the published code. pdfmake 0.3.12 passes `tagged` and `subset: "PDF/UA"` through to PDFKit and makes no structure calls of its own; its `headlineLevel` only drives page breaks and `headerRows` only repeats rows visually. pdf-lib 1.17.1 (its last release, from 2021), jsPDF 4.2.1 and `@react-pdf/renderer` 4.9.0 contain no tagging code; react-pdf's PDFKit fork carries the API, but the renderer never calls it ([diegomura/react-pdf#1790](https://github.com/diegomura/react-pdf/issues/1790), open since 2022). PDFKit 0.20.2 has a [tagging API](https://pdfkit.org/docs/accessibility.html), but you build every element and mark every artifact by hand, annotations and forms are not covered, and nothing validates the result.

If you need SVG or canvas rendering, incremental preview or Typst package imports, [typst.ts](https://github.com/Myriad-Dreamin/typst.ts) is the right tool. If you need one PDF per data record with a typed contract, structure you can check and no network access, that is what Typfolio is for. On a laptop a 50-page PDF/UA report compiles in about 220 ms and a one-page document in 5–50 ms; the compiler is a 24 MB WASM asset (6.4 MB with Brotli) that the browser downloads once, and it is tested in Chromium, Firefox and WebKit. [docs/comparison.md](./docs/comparison.md) compares it with the other Typst builds for JavaScript and with headless Chrome, react-pdf, pdfmake and others; the tables are in [docs/measurements.md](./docs/measurements.md).

## Inspect the tags

The compiler tags what the template marks up: `= Heading` becomes an H1, `table` a Table with TH header cells, `figure(image(alt: ...))` a Figure with its alt text. A title set in a bigger face is a paragraph, not a heading. So write structure, and check for it. `@typfolio/dev-tools` reads the tags of any PDF, whoever made it, and shows them where you work.

```sh
npm install --save-dev @typfolio/dev-tools pdfjs-dist
```

**In the page.** While you edit, `mountStructureDevtools` from `@typfolio/dev-tools/panel` shows the tags beside the page they tag, the structure warnings, and veraPDF's verdict on every compile. The [live demo](https://typfolio.kerematam.com/inspect) is that panel on a document whose structure you can take away.

**In a test.** `inspectPdf` reports the facts a test can assert on: the tags of each page in reading order, headings in document order, each figure's alt text, a table's header cells and summary, and the standard the metadata declares. It never says a file conforms; veraPDF does that. `checkStructure` names what the standard accepts but a reader needs, such as a table without header cells or several pages without a heading, and `structure: checkStructure` runs the same warnings in the template check.

```ts
import { checkStructure, inspectPdf } from '@typfolio/dev-tools/pdf';   // needs pdfjs-dist

assert.deepEqual(await checkStructure(bytes), []);

const { headings, structure } = await inspectPdf(bytes); // the tags page by page, as a screen reader gets them
assert.deepEqual(headings.map(h => h.text), ['Quarterly report', 'Results']);
```

**Valid tags can still be read wrong.** A screen reader never reads a PDF's tags. It reads the tree the viewer builds from them, and each viewer builds its own. The panel's Readers view (`@typfolio/dev-tools` 0.9.0) shows each page as two viewers present it to a screen reader, Firefox's viewer (pdf.js) and Chrome's in its tagged mode: the tree with the role of every node, every table as a grid with each cell's role and the header cells the viewer attaches to it, and what stands out, such as a header scope a viewer does not read or text read under another tag. Both are models of the viewers, checked in the browser tests against Firefox 157 and Chrome 158, not readings of the browser you are in; the [dev-tools README](./packages/dev-tools/README.md#structure-panel) lists what they leave out. [PDF accessibility is missing the part HTML settled years ago](https://kerematam.com/posts/between-pdf-tags-and-speech/) is the write-up behind the view.

## Verify with veraPDF

Works on PDFs from any tool: react-pdf, Puppeteer, LaTeX, Word, Typst. The validator is [veraPDF](https://verapdf.org), the reference implementation, built to WebAssembly as `@typfolio/verapdf-wasm`, so there is no Java to install, and the same call runs in a test, in CI and in the browser. The [live demo](https://typfolio.kerematam.com/validate) runs it on any PDF you drop on it, and the file never leaves the page.

```sh
npm install --save-dev @typfolio/dev-tools @typfolio/verapdf-wasm
npx typfolio-validate --flavour auto out/*.pdf   # each file against the standards it declares; exits 1 on a failure
npx typfolio-validate --flavour ua1 report.pdf   # a file against the standard you compiled for
```

```ts
import { validatePdf } from '@typfolio/dev-tools/validate';   // needs @typfolio/verapdf-wasm

assert.ok((await validatePdf(bytes, { flavour: 'ua1' })).compliant);
```

### Three checks, in order

Only the first row needs Typfolio's compiler; the other two work on any PDF. Each catches what the one before lets through:

| | What it catches | Where it runs |
|---|---|---|
| **The compiler** | With PDF/UA-1: an image without alt text, headings that skip a level or start below H1. It refuses to write the file | Every compile; `createTemplateChecker` runs it on schema samples in CI |
| **Structure warnings** | What the standard accepts but a reader needs: a table without header cells, several pages without a heading | `checkStructure` from `@typfolio/dev-tools/pdf` in a test, or `structure: checkStructure` in the template check |
| **veraPDF** | The standard's rules checked on the finished file, by an independent validator: the same one, built to WebAssembly, so there is no Java to install | `validatePdf` from `@typfolio/dev-tools/validate` in a test, `typfolio-validate` in CI, or in the page |

**A pass is not proof.** All three check that the tags present are well formed, not that the content has the tags it needs: bold text in place of a heading passes every one of them on a one-page document. Run the checks on documents compiled from real data, since a schema sample is usually one page and cannot show that six pages have no heading; a test can also require that the headings match the outline the data implies. Alternative text comes from your data, so a captured chart's `altText` should state its conclusion, not just that it is a chart. Reading order and alt text still need a person, and a tagged or PDF/UA-labelled file is not by itself an accessible one.

## Packages

| Package | Purpose |
|---|---|
| [`@typfolio/core`](./packages/core/README.md) | Templates and their typed data compiled into PDF bytes and diagnostics. Subpaths: `/capture`, `/capture/svg`, `/capture/dom` (browser asset capture), kept out of the main entry |
| [`@typfolio/dev-tools`](./packages/dev-tools/README.md) | Dev-time tools, installed as a devDependency and never needed at runtime: `validatePdf` and the `typfolio-validate` command (optional `@typfolio/verapdf-wasm` peer), `inspectPdf` and structure warnings (optional `pdfjs-dist` peer) to report any PDF's structure for tests, a panel that shows a PDF's tags, veraPDF's verdict and, in its Readers view, how Firefox's and Chrome's PDF viewers read the tags, and template checks against schema samples |
| [`@typfolio/workers`](./packages/workers/README.md) | Module-worker execution: pools, queues, cancellation, timeouts, batches |
| [`@typfolio/react`](./packages/react/README.md) | `usePdf`, with charts drawn at the PDF's size, and the `CaptureRegion` marker component |
| [`@typfolio/typst-wasm`](./packages/typst-wasm/README.md) | The generated compiler binary, its bindings, the upstream licence and the build provenance; no hand-written code |
| [`@typfolio/verapdf-wasm`](./packages/verapdf-wasm/README.md) | The [veraPDF](https://verapdf.org) validator built to WebAssembly: PDF/UA and PDF/A validation in Node and the browser without Java. Works on any PDF and has no dependency on the other packages. Its own licence, not Apache-2.0; see [Credits](#credits) |

Core has no runtime dependency other than `@typfolio/typst-wasm`. `html2canvas` (DOM capture) is an optional peer dependency and is never bundled unless you import the DOM adapter. The packages are published to npm as `@typfolio/*`; they are pre-1.0, so minor versions can still change the API. The compiler does not support Typst package imports beyond the bundled helper or page ranges; see [compatibility and limits](./docs/compiler-build.md#compatibility-and-limits).

Guides: [template authoring](./docs/template-authoring.md) · [errors and diagnostics](./docs/errors.md) · [comparison](./docs/comparison.md) and [measurements](./docs/measurements.md) · [the compiler build](./docs/compiler-build.md) · [the veraPDF build](./docs/verapdf-build.md).

## Run locally

See [CONTRIBUTING.md](./CONTRIBUTING.md) for setup, the test commands, project rules and the sign-off every commit needs.

```sh
npm ci
```

Development needs Node 22.18 or newer: the scripts in `tools/` are TypeScript that Node runs directly, and `npm run build` type-checks them together with the examples.

Generate the compiler as described in [docs/compiler-build.md](./docs/compiler-build.md), then:

```sh
npm test               # builds, then runs the core, workers and React suites against the real compiler
npm run test:vite      # production builds of the Vite examples; checks the WASM stays a separate asset
npm run test:packed    # packs every package and verifies the packed boundaries
npm run test:browsers  # Playwright: smoke pages and React example in Chromium, Firefox and WebKit
npm run test:browser   # builds and serves the production worker smoke test for manual checks
```

Example dev servers (details in [examples/README.md](./examples/README.md)):

- `npm run dev:react`: routed Vite React app with direct-core and worker-backed pages over the same components, and a Charts page that draws charts for the PDF with `useRenderedAssets`.
- `npm run dev:site`: the [site](https://typfolio.kerematam.com/): an overview, the worker batch benchmark, two [pretext](https://github.com/chenglou/pretext) demos rendered as live PDFs, `/inspect` (a compiled document in the tags panel) and `/validate` (veraPDF on PDFs you drop on it). The last two use the validator when it has been built (`npm run build:verapdf`).
- `npm run dev:capture`: browser smoke page for the SVG and DOM capture adapters.

## Credits

Typfolio is licensed under [Apache-2.0](./LICENSE), with one exception: `@typfolio/verapdf-wasm` carries veraPDF (MPL-2.0) and a runtime under the Oracle GraalVM Free Terms and Conditions, which allow free use, including in CI, but restrict shipping it inside a paid product; read [its licence](./packages/verapdf-wasm/LICENSE) before you redistribute it. Nothing else depends on it.

It builds on other people's work: [Typst](https://typst.app) is the typesetter and compiler, built from a pinned upstream revision; [veraPDF](https://verapdf.org) is the validator; [pdf.js](https://mozilla.github.io/pdf.js/) reads a PDF's tags for `inspectPdf` and the structure warnings; [Tinymist](https://github.com/Myriad-Dreamin/tinymist) completes templates in the editor; [html2canvas](https://html2canvas.hertzen.com/) captures DOM regions; and the site's demos render [pretext](https://github.com/chenglou/pretext) documents as live PDFs.
