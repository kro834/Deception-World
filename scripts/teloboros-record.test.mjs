import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  OVERVIEW,
  OVERVIEW_HEADING,
  TELOBOROS_NAMES,
  TELOBOROS_RULE,
  TELOBOROS_SPEC_COLUMNS,
  TRANSFORMATION_CALL_LINES,
  TELOBOROS_ARCHIVE_SECTIONS,
  TELOBOROS_SPEC_HEADERS,
  TELOBOROS_SPEC_NOTES,
  TELOBOROS_SPEC_ROWS,
  TRANSFORMATION_CALL,
} from "../src/components/teloboros-saga/teloboros-record.ts";
import { TELOBOROS_OWNER_TEXT } from "../src/components/teloboros-saga/teloboros-record-text.ts";

const archiveComponent = readFileSync(
  new URL("../src/components/teloboros-saga/teloboros-archive.tsx", import.meta.url),
  "utf8",
);
const archiveStyles = readFileSync(
  new URL("../src/styles-teloboros-archive.css", import.meta.url),
  "utf8",
);

test("添付された正本（2026-12-03）を全文保持する", () => {
  assert.equal(
    createHash("sha256").update(TELOBOROS_OWNER_TEXT).digest("hex"),
    "2886d75bcf5ca04b5235b2353840524da8dce359dfb67957ec3039b69ee20a5e",
  );
  assert.match(TELOBOROS_OWNER_TEXT, /『ユナイトエッジ・マークⅡ＆Ⅲ（ソード／ランサーモード）』/);
  assert.match(TELOBOROS_OWNER_TEXT, /100mを0\.00008秒（秒速1,250km）/);
  assert.match(TELOBOROS_OWNER_TEXT, /周囲を守るビットと防護出力は攻撃への集中対象から外されて余波を完全遮断し/);
  assert.match(TELOBOROS_OWNER_TEXT, /毎秒5穣（5×10の28乗）回以上の計算能力/);
});

test("初期5コールは原文順で、表示用の装飾括弧だけを外す", () => {
  assert.deepEqual(TRANSFORMATION_CALL, [
    "Ultra Super QUASAR！",
    "REXONANCE！",
    "SUPER SPEED UP！RIDER！",
    "SA-GA！DEUS！SA-GA！DEUS！BEYOND THE END！",
    "S-QUASAR！",
  ]);
  assert.ok(TRANSFORMATION_CALL.every((call) => call.endsWith("！")));
  assert.deepEqual(TRANSFORMATION_CALL_LINES, TRANSFORMATION_CALL.map((call) => `【${call}】`));
  assert.equal(TELOBOROS_RULE, TELOBOROS_OWNER_TEXT.split("\n")[0]);
  assert.deepEqual(TELOBOROS_NAMES, TELOBOROS_OWNER_TEXT.split("\n").slice(2, 4));
  assert.ok(TELOBOROS_NAMES.every((name) => name.startsWith("《\u3000仮面ライダーレクソナンスサーガ\u3000エスクエーサー")));
});

test("概要は添付原文の3段落を、1行1段落のままexportする", () => {
  const lines = TELOBOROS_OWNER_TEXT.split("\n");
  const start = lines.indexOf("【\u3000概要\u3000】");
  const end = lines.findIndex((line, index) => index > start && line.startsWith("【\u3000"));
  assert.ok(start > 0 && end > start);
  const expected = lines.slice(start + 1, end).filter((line) => line !== "");
  assert.equal(expected.length, 3);
  assert.deepEqual(OVERVIEW, expected);
  assert.equal(OVERVIEW_HEADING, "【\u3000概要\u3000】");
  assert.ok(OVERVIEW[0].startsWith("「第五の“犬”」として完全覚醒した月城悠真が"));
  assert.ok(OVERVIEW[2].endsWith("単一強敵を超高速突破する。"));
});

