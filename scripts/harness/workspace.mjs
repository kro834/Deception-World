import { createHash } from "node:crypto";
import { copyFile, lstat, mkdir, readFile, readlink, rm, symlink } from "node:fs/promises";
import { join, parse, sep } from "node:path";
import { git } from "./runtime.mjs";

// Apply this before planning, reporting and copying. Never include a private
// configuration path or its contents in diagnostics or the workspace digest.
export function isWorkspaceFile(name) {
  return !name
    .split(/[\\/]/)
    .some((part) => /^\.env(?:\.|$)/i.test(part) && part !== ".env.example");
}

const records = (root, args) => git(root, args).split("\0").filter(Boolean);

function changes(root, sha) {
  const files = new Map();
  const diff = records(root, ["diff", "--name-status", "--no-renames", "-z", sha]);
  for (let i = 0; i < diff.length; i += 2) {
    if (isWorkspaceFile(diff[i + 1])) files.set(diff[i + 1], diff[i] === "D");
  }
  for (const file of records(root, ["ls-files", "--others", "--exclude-standard", "-z"])) {
    // Git reports nested repositories, including a checkout under TMPDIR, as
    // directory entries. Never recursively copy their contents or ignored files.
    if (!file.endsWith("/") && isWorkspaceFile(file)) files.set(file, false);
  }
  return files;
}

function rejectLink() {
  throw new Error("A workspace symbolic link is unsafe for an isolated build.");
}

async function inspect(path) {
  try {
    return await lstat(path);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return null;
  }
}

// Follow each component in order, including intervening links before "..".
// realpath alone cannot validate a dangling link that a build may write through.
async function validateLink(directory, name) {
  const pending = name.split("/");
  const resolved = [];
  let hops = 0;
  while (pending.length) {
    const part = pending.shift();
    if (!part || part === ".") continue;
    if (part === "..") {
      if (!resolved.length) rejectLink();
      resolved.pop();
      continue;
    }
    if (!isWorkspaceFile(part) || /^(?:\.git|node_modules)$/i.test(part)) rejectLink();
    const path = join(directory, ...resolved, part);
    if ((await inspect(path))?.isSymbolicLink()) {
      const target = await readlink(path);
      if (parse(target).root || ++hops > 40) rejectLink();
      pending.unshift(...target.split(sep === "\\" ? /[\\/]/ : "/"));
    } else {
      resolved.push(part);
    }
  }
}

async function destination(directory, name) {
  let parent = directory;
  for (const part of name.split("/").slice(0, -1)) {
    parent = join(parent, part);
    const entry = await inspect(parent);
    if (!entry) await mkdir(parent);
    else if (!entry.isDirectory()) rejectLink();
  }
  const target = join(directory, name);
  // A newly added file may replace an empty directory left by tracked deletions.
  await rm(target, { recursive: true, force: true });
  return target;
}

export async function prepareWorkspace({ root, directory, sha, overlay, signal }) {
  const gitDir = ["rev-parse", "--absolute-git-dir"];
  if (overlay && git(root, gitDir) === git(directory, gitDir)) {
    throw new Error("A candidate requires a separate Git worktree.");
  }
  const dirty = overlay ? changes(root, sha) : new Map();
  const links = [];
  // Remove the old tracked leaves first, before creating any replacement link
  // or changing a file into a directory. Baseline builds need link checks too.
  for (const entry of records(directory, ["ls-files", "--stage", "-z"])) {
    signal?.throwIfAborted();
    const name = entry.slice(entry.indexOf("\t") + 1);
    if (!isWorkspaceFile(name))
      throw new Error("Tracked local environment configuration is not allowed in isolated builds.");
    if (dirty.has(name)) await rm(join(directory, name), { force: true });
    else if (entry.startsWith("120000 ")) links.push(name);
  }
  const digest = createHash("sha256");
  const dirtyFiles = [...dirty.keys()].sort();
  for (const name of dirtyFiles) {
    signal?.throwIfAborted();
    digest.update(name).update("\0");
    if (dirty.get(name)) {
      digest.update("deleted\0");
      continue;
    }
    const source = join(root, name);
    const info = await lstat(source);
    const target = await destination(directory, name);
    if (info.isSymbolicLink()) {
      const link = await readlink(source);
      if (parse(link).root || !isWorkspaceFile(link)) rejectLink();
      await symlink(link, target);
      links.push(name);
      digest.update("link\0").update(link).update("\0");
    } else if (info.isFile()) {
      await copyFile(source, target);
      const data = await readFile(target);
      digest.update(`file:${info.mode}:${data.length}\0`).update(data);
    } else {
      throw new Error("Unsupported workspace entry in isolated build.");
    }
  }
  for (const link of links) {
    signal?.throwIfAborted();
    await validateLink(directory, link);
  }
  if (overlay)
    return {
      dirtyFiles,
      fingerprint: digest.digest("hex"),
      buildIsolation:
        "Detached revision plus workspace changes, excluding local environment files.",
    };
}
