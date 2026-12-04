import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import * as data from "../src/lib/library-data.ts";
import * as storage from "../src/lib/library-storage.ts";
import * as hub from "../src/lib/library-hub.ts";

const retiredVisit = { id: "ciel", at: 200 };
const currentVisit = { id: "saga", at: 100 };
const legacy = { version: 1, bookmarks: ["ciel", "saga"], recent: [retiredVisit, currentVisit] };

test("known retired entries survive parsing and unrelated bookmark writes; new saves cannot target them", () => {
  let savedRaw = JSON.stringify(legacy);
  let writes = 0;
  const disk = {
    getItem: () => savedRaw,
    setItem: (_key, next) => { savedRaw = next; writes += 1; },
  };
  assert.deepEqual(storage.parseLibrarySaved(savedRaw), legacy);
  assert.equal(writes, 0);
  storage.writeLibrarySaved(disk, (saved) => storage.setLibraryBookmark(saved, "realm", true));
  assert.deepEqual(JSON.parse(savedRaw), { ...legacy, bookmarks: ["ciel", "saga", "realm"] });
  assert.equal(writes, 1);
  assert.throws(() => storage.setLibraryBookmark(storage.emptyLibrarySaved(), "ciel", true));
  assert.equal(storage.addLibraryVisit(legacy, "ciel", 300), legacy);
});

test("unrecognized IDs and malformed retired visit timestamps remain invalid", () => {
  const reject = (patch) => assert.throws(() => storage.parseLibrarySaved(JSON.stringify({ ...legacy, ...patch })));
  reject({ bookmarks: ["ciel", "not-a-record"] });
  reject({ recent: [{ id: "not-a-record", at: 100 }] });
  reject({ recent: [{ id: "ciel", at: -1 }] });
  reject({ version: 2 });
});

test("a full history evicts the oldest available visit, not the stored retired record", () => {
  const [next, ...others] = data.LIBRARY_ENTRIES.map(({ id }) => id);
  const recent = others.slice(0, storage.RECENT_LIMIT - 1).map((id, index) => ({ id, at: 1000 - index }));
  const atLimit = { ...legacy, recent: [...recent, retiredVisit] };
  const updated = storage.addLibraryVisit(atLimit, next, 1001);
  assert.deepEqual(updated.recent, [{ id: next, at: 1001 }, ...recent.slice(0, -1), retiredVisit]);
  assert.deepEqual(storage.parseLibrarySaved(JSON.stringify(updated)), updated);
});

test("continue reading selects the most recent still-published record", () => {
  assert.equal(hub.continueReading(legacy)?.entry.id, "saga");
  assert.equal(hub.continueReading({ ...legacy, recent: [retiredVisit] }), undefined);
});

const jsx = (type, props) => ({ type, props });
const renderHub = (saved) => {
  const source = readFileSync(new URL("../src/components/library/library-hub.tsx", import.meta.url), "utf8");
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const exports = {};
  let first = true;
  const modules = {
    react: {
      useState: (initial) => {
        const value = first ? 300 : initial;
        first = false;
        return [value, () => {}];
      },
      useRef: (initial) => ({ current: initial }),
      useEffect() {},
      useLayoutEffect() {},
    },
    "react/jsx-runtime": { jsx, jsxs: jsx },
    "@tanstack/react-router": {},
    "@/components/load-gate": {},
    "@/components/name-text": {},
    "@/lib/library-data": data,
    "@/lib/library-storage": storage,
    "@/lib/library-hub": hub,
    "@/lib/record-art": { pathArt: () => ({}), titleRunStyle: () => ({}) },
    "@/components/search/search-recent": { useRecentSearches: () => [] },
    "./library-store": {},
    "./record-art": {},
  };
  vm.runInNewContext(output, { exports, require: (name) => modules[name] });
  return exports.LibraryHub({ saved, ready: true });
};
const children = (node) => Array.isArray(node) ? node.flatMap(children) :
  node?.props ? [node, ...children(node.props.children)] : [];
const treeText = (node) => Array.isArray(node) ? node.map(treeText).join("") :
  node?.props ? treeText(node.props.children) : typeof node === "string" || typeof node === "number" ? String(node) : "";

test("shelf counts only published rows but retains export and clear for a fully retired shelf", () => {
  const mixed = renderHub(legacy);
  const counts = children(mixed).filter(({ type }) => type === "b").map(({ props }) => props.children);
  assert.deepEqual(counts.slice(0, 3), [1, 1, 0]);
  assert.ok(!children(mixed).some(({ props }) => props.id === "library-saved-ciel"));
  const archivedOnly = renderHub({ ...legacy, bookmarks: ["ciel"], recent: [retiredVisit] });
  assert.ok(!children(archivedOnly).some(({ props }) => props.className === "library-shelf-overview"));
  assert.ok(treeText(archivedOnly).includes("公開を終了した資料は表示されませんが、保存データには残っています。"));
  for (const label of ["書き出す（JSON）", "すべて消去"]) {
    const control = children(archivedOnly).find((node) => node.type === "button" && treeText(node) === label);
    assert.equal(control?.props.disabled, false, label);
  }
});
