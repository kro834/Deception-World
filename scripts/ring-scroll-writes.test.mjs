import assert from "node:assert/strict";
import test from "node:test";
import { watchRingMotion } from "../src/lib/ring-motion.js";

class Events {
  listeners = new Map();

  addEventListener(type, handler) {
    const handlers = this.listeners.get(type) ?? new Set();
    handlers.add(handler);
    this.listeners.set(type, handlers);
  }

  removeEventListener(type, handler) {
    this.listeners.get(type)?.delete(handler);
  }

  emit(type) {
    for (const handler of this.listeners.get(type) ?? []) handler();
  }
}

class Element {
  isConnected = true;
  attributes = new Map();
  values = new Map();
  writes = [];
  style = {
    setProperty: (key, value) => {
      this.values.set(key, value);
      this.writes.push([key, value]);
    },
    removeProperty: (key) => {
      this.values.delete(key);
      this.writes.push([key, null]);
    },
    getPropertyValue: (key) => this.values.get(key) ?? "",
  };

  constructor(selectors = [], children = []) {
    this.selectors = selectors;
    this.children = children;
  }

  matches(query) {
    return query.split(", ").some((selector) => this.selectors.includes(selector));
  }

  querySelectorAll(query) {
    return this.children.filter((child) => child.isConnected && child.matches(query));
  }

  querySelector(query) {
    return this.querySelectorAll(query)[0] ?? null;
  }

  setAttribute(name, value) { this.attributes.set(name, value); }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  removeAttribute(name) { this.attributes.delete(name); }
  hasAttribute(name) { return this.attributes.has(name); }
  toggleAttribute(name, enabled) {
    if (enabled) this.setAttribute(name, "");
    else this.removeAttribute(name);
  }
}

function setup() {
  const near = new Element([".ring-bounce"]);
  const far = new Element([".ring-bounce"]);
  const progress = new Element(["[data-ring-scroll]"]);
  const root = new Element();
  const body = new Element([], [near, far, progress]);
  let clock = 100;
  let scrollTop = 0;
  let scrollReads = 0;
  let handle = 0;
  let mutate;
  const observers = [];
  const frames = new Map();
  const preference = Object.assign(new Events(), { matches: false });
  Object.defineProperties(root, {
    scrollTop: { get() { scrollReads += 1; return scrollTop; } },
    scrollHeight: { value: 1800 },
    clientHeight: { value: 800 },
  });
  const view = Object.assign(new Events(), {
    Element,
    HTMLElement: Element,
    IntersectionObserver: class {
      observed = new Set();
      constructor(callback, options) {
        this.callback = callback;
        this.options = options;
        observers.push(this);
      }
      observe(element) { this.observed.add(element); }
      unobserve(element) { this.observed.delete(element); }
      disconnect() { this.observed.clear(); }
    },
    MutationObserver: class {
      constructor(callback) { mutate = callback; }
      observe() {}
      disconnect() {}
    },
    performance: { now: () => clock },
    requestAnimationFrame(callback) {
      frames.set(++handle, callback);
      return handle;
    },
    cancelAnimationFrame(id) { frames.delete(id); },
    setTimeout() { return ++handle; },
    clearTimeout() {},
    matchMedia: () => preference,
  });
  const doc = Object.assign(new Events(), {
    defaultView: view,
    documentElement: root,
    body,
    readyState: "loading",
    visibilityState: "visible",
    querySelectorAll: (query) => body.querySelectorAll(query),
  });
  const dispose = watchRingMotion(doc);
  const bounceObserver = observers.find(({ options }) => options.rootMargin === "50% 0px");
  assert.deepEqual([...bounceObserver.observed], [near, far]);

  return {
    near,
    far,
    progress,
    root,
    preference,
    frames,
    doc,
    dispose,
    scrollReads: () => scrollReads,
    intersect(element, isIntersecting) {
      bounceObserver.callback([{ target: element, isIntersecting }]);
    },
    scroll(next) {
      scrollTop = next;
      clock += 16;
      view.emit("scroll");
    },
    step() {
      clock += 16;
      const scheduled = [...frames.values()];
      frames.clear();
      for (const callback of scheduled) callback(clock);
    },
    remove(element) {
      element.isConnected = false;
      mutate([{ type: "childList", target: body, addedNodes: [], removedNodes: [element] }]);
      assert.ok(!bounceObserver.observed.has(element));
    },
  };
}

