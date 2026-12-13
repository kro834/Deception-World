#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { acquireLock, git } from "./harness/runtime.mjs";
import { dependencyState } from "./harness/dependencies.mjs";

const BOOTSTRAP_SCRIPTS = [
  ["scripts/assemble-source.mjs", ["--missing-only"]],
  ["scripts/build-phrase-terms.mjs", []],
  ["scripts/build-release-identity.mjs", []],
];

const SETTLE_CACHE_TARGETS = [
  ".vercel/output",
  ".tanstack",
  ".nitro",
  "dist",
  "artifacts/harness",
];

function safeRealpath(targetPath) {
  const resolved = path.resolve(targetPath);
  try {
    return fs.realpathSync(resolved);
  } catch {
    return resolved;
  }
}

function inspectGitEntry(rootDir) {
  const gitPath = path.join(rootDir, ".git");
  const stat = fs.lstatSync(gitPath, { throwIfNoEntry: false });
  const unknown = { isMainCheckout: false, isLinkedWorktree: false, mainRoot: null };
  const main = { isMainCheckout: true, isLinkedWorktree: false, mainRoot: rootDir };
  if (stat?.isDirectory()) return main;
  if (!stat?.isFile()) return unknown;
  // Submodules and --separate-git-dir also use a .git file. Only Git's
  // registered linked tree, with its reciprocal pointer, is safe to clean.
  try {
    const paths = execFileSync(
      "git",
      ["rev-parse", "--path-format=absolute", "--git-dir", "--git-common-dir", "--show-toplevel"],
      { cwd: rootDir, env: createCleanCommandEnv(), encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
    ).trimEnd().split(/\r?\n/);
    if (paths.length !== 3) return unknown;
    const [gitDir, commonDir, top] = paths.map((p) => fs.realpathSync(p));
    if (top !== rootDir) return unknown;
    if (gitDir === commonDir) return main;
    if (path.dirname(gitDir) !== path.join(commonDir, "worktrees")) return unknown;
    const pointer = fs.readFileSync(path.join(gitDir, "gitdir"), "utf8").trimEnd();
    if (fs.realpathSync(path.resolve(gitDir, pointer)) !== gitPath) return unknown;
    return {
      isMainCheckout: false,
      isLinkedWorktree: true,
      mainRoot: path.basename(commonDir) === ".git" ? path.dirname(commonDir) : null,
    };
  } catch {
    return unknown;
  }
}

/**
 * Resolve the canonical main checkout directory for a worktree or checkout.
 */
export function resolveMainCheckout({
  worktreeRoot = process.cwd(),
  projectRoot,
  env = process.env,
} = {}) {
  const resolvedWorktree = safeRealpath(worktreeRoot);
  return projectRootFor(resolvedWorktree, inspectGitEntry(resolvedWorktree), projectRoot, env);
}

function projectRootFor(resolvedWorktree, entry, projectRoot, env) {
  if (typeof projectRoot === "string" && projectRoot.trim() !== "") {
    return safeRealpath(projectRoot.trim());
  }

  const gitCommonMain = entry.mainRoot;
  const envRootRaw = env?.T3CODE_PROJECT_ROOT;

  if (typeof envRootRaw === "string" && envRootRaw.trim() !== "") {
    const envCandidate = safeRealpath(envRootRaw.trim());
    if (!gitCommonMain || env !== process.env || envCandidate === gitCommonMain) {
      return envCandidate;
    }
  }

  return gitCommonMain ?? resolvedWorktree;
}

function createCleanCommandEnv(baseEnv = process.env) {
  const names = [
    "PATH",
    "HOME",
    "USERPROFILE",
    "SystemRoot",
    "SYSTEMROOT",
    "COMSPEC",
    "TMPDIR",
    "TMP",
    "TEMP",
    "LANG",
    "LC_ALL",
    "CI",
    "NO_COLOR",
    "FORCE_COLOR",
    "T3CODE_PROJECT_ROOT",
    "T3CODE_WORKTREE_PATH",
  ];
  const filtered = Object.fromEntries(
    names.filter((key) => baseEnv[key] != null).map((key) => [key, baseEnv[key]]),
  );
  return {
    ...filtered,
    DATABASE_URL: "",
    APPLY_DESTRUCTIVE_MIGRATIONS: "0",
  };
}

function runBootstrapScripts(targetRoot, cleanEnv) {
  const executedScripts = [];
  for (const [relativeScript, args] of BOOTSTRAP_SCRIPTS) {
    const scriptPath = path.join(targetRoot, relativeScript);
    if (!fs.existsSync(scriptPath)) {
      continue;
    }
    execFileSync(process.execPath, [scriptPath, ...args], {
      cwd: targetRoot,
      env: cleanEnv,
      stdio: "pipe",
    });
    executedScripts.push([relativeScript, ...args].join(" "));
  }
  return executedScripts;
}

/**
 * Prepare a linked Git worktree (or idempotently verify the main checkout)
 * without copying secret .env files.
 */
export function setupWorktree({
  worktreeRoot = process.cwd(),
  projectRoot,
  runCommands = true,
  env = process.env,
} = {}) {
  const resolvedWorktree = safeRealpath(worktreeRoot);
  const gitEntry = inspectGitEntry(resolvedWorktree);
  if (!gitEntry.isMainCheckout && !gitEntry.isLinkedWorktree)
    throw new Error("Setup requires a checkout or registered worktree root.");
  const mainRoot = projectRootFor(resolvedWorktree, gitEntry, projectRoot, env);
  const release = acquireLock(resolvedWorktree, { scope: "worktree" });
  try {
    return prepareDependencies(resolvedWorktree, mainRoot, gitEntry, runCommands, createCleanCommandEnv(env));
  } finally {
    release();
  }
}

function prepareDependencies(resolvedWorktree, mainRoot, gitEntry, runCommands, cleanEnv) {
  if (gitEntry.isMainCheckout) {
    const executedScripts = runCommands
      ? runBootstrapScripts(resolvedWorktree, cleanEnv)
      : [];
    return {
      worktreeRoot: resolvedWorktree,
      mainRoot,
      isMainCheckout: true,
      isLinkedWorktree: false,
      nodeModulesStrategy: "main-checkout-noop",
      secretIsolation: "verified-no-copy",
      executedScripts,
    };
  }

  const wtNodeModules = path.join(resolvedWorktree, "node_modules");
  const mainNodeModules = path.join(mainRoot, "node_modules");
  const wtLock = path.join(resolvedWorktree, "package-lock.json");
  const { entry, linkedToMain, canShare } = dependencyState(resolvedWorktree, mainRoot);
  let existingNodeModules = entry;
  if (existingNodeModules?.isSymbolicLink()) {
    // Never run npm ci through a stale link into another checkout.
    if (linkedToMain && !canShare) {
      fs.unlinkSync(wtNodeModules);
      existingNodeModules = undefined;
    } else if (!fs.statSync(wtNodeModules, { throwIfNoEntry: false })?.isDirectory()) {
      throw new Error("Cannot bootstrap with a broken node_modules link.");
    }
  }

  let nodeModulesStrategy = "existing";
  if (!existingNodeModules) {
    if (canShare) {
      const symlinkType = process.platform === "win32" ? "junction" : "dir";
      fs.symlinkSync(mainNodeModules, wtNodeModules, symlinkType);
      nodeModulesStrategy = "symlink";
    } else if (runCommands && fs.existsSync(wtLock)) {
      const npmBin = process.platform === "win32" ? "npm.cmd" : "npm";
      execFileSync(npmBin, ["ci"], {
        cwd: resolvedWorktree,
        env: cleanEnv,
        stdio: "pipe",
      });
      nodeModulesStrategy = "npm-ci";
    } else {
      nodeModulesStrategy = "manual-npm-ci-required";
    }
  }

  const executedScripts = runCommands
    ? runBootstrapScripts(resolvedWorktree, cleanEnv)
    : [];

  return {
    worktreeRoot: resolvedWorktree,
    mainRoot,
    isMainCheckout: false,
    isLinkedWorktree: gitEntry.isLinkedWorktree,
    nodeModulesStrategy,
    secretIsolation: "verified-no-copy",
    executedScripts,
  };
}

// Every segment must be a directory inside this worktree. A lexical
// prefix check alone would follow e.g. .vercel -> another checkout.
function cacheDirectories(root) {
  return SETTLE_CACHE_TARGETS.filter((relativeTarget) => {
    let current = root;
    for (const segment of relativeTarget.split("/")) {
      current = path.join(current, segment);
      if (!fs.lstatSync(current, { throwIfNoEntry: false })?.isDirectory()) return false;
    }
    return true;
  });
}

// Caches may contain a checkout or staged files. Leave that whole target
// alone. Directory entries avoid following symlinks during the scan.
function containsCheckout(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (entry.name === ".git") return true;
    if (entry.isDirectory() && containsCheckout(path.join(directory, entry.name))) return true;
  }
  return false;
}

