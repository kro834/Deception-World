import assert from "node:assert/strict";
import test from "node:test";
import { mountRexonanceAnchorNavigation } from "../src/lib/rexonance-anchor-navigation.js";

function fixture(resizeSelector) {
  const listeners = new Map();
  const rootListeners = new Map();
  const frames = new Map();
  const scrolls = [];
  let next = 0;
  let reads = 0;
  const attributes = new Map([["href", "#stages"]]);
  const link = {
    getAttribute: (key) => attributes.get(key) ?? null,
    hasAttribute: (key) => attributes.has(key),
  };
  const target = {
    matches: (selector) => selector === ".late-font-heading",
    getBoundingClientRect: () => (reads++, { top: 500 }),
  };
  const root = {
    dataset: {},
    isConnected: true,
    contains: (node) => node === link || node === target,
    ownerDocument: { getElementById: (id) => (id === "stages" ? target : null) },
    addEventListener: (key, fn) => rootListeners.set(key, fn),
    removeEventListener: (key) => rootListeners.delete(key),
  };
  const environment = {
    location: { hash: "#stages" },
    scrollY: 1000,
    scrollX: 2,
    requestAnimationFrame(fn) {
      frames.set(++next, fn);
      return next;
    },
    cancelAnimationFrame: (id) => frames.delete(id),
    addEventListener(key, fn, options) {
      assert.equal(options.passive, true);
      listeners.set(key, fn);
    },
    removeEventListener: (key) => listeners.delete(key),
    getComputedStyle: () => ({ scrollMarginTop: "101px" }),
    scrollTo: (options) => scrolls.push(options),
  };
  const dispose = mountRexonanceAnchorNavigation(root, environment, resizeSelector);
  const click = (overrides = {}) => {
    const event = {
      button: 0,
      defaultPrevented: false,
      target: { closest: () => link },
      ...overrides,
    };
    rootListeners.get("click")(event);
    return event;
  };
  const tick = () => {
    const ready = [...frames.values()];
    frames.clear();
    ready.forEach((fn) => fn());
  };
  return {
    root,
    environment,
    attributes,
    listeners,
    rootListeners,
    frames,
    scrolls,
    reads: () => reads,
    click,
    tick,
    dispose,
  };
}

test("chapter click reads the current layout once, preserving native history and CSS motion", () => {
  const f = fixture();
  f.click();
  assert.equal(f.reads(), 0);
  f.environment.scrollY = 1200;
  f.tick();
  assert.deepEqual(f.scrolls, [{ top: 1599, left: 2, behavior: "auto" }]);
  assert.equal(f.environment.location.hash, "#stages");
  assert.equal(f.reads(), 1);
  assert.equal(f.listeners.has("scroll"), false);
  f.dispose();
});

test("modified, downloaded, new-window and malformed links retain native behavior", () => {
  const f = fixture();
  for (const overrides of [
    { button: 1 },
    { defaultPrevented: true },
    { metaKey: true },
    { ctrlKey: true },
    { altKey: true },
    { shiftKey: true },
  ])
    f.click(overrides);
  for (const [key, value] of [
    ["target", "_blank"],
    ["download", "file"],
    ["href", "#%"],
  ]) {
    f.attributes.set(key, value);
    f.click();
    f.attributes.delete(key);
  }
  assert.equal(f.frames.size, 0);
  f.dispose();
});

test("a later handler, navigation or detached page cancels the correction", () => {
  for (const cancel of [
    (f, event) => {
      event.defaultPrevented = true;
    },
    (f) => {
      f.environment.location.hash = "#system";
    },
    (f) => {
      f.root.isConnected = false;
    },
  ]) {
    const f = fixture();
    const event = f.click();
    cancel(f, event);
    f.tick();
    assert.deepEqual(f.scrolls, []);
    f.dispose();
  }
});

test("new user input and disposal cancel pending work and release every listener", () => {
  const f = fixture();
  for (const name of ["wheel", "pointerdown", "keydown", "blur", "pagehide"]) {
    f.click();
    f.listeners.get(name)();
    f.tick();
  }
  assert.deepEqual(f.scrolls, []);
  f.click();
  f.click();
  assert.equal(f.frames.size, 1);
  const late = [...f.frames.values()][0];
  f.dispose();
  late();
  assert.equal(f.frames.size, 0);
  assert.equal(f.listeners.size, 0);
  assert.equal(f.rootListeners.size, 0);
  assert.deepEqual(f.scrolls, []);
});

