import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { WORLD_EPISODE_NOTES } from "../src/components/world/world-annex-data.ts";
import { episodeRouteMeta, LATEST_PUBLISHED_EPISODE } from "../src/lib/episode-route-meta.ts";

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

const sourcePath = process.env.WORLD_TIMELINE_20261215_SOURCE;
test("EP7 evidence in the December 15 export spans the new title through the Antarctic decision", { skip: !sourcePath }, () => {
  const lines = readFileSync(sourcePath, "utf8").split(/\r?\n/);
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

test("EP7 appends the Shiomizaka arc and keeps the last record at the Red Sea", () => {
  const scenes = ep7.synopsis.slice(8);
  assert.equal(scenes.length, 14);
  assert.match(scenes[0], /フェイブル.*量産仕様.*専用の機構は複製せず.*ヴィンクルム.*調整を進める/);
  assert.match(scenes[1], /光の間.*レジャスとオパス.*レックスを無力化.*リームー.*意識を失った/);
  assert.match(scenes[2], /マキャベル.*和歌山県紀南.*潮見坂.*悠真の声.*赤い海の扉/);
  assert.match(scenes[3], /リュシアン・ヴァレール.*悠真に手錠/);
  assert.match(scenes[4], /第三の“犬”アガサ.*悠真とリュシアン.*店先へ降ろす.*レクソナンスサーガへ変身/);
  assert.match(scenes[5], /遡及終焉.*デウスシフト・レクソナンスパーク.*アガサは、沖から界外へ退く/);
  assert.match(scenes[7], /シエルがリュシアンに答える.*故郷と家族を喰ったのは自分だと認める/);
  assert.match(scenes[9], /調整中の『クリスタルコア』.*ヤンをリュシアンが受け取り.*ロザにも手を伸ばす/);
  assert.match(scenes[10], /上映会.*八ミリの映像.*フィルムの一齣/);
  assert.match(scenes[11], /結晶から拾った二つの音.*誰のものかは断定しない/);
  assert.match(scenes[12], /北米の幹線道路.*戻れた道を緑.*見ただけの道を青.*紀南の経路は、まだ開けない/);
  assert.match(scenes.at(-1), /赤い海.*ソネットを呼ぶのはここを出てから.*名を告げて握手.*今度、昼を見に行かないか/);
  assert.doesNotMatch(scenes.join(""), /アガサを討伐|太陽が戻った|レックスが死亡|再調律が完了|ソネットを討った/);
});

const sourceDec22 = process.env.WORLD_TIMELINE_20261222_SOURCE;
test("EP7 December 22 story anchors match the supplied export", { skip: !sourceDec22 }, () => {
  const lines = readFileSync(sourceDec22, "utf8").split(/\r?\n/);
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
