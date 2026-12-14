import { test, expect } from '@playwright/test';
import { chromeOutline } from '../../packages/dev-tools/dist/viewer-chrome.js';
import { chromeReaderTree, chromeTaggedPdf, comparable, installedChrome } from './chrome-reader-tree.ts';
import { readForModel } from './read-for-model.ts';
import { samplePdfs, tableCases, type TableCase } from './sample-pdfs.ts';

// What Chrome's PDF viewer builds for a screen reader from each way of tagging a table, in its tagged mode: the mode
// behind the `PdfTags` flag, off by default, which is the only one that reads the tags at all. Google Chrome itself,
// launched as the chromium project's browser: Playwright's Chromium has no PDF viewer, and the tree is read through
// chrome://accessibility. A change here after a Chrome update is a change in the viewer, not in the PDFs.
test.skip(({ browserName }) => browserName !== 'chromium', "Chrome's PDF viewer only");
test.skip(() => installedChrome() === undefined, 'Google Chrome is not installed');
test.use({ channel: 'chrome', headless: true, launchOptions: { args: chromeTaggedPdf } });

// Worth knowing when reading these: Chrome cuts the page's text into runs by where the glyphs are and files each run
// under the tag of its first glyph, so a header row whose cells sit close together is one cell, and the others are
// gone; every TH is a row header, whatever its Scope; headings have no level; Headers, RowSpan, ColSpan and Summary
// are not read; only text has a size, so a table and its rows are 0x0 and offscreen.
const expected: Record<TableCase, string> = {
  'no-header-cells': `
pdfRoot 798x1125 name="PDF document containing 1 page" language="en"
  banner 1x1 language="en" offscreen
    status 1x1 name="Finished loading PDF" language="en" offscreen
      staticText 1x1 name="Finished loading PDF" language="en" offscreen
  region 793x1122 name="Page 1" language="en"
    genericContainer 0x0 language="en"
      heading 58x15 language="en"
        staticText 58x15 name="Scores<newline>" language="en"
      table 0x0 ariaColumnCount=3 ariaRowCount=3 language="en" offscreen
        row 0x0 tableRowIndex=0 language="en" offscreen
          cell 0x0 tableCellColumnIndex=0 tableCellRowIndex=0 tableCellColumnSpan=1 tableCellRowSpan=1 language="en"
            staticText 177x15 language="en"
              staticText 177x15 name="Student Autumn Spring<newline>" language="en"
        row 0x0 tableRowIndex=1 language="en"
          cell 25x12 tableCellColumnIndex=0 tableCellRowIndex=1 tableCellColumnSpan=1 tableCellRowSpan=1 language="en"
            staticText 25x12 name="Ada " language="en"
          cell 6x10 tableCellColumnIndex=1 tableCellRowIndex=1 tableCellColumnSpan=1 tableCellRowSpan=1 language="en"
            staticText 6x10 name="9 " language="en"
          cell 6x10 tableCellColumnIndex=2 tableCellRowIndex=1 tableCellColumnSpan=1 tableCellRowSpan=1 language="en"
            staticText 6x10 name="8<newline>" language="en"
        row 0x0 tableRowIndex=2 language="en"
          cell 23x12 tableCellColumnIndex=0 tableCellRowIndex=2 tableCellColumnSpan=1 tableCellRowSpan=1 language="en"
            staticText 23x12 name="Ben " language="en"
          cell 6x10 tableCellColumnIndex=1 tableCellRowIndex=2 tableCellColumnSpan=1 tableCellRowSpan=1 language="en"
            staticText 6x10 name="7 " language="en"
          cell 6x10 tableCellColumnIndex=2 tableCellRowIndex=2 tableCellColumnSpan=1 tableCellRowSpan=1 language="en"
            staticText 6x10 name="6" language="en"`,
  'header-row': `
pdfRoot 798x1125 name="PDF document containing 1 page" language="en"
  banner 1x1 language="en" offscreen
    status 1x1 name="Finished loading PDF" language="en" offscreen
      staticText 1x1 name="Finished loading PDF" language="en" offscreen
  region 793x1122 name="Page 1" language="en"
    genericContainer 0x0 language="en"
      heading 58x15 language="en"
        staticText 58x15 name="Scores<newline>" language="en"
      table 0x0 ariaColumnCount=3 ariaRowCount=3 language="en" offscreen
        rowGroup 0x0 language="en" offscreen
          row 0x0 tableRowIndex=0 language="en"
            rowHeader 162x15 tableCellColumnIndex=0 tableCellRowIndex=0 tableCellColumnSpan=1 tableCellRowSpan=1 language="en"
              staticText 162x15 name="Student Autumn Spring<newline>" language="en"
        rowGroup 0x0 language="en" offscreen
          row 0x0 tableRowIndex=1 language="en"
            cell 25x11 tableCellColumnIndex=0 tableCellRowIndex=1 tableCellColumnSpan=1 tableCellRowSpan=1 language="en"
              staticText 25x11 name="Ada " language="en"
            cell 6x10 tableCellColumnIndex=1 tableCellRowIndex=1 tableCellColumnSpan=1 tableCellRowSpan=1 language="en"
              staticText 6x10 name="9 " language="en"
            cell 6x9 tableCellColumnIndex=2 tableCellRowIndex=1 tableCellColumnSpan=1 tableCellRowSpan=1 language="en"
              staticText 6x9 name="8<newline>" language="en"
          row 0x0 tableRowIndex=2 language="en"
            cell 23x12 tableCellColumnIndex=0 tableCellRowIndex=2 tableCellColumnSpan=1 tableCellRowSpan=1 language="en"
              staticText 23x12 name="Ben " language="en"
            cell 6x10 tableCellColumnIndex=1 tableCellRowIndex=2 tableCellColumnSpan=1 tableCellRowSpan=1 language="en"
              staticText 6x10 name="7 " language="en"
            cell 6x10 tableCellColumnIndex=2 tableCellRowIndex=2 tableCellColumnSpan=1 tableCellRowSpan=1 language="en"
              staticText 6x10 name="6" language="en"`,
  'row-headers': `
pdfRoot 798x1125 name="PDF document containing 1 page" language="en"
  banner 1x1 language="en" offscreen
    status 1x1 name="Finished loading PDF" language="en" offscreen
      staticText 1x1 name="Finished loading PDF" language="en" offscreen
  region 793x1122 name="Page 1" language="en"
    genericContainer 0x0 language="en"
      heading 58x15 language="en"
        staticText 58x15 name="Scores<newline>" language="en"
      table 0x0 ariaColumnCount=3 ariaRowCount=3 language="en" offscreen
        row 0x0 tableRowIndex=0 language="en"
          rowHeader 162x15 tableCellColumnIndex=0 tableCellRowIndex=0 tableCellColumnSpan=1 tableCellRowSpan=1 language="en"
            staticText 162x15 name="Student Autumn Spring<newline>" language="en"
        row 0x0 tableRowIndex=1 language="en"
          rowHeader 25x11 tableCellColumnIndex=0 tableCellRowIndex=1 tableCellColumnSpan=1 tableCellRowSpan=1 language="en"
            staticText 25x11 name="Ada " language="en"
          cell 6x10 tableCellColumnIndex=1 tableCellRowIndex=1 tableCellColumnSpan=1 tableCellRowSpan=1 language="en"
            staticText 6x10 name="9 " language="en"
          cell 6x9 tableCellColumnIndex=2 tableCellRowIndex=1 tableCellColumnSpan=1 tableCellRowSpan=1 language="en"
            staticText 6x9 name="8<newline>" language="en"
        row 0x0 tableRowIndex=2 language="en"
          rowHeader 23x12 tableCellColumnIndex=0 tableCellRowIndex=2 tableCellColumnSpan=1 tableCellRowSpan=1 language="en"
            staticText 23x12 name="Ben " language="en"
          cell 6x10 tableCellColumnIndex=1 tableCellRowIndex=2 tableCellColumnSpan=1 tableCellRowSpan=1 language="en"
            staticText 6x10 name="7 " language="en"
          cell 6x10 tableCellColumnIndex=2 tableCellRowIndex=2 tableCellColumnSpan=1 tableCellRowSpan=1 language="en"
            staticText 6x10 name="6" language="en"`,
  'nested-flat': `
pdfRoot 798x1125 name="PDF document containing 1 page" language="en"
  banner 1x1 language="en" offscreen
    status 1x1 name="Finished loading PDF" language="en" offscreen
      staticText 1x1 name="Finished loading PDF" language="en" offscreen
  region 793x1122 name="Page 1" language="en"
    genericContainer 0x0 language="en"
      heading 58x15 language="en"
        staticText 58x15 name="Scores<newline>" language="en"
      table 0x0 ariaColumnCount=3 ariaRowCount=3 language="en" offscreen
        rowGroup 0x0 language="en" offscreen
          row 0x0 tableRowIndex=0 language="en"
            rowHeader 91x11 tableCellColumnIndex=0 tableCellRowIndex=0 tableCellColumnSpan=1 tableCellRowSpan=1 language="en"
              staticText 91x11 name="Student Score<newline>" language="en"
          row 0x0 tableRowIndex=1 language="en"
            rowHeader 103x14 tableCellColumnIndex=0 tableCellRowIndex=1 tableCellColumnSpan=1 tableCellRowSpan=1 language="en"
              staticText 103x14 name="Autumn Spring<newline>" language="en"
        rowGroup 0x0 language="en" offscreen
          row 0x0 tableRowIndex=2 language="en"
            cell 25x12 tableCellColumnIndex=0 tableCellRowIndex=2 tableCellColumnSpan=1 tableCellRowSpan=1 language="en"
              staticText 25x12 name="Ada " language="en"
            cell 6x10 tableCellColumnIndex=1 tableCellRowIndex=2 tableCellColumnSpan=1 tableCellRowSpan=1 language="en"
              staticText 6x10 name="9 " language="en"
            cell 6x10 tableCellColumnIndex=2 tableCellRowIndex=2 tableCellColumnSpan=1 tableCellRowSpan=1 language="en"
              staticText 6x10 name="8" language="en"`,
  'nested-levels': `
pdfRoot 798x1125 name="PDF document containing 1 page" language="en"
  banner 1x1 language="en" offscreen
    status 1x1 name="Finished loading PDF" language="en" offscreen
      staticText 1x1 name="Finished loading PDF" language="en" offscreen
  region 793x1122 name="Page 1" language="en"
    genericContainer 0x0 language="en"
      heading 58x15 language="en"
        staticText 58x15 name="Scores<newline>" language="en"
      table 0x0 ariaColumnCount=3 ariaRowCount=3 language="en" offscreen
        row 0x0 tableRowIndex=0 language="en"
          rowHeader 91x11 tableCellColumnIndex=0 tableCellRowIndex=0 tableCellColumnSpan=1 tableCellRowSpan=1 language="en"
            staticText 91x11 name="Student Score<newline>" language="en"
        row 0x0 tableRowIndex=1 language="en"
          rowHeader 103x14 tableCellColumnIndex=0 tableCellRowIndex=1 tableCellColumnSpan=1 tableCellRowSpan=1 language="en"
            staticText 103x14 name="Autumn Spring<newline>" language="en"
        row 0x0 tableRowIndex=2 language="en"
          cell 25x12 tableCellColumnIndex=0 tableCellRowIndex=2 tableCellColumnSpan=1 tableCellRowSpan=1 language="en"
            staticText 25x12 name="Ada " language="en"
          cell 6x10 tableCellColumnIndex=1 tableCellRowIndex=2 tableCellColumnSpan=1 tableCellRowSpan=1 language="en"
            staticText 6x10 name="9 " language="en"
          cell 6x10 tableCellColumnIndex=2 tableCellRowIndex=2 tableCellColumnSpan=1 tableCellRowSpan=1 language="en"
            staticText 6x10 name="8" language="en"`,
  'corner-header': `
pdfRoot 798x1125 name="PDF document containing 1 page" language="en"
  banner 1x1 language="en" offscreen
    status 1x1 name="Finished loading PDF" language="en" offscreen
      staticText 1x1 name="Finished loading PDF" language="en" offscreen
  region 793x1122 name="Page 1" language="en"
    genericContainer 0x0 language="en"
      heading 58x15 language="en"
        staticText 58x15 name="Scores<newline>" language="en"
      table 0x0 ariaColumnCount=2 ariaRowCount=2 language="en" offscreen
        row 0x0 tableRowIndex=0 language="en"
          rowHeader 102x14 tableCellColumnIndex=0 tableCellRowIndex=0 tableCellColumnSpan=1 tableCellRowSpan=1 language="en"
            staticText 102x14 name="Autumn Spring<newline>" language="en"
        row 0x0 tableRowIndex=1 language="en"
          rowHeader 45x11 tableCellColumnIndex=0 tableCellRowIndex=1 tableCellColumnSpan=1 tableCellRowSpan=1 language="en"
            staticText 45x11 name="Ada 9 " language="en"
          cell 7x9 tableCellColumnIndex=1 tableCellRowIndex=1 tableCellColumnSpan=1 tableCellRowSpan=1 language="en"
            staticText 7x9 name="8" language="en"`,
  'corner-data': `
pdfRoot 798x1125 name="PDF document containing 1 page" language="en"
  banner 1x1 language="en" offscreen
    status 1x1 name="Finished loading PDF" language="en" offscreen
      staticText 1x1 name="Finished loading PDF" language="en" offscreen
  region 793x1122 name="Page 1" language="en"
    genericContainer 0x0 language="en"
      heading 58x15 language="en"
        staticText 58x15 name="Scores<newline>" language="en"
      table 0x0 ariaColumnCount=2 ariaRowCount=2 language="en" offscreen
        row 0x0 tableRowIndex=0 language="en"
          rowHeader 102x14 tableCellColumnIndex=0 tableCellRowIndex=0 tableCellColumnSpan=1 tableCellRowSpan=1 language="en"
            staticText 102x14 name="Autumn Spring<newline>" language="en"
        row 0x0 tableRowIndex=1 language="en"
          rowHeader 45x11 tableCellColumnIndex=0 tableCellRowIndex=1 tableCellColumnSpan=1 tableCellRowSpan=1 language="en"
            staticText 45x11 name="Ada 9 " language="en"
          cell 7x9 tableCellColumnIndex=1 tableCellRowIndex=1 tableCellColumnSpan=1 tableCellRowSpan=1 language="en"
            staticText 7x9 name="8" language="en"`,
  'summary': `
pdfRoot 798x1125 name="PDF document containing 1 page" language="en"
  banner 1x1 language="en" offscreen
    status 1x1 name="Finished loading PDF" language="en" offscreen
      staticText 1x1 name="Finished loading PDF" language="en" offscreen
  region 793x1122 name="Page 1" language="en"
    genericContainer 0x0 language="en"
      heading 58x15 language="en"
        staticText 58x15 name="Scores<newline>" language="en"
      table 0x0 ariaColumnCount=3 ariaRowCount=2 language="en" offscreen
        rowGroup 0x0 language="en" offscreen
          row 0x0 tableRowIndex=0 language="en"
            rowHeader 162x15 tableCellColumnIndex=0 tableCellRowIndex=0 tableCellColumnSpan=1 tableCellRowSpan=1 language="en"
              staticText 162x15 name="Student Autumn Spring<newline>" language="en"
        rowGroup 0x0 language="en" offscreen
          row 0x0 tableRowIndex=1 language="en"
            cell 25x11 tableCellColumnIndex=0 tableCellRowIndex=1 tableCellColumnSpan=1 tableCellRowSpan=1 language="en"
              staticText 25x11 name="Ada " language="en"
            cell 6x10 tableCellColumnIndex=1 tableCellRowIndex=1 tableCellColumnSpan=1 tableCellRowSpan=1 language="en"
              staticText 6x10 name="9 " language="en"
            cell 6x9 tableCellColumnIndex=2 tableCellRowIndex=1 tableCellColumnSpan=1 tableCellRowSpan=1 language="en"
              staticText 6x9 name="8" language="en"`,
};

