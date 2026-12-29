import assert from "node:assert/strict";
import test from "node:test";
import {
  holdsReturnedFoot,
  LEFT_PLACES_KEY,
  reloadedPlace,
  watchReturnedPages,
} from "../src/lib/route-return-position.ts";

/* 2026-12-17. Back lost the reader's place wherever the page was not whole yet:
   on a page this document had not loaded (reload another page, then Back) and at
   the foot of any page, whose comments mount after it. The shapes below are the
   ones measured on the site; the numbers are theirs. */

const COMMENTS = 334; // on a phone: 218 as the section mounts, 116 once its thread is on screen

let closeTab;
function tab(storage = new Map(), { width = 1440, height: screen = 900, key = "a", reloaded, alreadyRead } = {}) {
  closeTab?.(); // one document at a time
  const routes = new Map();
  const listeners = new Map();
  const timers = new Map();
  const frames = new Map();
  const scrolls = [];
  const observers = new Set();
  // The page is main (its own content) and what stands below it.
  const page = { main: 900, below: 0, lifted: 0 };
  const main = {
    offsetTop: 0,
    offsetParent: null,
    get offsetHeight() {
      return page.main;
    },
    // An entrance still moves the box on screen; the layout is already final.
    getClientRects: () => (page.main ? [{ top: page.lifted }] : []),
  };
  const replaced = { ...main, offsetHeight: 50_000, getClientRects: () => [] };
  const body = {
    get offsetHeight() {
      return page.main + page.below;
    },
  };
  const root = {
    style: { minHeight: "", overflowAnchor: "" },
    get scrollHeight() {
      return Math.max(window.innerHeight, body.offsetHeight, parseFloat(root.style.minHeight) || 0);
    },
  };
  let input;
  const reach = () => Math.max(0, root.scrollHeight - window.innerHeight);
  const window = {
    innerWidth: width,
    innerHeight: screen,
    scrollX: 0,
    scrollY: 0,
    history: { state: { __TSR_key: key } },
    location: { hash: "" },
    sessionStorage: {
      getItem: (name) => storage.get(name) ?? null,
      setItem: (name, value) => storage.set(name, value),
    },
    setTimeout: (callback) => timers.set(callback, callback) && callback,
    clearTimeout: (id) => timers.delete(id),
    requestAnimationFrame: (callback) => frames.set(callback, callback) && callback,
    cancelAnimationFrame: (id) => frames.delete(id),
    addEventListener: (type, fn) => listeners.set(type, fn),
    removeEventListener: (type, fn) => {
      if (listeners.get(type) === fn) listeners.delete(type);
    },
    scrollTo({ top, left, behavior }) {
      scrolls.push({ top, left, behavior });
      window.scrollY = Math.max(0, Math.min(top, reach()));
    },
  };
  globalThis.window = window;
  globalThis.document = {
    documentElement: root,
    body,
    querySelectorAll: (selector) => {
      assert.equal(selector, "main");
      return [replaced, main];
    },
  };
  globalThis.ResizeObserver = class {
    constructor(callback) {
      this.callback = callback;
    }
    targets = new Set();
    observe(target) {
      this.targets.add(target);
      observers.add(this);
    }
    disconnect() {
      observers.delete(this);
    }
  };
  let skip = false;
  const entry = (name) => ({ state: { __TSR_key: name } });
  const emit = (event, change) => routes.get(event)?.(change);
  const start = () =>
    watchReturnedPages(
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
        reloaded,
        alreadyRead,
      },
    );
  const clamp = () => (window.scrollY = Math.min(window.scrollY, reach()));
  const ui = {
    window,
    root,
    page,
    scrolls,
    observers,
    listeners,
    routes,
    timers,
    start,
    stop: undefined,
    frame() {
      const now = [...frames.values()];
      frames.clear();
      now.forEach((callback) => callback());
    },
    /** How far the page is held beyond what stands on it. */
    room: () => Math.max(0, (parseFloat(root.style.minHeight) || 0) - body.offsetHeight),
    read(contents, y, below = 0) {
      Object.assign(page, { main: contents, below });
      window.scrollY = y;
    },
    /** The router puts `restored` back on a page that stands `contents` tall. */
    go(from, to, { contents, below = 0, restored = 0, samePage = false, beforeLayout }) {
      const change = { fromLocation: entry(from), toLocation: entry(to) };
      change.fromLocation.pathname = samePage ? "/page" : `/${from}`;
      change.toLocation.pathname = samePage ? "/page" : `/${to}`;
      emit("onBeforeLoad", change);
      if (samePage) assert.equal(root.style.overflowAnchor, "", "a page that stays keeps its scroll anchoring");
      window.history.state = { __TSR_key: to };
      Object.assign(page, { main: contents, below });
      window.scrollY = Math.max(0, Math.min(restored, reach()));
      emit("onRendered", change);
      clamp();
      // ResizeObserver delivers the first layout even if neither box changed.
      beforeLayout?.();
      observers.forEach((observer) => observer.callback());
      clamp();
    },
    /** The router renders the entry it is already on. */
    rendered: (name) =>
      emit("onRendered", { fromLocation: entry(name), toLocation: entry(name) }),
    /** Late parts mount; `anchored` is where the browser's scroll anchoring leaves the page. */
    grow({ contents = page.main, below = page.below }, anchored = window.scrollY) {
      const resized = new Set();
      if (contents !== page.main) resized.add(main);
      if (contents + below !== page.main + page.below) resized.add(body);
      Object.assign(page, { main: contents, below });
      // Layout comes before the observer: the browser has cut the offset by then.
      window.scrollY = Math.min(anchored, reach());
      observers.forEach((observer) => {
        if ([...resized].some((node) => observer.targets.has(node))) observer.callback();
      });
      clamp();
    },
    input: () => input?.(),
    listening: () => input !== undefined,
    skip: (value) => (skip = value),
    expire: () => [...timers.keys()].forEach((callback) => callback()),
    pagehide: (persisted = false) => listeners.get("pagehide")?.({ persisted }),
    pageshow: () => listeners.get("pageshow")?.({ persisted: true }),
    settled: () =>
      observers.size === 0 &&
      input === undefined &&
      !timers.size &&
      root.style.minHeight === "" &&
      !holdsReturnedFoot(),
  };
  ui.stop = start();
  closeTab = () => ui.stop();
  return ui;
}

