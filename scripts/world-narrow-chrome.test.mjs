import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

// 2026-12-04 polish: the World footer's DECEPTION watermark ran past the right
// edge under 390px (DECEPTIO at 320), because its type had a 72px floor.
test("the World footer watermark keeps whole on narrow phones", () => {
  const css = read("src/styles-world-special.css");
  const rule = css.match(/> \.ws-billing \{[^}]*position: absolute;[^}]*\}/)?.[0];
  assert.ok(rule, "the positioned billing rule");
  const font = rule.match(/font: 700 clamp\(min\(72px, ([\d.]+)vw\), 15vw, 260px\) \/ 1 var\(--sw-mono\);/);
  assert.ok(font, "the floor follows the width under 72px");
  // DECEPTION in the mono face measured 5.35em wide at 72px (385px), so the
  // floor must keep 5.35 x floor under the viewport width.
  assert.ok(Number(font[1]) * 5.35 < 100, `${font[1]}vw x 5.35 stays under 100vw`);
  // From 412px up the watermark keeps its 72px floor.
  assert.ok((Number(font[1]) / 100) * 412 >= 72);
});

// Owner 2026-12-03 (「320幅の崩れを直して」): under 360px the door names may run
// wider than their doors. The 560px cap of the same weight came later in the
// file and won, so the names broke inside words (イリュージョ｜ン, エスクエーサ｜ー).
test("the 320px door-name widths follow the 560px cap they override", () => {
  const css = read("src/styles-ring-world.css");
  const narrow = css.indexOf("@media (max-width: 359px) {\n  html[data-family=\"world\"]:not(#r):not(#r):not(#r):not(#r):not(#r) body main.site-shell > footer > .ws-doors > a:not(.is-far-from) > span {\n    max-width: 170%;");
  const cap = css.indexOf("    > a:not(.is-far-from)\n    > span {\n    max-width: 128%;");
  assert.ok(narrow > 0, "the 359px door-name rule");
  assert.ok(cap > 0, "the 560px door-name cap");
  assert.ok(narrow > cap, "the 359px rule comes after the 560px cap");
  assert.equal(css.match(/max-width: 170%;/g)?.length, 1);
  assert.match(css.slice(narrow), /a\.is-teloboros > span \{\n {4}max-width: 260%;/);
});

// A sideways phone (844x390, 852x393, 896x414): the section nav became the
// capsule row, but an older 340px cap left its links 23px out of the capsule
// at each end (60px at 915x412).
test("the sideways-phone section nav is as wide as its links", () => {
  const css = read("src/styles-world-addon.css");
  const block = css.match(
    /@media \(max-width: 920px\) and \(max-height: 560px\) and \(orientation: landscape\) \{[\s\S]*?\n\}/,
  )?.[0];
  assert.ok(block, "the sideways-phone header block");
  const nav = block.match(/\.topbar nav \{[^}]*\}/)?.[0];
  assert.ok(nav);
  assert.match(nav, /width: auto;/);
  assert.doesNotMatch(nav, /width: min\(100%, 340px\)/);
});
