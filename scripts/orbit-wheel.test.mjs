import assert from "node:assert/strict";
import test from "node:test";
import { makeOrbitWheelHandler } from "../src/lib/orbit-wheel.js";

function fixture() {
  let tick = 0,
    dragging = false;
  const turns = [];
  const { onWheel, cancelMomentum } = makeOrbitWheelHandler(
    () => dragging,
    (step) => turns.push(step),
    () => tick,
  );
  function wheel(dy, options = {}) {
    const event = Object.assign(new Event("wheel", { cancelable: true }), {
      deltaX: 0,
      deltaY: dy,
      deltaMode: 0,
      ...options,
    });
    onWheel(event);
    return event.defaultPrevented;
  }
  return {
    turns,
    wheel,
    cancelMomentum,
    advance: (ms) => {
      tick += ms;
    },
    drag: (on) => {
      dragging = on;
    },
  };
}

test("zoom, horizontal and modified wheel gestures stay with the browser", () => {
  const { wheel, turns } = fixture();
  for (const key of ["ctrlKey", "metaKey", "altKey", "shiftKey"])
    assert.equal(wheel(120, { [key]: true }), false);
  assert.equal(wheel(0, { deltaX: 120 }), false);
  assert.equal(wheel(-1, { deltaX: 20 }), false);
  assert.deepEqual(turns, []);
});

test("line/page wheels turn one region without treating lines as pixels", () => {
  const f = fixture();
  assert.equal(f.wheel(3, { deltaMode: 1 }), true);
  f.advance(170);
  f.wheel(-1, { deltaMode: 2 });
  assert.deepEqual(f.turns, [1, -1]);
});

test("consecutive fine pixels accumulate once; wheel bursts never jump several detents", () => {
  const f = fixture();
  for (let i = 0; i < 5; i++) {
    f.advance(8);
    f.wheel(2);
  }
  assert.deepEqual(f.turns, [1]);
  f.wheel(150);
  f.advance(175);
  f.wheel(-150);
  assert.deepEqual(f.turns, [1, -1]);
});

test("stale or reversed small motion and pointer-drags do not leave a latent turn", () => {
  const f = fixture();
  f.wheel(6);
  f.advance(200);
  f.wheel(3);
  f.wheel(-6);
  f.drag(true);
  f.wheel(-5);
  f.drag(false);
  f.wheel(-3);
  f.wheel(100, { ctrlKey: true });
  f.wheel(-5);
  assert.deepEqual(f.turns, []);
  f.wheel(-3);
  assert.deepEqual(f.turns, [-1]);
});

// 2026-12-17 (C2, the approved "one detent at a time"): a trackpad swipe
// turned five to seven regions, one per 160ms lock, as its own momentum kept
// the stream going. One gesture now turns one region; a notched mouse wheel
// keeps its cadence of one region a notch.
const SWIPE = [1, 3, 6, 11, 18, 24, 28, 30, 27, 23, 19, 15, 12, 9, 7, 5, 4, 3, 2, 2, 1, 1, 1];

function swipe(f, sign = 1, every = 16) {
  for (const dy of SWIPE) {
    f.advance(every);
    f.wheel(sign * dy);
  }
}

test("a trackpad swipe and its momentum turn one region", () => {
  const f = fixture();
  swipe(f);
  assert.deepEqual(f.turns, [1]);
  // A long glide, still one stream: nothing more.
  for (let i = 0; i < 60; i++) {
    f.advance(16);
    f.wheel(1);
  }
  assert.deepEqual(f.turns, [1]);
});

test("the next swipe turns again once the stream has gone quiet", () => {
  const f = fixture();
  swipe(f);
  f.advance(200);
  f.wheel(20);
  assert.deepEqual(f.turns, [1], "a pause shorter than the quiet gap is the same gesture");
  f.advance(260);
  swipe(f);
  assert.deepEqual(f.turns, [1, 1]);
  f.advance(300);
  swipe(f, -1);
  assert.deepEqual(f.turns, [1, 1, -1]);
});

test("a direct selection spends a trackpad stream that has yet to turn the dial", () => {
  const f = fixture();
  f.wheel(6);
  f.advance(16);
  f.cancelMomentum();
  for (const dy of [3, 2, 2, 1]) {
    f.advance(16);
    assert.equal(f.wheel(dy), true);
  }
  assert.deepEqual(f.turns, []);
  f.advance(260);
  f.wheel(9);
  assert.deepEqual(f.turns, [1]);
});

test("a drag selection also spends wheel samples ignored during the drag", () => {
  const f = fixture();
  f.drag(true);
  f.wheel(6);
  f.drag(false);
  f.cancelMomentum();
  f.advance(16);
  f.wheel(9);
  assert.deepEqual(f.turns, []);
  f.advance(16);
  f.wheel(-9);
  assert.deepEqual(f.turns, [-1], "a new direction can still turn the dial");
});

test("a reversal mid-stream turns back at once, and only once", () => {
  const f = fixture();
  swipe(f);
  swipe(f, -1);
  assert.deepEqual(f.turns, [1, -1]);
});

test("every swipe event is still kept from the page, turned or not", () => {
  const f = fixture();
  const kept = SWIPE.map((dy) => {
    f.advance(16);
    return f.wheel(dy);
  });
  assert.ok(kept.every(Boolean));
});

test("a notched mouse wheel reporting pixels keeps one region a notch", () => {
  const f = fixture();
  const notch = (dy) => f.wheel(dy, { wheelDeltaY: dy > 0 ? -120 : 120 });
  notch(100);
  f.cancelMomentum();
  f.advance(220);
  notch(100);
  f.advance(220);
  notch(-100);
  assert.deepEqual(f.turns, [1, 1, -1]);
  // A quick spin keeps the 160ms cadence it always had: eight notches 50ms
  // apart turn at 0 and 200ms, as before.
  const spin = fixture();
  for (let i = 0; i < 8; i++) {
    spin.wheel(100, { wheelDeltaY: -120 });
    spin.advance(50);
  }
  assert.deepEqual(spin.turns, [1, 1]);
});

test("a smooth stream that reports one whole notch stays one gesture", () => {
  const f = fixture();
  f.advance(16);
  f.wheel(4, { wheelDeltaY: -12 });
  f.advance(16);
  f.wheel(9, { wheelDeltaY: -27 });
  f.advance(16);
  f.wheel(40, { wheelDeltaY: -120 });
  for (let i = 0; i < 12; i++) {
    f.advance(16);
    f.wheel(40, { wheelDeltaY: -120 });
  }
  assert.deepEqual(f.turns, [1]);
});
