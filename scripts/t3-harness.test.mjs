import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { acquireLock } from "./harness/runtime.mjs";
import { planChecks } from "./harness/selection.mjs";
import {
  resolveMainCheckout,
  settleWorktree,
  setupWorktree,
  worktreeStatus,
} from "./t3-worktree.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const ALLOWED_TOP_LEVEL_KEYS = new Set([
  "$schema",
  "iconPath",
  "defaultThreadEnvMode",
  "worktreeSubmodules",
  "scripts",
]);

const ALLOWED_SCRIPT_KEYS = new Set([
  "name",
  "command",
  "icon",
  "runOnWorktreeCreate",
  "async",
  "stopOnSettle",
  "runOnSettle",
  "previewUrl",
  "autoOpenPreview",
]);

const ALLOWED_ICONS = new Set([
  "play",
  "test",
  "lint",
  "configure",
  "build",
  "debug",
]);

const SECRET_PATTERNS = [
  /postgres(?:ql)?:\/\/[^\s"']+/i,
  /\bsk-[A-Za-z0-9]{16,}\b/,
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/,
  /\bAIza[0-9A-Za-z_-]{30,}\b/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
];

function git(cwd, args) {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

describe("T3 Code configuration & multi-harness contract", () => {
  test("t3.json conforms to https://t3.codes/schema/t3.json and references valid repo scripts", () => {
    const t3Path = path.join(REPO_ROOT, "t3.json");
    assert.equal(fs.existsSync(t3Path), true);

    const rawText = fs.readFileSync(t3Path, "utf8");
    for (const pattern of SECRET_PATTERNS) {
      assert.doesNotMatch(rawText, pattern);
    }

    const config = JSON.parse(rawText);
    assert.equal(config.$schema, "https://t3.codes/schema/t3.json");
    assert.equal(config.iconPath, "public/favicon.svg");
    assert.equal(config.defaultThreadEnvMode, "worktree");
    assert.equal(config.worktreeSubmodules, "none");

    const guide = fs.readFileSync(path.join(REPO_ROOT, "docs/t3-code-harness.md"), "utf8");
    assert.match(guide, /\[公式 `t3\.json` スキーマ \(`https:\/\/t3\.codes\/schema\/t3\.json`\)\]\(https:\/\/t3\.codes\/schema\/t3\.json\)/);

    for (const key of Object.keys(config)) {
      assert.equal(ALLOWED_TOP_LEVEL_KEYS.has(key), true, `Unexpected key: ${key}`);
    }

    assert.equal(fs.existsSync(path.join(REPO_ROOT, config.iconPath)), true);
    assert.equal(Array.isArray(config.scripts), true);
    assert.equal(config.scripts.length, 9);

    const pkgScripts =
      JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "package.json"), "utf8")).scripts ?? {};
    const seenNames = new Set();

    for (const entry of config.scripts) {
      for (const key of Object.keys(entry)) {
        assert.equal(ALLOWED_SCRIPT_KEYS.has(key), true, `Unexpected script key: ${key}`);
      }
      assert.equal(seenNames.has(entry.name), false);
      seenNames.add(entry.name);
      assert.equal(ALLOWED_ICONS.has(entry.icon), true);

      for (const match of entry.command.matchAll(/\bnpm run ([A-Za-z0-9:_-]+)/g)) {
        assert.equal(Object.hasOwn(pkgScripts, match[1]), true, `Missing npm script: ${match[1]}`);
      }
      for (const match of entry.command.matchAll(/\bnode (scripts\/[^\s&]+)/g)) {
        assert.equal(
          fs.existsSync(path.join(REPO_ROOT, match[1])),
          true,
          `Missing script file: ${match[1]}`,
        );
      }
    }
  });

  test("CLAUDE.md delegates single-source instructions to @AGENTS.md and docs remain zero-check in targeted mode", () => {
    const claudeContent = fs.readFileSync(path.join(REPO_ROOT, "CLAUDE.md"), "utf8");
    assert.match(claudeContent, /(?:^|\n)@AGENTS\.md(?:\r?\n|$)/);

    const docPlan = planChecks({
      root: REPO_ROOT,
      files: ["AGENTS.md", "CLAUDE.md", "docs/web-harness.md", "docs/t3-code-harness.md"],
    });
    assert.deepEqual(docPlan.unknownFiles, []);
    assert.deepEqual(docPlan.checks, []);

    const t3Plan = planChecks({
      root: REPO_ROOT,
      files: ["t3.json", "scripts/t3-worktree.mjs"],
    });
    assert.deepEqual(t3Plan.unknownFiles, []);
    assert.equal(t3Plan.areas.includes("harness"), true);
  });
});

