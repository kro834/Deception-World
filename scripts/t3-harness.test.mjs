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
  test("setupWorktree symlinks matching node_modules without copying secrets, settleWorktree protects main, and worktree locks run concurrently", (t) => {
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
});
