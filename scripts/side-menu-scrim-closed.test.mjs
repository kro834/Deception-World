// The side menu's scrim while the menu is closed (2026-11-29, im-perf). It is
// a full-screen box with a backdrop filter, always in the page: at opacity 0 it
// still held a render surface and its tile memory (/world on Android at 128
// and 256 MB checkerboarded about three times as many tiles with it). It is
// now hidden once its fade-out has run and visible at the moment the menu
// opens, so nothing seen changes.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const css = readFileSync(new URL("../src/styles-world/19.css", import.meta.url), "utf8");
const rule = (selector) => {
  const start = css.indexOf(`${selector} {`);
  assert.ok(start >= 0, `${selector} exists`);
  return css.slice(start, css.indexOf("}", start));
};

test("a closed scrim is hidden after its fade, an open one is visible at once", () => {
  const closed = rule(".side-panel-scrim");
  assert.match(closed, /backdrop-filter: blur\(9px\) saturate\(130%\)/);
  assert.match(closed, /opacity: 0;/);
  assert.match(closed, /visibility: hidden;/);
  assert.match(closed, /transition:\s*opacity 0\.34s ease,\s*visibility 0s linear 0\.34s;/);
  const open = rule('.side-panel-scrim[data-open="true"]');
  assert.match(open, /opacity: 1;/);
  assert.match(open, /visibility: visible;/);
  // Only the delay changes on open: the durations stay the base rule's, so the
  // reduced-motion rule (transition-duration) is not outranked.
  assert.match(open, /transition-delay: 0s;/);
  assert.doesNotMatch(open, /transition:/);
});
