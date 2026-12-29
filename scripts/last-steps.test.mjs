import assert from "node:assert/strict";
import test from "node:test";
import { createLastSteps } from "./helpers/last-steps.mjs";

test("a passing check prints no steps, a failing one its newest", () => {
  let clock = 0;
  const steps = createLastSteps(() => ++clock);
  assert.equal(steps.line(1), null);
  for (let i = 1; i <= 40; i++) steps.note(`step-${i}`);
  assert.equal(steps.line(0), null);
  assert.equal(steps.line(undefined), null);
  const line = steps.line(1);
  assert.match(line, /^webkit last steps \(ms\): 27 step-27 \| /);
  assert.match(line, / \| 40 step-40$/);
});

test("long steps never push the check's own error out of the CI log", () => {
  const steps = createLastSteps(() => 0);
  for (let i = 1; i <= 14; i++) steps.note(`${i}-${"x".repeat(200)}`);
  const line = steps.line(1);
  assert.ok(line.length <= 1000, String(line.length));
  assert.ok(line.includes(" 14-x") && !line.includes(" 1-x"));
  steps.note("y".repeat(5000));
  assert.equal(steps.line(1).length, 1000);
});
