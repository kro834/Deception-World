import assert from "node:assert/strict";
import test from "node:test";
import { WORLD_EPISODE_NOTES } from "../src/components/world/world-annex-data.ts";
import {
  DREAM_CASE_NOTES,
  DREAM_CAST_ROSTER,
  DREAM_CASES,
} from "../src/components/dream-chapter/dream-chapter-data.ts";

// Selected against the owner's 2026-10-06 story attachments. Keep exact
// dialogue and attribution separate from the site's rewritten summaries.
// Only the selected lines are retained here, not the private LINE exports.
test("World episode lines follow reunion, intervention and resistance in source order", () => {
  assert.deepEqual(
    WORLD_EPISODE_NOTES.map(({ lines }) => lines),
    [
      [
        { text: "世界を変える", by: "月城悠真" },
        { text: "掴め、悠真", by: "ベル・アレイン" },
        { text: "我々『六詠』が介入し、秩序を保ちます", by: "レックス・ロワ" },
      ],
      [
        { text: "お帰りなさい、ベル", by: "ルナ・アレイン" },
        { text: "貴方達、運命を捻じ曲げる気ですか", by: "リームー" },
        { text: "這ってでも取れ！", by: "テラ・アレイン" },
      ],
      [
        { text: "レックスはんには悪いけど、あの子らはうちが貰うわ", by: "シュザ" },
        { text: "ならば、次は俺が相手をする", by: "月城悠真" },
        {
          text: "───もっとも、あんたらは私を愛し.......何を“好き”やと思うかさえも、うちが決めさせてもらうけど",
          by: "シュザ",
        },
        { text: "頼む。お前の力が必要なんだ", by: "月城悠真" },
        { text: "生きていて良かった", by: "月城悠真" },
      ],
      // 2026-10-27 export: EP4 opens at line 10486 (lines 10492, 10507, 10513).
      [
        { text: "ん…君たちは別の世界の人間？", by: "ハイク" },
        { text: "足並み揃えて同時に攻めれば行けるかも知れない", by: "月城悠真" },
        {
          text: "ネクストピースは地球の核付近に存在していたが、乱獲のせいで枯渇した哀れな金属だ",
          by: "ローア",
        },
      ],
      // EP5 opens in the November 26 record. Its greeting is revised on November 29.
      [
        { text: "……おい、全員。余韻に浸ってる暇はねぇぞ", by: "紅城真守" },
        { text: "シエル！早く、あの『扉』を出してくれ！ 一刻も早く、ここから抜けるぞッ！！", by: "紅城真守" },
        { text: "お帰りなさい、悠真♡", by: "マキャベルゴアナイトメア" },
      ],
      // EP6 comes from the owner's flow document, which has no dialogue.
      [],
      // EP7 and EP8-1 have synopses only.
      [],
      [],
    ],
  );
});

test("World records preserve the supplied chapter lengths and EP3's unresolved ending", () => {
  for (const episode of WORLD_EPISODE_NOTES) {
    // December 1 continues EP5 to the alarm from the UK branch; the owner's
    // flow document then carries EP5 to its end and supplies EP6.
    const expected = { "03": 9, "04": 16, "05": 27, "06": 14, "07": 40, "08-1": 11 }[episode.no] ?? 3;
    assert.equal(episode.synopsis.length, expected, episode.no);
    assert.ok(
      episode.synopsis.every((text) => text.length >= 80),
      episode.no,
    );
  }
  const legends = WORLD_EPISODE_NOTES[1].synopsis.join("");
  assert.match(legends, /テラ.*命を落とす/);
  assert.match(legends, /不適正.*変身不可/);
  const latest = WORLD_EPISODE_NOTES[2].synopsis.join("");
  for (const fact of ["4.2秒", "マキャベルゴアナイトメア", "フェイブル", "シュザがまだ"]) {
    assert.ok(latest.includes(fact), fact);
  }
  assert.doesNotMatch(latest, /シュザを倒した|シュザを討ち取|すべての戦いが終わ/);
});

test("Dream's closing scene quotes Ciel preparing to bring Kaisaku home, not a completed rescue", () => {
  const finalNote = DREAM_CASE_NOTES.find(({ no }) => no === "5");
  assert.equal(finalNote.line, "ああ、怪作を迎えに行こう、準備は出来ている");
  assert.equal(finalNote.by, "シエル");
  const bell = DREAM_CAST_ROSTER.find(({ id }) => id === "bell");
  assert.match(bell.profile.join(""), /幻/);
  assert.doesNotMatch(bell.profile.join(""), /本人が復活|本人の復活/);
  const dawn = DREAM_CASES.find(({ no }) => no === "3").paragraphs.join("");
  assert.match(dawn, /味方まで巻き込み/);
  assert.match(dawn, /自分が壊した境内と仲間の身体を修復/);
  assert.match(dawn, /失われた命を引き戻す/);
  assert.match(dawn, /反動/);
});
