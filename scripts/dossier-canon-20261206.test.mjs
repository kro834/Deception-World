import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { YOAKE_MAMORI_SECTIONS } from "../src/components/world/yoake-mamori-data.ts";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

const riderPage = read("src/components/world/rider-page.tsx");
const managerStub = read("src/components/world/manager-stub.tsx");
const yoakePage = read("src/components/world/yoake-mamori-page.tsx");
const searchData = read("src/components/search/search-data.ts");

const riderBlock = (id, nextId) =>
  riderPage.slice(
    riderPage.indexOf(`id: "${id}"`),
    nextId ? riderPage.indexOf(`id: "${nextId}"`) : riderPage.indexOf("export function RiderPage"),
  );

test("1. Saga reflects Fifth Dog Ciel, Dead's Laboratory reconciliation, green-flame stabilization, and Ex-Saga co-construction", () => {
  const saga = riderBlock("saga", "realm");
  for (const phrase of [
    "第五の犬・シエル",
    "死者の研究室",
    "緑の炎",
    "レジェンズエッジ",
    "エクスサーガドライバー",
    "ステラコア",
    "ヴィンクルム",
    "レクソナンスコア",
    "SA-GA OS 5.5",
    "マキャベルゴアナイトメア",
  ]) {
    assert.ok(saga.includes(phrase), `Saga dossier must include ${phrase}`);
  }
  assert.doesNotMatch(saga, /マキャベル ゴアナイトメア/);
  assert.doesNotMatch(saga, /自決を図った|融合を解いた/);
  assert.doesNotMatch(saga, /生身の身体能力は低く、変身前の交戦を徹底して避ける。/);
});

test("2. Realm reflects the false Bell revelation, Legends Edge hilt inheritance, and Reastra Core return", () => {
  const realm = riderBlock("realm", "lore");
  for (const phrase of ["偽りのベル", "レジェンズエッジの柄", "魂の受け皿", "レアストラコア"]) {
    assert.ok(realm.includes(phrase), `Realm dossier must include ${phrase}`);
  }
  assert.doesNotMatch(realm, /ステラコア/);
});

test("3. Lore reflects Lore Solid's sacrifice in Alaska and passing in the Red Sea", () => {
  const lore = riderBlock("lore", "vandal");
  for (const phrase of ["ローア・ソリッド", "白いシルクハット", "赤い海", "散華"]) {
    assert.ok(lore.includes(phrase), `Lore dossier must include ${phrase}`);
  }
  assert.doesNotMatch(lore, /現在は諸事情によって弱体化し/);
});

test("4. Leddic keeps 在原華火 spelling and reflects parent-child watch link, 刂フォーム, and 犭フォーム in UK defense", () => {
  const leddic = riderBlock("leddic", "argenome");
  for (const phrase of [
    "在原華火",
    "無神千桐",
    "親機",
    "子機",
    "刂フォーム",
    "刂カッター",
    "犭フォーム",
    "灬フォーム",
    "万物殺し",
    "マスターピース",
    "亡界・滅界",
  ]) {
    assert.ok(leddic.includes(phrase), `Leddic dossier must include ${phrase}`);
  }
  assert.doesNotMatch(leddic, /在原華花/);
});

test("5. Argenome reflects Shuza authority theft, Stonehenge Stage Select, and upgraded Persona 5 & Gemdeus Gashats", () => {
  const argenome = riderBlock("argenome", "over-zeztz");
  for (const phrase of [
    "世界を奪う義賊",
    "ステージセレクト",
    "ストーンヘンジ",
    "ペルソナ5",
    "ゲムデウスクロニクル",
    "コレクトゲーマー",
  ]) {
    assert.ok(argenome.includes(phrase), `Argenome dossier must include ${phrase}`);
  }
});

test("6. Over Zeztz reflects Tenchi destruction and UK defense in Physicam Impact/Transform with Explom sealed and Customare left in the bunker", () => {
  const zeztz = riderBlock("over-zeztz", "cipher");
  for (const phrase of [
    "ヴィクトリア",
    "エマ",
    "エクスプロム",
    "《天智》を粉砕",
    "万津莫",
    "カスタメアカプセム",
    "フィジカムインパクト",
    "フィジカムトランスフォーム",
    "フィジカムウイング",
    "レムウイング",
  ]) {
    assert.ok(zeztz.includes(phrase), `Over Zeztz dossier must include ${phrase}`);
  }
  assert.doesNotMatch(zeztz, /許さぬまま追い詰めた|切り札である『カスタム』を温存/);
});

test("7. Cipher reflects Lucien's SCARS observation and absence from the CODE UK branch defense", () => {
  const cipher = riderBlock("cipher", null);
  assert.ok(cipher.includes("CODE英国支部防衛戦には姿を見せず"));
  assert.ok(cipher.includes("暫定“犬”"));
  assert.doesNotMatch(cipher, /お堀での三つ巴/);
  assert.doesNotMatch(cipher, /英国支部ではヴァルグこそ世界を呑む脅威だと見極めて防衛戦に加わり/);
});

test("8. Manager & Yoake Mamori dossiers and cross-links align with 2026-12-06 canon", () => {
  assert.ok(managerStub.includes("ディセプションガヴ』ごと力を奪われ命を落とした"));
  assert.ok(managerStub.includes("オーバーゼッツ エクスプロムの一撃を受け粉砕された"));
  assert.match(YOAKE_MAMORI_SECTIONS[5].body.join("\n"), /東風谷慶弥.*原圧/);
  assert.match(yoakePage, /to:\s*"\/dream-chapter"[\s\S]*?hash:\s*"dream-character-keiya"/);
  assert.doesNotMatch(searchData, /英国支部ではヴァルグこそ世界を呑む脅威だと見極めて防衛戦に加わり/);
});