/** Read `a` to y, open `b`, reload there, and go Back in the new document. */
function reloadThenBack({ contents, y, cold, width }) {
  const storage = new Map();
  const before = tab(storage);
  before.read(contents, y);
  before.go("a", "b", { contents: 11_000 });
  before.pagehide();
  before.stop();
  const ui = tab(storage, { key: "b" });
  if (width) ui.window.innerWidth = width;
  ui.go("b", "a", { contents: cold, restored: y });
  return ui;
}

test("an empty page follows its growth down to the reader's place, and no further", () => {
  const ui = reloadThenBack({ contents: 4181, y: 2500, cold: 0 });
  assert.equal(ui.window.scrollY, 0);
  ui.grow({ contents: 1400 });
  assert.equal(ui.window.scrollY, 500, "still too short: its end");
  ui.grow({ contents: 4119 });
  assert.equal(ui.window.scrollY, 2500);
  assert.deepEqual(ui.scrolls.at(-1), { top: 2500, left: 0, behavior: "instant" });
  const { length } = ui.scrolls;
  ui.grow({ contents: 4181 });
  assert.equal(ui.scrolls.length, length, "already there");
  assert.ok(ui.settled());
});

// 2026-12-22: on a phone six times slower the World was still an empty screen when
// the router put 11,000 back. Its chapters are asked for as a reader comes near them,
// so left at its top it stood 11,516 px tall for good, 172 px too short for the place.
test("a World rendered onto an empty screen is taken near the chapters it waits for", () => {
  const ui = tab(new Map(), { width: 390, height: 844 });
  ui.read(42_109, 11_000);
  ui.go("a", "b", { contents: 9_000 });
  ui.go("b", "a", { contents: 0, restored: 11_000 });
  assert.equal(ui.window.scrollY, 0);
  ui.grow({ contents: 11_516 });
  assert.equal(ui.window.scrollY, 10_672, "its foot, where the chapters are near");
  ui.grow({ contents: 42_109 }, 41_265);
  assert.equal(ui.window.scrollY, 11_000);
  assert.ok(ui.settled());
});

