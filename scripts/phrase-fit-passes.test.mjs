// How often the phrase-fit pass looks at every unit (2026-11-29, im-perf). A
// full look is one offsetWidth and a few style reads per <dw-u> (2700 of them
// on Dream Chapter, about 300 ms at 4x CPU), so it runs when a unit's width can
// have changed, not each time a long page grows taller as it scrolls.
import assert from "node:assert/strict";
import test from "node:test";
import { measureOverflow, watchPhraseFit } from "../src/lib/phrase-fit.js";

/** A document just big enough for watchPhraseFit: it counts the full looks (the dw-u queries). */
function fakeDocument() {
  const timers = [];
  const frames = [];
  const listeners = new Map();
  const state = { full: 0, height: 1000, status: "loading", units: 3 };
  let resize = () => {};
  let mutations = () => {};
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
      constructor(fn) {
        mutations = fn;
      }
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
    frames,
    mutate: (...records) => mutations(records),
    resize: (width) => resize([{ contentRect: { width } }]),
    fire: (type, target) => listeners.get(type)?.({ type, target }),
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

test("a window resize that keeps the width (iOS toolbar collapsing while scrolling) is not a full look", () => {
  const page = fakeDocument();
  const stop = watchPhraseFit(page.doc);
  page.flush();
  const settled = page.state.full;
  // The toolbar collapses and returns four times: only the height changes.
  for (let i = 0; i < 4; i += 1) {
    page.win.innerHeight = 700 + i * 20;
    page.fire("resize");
    page.flush();
  }
  assert.equal(page.state.full, settled, "same width, no full look");
  // A new width is one (a split-screen window, a turned device).
  page.win.innerWidth = 320;
  page.fire("resize");
  page.flush();
  assert.ok(page.state.full > settled, "a new width looks at every unit again");
  stop();
});

test("a mixed DOM update fits a new name even when an ARIA change came first", () => {
  const page = fakeDocument();
  const stop = watchPhraseFit(page.doc);
  page.flush();
  const settled = page.state.full;
  const fitted = new Set();
  const name = {
    nodeType: 1,
    localName: "dw-u",
    isConnected: true,
    offsetWidth: 135,
    offsetHeight: 20,
    parentElement: { clientWidth: 80 },
    setAttribute: (attr) => fitted.add(attr),
    removeAttribute: (attr) => fitted.delete(attr),
  };
  const query = page.doc.querySelectorAll;
  page.doc.querySelectorAll = (selector) => {
    query(selector);
    return selector === "dw-u" || fitted.has("data-dw-fit") ? [name] : [];
  };
  page.mutate(
    { type: "attributes", attributeName: "aria-selected" },
    { type: "childList", addedNodes: [{ nodeType: 1, querySelector: () => name }] },
    { type: "childList", addedNodes: [name] },
  );
  page.flush();
  assert.ok(fitted.has("data-dw-fit"), "the newly inserted name must not run off the next panel");
  assert.equal(page.state.full, settled + 1, "a single batch of additions costs just one full pass");
  const after = page.state.full;
  page.mutate({ type: "attributes", attributeName: "aria-expanded" });
  page.flush();
  assert.equal(page.state.full, after, "state changes alone do not rescan every visible name");
  stop();
});

test("the late font-ready callback does not queue another frame after shutdown", async () => {
  const page = fakeDocument();
  const stop = watchPhraseFit(page.doc);
  page.flush();
  stop();
  await page.doc.fonts.ready;
  assert.equal(page.frames.length, 0);
  assert.equal(page.timers.length, 0);
});

test("reading a paragraph does not remeasure the whole document, controls within it still can", () => {
  const page = fakeDocument();
  const stop = watchPhraseFit(page.doc);
  page.flush();
  const prose = (...tags) => ({
    closest: (selector) => tags.some((name) => selector.split(/,\s*/).includes(name)) ? {} : null,
  });
  const atStart = page.state.full;
  for (const tag of ["p", "h2", "dd", "figcaption", "blockquote"]) {
    page.fire("click", prose(tag));
    page.flush();
    assert.equal(page.state.full, atStart, tag);
  }
  for (const tag of ["button", "a", "summary", "label", "input", "[onclick]", "[role]", '[tabindex]:not([tabindex="-1"])']) {
    const before = page.state.full;
    page.fire("click", prose("p", tag));
    page.flush();
    assert.equal(page.state.full, before + 1, tag);
  }
  for (const event of ["toggle", "change"]) {
    const before = page.state.full;
    page.fire(event, prose("p"));
    page.flush();
    assert.equal(page.state.full, before + 1, event);
  }
  stop();
});

test("fit shares each line's geometry only until the next pass, including vertical text", () => {
  for (const vertical of [false, true]) {
    const reads = { width: 0, height: 0, inner: 0 };
    let room = 100;
    const block = {
      get clientWidth() { reads.inner++; return room; },
      get clientHeight() { reads.inner++; return room; },
    };
    const units = [90, 120, 100, 150].map((length) => ({
      parentElement: block,
      get offsetWidth() { reads.width++; return vertical ? 16 : length; },
      get offsetHeight() { reads.height++; return vertical ? length : 16; },
    }));
    const style = () => ({ writingMode: vertical ? "vertical-rl" : "horizontal-tb" });
    assert.deepEqual(measureOverflow(units, style).fit, [units[1], units[3]]);
    assert.equal(reads.inner, 1);
    assert.equal(reads.width, units.length);
    assert.equal(reads.height, vertical ? units.length : 0);
    room = 125;
    assert.deepEqual(measureOverflow(units, style).fit, [units[3]]);
    assert.equal(reads.inner, 2, "the second measurement sees the new available space");
  }
});
