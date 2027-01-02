import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as archive from "../src/components/dream-chapter/dream-reading-archive-model.ts";
import {
  DREAM_CASES,
  DREAM_CAST_ROSTER,
  DREAM_GLOSSARY,
} from "../src/components/dream-chapter/dream-chapter-data.ts";
import {
  DREAM_AGENT_ADDITIONS,
  DREAM_CHRONICLE,
  DREAM_GLOSSARY_INDEX,
} from "../src/components/dream-chapter/dream-chapter-extra-data.ts";
const {
  buildReadingArchive,
  canonicalArchivePeople,
  matchesArchivePerson,
  matchesArchiveTerm,
  parseArchiveProgress,
  searchReadingArchive,
} = archive;

const events = [
  { no: 1, cast: ["最初の人"], text: "扉を開ける。", lines: "1" },
  { no: 2, cast: ["後の人"], text: "秘密の正体。", lines: "2" },
  { no: 3, cast: ["最初の人"], text: "未来の説明。", lines: "3" },
];
test("progress bounds all identities, evidence, search and counts", () => {
  const scoped = buildReadingArchive(events, ["扉", "秘密"], 1);
  assert.deepEqual(
    scoped.map((entry) => entry.name),
    ["最初の人", "扉"],
  );
  assert.equal(searchReadingArchive(scoped, "秘密").length, 0);
  assert.equal(searchReadingArchive(scoped, "未来").length, 0);
  assert.equal(scoped[0].evidence.length, 1);
  assert.equal(scoped[0].first, 1);
  assert.deepEqual(buildReadingArchive(events, ["扉"], 0), []);
});
test("lowering a reading boundary removes previously available evidence", () => {
  assert.equal(buildReadingArchive(events, [], 3)[0].evidence.length, 2);
  assert.equal(buildReadingArchive(events, [], 1)[0].evidence.length, 1);
});
test("corrupt, noninteger, foreign-version and out-of-bounds storage safely returns unread", () => {
  for (const raw of [null, "", "{", "null", "true", '"2"', "{}", "-1", "1.5", "99"])
    assert.equal(parseArchiveProgress(raw, 3), 0);
  assert.equal(parseArchiveProgress("2", 3), 2);
});

const component = readFileSync(
  new URL("../src/components/dream-chapter/dream-reading-archive.tsx", import.meta.url),
  "utf8",
);