test("性能表は通常形態とウルトラの共通値・差分を分ける", () => {
  // Owner 2026-12-02 「言い回しを修正」: the column names are the owner's own (＜通常形態＞ ＜ウルトラ＞).
  assert.deepEqual(TELOBOROS_SPEC_HEADERS, ["通常形態", "ウルトラ"]);
  assert.deepEqual(TELOBOROS_SPEC_COLUMNS, ["通常形態", "ウルトラ"]);
  assert.deepEqual(TELOBOROS_SPEC_ROWS, [
    { label: "身長", normal: "244.9cm", ultra: "244.9cm" },
    { label: "体重", normal: "190.8kg", ultra: "190.8kg" },
    { label: "パンチ力", normal: "350.0t", ultra: "420.0t" },
    { label: "キック力", normal: "520.0t", ultra: "680.0t" },
    { label: "ジャンプ力", normal: "8000.0m", ultra: "12000.0m" },
    { label: "走力", normal: "0.00008s／100m", ultra: "0.00003s／100m" },
    { label: "飛行速度", normal: "測定不能", ultra: "測定不能" },
    { label: "EMP", normal: "無制限", ultra: "無制限" },
    { label: "主演算", normal: "50000〜YOPS／∞Core『KHAOS DeuX』", ultra: null },
    { label: "副演算", normal: "9000TOPS／300Core『KOSMOS DeuX』", ultra: null },
    {
      label: "認識・制御",
      normal: "『Paranormal Realizer Ultra』／『Neural Resonancer Ultra』",
      ultra: null,
    },
    { label: "演算加速", normal: "『P18』", ultra: null },
    { label: "戦闘OS", normal: "『SA-GA OS 6.1』", ultra: null },
    { label: "外部ユニット", normal: "『テロボロスビット』", ultra: null },
  ]);
  assert.deepEqual(TELOBOROS_SPEC_NOTES, [
    "※表記値は各状態の標準運用時のもの。",
    "※『ファイナルスピード』突入中の瞬間速度・瞬間出力は、計測系の追従限界を超えるため測定不能。",
  ]);
  assert.match(archiveComponent, /id="performance"/);
  assert.match(archiveComponent, /row\.ultra === null/);
  assert.match(archiveComponent, /colSpan=\{2\}/);
});

test("記録の8章、機構・器官・機動・形態・能力・武装・必殺技を原文順で保持する", () => {
  const ownerLines = TELOBOROS_OWNER_TEXT.split("\n");
  const chapterLines = ownerLines.filter((line) => /^【\u3000.+\u3000】$/.test(line));
  assert.equal(chapterLines.length, 9);
  assert.equal(chapterLines[0], "【\u3000概要\u3000】");
  assert.deepEqual(TELOBOROS_ARCHIVE_SECTIONS.map((section) => section.heading), chapterLines.slice(1));
  assert.deepEqual(
    TELOBOROS_ARCHIVE_SECTIONS.map((section) => section.title),
    chapterLines.slice(1).map((line) => line.slice(2, -2)),
  );
  assert.deepEqual(
    TELOBOROS_ARCHIVE_SECTIONS.map((section) => section.entries.length),
    [2, 4, 4, 2, 2, 3, 1, 1],
  );
  // 『\u3000』 / 《\u3000》 titles are whole source lines; no paragraph became a title.
  const titles = TELOBOROS_ARCHIVE_SECTIONS.flatMap((section) => section.entries.map((entry) => entry.title)).filter(Boolean);
  assert.equal(titles.length, 18);
  assert.ok(titles.every((title) => ownerLines.includes(title)));
  assert.ok(titles.every((title) => /^(?:『\u3000.+\u3000』|《\u3000.+\u3000》|⬛︎.+)$/u.test(title)));
  // Every ・ bullet is its own block, in order.
  const bullets = TELOBOROS_ARCHIVE_SECTIONS.flatMap((section) =>
    section.entries.flatMap((entry) => entry.blocks.filter((block) => block.kind === "bullet").map((block) => block.text)),
  );
  assert.deepEqual(bullets, ownerLines.filter((line) => line.startsWith("・")));
  assert.equal(bullets.length, 13);
  // One source line is one block: no paragraph joins two lines.
  const blocks = TELOBOROS_ARCHIVE_SECTIONS.flatMap((section) =>
    section.entries.flatMap((entry) => entry.blocks.map((block) => block.text)),
  );
  assert.ok(blocks.every((text) => ownerLines.includes(text)));
  assert.deepEqual(
    TELOBOROS_ARCHIVE_SECTIONS[6].entries[0].items,
    [
      "『フェイタルエッジ』",
      "『レルムスレイヤー』",
      "『レルムスレイヤー・マークⅥ』",
      "『レルムスレイヤー・マークXIV』",
      "『メビウスネイバー』",
      "『レジェンズエッジ』",
      "『アクシスレイカー・マークⅦ』",
      "『ユナイトエッジ・ソード／ランサーモード』",
      "『ユナイトエッジ・マークⅡ＆Ⅲ（ソード／ランサーモード）』",
      "『テロボロスビット』",
    ],
  );
  assert.ok(ownerLines.includes(TELOBOROS_ARCHIVE_SECTIONS[6].entries[0].items.join("／")));
  const finishers = TELOBOROS_ARCHIVE_SECTIONS.at(-1).entries;
  assert.deepEqual(finishers.map((entry) => entry.title), ownerLines.filter((line) => line.startsWith("⬛︎")));
  // 2026-12-03: only ⬛︎ファイナルスピード remains under 必殺技.
  assert.equal(finishers.length, 1);
  assert.deepEqual(finishers[0].calls, [
    "『ULTIMATE RIDE STANDBY！』",
    "『MIDDLE！HIGH！XHIGH！MAX！ULTRA！』",
    "『FINAL SPEED！』",
  ]);
  assert.ok(TELOBOROS_ARCHIVE_SECTIONS[2].entries[0].blocks[0].text.includes("変身解除後10秒以内に無害発散"));
  assert.ok(TELOBOROS_ARCHIVE_SECTIONS[2].entries[3].blocks[1].text.includes("未観測の場所や接続が完全遮断された閉鎖領域"));
  assert.ok(TELOBOROS_ARCHIVE_SECTIONS[1].entries[0].blocks[1].text.startsWith("《超自己進化》と直結しており"));
  assert.ok(TELOBOROS_ARCHIVE_SECTIONS[3].entries[0].blocks[0].text.startsWith("『P18』の遅延ゼロ同期"));
  assert.ok(finishers[0].blocks.at(-1).text.includes("二重螺旋の軌跡"));
  const reconstructedArchive = TELOBOROS_ARCHIVE_SECTIONS.map((section) =>
    [
      section.heading,
      ...section.entries.flatMap((entry) => [
        entry.title,
        ...entry.calls,
        entry.items?.join("／"),
        ...entry.blocks.map((block) => block.text),
      ]),
    ]
      .filter(Boolean)
      .join(""),
  ).join("");
  const ownerArchive = TELOBOROS_OWNER_TEXT.slice(TELOBOROS_OWNER_TEXT.indexOf(chapterLines[1]));
  const withoutLayoutWhitespace = (text) =>
    text.replaceAll("\n", "").replaceAll("\r", "").replaceAll(" ", "").replaceAll("\u3000", "").replaceAll("\t", "");
  assert.equal(withoutLayoutWhitespace(reconstructedArchive), withoutLayoutWhitespace(ownerArchive));
  assert.match(archiveComponent, /export function TeloborosArchive\(\)/);
  assert.match(archiveComponent, /id="record"/);
  assert.match(archiveComponent, /<details className="teloboros-archive__chapter"/);
  assert.match(archiveComponent, /<ul className="teloboros-archive__list"/);
});