test("a page that stands taller until its fonts are in does not carry the reader as it shrinks", () => {
  const ui = reloadThenBack({ contents: 3790, y: 2500, cold: 0 });
  ui.grow({ contents: 3798 });
  assert.equal(ui.window.scrollY, 2500);
  ui.grow({ contents: 3790 }, 2492); // the browser's scroll anchoring
  assert.equal(ui.window.scrollY, 2500);
  assert.ok(ui.settled());
});

test("a place that fits the short page is kept while chapters mount above its footer", () => {
  const ui = reloadThenBack({ contents: 42_109, y: 11_000, cold: 13_738 });
  assert.equal(ui.window.scrollY, 11_000, "the router's own restore");
  // The browser follows the footer the reader was left on.
  ui.grow({ contents: 36_684 }, 33_696);
  assert.equal(ui.window.scrollY, 11_000);
  ui.grow({ contents: 42_081 }, 16_397);
  assert.equal(ui.window.scrollY, 11_000);
  // Its last line counts too: the words must not settle 28 px low.
  ui.grow({ contents: 42_109 }, 11_028);
  assert.equal(ui.window.scrollY, 11_000);
  assert.ok(ui.settled(), "whole again: nothing is left watching");
  // Later growth belongs to the reader's page, not to the arrival.
  ui.grow({ contents: 43_000 }, 11_891);
  assert.equal(ui.window.scrollY, 11_891);
});

test("a cold World return ends when its last line and the comments resize in opposite directions", () => {
  const ui = reloadThenBack({ contents: 42_646, y: 30_023, cold: 12_968 });
  ui.grow({ contents: 42_619, below: 393 });
  // The body stays 43,012 px tall. Only main reaches its saved height.
  ui.grow({ contents: 42_646, below: 366 });
  assert.ok(ui.settled(), "stop following the page before any further layout");
  ui.frame();
  ui.frame();
  assert.equal(ui.root.style.overflowAnchor, "");
  ui.grow({ contents: 42_673 }, 30_050);
  assert.equal(ui.window.scrollY, 30_050, "later anchoring belongs to the reader");
});

test("a reader who was not at the foot of a whole page is the router's alone", () => {
  for (const contents of [42_109, 41_900]) {
    const ui = tab();
    ui.read(42_109, 30_000, COMMENTS);
    ui.go("a", "b", { contents: 11_000 });
    ui.go("b", "a", { contents, restored: 30_000 });
    assert.ok(ui.settled());
    ui.grow({ contents: 43_000 }, 30_400);
    assert.deepEqual(ui.scrolls, []);
  }
});

// The router files an offset only for a page that scrolled after its own first render.
test("a page scrolled only while the app was loading is not given back at its top", () => {
  const ui = tab();
  ui.read(42_109, 2400, COMMENTS);
  ui.go("a", "b", { contents: 11_000 });
  ui.go("b", "a", { contents: 42_109, restored: 0 });
  assert.equal(ui.window.scrollY, 2400);
  assert.equal(ui.scrolls.length, 1);
  assert.ok(ui.settled(), "once, and nothing is left watching");
});

test("manual reading before hydration beats the saved offset only for this visit", () => {
  const storage = new Map();
  const before = tab(storage);
  before.read(42_109, 3200);
  before.pagehide();
  const ui = tab(storage, { reloaded: true, alreadyRead: true });
  ui.read(42_109, 2540);
  ui.rendered("a");
  ui.grow({ contents: 42_110 });
  assert.equal(ui.window.scrollY, 2540);
  assert.equal(ui.scrolls.length, 0);
  assert.ok(ui.settled());
  ui.go("a", "b", { contents: 900 });
  ui.go("b", "a", { contents: 42_110, restored: 3200 });
  assert.equal(ui.window.scrollY, 2540);
  assert.ok(ui.settled());
});

test("a reload finds the same place, also when the router's first render goes to the top", () => {
  const storage = new Map();
  const before = tab(storage);
  assert.equal(reloadedPlace(), undefined, "a first visit has none");
  before.read(42_109, 2400, COMMENTS);
  before.pagehide();
  const ui = tab(storage, { reloaded: true });
  assert.deepEqual(reloadedPlace(), { scrollX: 0, scrollY: 2400 });
  ui.page.main = 42_109;
  ui.rendered("a"); // its first render answers the same entry it started on
  assert.equal(ui.window.scrollY, 2400);
  // Only that one: a later render of the same entry is the reader's page.
  ui.window.scrollY = 9000;
  ui.rendered("a");
  assert.equal(ui.window.scrollY, 9000);
});

