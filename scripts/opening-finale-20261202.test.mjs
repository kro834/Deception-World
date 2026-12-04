import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// The end frame pairs the works shelf with the primary entrance. Keep
// the projection, artwork and actions on the same responsive layout.

const read = async (path) =>
  (await readFile(new URL(`../${path}`, import.meta.url), "utf8")).replaceAll("\r\n", "\n");

const finale = await read("src/styles-opening-finale.css");

test("the finale sheet loads with the opening's cinema sheet, after the work index", async () => {
  const cinema = await read("src/styles-opening-cinema.css");
  assert.match(
    cinema,
    /^@import "\.\/styles-opening-work-index\.css";\n@import "\.\/styles-opening-finale\.css";\n/,
  );
});

test("ENTER keeps the site's prism fill and only gains height, type and a drawn chevron", () => {
  // Package G stays the owner of ENTER's fill and ink.
  assert.doesNotMatch(finale, /--dw-btn-primary-fill|linear-gradient\(112deg/);
  assert.match(finale, /--dw-btn-h-hero: 56px;/);
  assert.match(finale, /\.cine-btn-primary:not\(#opr\) > span::after \{[^}]*content: "";/);
  // No generated words: the button's name stays its own.
  assert.doesNotMatch(finale, /content: "[^"]+"/);
});

test("every finale motion is finite, gated and opacity or transform only", () => {
  assert.doesNotMatch(finale, /infinite/);
  assert.doesNotMatch(finale, /:has\(/);
  const motion = finale.slice(finale.indexOf("@media (prefers-reduced-motion: no-preference)"));
  const gated = motion.slice(0, motion.indexOf("@keyframes"));
  const animations = gated.match(/[^{}]+\{\s*animation:\s*fin-card-rise[^}]+\}/g) ?? [];
  assert.equal(animations.length, 1);
  for (const rule of animations) {
    assert.match(rule, /html:not\(\[data-world-effects="economy"\]\)/);
    assert.match(rule, /\.cine-stage\.is-complete/);
  }
  for (const frames of finale.match(/@keyframes [\w-]+ \{[\s\S]*?\n\}/g) ?? []) {
    for (const property of frames.match(/^\s+([a-z-]+):/gm) ?? []) {
      assert.match(property.trim(), /^(opacity|transform):$/);
    }
  }
  assert.match(finale, /@keyframes fin-card-rise \{[\s\S]*to \{\s*opacity: 1;\s*transform: none;/);
  assert.match(gated, /cine-btn:not\(#opr\):focus-visible \{\s*animation: none;/);
});

test("the phone motto shares the finished shelf's vertical space", () => {
  assert.match(
    finale,
    /@media \(max-width: 700px\) and \(min-height: 560px\) and \(orientation: portrait\) \{\s*\.cine-stage \.cine-editorial-caption:not\(#opr\) \{\s*margin-bottom: calc\(/,
  );
  assert.match(finale, /var\(--cine-deck-bottom\) \+ var\(--dw-btn-h-hero\) \+ var\(--work-card-height, 100px\) \/ 2/);
});

test("forced colours retain the action edges and focus while the picture fades leave", async () => {
  const workIndex = await read("src/styles-opening-work-index.css");
  const forced = workIndex.slice(workIndex.indexOf("@media (forced-colors: active)"));
  assert.match(forced, /border-color: ButtonText;/);
  assert.match(forced, /outline-color: Highlight;/);
  assert.match(forced, /\.cine-work-shortcut-art::after \{\s*display: none;/);
  assert.match(finale, /@media \(forced-colors: active\) \{[\s\S]*?span::after \{\s*border-color: ButtonText;/);
});
