import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";
import { searchDocuments } from "../src/components/search/search-engine.ts";
import { resultHref } from "../src/components/search/search-ui-helpers.ts";
import { recordQueryWords } from "../src/lib/record-query.ts";
import {
  rexonanceEntries,
  rexonanceEntryHeading,
  rexonanceSection,
} from "../src/lib/rexonance-profile.ts";
import {
  CIPHER_RAGNAROK_CALLS,
  CIPHER_RAGNAROK_CHAPTERS,
  CIPHER_RAGNAROK_STATS,
  cipherRagnarokRecord,
  cipherRagnarokSection,
} from "../src/lib/cipher-ragnarok-profile.ts";

const root = fileURLToPath(new URL("../", import.meta.url));
const read = (path) => readFileSync(resolve(root, path), "utf8");
const cache = new Map();
function loadData(path) {
  const absolute = resolve(root, path);
  if (cache.has(absolute)) return cache.get(absolute);
  assert.ok(absolute.endsWith(".ts"), "search imports only pure TypeScript data");
  const exports = {};
  cache.set(absolute, exports);
  runInNewContext(
    ts.transpileModule(readFileSync(absolute, "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS },
    }).outputText,
    {
      exports,
      require: (specifier) => {
        assert.ok(specifier.startsWith("."), "catalogue has no runtime framework dependencies");
        return loadData(
          resolve(dirname(absolute), specifier.endsWith(".ts") ? specifier : `${specifier}.ts`),
        );
      },
    },
  );
  return exports;
}

