#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const partsRoot = join(root, "source-parts");
const checkOnly = process.argv.includes("--check");
const requested = new Set(
  process.argv
    .slice(2)
    .filter((value) => value !== "--check")
    .map((value) => value.replaceAll("/", sep)),
);

function listPartGroups(dir, groups = new Map()) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) listPartGroups(path, groups);
    else if (entry.name.endsWith(".part")) {
      const group = relative(partsRoot, dirname(path));
      const files = groups.get(group) ?? [];
      files.push(path);
      groups.set(group, files);
    }
  }
  return groups;
}

function splitAtLineBoundaries(content, count) {
  const lines = content.match(/[^\n]*\n|[^\n]+$/g) ?? [""];
  const boundaries = [0];
  for (let index = 1; index < count; index += 1) {
    const start = boundaries.at(-1) ?? 0;
    let end = Math.floor((lines.length * index) / count);
    while (end > start && /^\s*\n$/.test(lines[end - 1])) end -= 1;
    boundaries.push(end);
  }
  boundaries.push(lines.length);
  return Array.from({ length: count }, (_, index) =>
    lines.slice(boundaries[index], boundaries[index + 1]).join(""),
  );
}

const partGroups = listPartGroups(partsRoot);
// The inventory survives removal of a group's last part.
const declared = new Set(
  JSON.parse(readFileSync(new URL("./sync-source-parts.groups.json", import.meta.url), "utf8"))
    .map((target) => target.replaceAll("/", sep)),
);
const targets = requested.size ? requested : new Set([...declared, ...partGroups.keys()]);
for (const target of targets) {
  const registered = declared.has(target);
  const hasParts = partGroups.has(target);
  if (registered && !hasParts) throw new Error(`Missing source parts: ${target}`);
  if (!registered && hasParts) {
    throw new Error(
      `Unregistered source-part group: ${target}. Add it to scripts/sync-source-parts.groups.json.`,
    );
  }
}

let synced = 0;
for (const [relativeTarget, partFiles] of partGroups) {
  if (requested.size && !requested.has(relativeTarget)) continue;
  const target = resolve(root, relativeTarget);
  if (!existsSync(target)) throw new Error(`Missing authoritative source: ${relativeTarget}`);
  partFiles.sort();
  const source = readFileSync(target, "utf8");
  const parts = partFiles.map((part) => readFileSync(part, "utf8"));
  const assembled = parts.join("");
  if (checkOnly) {
    const normalize = (text) => text.replaceAll("\r\n", "\n");
    if (normalize(source) !== normalize(assembled)) {
      throw new Error(`Out-of-date source parts: ${relativeTarget}`);
    }
    synced += 1;
    continue;
  }
  // Existing boundaries are valid when they reproduce the exact source.
  // Only --check tolerates differences in line endings.
  if (source !== assembled) {
    const chunks = splitAtLineBoundaries(source, partFiles.length);
    partFiles.forEach((part, index) => {
      if (parts[index] !== chunks[index]) writeFileSync(part, chunks[index], "utf8");
    });
  }
  console.log(`${relativeTarget}  ${partFiles.length} parts synchronized`);
  synced += 1;
}

if (requested.size && synced !== requested.size) {
  throw new Error(`Synchronized ${synced} of ${requested.size} requested source groups`);
}
console.log(`${checkOnly ? "verified" : "synchronized"} ${synced} source groups`);
