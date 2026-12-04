#!/usr/bin/env node
// 言葉の覗き穴: print the name → record table batch 1 marks, for the owner to
// confirm. Everything is read from the site's own data (word-portal-terms.ts,
// the episode records); the notes on what is not linked are this script's.
//   node scripts/word-portal-term-map.mjs [--out=<path>]
import { writeFileSync } from "node:fs";
import { PROSE_CAP, splitPhraseUnits } from "../src/lib/phrase-units.js";
import { WORLD_EPISODE_NOTES } from "../src/components/world/world-annex-data.ts";
import { WORD_PORTAL_TERMS } from "../src/lib/word-portal-terms.ts";
import { wordPortalRecord } from "../src/lib/word-portal-text.ts";

const HEAD = {
  "/riders/": "ライダー資料の人物資料（変身前の写真・名前・# 二つ名・台詞）",
  "/managers/": "六詠資料の人物資料（写真・名前・# 肩書き・台詞）",
  "/characters/": "人物ページの写真と名前（軽い見出し）",
};
const headOf = (term) =>
  term.key === "chigiri"
    ? "レディックの資料の相棒記録（写真・名前・肩書き・タグ）"
    : (Object.entries(HEAD).find(([prefix]) => term.to.startsWith(prefix))?.[1] ?? "");
// Where a go lands, as word-portal-heads.ts sends it: a partner is filed under
// 関連記録, and a 六詠 file opens on its person part (wordPortalRouteHash).
const landing = (term) =>
  term.key === "chigiri"
    ? `${term.to}#identity-records`
    : term.to.startsWith("/managers/")
      ? `${term.to}#dossier-profile`
      : term.to;

const marks = new Map(WORD_PORTAL_TERMS.map((term) => [term.key, []]));
const loose = [];
for (const episode of WORLD_EPISODE_NOTES) {
  wordPortalRecord(episode.synopsis).forEach((parts, index) => {
    parts.marks.forEach(
      (term) => term && marks.get(term.key).push(`EP.${episode.no} ¶${index + 1}`),
    );
  });
  episode.synopsis.forEach((paragraph, index) => {
    const units = splitPhraseUnits(paragraph, PROSE_CAP) ?? [];
    for (const term of WORD_PORTAL_TERMS) {
      if (!paragraph.includes(term.name)) continue;
      const whole = units.some((unit, i) => i % 2 && unit === term.name);
      if (!whole) {
        const holder = units.find((unit, i) => i % 2 && unit.includes(term.name)) ?? "（単位外）";
        loose.push(
          `${term.name}: EP.${episode.no} ¶${index + 1} は「${holder}」の一部（ひとまとまりの語ではない）`,
        );
      }
    }
  });
}

const lines = [
  "# 言葉の覗き穴 — 名前と行き先の対応表（バッチ1）",
  "",
  "生成: `node scripts/word-portal-term-map.mjs`。元データ: 人物一覧（WORLD_CAST_ROSTER）の各人物の `to`（その人物の既存の個別資料）。",
  "対象の本文: /world のエピソードの記録（EP.01〜06 のあらすじ）と /world/ep/01〜06 のあらすじ。各エピソードで最初に出てくる正式名だけに印を付けます。",
  "",
  "## 印を付ける名前",
  "",
  "| 名前 | 行き先 | 出典 | 覗き穴に映るもの | 印の位置 |",
  "|---|---|---|---|---|",
  ...WORD_PORTAL_TERMS.map(
    (term) =>
      `| ${term.name} | ${landing(term)} | WORLD_CAST_ROSTER「${term.key}」.to | ${headOf(term)} | ${marks.get(term.key).join("、") || "（あらすじに正式名なし）"} |`,
  ),
  "",
  `合計 ${[...marks.values()].reduce((sum, list) => sum + list.length, 0)} か所（/world と /world/ep/NN で同じ位置）。`,
  "",
  "## 印を付けないもの",
  "",
  "- ゼウス（EP.03）: 人物一覧に載っていません。文中の「ゼウス」が誰を指すかは持ち主の確認が必要です。",
  "- ダンテ、ヴァルグ: ライブラリの別名には検索語が混ざっていて、同一人物の対応表ではありません。",
  "- シエル: 自分の個別資料がありません（EP.05 の明かし）。",
  "- 略称（悠真、ベル、千桐、華火、真守、ジェームズ、レックス、テラ、ルナ）: 同一人物と定めた既存の表がありません。",
  "- アザト: 個別資料がありません。",
  "- ルナ・アレイン、テラ・アレイン: あらすじに正式名が出てきません。",
  ...loose.map((line) => `- ${line}`),
  "- EP.07（封印中）、夢の章の伏せた記録: 印も覗き穴も出しません（行き先は人物の個別資料だけ）。",
  "",
  "## 持ち主に確認したいこと",
  "",
  "1. 無神千桐はレディックの資料の中にいます。覗き穴には相棒記録の写真が映り、押すと `/riders/leddic#identity-records`（既存の見出し）に着きます。資料の先頭ではありません。",
  "2. 夜明護尊のページは見出し部分を書き出していないため、覗き穴には写真と名前だけが映ります（バッチ2で揃えます）。",
  "3. 本文で決まっていなかった操作: 短く触れただけ（タップ）、マウスのクリック、支援技術からの操作は、そのまま行き先へ移動します。",
  "4. /riders/saga の見出しは変身前の名前「月城 悠真」です。『シエル ／ 月城悠真』の表記は覗き穴に出しません。",
  "",
];

const out = process.argv.find((arg) => arg.startsWith("--out="))?.slice(6);
if (out) writeFileSync(out, lines.join("\n"));
else process.stdout.write(lines.join("\n"));
