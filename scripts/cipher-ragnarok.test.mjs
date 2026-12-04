import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";
import {
  CIPHER_RAGNAROK_CALLS,
  CIPHER_RAGNAROK_CHAPTERS,
  CIPHER_RAGNAROK_PROFILE_TEXT,
  CIPHER_RAGNAROK_SECTIONS,
  CIPHER_RAGNAROK_SPECS,
  CIPHER_RAGNAROK_STATS,
  CIPHER_RAGNAROK_TITLES,
  cipherRagnarokChapter,
  cipherRagnarokRecord,
  cipherRagnarokSection,
} from "../src/lib/cipher-ragnarok-profile.ts";
import { dossierImage, dossierImageSources } from "../src/lib/dossier-images.ts";
import { nameWords } from "../src/lib/name-break-rules.js";
import { compoundSeams, isPhrase } from "../src/lib/compound-seams.ts";
import {
  rexonanceEntries,
  rexonanceEntryHeading,
  rexonanceSection,
} from "../src/lib/rexonance-profile.ts";

// Owner (2026-12-04): 「リュシアンのキャラクターページに仮面ライダーサイファー
// ラグナロクを追加。」, with the record's text and two pictures. The text is
// stored as supplied (src/lib/cipher-ragnarok-profile.ts) and the file's third
// form record reads every line from it.
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const publicFile = (path) => new URL(`../public${path}`, import.meta.url);
const sharp = createRequire(import.meta.url)("sharp");

const RAGNAROK = "サイファー\u3000ラグナロク";
const GUN_UNIFIED = "サイファー\u3000ラグナロク・ガン・ユニファイド";
const CHAPTERS = [
  "他形態・他システムとの性能比較",
  "変身システム・統合演算機構",
  "装甲・外観",
  "専用兵装：ラグナロクキャノン",
  "能力",
];