for (const reason of ["reader input", "pagehide"]) {
  test(`the first render cannot restart a pending reload cancelled by ${reason}`, () => {
    const storage = new Map();
    const before = tab(storage);
    before.read(42_109, 30_000);
    before.pagehide();
    const ui = tab(storage, { reloaded: true });
    ui.grow({ contents: 13_738 });
    assert.equal(ui.window.scrollY, 12_838);
    if (reason === "reader input") ui.input();
    else {
      ui.pagehide(true);
      ui.pageshow();
    }
    ui.window.scrollY = 10_000;
    ui.rendered("a");
    ui.grow({ contents: 42_109 });
    assert.equal(ui.window.scrollY, 10_000);
    assert.ok(ui.settled());
    ui.go("a", "b", { contents: 900 });
    ui.go("b", "a", { contents: 42_109, restored: 30_000 });
    assert.equal(ui.window.scrollY, 10_000, "a later visit uses the new reading position");
  });
}

for (const layout of ["complete at mount", "complete before first render"]) {
  test(`reader input still wins with the restored layout ${layout}`, () => {
    const storage = new Map();
    const before = tab(storage);
    before.read(42_109, 30_000);
    before.pagehide();
    const ui = tab(storage, { reloaded: true });
    if (layout === "complete at mount") {
      ui.stop();
      ui.read(42_109, 0);
      ui.stop = ui.start();
    } else {
      ui.grow({ contents: 42_109 });
    }
    assert.equal(ui.window.scrollY, 30_000);
    ui.input();
    ui.window.scrollY = 10_000;
    ui.rendered("a");
    assert.equal(ui.window.scrollY, 10_000);
    assert.ok(ui.settled());
  });
}

test("a cached document does not erase a later visit when it leaves again", () => {
  const storage = new Map();
  const ui = tab(storage);
  ui.read(42_109, 6900);
  ui.pagehide(true);
  // Another document was read in this tab before Back resumed the first one.
  const saved = JSON.parse(storage.get(LEFT_PLACES_KEY));
  saved.push(["b", 0, 2500, ui.window.innerWidth, 4181]);
  storage.set(LEFT_PLACES_KEY, JSON.stringify(saved));
  ui.pageshow();
  ui.read(42_109, 7200);
  ui.pagehide();
  const forward = tab(storage, { key: "b", reloaded: true });
  assert.deepEqual(reloadedPlace(), { scrollX: 0, scrollY: 2500 });
  forward.grow({ contents: 4181 });
  assert.equal(forward.window.scrollY, 2500, "Forward rebuilt the second document");
  forward.go("b", "a", { contents: 42_109 });
  assert.equal(forward.window.scrollY, 7200, "Back still finds the first document's newer place");
});

test("a thawed document picks up writes that reach its storage after pageshow", () => {
  for (const viaRoute of [false, true]) {
    const storage = new Map();
    const ui = tab(storage);
    ui.read(42_109, 660);
    ui.pagehide(true);
    ui.pageshow();
    // A different renderer's pagehide write becomes visible after resume.
    const saved = JSON.parse(storage.get(LEFT_PLACES_KEY));
    saved.push(["b", 0, 1270, ui.window.innerWidth, 5610]);
    storage.set(LEFT_PLACES_KEY, JSON.stringify(saved));
    ui.read(42_109, 770);
    if (viaRoute) {
      ui.go("a", "c", { contents: 6700 });
      ui.window.scrollY = 840;
    }
    ui.pagehide();
    const records = JSON.parse(storage.get(LEFT_PLACES_KEY));
    const offsets = Object.fromEntries(records.map(([key, , y]) => [key, y]));
    assert.equal(offsets.b, 1270, "Forward must still find the other document");
    assert.equal(offsets.a, 770, "the latest reading position remains authoritative");
    if (viaRoute) assert.equal(offsets.c, 840);
  }
});

const phone = { width: 390, height: 844 };
/** The foot of /riders/saga on a phone: 2138 of the file's own, then the comments. */
function atTheFoot(then = {}) {
  const ui = tab(new Map(), phone);
  ui.read(2138, 1628, COMMENTS);
  ui.go("a", "b", { contents: 2081 });
  ui.go("b", "a", { contents: 2138, restored: 1628, ...then });
  return ui;
}

