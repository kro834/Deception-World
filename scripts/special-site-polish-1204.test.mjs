import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { runInThisContext } from "node:vm";
import ts from "typescript";

// 2026-12-04 detail pass over the special sites (measured in Chromium at
// 320-1440px, before and after): headings that ran out of their column
// unseen, focus rings their own frames clipped, and bars whose reserved
// height did not match the bar, so the hero moved once the bar was measured.
// Every phrase keeps its characters; only where a line may break changes.

const root = fileURLToPath(new URL("../", import.meta.url));
const read = (path) => readFileSync(resolve(root, path), "utf8").replaceAll("\r\n", "\n");
const squash = (text) => text.replace(/\s+/g, " ");
const require = createRequire(import.meta.url);

function loadTsx(path) {
  const absolute = resolve(root, path);
  const module = { exports: {} };
  const output = ts.transpileModule(readFileSync(absolute, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
    fileName: absolute,
  }).outputText;
  runInThisContext(`(function (exports, require, module) {${output}\n})`)(module.exports, require, module);
  return module.exports;
}

const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { withSlashBreaks } = loadTsx("src/components/far-from-saga/far-from-phrase.tsx");
const phrase = (text) => renderToStaticMarkup(React.createElement(React.Fragment, null, ...withSlashBreaks(text)));
const runs = (markup) => [...markup.matchAll(/<span class="ffs-phrase-unit">([^<]*)<\/span>/g)].map((m) => m[1]);
const textOf = (markup) => markup.replace(/<[^>]+>/g, "");

test("Far From: a slash title breaks after its slash and between its words, never inside one", () => {
  const title = "FARFROM DRIVE ／ 多重供給接続";
  const markup = phrase(title);
  // Character for character the owner's words.
  assert.equal(textOf(markup), title);
  // Before: two unbreakable runs, 「FARFROM DRIVE ／」 and 「 多重供給接続」 —
  // the second held its leading space, so the line had nowhere to break and
  // 「多重供給接続」 ran out of the card (193px past it at 320px).
  assert.deepEqual(runs(markup), ["FARFROM", "DRIVE ／", "多重供給接続"]);
  assert.equal(
    markup,
    '<span class="ffs-phrase-unit">FARFROM</span> <span class="ffs-phrase-unit">DRIVE ／</span> <span class="ffs-phrase-unit">多重供給接続</span>',
  );
  for (const run of runs(markup)) {
    assert.doesNotMatch(run, /^\s|\s$/, `a run never holds the space a line breaks at: "${run}"`);
    assert.doesNotMatch(run, /^／/, `no line opens with a slash: "${run}"`);
  }
});

test("Far From: the stages line keeps its five units exactly as before", () => {
  const line = "ミドル／ハイ／エックスハイ／マックス／ウルトラ";
  const markup = phrase(line);
  assert.equal(textOf(markup), line);
  assert.deepEqual(runs(markup), ["ミドル／", "ハイ／", "エックスハイ／", "マックス／", "ウルトラ"]);
  assert.doesNotMatch(markup, /> </, "no space is added between units that had none");
  // A phrase without a slash comes back untouched.
  assert.deepEqual(withSlashBreaks("分散共鳴収束"), ["分散共鳴収束"]);
});

test("Far From P16: the narrowest phones give the Standard column room for its word", () => {
  const css = squash(read("src/styles-far-from-compare.css"));
  // At 320px the first column's 34% left 「Standard」 (53px) a 41px cell.
  assert.match(
    css,
    /@media \(max-width: 374px\) \{ \.ffs-page \.ffs-p16-table thead th:nth-child\(2\) \{ width: 28%; \} \}/,
  );
});

test("Meta Unitas: a comparison title is one flex item beside its marker", () => {
  const source = read("src/components/meta-unitas-saga/meta-unitas-performance.tsx");
  assert.match(
    source,
    /<h3 id=\{`mus-compare-\$\{chapters\.indexOf\(chapter\)\}`\} className="rxs-reveal">[\s\S]*?<span>\{jp\(chapter\.title\)\}<\/span>\s*<\/h3>/,
  );
});

test("Meta Unitas: a finisher's name column holds its longest phrase whole", () => {
  const css = squash(read("src/styles-meta-unitas-saga.css"));
  assert.match(css, /--mus-finisher-name: clamp\(22px, 2\.3vw, 32px\);/);
  // 38fr / 62fr, not 0.38fr / 0.62fr: once the floor holds the name column,
  // a lone flex factor under 1 would leave part of the row empty.
  const columns = /grid-template-columns: minmax\(calc\(var\(--mus-finisher-name\) \* ([\d.]+)\), 38fr\) minmax\(0, 62fr\);/.exec(css);
  assert.ok(columns, "the wide finisher grid sets the name column's floor");
  // 「セパレートサルヴェーション」: 13 kana at 0.05em tracking.
  assert.ok(Number(columns[1]) >= 13 * 1.05, `floor ${columns[1]}em holds 13.65em`);
  assert.match(css, /\.mus-finisher > h3 \{[^}]*font-size: var\(--mus-finisher-name\);/);
});

