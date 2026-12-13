import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";

test("the thumbnail builder loads the current registry and skips an unmatched path", () => {
  // Deny writes and child processes even if the job filter regresses.
  const script = fileURLToPath(new URL("./build-thumbnail-variants.mjs", import.meta.url));
  const output = execFileSync(
    process.execPath,
    ["--permission", "--allow-fs-read=*", script, "/__thumbnail_no_match__.webp"],
    { encoding: "utf8" },
  );
  assert.equal(output.trim(), "No matching thumbnail variants.");
});