test("the first Saga layout checks the actual offset even if the file did not resize", () => {
  for (const mode of ["return", "input", "fragment", "same page"]) {
    const ui = tab(new Map(), phone);
    ui.read(2137, 1628, 335);
    ui.go("a", "b", { contents: 2081 });
    ui.go("b", "a", {
      contents: 2137, restored: 1628, samePage: mode === "same page",
      beforeLayout() {
        assert.equal(ui.window.scrollY, 1628);
        if (mode === "input") ui.input();
        if (mode === "fragment") ui.window.location.hash = "#identity-records";
        ui.window.scrollY = 1605;
      },
    });
    assert.equal(ui.page.main - ui.window.scrollY, mode === "return" ? 509 : 532, mode);
  }
});

test("the foot of a page is there at once, and nothing moves as its comments mount", () => {
  const ui = atTheFoot();
  assert.equal(ui.window.scrollY, 1628, "not 1294, where the short page ended");
  assert.equal(ui.room(), COMMENTS);
  assert.equal(ui.scrolls.length, 1);
  ui.grow({ below: 218 });
  assert.equal(ui.room(), COMMENTS - 218, "the room is what is still missing");
  assert.equal(ui.window.scrollY, 1628);
  // The thread stands taller while it loads than once it is there.
  for (const below of [COMMENTS + 16, COMMENTS - 20, COMMENTS]) {
    ui.grow({ below });
    assert.equal(ui.window.scrollY, 1628, `${below}`);
  }
  assert.equal(ui.scrolls.length, 1, "one move, before the page is painted");
  ui.expire();
  assert.ok(ui.settled(), "no inline style is left behind");
});

test("the foot is measured from the end of the content, whatever changed above it", () => {
  // A record the reader had open above is folded again: 500 px less.
  const ui = atTheFoot({ contents: 1638 });
  assert.equal(ui.window.scrollY, 1128, "the same words: the end is where it was on the screen");
  ui.grow({ below: COMMENTS });
  assert.equal(ui.window.scrollY, 1128);
});

test("a reader who touches the page is never moved, and the page is let go once it is whole", () => {
  const early = atTheFoot();
  early.input();
  assert.equal(early.room(), COMMENTS, "let go now, it would move under the finger");
  early.window.scrollY = 1500;
  early.grow({ below: 218 });
  assert.equal(early.window.scrollY, 1500, "the reader's own scroll is never undone");
  early.grow({ below: COMMENTS });
  assert.ok(early.settled());
  const late = atTheFoot();
  late.grow({ below: COMMENTS });
  late.input();
  assert.ok(late.settled(), "a fold they close now ends the page there, with no gap below it");
  assert.equal(late.scrolls.length, 1);
});

test("a dialog that puts the held height back does not leave it on the next page", () => {
  const ui = atTheFoot();
  const before = ui.root.style.minHeight; // saved as it opens
  ui.expire();
  ui.root.style.minHeight = before; // and restored as it closes
  ui.go("a", "c", { contents: 900 });
  assert.equal(ui.root.style.minHeight, "");
  ui.root.style.minHeight = "777px"; // its own is not ours to touch
  ui.go("c", "d", { contents: 900 });
  assert.equal(ui.root.style.minHeight, "777px");
});

test("a foot left again before its comments came is still the foot", () => {
  const ui = atTheFoot();
  ui.go("a", "c", { contents: 5000 });
  assert.ok(ui.settled(), "the next page never inherits the room");
  ui.go("c", "a", { contents: 2138, restored: 1628 });
  assert.equal(ui.window.scrollY, 1628);
});

test("a section's own landing after the arrival is not undone", () => {
  const ui = atTheFoot();
  ui.grow({ below: 218 }, 1200); // scrolled into view by the page itself
  ui.grow({ below: COMMENTS });
  assert.equal(ui.window.scrollY, 1200);
  assert.equal(ui.scrolls.length, 1);
});

