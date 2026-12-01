import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// Opening finale (2026-12-02): the end frame rebuilt as one deck, the work
// cards as poster tiles, ENTER THE WORLD as the hero plate, and the motto
// filling the empty band on upright phones while the title plays.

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
  const motion = finale.slice(finale.indexOf("@media (prefers-reduced-motion: no-preference) {\n  /* The light"));
  const gated = motion.slice(0, motion.indexOf("@keyframes"));
  for (const rule of gated.match(/[^{}]+\{\s*animation:[^}]+\}/g) ?? []) {
    assert.match(rule, /html:not\(\[data-world-effects="economy"\]\)/);
    assert.match(rule, /\.cine-stage\.is-complete/);
  }
  for (const frames of finale.match(/@keyframes [\w-]+ \{[\s\S]*?\n\}/g) ?? []) {
    for (const property of frames.match(/^\s+([a-z-]+):/gm) ?? []) {
      assert.match(property.trim(), /^(opacity|transform):$/);
    }
  }
  // Both keyframes end at rest: the sweep out of sight, the cards in place.
  assert.match(finale, /@keyframes fin-enter-sweep \{[\s\S]*100% \{\s*opacity: 0;/);
  assert.match(finale, /@keyframes fin-card-rise \{[\s\S]*100% \{\s*opacity: 1;\s*transform: none;/);
});

test("the motto rises into the band on tall upright phones only", () => {
  assert.match(
    finale,
    /@media \(max-width: 700px\) and \(min-height: 701px\) and \(orientation: portrait\) \{\s*\.cine-stage \.cine-editorial-caption:not\(#opr\) \{\s*margin-bottom: calc\(/,
  );
  assert.match(finale, /var\(--work-card-height, 100px\) \* 0\.6/);
});

test("forced colours drop the finale's ornament", () => {
  const forced = finale.slice(finale.indexOf("@media (forced-colors: active)"));
  for (const part of ["span::before", ".cine-work-shortcut::before", ".cine-work-shortcut-art::after"]) {
    assert.ok(forced.includes(part), part);
  }
});
