// The ZEUS button's look at the animations under its candidate spots
// (2026-11-29, im-perf). Blink lists the document's animations directly and
// only their targets are measured; every other engine keeps the walk over the
// page's elements (WebKit crashed sorting document.getAnimations()).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(new URL("../src/components/zeus-button.tsx", import.meta.url), "utf8");
const start = source.indexOf("function spotAnimations(");
const body = source.slice(start, source.indexOf("function readEntrance(", start));

test("Blink asks for the document's animations and measures their targets only", () => {
  assert.match(source, /const blinkAnimationList = \(\) =>/);
  // Chrome, Edge and Samsung Internet; never the iOS browsers (WebKit under their own names).
  assert.match(source, /\\bChrome\\\/\\d\+\/\.test\(navigator\.userAgent\)/);
  assert.match(source, /CriOS\|FxiOS\|EdgiOS\|OPiOS/);
  const blink = body.slice(body.indexOf("if (blinkAnimationList())"), body.indexOf("for (const element of body.querySelectorAll"));
  assert.match(blink, /for \(const animation of document\.getAnimations\(\)\)/);
  // An element's own list leaves pseudo-elements out; so does this one.
  assert.match(blink, /effect\.pseudoElement/);
  // The button's own animations and anything outside the body are not the page's words.
  assert.match(blink, /target === button \|\| button\.contains\(target\) \|\| !body\.contains\(target\)/);
  assert.match(blink, /meetsAny\(target\.getBoundingClientRect\(\), zones\)/);
  assert.doesNotMatch(blink, /querySelectorAll/);
});

test("other engines keep the walk over the elements under the spots", () => {
  assert.match(body, /for \(const element of body\.querySelectorAll\("\*"\)\) \{/);
  assert.match(body, /found\.push\(\.\.\.element\.getAnimations\(\)\)/);
});