test("a scroll reads one offset, writes progress immediately, and leaves offscreen ornaments idle", () => {
  const rings = setup();
  const before = rings.scrollReads();
  rings.scroll(120);
  assert.equal(rings.scrollReads() - before, 1);
  assert.equal(rings.progress.values.get("--ring-p"), "0.1200");
  assert.equal(rings.frames.size, 0);
  assert.deepEqual(rings.near.writes, []);
  assert.deepEqual(rings.far.writes, []);
  rings.dispose();
});

// 2026-12-17: the share had four decimals, so every frame of a scroll wrote it
// and repainted the header: 119 of 120 frames of World's annex had no other
// reason to paint.
test("the menu ring is written when its arc moves by a step it can show, not on every frame", () => {
  const rings = setup();
  const values = () => rings.progress.writes.filter(([key]) => key === "--ring-p").map(([, value]) => value);
  // The page scrolls 1000px: a step of the ring is 2px of it.
  for (let top = 100; top <= 110; top += 0.25) rings.scroll(top);
  assert.deepEqual(values(), ["0.0000", "0.1000", "0.1020", "0.1040", "0.1060", "0.1080", "0.1100"]);
  // It is never further from the reader than half a step, and full at the end.
  for (const top of [0, 1, 333, 500.9, 998, 999.5, 1000]) {
    rings.scroll(top);
    assert.ok(Math.abs(Number(rings.progress.values.get("--ring-p")) - top / 1000) <= 0.001 + 1e-9, String(top));
  }
  assert.equal(rings.progress.values.get("--ring-p"), "1.0000");
  rings.dispose();
});

test("a moving ring clears its offset on exit; a re-entering ring starts at rest", () => {
  const rings = setup();
  rings.intersect(rings.near, true);
  rings.scroll(300);
  assert.equal(rings.frames.size, 1);
  rings.step();
  assert.ok(parseFloat(rings.near.values.get("--ring-kick")) > 0);
  assert.deepEqual(rings.far.writes, []);
  rings.intersect(rings.near, false);
  assert.equal(rings.near.values.has("--ring-kick"), false);
  rings.step();
  assert.equal(rings.frames.size, 0);
  rings.intersect(rings.near, true);
  rings.scroll(300);
  assert.equal(rings.frames.size, 0);
  rings.scroll(340);
  rings.step();
  rings.remove(rings.near);
  assert.equal(rings.near.values.has("--ring-kick"), false);
  rings.dispose();
});

test("rubber-band overscroll and suppressed motion do not start an ornament spring", () => {
  const rings = setup();
  rings.intersect(rings.near, true);
  rings.scroll(-30);
  assert.equal(rings.frames.size, 0);
  rings.preference.matches = true;
  rings.scroll(120);
  assert.equal(rings.progress.values.get("--ring-p"), "0.1200");
  assert.equal(rings.frames.size, 0);
  rings.preference.matches = false;
  rings.root.setAttribute("data-world-effects", "economy");
  rings.scroll(1000);
  assert.equal(rings.frames.size, 0);
  rings.root.removeAttribute("data-world-effects");
  rings.scroll(1040);
  assert.equal(rings.frames.size, 0);
  assert.equal(rings.progress.values.get("--ring-p"), "1.0000");
  rings.scroll(900);
  rings.step();
  assert.ok(parseFloat(rings.near.values.get("--ring-kick")) < 0);
  rings.doc.visibilityState = "hidden";
  rings.doc.emit("visibilitychange");
  assert.equal(rings.root.hasAttribute("data-ring-hidden"), true);
  assert.equal(rings.near.values.has("--ring-kick"), false);
  rings.step();
  assert.equal(rings.frames.size, 0);
  assert.deepEqual(rings.far.writes, []);
  rings.dispose();
});

function setupCover() {
  const rings = setup();
  const { doc } = rings;
  const view = doc.defaultView;
  const images = [];
  const idle = new Map();
  view.navigator = { connection: {} };
  view.Image = class { constructor() { images.push(this); } };
  doc.querySelector = () => null;
  view.requestIdleCallback = (fn) => { idle.set(1, fn); return 1; };
  view.cancelIdleCallback = (id) => idle.delete(id);
  return { rings, doc, view, idle, images };
}