for (const name of Object.keys(tableCases) as TableCase[]) {
  test(`reader tree in Chrome: ${name}`, async ({ context }, testInfo) => {
    const tree = await chromeReaderTree(context, (await samplePdfs()).tables[name], testInfo.outputPath(`${name}.pdf`));
    expect(`\n${tree}`).toBe(expected[name]);
  });

  // The tags panel's Readers view shows a model of the viewer's mapping (dev-tools' viewer-chrome.ts), not the viewer.
  // This holds the model to what the viewer builds: the lines above came out of Chrome, reduced to what the model can
  // say (no sizes, no language, names with their whitespace collapsed).
  test(`the panel's model of Chrome gives the same tree: ${name}`, async () => {
    const { pages, text } = await readForModel((await samplePdfs()).tables[name]);
    expect(chromeOutline(pages, text)).toBe(comparable(expected[name].slice(1)));
  });
}

// A whole document, for what Chrome makes of the tags around a table. Worth knowing when reading it: a link cuts the
// runs where it starts and where it ends, and the run after it starts on the very next character; after the footnote's
// number that is the line break, which PDFium makes up and which is in no tag, so the next line, the heading
// "Students", is read on with the footnote's number and its H2 tag is left empty and dropped. A list item's body runs
// on from its marker and is the marker's text. The figure is drawn as paths, not as an image, so Chrome drops it, alt
// text and all, and keeps its caption. The footnote's text is where the tags have it: inside the paragraph.
const expectedDocument = `
pdfRoot 798x1125 name="PDF document containing 1 page" language="en"
  banner 1x1 language="en" offscreen
    status 1x1 name="Finished loading PDF" language="en" offscreen
      staticText 1x1 name="Finished loading PDF" language="en" offscreen
  region 793x1122 name="Page 1" language="en"
    genericContainer 0x0 language="en"
      heading 113x18 language="en"
        staticText 113x18 name="Term report<newline>" language="en"
      paragraph 346x15 language="en"
        staticText 346x15 name="Scores for the and spring terms. See ." language="en"
        staticText 51x8 language="en"
          staticText 51x8 name="autumn " language="en"
        link 69x11 language="en"
          staticText 69x11 name="the method" language="en"
        listMarker 0x0 language="en" offscreen
          link 0x0 language="en"
            staticText 350x45 language="en"
              staticText 350x45 name="1<newline>Students<newline>" language="en"
        genericContainer 106x9 language="en" offscreen
          staticText 106x9 name="Scores are out of ten." language="en" offscreen
          listMarker 0x0 language="en" offscreen
            link 0x0 language="en" offscreen
              staticText 3x5 language="en" offscreen
                staticText 3x5 name="1" language="en" offscreen
      list 0x0 language="en" offscreen
        listItem 0x0 language="en"
          listMarker 78x16 language="en"
            staticText 78x16 name="• Ada, year 2<newline>" language="en"
        listItem 0x0 language="en"
          listMarker 78x14 language="en"
            staticText 78x14 name="• Ben, year 3<newline>" language="en"
      list 0x0 language="en" offscreen
        listItem 0x0 language="en"
          listMarker 58x11 language="en"
            staticText 58x11 name="1. Collect<newline>" language="en"
        listItem 0x0 language="en"
          listMarker 50x11 language="en"
            staticText 50x11 name="2. Mark<newline>" language="en"
      caption 0x0 language="en"
        staticText 182x14 language="en"
          staticText 182x14 name="Figure 1: Completed outcomes<newline>" language="en"
      table 0x0 ariaColumnCount=3 ariaRowCount=2 language="en" offscreen
        caption 0x0 language="en"
          staticText 138x14 language="en"
            staticText 138x14 name="Table 1: Scores by term<newline>" language="en"
        rowGroup 0x0 language="en" offscreen
          row 0x0 tableRowIndex=0 language="en"
            rowHeader 162x15 tableCellColumnIndex=0 tableCellRowIndex=0 tableCellColumnSpan=1 tableCellRowSpan=1 language="en"
              staticText 162x15 name="Student Autumn Spring<newline>" language="en"
        rowGroup 0x0 language="en" offscreen
          row 0x0 tableRowIndex=1 language="en"
            cell 25x10 tableCellColumnIndex=0 tableCellRowIndex=1 tableCellColumnSpan=1 tableCellRowSpan=1 language="en"
              staticText 25x10 name="Ada " language="en"
            cell 6x9 tableCellColumnIndex=1 tableCellRowIndex=1 tableCellColumnSpan=1 tableCellRowSpan=1 language="en"
              staticText 6x9 name="9 " language="en"
            cell 6x9 tableCellColumnIndex=2 tableCellRowIndex=1 tableCellColumnSpan=1 tableCellRowSpan=1 language="en"
              staticText 6x9 name="8<newline>" language="en"
      blockquote 0x0 language="en"
        staticText 85x12 language="en"
          staticText 85x12 name="Well done, all.<newline>" language="en"`;

