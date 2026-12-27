import assert from "node:assert/strict";
import test from "node:test";
import { searchDocuments } from "../src/components/search/search-engine.ts";

const documents = [
  {
    id: "body",
    title: "記録資料",
    category: "archive",
    description: "本文を含む資料です。",
    body: "北の塔で青い仮面を発見した。",
    keywords: ["調査記録"],
    to: "/archive",
  },
  {
    id: "keyword",
    title: "調査の手引き",
    category: "guide",
    description: "現地で確認するための記録です。",
    keywords: ["青い仮面", "北の塔"],
    to: "/guide",
  },
  {
    id: "title-prefix",
    title: "青い仮面の記録",
    category: "archive",
    description: "北の塔で見つかった青い仮面について記録しています。",
    to: "/tower",
  },
  {
    id: "title-exact",
    title: "青い仮面",
    category: "portrait",
    description: "北の塔で見つかった姿を記録しています。",
    to: "/mask",
  },
  {
    id: "kana",
    title: "カタカナ資料",
    category: "archive",
    description: "ひらがなとカタカナの読み分けを扱います。",
    to: "/kana",
  },
  {
    id: "english",
    title: "Blue Mask",
    category: "guide",
    description: "An English language entry.",
    to: "/blue-mask",
  },
];

test("normalizes hiragana, katakana, full-width text, and Latin case", () => {
  assert.deepEqual(searchDocuments(documents, "かたかな").map(({ document }) => document.id), ["kana"]);
  assert.deepEqual(searchDocuments(documents, "ｶﾀｶﾅ").map(({ document }) => document.id), ["kana"]);
  assert.deepEqual(searchDocuments(documents, "BLUE MASK").map(({ document }) => document.id), ["english"]);
  assert.deepEqual(searchDocuments(documents, "ＢＬＵＥ ＭＡＳＫ").map(({ document }) => document.id), ["english"]);
});

test("requires every whitespace-separated term and ranks exact, prefix, title, keyword, then body matches", () => {
  const results = searchDocuments(documents, "北の塔 青い仮面");
  assert.deepEqual(new Set(results.map(({ document }) => document.id)), new Set([
    "title-exact",
    "title-prefix",
    "keyword",
    "body",
  ]));
  assert.deepEqual(searchDocuments(documents, "青い仮面").map(({ document }) => document.id), [
    "title-exact",
    "title-prefix",
    "keyword",
    "body",
  ]);
  assert.deepEqual(searchDocuments(documents, "北の塔 未登録語"), []);
});

test("returns a readable plain-text snippet near a body match when description has no match", () => {
  const [result] = searchDocuments(documents, "青い仮面", "archive").filter(
    ({ document }) => document.id === "body",
  );
  assert.equal(result.snippet, "北の塔で青い仮面を発見した。");
  assert.doesNotMatch(result.snippet, /<[^>]*>/);
});

test("keeps snippet offsets aligned when half-width voiced kana normalize into one character", () => {
  const document = {
    id: "voiced-kana",
    title: "濁点資料",
    category: "archive",
    description: `${"前".repeat(100)}ｶﾞ${"後".repeat(100)}`,
    to: "/voiced-kana",
  };
  const [result] = searchDocuments([document], "が");
  assert.ok(result.snippet.includes("ｶﾞ"));
  assert.ok(result.snippet.length <= 182);
});

test("search excerpts omit partial names on both sides without moving the passage hit", () => {
  const text = "前".repeat(12) + "『フェイタルエッジ』／" + "中".repeat(66)
    + "夜明護尊" + "後".repeat(100) + "『クリティカルクルセイド』を発動。";
  const record = {
    ...documents[0], body: text,
    passages: [{ text, hash: "dream-case-5-paragraph-46", label: "第46段落" }],
  };
  const [hit] = searchDocuments([record], "夜明護尊");
  assert.equal(hit.hash, "dream-case-5-paragraph-46");
  assert.equal(hit.snippet, "…" + "中".repeat(66) + "夜明護尊" + "後".repeat(100) + "…");
  assert.deepEqual(hit.snippetRanges, [[67, 71]]);
});

