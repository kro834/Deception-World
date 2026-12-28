import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// 2026-12-01 intuitive-GUI round (im-visual): controls that gave a mouse no
// answer, found with a real-hover pixel diff at 1440 (before: no change).
// Each rule sits in the sheet that owns the control, because the older hover
// rules had lost to later sheets' paint. Pointer-fine only, colour/outline
// only, nothing animates.
const read = (path) =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf8").replaceAll("\r\n", "\n");
const squash = (text) => text.replace(/\s+/g, " ");

test("the world's rider, 六詠 and column tabs take a hover wash the stage sheet no longer paints over", () => {
  const css = squash(read("src/styles-stage-world.css"));
  const at = css.indexOf(
    '@media (hover: hover) and (pointer: fine) { html[data-family="world"]:root body main.site-shell.film-edition.mirage-edition :is(#manager-archive .manager-archive-tabs, .world-column-index > .world-column-tabs, #riders .rider-tabs) > button[role="tab"]:not([aria-selected="true"]):hover:where(:root:not([data-touch-input]) *) {',
  );
  assert.ok(at >= 0);
  const rule = css.slice(at, css.indexOf("}", at));
  assert.match(rule, /background: rgb\(var\(--sw-light-rgb\) \/ 9%\) !important;/);
  assert.match(rule, /color: #fff;/);
  assert.doesNotMatch(rule, /transition|transform|filter/);
});

test("the gallery's disclosure headers and featured picture answer a mouse with an inset line", () => {
  const css = squash(read("src/styles-gallery-controls-polish.css"));
  for (const selector of [
    ".gallery-search-tips, .gallery-display-settings, .gallery-community-disclosure, .gallery-viewer-tools ) > summary:hover:not(:focus-visible)",
    "a.gallery-feature-open:hover:not(:focus-visible)",
  ]) {
    const at = css.indexOf(selector);
    assert.ok(at >= 0, selector);
    assert.match(
      css.slice(at, css.indexOf("}", at)),
      /outline: 1px solid rgb\(248 224 176 \/ 0\.\d+\);/,
    );
  }
});

test("the lab's setup header, the library's clear link, the search map pill and the deck brand answer a mouse", () => {
  assert.match(
    squash(read("src/styles-transformation-lab.css")),
    /\.lab-setup summary:hover:not\(:focus-visible\) \{ outline: 1px solid color-mix\(/,
  );
  assert.match(
    squash(read("src/styles-stage-library.css")),
    /\.library-page \.library-text-button:hover \{ color: #ffffff; \}/,
  );
  assert.match(
    squash(read("src/styles-search.css")),
    /\.search-clear, \.search-map-link \):hover \{/,
  );
  assert.match(
    squash(read("src/styles-command-deck.css")),
    /\.command-deck \.command-deck-brand:hover \{ color: #ffffff; \}/,
  );
});

test("ILLUSIONCULUM's chapter rail, the world map's view switch and the cinema's bare links answer a mouse", () => {
  assert.match(
    squash(read("src/styles-illusionculum-saga.css")),
    /\.ics-rail li:not\(\[data-on\]\) a:hover i \{ color: var\(--ics-text-1\); opacity: 1; \}/,
  );
  assert.match(
    squash(read("src/styles-world-map.css")),
    /\.wm-display-mode button:not\(\[aria-pressed="true"\]\):hover \{/,
  );
  const astra = squash(read("src/styles-cinema-archive-astra.css"));
  assert.match(
    astra,
    /#introduction \.intro-copy > \.text-button:hover \{ color: #2a1d08; border-color: #523d1b; \}/,
  );
  const cinema = squash(read("src/components/saga-cinema/saga-cinema.css"));
  assert.match(cinema, /\.footer-brand:hover \{ color: var\(--saga-accent\); \}/);
  assert.match(
    cinema,
    /\.footer-brand \{ display: inline-flex; align-items: center; min-height: 44px; \}/,
  );
  assert.match(
    cinema,
    /\.detail-poster-button:hover > span \{ border-color: var\(--saga-accent\);/,
  );
  assert.match(
    cinema,
    /\.detail-navigation button:not\(:disabled\):hover \{ color: var\(--saga-accent\); \}/,
  );
});

test("every added hover answer is guarded for a fine pointer, so touch screens never keep one", () => {
  for (const [path, needle] of [
    ["src/styles-stage-world.css", ':not([aria-selected="true"]):hover'],
    ["src/styles-gallery-controls-polish.css", "> summary:hover:not(:focus-visible)"],
    ["src/styles-transformation-lab.css", ".lab-setup summary:hover:not(:focus-visible)"],
    ["src/styles-stage-library.css", ".library-text-button:hover"],
    ["src/styles-world-map.css", '.wm-display-mode button:not([aria-pressed="true"]):hover'],
    ["src/styles-illusionculum-saga.css", ".ics-rail li:not([data-on]) a:hover i"],
    ["src/styles-cinema-archive-astra.css", "#introduction .intro-copy > .text-button:hover"],
  ]) {
    const css = read(path);
    const at = css.lastIndexOf(needle);
    assert.ok(at >= 0, `${path}: ${needle}`);
    const open = css.lastIndexOf("@media", at);
    assert.ok(
      open >= 0 && /\(hover: hover\)/.test(css.slice(open, open + 60)),
      `${path}: ${needle}`,
    );
  }
});

test("World keeps its annex across a Back from the page's foot: the finale, the gate and the footer are watched and the chunk is kept after a leave", () => {
  const source = read("src/components/world/world-annex-sections.tsx");
  assert.match(
    source,
    /"\.wa-contents, section\.world-annex, section\.finale-section, main > section\.rw-gate, main > footer"/,
  );
  assert.match(source, /cached = module;\s*if \(!active\) return;/);
});