/** Reclaim transient caches only in an idle, registered worktree. */
export function settleWorktree({
  worktreeRoot = process.cwd(),
  force = false,
} = {}) {
  const root = safeRealpath(worktreeRoot);
  const { isMainCheckout, isLinkedWorktree } = inspectGitEntry(root);
  const result = { worktreeRoot: root, isMainCheckout, isLinkedWorktree, removed: [] };
  const skip = (reason) => ({ ...result, skipped: true, reason });
  if (isMainCheckout && !force) return skip("main-checkout-protected");
  if (!isMainCheckout && !isLinkedWorktree) return skip("not-a-linked-worktree");

  let release;
  try {
    release = acquireLock(root, { scope: "worktree" });
  } catch (error) {
    if (error.code === "HARNESS_LOCK_BUSY") return skip("worktree-busy");
    throw error;
  }
  try {
    const tracked = git(root, ["ls-files", "--cached", "-z", "--", ...SETTLE_CACHE_TARGETS]).split("\0");
    for (const target of cacheDirectories(root)) {
      if (tracked.some((file) => file === target || file.startsWith(`${target}/`))) continue;
      if (containsCheckout(path.join(root, target))) continue;
      fs.rmSync(path.join(root, target), { recursive: true, force: true });
      result.removed.push(target);
    }
    return { ...result, skipped: false, reason: null };
  } finally {
    release();
  }
}