test("the route cover skips slow idle transfers but still responds to explicit intent", () => {
  for (const [type, intent] of [["slow-2g", "pointerdown"], ["2g", "focusin"]]) {
    const { rings, doc, view, idle, images } = setupCover();
    if (type === "2g") {
      // Exercise the timer fallback when requestIdleCallback is absent.
      view.setTimeout = view.requestIdleCallback;
      view.clearTimeout = view.cancelIdleCallback;
      delete view.requestIdleCallback;
      delete view.cancelIdleCallback;
    }
    const connection = view.navigator.connection;
    connection.effectiveType = "4g";
    rings.scroll(40);
    connection.effectiveType = type; // The link slowed down after scheduling.
    idle.get(1)();
    assert.equal(images.length, 0, type);
    doc.emit(intent);
    assert.deepEqual(images.map((i) => i.src), ["/ring-glass-20261123/cover.webp"]);
    rings.dispose();
  }
});

test("idle cover loading still honors ordinary connections and data saver", () => {
  for (const [connection, expected] of [
    [undefined, 1],
    [{ effectiveType: "4g" }, 1],
    [{ effectiveType: "4g", saveData: true }, 0],
  ]) {
    const { rings, view, idle, images } = setupCover();
    view.navigator.connection = connection;
    rings.scroll(40);
    idle.get(1)();
    assert.equal(images.length, expected);
    rings.dispose();
  }
});

test("the route cover waits for intent, overtakes idle work once and releases listeners", () => {
  const { rings, doc, view, idle, images } = setupCover();
  view.emit("load");
  assert.equal(idle.size, 0);
  assert.equal(images.length, 0);
  rings.scroll(40);
  assert.equal(idle.size, 1);
  doc.emit("pointerdown");
  assert.equal(idle.size, 0);
  doc.emit("focusin");
  assert.deepEqual(images.map((i) => [i.src, i.fetchPriority]), [["/ring-glass-20261123/cover.webp", "low"]]);
  rings.dispose();
  for (const name of ["pointerdown", "focusin"]) assert.equal(doc.listeners.get(name).size, 0);
});

// 2026-12-24: Safari gives what enters the page no box while a style sheet is on
// its way; the first measure after that lays all of it out. Inside the resize
// report that changed the heights being reported: "ResizeObserver loop completed
// with undelivered notifications" on /dream-chapter.
test("the threads' layout is not measured inside a resize report while a style sheet is awaited", () => {
  let measured = 0;
  let clientReads = 0;
  let report;
  let handle = 0;
  const timers = new Map();
  const sheets = [{ sheet: {} }, { sheet: null }];
  const root = new Element();
  const body = new Element();
  Object.defineProperties(root, {
    scrollTop: { get: () => 0 },
    scrollHeight: { value: 1800 },
    clientHeight: { value: 800 },
    clientWidth: { get() { clientReads += 1; return 390; } },
  });
  const view = Object.assign(new Events(), {
    Element,
    HTMLElement: Element,
    Event: class {},
    IntersectionObserver: class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
    MutationObserver: class {
      observe() {}
      disconnect() {}
    },
    ResizeObserver: class {
      constructor(callback) { report = callback; }
      observe() {}
      disconnect() {}
    },
    performance: { now: () => 0 },
    requestAnimationFrame: () => ++handle,
    cancelAnimationFrame() {},
    setTimeout(callback, wait) {
      timers.set(++handle, { callback, wait });
      return handle;
    },
    clearTimeout(id) { timers.delete(id); },
    matchMedia: () => Object.assign(new Events(), { matches: false }),
  });
  // The first thing the pass asks for is the fold.
  Object.defineProperty(view, "innerHeight", { get() { measured += 1; return 844; } });
  const doc = Object.assign(new Events(), {
    defaultView: view,
    documentElement: root,
    body,
    readyState: "loading",
    visibilityState: "visible",
    querySelectorAll: (query) => (query === 'link[rel="stylesheet"]' ? sheets : []),
  });
  const dispose = watchRingMotion(doc);
  const late = () => [...timers].filter(([, timer]) => timer.wait === 0);
  measured = 0;
  clientReads = 0;

  report([]);
  report([]);
  assert.equal(measured + clientReads, 0, "nothing is measured inside the report");
  assert.equal(late().length, 1, "one pass waits for the frame to be over");
  const [[id, timer]] = late();
  timers.delete(id);
  timer.callback();
  assert.equal(measured, 1);

  // No sheet awaited: at once, before the gate looks at the parts.
  sheets[1].sheet = {};
  report([]);
  assert.equal(measured, 2);
  assert.equal(late().length, 0);

  // A pass that still waits leaves with the page.
  sheets[1].sheet = null;
  report([]);
  assert.equal(late().length, 1);
  dispose();
  assert.equal(late().length, 0);
});
