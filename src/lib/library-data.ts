import { SITE_PAGE_ENTRIES } from "./site-page-registry.ts";
import { DREAM_CHAPTERS } from "./dream-chapter-index.ts";

export type LibraryKind = "page" | "person" | "chapter";
export type LibraryEntry = {
  id: string;
  title: string;
  kind: LibraryKind;
  path: string;
  hash?: string;
  description: string;
  aliases: string[];
};
export const LIBRARY_KINDS = {
  page: "展示・アーカイブ",
  person: "人物資料",
  chapter: "夢の章",
} as const;
const person = (id: string, title: string, path: string, aliases: string[] = []): LibraryEntry => ({
  id,
  title,
  path,
  kind: "person",
  description: "公開されている人物資料を開く。",
  aliases,
});
const WORLD_EPISODE_ENTRIES: readonly LibraryEntry[] = [
  {
    id: "world-ep-01",
    title: "EP.01 ／ HIDE-AND-SEEK",
    path: "/world/ep/01",
    kind: "page",
    description: "アザト事変後の荒廃した碧栄。追われる悠真と死んだはずのベルの再会。",
    aliases: ["ep1", "ep01", "episode 1", "hide and seek", "アザト事変", "アザト", "碧栄"],
  },
  {
    id: "world-ep-02",
    title: "EP.02 ／ LEGENDS",
    path: "/world/ep/02",
    kind: "page",
    description: "ローアが語るアザト事件の真相と、REALMSフランス本部への潜入。",
    aliases: ["ep2", "ep02", "episode 2", "legends", "アザト", "アザト事変"],
  },
  {
    id: "world-ep-03",
    title: "EP.03 ／ DECEPTION WORLD",
    path: "/world/ep/03",
    kind: "page",
    description: "碧栄壊滅の元凶がアザトであるという報告と、異界の天守閣での攻防。",
    aliases: ["ep3", "ep03", "episode 3", "アザト", "碧栄壊滅"],
  },
  {
    id: "world-ep-04",
    title: "EP.04 ／ 癒えぬ傷を負った者共",
    path: "/world/ep/04",
    kind: "page",
    description: "悠真の夢の深層での激突と、天守閣に現れる無管理の脅威。",
    aliases: ["ep4", "ep04", "episode 4", "癒えぬ傷を負った者共"],
  },
  {
    id: "world-ep-05",
    title: "EP.05 ／ 来訪",
    path: "/world/ep/05",
    kind: "page",
    description: "最新話特設。第二の犬ヴァルグ来訪、ストーンヘンジ零距離防衛戦、死者の研究室でのステラコア超共鳴とレクソナンスサーガ顕現。",
    aliases: ["ep5", "ep05", "episode 5", "来訪", "ヴァルグ", "ストーンヘンジ", "死者の研究室", "再定義", "ステラコア", "レクソナンスサーガ", "最新話"],
  },
];
// Navigation metadata only: no story prose or large page modules are bundled here.
export const LIBRARY_ENTRIES: readonly LibraryEntry[] = [
  ...SITE_PAGE_ENTRIES.map((entry): LibraryEntry =>
    entry.id === "world"
      ? { ...entry, kind: "page", aliases: [...entry.aliases, "アザト", "アザト事変"] }
      : entry.id === "dream"
        ? { ...entry, kind: "page", aliases: [...entry.aliases, "夢境戦役", "本編一年前", "saku"] }
        : { ...entry, kind: "page" },
  ),
  ...WORLD_EPISODE_ENTRIES,
  // Current rider dossiers double as character files. Search their published
  // civilian names without creating another shelf record or retired route.
  person("saga", "仮面ライダーサーガ", "/riders/saga", [
    "saga", "サーガ", "シエル", "月城悠真", "Yuma Tsukishiro",
  ]),
  person("realm", "仮面ライダーレルム", "/riders/realm", ["realm", "レルム", "ベル・アレイン", "Bell Alain"]),
  person("lore", "仮面ライダーローア", "/riders/lore", ["lore", "ローア"]),
  person("vandal", "仮面ライダーヴァンダール", "/riders/vandal", ["vandal", "ヴァンダール", "レックス・ロワ"]),
  person("leddic", "仮面ライダーレディック", "/riders/leddic", [
    "leddic", "レディック", "在原華火", "無神千桐", "Hanaka Arihara",
  ]),
  person("argenome", "仮面ライダーアルゲノム", "/riders/argenome", ["argenome", "アルゲノム", "紅城真守"]),
  person("over-zeztz", "仮面ライダーオーバーゼッツ", "/riders/over-zeztz", [
    "over zeztz",
    "オーバーゼッツ",
    "ジェームズ・スミス",
    "James Smith",
  ]),
  person("cipher", "仮面ライダーサイファー", "/riders/cipher", [
    "cipher", "サイファー", "リュシアン・ヴァレール", "Lucien Valère",
  ]),
  person("zeus", "ゼウス", "/managers/zeus", ["zeus", "六詠"]),
  person("rex-loi", "レックス・ロワ", "/managers/rex-loi", ["rex loi", "レックスロワ", "六詠"]),
  person("shuza", "シュザ", "/managers/shuza", ["shuza", "六詠"]),
  person("lejas", "レジャス", "/managers/lejas", ["lejas", "六詠"]),
  person("opus", "オパス", "/managers/opus", ["opus", "六詠"]),
  person("reemu", "リームー", "/managers/reemu", ["reemu", "六詠"]),
  person("terra", "テラ・アレイン", "/characters/terra", ["terra", "テラアレイン"]),
  person("luna", "ルナ・アレイン", "/characters/luna", ["luna", "ルナアレイン"]),
  person("dante", "ダンテ／ヴァルグ", "/characters/dante", ["dante", "無管理", "ヴァルグ", "varg", "第二の犬", "原圧", "満腹のヴァルグ", "亡界", "滅界", "赤い星雲"]),
  person("yoake-mamori", "夜明護尊", "/characters/yoake-mamori", ["yoake mamori"]),
  ...DREAM_CHAPTERS.map(({ title, no, motto, lead }): LibraryEntry => ({
    id: `dream-case-${no}`,
    title: `CASE ${no} ／ ${title}`,
    path: "/dream-chapter",
    hash: `dream-case-${no}`,
    kind: "chapter",
    description: lead,
    aliases: [
      `case ${no}`,
      `case${no}`,
      motto,
      "夢の章",
      "dream chapter",
      "夢境戦役",
      "本編一年前",
      ...(no === "5" ? ["saku", "take back the saku", "怪作奪還", "最新改稿盤"] : []),
    ],
  })),
];
export function normalizeLibraryQuery(value: string): string {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, (letter) => String.fromCharCode(letter.charCodeAt(0) - 0x60))
    .replace(/[\s・／/–—_-]+/g, "");
}
export function searchLibrary(query: string, kind: LibraryKind | "all" = "all"): LibraryEntry[] {
  const terms = query.trim().split(/\s+/).map(normalizeLibraryQuery).filter(Boolean);
  return LIBRARY_ENTRIES.filter(
    (entry) =>
      (kind === "all" || entry.kind === kind) &&
      terms.every((term) =>
        normalizeLibraryQuery(
          [entry.title, entry.description, ...entry.aliases].join(" "),
        ).includes(term),
      ),
  );
}
export function findLibraryLocation(path: string, hash = ""): LibraryEntry | undefined {
  const fragment = hash.replace(/^#/, "");
  return (
    LIBRARY_ENTRIES.find((entry) => entry.path === path && entry.hash === fragment) ??
    // A chapter's paragraphs and nested reading anchors belong to that chapter.
    // Match a complete hyphen boundary, longest first: CASE 2 is never CASE 20.
    LIBRARY_ENTRIES.filter((entry) =>
      entry.path === path && entry.kind === "chapter" && entry.hash &&
      fragment.startsWith(`${entry.hash}-`),
    ).sort((first, second) => (second.hash?.length ?? 0) - (first.hash?.length ?? 0))[0] ??
    LIBRARY_ENTRIES.find((entry) => entry.path === path && !entry.hash) ??
    LIBRARY_ENTRIES.find((entry) => entry.path === path)
  );
}