test("the foot of the World stays in view while 27,000 px mount above it", () => {
  const ui = tab();
  ui.read(41_859, 41_209, 250);
  ui.go("a", "b", { contents: 10_790 });
  ui.go("b", "a", { contents: 13_488, restored: 41_209 });
  assert.equal(ui.window.scrollY, 12_838, "the same footer, on the short page");
  ui.grow({ contents: 36_434 }, 12_838);
  assert.equal(ui.window.scrollY, 35_784);
  ui.grow({ contents: 41_859, below: 250 });
  assert.equal(ui.window.scrollY, 41_209);
  assert.equal(ui.room(), 0);
});

test("comments that never come do not leave an empty foot for ever", () => {
  const ui = atTheFoot();
  assert.equal(ui.room(), COMMENTS);
  ui.expire();
  assert.ok(ui.settled());
});

test("a reader deep in a long thread is the router's alone", () => {
  // 3000 px into the comments nothing of the page itself would be on screen.
  const deep = tab(new Map(), phone);
  deep.read(2138, 5138, 4000);
  deep.go("a", "b", { contents: 2081 });
  deep.go("b", "a", { contents: 2138, restored: 5138 });
  assert.ok(deep.settled());
});

test("the foot of a page this document had not loaded is found too", () => {
  const storage = new Map();
  const before = tab(storage, phone);
  before.read(3788, 3278, COMMENTS);
  before.go("a", "b", { contents: 11_000 });
  before.pagehide();
  const ui = tab(storage, { ...phone, key: "b" });
  ui.go("b", "a", { contents: 0, restored: 3278 });
  assert.equal(ui.room(), 0, "an empty page is not a foot");
  ui.grow({ contents: 3788 });
  assert.equal(ui.window.scrollY, 3278);
  ui.grow({ below: COMMENTS });
  assert.equal(ui.window.scrollY, 3278);
  assert.equal(ui.room(), 0);
});

test("a reloaded Saga keeps its end when the comments shrink as the file grows", () => {
  const storage = new Map();
  const desktop = { width: 1280, height: 800 };
  const before = tab(storage, desktop);
  before.read(2096, 1662, 366);
  before.pagehide();
  const ui = tab(storage, { ...desktop, reloaded: true });
  ui.grow({ contents: 2096, below: 366 });
  assert.equal(ui.page.main - ui.window.scrollY, 434);
  // Body stays 2462 px. Only the file's own size changes above the comments.
  ui.grow({ contents: 2106, below: 356 });
  assert.equal(ui.page.main - ui.window.scrollY, 434);
  ui.grow({ below: 366 });
  assert.equal(ui.page.main - ui.window.scrollY, 434);
});

test("a reload keeps the foot; a reload that opens its section does not", () => {
  for (const reloaded of [true, false]) {
    const storage = new Map();
    const before = tab(storage, phone);
    before.read(2138, 1628, COMMENTS);
    before.pagehide();
    const ui = tab(storage, { ...phone, reloaded });
    ui.stop();
    // The router's own restore has run, clamped, when the guards mount.
    ui.read(2138, 1294);
    ui.stop = ui.start();
    assert.equal(ui.window.scrollY, reloaded ? 1628 : 1294);
    assert.equal(holdsReturnedFoot(), reloaded, "the reload's own offset restore stands back");
    ui.grow({ below: COMMENTS });
    assert.equal(ui.window.scrollY, reloaded ? 1628 : 1294);
    assert.equal(ui.room(), 0);
  }
});

test("the reader's own input ends the wait, and so does leaving", () => {
  for (const end of ["input", "leave"]) {
    const ui = reloadThenBack({ contents: 42_109, y: 30_000, cold: 13_738 });
    assert.equal(ui.listening(), true);
    if (end === "input") ui.input();
    else ui.go("a", "c", { contents: 900 });
    ui.grow({ contents: 42_109 });
    assert.deepEqual(ui.scrolls, [], end);
    assert.ok(ui.settled(), end);
  }
});

test("a page left again before it was whole keeps the place the reader had read to", () => {
  const ui = reloadThenBack({ contents: 42_109, y: 30_000, cold: 13_738 });
  // The router files the clamped 12838 for this entry as it is left.
  ui.go("a", "b", { contents: 11_000 });
  ui.go("b", "a", { contents: 42_109, restored: 12_838 });
  assert.equal(ui.window.scrollY, 30_000);
  assert.ok(ui.settled());
});

