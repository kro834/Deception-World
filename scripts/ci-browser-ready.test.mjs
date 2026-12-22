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

test("a server error is asked again, a few times at most; a refusal is not", async () => {
  const { readJobs } = await import("./ci-browser-ready.mjs");
  const answers = (...statuses) => {
    let calls = 0;
    const ask = async () => {
      const status = statuses[Math.min(calls++, statuses.length - 1)];
      if (!status) throw new Error("socket closed");
      return { ok: status === 200, status, json: async () => ({ jobs: ["job"] }) };
    };
    return { ask, pause: async () => {}, calls: () => calls };
  };
  const passing = answers(502, 0, 200);
  assert.deepEqual(await readJobs("url", "token", passing), ["job"]);
  assert.equal(passing.calls(), 3);
  const down = answers(502);
  await assert.rejects(readJobs("url", "token", down), /HTTP 502/);
  assert.equal(down.calls(), 5);
  const refused = answers(403);
  await assert.rejects(readJobs("url", "token", refused), /HTTP 403/);
  assert.equal(refused.calls(), 1);
});
