import assert from "node:assert/strict";
import test from "node:test";
import { WORLD_EPISODE_NOTES } from "../src/components/world/world-annex-data.ts";

// Synchronized with the 2026-12-06 canon: EP5 Stonehenge 5-rider defence,
// Masterpiece satiety (亡界 / 滅界), Dead's Laboratory reconciliation & Ex-Saga
// Driver boot, and EP6 connection from sated Varg to the Alaska duel.
const ep5 = WORLD_EPISODE_NOTES.find(({ no }) => no === "05");
const ep6 = WORLD_EPISODE_NOTES.find(({ no }) => no === "06");

test("EP5 ends with Stonehenge 5-rider defence, Masterpiece satiety, Dead's Laboratory reconciliation and Ex-Saga Driver boot", () => {
  assert.ok(ep5, "EP5 exists");
  const tail = ep5.synopsis.slice(18).join("\n");
  const ep5Full = [ep5.stage, ...ep5.synopsis].join("\n");
  assert.ok(tail.length > 0, "EP5 includes post-December-1-log canon paragraphs");

  // Stonehenge 5-rider defence & Lucien's absence.
  assert.match(ep5Full, /ストーンヘンジ/);
  assert.match(tail, /フィジカムトランスフォーム/);
  assert.match(tail, /アルゲノム|真守/);
  assert.match(tail, /ステージセレクト/);
  assert.match(tail, /犭フォーム|犭（けものへん）フォーム/);
  assert.match(tail, /刂フォーム|刂（りっとう）フォーム/);
  assert.match(tail, /完全神化/);
  assert.match(tail, /反管理権限/);

  // Varg's Masterpiece predation, satiety, and manifestation of 亡界 & 滅界.
  assert.match(tail, /マスターピース/);
  assert.match(tail, /満腹/);
  assert.match(tail, /亡界/);
  assert.match(tail, /滅界/);

  // Dead's Laboratory reconciliation, green flame "再定義", and Ex-Saga Driver boot.
  assert.match(ep5Full, /死者の研究室/);
  assert.match(tail, /悠真[\s\S]*シエル|シエル[\s\S]*悠真/);
  assert.match(tail, /和解|共に生き|ともに生き|引き受け|重な/);
  assert.match(tail, /緑の炎/);
  assert.match(tail, /再定義/);
  assert.match(tail, /エクスサーガドライバー/);

  // Discarded 2026-12-01 flow draft elements stay out of EP5.
  assert.doesNotMatch(
    tail,
    /オーバーゼッツ\s*カスタメア|カスタメアカプセムを開発班から受け取り|リュシアン.*(?:防衛戦に加わ|サイファーでヴァルグ|まとめて仕留め|『TRACE』)|ヴァルグただ一人を.*深層心理へ引きずり込|魂ごと消えるため、どこへも戻れない|明晰夢操作を覚え/,
  );
});

test("EP6 follows the Stonehenge rescue, interrupted digestion and return to the red sea", () => {
  assert.ok(ep6, "EP6 exists");
  assert.equal(ep6.title, "REXONANCE");
  assert.equal(ep6.lines.length, 0);

  const story = ep6.synopsis.join("\n");
  assert.match(
    story,
    /満腹(?:の|へ至った|に達した|となった|状態の|である)?ヴァルグ|マスターピース[\s\S]{0,60}満腹[\s\S]{0,60}ヴァルグ|満腹[\s\S]{0,40}ヴァルグ/,
  );
  assert.match(story, /亡界/);
  assert.match(story, /滅界/);
  assert.match(story, /反管理権限/);
  assert.equal(ep6.stage, "ストーンヘンジ・赤い血の海");
  assert.equal(ep6.synopsis.length, 14);
  assert.match(story, /五条の『滅界』.*左足首.*右足[\s\S]*回復[\s\S]*白い壁.*次元隔壁/);
  assert.match(story, /デウスシフト・レクソナンスパーク/);
  assert.match(story, /供給大動脈を断ち[\s\S]*消化だった.*太陽の熱の一部.*凍結が止まった/);
  assert.match(story, /界外へ退いた[\s\S]*慶弥はもう、両足[\s\S]*赤い血の海.*シルクハット/);

  // L19841–19853 and L21218–21225 in the December 12 export replace the earlier outline.
  assert.match(ep6.synopsis.at(-1), /華火.*管理人.*慶弥.*六詠.*千桐.*警察官.*三人/);
  assert.doesNotMatch(story, /インバース.*崩壊|アラスカの雪原|深紅冠と内部のガヴ|寝てから開けろ/);
  assert.doesNotMatch(story, /テラたち.*虚数空間|ヴァルグの消失/);

  // Contradictory hungry-Varg, lucid-dream, Fable-pre-death remnants and EP7+ spoilers stay out.
  assert.doesNotMatch(
    story,
    /空腹のヴァルグ|腹を空かせたヴァルグ|空腹のまま|腹を満たすため|ヴァルグの腹は完全に満たされた|覚えたばかりの明晰夢|夢世界でフェイブルから感じ取った|フェイブルが生前に/,
  );
  assert.doesNotMatch(story, /ラグナロク|RAGNAROK|マックス|ウルトラ|アルケオン/);
});
