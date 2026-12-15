// The S-Quasar signature (2026-12-03): the disk, the limbs, the relay record
// and the velocity instrument are decoration. They add no words, never split
// an owner line, move only transform and opacity, and stand still in the
// reduced tiers.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import * as nameBreaks from "../src/lib/name-break-rules.js";
import * as artwork from "../src/lib/teloboros-artwork.ts";
import * as gaugeModule from "../src/components/teloboros-saga/teloboros-gauge.ts";
import * as recordModule from "../src/components/teloboros-saga/teloboros-record.ts";
import * as portraitPlayhead from "../src/lib/teloboros-form-playhead.ts";
import * as dispersalModule from "../src/lib/teloboros-cell-dispersal.ts";
import { TELOBOROS_LIMBS, TELOBOROS_ORBIT_HOSTS } from "../src/lib/teloboros-sparkle.ts";

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const quasar = read("src/components/teloboros-saga/teloboros-quasar.tsx");
const page = read("src/components/teloboros-saga/teloboros-saga.tsx");
const portraitHook = read("src/components/teloboros-saga/use-teloboros-portrait-armor.ts");
const portraitArmor = read("src/components/teloboros-saga/teloboros-portrait-armor.tsx");
const archive = read("src/components/teloboros-saga/teloboros-archive.tsx");
const finishers = read("src/components/teloboros-saga/teloboros-finishers.tsx");
const edition = read("src/styles-teloboros-edition.css");
const signature = edition.slice(edition.indexOf("Signature (2026-12-03)"));

test("円盤と境界の弧は装飾で、言葉を持たない", () => {
  assert.match(quasar, /<div className="tb-quasar" data-layer=\{layer\} aria-hidden="true">/);
  assert.match(quasar, /<i className="tb-limb" data-dip=\{dip\} data-tone=\{tone\} aria-hidden="true" \/>/);
  // No JSX text node anywhere in the decoration.
  assert.doesNotMatch(quasar.replace(/\{\/\*[\s\S]*?\*\/\}/g, ""), />\s*[^\s<>{}()][^<>{}]*</);
  assert.match(page, /<i className="tb-trail" aria-hidden="true"><i \/><\/i>/);
  assert.match(page, /<span className="tb-footer-figure" aria-hidden="true">/);
  assert.match(finishers, /<div className="tb-diagram tb-lineup" aria-hidden="true">/);
  // The stylesheet writes no words: every content is empty.
  for (const [, value] of signature.matchAll(/(?<![\w-])content:\s*([^;]+);/g)) assert.ok(value === '""' || value === "none", value);
});

test("円盤は図の中心（胸の炉）に、絵と同じカバーの合わせ方で据える", () => {
  assert.match(page, /<QuasarDisk layer="back" form=\{displayed\} \/>\s*<figure className="tb-hero-art" ref=\{artRef\}>/);
  assert.match(page, /<\/figure>\s*<QuasarDisk layer="front" form=\{displayed\} \/>/);
  assert.match(portraitHook, /core: \[0\.52, 0\.31\]/);
  assert.match(signature, /left: calc\(50cqw \+ max\(2cqw, 1\.5cqh\)\);\s*top: max\(41\.33cqw, 31cqh\);/);
  assert.match(read("src/styles-teloboros-saga.css"), /\.tb-hero-art img \{[^}]*object-fit: cover;[^}]*object-position: center top;/);
  assert.doesNotMatch(signature, /\.tb-hero-art img/);
});