function riderDossiers() {
  const path = "src/components/world/rider-page.tsx";
  const file = ts.createSourceFile(path, read(path), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const declaration = file.statements
    .filter(ts.isVariableStatement)
    .flatMap((statement) => [...statement.declarationList.declarations])
    .find((item) => item.name.getText(file) === "RIDER_DOSSIERS");
  assert.ok(declaration?.initializer);
  const exports = {};
  runInNewContext(
    ts.transpileModule(`exports.value = ${declaration.initializer.getText(file)}`, {
      compilerOptions: { module: ts.ModuleKind.CommonJS },
    }).outputText,
    {
      exports,
      REX_LOI: {},
      REXONANCE_CALLS: [],
      FINAL_STAGE_ENTER_ASSETS: [],
      rexonanceSection,
      rexonanceEntries,
      rexonanceEntryHeading,
      CIPHER_RAGNAROK_CALLS,
      CIPHER_RAGNAROK_CHAPTERS,
      CIPHER_RAGNAROK_STATS,
      cipherRagnarokRecord,
      cipherRagnarokSection,
    },
  );
  return exports.value;
}
// Values made in the vm context carry its prototypes: compare plain copies.
const plain = (value) => JSON.parse(JSON.stringify(value));

test("the stored record is the owner's text, character for character", () => {
  // SHA-256 of the owner's message from its first title to its last line,
  // without the ornament line and the indent before the call lines.
  assert.equal(
    createHash("sha256").update(CIPHER_RAGNAROK_PROFILE_TEXT).digest("hex"),
    "ac7f3dbe8c155b40c85985cfd9de657ffa28cc9a5ab299a5a7f0acc21c40b6c2",
  );
  assert.equal([...CIPHER_RAGNAROK_PROFILE_TEXT].length, 9957);
});

test("the names, the call and the spec table read as the owner wrote them", () => {
  assert.deepEqual(CIPHER_RAGNAROK_TITLES, [`仮面ライダー${RAGNAROK}`, `仮面ライダー${GUN_UNIFIED}`]);
  assert.deepEqual(CIPHER_RAGNAROK_CALLS, [
    "CIPHER IN！",
    "OVER of RAGNAROK！",
    "REXONANCE！",
    "ABYSS GO！ABYSS GO！AND…",
    "OUT VERSE！RAGNAROK！",
  ]);
  assert.deepEqual(
    CIPHER_RAGNAROK_SPECS.map(({ label, value }) => `${label}：${value}`),
    [
      "身長：228.8cm",
      "体重：158.8kg",
      "パンチ力：388.8+t",
      "キック力：388.8+t",
      "ジャンプ力：5000.0m",
      "走力：0.008s／100m",
      "演算：300000TOPS／768Core『SPECTRE RAGNAROK』",
      "認証・供給：『REALITY ROOT』／『YGGDRASIL BUS』",
      "装甲素材：『ASTRA-17 Ultra』＆『マスターピース』固形金属ハイブリッド装甲",
      "EMP：18888E",
    ],
  );
  // The record's stats: the six rows every rider record names in English, the
  // others under the owner's own label; every value untouched.
  assert.deepEqual(
    CIPHER_RAGNAROK_STATS.map((row) => row.dt),
    ["HEIGHT", "WEIGHT", "PUNCH", "KICK", "JUMP", "100m", "演算", "認証・供給", "装甲素材", "EMP"],
  );
  assert.deepEqual(
    CIPHER_RAGNAROK_STATS.map((row) => row.dd),
    CIPHER_RAGNAROK_SPECS.map((row) => row.value),
  );
  // A row that names a system in full takes the sheet's whole width.
  assert.deepEqual(
    CIPHER_RAGNAROK_STATS.filter((row) => row.wide).map((row) => row.dt),
    ["演算", "認証・供給", "装甲素材"],
  );
});

test("every chapter and entry is kept, in the owner's order", () => {
  assert.deepEqual(
    CIPHER_RAGNAROK_SECTIONS.map((section) => section.title),
    ["概要", ...CHAPTERS, "必殺技"],
  );
  assert.deepEqual(CIPHER_RAGNAROK_CHAPTERS, CHAPTERS);
  assert.equal(cipherRagnarokSection("概要").length, 5);
  // A heading as the owner writes it, without its brackets.
  const heading = (entry) => (entry.note ? `${entry.name}（${entry.note}）` : entry.name);
  assert.deepEqual(
    Object.fromEntries([...CHAPTERS, "必殺技"].map((title) => [title, cipherRagnarokRecord(title).map(heading)])),
    {
      "他形態・他システムとの性能比較": [
        "1. 旧サイファー系統（通常／ブラックサイト）からの次元的跳躍",
        "2. 他ライダー最強形態群を凌駕する基礎諸元",
        "3. ディルクルム、および神域『レクソナンスサーガ』との対比",
      ],
      "変身システム・統合演算機構": [
        "エクスサーガドライバー ＆ ラグナロクコア",
        "SPECTRE RAGNAROK ＆ REALITY ROOT（4系統耐ビザンチン障害分散合意機構）",
        "YGGDRASIL BUS",
      ],
      "装甲・外観": ["ASTRA-17 Ultra ＆ マスターピース固形金属ハイブリッド装甲"],
      // The chapter opens with its own description, which has no heading.
      "専用兵装：ラグナロクキャノン": ["", "ガン・ユニファイド"],
      "能力": ["TERMINAL INVERSE", "RAGNAROK CANNON", "FORTRESS"],
      "必殺技": ["サイファーランザー", "サイファーボーダー", "フィナーレ・ラグナロク"],
    },
  );
  // The one heading with a parenthesis of its own keeps it apart from the
  // name: the record sets it as a line under the name.
  assert.deepEqual(
    [...CHAPTERS, "必殺技"]
      .flatMap((title) => cipherRagnarokRecord(title))
      .filter((entry) => entry.note !== undefined)
      .map(({ name, note }) => [name, note]),
    [["SPECTRE RAGNAROK ＆ REALITY ROOT", "4系統耐ビザンチン障害分散合意機構"]],
  );
  // Each finisher opens with its call lines, as supplied.
  assert.deepEqual(
    cipherRagnarokRecord("必殺技").map((entry) => entry.body.split("\n\n")[0]),
    ["『CIPHER RUNZOR！』", "『LASER ON！』\n『CIPHER BORDER！』", "『FINALE RAGNAROK！』"],
  );
});

test("no line of a chapter is lost or moved between the text and the record", () => {
  const heading = /^(?:『 .+ 』(?:（.+）)?|\d+\. .+|⬛︎ ?.+)$/;
  for (const { title, body } of CIPHER_RAGNAROK_SECTIONS) {
    if (title === "概要") {
      assert.deepEqual(cipherRagnarokSection(title), body.split("\n").filter(Boolean));
      continue;
    }
    const lines = body.split("\n").filter(Boolean);
    const { lead, entries } = cipherRagnarokChapter(title);
    const headings = lines.filter((line) => heading.test(line));
    assert.equal(headings.length, entries.length, title);
    headings.forEach((line, index) => {
      const { name, note } = entries[index];
      const written = note ? `${name}（${note}）` : name;
      const forms = [`『 ${name} 』${note ? `（${note}）` : ""}`, written, `⬛︎${written}`, `⬛︎ ${written}`];
      assert.ok(forms.includes(line), line);
    });
    assert.deepEqual(
      [lead, ...entries.map((entry) => entry.body)].join("\n").split("\n").filter(Boolean),
      lines.filter((line) => !heading.test(line)),
      title,
    );
    // A text keeps the owner's own blank lines and gains none at its ends.
    for (const text of [lead, ...entries.map((entry) => entry.body)]) assert.equal(text, text.trim());
  }
});

test("リュシアン's file shows ラグナロク as its third form record, read from the stored text", () => {
  const cipher = plain(riderDossiers().find((rider) => rider.id === "cipher"));
  assert.deepEqual(
    cipher.forms.map((form) => form.name),
    ["サイファー", "サイファー・ブラックサイト", RAGNAROK],
  );
  // The announcement card is replaced by the record itself.
  assert.equal(cipher.sealedForm, undefined);
  const form = cipher.forms[2];
  // The names are the owner's two titles without the 仮面ライダー prefix.
  assert.deepEqual(
    [form.name, ...form.gallery.map((look) => look.name)],
    [RAGNAROK, ...CIPHER_RAGNAROK_TITLES.map((title) => title.replace(/^仮面ライダー/, ""))],
  );
  // The switcher keeps the label the form had while it was sealed.
  assert.equal(form.pill, "ラグナロク");
  assert.equal(form.system, "エクスサーガドライバー × ラグナロクコア");
  assert.equal(form.sub, undefined);
  assert.deepEqual(form.calls, CIPHER_RAGNAROK_CALLS);
  assert.deepEqual(form.overview, cipherRagnarokSection("概要"));
  assert.deepEqual(form.stats, CIPHER_RAGNAROK_STATS);
  // Every chapter under its own title, in order; the finishers last.
  assert.deepEqual([...new Set(form.abilities.map((entry) => entry.group))], CHAPTERS);
  assert.deepEqual(
    form.abilities.map(({ group: _group, tone: _tone, ...entry }) => entry),
    plain(CHAPTERS.flatMap((title) => cipherRagnarokRecord(title))),
  );
  assert.ok(form.abilities.every((entry) => entry.tone === "var(--rider-tone)"));
  assert.deepEqual(form.finishers, plain(cipherRagnarokRecord("必殺技")));
  assert.equal(form.arsenal, undefined);

  const page = read("src/components/world/rider-page.tsx");
  assert.match(page, /form\.pill \?\?\s*\(samePickupName \? form\.sub : undefined\) \?\?/);
  assert.match(page, /extraForms:\s*form\.gallery \?\?/);
  // The first record's gallery shows every look of the file.
  assert.match(page, /rider\.forms\.flatMap\(\(candidate\) => candidate\.gallery \?\? \[candidate\]\)/);
  // An entry without a name (a chapter's opening text) draws no empty heading.
  const stub = read("src/components/world/manager-stub.tsx");
  assert.match(stub, /\{!a\.name \? null : a\.group \? \(/);
  // A chapter's entry: its name, then the heading's parenthesis on its own line.
  assert.match(
    stub,
    /<h4>\s*<EntryName value=\{a\.name\} \/>\s*\{a\.note \? \(\s*<small className="form-pickup-note">（\{a\.note\}）<\/small>\s*\) : null\}\s*<\/h4>/,
  );
  // The card's strip and the record's sheet both mark their long rows.
  assert.match(
    stub,
    /<dl className="form-pickup-spec" aria-label="スペック">\s*\{stats\.map\(\(s\) => \(\s*<div key=\{s\.dt\} data-wide=\{s\.wide \? "true" : undefined\}>/,
  );
  assert.equal(stub.match(/<div key=\{s\.dt\} data-wide=\{s\.wide \? "true" : undefined\}>/g).length, 2);
});

test("the record's headings wrap at their words on a phone", () => {
  const stub = read("src/components/world/manager-stub.tsx");
  // A name's seams first. A word that reads as a phrase wraps between its
  // phrases (the reader's own rule); any other word is set as strings, a
  // <wbr> at each joint, so the phrase pass holds its units as it does for
  // DisplayName and a one-word name keeps that markup exactly.
  assert.match(
    stub,
    /function EntryName\(\{ value \}: \{ value: string \}\) \{[\s\S]*?nameWords\(value\)\.map\([\s\S]*?\{isPhrase\(word\.text\) \? \(\s*<PhrasedText text=\{word\.text\} \/>\s*\) : \(\s*compoundSeams\(word\.text\)\.flatMap\(\(piece, at\) =>\s*at \? \[<wbr key=\{`joint-\$\{at\}`\} \/>, piece\] : \[piece\],\s*\)\s*\)\}/,
  );
  // A compound's joints: between a kanji word and a katakana word.
  assert.deepEqual(compoundSeams("マスターピース固形金属ハイブリッド装甲"), ["マスターピース", "固形金属", "ハイブリッド装甲"]);
  // A one-kanji prefix, a two-kanji ending and a two-letter katakana word
  // belong to the word beside them.
  for (const whole of ["旧サイファー系統", "ハイブリッド装甲", "コア出力制御", "トランスフォーム", "次元的跳躍", "TERMINAL INVERSE", ""])
    assert.deepEqual(compoundSeams(whole), [whole]);
  // A name with hiragana is a phrase: it wraps between its phrases only.
  // (Chrome's balanced wrapping took the joint and set 2. 他ライダー alone
  // on the first line.)
  assert.deepEqual(compoundSeams("他ライダー最強形態群"), ["他ライダー", "最強形態群"]);
  assert.deepEqual(compoundSeams("他ライダー最強形態群を凌駕する基礎諸元"), ["他ライダー最強形態群を凌駕する基礎諸元"]);

  // PhrasedText's rule, read from the reader module.
  const literal = read("src/components/world/dossier-reader.tsx").match(/const PHRASE_SEAM =\s*(\/.+\/gu);/)?.[1];
  assert.ok(literal);
  const phraseSeam = new RegExp(literal.slice(1, literal.lastIndexOf("/")), "gu");
  const phrases = (text) => text.replace(phraseSeam, "$1\n").split("\n");
  const pieces = (name) =>
    nameWords(name).map((word) => (isPhrase(word.text) ? phrases(word.text) : compoundSeams(word.text)));
  const names = CHAPTERS.flatMap((title) => cipherRagnarokRecord(title)).map((entry) => entry.name);
  // Nothing is added or dropped: the pieces are the name.
  for (const name of names) assert.equal(pieces(name).flat().join(""), name);
  const at = (start) => pieces(names.find((name) => name.startsWith(start)));
  // 甲 stood alone on a 390px phone: the armour's name had no break at all.
  assert.deepEqual(at("ASTRA-17"), [["ASTRA-17 Ultra ＆ マスターピース", "固形金属", "ハイブリッド装甲"]]);
  assert.deepEqual(at("2. "), [["2. 他ライダー最強形態群を", "凌駕する基礎諸元"]]);
  // A prefix (旧) and a two-kanji ending (系統) stay on their word.
  assert.deepEqual(at("1. "), [["1. 旧サイファー系統（通常／"], ["ブラックサイト）からの", "次元的跳躍"]]);
  // Over Zeztz Custom's grouped names are single words: one piece each and no
  // phrase, so their markup is the string DisplayName gave them.
  const others = riderDossiers()
    .filter((rider) => rider.id !== "cipher")
    .flatMap((rider) => rider.forms.flatMap((form) => form.abilities ?? []))
    .filter((entry) => entry.group);
  assert.equal(others.length, 10);
  for (const { name } of others) {
    assert.deepEqual(pieces(name), [[name]]);
    assert.equal(isPhrase(name), false, name);
  }

  // The chapter headings, the full-width entries and the note's own line, on
  // the records that have no theme of their own (Over Zeztz Custom has one).
  const cinema = read("src/styles-pickup-cinema.css");
  const scope =
    /html\[data-mode="world"\]\s+\.form-pickup:not\(\[data-form-theme\]\)\s+\.form-pickup-dialog\.form-pickup-dialog:not\(\.is-rexonance-dialog, \.fst-pickup-dialog\)\s+\.form-pickup-sections\s+> section\.is-ability\s+/
      .source;
  assert.match(cinema, new RegExp(`${scope}> h3\\.form-pickup-group \\{[^}]*grid-column: 1 \\/ -1;[^}]*border-left: 4px solid var\\(--group-tone, var\\(--pc-lock\\)\\);`));
  assert.match(cinema, new RegExp(`${scope}> \\.is-grouped \\{\\s*grid-column: 1 \\/ -1;`));
  assert.match(cinema, new RegExp(`${scope}> \\.is-grouped\\s+> h4 \\{[^}]*font-size: clamp\\(17px, 1\\.45vw, 19px\\);[^}]*overflow-wrap: anywhere;`));
  assert.match(cinema, new RegExp(`${scope}> \\.is-grouped\\s+> h4\\s+> \\.form-pickup-note \\{[^}]*display: block;[^}]*font-size: 13px;[^}]*word-break: keep-all;`));
  // 19 characters at 13px fit a 320px phone's column; at the name's 17px they did not.
  assert.ok([..."（4系統耐ビザンチン障害分散合意機構）"].length * 13 < 260);

  // The long rows of the card's strip and of the record's sheet: each takes
  // the whole width, and so does every row after it.
  const zenith = read("src/styles-dossier-zenith.css");
  assert.match(
    zenith,
    /\.form-pickup-record\s+\.form-pickup-spec\s+> div\[data-wide\]:nth-child\(n\):nth-child\(n\):nth-child\(n\),[\s\S]{0,300}?\.form-pickup-record\s+\.form-pickup-spec\s+> div\[data-wide\]\s+~ div:nth-child\(n\):nth-child\(n\):nth-child\(n\) \{\s*grid-column: 1 \/ -1;/,
  );
  assert.match(
    zenith,
    /@media \(min-width: 1500px\) \{\s*html\[data-family="dossier"\]\s+main\.manager-page\.manager-page\.manager-page\s+\.form-pickup-record\s+\.form-pickup-spec:has\(> div\[data-wide\]\):has\(> div:nth-child\(8\)\) \{\s*grid-template-columns: repeat\(3, minmax\(0, 1fr\)\);/,
  );
  assert.match(
    zenith,
    /\.form-pickup-stats\s+> div\[data-wide\]:nth-child\(n\):nth-child\(n\):nth-child\(n\),[\s\S]{0,400}?\.form-pickup-stats\s+> div\[data-wide\]\s+~ div:nth-child\(n\):nth-child\(n\):nth-child\(n\) \{\s*grid-column: 1 \/ -1;/,
  );
  // Three short figures a row on a wide record (four would leave two cells open).
  assert.match(
    zenith,
    /\.form-pickup-stats:has\(> div\[data-wide\]\):has\(> div:nth-child\(8\)\) \{\s*grid-template-columns: repeat\(3, minmax\(0, 1fr\)\);/,
  );
});

test("the two pictures are delivered at 1280 x 1920 like the other form art", async () => {
  const cipher = plain(riderDossiers().find((rider) => rider.id === "cipher"));
  const sources = ["/rider-cipher-ragnarok.jpeg", "/rider-cipher-ragnarok-gun-unified.jpeg"];
  assert.equal(cipher.forms[2].img, sources[0]);
  assert.deepEqual(
    cipher.forms[2].gallery.map((look) => look.img),
    sources,
  );
  for (const source of sources) {
    assert.ok(dossierImageSources.includes(source), source);
    const delivery = dossierImage(source).srcSet;
    assert.equal(delivery, source.replace(/\.jpeg$/, "-delivery.webp"));
    for (const path of [source, delivery]) {
      assert.ok(existsSync(publicFile(path)), path);
      const { width, height } = await sharp(readFileSync(publicFile(path))).metadata();
      assert.deepEqual([width, height], [1280, 1920], path);
    }
  }
});

test("the site search finds the file by the new form's names", () => {
  const search = read("src/components/search/search-data.ts");
  const record = search.slice(search.indexOf('id: "rider-cipher"'), search.indexOf('id: "system-extreme-01"'));
  for (const keyword of [RAGNAROK, GUN_UNIFIED, "エクスサーガドライバー × ラグナロクコア"])
    assert.ok(record.includes(`"${keyword}"`), keyword);
});
