import type { DreamChronicleEvent } from "./dream-chapter-extra-data";

export const DREAM_READING_ARCHIVE_KEY = "dream-reading-archive-paragraph-v1";
export type ReadingArchiveEntry = {
  kind: "人物" | "用語";
  name: string;
  first: number;
  evidence: DreamChronicleEvent[];
};

const DREAM_ARCHIVE_PERSON_CANONICAL: Readonly<Record<string, string>> = {
  夕夏: "暁夕夏",
  "東風谷 慶弥": "東風谷慶弥",
  "日縄 一希 / Dyna・Mite": "Dyna・Mite",
  日縄一希: "Dyna・Mite",
  "狗瓦 雷": "狗瓦",
  狗瓦雷: "狗瓦",
};

const DREAM_ARCHIVE_PERSON_PATTERNS: Readonly<Record<string, readonly RegExp[]>> = {
  東風谷慶弥: [/東風谷\s*慶弥/u, /暁\s*慶弥/u, /慶弥/u],
  東風谷早苗: [/東風谷\s*早苗/u, /早苗/u],
  博麗霊夢: [/博麗\s*霊夢/u, /霊夢/u],
  八雲紫: [/八雲\s*紫/u, /(?<![青紅赤黒薄濃])紫(?!の(?:蝶|粒子|波動|光|霧|煙|炎)|色|紺|電|煙)/u],
  霧雨魔理沙: [/霧雨\s*魔理沙/u, /魔理沙/u],
  魂魄妖夢: [/魂魄\s*妖夢/u, /妖夢/u],
  暁夕夏: [/暁\s*夕夏/u, /夕夏/u],
  八意永琳: [/八意\s*永琳/u, /永琳/u],
  "鈴仙・優曇華院・イナバ": [/鈴仙・優曇華院・イナバ/u, /鈴仙/u, /優曇華/u],
  永守荘司: [/永守\s*荘司/u, /永守(?!組|邸|亭)/u],
  "Dyna・Mite": [/Dyna・Mite/u, /日縄\s*一希/u, /花火屋/u],
  博麗芽依: [/博麗\s*芽依/u, /芽依/u],
  ベル: [/(?<![ァ-ヶー])ベル(?![ァ-ヶー])/u],
  サヨ: [/(?<![ァ-ヶー])サヨ(?![ァ-ヶー])/u],
  ソル: [/(?<![ァ-ヶー])ソル(?![ァ-ヶー])/u],
  アリス: [/(?<![ァ-ヶー])アリス(?![ァ-ヶー])/u],
  ウツロ: [/(?<![ァ-ヶー])ウツロ(?![ァ-ヶー])/u],
  クロク: [/(?<![ァ-ヶー])クロク(?![ァ-ヶー])/u],
  ムツキ: [/(?<![ァ-ヶー])ムツキ(?![ァ-ヶー])/u],
  古明地さとり: [/古明地\s*さとり/u, /さとり/u],
  古明地こいし: [/古明地\s*こいし/u, /こいし/u],
  八雲藍: [/八雲\s*藍/u, /(?<!伽)藍(?!天|色|染)/u],
  "ドレミー・スイート": [/ドレミー・スイート/u, /ドレミー/u],
  八坂神奈子: [/八坂\s*神奈子/u, /神奈子/u],
  洩矢諏訪子: [/洩矢\s*諏訪子/u, /諏訪子/u],
  聖白蓮: [/聖\s*白蓮/u, /白蓮/u],
  豊聡耳神子: [/豊聡耳\s*神子/u, /(?<!巫)神子/u],
  寅丸星: [/寅丸\s*星/u, /(?<![七凶惑流恒新図目黒白金火水木土])星(?![熊剣々座雲屑光辰])/u],
  秦こころ: [/秦\s*こころ/u, /(?<![とどころ心])こころ/u],
  風見幽香: [/風見\s*幽香/u, /幽香/u],
  射命丸文: [
    /射命丸\s*文/u,
    /(?<![一二三四五六七八九十百千万同原前本長短恋花神呪注構天人地の])文(?![々字化明章脈献面語庫芸])/u,
  ],
  犬走椛: [/犬走\s*椛/u, /椛/u],
  姫海棠はたて: [/姫海棠\s*はたて/u, /はたて/u],
  二ッ岩マミゾウ: [/二ッ岩\s*マミゾウ/u, /マミゾウ/u],
  "レミリア・スカーレット": [/レミリア・スカーレット/u, /レミリア/u],
  "フランドール・スカーレット": [/フランドール・スカーレット/u, /フランドール/u],
  紅美鈴: [/紅\s*美鈴/u, /美鈴/u],
  十六夜咲夜: [/十六夜\s*咲夜/u, /咲夜/u],
  "パチュリー・ノーレッジ": [/パチュリー・ノーレッジ/u, /パチュリー/u],
  西行寺幽々子: [/西行寺\s*幽々子/u, /幽々子/u],
  狐川流壱: [/狐川\s*流壱/u, /流壱/u],
  因幡てゐ: [/因幡\s*てゐ/u, /てゐ/u],
  藤原妹紅: [/藤原\s*妹紅/u, /妹紅/u],
  蓬莱山輝夜: [/蓬莱山\s*輝夜/u, /輝夜/u],
  星熊勇儀: [/星熊\s*勇儀/u, /勇儀/u],
  "コードナンバー：ワン": [/コードナンバー：ワン/u, /(?<![ァ-ヶー])ワン(?![ァ-ヶー])/u],
  "コードナンバー：ナイン": [/コードナンバー：ナイン/u, /(?<![ァ-ヶー])ナイン(?![ァ-ヶー])/u],
  万津莫: [/万津\s*莫/u, /(?<![寂静広漠])莫(?![大然])/u],
  音澄宙: [/音澄\s*宙/u, /(?<!宇)宙(?!(?:から|へ|に|を|で|返|吊|舞|浮))/u],
  コードレムノン: [/コードレムノン/u, /レムノン/u],
  狗瓦: [/狗瓦\s*雷/u, /狗瓦/u],
  コードワイルド: [/コードワイルド/u, /(?<![ァ-ヶー])ルシファー(?![ァ-ヶー])/u],
};