test("an absent page is a safe no-op", () => {
  mountRexonanceAnchorNavigation(null, {})();
});

test("a selected long-chapter heading follows font reflow until the reader moves on", () => {
  const f = fixture(".late-font-heading");
  let notify;
  let observed;
  f.environment.ResizeObserver = class {
    constructor(callback) { notify = callback; }
    observe(node) { observed = node; }
    disconnect() { observed = null; }
  };
  const shifts = [];
  f.environment.scrollBy = (options) => shifts.push(options);
  f.click();
  f.tick();
  assert.equal(observed, f.root);
  assert.equal(f.root.dataset.fragmentRealigning, "true");
  notify();
  assert.deepEqual(shifts, [{ top: 399, behavior: "instant" }]);
  f.listeners.get("wheel")();
  assert.equal(observed, null);
  assert.equal(f.listeners.has("hashchange"), false);
  assert.equal(f.root.dataset.fragmentRealigning, undefined);
  f.click();
  f.tick();
  f.environment.location.hash = "#system";
  f.listeners.get("hashchange")();
  assert.equal(observed, null);
  assert.equal(f.root.dataset.fragmentRealigning, undefined);
  f.click();
  f.environment.location.hash = "#stages";
  f.tick();
  f.dispose();
  assert.equal(f.root.dataset.fragmentRealigning, undefined);
});

function rexonanceFixture() {
  const f = fixture();
  let timer;
  f.root.classList = { contains: (name) => name === "rxs-rexonance-page" };
  f.attributes.set("href", "#p14");
  const section = f.root.ownerDocument.getElementById("stages");
  f.root.ownerDocument.getElementById = (id) => (id === "p14" ? section : null);
  f.environment.location.hash = "#performance";
  f.environment.setTimeout = (fn) => {
    timer = fn;
    return 1;
  };
  f.environment.clearTimeout = () => { timer = null; };
  return { ...f, section, finish: () => timer?.() };
}

test("Rexonance resolves a delayed native P14 hash even after the first frame", () => {
  const f = rexonanceFixture();
  f.click();
  f.tick();
  assert.deepEqual(f.scrolls, []);
  f.environment.location.hash = "#p14";
  f.finish();
  assert.deepEqual(f.scrolls, [{ top: 1399, left: 2, behavior: "instant" }]);
  f.dispose();
});

test("Rexonance corrects an interrupted jump once, yielding to input, Back or disposal", () => {
  for (const action of ["stalled", "aligned", "wheel", "touchmove", "keydown", "back", "dispose"]) {
    const f = rexonanceFixture();
    f.click();
    f.environment.location.hash = "#p14";
    f.tick();
    assert.equal(f.scrolls.length, 1);
    if (action === "aligned") f.section.getBoundingClientRect = () => ({ top: 101 });
    else if (action === "back") f.environment.location.hash = "#performance";
    else if (action === "dispose") f.dispose();
    else if (action !== "stalled") f.listeners.get(action)();
    f.finish();
    assert.equal(f.scrolls.length, action === "stalled" ? 2 : 1, action);
    if (action === "stalled") assert.equal(f.scrolls[1].behavior, "instant");
    f.dispose();
  }
});

test("P14 remains aligned after a late layout shift, but never follows a reader", () => {
  for (const action of ["reflow", "wheel", "touchmove", "back", "dispose"]) {
    const f = rexonanceFixture();
    f.click();
    f.environment.location.hash = "#p14";
    f.tick();
    f.section.getBoundingClientRect = () => ({ top: 101 });
    f.finish();
    f.section.getBoundingClientRect = () => ({ top: 5158 });
    if (action === "back") f.environment.location.hash = "#performance";
    else if (action === "dispose") f.dispose();
    else if (action !== "reflow") f.listeners.get(action)();
    f.finish();
    assert.equal(f.scrolls.length, action === "reflow" ? 2 : 1);
    if (action === "reflow") assert.equal(f.scrolls[1].top, 6057);
    f.dispose();
  }
});