test("the owner's weapon pictures follow the line that names them, with no words of their own", () => {
  // Owner 2026-12-04: the pictures are the owner's files; the alt is the
  // owner's name, with the mode where the owner names two.
  assert.match(
    archiveComponent,
    /name: "テルサークセイバー",\s*pictures: \[\{ src: "\/weapon-telsark-saber\.jpeg", width: 2172, height: 457, alt: "テルサークセイバー" \}\]/,
  );
  assert.match(archiveComponent, /name: "ユナイトエッジ・マークⅡ＆Ⅲ（ソード／ランサーモード）"/);
  for (const [mode, file] of [["ソードモード", "sword"], ["ランサーモード", "lancer"]]) {
    assert.match(
      archiveComponent,
      new RegExp(`src: "/weapon-unite-edge-mk2-3-${file}\\.png",\\s*width: 1536,\\s*height: 1024,\\s*alt: "ユナイトエッジ・マークⅡ＆Ⅲ\\\\u3000${mode}"`),
    );
  }
  assert.match(archiveComponent, /text\.includes\(`『\$\{figure\.name\}』`\)/);
  assert.match(archiveComponent, /<ArchiveFigure text=\{entry\.items\.join\("／"\)\} \/>/);
  assert.match(archiveComponent, /<ArchiveFigure text=\{group\.lines\[0\]\} \/>/);
  assert.match(archiveComponent, /alt=\{picture\.alt\}/);
  assert.match(archiveComponent, /loading="lazy"/);
  for (const figure of archiveComponent.match(/<figure className="teloboros-archive__figure[^"]*">[\s\S]*?<\/figure>/g) ?? []) {
    assert.doesNotMatch(figure, /figcaption|<small|<p|<b>/);
  }
  assert.match(archiveStyles, /\.teloboros-archive__figure \{[\s\S]*?aspect-ratio: 2172 \/ 457;/);
  assert.match(archiveStyles, /\.teloboros-archive__lens \{[\s\S]*?aspect-ratio: 3 \/ 2;/);
});

test("記録はネット取得に依存せず、紙色と濃いインクで読む", () => {
  const record = readFileSync(
    new URL("../src/components/teloboros-saga/teloboros-record.ts", import.meta.url),
    "utf8",
  );
  assert.match(record, /from "\.\/teloboros-record-text\.ts"/);
  assert.doesNotMatch(record, /https?:\/\//);
  assert.match(archiveStyles, /--teloboros-paper: #e6eced/);
  assert.match(archiveStyles, /--teloboros-ink: #0b2030/);
  assert.match(archiveStyles, /prefers-reduced-motion: reduce/);
});
