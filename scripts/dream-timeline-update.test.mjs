import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  DREAM_CASES,
  DREAM_STORY_CROSSINGS,
} from "../src/components/dream-chapter/dream-chapter-data.ts";
import { DREAM_CHRONICLE } from "../src/components/dream-chapter/dream-chapter-extra-data.ts";

// Physical lines in the 58,405-line attachment supplied on 2026-10-12.
// 2026/10/08 and 2026/10/12 are chat-post dates, not elapsed story days.
// The source remains outside the repository; opt in to direct comparison with
// DREAM_TIMELINE_SOURCE=/absolute/path/to/the/attachment.
const additions = DREAM_CHRONICLE.slice(44, 49);
const expected = [
  [45, "58050", "58024"],
  [46, "58207,58261", "58207"],
  [47, "58335,58341", "58335"],
  [48, "58363", "58363"],
  [49, "58385,58398,58404", "58404"],
];

test("new events identify their source revision and preserve the battle-opening endpoint", () => {
  assert.deepEqual(
    additions.map(({ no, lines, title }) => [no, lines, title.lines]),
    expected,
  );
  for (const event of additions) {
    assert.equal(event.case, "5");
    assert.equal(event.sourceRevision, "2026-10-12");
  }
  assert.ok(DREAM_CHRONICLE.slice(0, 44).every((event) => event.sourceRevision === undefined));
  const synopsis = DREAM_CASES[5].paragraphs;
  // Check the original battle opening at its position within the growing synopsis.
  assert.match(synopsis[6], /永遠亭へ向かう/);
  assert.match(synopsis[6], /後を追って/);
  assert.match(synopsis[6], /決戦へ向かうよう促す/);
  assert.match(synopsis[7], /十二体の武神/);
  assert.match(synopsis[7], /ロードインヴォーカー/);
  assert.match(synopsis[7], /奪還も、仲間たちとの帰還もまだ果たされない/);
  assert.match(synopsis[7], /最後の決戦が幕を開ける/);
  assert.doesNotMatch(
    synopsis.slice(6, 8).join(""),
    /全快|合流を果た|勝利を収め|奪還に成功|帰還を果た/,
  );
});

test(
  "new full utterances, narration and headings match the supplied attachment",
  {
    skip: !process.env.DREAM_TIMELINE_SOURCE,
  },
  () => {
    const lines = readFileSync(process.env.DREAM_TIMELINE_SOURCE, "utf8").split(/\r?\n/);
    if (lines.at(-1) === "") lines.pop();
    assert.equal(lines.length, 58405);
    for (const event of additions) {
      const texts = event.segments ? event.segments.map(({ text }) => text) : [event.text];
      const anchors = event.lines.split(",").map(Number);
      assert.equal(texts.length, anchors.length);
      texts.forEach((text, index) =>
        assert.equal(text, lines[anchors[index] - 1].trim(), `event ${event.no}`),
      );
      assert.ok(
        lines[Number(event.title.lines) - 1].includes(event.title.text),
        `event ${event.no} title`,
      );
    }
    assert.equal(lines[58403], additions.at(-1).segments.at(-1).text);
  },
);

const november26 = DREAM_CHRONICLE.filter(({ sourceRevision }) => sourceRevision === "2026-11-26");
const november26Anchors = [
  [76, "62217,62220,62255,62293", "62217"],
  [77, "62326,62397,62462,62541", "62397"],
  [78, "62566,62590,62605,62608", "62605"],
  [79, "62625,62627", "62627"],
  [80, "62650,62666,62678", "62666"],
  [81, "62792,62801,62818,62938", "62801"],
  [82, "62955,63016,63026,63035,63047", "63035"],
  [83, "63112,63124,63130,63164", "63130"],
  [84, "63205,63220,63229,63255", "63205"],
  [85, "63272", "63274"],
];

