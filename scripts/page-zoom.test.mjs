import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { watchPageZoom } from "../src/lib/page-zoom.js";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

function page(scale = 1) {
  const names = new Set();
  let writes = 0;
  const visualViewport = Object.assign(new EventTarget(), { scale });
  const doc = {
    defaultView: { visualViewport },
    documentElement: {
      hasAttribute: (name) => names.has(name),
      toggleAttribute(name, on) {
        writes += 1;
        if (on) names.add(name);
        else names.delete(name);
      },
      removeAttribute: (name) => names.delete(name),
    },
  };
  return {
    doc,
    flagged: () => names.has("data-page-zoomed"),
    writes: () => writes,
    zoom(next) {
      visualViewport.scale = next;
      visualViewport.dispatchEvent(new Event("resize"));
    },
  };
}

test("the flag stands only while the page is enlarged", () => {
  const p = page();
  const dispose = watchPageZoom(p.doc);
  assert.equal(p.flagged(), false);
  p.zoom(1.005);
  assert.equal(p.writes(), 0, "a hair off 1 is the page's own size");
  p.zoom(1.6);
  p.zoom(2.4);
  assert.equal(p.flagged(), true);
  assert.equal(p.writes(), 1, "written on a change only");
  p.zoom(1);
  assert.equal(p.flagged(), false);
  p.zoom(2);
  dispose();
  assert.equal(p.flagged(), false);
  p.zoom(3);
  assert.equal(p.flagged(), false, "nothing listens after the disposer");
});

test("a page that arrives enlarged is flagged at once, and no viewport is no flag", () => {
  const p = page(2);
  watchPageZoom(p.doc);
  assert.equal(p.flagged(), true);
  assert.doesNotThrow(() => watchPageZoom({ defaultView: {} })());
});

test("sideways panning is allowed under the flag only", () => {
  const css = read("src/styles-frosted-controls.css");
  const rules = [...css.matchAll(/([^{}]*)\{\s*touch-action: pan-x pan-y pinch-zoom[^}]*\}/g)];
  assert.equal(rules.length, 2);
  for (const [, selector] of rules) {
    for (const part of selector.split(/,\s*(?=html)/))
      assert.match(part, /html\[data-page-zoomed\]/);
    assert.doesNotMatch(selector, /liquid-swipe-tabs|rider-tabs|zeus-button/);
  }
  assert.match(read("src/routes/__root.tsx"), /useEffect\(\(\) => watchPageZoom\(\), \[\]\);/);
});
