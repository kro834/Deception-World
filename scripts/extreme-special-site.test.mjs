import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { test } from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const component = read("src/components/extreme-saga/extreme-saga.tsx");
const route = read("src/routes/extreme-saga.tsx");
const menu = read("src/components/world/world-chrome.tsx");
const styles = read("src/styles-extreme-saga.css");
const transitions = read("src/styles-route-transitions.css");
const loadGate = read("src/components/load-gate-controller.tsx");
const loader = read("src/lib/asset-loader.ts");

test("Extreme special site has a route, menu entry, warmup asset, and dedicated transition", () => {
  assert.match(route, /createFileRoute\("\/extreme-saga"\)/);
  assert.match(menu, /<span>\s*<DisplayName value="エクスプリームサーガ" \/>\s*<\/span>/);
  assert.match(menu, /EXTREME_SAGA_ENTER_ASSETS/);
  assert.match(component, /<SideMenuLayer context="extreme"/);
  assert.match(loader, /export const EXTREME_SAGA_ENTER_ASSETS/);
  assert.match(loadGate, /"\/extreme-saga": "extreme"/);
  assert.match(transitions, /\.is-extreme-dive/);
});

// Owner (2026-10-23): 「ファーフロムは一番最後です。」 — Extreme first, Rexonance
// directly below it, as before.
test("shared special navigation keeps Rexonance directly below Extreme", () => {
  const specialNavigation = menu.slice(
    menu.indexOf("<p>SPECIAL</p>"),
    menu.indexOf("<p>STORIES</p>"),
  );
  const extremePosition = specialNavigation.indexOf('<DisplayName value="エクスプリームサーガ" />');
  const rexonancePosition = specialNavigation.indexOf('<DisplayName value="レクソナンスサーガ" />');
  assert.ok(extremePosition >= 0);
  assert.ok(rexonancePosition > extremePosition);
  const between = specialNavigation.slice(extremePosition, rexonancePosition);
  assert.equal((between.match(/<DisplayName value=/g) || []).length, 1);
});

test("Extreme hero presents the reviewed combat copy with the existing type treatment", () => {
  assert.match(component, /戦うほど、/);
  assert.match(component, /勝ち筋が増す。/);
  assert.match(component, /THE SUPREME ARRIVAL OF SA-GA/);
  assert.match(styles, /\.exs-page \.rxs-hero-visual/);
  assert.match(styles, /orientation: portrait/);
  assert.match(styles, /orientation: landscape/);
  assert.match(styles, /object-position: 50% 0/);
  assert.match(styles, /min-height: max\(820px, calc\(100svh - 58px\)\)/);
  assert.match(styles, /top: 205px/);
  assert.match(styles, /width: min\(124vw, 650px\)/);
});

test("large Extreme headings release iPhone vertical scrolling", () => {
  assert.match(styles, /\.exs-page \.rxs-hero-copy,[\s\S]*?touch-action: pan-y/);
  assert.match(styles, /\.exs-page \.rxs-hero h1,[\s\S]*?pointer-events: none/);
  assert.match(styles, /\.exs-page \.rxs-section-heading h2[\s\S]*?-webkit-user-select: none/);
});

test("Extreme performance copy uses the requested physical-combat framing", () => {
  // 2026-10-02 Track R copy (dreamx/rx-copy/COPY.md E6, E7): the 肉弾戦 framing
  // stays; the h2 and the intro's second line were rewritten (two sentence spans).
  assert.match(component, /肉弾戦なら、/);
  assert.match(component, /話が早い。/);
  assert.match(component, /肉弾戦に最適化したエクスプリーム。/);
  assert.match(component, /既存の形態と並べた。/);
  assert.match(component, /負けた欄も、隠さない。/);
  assert.doesNotMatch(component, /数字を揃えて/);
});

test("Extreme comparison keeps supplied Diluculum catalog values", () => {
  for (const value of [
    "120.8t（est.）",
    "178.8t（est.）",
    "50000Kt（est.）",
    "151.0m（est.）",
    "0.4秒（est.）",
    "マッハ88（est.）",
    "3,000TOPS / 200Core · URANUS X",
    "TAMAYURA X（アクセラレータ）",
    "60,000TOPS / 300Core · URANUS Z Extreme",
    "TAMAYURA Z Extreme（アクセラレータ）",
    "Paranormal Realizer",
  ]) {
    assert.ok(component.includes(value), `${value} should be present`);
  }
});

test("Extreme comparison preserves Vinculum values and calculated physical ratios", () => {
  for (const value of [
    "98.8t（est.）",
    "198.8t（est.）",
    "5000.0m（est.）",
    "0.1秒（est.）",
    "10,000YOPS / 500Core · KHAOS",
    "300TOPS / 300Core · KOSMOS",
    "P2",
    "Paranormal Realizer Pro",
    "Neural Resonancer Pro",
    "170.2%",
    "172.8%",
    "684.4%",
    "20,000%",
    "208.1%",
    "155.4%",
    "20.7%",
    "5,000%",
  ]) {
    assert.ok(component.includes(value), `${value} should be present`);
  }
  assert.match(component, /YOPSとTOPS、異なる演算系統/);
  assert.match(component, /公開値不詳の項目は一つの倍率へ合算していません/);
});