test("November 26 appends Case 5 scenes in post order and stops at the swing", () => {
  assert.deepEqual(november26.map(({ no, lines, title }) => [no, lines, title.lines]), november26Anchors);
  assert.ok(november26.every((event) => event.case === "5"));
  const previous = DREAM_CHRONICLE[74];
  assert.equal(previous.sourceRevision, "2026-11-18");
  assert.equal(previous.lines, "62207,62209,62210");
  assert.equal(DREAM_CHRONICLE[84], november26.at(-1));
  assert.equal(november26.at(-1).title.text, "電圧をまとったその拳");
  assert.equal(november26.at(-1).segments[0].by, "東風谷慶弥");
  const synopsis = DREAM_CASES[5].paragraphs.slice(29, 35);
  assert.equal(synopsis.length, 6);
  assert.match(synopsis[2], /博麗大結界の破壊.*ワンの語る計画/);
  assert.match(synopsis[3], /サヨと伴蔵.*にとりを、伴蔵が抱きとめた/);
  assert.match(synopsis.at(-1), /早苗.*拳が止まる.*元のゼッツダークネス.*セブンのベルトに向け、電圧をまとった拳を振り抜いた。$/);
});

test("November 26 export matches the previous endpoint and every added excerpt", {
  skip: !process.env.DREAM_NOV26_SOURCE,
}, () => {
  const lines = readFileSync(process.env.DREAM_NOV26_SOURCE, "utf8").split(/\r?\n/);
  if (lines.at(-1) === "") lines.pop();
  assert.equal(lines.length, 63274);
  const previous = DREAM_CHRONICLE[74];
  for (const [index, line] of [62199, 62201, 62202].entries()) {
    // The final line also closes the multiline message in the export.
    const closingQuote = line === 62202 ? '"' : "";
    assert.ok(lines[line - 1] === previous.segments[index].text + closingQuote, `previous endpoint at ${line}`);
  }
  for (const event of november26) {
    const anchors = event.lines.split(",").map(Number);
    assert.equal(event.segments.length, anchors.length);
    for (const [index, line] of anchors.entries()) {
      assert.ok(lines[line - 1].trim() === event.segments[index].text, `event ${event.no}, line ${line}`);
    }
    assert.ok(lines[Number(event.title.lines) - 1].includes(event.title.text), `event ${event.no} title`);
  }
  // Only the heading quotes the last line. Its second-person narration belongs in the synopsis.
  assert.ok(lines.at(-1).includes("ベルトに向けて、過去最大の圧倒的電圧をまとったその拳を振り抜いた"));
});

const november29 = DREAM_CHRONICLE.filter(({ sourceRevision }) => sourceRevision === "2026-11-29");

test("November 29 follows Case 5 to the discovery of Saku and One's transformation", () => {
  assert.deepEqual(november29.map(({ no }) => no), [86, 87, 88, 89, 90, 91, 92, 93, 94]);
  assert.ok(november29.every(({ case: caseNo }) => caseNo === "5"));
  const summary = DREAM_CASES[5].paragraphs.slice(35, 40);
  assert.equal(summary.length, 5);
  assert.match(summary[0], /万津莫.*仮面ライダーゼッツ/);
  assert.match(summary[1], /魔理沙.*紫.*真の姿/);
  assert.match(summary[2], /仮面ライダーマイス.*宮毘羅と迷企羅/);
  assert.match(summary[3], /摩虎羅を倒す.*ケイオスは大鎌を振り上げた/);
  assert.match(summary[4], /培養ポッドで眠る怪作.*ロードナイトに変身.*シエルへ向けた。$/);
});

test("November 29 titles and complete passages match their physical source lines", {
  skip: !process.env.DREAM_NOV29_SOURCE,
}, () => {
  const lines = readFileSync(process.env.DREAM_NOV29_SOURCE, "utf8").split(/\r?\n/);
  assert.ok(lines[63273].includes("電圧をまとったその拳"));
  for (const event of november29) {
    assert.ok(lines[Number(event.title.lines) - 1].includes(event.title.text));
    const anchors = event.lines.split(",").map(Number);
    assert.deepEqual(event.segments.map(({ text }) => text), anchors.map((line) => lines[line - 1]));
  }
  assert.equal(lines[64864], november29.at(-1).segments.at(-1).text);
  assert.equal(lines.slice(64865).join("").trim(), '"');
});