test("動くのは transform と opacity だけで、画面外・省電力・視差低減では止まる", () => {
  const frames = [...signature.matchAll(/@keyframes [\w-]+ \{([\s\S]*?\})\s*\}/g)].map((match) => match[1]);
  assert.ok(frames.length >= 8);
  for (const body of frames)
    for (const [, property] of body.matchAll(/([a-z-]+):/g)) assert.ok(["transform", "opacity"].includes(property), property);
  // Every animation of the signature sits under no-preference and outside economy.
  const outside = signature.replace(/@media \(prefers-reduced-motion: no-preference\) \{[\s\S]*?\n\}\n/g, "");
  assert.doesNotMatch(outside, /\banimation:(?!\s*none;)/);
  for (const [rule] of signature.matchAll(/[^{}]*\{[^{}]*\banimation:(?!\s*none;)[^{}]*\}/g))
    assert.match(rule, /html:not\(\[data-site-motion-disabled\], \[data-world-effects="economy"\]\)/, rule.slice(0, 80));
  // The loops run only while their host is on screen and the tab is visible: either the rule itself
  // is bound to the live host, or the loop is declared held (paused) and a live-host rule releases it.
  for (const [rule] of signature.matchAll(/[^{}]*\{[^{}]*\binfinite\b[^{}]*\}/g)) {
    if (/\binfinite(?: alternate)? paused;/.test(rule)) continue;
    assert.match(rule, /:not\(\[data-tb-paused\]\) \.(?:tb-hero|tb-diagram|tb-forms__stage)\[data-sq-live\]/, rule.slice(0, 80));
  }
  assert.equal([...signature.matchAll(/\binfinite(?: alternate)? paused;/g)].length, 3);
  assert.match(signature, /\.tb-page\.tb-page:not\(\[data-tb-paused\]\) \.tb-hero\[data-sq-live\] :is\(\.tb-quasar__x, \.tb-quasar__y, \.tb-quasar__bit\) \{\s*animation-play-state: running;/);
  const base = read("src/styles-teloboros-saga.css");
  assert.equal([...base.matchAll(/infinite paused;/g)].length, 2);
  assert.match(base, /\.tb-page:not\(\[data-tb-paused\]\) \[data-tb-live\]::after \{\s*animation-play-state: running;/);
  assert.equal(TELOBOROS_ORBIT_HOSTS, ".tb-hero, .tb-forms__stage, .tb-diagram, .tb-footer");
  assert.equal(TELOBOROS_LIMBS, ".tb-limb, .tb-chapter-map");
  assert.doesNotMatch(signature, /will-change:(?!\s*auto;)|filter:|backdrop-filter/);
});

test("性能表の計器は原文の数値から描き、セルの文字は一つの要素のまま", () => {
  assert.match(archive, /<td \{\.\.\.gaugeProps\(gauges\(row\.normal, row\.ultra\)\[0\]\)\}>\{row\.normal\}<\/td>/);
  assert.match(archive, /<td \{\.\.\.gaugeProps\(gauges\(row\.normal, row\.ultra\)\[1\]\)\}>\{row\.ultra\}<\/td>/);
  const require = createRequire(import.meta.url);
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const ts = require("typescript");
  const source = ts.transpileModule(archive, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const module = { exports: {} };
  new Function("require", "module", "exports", source)(
    (id) =>
      id === "./teloboros-record"
        ? { ...recordModule }
        : id === "./teloboros-gauge"
          ? gaugeModule
          : id === "@/lib/dossier-images"
            ? { dossierImage: () => ({}) } // the record's pictures; the table does not use it
            : require(id),
    module,
    module.exports,
  );
  const html = renderToStaticMarkup(React.createElement(module.exports.TeloborosSpecs, { form: "max" }));
  const gauge = (label) => {
    const row = html.match(new RegExp(`<th scope="row">${label}</th>(.*?)</tr>`))[1];
    return [...row.matchAll(/<td([^>]*)>/g)].map(([, attrs]) =>
      attrs.includes('data-gauge="open"') ? "open" : Number(attrs.match(/--tb-gauge:([\d.]+)/)?.[1]),
    );
  };
  assert.deepEqual(gauge("パンチ力"), [0.8333, 1]);
  assert.deepEqual(gauge("キック力"), [0.7647, 1]);
  assert.deepEqual(gauge("ジャンプ力"), [0.6667, 1]);
  // 0.00008s and 0.00003s over 100 m: the speeds stand 3 : 8.
  assert.deepEqual(gauge("走力"), [0.375, 1]);
  assert.deepEqual(gauge("身長"), [1, 1]);
  assert.deepEqual(gauge("飛行速度"), ["open", "open"]);
  assert.deepEqual(gauge("EMP"), ["open", "open"]);
  // The single-value rows carry no gauge.
  for (const row of recordModule.TELOBOROS_SPEC_ROWS.filter((row) => row.ultra === null))
    assert.ok(html.includes(`<th scope="row">${row.label}</th><td colSpan="2">`) || html.includes(`<th scope="row">${row.label}</th><td colspan="2">`), row.label);
});

// 形態段階 (owner, 2026-12-03: a Max/Ultra switch with its explanation, as Rexonance has one).
test("形態の切り替えは原文の形態段階だけを見せ、ページの形態と一つの状態を共有する", () => {
  const forms = read("src/components/teloboros-saga/teloboros-forms.tsx");
  const React = createRequire(import.meta.url)("react");
  const { renderToStaticMarkup } = createRequire(import.meta.url)("react-dom/server");
  const ts = createRequire(import.meta.url)("typescript");
  const load = (source, modules) => {
    const module = { exports: {} };
    new Function("require", "module", "exports", ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
    }).outputText)((id) => modules[id] ?? createRequire(import.meta.url)(id), module, module.exports);
    return module.exports;
  };
  const sharedPortraitHook = load(portraitHook, {
    "@/lib/teloboros-artwork": artwork,
    "./teloboros-ultra": { ultraStarsAllowed: () => false, startUltraStars: () => () => {} },
  });
  const { TeloborosForms } = load(forms, {
    "@/lib/name-breaks": nameBreaks,
    "@/lib/teloboros-artwork": artwork,
    "./teloboros-gauge": gaugeModule,
    "./teloboros-record": recordModule,
    "./teloboros-quasar": load(quasar, {}),
    "./use-teloboros-portrait-armor": sharedPortraitHook,
    "./teloboros-portrait-armor": load(portraitArmor, {
      "@/lib/teloboros-form-playhead": portraitPlayhead,
      "@/lib/teloboros-cell-dispersal": dispersalModule,
      "@/lib/teloboros-artwork": artwork,
      "./use-teloboros-portrait-armor": sharedPortraitHook,
    }),
  });
  const stages = recordModule.TELOBOROS_ARCHIVE_SECTIONS.find((section) => section.title === "形態段階");
  const unescape = (text) => text.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
  for (const [index, form] of ["max", "ultra"].entries()) {
    const html = renderToStaticMarkup(React.createElement(TeloborosForms, { form, onFormChange() {} }));
    // The chapter's own heading, the form's own name (without its 《\u3000 \u3000》), every paragraph whole.
    assert.ok(html.includes(`<h2 id="tb-forms-title">${stages.heading}</h2>`));
    const name = html.match(/<h3 class="tb-forms__name">(.*?)<\/h3>/)[1].replace(/<\/?span>|<wbr\/?>/g, "");
    assert.equal(name, stages.entries[index].title.replace(/^《\u3000|\u3000》$/g, ""));
    const paragraphs = [...html.matchAll(/<p>([^<]*)<\/p>/g)].map((match) => unescape(match[1]));
    assert.deepEqual(paragraphs, stages.entries[index].blocks.map((block) => block.text));
    // The figures are the rows whose values differ, as written.
    const rows = recordModule.TELOBOROS_SPEC_ROWS.filter((row) => row.ultra !== null && row.ultra !== row.normal);
    assert.deepEqual(rows.map((row) => row.label), ["パンチ力", "キック力", "ジャンプ力", "走力"]);
    assert.deepEqual(
      [...html.matchAll(/<dt>([^<]*)<\/dt><dd>([^<]*)<\/dd>/g)].map((match) => [match[1], match[2]]),
      rows.map((row) => [row.label, form === "max" ? row.normal : row.ultra]),
    );
    // Tabs: one selected, one in the tab order; the panel is named by it.
    assert.match(html, new RegExp(`role="tab" id="tb-forms-tab-${form}" aria-selected="true" aria-controls="tb-forms-panel" tabindex="0"`));
    assert.equal([...html.matchAll(/role="tab"[^>]*tabindex="-1"/g)].length, 1);
    assert.match(html, new RegExp(`role="tabpanel" id="tb-forms-panel" aria-labelledby="tb-forms-tab-${form}"`));
    // Every visible string is the record's, a form's existing label, or the drawer's bar.
    const visible = html.replace(/<[^>]+>/g, "\u0001").split("\u0001").map((text) => unescape(text)).filter((text) => text.trim());
    const allowed = new Set([
      stages.heading, "マックス", "ウルトラ", "二つの形態を並べて比較",
      // A short word stays with the one before it, so both names break at the same places.
      ...nameBreaks.nameWords(name).reduce((words, word) => {
        if (word.protected && words.length) words[words.length - 1] += word.text;
        else words.push(word.text);
        return words;
      }, []), ...paragraphs, ...rows.flatMap((row) => [row.label, row.normal, row.ultra]),
    ]);
    for (const text of visible) assert.ok(allowed.has(text), text);
  }
  // One form state for the whole page: the section takes the page's and gives choices back to it.
  assert.match(page, /<TeloborosAssembly key=\{visit\?\.key\} form=\{form\} formReady=\{initialForm !== undefined\}\s+entryKey=\{entryKey\} visit=\{visit\} onFormChange=\{(\w+)\} \/>\s*<TeloborosForms form=\{form\} onFormChange=\{\1\} \/>/);
  assert.doesNotMatch(forms, /useState<TeloborosForm>\((?!form\))/);
  // Both views share the same assembly. The still tiers settle the portrait
  // directly and the stars gather and disperse around the moving plates.
  for (const view of [page, forms]) assert.match(view, /activeAssembly && <PortraitArmor form=\{form\} from=\{displayed\} sources=\{activeAssembly\}/);
  assert.match(portraitHook, /useState<TeloborosForm>\(form\)/);
  assert.match(portraitHook, /if \(awaitLoad \|\| !canAnimatePortrait\(\) \|\| !max \|\| !ultra\) \{\s*settleArmor\(form\);\s*return;/);
  assert.match(portraitHook, /pageHeld\.current \|\| document\.hidden \|\| document\.documentElement\.dataset\.routeCover \|\| !ultraStarsAllowed\(\)/);
  assert.match(portraitHook, /kind: form === "ultra" \? "gather" : "disperse"/);
  assert.match(portraitHook, /cancelled = true;\s*clearDeadline\(\);\s*stopWatching\.current\?\.\(\)/);
  assert.match(portraitArmor, /drawDispersalCells\(output, cells, artWidth, artHeight, progress\)/);
  for (const form of ["max", "ultra"]) {
    const html = renderToStaticMarkup(React.createElement(TeloborosForms, { form, onFormChange() {} }));
    const words = [...html.match(/<h3 class="tb-forms__name">(.*?)<\/h3>/)[1].matchAll(/<span>([^<]*)<\/span>/g)].map((match) => match[1]);
    assert.deepEqual(words.slice(0, 2), ["仮面ライダー", "レクソナンスサーガ\u3000"], form);
    assert.equal(words.length, 3, form);
  }
  // The drawer asks for no picture until it is opened.
  assert.match(forms, /\{comparing \? \(/);
});

// The cover's rings are painted once to a bitmap (2026-12-04: two large SVGs cost WebKit a
// long frame whenever they came back into its tile cache); the SVG stays as the served picture.
test("円盤の輪はカバーの大きさのビットマップに一度だけ描き、SVGと同じ絵になる", () => {
  const ts = createRequire(import.meta.url)("typescript");
  const module = { exports: {} };
  new Function("require", "module", "exports", ts.transpileModule(quasar, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
  }).outputText)(createRequire(import.meta.url), module, module.exports);
  const { paintQuasarDisk, quasarCore, QuasarDisk } = module.exports;
  // The stylesheet's own sums: width-bound (phone, desktop) and height-bound (a narrow, tall column).
  assert.deepEqual(quasarCore(350, 343), { x: 350 / 2 + 350 * 0.02, y: 350 * 1.3333 * 0.31, unit: 3.5 });
  const tall = quasarCore(380, 710);
  assert.ok(Math.abs(tall.x - (190 + 0.02 * 532.5)) < 1e-9 && Math.abs(tall.y - 0.31 * 710) < 1e-9 && Math.abs(tall.unit - 5.325) < 1e-9);
  const calls = [];
  const gradient = () => ({ stops: [], addColorStop(offset, colour) { this.stops.push([offset, colour]); } });
  const context = new Proxy({ alpha: [], widths: [], styles: [] }, {
    get(target, key) {
      if (key in target) return target[key];
      if (key === "createLinearGradient" || key === "createRadialGradient") return (...args) => { const g = gradient(); calls.push([key, args, g]); return g; };
      return (...args) => { calls.push([key, args]); };
    },
    set(target, key, value) {
      if (key === "globalAlpha") target.alpha.push(value);
      if (key === "lineWidth") target.widths.push(value);
      if (key === "strokeStyle" || key === "fillStyle") target.styles.push(value);
      return true;
    },
  });
  paintQuasarDisk(context, "front", [600, 300], 6.5, 0.78);
  const arcs = calls.filter(([name]) => name === "ellipse").map(([, args]) => args);
  // Seven rings, the near halves only (0 to pi), flattened to the disk's tilt.
  assert.deepEqual(arcs.map((args) => args[2]), [44, 58, 68, 92, 126, 172, 232]);
  assert.ok(arcs.every((args) => Math.abs(args[3] / args[2] - 0.2756) < 1e-9 && args[5] === 0 && args[6] === Math.PI));
  assert.equal(calls.filter(([name]) => name === "arc").length, 0, "the glow belongs to the far layer");
  assert.deepEqual(context.widths, [0.3, 1.5, 0.3, 0.3, 0.2, 0.2, 0.2]);
  assert.deepEqual(context.alpha.map((value) => Number(value.toFixed(4))), [1, 0.34, 0.8, 0.7, 0.6, 0.5, 0.4].map((value) => Number((value * 0.78).toFixed(4))));
  assert.deepEqual(calls.find(([name]) => name === "rotate")[1], [(-14 * Math.PI) / 180]);
  const [, streamArgs, stream] = calls.find(([name, args]) => name === "createLinearGradient" && args[2] === 240);
  assert.deepEqual(streamArgs, [-240, 0, 240, 0]);
  assert.deepEqual(stream.stops.map(([offset]) => offset), [0, 0.27, 0.4, 0.5, 0.63, 0.82, 1]);
  calls.length = 0;
  paintQuasarDisk(context, "back", [600, 300], 6.5, 1);
  assert.equal(calls.filter(([name]) => name === "arc").length, 1);
  assert.ok(calls.filter(([name]) => name === "ellipse").every(([, args]) => args[5] === Math.PI && args[6] === Math.PI * 2));
  // The served markup keeps the SVG (same stops, same rings) beside the empty canvas.
  const React = createRequire(import.meta.url)("react");
  const { renderToStaticMarkup } = createRequire(import.meta.url)("react-dom/server");
  const html = renderToStaticMarkup(React.createElement(QuasarDisk, { layer: "front", form: "max" }));
  assert.match(html, /<canvas class="tb-quasar__bitmap"><\/canvas>/);
  assert.equal([...html.matchAll(/<ellipse class="tb-quasar__ring"/g)].length, 7);
  assert.match(html, /<stop offset="0.27" stop-color="rgb\(111 207 242\)" stop-opacity="0.16"><\/stop>/);
  assert.match(signature, /\.tb-quasar\[data-bitmap\] \.tb-quasar__rings \{ display: none; \}/);
});
