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
  assert.equal(ep7.stage, "赤い血の海・死者の研究室・南極の地下要塞");
  assert.equal(ep7.lines.length, 0);
  const [james, mamoru, world, roles, rest, lab] = ep7.synopsis;
  assert.match(james, /赤い血の海.*ジェームズ.*ゼッツドライバー.*真守/);
  assert.match(mamoru, /過程.*滅界.*インバース.*帰る手掛かり/);
  assert.match(world, /イサク.*身代わり.*太陽も月もまだ空に戻っていなかった/);
  assert.match(roles, /悠真とシエル.*“犬”.*六詠.*真守.*ジェームズ.*慶弥、千桐、華火/);
  assert.match(rest, /スカーズ.*乗り込もう.*マキャベル.*ひと息/);
  assert.match(lab, /死者の研究室.*クリスタルコア.*フェイブルとハイク.*ヴィンクルム.*再調律に取りかかる/);
});

test("the latest EP7 scene stops at Lucien's conditional agreement in Antarctica", () => {
  // L21849–21991. The revolt was already put down before the change of title.
  const [battery, decision] = ep7.synopsis.slice(-2);
  assert.match(battery, /同じ頃.*南極.*ソネット.*イデア.*グラウとヴェルム.*結晶バッテリー/);
  assert.match(decision, /第五の犬.*リュシアン.*サイファー.*レクソナンス.*境界を裂いたら.*ソネットを討つ.*計画に乗った/);
  assert.doesNotMatch(ep7.synopsis.join(""), /再調律が完了|本拠地に乗り込んだ|ソネットを討った|レクソナンスを解体した/);
  assert.deepEqual(episodeRouteMeta("07"), {
    no: ep7.no,
    title: ep7.title,
    src: "/civilian-cipher-delivery.webp",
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