test("December 12 preserves Case 5 links and follows the unfinished battles through the hostage threat", () => {
  const climax = DREAM_CASES[5].paragraphs.slice(40, 46);
  assert.equal(climax.length, 6);
  for (const paragraph of climax) {
    assert.ok(paragraph.length >= 80);
  }

  // 第41段落（index 40）: 万津莫 イナズマプラズマ → デュアルメアカプセム秩序面 オルデルム vs 真咲寝 エリミネーター
  assert.match(
    climax[0],
    /万津莫.*イナズマプラズマ.*真咲寝.*エリミネーター.*デュアルメアカプセム.*仮面ライダーゼッツ オルデルム/,
  );

  // 第42段落（index 41）: 音澄宙 ライドワッター・マイスドライバー・ライドエグズ1 仮面ライダーマイス vs 毘羯羅
  assert.match(
    climax[1],
    /ライドワッター.*音澄宙.*寝言.*胸の『マイスドライバー』.*ライドエグズ1.*仮面ライダーマイス.*毘羯羅/,
  );

  // The interception precedes the delayed slash (L65619–65750).
  assert.match(
    climax[2],
    /ロードケイオス.*GZ-10オロチ.*コードレムノン.*仮面ライダーG4.*時間差.*高周波斬撃.*狗瓦.*最後の勝負/,
  );

  // The spell follows the Master Spark and the wound to Reimu’s shoulder (L65103–65240).
  assert.match(
    climax[3],
    /霊夢.*魔理沙.*マスタースパーク.*如月狡.*夢想封印.*左肩.*凶星・幻想郷が終わる日.*大幣/,
  );

  // 第45段落（index 44）: ロードナイト『アグノストゴアナイトメア』＆地獄絵図の明晰夢 vs ディルクルムサーガ（ユナイトエッジ＋STELLA＋MULTI）
  assert.match(
    climax[4],
    /ロードナイト.*アグノストゴアナイトメア.*地獄絵図.*明晰夢.*ディルクルムサーガ.*ユナイトエッジ.*STELLA.*MULTI/,
  );

  // 第46段落（index 45）: 未完成のノクスドライバー＆ヴォイドカプセム、クロク『仮面ライダークロノス』ポーズ vs 慶弥（夜明護尊・時間停止）＆夕夏＆サヨ
  assert.match(
    climax[5],
    /ノクスドライバー.*ヴォイドカプセム.*クロク.*仮面ライダークロノス.*ポーズ.*夜明護尊.*時間停止.*夕夏.*サヨ.*弾を止めた.*人質.*クリティカルクルセイド』が迫る。$/,
  );

  // 未完ガード: 決着・救出完了・全員帰還・全快表現を含めない
  assert.doesNotMatch(
    climax.join(""),
    /奪還に成功|救出を完了|全員が帰還|元の現実(?:へ|に)帰還を果た|十二神将を全滅|ロードナイトを倒|クロノスを倒|エリミネーターを倒|狗瓦(?:が|は).{0,12}(?:全快|戦闘に復帰)/,
  );

  // DREAM_STORY_CROSSINGS 3拠点の名称維持と最終決戦反映の確認
  assert.deepEqual(
    DREAM_STORY_CROSSINGS.map(({ name }) => name),
    ["博麗神社", "守矢神社", "永遠亭"],
  );
  assert.match(
    DREAM_STORY_CROSSINGS[0].body,
    /魔理沙.*マスタースパーク.*紫を救出.*凶星・幻想郷が終わる日/,
  );
  assert.match(
    DREAM_STORY_CROSSINGS[1].body,
    /万津莫.*イナズマプラズマ.*オルデルム.*エリミネーター/,
  );
  assert.match(
    DREAM_STORY_CROSSINGS[2].body,
    /ロードケイオス.*コードレムノン.*仮面ライダーG4.*割って入った.*時間差.*高周波斬撃.*狗瓦.*剣士として最後の勝負/,
  );
});

