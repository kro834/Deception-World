#!/usr/bin/env node
import { mkdir, readFile, mkdtemp, symlink, rm, readdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { planChecks } from "./harness/selection.mjs";
import { assertCurrentDependencies } from "./harness/dependencies.mjs";
import { probeTimeoutMs } from "./harness/probe-runtime.mjs";
import { isWorkspaceFile, prepareWorkspace } from "./harness/workspace.mjs";
import {
  localUrl,
  git,
  revision,
  changedFiles,
  acquireLock,
  browserChannel,
  checkArgs,
  launch,
  freePort,
  waitForPreview,
} from "./harness/runtime.mjs";
import { compareMetrics, writeReport } from "./harness/report.mjs";
import {
  assessProbeConditions,
  assertCompleteProbe,
  parseProbe,
  assertRequiredComparison,
} from "./harness/comparison-conditions.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
export function parseArgs(args) {
  const flags = new Set(["full", "probe", "memory", "no-browser", "reuse-build", "help"]);
  const values = new Set([
    "base-ref",
    "baseline-ref",
    "base-url",
    "baseline-url",
    "files",
    "output",
    "profiles",
    "engines",
    "samples",
    "timeout-scale",
    "routes",
    "scene",
  ]);
  const options = {
    mode: "run",
    "base-ref": "origin/main",
    profiles: "phone,desktop",
    engines: "chromium,webkit",
    samples: "3",
    "timeout-scale": "1",
    scene: "hero",
  };
  if (args[0] && !args[0].startsWith("--")) options.mode = args.shift();
  if (!["plan", "run", "compare"].includes(options.mode))
    throw new Error("Expected plan, run or compare");
  const seen = new Set();
  for (let i = 0; i < args.length; i++) {
    const key = args[i].replace(/^--/, "");
    if (args[i] !== `--${key}` || (!flags.has(key) && !values.has(key)))
      throw new Error(`Unknown option ${args[i]}`);
    if (seen.has(key)) throw new Error(`Duplicate option --${key}`);
    seen.add(key);
    if (flags.has(key)) options[key] = true;
    else {
      if (!args[i + 1] || args[i + 1].startsWith("--"))
        throw new Error(`Missing value for --${key}`);
      options[key] = args[++i];
    }
  }
  if (options["base-url"]) options["base-url"] = localUrl(options["base-url"]);
  if (options["baseline-url"]) options["baseline-url"] = localUrl(options["baseline-url"]);
  if (options["baseline-url"] && options["baseline-ref"])
    throw new Error("Choose --baseline-url or --baseline-ref");
  if (
    !Number.isInteger(Number(options.samples)) ||
    Number(options.samples) < 1 ||
    Number(options.samples) > 10
  )
    throw new Error("--samples must be 1..10");
  if (!/^[1-4]$/.test(options["timeout-scale"]))
    throw new Error("--timeout-scale must be an integer from 1 to 4");
  if (!["hero", "transformation"].includes(options.scene)) throw new Error("Unknown --scene");
  if (options.engines.split(",").some((engine) => !["chromium", "webkit"].includes(engine)))
    throw new Error("Unknown --engines");
  const profiles = [
    "phone",
    "desktop",
    "320",
    "phone-landscape",
    "ipad-portrait",
    "ipad-landscape",
    "phone-reduced-motion",
    "desktop-reduced-motion",
  ];
  if (options.profiles.split(",").some((profile) => !profiles.includes(profile)))
    throw new Error("Unknown --profiles");
  for (const name of ["engines", "profiles", "routes", "files"]) {
    if (!options[name]) continue;
    const items = options[name].split(",");
    if (items.some((item) => !item.trim()) || new Set(items).size !== items.length)
      throw new Error(`Expected unique, nonempty --${name} entries`);
  }
  // Validate paths before any builds. Query strings and fragments are meaningful.
  for (const route of options.routes?.split(",") ?? []) {
    if (!route.startsWith("/") || route.startsWith("//") || /[\\\t\r\n]/.test(route))
      throw new Error("Expected same-origin paths beginning with / in --routes");
  }
  return options;
}
const usage = `Deception World development harness
  npm run harness -- plan [--base-ref origin/main] [--files src/example.ts]
  npm run harness -- run [--full] [--probe] [--memory]
  npm run harness -- compare [--baseline-ref origin/main] [--routes /rexonance-saga] [--scene transformation]
Local production previews are built and started automatically. Compare builds an isolated baseline.
--base-url / --baseline-url accept loopback origins only. --reuse-build explicitly reuses a build.
--profiles phone,desktop --engines chromium,webkit --samples 3 --output artifacts/harness/RUN
--timeout-scale 1..4 extends child process deadlines on slow hosts. The default is 1.
--no-browser records partial coverage; it is never a full verification result.
No database migration, publication, model API call, or shared-gallery write is performed.
`;

export async function main(args = process.argv.slice(2)) {
  const options = parseArgs([...args]);
  if (options.help) {
    console.log(usage);
    return 0;
  }
  if (options.mode === "plan") return runHarness(options);
  const scope =
    options["no-browser"] && !options.probe && !options.memory && options.mode === "run"
      ? "worktree"
      : "repository";
  const handles = new Set();
  const controller = new AbortController();
  const interrupt = () => {
    controller.abort(new Error("Harness interrupted"));
    for (const handle of handles) handle.stop();
  };
  process.on("SIGINT", interrupt);
  process.on("SIGTERM", interrupt);
  try {
    const releaseLock = acquireLock(root, { scope });
    try {
      return await runHarness(options, handles, controller.signal);
    } finally {
      releaseLock();
    }
  } finally {
    process.removeListener("SIGINT", interrupt);
    process.removeListener("SIGTERM", interrupt);
  }
}

async function runHarness(options, handles, signal) {
  const change = changedFiles(root, options["base-ref"]);
  const requested = options.files?.split(",") ?? change.files;
  const files = requested.filter(isWorkspaceFile);
  const plan = planChecks({ files, root, full: options.full });
  // Scale process deadlines once at the plan or execution boundary. Keep
  // page actions, sampling windows and preview readiness limits unchanged.
  const timedCheck = (check) => ({
    ...check,
    timeoutMs: Math.min(2 ** 31 - 1, check.timeoutMs * Number(options["timeout-scale"])),
  });
  if (files.length !== requested.length)
    plan.warnings.push("Local environment files were excluded from verification.");
  const currentSha = revision(root, "HEAD");
  const browserChecks = plan.checks.filter((check) => check.kind === "browser");
  const wantsMemory = Boolean(options.memory || plan.areas.includes("rexonance"));
  const heapScript = "scripts/verify-rexonance-heap.mjs";
  if (wantsMemory && !existsSync(join(root, heapScript))) {
    const reason = "Selected browser verifier no longer exists";
    plan.warnings.push(`${reason}: ${heapScript}`);
    plan.unavailableChecks.push({ id: "rexonance-heap", script: heapScript, reason });
  } else if (wantsMemory && !browserChecks.some((c) => c.id === "rexonance-heap"))
    browserChecks.push({
      id: "rexonance-heap",
      kind: "browser",
      command: process.execPath,
      args: [heapScript],
      browsers: [browserChannel()],
      env: { PW_BROWSER_CHANNEL: browserChannel() },
      timeoutMs: 600000,
      reason: options.memory
        ? "Explicit two-warm-up + five-measured-SPA-return forced-GC regression"
        : "Rexonance changed: two-warm-up + five-measured-SPA-return forced-GC regression",
      reportEnv: "HEAP_REPORT",
    });
  const shouldProbe = Boolean(options.probe || options.mode === "compare");
  const needBrowser = browserChecks.length > 0 || shouldProbe;
  const routes =
    options.routes ??
    (options.scene === "transformation"
      ? "/rexonance-saga"
      : plan.probeRoutes.join(",") || "/world,/rexonance-saga");
  if (options.mode === "plan") {
    console.log(
      JSON.stringify(
        {
          ...plan,
          checks: [...plan.checks.filter((c) => c.kind !== "browser"), ...browserChecks].map(timedCheck),
          files,
          baseSha: change.baseSha,
          revision: currentSha,
          browserProbe: shouldProbe,
          probeRoutes: routes.split(","),
        },
        null,
        2,
      ),
    );
    return 0;
  }
  const output = resolve(
    options.output ??
      join(root, "artifacts/harness", new Date().toISOString().replace(/[:.]/g, "-")),
  );
  await mkdir(output, { recursive: true });
  if ((await readdir(output)).length)
    throw new Error(
      `Output directory is not empty: ${output}; choose a fresh directory to preserve evidence.`,
    );
  // Two independent worktrees may name the same --output. Only the process
  // that creates logs may proceed to write a report, including on failure.
  await mkdir(join(output, "logs"));
  const ownedTrees = [];
  let candidateRoot;
  const report = {
    version: 1,
    status: "running",
    startedAt: new Date().toISOString(),
    mode: options.mode,
    revision: currentSha,
    baseSha: change.baseSha,
    files,
    areas: plan.areas,
    probeRoutes: shouldProbe ? routes.split(",") : [],
    unknownFiles: plan.unknownFiles,
    unavailableChecks: plan.unavailableChecks,
    warnings: [...plan.warnings],
    errors: [],
    checks: [],
    coverage: {
      static: "pending",
      browser: options["no-browser"] ? "skipped" : needBrowser ? "pending" : "not-selected",
      comparison: shouldProbe ? "pending" : "not-selected",
      physicalDevices: "unverified",
      gpuResourceRelease: "unverified",
      renderQualityEquivalence: "unverified",
      memory: wantsMemory ? "pending" : "not-selected",
    },
    options: options.files ? { ...options, files: files.join(",") } : options,
  };
  let sequence = 0;
  async function execute(check, cwd = root, env = {}) {
    signal.throwIfAborted();
    const log = `logs/${String(++sequence).padStart(3, "0")}-${check.id.replace(/[^\w-]/g, "_")}.log`;
    const args = checkArgs(check, cwd);
    const row = {
      ...timedCheck(check),
      command: [check.command, ...args],
      env: undefined,
      log,
      status: "running",
      startedAt: new Date().toISOString(),
    };
    report.checks.push(row);
    console.log(`[harness] ${check.id}`);
    const start = Date.now();
    let handle;
    try {
      handle = launch(check.command, args, {
        cwd,
        env: { ...check.env, ...env },
        log: join(output, log),
        timeoutMs: row.timeoutMs,
      });
    } catch (error) {
      Object.assign(row, {
        status: "failed",
        error: error.message,
        durationMs: Date.now() - start,
      });
      throw error;
    }
    handles.add(handle);
    const result = await handle.done;
    handles.delete(handle);
    Object.assign(row, result, {
      durationMs: Date.now() - start,
      status:
        result.code === 0 && !result.error && !result.timedOut && !signal.aborted
          ? "passed"
          : "failed",
    });
    signal.throwIfAborted();
    if (result.error) throw new Error(`${check.id} failed: ${result.error}`);
    if (row.status === "failed")
      throw new Error(`${check.id} ${result.timedOut ? "timed out" : "failed"}; see ${log}`);
    return row;
  }
  async function build(cwd, prefix) {
    await execute(
      {
        id: `${prefix}-assets`,
        command: "npm",
        args: ["run", "prebuild"],
        kind: "gate",
        timeoutMs: 180000,
      },
      cwd,
    );
    await execute(
      {
        id: `${prefix}-build`,
        command: process.execPath,
        args: ["node_modules/vite/bin/vite.js", "build"],
        kind: "gate",
        timeoutMs: 900000,
        reason: "Production build without database migration",
      },
      cwd,
    );
  }
  async function materialize(sha, label, overlay = false) {
    const temp = await mkdtemp(resolve(tmpdir(), `dw-harness-${label}-`));
    const directory = join(temp, "tree");
    const owned = { temp, directory };
    ownedTrees.push(owned);
    signal.throwIfAborted();
    git(root, ["worktree", "add", "--detach", directory, sha]);
    try {
      owned.release = acquireLock(directory, { scope: "worktree" });
    } catch (error) {
      // A concurrent tool may already be using the newly registered tree.
      // Never remove a checkout when we could not establish ownership.
      ownedTrees.pop();
      report.warnings.push(`Temporary worktree left in place after a lock conflict: ${directory}`);
      throw error;
    }
    const workspace = await prepareWorkspace({ root, directory, sha, overlay, signal });
    if (overlay) report.workspace = workspace;
    assertCurrentDependencies(root);
    const sameLock = (await readFile(join(root, "package-lock.json"))).equals(
      await readFile(join(directory, "package-lock.json")),
    );
    if (sameLock && existsSync(join(root, "node_modules")))
      await symlink(resolve(root, "node_modules"), join(directory, "node_modules"), "dir");
    else {
      const config = join(output, "npm-empty-config");
      await writeFile(config, "");
      await execute(
        {
          id: `${label}-dependencies`,
          command: "npm",
          args: ["ci"],
          kind: "gate",
          timeoutMs: 900000,
        },
        directory,
        { NPM_CONFIG_USERCONFIG: config },
      );
    }
    return directory;
  }
  async function candidateDirectory() {
    candidateRoot ??= await materialize(currentSha, "candidate", true);
    return candidateRoot;
  }
  async function startPreview(cwd, prefix) {
    const port = await freePort();
    signal.throwIfAborted();
    const handle = launch(process.execPath, [join(root, "scripts/preview-production.mjs")], {
      cwd,
      env: { PREVIEW_ROOT: cwd, PREVIEW_PORT: String(port) },
      log: join(output, `logs/${prefix}-preview.log`),
      timeoutMs: 0,
    });
    handles.add(handle);
    const url = `http://127.0.0.1:${port}`;
    const expectedSha = prefix === "baseline" ? report.baselineRevision : currentSha;
    const identity = await waitForPreview(url, handle, 30000, expectedSha, signal);
    report[`${prefix}Identity`] = identity;
    return url;
  }
  try {
    signal.throwIfAborted();
    if (plan.unavailableChecks.length) {
      report.coverage.browser = "blocked";
      report.checks.push(
        ...plan.unavailableChecks.map((check) => ({ ...check, status: "blocked" })),
      );
      throw new Error(
        `Required browser verifiers are unavailable: ${plan.unavailableChecks.map((check) => check.script).join(", ")}`,
      );
    }
    assertCurrentDependencies(root);
    let built = false;
    for (const check of plan.checks.filter((c) => c.kind !== "browser")) {
      if (check.id === "build") {
        if (options["reuse-build"]) {
          report.warnings.push(
            "Candidate build explicitly reused; source/build equality is not established by Git SHA alone.",
          );
          report.checks.push({ id: "build", status: "reused", reason: "--reuse-build" });
        } else {
          await build(await candidateDirectory(), "candidate");
          built = true;
        }
      } else await execute(check);
    }
    report.coverage.static = plan.checks.some((c) => c.kind !== "browser")
      ? "passed"
      : "not-selected";
    if (options["no-browser"]) {
      for (const check of browserChecks)
        report.checks.push({ id: check.id, status: "skipped", reason: "--no-browser" });
      if (shouldProbe) {
        report.coverage.comparison = "skipped";
        report.checks.push({ id: "browser-probe", status: "skipped", reason: "--no-browser" });
      }
      if (wantsMemory) report.coverage.memory = "skipped";
      if (needBrowser)
        report.warnings.push("Browser checks were requested or selected but not executed.");
    } else if (needBrowser) {
      let baseUrl = options["base-url"];
      if (!baseUrl) {
        if (!built && !options["reuse-build"]) await build(await candidateDirectory(), "candidate");
        baseUrl = await startPreview(
          options["reuse-build"] ? root : await candidateDirectory(),
          "candidate",
        );
      } else {
        report.candidateIdentity = await waitForPreview(
          baseUrl,
          undefined,
          10000,
          currentSha,
          signal,
        );
        report.warnings.push(
          "External local preview: its delivered build must be matched separately to the working tree.",
        );
      }
      report.baseUrl = baseUrl;
      for (const check of browserChecks) {
        const env = {
          BASE_URL: baseUrl,
          BASE: baseUrl,
          ...(check.baseUrlEnv ? { [check.baseUrlEnv]: baseUrl } : {}),
        };
        if (check.artifactDirEnv) {
          const directory = join(output, check.id);
          await mkdir(directory, { recursive: true });
          env[check.artifactDirEnv] = directory;
        }
        if (check.reportEnv) env[check.reportEnv] = join(output, `${check.id}.json`);
        await execute(check, root, env);
        if (check.id === "rexonance-heap")
          report.coverage.memory =
            "passed: two warm-up + five measured SPA returns + forced GC, Rexonance page DOM";
      }
      if (shouldProbe) {
        let baselineUrl = options["baseline-url"];
        if (!baselineUrl && options.mode === "compare") {
          const sha = revision(root, options["baseline-ref"] ?? "origin/main");
          report.baselineRevision = sha;
          const baselineRoot = await materialize(sha, "baseline");
          await build(baselineRoot, "baseline");
          baselineUrl = await startPreview(baselineRoot, "baseline");
        }
        report.baselineUrl = baselineUrl ?? null;
        if (baselineUrl && !report.baselineIdentity) {
          report.baselineIdentity = await waitForPreview(
            baselineUrl,
            undefined,
            10000,
            undefined,
            signal,
          );
          report.baselineRevision = report.baselineIdentity.sha;
        }
        if (baselineUrl === baseUrl)
          report.warnings.push(
            "Same origin on both sides: this is a control run, not a comparison between revisions.",
          );
        const probeOutput = join(output, "probe");
        const matrix = {
          engines: options.engines.split(","),
          profiles: options.profiles.split(","),
          routes: routes.split(","),
          samples: Number(options.samples),
          baseline: Boolean(baselineUrl),
          scene: options.scene,
        };
        const probeArgs = [
          "scripts/harness/browser-probe.mjs",
          "--base-url",
          baseUrl,
          "--output",
          probeOutput,
          "--routes",
          routes,
          "--profiles",
          options.profiles,
          "--engines",
          options.engines,
          "--samples",
          options.samples,
          "--scene",
          options.scene,
        ];
        if (baselineUrl) probeArgs.push("--baseline-url", baselineUrl);
        let probeCheck;
        try {
          try {
            probeCheck = await execute({
              id: "browser-probe",
              kind: "browser",
              browsers: matrix.engines.map((engine) =>
                engine === "chromium" ? browserChannel() : engine,
              ),
              env: { PW_BROWSER_CHANNEL: browserChannel() },
              command: process.execPath,
              args: probeArgs,
              timeoutMs: probeTimeoutMs(matrix),
            });
          } finally {
            // Preserve completed observations even if a later engine failed.
            const record = join(probeOutput, "probe.json");
            if (existsSync(record)) report.probe = parseProbe(await readFile(record, "utf8"));
            else if (existsSync(probeOutput))
              report.warnings.push(
                "Check probe/partial-* for any samples saved before the probe stopped.",
              );
          }
          assertCompleteProbe(report.probe, matrix);
          const { compareScreenshots } = await import("./harness/visual-comparison.mjs");
          report.visualComparisons = await compareScreenshots(report.probe, probeOutput, {
            requireValidPng: true,
          });
          report.comparisons = compareMetrics(report.probe);
          report.comparisonConditions = assessProbeConditions(report.probe);
        } catch (error) {
          if (probeCheck) {
            probeCheck.status = "failed";
            probeCheck.error = error.message;
          }
          throw error;
        }
        report.coverage.comparison = !baselineUrl
          ? "not-comparable: candidate observation only"
          : report.comparisonConditions.status !== "matched"
            ? "not-comparable: rendering conditions differ, changed, or are unavailable"
            : "passed";
      }
      report.coverage.browser = "passed";
    }
    assertRequiredComparison(options, report.comparisonConditions);
    report.status =
      options["no-browser"] || options["reuse-build"]
        ? "partial"
        : report.checks.length
          ? "passed"
          : "no-changes";
  } catch (error) {
    report.status = signal.aborted ? "interrupted" : "failed";
    const failed = report.checks.find((row) => row.status === "failed");
    if (failed?.kind === "browser") report.coverage.browser = report.status;
    if (failed?.id === "browser-probe") report.coverage.comparison = report.status;
    if (failed?.id === "rexonance-heap") report.coverage.memory = report.status;
    if (failed && report.coverage.static === "pending") report.coverage.static = report.status;
    report.errors.push(error.message);
  } finally {
    for (const handle of handles) handle.stop();
    await Promise.all([...handles].map((handle) => handle.done));
    for (const { temp, directory, release } of ownedTrees) {
      try {
        if (existsSync(directory)) git(root, ["worktree", "remove", "--force", directory]);
        await rm(temp, { recursive: true, force: true });
      } catch (error) {
        report.warnings.push(`Owned build directory cleanup needs attention: ${error.message}`);
      } finally {
        release?.();
      }
    }
    if (signal.aborted) {
      report.status = "interrupted";
      if (!report.errors.includes(signal.reason.message))
        report.errors.unshift(signal.reason.message);
    }
    if (["failed", "interrupted"].includes(report.status)) {
      for (const key of Object.keys(report.coverage))
        if (report.coverage[key] === "pending") report.coverage[key] = "blocked";
      if (shouldProbe && !report.checks.some((c) => c.id === "browser-probe"))
        report.checks.push({
          id: "browser-probe",
          status: "blocked",
          reason: "Earlier failure prevented browser measurement",
        });
    }
    const completed = new Set(report.checks.map((c) => c.id));
    for (const check of [...plan.checks, ...browserChecks])
      if (!completed.has(check.id) && !(check.id === "build" && completed.has("candidate-build"))) {
        report.checks.push({
          id: check.id,
          status: "blocked",
          reason: "Earlier failure or interruption prevented execution",
        });
        completed.add(check.id);
      }
    report.finishedAt = new Date().toISOString();
    await writeReport(output, report);
  }
  console.log(`[harness] ${report.status}: ${join(output, "report.html")}`);
  return ["passed", "partial", "no-changes"].includes(report.status) ? 0 : 1;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main()
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error) => {
      console.error(`[harness] ${error.message}`);
      process.exitCode = 1;
    });
}
