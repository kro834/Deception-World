import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const script = fileURLToPath(new URL("./sync-source-parts.mjs", import.meta.url));

test("source parts match authoritative files without modifying the checkout", () => {
  const result = spawnSync(process.execPath, [script, "--check"], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr || result.stdout);
});

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "dw-source-parts-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const entry = join(root, "scripts", "sync-source-parts.mjs");
  mkdirSync(dirname(entry));
  copyFileSync(script, entry);
  function group(target, source, chunks) {
    const dir = join(root, "source-parts", target);
    mkdirSync(dir, { recursive: true });
    if (source !== undefined) {
      mkdirSync(dirname(join(root, target)), { recursive: true });
      writeFileSync(join(root, target), source);
    }
    const files = chunks.map((chunk, index) => {
      const file = join(dir, `${index + 1}.part`);
      writeFileSync(file, chunk);
      utimesSync(file, 1_000_000_000, 1_000_000_000);
      return file;
    });
    return {
      contents: () => files.map((file) => readFileSync(file, "utf8")),
      times: () => files.map((file) => statSync(file).mtimeMs),
    };
  }
  const run = (...args) => spawnSync(process.execPath, [entry, ...args], { encoding: "utf8" });
  return { group, run };
}

test("a normal sync preserves existing matching splits and their timestamps", (t) => {
  const { group, run } = fixture(t);
  const chunks = ["一\n", "二\n三\n四\n"];
  const world = group("src/world.ts", chunks.join(""), chunks);
  const before = world.times();
  assert.equal(run("--check").status, 0);
  const sync = run();
  assert.equal(sync.status, 0, sync.stderr);
  assert.match(sync.stdout, /synchronized 1 source groups/);
  assert.deepEqual(world.contents(), chunks);
  assert.deepEqual(world.times(), before);
});

test("only the requested stale group is split again, keeping identical chunks untouched", (t) => {
  const { group, run } = fixture(t);
  const target = "src/current.ts";
  const current = group(target, "one\n\ntwo\nnew", ["one\n", "\ntwo\nold"]);
  const other = group("src/other.ts", "new", ["old"]);
  const [first] = current.times();
  const stale = run("--check", target);
  assert.notEqual(stale.status, 0);
  assert.match(stale.stderr, /Out-of-date source parts/);
  assert.deepEqual(current.contents(), ["one\n", "\ntwo\nold"]);
  assert.equal(run(target).status, 0);
  assert.deepEqual(current.contents(), ["one\n", "\ntwo\nnew"]);
  assert.equal(current.times()[0], first);
  assert.deepEqual(other.contents(), ["old"]);
  assert.equal(run(target, "--check").status, 0);
});

test("check tolerates different line endings while sync restores the source's exact text", (t) => {
  const { group, run } = fixture(t);
  const parts = group("src/lines.ts", "a\r\nb\r\n", ["a\n", "b\n"]);
  assert.equal(run("--check").status, 0);
  assert.deepEqual(parts.contents(), ["a\n", "b\n"]);
  assert.equal(run().status, 0);
  assert.deepEqual(parts.contents(), ["a\r\n", "b\r\n"]);
});

test("missing source files and unknown requested groups still fail", (t) => {
  const { group, run } = fixture(t);
  group("src/missing.ts", undefined, ["kept"]);
  const missing = run();
  assert.notEqual(missing.status, 0);
  assert.match(missing.stderr, /Missing authoritative source/);
  const unknown = run("src/unknown.ts");
  assert.notEqual(unknown.status, 0);
  assert.match(unknown.stderr, /Synchronized 0 of 1 requested source groups/);
});