const december14 = DREAM_CHRONICLE.filter(({ sourceRevision }) => sourceRevision === "2026-12-14");

test("December 14 continues the rescue and opens Case 6 at the confirmed boundary", () => {
  const [rescue, duel, parting] = DREAM_CASES[5].paragraphs.slice(46);
  assert.equal(DREAM_CASES[5].paragraphs.length, 49);
  assert.match(rescue, /時間停止が解ける。.*培養ポッドを破り.*怪作を抱きとめた/);
  assert.match(duel, /狗瓦.*レムノン.*ロードスリー.*狐川流壱/);
  assert.match(parting, /完全神化が解けた慶弥.*サヨ.*怪作の腕の中で息を引き取った.*ゲムデウスクロノス/);

  const latest = DREAM_CASES[6];
  assert.equal(latest.title, "零れる");
  assert.equal(latest.motto, "Resist Despair.");
  assert.ok(latest.paragraphs.length >= 3);
  assert.match(latest.paragraphs[0], /慶弥.*夕夏には怪作と生き延びるよう託した/);
  assert.match(latest.paragraphs[1], /サヨ.*夕夏の手を振りほどく/);
  assert.match(latest.paragraphs[2], /オムニアムゴアナイトメア.*アルフィクトに酷似した/);
  assert.doesNotMatch(latest.paragraphs.slice(0, 3).join(""), /アルフィクトが復活|サヨが蘇|クロクを倒|全員が帰還/);

  assert.deepEqual(december14.map(({ no, case: caseNo }) => [no, caseNo]), [
    [95, "5"], [96, "5"], [97, "5"], [98, "5"], [99, "5"], [100, "5"],
    [101, "5"], [102, "5"], [103, "5"], [104, "6"], [105, "6"],
  ]);
});

test("December 14 chronology excerpts and chapter boundary match the supplied source", {
  skip: !process.env.DREAM_DEC14_SOURCE,
}, () => {
  const lines = readFileSync(process.env.DREAM_DEC14_SOURCE, "utf8").split(/\r?\n/);
  if (lines.at(-1) === "") lines.pop();
  assert.equal(lines.length, 67832);
  assert.match(lines[67666], /𝓡𝓮𝓼𝓲𝓼𝓽 𝓓𝓮𝓼𝓹𝓪𝓲𝓻\..*𝐶𝑎𝑠𝑒 6 零れる/);
  for (const event of december14) {
    const anchors = event.lines.split(",").map(Number);
    assert.ok(lines[Number(event.title.lines) - 1].includes(event.title.text));
    assert.ok(anchors.every((line) => (line < 67667) === (event.case === "5")));
    assert.deepEqual(event.segments.map(({ text }) => text), anchors.map((line) => lines[line - 1].trim()));
  }
});

const december22 = DREAM_CHRONICLE.filter(({ sourceRevision }) => sourceRevision === "2026-12-22");

