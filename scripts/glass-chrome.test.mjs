// The chrome's glass (2026-12-07): src/styles-glass-chrome.css and
// src/lib/glass-chrome.js. Contracts: blur stays small and still, motion is
// transform and opacity, every tier has its answer, and the script does
// nothing at rest.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (file) => readFileSync(new URL("../" + file, import.meta.url), "utf8");
const css = read("src/styles-glass-chrome.css").replace(/\/\*[\s\S]*?\*\//g, "");
const js = read("src/lib/glass-chrome.js");

/** Top-level-ish rules: [prelude, body] for every block with declarations. */
const rules = () =>
  Array.from(css.matchAll(/([^{}]+)\{([^{}]*)\}/g), (m) => [m[1].replace(/\s+/g, " ").replace(/\( /g, "(").replace(/ \)/g, ")").trim(), m[2]]);
/** Split on top-level commas (not inside parentheses). @param {string} text */
const split = (text) => {
  const parts = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "(") depth++;
    else if (text[i] === ")") depth--;
    else if (text[i] === "," && depth === 0) {
      parts.push(text.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(text.slice(start));
  return parts;
};
const keyframes = () => Array.from(css.matchAll(/@keyframes\s+[\w-]+\s*\{((?:[^{}]*\{[^{}]*\})*)\s*\}/g), (m) => m[1]);

test("the sheet is the last member of the site-chrome bundle and linked after the header grammar", () => {
  const bundle = Array.from(read("src/styles-site-chrome.css").matchAll(/@import "\.\/(.*?)";/g), (m) => m[1]);
  assert.equal(bundle.at(-1), "styles-glass-chrome.css");
  assert.equal(bundle.at(-2), "styles-chrome-unify.css");
  const root = read("src/routes/__root.tsx");
  assert.match(root, /href: chromeUnifyCss \},[\s\S]{0,200}href: glassChromeCss \}/);
  assert.match(root, /<GlassChrome \/>/);
});

test("backdrop blur is at most 24px and never animated", () => {
  const radii = Array.from(css.matchAll(/blur\((\d+(?:\.\d+)?)px\)/g), (m) => Number(m[1]));
  assert.ok(radii.length > 0);
  for (const r of radii) assert.ok(r <= 24, `blur ${r}px`);
  for (const frames of keyframes()) assert.doesNotMatch(frames, /filter/);
  assert.doesNotMatch(css, /transition[^;]*filter/);
});

test("motion is transform and opacity only", () => {
  for (const frames of keyframes())
    for (const [, prop] of frames.matchAll(/([\w-]+)\s*:/g))
      assert.ok(["opacity", "scale", "translate", "transform"].includes(prop), prop);
  for (const [, body] of rules())
    for (const m of body.matchAll(/(?:^|;)\s*transition(?:-property)?\s*:([^;]*)/g))
      for (const part of split(m[1])) {
        const name = part.trim().split(/\s+/)[0];
        if (name === "none") continue;
        assert.ok(["translate", "scale", "opacity", "transform"].includes(name), name);
      }
});

test("every tier has its answer", () => {
  // Economy: no backdrop work on the panels or the lens.
  const economy = rules().filter(([sel]) => sel.includes('[data-world-effects="economy"]') && !sel.includes(":not([data-world-effects"));
  assert.ok(economy.length >= 2);
  for (const [, body] of economy) assert.match(body, /backdrop-filter: none/);
  // Every blur sits outside economy.
  for (const [sel, body] of rules())
    if (/blur\(/.test(body)) assert.ok(!/html\[data-world-effects="economy"\]/.test(sel), sel);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(css, /@media \(prefers-reduced-transparency: reduce\), \(prefers-contrast: more\)/);
  assert.match(css, /@media \(forced-colors: active\)/);
  // The springs only run with motion allowed.
  assert.match(css, /@media \(prefers-reduced-motion: no-preference\)\s*\{[\s\S]*animation: glass-grow/);
});

test("the older optional glass keeps the chrome to itself", () => {
  for (const [sel] of rules()) {
    if (/^(from|to|\d+%)$/.test(sel) || sel === ".glass-spec" || sel.startsWith(":where(")) continue;
    for (const part of split(sel))
      assert.match(part, /:not\(\[data-button-style="liquid"\]\)|html\[data-glass-ready\]/, part.trim());
  }
});

test("the current tab drops its pill only once the script has drawn the lens", () => {
  const drop = rules().find(([, body]) => /background: transparent !important/.test(body));
  assert.ok(drop);
  for (const part of split(drop[0])) {
    assert.match(part, /html\[data-glass-ready\]/);
    assert.match(part, /\[data-glass-lens\]/);
  }
  // A keyboard focus keeps its halo on the current tab.
  const glow = rules().find(([, body]) => /box-shadow: none !important/.test(body));
  for (const part of split(glow[0])) assert.match(part, /:not\(:focus-visible\)/);
  // Refraction is an opt-in the script sets, never a requirement.
  assert.match(css, /\[data-glass-refract\][^{]*\{[^}]*backdrop-filter: url\(#dw-glass-lens\)/);
});

test("the script answers the pointer once a frame and nothing at rest", () => {
  assert.match(js, /addEventListener\("pointermove", onMove, \{ passive: true \}\)/);
  assert.match(js, /if \(!frame\) frame = view\.requestAnimationFrame\(paint\)/);
  // Fine pointers, motion allowed, not economy, read at event time.
  assert.match(js, /!fine\.matches \|\|\s*calm\.matches \|\|\s*economy\(\)/);
  assert.match(js, /pointerType !== "mouse" && event\.pointerType !== "pen"/);
  // No timers or loops that run on their own.
  assert.doesNotMatch(js, /setInterval/);
  // Lens and panels are measured from layout, not on every frame.
  assert.doesNotMatch(js, /requestAnimationFrame\(scan\)[\s\S]*requestAnimationFrame\(scan\)[\s\S]*requestAnimationFrame\(scan\)/);
});