test('reader tree in Chrome: a whole document', async ({ context }, testInfo) => {
  const tree = await chromeReaderTree(context, (await samplePdfs()).document, testInfo.outputPath('document.pdf'));
  expect(`\n${tree}`).toBe(expectedDocument);
});

test("the panel's model of Chrome gives the same tree: a whole document", async () => {
  const { pages, text } = await readForModel((await samplePdfs()).document);
  expect(chromeOutline(pages, text)).toBe(comparable(expectedDocument.slice(1)));
});

// Without a page's operator list, as the panel is when the pdf.js it was given has no `OPS`, the model does not see
// what is drawn in a figure and takes one without text for an image: there the figure stays. The rest is the same.
test("without the operator lists, the panel's model of Chrome keeps the figure drawn as paths", async () => {
  const { pages, text } = await readForModel((await samplePdfs()).document, { drawn: false });
  const lines = comparable(expectedDocument.slice(1)).split('\n');
  const table = lines.findIndex(line => /^ *table /.test(line));
  const indent = /^ */.exec(lines[table])![0];
  const alt = 'name="A blue bar for the completed outcome."';
  lines.splice(table, 0, `${indent}figure ${alt}`, `${indent}  image ${alt}`);
  expect(chromeOutline(pages, text)).toBe(lines.join('\n'));
});

