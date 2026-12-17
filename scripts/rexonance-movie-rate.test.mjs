import assert from "node:assert/strict";
import test from "node:test";
import { MOVIE_LEFT_TOLERANCE, movieRate, watchMovieRate } from "../src/lib/rexonance-movie-rate.ts";

// The control as the rate reads it: its state, its speeds and its buttons.
function control() {
  const listeners = new Map();
  let changed = () => {};
  globalThis.MutationObserver = class {
    constructor(callback) {
      changed = callback;
    }
    observe() {}
    disconnect() {
      changed = () => {};
    }
  };
  let speed = "1";
  const page = { scrollY: 0 };
  const element = {
    dataset: { state: "idle" },
    querySelector: () => ({ dataset: { speed } }),
    addEventListener: (type, callback) => listeners.set(type, callback),
    removeEventListener: (type) => listeners.delete(type),
  };
  const release = watchMovieRate(element, page);
  return {
    element,
    release,
    listeners,
    page,
    /** The controller's own change of state (no press). */
    turn: (state) => {
      element.dataset.state = state;
      changed();
    },
    /** A press on 再生／一時停止, which the controller answers with `state`. */
    press: (state) => {
      listeners.get("click")({ target: { closest: () => ({}) } });
      element.dataset.state = state;
      changed();
    },
    /** A speed chosen in the sheet. */
    choose: (value) => {
      speed = value;
      changed();
    },
    rate: () => movieRate(page.scrollY),
  };
}

test("the change runs at the movie's speed while it plays, and to its end where the movie left the page", () => {
  const c = control();
  assert.equal(c.rate(), 1, "untouched, its own pace");
  c.choose("2");
  assert.equal(c.rate(), 1, "a speed chosen is not a movie playing");
  c.press("playing");
  assert.equal(c.rate(), 2);
  c.page.scrollY = 4000;
  c.turn("ended");
  assert.equal(c.rate(), 2, "the movie's end does not change its pace half way");
  // An excerpt stops by itself: not a pause.
  c.press("playing");
  c.page.scrollY = 3900;
  c.turn("paused");
  assert.equal(c.rate(), 2);
});

test("the reader's own scroll after the movie runs it at its own pace", () => {
  for (const end of ["ended", "paused"]) {
    const c = control();
    c.choose("0.5");
    c.press("playing");
    c.page.scrollY = 4000;
    c.turn(end);
    c.page.scrollY += MOVIE_LEFT_TOLERANCE;
    assert.equal(c.rate(), 0.5, "the page settling is no scroll");
    c.page.scrollY += 10;
    assert.equal(c.rate(), 1);
    c.page.scrollY = 4000;
    assert.equal(c.rate(), 1, "and stays so, back at the same place");
  }
});

test("a pause holds the change; playing on and scrolling away let it go", () => {
  const c = control();
  c.choose("1.5");
  c.press("playing");
  c.page.scrollY = 3800;
  c.press("paused");
  assert.equal(c.rate(), 0);
  c.press("playing");
  assert.equal(c.rate(), 1.5);
  c.press("paused");
  c.page.scrollY = 3700;
  assert.equal(c.rate(), 1);
  c.release();
  assert.equal(c.listeners.size, 0);
  assert.equal(movieRate(0), 1, "the page left, no movie");
});