test("an offset read on the short page is not carried to the long one", () => {
  // Left while the annex was still its headings: the chapter's own landing decides.
  const ui = reloadThenBack({ contents: 13_738, y: 12_000, cold: 13_738 });
  ui.grow({ contents: 42_109 }, 34_158);
  assert.deepEqual(ui.scrolls, []);
  assert.equal(ui.window.scrollY, 34_158);
});

test("turning during a return to the foot releases the portrait hold", () => {
  const ui = atTheFoot();
  assert.ok(holdsReturnedFoot());
  ui.window.innerWidth = 844;
  ui.window.innerHeight = 390;
  ui.grow({ contents: 1838 }, 1400);
  assert.equal(ui.window.scrollY, 1400, "keep the position chosen in landscape");
  assert.ok(ui.settled(), "release the portrait height and stop observing");
  ui.frame();
  ui.frame();
  assert.equal(ui.root.style.overflowAnchor, "");
  ui.grow({ below: COMMENTS });
  assert.equal(ui.scrolls.length, 1, "the late comments do not revive the portrait return");
});

test("turning during a cold return cancels the saved portrait offset", () => {
  const ui = tab(new Map(), phone);
  ui.read(42_109, 11_000);
  ui.go("a", "b", { contents: 900 });
  ui.go("b", "a", { contents: 1000, restored: 11_000 });
  assert.ok(ui.listening(), "the return is waiting for the rest of the page");
  const writes = ui.scrolls.length;
  ui.window.innerWidth = 844;
  ui.window.innerHeight = 390;
  ui.grow({ contents: 20_000 }, 800);
  assert.equal(ui.window.scrollY, 800, "keep the position chosen in landscape");
  assert.equal(ui.scrolls.length, writes);
  assert.ok(ui.settled());
});

test("a rotated page, the top, a new entry and a nearer landmark are left alone", () => {
  assert.ok(reloadThenBack({ contents: 4181, y: 2500, cold: 900, width: 900 }).settled());
  assert.ok(reloadThenBack({ contents: 4181, y: 0, cold: 900 }).settled());
  const ui = tab();
  ui.read(4181, 2500);
  ui.go("a", "new", { contents: 900 });
  assert.ok(ui.settled());
  ui.skip(true);
  ui.go("new", "a", { contents: 900, restored: 2500 });
  assert.ok(ui.settled());
});

test("damaged or blocked storage never stops the page", () => {
  for (const raw of ["{", "null", "[[1,2]]", '[["a",null,2,3,4]]', "7"]) {
    const ui = tab(new Map([[LEFT_PLACES_KEY, raw]]));
    ui.go("b", "a", { contents: 900, restored: 10 });
    assert.ok(ui.settled(), raw);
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
    ui.go(`k${i}`, `k${i + 1}`, { contents: 900 });
  }
  ui.pagehide();
  const saved = JSON.parse(storage.get(LEFT_PLACES_KEY));
  assert.equal(saved.length, 64);
  assert.equal(saved.at(-1)[0], "k79");
  ui.stop();
  assert.equal(ui.listeners.size + ui.routes.size, 0);
});

test("the browser's scroll anchoring stays out of a return, and comes back after it", () => {
  const anchoring = () => ui.root.style.overflowAnchor;
  const frames = () => {
    ui.frame();
    assert.equal(anchoring(), "none", "the layout after the last offset is still the page's");
    ui.frame();
    assert.equal(anchoring(), "");
  };
  // At the foot: while the page is held, until the reader takes over.
  const storage = new Map();
  const before = tab(storage);
  before.read(2096, 1662, 366);
  before.pagehide();
  let ui = tab(storage, { reloaded: true });
  assert.equal(anchoring(), "none");
  ui.frame();
  ui.frame();
  assert.equal(anchoring(), "none", "for as long as the return follows the page");
  ui.input();
  frames();
  // On a page that is whole: from before it is there, for the one offset.
  ui = tab();
  assert.equal(anchoring(), "");
  ui.read(5000, 2000);
  ui.go("a", "b", { contents: 3000 });
  ui.go("b", "a", { contents: 5000, restored: 2000 });
  assert.equal(anchoring(), "none");
  frames();
  // Within one page the browser goes on making up for what folds above the reader.
  ui.go("a", "c", { contents: 5000, samePage: true });
  ui.go("c", "a", { contents: 5000, restored: 2000, samePage: true });
  assert.equal(anchoring(), "");
});
