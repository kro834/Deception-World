import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import postcss from "postcss";

const read = (file) => readFileSync(new URL("../" + file, import.meta.url), "utf8");

test("forced colours clear the quick-search magnifier's focus glow", () => {
  const filters = [];
  postcss.parse(read("src/styles-quick-search.css")).walkDecls("filter", (decl) => {
    const rule = decl.parent;
    if (rule.selector === ".quick-search-field:focus-within svg")
      filters.push([rule.parent.params, decl.value]);
  });
  assert.match(filters[0][1], /drop-shadow/);
  assert.deepEqual(filters.at(-1), ["(forced-colors: active)", "none"]);
});

test("forced colours keep the full-search bar opaque and its magnifier legible", () => {
  const sheet = postcss.parse(read("src/styles-search.css"));
  for (const [target, expected] of [
    ["> header.search-topbar", { background: "Canvas" }],
    [".search-input-row > svg", { color: "CanvasText", filter: "none" }],
  ]) {
    for (const [prop, value] of Object.entries(expected)) {
      const paints = [];
      sheet.walkDecls(prop, (decl) => {
        const selector = decl.parent.selector.replace(/\s+/g, " ");
        if (selector.endsWith(target)) paints.push({ selector, media: decl.parent.parent, value: decl.value });
      });
      const ordinary = paints.findLast((paint) => paint.media === sheet);
      const forced = paints.at(-1);
      assert.equal(forced.selector, ordinary.selector);
      assert.equal(forced.media.name, "media");
      assert.equal(forced.media.params, "(forced-colors: active)");
      assert.equal(forced.media.parent.type, "root");
      assert.equal(forced.value, value);
    }
  }
});

test("the compact saga chapter menu keeps a solid surface and a visible focus outline", () => {
  const sheet = postcss.parse(read("src/styles-saga-reading.css"));
  const openMenu = '#top .rxs-local-nav[data-chapters-open="true"] #saga-reading-chapters';
  const backgrounds = [];
  const focusRules = [];
  sheet.walkRules((rule) => {
    if (rule.selector.endsWith("#saga-reading-chapters") && rule.selector.includes('[data-chapters-open="true"]')) {
      rule.walkDecls("background", (decl) => backgrounds.push([rule.selector, rule.parent.params, decl.value]));
      rule.walkDecls(/backdrop-filter/, (decl) => assert.equal(decl.value, "none"));
    }
    if (rule.selectors.includes("#top #saga-reading-chapters a:focus-visible")) focusRules.push(rule);
  });

  assert.ok(backgrounds.some(([selector, media, value]) =>
    selector === openMenu && media === "(max-width: 1099.98px)" && value === "#101824"));
  assert.ok(backgrounds.some(([selector, media, value]) =>
    selector === openMenu && media.includes("forced-colors: active") && value === "Canvas"));
  assert.ok(backgrounds.some(([, , value]) => value.endsWith("linear-gradient(180deg, #0e1624, #060a11)")));
  assert.ok(focusRules.some((rule) =>
    rule.nodes.some((decl) => decl.prop === "outline" && decl.value === "2px solid currentColor")));
});

// Safari does not know prefers-reduced-transparency. A query that needs its negation (or its
// no-preference value) is then never true: the saga pages' calm reading panels never arrived on any
// iPhone, iPad or Mac Safari. Each such query carries an alternative.
test("no look is held back from Safari by a preference it does not know", () => {
  const held = [];
  const src = new URL("../src/", import.meta.url);
  for (const file of readdirSync(src, { recursive: true })) {
    if (!file.endsWith(".css")) continue;
    postcss.parse(readFileSync(new URL(file, src), "utf8")).walkAtRules("media", ({ params }) => {
      const negated = /not\s*\(\s*prefers-reduced-transparency|prefers-reduced-transparency:\s*no-preference/;
      if (!negated.test(params)) return;
      const open = postcss.list
        .comma(params)
        .some((query) => !negated.test(query) && query.includes("(inverted-colors: none)"));
      held.push([file, open]);
    });
  }
  assert.deepEqual(held.sort(), [
    ["styles-far-from-edition.css", true],
    ["styles-saga-reading.css", true],
  ]);
});
