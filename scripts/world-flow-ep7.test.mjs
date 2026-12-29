import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { WORLD_EPISODE_NOTES } from "../src/components/world/world-annex-data.ts";
import { episodeRouteMeta, LATEST_PUBLISHED_EPISODE } from "../src/lib/episode-route-meta.ts";
import { privateTestSource } from "./helpers/private-test-source.mjs";

const ep7 = WORLD_EPISODE_NOTES.find(({ no }) => no === "07");

test("EP7 opens after the three replies and follows the division of roles through the laboratory", () => {
  // 2026-12-15 export L21226–21845. The title intervenes before James responds.
  assert.equal(ep7.title, "RAGNAROK");
  assert.equal(ep7.titleLang, "en");
  assert.equal(ep7.stage, "赤い血の海・死者の研究室・南極の地下要塞・光の間・潮見坂");
  assert.equal(ep7.lines.length, 0);
  const [james, mamoru, world, roles, rest, lab] = ep7.synopsis;
  assert.match(james, /赤い血の海.*ジェームズ.*ゼッツドライバー.*真守/);
  assert.match(mamoru, /過程.*滅界.*インバース.*帰る手掛かり/);
  assert.match(world, /イサク.*身代わり.*太陽も月もまだ空に戻っていなかった/);
  assert.match(roles, /悠真とシエル.*“犬”.*六詠.*真守.*ジェームズ.*慶弥、千桐、華火/);
  assert.match(rest, /スカーズ.*乗り込もう.*マキャベル.*ひと息/);
  assert.match(lab, /死者の研究室.*クリスタルコア.*フェイブルとハイク.*ヴィンクルム.*再調律に取りかかる/);
});

test("the initial December 15 account reached Lucien's conditional agreement in Antarctica", () => {
  // L21849–21991. The revolt was already put down before the change of title.
  const [battery, decision] = ep7.synopsis.slice(6, 8);
  assert.match(battery, /同じ頃.*南極.*ソネット.*イデア.*グラウとヴェルム.*結晶バッテリー/);
  assert.match(decision, /第五の犬.*リュシアン.*サイファー.*レクソナンス.*境界を裂いたら.*ソネットを討つ.*計画に乗った/);
  assert.doesNotMatch(ep7.synopsis.slice(0, 8).join(""), /再調律が完了|本拠地に乗り込んだ|ソネットを討った|レクソナンスを解体した/);
  assert.deepEqual(episodeRouteMeta("07"), {
    no: ep7.no,
    title: ep7.title,
    src: "/episode-07-ragnarok.webp",
  });
  assert.equal(LATEST_PUBLISHED_EPISODE.href, "/world/ep/07");
  assert.equal(episodeRouteMeta("08"), undefined);
});

const sourceDec15 = privateTestSource("WORLD_TIMELINE_20261215_SOURCE");
test("EP7 evidence in the December 15 export spans the new title through the Antarctic decision", { skip: sourceDec15.skip }, () => {
  const lines = readFileSync(sourceDec15.path, "utf8").split(/\r?\n/);
  for (const [line, pattern] of [
    [21225, /三人の意思/],
    [21226, /𝐸𝑃𝟕「𝓡𝓐𝓖𝓝𝓐𝓡𝓞𝓚」/],
    [21248, /ゼッツドライバー.*歪み/],
    [21326, /誰一人欠けさせない/],
    [21398, /滅界.*インバース/],
    [21420, /イサク.*身代わりの箱庭/],
    [21444, /太陽.*月.*完全に戻ったわけじゃなく/],
    [21459, /俺は“犬”を、みんなは六詠/],
    [21513, /ちゃんと頼れ/],
    [21551, /地球.*イギリス支部/],
    [21588, /ダンテ.*スカーズ/],
    [21611, /少し休もうか/],
    [21790, /クリスタルコア.*ヴィンクルム/],
    [21841, /フェイブル.*ヴィンクルム.*時間/],
    [21849, /同時刻。南極大陸.*SCARS本拠地/],
    [21968, /鏡像機.*サイファー.*レクソナンス/],
    [21971, /グラウとヴェルム.*結晶バッテリー.*リュシアン/],
    [21987, /計画に乗ってやる.*境界を裂いた/],
    [21991, /南極要塞/],
  ]) {
    assert.ok(pattern.test(lines[line - 1] ?? ""), "EP7 source mismatch at L" + line);
  }
});