test("December 22 preserves the original Case 6 entries and follows each front to its own endpoint", () => {
  assert.deepEqual(december22.map(({ no }) => no), [106, 107, 108, 109, 110, 111, 112, 113, 114, 115, 116, 117, 118, 119]);
  assert.ok(december22.every((event) => event.case === "6"));
  const chapter = DREAM_CASES[6];
  const updates = chapter.paragraphs.slice(3, 17);
  assert.equal(updates.length, december22.length);
  assert.match(updates[0], /ヒマワリロックシード.*完全神化で怪作の負傷を引き受け/);
  assert.match(updates[1], /ロードケイオス.*ヴォイドカプセム.*オムニアムカプセム/);
  assert.match(updates[2], /怪作.*青い炎.*仮面ライダーノクス.*変身/);
  assert.match(updates[4], /万津莫.*真咲寝.*手を取った/);
  assert.match(updates[6], /毘羯羅を倒す.*十二神将.*最後の一体まで/);
  assert.match(updates[7], /凶星.*Dyna・Mite.*複数の核の一つ.*なお力を残す如月へ挑んだ/);
  assert.match(updates[8], /ワンが『明晰夢操作』.*シエル.*自身の『仮想現実』/);
  assert.match(updates[9], /ガンシャドウ.*撃ち落として回収.*紫の蝶.*怪作自身に戻る/);
  assert.match(updates[11], /ラストディルクルム.*ディルクルムフィニッシャー.*ロードナイトを打ち破る/);
  assert.match(updates[12], /ワンは.*ムツキも本物の『ゼロ』ではないと語った.*計画の全容は分からない.*最奥へ歩き出す/);
  assert.match(updates[13], /慶弥.*ロードケイオス.*雷電.*ロードインヴォーカーへ向かう/);
  assert.doesNotMatch(updates[13], /勝利|撃破|打ち破/);
  assert.equal(DREAM_CHRONICLE[118], december22.at(-1));
  assert.equal(december22.at(-1).lines, "70722,70726");
});

const sourceDec22 = process.env.DREAM_DEC22_SOURCE;
test("December 22 Dream chronology quotes match the supplied export", { skip: !sourceDec22 }, () => {
  const lines = readFileSync(sourceDec22, "utf8").split(/\r?\n/);
  if (lines.at(-1) === "") lines.pop();
  assert.equal(lines.length, 70726);
  assert.match(lines[67818], /計画以上、予想以上の大当たり/);
  for (const event of december22) {
    assert.ok(lines[Number(event.title.lines) - 1].includes(event.title.text), String(event.no));
    const refs = event.lines.split(",").map(Number);
    assert.ok(refs.every((line) => line >= 67827 && line <= lines.length), event.lines);
    const excerpts = refs.map((line) => lines[line - 1].replace(/^\d{1,2}:\d{2}\t[^\t]*\t/, "").trim().replace(/^"|"$/g, ""));
    assert.deepEqual(event.segments.map(({ text }) => text), excerpts, String(event.no));
  }
});

const december25 = DREAM_CHRONICLE.filter(({ sourceRevision }) => sourceRevision === "2026-12-25");

test("the December 25 revision places the shrine before the two simultaneous exchanges at headquarters", () => {
  assert.deepEqual(december25.map(({ no, place }) => [no, place]), [
    [120, "永遠亭"], [121, "永遠亭"], [122, "博麗神社"], [123, "博麗神社"],
    [124, "ドルミネンス本部・最深部"], [125, "ドルミネンス本部・最深部"],
  ]);
  assert.ok(december25.every((event) => event.case === "6"));
  assert.equal(DREAM_CHRONICLE[124], december25.at(-1));
  const updates = DREAM_CASES[6].paragraphs.slice(17, 23);
  assert.equal(updates.length, december25.length);
  assert.match(updates[0], /狐川流壱.*『擬態』.*『欺無切』.*スリー.*塵となって消える/);
  assert.match(updates[1], /『オーバードライブ』.*『鳴神』.*黄金の軌跡.*最高の『夢』.*息を引き取る.*手を合わせ/);
  assert.match(updates[2], /Dyna・Mite.*大輪拳・徒桜.*封魔陣.*誘爆・スターマイン.*最後の核/);
  assert.match(updates[3], /夢想天生.*ファイナルスパーク.*如月は消滅する.*陽が差した/);
  assert.match(updates[4], /シャドウカプセム.*ゲムデウスクロノス.*撃破した/);
  assert.match(updates[5], /慶弥の拳.*ロードケイオス.*『ナイトメアエクスキューション』.*ぶつかろうとしていた/);
  assert.doesNotMatch(updates[5], /勝利|撃破|打ち破|決着がついた/);
  assert.equal(december25.at(-1).title.text, "混沌に沈めッ");
  assert.match(december25.at(-1).segments.at(-1).text, /激突せんとしていた。$/);
});