test("a term at the edge of a long multi-word hit takes priority over trimming context", () => {
  const text = "北塔" + "前".repeat(173) + "『シエルの本当の名前』を知った。";
  const record = {
    ...documents[0], body: text,
    passages: [{ text, hash: "ep-scene-01", label: "場面 01" }],
  };
  for (const entry of [record, { ...record, title: "シエル" }, { ...documents[0], description: text }]) {
    const [hit] = searchDocuments([entry], "シエル 北塔");
    assert.deepEqual(hit.snippetRanges.map(([a, b]) => hit.snippet.slice(a, b)), ["北塔", "シエル"]);
    assert.ok(hit.snippet.length <= 182);
  }
});

test("overlapping excerpt windows keep a match split across their shared edge", () => {
  const name = "『マイス・ファイヤーキャットライジング』";
  const text = name + "前".repeat(200) + "東と南と西と北";
  const passage = { text, hash: "ep-scene-01", label: "場面 01" };
  const record = { ...documents[0], body: text, passages: [passage] };
  const terms = ["マイス", "ライジング", "東", "南", "西", "北"];
  const [hit] = searchDocuments([record], terms.join(" "));
  assert.ok(hit.snippet.startsWith(name), hit.snippet);
  assert.deepEqual(hit.snippetRanges.map(([a, b]) => hit.snippet.slice(a, b)), terms);
  assert.ok(hit.snippet.length <= 182);
});

test("browse excerpts do not leave half a supplementary character or a detached voicing mark", () => {
  const prefix = "前".repeat(179);
  for (const end of ["𠮷", "か\u3099", "ｶﾞ"]) {
    const [hit] = searchDocuments([{ ...documents[0], description: prefix + end + "後" }], "");
    assert.equal(hit.snippet, prefix + "…");
  }
});

test("applies category filtering and keeps source order for empty queries and ties", () => {
  assert.deepEqual(searchDocuments(documents, "", "archive").map(({ document }) => document.id), [
    "body",
    "title-prefix",
    "kana",
  ]);
  const ties = [documents[0], { ...documents[0], id: "body-second" }];
  assert.deepEqual(searchDocuments(ties, "記録資料").map(({ document }) => document.id), [
    "body",
    "body-second",
  ]);
});

test("browsing and numbered searches skip the bodies and spellings of unrelated records", () => {
  let accessed = 0;
  const unrelated = {
    id: "dossier",
    title: "別の人物",
    description: "表紙の紹介。",
    category: "people",
    to: "/characters/terra",
    get aliases() { accessed++; return ["terra"]; },
    get body() { accessed++; return "長い記録"; },
  };
  const chapter = {
    id: "episode", title: "EPISODE 06 REXONANCE", category: "story",
    description: "冒頭。", body: "星雲と双剣。", to: "/world/ep/06", hash: "ep-story",
  };
  const source = [unrelated, chapter];
  const browse = searchDocuments(source, "　");
  assert.deepEqual(browse.map((r) => r.snippet), ["表紙の紹介。", "冒頭。"]);
  assert.equal(browse[1].hash, "ep-story");
  assert.equal(accessed, 0);
  assert.equal(searchDocuments(source, "星雲 第6話")[0].document, chapter);
  assert.equal(searchDocuments(source, "星雲", "story")[0].document, chapter);
  assert.equal(accessed, 0);
  assert.equal(searchDocuments(source, "terra")[0].document, unrelated);
  assert.ok(accessed > 0);
});

test("browsing keeps the dossier and its original position when the roster comes first", () => {
  const [dossier, roster, zeus] = people;
  const all = searchDocuments([roster, zeus, dossier], "");
  assert.deepEqual(all.map((r) => r.document.id), [dossier.id, zeus.id]);
  assert.equal(all[0].hash, dossier.hash);
  assert.equal(all[0].snippet, dossier.description);
  assert.deepEqual(all[0].titleRanges, []);
  assert.deepEqual(all[0].snippetRanges, []);
});

test("bounds long input, creates snippets without mutating source documents", () => {
  const source = structuredClone(documents);
  const longQuery = `${"無関係語".repeat(40)}青い仮面`;
  const longResult = searchDocuments(documents, longQuery);
  assert.deepEqual(longResult, []);

  const results = searchDocuments(documents, "青い仮面");
  assert.ok(results.every(({ snippet }) => snippet.length <= 182));
  assert.deepEqual(documents, source);
});

// rx6: aliases, romaji, folding, chapter deep links, dedupe, highlights, suggestions.
import {
  findMatchRanges,
  groupSearchResults,
  looseSearchKey,
  normalizeSearchText,
  suggestSearchQueries,
  toRomaji,
} from "../src/components/search/search-engine.ts";

