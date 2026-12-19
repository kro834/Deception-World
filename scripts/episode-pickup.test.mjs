import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { DANTE_FORMS } from "../src/components/world/dante-data.ts";

const worldHomeUrl = new URL("../src/components/world/world-home.tsx", import.meta.url);
const baseStylesUrl = new URL("../src/styles-world/07.css", import.meta.url);
const mobileStylesUrl = new URL("../src/styles-world/09.css", import.meta.url);
const interactionStylesUrl = new URL("../src/styles-world/21.css", import.meta.url);
const worldHome = readFileSync(worldHomeUrl, "utf8");
const baseStyles = readFileSync(baseStylesUrl, "utf8");
const mobileStyles = readFileSync(mobileStylesUrl, "utf8");
const interactionStyles = readFileSync(interactionStylesUrl, "utf8");

const expectedPickups = [
  ["リームー/仮面ライダーフリート", "/manager-reemu-rider.jpeg", "/managers/reemu"],
  ["紅城真守/仮面ライダーアルゲノム", "/rider-profile-argenome.jpeg", "/riders/argenome"],
  ["仮面ライダーレルムレジェンズ", "/rider-profile-realm.jpeg", "/riders/realm"],
  ["仮面ライダーレルム　アースフォーム", "/rider-realm-earth.jpeg", "/characters/terra"],
  ["仮面ライダーレルム　ムーンフォーム", "/rider-realm-moon.jpeg", "/characters/luna"],
];

