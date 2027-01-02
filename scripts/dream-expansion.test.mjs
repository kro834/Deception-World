import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  DREAM_AGENT_ROSTER,
  DREAM_CASE_NOTES,
  DREAM_CASES,
  DREAM_CAST_ROSTER,
  DREAM_CHARACTERS,
  DREAM_DOLMINENCE,
  DREAM_DOLMINENCE_RECORD,
  DREAM_FACTIONS,
  DREAM_GLOSSARY,
  DREAM_QUOTES,
} from "../src/components/dream-chapter/dream-chapter-data.ts";

/* Dream Chapter expansion (人物一覧, 組織と勢力, 章の言葉, 用語集, 名台詞, 目次).
   The additions come from the owner's story source and sit after the
   existing data. The owner requested rewritten case/crossing prose on
   2026-10-01; posters, headline dossiers and combat records remain pinned. */

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const data = read("src/components/dream-chapter/dream-chapter-data.ts");
const page = read("src/components/dream-chapter/dream-chapter.tsx");
const css = read("src/styles-dream-annex.css").replace(/\/\*[\s\S]*?\*\//g, "");

const EXPANSION_MARKER =
  "\n// ---------------------------------------------------------------------------\n// Expansion from the owner's story source";

test("Dream preserves posters, headline dossiers and combat records outside approved prose edits", () => {
  const cut = data.indexOf(EXPANSION_MARKER);
  assert.ok(cut > 0, "expansion marker");
  const existing = data
    .slice(0, cut)
    // Owner (2026-10-27): metadata import changes no poster, name, quote or combat record.
    .replace('import { DREAM_CHAPTERS } from "../../lib/dream-chapter-index.ts";\n\n', "")
    .replace(
      "// あらすじ・人物紹介・用語の説明は原文に基づく要約。\n" +
        "// line / said / quotes と DREAM_QUOTES / DREAM_CASE_NOTES の台詞は原文の引用。\n",
      "",
    )
    // Owner (2026-12-30): ニヒル joins the file as one record; the rest keep their pin.
    .replace('  id: "nihil" | "lord-knight"', '  id: "lord-knight"')
    .replace(/ {2}\/\/ Owner \(2026-12-30\)[^\n]*\n {2}\/\/[^\n]*\n {2}\{\n {4}id: "nihil",[\s\S]*?\n {2}\},\n/, "");
  const start = existing.indexOf("export const DREAM_CASES =");
  const end = existing.indexOf("export type DossierSection =");
  assert.ok(start > 0 && end > start, "only the case/crossing prose region is exempted");
  // These regions retain the posters, names, quotes and combat records.
  // 2026-12-06: canonical updates to Ciel/Keiya/Kaisaku dossiers and Load Knight/Dread records.
  // Owner (2027-01-02): Kaisaku's rescue, Nox and the Arcana Knight Shadow plate.
  assert.equal(
    createHash("sha256")
      .update(existing.slice(0, start) + existing.slice(end))
      .digest("hex"),
    "e278448ebe69b9c58fe8bf209bf9c5e33673e5a8998b7f52510421741810102f",
  );
  assert.deepEqual(
    DREAM_CASES.map(({ no, title, reading }) => `${no}${title}${reading}`),
    [
      "0交わるINTERSECT",
      "1開くOPEN",
      "2開けるUNLOCK",
      "3明けるDAWN",
      "4来たるARRIVAL",
      "5叛くREVOLT",
      "6零れるRESIST",
    ],
  );
  assert.deepEqual(
    DREAM_CHARACTERS.map(({ name }) => name),
    ["シエル", "東風谷 慶弥", "怪作"],
  );
});

test("the roster, record, factions, glossary, notes and quotes are complete", () => {
  assert.equal(DREAM_CAST_ROSTER.length, 20);
  assert.equal(new Set(DREAM_CAST_ROSTER.map(({ id }) => id)).size, 20);
  for (const entry of DREAM_CAST_ROSTER) {
    assert.ok(entry.name && entry.affiliation && entry.line, entry.id);
    assert.ok(entry.profile.length >= 1, entry.id);
  }
  // The three headline dossiers are not repeated in the roster.
  for (const { name } of DREAM_CHARACTERS) {
    assert.ok(
      !DREAM_CAST_ROSTER.some((entry) => entry.name.replace(/\s/g, "") === name.replace(/\s/g, "")),
    );
  }
  assert.deepEqual(
    DREAM_DOLMINENCE_RECORD.map(({ label }) => label),
    ["拠点", "構成", "行動", "目的"],
  );
  const ids = new Set(DREAM_DOLMINENCE.map(({ id }) => id));
  const filed = DREAM_AGENT_ROSTER.filter((agent) => agent.filed);
  assert.deepEqual(filed.map(({ filed: id }) => id).sort(), [...ids].sort());
  for (const agent of DREAM_AGENT_ROSTER) {
    assert.ok(agent.filed || agent.name, agent.code);
  }
  assert.deepEqual(
    DREAM_FACTIONS.map(({ name }) => name),
    ["縫妖師", "永守組"],
  );
  assert.equal(DREAM_GLOSSARY.length, 20);
  for (const entry of DREAM_GLOSSARY) assert.ok(entry.body.length || entry.said, entry.term);
  assert.equal(DREAM_QUOTES.length, 9);
  assert.deepEqual(
    DREAM_CASE_NOTES.map(({ no }) => no),
    DREAM_CASES.map(({ no }) => no),
  );
});

test("each annex renders as its own section, listed in the 目次", () => {
  const annexes = ["cast-roster", "factions", "case-notes", "glossary", "quotes"];
  for (const id of annexes) {
    assert.match(page, new RegExp(`<section\\s+id="${id}"\\s+className="dream-annex[ "]`), id);
  }
  // The act index keeps its four cells; the annexes live in the contents.
  const actIndex = page.slice(
    page.indexOf("const DREAM_SECTION_LINKS"),
    page.indexOf("\n];", page.indexOf("const DREAM_SECTION_LINKS")),
  );
  assert.equal(actIndex.match(/\{ id: "/g)?.length, 4);
  const contents = page.slice(
    page.indexOf("const DREAM_CONTENTS"),
    page.indexOf("\n];", page.indexOf("const DREAM_CONTENTS")),
  );
  const hrefs = [...contents.matchAll(/href: "#([\w-]+)"/g)].map((match) => match[1]);
  // 2026-10-02 Track D: the four archive corners (出来事, 舞台, 繋がり, 武装) close 第四幕
  // (scripts/dream-extra-ui.test.mjs pins their rows); the 附録 row is unchanged.
  assert.deepEqual(hrefs, [
    "posters",
    "characters",
    "cast-roster",
    "dolminence",
    "factions",
    "cases",
    "case-notes",
    "chronicle",
    "atlas",
    "relations",
    "arsenal",
    "glossary",
    "quotes",
  ]);
  for (const id of hrefs) assert.match(page, new RegExp(`id="${id}"`), id);
  // Owner (2026-10-30): the complete index is a native, keyboard-operable disclosure.
  assert.match(page, /<details className="dream-contents">/);
  assert.match(page, /<summary id="dream-contents-title">目次<\/summary>/);
  assert.match(page, /<nav aria-labelledby="dream-contents-title">/);
  // Filed agents open the existing dossier dialog.
  assert.match(page, /className="dream-agent-open"[\s\S]*?setDolminenceRecord\(filed\)/);
  assert.doesNotMatch(page, /\u3000/);
});

test("the annex sheet loads after the elevation sheet and keeps the page rules", () => {
  const cascade = read("src/styles-dream-route.css");
  assert.match(cascade, /@import "\.\/styles-dream-elevation\.css";\s*@import "\.\/styles-dream-annex\.css";/);

  for (const size of css.matchAll(/font-size:\s*([^;]+);/g)) {
    const minimum = size[1].match(/^clamp\((\d+)px/)?.[1] ?? size[1].match(/^(\d+)px$/)?.[1];
    if (minimum != null) assert.ok(Number(minimum) >= 12, size[1]);
  }
  assert.doesNotMatch(css, /animation|@keyframes|view-timeline|scroll-timeline/);
  assert.doesNotMatch(css, /touch-action:|overscroll-behavior:|backdrop-filter:/);
  assert.doesNotMatch(css, /!important/);
  assert.match(css, /@media \(forced-colors: active\)[\s\S]*-webkit-text-fill-color: CanvasText;/);
  assert.match(
    css,
    /\.dream-contents a:focus-visible,\s*\.dream-page\.dream-page \.dream-agent-open:focus-visible \{\s*outline: 2px solid var\(--ts-fuji\);/,
  );
  assert.match(css, /\.dream-contents a \{[^}]*min-height: 44px;/);
  assert.match(css, /\.dream-agent-open \{[^}]*min-height: 44px;/);
  const selectors = [...css.matchAll(/(?:^|[{};])\s*([^{};@\s][^{};]*)\{/g)]
    .map((match) => match[1].trim())
    .filter((selector) => !/^(?:from|to|\d+%)$/.test(selector));
  for (const group of selectors) {
    assert.match(
      group,
      /^(?:html\[data-world-effects="economy"\]\s+)?\.dream-page\.dream-page\b/,
      group,
    );
  }
});

// Owner (2026-10-30): reading must not depend on observer delivery or motion readiness.
test("Dream reading blocks remain visible while reveal observation is pending", () => {
  const css = read("src/styles-dream-chapter.css");
  const pending = css.match(/html\[data-dream-reveal-ready="true"\][^{]+\{([^}]+)\}/g) ?? [];
  for (const rule of pending) {
    assert.doesNotMatch(rule, /opacity:\s*0(?:[;\s])|visibility:\s*hidden/);
  }
  assert.match(css, /\[data-dream-reveal\]\s*\{\s*opacity:\s*1;\s*clip-path:\s*none;\s*transform:\s*none;/);
});

test("Dream records the confirmed deaths without marking its Bell or the revived cast", () => {
  const records = DREAM_CAST_ROSTER.filter((entry) => entry.death);
  assert.deepEqual(records.map((entry) => entry.id).sort(), ["dynamite", "mei", "yugi"]);
  assert.match(records.find((entry) => entry.id === "yugi").death, /旧地獄.*コードナンバー：ワン.*死亡/);
  assert.match(records.find((entry) => entry.id === "dynamite").death, /仲間.*如月狡.*折れた太刀.*死亡/);
  assert.match(records.find((entry) => entry.id === "mei").death, /如月狡.*十二枚の札.*死亡/);
});
