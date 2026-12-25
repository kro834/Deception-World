// Each matrix job has a clean checkout and its own production preview.
// Use the harness plan, locks, environment and time limits without fail-fast.
import { dreamStageProfiles, metaEntryCases } from "./browser-case-groups.mjs";
import assert from "node:assert/strict";
import { appendFileSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { acquireLock, checkArgs, launch, localUrl, waitForPreview, revision } from "./harness/runtime.mjs";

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
// The eight independent Chrome contexts share one wall-clock budget. Their
// time envelope is checked by the next job, including any runner start skew.
const rx = checks.find((check) => check.id === "verify-rexonance-operability");
assert.ok(rx && rx.timeoutMs === 180000);
const profiles = ["desktop", "laptop-breakpoint", "tablet-breakpoint", "fold-cover",
  "phone-390", "tablet-portrait", "reduced-motion", "forced-colors"];
assert.ok(total >= profiles.length);
const source = readFileSync(rx.args[0], "utf8").split("const profiles = [")[1].split("];")[0];
assert.deepEqual(Array.from(source.matchAll(/name: "([^"]+)"/g), (m) => m[1]), profiles);
// The remaining four runners start two independent suites in pairs. Keep
// the original suite deadline across both halves, including runner skew.
assert.equal(total, 12);
const split = [
  { id: "verify-dream-chapter-stage", key: "dream", filter: "CASES", count: 7,
    names: dreamStageProfiles.map(([name]) => name) },
  { id: "verify-meta-unitas-entry", key: "meta", filter: "ENTRY_CASE", count: 9,
    names: metaEntryCases },
];
const selected = checks.filter((check, i) =>
  check !== rx && !split.some(suite => suite.id === check.id) && i % total === shard);
const slot = shard - profiles.length;
const suite = split[Math.floor(slot / 2)];
let partition;
if (suite) {
  const check = checks.find(check => check.id === suite.id);
  assert.equal(check.timeoutMs, 180000);
  const names = suite.names;
  assert.equal(names.length, suite.count);
  assert.equal(new Set(names).size, suite.count);
  partition = names.filter((_, i) => i % 2 === slot % 2);
  selected.unshift(check);
}
if (profiles[shard]) selected.unshift(rx);
// The deadline job times each attempt by itself when only some shards rerun.
const attempt = process.env.GITHUB_RUN_ATTEMPT;
assert.match(attempt, /^[1-9]\d*$/);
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
    if (check.id === suite?.id) env[suite.filter] = partition.join(",");
    if (check === rx) env.PW_PROFILE = profiles[shard];
    console.log("Running", check.id, env.PW_PROFILE || "");
    const start = Date.now();
    const result = await launch(check.command, checkArgs(check, cwd), {
      cwd, env, log, timeoutMs: check.timeoutMs,
    }).done;
    if (result.code !== 0 || result.error || result.timedOut || result.signal) {
      failed.push(check.id);
      console.error("Failure", check.id, result);
      const outputText = readFileSync(log, "utf8");
      for (const match of outputText.matchAll(/^FAIL .+|^Site health stall .+|^webkit wait ran out: .+|"status": "fail",\s*"error": .+/gm))
        console.error("  |", match[0].slice(0, 1000));
      const tail = outputText.slice(-4000);
      for (const line of tail.split(/[\r\n]/)) console.error("  |", line);
    } else {
      if (check.id === suite?.id) {
        const end = Date.now();
        const report = JSON.parse(readFileSync(join(dir, "report.json"), "utf8"));
        assert.deepEqual(report.results.map(r => [r.name, r.status]), partition.map(name => [name, "PASS"]));
        appendFileSync(process.env.GITHUB_OUTPUT, `${suite.key}${slot % 2}=${start},${end},${attempt}\n`);
        console.log("PASS", partition, start, end);
      }
      if (check === rx) {
        const end = Date.now();
        const label = "PASS chromium/" + profiles[shard] + ":";
        assert.ok(readFileSync(log, "utf8").includes(label), label);
        appendFileSync(process.env.GITHUB_OUTPUT, `rx${shard}=${start},${end},${attempt}\n`);
        console.log(label, start, end);
      }
      console.log("PASS", check.id);
    }
  }
} finally {
  unlock();
}
assert.deepEqual(failed, [], "All required browser checks must pass");
