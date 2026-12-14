// The panel's styles, inside its shadow root: the page's styles do not reach it, and these do not reach the page.
const dark = `
  --tf-bg: #161a22;
  --tf-bg-soft: #1d222c;
  --tf-fg: #e4e8ef;
  --tf-muted: #9aa3b2;
  --tf-border: #2e3542;
  --tf-accent: #8fb0ff;
  --tf-selected: #243150;
  --tf-hover: #212835;
  --tf-role: #252b37;
  --tf-warn-bg: #3a2c0c;
  --tf-warn-fg: #f5c86a;
  --tf-error-bg: #3d1717;
  --tf-error-fg: #ff9c9c;
  --tf-ok-bg: #133020;
  --tf-ok-fg: #7fd69a;
  color-scheme: dark;
`;

export const css = `
:host { all: initial; }
.tf {
  --tf-bg: #ffffff;
  --tf-bg-soft: #f5f6f8;
  --tf-fg: #1c2230;
  --tf-muted: #5f6878;
  --tf-border: #dfe3ea;
  --tf-accent: #2f5bd3;
  --tf-selected: #e8eefc;
  --tf-hover: #f0f2f6;
  --tf-role: #eef0f4;
  --tf-warn-bg: #fff3d6;
  --tf-warn-fg: #7a4b00;
  --tf-error-bg: #fde7e7;
  --tf-error-fg: #9b1c1c;
  --tf-ok-bg: #e3f4e8;
  --tf-ok-fg: #1b6532;
  color-scheme: light;
  font: 13px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  color: var(--tf-fg);
}
.tf[data-theme="dark"] {${dark}}
@media (prefers-color-scheme: dark) {
  .tf[data-theme="system"] {${dark}}
}
.tf *, .tf *::before, .tf *::after { box-sizing: border-box; }
.tf button, .tf input { font: inherit; color: inherit; }
.tf button { cursor: pointer; }
.tf :focus-visible { outline: 2px solid var(--tf-accent); outline-offset: -2px; }
.tf ul { list-style: none; margin: 0; padding: 0; }
.tf h2, .tf h3, .tf p, .tf dl, .tf dd { margin: 0; }

.tf-embedded { height: 100%; }
.tf-panel {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  background: var(--tf-bg);
  container-type: inline-size;
}
.tf-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 12px;
  padding: 6px 10px;
  border-bottom: 1px solid var(--tf-border);
  background: var(--tf-bg-soft);
}
.tf-title { font-size: 13px; font-weight: 600; }
.tf-counts { color: var(--tf-muted); }
.tf-reading { color: var(--tf-muted); font-style: italic; }
.tf-filter {
  margin-left: auto;
  width: 200px;
  max-width: 100%;
  padding: 3px 8px;
  border: 1px solid var(--tf-border);
  border-radius: 4px;
  background: var(--tf-bg);
}
.tf-close {
  padding: 0 6px;
  border: 0;
  border-radius: 4px;
  background: none;
  font-size: 18px;
  line-height: 24px;
}
.tf-close:hover { background: var(--tf-hover); }

.tf-banner { padding: 6px 10px; border-bottom: 1px solid var(--tf-border); }
.tf-banner[data-tone="error"] { background: var(--tf-error-bg); color: var(--tf-error-fg); }
.tf-banner[data-tone="ok"] { background: var(--tf-ok-bg); color: var(--tf-ok-fg); }
.tf-banner[data-tone="quiet"] { color: var(--tf-muted); }

.tf-problems {
  max-height: 34%;
  overflow: auto;
  flex-shrink: 0;
  border-bottom: 1px solid var(--tf-border);
  background: var(--tf-warn-bg);
  color: var(--tf-warn-fg);
}
.tf-problems h2 { padding: 6px 10px 2px; font-size: 12px; font-weight: 600; }
.tf-problem {
  display: block;
  width: 100%;
  padding: 3px 10px;
  border: 0;
  background: none;
  text-align: left;
}
button.tf-problem:hover { text-decoration: underline; }
.tf-problem-page { font-weight: 600; }

.tf-spacer { flex: 1; }
.tf-validation { display: flex; flex-direction: column; flex: 1; min-height: 0; }
.tf-validation-bar { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; padding: 6px 10px; border-bottom: 1px solid var(--tf-border); font-size: 12px; }
.tf-validation-results { flex: 1; min-height: 0; overflow: auto; }
.tf-validation .tf-problems { max-height: none; overflow: visible; background: var(--tf-error-bg); color: var(--tf-error-fg); }
.tf-choice { display: flex; align-items: center; gap: 8px; min-width: 0; }
/* What to validate against: Ark's select. Its list goes in the panel's root, beside the dock, so it is above it. */
.tf-flavour-root { display: flex; min-width: 0; }
.tf-flavour {
  display: inline-flex;
  align-items: center;
  gap: 9px;
  height: 24px;
  max-width: 100%;
  min-width: 0;
  margin: 0;
  padding: 0 10px 0 9px;
  border: 1px solid var(--tf-border);
  border-radius: 5px;
  background: var(--tf-bg-soft);
  font-size: 12px;
  line-height: 22px;
}
.tf-flavour > span:first-child { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tf-flavour:hover { border-color: var(--tf-muted); }
/* The arrow: two sides of a small square, turned. */
.tf-flavour-arrow {
  flex-shrink: 0;
  width: 5px;
  height: 5px;
  margin-top: -3px;
  border-right: 1.5px solid var(--tf-muted);
  border-bottom: 1.5px solid var(--tf-muted);
  transform: rotate(45deg);
  transition: transform 0.2s ease;
}
.tf-flavour:hover .tf-flavour-arrow { border-color: var(--tf-fg); }
/* Half a turn while the list is open, so the arrow points up; the shift keeps it in the middle of the box. */
.tf-flavour[data-state="open"] .tf-flavour-arrow { transform: translateY(3px) rotate(225deg); }
@media (prefers-reduced-motion: reduce) {
  .tf-flavour-arrow { transition: none; }
}
/* Ark sets the sizes on the list's positioner: the button's width, and the room between the button and the edge. */
.tf-flavour-list {
  z-index: 100000;
  box-sizing: border-box;
  min-width: var(--reference-width);
  max-height: var(--available-height);
  overflow: auto;
  padding: 4px;
  border: 1px solid var(--tf-border);
  border-radius: 6px;
  background: var(--tf-bg);
  box-shadow: 0 6px 20px rgb(0 0 0 / 0.18);
  font-size: 12px;
}
.tf-flavour-option {
  position: relative;
  padding: 3px 12px 3px 24px;
  border-radius: 4px;
  line-height: 18px;
  cursor: default;
  user-select: none;
}
/* Focus stays on the list, which points at the option the keys are on; the highlight shows which. */
.tf-flavour-list:focus-visible { outline: none; }
.tf-flavour-option[data-highlighted] { background: var(--tf-selected); }
/* A tick beside the standard chosen: the short and the long side of a turned box. */
.tf-flavour-check {
  position: absolute;
  top: 7px;
  left: 10px;
  width: 4px;
  height: 8px;
  border-right: 1.5px solid var(--tf-accent);
  border-bottom: 1.5px solid var(--tf-accent);
  transform: rotate(45deg);
}
.tf-flavour-hint { display: block; color: var(--tf-muted); font-size: 11px; line-height: 15px; }
.tf-flavour-family { padding: 6px 12px 2px 24px; color: var(--tf-muted); font-size: 11px; font-weight: 600; }
.tf-flavour-separator { height: 1px; margin: 4px 0; background: var(--tf-border); }
.tf-side.tf-validate { align-items: center; height: 24px; padding: 0 12px; border: 1px solid var(--tf-border); border-radius: 5px; color: var(--tf-fg); font-size: 12px; font-weight: 600; }
.tf-side.tf-validate:hover:not(:disabled) { border-color: var(--tf-muted); }
.tf-side.tf-validate:disabled { opacity: 0.5; cursor: default; }
.tf-validation-hint { color: var(--tf-muted); }
.tf-rule > summary { cursor: pointer; }
.tf-logs { padding: 6px 10px; border-bottom: 1px solid var(--tf-border); background: var(--tf-warn-bg); color: var(--tf-warn-fg); }
.tf-logs > summary { cursor: pointer; font-weight: 600; }
.tf-logs li { padding: 2px 0 2px 14px; overflow-wrap: anywhere; }
.tf-rule-tag { display: inline-block; margin-left: 6px; padding: 0 6px; border-radius: 999px; background: var(--tf-role); color: var(--tf-fg); font-size: 11px; }
.tf ol.tf-rule-checks { list-style: decimal; margin: 0; padding: 2px 10px 6px 38px; }
.tf-rule-checks li { padding: 2px 0; }
.tf-rule-more { list-style: none; opacity: 0.8; }
.tf-rule-context { display: block; font: 11px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace; opacity: 0.8; overflow-wrap: anywhere; }

.tf-main { display: flex; flex: 1; min-height: 0; }
.tf-main[data-stacked="true"] { flex-direction: column; }
.tf-pane { display: flex; flex-direction: column; flex-basis: 0; flex-shrink: 1; min-width: 0; min-height: 0; overflow: hidden; }
.tf-pane > * { flex: 1; min-width: 0; min-height: 0; }
/* The line between two views, with room around it to take hold of. */
.tf-split { position: relative; z-index: 2; flex: 0 0 1px; background: var(--tf-border); cursor: col-resize; touch-action: none; }
.tf-split::after { content: ""; position: absolute; inset: 0 -3px; }
.tf-main[data-stacked="true"] > .tf-split { cursor: row-resize; }
.tf-main[data-stacked="true"] > .tf-split::after { inset: -3px 0; }
.tf-split:hover, .tf-split:focus-visible { background: var(--tf-accent); outline: 1px solid var(--tf-accent); }

.tf-page { display: flex; flex-direction: column; min-width: 0; min-height: 0; }
.tf-page-bar { display: flex; align-items: center; justify-content: center; gap: 8px; padding: 3px 8px; color: var(--tf-muted); font-size: 11px; border-bottom: 1px solid var(--tf-border); }
.tf-page-step { width: 20px; height: 20px; padding: 0; border: 0; border-radius: 3px; background: none; color: inherit; font: inherit; font-size: 14px; cursor: pointer; }
.tf-page-step:hover:not(:disabled) { background: var(--tf-hover); color: var(--tf-fg); }
.tf-page-step:disabled { opacity: 0.35; cursor: default; }
.tf-page-scroll { flex: 1; min-height: 0; overflow: auto; padding: 8px; background: var(--tf-bg-soft); }
.tf-page-note { padding: 8px; }
.tf-sheet { position: relative; width: 100%; background: #fff; box-shadow: 0 0 0 1px var(--tf-border); cursor: crosshair; }
.tf-sheet canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
.tf-box { position: absolute; box-sizing: content-box; margin: -2px; padding: 1px; border-radius: 2px; pointer-events: none; }
.tf-box[data-kind="selected"] { border: 1.5px solid #2f5bd3; background: rgba(47, 91, 211, 0.16); }
.tf-box[data-kind="hovered"] { border: 1.5px dashed #c2410c; background: rgba(194, 65, 12, 0.10); }
.tf-row[data-hovered="true"] { background: var(--tf-hover); }
.tf-side.tf-page-toggle { align-items: center; padding: 3px 8px; font-size: 11px; cursor: pointer; }
/* The Readers tab's question mark, and the hint it shows under the tab: no wider than the panel has room for. */
.tf-tab { position: relative; display: flex; }
.tf-hint-mark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 13px;
  height: 13px;
  margin-left: 5px;
  border: 1px solid currentColor;
  border-radius: 50%;
  font-size: 9px;
  font-weight: 600;
  line-height: 1;
  cursor: help;
}
/* Its top padding bridges the gap to the tab, so the pointer can cross onto the hint without losing it. */
.tf-hint { position: absolute; top: 100%; left: 50%; z-index: 10; width: max-content; max-width: min(260px, calc(100cqw - 16px)); padding-top: 6px; }
.tf-hint[hidden] { display: none; }
/* Docked to a side the panel is narrow: the filter gives up the width the question mark takes, so the bar keeps to two lines. */
@container (max-width: 560px) {
  .tf-filter { width: 176px; }
}
.tf-hint-text {
  display: block;
  padding: 6px 9px;
  border-radius: 6px;
  background: var(--tf-fg);
  color: var(--tf-bg);
  font-size: 12px;
  line-height: 1.4;
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.18);
}
.tf-tree { overflow: auto; padding: 4px 0 12px; }
.tf-readers { display: flex; flex-direction: column; min-height: 0; font-size: 12px; container-type: inline-size; }
.tf-readers-lead { padding: 6px 10px; border-bottom: 1px solid var(--tf-border); color: var(--tf-muted); }
.tf-readers-lead a { color: var(--tf-accent); }
/* The two viewers, each scrolling on its own: one under the other, or side by side where there is room. */
.tf-readers-viewers { display: flex; flex: 1; flex-direction: column; min-height: 0; }
.tf-reader { flex: 1 1 0; min-width: 0; min-height: 0; overflow: auto; padding-bottom: 12px; }
.tf-reader + .tf-reader { border-top: 1px solid var(--tf-border); }
@container (min-width: 640px) {
  .tf-readers-viewers { flex-direction: row; }
  .tf-reader + .tf-reader { border-top: 0; border-left: 1px solid var(--tf-border); }
}
.tf-reader-name { position: sticky; top: 0; z-index: 1; padding: 6px 10px 4px; background: var(--tf-bg); font-size: 12px; font-weight: 600; }
.tf-outline { padding: 0 4px; }
.tf-outline ul { padding-left: 16px; }
/* A line is shown whole, on as many lines as it takes. */
.tf-outline .tf-row { align-items: flex-start; }
.tf-outline .tf-select { display: block; padding: 3px 8px; line-height: 18px; }
.tf-outline span.tf-select { cursor: default; }
.tf-outline .tf-text { overflow: visible; text-overflow: clip; white-space: normal; overflow-wrap: anywhere; }
.tf-outline .tf-details { margin-left: 12px; }
.tf-reader > .tf-details { margin: 6px 10px 0; }
.tf-readers-stray { display: contents; }
.tf-readers-pick { display: inline; padding: 0; border: 0; background: none; color: var(--tf-accent); text-decoration: underline; }
.tf-reader .tf-banner { border-bottom: 0; }
.tf-reader-name .tf-reading { margin-left: 8px; font-weight: 400; }
.tf-readers-table { padding-bottom: 4px; }
.tf-grid-scroll { padding: 4px 8px 6px; overflow-x: auto; }
.tf-grid { border-collapse: collapse; }
.tf-grid th, .tf-grid td { padding: 0; border: 1px solid var(--tf-border); font-weight: 400; text-align: left; vertical-align: top; }
.tf-grid th { background: var(--tf-bg-soft); }
.tf-grid-cell { display: block; width: 100%; min-width: 72px; min-height: 24px; padding: 3px 8px 4px; border: 0; background: none; text-align: left; }
.tf-grid-role { display: block; color: var(--tf-muted); font-size: 10px; letter-spacing: 0.03em; text-transform: uppercase; }
.tf-grid th .tf-grid-text { font-weight: 600; }
.tf-grid [data-hovered="true"] { background: var(--tf-hover); }
.tf-grid [data-labels="true"] { background: var(--tf-warn-bg); color: var(--tf-warn-fg); }
.tf-grid [data-labels="true"] .tf-grid-role { color: inherit; }
.tf-grid [data-selected="true"] { background: var(--tf-selected); box-shadow: inset 0 0 0 2px var(--tf-accent); }
.tf-readers-cell { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 4px 12px; margin: 2px 10px 0; padding: 6px 10px; border-left: 2px solid var(--tf-accent); border-radius: 0 4px 4px 0; background: var(--tf-bg-soft); }
.tf-readers-cell dt { color: var(--tf-muted); }
.tf-readers-cell dd { overflow-wrap: anywhere; }
.tf-readers-notes { margin: 8px 10px 0; }
.tf-readers-notes li { margin-top: 4px; padding: 6px 8px; border-radius: 4px; background: var(--tf-role); }
.tf-page-title {
  position: sticky;
  top: -4px;
  z-index: 1;
  padding: 4px 10px;
  background: var(--tf-bg);
  color: var(--tf-muted);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}
.tf-tree ul ul { padding-left: 16px; }
.tf-row { display: flex; align-items: center; min-width: 0; border-radius: 3px; }
.tf-row:hover { background: var(--tf-hover); }
.tf-row[data-selected="true"] { background: var(--tf-selected); }
/* Both buttons of a row are 24px tall, the smallest pointer target WCAG 2.5.8 accepts. */
.tf-twist, .tf-twist-space { flex-shrink: 0; width: 24px; height: 24px; }
.tf-twist {
  padding: 0;
  border: 0;
  background: none;
  color: var(--tf-muted);
  font-size: 10px;
  transition: transform 100ms;
}
.tf-twist[aria-expanded="true"] { transform: rotate(90deg); }
.tf-select {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 8px;
  min-width: 0;
  min-height: 24px;
  padding: 0 8px 0 2px;
  border: 0;
  background: none;
  text-align: left;
}
.tf-role {
  flex-shrink: 0;
  padding: 0 5px;
  border-radius: 3px;
  background: var(--tf-role);
  font: 11px/18px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
.tf-role[data-heading="true"] { color: var(--tf-accent); font-weight: 700; }
.tf-copy {
  flex-shrink: 0;
  margin: 0 6px;
  padding: 1px 6px;
  border: 1px solid var(--tf-border);
  border-radius: 3px;
  background: var(--tf-bg);
  color: var(--tf-muted);
  font: inherit;
  font-size: 11px;
  line-height: 1.4;
  cursor: pointer;
}
.tf-copy:hover, .tf-copy:focus-visible { color: var(--tf-fg); border-color: var(--tf-accent); }
.tf-copy[data-copied="true"] { color: var(--tf-accent); }
/* In a row it shows with the pointer or focus on the row; in the details it is always there. */
.tf-row .tf-copy { opacity: 0; }
.tf-row:hover .tf-copy, .tf-row:focus-within .tf-copy, .tf-row .tf-copy[data-copied="true"] { opacity: 1; }
.tf-details .tf-copy { margin: 0 0 0 8px; vertical-align: 1px; }
.tf-text { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tf-text[data-quiet="true"] { color: var(--tf-muted); }
/* The selected tag's line is shown whole, on as many lines as it takes. */
.tf-row[data-selected="true"] { align-items: flex-start; }
.tf-row[data-selected="true"] .tf-select { align-items: flex-start; padding-top: 2px; padding-bottom: 2px; }
.tf-row[data-selected="true"] .tf-text { overflow: visible; text-overflow: clip; white-space: normal; overflow-wrap: anywhere; }
.tf-row[data-selected="true"] .tf-text[data-quiet="true"]:not(:last-of-type) { flex-shrink: 0; }
.tf-row[data-selected="true"] .tf-copy { margin-top: 2px; }
.tf-row[data-found="true"] .tf-text { font-weight: 600; }
.tf-mark {
  flex-shrink: 0;
  margin-left: auto;
  padding: 0 6px;
  border-radius: 9px;
  background: var(--tf-warn-bg);
  color: var(--tf-warn-fg);
  font-size: 11px;
  font-weight: 600;
}

/* Under the selected tag's row, in line with its text. */
.tf-details { display: block; margin: 0 8px 4px 34px; padding: 6px 10px; border-left: 2px solid var(--tf-accent); border-radius: 0 4px 4px 0; background: var(--tf-bg-soft); font-size: 12px; }
.tf-details dl { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 4px 12px; }
.tf-details dt { color: var(--tf-muted); }
.tf-details dd { overflow-wrap: anywhere; white-space: pre-wrap; }
.tf-details .tf-problem-note { margin-top: 6px; padding: 6px 8px; border-radius: 4px; background: var(--tf-warn-bg); color: var(--tf-warn-fg); }
.tf-hint { color: var(--tf-muted); }

.tf-toggle {
  position: fixed;
  z-index: 99999;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  border: 1px solid var(--tf-border);
  border-radius: 999px;
  background: var(--tf-bg);
  box-shadow: 0 2px 8px rgb(0 0 0 / 0.18);
  font-weight: 600;
}
.tf-toggle[hidden] { display: none; }
.tf-toggle[data-position="bottom-right"] { right: 12px; bottom: 12px; }
.tf-toggle[data-position="bottom-left"] { left: 12px; bottom: 12px; }
.tf-toggle[data-position="top-right"] { right: 12px; top: 12px; }
.tf-toggle[data-position="top-left"] { left: 12px; top: 12px; }
.tf-badge {
  min-width: 20px;
  padding: 0 6px;
  border-radius: 999px;
  font-size: 11px;
  line-height: 18px;
  text-align: center;
}
.tf-badge[data-tone="warn"] { background: var(--tf-warn-bg); color: var(--tf-warn-fg); }
.tf-badge[data-tone="error"] { background: var(--tf-error-bg); color: var(--tf-error-fg); }
.tf-badge[data-tone="ok"] { background: var(--tf-ok-bg); color: var(--tf-ok-fg); }
.tf-badge[data-tone="quiet"] { background: var(--tf-role); color: var(--tf-muted); }
.tf-dock {
  position: fixed;
  z-index: 99999;
  display: flex;
  background: var(--tf-bg);
}
.tf-dock[hidden] { display: none; }
.tf-dock[data-side="bottom"], .tf-dock[data-side="top"] { right: 0; left: 0; height: 40vh; min-height: 140px; max-height: calc(100vh - 40px); }
.tf-dock[data-side="left"], .tf-dock[data-side="right"] { top: 0; bottom: 0; width: min(520px, 45vw); min-width: 280px; max-width: calc(100vw - 40px); }
.tf-dock[data-side="bottom"] { bottom: 0; flex-direction: column; border-top: 1px solid var(--tf-border); box-shadow: 0 -4px 16px rgb(0 0 0 / 0.16); }
.tf-dock[data-side="top"] { top: 0; flex-direction: column-reverse; border-bottom: 1px solid var(--tf-border); box-shadow: 0 4px 16px rgb(0 0 0 / 0.16); }
.tf-dock[data-side="left"] { left: 0; flex-direction: row-reverse; border-right: 1px solid var(--tf-border); box-shadow: 4px 0 16px rgb(0 0 0 / 0.16); }
.tf-dock[data-side="right"] { right: 0; flex-direction: row; border-left: 1px solid var(--tf-border); box-shadow: -4px 0 16px rgb(0 0 0 / 0.16); }
.tf-dock[data-full="true"] { inset: 0; width: auto; height: auto; min-width: 0; min-height: 0; max-width: none; max-height: none; border: 0; box-shadow: none; }
.tf-resize[hidden] { display: none; }
.tf-dock .tf-panel { flex: 1; min-width: 0; min-height: 0; }
.tf-resize { flex-shrink: 0; }
.tf-resize:hover, .tf-resize:focus-visible { background: var(--tf-accent); }
.tf-dock[data-side="bottom"] .tf-resize, .tf-dock[data-side="top"] .tf-resize { height: 5px; cursor: ns-resize; }
.tf-dock[data-side="left"] .tf-resize, .tf-dock[data-side="right"] .tf-resize { width: 5px; cursor: ew-resize; }
.tf-dock[data-side="bottom"] .tf-resize { margin-top: -3px; }
.tf-dock[data-side="top"] .tf-resize { margin-bottom: -3px; }
.tf-dock[data-side="left"] .tf-resize { margin-right: -3px; }
.tf-dock[data-side="right"] .tf-resize { margin-left: -3px; }
.tf-sides { display: flex; gap: 2px; }
.tf-side {
  display: flex;
  padding: 4px;
  border: 0;
  border-radius: 4px;
  background: none;
  color: var(--tf-muted);
}
.tf-side:hover { background: var(--tf-hover); }
.tf-side[aria-pressed="true"] { background: var(--tf-selected); color: var(--tf-accent); }
`;