const DREAM_ARCHIVE_TERM_PATTERNS: Readonly<Record<string, readonly RegExp[]>> = {
  "CLOCK UP": [/CLOCK\s*UP/iu, /クロックアップ/u],
};

export function canonicalArchivePeople(names: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of names) {
    const canonical = DREAM_ARCHIVE_PERSON_CANONICAL[raw] ?? raw;
    if (!seen.has(canonical)) {
      seen.add(canonical);
      result.push(canonical);
    }
  }
  return result;
}

export function matchesArchivePerson(text: string, name: string): boolean {
  const canonical = DREAM_ARCHIVE_PERSON_CANONICAL[name] ?? name;
  const patterns = DREAM_ARCHIVE_PERSON_PATTERNS[canonical];
  if (patterns) return patterns.some((pattern) => pattern.test(text));
  return text.includes(canonical);
}

export function matchesArchiveTerm(text: string, term: string): boolean {
  if (text.includes(term)) return true;
  const patterns = DREAM_ARCHIVE_TERM_PATTERNS[term];
  if (patterns?.some((pattern) => pattern.test(text))) return true;
  if (/[/／]/u.test(term)) {
    const parts = term
      .split(/\s*[/／]\s*/u)
      .map((part) => part.trim())
      .filter((part) => part.length >= 2);
    if (parts.length > 1) return parts.some((part) => text.includes(part));
  }
  return false;
}

export function archivePassage(event: DreamChronicleEvent) {
  return (
    event.text ??
    event.segments
      .map((segment) => `${segment.by ? `${segment.by}：` : ""}${segment.text}`)
      .join("\n")
  );
}
/** Missing and explicitly unread both mean 0. Only a damaged value warrants a warning. */
export function decodeArchiveProgress(raw: string | null, maximum: number) {
  if (raw === null) return 0;
  try {
    const value: unknown = JSON.parse(raw);
    return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= maximum
      ? value
      : null;
  } catch {
    return null;
  }
}
export function parseArchiveProgress(raw: string | null, maximum: number) {
  return decodeArchiveProgress(raw, maximum) ?? 0;
}
export function buildReadingArchive(
  events: readonly DreamChronicleEvent[],
  terms: readonly string[],
  progress: number,
): ReadingArchiveEntry[] {
  const entries = new Map<string, ReadingArchiveEntry>();
  for (const event of events) {
    if (event.no > progress) continue;
    const text = archivePassage(event);
    const mentions: [ReadingArchiveEntry["kind"], string][] = [
      ...event.cast.map((name): ["人物", string] => ["人物", name]),
      ...terms
        .filter((name) => matchesArchiveTerm(text, name))
        .map((name): ["用語", string] => ["用語", name]),
    ];
    for (const [kind, name] of mentions) {
      const key = `${kind}:${name}`;
      const previous = entries.get(key);
      if (previous) {
        if (!previous.evidence.includes(event)) previous.evidence.push(event);
      } else entries.set(key, { kind, name, first: event.no, evidence: [event] });
    }
  }
  return [...entries.values()];
}
export function searchReadingArchive(entries: readonly ReadingArchiveEntry[], query: string) {
  const normalize = (text: string) => text.normalize("NFKC").toLocaleLowerCase("ja");
  const words = normalize(query).trim().split(/\s+/u).filter(Boolean);
  return entries.filter((entry) => {
    const text = normalize(
      [entry.name, entry.kind, ...entry.evidence.map(archivePassage)].join(" "),
    );
    return words.every((word) => text.includes(word));
  });
}