// Preserve the old source check for the five records that were reordered or
// expanded. The new export also revises the colour of Remnon's blade.
const sourceDec23 = process.env.DREAM_DEC23_SOURCE;
test("unchanged excerpts still correspond to the December 23 edition", { skip: !sourceDec23 }, () => {
  const lines = readFileSync(sourceDec23, "utf8").trimEnd().split(/\r?\n/);
  assert.equal(lines.length, 71460);
  for (const [index, titleLine, refs] of [
    [0, 70847, [70792, 70886, 70909]],
    [1, 71030, [70963, 71004, 71030, 71042]],
    [4, 71124, [71095, 71124]],
    [5, 71170, [71170, 71173]],
    [3, 71414, [71409, 71414, 71423]],
  ]) {
    const event = december25[index];
    assert.ok(lines[titleLine - 1].includes(event.title.text));
    const previous = refs.map(line => lines[line - 1].trim());
    if (index === 1) {
      assert.match(previous[0], /オーバードライブの白銀の軌跡/);
      previous[0] = previous[0].replace("白銀の軌跡", "黄金の軌跡");
    }
    assert.deepEqual(event.segments.slice(0, refs.length).map(({ text }) => text), previous);
  }
});

const sourceDec25 = process.env.DREAM_DEC25_SOURCE;
test("December 25 chronicle headings and excerpts match their original lines in order", { skip: !sourceDec25 }, () => {
  const lines = readFileSync(sourceDec25, "utf8").trimEnd().split(/\r?\n/);
  assert.equal(lines.length, 71497);
  let previous = 70734;
  for (const event of december25) {
    const refs = event.lines.split(",").map(Number);
    const title = Number(event.title.lines);
    assert.ok(title >= refs[0] && title <= refs.at(-1));
    assert.ok(lines[title - 1].includes(event.title.text), String(event.no));
    for (const line of refs) {
      assert.ok(line > previous && line <= lines.length, event.lines);
      previous = line;
    }
    assert.deepEqual(event.segments.map(({ text }) => text), refs.map(line => lines[line - 1].trim()), String(event.no));
  }
  assert.equal(previous, 71496);
});

const january2 = DREAM_CHRONICLE.filter(({ sourceRevision }) => sourceRevision === "2027-01-02");

