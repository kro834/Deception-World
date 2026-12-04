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
const openLabel = "全8章をすべて開く";
const collapseLabel = "全8章を折りたたむ";

function archiveFixture() {
  const chapters = Array.from({ length: 8 }, () => ({ open: false }));
  let allExpanded = false;
  const root = {
    querySelectorAll(selector) {
      assert.equal(selector, "details.teloboros-archive__chapter");
      return chapters;
    },
  };
  const jsx = (type, props) => ({ type, props });
  const exports = {};
  const modules = {
    react: {
      useRef: () => ({ current: root }),
      useState: () => [allExpanded, (next) => { allExpanded = next; }],
    },
    "react/jsx-runtime": { jsx, jsxs: jsx },
    "./teloboros-gauge": {},
    "./teloboros-record": {
      TELOBOROS_SPEC_ROWS: [],
      TELOBOROS_ARCHIVE_SECTIONS: chapters.map((_chapter, index) => ({
        id: `chapter-${index}`, title: "章", heading: "記録", entries: [],
      })),
    },
  };
  vm.runInNewContext(output, { exports, require: (name) => modules[name] });
  const render = () => {
    const nodes = [];
    const visit = (value) => {
      if (Array.isArray(value)) value.forEach(visit);
      else if (value?.props) {
        nodes.push(value);
        visit(value.props.children);
      }
    };
    visit(exports.TeloborosArchive());
    return {
      bulk: nodes.find(({ props }) => props.className === "teloboros-archive__toggle-all").props,
      details: nodes.filter(({ type }) => type === "details"),
    };
  };
  return {
    label: () => render().bulk.children,
    bulk: () => render().bulk.onClick(),
    openCount: () => chapters.filter(({ open }) => open).length,
    native(index, open, deliver = true) {
      const handler = render().details[index].props.onToggle;
      chapters[index].open = open;
      if (deliver) handler?.({ currentTarget: chapters[index] });
    },
  };
}

test("native chapter closes update the bulk label and one click opens every chapter", () => {
  const archive = archiveFixture();
  archive.bulk();
  assert.equal(archive.openCount(), 8);
  assert.equal(archive.label(), collapseLabel);

  for (let index = 0; index < 8; index++) archive.native(index, false);
  assert.equal(archive.openCount(), 0);
  assert.equal(archive.label(), openLabel);
  archive.bulk();
  assert.equal(archive.openCount(), 8);
});

test("opening all eight chapters separately makes one bulk click collapse them", () => {
  const archive = archiveFixture();
  for (let index = 0; index < 7; index++) archive.native(index, true);
  assert.equal(archive.label(), openLabel);

  archive.native(7, true);
  assert.equal(archive.label(), collapseLabel);
  archive.bulk();
  assert.equal(archive.openCount(), 0);
  assert.equal(archive.label(), openLabel);
});

test("the bulk action reads live chapter states before native toggle events are delivered", () => {
  const archive = archiveFixture();
  for (let index = 0; index < 8; index++) archive.native(index, true, false);
  archive.bulk();
  assert.equal(archive.openCount(), 0);

  archive.bulk();
  for (let index = 0; index < 8; index++) archive.native(index, false, false);
  archive.bulk();
  assert.equal(archive.openCount(), 8);
});
