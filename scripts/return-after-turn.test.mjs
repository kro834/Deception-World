import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { returnAfterTurn } from "../src/lib/return-after-turn.ts";

const UPRIGHT = [402, 700, 31839];
const SIDEWAYS = [874, 390, 21833];

function phone({ coarse = true, early = true } = {}) {
  const listeners = new Map();
  const timers = new Map();
  const flags = new Set();
  let timer = 0;
  let observe;
  // Rows left over from the other way round stay until a style changes.
  let left = 0;
  let tall = UPRIGHT[2];
  let lineHeight = "";
  const page = {
    get offsetHeight() { return tall + left; },
    set offsetHeight(value) { tall = value; },
    leave: (rows) => { left = rows; },
    style: {
      get lineHeight() { return lineHeight; },
      set lineHeight(value) { lineHeight = value; left = 0; },
    },
  };
  const send = (type) => [...(listeners.get(type) ?? [])].forEach((call) => call({ type }));
  const move = (y) => {
    if (y === view.scrollY) return;
    view.scrollY = y;
    send("scroll");
  };
  const view = {
    innerWidth: UPRIGHT[0],
    innerHeight: UPRIGHT[1],
    scrollY: 0,
    visualViewport: { scale: 1 },
    matchMedia: () => ({ matches: coarse }),
    ResizeObserver: class {
      constructor(call) { observe = call; }
      observe() { observe(); }
      disconnect() {}
    },
    document: {
      documentElement: { matches: (list) => [...flags].some((flag) => list.includes(flag)) },
      body: { hasAttribute: (name) => flags.has(name) },
    },
    addEventListener: (type, call) =>
      listeners.set(type, (listeners.get(type) ?? new Set()).add(call)),
    removeEventListener: (type, call) => listeners.get(type)?.delete(call),
    setTimeout: (call) => (timers.set(++timer, call), timer),
    clearTimeout: (id) => timers.delete(id),
    scrollTo: ({ top }) => move(top),
  };
  /** Lays the page out, moves it, then announces the turn. An iPhone reports
   * the new size and place a frame before the announcement, others after it. */
  const turn = ([width, height, tall], y) => {
    [view.innerWidth, view.innerHeight, page.offsetHeight] = [width, height, tall];
    view.scrollY = y;
    if (early) {
      send("scroll");
      observe();
    }
    send("resize");
    send("scroll");
    observe();
  };
  const listening = () => [...listeners.values()].reduce((sum, set) => sum + set.size, 0);
  return { view, page, move, send, turn, flags, timers, listening };
}

test("turned and turned back, the page stands where it was, every time", () => {
  for (const early of [true, false]) {
    const { view, page, move, turn } = phone({ early });
    returnAfterTurn(page, view);
    move(20243);
    turn(SIDEWAYS, 14398);
    assert.equal(view.scrollY, 14398, "sideways stays the browser's choice");
    turn(UPRIGHT, 19683);
    assert.equal(view.scrollY, 20243);
    turn(SIDEWAYS, 14000);
    assert.equal(view.scrollY, 14398);
    turn(UPRIGHT, 19000);
    assert.equal(view.scrollY, 20243);
  }
});

test("a late move by the browser is undone only within the second after the turn", () => {
  const { view, page, move, turn, timers } = phone();
  returnAfterTurn(page, view);
  move(20243);
  turn(SIDEWAYS, 14398);
  turn(UPRIGHT, 20243);
  move(21000);
  assert.equal(view.scrollY, 20243);
  [...timers.values()].forEach((call) => call());
  move(21000);
  assert.equal(view.scrollY, 21000);
});

test("a move that comes before the turn is announced does not replace the place", () => {
  const { view, page, move, turn } = phone();
  returnAfterTurn(page, view);
  move(20243);
  [view.innerWidth, view.innerHeight] = SIDEWAYS;
  move(14398);
  turn(SIDEWAYS, 14398);
  turn(UPRIGHT, 19683);
  assert.equal(view.scrollY, 20243);
});

test("a reader who touches the page sideways keeps the new place", () => {
  for (const type of ["touchstart", "pointerdown", "wheel", "keydown", "popstate"]) {
    const { view, page, move, send, turn } = phone();
    returnAfterTurn(page, view);
    move(20243);
    turn(SIDEWAYS, 14398);
    send(type);
    move(9000);
    turn(UPRIGHT, 11000);
    assert.equal(view.scrollY, 11000, type);
  }
});

test("a touch right after the return ends the watch", () => {
  const { view, page, move, send, turn } = phone();
  returnAfterTurn(page, view);
  move(20243);
  turn(SIDEWAYS, 14398);
  turn(UPRIGHT, 19683);
  send("touchstart");
  move(20600);
  assert.equal(view.scrollY, 20600);
});

