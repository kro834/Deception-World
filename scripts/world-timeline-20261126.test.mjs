import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { WORLD_EPISODE_NOTES } from "../src/components/world/world-annex-data.ts";
import { privateTestSource } from "./helpers/private-test-source.mjs";

const ep4 = WORLD_EPISODE_NOTES.find(({ no }) => no === "04");
const ep5 = WORLD_EPISODE_NOTES.find(({ no }) => no === "05");

test("EP4 closes the two fights and leaves the red phenomenon unexplained", () => {
  const [moat, castle, succession, polaris, aftermath] = ep4.synopsis.slice(11);
  assert.match(moat, /エクスプロムスマッシュでフリートを退ける.*折れた天智/);
  assert.match(castle, /管理権限を盗む.*慶弥が神・武王発勁/);
  assert.match(succession, /ダンテ.*ディセプションガヴを奪って.*シュザは消滅/);
  assert.match(polaris, /レディック 犭フォーム.*千桐が二人の間に飛び込み、ダンテを倒した/);
  assert.match(aftermath, /大輪拳・徒桜.*赤い波動はダンテの亡骸を包み、どこへ向かったかも分からぬ/);
  assert.doesNotMatch(ep4.synopsis.slice(11).join(""), /リームーが死|フリートが死|城から退く|赤い海へ戻る/);
});

test("EP5 opens with the evacuation and greeting in the dream", () => {
  const [castle, flashback, rescue, end] = ep5.synopsis;
  assert.match(castle, /変身を解かれた千桐.*城から退く/);
  assert.match(flashback, /^その少し前.*未知のカプセムは消滅.*意識を失った/);
  assert.match(rescue, /ジェームズ.*シエルに出口の扉を求めた.*赤い海へ戻る/);
  assert.match(end, /古いソファー.*マキャベルゴアナイトメア.*悠真を迎えた/);
  assert.deepEqual(ep5.lines.at(-1), {
    text: "お帰りなさい、悠真♡",
    by: "マキャベルゴアナイトメア",
  });
  assert.doesNotMatch(ep5.synopsis.slice(0, 4).join(""), /全快|ジェームズが目覚め|赤い波動の正体が/);
});

test("EP5 follows the rescue signal and ends as Varg approaches the UK branch", () => {
  const [scars, signal, alaska, fight, failedRetreat, rescue, loss, uk] =
    ep5.synopsis.slice(4);
  assert.match(scars, /ダンテの姿をした男.*SCARS.*リュシアン.*暫定“犬”/);
  assert.match(signal, /レスターがエニグマで送った救援要請を解読.*三人.*ロシア支部/);
  assert.match(alaska, /崩壊したロシア支部.*アラスカの森.*第二の“犬”ヴァルグ.*水鏡/);
  assert.match(fight, /オーバーゼッツ エクスプロム.*レディック 犭フォーム.*ラストヴィンクルムサーガ.*シエル/);
  assert.match(failedRetreat, /アルゲノム.*反響.*三重の『原圧』.*扉は砕け/);
  assert.match(rescue, /『第五の犬』.*ローア・ソリッド.*フェイブル.*デュアルエクスコア/);
  assert.match(loss, /赤い海.*管理権限と生命の核.*ローア.*消滅/);
  assert.match(uk, /CODE英国支部.*カスタメアカプセム.*99パーセント.*ヴァルグが英国支部へ迫った。$/);
  // The December 1 continuation follows this record; see world-timeline-20261201.
  assert.equal(ep5.synopsis[11], uk);
});

// The owner-supplied LINE export is only needed for this optional evidence check.
const source = privateTestSource("WORLD_TIMELINE_20261126_SOURCE");
test("the latest story boundary and quotations match the supplied export", { skip: source.skip }, () => {
  const lines = readFileSync(source.path, "utf8").split(/\r?\n/);
  assert.match(lines[13467 - 1], /トークルーム名を「𝐸𝑃𝟓「来訪」」に変更しました/);
  for (const [index, line] of [13485, 13618].entries()) {
    assert.equal(lines[line - 1].trim().replace(/^「|」$/g, ""), ep5.lines[index].text);
  }
  assert.match(lines[13660 - 1], /お帰りなさい、シエル/);
  assert.equal(lines.filter((line) => line.trim()).at(-1), '"');
  assert.ok(lines.slice(13660).some((line) => line.includes("その声が、波紋のように優しく響き渡った")));
});

const extendedSource = privateTestSource("WORLD_TIMELINE_20261129_SOURCE");
test("the EP5 continuation matches the supplied export through its latest line", { skip: extendedSource.skip }, () => {
  const lines = readFileSync(extendedSource.path, "utf8").split(/\r?\n/);
  const evidence = [
    [13661, /お帰りなさい、悠真♡/],
    [13743, /暫定“犬”が出現した/],
    [13804, /救援要請/],
    [13870, /第二の“犬”───ヴァルグ/],
    [14376, /^2026\/11\/29/],
    [14570, /第五の犬.*月城悠真/],
    [14625, /五人.*避難を完了/],
    [14693, /崩壊して虚空へ溶け去った/],
    [14745, /98パーセント、99パーセント/],
    [14746, /ヴァルグ.*降り立とうとしていた/],
  ];
  for (const [line, pattern] of evidence) {
    assert.match(lines[line - 1], pattern);
  }
  assert.ok(lines.slice(14746).every((line) => !line.trim() || line.trim() === '"'));
});
