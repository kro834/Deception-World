import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import sharp from "sharp";
import { TELOBOROS_SAGA_ENTER_ASSETS } from "../src/lib/asset-loader.ts";
import { getRouteFamily } from "../src/lib/route-family.js";
import { SPECIAL_SITE_PATHS, SPECIAL_SITE_SECTIONS, SPECIAL_SITE_TITLES } from "../src/lib/special-site-sections.ts";
import { isPublicDocumentRequest } from "../server/lib/public-document-cache.ts";
import { placeLabel } from "../src/components/search/search-ui-helpers.ts";
import { TELOBOROS_NAMES } from "../src/components/teloboros-saga/teloboros-record.ts";
import { TELOBOROS_FORMS } from "../src/lib/teloboros-artwork.ts";
import { TELOBOROS_RX_ASSETS, TELOBOROS_RX_UNDERSUIT } from "../src/lib/teloboros-rx-suit.ts";
import { TELOBOROS_SKIN_FIELD } from "../src/lib/teloboros-suit-skin.ts";
import { SITE_PAGE_ENTRIES as SITE_PAGES } from "../src/lib/site-page-registry.ts";

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const menu = read("src/components/world/world-chrome.tsx");
const doors = read("src/components/world/world-special.tsx");
// The name as the owner wrote it (2026-12-03), from the record's first 《\u3000…\u3000》 line.
const FULL_NAME = TELOBOROS_NAMES[0].replace(/^《\u3000|\u3000》$/g, "");
const SHORT_NAME = FULL_NAME.replace(/^仮面ライダー/, "");

test("テロボロスの章は実際のページ順と同じ目的地を持つ", () => {
  assert.equal(SPECIAL_SITE_PATHS.teloboros, "/rexonance-saga-s-quasar");
  assert.equal(SPECIAL_SITE_TITLES.teloboros, SHORT_NAME);
  assert.deepEqual(SPECIAL_SITE_SECTIONS.teloboros.map(([id, label]) => [id, label]), [
    ["top", "トップ"], ["overview", "概要"], ["assembly", "装着"], ["forms", "形態段階"],
    ["performance", "性能比較"], ["finishers", "必殺技"], ["record", "設定資料"],
  ]);
  const page = read("src/components/teloboros-saga/teloboros-saga.tsx");
  const pageOrder = [
    'id="top"', 'id="overview"', "<TeloborosAssembly", "<TeloborosForms", "<TeloborosSpecs", "<TeloborosFinishers", "<TeloborosArchive",
  ].map((marker) => page.indexOf(marker));
  assert.ok(pageOrder.every((index, at) => index >= 0 && (at === 0 || index > pageOrder[at - 1])));
  const chapters = {
    assembly: "teloboros-assembly",
    forms: "teloboros-forms",
    performance: "teloboros-archive",
    finishers: "teloboros-finishers",
    record: "teloboros-archive",
  };
  for (const [id, component] of Object.entries(chapters))
    assert.ok(read(`src/components/teloboros-saga/${component}.tsx`).includes(`id="${id}"`), id);
});

