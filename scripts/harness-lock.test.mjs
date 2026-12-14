import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { acquireLock, git, localEnvironment } from "./harness/runtime.mjs";
import { assertCurrentDependencies } from "./harness/dependencies.mjs";

const worktree = { scope: "worktree" };
const busy = (scope) => ({ code: "HARNESS_LOCK_BUSY", scope });

function fixture(t, { separate = false } = {}) {
  const temp = mkdtempSync(join(tmpdir(), "dw-harness-lock-"));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const root = join(temp, "main");
  const linked = join(temp, "linked");
  mkdirSync(root);
  git(root, ["init", "-q", ...(separate ? ["--separate-git-dir", join(temp, "metadata")] : [])]);
  git(root, [
    "-c",
    "user.name=Harness test",
    "-c",
    "user.email=harness@example.invalid",
    "commit",
    "--no-gpg-sign",
    "--allow-empty",
    "-qm",
    "fixture",
  ]);
  git(root, ["worktree", "add", "-q", "--detach", linked]);
  return { root, linked, temp };
}

test("both scopes exclude the same worktree and a repository conflict rolls back only the new lock", (t) => {
  const { root, linked } = fixture(t);
  const releaseStatic = acquireLock(root, worktree);
  assert.throws(() => acquireLock(root), busy("worktree"));
  const releaseBrowser = acquireLock(linked);
  assert.throws(() => acquireLock(linked, worktree), busy("worktree"));
  releaseStatic();
  assert.throws(() => acquireLock(root), busy("repository"));
  const releaseAgain = acquireLock(root, worktree);
  releaseStatic();
  assert.throws(() => acquireLock(root, worktree), busy("worktree"));
  assert.throws(() => acquireLock(linked, worktree), busy("worktree"));
  releaseAgain();
  releaseBrowser();
  acquireLock(root)();
});

function runChild(root, code, env) {
  const runtime = new URL("./harness/runtime.mjs", import.meta.url).href;
  return execFileSync(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      `import { acquireLock, changedFiles } from ${JSON.stringify(runtime)}; ${code}`,
      root,
    ],
    { cwd: root, encoding: "utf8", env: localEnvironment(env), timeout: 10_000 },
  ).trim();
}

test("a different temp directory, a path alias and inherited Git settings cannot bypass locks", (t) => {
  const { root, linked, temp } = fixture(t);
  const alias = join(temp, "alias");
  symlinkSync(linked, alias, "junction");
  const release = acquireLock(linked);
  const attempt = `
    try { acquireLock(process.argv[1], { scope: "worktree" })(); }
    catch (error) { console.log(error.code, error.scope); }
  `;
  const env = { TMPDIR: temp, TMP: temp, TEMP: temp };
  assert.equal(runChild(alias, attempt), "HARNESS_LOCK_BUSY worktree");
  assert.equal(runChild(linked, attempt, env), "HARNESS_LOCK_BUSY worktree");
  assert.equal(
    runChild(alias, attempt, { ...env, GIT_DIR: join(root, ".git"), GIT_WORK_TREE: root }),
    "HARNESS_LOCK_BUSY worktree",
  );
  release();
});

test("Git discovery follows the locked checkout and preserves literal file names", (t) => {
  const { root, linked } = fixture(t);
  writeFileSync(join(root, "other.md"), "");
  writeFileSync(join(linked, " leading space.md"), "");
  const files = runChild(
    linked,
    'console.log(JSON.stringify(changedFiles(process.argv[1], "HEAD").files));',
    {
      GIT_DIR: join(root, ".git"),
      GIT_COMMON_DIR: join(root, ".git"),
      GIT_WORK_TREE: root,
    },
  );
  assert.deepEqual(JSON.parse(files), [" leading space.md"]);
});

test("an exited holder leaves both scopes recoverable", (t) => {
  const { root, linked } = fixture(t);
  runChild(linked, "acquireLock(process.argv[1]);");
  const release = acquireLock(linked);
  assert.throws(() => acquireLock(root), busy("repository"));
  release();
  acquireLock(root)();
});

function loadHarness(root, modules = resolve("node_modules")) {
  mkdirSync(join(root, "scripts"));
  cpSync("scripts/harness.mjs", join(root, "scripts/harness.mjs"));
  cpSync("scripts/harness", join(root, "scripts/harness"), { recursive: true });
  symlinkSync(modules, join(root, "node_modules"), "junction");
  return import(pathToFileURL(join(root, "scripts/harness.mjs")));
}