test("a held, zoomed or changed page is left alone", () => {
  for (const flag of ["data-side-menu-open", "data-route-restoring"]) {
    const { view, page, move, turn, flags } = phone();
    returnAfterTurn(page, view);
    move(20243);
    flags.add(flag);
    move(0);
    turn(SIDEWAYS, 0);
    turn(UPRIGHT, 0);
    assert.equal(view.scrollY, 0, flag);
  }
  const zoomed = phone();
  returnAfterTurn(zoomed.page, zoomed.view);
  zoomed.move(20243);
  zoomed.turn(SIDEWAYS, 14398);
  zoomed.view.visualViewport.scale = 2;
  zoomed.turn(UPRIGHT, 19683);
  assert.equal(zoomed.view.scrollY, 19683);
  const grown = phone();
  returnAfterTurn(grown.page, grown.view);
  grown.move(20243);
  grown.turn(SIDEWAYS, 14398);
  grown.turn([UPRIGHT[0], UPRIGHT[1], UPRIGHT[2] + 400], 19683);
  assert.equal(grown.view.scrollY, 19683);
});

const VIEWER = "data-gallery-viewer-lock";
const GESTURES = ["pointerdown", "touchstart", "keydown", "popstate"];

test("a picture opened, turned, closed sideways and turned back keeps the place", () => {
  for (const early of [true, false]) {
    const { view, page, move, send, turn, flags } = phone({ early });
    returnAfterTurn(page, view);
    move(20243);
    flags.add(VIEWER);
    move(0);
    turn(SIDEWAYS, 0);
    assert.equal(view.scrollY, 0, "the frozen page is not moved");
    GESTURES.forEach(send);
    move(14310);
    flags.delete(VIEWER);
    send("scroll");
    turn(UPRIGHT, 20595);
    assert.equal(view.scrollY, 20243);
    turn(SIDEWAYS, 14000);
    assert.equal(view.scrollY, 14310);
  }
});

test("a frozen page's 0 is never taken for a place", () => {
  const { view, page, move, turn, flags } = phone();
  returnAfterTurn(page, view);
  move(20243);
  flags.add(VIEWER);
  move(0);
  turn(SIDEWAYS, 0);
  turn(UPRIGHT, 0);
  assert.equal(view.scrollY, 0, "the viewer places the page when it closes");
  move(20243);
  flags.delete(VIEWER);
  turn(SIDEWAYS, 14398);
  assert.equal(view.scrollY, 14398);
  turn(UPRIGHT, 19683);
  assert.equal(view.scrollY, 20243);
});

test("rows an iPhone leaves behind under an open picture are laid out again", () => {
  const { view, page, move, turn, flags } = phone();
  returnAfterTurn(page, view);
  move(20243);
  flags.add(VIEWER);
  move(0);
  turn(SIDEWAYS, 0);
  page.leave(114);
  turn(UPRIGHT, 0);
  assert.equal(page.offsetHeight, UPRIGHT[2]);
  assert.equal(page.style.lineHeight, "", "the page's own style is put back");
  move(20243);
  flags.delete(VIEWER);
  turn(SIDEWAYS, 14398);
  page.leave(7);
  assert.equal(page.offsetHeight, SIDEWAYS[2] + 7, "a page in view is not laid out twice");
  page.leave(0);
  turn(UPRIGHT, 19683);
  assert.equal(view.scrollY, 20243);
});

test("a touch after the picture is closed keeps the new place", () => {
  const { view, page, move, send, turn, flags } = phone();
  returnAfterTurn(page, view);
  move(20243);
  flags.add(VIEWER);
  move(0);
  turn(SIDEWAYS, 0);
  move(14310);
  flags.delete(VIEWER);
  send("scroll");
  send("touchstart");
  move(9000);
  turn(UPRIGHT, 11000);
  assert.equal(view.scrollY, 11000);
});

test("a turn under a menu leaves no place behind", () => {
  const { view, page, move, turn, flags } = phone();
  returnAfterTurn(page, view);
  move(20243);
  flags.add("data-side-menu-open");
  turn(SIDEWAYS, 14398);
  flags.delete("data-side-menu-open");
  turn(UPRIGHT, 19683);
  turn(SIDEWAYS, 13900);
  assert.equal(view.scrollY, 13900);
});

test("nothing runs with a mouse, without a page, or after leaving", () => {
  const mouse = phone({ coarse: false });
  returnAfterTurn(mouse.page, mouse.view);
  assert.equal(mouse.listening(), 0);
  const { view, page, move, turn, listening, timers } = phone();
  assert.doesNotThrow(returnAfterTurn(null, view));
  const leave = returnAfterTurn(page, view);
  move(20243);
  turn(SIDEWAYS, 14398);
  turn(UPRIGHT, 19683);
  leave();
  assert.equal(listening(), 0);
  assert.equal(timers.size, 0);
});

test("the gallery uses it", () => {
  const page = readFileSync(
    new URL("../src/components/gallery/gallery-page.tsx", import.meta.url),
    "utf8",
  );
  assert.match(page, /useEffect\(\(\) => returnAfterTurn\(document\.getElementById\("gallery-main"\)\), \[\]\)/);
});
