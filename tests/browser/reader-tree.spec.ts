import { test, expect } from '@playwright/test';
import { viewerOutline } from '../../packages/dev-tools/dist/viewer.js';
import { readForModel } from './read-for-model.ts';
import { firefoxPdfViewer, readerTree } from './reader-tree.ts';
import { samplePdfs, tableCases, type TableCase } from './sample-pdfs.ts';

// What Firefox's own PDF viewer builds for a screen reader from each way of tagging a table: the step between the
// tags and the speech. Firefox only: Chrome's viewer is read in chrome-reader-tree.spec.ts, and Playwright's WebKit
// is not Safari's viewer. A change here after a Firefox update is a change in the viewer, not in the PDFs.
test.skip(({ browserName }) => browserName !== 'firefox', "Firefox's PDF viewer only");
test.use({ launchOptions: firefoxPdfViewer });

// Worth knowing when reading these: the viewer adds a header cell's own headers to the cells it labels ("9" is
// described by "Student" through "Ada"), gives a header row without `THead` no row group, and describes cells by an
// empty corner header unless the corner is a data cell.
const expected: Record<TableCase, string> = {
  'no-header-cells': `
heading "Scores" [level "1"]
table
  row
    cell "Student"
    cell "Autumn"
    cell "Spring"
  row
    cell "Ada"
    cell "9"
    cell "8"
  row
    cell "Ben"
    cell "7"
    cell "6"`,
  'header-row': `
heading "Scores" [level "1"]
table
  rowgroup
    row
      columnheader "Student"
      columnheader "Autumn"
      columnheader "Spring"
  rowgroup
    row
      cell "Ada" [described by "Student"]
      cell "9" [described by "Autumn"]
      cell "8" [described by "Spring"]
    row
      cell "Ben" [described by "Student"]
      cell "7" [described by "Autumn"]
      cell "6" [described by "Spring"]`,
  'row-headers': `
heading "Scores" [level "1"]
table
  row
    columnheader "Student"
    columnheader "Autumn"
    columnheader "Spring"
  row
    rowheader "Ada" [described by "Student"]
    cell "9" [described by "Autumn", "Ada", "Student"]
    cell "8" [described by "Spring", "Ada", "Student"]
  row
    rowheader "Ben" [described by "Student"]
    cell "7" [described by "Autumn", "Ben", "Student"]
    cell "6" [described by "Spring", "Ben", "Student"]`,
  'nested-flat': `
heading "Scores" [level "1"]
table
  rowgroup
    row
      columnheader "Student" [rowspan "2"]
      columnheader "Score" [colspan "2"]
    row
      columnheader "Autumn"
      columnheader "Spring"
  rowgroup
    row
      cell "Ada" [described by "Student"]
      cell "9" [described by "Score", "Autumn"]
      cell "8" [described by "Score", "Spring"]`,
  'nested-levels': `
heading "Scores" [level "1"]
table
  row
    columnheader "Student" [rowspan "2"]
    columnheader "Score" [colspan "2"]
  row
    columnheader "Autumn" [described by "Score"]
    columnheader "Spring" [described by "Score"]
  row
    cell "Ada" [described by "Student"]
    cell "9" [described by "Autumn", "Score"]
    cell "8" [described by "Spring", "Score"]`,
  'corner-header': `
heading "Scores" [level "1"]
table
  row
    columnheader
    columnheader "Autumn"
    columnheader "Spring"
  row
    rowheader "Ada" [described by ""]
    cell "9" [described by "Autumn", "Ada", ""]
    cell "8" [described by "Spring", "Ada", ""]`,
  'corner-data': `
heading "Scores" [level "1"]
table
  row
    cell
    columnheader "Autumn"
    columnheader "Spring"
  row
    rowheader "Ada"
    cell "9" [described by "Autumn", "Ada"]
    cell "8" [described by "Spring", "Ada"]`,
  'summary': `
heading "Scores" [level "1"]
table [description "One row per student; the two score columns are terms."]
  rowgroup
    row
      columnheader "Student"
      columnheader "Autumn"
      columnheader "Spring"
  rowgroup
    row
      cell "Ada" [described by "Student"]
      cell "9" [described by "Autumn"]
      cell "8" [described by "Spring"]`,
};

for (const name of Object.keys(tableCases) as TableCase[]) {
  test(`reader tree in Firefox: ${name}`, async ({ page }, testInfo) => {
    const tree = await readerTree(page, (await samplePdfs()).tables[name], testInfo.outputPath(`${name}.pdf`));
    expect(`\n${tree}`).toBe(expected[name]);
  });

  // The tags panel's Readers view shows a model of the viewer's mapping (dev-tools' viewer.ts), not the viewer. This
  // holds the model to what the viewer builds: the lines above came out of Firefox.
  test(`the panel's model of the viewer gives the same tree: ${name}`, async () => {
    const { pages, text } = await readForModel((await samplePdfs()).tables[name]);
    expect(`\n${viewerOutline(pages, text)}`).toBe(expected[name]);
  });
}

