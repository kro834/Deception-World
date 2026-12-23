import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";

// The heading over a page's comments is the page's own title as a reader hears
// it: lines set apart on the page are not run together (DECEPTIONWORLD), an
// ornament is not read out, and a name is not said twice.

const source = readFileSync(new URL("../src/components/discussion/site-discussion.tsx", import.meta.url), "utf8");
const code = ts.transpileModule(
  source.slice(source.indexOf("function spokenText"), source.indexOf("function useSitePictures")) +
    "\nglobalThis.pageTitle = pageTitle;",
  { compilerOptions: { target: ts.ScriptTarget.ES2022 } },
).outputText;

const text = (nodeValue) => ({ nodeType: 3, nodeValue, childNodes: [] });
const el = (localName, ...children) => {
  const attributes = typeof children[0] === "object" && !children[0].nodeType ? children.shift() : {};
  return {
    nodeType: 1,
    localName,
    childNodes: children.map((child) => (typeof child === "string" ? text(child) : child)),
    matches(selector) {
      if (selector === "small") return localName === "small";
      assert.equal(selector, "[aria-hidden='true'], [hidden]");
      return attributes["aria-hidden"] === "true" || "hidden" in attributes;
    },
  };
};
const read = (h1, title = "") => {
  const root = { document: { title, querySelector: () => h1 } };
  runInNewContext(code, root);
  return root.pageTitle();
};
const hidden = { "aria-hidden": "true" };

test("Latin lines keep a space from their neighbours, ornaments are not read", () => {
  assert.equal(read(el("h1", el("span", "DECEPTION"), el("span", "WORLD"))), "DECEPTION WORLD");
  assert.equal(
    read(
      el(
        "h1",
        el("span", el("span", hidden, "DECEPTION WORLD"), el("span", "EP.", "01")),
        el("span", el("span", "HIDE-AND-"), el("span", "SEEK")),
      ),
    ),
    "EP.01 HIDE-AND-SEEK",
  );
  assert.equal(
    read(el("h1", el("span", "REXONANCE SAGA"), "究極が", el("br"), "始まる。")),
    "REXONANCE SAGA 究極が始まる。",
  );
  assert.equal(
    read(el("h1", el("span", "仮面ライダー"), el("span", hidden, el("span", "REXONANCE SAGA"), " ", el("i", "S-QUASAR")))),
    "仮面ライダー",
  );
});

test("a Japanese name or sentence set over two lines stays whole", () => {
  assert.equal(read(el("h1", el("span", "仮面ライダー"), el("span", "メタ・ウニタスサーガ"))), "仮面ライダーメタ・ウニタスサーガ");
  assert.equal(read(el("h1", el("span", "世界は、"), el("strong", el("i", "欺瞞"), "でできている。"))), "世界は、欺瞞でできている。");
  assert.equal(read(el("h1", "ファイナル", el("br"), "ステージ")), "ファイナルステージ");
  assert.equal(read(el("h1", el("span", "月城"), " ", el("span", "悠真"))), "月城 悠真");
  // The reading of a name is its own word.
  assert.equal(read(el("h1", el("span", "夜明護尊"), el("small", "よあけまもりのみこと"))), "夜明護尊 よあけまもりのみこと");
});

test("a name said again on the next line is said once", () => {
  assert.equal(read(el("h1", el("span", "サーガ"), el("span", "サーガ"))), "サーガ");
  assert.equal(
    read(el("h1", el("span", "仮面ライダーイリュージョンクルムサーガ"), el("span", "仮面ライダーイリュージョンクルムサーガ", el("span", "・ウルトラ")))),
    "仮面ライダーイリュージョンクルムサーガ",
  );
});

test("a page without readable words in its heading takes the document's title", () => {
  assert.equal(read(el("h1", el("img")), "映画四部作『仮面ライダーサーガ』｜Deception World"), "映画四部作『仮面ライダーサーガ』");
  assert.equal(read(null, "仮面ライダーサーガ／レルム | Deception World"), "仮面ライダーサーガ／レルム");
  assert.equal(read(null), "ページ");
  assert.equal(read(el("h1", "長".repeat(200))).length, 120);
});
