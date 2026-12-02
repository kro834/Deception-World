import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  OVERVIEW,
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

test("添付されたテロボロス正本を全文保持する", () => {
  assert.equal(
    createHash("sha256").update(TELOBOROS_OWNER_TEXT).digest("hex"),
    "aa5ed3c1864e337c4bb1c10e501b5364a7316d2c3d126454b1dc5867cc51accc",
  );
  assert.match(TELOBOROS_OWNER_TEXT, /『ユナイトエッジ・マークⅡ＆Ⅲ（ソード／ランサーモード）』/);
  assert.match(TELOBOROS_OWNER_TEXT, /100mを0\.00008秒（秒速1,250km）/);
  assert.match(TELOBOROS_OWNER_TEXT, /周囲を守るビットと防護出力は攻撃への集中対象から外されて余波を完全遮断し/);
});

test("初期5コールは原文順で、表示用の装飾括弧だけを外す", () => {
  assert.deepEqual(TRANSFORMATION_CALL, [
    "Ultra Super TELOBOROS！",
    "REXONANCE！",
    "SUPER SPEED UP！RIDER！",
    "SA-GA！DEUS！SA-GA！DEUS！BEYOND THE END！",
    "TELOBOROS！",
  ]);
  assert.ok(TRANSFORMATION_CALL.every((call) => call.endsWith("！")));
});

test("概要は添付原文の3段落をそのままexportする", () => {
  assert.deepEqual(OVERVIEW, [
    "月城悠真が『エクスサーガドライバー』へ、『テロボロスコア』を接続した『デュアルエクスコア』を装填して変身する、仮面ライダーサーガの特殊究極形態である。レクソナンスコアが自然変化して生じた形態ではなく、別世界の『仮面ライダーウロボロス』が生成した専用コアと高速機動システムを、悠真自身の存在および第11世代サーガシステムへ適合させることで成立する。",
    "本形態のシステム設計における最大の核心は、異世界の存在であるウロボロスの機構と「共鳴（双方向の波長同化）」を行わない点にある。成立法則も設計言語も異なる異世界システムと双方向共鳴を行えば、外部の定義が変身者の人格固定点や能力の根源へ逆流干渉する危険が生じるため、本形態は『単方向異相プロトコル変換ブリッジ』を採用している。上流である悠真自身の《自己共鳴（REXONANCE）》から生み出される『終焉』『ヴィンクルム』『超自己進化』を唯一の主電源・司令源とし、サーガシステムがそれを異世界規格の制御信号へ一方向翻訳して安全性承認（APPROVE）を下すことで、下流のウロボロス製装甲とビット群を純粋な高速実行機構として従属駆動する。これにより能力の根源や対象を選択する主権は外部へ一切置き換わらず、第五の犬シエルである悠真自身に100%保持される。",
    "さらに動力・制御系には、急加減速の余剰運動量を捨てずに循環再利用する『閉路環流加速機構』と、第18世代演算加速機構『P18』を統合実装している。「単体への攻撃破壊力」へ超特化したレクソナンスサーガに対し、本形態は「純粋速度と広域同時制御」を主軸とする。通常形態で100mを0.00008秒（秒速1,250km）、ウルトラ形態では0.00003秒（秒速約3,333km＝光速の約1.11%）に達する神速で戦場を駆け抜けながら、各地へ展開した『テロボロスビット』へ能力を中継して同時多発的な異常や複数の敵へ並行対処し、決定打を要する局面では全環流出力を突進経路へ直列開放する専用必殺技『ファイナルスピード』によって単一強敵を超高速突破する。",
  ]);
});

test("性能表は通常形態（マックス）とウルトラの共通値・差分を分ける", () => {
  assert.deepEqual(TELOBOROS_SPEC_HEADERS, ["通常形態（マックス）", "ウルトラ"]);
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

test("記録の8章、機構・装甲・形態・能力・武装・必殺技を原文順で保持する", () => {
  assert.deepEqual(
    TELOBOROS_ARCHIVE_SECTIONS.map((section) => section.title),
    [
      "変身システム・単方向異相変換機構",
      "統合演算・第18世代超低遅延制御系",
      "装甲・閉路環流推進デバイス",
      "形態段階",
      "固有能力・武装",
      "追加武装",
      "専用武装",
      "必殺技",
    ],
  );
  assert.deepEqual(
    TELOBOROS_ARCHIVE_SECTIONS.map((section) => section.entries.length),
    [2, 3, 4, 2, 1, 1, 2, 2],
  );
  assert.deepEqual(
    TELOBOROS_ARCHIVE_SECTIONS[5].entries[0].items,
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
  const finishers = TELOBOROS_ARCHIVE_SECTIONS.at(-1).entries;
  assert.deepEqual(finishers.map((entry) => entry.title), ["⬛︎ テロボロス・フィナーレ", "⬛︎ ファイナルスピード"]);
  assert.deepEqual(finishers[0].calls, [
    "『MIDDLE！HIGH！XHIGH！MAX！ULTRA！』",
    "『BEYOND THE END！』",
    "『TELOBOROS FINALE！！』",
  ]);
  assert.deepEqual(finishers[1].calls, [
    "『ULTIMATE RIDE STANDBY！』",
    "『MIDDLE！HIGH！XHIGH！MAX！ULTRA！』",
    "『FINAL SPEED！』",
  ]);
  assert.ok(TELOBOROS_ARCHIVE_SECTIONS[0].entries[0].paragraphs[0].includes("変身解除後10秒以内に無害発散"));
  assert.ok(TELOBOROS_ARCHIVE_SECTIONS[2].entries[2].paragraphs[0].includes("未観測の場所や接続が完全遮断された領域"));
  assert.ok(finishers[1].paragraphs.at(-1).includes("二重螺旋の軌跡"));
  const reconstructedArchive = TELOBOROS_ARCHIVE_SECTIONS.map((section) =>
    [
      section.heading,
      ...section.entries.flatMap((entry) => [
        entry.title,
        entry.items?.join("／"),
        ...entry.calls,
        ...entry.paragraphs,
      ]),
    ]
      .filter(Boolean)
      .join(""),
  ).join("");
  const ownerArchive = TELOBOROS_OWNER_TEXT.slice(
    TELOBOROS_OWNER_TEXT.indexOf("【　変身システム"),
  );
  const withoutLayoutWhitespace = (text) =>
    text.replaceAll("\n", "").replaceAll("\r", "").replaceAll(" ", "").replaceAll("　", "").replaceAll("\t", "");
  assert.equal(withoutLayoutWhitespace(reconstructedArchive), withoutLayoutWhitespace(ownerArchive));
  assert.match(archiveComponent, /export function TeloborosArchive\(\)/);
  assert.match(archiveComponent, /id="record"/);
  assert.match(archiveComponent, /<details className="teloboros-archive__chapter"/);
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
