// The owner's Teloboros Saga record (2026-12-03 paste) reaches the page whole.
// See scripts/teloboros-fidelity.mjs for which lines are compared after
// collapsing layout spaces (the ✦ rule, the spec table) and which are found in
// the extracted data (the ✦ rule, the two 《\u3000》 names, the 【】 calls, the
// ＜＞ table header). Every other line must be the whole text of one element.
// The served page runs the same check: scripts/verify-teloboros-record.mjs.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { runInThisContext } from "node:vm";
import ts from "typescript";
import { checkTeloborosFidelity, ownerLines, readOwnerText } from "./teloboros-fidelity.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const read = (path) => readFileSync(resolve(root, path), "utf8");

/* The page's TSX through the TypeScript transpiler, as in far-from-stages-switch.test.mjs. */
const require = createRequire(import.meta.url);
const modules = new Map();
function load(path) {
  const absolute = resolve(root, path);
  if (modules.has(absolute)) return modules.get(absolute).exports;
  const module = { exports: {} };
  modules.set(absolute, module);
  const output = ts.transpileModule(readFileSync(absolute, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
    fileName: absolute,
  }).outputText;
  const local = (specifier) => {
    const base = specifier.startsWith("@/")
      ? resolve(root, "src", specifier.slice(2))
      : resolve(dirname(absolute), specifier);
    for (const candidate of [base, `${base}.ts`, `${base}.tsx`])
      if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
    throw new Error(`${path}: cannot resolve ${specifier}`);
  };
  runInThisContext(`(function (exports, require, module) {${output}\n})`)(
    module.exports,
    (specifier) =>
      specifier.startsWith(".") || specifier.startsWith("@/")
        ? load(local(specifier))
        : require(specifier),
    module,
  );
  return module.exports;
}
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

const record = load("src/components/teloboros-saga/teloboros-record.ts");
const { TELOBOROS_OWNER_TEXT } = load("src/components/teloboros-saga/teloboros-record-text.ts");
const archive = load("src/components/teloboros-saga/teloboros-archive.tsx");
const page = read("src/components/teloboros-saga/teloboros-saga.tsx");
const escape = (text) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;");

/* The overview and the call list are drawn inline by teloboros-saga.tsx; the
   source patterns below pin that the page renders exactly these elements. */
function pageHtml(form = "max") {
  assert.match(page, /<h2 id="tb-overview-title">\{OVERVIEW_HEADING\}<\/h2>/);
  assert.match(page, /<p>\{OVERVIEW\[0\]\}<\/p>/);
  assert.match(page, /\{OVERVIEW\.slice\(1\)\.map\(text => <p key=\{text\}>\{text\}<\/p>\)\}/);
  assert.match(page, /\{TRANSFORMATION_CALL\.map\(call => <li key=\{call\}>\{call\}<\/li>\)\}/);
  assert.match(page, /<TeloborosSpecs form=\{form\} \/>[\s\S]*<TeloborosArchive \/>/);
  const inline =
    `<h2>${escape(record.OVERVIEW_HEADING)}</h2>` +
    record.OVERVIEW.map((text) => `<p>${escape(text)}</p>`).join("") +
    `<ol>${record.TRANSFORMATION_CALL.map((call) => `<li>${escape(call)}</li>`).join("")}</ol>`;
  return (
    inline +
    renderToStaticMarkup(React.createElement(archive.TeloborosSpecs, { form })) +
    renderToStaticMarkup(React.createElement(archive.TeloborosArchive))
  );
}

const data = {
  rule: record.TELOBOROS_RULE,
  names: record.TELOBOROS_NAMES,
  callLines: record.TRANSFORMATION_CALL_LINES,
  specColumns: record.TELOBOROS_SPEC_COLUMNS,
};

test("正本ファイルとページ用の原文定数は一字も違わない", () => {
  const source = readOwnerText();
  assert.equal(TELOBOROS_OWNER_TEXT + "\n", source);
  assert.ok(!source.includes("\r") && !source.startsWith("﻿"));
  const check = spawnSync(process.execPath, ["scripts/build-teloboros-record-text.mjs", "--check"], {
    cwd: root,
    encoding: "utf8",
  });
  assert.equal(check.status, 0, check.stderr);
});

test("原文の空でない全行が、ページのHTMLか抽出データにそのまま現れる", () => {
  const result = checkTeloborosFidelity({ html: pageHtml(), data });
  assert.equal(result.compared, ownerLines().length);
  assert.equal(result.compared, 106); // the 2026-12-03 paste
  assert.deepEqual(result.missing, []);
  // Only the ✦ rule and the spec table are compared with collapsed spaces.
  assert.equal(result.collapsed[0], ownerLines()[0]);
  assert.ok(result.collapsed.slice(1).every((line) => line.startsWith("■") || line.startsWith("＜")));
  assert.equal(result.collapsed.length, 1 + 1 + record.TELOBOROS_SPEC_ROWS.length);
  assert.equal(result.viaData.length, 1 + 2 + 5 + 1);
});

test("形態を選ぶと対応する列だけが現在になり、ウルトラでも原文が揃う", () => {
  for (const [index, form] of ["max", "ultra"].entries()) {
    const html = pageHtml(form);
    const selected = [...html.matchAll(/<th scope="col" aria-current="true">([^<]+)<\/th>/g)];
    assert.deepEqual(selected.map((match) => match[1]), [escape(record.TELOBOROS_SPEC_HEADERS[index])]);
    assert.deepEqual(checkTeloborosFidelity({ html, data }).missing, []);
  }
});

test("一行でも欠ける・結合される・書き換わると照合が落ちる", () => {
  const html = pageHtml();
  const lines = ownerLines();
  const paragraph = lines.find((line) => line.startsWith("急制動や鋭角ターンで"));
  const bullet = lines.find((line) => line.startsWith("・【遠隔選択救済】"));
  const title = "『\u3000P18\u3000』";
  for (const [label, broken] of [
    ["dropped", html.replace(`<p>${escape(paragraph)}</p>`, "")],
    ["altered", html.replace(escape(bullet), escape(bullet.replace("一切", "")))],
    ["merged", html.replace(`<h4>${escape(title)}</h4><p>`, `<p>${escape(title)}`)],
  ]) {
    assert.notEqual(broken, html, label);
    assert.ok(checkTeloborosFidelity({ html: broken, data }).missing.length > 0, label);
  }
  const row = html.match(/<tr><th scope="row">走力<\/th>.*?<\/tr>/)[0];
  assert.ok(checkTeloborosFidelity({ html: html.replace(row, ""), data }).missing.some((line) => line.startsWith("■走力")));
});
