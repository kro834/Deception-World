import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, rm, writeFile, readFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import {
  localUrl,
  localEnvironment,
  launch,
  waitForPreview,
  git,
  changedFiles,
  revision,
  acquireLock,
  browserChannel,
} from "./harness/runtime.mjs";
import { parseArgs } from "./harness.mjs";
import { compareMetrics, reportHtml } from "./harness/report.mjs";

test("only credential-free loopback origins are accepted", () => {
  assert.equal(localUrl("http://127.0.0.1:8123/"), "http://127.0.0.1:8123");
  for (const url of [
    "https://deception-world.vercel.app",
    "http://localhost.evil.test",
    "http://user:secret@localhost",
    "file:///tmp/x",
    "http://localhost/a",
    "http://localhost/?token=secret",
  ])
    assert.throws(() => localUrl(url));
});
test("execution strips ambient secrets and disables destructive migrations", () => {
  const env = localEnvironment(
    {},
    {
      PATH: "/bin",
      DATABASE_URL: "private",
      VERCEL_TOKEN: "secret",
      NODE_OPTIONS: "--require bad",
      PW_BROWSER_CHANNEL: "chrome",
    },
  );
  assert.equal(env.PATH, "/bin");
  assert.equal(env.DATABASE_URL, "");
  assert.equal(env.APPLY_DESTRUCTIVE_MIGRATIONS, "0");
  assert.equal(env.VERCEL_TOKEN, undefined);
  assert.equal(env.NODE_OPTIONS, undefined);
});
test("only the explicit Chromium channel overrides Chrome", () => {
  for (const value of [undefined, "", "chrome", "chrome-beta", "webkit"])
    assert.equal(browserChannel({ PW_BROWSER_CHANNEL: value }), "chrome");
  assert.equal(browserChannel({ PW_BROWSER_CHANNEL: "chromium" }), "chromium");
});
test("arguments reject unknown/missing options, invalid targets and invalid samples", () => {
  assert.equal(parseArgs(["compare", "--samples", "2"]).mode, "compare");
  assert.equal(parseArgs(["run"])["timeout-scale"], "1");
  assert.equal(parseArgs(["plan", "--timeout-scale", "4"])["timeout-scale"], "4");
  for (const args of [
    ["deploy"],
    ["--unknown"],
    ["--output"],
    ["--samples", "0"],
    ["--samples", "1.5"],
    ["--timeout-scale", "0"],
    ["--timeout-scale", "1.5"],
    ["--timeout-scale", "5"],
    ["--timeout-scale", "Infinity"],
    ["--engines", "chromium,chromium"],
    ["--profiles", "phone,phone"],
    ["--routes", "/world,/world"],
    ["--routes", "/world,"],
    ["--routes", "/world, /search"],
    ["--routes", "//other.invalid/"],
    ["--routes", "/\\other.invalid/"],
    ["--routes", "/\t/other.invalid/"],
    ["--files", ",,"],
    ["--files", "src/a.ts,  "],
    ["--files", "src/a.ts,src/a.ts"],
    ["--files", "src/a.ts", "--files", "docs/example.md"],
    ["--routes", "/world", "--routes", "/search"],
    ["--no-browser", "--no-browser"],
    ["--base-url", "https://example.com"],
    ["--baseline-ref", "main", "--baseline-url", "http://localhost:3000"],
  ])
    assert.throws(() => parseArgs(args));
});
test("explicit file names, query strings and fragments survive argument validation", () => {
  const files = " leading space.md,src/file name.ts";
  const routes = "/,/?opening=1,/world#records";
  const options = parseArgs(["plan", "--probe", "--files", files, "--routes", routes]);
  assert.equal(options.files, files);
  assert.equal(options.routes, routes);
});
test(
  "process timeout is a failure and child output is retained",
  { timeout: 15_000 },
  async (t) => {
    const temp = await mkdtemp(join(tmpdir(), "harness-test-"));
    t.after(() => rm(temp, { recursive: true, force: true }));
    const log = join(temp, "child.log");
    // Let the real child boot under load before advancing only the parent's
    // timeout. The child also has a real-time fallback if the assertion fails.
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const handle = launch(
      process.execPath,
      ["-e", "console.log('started');setTimeout(()=>{},10000)"],
      { cwd: temp, log, timeoutMs: 300 },
    );
    t.after(handle.stop);
    await once(handle.child.stdout, "data", { signal: t.signal });
    t.mock.timers.tick(300);
    const result = await handle.done;
    assert.equal(result.timedOut, true);
    assert.notEqual(result.code, 0);
    assert.match(await readFile(log, "utf8"), /started/);
  },
);
test(
  "interrupting preview readiness cancels an in-flight request without retrying",
  { timeout: 5_000 },
  async (t) => {
    const controller = new AbortController();
    const reason = new Error("Harness interrupted");
    const fetch = t.mock.method(
      globalThis,
      "fetch",
      (_url, { signal }) =>
        new Promise((_, reject) => {
          signal.addEventListener("abort", () => reject(signal.reason), { once: true });
        }),
    );
    const ready = waitForPreview(
      "http://127.0.0.1:8082",
      undefined,
      10_000,
      undefined,
      controller.signal,
    );
    controller.abort(reason);
    await assert.rejects(ready, (error) => error === reason);
    assert.equal(fetch.mock.callCount(), 1);
    assert.equal(fetch.mock.calls[0].arguments[1].signal.reason, reason);
  },
);
test("Git discovery includes committed, staged, unstaged and untracked changes with literal names", async () => {
  const temp = await mkdtemp(join(tmpdir(), "harness-git-"));
  try {
    git(temp, ["init", "-q"]);
    git(temp, ["config", "user.name", "Harness test"]);
    git(temp, ["config", "user.email", "harness@example.invalid"]);
    await writeFile(join(temp, "base.txt"), "base");
    git(temp, ["add", "."]);
    git(temp, ["commit", "-qm", "base"]);
    const base = revision(temp, "HEAD");
    await writeFile(join(temp, "committed.txt"), "a");
    git(temp, ["add", "."]);
    git(temp, ["commit", "-qm", "candidate"]);
    await writeFile(join(temp, "staged.txt"), "a");
    git(temp, ["add", "."]);
    await writeFile(join(temp, "base.txt"), "changed");
    await writeFile(join(temp, "literal $(no shell).txt"), "x");
    assert.deepEqual(changedFiles(temp, base).files, [
      "base.txt",
      "committed.txt",
      "literal $(no shell).txt",
      "staged.txt",
    ]);
    assert.throws(() => revision(temp, "--all"));
    const release = acquireLock(temp);
    assert.throws(() => acquireLock(temp), /Another harness/);
    release();
    acquireLock(temp)();
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
});
test("comparison pairs identical conditions and reports unsupported samples honestly", () => {
  const observed = {
    worldEffects: null,
    savedRenderQuality: null,
    storageReadable: true,
    historyReadable: true,
    devicePixelRatio: 1,
    reducedMotion: false,
  };
  const base = {
    conditions: observed,
    conditionsAfter: observed,
    engine: "webkit",
    profile: "phone",
    route: "/world",
    status: "passed",
    metrics: { frame: { p95Ms: 20 }, longTasks: { supported: false, entries: [] } },
  };
  const results = compareMetrics({
    runs: [
      { ...base, side: "baseline" },
      { ...base, side: "candidate", metrics: { ...base.metrics, frame: { p95Ms: 24 } } },
    ],
  });
  assert.equal(results.find((r) => r.metric === "frameP95").delta, 4);
  const delayed = compareMetrics({
    runs: [
      {
        ...base,
        side: "baseline",
        metrics: { ...base.metrics, frame: { firstFrameDelayMs: 12, p95Ms: 20 } },
      },
      {
        ...base,
        side: "candidate",
        metrics: { ...base.metrics, frame: { firstFrameDelayMs: 1600, p95Ms: 20 } },
      },
    ],
  });
  assert.equal(delayed.find((r) => r.metric === "firstFrameDelay").delta, 1588);
  assert.equal(delayed.find((r) => r.metric === "frameP95").delta, 0);
  assert.equal(results.find((r) => r.metric === "longTaskTotal").baselineSamples, 0);
  assert.equal(results.find((r) => r.metric === "longTaskTotal").assessment, "not-comparable");
  assert.equal(
    compareMetrics({ runs: [{ ...base, side: "candidate" }] }).find((r) => r.metric === "frameP95")
      .baseline,
    null,
  );
});
test("HTML report escapes log-derived values and rejects unsafe artifact links", () => {
  const html = reportHtml({
    status: "failed",
    checks: [{ id: "<script>alert(1)</script>", log: "javascript:bad", status: "failed" }],
    warnings: ["<img onerror=bad>"],
  });
  assert.ok(!html.includes("<script>"));
  assert.ok(!html.includes('href="javascript:'));
  assert.match(html, /&lt;script&gt;/);
});

test("HTML report labels the failed check and leaves blocked rows without a log", () => {
  const html = reportHtml({
    status: "failed",
    checks: [
      { id: "lint", status: "failed", reason: "Full run", timedOut: true, log: "logs/lint.log" },
      { id: "test", status: "blocked", reason: "Earlier failure" },
      { id: "probe", status: "failed", error: "missing <evidence>", reason: "Probe requested" },
    ],
  });
  assert.match(html, /href="logs\/lint\.log">ログ<\/a><\/td><td>時間切れ/);
  assert.match(html, /<td>blocked<\/td><td><\/td><td>—<\/td><td>Earlier failure/);
  assert.match(html, /missing &lt;evidence&gt;/);
});

test("metric deltas compare only finite values from the same observations", () => {
  const conditions = {
    worldEffects: null, savedRenderQuality: null, storageReadable: true, historyReadable: true,
    devicePixelRatio: 1, reducedMotion: false,
  };
  const run = (side, sample, p95Ms) => ({
    engine: "chromium", profile: "phone", route: "/world", status: "passed",
    side, sample, conditions, conditionsAfter: conditions, metrics: { frame: { p95Ms } },
  });
  const metric = (runs) => compareMetrics({ runs }).find((row) => row.metric === "frameP95");
  const disjoint = [
    run("baseline", 1, 32), run("candidate", 1, null),
    run("baseline", 2, null), run("candidate", 2, 15),
  ];
  assert.equal(metric(disjoint).delta, null);
  assert.equal(metric(disjoint).assessment, "not-comparable");
  const mixed = metric([...disjoint, run("baseline", 3, 22), run("candidate", 3, 25)]);
  assert.equal(mixed.delta, 3);
  assert.equal(mixed.baselineSamples, 1);
  assert.equal(mixed.candidateSamples, 1);
  assert.equal(metric([run("baseline", 1, 20), run("candidate", 1, 21), run("candidate", 1, 22)]).delta, null);
});

test("condition mismatches and missing observations cannot produce performance deltas", () => {
  const observed = {
    worldEffects: null,
    savedRenderQuality: null,
    storageReadable: true,
    historyReadable: true,
    devicePixelRatio: 1,
    reducedMotion: false,
  };
  const baseline = {
    engine: "chromium",
    profile: "phone",
    route: "/world",
    sample: 1,
    side: "baseline",
    status: "passed",
    conditions: observed,
    conditionsAfter: observed,
    metrics: { frame: { p95Ms: 20 } },
  };
  const candidate = {
    ...baseline,
    side: "candidate",
    conditions: { ...observed, worldEffects: "economy" },
    conditionsAfter: { ...observed, worldEffects: "economy" },
    metrics: { frame: { p95Ms: 10 } },
  };
  for (const changed of [candidate, { ...candidate, conditions: undefined }]) {
    const row = compareMetrics({ runs: [baseline, changed] }).find(
      (row) => row.metric === "frameP95",
    );
    assert.equal(row.assessment, "not-comparable");
    assert.equal(row.delta, null);
    assert.match(row.reason, /conditions/);
    const html = reportHtml({ comparisons: [row] });
    assert.ok(html.includes(row.reason));
    assert.ok(!html.includes("同一画質"));
  }
});
