import assert from "node:assert/strict";
import test from "node:test";
import { makeOrbitWheelHandler } from "../src/lib/orbit-wheel.js";

function fixture() {
  let tick = 0,
    dragging = false;
  const turns = [];
  const handler = makeOrbitWheelHandler(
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
    handler(event);
    return event.defaultPrevented;
  }
  return {
    turns,
    wheel,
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