/**
 * Inspect worktree linkage, dependency link state, and reclaimable caches.
 */
export function worktreeStatus({
  worktreeRoot = process.cwd(),
  projectRoot,
  env = process.env,
} = {}) {
  const resolvedWorktree = safeRealpath(worktreeRoot);
  const gitEntry = inspectGitEntry(resolvedWorktree);
  const mainRoot = projectRootFor(resolvedWorktree, gitEntry, projectRoot, env);
  const isMainCheckout = gitEntry.isMainCheckout;

  const nmPath = path.join(resolvedWorktree, "node_modules");
  const { entry: nmStat, lockfilesMatch } = dependencyState(resolvedWorktree, mainRoot);
  const isSymlink = Boolean(nmStat?.isSymbolicLink());

  const presentCaches = cacheDirectories(resolvedWorktree);

  return {
    worktreeRoot: resolvedWorktree,
    mainRoot,
    isMainCheckout,
    isLinkedWorktree: gitEntry.isLinkedWorktree,
    lockfilesMatch,
    nodeModules: {
      exists: Boolean(nmStat),
      isSymlink,
      target: isSymlink ? safeRealpath(nmPath) : null,
    },
    envPresent: fs.existsSync(path.join(resolvedWorktree, ".env")),
    presentCaches,
  };
}

function parseCliArgs(argv) {
  const command = argv[0] ?? "status";
  const options = {
    worktreeRoot: process.cwd(),
    projectRoot: undefined,
    force: false,
    runCommands: true,
    json: false,
  };

  for (let i = 1; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--force") {
      options.force = true;
    } else if (arg === "--no-commands") {
      options.runCommands = false;
    } else if (arg === "--json") {
      options.json = true;
    } else if (arg === "--worktree-root" && argv[i + 1]) {
      options.worktreeRoot = argv[i + 1];
      i += 1;
    } else if (arg === "--project-root" && argv[i + 1]) {
      options.projectRoot = argv[i + 1];
      i += 1;
    } else {
      throw new Error(`Unknown CLI argument: ${arg}`);
    }
  }

  return { command, options };
}

function runCli(argv) {
  const { command, options } = parseCliArgs(argv);

  if (command === "setup") {
    const result = setupWorktree({
      worktreeRoot: options.worktreeRoot,
      projectRoot: options.projectRoot,
      runCommands: options.runCommands,
    });
    if (options.json) {
      console.log(JSON.stringify(result, null, 2));
      return;
    }
    console.log(
      `[t3-worktree] setup complete (${result.isMainCheckout ? "main-checkout" : "worktree"}): node_modules=${result.nodeModulesStrategy}`,
    );
    if (result.executedScripts.length > 0) {
      console.log(`[t3-worktree] bootstrapped: ${result.executedScripts.join(", ")}`);
    }
    return;
  }

  if (command === "settle") {
    const result = settleWorktree({
      worktreeRoot: options.worktreeRoot,
      force: options.force,
    });
    if (options.json) {
      console.log(JSON.stringify(result, null, 2));
      return;
    }
    if (result.skipped) {
      console.log(
        `[t3-worktree] settle skipped (${result.reason}): ${result.worktreeRoot}`,
      );
      return;
    }
    console.log(
      `[t3-worktree] settle removed ${result.removed.length} cache path(s): ${result.removed.join(", ") || "none"}`,
    );
    return;
  }

  if (command === "status") {
    const result = worktreeStatus({
      worktreeRoot: options.worktreeRoot,
      projectRoot: options.projectRoot,
    });
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  throw new Error(
    `Unknown subcommand "${command}". Expected one of: setup | settle | status`,
  );
}

if (
  process.argv[1] &&
  safeRealpath(fileURLToPath(import.meta.url)) === safeRealpath(process.argv[1])
) {
  try {
    runCli(process.argv.slice(2));
  } catch (error) {
    console.error(
      `[t3-worktree] error: ${error instanceof Error ? error.message : String(error)}`,
    );
    process.exitCode = 1;
  }
}