test("a stale T3 dependency link blocks checks without changing either checkout", async (t) => {
  const { root, linked, temp } = fixture(t);
  const modules = join(root, "node_modules");
  mkdirSync(modules);
  symlinkSync(resolve("node_modules/sharp"), join(modules, "sharp"), "junction");
  const { main } = await loadHarness(linked, modules);
  writeFileSync(join(root, "package-lock.json"), '{"lockfileVersion":3}');
  writeFileSync(join(linked, "package-lock.json"), '{"lockfileVersion":2}');
  const check = "scripts/example.test.mjs";
  writeFileSync(join(linked, check), 'import "node:test";');
  const output = join(temp, "evidence");
  const args = ["run", "--base-ref", "HEAD", "--no-browser", "--files", check, "--output"];
  assert.equal(await main([...args, output]), 1);
  const report = JSON.parse(readFileSync(join(output, "report.json"), "utf8"));
  assert.equal(report.status, "failed");
  assert.match(report.errors[0], /node scripts\/t3-worktree\.mjs setup/);
  assert.equal(report.checks.find((row) => row.id === "selected-node-tests").status, "blocked");
  assert.deepEqual(readdirSync(modules), ["sharp"]);
  assert.equal(readFileSync(join(linked, "package-lock.json"), "utf8"), '{"lockfileVersion":2}');
  writeFileSync(join(linked, "package-lock.json"), '{"lockfileVersion":3}');
  assert.equal(await main([...args, join(temp, "fresh")]), 0);
});

test("a shared T3 link is also checked when Git stores metadata outside the main tree", (t) => {
  const { root, linked } = fixture(t, { separate: true });
  const modules = join(root, "node_modules");
  mkdirSync(modules);
  symlinkSync(modules, join(linked, "node_modules"), "junction");
  const env = { T3CODE_PROJECT_ROOT: root };
  writeFileSync(join(root, "package-lock.json"), '{"lockfileVersion":3}');
  assert.throws(() => assertCurrentDependencies(linked, env), /t3-worktree/);
  writeFileSync(join(linked, "package-lock.json"), '{"lockfileVersion":3}');
  assert.doesNotThrow(() => assertCurrentDependencies(linked, env));
  writeFileSync(join(linked, "package-lock.json"), '{"lockfileVersion":2}');
  assert.throws(() => assertCurrentDependencies(linked, env), /t3-worktree/);
});

test("a relative temp directory preserves the isolated candidate's worktree lock and T3 path", async (t) => {
  const { root, temp } = fixture(t);
  await loadHarness(root);
  // Stop at the asset stage, before Vite. Use a private, script-only project.
  writeFileSync(join(root, ".gitignore"), "node_modules\n");
  writeFileSync(join(root, "package-lock.json"), '{"lockfileVersion":3}');
  writeFileSync(join(root, "package.json"), JSON.stringify({
    private: true,
    scripts: { lint: "node -v", typecheck: "node -v", test: "node -v", prebuild: "node observe.mjs" },
  }));
  for (const name of ["sync-source-parts", "verify-site-health"])
    writeFileSync(join(root, "scripts", name + ".mjs"), "");
  writeFileSync(join(root, "observe.mjs"), `
    import { realpathSync } from "node:fs";
    import { acquireLock } from "./scripts/harness/runtime.mjs";
    const current = realpathSync(process.cwd());
    console.log("T3 path matches", current === realpathSync(process.env.T3CODE_WORKTREE_PATH));
    try { acquireLock(current, { scope: "worktree" })(); }
    catch (error) { console.log("lock", error.code); }
    process.exitCode = 1;
  `);
  const output = join(temp, "evidence");
  // Resolve ".." from the fixture checkout, before the child changes to the candidate.
  const run = spawnSync(
    process.execPath,
    ["scripts/harness.mjs", "run", "--base-ref", "HEAD", "--full", "--no-browser",
      "--timeout-scale", "2", "--output", output],
    {
      cwd: root,
      env: localEnvironment({ T3CODE_WORKTREE_PATH: root, TMPDIR: "..", TEMP: "..", TMP: ".." }),
      encoding: "utf8",
      timeout: 60_000,
    },
  );
  assert.ifError(run.error);
  assert.equal(run.status, 1, run.stderr);
  const report = JSON.parse(readFileSync(join(output, "report.json"), "utf8"));
  const assets = report.checks.find((row) => row.id === "candidate-assets");
  assert.equal(assets?.status, "failed", JSON.stringify(report.errors));
  assert.equal(assets.timeoutMs, 2 * 180_000);
  assert.equal(report.checks.find((row) => row.id === "lint").timeoutMs, 2 * 300_000);
  const log = readFileSync(join(output, assets.log), "utf8");
  assert.match(log, /T3 path matches true/);
  assert.match(log, /lock HARNESS_LOCK_BUSY/);
  assert.equal(git(root, ["worktree", "list", "--porcelain"]).match(/^worktree /gm).length, 2);
  acquireLock(root)();
});

