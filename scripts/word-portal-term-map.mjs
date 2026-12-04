#!/usr/bin/env node
// 言葉の覗き穴: print the name → record table the portal marks, for the owner
// to confirm (batch 1: people; batch 2: places, glossary terms, forms, and the
// other surfaces). Everything is read from the site's own data and the
// portal's own rules (word-portal-terms.ts, word-portal-text.ts); the notes on
// what is not marked are this script's.
//   node scripts/word-portal-term-map.mjs [--out=<path>]
import { readFileSync, writeFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import {
  WORLD_BRIEF,
  WORLD_CAST_ROSTER,
  WORLD_EPISODE_NOTES,
  WORLD_GLOSSARY,
  WORLD_LOCATIONS,
} from "../src/components/world/world-annex-data.ts";
import { wordPortalDossierPart, wordPortalPart } from "../src/lib/word-portal-records.ts";

/** A dossier module's own data: TSX transpiled, every import read as nothing. */
function dossierData(path) {
  const nothing = new Proxy(function () {}, {
    get: (_, key) => (key === Symbol.toPrimitive ? () => "" : nothing),
    apply: () => nothing,
    construct: () => nothing,
  });
  const exports = {};
  runInNewContext(
    ts.transpileModule(readFileSync(new URL(`../${path}`, import.meta.url), "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
    }).outputText,
    { exports, require: () => nothing },
  );
  return exports;
}
const STUB = dossierData("src/components/world/manager-stub.tsx");
const DOSSIERS = [
  ["/managers/rex-loi", STUB.REX_LOI],
  ["/managers/shuza", STUB.SHUZA],
  ["/managers/reemu", STUB.REEMU],
  ["/managers/opus", STUB.OPUS],
  ["/managers/zeus", STUB.ZEUS],
  [
    "/characters/yoake-mamori",
    { sections: dossierData("src/components/world/yoake-mamori-data.ts").YOAKE_MAMORI_SECTIONS },
  ],
  ["/characters/dante", { sections: dossierData("src/components/world/dante-data.ts").DANTE_SECTIONS }],
];
import { WORD_PORTAL_ALL, wordPortalHref } from "../src/lib/word-portal-terms.ts";
import { wordPortalRecord } from "../src/lib/word-portal-text.ts";
import {
  WORD_PORTAL_FORMS_EXCLUDED,
  WORD_PORTAL_FORMS_UNREACHABLE,
} from "../src/lib/word-portal-forms.generated.ts";

const KIND = { person: "人物", place: "場所", term: "用語", form: "フォーム" };
const SOURCE = {
  person: (term) => `WORLD_CAST_ROSTER「${term.key}」.to`,
  place: (term) => `WORLD_LOCATIONS「${term.name}」`,
  term: (term) => `WORLD_GLOSSARY「${term.name}」`,
  form: (term) => `FORM_ARCHIVE_FORMS「${term.key.split("-").slice(1).join("-")}」`,
};
const HEAD = {
  "/riders/": "ライダー資料の人物資料（変身前の写真・名前・# 二つ名・台詞）",
  "/managers/": "六詠資料の人物資料（写真・名前・# 肩書き・台詞）",
  "/characters/": "人物ページの写真と名前（軽い見出し）",
};
const headOf = (term) => {
  if (term.kind === "place") return "名前の札（文字だけ）と、舞台の欄の説明文";
  if (term.kind === "term") return "用語の札（文字だけ）と、用語集の本文の最初の段落";
  if (term.kind === "form") return "フォームアーカイブのサムネイル写真とフォーム名";
  if (term.key === "chigiri") return "レディックの資料の相棒記録（写真・名前・肩書き・タグ）";
  return Object.entries(HEAD).find(([prefix]) => term.to.startsWith(prefix))?.[1] ?? "";
};
// Where a go lands, as word-portal-heads.ts sends it: a partner is filed under
// 関連記録, a 六詠 file opens on its person part (wordPortalRouteHash); a place,
// a term or a form at its own anchor (wordPortalHref).
const landing = (term) =>
  term.key === "chigiri"
    ? `${term.to}#identity-records`
    : term.kind === "person" && term.to.startsWith("/managers/")
      ? `${term.to}#dossier-profile`
      : wordPortalHref(term);

/** A register's entries as [label, parts of its paragraphs] (the label names the entry, not a paragraph). */
const entries = (list) => list.map(([label, parts]) => [label, parts, true]);

/** Every surface the portal marks: [label of the record, its paragraphs' parts, one label per entry]. */
const SURFACES = [
  {
    name: "/world のエピソードの記録と /world/ep/01〜06 のあらすじ（同じ位置）",
    records: WORLD_EPISODE_NOTES.map((episode) => [
      `EP.${episode.no}`,
      wordPortalRecord(episode.synopsis),
    ]),
  },
  {
    name: "/world/ep/01〜05 の次回予告",
    records: entries(
      WORLD_EPISODE_NOTES.slice(0, -1).map((episode, index) => [
        `/world/ep/${episode.no} の次回予告`,
        [wordPortalRecord(WORLD_EPISODE_NOTES[index + 1].synopsis)[0]],
      ]),
    ),
  },
  {
    name: "用語集",
    records: entries(
      WORLD_GLOSSARY.map((entry) => [
        `用語集「${entry.term}」`,
        entry.body.map((paragraph) => wordPortalPart("glossary", paragraph)),
      ]),
    ),
  },
  {
    name: "世界と組織",
    records: entries(
      WORLD_BRIEF.map((entry) => [
        `世界と組織「${entry.name}」`,
        entry.body.map((paragraph) => wordPortalPart("brief", paragraph)),
      ]),
    ),
  },
  {
    name: "舞台",
    records: entries(
      WORLD_LOCATIONS.map((place) => [`舞台「${place.name}」`, [wordPortalPart("locations", place.text)]]),
    ),
  },
  {
    name: "資料の本文",
    records: entries(
      DOSSIERS.map(([path, profile]) => [
        `${path} の資料本文`,
        profile.sections.flatMap((section) =>
          section.body.map((paragraph) => wordPortalDossierPart(profile.sections, path, paragraph)),
        ),
      ]),
    ),
  },
  {
    name: "人物一覧",
    records: entries(
      WORLD_CAST_ROSTER.flatMap((entry) => [
        [
          `人物一覧「${entry.name}」の生死の記録`,
          entry.death
            ? [entry.death.incident, ...(entry.death.later ? [entry.death.later] : [])].map((text) =>
                wordPortalPart("cast", text, entry.id),
              )
            : [],
        ],
        [
          `人物一覧「${entry.name}」のプロフィール`,
          entry.profile
            .filter((item) => !item.by)
            .map((item) => wordPortalPart("cast", item.text, entry.id)),
        ],
      ]),
    ),
  },
];

const marks = new Map(WORD_PORTAL_ALL.map((term) => [term.key, []]));
const counts = new Map(SURFACES.map((surface) => [surface.name, 0]));
const kinds = { person: 0, place: 0, term: 0, form: 0 };
for (const surface of SURFACES)
  for (const [label, record, entry] of surface.records)
    record.forEach((parts, index) =>
      parts.marks.forEach((term) => {
        if (!term) return;
        const where = entry ? label : `${label} ¶${index + 1}`;
        if (!marks.get(term.key).includes(where)) marks.get(term.key).push(where);
        counts.set(surface.name, counts.get(surface.name) + 1);
        kinds[term.kind] += 1;
      }),
    );

const lines = [
  "# 言葉の覗き穴 — 名前と行き先の対応表（コードから生成）",
  "",
  "生成: `node scripts/word-portal-term-map.mjs`。元データ: 人物一覧（WORLD_CAST_ROSTER）の `to`、舞台（WORLD_LOCATIONS）、用語集（WORLD_GLOSSARY）、フォームアーカイブの一覧（FORM_ARCHIVE_FORMS、行き先が一つのものだけ）。",
  "各記録で最初に出てくる、データと同じ書き方のひとまとまりの語にだけ印を付けます。",
  "",
  "## 印を付ける名前",
  "",
  "| 種類 | 名前 | 行き先 | 出典 | 覗き穴に映るもの | 印の位置 |",
  "|---|---|---|---|---|---|",
  ...WORD_PORTAL_ALL.filter((term) => marks.get(term.key).length).map(
    (term) =>
      `| ${KIND[term.kind]} | ${term.name} | ${landing(term)} | ${SOURCE[term.kind](term)} | ${headOf(term)} | ${marks.get(term.key).join("、")} |`,
  ),
  "",
  "## 数",
  "",
  "| 本文 | 印の数 |",
  "|---|---|",
  ...[...counts].map(
    ([name, count]) => `| ${name} | ${count}${name.includes("同じ位置") ? "（各）" : ""} |`,
  ),
  "",
  "| 種類 | 印の数（/world/ep/01〜06 のあらすじの分は数えない） |",
  "|---|---|",
  ...Object.entries(kinds).map(([kind, count]) => `| ${KIND[kind]} | ${count} |`),
  "",
  "## 行き先が二つあるフォーム名（決まるまで印を付けません）",
  "",
  ...WORD_PORTAL_FORMS_EXCLUDED.map(
    (form) => `- ${form.name}: フォームアーカイブのほかに ${form.competing.join("、")}`,
  ),
  "",
  "## ひとまとまりの語にならないフォーム名（空白を含むため一致しません）",
  "",
  ...WORD_PORTAL_FORMS_UNREACHABLE.map((name) => `- ${name}`),
  "",
  "## 印のない名前（表にあり、この本文には出てこないもの）",
  "",
  ...WORD_PORTAL_ALL.filter((term) => !marks.get(term.key).length).map(
    (term) => `- ${KIND[term.kind]}: ${term.name}`,
  ),
  "",
];

const out = process.argv.find((arg) => arg.startsWith("--out="))?.slice(6);
if (out) writeFileSync(out, lines.join("\n"));
else process.stdout.write(lines.join("\n"));
