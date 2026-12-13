import { lstatSync, readFileSync, readlinkSync, realpathSync, statSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { git } from "./runtime.mjs";

function canonical(path) {
  try {
    return realpathSync(path);
  } catch {
    // A broken link can still be identified by its intended destination.
    return resolve(path);
  }
}

export function dependencyState(worktreeRoot, mainRoot) {
  const modules = join(worktreeRoot, "node_modules");
  const shared = join(mainRoot, "node_modules");
  const entry = lstatSync(modules, { throwIfNoEntry: false });
  const linkedToMain = Boolean(
    worktreeRoot !== mainRoot &&
    entry?.isSymbolicLink() &&
    canonical(resolve(worktreeRoot, readlinkSync(modules))) === canonical(shared),
  );
  const localLock = join(worktreeRoot, "package-lock.json");
  const mainLock = join(mainRoot, "package-lock.json");
  const regular = (file) => statSync(file, { throwIfNoEntry: false })?.isFile();
  const lockfilesMatch = regular(localLock) && regular(mainLock)
    ? readFileSync(localLock).equals(readFileSync(mainLock))
    : null;
  const canShare = Boolean(
    worktreeRoot !== mainRoot && lockfilesMatch &&
    statSync(shared, { throwIfNoEntry: false })?.isDirectory(),
  );
  return { entry, linkedToMain, lockfilesMatch, canShare };
}

// A T3 link may have been valid when created. A changed lockfile can make
// even the static checks use stale dependencies before a build is started.
export function assertCurrentDependencies(root, env = process.env) {
  if (!lstatSync(join(root, "node_modules"), { throwIfNoEntry: false })?.isSymbolicLink()) return;
  const common = git(root, ["rev-parse", "--path-format=absolute", "--git-common-dir"]);
  if (common === git(root, ["rev-parse", "--absolute-git-dir"])) return;
  // --separate-git-dir has no conventional parent checkout. Use the same
  // project root that T3 supplied when setting up this linked worktree.
  const project = basename(common) === ".git" ? dirname(common) : env.T3CODE_PROJECT_ROOT?.trim();
  if (!project) return;
  const main = canonical(project);
  if (canonical(root) === main) return;
  const state = dependencyState(root, main);
  if (state.linkedToMain && !state.canShare)
    throw new Error(
      "The shared node_modules no longer matches this worktree. Run node scripts/t3-worktree.mjs setup and retry.",
    );
}
