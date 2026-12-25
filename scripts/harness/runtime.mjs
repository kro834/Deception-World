import { spawn, execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createServer } from "node:net";
import {
  createWriteStream,
  mkdtempSync,
  openSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { finished } from "node:stream/promises";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";

export function localUrl(value) {
  const url = new URL(value);
  if (!["http:", "https:"].includes(url.protocol) || !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) || url.username || url.password || url.search || url.hash || url.pathname !== "/") {
    throw new Error("Harness targets must be credential-free loopback origins (http://127.0.0.1:PORT).");
  }
  return url.origin;
}

// Only the explicit Chromium override changes the default Chrome channel.
export function browserChannel(env = process.env) {
  return env.PW_BROWSER_CHANNEL === "chromium" ? "chromium" : "chrome";
}

// Never pass ambient deployment/database credentials to builds or browser tests.
export function localEnvironment(extra = {}, source = process.env) {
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
    "PLAYWRIGHT_BROWSERS_PATH",
    "PW_BROWSER_CHANNEL",
    "T3CODE_PROJECT_ROOT",
    "T3CODE_WORKTREE_PATH",
  ];
  const env = Object.fromEntries(names.filter((key) => source[key] != null).map((key) => [key, source[key]]));
  return { ...env, ...extra, DATABASE_URL: "", APPLY_DESTRUCTIVE_MIGRATIONS: "0" };
}

export function git(root, args) {
  // Use the same checkout for locking, planning and builds. Inherited GIT_DIR,
  // GIT_COMMON_DIR and GIT_WORK_TREE may point at a different worktree.
  return execFileSync("git", args, {
    cwd: root,
    env: localEnvironment(),
    encoding: "utf8",
    maxBuffer: 8 * 1024 * 1024,
  }).replace(/\r?\n$/, ""); // Preserve literal whitespace in NUL-delimited paths.
}

export function revision(root, ref) {
  // Resolve options as values; reject ambiguous leading flags before invoking git.
  if (!ref || ref.startsWith("-") || /[\0\r\n]/.test(ref)) throw new Error("Invalid Git reference");
  return git(root, ["rev-parse", "--verify", "--end-of-options", `${ref}^{commit}`]);
}

export function changedFiles(root, baseRef) {
  const baseSha = revision(root, baseRef);
  const output = (args) => git(root, args).split("\0").filter(Boolean);
  return {
    baseSha,
    files: [
      ...new Set([
        ...output(["diff", "--name-only", "-z", "--no-renames", `${baseSha}...HEAD`]),
        ...output(["diff", "--name-only", "-z", "--no-renames", "HEAD"]),
        ...output(["ls-files", "--others", "--exclude-standard", "-z"]),
      ]),
    ].sort(),
  };
}

function lockBusy(scope, pid) {
  const owner = pid ? ` (PID ${pid})` : "";
  const error = new Error(`Another harness owns this ${scope}${owner}. Try again after it exits.`);
  return Object.assign(error, { code: "HARNESS_LOCK_BUSY", scope });
}

function removeOwner(directory, owner) {
  // A simultaneous stale-owner cleanup may already have installed a successor.
  // Remove only the observed token and never recursively remove the shared path.
  if (owner) rmSync(join(directory, owner), { force: true });
  try {
    rmdirSync(directory);
  } catch (error) {
    if (!["ENOENT", "ENOTEMPTY", "EEXIST"].includes(error.code)) throw error;
  }
}