test("EP7 follows the revised Shiomizaka arc as far as Lucien's outstretched hand", () => {
  const scenes = ep7.synopsis.slice(8);
  assert.equal(scenes.length, 14);
  assert.match(scenes[0], /フェイブル.*量産仕様.*専用の機構は複製せず.*ヴィンクルム.*調整を進める/);
  assert.match(scenes[1], /光の間.*レジャスとオパス.*レックスを無力化.*リームー.*意識を失った/);
  assert.match(scenes[2], /潮見坂.*水面.*マキャベル.*扉.*薔薇の蔓.*悠真とシエル.*昼/);
  assert.match(scenes[3], /リュシアン・ヴァレール.*影が一つ.*月城悠真.*ユーフォニアム.*手錠/);
  assert.match(scenes[4], /ローア.*庇った.*右手の錠.*手水鉢.*左手の錠/);
  assert.match(scenes[5], /第三の“犬”アガサ.*シエル.*三人.*襟.*爪.*動くな.*小旗/);
  assert.match(scenes[6], /少年.*リュシアン.*原圧.*シエル.*レクソナンスサーガ.*梢/);
  assert.match(scenes[7], /駅の真上.*レール.*上下の傷.*アクシスレイカー・マークⅦ/);
  assert.match(scenes[8], /四人.*シャッター.*空腹.*シエル.*アガサ.*界外へ沈んだ/);
  assert.match(scenes[9], /カモメ.*妹ニナ.*母エレーヌ.*黄色い舟.*釘.*ニナの声は聞こえなかった/);
  assert.match(scenes[10], /上着のボタン.*少年.*慶弥.*助けに来てほしかった/);
  assert.match(scenes[11], /シエルは許さない.*月城悠真.*被害者.*よかったね、悠真/);
  assert.match(scenes[12], /天守閣の梁.*初めからローアを狙った.*危険を知らせてほしかった/);
  assert.match(scenes[13], /ソネット.*背中を任せて.*隣の椅子.*名乗り.*右手.*ためら.*責任.*協力を申し出た/);
  assert.doesNotMatch(scenes.join(""), /アガサを討伐|太陽が戻った|レックスが死亡|再調律が完了|ソネットを討った/);
  assert.doesNotMatch(scenes.slice(2).join(""), /デウスシフト・レクソナンスパーク|八ミリ|上映会|ヤンとロザ|握手|赤い海へ戻った|ニナの声を取り戻/);
});

const sourceDec22 = privateTestSource("WORLD_TIMELINE_20261222_SOURCE");
test("EP7 December 22 story anchors match the supplied export", { skip: sourceDec22.skip }, () => {
  const lines = readFileSync(sourceDec22.path, "utf8").split(/\r?\n/);
  if (lines.at(-1) === "") lines.pop();
  assert.equal(lines.length, 29037);
  for (const [line, pattern] of [
    [21987, /計画に乗ってやる.*境界を裂いた/],
    [22021, /エクスサーガドライバー.*量産仕様/],
    [22180, /レジャスに、オパス/],
    [22356, /巨大な“目”/],
    [22441, /和歌山県紀南.*潮見坂/],
    [22728, /手錠だった/],
    [23068, /第三の“犬”/],
    [23402, /仮面ライダーレクソナンスサーガ/],
    [24012, /デウスシフト・レクソナンスパーク/],
    [24043, /界外への細い隙間/],
    [24823, /シエル。俺は、お前の口から聞きたい/],
    [24914, /お前の町も、そこにいたお前の家族も、俺が喰った/],
    [27277, /出口がここの窓に引っ掛かってる/],
    [27301, /ロザも助けに行く/],
    [27468, /ヴィンクルム.*調整し終えるには、もう暫く/],
    [28413, /映写台.*一齣/],
    [28606, /グラウとヴェルムの結晶/],
    [28919, /青いとこは遠くから.*緑で印/],
    [28921, /北米の幹線道路/],
    [28941, /色の付いてないとこは、まだ開けないで/],
    [29001, /リュシアン・ヴァレール/],
    [29024, /今度、昼を見に行かないか/],
  ]) {
    assert.match(lines[line - 1] ?? "", pattern, "EP7 line " + line);
  }
});

const sourceDec25 = privateTestSource("WORLD_TIMELINE_20261225_SOURCE");
test("the revised EP7 keeps the opening, then follows the December 25 account through the apology", { skip: sourceDec25.skip }, () => {
  const lines = readFileSync(sourceDec25.path, "utf8").trimEnd().split(/\r?\n/);
  assert.equal(lines.length, 23797);
  for (const [line, pattern] of [
    [21226, /𝐸𝑃𝟕「𝓡𝓐𝓖𝓝𝓐𝓡𝓞𝓚」/], [21987, /計画に乗ってやる/],
    [22021, /エクスサーガドライバー.*量産仕様/], [22356, /巨大な“目”/],
    [22408, /手を出す.*掴んでほしい/], [22425, /薔薇の蔓.*赤い海/], [22427, /和歌山県紀南.*潮見坂/],
    [22503, /昼/], [22517, /悠真って/], [22532, /一つしかない/], [22585, /ユーフォニアム/],
    [22639, /手錠/], [22725, /庇う/], [22795, /右の輪が外れた/], [22811, /両手が自由/],
    [22828, /第三の“犬”アガサ/], [22937, /襟を歯で/], [22951, /月城、動くな/],
    [23029, /アガサの【原圧】/], [23108, /レクソナンスサーガ/], [23245, /上と下の傷/],
    [23255, /アクシスレイカー・マークⅦ/], [23326, /アガサは界外へ/], [23356, /『カモメ』/],
    [23386, /ニナ/], [23439, /母のエレーヌ/], [23473, /黄色い舟/], [23483, /釘.*あの子の声/],
    [23540, /ボタン/], [23656, /貴方に来てほしかった/], [23660, /シエルは許さない.*被害者/],
    [23673, /よかったね、悠真/], [23717, /初めからローア/], [23729, /死んだわけじゃない/],
    [23763, /俺の後ろ/], [23786, /リュシアン・ヴァレール/], [23794, /躊躇/], [23796, /俺の責任.*手を貸させてもらう/],
  ]) assert.match(lines[line - 1], pattern, "EP7 line " + line);
});
