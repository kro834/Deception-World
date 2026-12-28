import assert from "node:assert/strict";
import test from "node:test";
import { watchSideMenuEdgeSwipe } from "../src/lib/side-menu-edge-swipe.ts";

class WindowTarget extends EventTarget {
  listeners = new Map();

  addEventListener(type, callback, options) {
    this.listeners.set(type, options);
    super.addEventListener(type, callback, options);
  }

  removeEventListener(type, callback, options) {
    this.listeners.delete(type);
    super.removeEventListener(type, callback, { capture: options === true || options?.capture });
  }
}

function fixture({ width = 390, userAgent = "iPhone" } = {}) {
  const win = new WindowTarget();
  const doc = new EventTarget();
  let opens = 0;
  const target = {
    isConnected: true,
    closest: () => null,
    parentElement: null,
    scrollWidth: 100,
    clientWidth: 100,
  };
  win.innerWidth = width;
  win.scrollX = 0;
  win.scrollY = 0;
  win.navigator = { userAgent };
  win.location = { href: "https://example.test/world" };
  win.getComputedStyle = () => ({ touchAction: "auto", overflowX: "visible" });
  doc.documentElement = { matches: () => false };
  doc.body = { hasAttribute: () => false };
  doc.querySelector = () => null;

  const send = (
    type,
    touches = [],
    { changedTouches = [], cancelable = true, element = target } = {},
  ) => {
    const event = new Event(type, { cancelable });
    Object.defineProperties(event, {
      target: { value: element },
      touches: { value: touches },
      changedTouches: { value: changedTouches },
    });
    win.dispatchEvent(event);
    return event.defaultPrevented;
  };
  const stop = watchSideMenuEdgeSwipe(() => opens++, win, doc);
  return { win, doc, target, stop, send, opens: () => opens };
}

const point = (clientX, clientY = 300, identifier = 1) => ({ identifier, clientX, clientY });

function swipe(f, x = f.win.innerWidth - 2) {
  f.send("touchstart", [point(x)]);
  f.send("touchmove", [point(x - 16)]);
  f.send("touchmove", [point(x - 55)]);
  f.send("touchend", [], { changedTouches: [point(x - 75)] });
}

test("iPhone portrait and landscape use the right 32 CSS pixels, including the outermost coordinate", () => {
  for (const width of [320, 390, 844]) {
    const f = fixture({ width });
    for (const x of [0, width - 33, width + 1]) swipe(f, x);
    assert.equal(f.opens(), 0);
    for (const x of [width - 32, width - 1, width]) swipe(f, x);
    assert.equal(f.opens(), 3);
    f.stop();
  }
  const f = fixture({ width: 844 });
  f.win.visualViewport = Object.assign(new EventTarget(), { scale: 1, width: 800, offsetLeft: 20 });
  swipe(f, 821);
  assert.equal(f.opens(), 0);
  swipe(f, 795);
  assert.equal(f.opens(), 1);
  f.stop();
});

test("only a candidate gets non-passive move and release listeners, and opening waits for release", () => {
  const f = fixture();
  assert.deepEqual(f.win.listeners.get("touchstart"), { capture: true, passive: true });
  assert.equal(f.win.listeners.has("touchmove"), false);
  f.send("touchstart", [point(230)]);
  assert.equal(f.win.listeners.has("touchmove"), false);
  assert.equal(f.send("touchstart", [point(380)]), false);
  assert.equal(f.win.listeners.get("touchmove").passive, false);
  assert.equal(f.send("touchmove", [point(376)]), false);
  assert.equal(f.send("touchmove", [point(360, 302)]), true);
  assert.equal(f.send("touchmove", [point(310, 305)]), true);
  assert.equal(f.opens(), 0);
  assert.equal(f.send("touchend", [], { changedTouches: [point(309, 305)] }), true);
  assert.equal(f.opens(), 1);
  assert.equal(f.win.listeners.has("touchmove"), false);
  assert.equal(f.win.listeners.has("touchend"), false);
  f.stop();
  assert.equal(f.win.listeners.size, 0);
});

test("quick taps, short horizontal drags, vertical strokes, and cross-axis releases keep the menu closed", () => {
  const f = fixture();
  for (const { moves, end, prevented } of [
    { moves: [], end: point(380), prevented: [] },
    { moves: [point(360)], end: point(345), prevented: [true] },
    { moves: [point(377, 260), point(296, 260)], end: point(290, 260), prevented: [false, false] },
    { moves: [point(360), point(316, 360)], end: point(305, 365), prevented: [true, true] },
    { moves: [point(394), point(314)], end: point(295), prevented: [false, false] },
  ]) {
    assert.equal(f.send("touchstart", [point(380)]), false);
    assert.deepEqual(
      moves.map((touch) => f.send("touchmove", [touch])),
      prevented,
    );
    assert.equal(f.send("touchend", [], { changedTouches: [end] }), false);
    assert.equal(f.opens(), 0);
  }
  f.stop();
});

