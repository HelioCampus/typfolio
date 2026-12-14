// What Firefox's PDF viewer gives a screen reader for a PDF: the accessibility structure pdf.js builds from the tags,
// read out of the real viewer. This is one step past the tags: NVDA and JAWS in Firefox read this structure, not the
// PDF's. It is the viewer's side only; what a screen reader then says, and what other viewers build, it does not show.
// The function given to `page.evaluate` runs in the viewer's page.
/// <reference lib="dom" />
/// <reference lib="dom.iterable" />
import { writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import type { Page } from '@playwright/test';

/** Launch options a Firefox needs to open a PDF in its own viewer. */
export const firefoxPdfViewer = { firefoxUserPrefs: { 'pdfjs.disabled': false } };

/**
 * The structure of each page, as indented lines: a role, its text in quotes, then what else the viewer says about
 * it. `described by` names the elements an `aria-describedby` points at, which is how pdf.js links a cell to its
 * header cells. An element that holds other elements has its text listed under it, between them, as `text` lines. A
 * page the viewer built no structure for reads `no structure`.
 *
 * The viewer's structure owns the rest of the page by `aria-owns`: the text of the text layer, the image it stands in
 * a figure, and each link annotation's own element, which in turn owns the text of its Link tag. All of that is read
 * where a screen reader gets it: under its owner. An element with the role `none` or `presentation` is not there, and
 * what it holds stands in its place.
 *
 * `path` is where the PDF is written for the viewer to open; the page must be a Firefox one launched with
 * `firefoxPdfViewer`.
 */
export async function readerTree(page: Page, bytes: Uint8Array, path: string): Promise<string> {
  await writeFile(path, bytes);
  await page.goto(pathToFileURL(path).href, { waitUntil: 'load' });
  await page.waitForSelector('#viewer .page', { state: 'attached' });
  return page.evaluate(async () => {
    const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
    const until = async (test: () => unknown, ms: number) => {
      for (const end = Date.now() + ms; Date.now() < end; await wait(50)) if (test()) return true;
      return false;
    };
    const squeeze = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();
    const idsOf = (element: Element) => (element.getAttribute('aria-owns') ?? '').split(/\s+/).filter(Boolean);
    const byIds = (ids: string | null) => (ids ?? '').split(/\s+/).filter(Boolean).map(id => document.getElementById(id));

    // What an element comes to for a screen reader: a node when it has a role, with what it holds, or just what it holds.
    type Item = { text: string } | { role: string; label: string | null; notes: string[]; items: Item[] };
    const nameOf = (item: Item): string => ('text' in item ? item.text : item.label ?? item.items.map(nameOf).join(''));
    const joined = (items: Item[]) => {
      const out: Item[] = [];
      for (const item of items) {
        const before = out.at(-1);
        if ('text' in item && before && 'text' in before) out[out.length - 1] = { text: before.text + item.text };
        else out.push(item);
      }
      return out;
    };
    const readPage = (tree: Element): Item[] => {
      // An element another one owns is read under its owner, not where it stands.
      const taken = new Set([...document.querySelectorAll('[aria-owns]')].flatMap(idsOf));
      const reading = new Set<Element>();
      const read = (node: Node, owned: boolean): Item[] => {
        if (node.nodeType === Node.TEXT_NODE) return node.nodeValue ? [{ text: node.nodeValue }] : [];
        if (!(node instanceof Element) || node.getAttribute('aria-hidden') === 'true' || reading.has(node)) return [];
        if (!owned && node.id && taken.has(node.id)) return [];
        if (node.localName === 'br') return [{ text: ' ' }];
        reading.add(node);
        const items = [...node.childNodes].flatMap(child => read(child, false));
        for (const other of byIds(node.getAttribute('aria-owns'))) if (other) items.push(...read(other, true));
        reading.delete(node);
        const given = node.getAttribute('role');
        const role = given !== null && given !== 'none' && given !== 'presentation' ? given : node.localName === 'a' && node.hasAttribute('href') ? 'link' : null;
        if (role === null) return items;
        const notes: string[] = [];
        for (const { name, value } of [...node.attributes].sort((a, b) => a.name.localeCompare(b.name))) {
          if (name === 'aria-describedby') notes.push(`described by ${byIds(value).map(other => (other ? JSON.stringify(squeeze(read(other, true).map(nameOf).join(''))) : 'a missing element')).join(', ')}`);
          else if (name.startsWith('aria-') && name !== 'aria-owns' && name !== 'aria-label') notes.push(`${name.slice(5)} ${JSON.stringify(value)}`);
          else if (name === 'lang') notes.push(`lang ${JSON.stringify(value)}`);
        }
        return [{ role, label: node.getAttribute('aria-label'), notes, items: joined(items) }];
      };
      return joined(read(tree, false));
    };
    const write = (item: Item, depth: number, lines: string[]) => {
      const indent = '  '.repeat(depth);
      if ('text' in item) {
        if (squeeze(item.text)) lines.push(`${indent}text ${JSON.stringify(squeeze(item.text))}`);
        return;
      }
      // An element that holds other elements has its text under it; one that holds text only has it beside its role.
      const holds = item.items.some(each => 'role' in each);
      const text = item.label !== null ? squeeze(item.label) : holds ? '' : squeeze(nameOf(item));
      lines.push(`${indent}${item.role}${text ? ` ${JSON.stringify(text)}` : ''}${item.notes.length > 0 ? ` [${item.notes.join('; ')}]` : ''}`);
      if (holds) for (const each of item.items) write(each, depth + 1, lines);
    };

    const lines: string[] = [];
    const pages = [...document.querySelectorAll('#viewer .page')];
    for (const [index, each] of pages.entries()) {
      // The viewer builds a page's structure when it draws the page, and draws the pages near the one in view.
      each.scrollIntoView();
      await until(() => each.querySelector('.textLayer'), 30_000);
      const built = await until(() => each.querySelector('.structTree'), 5_000);
      if (pages.length > 1) lines.push(`page ${index + 1}`);
      const depth = pages.length > 1 ? 1 : 0;
      const tree = each.querySelector('.structTree');
      if (!built || !tree || !tree.querySelector('[role]')) {
        lines.push(`${'  '.repeat(depth)}no structure`);
        continue;
      }
      // The annotations and the figures' images come into the page after the structure, and change it: a link's tag
      // loses its role to the annotation. So wait for everything the structure owns, then read until two readings agree.
      await until(() => [...tree.querySelectorAll('[aria-owns]')].flatMap(idsOf).every(id => document.getElementById(id)), 5_000);
      let text = '';
      for (const end = Date.now() + 5_000; Date.now() < end;) {
        const now: string[] = [];
        for (const item of readPage(tree)) write(item, depth, now);
        if (now.join('\n') === text) break;
        text = now.join('\n');
        await wait(200);
      }
      lines.push(text);
    }
    return lines.join('\n');
  });
}
