import assert from "node:assert/strict";
import test from "node:test";
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { git } from "./harness/runtime.mjs";

// Exercise the real CLI/report/exit path with recorded observations. No browser,
// network, builds or source mutations are needed to test the publication gate.
test("compare fails closed on condition problems and preserves evidence and explicit partial modes", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "dw-harness-comparison-gate-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, "scripts"));
  await cp("scripts/harness.mjs", join(root, "scripts/harness.mjs"));
  await cp("scripts/harness", join(root, "scripts/harness"), { recursive: true });
  await symlink(resolve("node_modules"), join(root, "node_modules"), "dir");
  await writeFile(join(root, ".gitignore"), "node_modules\nartifacts\n");
  const runtimePath = join(root, "scripts/harness/runtime.mjs");
  const runtime = (await readFile(runtimePath, "utf8")).replace(
    "export async function waitForPreview(",
    "async function unusedWaitForPreview(",
  );
  await writeFile(
    runtimePath,
    `${runtime}\nexport async function waitForPreview(url, handle, timeout, expectedSha) { return { sha: expectedSha ?? "a".repeat(40) }; }\n`,
  );
  await writeFile(
    join(root, "scripts/harness/browser-probe.mjs"),
    `
    import { mkdir, writeFile } from "node:fs/promises";
    import { join } from "node:path";
    import sharp from "sharp";
    const args = Object.fromEntries(Array.from({ length: (process.argv.length - 2) / 2 }, (_, i) => [process.argv[2 + i * 2], process.argv[3 + i * 2]]));
    const output = args["--output"];
    const scenario = args["--routes"];
    await mkdir(output, { recursive: true });
    if (scenario === "/no-record") process.exit(0);
    if (scenario === "/launch-error") process.exit(1);
    const conditions = { worldEffects: null, savedRenderQuality: null, storageReadable: true, historyReadable: true, devicePixelRatio: 1, reducedMotion: false };
    const sides = args["--baseline-url"] ? ["baseline", "candidate"] : ["candidate"];
    const runs = [];
    for (const side of sides) {
      const observed = { ...conditions };
      if (side === "candidate" && scenario === "/different") observed.worldEffects = "economy";
      const after = { ...observed };
      if (side === "candidate" && scenario === "/changed") after.devicePixelRatio = 2;
      const screenshot = side + ".png";
      const png = await sharp({ create: { width: scenario === "/different-dimensions" && side === "candidate" ? 2 : 1, height: 1, channels: 4, background: "#000" } }).png().toBuffer();
      let image = png;
      if (side === "candidate" && scenario === "/not-png") image = Buffer.from("not a PNG");
      if (side === "candidate" && scenario === "/truncated-png") {
        image = png.subarray(0, png.indexOf("IDAT") + 6);
        if ((await sharp(image).metadata()).format !== "png") throw new Error("Invalid truncation fixture");
      }
      if (side === "candidate" && scenario === "/missing-png-end") image = png.subarray(0, -12);
      if (side === "candidate" && scenario === "/corrupt-png-pixels") image[image.indexOf("IDAT") + 9] ^= 0xff;
      await writeFile(join(output, screenshot), image);
      runs.push({ engine: "webkit", profile: "phone", route: scenario, sample: 1, side, status: "passed", conditions: scenario === "/missing" ? undefined : observed, conditionsAfter: after, screenshot, metrics: { frame: { p95Ms: 20 }, longTasks: { supported: false, entries: [] } } });
    }
    if (scenario === "/diff-write-failure") await mkdir(join(output, "visual-diff-0001.png"));
    if (scenario === "/duplicate") runs.push(runs[0]);
    if (scenario === "/failed-side") runs[0].status = "failed";
    if (scenario === "/no-timing") delete runs[0].metrics.frame.p95Ms;
    if (scenario === "/same-file") runs[1].screenshot = runs[0].screenshot;
    if (scenario === "/no-file") runs[0].screenshot = "gone.png";
    if (scenario === "/bad-row") runs.push(null);
    if (scenario === "/bad-scenes") runs[0].sceneScreenshots = {};
    if (scenario === "/bad-long-tasks") runs[0].metrics.longTasks = { supported: true };
    const evidence = { status: "passed", runs: scenario === "/bad-runs" ? {} : runs };
    await writeFile(join(output, "probe.json"), scenario === "/truncated" ? "{" : JSON.stringify(evidence));
  `,
  );
  git(root, ["init", "-q"]);
  git(root, ["config", "user.name", "Harness test"]);
  git(root, ["config", "user.email", "harness@example.invalid"]);
  git(root, ["add", "."]);
  git(root, ["commit", "-qm", "fixture"]);

  // A missing heap verifier must be visible for both automatic and explicit selection.
  const heap = "scripts/verify-rexonance-heap.mjs";
  const neverRun = 'throw new Error("Browser checks must not run in this fixture");';
  await writeFile(join(root, "scripts/verify-rexonance-operability.mjs"), neverRun);
  for (const mode of ["plan", "run", "compare"]) {
    const output = join(root, "artifacts", `missing-heap-${mode}`);
    const selection = mode === "run" ? [heap] : ["docs/example.md", "--memory"];
    const child = spawnSync(
      process.execPath,
      [
        "scripts/harness.mjs", mode, "--base-ref", "HEAD", "--files", ...selection,
        "--no-browser", "--output", output,
      ],
      { cwd: root, encoding: "utf8", timeout: 10000 },
    );
    assert.equal(child.status, mode === "plan" ? 0 : 1, child.stderr);
    const report = mode === "plan"
      ? JSON.parse(child.stdout)
      : JSON.parse(await readFile(join(output, "report.json"), "utf8"));
    assert.deepEqual(report.unavailableChecks.map((check) => check.script), [heap]);
    if (mode !== "plan") {
      assert.equal(report.status, "failed");
      assert.equal(report.coverage.memory, "blocked");
      assert.equal(report.checks.filter((check) => check.id === "rexonance-heap").length, 1);
      assert.ok(report.checks.every((check) => check.status === "blocked"));
    }
  }
  await writeFile(join(root, heap), neverRun);
  const scenarios = [
    { route: "/different", status: "failed", reason: /conditions differ/ },
    { route: "/missing", status: "failed", reason: /conditions are missing/ },
    { route: "/changed", status: "failed", reason: /conditions changed/ },
    { route: "/matching", status: "passed" },
    { route: "/different", flags: ["--reuse-build"], status: "partial" },
    { route: "/different", flags: ["--no-browser"], status: "partial" },
    { route: "/matching", mode: "run", flags: ["--probe"], status: "passed" },
    { route: "/no-record", mode: "run", flags: ["--probe"], status: "failed" },
    { route: "/launch-error", status: "failed" },
    { route: "/duplicate", status: "failed" },
    { route: "/failed-side", status: "failed" },
    ...["/no-timing", "/same-file", "/no-file", "/bad-row", "/bad-runs", "/bad-scenes", "/bad-long-tasks", "/truncated"]
      .map((route) => ({ route, status: "failed" })),
    { route: "/missing-pair", samples: 2, status: "failed" },
    { route: "/skipped", mode: "run", flags: ["--probe", "--memory", "--no-browser"], status: "partial" },
  ];
  async function checkScenario(index, scenario) {
    const mode = scenario.mode ?? "compare";
    const output = join(root, "artifacts", String(index));
    const args = [
      "scripts/harness.mjs",
      mode,
      "--base-ref",
      "HEAD",
      "--files",
      "docs/example.md",
      "--base-url",
      "http://127.0.0.1:12345",
      "--routes",
      scenario.route,
      "--engines",
      "webkit",
      "--profiles",
      "phone",
      "--samples",
      String(scenario.samples ?? 1),
      "--output",
      output,
      ...(scenario.flags ?? []),
    ];
    if (mode === "compare") args.push("--baseline-url", "http://127.0.0.1:12346");
    const child = spawnSync(process.execPath, args, {
      cwd: root,
      encoding: "utf8",
      timeout: 10000,
    });
    assert.equal(
      child.status,
      scenario.status === "failed" ? 1 : 0,
      `${JSON.stringify(scenario)}\n${child.stderr}`,
    );
    const report = JSON.parse(await readFile(join(output, "report.json"), "utf8"));
    assert.equal(report.status, scenario.status);
    const html = await readFile(join(output, "report.html"), "utf8");
    assert.ok(!Object.values(report.coverage).includes("pending"), scenario.route);
    const probe = report.checks.find((check) => check.id === "browser-probe");
    if (scenario.flags?.includes("--no-browser")) {
      assert.equal(probe.status, "skipped");
      assert.equal(report.coverage.comparison, "skipped");
      if (scenario.flags.includes("--memory")) assert.equal(report.coverage.memory, "skipped");
    }
    if (scenario.status === "failed" && !scenario.reason) {
      assert.equal(report.coverage.browser, "failed", scenario.route);
      assert.equal(report.coverage.comparison, "failed", scenario.route);
      assert.equal(probe.status, "failed", scenario.route);
      assert.notEqual(report.comparisonConditions?.status, "matched", scenario.route);
      assert.ok(!report.comparisons?.some(({ delta }) => delta != null), scenario.route);
      assert.match(html, /browser-probe/);
    }
    if (scenario.reason) {
      assert.match(report.errors.join("\n"), scenario.reason);
      assert.match(html, scenario.reason);
      assert.match(report.coverage.comparison, /^not-comparable/);
      assert.ok((await readFile(join(output, "probe/candidate.png"))).length > 0);
      assert.ok((await readFile(join(output, "probe/probe.json"))).length > 0);
    }
    if (scenario.invalidImage) {
      assert.match(report.errors.join("\n"), /Invalid browser screenshot: candidate\.png/);
      assert.ok((await readFile(join(output, "probe/candidate.png"))).length > 0);
      assert.ok((await readFile(join(output, "probe/probe.json"))).length > 0);
    }
    if (scenario.visualStatus)
      assert.equal(report.visualComparisons[0].status, scenario.visualStatus);
    if (scenario.status === "passed" && mode === "compare") {
      assert.equal(report.coverage.comparison, "passed");
      assert.equal(
        report.comparisons.find((row) => row.metric === "longTaskTotal").assessment,
        "not-comparable",
      );
    }
  }
  for (const [index, scenario] of scenarios.entries()) await checkScenario(index, scenario);
  const imageScenarios = [
    { route: "/not-png", status: "failed", invalidImage: true },
    { route: "/truncated-png", status: "failed", invalidImage: true },
    { route: "/missing-png-end", status: "failed", invalidImage: true },
    { route: "/corrupt-png-pixels", status: "failed", invalidImage: true },
    { route: "/not-png", mode: "run", flags: ["--probe"], status: "failed", invalidImage: true },
    { route: "/different-dimensions", status: "passed", visualStatus: "dimension-mismatch" },
    { route: "/diff-write-failure", status: "passed", visualStatus: "error" },
  ];
  for (const [index, scenario] of imageScenarios.entries())
    await t.test(`${scenario.mode ?? "compare"} ${scenario.route}`, () =>
      checkScenario(scenarios.length + index, scenario),
    );
});