function sourceValue(path, name, references = {}) {
  const file = ts.createSourceFile(
    path,
    read(path),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const declaration = file.statements
    .filter(ts.isVariableStatement)
    .flatMap((statement) => [...statement.declarationList.declarations])
    .find((item) => item.name.getText(file) === name);
  assert.ok(declaration?.initializer, `published source exports ${name}`);
  const exports = {};
  runInNewContext(
    ts.transpileModule(`exports.value = ${declaration.initializer.getText(file)}`, {
      compilerOptions: { module: ts.ModuleKind.CommonJS },
    }).outputText,
    { exports, ...references },
  );
  return exports.value;
}

const { SEARCH_CATEGORIES, SEARCH_DOCUMENTS } = loadData("src/components/search/search-data.ts");
const world = loadData("src/components/world/world-annex-data.ts");
const dream = loadData("src/components/dream-chapter/dream-chapter-data.ts");
const byId = new Map(SEARCH_DOCUMENTS.map((document) => [document.id, document]));

test("catalogue contains unique, complete records in the agreed categories", () => {
  assert.equal(byId.size, SEARCH_DOCUMENTS.length);
  // rx6 widened coverage (columns, Terra/Luna/夜明護尊, Final Stage cast, Dream
  // factions and terms, archive forms, pages) and added the forms and pages kinds.
  assert.ok(
    SEARCH_DOCUMENTS.length >= 150 && SEARCH_DOCUMENTS.length <= 320,
    String(SEARCH_DOCUMENTS.length),
  );
  assert.deepEqual(
    Array.from(SEARCH_CATEGORIES, (category) => category.id),
    ["all", "people", "riders", "forms", "story", "world", "systems", "pages"],
  );
  const categories = new Set(SEARCH_CATEGORIES.slice(1).map((category) => category.id));
  for (const document of SEARCH_DOCUMENTS) {
    for (const field of ["id", "title", "description", "to", "hash"]) {
      assert.equal(typeof document[field], "string", `${document.id}: ${field}`);
      assert.ok(document[field].trim(), `${document.id}: nonempty ${field}`);
    }
    assert.ok(categories.has(document.category), document.id);
    assert.match(document.to, /^\/(?!\/)/);
    assert.doesNotMatch(document.hash, /[#\s]/);
    assert.ok(
      !document.keywords || document.keywords.every((keyword) => typeof keyword === "string"),
    );
  }
  for (const category of categories)
    assert.ok(SEARCH_DOCUMENTS.some((doc) => doc.category === category));
});

test("published manager and rider excerpts and names remain source accurate", () => {
  const path = "src/components/world/manager-stub.tsx";
  const managers = ["ZEUS", "REX_LOI", "SHUZA", "OPUS", "REEMU"].map((name) =>
    sourceValue(path, name),
  );
  for (const manager of managers) {
    const document = byId.get(`manager-${manager.id}`);
    assert.equal(document.title, manager.name);
    assert.equal(document.description, manager.title);
    assert.equal(
      document.body,
      manager.sections.map((section) => [section.title, ...section.body].join("\n")).join("\n"),
    );
  }
  assert.ok(
    read("src/components/world/lejas-page.tsx")
      .replace(/\s+/g, " ")
      .includes(byId.get("manager-lejas").body),
  );
  const riders = sourceValue("src/components/world/rider-page.tsx", "RIDER_DOSSIERS", {
    REX_LOI: managers[1],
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
  });
  assert.equal(riders.length, 8);
  for (const rider of riders) {
    const document = byId.get(`rider-${rider.id}`);
    assert.equal(document.title, `仮面ライダー${rider.ja}`);
    assert.equal(document.description, rider.title);
    assert.equal(
      document.body,
      rider.sections.map((section) => [section.title, ...section.body].join("\n")).join("\n"),
    );
    assert.ok(document.keywords.includes(rider.person));
    for (const form of rider.forms)
      assert.ok(document.keywords.includes(form.displayName ?? form.name));
  }
  assert.equal(byId.get("extreme-saga").title, "仮面ライダーエクスプリームサーガ");
  assert.ok(byId.get("rider-realm").keywords.includes("レルムレジェンズ"));
  const dante = loadData("src/components/world/dante-data.ts");
  assert.equal(
    byId.get("person-dante").body,
    dante.DANTE_SECTIONS.flatMap((section) => [section.title, ...section.body]).join("\n"),
  );
  // The former シエル page (/characters/ciel) was removed on 2026-11-30, with its record.
  assert.equal(byId.has("person-ciel"), false);
  assert.ok(SEARCH_DOCUMENTS.every((document) => document.to !== "/characters/ciel"));
});

test("an exact Chigiri name opens the LEDDIC partner card without changing its primary record", () => {
  const roster = world.WORLD_CAST_ROSTER.find((person) => person.id === "chigiri");
  const primary = byId.get("rider-leddic");
  const source = read("src/components/world/rider-page.tsx");
  assert.match(source, /<figure id="partner-record"[^>]*rider-partner-card/);
  for (const category of ["all", "riders", "people"]) {
    for (const query of ["無神千桐", "無神 千桐", "無神　千桐", "千桐"]) {
      const results = searchDocuments(SEARCH_DOCUMENTS, query, category);
      const hits = results.filter((hit) => hit.document.to === primary.to);
      assert.equal(hits.length, 1, query);
      const [hit] = hits;
      assert.equal(results[0], hit, query);
      assert.equal(hit.document.id, category === "people" ? "person-chigiri" : "rider-leddic");
      assert.equal(resultHref(hit), "/riders/leddic#partner-record", query);
      assert.ok(hit.snippet.includes(roster.name) && hit.snippet.includes(roster.role));
      assert.ok(hit.snippetRanges.length > 0);
    }
  }
  assert.equal(primary.hash, "dossier-profile");
});

test("shared names, form hints and chapter hits keep their original LEDDIC anchors", () => {
  const primary = byId.get("rider-leddic");
  for (const query of [
    "在原華火", "華火", "Hanaka Arihara", "レディック", "LEDDIC",
    "レディックウォッチ", "華火 千桐", "千", "桐",
  ]) {
    const hits = searchDocuments(SEARCH_DOCUMENTS, query).filter((hit) => hit.document.to === primary.to);
    assert.equal(hits.length, 1, query);
    assert.equal(resultHref(hits[0]), "/riders/leddic#dossier-profile", query);
    assert.equal(hits[0].snippet, primary.description, query);
  }
  const chapter = searchDocuments(SEARCH_DOCUMENTS, "親子リンク")
    .find((hit) => hit.document.to === primary.to);
  assert.equal(resultHref(chapter), "/riders/leddic#character-section-02");
  const [unrelated] = searchDocuments([{ ...byId.get("rider-saga"), aliases: ["千桐"] }], "千桐");
  assert.equal(resultHref(unrelated), "/riders/saga#dossier-profile");
});

test("an exact shared name identifies the separate Dream dossier in its search excerpt", () => {
  const ciel = dream.DREAM_CHARACTERS.find((person) => person.id === "ciel");
  const trueName = ciel.profile.find(({ label }) => label === "TRUE NAME").value;
  const cielResult = (results) =>
    results.find(({ document }) => document.id === "dream-dossier-ciel");
  for (const query of ["月城悠真", "月城 悠真", "月城　悠真"]) {
    const results = searchDocuments(SEARCH_DOCUMENTS, query);
    const saga = results.find(({ document }) => document.id === "rider-saga");
    const hit = cielResult(results);
    assert.ok(saga && hit, query);
    assert.equal(resultHref(saga), "/riders/saga#dossier-profile", query);
    assert.equal(resultHref(hit), "/dream-chapter#dream-character-ciel", query);
    assert.equal(hit.document.title, ciel.name, query);
    assert.equal(hit.snippet, `${trueName}｜${ciel.role}`, query);
    assert.deepEqual(
      hit.snippetRanges.map(([start, end]) => hit.snippet.slice(start, end)),
      [trueName],
      query,
    );
  }
  for (const query of ["", "シエル", "CIEL", "月城"]) {
    assert.equal(cielResult(searchDocuments(SEARCH_DOCUMENTS, query)).snippet, ciel.role, query);
  }
});

test("world records and six Dream chapters use the published text without invented continuations", () => {
  for (const entry of world.WORLD_GLOSSARY) {
    const doc = byId.get(`world-term-${entry.term}`);
    assert.equal(doc.description, entry.body[0]);
    assert.equal(doc.body, entry.body.join("\n"));
  }
  for (const entry of world.WORLD_CAST_ROSTER) {
    assert.equal(
      byId.get(`person-${entry.id}`).body,
      entry.profile.map((part) => part.text).join("\n"),
    );
  }
  for (const entry of dream.DREAM_CASES) {
    const doc = byId.get(`dream-case-${entry.no}`);
    assert.equal(doc.description, entry.lead);
    assert.equal(doc.body, entry.paragraphs.join("\n"));
    assert.equal(doc.hash, `dream-case-${entry.no}`);
  }
  assert.equal(SEARCH_DOCUMENTS.filter((doc) => doc.id.startsWith("dream-case-")).length, dream.DREAM_CASES.length);
});

test("search keeps title and subtitle constraints in copied navigation labels", () => {
  const ids = (q) => searchDocuments(SEARCH_DOCUMENTS, q).map((result) => result.document.id);
  assert.deepEqual(ids("CASE 6「零れる」— Resist Despair."), ["dream-case-6"]);
  assert.deepEqual(ids("CASE 2「開ける」本編を開く"), ["dream-case-2"]);
  assert.deepEqual(ids("EP.07「RAGNAROK」を開く"), ["world-episode-07"]);
  assert.deepEqual(ids("CASE 6「零れる」— A Mismatched Subtitle."), []);
  assert.deepEqual(ids("CASE 5「零れる」— Resist Despair."), []);
  assert.deepEqual(ids("EP.99「RAGNAROK」を開く"), []);
});

test("a distant match does not cut the final word of the EP.05 finisher", () => {
  for (const lead of ["真守 ハイク", "ゲムデウス カスタメア"]) {
    const query = lead + " HACKING CRITICAL STRIKE";
    const hit = searchDocuments(SEARCH_DOCUMENTS, query).find(
      ({ document }) => document.id === "world-episode-05",
    );
    assert.equal(hit.hash, "ep-scene-19");
    assert.ok(hit.snippet.length <= 182);
    assert.ok(hit.snippet.includes("HACKING CRITICAL STRIKE"), hit.snippet);
    const marked = hit.snippetRanges.map(([a, b]) => hit.snippet.slice(a, b));
    assert.ok(marked.includes("STRIKE"), marked.join(" / "));
  }
});

test("new continuation scenes open their published paragraphs", () => {
  for (const [query, id, hash] of [
    ["EP.07 結晶バッテリー", "world-episode-07", "ep-scene-07"],
    ["CASE 6 零れる", "dream-case-6", "dream-case-6"],
  ]) {
    const hits = searchDocuments(SEARCH_DOCUMENTS, query);
    assert.equal(hits.length, 1, query);
    assert.equal(hits[0].document.id, id);
    assert.equal(hits[0].hash, hash);
  }
});

test("copied punctuation opens the same published passages as plain words", () => {
  for (const [query, id, hash] of [
    ["「結晶バッテリー」", "world-episode-07", "ep-scene-07"],
    ["ロストナイトメア ／ ベルベットルーム", "dream-case-0", "dream-case-0-paragraph-1"],
    ["CASE 5：クリティカルクルセイド", "dream-case-5", "dream-case-5-paragraph-46"],
  ]) {
    const [hit] = searchDocuments(SEARCH_DOCUMENTS, query);
    assert.equal(hit.document.id, id, query);
    assert.equal(hit.hash, hash, query);
    assert.ok(hit.snippetRanges.length, query);
  }
  for (const q of ["EP.99:結晶バッテリー", "最新 EP5：来訪"])
    assert.deepEqual(searchDocuments(SEARCH_DOCUMENTS, q), [], q);
  assert.deepEqual(recordQueryWords("A/B A:B 10:25 「片側").map(({ text }) => text), [
    "a/b", "a:b", "10:25", "「片側",
  ]);
  assert.deepEqual(recordQueryWords("/"), [{ text: "/" }]);
});

test("story numbers on the covers find only their public episode or case, including full-width input", () => {
  const ids = (q) => searchDocuments(SEARCH_DOCUMENTS, q).map((r) => r.document.id);
  for (const { no, title } of world.WORLD_EPISODE_NOTES) {
    for (const q of [
      `EP.${no}`, `ep${Number(no)}`, `EP ${Number(no)}`, `Episode ${no}`, `第${Number(no)}話`,
      `EP.${no}「${title}」`, `EP.${no} ／ ${title}`,
    ])
      assert.deepEqual(ids(q), [`world-episode-${no}`], q);
  }
  for (const { no, title } of dream.DREAM_CASES) {
    for (const q of [`CASE ${no}`, `case${no.padStart(2, "0")}`, `ケース${no}`, `CASE ${no}「${title}」`])
      assert.deepEqual(ids(q), [`dream-case-${no}`], q);
  }
  assert.deepEqual(ids("第六話"), ["world-episode-06"]);
  assert.deepEqual(ids("第六話「REXONANCE」"), ["world-episode-06"]);
  assert.deepEqual(ids("第 ６ 話"), ["world-episode-06"]);
  assert.deepEqual(ids("EP.05 「来訪」"), ["world-episode-05"]);
  const latest = world.WORLD_EPISODE_NOTES.at(-1);
  assert.deepEqual(ids(`最新 EP${Number(latest.no)}『${latest.title}』`), [`world-episode-${latest.no}`]);
  assert.deepEqual(ids("最新 EP5"), []);
  assert.deepEqual(ids("シエル 悠真 滅界 ヴァルグ 慶弥 千桐 華火 真守 EP.99"), []);
  assert.deepEqual(ids("最新話"), [`world-episode-${world.WORLD_EPISODE_NOTES.at(-1).no}`]);
  for (const q of ["EP.99", "CASE 20", "第99話", "EP.06 CASE 5", "EP.06 存在しない語句"])
    assert.deepEqual(ids(q), [], q);
  assert.deepEqual(searchDocuments(SEARCH_DOCUMENTS, "EP.06", "riders"), []);
});

test("a story reference narrows the search without becoming a required word in the passage", () => {
  for (const [query, id, hash, mark] of [
    ["ＥＰ６　供給大動脈", "world-episode-06", "ep-scene-07", "供給大動脈"],
    ["ヴァルグ 第5話", "world-episode-05", "ep-scene-07", "ヴァルグ"],
    ["ＣＡＳＥ ０５ クリティカルクルセイド", "dream-case-5", "dream-case-5-paragraph-46", "クリティカルクルセイド"],
  ]) {
    const results = searchDocuments(SEARCH_DOCUMENTS, query);
    assert.equal(results.length, 1, query);
    const [hit] = results;
    assert.equal(hit.document.id, id);
    assert.equal(hit.hash, hash);
    assert.ok(hit.titleRanges.length);
    assert.ok(hit.snippetRanges.some(([a, b]) => hit.snippet.slice(a, b) === mark));
  }
});

test("published World and Dream scene hits open their actual reading paragraphs", () => {
  const search = (query, id) => searchDocuments(SEARCH_DOCUMENTS, query, "story")
    .find(({ document }) => document.id === id);
  const worldScene = search("太陽の熱の一部", "world-episode-06");
  assert.equal(worldScene?.document.to, "/world/ep/06");
  assert.equal(worldScene?.hash, "ep-scene-09");
  assert.equal(worldScene?.section, "場面 9");
  assert.match(worldScene?.snippet, /太陽の熱の一部/);
  const dreamScene = search("ロストナイトメア ベルベットルーム", "dream-case-0");
  assert.equal(dreamScene?.document.to, "/dream-chapter");
  assert.equal(dreamScene?.hash, "dream-case-0-paragraph-1");
  assert.equal(dreamScene?.section, "段落 1");
  assert.match(dreamScene?.snippet, /ベルベットルーム/);
  for (const { no, synopsis } of world.WORLD_EPISODE_NOTES) {
    assert.deepEqual(Array.from(byId.get(`world-episode-${no}`).passages, ({ text }) => text), [...synopsis]);
  }
});

test("two distant matches in a scene stay in the excerpt in their original order", () => {
  for (const [q, hash, words] of [
    ["EP.06 供給大動脈 シエル", "ep-scene-07", ["シエル", "供給大動脈"]],
    ["CASE 5 クリティカルクルセイド 怪作", "dream-case-5-paragraph-46", ["怪作", "クリティカルクルセイド"]],
  ]) {
    const [hit] = searchDocuments(SEARCH_DOCUMENTS, q);
    assert.equal(hit.hash, hash);
    assert.ok(hit.snippet.length <= 182);
    const marked = hit.snippetRanges.map(([start, end]) => hit.snippet.slice(start, end));
    assert.ok(marked.includes(words[0]));
    assert.ok(marked.indexOf(words[1]) > marked.indexOf(words[0]));
  }
});

test("overlapping excerpts keep the shared quote in the published reading order", () => {
  for (const [query, hash, shared] of [
    ["フォーム ハッキングゲーマー 亀裂", "ep-scene-19", "『刂フォーム』の華火、"],
    ["ドルミネンス 明晰夢 喉元", "dream-case-5-paragraph-45", "ワンが『アグノストゴアナイトメア』を解き放つ"],
  ]) {
    const hit = searchDocuments(SEARCH_DOCUMENTS, query, "story").find((item) => item.hash === hash);
    assert.ok(hit, query);
    assert.ok(hit.snippet.includes(shared), hit.snippet);
    assert.ok(hit.snippet.length <= 182);
    const marked = hit.snippetRanges.map(([start, end]) => hit.snippet.slice(start, end));
    for (const word of query.split(" ")) assert.ok(marked.includes(word), word);
  }
});

test("Rex Loi's shared body terms lead to the section that contains both", () => {
  for (const words of [["空気", "物質"], ["物質", "呼吸"]]) {
    const [hit] = searchDocuments(SEARCH_DOCUMENTS, ["レックス", ...words].join(" "));
    assert.equal(hit.document.id, "manager-rex-loi");
    assert.equal(hit.hash, "character-section-06");
    assert.equal(hit.section, "06 · 分配");
    const marked = hit.snippetRanges.map(([start, end]) => hit.snippet.slice(start, end));
    assert.ok(words.every((word) => marked.includes(word)), hit.snippet);
  }
});

test("every destination is an existing public route with its actual heading anchor", () => {
  const annex = read("src/components/world/world-annex.tsx");
  const worldPage = read("src/components/world/world-home.tsx") + annex;
  const episodePage = read("src/components/world/episode-page.tsx");
  const dreamPage = read("src/components/dream-chapter/dream-chapter.tsx");
  const sweetWarPage = read("src/components/final-stage/sweet-war.tsx");
  const routeComponents = {
    "/world-map": read("src/components/world-map/world-map.tsx"),
    "/transformation-lab": read("src/components/transformation-lab/transformation-lab.tsx"),
    "/ex-saga-driver": read("src/components/ex-saga-driver/ex-saga-driver.tsx"),
    "/world": worldPage,
    "/dream-chapter": dreamPage,
    "/extreme-saga": read("src/components/extreme-saga/extreme-saga.tsx"),
    "/rexonance-saga":
      read("src/components/rexonance-saga/rexonance-saga.tsx") +
      read("src/components/rexonance-saga/rexonance-assembly-guide.tsx"),
    "/far-from-saga":
      read("src/components/far-from-saga/far-from-saga.tsx") +
      // Owner (2026-10-23): ウルトラ is one of #suitup's forms; far-from-ultra.tsx is gone.
      read("src/components/far-from-saga/far-from-suitup.tsx"),
    // Owner (2026-10-23): イリュージョンクルムサーガ's site (its runway in its suit-up).
    "/illusionculum-saga":
      read("src/components/illusionculum-saga/illusionculum-saga.tsx") +
      read("src/components/illusionculum-saga/illusionculum-suitup.tsx") +
      read("src/components/illusionculum-saga/illusionculum-comparison.tsx"),
    "/final-stage": read("src/components/final-stage/final-stage.tsx"),
    // Owner (2026-10-23): the META UNITAS SAGA special site (its suit-up and
    // its comparison, where #suitup and #p16 stand).
    "/meta-unitas-saga":
      read("src/components/meta-unitas-saga/meta-unitas-saga.tsx") +
      read("src/components/meta-unitas-saga/meta-unitas-suitup.tsx") +
      read("src/components/meta-unitas-saga/meta-unitas-performance.tsx").replace(
        'id={isP16 ? "p16" : undefined}',
        'id="p16"',
      ),
    "/rexonance-saga-s-quasar":
      read("src/components/teloboros-saga/teloboros-saga.tsx") +
      read("src/components/teloboros-saga/teloboros-assembly.tsx") +
      read("src/components/teloboros-saga/teloboros-forms.tsx") +
      read("src/components/teloboros-saga/teloboros-finishers.tsx") +
      read("src/components/teloboros-saga/teloboros-archive.tsx"),
    "/form-archive": read("src/routes/form-archive.tsx"),
    // 2026-11-23: owner removed the DOGS archive (「DOGS archiveは消して」)
    "/gallery": read("src/components/gallery/gallery-page.tsx"),
    // Owner (2026-10-27): public room/cinema entries now participate in site search.
    "/saga-cinema": read("src/components/saga-cinema/saga-cinema.tsx"),
    "/gallery-tours": read("src/components/gallery-tours/tours-page.tsx"),
    "/exhibition": read("src/routes/exhibition.tsx"),
  };
  const actualWorldAnchors = new Set([
    ...world.WORLD_CAST_ROSTER.map((entry) => `wa-person-${entry.id}`),
    ...world.WORLD_BRIEF.map((entry) => `wa-brief-${entry.id}`),
    ...world.WORLD_EPISODE_NOTES.map((entry) => `wa-episode-${entry.no}`),
    ...world.WORLD_GLOSSARY.map((entry) => `wa-term-${entry.term}`),
    ...world.WORLD_LOCATIONS.map((entry) => `wa-location-${entry.name}`),
  ]);
  const actualDreamAnchors = new Set([
    ...dream.DREAM_CAST_ROSTER.map((entry) => `dream-roster-${entry.id}`),
    ...dream.DREAM_CASES.map((entry) => `dream-case-${entry.no}`),
    ...dream.DREAM_CHARACTERS.map((entry) => `dream-character-${entry.id}`),
    ...dream.DREAM_DOLMINENCE.map((entry) => `dream-dolminence-${entry.id}`),
    ...dream.DREAM_FACTIONS.map((entry) => `dream-faction-${entry.id}`),
  ]);
  // FAR FROM's two comparison documents take their anchors from the owner's text.
  const actualFarFromAnchors = new Set(
    loadData("src/components/far-from-saga/far-from-report-data.ts").REPORT_PARTS.map(
      (part) => part.id,
    ),
  );
  assert.ok(
    read("src/components/far-from-saga/far-from-report.tsx").includes("<article id={part.id}"),
  );
  assert.ok(routeComponents["/far-from-saga"].includes("<FarFromReport />"));
  const columns = loadData("src/components/world/world-columns-data.ts").WORLD_COLUMNS;
  for (const column of columns) actualWorldAnchors.add(`world-column-${column.no}`);
  assert.ok(read("src/components/world/world-home.tsx").includes("id={`world-column-${item.no}`}"));
  for (const doc of SEARCH_DOCUMENTS) {
    let source = doc.id === "page-sweet-war" ? sweetWarPage : routeComponents[doc.to];
    if (doc.to.startsWith("/world/ep/")) {
      assert.ok(existsSync(resolve(root, "src/routes/world_.ep.$no.tsx")));
      assert.ok(world.WORLD_EPISODE_NOTES.some((entry) => doc.to === `/world/ep/${entry.no}`));
      source = episodePage;
    } else if (doc.to.startsWith("/riders/")) {
      assert.ok(existsSync(resolve(root, "src/routes/riders/$id.tsx")));
      assert.ok(byId.has(`rider-${doc.to.split("/").at(-1)}`));
      source = read("src/components/world/rider-page.tsx");
    } else if (doc.to.startsWith("/managers/")) {
      assert.ok(existsSync(resolve(root, `src/routes${doc.to}.tsx`)));
      source = read(
        doc.to.endsWith("/lejas")
          ? "src/components/world/lejas-page.tsx"
          : "src/components/world/manager-stub.tsx",
      );
    } else if (doc.to.startsWith("/characters/")) {
      assert.ok(existsSync(resolve(root, `src/routes${doc.to}.tsx`)));
      const id = doc.to.split("/").at(-1);
      source = read(
        ["terra", "luna"].includes(id)
          ? "src/components/world/related-page.tsx"
          : `src/components/world/${id}-page.tsx`,
      );
    } else {
      assert.ok(existsSync(resolve(root, `src/routes${doc.to}.tsx`)));
    }
    assert.ok(source, `${doc.id}: route source exists`);
    if (doc.to === "/world" && actualWorldAnchors.has(doc.hash)) continue;
    if (doc.to === "/dream-chapter" && actualDreamAnchors.has(doc.hash)) continue;
    if (doc.to === "/far-from-saga" && actualFarFromAnchors.has(doc.hash)) continue;
    if (doc.hash === "top" && /<(?:section|main|div)[^>]*\bid="top"/.test(source)) continue;
    assert.ok(source.includes(`id="${doc.hash}"`), `${doc.id}: actual anchor ${doc.hash}`);
  }
  for (const expression of [
    "wa-person-${entry.id}",
    "wa-brief-${entry.id}",
    "wa-episode-${episode.no}",
    "wa-term-${entry.term}",
    "wa-location-${place.name}",
  ]) {
    assert.ok(annex.includes("id={`" + expression + "`}"), expression);
  }
  for (const expression of [
    "dream-roster-${entry.id}",
    "dream-case-${episode.no}",
    "dream-character-${item.id}",
    "dream-dolminence-${record.id}",
  ]) {
    assert.ok(dreamPage.includes("id={`" + expression + "`}"), expression);
  }
  // World result anchors belong to visible plates/headings, not a closed detail body.
  assert.match(annex, /<li key=\{place.name\} id=\{`wa-location-\$\{place.name\}`\}>/);
  assert.match(annex, /<li\s+key=\{episode.no\}\s+id=\{`wa-episode-\$\{episode.no\}`\}/);
  assert.match(annex, /<div key=\{entry.term\} id=\{`wa-term-\$\{entry.term\}`\}>/);
});

test("Teloboros search includes the full owner record and the shared chapter destinations", () => {
  const record = loadData("src/components/teloboros-saga/teloboros-record-text.ts");
  const document = byId.get("teloboros-saga");
  assert.equal(document.to, "/rexonance-saga-s-quasar");
  assert.equal(document.hash, "top");
  assert.equal(document.body, record.TELOBOROS_OWNER_TEXT);
  assert.ok(document.keywords.includes("P18"));
  assert.ok(document.keywords.includes("ファイナルスピード"));
  assert.equal(byId.get("page-teloboros").hash, "top");
  assert.deepEqual(
    Array.from(
      SEARCH_DOCUMENTS.filter((entry) => entry.id.startsWith("site-teloboros-")),
      (entry) => [entry.to, entry.hash],
    ),
    ["overview", "assembly", "forms", "performance", "finishers", "record"].map((hash) => ["/rexonance-saga-s-quasar", hash]),
  );
});

test("special system descriptions remain literal published component excerpts", () => {
  for (const site of ["extreme", "rexonance"]) {
    const systems = sourceValue(`src/components/${site}-saga/${site}-saga.tsx`, "CORE_SYSTEMS");
    for (const system of systems) {
      const doc = byId.get(`system-${site}-${system.number}`);
      assert.equal(doc.title, system.title);
      assert.equal(doc.description, system.body);
    }
  }
});

test("Rexonance search points to Yuma's awakened self-resonance canon", () => {
  // Owner's revised canon replaces the former external-gods/trinity summary.
  const rider = byId.get("rexonance-saga");
  for (const keyword of [
    "第五の犬",
    "終焉",
    "自己共鳴",
    "i-2",
    "二角形構造",
    "DEUS SHIFT",
    "REXONANCE PERK",
  ]) {
    assert.ok(rider.keywords.includes(keyword), `${keyword} should be searchable`);
  }
  assert.match(rider.description, /第五の犬として完全覚醒した悠真/);
  assert.match(rider.description, /自身の『終焉』/);
});
