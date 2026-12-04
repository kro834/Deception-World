import assert from "node:assert/strict";
import test from "node:test";
import { createArchiveHistoryBudget } from "../src/lib/archive-history-budget.ts";

function fixture() {
  const timers = new Map();
  const writes = [];
  let now = 0;
  let nextId = 0;
  const budget = createArchiveHistoryBudget({
    now: () => now,
    setTimer(go, delay) {
      const id = ++nextId;
      timers.set(id, { go, at: now + delay });
      return id;
    },
    clearTimer: (id) => timers.delete(id),
  });
  return {
    writes,
    budget,
    report: (value) => budget.schedule(() => writes.push({ value, now })),
    advance(ms) {
      const end = now + ms;
      for (;;) {
        const [entry] = [...timers].sort((a, b) => a[1].at - b[1].at);
        if (!entry || entry[1].at > end) break;
        const [id, { go, at }] = entry;
        timers.delete(id);
        now = at;
        go();
      }
      now = end;
    },
  };
}

test("ordinary selections write immediately; a burst retains its latest trailing choice", () => {
  const f = fixture();
  for (let i = 1; i <= 6; i++) f.report(i);
  assert.deepEqual(
    f.writes.map((write) => write.value),
    [1, 2, 3, 4, 5, 6],
  );
  f.report(7);
  f.report(8);
  f.advance(399);
  assert.equal(f.writes.length, 6);
  f.advance(1);
  assert.deepEqual(f.writes.at(-1), { value: 8, now: 400 });
});

test("sustained repeated selection leaves headroom under WebKit's 100-write windows", () => {
  const f = fixture();
  for (let i = 0; i <= 1800; i++) {
    f.report(i);
    f.advance(33);
  }
  f.advance(400);
  for (const { now } of f.writes) {
    for (const [timeWindow, maxWrites] of [[10_000, 31], [30_000, 81]]) {
      assert.ok(
        f.writes.filter((write) => write.now >= now && write.now <= now + timeWindow).length <=
          maxWrites,
      );
    }
  }
  assert.equal(f.writes.at(-1)?.value, 1800);
});

test("leaving a frame discards its pending write without replenishing the budget", () => {
  const f = fixture();
  for (let i = 0; i < 7; i++) f.report(i);
  f.budget.cancel();
  f.report("next-frame");
  assert.equal(f.writes.length, 6);
  f.advance(400);
  assert.deepEqual(f.writes.slice(6), [{ value: "next-frame", now: 400 }]);
});