test("January 2 continues Case 6 from the interrupted clash to the last light over the village", () => {
  assert.deepEqual(january2.map(({ no }) => no), Array.from({ length: 19 }, (_, i) => i + 126));
  assert.equal(DREAM_CHRONICLE.at(-1), january2.at(-1));
  assert.ok(january2.every((event) => event.case === "6"));
  assert.equal(january2[0].place, "ドルミネンス本部・最深部");
  assert.ok(january2.slice(1).every((event) => event.place === "人里"));
  assert.equal(january2[0].segments[0].by, "東風谷慶弥");
  assert.match(january2[0].segments[0].text, /この俺『暁慶弥』だ！！」$/);
  assert.equal(january2[1].segments.at(-1).by, "怪作");
  assert.equal(january2[1].segments.at(-1).text, "「……帰ってきたよ、サヨさん」");
  assert.equal(january2[12].segments[1].by, "ペルソナ・ノクス");
  assert.equal(january2.at(-1).segments[0].by, "怪作");
  const updates = DREAM_CASES[6].paragraphs.slice(23);
  const scenes = [
    /ルパンガンナー.*ロードインヴォーカー.*ロードケイオスが宙で爆散/,
    /深層心理の扉.*人里の広場.*サヨの亡骸/,
    /本物の『ゼロ』.*永守荘司は伴蔵.*永守が命を落とした/,
    /神の使者『ニヒル』.*カタストロムとノクス.*高台/,
    /スキマ.*Dyna・Mite.*永守の死.*爆道拳/,
    /狗瓦と妖夢.*妹紅と輝夜.*文とはたて.*マミゾウ/,
    /仮想現実.*咲夜.*明晰夢操作.*フランドール.*レミリア/,
    /間欠泉.*左手.*夢想封印.*マスタースパーク.*マフラー/,
    /ニヒリティエンド.*早苗.*真咲寝.*伴蔵.*擬甲戦士リミテイト/,
    /リミテイトブレス.*真咲寝.*ノクス.*ゼッツ オルデルム/,
    /狗瓦と妖夢.*レムノンの意志.*G4ユニット.*GZ-10オロチ/,
    /絶望させて.*最悪の悪夢.*サヨを失った悲しみ.*自分の一部/,
    /ペルソナ・ノクス.*紫の蝶.*仮面ライダーノクス アルカナイトシャドウ/,
    /明晰夢の光.*ゼッツ エクスドリーム.*完全神化/,
    /世界線.*巻き戻した.*アルゲノムと磁遊.*ニヒルに読まれ/,
    /流壱.*守矢.*莫の記憶.*ジーク/,
    /仮面ライダードォーン.*アルゲノムと磁遊.*忌癌.*雷嵐頂心肘/,
    /認知操作.*結城理.*鳴上悠.*ジョーカー.*神・武王発勁.*ディルクルムフィニッシャー/,
    /ニヒリティ・バッドエンド.*アルカナイト・カルペディエム.*ニヒルが爆散.*777.*ZZZ.*赤い月が砕け.*金色の複眼が輝いた。$/,
  ];
  assert.equal(updates.length, january2.length);
  assert.equal(scenes.length, updates.length);
  scenes.forEach((scene, index) => assert.match(updates[index], scene));
  assert.doesNotMatch(updates.join(""), /(?:レムノン|サヨ|永守)(?:は|が)(?:生き返|蘇|復活)|現実世界へ帰還/);
});

const sourceJan2 = process.env.DREAM_JAN02_SOURCE;
test("January 2 preserves the preceding six records and quotes the rest of Case 6 in source order", {
  skip: !sourceJan2,
}, () => {
  const lines = readFileSync(sourceJan2, "utf8").trimEnd().split(/\r?\n/);
  assert.equal(lines.length, 74206);
  assert.ok(lines[67658].normalize("NFKC").includes("Case 6 零れる"));
  // The December 25 excerpts sit eight lines earlier in this export.
  // Keep their published references tied to the original edition.
  for (const event of december25) {
    assert.ok(lines[Number(event.title.lines) - 9].includes(event.title.text), String(event.no));
    const refs = event.lines.split(",").map(Number);
    event.segments.forEach(({ text }, i) => {
      assert.ok(lines[refs[i] - 9].trim() === text, `prior event ${event.no}, line ${refs[i] - 8}`);
    });
  }
  let previous = 71488;
  for (const event of january2) {
    const refs = event.lines.split(",").map(Number);
    const title = Number(event.title.lines);
    assert.equal(refs.length, event.segments.length);
    assert.ok(refs.includes(title) && lines[title - 1].includes(event.title.text), String(event.no));
    for (const [index, line] of refs.entries()) {
      assert.ok(line > previous && line <= lines.length, event.lines);
      // The first utterance opens a multiline message. Strip its export header only.
      const raw = lines[line - 1].trim();
      const quote = line === 71492 ? raw.replace(/^\d{1,2}:\d{2}\t[^\t]*\t"/, "") : raw;
      assert.ok(quote === event.segments[index].text, `event ${event.no}, line ${line}`);
      previous = line;
    }
  }
  assert.equal(previous, 74205);
  assert.ok(lines.at(-1) === '"');
});
