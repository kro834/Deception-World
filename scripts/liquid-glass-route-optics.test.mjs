import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { transform } from "lightningcss";

const read = (name) => readFileSync(new URL(`../src/${name}`, import.meta.url), "utf8");
const css = read("styles-liquid-glass-route-optics.css");
const selectors = css.replace(/\/\*[\s\S]*?\*\//g, "");

test("the new optics travel with the optional surface bundle, with no artwork or render loop", () => {
  assert.match(
    read("styles-liquid-glass-surfaces.css"),
    /^@import "\.\/styles-liquid-glass-route-optics\.css";/,
  );
  assert.doesNotMatch(selectors, /@keyframes|animation\s*:|url\((?!#dw-liquid-lens-)/);
  for (const line of selectors.matchAll(/^\s*html[^{]+/gm)) {
    assert.match(line[0], /\[data-button-style="liquid"\]/);
    assert.match(line[0], /\[data-world-effects="economy"\]/);
  }
  assert.doesNotMatch(selectors, /\.dream-|\.gallery-/);
});

test("the dedicated sheet compiles and retains per-route optical and accessibility states", () => {
  const result = transform({
    filename: "styles-liquid-glass-route-optics.css",
    code: Buffer.from(css),
    minify: true,
  }).code.toString();
  for (const mark of [
    "--deck-liquid-tray:",
    "--world-chapter-lens:",
    ".dossier-form-pills",
    "--record-glass-sheen:",
    "prefers-reduced-motion",
    "prefers-reduced-transparency",
    "forced-colors",
    "pointer:fine",
  ]) {
    assert.ok(result.includes(mark), mark);
  }
  assert.doesNotMatch(result, /prefers-reduced-transparency:no-preference/);
});
