import assert from "node:assert/strict";
import test from "node:test";
import { LEFT_PLACES_KEY, watchReturnedPages } from "../src/lib/route-return-position.ts";

/* 2026-12-17. Back to a page this document had not loaded (reload another page,
   then Back) lost the reader's place: an episode opened at its top, and /world
   at its footer. These are the two shapes measured on the site. */

function tab(storage = new Map()) {
  const routes = new Map();
  const listeners = new Map();
  const scrolls = [];
  const observers = new Set();
  const root = { scrollHeight: 900 };
  let input;
  const window = {
    innerWidth: 1440,
    innerHeight: 900,
    scrollX: 0,
    scrollY: 0,
    history: { state: { __TSR_key: "a" } },
    sessionStorage: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
    },
    addEventListener: (type, fn) => listeners.set(type, fn),
    removeEventListener: (type, fn) => {
      if (listeners.get(type) === fn) listeners.delete(type);
    },
    scrollTo({ top, left, behavior }) {
      scrolls.push({ top, left, behavior });
      window.scrollY = Math.max(0, Math.min(top, root.scrollHeight - window.innerHeight));
    },
  };
  globalThis.window = window;
  globalThis.document = { documentElement: root, body: {} };
  globalThis.ResizeObserver = class {
    constructor(callback) {
      this.callback = callback;
    }
    observe() {
      observers.add(this);
      // The browser reports the current size once.
      this.callback();
    }
    disconnect() {
      observers.delete(this);
    }
  };
  let skip = false;
  const entry = (key) => ({ state: { __TSR_key: key } });
  const emit = (event, change) => routes.get(event)?.(change);
  const stop = watchReturnedPages(
    {
      subscribe(event, listener) {
        routes.set(event, listener);
        return () => routes.delete(event);
      },
    },
    {
      watchInput(onInput) {
        input = onInput;
        return () => {
          if (input === onInput) input = undefined;
        };
      },
      skip: () => skip,
    },
  );
  return {
    window,
    root,
    scrolls,
    observers,
    listeners,
    routes,
    stop,
    read(height, y) {
      root.scrollHeight = height;
      window.scrollY = y;
    },
    /** The router restores `restored` (clamped) on a page `height` tall. */
    go(from, to, { height, restored = 0 }) {
      emit("onBeforeLoad", { fromLocation: entry(from), toLocation: entry(to) });
      window.history.state = { __TSR_key: to };
      root.scrollHeight = height;
      window.scrollY = Math.max(0, Math.min(restored, height - window.innerHeight));
      emit("onRendered", { fromLocation: entry(from), toLocation: entry(to) });
    },
    /** Late parts mount; `anchored` is where the browser's scroll anchoring leaves the page. */
    grow(height, anchored = window.scrollY) {
      root.scrollHeight = height;
      window.scrollY = anchored;
      observers.forEach((observer) => observer.callback());
    },
    input: () => input?.(),
    listening: () => input !== undefined,
    skip: (value) => (skip = value),
    pagehide: () => listeners.get("pagehide")?.(),
  };
}

/** Read `a` to y, open `b`, reload there, and go Back in the new document. */
function reloadThenBack({ height, y, cold, width }) {
  const storage = new Map();
  const before = tab(storage);
  before.read(height, y);
  before.go("a", "b", { height: 11_000 });
  before.pagehide();
  before.stop();
  const ui = tab(storage);
  ui.window.history.state = { __TSR_key: "b" };
  if (width) ui.window.innerWidth = width;
  ui.go("b", "a", { height: cold, restored: y });
  return ui;
}

test("an empty page gets the reader's place as soon as it can hold it", () => {
  const ui = reloadThenBack({ height: 4181, y: 2500, cold: 900 });
  assert.equal(ui.window.scrollY, 0);
  ui.grow(1400);
  assert.equal(ui.scrolls.length, 0, "still too short");
  ui.grow(4119);
  assert.deepEqual(ui.scrolls, [{ top: 2500, left: 0, behavior: "instant" }]);
  ui.grow(4181);
  assert.equal(ui.scrolls.length, 1, "already there");
  assert.equal(ui.observers.size, 0);
  assert.equal(ui.listening(), false);
});

