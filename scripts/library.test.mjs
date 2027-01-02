import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import test from "node:test";
import { LIBRARY_ENTRIES, findLibraryLocation, searchLibrary } from "../src/lib/library-data.ts";
import { DREAM_CASES } from "../src/components/dream-chapter/dream-chapter-data.ts";
import { EPISODE_ROUTE_META } from "../src/lib/episode-route-meta.ts";
import {
  addLibraryVisit,
  emptyLibrarySaved,
  parseLibrarySaved,
  toggleLibraryBookmark,
  RECENT_LIMIT,
  writeLibrarySaved,
} from "../src/lib/library-storage.ts";

test("library metadata links to published routes and existing dream chapters", () => {
  assert.equal(new Set(LIBRARY_ENTRIES.map((entry) => entry.id)).size, LIBRARY_ENTRIES.length);
  const source = readFileSync(
    new URL("../src/lib/dream-chapter-index.ts", import.meta.url),
    "utf8",
  );
  for (const entry of LIBRARY_ENTRIES) {
    const route = entry.path.startsWith("/riders/")
      ? "riders/$id"
      : entry.path.startsWith("/world/ep/")
        ? "world_.ep.$no"
        : entry.path.slice(1);
    assert.ok(existsSync(new URL(`../src/routes/${route}.tsx`, import.meta.url)), entry.path);
    if (entry.kind === "chapter")
      assert.ok(source.includes(`title: "${entry.title.split(" ／ ")[1]}"`));
  }
  assert.equal(LIBRARY_ENTRIES.filter((entry) => entry.path.startsWith("/riders/")).length, 8);
  assert.deepEqual(
    LIBRARY_ENTRIES.filter((entry) => entry.kind === "chapter").map((entry) => ({
      title: entry.title,
      hash: entry.hash,
    })),
    DREAM_CASES.map((episode) => ({
      title: `CASE ${episode.no} ／ ${episode.title}`,
      hash: `dream-case-${episode.no}`,
    })),
  );
  const chapterPage = readFileSync(
    new URL("../src/components/dream-chapter/dream-chapter.tsx", import.meta.url),
    "utf8",
  );
  assert.ok(chapterPage.includes("id={`dream-case-${episode.no}`}"));
  const nav = readFileSync(
    new URL("../src/components/world/dossier-nav.tsx", import.meta.url),
    "utf8",
  );
  for (const entry of LIBRARY_ENTRIES.filter(
    (entry) => entry.kind === "person" && entry.id !== "yoake-mamori" && entry.id !== "dante",
  ))
    assert.ok(nav.includes(`href: "${entry.path}"`), entry.path);
  const final = LIBRARY_ENTRIES.find((entry) => entry.id === "final");
  assert.equal(final.title, "ファイナルステージ");
  assert.ok(searchLibrary("ファーフロムサーガ").includes(final));
});
test("the episode shelf lists published metadata and points 最新話 to its newest episode", () => {
  const entries = LIBRARY_ENTRIES.filter((entry) => entry.path.startsWith("/world/ep/"));
  assert.deepEqual(
    entries.map(({ path, title }) => ({ path, title })),
    EPISODE_ROUTE_META.map(({ no, title }) => ({
      path: `/world/ep/${no}`,
      title: `EP.${no} ／ ${title}`,
    })),
  );
  assert.deepEqual(searchLibrary("最新話", "page").map((entry) => entry.path), [entries.at(-1).path]);
  assert.ok(searchLibrary("来訪 ヴァルグ", "page").some((entry) => entry.path === "/world/ep/05"));
});

test("library keeps title and subtitle constraints in copied navigation labels", () => {
  const ids = (q) => searchLibrary(q).map((entry) => entry.id);
  assert.deepEqual(ids("CASE 6「零れる」— Resist Despair."), ["dream-case-6"]);
  assert.deepEqual(ids("CASE 2「開ける」本編を開く"), ["dream-case-2"]);
  assert.deepEqual(ids("EP.07「RAGNAROK」を開く"), ["world-ep-07"]);
  for (const q of ["EP.08-1「呪詛 Serenade」を開く", "第８話 呪詛", "EP8-1 セレナーデ", "最新話 帰還監査役"])
    assert.deepEqual(ids(q), ["world-ep-08-1"], q);
  assert.deepEqual(ids("EP.08-2"), []);
  assert.deepEqual(ids("開扉 EDEN"), ["world-ep-07"]);
  assert.deepEqual(ids("CASE 6 アルカナイトシャドウ"), ["dream-case-6"]);
  assert.deepEqual(ids("『RAGNAROK』"), ["world-ep-07"]);
  assert.deepEqual(ids("CASE 5：『叛く』"), ["dream-case-5"]);
  assert.deepEqual(ids("CASE 6：『零れる』— Resist Despair."), ["dream-case-6"]);
  assert.deepEqual(ids("CASE 6「零れる」— A Mismatched Subtitle."), []);
  assert.deepEqual(ids("CASE 5「零れる」— Resist Despair."), []);
  assert.deepEqual(ids("EP.99「RAGNAROK」を開く"), []);
});