test("archive restores the latest local range, retaining only explicit unsaved choices", () => {
  const key = archive.DREAM_READING_ARCHIVE_KEY;
  const values = new Map([
    [key, " 2 "],
    ["unrelated", "keep"],
  ]);
  const writes = [];
  let blocked = false;
  let readable = true;
  const storage = {
    getItem(name) {
      if (!readable) throw new Error("Denied");
      return values.get(name) ?? null;
    },
    setItem(name, value) {
      if (blocked) throw new Error("Quota");
      writes.push([name, value]);
      values.set(name, value);
    },
  };
  let getterBlocked = false;
  const window = Object.assign(new EventTarget(), { sessionStorage: {} });
  Object.defineProperty(window, "localStorage", {
    get() {
      if (getterBlocked) throw new Error("Denied");
      return storage;
    },
  });
  const notify = (name = key, area = storage) =>
    window.dispatchEvent(
      Object.assign(new Event("storage"), {
        key: name,
        storageArea: area,
        newValue: name === null ? null : "3",
      }),
    );
  const restore = () =>
    window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
  const state = [];
  let effect, choose;
  const render = (type, props) => {
    if (type === "select") choose = (value) => props.onChange({ target: { value } });
  };
  const modules = {
    react: {
      useId: () => "archive",
      useRef: (current) => ({ current }),
      useState(initial) {
        const index = state.push(initial) - 1;
        return [initial, (value) => (state[index] = value)];
      },
      useEffect: (mount) => (effect = mount),
    },
    "react/jsx-runtime": { jsx: render, jsxs: render },
    "./dream-chapter-data": { DREAM_CASES, DREAM_CAST_ROSTER, DREAM_GLOSSARY },
    "./dream-chapter-extra-data": { DREAM_AGENT_ADDITIONS, DREAM_CHRONICLE, DREAM_GLOSSARY_INDEX },
    "./dream-reading-archive-model": archive,
  };
  const exports = {};
  const compilerOptions = { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX };
  runInNewContext(ts.transpileModule(component, { compilerOptions }).outputText, {
    exports,
    window,
    localStorage: storage,
    require: (name) => modules[name],
  });
  exports.DreamReadingArchive();
  const dispose = effect();
  assert.deepEqual(state, [2, "", ""], "JSON whitespace does not indicate damage");
  getterBlocked = true;
  notify(null, window.sessionStorage);
  assert.deepEqual(state, [2, "", ""], "an unverifiable session clear cannot seal this range");
  restore();
  assert.equal(state[0], 0, "a blocked restore still seals the archive");
  getterBlocked = false;
  restore();
  values.set(key, "1");
  notify("unrelated");
  notify(key, {});
  assert.equal(state[0], 2, "ignore other keys and storage areas");
  notify();
  assert.equal(state[0], 1, "a delayed event cannot reopen later paragraphs");
  values.delete(key);
  notify();
  assert.deepEqual(state, [0, "", ""]);
  values.set(key, "{");
  notify();
  assert.match(state[2], /読み取れなかった/);
  values.set(key, "3");
  restore();
  assert.deepEqual(state, [3, "", ""], "a valid restoration clears the old warning");
  readable = false;
  restore();
  assert.equal(state[0], 0, "an unreadable range cannot expose previous evidence");
  assert.match(state[2], /保存できません/);
  readable = true;
  notify();
  assert.deepEqual(state, [3, "", ""]);
  values.delete(key);
  notify(null);
  assert.equal(state[0], 0);
  assert.deepEqual(writes, [], "restoring never writes a progress value");

  blocked = true;
  choose("1");
  values.set(key, "3");
  notify();
  restore();
  assert.equal(state[0], 1);
  assert.match(state[2], /保存できませんでした/);
  for (const refresh of [notify, restore]) {
    choose("7");
    values.set(key, "7");
    readable = false;
    refresh();
    assert.match(state[2], /保存できませんでした/);
    readable = true;
    refresh();
    assert.deepEqual(state, [7, "", ""]);
    values.set(key, "2");
    refresh();
    assert.equal(state[0], 2, "a confirmed choice no longer masks a narrower range");
  }
  choose("0");
  values.delete(key);
  notify();
  values.set(key, "{");
  restore();
  values.set(key, "3");
  notify();
  assert.equal(state[0], 0, "neither missing nor damaged data confirms an explicit zero");
  assert.match(state[2], /保存できませんでした/);
  blocked = false;
  choose("2");
  assert.match(state[2], /保存しました/);
  values.set(key, "0");
  notify();
  assert.deepEqual(state, [0, "", ""], "a later external change clears local confirmation");
  dispose();
  values.set(key, "1");
  notify();
  restore();
  assert.equal(state[0], 0);
  assert.deepEqual(writes, [[key, "2"]]);
  assert.equal(values.get("unrelated"), "keep");
});

