// Two PDFs of the basic fixture for the browser specs that need real files: one compiled as PDF/UA-1 and one with no
// standard; and, for the specs that read what a PDF viewer builds for a screen reader, eight small tables and a whole
// document. Compiled once per test process: the specs share one process, and core takes one compiler binary per
// JavaScript realm, so each spec compiling its own would fail in the second.
import { readFile } from 'node:fs/promises';
import { createCompiler, defineTemplate } from '@typfolio/core';

const root = new URL('../../', import.meta.url);
const file = (path: string) => readFile(new URL(path, root));
const text = async (path: string) => (await file(path)).toString();

// Small tables as PDF/UA-1, each a way of tagging the same scores: the cases of the screen reader runs behind
// docs on table headers. `nested-flat` and `corner-header` are the "before" of `nested-levels` and `corner-data`.
const scores = '#set document(title: "Scores")\n#set text(lang: "en")\n= Scores\n';
export const tableCases = {
  'no-header-cells': '#table(columns: 3, [*Student*], [*Autumn*], [*Spring*], [Ada], [9], [8], [Ben], [7], [6])',
  'header-row': '#table(columns: 3, table.header[Student][Autumn][Spring], [Ada], [9], [8], [Ben], [7], [6])',
  'row-headers': '#table(columns: 3, table.header[Student][Autumn][Spring], pdf.header-cell(scope: "row")[Ada], [9], [8], pdf.header-cell(scope: "row")[Ben], [7], [6])',
  'nested-flat': '#table(columns: 3, table.header(table.cell(rowspan: 2)[Student], table.cell(colspan: 2)[Score], [Autumn], [Spring]), [Ada], [9], [8])',
  'nested-levels': '#table(columns: 3, table.header(table.cell(rowspan: 2)[Student], table.cell(colspan: 2)[Score], pdf.header-cell(level: 2)[Autumn], pdf.header-cell(level: 2)[Spring]), [Ada], [9], [8])',
  'corner-header': '#table(columns: 3, table.header([], [Autumn], [Spring]), pdf.header-cell(scope: "row")[Ada], [9], [8])',
  'corner-data': '#table(columns: 3, table.header(pdf.data-cell[], [Autumn], [Spring]), pdf.header-cell(scope: "row")[Ada], [9], [8])',
  'summary': '#pdf.table-summary(summary: "One row per student; the two score columns are terms.", table(columns: 3, table.header[Student][Autumn][Spring], [Ada], [9], [8]))',
} as const;
export type TableCase = keyof typeof tableCases;

// A whole document as PDF/UA-1, with what a report has around its tables: two headings, a paragraph with bold text, a
// link and a footnote, two lists, a figure drawn from an SVG with a caption, a table with a caption and a quote. The
// footnote's number ends the paragraph's line, and the figure is drawn as paths: two things Chrome's viewer trips on.
export const documentCase = `#set document(title: "Term report")
#set text(lang: "en")
= Term report
Scores for the *autumn* and _spring_ terms. See #link("https://example.com")[the method].#footnote[Scores are out of ten.]

== Students
- Ada, year 2
- Ben, year 3

+ Collect
+ Mark

#figure(image("/assets/chart.svg", width: 120pt, alt: "A blue bar for the completed outcome."), caption: [Completed outcomes])

#figure(table(columns: 3, table.header[Student][Autumn][Spring], [Ada], [9], [8]), caption: [Scores by term])

#quote(block: true)[Well done, all.]
`;

/**
 * A second document, over two A5 pages, with what the first has none of: a paragraph that wraps, and a link that wraps
 * with it; list items over two lines, a list in a list and a term list; code and quotes; and, on the second page, a
 * footnote's number right before a table.
 */
export const pagesCase = `#set document(title: "Wide report")
#set text(lang: "en")
#set page(paper: "a5", margin: 18mm)
= Wide report
This paragraph is long enough to wrap over several lines of an A5 page, so that the viewers cut it at each line end and still read it as one paragraph, with *bold words in the middle of a line* and a #link("https://example.com")[link in the middle] of it too.

== Lists
- A first item that is long enough to wrap over two lines of the A5 page, so its body has a second line.
- Second item
  - Nested item one
  - Nested item two
+ Step one, which also wraps over two lines of the page, since it has many words in it to fill them.
+ Step two

/ Term: Its description.

== Code and quote
Some #raw("inline code") here and a #quote[short inline quote].

#quote(block: true, attribution: [Ada])[A block quote that is attributed.]

#raw(block: true, lang: "rust", "fn main() {}")

#pagebreak()
= Second page
Text on the second page.#footnote[A note on page two.]

#table(columns: 2, table.header[Name][Score], [Ada], [90])
`;

// One small page for what Chrome makes of links: a link that wraps, with a last line that runs past the end of its
// first, and a link that ends its paragraph right before a heading.
export const linksCase = `#set document(title: "Links")
#set text(lang: "en")
#set page(width: 300pt, height: 240pt, margin: 30pt)
= Links
Some words come before it, and then #link("https://example.com")[a link that wraps onto the next line] with a few words after it.

This paragraph ends with #link("https://example.com")[a link]

== A heading after the link
The last paragraph.
`;

interface SamplePdfs { ua1: Uint8Array; plain: Uint8Array; tables: Record<TableCase, Uint8Array>; document: Uint8Array; pages: Uint8Array; links: Uint8Array }

let compiled: Promise<SamplePdfs> | undefined;

export function samplePdfs(): Promise<SamplePdfs> {
  compiled ??= (async () => {
    const compiler = await createCompiler({
      wasm: await file('packages/typst-wasm/generated/compiler_bg.wasm'),
      fonts: await Promise.all(['Regular', 'Bold'].map(style => file(`fixtures/fonts/LibertinusSerif-${style}.otf`))),
    });
    try {
      const template = defineTemplate({
        files: { 'main.typ': await text('fixtures/basic/main.typ'), 'partials/layout.typ': await text('fixtures/basic/partials/layout.typ') },
        schemaPath: 'input.json',
      });
      const request = template(JSON.parse(await text('fixtures/basic/input.json')));
      const assets = { 'assets/chart.svg': await file('fixtures/basic/chart.svg') };
      const tables = {} as Record<TableCase, Uint8Array>;
      for (const [name, table] of Object.entries(tableCases) as [TableCase, string][]) {
        tables[name] = (await compiler.compile(defineTemplate({ files: { 'main.typ': scores + table } })(), { pdf: { standards: ['ua-1'], creationTimestamp: 1700000000 } })).bytes;
      }
      return {
        tables,
        document: (await compiler.compile(defineTemplate({ files: { 'main.typ': documentCase } })(), { assets, pdf: { standards: ['ua-1'], creationTimestamp: 1700000000 } })).bytes,
        pages: (await compiler.compile(defineTemplate({ files: { 'main.typ': pagesCase } })(), { pdf: { standards: ['ua-1'], creationTimestamp: 1700000000 } })).bytes,
        links: (await compiler.compile(defineTemplate({ files: { 'main.typ': linksCase } })(), { pdf: { standards: ['ua-1'], creationTimestamp: 1700000000 } })).bytes,
        ua1: (await compiler.compile(request, { assets, pdf: { standards: ['ua-1'], creationTimestamp: 1700000000 } })).bytes,
        plain: (await compiler.compile(request, { assets, pdf: { creationTimestamp: 1700000000 } })).bytes,
      };
    } finally {
      compiler.dispose();
    }
  })();
  return compiled;
}