test("Worldとサイドメニューの6件の導線は同じ順序で、ファーフロムを最後に保つ", () => {
  const special = menu.slice(menu.indexOf("<p>SPECIAL</p>"), menu.indexOf("<p>STORIES</p>"));
  const expected = ["エクスプリームサーガ", "レクソナンスサーガ", "イリュージョンクルムサーガ", "メタ・ウニタスサーガ", SHORT_NAME, "ファーフロムサーガ"];
  assert.deepEqual([...special.matchAll(/<DisplayName value="([^"]+)"/g)].map((match) => match[1]), expected);
  assert.deepEqual([...doors.matchAll(/name: "([^"]+)"/g)].map((match) => match[1]), expected);
  const link = special.match(/<GuardedLink\s+to="\/rexonance-saga-s-quasar"[\s\S]*?<\/GuardedLink>/)?.[0];
  assert.ok(link);
  assert.match(link, /assets=\{context === "teloboros" \? \[\] : TELOBOROS_SAGA_ENTER_ASSETS\}/);
  assert.match(link, /aria-current=\{context === "teloboros" \? "page" : undefined\}/);
  assert.match(doors, /to: "\/rexonance-saga-s-quasar",[\s\S]*?art: "\/teloboros-saga\/menu.webp\?v=20261205",[\s\S]*?size: \[480, 296\],[\s\S]*?assets: TELOBOROS_SAGA_ENTER_ASSETS/);
  assert.match(read("src/styles-stage-shell.css"), /a\[href\^="\/far-from-saga"\] \{\s*grid-column: 1 \/ -1;/);
  assert.match(read("src/styles-world-special.css"), /a\.is-far-from \{\s*grid-row: 1 \/ span 3;/);
});

test("現在の特設とページ内章はテロボロス自身のレジストリと原画を使う", () => {
  assert.match(menu, /teloboros: \{ title: "REXONANCE SAGA S-QUASAR", image: "\/teloboros-saga\/menu\.webp\?v=20261205" \}/);
  assert.match(menu, /context === "teloboros" \|\|/);
  assert.match(menu, /sweetWar \? SWEET_WAR_SECTIONS : SPECIAL_SITE_SECTIONS\[context\]/);
  assert.match(menu, /to=\{SPECIAL_SITE_PATHS\[context\]\}/);
  assert.equal(SPECIAL_SITE_PATHS.teloboros, "/rexonance-saga-s-quasar");
  assert.ok(SPECIAL_SITE_SECTIONS.teloboros.some(([id]) => id === "top"));
  assert.match(read("src/styles-stage-shell.css"), /a\[href\^="\/rexonance-saga-s-quasar"\] \{\s*--sh-art: url\("\/teloboros-saga\/menu\.webp\?v=20261205"\)/);
  assert.equal(placeLabel({ to: "/rexonance-saga-s-quasar" }), "REXONANCE SAGA S-QUASAR");
});

test("最初の装着フレームとマックスだけを入場前に読み込み、メニューは軽い原画を使う", async () => {
  assert.deepEqual(TELOBOROS_SAGA_ENTER_ASSETS, [
    TELOBOROS_RX_UNDERSUIT, "/teloboros-rx-suit-20261203/driver-standin.webp?v=20261205",
    "/teloboros-saga/max-portrait.webp?v=20261205",
  ]);
  // The portrait warms through the hero's own srcset and sizes, so it picks
  // the same file the hero paints (640w on narrow screens, 1086w elsewhere).
  assert.match(read("src/lib/asset-loader.ts"),
    /url === TELOBOROS_FORMS\.max\.portrait\)\s*return \{ srcSet: TELOBOROS_FORMS\.max\.srcSet, sizes: TELOBOROS_PORTRAIT_SIZES \}/);
  for (const asset of [...TELOBOROS_SAGA_ENTER_ASSETS, "/teloboros-saga/menu.webp?v=20261205"])
    assert.ok(existsSync(new URL(`../public${new URL(asset, "https://deception.invalid").pathname}`, import.meta.url)), asset);
  const image = await sharp(readFileSync(new URL("../public/teloboros-saga/menu.webp", import.meta.url))).metadata();
  assert.deepEqual([image.width, image.height], [480, 296]);
});

test("更新した原画は全参照経路で新しいキーを使い、設定済みの配信期間を保つ", () => {
  assert.ok(TELOBOROS_FORMS.max.portrait.endsWith("?v=20261205"));
  assert.ok(TELOBOROS_FORMS.max.srcSet.split(", ").every((candidate) => candidate.includes("?v=20261205 ")));
  assert.ok(TELOBOROS_RX_ASSETS.every((asset) => asset === TELOBOROS_RX_UNDERSUIT || asset.endsWith("?v=20261205")));
  assert.ok(TELOBOROS_SKIN_FIELD.endsWith("?v=20261205"));
  for (const [file, asset] of [
    ["src/components/teloboros-saga/teloboros-saga.tsx", "/teloboros-saga/bit.webp?v=20261205"],
    ["src/components/teloboros-saga/teloboros-saga.tsx", "/teloboros-saga/armor.webp?v=20261205"],
    ["src/components/teloboros-saga/teloboros-finishers.tsx", "/teloboros-saga/armor-small.webp?v=20261205"],
    ["src/styles-teloboros-edition.css", "/teloboros-saga/bit.webp?v=20261205"],
    ["src/styles-stage-shell.css", "/teloboros-saga/menu.webp?v=20261205"],
    ["src/components/world/world-special.tsx", "/teloboros-saga/menu.webp?v=20261205"],
  ]) assert.ok(read(file).includes(asset), `${file} uses ${asset}`);
  const config = read("vite.config.ts");
  for (const directory of ["teloboros-rx-suit-20261203", "teloboros-skin-20261204"])
    assert.match(config, new RegExp(`"/${directory}/\\*\\*": \\{\\s*headers: \\{ "cache-control": "public, max-age=31536000, immutable" \\}`));
  assert.match(config, /"\/teloboros-saga\/\*\*": \{\s*headers: \{ "cache-control": "public, max-age=604800, stale-while-revalidate=2592000" \}/);
});

test("特設ファミリー、公開文書キャッシュ、巡回リストに新しい公開ルートが含まれる", () => {
  assert.equal(getRouteFamily("/rexonance-saga-s-quasar"), "special");
  assert.equal(getRouteFamily("/rexonance-saga-s-quasar/"), "special");
  assert.equal(isPublicDocumentRequest({
    url: new URL("https://deception.invalid/rexonance-saga-s-quasar"),
    req: { method: "GET", headers: new Headers({ accept: "text/html" }) },
  }), true);
  for (const file of ["scripts/verify-site-health.mjs", "scripts/font-subsets/crawl.mjs"])
    assert.ok(read(file).includes('"/rexonance-saga-s-quasar"'), file);
});

test("改名（2026-12-03）: 見える名前はすべて原文の名前と一字一句同じで、全角スペースを保つ", () => {
  assert.equal(FULL_NAME, "仮面ライダーレクソナンスサーガ\u3000エスクエーサー");
  assert.equal(TELOBOROS_FORMS.max.name, FULL_NAME);
  assert.equal(TELOBOROS_FORMS.ultra.name, TELOBOROS_NAMES[1].replace(/^《\u3000|\u3000》$/g, ""));
  assert.equal(SITE_PAGES.find((page) => page.id === "teloboros").title, SHORT_NAME);
  assert.equal(SITE_PAGES.find((page) => page.id === "teloboros").path, "/rexonance-saga-s-quasar");
  const gate = read("src/components/load-gate-controller.tsx");
  assert.ok(gate.includes(`teloboros: { no: "P18", name: "REXONANCE SAGA S-QUASAR", label: "${SHORT_NAME}" }`));
  assert.ok(gate.includes(`? "${SHORT_NAME}へ到着"`));
  // 2026-12-03 (owner: the transition shows the owner's calls and no other
  // text): the entry's cover carries the five calls only, no wordmark.
  assert.ok(!read("src/components/teloboros-saga/teloboros-entry-sequence.tsx").includes("REXONANCE SAGA S-QUASAR"));
  const search = read("src/components/search/search-data.ts");
  assert.ok(search.includes(`title: "${FULL_NAME}",`));
  for (const file of [
    "src/components/teloboros-saga/teloboros-assembly.tsx",
    "src/components/teloboros-saga/teloboros-assembly-engine.ts",
  ])
    assert.ok(read(file).includes(`const RIDER_NAME = "${SHORT_NAME}";`), file);
  const page = read("src/components/teloboros-saga/teloboros-saga.tsx");
  assert.match(page, /lang="en" aria-hidden="true"><span>REXONANCE SAGA<\/span>\{" "\}<i>S-QUASAR<\/i><\/span>/);
  assert.match(page, /nameWords\(RIDER_NAME\)/);
  assert.match(read("src/routes/rexonance-saga-s-quasar.tsx"), new RegExp(`const title = "${SHORT_NAME}｜REXONANCE SAGA S-QUASAR — Deception World";`));
  // Visible strings no longer carry the old name (the owner's own テロボロス words stay in the record).
  for (const file of [
    "src/components/world/world-chrome.tsx", "src/components/world/world-special.tsx", "src/lib/special-site-sections.ts",
    "src/components/search/search-ui-helpers.ts", "src/lib/record-art.ts", "src/routes/rexonance-saga-s-quasar.tsx",
    "src/components/teloboros-saga/teloboros-entry-sequence.tsx", "src/components/teloboros-saga/teloboros-saga.tsx",
  ])
    assert.doesNotMatch(read(file), /テロボロスサーガ|TELOBOROS SAGA|"TELOBOROS"/, file);
});

test("旧アドレス /teloboros-saga は新しいページへ恒久的に転送し、#を保つ", () => {
  assert.match(read("vite.config.ts"), /"\/teloboros-saga": \{ redirect: \{ to: "\/rexonance-saga-s-quasar", status: 308 \} \}/);
  const stub = read("src/routes/teloboros-saga.tsx");
  assert.match(stub, /createFileRoute\("\/teloboros-saga"\)/);
  assert.match(stub, /throw redirect\(\{\s*to: "\/rexonance-saga-s-quasar",\s*hash: location\.hash \|\| undefined,\s*replace: true,\s*statusCode: 308,/);
  // Like the server's 308, the in-app redirect keeps the query string.
  assert.match(stub, /statusCode: 308,\s*search: location\.search,/);
  assert.doesNotMatch(stub, /component:/);
  // The Rexonance page's own checks match its address exactly, not this one.
  for (const file of ["src/lib/rexonance-suit-warmup.ts", "src/components/rexonance-saga/rexonance-suit-extras.ts"])
    assert.doesNotMatch(read(file), /startsWith\("\/rexonance-saga"\)/, file);
  for (const file of ["src/styles-command-chrome.css", "src/styles-stage-shell.css"])
    assert.doesNotMatch(read(file), /a\[href\^="\/rexonance-saga"\]/, file);
});