test("SIGTERM during startup records interruption and releases the worktree", async (t) => {
  const { root } = fixture(t);
  await loadHarness(root);
  // Emit synchronously at the first await, in a separate process so the test
  // runner's own signal listeners are unaffected.
  runChild(
    root,
    `
    import assert from "node:assert/strict";
    import { main } from "./scripts/harness.mjs";
    const before = process.listenerCount("SIGTERM");
    const pending = main(["run", "--no-browser", "--base-ref", "HEAD",
      "--files", "docs/example.md", "--output", "evidence"]);
    assert.throws(() => acquireLock(process.argv[1]), { code: "HARNESS_LOCK_BUSY" });
    process.emit("SIGTERM");
    assert.equal(await pending, 1);
    assert.equal(process.listenerCount("SIGTERM"), before);
    acquireLock(process.argv[1])();
  `,
  );
  const report = JSON.parse(readFileSync(join(root, "evidence/report.json"), "utf8"));
  assert.equal(report.status, "interrupted");
  assert.deepEqual(report.errors, ["Harness interrupted"]);
});

test("the harness locks before inspecting output and preserves existing evidence on failure", async (t) => {
  const { root, linked, temp } = fixture(t);
  const { main } = await loadHarness(root);
  const output = join(temp, "evidence");
  const report = join(output, "report.json");
  mkdirSync(output);
  writeFileSync(report, "preserve me");
  const args = ["--base-ref", "HEAD", "--files", "docs/example.md", "--output", output];
  const releaseStatic = acquireLock(root, worktree);
  await assert.rejects(main(["run", ...args]), busy("worktree"));
  releaseStatic();
  const releaseBrowser = acquireLock(linked);
  for (const flags of [
    ["run"],
    ["compare"],
    ["run", "--probe"],
    ["run", "--memory"],
    ["run", "--no-browser", "--probe"],
    ["run", "--no-browser", "--memory"],
    ["compare", "--no-browser"],
  ]) {
    await assert.rejects(main([...flags, ...args]), busy("repository"));
  }
  await assert.rejects(main(["run", "--no-browser", ...args]), /Output directory is not empty/);
  releaseBrowser();
  await assert.rejects(main(["run", ...args]), /Output directory is not empty/);
  acquireLock(root)();
  assert.deepEqual(readdirSync(output), ["report.json"]);
  assert.equal(readFileSync(report, "utf8"), "preserve me");
});

test("independent static runs sharing an explicit output can publish only one report", async (t) => {
  const { root, linked, temp } = fixture(t);
  const output = join(temp, "shared");
  // Both fixtures resolve to the same dependency directory. Either can
  // win the race, so give both the matching lockfile required to share it.
  for (const path of [root, linked]) writeFileSync(join(path, "package-lock.json"), '{"lockfileVersion":3}');
  const runs = await Promise.all([loadHarness(root), loadHarness(linked)]);
  const results = await Promise.allSettled(
    runs.map(({ main }, i) =>
      main([
        "run",
        "--no-browser",
        "--base-ref",
        "HEAD",
        "--files",
        `docs/${i}.md`,
        "--output",
        output,
      ]),
    ),
  );
  const winner = results.findIndex(({ status }) => status === "fulfilled");
  assert.notEqual(winner, -1);
  assert.equal(results[winner].value, 0);
  assert.match(results[1 - winner].reason.message, /EEXIST|Output directory is not empty/);
  const report = JSON.parse(readFileSync(join(output, "report.json"), "utf8"));
  assert.equal(report.status, "partial");
  assert.deepEqual(report.files, [`docs/${winner}.md`]);
  acquireLock(root)();
  acquireLock(linked)();
});

test("only the direct child of the owner of both locks can share a verifier run", (t) => {
  const { root, linked } = fixture(t);
  const runtime = new URL("./harness/runtime.mjs", import.meta.url).href;
  const check = (cwd, parent = true) =>
    spawnSync(
      process.execPath,
      ["--input-type=module", "-e", `
        import { acquireVerifierLock } from ${JSON.stringify(runtime)};
        const release = acquireVerifierLock(process.cwd());
        release();
      `],
      { cwd, env: localEnvironment(parent ? { T3_VERIFIER_LOCK: "parent" } : {}), encoding: "utf8" },
    );
  assert.notEqual(check(root).status, 0, "an environment flag alone is not ownership");
  const releaseStatic = acquireLock(root, worktree);
  assert.notEqual(check(root).status, 0, "static verification does not own the machine");
  releaseStatic();
  const release = acquireLock(root);
  try {
    const child = check(root);
    assert.equal(child.status, 0, child.stderr);
    assert.notEqual(check(linked).status, 0, "the worktree must match");
    assert.notEqual(check(root, false).status, 0, "a standalone verifier cannot share");
    assert.throws(() => acquireLock(root), busy("worktree"));
    assert.throws(() => acquireLock(linked), busy("repository"));
  } finally {
    release();
  }
  assert.equal(check(root, false).status, 0);
});
