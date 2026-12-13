// Each matrix job has a clean checkout and its own production preview.
// Use the harness plan, locks, environment and time limits without fail-fast.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { acquireLock, launch, localUrl, waitForPreview, revision } from "./harness/runtime.mjs";

const [planFile, index, count] = process.argv.slice(2);
const plan = JSON.parse(readFileSync(planFile, "utf8"));
const cwd = process.cwd();
const sha = revision(cwd, "HEAD");
assert.equal(plan.revision, sha);
assert.deepEqual(plan.unavailableChecks, []);
const checks = plan.checks.filter((check) => check.kind === "browser");
assert.equal(new Set(checks.map((check) => check.id)).size, checks.length);
assert.ok(checks.length >= 67 && checks.some((c) => c.id === "rexonance-heap"));
const shard = Number(index);
const total = Number(count);
assert.ok(Number.isInteger(total) && total > 0 && total <= checks.length);
assert.ok(Number.isInteger(shard) && shard >= 0 && shard < total);
const selected = checks.filter((_, i) => i % total === shard);
const output = join(process.env.RUNNER_TEMP, "browser-results");
mkdirSync(output, { recursive: true });
const base = localUrl(process.env.BASE_URL);
const failed = [];
const unlock = acquireLock(cwd);
try {
  await waitForPreview(base, undefined, 10000, sha);
  for (const check of selected) {
    const dir = join(output, check.id);
    mkdirSync(dir);
    const log = join(dir, "result.log");
    const env = { ...check.env, BASE_URL: base, BASE: base };
    if (check.baseUrlEnv) env[check.baseUrlEnv] = base;
    if (check.artifactDirEnv) env[check.artifactDirEnv] = dir;
    if (check.reportEnv) env[check.reportEnv] = join(dir, "report.json");
    console.log("Running", check.id);
    const result = await launch(check.command, check.args, {
      cwd, env, log, timeoutMs: check.timeoutMs,
    }).done;
    if (result.code !== 0 || result.error || result.timedOut || result.signal) {
      failed.push(check.id);
      console.error("Failure", check.id, result);
      const tail = readFileSync(log, "utf8").slice(-4000);
      for (const line of tail.split(/[\r\n]/)) console.error("  |", line);
    } else {
      console.log("PASS", check.id);
    }
  }
} finally {
  unlock();
}
assert.deepEqual(failed, [], "All required browser checks must pass");
