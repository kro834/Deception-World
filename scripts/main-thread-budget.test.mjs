import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

// Work that styled or laid out a whole page for nothing (2026-12-17, phone
// 390 at 4x CPU). Each test holds the cause, not a time.
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const gate = read("src/components/load-gate-controller.tsx");

test("the cover's entrance lead never asks a skipped chapter for its animations", () => {
  const start = gate.indexOf("function ownAnimations(");
  const source = gate.slice(start, gate.indexOf("\n}\n", start) + 2);
  const exports = {};
  runInNewContext(
    ts.transpileModule(`${source}\nexport { ownAnimations };`, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText,
    { exports },
  );
  const asked = [];
  const element = (name, options = {}) => ({
    name,
    getAnimations() {
      asked.push(name);
      return [`${name}-animation`];
    },
    ...options,
  });
  const main = element("main", {
    querySelectorAll: () => [
      element("title", { checkVisibility: () => true }),
      // content-visibility: auto, off the screen: drawn, but skipped just now.
      element("chapter", { checkVisibility: (options) => options?.contentVisibilityAuto !== true }),
      element("old-engine"),
    ],
  });
  const found = exports.ownAnimations(main, true);
  assert.deepEqual([...found], ["main-animation", "title-animation", "old-engine-animation"]);
  assert.deepEqual(asked, ["main", "title", "old-engine"], "asking would lay the chapter out");
  // The cover's own layers are all read, as before.
  assert.equal(exports.ownAnimations(main).length, 4);
  assert.match(gate, /ownAnimations\(document\.querySelector\("main"\), true\)/);
});