test("archive evidence comes only from the actual CASE paragraphs", () => {
  assert.match(component, /chapter\.paragraphs\.map/);
  assert.match(component, /buildReadingArchive\(records,/);
  assert.doesNotMatch(component, /buildReadingArchive\(DREAM_CHRONICLE/);
  assert.doesNotMatch(component, /<img|portraitAlt|secondaryAlt/);
  assert.match(component, /dream-case-\$\{reference\(event.no\).chapter\}-paragraph-/);
});

test("shortened character names resolve to canonical entries without false-positive compound matches", () => {
  assert.deepEqual(
    canonicalArchivePeople([
      "東風谷慶弥",
      "夕夏",
      "暁夕夏",
      "東風谷 慶弥",
      "Dyna・Mite",
      "日縄 一希 / Dyna・Mite",
      "狗瓦",
      "狗瓦 雷",
      "博麗霊夢",
    ]),
    ["東風谷慶弥", "暁夕夏", "Dyna・Mite", "狗瓦", "博麗霊夢"],
  );

  // 主要人物の短縮呼称解決
  assert.equal(matchesArchivePerson("駆けつけた霊夢は怒りを向ける。", "博麗霊夢"), true);
  assert.equal(matchesArchivePerson("紫たちが境内を守る間に", "八雲紫"), true);
  assert.equal(matchesArchivePerson("魔理沙や妖夢たちも反撃を続けていた。", "霧雨魔理沙"), true);
  assert.equal(matchesArchivePerson("魔理沙や妖夢たちも反撃を続けていた。", "魂魄妖夢"), true);
  assert.equal(matchesArchivePerson("慶弥と夕夏は二手に分かれる。", "東風谷慶弥"), true);
  assert.equal(matchesArchivePerson("慶弥と夕夏は二手に分かれる。", "暁夕夏"), true);
  assert.equal(matchesArchivePerson("早苗が慶弥の前に飛び込んだ。", "東風谷早苗"), true);
  assert.equal(
    matchesArchivePerson("鈴仙が運んできた朝食と優曇華の弾幕。", "鈴仙・優曇華院・イナバ"),
    true,
  );
  assert.equal(matchesArchivePerson("永琳が掛けてくれた毛布。", "八意永琳"), true);
  assert.equal(matchesArchivePerson("永守が敵の動きを封じた。", "永守荘司"), true);
  assert.equal(
    matchesArchivePerson("レムノンは浪人・狗瓦へ切っ先を向ける。", "コードレムノン"),
    true,
  );
  assert.equal(matchesArchivePerson("レムノンは浪人・狗瓦へ切っ先を向ける。", "狗瓦"), true);
  assert.equal(matchesArchivePerson("芽依から奪われた十二枚の札。", "博麗芽依"), true);

  // 一般語・色名・建物名・術名・カタカナ複合語への誤爆防止ガード
  assert.equal(matchesArchivePerson("紫の蝶が舞う廃墟の街", "八雲紫"), false);
  assert.equal(matchesArchivePerson("通ってきた扉は紫の粒子となって消え", "八雲紫"), false);
  assert.equal(matchesArchivePerson("その鼻先で紫の波動が消え", "八雲紫"), false);
  assert.equal(
    matchesArchivePerson(
      "ベルベットルームでシエルを迎え、マキャベルと対峙し、ベルトを砕く。",
      "ベル",
    ),
    false,
  );
  assert.equal(matchesArchivePerson("過去の記憶に現れるベルの言葉", "ベル"), true);
  assert.equal(
    matchesArchivePerson(
      "永守邸にも襲いかかり、永守亭の中庭に銃声が響き、永守組が動く。",
      "永守荘司",
    ),
    false,
  );
  assert.equal(matchesArchivePerson("七星剣と凶星・幻想郷が終わる日、星熊勇儀", "寅丸星"), false);
  assert.equal(matchesArchivePerson("宙から落下したにとりと宇宙の闇", "音澄宙"), false);
  assert.equal(matchesArchivePerson("文々。新聞の文字と文化", "射命丸文"), false);

  // 複合スラッシュ用語および英字索引語の照合
  assert.equal(
    matchesArchiveTerm(
      "未完成の『ノクスドライバー』と虚無の力を秘めた『ヴォイドカプセム』が並んでいた。",
      "ノクスドライバー / ヴォイドカプセム",
    ),
    true,
  );
  assert.equal(
    matchesArchiveTerm("培養ポッドの傍らに立つクロク。", "ノクスドライバー / ヴォイドカプセム"),
    false,
  );
  assert.equal(matchesArchiveTerm("重加速とクロックアップで圧倒する。", "CLOCK UP"), true);

  // buildReadingArchive + searchReadingArchive との結合動作（本文未出の正式名での検索ヒットと未読封印）
  const sampleParagraphs = [
    {
      no: 1,
      cast: ["博麗霊夢", "八雲紫"].filter((name) =>
        matchesArchivePerson("博麗神社では霊夢と紫が敵を迎え撃つ。", name),
      ),
      text: "博麗神社では霊夢と紫が敵を迎え撃つ。",
      lines: "",
    },
    {
      no: 2,
      cast: ["霧雨魔理沙"].filter((name) =>
        matchesArchivePerson("上空から魔理沙が駆けつける。", name),
      ),
      text: "上空から魔理沙が駆けつける。",
      lines: "",
    },
  ];
  const atFirst = buildReadingArchive(sampleParagraphs, [], 1);
  assert.deepEqual(
    atFirst.map((entry) => entry.name),
    ["博麗霊夢", "八雲紫"],
  );
  assert.deepEqual(
    searchReadingArchive(atFirst, "霊夢").map((entry) => entry.name),
    ["博麗霊夢", "八雲紫"],
  );
  assert.deepEqual(
    searchReadingArchive(atFirst, "博麗霊夢").map((entry) => entry.name),
    ["博麗霊夢"],
  );
  assert.deepEqual(
    searchReadingArchive(atFirst, "八雲紫").map((entry) => entry.name),
    ["八雲紫"],
  );
  assert.equal(searchReadingArchive(atFirst, "魔理沙").length, 0);
});

test("integrated Case 0-6 dataset respects spoiler boundaries and resolves names and terms", () => {
  const people = canonicalArchivePeople([
    ...DREAM_CHRONICLE.flatMap((event) => [...event.cast]),
    ...DREAM_CAST_ROSTER.map((person) => person.name),
    ...DREAM_AGENT_ADDITIONS.map((agent) => agent.name),
  ]);
  const paragraphs = DREAM_CASES.flatMap((chapter) =>
    chapter.paragraphs.map((text, index) => ({ chapter: chapter.no, paragraph: index + 1, text })),
  );
  const records = paragraphs.map((item, index) => ({
    no: index + 1,
    case: item.chapter,
    title: { text: `CASE ${item.chapter}・第${item.paragraph}段落`, lines: "" },
    place: "",
    cast: people.filter((name) => matchesArchivePerson(item.text, name)),
    text: item.text,
    lines: "",
  }));
  const terms = [
    ...new Set([
      ...DREAM_GLOSSARY.map((entry) => entry.term),
      ...DREAM_GLOSSARY_INDEX.map((entry) => entry.term),
    ]),
  ];

  // Case 0・第1段落（P1）: 「ベルベットルーム」「紫の蝶」でベルや八雲紫がフライング開放されない
  const atP1 = buildReadingArchive(records, terms, 1);
  assert.equal(
    atP1.some((entry) => entry.name === "ベル"),
    false,
  );
  assert.equal(
    atP1.some((entry) => entry.name === "八雲紫"),
    false,
  );

  // 本文に直接登場しない「ベル」が「ベルベットルーム」「マキャベル」「ベルト」で誤開放されない
  const full = buildReadingArchive(records, terms, records.length);
  assert.equal(
    full.some((entry) => entry.kind === "人物" && entry.name === "ベル"),
    false,
  );
  const machiavel = full.find((entry) => entry.kind === "人物" && entry.name === "マキャベル");
  assert.ok(machiavel);
  assert.equal(machiavel.first, 6);

  // Case 5・第30段落（P45）時点ではセブン・CLOCK UPが開放済だが、万津莫（P51）や後半クライマックス勢は未開放
  const atP45 = buildReadingArchive(records, terms, 45);
  assert.equal(
    atP45.some((entry) => entry.name === "セブン"),
    true,
  );
  assert.equal(
    atP45.some((entry) => entry.name === "CLOCK UP"),
    true,
  );
  assert.equal(
    atP45.some((entry) => entry.name === "万津莫"),
    false,
  );
  assert.equal(
    atP45.some((entry) => entry.name === "音澄宙"),
    false,
  );
  assert.equal(
    atP45.some((entry) => entry.name === "コードレムノン"),
    false,
  );
  assert.equal(
    atP45.some((entry) => entry.name === "アグノストゴアナイトメア"),
    false,
  );
  assert.equal(
    atP45.some((entry) => entry.name === "ノクスドライバー / ヴォイドカプセム"),
    false,
  );

  // 1月2日版の人物は、あらすじで名が出る段落から開放する。
  for (const [name, first] of [["ニヒル", 91], ["ペルソナ・ノクス", 100], ["ジーク", 103], ["ジョーカー", 105]]) {
    const before = buildReadingArchive(records, terms, first - 1);
    assert.ok(!before.some((entry) => entry.name === name), name);
    assert.equal(full.find((entry) => entry.kind === "人物" && entry.name === name)?.first, first, name);
  }

  // 全106段落での短縮名と用語集・索引語の解決を検証
  if (DREAM_CASES[5].paragraphs.length >= 46) {
    assert.equal(records.length, 106);
    for (const expectedPerson of [
      "博麗霊夢",
      "八雲紫",
      "霧雨魔理沙",
      "魂魄妖夢",
      "東風谷慶弥",
      "暁夕夏",
      "東風谷早苗",
      "永守荘司",
      "狗瓦",
      "博麗芽依",
      "音澄宙",
      "万津莫",
      "コードレムノン",
    ]) {
      assert.ok(
        searchReadingArchive(full, expectedPerson).some((entry) => entry.name === expectedPerson),
        `expected person ${expectedPerson} in full archive`,
      );
    }
    for (const expectedTerm of [
      "ブラックケース",
      "アルフィクト",
      "アグノストゴアナイトメア",
      "十二神将",
      "CODE",
      "デュアルメアカプセム",
      "ノクスドライバー / ヴォイドカプセム",
      "CLOCK UP",
      "サードアイ",
    ]) {
      assert.ok(
        searchReadingArchive(full, expectedTerm).some((entry) => entry.name === expectedTerm),
        `expected term ${expectedTerm} in full archive`,
      );
    }
  }
});