const people = [
  {
    id: "rider",
    title: "仮面ライダーヴァンダール",
    category: "riders",
    description: "秩序の神が振るう拳。",
    body: "第一章\n序文の段落。\n第二章\n口内には鋭い毒牙を備える。",
    sections: [
      { no: "01", title: "第一章" },
      { no: "02", title: "第二章" },
    ],
    keywords: ["レックス・ロワ"],
    aliases: ["vandal"],
    to: "/riders/vandal",
    hash: "dossier-profile",
  },
  {
    id: "roster",
    title: "序文の記録",
    category: "people",
    description: "ロースターの紹介。",
    to: "/riders/vandal",
    hash: "dossier-profile",
    secondary: true,
  },
  {
    id: "zeus",
    title: "ゼウス",
    category: "people",
    description: "第一位。",
    to: "/managers/zeus",
    hash: "dossier-profile",
  },
  {
    id: "term",
    title: "六詠",
    category: "world",
    description: "ゼウスを頂点とする管理人。",
    to: "/world",
    hash: "wa-term-六詠",
  },
];

test("folds kana, width, ヴ spellings and middle dots; romaji follows Hepburn", () => {
  assert.equal(normalizeSearchText("ｾﾞｳｽ"), "ぜうす");
  assert.equal(looseSearchKey(normalizeSearchText("レックス・ロワ")), "れっくすろわ");
  assert.equal(looseSearchKey(normalizeSearchText("ヴァンダール")), "ばんだーる");
  assert.equal(toRomaji(normalizeSearchText("ゼウス")), "zeusu");
  assert.equal(toRomaji(normalizeSearchText("シュザ")), "shuza");
  assert.equal(toRomaji(normalizeSearchText("レックス")), "rekkusu");
  assert.equal(toRomaji("ちゃっと"), "chatto");
});

test("title hits outrank alias hits, which outrank text hits", () => {
  const ids = (query) => searchDocuments(people, query).map((result) => result.document.id);
  assert.deepEqual(ids("ゼウス"), ["zeus", "term"]);
  assert.equal(searchDocuments(people, "ゼウス")[0].tier, "title");
  assert.equal(searchDocuments(people, "ゼウス")[1].tier, "text");
  assert.deepEqual(ids("ばんだーる"), ["rider"]);
  assert.deepEqual(ids("れっくすろわ"), ["rider"]);
  assert.equal(searchDocuments(people, "れっくすろわ")[0].tier, "alias");
  assert.deepEqual(ids("VANDAL"), ["rider"]);
  assert.deepEqual(ids("zeu"), ["zeus"]);
  assert.equal(ids("ぜう")[0], "zeus");
});

test("one result per dossier, preferring the dossier itself over a roster card", () => {
  const results = searchDocuments(people, "ヴァンダール");
  assert.deepEqual(results.map((result) => result.document.id), ["rider"]);
  // The roster card names it; the dossier (a text hit) stands for both.
  const both = searchDocuments(people, "序文");
  assert.deepEqual(both.map((result) => result.document.id), ["rider"]);
  assert.equal(both[0].via, "序文の記録");
  // Only the roster card matched: it stands in.
  assert.deepEqual(searchDocuments(people, "記録").map((result) => result.document.id), ["roster"]);
});

test("a body hit opens the dossier chapter it was found in; a name hit opens the record", () => {
  const [hit] = searchDocuments(people, "毒牙");
  assert.equal(hit.hash, "character-section-02");
  assert.equal(hit.section, "02 · 第二章");
  assert.match(hit.snippet, /毒牙/);
  const [name] = searchDocuments(people, "ヴァンダール");
  assert.equal(name.hash, "dossier-profile");
  assert.equal(name.section, undefined);
});

test("multiple dossier body words prefer the paragraph they share and keep its original text", () => {
  const shared = "㍑の箱を調べ、北塔と月光の記録を見つけた。";
  const record = {
    ...people[0],
    body: `第一章\n北塔で記録した。\n南門へ向かった。\n第二章\n${shared}`,
  };
  const [hit] = searchDocuments([record], "北塔 月光");
  assert.equal(hit.hash, "character-section-02");
  assert.equal(hit.snippet, shared);
  assert.deepEqual(hit.snippetRanges.map(([start, end]) => hit.snippet.slice(start, end)), [
    "北塔", "月光",
  ]);
  for (const query of ["北塔", "北塔 北塔", "北塔 南門"]) {
    const [fallback] = searchDocuments([record], query);
    assert.equal(fallback.hash, "character-section-01", query);
  }
});