test("Extreme P14 stays focused on its own expansion and fixation architecture", () => {
  assert.doesNotMatch(component, /レクソナンス/);
  assert.doesNotMatch(component, /to="\/rexonance-saga"/);
  // COPY.md E9: EXPANSION → FIXATION as one sentence pair.
  assert.match(component, /可能性は増やす。/);
  assert.match(component, /答えは一つ。/);
  assert.doesNotMatch(component, /同じP14。|到達点は、異なる。/);
  // Owner (2026-10-23): 不要なセカンダリラベルを削除（レイアウトで説明）: the pair reads
  // by its arrow and its two titles (the P14 / EXPANSION, P14 / FIXATION chips went).
  assert.doesNotMatch(component, /P14 \/ EXPANSION|P14 \/ FIXATION/);
  assert.match(component, /勝ち筋を、実行できる形へ。/);
  assert.match(component, /<span className="exo-arrow" aria-hidden="true">/);
  assert.match(component, /変換効率・応答・安定率の個別数値は未公表/);
  assert.match(component, /変換効率・応答・安定率の個別数値は未公表です/);
  assert.match(component, /20,000YOPS/);
  assert.match(component, /5,000TOPS/);
  assert.match(component, /src="\/extreme-p14-core.jpg"/);
  const p14Asset = new URL("../public/extreme-p14-core.jpg", import.meta.url);
  assert.equal(existsSync(p14Asset), true);
  assert.ok(statSync(p14Asset).size < 400_000, "Extreme P14 artwork should stay below 400 KB");
  const ultraAsset = new URL("../public/saga-extreme-ultra-20261006.jpeg", import.meta.url);
  assert.ok(statSync(ultraAsset).size < 450_000, "Extreme Ultra artwork should stay below 450 KB");
});

test("Extreme stage profiles use the full-size versioned reference artwork", () => {
  const artworkFiles = [
    "public/saga-extreme-middle-20261006.jpeg",
    "public/saga-extreme-middle-20261006.webp",
    "public/saga-extreme-ultra-20261006.jpeg",
  ];
  for (const path of artworkFiles) {
    assert.equal(existsSync(new URL(`../${path}`, import.meta.url)), true);
  }

  const runtime = [
    component,
    route,
    loader,
    styles,
    read("src/components/world/rider-page.tsx"),
    read("scripts/fetch-public-assets.mjs"),
  ].join("\n");
  assert.doesNotMatch(
    runtime,
    /saga-extreme-middle[.]jpe?g|saga-extreme-middle[.]webp|saga-extreme-ultra[.]jpeg/,
  );
  assert.match(route, /og:image", content: "\/saga-extreme-middle-20261006\.jpeg"/);
  assert.match(route, /href: "\/saga-extreme-middle-20261006\.webp"/);
  assert.match(component, /width: 1023,\s*height: 1538/);
  assert.match(component, /width: 1022,\s*height: 1538/);
  assert.match(component, /width=\{shownArt\.width\}/);
  assert.match(component, /height=\{shownArt\.height\}/);

  const provenance = JSON.parse(read("public/extreme-image-provenance.json"));
  assert.deepEqual(
    provenance.sources.map(({ id, width, height }) => ({ id, width, height })),
    [
      { id: "middle", width: 1023, height: 1538 },
      { id: "ultra", width: 1022, height: 1538 },
    ],
  );
});

test("Extreme stage rail supports liquid long-press and swipe selection", () => {
  // Owner (2026-10-24): one form-slider shape (src/components/special/form-slider.tsx).
  assert.match(component, /<FormSlider[\s\S]*?className="exs-stage-tabs"/);
  assert.match(component, /middle: \{[\s\S]*?label: "ミドル"/);
  assert.match(component, /ultra: \{[\s\S]*?label: "ウルトラ"/);
  assert.match(component, /initRail\(rail\)/);
  assert.match(component, /railselect/);
  // COPY.md E16: one hint wording for touch and keyboard, shared with Rexonance.
  assert.match(component, /タップ・長押し・左右スライド・矢印キーで切り替え/);
  assert.match(styles, /grid-template-columns: repeat\(2, 1fr\)/);
});

test("special-site parallax only updates meaningful visible frames", () => {
  for (const source of [
    read("src/lib/extreme-motion.js"),
    read("src/components/rexonance-saga/rexonance-saga.tsx"),
  ]) {
    assert.match(source, /matchMedia\("\(pointer: coarse\)"\)/);
    assert.match(source, /(?:window|environment)\.visualViewport\?\.height/);
    assert.match(source, /Math\.abs\(progress - lastProgress\) < 0\.002/);
    assert.match(source, /document\.(?:visibilityState === "visible"|hidden)/);
    assert.match(source, /visibilitychange/);
  }
});

test("visible opponent choices expose selection and retain keyboard focus", () => {
  assert.match(component, /className="exs-opponent-options"[\s\S]*?role="group"/);
  assert.match(component, /aria-pressed=\{baseline === key\}/);
  assert.match(component, /onClick=\{\(\) => setBaseline\(key\)\}/);
  const choices = component.slice(
    component.indexOf('className="exs-opponent-options"'),
    component.indexOf('className="rxs-comparison-formula"'),
  );
  assert.doesNotMatch(choices, /releaseControlFocus|\.blur\(/);
  assert.match(choices, /role="status"/);
});

test("stage panel is named by the displayed stage while selection prepares", () => {
  assert.match(component, /idPrefix="exs-stage-tab"/);
  assert.match(component, /aria-labelledby=\{`exs-stage-tab-\$\{shownStage\}`\}/);
  assert.match(component, /aria-busy=\{stagePending\}/);
  assert.match(component, /const activeStage = EXTREME_STAGES\[shownStage\]/);
});
