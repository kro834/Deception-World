import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { Script, createContext } from "node:vm";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import * as data from "../src/components/dream-chapter/dream-chapter-data.ts";
import * as extra from "../src/components/dream-chapter/dream-chapter-extra-data.ts";
import * as reader from "../src/lib/dream-reader-state.js";
import * as phrases from "../src/lib/phrase-units.js";

const require = createRequire(import.meta.url);
const source = readFileSync(
  new URL("../src/components/dream-chapter/dream-story-navigation.tsx", import.meta.url),
  "utf8",
);
function navigation(componentSource = source) {
  const exports = {};
  const context = createContext({
    exports,
    require(name) {
      if (name === "./dream-chapter-data") return data;
      if (name === "./dream-chapter-stage")
        return navigation(
          readFileSync(
            new URL("../src/components/dream-chapter/dream-chapter-stage.tsx", import.meta.url),
            "utf8",
          ),
        );
      if (name === "./dream-chapter-extra-data") return extra;
      if (name === "@/lib/dream-reader-state.js") return reader;
      if (name === "@/lib/phrase-units.js") return phrases;
      if (name === "@/lib/dream-chapter-navigation.js")
        return { mountDreamChapterNavigation: () => () => {} };
      return require(name);
    },
  });
  new Script(
    ts.transpileModule(componentSource, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.ReactJSX,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText,
  ).runInContext(context);
  return exports;
}

test("paragraph guide starts folded and links literal canonical prefixes to the existing paragraph ids", () => {
  const { DreamStoryIndex } = navigation();
  const html = renderToStaticMarkup(React.createElement(DreamStoryIndex));
  assert.match(html, /<details class="dream-reader-paragraph-guide">/);
  const index = html.match(/<nav[^>]*id="dream-chapter-index"[\s\S]*?<\/nav>/)?.[0];
  assert.ok(index);
  assert.equal((index.match(/href="#dream-case-[0-6]"/g) ?? []).length, data.DREAM_CASES.length);
  assert.match(html, /aria-label="章の舞台"/);
  const first = data.DREAM_CASES[0];
  for (const [index, text] of first.paragraphs.entries()) {
    const prefix = Array.from(text).slice(0, 72).join("");
    assert.ok(html.includes(prefix));
    assert.ok(html.includes(`href="#dream-case-0-paragraph-${index + 1}"`));
  }
  assert.match(html, /<select[^>]*>/);
  for (const episode of data.DREAM_CASES) assert.ok(html.includes(`value="${episode.no}"`));
});

test("the index receives the existing reader controller state without a second persistence mechanism", () => {
  assert.equal((source.match(/mountDreamReader\(/g) ?? []).length, 1);
  assert.match(source, /setReader\(next\);\s*onChange\?\.\(next\)/);
  assert.match(source, /<DreamReaderSupport onChange=\{setReader\}/);
  assert.doesNotMatch(source, /localStorage|sessionStorage/);
  assert.match(source, /reader\.bookmark\?\.caseNo === episode\.no/);
});

test("chapter companions retain a unique React key when people share a chronicle destination", () => {
  const { DreamChapterCompanion } = navigation();
  for (const { no } of data.DREAM_CASES) {
    const companion = DreamChapterCompanion({ no });
    if (!companion) continue;
    const body = companion.props.children.find(
      (child) => child?.props.className === "dream-chapter-companion-body",
    );
    const cast = body.props.children.find(
      (child) => child?.props.className === "dream-chapter-companion-cast",
    );
    if (!cast) continue;
    const links = cast.props.children.props.children;
    if (no === "5") {
      assert.ok(links.filter((link) => link.props.href === "#dream-chronicle-event-71").length > 1);
    }
    assert.equal(new Set(links.map((link) => link.key)).size, links.length, `CASE ${no}`);
  }
});
