import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import sharp from "sharp";
import { TELOBOROS_SAGA_ENTER_ASSETS } from "../src/lib/asset-loader.ts";
import { getRouteFamily } from "../src/lib/route-family.js";
import { SPECIAL_SITE_PATHS, SPECIAL_SITE_SECTIONS, SPECIAL_SITE_TITLES } from "../src/lib/special-site-sections.ts";
import { isPublicDocumentRequest } from "../server/lib/public-document-cache.ts";
import { placeLabel } from "../src/components/search/search-ui-helpers.ts";

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const menu = read("src/components/world/world-chrome.tsx");
const doors = read("src/components/world/world-special.tsx");

test("テロボロスの章は実際のページ順と同じ目的地を持つ", () => {
  assert.equal(SPECIAL_SITE_PATHS.teloboros, "/teloboros-saga");
  assert.equal(SPECIAL_SITE_TITLES.teloboros, "テロボロスサーガ");
  assert.deepEqual(SPECIAL_SITE_SECTIONS.teloboros.map(([id, label]) => [id, label]), [
    ["top", "トップ"], ["overview", "概要"], ["assembly", "装着"],
    ["performance", "性能比較"], ["finishers", "必殺技"], ["record", "設定資料"],
  ]);
  const page = read("src/components/teloboros-saga/teloboros-saga.tsx");
  const pageOrder = [
    'id="top"', 'id="overview"', "<TeloborosAssembly", "<TeloborosSpecs", "<TeloborosFinishers", "<TeloborosArchive",
  ].map((marker) => page.indexOf(marker));
  assert.ok(pageOrder.every((index, at) => index >= 0 && (at === 0 || index > pageOrder[at - 1])));
  const chapters = {
    assembly: "teloboros-assembly",
    performance: "teloboros-archive",
    finishers: "teloboros-finishers",
    record: "teloboros-archive",
  };
  for (const [id, component] of Object.entries(chapters))
    assert.ok(read(`src/components/teloboros-saga/${component}.tsx`).includes(`id="${id}"`), id);
});

test("Worldとサイドメニューの6件の導線は同じ順序で、ファーフロムを最後に保つ", () => {
  const special = menu.slice(menu.indexOf("<p>SPECIAL</p>"), menu.indexOf("<p>STORIES</p>"));
  const expected = ["エクスプリームサーガ", "レクソナンスサーガ", "イリュージョンクルムサーガ", "メタ・ウニタスサーガ", "テロボロスサーガ", "ファーフロムサーガ"];
  assert.deepEqual([...special.matchAll(/<DisplayName value="([^"]+)"/g)].map((match) => match[1]), expected);
  assert.deepEqual([...doors.matchAll(/name: "([^"]+)"/g)].map((match) => match[1]), expected);
  const link = special.match(/<GuardedLink\s+to="\/teloboros-saga"[\s\S]*?<\/GuardedLink>/)?.[0];
  assert.ok(link);
  assert.match(link, /assets=\{context === "teloboros" \? \[\] : TELOBOROS_SAGA_ENTER_ASSETS\}/);
  assert.match(link, /aria-current=\{context === "teloboros" \? "page" : undefined\}/);
  assert.match(doors, /to: "\/teloboros-saga",[\s\S]*?art: "\/teloboros-saga\/menu.webp",[\s\S]*?size: \[480, 296\],[\s\S]*?assets: TELOBOROS_SAGA_ENTER_ASSETS/);
  assert.match(read("src/styles-stage-shell.css"), /a\[href\^="\/far-from-saga"\] \{\s*grid-column: 1 \/ -1;/);
  assert.match(read("src/styles-world-special.css"), /a\.is-far-from \{\s*grid-row: 1 \/ span 3;/);
});

test("現在の特設とページ内章はテロボロス自身のレジストリと原画を使う", () => {
  assert.match(menu, /teloboros: \{ title: "TELOBOROS SAGA", image: "\/teloboros-saga\/menu\.webp" \}/);
  assert.match(menu, /context === "teloboros" \|\|/);
  assert.match(menu, /context === "teloboros"\s*\? "teloboros"/);
  assert.match(read("src/styles-stage-shell.css"), /a\[href\^="\/teloboros-saga"\] \{\s*--sh-art: url\("\/teloboros-saga\/menu\.webp"\)/);
  assert.equal(placeLabel({ to: "/teloboros-saga" }), "TELOBOROS SAGA");
});

test("最初の装着フレームとマックスだけを入場前に読み込み、メニューは軽い原画を使う", async () => {
  assert.deepEqual(TELOBOROS_SAGA_ENTER_ASSETS, [
    "/teloboros-saga/armor-small.webp", "/teloboros-saga/max-portrait-640.webp",
  ]);
  for (const asset of [...TELOBOROS_SAGA_ENTER_ASSETS, "/teloboros-saga/menu.webp"])
    assert.ok(existsSync(new URL(`../public${asset}`, import.meta.url)), asset);
  const image = await sharp(readFileSync(new URL("../public/teloboros-saga/menu.webp", import.meta.url))).metadata();
  assert.deepEqual([image.width, image.height], [480, 296]);
});

test("特設ファミリー、公開文書キャッシュ、巡回リストに新しい公開ルートが含まれる", () => {
  assert.equal(getRouteFamily("/teloboros-saga"), "special");
  assert.equal(getRouteFamily("/teloboros-saga/"), "special");
  assert.equal(isPublicDocumentRequest({
    url: new URL("https://deception.invalid/teloboros-saga"),
    req: { method: "GET", headers: new Headers({ accept: "text/html" }) },
  }), true);
  for (const file of ["scripts/verify-site-health.mjs", "scripts/font-subsets/crawl.mjs"])
    assert.ok(read(file).includes('"/teloboros-saga"'), file);
});