function claimLock(root, scope) {
  // Resolve against the requested checkout, regardless of inherited Git or TMPDIR settings.
  const cwd = realpathSync(root);
  const flag = scope === "worktree" ? "--absolute-git-dir" : "--git-common-dir";
  const gitDir = git(cwd, ["rev-parse", flag]);
  const directory = resolve(cwd, gitDir, `dw-harness-${scope}.lock`);
  const pending = mkdtempSync(`${directory}.`);
  const owner = `${process.pid}.${randomUUID()}`;
  try {
    // Publish a complete, nonempty directory atomically. Rename cannot replace
    // another nonempty directory, even if both contenders just saw a stale PID.
    writeFileSync(join(pending, owner), "", { mode: 0o600 });
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        renameSync(pending, directory);
        return () => removeOwner(directory, owner);
      } catch (error) {
        const windowsConflict = process.platform === "win32" && error.code === "EPERM";
        if (!windowsConflict && !["EEXIST", "ENOTEMPTY"].includes(error.code)) throw error;
      }
      let entries;
      try {
        entries = readdirSync(directory);
      } catch (error) {
        if (error.code === "ENOENT") continue;
        throw error;
      }
      if (entries.length === 0) {
        removeOwner(directory);
        continue;
      }
      const [prior] = entries;
      const match = /^([1-9]\d*)\.[0-9a-f-]{36}$/.exec(prior);
      if (entries.length !== 1 || !match) throw new Error(`Invalid harness lock: ${directory}`);
      const pid = Number(match[1]);
      try {
        process.kill(pid, 0);
      } catch (error) {
        if (error.code === "ESRCH") {
          removeOwner(directory, prior);
          continue;
        }
        if (error.code !== "EPERM") throw error;
      }
      throw lockBusy(scope, pid);
    }
    throw lockBusy(scope);
  } catch (error) {
    rmSync(pending, { recursive: true, force: true });
    throw error;
  }
}

// A verifier that also runs standalone must not lock out the harness that
// launched it. Only a direct child of the owner of BOTH locks can share them.
// The child never deletes either claim. Standalone runs still acquire both.
export function acquireVerifierLock(root) {
  if (process.env.T3_VERIFIER_LOCK !== "parent") return acquireLock(root);
  const cwd = realpathSync(root);
  for (const scope of ["worktree", "repository"]) {
    const flag = scope === "worktree" ? "--absolute-git-dir" : "--git-common-dir";
    const gitDir = git(cwd, ["rev-parse", flag]);
    const directory = resolve(cwd, gitDir, `dw-harness-${scope}.lock`);
    const entries = readdirSync(directory);
    const match = /^([1-9]\d*)\.[0-9a-f-]{36}$/.exec(entries[0]);
    if (entries.length !== 1 || !match || Number(match[1]) !== process.ppid)
      throw lockBusy(scope);
  }
  return () => {};
}

export function acquireLock(root, { scope = "repository" } = {}) {
  if (scope !== "repository" && scope !== "worktree") {
    throw new Error(`Unsupported harness lock scope: ${scope}`);
  }
  const releaseWorktree = claimLock(root, "worktree");
  if (scope === "worktree") return releaseWorktree;
  let releaseRepository;
  try {
    releaseRepository = claimLock(root, "repository");
  } catch (error) {
    releaseWorktree();
    throw error;
  }
  return () => {
    try {
      releaseRepository();
    } finally {
      releaseWorktree();
    }
  };
}

/** The verify-*.mjs checks share one way of waiting in WebKit. Measurements stay untouched. */
export function checkArgs(check, root) {
  if (!check.args[0]?.startsWith("scripts/verify-")) return check.args;
  const waits = pathToFileURL(join(root, "scripts/helpers/webkit-waits.mjs")).href;
  return ["--import", waits, ...check.args];
}

