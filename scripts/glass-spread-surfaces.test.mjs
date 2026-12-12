// Liquid glass on the surfaces and chrome (owner, 2026-10-31:
// 「リキッドグラスを横スライダーなど様々なところに波及させて」). Pins the
// sheet's scope (the glass option only), that it paints and never moves or
// sizes a box, the touch budget, and its fallbacks.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { specificity } from "./glass-selector-buckets.mjs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const css = read("src/styles-liquid-glass-surfaces.css");
const root = read("src/routes/__root.tsx");
const defs = read("src/components/liquid-glass-defs.tsx");
const lib = read("src/lib/liquid-glass.ts");

const clean = css.replace(/\/\*[\s\S]*?\*\//g, "");
const flat = (text) => text.replace(/\s+/g, " ").replace(/\( /g, "(").replace(/ \)/g, ")");

/** Every style rule with the at-rule preludes it sits in. */
function rules(text) {
  const out = [];
  const stack = [];
  let buffer = "";
  for (const ch of text) {
    if (ch === "{") {
      stack.push({ prelude: buffer.trim(), start: out.length });
      buffer = "";
    } else if (ch === "}") {
      const open = stack.pop();
      if (open && !open.prelude.startsWith("@") && open.prelude) {
        out.push({
          selector: flat(open.prelude),
          body: buffer,
          at: stack.map((s) => flat(s.prelude)).filter((p) => p.startsWith("@")),
        });
      }
      buffer = "";
    } else buffer += ch;
  }
  return out;
}
const all = rules(clean);
const glassRules = (path) => rules(read(path).replace(/\/\*[\s\S]*?\*\//g, ""));
const buttons = glassRules("src/styles-liquid-glass.css");
const controls = glassRules("src/styles-liquid-glass-controls.css");
const block = (name) => {
  const match = css.match(new RegExp(`/\\* lgs:${name} \\*/([\\s\\S]*?)/\\* /lgs:${name} \\*/`));
  assert.ok(match, `lgs:${name} list`);
  return match[1]
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
};

test("every rule waits for the glass option", () => {
  assert.ok(all.length > 15);
  for (const { selector } of all) {
    for (const part of selector.split(/,(?![^(]*\))/)) {
      assert.match(part.trim(), /^html\[data-button-style="liquid"\]/, part);
    }
  }
});

test("the sheet paints only: nothing moves, sizes, animates or scales a box", () => {
  for (const { selector, body } of all) {
    assert.doesNotMatch(
      body,
      /(^|[;\s])(transition|animation|transform|translate|scale|rotate|width|height|min-width|min-height|padding[a-z-]*|margin[a-z-]*|inset|top|left|right|bottom|position|display|visibility)\s*:/,
      selector,
    );
  }
  assert.doesNotMatch(clean, /@keyframes/);
  // Ciel's hold ring (the aura's ::before) is the drag's; untouched.
  assert.doesNotMatch(clean, /zeus-button-aura::before/);
});

test("the shells, panels and wells keep their backing and sample nothing", () => {
  const surfaces = [...block("frames"), ...block("panels"), ...block("wells"), ".manager-facts"];
  for (const { selector, body } of all) {
    if (!surfaces.some((s) => selector.includes(s))) continue;
    if (/backdrop-filter/.test(body)) assert.match(body, /backdrop-filter: none/, selector);
    if (/background-color/.test(body) && !/Canvas/.test(body)) {
      // only the fact plate gets a backing, and it is solid
      assert.match(selector, /manager-facts/);
      assert.match(body, /background-color: rgb\(8 15 27\)/);
    }
    assert.doesNotMatch(body, /(^|[;\s])background\s*:/, selector);
  }
});

test("the glass quick-search field outlines input focus independently of its fixed rim and clear button", () => {
  const quick = rules(read("src/styles-quick-search.css").replace(/\/\*[\s\S]*?\*\//g, ""));
  const ring = quick.find(
    ({ selector }) =>
      selector ===
      'html[data-button-style="liquid"] dialog.quick-search .quick-search-field:has(> input[type="search"]:focus-visible)',
  );
  assert.ok(ring, "the regular and recovery inputs share the same field indicator");
  assert.deepEqual(ring.at, ["@media (forced-colors: none)"]);
  assert.match(ring.body, /outline: 2px solid var\(--qs-focus\);/);
  assert.match(ring.body, /outline-offset: 2px;/);
});

test("only the bars go translucent, on a mouse or trackpad, never on the compact chrome", () => {
  const bars = block("bars");
  assert.deepEqual(bars, [
    ".topbar",
    ".manager-topbar",
    ".gallery-topbar",
    ".search-topbar",
    ".library-topbar",
    ".command-deck-header",
    ".side-panel-head",
  ]);
  for (const { selector, body, at } of all) {
    if (!/backdrop-filter:\s*(?!none)/.test(body) || /toast/.test(selector)) continue;
    assert.ok(
      at.includes("@media (hover: hover) and (pointer: fine)"),
      `backdrop sampling outside the fine-pointer budget: ${selector}`,
    );
    assert.match(selector, /:not\(\[data-ipad-menu="compact"\]\)/);
    assert.match(selector, /:not\(\[data-phone-landscape-menu="true"\]\)/);
    assert.match(selector, /:not\(\[data-lg-touch\]\)/);
    assert.match(body, /brightness\(var\(--lgs-dim\)\)/, "the blur under words is darkened");
  }
  const translucent = all.find((r) => /--lgs-bar-a\)/.test(r.body));
  assert.ok(translucent && translucent.at.includes("@media (hover: hover) and (pointer: fine)"));
});

test("the lens bends the bars' ends only in Chromium and never in economy", () => {
  const lensed = all.filter((r) => /url\(#/.test(r.body));
  assert.ok(lensed.length >= 1);
  for (const { selector, body } of lensed) {
    assert.match(body, /url\(#dw-liquid-lens-bar\)/);
    assert.match(selector, /\[data-liquid-lens\]/);
    assert.match(selector, /:not\(\[data-world-effects="economy"\]\)/);
    assert.doesNotMatch(selector, /dialog|panel|facts|toast/);
  }
  assert.match(defs, /<Lens id="dw-liquid-lens-bar" map=\{LENS_MAP_BAR\}/);
  assert.match(lib, /export const LENS_MAP_BAR = displacementMap\(/);
});

test("economy drops the chromatic rim, the bezel and the halo", () => {
  const economy = all.filter(
    (r) => r.selector.includes('[data-world-effects="economy"]') && !r.at.length,
  );
  const tokens = economy.find((r) => /--lgs-frame/.test(r.body));
  assert.ok(tokens);
  assert.doesNotMatch(tokens.body, /255 92 168|72 206 255/);
  assert.doesNotMatch(tokens.body, /0 0 0 6px/);
  const plate = economy.find((r) => r.selector.includes("manager-facts"));
  assert.ok(plate);
  assert.doesNotMatch(plate.body, /255 92 168|72 206 255/);
});

test("reduced transparency is near-solid; old engines too", () => {
  const reduced = all.find((r) => r.at.includes("@media (prefers-reduced-transparency: reduce)"));
  assert.match(reduced.body, /--lgs-bar-a: 0\.9[5-9]/);
  assert.match(reduced.body, /--lgs-blur: 0px/);
  assert.match(reduced.body, /--lgs-dim: 1/);
  const old = all.find((r) => r.at.some((a) => a.startsWith("@supports not")));
  assert.match(old.body, /--lgs-bar-a: 0\.9[5-9]/);
});

// Declarations of equal importance. The fallback must win on the element
// itself even while a more specific visual state (hold, economy) matches.
function assertWins(sheet, fallback, ordinary) {
  assert.ok(fallback && ordinary, "both paint rules exist");
  const weight = specificity(fallback.selector);
  const other = specificity(ordinary.selector);
  const delta = weight.map((n, i) => n - other[i]).find((n) => n !== 0);
  assert.ok((delta ?? sheet.indexOf(fallback) - sheet.indexOf(ordinary)) > 0,
    `${fallback.selector} must override ${ordinary.selector}`);
}

test("the held rail and economy bar respect the accessibility overrides", () => {
  const rail = controls.filter((r) => r.selector.includes(".liquid-selection-surface"));
  const held = rail.find((r) => r.body.includes("rgb(255 255 255 / 0.03) !important"));
  assert.match(held.selector, /\[data-liquid-held="true"\]/);
  assertWins(rail, rail.find((r) => r.body.includes("rgb(24 44 60 / 0.95) !important")), held);
  assertWins(rail, rail.find((r) => r.body.includes("background: Highlight !important")), held);
  assertWins(all, all.find((r) => r.body.includes("--lgs-blur: 0px")),
    all.find((r) => r.body.includes("--lgs-blur: 12px")));
});

test("fine pointers keep their blur on engines without the preference queries", () => {
  const fine = ["@media (hover: hover) and (pointer: fine)"];
  const pill = controls.find((r) => r.body.includes("backdrop-filter: blur(4px)"));
  assert.deepEqual(pill.at, fine);
  const segments = controls.filter((r) => r.selector.includes('[data-lg-seg="before"]') && r.body.includes("backdrop-filter: none"));
  for (const query of ["prefers-reduced-transparency: reduce", "forced-colors: active"])
    assertWins(controls, segments.find((r) => r.at.includes(`@media (${query})`)), pill);
  const bars = all.filter((r) => r.body.includes("blur(var(--lgs-blur))"));
  const system = all.find((r) => r.at.includes("@media (forced-colors: active)") && r.body.includes("Canvas !important"));
  assert.equal(bars.length, 2);
  for (const bar of bars) {
    assert.deepEqual(bar.at, fine);
    assertWins(all, system, bar);
  }
  assertWins(all, bars.find((r) => r.selector.includes("[data-liquid-lens]")),
    bars.find((r) => !r.selector.includes("[data-liquid-lens]")));
});

test("forced colours exclude the capsule and round optics and clear economy shadows", () => {
  const lenses = buttons.filter((r) => r.body.includes("backdrop-filter: var(--lg-lens-stage"));
  assert.equal(lenses.length, 2);
  for (const rule of lenses)
    assert.ok(rule.at.includes("@media not (forced-colors: active)"), rule.selector);
  const shadows = buttons.filter((r) => r.selector.includes(".quick-search-close") && r.body.includes("box-shadow:"));
  const forced = shadows.find((r) => r.at.includes("@media (forced-colors: active)"));
  assert.match(forced.body, /box-shadow: none !important/);
  assertWins(shadows, forced, shadows.find((r) => r.selector.includes('[data-world-effects="economy"]')));
});

test("forced colours: system colours on every glassed surface, nothing painted", () => {
  const forced = all.filter((r) => r.at.includes("@media (forced-colors: active)"));
  const surfaces = forced.find((r) => /Canvas !important/.test(r.body));
  assert.ok(surfaces);
  for (const name of [...block("bars"), ...block("frames"), ...block("panels"), ...block("wells")])
    assert.ok(surfaces.selector.includes(name), name);
  for (const name of [".manager-facts", ".toast"])
    assert.ok(surfaces.selector.includes(name));
  assert.match(surfaces.body, /box-shadow: none !important/);
  assert.match(surfaces.body, /backdrop-filter: none !important/);
  const zeus = forced.find((r) => r.selector.includes(".zeus-button"));
  assert.match(zeus.body, /box-shadow: none !important/);
  // The compact launcher's glass waits for a non-forced screen.
  const compact = all.find(
    (r) => r.body.includes("lgs:compact") || /data-phone-landscape-trigger/.test(r.selector),
  );
  assert.ok(compact.at.includes("@media not (forced-colors: active)"));
});

test("reduced motion: there is no motion to reduce (no swell, no spring)", () => {
  assert.doesNotMatch(clean, /--lg-spring|linear\(|cubic-bezier|@keyframes/);
});

test("the root links the surfaces sheet after the buttons' and the controls' sheets", () => {
  // Owner (2026-11-20): the glass's sheets load only while the option is on;
  // the head script keeps this order (the surfaces last).
  assert.match(
    root,
    /liquidGlassSheetsScript\(\s*\[liquidGlassCss, liquidGlassControlsCss, liquidGlassSurfacesCss\],/,
  );
});
