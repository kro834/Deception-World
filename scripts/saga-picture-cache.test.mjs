import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

// vite.config.ts tells phones to keep these pictures for a year without asking
// again. A picture changed under the same name would never reach them: give new
// art a new dated name (and a line here), never new bytes to an old one.
const PINNED = JSON.parse(readFileSync(new URL("./saga-picture-cache.json", import.meta.url), "utf8"));

const config = readFileSync(new URL("../vite.config.ts", import.meta.url), "utf8");
const list = config.match(/const SAGA_DATED_PICTURES = \[([\s\S]*?)\n\];/);

const files = () => [...list[1].matchAll(/"\/([^"]+)"/g)].flatMap(([, path]) => {
  if (!path.endsWith("/**")) return [path];
  const folder = path.slice(0, -3);
  return readdirSync(new URL(`../public/${folder}`, import.meta.url), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && !entry.name.startsWith("."))
    .map((entry) => `${entry.parentPath.split("/public/").pop().replace(/\/$/, "")}/${entry.name}`);
}).sort();

test("the pictures phones keep for a year never change under their name", () => {
  assert.ok(list, "vite.config.ts names the dated saga pictures");
  const now = Object.fromEntries(files().map((path) => {
    const url = new URL(`../public/${path}`, import.meta.url);
    assert.ok(existsSync(url), path);
    return [path, createHash("sha256").update(readFileSync(url)).digest("hex")];
  }));
  assert.ok(Object.keys(now).length > 19);
  assert.deepEqual(now, PINNED);
});
