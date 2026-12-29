import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

test("private export checks explain missing inputs and fail for a supplied unreadable file", (t) => {
  const directory = mkdtempSync(join(tmpdir(), "dw-optional-tests-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const env = {
    ...process.env,
    WORLD_TIMELINE_20261222_SOURCE: "",
    WORLD_TIMELINE_20261225_SOURCE: join(directory, "missing export.txt"),
  };
  delete env.NODE_TEST_CONTEXT;
  delete env.WORLD_TIMELINE_20261215_SOURCE;
  const file = fileURLToPath(new URL("./world-flow-ep7.test.mjs", import.meta.url));
  const result = spawnSync(process.execPath, ["--test", "--test-reporter=tap", file], {
    env,
    encoding: "utf8",
    timeout: 15_000,
  });

  assert.ifError(result.error);
  assert.equal(result.status, 1, result.stdout + result.stderr);
  const skips = result.stdout.match(/# SKIP[^\r\n]*/g);
  assert.deepEqual(skips, [
    "# SKIP Set WORLD_TIMELINE_20261215_SOURCE to the local owner-supplied export",
    "# SKIP Set WORLD_TIMELINE_20261222_SOURCE to the local owner-supplied export",
  ]);
  assert.match(result.stdout, /^not ok \d+ - the revised EP7 .* December 25 account/m);
  assert.match(result.stdout, /\bENOENT\b/);
});
