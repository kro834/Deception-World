import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";

const workflow = readFileSync(new URL("../.github/workflows/deploy-main.yml", import.meta.url), "utf8");
const script = /\n {10}node <<'JS'\n([\s\S]+?)\n {10}JS\n/.exec(workflow)[1];
const deadline = (results) => {
  const run = spawnSync(process.execPath, ["-"], {
    input: script, encoding: "utf8", env: { ...process.env, RESULTS: JSON.stringify(results) },
  });
  return { ok: run.status === 0, output: run.stdout + run.stderr };
};

// Run 50009218104: all partitions passed in attempt 1 except shard 0, which
// passed when it ran again 23 minutes later. Times are from its log.
const times = {
  rx0: [1797497256936, 1797497295369], rx1: [1797495843493, 1797495880603],
  rx2: [1797495839263, 1797495886687], rx3: [1797495838930, 1797495879106],
  rx4: [1797495838609, 1797495881932], rx5: [1797495840732, 1797495874127],
  rx6: [1797495843142, 1797495869775], rx7: [1797495838375, 1797495864751],
  dream0: [1797495829857, 1797495961309], dream1: [1797495831785, 1797495942272],
  meta0: [1797495817390, 1797495967240], meta1: [1797495821666, 1797495894499],
  // Synthetic synchronized Teloboros pair, both within the original window.
  teloboros0: [1797495820000, 1797495920000], teloboros1: [1797495821000, 1797495951000],
};
const outputs = (rerun = []) => Object.fromEntries(
  Object.entries(times).map(([key, span]) => [key, [...span, rerun.includes(key) ? 2 : 1].join(",")]),
);

test("a rerun of one shard keeps the browser suites that already met the deadline", () => {
  const { ok, output } = deadline(outputs(["rx0"]));
  assert.ok(ok, output);
  assert.match(output, /rx 7 of 8 partitions took 48312 ms in attempt 1/);
  assert.match(output, /rx 1 of 8 partitions took 38433 ms in attempt 2/);
});

test("each suite still has 180 seconds in every attempt, runner start skew included", () => {
  // The same times as one attempt: its runners started 23 minutes apart.
  assert.equal(deadline(outputs()).ok, false);
  const together = { ...outputs(["rx0"]), dream0: "1797495829857,1797496009857,1" };
  assert.equal(deadline(together).ok, true);
  assert.equal(deadline({ ...together, dream1: "1797495829856,1797495942272,1" }).ok, false);
  assert.equal(deadline({ ...together, rx0: "1797497256936,1797497436937,2" }).ok, false);
  assert.equal(deadline({ ...together, teloboros1: "1797495821000,1797496000001,1" }).ok, false,
    "each Teloboros engine is under 180s, but their complete span exceeds it");
  assert.equal(deadline({ ...together, teloboros1: "1797495821000,1797496000000,1" }).ok, true);
  assert.equal(deadline({ ...together, teloboros0: undefined }).ok, false);
  assert.equal(deadline({ ...together, teloboros1: undefined }).ok, false);
  assert.equal(deadline({ ...together, teloboros1: "1797495821000,1797495951000,2" }).ok, false,
    "both Teloboros engines must pass in the same attempt");
  assert.equal(deadline({ ...together, teloboros0: "1797495820000,1797495920000,2",
    teloboros1: "1797495821000,1797495951000,2" }).ok, true);
  for (const value of [undefined, "", "1797495829857,1797495961309", "1797495829857,1797495829857,1"])
    assert.equal(deadline({ ...together, meta1: value }).ok, false, String(value));
});

test("every timed partition names its attempt", () => {
  const checks = readFileSync(new URL("./ci-browser-checks.mjs", import.meta.url), "utf8");
  const written = checks.match(/appendFileSync\(process\.env\.GITHUB_OUTPUT,.+/g);
  assert.equal(written.length, 2);
  for (const line of written) assert.match(line, /=\$\{start\},\$\{end\},\$\{attempt\}\\n/);
  assert.match(checks, /const attempt = process\.env\.GITHUB_RUN_ATTEMPT;/);
});

test("both independent Teloboros engine partitions must complete the full verifier", async () => {
  const { assertTeloborosEnginePass, browserShardCount, partitionBrowserChecks, selectTeloborosAssemblyProfiles,
    splitBrowserSuites, rexonanceCiProfiles } = await import("./browser-case-groups.mjs");
  const { planChecks } = await import("./harness/selection.mjs");
  const files = readdirSync(new URL("../src", import.meta.url), { recursive: true })
    .filter(file => /\.(?:[jt]sx?|css)$/.test(file)).map(file => "src/" + file);
  const plan = planChecks({ files, full: true });
  const checks = plan.checks.filter(check => check.kind === "browser");
  const parts = Array.from({ length: browserShardCount }, (_, i) => partitionBrowserChecks(checks, i, browserShardCount));
  assert.equal(browserShardCount, 14);
  assert.deepEqual(parts.slice(12).map(p => p.partition), [["chrome"], ["webkit"]]);
  assert.ok(parts.slice(12).every(p => p.selected[0].id === "verify-teloboros-assembly" && p.selected[0].timeoutMs === 180000));
  for (const check of checks) {
    const count = check.id === "verify-rexonance-operability" ? rexonanceCiProfiles.length
      : splitBrowserSuites.some(s => s.id === check.id) ? 2 : 1;
    assert.equal(parts.flatMap(p => p.selected).filter(c => c === check).length, count, check.id);
  }
  assert.deepEqual(selectTeloborosAssemblyProfiles().map(([name, , w, h]) => [name,w,h]), [["chrome",320,568],["webkit",390,844]]);
  for (const engine of ["chrome","webkit"]) assert.deepEqual(selectTeloborosAssemblyProfiles(engine).map(p => p[0]), [engine]);
  for (const engine of ["", "chromium", "bogus"]) assert.throws(() => selectTeloborosAssemblyProfiles(engine));
  const marker = (engine) => engine + " passed: pinned controls, distinct Max and Ultra assembly, reversible Ultra scrubbing, live reduced motion, art-exact end, close-up return, scroll pixel reversal, no cell atlas and static document; skin live";
  assert.doesNotThrow(() => assertTeloborosEnginePass(marker("chrome"), "chrome"));
  assert.doesNotThrow(() => assertTeloborosEnginePass(marker("webkit"), "webkit"));
  for (const output of ["", marker("webkit"), marker("chrome") + "\n" + marker("webkit"), marker("chrome") + "\n" + marker("chrome")])
    assert.throws(() => assertTeloborosEnginePass(output, "chrome"));
});
