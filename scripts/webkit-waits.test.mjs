import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { checkArgs } from "./harness/runtime.mjs";
import { planChecks } from "./harness/selection.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));

test("every planned verify script, and no other check, loads the shared WebKit waits", () => {
  const { checks } = planChecks({ files: ["src/components/gallery/gallery-page.tsx"], root });
  const shared = checks.filter((check) => /^scripts\/verify-/.test(check.args[0]));
  assert.ok(shared.some((check) => check.browsers?.includes("webkit")));
  for (const check of checks) {
    const args = checkArgs(check, root);
    if (!shared.includes(check)) {
      assert.deepEqual(args, check.args, check.id);
      continue;
    }
    assert.equal(check.command, process.execPath, check.id);
    assert.equal(args[0], "--import", check.id);
    assert.ok(existsSync(fileURLToPath(args[1])), check.id);
    assert.deepEqual(args.slice(2), check.args, check.id);
  }
});