describe("scripts/t3-worktree.mjs & dual-scope acquireLock integration", () => {
  function fixture(t) {
    const sandboxRoot = fs.mkdtempSync(path.join(os.tmpdir(), "dw-t3-wt-"));
    t.after(() => {
      fs.rmSync(sandboxRoot, { recursive: true, force: true });
    });

    const mainDir = path.join(sandboxRoot, "main-repo");
    const wtA = path.join(sandboxRoot, "wt-a");
    const wtB = path.join(sandboxRoot, "wt-b");
    fs.mkdirSync(path.join(mainDir, "node_modules/fake-dep"), { recursive: true });
    fs.mkdirSync(path.join(mainDir, "scripts"), { recursive: true });
    fs.writeFileSync(path.join(mainDir, "package-lock.json"), '{"lockfileVersion":3}\n');
    fs.writeFileSync(path.join(mainDir, ".env"), "DATABASE_URL=postgres://private\n");
    fs.writeFileSync(
      path.join(mainDir, "scripts/build-release-identity.mjs"),
      'import fs from "node:fs"; fs.mkdirSync("public", { recursive: true }); fs.writeFileSync("public/release-identity.json", "{\\"ok\\":true}");\n',
    );

    git(mainDir, ["init", "-q"]);
    git(mainDir, ["config", "user.name", "T3 Harness Test"]);
    git(mainDir, ["config", "user.email", "t3-harness@example.invalid"]);
    git(mainDir, ["config", "commit.gpgsign", "false"]);
    git(mainDir, ["add", "package-lock.json", "scripts/build-release-identity.mjs"]);
    git(mainDir, ["commit", "-qm", "init"]);
    git(mainDir, ["worktree", "add", "-q", "-b", "t3/thread-a", wtA]);
    git(mainDir, ["worktree", "add", "-q", "-b", "t3/thread-b", wtB]);
    return { sandboxRoot, mainDir, wtA, wtB };
  }

  test("setup shares matching dependencies without secrets and settle protects the main checkout", (t) => {
    const { mainDir, wtA, wtB } = fixture(t);
    assert.equal(resolveMainCheckout({ worktreeRoot: wtA, env: {} }), fs.realpathSync(mainDir));

    const setupRes = setupWorktree({ worktreeRoot: wtA, env: { PATH: process.env.PATH } });
    assert.equal(setupRes.isLinkedWorktree, true);
    assert.equal(setupRes.nodeModulesStrategy, "symlink");
    assert.equal(fs.existsSync(path.join(wtA, ".env")), false);
    assert.equal(fs.existsSync(path.join(wtA, "public/release-identity.json")), true);
    assert.equal(worktreeStatus({ worktreeRoot: wtA, env: {} }).nodeModules.isSymlink, true);

    // Parallel worktree-scoped locks succeed across wtA & wtB, while repository-scoped locks serialize.
    const releaseWtA = acquireLock(wtA, { scope: "worktree" });
    const releaseWtB = acquireLock(wtB, { scope: "worktree" });
    assert.throws(() => acquireLock(wtA, { scope: "worktree" }), /Another harness owns this worktree/);
    releaseWtB();
    releaseWtA();

    const releaseRepo = acquireLock(wtA);
    assert.throws(() => acquireLock(wtB), /Another harness owns this repository/);
    releaseRepo();

    // Main checkout cache is protected; linked worktree cache is cleaned on settle.
    fs.mkdirSync(path.join(mainDir, "dist"), { recursive: true });
    const mainSettle = settleWorktree({ worktreeRoot: mainDir });
    assert.equal(mainSettle.skipped, true);
    assert.equal(fs.existsSync(path.join(mainDir, "dist")), true);

    fs.mkdirSync(path.join(wtA, ".vercel/output"), { recursive: true });
    fs.mkdirSync(path.join(wtA, "dist"), { recursive: true });
    const wtSettle = settleWorktree({ worktreeRoot: wtA });
    assert.equal(wtSettle.skipped, false);
    assert.deepEqual(wtSettle.removed.sort(), [".vercel/output", "dist"]);
    assert.equal(fs.existsSync(path.join(wtA, "dist")), false);
  });

  test("settle and setup never disturb an active run, including at the T3 CLI", (t) => {
    const { wtA, wtB } = fixture(t);
    const evidence = path.join(wtA, "artifacts/harness/current/report.json");
    fs.mkdirSync(path.dirname(evidence), { recursive: true });
    fs.writeFileSync(evidence, "{}");
    for (const scope of ["worktree", "repository"]) {
      const release = acquireLock(wtA, { scope });
      try {
        const args = ["scripts/t3-worktree.mjs", "settle", "--worktree-root", wtA, "--json"];
        const result = JSON.parse(execFileSync(process.execPath, args, { cwd: REPO_ROOT }));
        assert.equal(result.skipped, true);
        assert.equal(result.reason, "worktree-busy");
        assert.deepEqual(result.removed, []);
        assert.equal(fs.readFileSync(evidence, "utf8"), "{}");
        assert.throws(() => setupWorktree({ worktreeRoot: wtA }), { code: "HARNESS_LOCK_BUSY" });
        assert.equal(settleWorktree({ worktreeRoot: wtB }).skipped, false);
      } finally {
        release();
      }
    }
    assert.deepEqual(settleWorktree({ worktreeRoot: wtA }).removed, ["artifacts/harness"]);
  });

  test("a .git pointer alone does not make a disposable linked worktree", (t) => {
    const { sandboxRoot, wtA } = fixture(t);
    const main = path.join(sandboxRoot, "separate");
    const metadata = path.join(sandboxRoot, "separate-git-dir");
    git(sandboxRoot, ["init", "-q", "--separate-git-dir", metadata, main]);
    const copied = path.join(sandboxRoot, "copied-pointer");
    fs.mkdirSync(copied);
    fs.copyFileSync(path.join(wtA, ".git"), path.join(copied, ".git"));
    for (const root of [main, copied]) {
      fs.mkdirSync(path.join(root, "dist"));
      const status = worktreeStatus({ worktreeRoot: root });
      assert.equal(status.isLinkedWorktree, false);
      const result = settleWorktree({ worktreeRoot: root });
      assert.equal(result.skipped, true);
      assert.equal(fs.existsSync(path.join(root, "dist")), true);
    }
    assert.equal(resolveMainCheckout({ worktreeRoot: main }), fs.realpathSync(main));
    assert.equal(setupWorktree({ worktreeRoot: main }).isMainCheckout, true);
    assert.throws(() => setupWorktree({ worktreeRoot: copied }), /worktree root/);
    assert.throws(() => setupWorktree({ worktreeRoot: path.join(wtA, "scripts") }), /worktree root/);
    acquireLock(wtA, { scope: "worktree" })();
  });

  test("settle does not follow symlinks in cache paths or remove unrelated files", (t) => {
    const { mainDir, wtA } = fixture(t);
    const type = process.platform === "win32" ? "junction" : "dir";
    for (const name of ["artifacts/harness", ".vercel/output", "dist"])
      fs.mkdirSync(path.join(mainDir, name), { recursive: true });
    for (const name of ["artifacts", ".vercel", "dist"])
      fs.symlinkSync(path.join(mainDir, name), path.join(wtA, name), type);
    fs.writeFileSync(path.join(wtA, ".nitro"), "user file");
    fs.mkdirSync(path.join(wtA, ".tanstack"));
    assert.deepEqual(worktreeStatus({ worktreeRoot: wtA }).presentCaches, [".tanstack"]);
    assert.deepEqual(settleWorktree({ worktreeRoot: wtA }).removed, [".tanstack"]);
    assert.equal(fs.readFileSync(path.join(wtA, ".nitro"), "utf8"), "user file");
    for (const name of ["artifacts/harness", ".vercel/output", "dist"])
      assert.ok(fs.existsSync(path.join(wtA, name)), name);
  });

  test("setup rechecks a shared dependency link after the worktree lockfile changes", (t) => {
    const { mainDir, wtA } = fixture(t);
    const options = { worktreeRoot: wtA, runCommands: false };
    assert.equal(setupWorktree(options).nodeModulesStrategy, "symlink");
    assert.equal(setupWorktree(options).nodeModulesStrategy, "existing");
    fs.appendFileSync(path.join(wtA, "package-lock.json"), " ");
    assert.equal(setupWorktree(options).nodeModulesStrategy, "manual-npm-ci-required");
    assert.ok(!fs.existsSync(path.join(wtA, "node_modules")));
    assert.ok(fs.existsSync(path.join(mainDir, "node_modules/fake-dep")));
  });

  test("settle preserves nested checkouts, tracked files and staged content", (t) => {
    const { wtA } = fixture(t);
    const nested = path.join(wtA, "dist", "other-thread");
    fs.mkdirSync(path.dirname(nested));
    git(wtA, ["worktree", "add", "-q", "--detach", nested, "HEAD"]);
    fs.writeFileSync(path.join(nested, "in-progress"), "unsaved edit");
    fs.mkdirSync(path.join(wtA, ".nitro"));
    fs.writeFileSync(path.join(wtA, ".nitro", "saved"), "tracked");
    git(wtA, ["add", "-f", ".nitro/saved"]);
    fs.mkdirSync(path.join(wtA, ".tanstack"));
    const release = acquireLock(nested);
    try {
      assert.deepEqual(settleWorktree({ worktreeRoot: wtA }).removed, [".tanstack"]);
      assert.equal(fs.readFileSync(path.join(nested, "in-progress"), "utf8"), "unsaved edit");
      assert.equal(fs.readFileSync(path.join(wtA, ".nitro", "saved"), "utf8"), "tracked");
    } finally {
      release();
    }
  });

  test("setup installs locally after a lockfile change without exposing main dependencies or credentials", (t) => {
    if (process.platform === "win32") return t.skip("POSIX npm fixture");
    const { sandboxRoot, mainDir, wtA } = fixture(t);
    setupWorktree({ worktreeRoot: wtA });
    const bin = path.join(sandboxRoot, "bin");
    fs.mkdirSync(bin);
    fs.writeFileSync(
      path.join(bin, "npm"),
      `#!/usr/bin/env node
      const fs = require("node:fs");
      if (process.argv[2] !== "ci" || fs.existsSync("node_modules")) process.exit(20);
      if (process.env.DATABASE_URL !== "" || process.env.APPLY_DESTRUCTIVE_MIGRATIONS !== "0" ||
          process.env.VERCEL_TOKEN || fs.existsSync(".env")) process.exit(21);
      fs.mkdirSync("node_modules/local", { recursive: true });
      `,
      { mode: 0o700 },
    );
    fs.writeFileSync(path.join(wtA, "package-lock.json"), '{"lockfileVersion":2}');
    const env = { PATH: bin + path.delimiter + process.env.PATH,
      VERCEL_TOKEN: "fixture", DATABASE_URL: "fixture", APPLY_DESTRUCTIVE_MIGRATIONS: "1" };
    const result = setupWorktree({ worktreeRoot: wtA, env });
    assert.equal(result.nodeModulesStrategy, "npm-ci");
    assert.equal(fs.existsSync(path.join(wtA, "node_modules/local")), true);
    assert.equal(fs.existsSync(path.join(mainDir, "node_modules/local")), false);
    assert.equal(fs.existsSync(path.join(mainDir, "node_modules/fake-dep")), true);
  });

  test("setup fails safely on broken third-party links and releases the worktree", (t) => {
    const { sandboxRoot, wtA } = fixture(t);
    const link = path.join(wtA, "node_modules");
    const other = path.join(sandboxRoot, "private-deps");
    fs.symlinkSync(other, link, process.platform === "win32" ? "junction" : "dir");
    assert.throws(() => setupWorktree({ worktreeRoot: wtA, runCommands: false }), /node_modules/);
    assert.ok(fs.lstatSync(link).isSymbolicLink());
    acquireLock(wtA, { scope: "worktree" })();
  });
});
