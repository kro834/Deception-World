import assert from "node:assert/strict";
import test from "node:test";
import { WORLD_EPISODE_NOTES } from "../src/components/world/world-annex-data.ts";

// The owner's flow document of 2026-12-01 (project files:
// deception-world/flow-ep5-ep12-full.md) carries EP5 past the log and supplies EP6.
const ep5 = WORLD_EPISODE_NOTES.find(({ no }) => no === "05");
const ep6 = WORLD_EPISODE_NOTES.find(({ no }) => no === "06");

test("EP5 ends with the UK defence, Fable's loss and the first Rexonance Saga", () => {
  const tail = ep5.synopsis.slice(18).join("");
  assert.match(tail, /カスタメアカプセムを開発班から受け取り/);
  assert.match(tail, /リュシアン.*『TRACE』.*防衛戦に加わった/);
  assert.match(tail, /オーバーゼッツ カスタメア/);
  assert.match(tail, /フェイブル.*生身のまま明晰夢操作/);
  assert.match(tail, /魂ごと消えるため、どこへも戻れない/);
  assert.match(tail, /明晰夢操作を覚え/);
  assert.match(ep5.synopsis.at(-1), /仮面ライダーレクソナンスサーガへ初めて変身した。$/);
  // Lucien lives through EP5.
  assert.doesNotMatch(tail, /リュシアン[^。]*(死|命を落と)/);
});

test("EP6 runs from the first fight to the unopened file and keeps later twists out", () => {
  assert.equal(ep6.title, "REXONANCE");
  assert.equal(ep6.lines.length, 0);
  const story = ep6.synopsis.join("");
  assert.match(ep6.synopsis[0], /レクソナンスサーガが空腹のヴァルグと向き合う/);
  assert.match(story, /英国支部から退いた/);
  assert.match(story, /インバースを崩壊させる/);
  assert.match(story, /一人アラスカの雪原/);
  assert.match(story, /デウスシフト・レクソナンスパーク/);
  assert.match(story, /深紅冠と内部のガヴごと消えていく/);
  assert.match(ep6.synopsis.at(-1), /【寝てから開けろ】/);
  // Set-ups for EP7 onward stay hidden until the owner decides to show them.
  assert.doesNotMatch(
    story,
    /本物のベル|受け口|虚数空間|テラ|ラグナロク|RAGNAROK|マックス|ウルトラ|アルケオン/,
  );
});
