import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const control = read("src/components/world/slide-open-control.tsx");

test("the slide control has one label, one plus and a single interactive thumb", () => {
  for (const part of ["fill", "label", "arrows", "thumb"]) {
    assert.equal(control.split(`className="ios-slide-open-${part}"`).length - 1, 1, part);
  }
  assert.equal(control.match(/<UiVectorIcon kind="plus"/g)?.length, 1);
  assert.match(control, /ref=\{thumbRef\}\s+className="ios-slide-open-thumb"/);
  assert.match(control, /pointerEvents: "auto",\s+touchAction: "none"/);
  assert.match(control, /<\/span>\s*<\/button>/);
  assert.doesNotMatch(control, /ios-slide-open-lens|lg-lens-target|data-lens|--slide-(?:lens|track)-|setLens|LENS_/);
  assert.doesNotMatch(read("src/styles-world-addon.css"), /ios-slide-open-lens/);
});

test("dragging uses the measured thumb and does not re-read layout on each move", () => {
  assert.match(control, /const thumbRect = thumb\.getBoundingClientRect\(\);/);
  assert.match(control, /dragMetrics\.current = metrics;/);
  assert.match(control, /transform: "translate3d\(var\(--slide-offset, 0px\), 0, 0\)"/);
  const move = control.slice(control.indexOf("const moveToPointer"), control.indexOf("const complete ="));
  assert.match(move, /const metrics = dragMetrics\.current \?\? getMetrics\(\);/);
  assert.doesNotMatch(move, /getBoundingClientRect|clientWidth|getComputedStyle/);
});

test("keyboard activation retains the reduced-motion opening path", () => {
  assert.match(control, /if \(event\.detail === 0\) \{\s*complete\("keyboard"\)/);
  assert.match(control, /matchMedia\("\(prefers-reduced-motion: reduce\)"\)/);
  assert.match(control, /reducedMotion \? 0 : COMPLETE_ANIMATION_MS/);
});