test("highlight ranges are source offsets, merged, and survive width folding", () => {
  assert.deepEqual(findMatchRanges("仮面ライダーヴァンダール", ["ばんだーる", "ゔぁんだーる"]), [[6, 12]]);
  assert.deepEqual(findMatchRanges("ｾﾞｳｽとゼウス", ["ぜうす"]), [[0, 4], [5, 8]]);
  const [result] = searchDocuments(people, "毒牙");
  const [start, end] = result.snippetRanges[0];
  assert.equal(result.snippet.slice(start, end), "毒牙");
  assert.deepEqual(searchDocuments(people, "ゼウス")[0].titleRanges, [[0, 3]]);
});

test("close spellings are suggested only when nothing matched", () => {
  assert.deepEqual(searchDocuments(people, "ぜうず"), []);
  assert.ok(suggestSearchQueries(people, "ぜうず").includes("ゼウス"));
  assert.ok(suggestSearchQueries(people, "vandel").includes("vandal"));
  assert.deepEqual(suggestSearchQueries(people, "まったく別の言葉"), []);
});

test("groups follow their best hit when ranked and the given order when browsing", () => {
  const ranked = groupSearchResults(searchDocuments(people, "ゼウス"), ["world", "people", "riders"], true);
  assert.deepEqual(ranked.map((group) => group.category), ["people", "world"]);
  const browse = groupSearchResults(searchDocuments(people, ""), ["world", "people", "riders"], false);
  assert.deepEqual(browse.map((group) => group.category), ["world", "people", "riders"]);
});


test("a compatibility expansion before a match and a contraction later preserve its original chapter", () => {
  const body = "第一章\n" + "㍿".repeat(6) + "探針\n第二章\n" + "ｶﾞ".repeat(18);
  assert.equal(normalizeSearchText(body).length, body.length);
  const document = {
    id: "sections", title: "資料", category: "story", description: "", to: "/world", body,
    sections: [{ no: "01", title: "第一章" }, { no: "02", title: "第二章" }],
  };
  const hit = searchDocuments([document], "探針")[0];
  assert.equal(hit.hash, "character-section-01");
  assert.equal(hit.section, "01 · 第一章");
  assert.deepEqual(hit.snippetRanges.map(([from, to]) => hit.snippet.slice(from, to)), ["探針"]);
});

test("suggestions reuse the indexed aliases and keep readings outside the match length limit", () => {
  const long = "名".repeat(82);
  let reads = 0;
  const record = {
    ...people[0],
    title: "資料をひらく",
    get aliases() {
      reads++;
      return ["ぜうす", "vandal", "凍結（とうけつ）", long + "（しぇえる）", "🦇のこえ"];
    },
  };
  const index = [record];
  assert.deepEqual(searchDocuments(index, "名名"), [], "long names stay out of the ordinary index");
  const prepared = reads;
  assert.deepEqual(suggestSearchQueries(index, "ぜうず"), ["ぜうす"]);
  assert.deepEqual(suggestSearchQueries(index, "vandel"), ["vandal"]);
  assert.deepEqual(suggestSearchQueries(index, "とうつけ"), ["凍結"]);
  assert.deepEqual(suggestSearchQueries(index, "しぇえろ"), [long]);
  assert.deepEqual(suggestSearchQueries(index, "🦇のこわ"), ["🦇のこえ"]);
  assert.equal(reads, prepared, "another miss must not read the complete alias list again");
});

test("changing suggestion windows preserve transpositions, ranking and whole characters", () => {
  const records = [
    "世界のゼウス", "天とゼウス", "天とゼウナ", "世界のゼアズ", "🦇ゼウス", "ゼウス",
    "ぜうす", "ゼワス", "ぜうな", "ゼイズ", "まったく長い名前です", "超常",
  ].map((title, index) => ({ ...people[2], id: String(index), title }));
  assert.deepEqual(suggestSearchQueries(records, "ぜすう"), [
    "ゼウス", "天とゼウス", "🦇ゼウス", "世界のゼウス",
  ]);
  assert.deepEqual(suggestSearchQueries(records, "🦇ぜうず"), ["🦇ゼウス", "ゼウス", "ぜうな", "ゼイズ"]);
  assert.deepEqual(suggestSearchQueries(records, "ｾﾞｳｽﾞ", 3), ["ゼウス", "ぜうな", "ゼイズ"]);
});
