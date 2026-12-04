import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

const source = readFileSync(
  new URL("../src/components/teloboros-saga/teloboros-archive.tsx", import.meta.url),
  "utf8",
);
const output = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
    jsx: ts.JsxEmit.ReactJSX,
  },
}).outputText;

function activateChapterIndex({ reducedMotion, detail }) {
  const calls = [];
  const chapters = Array.from({ length: 8 }, (_, index) => {
    const id = `record-0${index + 1}`;
    return {
      id,
      open: false,
      querySelector(selector) {
        assert.equal(selector, "summary");
        return {
          focus: ({ preventScroll }) => calls.push(["focus", id, this.open, preventScroll]),
        };
      },
      scrollIntoView({ behavior, block }) {
        calls.push(["scroll", id, this.open, behavior, block]);
      },
    };
  });
  const root = {
    querySelector: (selector) => chapters.find(({ id }) => selector === `details[data-chapter-id="${id}"]`),
  };
  const jsx = (type, props) => ({ type, props });
  const exports = {};
  const modules = {
    react: { useRef: () => ({ current: root }), useState: () => [false, () => {}] },
    "react/jsx-runtime": { jsx, jsxs: jsx },
    "./teloboros-gauge": {},
    "./teloboros-record": {
      TELOBOROS_SPEC_ROWS: [],
      TELOBOROS_ARCHIVE_SECTIONS: chapters.map(({ id }) => ({ id, entries: [] })),
    },
  };
  vm.runInNewContext(output, {
    exports,
    require: (name) => modules[name],
    window: {
      matchMedia(query) {
        assert.equal(query, "(prefers-reduced-motion: reduce)");
        return { matches: reducedMotion };
      },
    },
  });
  const index = exports.TeloborosArchive().props.children.find(({ type }) => type === "nav");
  index.props.children[7].props.onClick({ detail });
  assert.deepEqual(chapters.filter(({ open }) => open).map(({ id }) => id), ["record-08"]);
  return calls;
}

test("keyboard activation focuses the selected summary before an instant reduced-motion jump", () => {
  assert.deepEqual(activateChapterIndex({ reducedMotion: true, detail: 0 }), [
    ["focus", "record-08", true, true],
    ["scroll", "record-08", true, "instant", "start"],
  ]);
});

test("keyboard activation still focuses the summary with normal motion", () => {
  assert.deepEqual(activateChapterIndex({ reducedMotion: false, detail: 0 }), [
    ["focus", "record-08", true, true],
    ["scroll", "record-08", true, "smooth", "start"],
  ]);
});

test("pointer activation leaves focus alone and respects either motion preference", () => {
  for (const [reducedMotion, behavior] of [[false, "smooth"], [true, "instant"]]) {
    assert.deepEqual(activateChapterIndex({ reducedMotion, detail: 1 }), [
      ["scroll", "record-08", true, behavior, "start"],
    ]);
  }
});
