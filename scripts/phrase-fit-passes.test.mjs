// How often the phrase-fit pass looks at every unit (2026-11-29, im-perf). A
// full look is one offsetWidth and a few style reads per <dw-u> (2700 of them
// on Dream Chapter, about 300 ms at 4x CPU), so it runs when a unit's width can
// have changed, not each time a long page grows taller as it scrolls.
import assert from "node:assert/strict";
import test from "node:test";
import { watchPhraseFit } from "../src/lib/phrase-fit.js";

/** A document just big enough for watchPhraseFit: it counts the full looks (the dw-u queries). */
function fakeDocument() {
  const timers = [];
  const frames = [];
  const listeners = new Map();
  const state = { full: 0, height: 1000, status: "loading", units: 3 };
  let resize = () => {};
  const win = {
    innerWidth: 390,
    requestAnimationFrame: (fn) => frames.push(fn),
    cancelAnimationFrame() {},
    setTimeout: (fn, ms) => {
      timers.push({ fn, ms });
      return timers.length;
    },
    clearTimeout() {},
    getComputedStyle: () => ({}),
    MutationObserver: class {
      observe() {}
      disconnect() {}
    },
    ResizeObserver: class {
      constructor(fn) {
        resize = fn;
      }
      observe() {}
      disconnect() {}
    },
    addEventListener: (type, fn) => listeners.set(type, fn),
    removeEventListener() {},
  };
  const doc = {
    defaultView: win,
    body: {},
    documentElement: {
      get scrollHeight() {
        return state.height;
      },
    },
    fonts: {
      get status() {
        return state.status;
      },
      ready: Promise.resolve(),
      addEventListener() {},
      removeEventListener() {},
    },
    querySelectorAll: (selector) => {
      if (selector === "dw-u") state.full += 1;
      return [];
    },
    getElementsByTagName: () => ({ length: state.units }),
    addEventListener: (type, fn) => listeners.set(type, fn),
    removeEventListener() {},
  };
  const flush = () => {
    for (let guard = 0; guard < 20 && (timers.length || frames.length); guard += 1) {
      for (const { fn } of timers.splice(0)) fn();
      for (const fn of frames.splice(0)) fn();
    }
  };
  return {
    doc,
    state,
    flush,
    win,
    timers,
    resize: (width) => resize([{ contentRect: { width } }]),
    fire: (type) => listeners.get(type)?.(),
  };
}

test("the page growing taller does not look at every unit again; a new width does", () => {
  const page = fakeDocument();
  const stop = watchPhraseFit(page.doc);
  page.flush();
  const atStart = page.state.full;
  assert.ok(atStart >= 1, "the first pass looks at every unit");
  // The resize observer's first report is the page's own width: a full look, as before.
  page.resize(390);
  page.flush();
  const afterFirst = page.state.full;
  assert.ok(afterFirst > atStart);
  // Content-visibility sections coming into layout: only taller.
  page.state.height = 3000;
  page.resize(390);
  page.flush();
  page.state.height = 5200;
  page.resize(390);
  page.flush();
  assert.equal(page.state.full, afterFirst, "growth alone is not a full look");
  // A real width change is.
  page.resize(320);
  page.flush();
  assert.ok(page.state.full > afterFirst);
  stop();
});

test("the load look and the two settle looks are skipped when nothing the pass saw has changed", () => {
  const page = fakeDocument();
  const stop = watchPhraseFit(page.doc);
  page.flush();
  const settled = page.state.full;
  // The settle timers (700 and 2200 ms) and the load event, with the page as the pass left it.
  page.fire("load");
  page.flush();
  assert.equal(page.state.full, settled, "load with an unchanged page");
  // The fonts arrive, a unit is added, the page grows: each is a reason to look again.
  page.state.status = "loaded";
  page.fire("load");
  page.flush();
  assert.ok(page.state.full > settled, "fonts changed");
  const afterFonts = page.state.full;
  page.state.units += 1;
  page.fire("load");
  page.flush();
  assert.ok(page.state.full > afterFonts, "a unit was added");
  const afterUnit = page.state.full;
  page.state.height += 400;
  page.fire("load");
  page.flush();
  assert.ok(page.state.full > afterUnit, "the page changed height");
  stop();
});