test("EP1 and EP2 expose the five requested thumbnail pickup records", () => {
  for (const [label, src, to] of expectedPickups) {
    assert.match(worldHome, new RegExp(`label: "${label}"`));
    assert.match(worldHome, new RegExp(`src: "${src}"`));
    assert.match(worldHome, new RegExp(`to: "${to}"`));
    assert.ok(
      existsSync(new URL(`../public${src}`, import.meta.url)),
      `${src} must exist in public`,
    );
  }

  const episodeData = worldHome.slice(worldHome.indexOf("const EPISODES"));
  const ep1 = episodeData.slice(episodeData.indexOf('no: "01"'), episodeData.indexOf('no: "02"'));
  const ep2 = episodeData.slice(episodeData.indexOf('no: "02"'), episodeData.indexOf('no: "03"'));
  assert.equal((ep1.match(/label: "/g) ?? []).length, 2);
  assert.equal((ep2.match(/label: "/g) ?? []).length, 3);
  assert.match(ep2, /displayLines: \["仮面ライダーレルム", "レジェンズ"\]/);
  assert.match(
    ep2,
    /label: "仮面ライダーレルム\u3000アースフォーム"[\s\S]*?to: "\/characters\/terra"/,
  );
  assert.match(
    ep2,
    /label: "仮面ライダーレルム\u3000ムーンフォーム"[\s\S]*?to: "\/characters\/luna"/,
  );
});

test("EP4 links its six forms and EP5–7 each feature their designated character", () => {
  const source = ts.createSourceFile(
    "world-home.tsx",
    worldHome,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const declaration = source.statements
    .filter(ts.isVariableStatement)
    .flatMap((statement) => [...statement.declarationList.declarations])
    .find((item) => item.name.getText(source) === "EPISODES");
  const property = (node, name) =>
    node.properties.find((item) => item.name?.getText(source) === name)?.initializer;
  const episode = declaration.initializer.elements.find(
    (node) => property(node, "no").text === "04",
  );
  const pickups = property(episode, "pickups").elements;
  assert.deepEqual(
    pickups.map((item) => ["label", "src", "to", "hash"].map((key) => property(item, key).text)),
    [
      ["仮面ライダーファルス", "/manager-lejas-rider.jpeg", "/managers/lejas", "form-records"],
      [
        "仮面ライダールーラー・エニグマモード",
        "/rider-ruler-enigma.webp",
        "/characters/dante",
        "ruler-enigma",
      ],
      [
        "仮面ライダールーラー・ポラリスモード",
        "/rider-ruler-polaris.webp",
        "/characters/dante",
        "ruler-polaris",
      ],
      ["仮面ライダーアルゲノム コレクトゲーマー", "/rider-profile-argenome.jpeg", "/riders/argenome", "form-record-1"],
      ["仮面ライダーオーバーゼッツ エクスプロム", "/rider-over-zeztz-explom-20261019-v2.jpeg", "/riders/over-zeztz", "form-record-2"],
      ["仮面ライダーレディック 犭フォーム", "/rider-leddic-kemonohen-9237.jpeg", "/riders/leddic", "partner-form-3"],
    ],
  );
  for (const [no, label, to] of [
    ["05", "ヴァルグ", "/characters/dante"],
    ["06", "仮面ライダーレクソナンスサーガ", "/rexonance-saga"],
    ["07", "リュシアン・ヴァレール/仮面ライダーサイファー", "/riders/cipher"],
  ]) {
    const record = declaration.initializer.elements.find((node) => property(node, "no").text === no);
    const cast = property(record, "pickups").elements;
    assert.deepEqual(cast.map((item) => property(item, "label").text), [label]);
    assert.equal(property(cast[0], "to").text, to);
    assert.ok(existsSync(new URL(`../public${property(cast[0], "src").text}`, import.meta.url)));
  }
  for (const item of pickups) {
    const src = property(item, "src").text;
    assert.ok(existsSync(new URL(`../public${src}`, import.meta.url)), src);
    assert.ok(property(item, "assets").getText(source).includes(src), "warm the linked form image");
    if (property(item, "to").text === "/characters/dante") {
      assert.equal(DANTE_FORMS.find((form) => form.id === property(item, "hash").text)?.img, src);
      assert.equal(
        property(item, "displayLines").elements.length,
        2,
        "long names have a stable two-line layout",
      );
    }
  }
  assert.match(worldHome, /hash=\{item\.hash\}/);
  assert.match(
    readFileSync(new URL("../src/components/world/dante-page.tsx", import.meta.url), "utf8"),
    /<div id=\{rider\.id\} key=\{rider\.id\} className="character-reading-target">\s*<FormPickup rider=\{rider\} \/>/,
  );
  assert.match(readFileSync(new URL("../src/components/world/lejas-page.tsx", import.meta.url), "utf8"), /id="form-records"/);
});

test("dossier form hashes bypass the delayed top reset after route arrival", () => {
  const gate = readFileSync(new URL("../src/components/route-scroll-guards.ts", import.meta.url), "utf8");
  const linkPattern = gate.match(/const DOSSIER_SECTION_LINK =\s*([^;]+);/)?.[1];
  const recognized = gate.match(/const isDossierSectionHash =([\s\S]*?);/)?.[1];
  const reset = gate.match(/const resetRouteTop =([\s\S]*?);/)?.[1];
  assert.ok(linkPattern && recognized && reset);
  const shouldReset = new Function(
    "pathname",
    "locationHash",
    "pathnameChanged",
    "fromHistory",
    `const DETAIL_ROUTE = /^\\/(?:riders|managers|characters)\\//;
      const DOSSIER_SECTION_LINK = ${linkPattern};
      const isDossierSectionHash = ${recognized};
      return (${reset});`,
  );
  for (const hash of ["ruler-enigma", "ruler-polaris", "form-records"]) {
    for (const prefix of ["", "#"]) {
      assert.equal(shouldReset("/characters/dante", `${prefix}${hash}`, true, false), false, hash);
    }
  }
  assert.equal(shouldReset("/managers/lejas", "form-records", true, false), false);
  assert.equal(shouldReset("/riders/over-zeztz", "form-record-2", true, false), false);
  assert.equal(shouldReset("/riders/leddic", "#partner-form-3", true, false), false);
  assert.equal(shouldReset("/riders/over-zeztz", "#form-record-sealed", true, false), false);
  assert.equal(
    shouldReset("/characters/yoake-mamori", "character-related-records", true, false),
    false,
  );
  assert.equal(shouldReset("/characters/dante", "", true, false), true);
  assert.equal(shouldReset("/characters/dante", "unknown-form", true, false), true);
  assert.equal(shouldReset("/characters/dante", "", true, true), false);
});

test("episode selection and the single-tap plus remain sibling controls", () => {
  assert.match(worldHome, /className="episode-card-select"/);
  assert.match(worldHome, /ep\.pickups\?\.length \? " has-pickup"/);
  assert.match(worldHome, /className="episode-pickup-plus ios26-glass"/);
  assert.match(worldHome, /data-liquid-pointer="true"/);
  assert.match(worldHome, /<UiVectorIcon kind="plus" size=\{23\} \/>/);
  assert.match(worldHome, /aria-controls="episode-pickup-dialog"/);
  assert.doesNotMatch(
    worldHome,
    /<article\s+[\s\S]{0,220}?role="button"[\s\S]{0,500}?episode-pickup-plus/,
  );
  assert.match(worldHome, /openEpisodePickup[\s\S]*?goEpisode\(index\)/);
  assert.match(worldHome, /tabIndex=\{0\}[\s\S]*?event\.key === "ArrowRight"/);
  assert.match(worldHome, /<output aria-live="polite">/);
  assert.match(worldHome, /releaseProgrammaticScroll[\s\S]*?"pointerdown"[\s\S]*?"wheel"/);
});

test("the episode region handles plain navigation keys and leaves browser shortcuts alone", () => {
  const source = ts.createSourceFile(
    "world-home.tsx", worldHome, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX,
  );
  const findGrid = (node) => {
    if (ts.isJsxOpeningElement(node) && node.attributes.properties.some((attribute) =>
      ts.isJsxAttribute(attribute) &&
      attribute.name.getText(source) === "className" &&
      attribute.initializer?.text === "episode-grid"
    )) return node;
    return ts.forEachChild(node, findGrid);
  };
  const grid = findGrid(source);
  assert.ok(grid, "the episode navigation region is present");
  const selected = [];
  const scope = {
    EPISODES: [0, 1, 2, 3, 4],
    episode: 2,
    goEpisode: (index) => selected.push(index),
  };
  const handlers = ["onKeyDownCapture", "onKeyDown"].map((name) => {
    const attribute = grid.attributes.properties.find((item) => item.name?.getText(source) === name);
    return runInNewContext(attribute.initializer.expression.getText(source), scope);
  });

  const region = {};
  const press = (key, target = region, modifiers = {}) => {
    selected.length = 0;
    let prevented = false;
    const event = {
      key, target, currentTarget: region, defaultPrevented: false, ...modifiers,
      preventDefault() { prevented = true; this.defaultPrevented = true; },
    };
    for (const handler of handlers) handler(event);
    return { prevented, selected: [...selected] };
  };

  for (const [key, index] of [["ArrowLeft", 1], ["ArrowRight", 3], ["Home", 0], ["End", 4]]) {
    assert.deepEqual(press(key), { prevented: true, selected: [index] }, key);
    for (const modifier of ["altKey", "ctrlKey", "metaKey", "shiftKey", "defaultPrevented"]) {
      for (const target of [region, {}]) {
        assert.deepEqual(
          press(key, target, { [modifier]: true }),
          { prevented: false, selected: [] },
          `${modifier}+${key}`,
        );
      }
    }
  }
  assert.deepEqual(press("ArrowLeft", {}), { prevented: true, selected: [] });
  assert.deepEqual(press("Home", {}), { prevented: false, selected: [] });
  assert.deepEqual(press("Enter"), { prevented: false, selected: [] });
});

test("the pickup dialog is modal, dismissible, and scroll-reset on every open", () => {
  assert.match(worldHome, /ref=\{episodePickupDialogRef\}/);
  assert.match(worldHome, /id="episode-pickup-dialog"/);
  assert.match(worldHome, /dialog\.showModal\(\)/);
  assert.match(worldHome, /settlePickupScroll\(\s*dialog,\s*\["\.episode-pickup-panel"\]/);
  assert.match(worldHome, /cancelEpisodePickupScrollReset\.current\?\.\(\)/);
  assert.match(worldHome, /resetPickupScroll\(\s*dialog,\s*\["\.episode-pickup-panel"\]\s*\)/);
  assert.match(worldHome, /episodePickupOpenedByKeyboard\.current/);
  assert.match(
    worldHome,
    /\.querySelector(?:<HTMLButtonElement>)?\("\.episode-pickup-close"\)[\s\S]*?\?\.focus\(\{\s*preventScroll:\s*true\s*\}\)/,
  );
  assert.match(worldHome, /dialog\.focus\(\{ preventScroll: true \}\)/);
  assert.match(worldHome, /openEpisodePickup\(i, event\.currentTarget, event\.detail === 0\)/);
  assert.match(worldHome, /data-pointer-focus-suppressed/);
  assert.match(worldHome, /grid\?\.blur\(\)/);
  assert.match(worldHome, /window\.requestAnimationFrame\(clearPointerFocus\)/);
  assert.match(worldHome, /episodePointerFocusTimer\.current = window\.setTimeout/);
  assert.match(
    baseStyles,
    /\.episode-grid\[data-pointer-focus-suppressed="true"\]:focus,[\s\S]*?outline: none/,
  );
  assert.doesNotMatch(worldHome, /bootLiquidGlass\(dialog\)/);
  assert.match(worldHome, /onCancel=\{\(event\) => \{[\s\S]*?closeEpisodePickup\(\)/);
  assert.match(worldHome, /event\.target === episodePickupDialogRef\.current/);
  assert.match(worldHome, /className="episode-pickup-name-line"/);
});

test("every pickup opens its matching dossier without leaving the dialog behind", () => {
  assert.match(worldHome, /<GuardedLink[\s\S]*?className="episode-pickup-item"/);
  assert.match(worldHome, /to=\{item\.to\}/);
  assert.match(worldHome, /assets=\{item\.assets\}/);
  assert.match(worldHome, /beforeNavigate=\{closeEpisodePickup\}/);
  // Owner (2026-10-23): 不要なセカンダリラベルを削除（レイアウトで説明） — the arrow alone marks
  // each pickup's exit (the link keeps its aria-label).
  assert.match(
    worldHome,
    /className="episode-pickup-open" aria-hidden="true">\s*<UiVectorIcon kind="arrow-right" size=\{15\} \/>/,
  );
});

test("the plus and dialog include desktop and iPhone-specific Liquid Glass layout", () => {
  assert.match(baseStyles, /\.episode-pickup-plus \{/);
  assert.match(
    baseStyles,
    /\.episode-pickup-plus\[data-liquid-pointer\],[\s\S]*?\.episode-pickup-close\[data-liquid-pointer\][\s\S]*?position: absolute/,
  );
  assert.match(baseStyles, /backdrop-filter: blur\(18px\) saturate\(170%\)/);
  assert.match(baseStyles, /\.episode-pickup-dialog::backdrop/);
  assert.match(
    baseStyles,
    /\.episode-pickup-dialog:focus,[\s\S]*?\.episode-pickup-dialog:focus-visible \{[\s\S]*?outline: none !important/,
  );
  assert.match(baseStyles, /:is\(html, body\):has\(\.episode-pickup-dialog\[open\]\)/);
  assert.match(
    baseStyles,
    /\.episode-pickup-grid \{[\s\S]*?repeat\(auto-fit, minmax\(210px, 1fr\)\)/,
  );
  assert.match(baseStyles, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(mobileStyles, /@media \(max-width: 560px\)/);
  assert.match(mobileStyles, /\.episode-pickup-dialog \{[\s\S]*?width: calc\(100vw - 16px\)/);
  assert.match(mobileStyles, /\.episode-pickup-grid \{[\s\S]*?scroll-snap-type: x mandatory/);
  assert.match(mobileStyles, /\.episode-pickup-item \{[\s\S]*?flex: 0 0 min\(76vw, 270px\)/);
  assert.match(mobileStyles, /\.episode-pickup-dialog::backdrop \{[\s\S]*?blur\(6px\)/);
});

test("the shared pointer light cannot displace episode or sticky dialog controls", () => {
  const sharedHost = interactionStyles.indexOf("[data-liquid-pointer]:not(.side-panel)");
  const episodeOverride = interactionStyles.indexOf(".episode-pickup-plus[data-liquid-pointer]");
  const nightmareOverride = interactionStyles.indexOf(
    ".rider-nightmare-dialog-close[data-liquid-pointer]",
  );

  assert.notEqual(sharedHost, -1);
  assert.ok(
    episodeOverride > sharedHost,
    "episode controls must override the shared relative host",
  );
  assert.ok(nightmareOverride > sharedHost, "sticky close must override the shared relative host");
  assert.match(
    interactionStyles.slice(episodeOverride),
    /\.episode-pickup-plus\[data-liquid-pointer\],[\s\S]*?\.episode-pickup-close\[data-liquid-pointer\][\s\S]*?position: absolute/,
  );
  assert.match(
    interactionStyles.slice(nightmareOverride),
    /\.rider-nightmare-dialog-close\[data-liquid-pointer\][\s\S]*?position: sticky/,
  );
});

test("iPhone episode images stay inside their column and leave every title fully visible", () => {
  assert.match(mobileStyles, /--episode-mobile-card-height: clamp\(128px, 34vw, 140px\)/);
  assert.match(
    mobileStyles,
    /\.episode-card \{[\s\S]*?height: var\(--episode-mobile-card-height\);[\s\S]*?align-self: start/,
  );
  assert.match(
    mobileStyles,
    /\.episode-card-surface \{[\s\S]*?min-height: var\(--episode-mobile-card-height\);[\s\S]*?height: var\(--episode-mobile-card-height\);[\s\S]*?grid-template-columns: minmax\(104px, 0\.86fr\) minmax\(0, 1\.14fr\)/,
  );
  assert.match(
    mobileStyles,
    /\.episode-thumbnail \{[\s\S]*?width: 100%;[\s\S]*?min-width: 0;[\s\S]*?height: var\(--episode-mobile-card-height\);[\s\S]*?min-height: 0;[\s\S]*?aspect-ratio: auto/,
  );
  assert.match(
    mobileStyles,
    /\.episode-card-copy \{[\s\S]*?z-index: 2;[\s\S]*?min-width: 0;[\s\S]*?height: var\(--episode-mobile-card-height\);[\s\S]*?min-height: 0/,
  );
  assert.match(
    mobileStyles,
    /\.episode-card-copy h4 \{[\s\S]*?max-width: 100%;[\s\S]*?overflow: visible/,
  );
  assert.match(baseStyles, /\.episode-pickup-item h3 \{[\s\S]*?word-break: keep-all/);
});

test("iPhone episode cards remain centered from EP1 through EP5", () => {
  assert.match(mobileStyles, /--episode-mobile-card-width: min\(84vw, 330px, 100%\)/);
  assert.match(mobileStyles, /grid-auto-columns: var\(--episode-mobile-card-width\)/);
  assert.match(
    mobileStyles,
    /padding-left: max\(1px, calc\(\(100% - var\(--episode-mobile-card-width\)\) \/ 2\)\)/,
  );
  assert.match(
    mobileStyles,
    /padding-right: max\(1px, calc\(\(100% - var\(--episode-mobile-card-width\)\) \/ 2\)\)/,
  );
  assert.match(
    mobileStyles,
    /scroll-padding-inline: max\(1px, calc\(\(100% - var\(--episode-mobile-card-width\)\) \/ 2\)\)/,
  );
});

test("the narrowest episode pickup trigger retains a 48px touch target", () => {
  const narrowScreenStyles = mobileStyles.slice(mobileStyles.indexOf("@media (max-width: 360px)"));
  assert.match(
    narrowScreenStyles,
    /\.episode-card\.has-pickup \.episode-card-copy \{[\s\S]*?padding-right: 62px/,
  );
  assert.match(
    narrowScreenStyles,
    /\.episode-pickup-plus \{[\s\S]*?width: 48px;[\s\S]*?height: 48px/,
  );
});
