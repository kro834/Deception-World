import assert from "node:assert/strict";
import test from "node:test";
import { waitingFor } from "./ci-browser-ready.mjs";

test("preparation waits for exactly the eight Rexonance, two Dream or two Meta shards", () => {
  const jobs = Array.from({ length: 12 }, (_, i) => ({
    name: `browser-matrix (${i})`,
    status: "in_progress",
    steps: [{ name: "Prepare browser build", conclusion: "success" }],
  }));
  for (let i = 0; i < 12; i++) assert.deepEqual(waitingFor(jobs, i), []);
  jobs[3].steps[0].conclusion = null;
  jobs[8].steps = [];
  jobs.pop();
  for (let i = 0; i < 8; i++) assert.deepEqual(waitingFor(jobs, i), [3]);
  assert.deepEqual(waitingFor(jobs, 9), [8]);
  assert.deepEqual(waitingFor(jobs, 10), [11]);
  jobs[3].status = "completed";
  jobs[3].conclusion = "failure";
  assert.throws(() => waitingFor(jobs, 1), /failed/);
  assert.throws(() => waitingFor(jobs, 12), /Unknown/);
});
