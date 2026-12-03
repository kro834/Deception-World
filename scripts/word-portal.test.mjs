// 言葉の覗き穴 (word portal), batch 1 (owner 2026-12-03: 「案３と案５を実装して」).
// The marked names are derived from the cast roster, the owner's text renders
// byte-identically, and the window's geometry keeps it on screen and reachable.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { jsx } from "react/jsx-runtime";
import { renderToStaticMarkup } from "react-dom/server";
import { phraseElement } from "../src/lib/phrase-children.js";
import { PROSE_CAP, splitPhraseUnits } from "../src/lib/phrase-units.js";
import {
  WORLD_CAST_ROSTER,
  WORLD_EPISODE_NOTES,
} from "../src/components/world/world-annex-data.ts";
import { WORD_PORTAL_DOSSIER, WORD_PORTAL_TERMS } from "../src/lib/word-portal-terms.ts";
import { wordPortalNodes, wordPortalRecord } from "../src/lib/word-portal-text.ts";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

/** The 24 marks of batch 1 (PLAN.md §5): name ¶n, first mention per record. */
const FIXTURE = {
  "01": "月城悠真 1|ベル・アレイン 1|ローア 2|レックス・ロワ 2|リームー 2|無神千桐 3|在原華火 3|紅城真守 3|ジェームズ・スミス 3",
  "02": "ローア 1|リームー 1",
  "03": "リームー 1|シュザ 1|夜明護尊 2|ローア 3|月城悠真 8",
  "04": "ローア 1|夜明護尊 2|シュザ 6|無神千桐 15",
  "05": "シュザ 1|月城悠真 10|ローア 10",
  "06": "ローア 4",
};