test("a slider, a horizontal scroller, an active dialog, and a zoomed viewport own their touch", () => {
  const f = fixture();
  f.target.closest = () => f.target;
  swipe(f);
  f.target.closest = () => null;
  f.target.parentElement = { ...f.target, scrollWidth: 200 };
  f.win.getComputedStyle = () => ({ touchAction: "pan-x", overflowX: "auto" });
  swipe(f);
  f.target.parentElement = null;
  f.doc.querySelector = () => ({});
  swipe(f);
  f.doc.querySelector = () => null;
  f.doc.documentElement.matches = () => true;
  swipe(f);
  f.doc.documentElement.matches = () => false;
  f.win.visualViewport = Object.assign(new EventTarget(), { scale: 2, width: 195, offsetLeft: 50 });
  swipe(f, 241);
  assert.equal(f.opens(), 0);
  f.stop();
});

test("a second finger, browser cancellation, native scrolling, and a route change abandon a swipe", () => {
  for (const leave of [
    (f) => f.send("touchstart", [point(362), point(350, 290, 2)]),
    (f) => f.send("touchcancel"),
    (f) => f.send("scroll", [], { element: f.doc }),
    (f) => {
      f.win.scrollY += 10;
    },
    (f) => f.win.dispatchEvent(new Event("orientationchange")),
    (f) => f.win.dispatchEvent(new Event("pagehide")),
    (f) => f.win.dispatchEvent(new Event("popstate")),
    (f) => {
      f.win.location.href = "https://example.test/world#story";
    },
    (f) => {
      f.doc.querySelector = () => ({});
    },
  ]) {
    const f = fixture();
    f.send("touchstart", [point(381)]);
    f.send("touchmove", [point(361)]);
    leave(f);
    f.send("touchmove", [point(290)]);
    f.send("touchend", [], { changedTouches: [point(285)] });
    assert.equal(f.opens(), 0);
    assert.equal(f.win.listeners.has("touchmove"), false);
    f.stop();
  }
});

test("zoom or horizontal visual viewport movement abandons an active edge swipe", () => {
  for (const [type, change] of [
    ["resize", { scale: 1.2, width: 325 }],
    ["scroll", { offsetLeft: 20 }],
    [null, { scale: 1.2, width: 325 }],
  ]) {
    const f = fixture();
    const viewport = Object.assign(new EventTarget(), { scale: 1, width: 390, offsetLeft: 0 });
    f.win.visualViewport = viewport;
    f.send("touchstart", [point(380)]);
    f.send("touchmove", [point(360)]);
    Object.assign(viewport, change);
    if (type) {
      viewport.dispatchEvent(new Event(type));
      assert.equal(f.win.listeners.has("touchmove"), false);
    }
    f.send("touchend", [], { changedTouches: [point(290)] });
    assert.equal(f.opens(), 0);
    f.stop();
  }
});

test("address-bar height changes alone preserve an active edge swipe", () => {
  const f = fixture();
  const viewport = Object.assign(new EventTarget(), { scale: 1, width: 390, offsetLeft: 0 });
  f.win.visualViewport = viewport;
  f.send("touchstart", [point(380)]);
  f.send("touchmove", [point(360)]);
  viewport.dispatchEvent(new Event("resize"));
  assert.equal(f.win.listeners.has("touchmove"), true);
  f.send("touchend", [], { changedTouches: [point(290)] });
  assert.equal(f.opens(), 1);
  f.stop();
});

test("an uncancelable move may complete when the browser leaves the page in place", () => {
  const f = fixture();
  f.send("touchstart", [point(382)]);
  assert.equal(f.send("touchmove", [point(345)], { cancelable: false }), false);
  f.send("touchend", [], { changedTouches: [point(290)] });
  assert.equal(f.opens(), 1);
  f.stop();
});

test("iPad, Android, and desktop do not register the iPhone gesture", () => {
  for (const userAgent of ["iPad", "Android", "Macintosh"]) {
    const f = fixture({ userAgent });
    assert.equal(f.win.listeners.size, 0);
    swipe(f);
    assert.equal(f.opens(), 0);
    f.stop();
  }
});