test("a place that fits the short page is kept while chapters mount above its footer", () => {
  const ui = reloadThenBack({ height: 42_109, y: 11_000, cold: 13_738 });
  assert.equal(ui.window.scrollY, 11_000, "the router's own restore");
  // The browser follows the footer the reader was left on.
  ui.grow(36_684, 33_696);
  assert.equal(ui.window.scrollY, 11_000);
  ui.grow(42_081, 16_397);
  assert.equal(ui.window.scrollY, 11_000);
  // Its last line counts too: the words must not settle 28 px low.
  ui.grow(42_109, 11_028);
  assert.equal(ui.window.scrollY, 11_000);
  assert.equal(ui.observers.size, 0, "whole again: nothing is left watching");
  // Later growth belongs to the reader's page, not to the arrival.
  ui.grow(43_000, 11_891);
  assert.equal(ui.window.scrollY, 11_891);
});

test("a page that comes back whole, or a few lines short, is the router's alone", () => {
  for (const height of [42_109, 41_900]) {
    const ui = tab();
    ui.read(42_109, 30_000);
    ui.go("a", "b", { height: 11_000 });
    ui.go("b", "a", { height, restored: 30_000 });
    assert.equal(ui.observers.size, 0);
    ui.grow(43_000, 30_400);
    assert.deepEqual(ui.scrolls, []);
  }
});

test("the reader's own input ends the wait, and so does leaving", () => {
  for (const end of ["input", "leave"]) {
    const ui = reloadThenBack({ height: 42_109, y: 30_000, cold: 13_738 });
    assert.equal(ui.listening(), true);
    if (end === "input") ui.input();
    else ui.go("a", "c", { height: 900 });
    ui.grow(42_109);
    assert.deepEqual(ui.scrolls, [], end);
    assert.equal(ui.observers.size, 0, end);
    assert.equal(ui.listening(), false, end);
  }
});

test("a page left again before it was whole keeps the place the reader had read to", () => {
  const ui = reloadThenBack({ height: 42_109, y: 30_000, cold: 13_738 });
  // The router files the clamped 12838 for this entry as it is left.
  ui.go("a", "b", { height: 11_000 });
  ui.go("b", "a", { height: 42_109, restored: 12_838 });
  assert.equal(ui.window.scrollY, 30_000);
  assert.equal(ui.observers.size, 0);
});

test("an offset read on the short page is not carried to the long one", () => {
  // Left while the annex was still its headings: the chapter's own landing decides.
  const ui = reloadThenBack({ height: 13_738, y: 12_000, cold: 13_738 });
  ui.grow(42_109, 34_158);
  assert.deepEqual(ui.scrolls, []);
  assert.equal(ui.window.scrollY, 34_158);
});

test("a rotated page, the top, a new entry and a nearer landmark are left alone", () => {
  assert.equal(reloadThenBack({ height: 4181, y: 2500, cold: 900, width: 900 }).observers.size, 0);
  assert.equal(reloadThenBack({ height: 4181, y: 0, cold: 900 }).observers.size, 0);
  const ui = tab();
  ui.read(4181, 2500);
  ui.go("a", "new", { height: 900 });
  assert.equal(ui.observers.size, 0);
  ui.skip(true);
  ui.go("new", "a", { height: 900, restored: 2500 });
  assert.equal(ui.observers.size, 0);
});

test("damaged or blocked storage never stops the page", () => {
  for (const raw of ["{", "null", "[[1,2]]", '[["a",null,2,3,4]]', "7"]) {
    const ui = tab(new Map([[LEFT_PLACES_KEY, raw]]));
    ui.go("b", "a", { height: 900, restored: 10 });
    assert.equal(ui.observers.size, 0, raw);
  }
  const ui = tab();
  Object.defineProperty(ui.window, "sessionStorage", {
    get() {
      throw new Error("blocked");
    },
  });
  ui.read(4181, 2500);
  assert.doesNotThrow(() => ui.pagehide());
});

test("the saved places stay few, and the newest are the ones kept", () => {
  const storage = new Map();
  const ui = tab(storage);
  for (let i = 0; i < 80; i++) {
    ui.read(5000, 100 + i);
    ui.go(`k${i}`, `k${i + 1}`, { height: 900 });
  }
  ui.pagehide();
  const saved = JSON.parse(storage.get(LEFT_PLACES_KEY));
  assert.equal(saved.length, 64);
  assert.equal(saved.at(-1)[0], "k79");
  ui.stop();
  assert.equal(ui.listeners.size + ui.routes.size, 0);
});