test("Meta Unitas: a finisher's call shows its ring on the pill that clips it", () => {
  const css = squash(read("src/styles-meta-unitas-saga.css"));
  const prefix =
    'html[data-family="special"] body #top.rxs-page.mus-page[data-command-special]:not(#ring-b):not(#ring-c)';
  // The pill clips everything outside it...
  assert.ok(css.includes(`${prefix} .mus-finisher-calls li { overflow: clip;`));
  // ...so the pill itself wears the calls' ring while its call has focus.
  const at = css.indexOf(`${prefix} .mus-finisher-calls li:has(> button:focus-visible) {`);
  assert.ok(at >= 0);
  const rule = css.slice(at, css.indexOf("}", at));
  assert.match(rule, /outline: 2px solid #ffe8b8; outline-offset: 3px;/);
});

test("Saga Cinema: a chapter plate's ring is drawn inside the reel that clips it", () => {
  const ring = squash(read("src/styles-ring-special.css"));
  assert.match(ring, /\.saga-cinema\.saga-cinema:not\(#ring-b\) \.chapter-reel \{ border-radius: 20px; overflow: hidden; \}/);
  const cinema = squash(read("src/components/saga-cinema/saga-cinema.css"));
  // Important: the HUD ring's lock-in animation (fill: both) would hold the
  // offset at 3px, outside the plate, over a plain declaration.
  assert.match(cinema, /\.saga-cinema\.saga-cinema \.chapter-reel button:focus-visible \{ outline-offset: -5px !important; \}/);
  assert.match(squash(read("src/styles-dynamic-gui.css")), /@keyframes dg-focus-lock \{ from \{ outline-offset: 12px;[^}]*\} to \{ outline-offset: 3px;/);
});

test("the special bars reserve the height they measure, with the safe area once", () => {
  const reserve = (file, page) =>
    [...squash(read(file)).matchAll(/(?:@media \(([^)]*)\) \{ )?[^{}]*?\.(?:rxs-page\.)+(\w[\w-]*-page) \{ --rxs-local-nav-reserve: ([^;]+);/g)]
      .filter((m) => m[2] === page)
      .map((m) => `${m[1] ?? "all"} => ${m[3]}`);
  // Before: Final Stage kept 102px and Extreme 97px for phone bars that
  // became one 64px row (the hero rose 37px / 32px after the first paint);
  // Far From and Rexonance reserved 77px for the 65px bar at 681-760px.
  assert.deepEqual(reserve("src/styles-final-stage.css", "fst-page"), [
    "all => calc(77px + env(safe-area-inset-top, 0px))",
    "max-width: 760px => calc(65px + env(safe-area-inset-top, 0px))",
  ]);
  assert.deepEqual(reserve("src/styles-extreme-saga.css", "exs-page"), [
    "all => calc(77px + env(safe-area-inset-top, 0px))",
    "max-width: 760px => calc(65px + env(safe-area-inset-top, 0px))",
  ]);
  assert.deepEqual(reserve("src/styles-far-from-saga.css", "ffs-page"), [
    "all => calc(77px + env(safe-area-inset-top, 0px))",
    "max-width: 760px => calc(65px + env(safe-area-inset-top, 0px))",
  ]);
  assert.deepEqual(reserve("src/styles-illusionculum-saga.css", "ics-page"), [
    "all => calc(76px + env(safe-area-inset-top, 0px))",
    "max-width: 760px => calc(64px + env(safe-area-inset-top, 0px))",
  ]);
  assert.deepEqual(reserve("src/styles-rexonance-layout-20261021.css", "rxs-rexonance-page"), [
    "all => calc(77px + env(safe-area-inset-top, 0px))",
    "max-width: 760px => calc(65px + env(safe-area-inset-top, 0px))",
  ]);
  // The stage shell's lane pads the safe area; where it does, the bar's own
  // padding stands down (it doubled the inset: 159px for a 112px reserve).
  const shell = squash(read("src/styles-stage-shell.css"));
  assert.match(
    shell,
    /\.rxs-page\.rxs-page\.rxs-page > \.rxs-local-nav > \.rxs-local-nav-inner \{[^}]*padding-block: env\(safe-area-inset-top, 0px\) 0;/,
  );
  assert.match(
    squash(read("src/styles-rexonance-layout-20261021.css")),
    /@media \(max-width: 680px\) \{ html\[data-family="special"\] body \.rxs-page\.rxs-page\.rxs-page\.rxs-rexonance-page > header\.rxs-local-nav \{ padding-top: 0; \} \}/,
  );
  assert.match(
    squash(read("src/styles-extreme-saga.css")),
    /@media \(min-width: 681px\) \{ html\[data-family="special"\] body #top\.rxs-page\.exs-page:not\(#p4a\):not\(#p4b\):not\(#p4c\) > header\.rxs-local-nav \{ padding-top: 0; \} \}/,
  );
});
