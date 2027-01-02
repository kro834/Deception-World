import { SITE_PAGE_ENTRIES } from "./site-page-registry.ts";
import { isFinalStageRecord } from "./sweet-war.ts";
import { DREAM_CHAPTERS } from "./dream-chapter-index.ts";
import { EPISODE_ROUTE_META, LATEST_PUBLISHED_EPISODE } from "./episode-route-meta.ts";
import { matchesStoryReference, recordQueryWords } from "./record-query.ts";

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
  chapter: "ドリームチャプター",
} as const;
export const CIPHER_CIVILIAN_ALIASES = ["リュシアン・ヴァレール", "Lucien Valère"] as const;

const person = (id: string, title: string, path: string, aliases: string[] = []): LibraryEntry => ({
  id,
  title,
  path,
  kind: "person",
  description: "公開されている人物資料を開く。",
  aliases,
});
const WORLD_EPISODE_LIBRARY_COPY: Partial<Record<string, Pick<LibraryEntry, "description" | "aliases">>> = {
  "01": {
    description: "アザト事変後の荒廃した碧栄。追われる悠真と死んだはずのベルの再会。",
    aliases: ["hide and seek", "アザト事変", "アザト", "碧栄"],
  },
  "02": {
    description: "ローアが語るアザト事件の真相と、REALMSフランス本部への潜入。",
    aliases: ["アザト", "アザト事変"],
  },
  "03": {
    description: "碧栄壊滅の元凶がアザトであるという報告と、異界の天守閣での攻防。",
    aliases: ["アザト", "碧栄壊滅"],
  },
  "04": {
    description: "悠真の夢の深層での激突と、天守閣に現れる無管理の脅威。",
    aliases: [],
  },
  "06": {
    description: "仮面ライダーレクソナンスサーガとヴァルグを巡る本編の記録。",
    aliases: ["レクソナンス", "ヴァルグ", "極小主権宇宙"],
  },
  "07": {
    description: "潮見坂を襲う第三の“犬”アガサ。悠真を捕らえに来たリュシアンは、妹ニナの声がシエルの中に残っていないかと尋ねる。",
    aliases: ["ラグナロク", "潮見坂", "アガサ", "カモメ", "リュシアン・ヴァレール", "ニナ", "エレーヌ", "梢", "ユーフォニアム", "開扉", "EDEN", "エデン", "エウレル", "死の棺", "サイファー ラグナロク"],
  },
  "08-1": {
    description: "南極の氷の上で、ゼウスはリュシアンに力を貸すと申し出た。碧栄の十五人を捜すため、二人は誰の魂も削らずに境界を断つ方法を探る。",
    aliases: ["呪詛", "セレナーデ", "Serenade", "南極", "五代目ゼウス", "ロザ", "久我", "アルケオン", "境界・帰還監査役"],
  },
  "05": {
    description: "第二の犬ヴァルグ来訪、ストーンヘンジ零距離防衛戦、死者の研究室でのステラコア超共鳴とレクソナンスサーガ顕現。",
    aliases: ["ヴァルグ", "ストーンヘンジ", "死者の研究室", "再定義", "ステラコア", "レクソナンスサーガ"],
  },
};

const WORLD_EPISODE_ENTRIES = EPISODE_ROUTE_META.map(({ no, title }): LibraryEntry => {
  const copy = WORLD_EPISODE_LIBRARY_COPY[no];
  const latest = no === LATEST_PUBLISHED_EPISODE.no;
  const description = copy?.description ?? "あらすじ、場面カット、登場人物を収録。";
  return {
    id: `world-ep-${no}`,
    title: `EP.${no} ／ ${title}`,
    path: `/world/ep/${no}`,
    kind: "page",
    description: latest ? `最新話特設。${description}` : description,
    aliases: [
      `ep${no.replace(/^0/, "")}`, `ep${no}`, `episode ${no.replace(/^0/, "")}`, title,
      ...(copy?.aliases ?? []),
      ...(latest ? ["最新話"] : []),
    ],
  };
});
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
    "cipher", "サイファー", ...CIPHER_CIVILIAN_ALIASES,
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
      "ドリームチャプター",
      "dream chapter",
      "夢境戦役",
      "本編一年前",
      ...(no === "5" ? ["saku", "take back the saku", "怪作奪還"] : []),
      ...(no === "6" ? ["オムニアムカプセム", "ラストディルクルム", "鳴神", "レムノン", "誘爆・スターマイン", "ゲムデウスクロノス", "ナイトメアエクスキューション", "ニヒル", "アルカナイトシャドウ", "怪作", "永守", "伴蔵", "ジーク", "赤い月"] : []),
      ...(no === DREAM_CHAPTERS.at(-1)?.no ? ["最新改稿盤"] : []),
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
const libraryText = new WeakMap<LibraryEntry, string>();
function searchText(entry: LibraryEntry) {
  let key = libraryText.get(entry);
  if (key === undefined) {
    key = normalizeLibraryQuery([entry.title, entry.description, ...entry.aliases].join(" "));
    libraryText.set(entry, key);
  }
  return key;
}

export function searchLibrary(query: string, kind: LibraryKind | "all" = "all"): LibraryEntry[] {
  const terms = recordQueryWords(query).map(({ text, reference }) => ({
    text: normalizeLibraryQuery(text),
    reference,
  }));
  return LIBRARY_ENTRIES.filter(
    (entry) =>
      (kind === "all" || entry.kind === kind) &&
      terms.every(({ text, reference }) =>
        reference
          ? matchesStoryReference(reference, entry.path, entry.hash)
          : searchText(entry).includes(text),
      ),
  );
}
export function findLibraryLocation(path: string, hash = ""): LibraryEntry | undefined {
  const fragment =
    path === "/final-stage" && isFinalStageRecord(hash) ? "archive" : hash.replace(/^#/, "");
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