// A second document, over two pages. Worth knowing when reading it: the link wraps over two lines and has one
// rectangle around both, and Chrome takes a link's text to be the first stretch of characters in its rectangle. That
// is the line the link starts on, from its left end: the run is not cut where the link starts, and "link in" stays
// with the paragraph's text before it. The stretch ends at the space Typst draws where it wraps the line, which is
// past the rectangle's edge; the run after it starts on that space, the link's own, and takes the whole last line with
// it. A list item's second line is its body's (LBody, which has no role) and its first the marker's. On the second
// page the footnote's number ends its line: the header row of the table after it is read on with the number, and the
// table is left with one row.
const expectedPages = `
pdfRoot 564x1603 name="PDF document containing 2 pages" language="en"
  banner 1x1 language="en" offscreen
    status 1x1 name="Finished loading PDF" language="en" offscreen
      staticText 1x1 name="Finished loading PDF" language="en" offscreen
  region 559x793 name="Page 1" language="en"
    genericContainer 0x0 language="en"
      heading 112x21 language="en"
        staticText 112x21 name="Wide report<newline>" language="en"
      paragraph 415x52 language="en"
        staticText 415x52 name="This paragraph is long enough to wrap over several lines of an A5 <newline>page, so that the viewers cut it at each line end and still read it as one <newline>paragraph, with and a link in" language="en"
        staticText 224x11 language="en"
          staticText 224x11 name="bold words in the middle of a line " language="en"
        link 406x20 language="en"
          staticText 406x20 name=" <newline>the middle of it too.<newline>" language="en"
      heading 36x12 language="en"
        staticText 36x12 name="Lists<newline>" language="en"
      list 0x0 language="en" offscreen
        listItem 0x0 language="en"
          listMarker 395x14 language="en"
            staticText 395x14 name="• A first item that is long enough to wrap over two lines of the A5 <newline>" language="en"
          none 208x14 language="en"
            staticText 208x14 name="page, so its body has a second line.<newline>" language="en"
        listItem 0x0 language="en"
          listMarker 85x11 language="en"
            staticText 85x11 name="• Second item<newline>" language="en"
        list 0x0 language="en" offscreen
          listItem 0x0 language="en"
            listMarker 109x11 language="en"
              staticText 109x11 name="‣ Nested item one<newline>" language="en"
          listItem 0x0 language="en"
            listMarker 110x12 language="en"
              staticText 110x12 name="‣ Nested item two<newline>" language="en"
      list 0x0 language="en" offscreen
        listItem 0x0 language="en"
          listMarker 410x14 language="en"
            staticText 410x14 name="1. Step one, which also wraps over two lines of the page, since it has <newline>" language="en"
          none 174x14 language="en"
            staticText 174x14 name="many words in it to fill them.<newline>" language="en"
        listItem 0x0 language="en"
          listMarker 69x14 language="en"
            staticText 69x14 name="2. Step two<newline>" language="en"
      list 0x0 language="en" offscreen
        listItem 0x0 language="en"
          listMarker 0x0 language="en"
            staticText 35x11 language="en"
              staticText 35x11 name="Term " language="en"
          none 88x14 language="en"
            staticText 88x14 name="Its description.<newline>" language="en"
      heading 124x17 language="en"
        staticText 124x17 name="Code and quote<newline>" language="en"
      paragraph 278x15 language="en"
        staticText 278x15 name="Some here and a “short inline quote”.<newline>" language="en"
        genericContainer 52x9 language="en"
          staticText 52x9 name="inline code " language="en"
      blockquote 0x0 language="en"
        staticText 394x34 language="en"
          staticText 394x34 name="A block quote that is attributed.<newline>— Ada<newline>" language="en"
      genericContainer 0x0 language="en"
        paragraph 54x12 language="en"
          staticText 54x12 name="fn main() {}" language="en"
  region 559x793 name="Page 2" language="en" offscreen
    genericContainer 0x0 language="en" offscreen
      heading 112x21 language="en" offscreen
        staticText 112x21 name="Second page<newline>" language="en" offscreen
      paragraph 147x14 language="en" offscreen
        staticText 147x14 name="Text on the second page." language="en" offscreen
        listMarker 0x0 language="en" offscreen
          link 0x0 language="en" offscreen
            staticText 146x44 language="en" offscreen
              staticText 146x44 name="1<newline>Name Score<newline>" language="en" offscreen
        genericContainer 102x11 language="en" offscreen
          staticText 102x11 name="A note on page two." language="en" offscreen
          listMarker 0x0 language="en" offscreen
            link 0x0 language="en" offscreen
              staticText 3x6 language="en" offscreen
                staticText 3x6 name="1" language="en" offscreen
      table 0x0 ariaColumnCount=2 ariaRowCount=1 language="en" offscreen
        rowGroup 0x0 language="en" offscreen
          row 0x0 tableRowIndex=0 language="en" offscreen
            cell 25x11 tableCellColumnIndex=0 tableCellRowIndex=0 tableCellColumnSpan=1 tableCellRowSpan=1 language="en" offscreen
              staticText 25x11 name="Ada " language="en" offscreen
            cell 12x10 tableCellColumnIndex=1 tableCellRowIndex=0 tableCellColumnSpan=1 tableCellRowSpan=1 language="en" offscreen
              staticText 12x10 name="90<newline>" language="en" offscreen`;