test("library recognises printed references without matching a digit in another record", () => {
  for (const q of ["第六話", "第６話", "エピソード6", "ＥＰ．０６", "EP 6", "EP.06「REXONANCE」"])
    assert.deepEqual(searchLibrary(q).map((entry) => entry.id), ["world-ep-06"], q);
  for (const q of ["CASE 05", "ケース５", "CASE.5", "ＣＡＳＥ ５「叛く」"])
    assert.deepEqual(searchLibrary(q).map((entry) => entry.id), ["dream-case-5"], q);
  assert.deepEqual(searchLibrary("ＥＰ．０７「RAGNAROK」").map((entry) => entry.id), ["world-ep-07"]);
  assert.deepEqual(searchLibrary("ケース６「零れる」").map((entry) => entry.id), ["dream-case-6"]);
  assert.deepEqual(searchLibrary("Resist Despair").map((entry) => entry.id), ["dream-case-6"]);
  assert.deepEqual(searchLibrary("最新改稿盤").map((entry) => entry.id), ["dream-case-6"]);
  assert.deepEqual(searchLibrary("CASE 20"), []);
  assert.deepEqual(searchLibrary("第5話 ヴァルグ").map((entry) => entry.id), ["world-ep-05"]);
  assert.deepEqual(searchLibrary("第5話", "person"), []);
});

test("the people shelf finds the published rider dossiers by their civilian identities", () => {
  const names = [
    ["シエル", "saga"], ["月城 悠真", "saga"], ["ベル・アレイン", "realm"],
    ["ローア", "lore"], ["レックス・ロワ", "vandal"], ["在原華火", "leddic"],
    ["紅城真守", "argenome"], ["ジェームズ・スミス", "over-zeztz"],
    ["リュシアン・ヴァレール", "cipher"],
  ];
  for (const [name, id] of names) {
    assert.ok(
      searchLibrary(name, "person").some((entry) => entry.path === `/riders/${id}`),
      name,
    );
  }
  // The shelf's own example, and the other confirmed Leddic partner.
  assert.deepEqual(searchLibrary("しえる", "person").map((entry) => entry.path), ["/riders/saga"]);
  assert.ok(searchLibrary("無神 千桐", "person").some((entry) => entry.path === "/riders/leddic"));
  assert.ok(searchLibrary("リュシアン  ヴァレール", "person").some((entry) => entry.path === "/riders/cipher"));
});
test("search accepts Japanese script, full width Latin, punctuation, and multiple terms", () => {
  // The retired standalone page is never a result, even for current dossier aliases.
  assert.equal(searchLibrary("しえる").some((entry) => entry.id === "ciel"), false);
  assert.ok(LIBRARY_ENTRIES.every((entry) => entry.id !== "ciel" && entry.path !== "/characters/ciel"));
  assert.ok(searchLibrary("ＳＡＧＡ", "person").some((entry) => entry.id === "saga"));
  assert.ok(searchLibrary("れっくすろわ").some((entry) => entry.id === "rex-loi"));
  assert.deepEqual(
    searchLibrary("CASE ２", "chapter").map((entry) => entry.id),
    ["dream-case-2"],
  );
  assert.equal(searchLibrary("nonexistent").length, 0);
  assert.ok(searchLibrary("展示", "page").some((entry) => entry.id === "gallery"));
});
test("chapter location takes priority while unknown anchors resolve to the published page", () => {
  assert.equal(findLibraryLocation("/dream-chapter", "#dream-case-2").id, "dream-case-2");
  assert.equal(findLibraryLocation("/dream-chapter", "#unknown").id, "dream");
  assert.equal(findLibraryLocation("/api/export"), undefined);
});
test("storage validates version, limits, IDs, timestamps, and deduplicates", () => {
  assert.deepEqual(parseLibrarySaved(null), emptyLibrarySaved());
  assert.throws(() => parseLibrarySaved('{"version":2,"bookmarks":[],"recent":[]}'));
  assert.throws(() => parseLibrarySaved('{"version":1,"bookmarks":["foreign"],"recent":[]}'));
  assert.throws(() =>
    parseLibrarySaved(
      JSON.stringify({ version: 1, bookmarks: [], recent: [{ id: "saga", at: -1 }] }),
    ),
  );
  assert.throws(() =>
    parseLibrarySaved(
      JSON.stringify({ version: 1, bookmarks: [], recent: Array(17).fill({ id: "saga", at: 1 }) }),
    ),
  );
  assert.deepEqual(
    parseLibrarySaved(JSON.stringify({ version: 1, bookmarks: ["saga", "saga"], recent: [] }))
      .bookmarks,
    ["saga"],
  );
});
test("bookmarks toggle and recent visits remain unique and bounded", () => {
  let saved = toggleLibraryBookmark(emptyLibrarySaved(), "saga");
  assert.deepEqual(saved.bookmarks, ["saga"]);
  assert.deepEqual(toggleLibraryBookmark(saved, "saga").bookmarks, []);
  assert.throws(() => toggleLibraryBookmark(saved, "foreign"));
  for (const [index, entry] of LIBRARY_ENTRIES.entries())
    saved = addLibraryVisit(saved, entry.id, index);
  assert.equal(saved.recent.length, RECENT_LIMIT);
  saved = addLibraryVisit(saved, "saga", 100);
  assert.equal(saved.recent[0].id, "saga");
  assert.equal(saved.recent.filter((item) => item.id === "saga").length, 1);
});

