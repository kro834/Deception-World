#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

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
  return {
    gitPath,
    exists: Boolean(stat),
    isLinkedWorktree: Boolean(stat?.isFile()),
    isMainCheckoutDir: Boolean(stat?.isDirectory()),
  };
}

function resolveGitCommonMainRoot(worktreeRoot) {
  try {
    const rawCommonDir = execFileSync("git", ["rev-parse", "--git-common-dir"], {
      cwd: worktreeRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    if (!rawCommonDir) {
      return null;
    }
    const absCommonDir = safeRealpath(path.resolve(worktreeRoot, rawCommonDir));
    return safeRealpath(path.dirname(absCommonDir));
  } catch {
    return null;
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
  if (typeof projectRoot === "string" && projectRoot.trim() !== "") {
    return safeRealpath(projectRoot.trim());
  }

  const resolvedWorktree = safeRealpath(worktreeRoot);
  const gitCommonMain = resolveGitCommonMainRoot(resolvedWorktree);
  const envRootRaw = env?.T3CODE_PROJECT_ROOT;

  if (typeof envRootRaw === "string" && envRootRaw.trim() !== "") {
    const envCandidate = safeRealpath(envRootRaw.trim());
    if (!gitCommonMain || env !== process.env || envCandidate === gitCommonMain) {
      return envCandidate;
    }
  }

  return gitCommonMain ?? resolvedWorktree;
}

function areFilesByteIdentical(fileA, fileB) {
  const statA = fs.statSync(fileA, { throwIfNoEntry: false });
  const statB = fs.statSync(fileB, { throwIfNoEntry: false });
  if (!statA?.isFile() || !statB?.isFile() || statA.size !== statB.size) {
    return false;
  }
  return fs.readFileSync(fileA).equals(fs.readFileSync(fileB));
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
  const mainRoot = resolveMainCheckout({
    worktreeRoot: resolvedWorktree,
    projectRoot,
    env,
  });
  const gitEntry = inspectGitEntry(resolvedWorktree);
  const isMainCheckout =
    resolvedWorktree === mainRoot ||
    (gitEntry.isMainCheckoutDir && !gitEntry.isLinkedWorktree);
  const cleanEnv = createCleanCommandEnv(env);

  if (isMainCheckout) {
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
  const mainLock = path.join(mainRoot, "package-lock.json");
  const existingNodeModules = fs.lstatSync(wtNodeModules, { throwIfNoEntry: false });

  let nodeModulesStrategy = "existing";
  if (!existingNodeModules) {
    const mainNodeModulesStat = fs.statSync(mainNodeModules, { throwIfNoEntry: false });
    const locksMatch = areFilesByteIdentical(mainLock, wtLock);

    if (locksMatch && mainNodeModulesStat?.isDirectory()) {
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

/**
 * Reclaim bloated build/harness cache directories inside a settled linked worktree.
 * Strictly refuses to delete inside the main checkout unless force === true.
 */
export function settleWorktree({
  worktreeRoot = process.cwd(),
  force = false,
} = {}) {
  const resolvedWorktree = safeRealpath(worktreeRoot);
  const gitEntry = inspectGitEntry(resolvedWorktree);

  if (!force) {
    if (gitEntry.isMainCheckoutDir) {
      return {
        worktreeRoot: resolvedWorktree,
        isMainCheckout: true,
        isLinkedWorktree: false,
        skipped: true,
        reason: "main-checkout-protected",
        removed: [],
      };
    }
    if (!gitEntry.isLinkedWorktree) {
      return {
        worktreeRoot: resolvedWorktree,
        isMainCheckout: false,
        isLinkedWorktree: false,
        skipped: true,
        reason: "not-a-linked-worktree",
        removed: [],
      };
    }
  }

  const removed = [];
  for (const relativeTarget of SETTLE_CACHE_TARGETS) {
    const absTarget = path.resolve(resolvedWorktree, relativeTarget);
    const relativeCheck = path.relative(resolvedWorktree, absTarget);
    if (
      !relativeCheck ||
      relativeCheck.startsWith("..") ||
      path.isAbsolute(relativeCheck)
    ) {
      continue;
    }
    const stat = fs.lstatSync(absTarget, { throwIfNoEntry: false });
    if (stat) {
      fs.rmSync(absTarget, { recursive: true, force: true });
      removed.push(relativeTarget);
    }
  }

  return {
    worktreeRoot: resolvedWorktree,
    isMainCheckout: gitEntry.isMainCheckoutDir,
    isLinkedWorktree: gitEntry.isLinkedWorktree,
    skipped: false,
    reason: null,
    removed,
  };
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
  const mainRoot = resolveMainCheckout({
    worktreeRoot: resolvedWorktree,
    projectRoot,
    env,
  });
  const gitEntry = inspectGitEntry(resolvedWorktree);
  const isMainCheckout =
    resolvedWorktree === mainRoot ||
    (gitEntry.isMainCheckoutDir && !gitEntry.isLinkedWorktree);

  const nmPath = path.join(resolvedWorktree, "node_modules");
  const nmStat = fs.lstatSync(nmPath, { throwIfNoEntry: false });
  const isSymlink = Boolean(nmStat?.isSymbolicLink());

  const wtLock = path.join(resolvedWorktree, "package-lock.json");
  const mainLock = path.join(mainRoot, "package-lock.json");
  const lockfilesMatch =
    fs.existsSync(wtLock) && fs.existsSync(mainLock)
      ? areFilesByteIdentical(mainLock, wtLock)
      : null;

  const presentCaches = SETTLE_CACHE_TARGETS.filter((relPath) =>
    Boolean(fs.lstatSync(path.join(resolvedWorktree, relPath), { throwIfNoEntry: false })),
  );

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