test('reader tree in Chrome: two pages', async ({ context }, testInfo) => {
  const tree = await chromeReaderTree(context, (await samplePdfs()).pages, testInfo.outputPath('pages.pdf'));
  expect(`\n${tree}`).toBe(expectedPages);
});

// With the operator lists and without: nothing on these pages needs them.
for (const drawn of [true, false]) {
  test(`the panel's model of Chrome gives the same tree: two pages${drawn ? '' : ', without the operator lists'}`, async () => {
    const { pages, text } = await readForModel((await samplePdfs()).pages, { drawn });
    expect(chromeOutline(pages, text)).toBe(comparable(expectedPages.slice(1)));
  });
}

// A small page of links. Worth knowing when reading it: the first link wraps, and its last line runs past the end of
// its first, so past the link's rectangle: all of that line is the link's all the same, the words after the link
// included, as the run that holds it starts in the link (see the two pages above); "a link that", the link's first
// line, is the paragraph's. The second link ends its paragraph: the heading after it is read on with the link, and is
// no heading.
const expectedLinks = `
pdfRoot 405x323 name="PDF document containing 1 page" language="en"
  banner 1x1 language="en" offscreen
    status 1x1 name="Finished loading PDF" language="en" offscreen
      staticText 1x1 name="Finished loading PDF" language="en" offscreen
  region 400x320 name="Page 1" language="en"
    genericContainer 0x0 language="en"
      heading 52x16 language="en"
        staticText 52x16 name="Links<newline>" language="en"
      paragraph 287x12 language="en"
        staticText 287x12 name="Some words come before it, and then a link that" language="en"
        link 300x23 language="en"
          staticText 300x23 name=" <newline>wraps onto the next line with a few words after it.<newline>" language="en"
      paragraph 154x15 language="en"
        staticText 154x15 name="This paragraph ends with " language="en"
        link 191x49 language="en"
          staticText 191x49 name="a link<newline>A heading after the link<newline>" language="en"
      paragraph 115x16 language="en"
        staticText 115x16 name="The last paragraph." language="en"`;

test('reader tree in Chrome: links', async ({ context }, testInfo) => {
  const tree = await chromeReaderTree(context, (await samplePdfs()).links, testInfo.outputPath('links.pdf'));
  expect(`\n${tree}`).toBe(expectedLinks);
});

// With the operator lists and without: without them the model takes a line that wraps inside a link to end in a space.
for (const drawn of [true, false]) {
  test(`the panel's model of Chrome gives the same tree: links${drawn ? '' : ', without the operator lists'}`, async () => {
    const { pages, text } = await readForModel((await samplePdfs()).links, { drawn });
    expect(chromeOutline(pages, text)).toBe(comparable(expectedLinks.slice(1)));
  });
}