// A whole document, for what the viewer makes of the tags around a table. Worth knowing when reading it: a link is the
// link annotation's own element, which takes the Link tag's text; a figure is an image the viewer stands in its place,
// named by the alt text; a tag the viewer gives no role (Span, Lbl, LBody, a Caption outside a table or figure) is not
// there, so a list item's marker and body are one text and the figure's caption is plain text in its group; and a
// footnote is a note inside the paragraph that refers to it, where the tags have it.
const expectedDocument = `
heading "Term report" [level "1"]
paragraph
  text "Scores for the autumn and spring terms. See"
  link "the method"
  text "."
  link "1"
  note
    link "1"
    text "Scores are out of ten."
heading "Students" [level "2"]
list
  listitem "• Ada, year 2"
  listitem "• Ben, year 3"
list
  listitem "1. Collect"
  listitem "2. Mark"
group
  text "Figure 1: Completed outcomes"
  figure
    img "A blue bar for the completed outcome."
table
  caption "Table 1: Scores by term"
  rowgroup
    row
      columnheader "Student"
      columnheader "Autumn"
      columnheader "Spring"
  rowgroup
    row
      cell "Ada" [described by "Student"]
      cell "9" [described by "Autumn"]
      cell "8" [described by "Spring"]
blockquote "Well done, all."`;

test('reader tree in Firefox: a whole document', async ({ page }, testInfo) => {
  const tree = await readerTree(page, (await samplePdfs()).document, testInfo.outputPath('document.pdf'));
  expect(`\n${tree}`).toBe(expectedDocument);
});

test("the panel's model of the viewer gives the same tree: a whole document", async () => {
  const { pages, text } = await readForModel((await samplePdfs()).document);
  expect(`\n${viewerOutline(pages, text)}`).toBe(expectedDocument);
});

// A second document, over two pages: a paragraph and a link that wrap, list items over two lines and a list in a list,
// terms, code, quotes, and a footnote's number right before a table. The viewer has each page's structure apart.
const expectedPages = `
page 1
  heading "Wide report" [level "1"]
  paragraph
    text "This paragraph is long enough to wrap over several lines of an A5 page, so that the viewers cut it at each line end and still read it as one paragraph, with bold words in the middle of a line and a"
    link "link in the middle"
    text "of it too."
  heading "Lists" [level "2"]
  list
    listitem "• A first item that is long enough to wrap over two lines of the A5 page, so its body has a second line."
    listitem
      text "•"
      paragraph "Second item"
    list
      listitem "‣ Nested item one"
      listitem "‣ Nested item two"
  list
    listitem "1. Step one, which also wraps over two lines of the page, since it has many words in it to fill them."
    listitem "2. Step two"
  list
    listitem "Term Its description."
  heading "Code and quote" [level "2"]
  paragraph
    text "Some"
    code "inline code"
    text "here and a “short inline quote”."
  blockquote "A block quote that is attributed. — Ada"
  code
    paragraph "fn main() {}"
page 2
  heading "Second page" [level "1"]
  paragraph
    text "Text on the second page."
    link "1"
    note
      link "1"
      text "A note on page two."
  table
    rowgroup
      row
        columnheader "Name"
        columnheader "Score"
    rowgroup
      row
        cell "Ada" [described by "Name"]
        cell "90" [described by "Score"]`;

test('reader tree in Firefox: two pages', async ({ page }, testInfo) => {
  const tree = await readerTree(page, (await samplePdfs()).pages, testInfo.outputPath('pages.pdf'));
  expect(`\n${tree}`).toBe(expectedPages);
});

test("the panel's model of the viewer gives the same tree: two pages", async () => {
  const { pages, text } = await readForModel((await samplePdfs()).pages);
  expect(`\n${viewerOutline(pages, text)}`).toBe(expectedPages);
});

// A small page of links. Worth knowing when reading it: a link that wraps is one link with all its text, and the
// heading after a paragraph that ends in a link is a heading. Chrome reads both otherwise (chrome-reader-tree.spec.ts).
const expectedLinks = `
heading "Links" [level "1"]
paragraph
  text "Some words come before it, and then"
  link "a link that wraps onto the next line"
  text "with a few words after it."
paragraph
  text "This paragraph ends with"
  link "a link"
heading "A heading after the link" [level "2"]
paragraph "The last paragraph."`;

test('reader tree in Firefox: links', async ({ page }, testInfo) => {
  const tree = await readerTree(page, (await samplePdfs()).links, testInfo.outputPath('links.pdf'));
  expect(`\n${tree}`).toBe(expectedLinks);
});

test("the panel's model of the viewer gives the same tree: links", async () => {
  const { pages, text } = await readForModel((await samplePdfs()).links);
  expect(`\n${viewerOutline(pages, text)}`).toBe(expectedLinks);
});