test("the marked names are the roster rows filed under a dossier, nothing else", () => {
  const expected = WORLD_CAST_ROSTER.filter(
    (entry) => entry.to && WORD_PORTAL_DOSSIER.test(entry.to),
  );
  assert.deepEqual(
    WORD_PORTAL_TERMS.map((term) => [term.key, term.name, term.to]),
    expected.map((entry) => [entry.id, entry.name, entry.to]),
  );
  assert.equal(WORD_PORTAL_TERMS.length, 13);
  for (const term of WORD_PORTAL_TERMS) {
    assert.match(term.to, /^\/(?:riders|managers|characters)\/[\w-]+$/, term.name);
    assert.doesNotMatch(term.to, /dream-chapter|#|ep\/07/, term.name);
  }
  // アザト has no dossier; no short name or alias is a term.
  assert.ok(!WORD_PORTAL_TERMS.some((term) => term.name === "アザト"));
  for (const short of [
    "悠真",
    "ベル",
    "千桐",
    "華火",
    "真守",
    "ジェームズ",
    "レックス",
    "シエル",
    "ゼウス",
  ]) {
    assert.ok(!WORD_PORTAL_TERMS.some((term) => term.name === short), short);
  }
});

test("each episode record marks the first whole-unit mention of each name", () => {
  assert.deepEqual(
    WORLD_EPISODE_NOTES.map((episode) => episode.no),
    Object.keys(FIXTURE),
    "batch 1 covers EP.01-06 only (EP.07 is sealed and has no synopsis)",
  );
  let total = 0;
  for (const episode of WORLD_EPISODE_NOTES) {
    const marks = [];
    wordPortalRecord(episode.synopsis).forEach((parts, index) =>
      parts.marks.forEach((term) => term && marks.push(`${term.name} ${index + 1}`)),
    );
    assert.equal(marks.join("|"), FIXTURE[episode.no], `EP.${episode.no}`);
    total += marks.length;
  }
  assert.equal(total, 24);
  // Cached per record: the same paragraphs array gives the same parts.
  const first = WORLD_EPISODE_NOTES[0].synopsis;
  assert.equal(wordPortalRecord(first), wordPortalRecord(first));
});

const stubTerm = (term, unit, index) =>
  jsx(
    "a",
    { className: "wp-term", "data-wp-term": term.key, children: jsx("dw-u", { children: unit }) },
    index,
  );
const unwrap = (html) =>
  html.replace(/<a class="wp-term" data-wp-term="[\w-]+">(<dw-u>[^<]*<\/dw-u>)<\/a>/g, "$1");
const plain = (html) => html.replace(/<[^>]+>/g, "");

test("the owner's words render byte-identically, units and all", () => {
  let checked = 0;
  for (const episode of WORLD_EPISODE_NOTES) {
    const record = wordPortalRecord(episode.synopsis);
    episode.synopsis.forEach((paragraph, index) => {
      for (const className of ["wa-prose", "ep-lead", undefined]) {
        const before = renderToStaticMarkup(
          phraseElement(jsx, "p", { className, children: paragraph }),
        );
        const after = renderToStaticMarkup(
          phraseElement(jsx, "p", {
            className,
            children: wordPortalNodes(record[index], stubTerm),
          }),
        );
        assert.equal(unwrap(after), before, `EP.${episode.no} ¶${index + 1}`);
        assert.equal(plain(after), plain(before));
        assert.equal(
          plain(after)
            .replace(/&amp;/g, "&")
            .replace(/&quot;/g, '"')
            .replace(/&#x27;/g, "'"),
          paragraph.replace(/&(?!amp;)/g, "&"),
        );
      }
      checked += 1;
    });
  }
  assert.ok(checked > 60, `${checked} paragraphs`);
});

test("only whole units are marked; a name inside a larger unit is left alone", () => {
  const ep05 = WORLD_EPISODE_NOTES.find((episode) => episode.no === "05");
  const units = ep05.synopsis.flatMap((paragraph) =>
    (splitPhraseUnits(paragraph, PROSE_CAP) ?? []).filter((_, i) => i % 2),
  );
  assert.ok(units.includes("『月城悠真』"), "EP.05 quotes the name inside brackets");
  for (const episode of WORLD_EPISODE_NOTES)
    for (const parts of wordPortalRecord(episode.synopsis))
      parts.marks.forEach((term, index) => term && assert.equal(parts.units[index], term.name));
});

test("the surfaces render through WordPortalText without moving a pin", () => {
  const page = read("src/components/world/episode-page.tsx");
  assert.match(page, /<p className="ep-lead">\{lead\}<\/p>/);
  assert.match(page, /const lead = <WordPortalText parts=\{portal\[0\]\} from=\{from\} \/>;/);
  assert.match(page, /<WordPortalText parts=\{portal\[1 \+ index\]\} from=\{from\} \/>/);
  assert.match(
    page,
    /<WordPortalText parts=\{portal\[STORY_OPENING \+ index\]\} from=\{from\} \/>/,
  );
  const annex = read("src/components/world/world-annex.tsx");
  assert.match(annex, /const portal = wordPortalRecord\(episode\.synopsis\);/);
  assert.match(annex, /<WordPortalText parts=\{portal\[index\]\} from=\{from\} \/>/);
  // The <p> keeps its attributes; only its child changed.
  assert.match(
    annex,
    /<p\s+key=\{paragraph\}\s+id=\{worldEpisodeEventId\(episode\.no, index\)\}\s+className="wa-prose"\s+tabIndex=\{-1\}\s+>\s+<WordPortalText/,
  );
  assert.doesNotMatch(read("src/components/world/world-home.tsx"), /WordPortal/);
});

test("the dossiers' code reaches the portal only by dynamic import", () => {
  const files = [
    "src/components/world/world-annex.tsx",
    "src/components/world/episode-page.tsx",
    "src/routes/__root.tsx",
    ...readdirSync(new URL("../src/components/portal/", import.meta.url)).map(
      (name) => `src/components/portal/${name}`,
    ),
    ...readdirSync(new URL("../src/lib/", import.meta.url))
      .filter((name) => name.startsWith("word-portal"))
      .map((name) => `src/lib/${name}`),
  ];
  for (const file of files) {
    const source = read(file);
    assert.doesNotMatch(
      source,
      /^import[^;]*from\s+"[^"]*(?:rider-page|manager-stub|search-data)[^"]*";/m,
      file,
    );
  }
  const root = read("src/routes/__root.tsx");
  assert.match(root, /import \{ WordPortalGate \} from "@\/components\/portal\/word-portal-gate";/);
  assert.match(root, /<QuickSearchHost \/>\n\s+<WordPortalGate \/>/);
  // The sheet is never a root head link (startup-styles-budget).
  assert.doesNotMatch(root, /styles-word-portal/);
  const sheet = read("src/styles-word-portal.css");
  assert.doesNotMatch(sheet, /backdrop-filter|:has\(|animation-timeline|scroll-timeline/);
});