test("persistence preserves latest tab state and never replaces corrupt or denied storage", () => {
  let raw = JSON.stringify(toggleLibraryBookmark(emptyLibrarySaved(), "realm"));
  const storage = {
    getItem: () => raw,
    setItem: (_key, value) => {
      raw = value;
    },
  };
  const saved = writeLibrarySaved(storage, (state) => toggleLibraryBookmark(state, "saga"));
  assert.deepEqual(saved.bookmarks, ["realm", "saga"]);
  const before = raw;
  assert.throws(() =>
    writeLibrarySaved(
      {
        ...storage,
        setItem: () => {
          throw new Error("QuotaExceededError");
        },
      },
      (state) => toggleLibraryBookmark(state, "lore"),
    ),
  );
  assert.equal(raw, before);
  raw = "invalid";
  assert.throws(() => writeLibrarySaved(storage, (state) => toggleLibraryBookmark(state, "lore")));
  assert.equal(raw, "invalid");
  assert.throws(() =>
    writeLibrarySaved(
      {
        ...storage,
        getItem: () => {
          throw new Error("SecurityError");
        },
      },
      (state) => state,
    ),
  );
});


test("paragraph and nested chapter anchors keep the correct chapter with complete ID boundaries", () => {
  for (const fragment of ["#dream-case-2-paragraph-3", "dream-case-2-paragraph-1", "#dream-case-2-summary"]) {
    assert.equal(findLibraryLocation("/dream-chapter", fragment)?.id, "dream-case-2");
  }
  for (const fragment of ["#dream-case-20-paragraph-3", "#dream-case-2x-paragraph-3", "#dream-case-99-paragraph-1"]) {
    assert.equal(findLibraryLocation("/dream-chapter", fragment)?.id, "dream");
  }
  assert.equal(findLibraryLocation("/world", "#dream-case-2-paragraph-3")?.id, "world");
});

test("the added chronology terms lead to the existing episode and case records", () => {
  assert.deepEqual(searchLibrary("潮見坂").map(({ id }) => id), ["world-ep-07"]);
  assert.deepEqual(searchLibrary("オムニアムカプセム").map(({ id }) => id), ["dream-case-6"]);
});

test("December 25 episode and case searches open the correct story", () => {
  for (const term of ["ニナ", "エレーヌ", "ユーフォニアム", "カモメ"]) {
    assert.ok(searchLibrary(term).some(entry => entry.id === "world-ep-07" && entry.path === "/world/ep/07"), term);
  }
  for (const term of ["鳴神", "誘爆・スターマイン", "ナイトメアエクスキューション"]) {
    assert.ok(searchLibrary(term).some(entry => entry.id === "dream-case-6" && entry.hash === "dream-case-6"), term);
  }
});