export function launch(command, args, { cwd, env = {}, log, timeoutMs = 600000 } = {}) {
  // Open first: a missing or unwritable evidence directory must not leave a
  // detached command running after an unhandled stream error.
  const stream = log ? createWriteStream(log, { fd: openSync(log, "w") }) : null;
  let child;
  try {
    const commandEnv = localEnvironment(env);
    if (cwd && commandEnv.T3CODE_WORKTREE_PATH) commandEnv.T3CODE_WORKTREE_PATH = cwd;
    child = spawn(command, args, {
      cwd,
      env: commandEnv,
      shell: false,
      detached: process.platform !== "win32",
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (error) {
    stream?.destroy();
    throw error;
  }
  let timedOut = false;
  let closed = false;
  let killTimer;
  let killDeadline;
  const stopGraceMs = 2500;
  const kill = (signal) => {
    if (closed || !child.pid) return false;
    try {
      if (process.platform === "win32") {
        if (child.exitCode == null && child.signalCode == null) child.kill(signal);
      } else {
        // A descendant may still hold the output pipes after the leader exits.
        return process.kill(-child.pid, signal);
      }
    } catch {
      /* already exited */
    }
    return false;
  };
  const stop = () => {
    if (closed || killTimer) return;
    kill("SIGTERM");
    killDeadline = performance.now() + stopGraceMs;
    killTimer = setTimeout(() => {
      killDeadline = undefined;
      kill("SIGKILL");
    }, stopGraceMs);
    killTimer.unref();
  };
  const timer =
    timeoutMs > 0
      ? setTimeout(() => {
          timedOut = true;
          stop();
        }, timeoutMs)
      : null;
  child.stdout.on("data", (chunk) => stream?.write(chunk));
  child.stderr.on("data", (chunk) => stream?.write(chunk));
  const done = new Promise((resolveDone) => {
    let error;
    const flushed =
      stream &&
      finished(stream).catch((cause) => {
        error = `Log write failed: ${cause.message}`;
        stop();
      });
    child.on("error", (e) => {
      error ??= e.message;
    });
    child.once("close", async (code, signal) => {
      clearTimeout(timer);
      clearTimeout(killTimer);
      stream?.end();
      // Descendants with independent stdio do not keep the leader's pipes
      // open. On stop, retain the lock until our group exits or is killed.
      while (process.platform !== "win32" && killDeadline && kill(0)) {
        const remaining = killDeadline - performance.now();
        if (remaining <= 0) {
          kill("SIGKILL");
          break;
        }
        await delay(Math.min(remaining, 50));
      }
      closed = true;
      await flushed;
      resolveDone({ code, signal, timedOut, error: error ?? null });
    });
  });
  return { child, done, stop };
}

export async function freePort() {
  const server = createServer();
  await new Promise((yes, no) => {
    server.once("error", no);
    server.listen(0, "127.0.0.1", yes);
  });
  const port = server.address().port;
  await new Promise((yes, no) => server.close((error) => (error ? no(error) : yes())));
  return port;
}

export async function waitForPreview(url, processHandle, timeoutMs = 30_000, expectedSha, cancel) {
  const identityUrl = new URL("/release-identity.json", localUrl(url));
  const deadline = performance.now() + timeoutMs;
  const child = processHandle?.child;
  const assertRunning = () => {
    cancel?.throwIfAborted();
    if (child?.exitCode != null || child?.signalCode != null) {
      throw new Error("Preview exited before becoming ready; see preview log");
    }
  };

  while (performance.now() < deadline) {
    assertRunning();
    const remaining = Math.max(1, Math.ceil(deadline - performance.now()));
    const timeout = AbortSignal.timeout(Math.min(1500, remaining));
    const signal = cancel ? AbortSignal.any([timeout, cancel]) : timeout;
    const response = await fetch(identityUrl, { signal, redirect: "error" }).catch(() => null);
    cancel?.throwIfAborted();
    if (response?.ok) {
      const identity = await response.json().catch((error) => {
        if (signal.aborted) return null;
        throw new Error("Preview release identity is not valid JSON", { cause: error });
      });
      if (!signal.aborted && performance.now() <= deadline) {
        assertRunning();
        if (typeof identity?.sha !== "string" || !/^[0-9a-f]{40}$/u.test(identity.sha)) {
          throw new Error("Preview release identity does not contain a full commit SHA");
        }
        if (expectedSha != null && identity.sha !== expectedSha) {
          throw new Error(`Preview SHA mismatch: expected ${expectedSha}, received ${identity.sha}`);
        }
        return identity;
      }
    } else if (response?.body) {
      await response.body.cancel().catch(() => {});
    }
    const pause = Math.min(200, deadline - performance.now());
    if (pause > 0)
      await delay(pause, undefined, { signal: cancel }).catch((error) => {
        throw cancel?.reason ?? error;
      });
  }
  assertRunning();
  throw new Error("Preview readiness timed out");
}
