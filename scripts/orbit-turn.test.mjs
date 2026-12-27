import assert from "node:assert/strict";
import test from "node:test";
import { commitOrbitTurn, nearestOrbitTurn } from "../src/lib/orbit-turn.js";

const PLANETS = 7;

test("planet taps and Home/End take the shortest path across the seam", () => {
  for (let turn = -2 * PLANETS; turn <= 2 * PLANETS; turn++) {
    for (let index = 0; index < PLANETS; index++) {
      const nearest = nearestOrbitTurn(turn, index, PLANETS);
      assert.equal(((nearest % PLANETS) + PLANETS) % PLANETS, index);
      assert.ok(Math.abs(nearest - turn) <= Math.floor(PLANETS / 2));
    }
  }
  assert.deepEqual(commitOrbitTurn({ turn: 6 }, nearestOrbitTurn(6, 0, PLANETS), PLANETS), {
    turn: 7,
    travel: 1,
  });
  assert.deepEqual(commitOrbitTurn({ turn: 0 }, nearestOrbitTurn(0, 6, PLANETS), PLANETS), {
    turn: -1,
    travel: -1,
  });
});

test("repeated arrow and wheel detents keep the latest direction across the seam", () => {
  let selection = { turn: 6 };
  for (const step of [1, 1, 1, -1, -1, -1, -1]) {
    const turn = selection.turn + step;
    selection = commitOrbitTurn(selection, turn, PLANETS);
    assert.deepEqual(selection, { turn, travel: step });
  }
  assert.equal(selection.turn, 5);
});

test("drag commits follow the turn made and keep a full lap in the current region", () => {
  const initial = { turn: 1 };
  const clockwise = commitOrbitTurn(initial, -3, PLANETS);
  const counterclockwise = commitOrbitTurn(initial, 5, PLANETS);
  assert.deepEqual(clockwise, { turn: -3, travel: -4 });
  assert.deepEqual(counterclockwise, { turn: 5, travel: 4 });
  assert.equal(commitOrbitTurn(initial, 1, PLANETS), initial);
  assert.equal(commitOrbitTurn(clockwise, -3, PLANETS), clockwise);
  assert.deepEqual(commitOrbitTurn(initial, 8, PLANETS), { turn: 8 });
  assert.deepEqual(commitOrbitTurn(clockwise, 4, PLANETS), { turn: 4, travel: -4 });
});

test("the trace takes only the residual arc after a drag, even past the chosen stop", () => {
  const dragged = commitOrbitTurn({ turn: 6 }, 8, PLANETS, 8.25);
  assert.deepEqual(dragged, { turn: 8, travel: 2, remainder: -0.25 });
  assert.deepEqual(commitOrbitTurn(dragged, 7, PLANETS), { turn: 7, travel: -1 });
  assert.equal(commitOrbitTurn(dragged, 8, PLANETS, 8.05), dragged);
});
