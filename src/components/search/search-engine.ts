/**
 * The site search engine: pure functions over a prepared, normalised index.
 *
 * Ranking is tiered per search term: a title hit outweighs any alias or
 * keyword hit, which outweighs any description or body hit. Kana, width,
 * case, middle dots, long-vowel marks, ヴ spellings and a few kanji variants
 * are folded; Latin input also matches the romaji of kana names and the
 * English aliases each record carries.
 */
import { matchesStoryReference, recordQueryWords, type RecordQueryWord } from "../../lib/record-query.ts";
import { PHRASE_UNIT_SOURCE } from "../../lib/phrase-units.js";

export type SearchSection = { no: string; title: string };
export type SearchPassage = { hash: string; label: string; text: string };

export type SearchDocument = {
  id: string;
  title: string;
  category: string;
  description: string;
  body?: string;
  keywords?: readonly string[];
  /** Search-only spellings (English, romaji, readings). Never displayed. */
  aliases?: readonly string[];
  to: string;
  hash?: string;
  /** Router search params for the destination (e.g. the Realm archive). */
  search?: Readonly<Record<string, string>>;
  /** A summary card (e.g. the World roster) that defers to the person's own
   * dossier when both match. */
  secondary?: boolean;
  /** An excerpt and anchor for exact name matches, applied after ranking. */
  namedTarget?: { names: readonly string[]; hash: string; snippet: string };
  /** Dossier chapters inside `body`; a body hit opens `#character-section-NN`. */
  sections?: readonly SearchSection[];
  /** Individually addressable passages in the original reading page. */
  passages?: readonly SearchPassage[];
};

export type MatchRange = readonly [start: number, end: number];
export type MatchTier = "title" | "alias" | "text";

export type SearchResult = {
  document: SearchDocument;
  snippet: string;
  score: number;
  tier: MatchTier;
  /** The anchor to open: the matching dossier chapter, or the record's own. */
  hash?: string;
  /** "05 · 章題" when the snippet comes from a dossier chapter. */
  section?: string;
  passage?: boolean;
  titleRanges: MatchRange[];
  snippetRanges: MatchRange[];
  /** The matching name when the result stands for a record found under it. */
  via?: string;
};

const MAX_QUERY_LENGTH = 120;
const MAX_SNIPPET_LENGTH = 180;
const MAX_TERMS = 8;

const VARIANTS: Record<string, string> = {
  髙: "高",
  﨑: "崎",
  邊: "辺",
  邉: "辺",
  澤: "沢",
  濱: "浜",
  齋: "斎",
  齊: "斉",
  嶋: "島",
  嶌: "島",
  國: "国",
  會: "会",
  與: "与",
  櫻: "桜",
  廣: "広",
  惠: "恵",
  眞: "真",
  曻: "昇",
  冨: "富",
  煕: "熙",
};
const VARIANT_PATTERN = new RegExp(`[${Object.keys(VARIANTS).join("")}]`, "g");

/** NFKC, lower case, katakana as hiragana, kanji variants folded. Length-stable
 * per source cluster except where NFKC itself expands (offsets are tracked). */
export function normalizeSearchText(value: string): string {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, (kana) => String.fromCharCode(kana.charCodeAt(0) - 0x60))
    .replace(VARIANT_PATTERN, (kanji) => VARIANTS[kanji] ?? kanji);
}

const LOOSE_SPELLINGS: [RegExp, string][] = [
  [/ゔぁ/g, "ば"],
  [/ゔぃ/g, "び"],
  [/ゔぇ/g, "べ"],
  [/ゔぉ/g, "ぼ"],
  [/ゔ/g, "ぶ"],
  [/ぢ/g, "じ"],
  [/づ/g, "ず"],
  [/を/g, "お"],
];

/** A forgiving key: no spaces, dots, dashes, brackets or long-vowel marks. */
export function looseSearchKey(normalized: string): string {
  let key = normalized.replace(
    /[\s・･·.\-‐–—_〜~/／|｜()（）「」『』【】［］[\]、。,，!！?？:：;'"“”‘’]+/g,
    "",
  );
  for (const [pattern, replacement] of LOOSE_SPELLINGS) key = key.replace(pattern, replacement);
  return key;
}

const ROMAJI: Record<string, string> = {
  あ: "a",
  い: "i",
  う: "u",
  え: "e",
  お: "o",
  か: "ka",
  き: "ki",
  く: "ku",
  け: "ke",
  こ: "ko",
  が: "ga",
  ぎ: "gi",
  ぐ: "gu",
  げ: "ge",
  ご: "go",
  さ: "sa",
  し: "shi",
  す: "su",
  せ: "se",
  そ: "so",
  ざ: "za",
  じ: "ji",
  ず: "zu",
  ぜ: "ze",
  ぞ: "zo",
  た: "ta",
  ち: "chi",
  つ: "tsu",
  て: "te",
  と: "to",
  だ: "da",
  ぢ: "ji",
  づ: "zu",
  で: "de",
  ど: "do",
  な: "na",
  に: "ni",
  ぬ: "nu",
  ね: "ne",
  の: "no",
  は: "ha",
  ひ: "hi",
  ふ: "fu",
  へ: "he",
  ほ: "ho",
  ば: "ba",
  び: "bi",
  ぶ: "bu",
  べ: "be",
  ぼ: "bo",
  ぱ: "pa",
  ぴ: "pi",
  ぷ: "pu",
  ぺ: "pe",
  ぽ: "po",
  ま: "ma",
  み: "mi",
  む: "mu",
  め: "me",
  も: "mo",
  や: "ya",
  ゆ: "yu",
  よ: "yo",
  ら: "ra",
  り: "ri",
  る: "ru",
  れ: "re",
  ろ: "ro",
  わ: "wa",
  ゐ: "i",
  ゑ: "e",
  を: "o",
  ん: "n",
  ゔ: "vu",
  ぁ: "a",
  ぃ: "i",
  ぅ: "u",
  ぇ: "e",
  ぉ: "o",
  ゎ: "wa",
};
const SMALL_Y: Record<string, string> = { ゃ: "a", ゅ: "u", ょ: "o" };
const SMALL_VOWEL: Record<string, string> = { ぁ: "a", ぃ: "i", ぅ: "u", ぇ: "e", ぉ: "o" };

/** Hepburn-style romaji for the kana in a normalised string (other characters
 * pass through, spaces and marks are dropped). ゼウス → zeusu. */
export function toRomaji(normalized: string): string {
  const chars = Array.from(normalized);
  let out = "";
  for (let index = 0; index < chars.length; index += 1) {
    const char = chars[index];
    const next = chars[index + 1];
    if (char === "っ") {
      const following = next ? (ROMAJI[next] ?? "") : "";
      out += following.startsWith("ch") ? "t" : (following[0] ?? "");
      continue;
    }
    if (char === "ー") continue;
    const base = ROMAJI[char];
    if (base === undefined) {
      if (/[\s・･·\-‐–—_/／]/.test(char)) continue;
      out += char;
      continue;
    }
    if (next && SMALL_Y[next] && base.endsWith("i") && base.length > 1) {
      const stem =
        base === "shi" || base === "chi" || base === "ji"
          ? base.slice(0, -1)
          : base.slice(0, -1) + "y";
      out += stem + SMALL_Y[next];
      index += 1;
      continue;
    }
    if (next && SMALL_VOWEL[next] && base.length > 1) {
      out += base.replace(/[aiueo]$/, "") + SMALL_VOWEL[next];
      index += 1;
      continue;
    }
    out += base;
  }
  return out;
}

/** Normalised text plus, for each normalised UTF-16 unit, the source span it came from. */
function normalizeWithSourceOffsets(value: string): {
  text: string;
  starts: number[];
  ends: number[];
} {
  let text = "";
  const starts: number[] = [];
  const ends: number[] = [];
  let offset = 0;
  const characters = Array.from(value);
  for (let index = 0; index < characters.length; index += 1) {
    let cluster = characters[index];
    // Combining marks and half-width voicing marks fold into their base.
    while (
      index + 1 < characters.length &&
      (/\p{M}/u.test(characters[index + 1]) ||
        characters[index + 1] === "ﾞ" ||
        characters[index + 1] === "ﾟ")
    ) {
      index += 1;
      cluster += characters[index];
    }
    const normalized = normalizeSearchText(cluster);
    for (let unit = 0; unit < normalized.length; unit += 1) {
      starts.push(offset);
      ends.push(offset + cluster.length);
    }
    text += normalized;
    offset += cluster.length;
  }
  return { text, starts, ends };
}

/** Every occurrence of every term in `source`, merged, in source offsets. */
export function findMatchRanges(source: string, terms: readonly string[]): MatchRange[] {
  if (!source || !terms.length) return [];
  const { text, starts, ends } = normalizeWithSourceOffsets(source);
  const ranges: [number, number][] = [];
  for (const term of terms) {
    if (!term) continue;
    for (let at = text.indexOf(term); at >= 0; at = text.indexOf(term, at + term.length)) {
      ranges.push([starts[at], ends[at + term.length - 1]]);
      if (ranges.length > 64) break;
    }
  }
  ranges.sort((first, second) => first[0] - second[0] || second[1] - first[1]);
  const merged: [number, number][] = [];
  for (const range of ranges) {
    const last = merged.at(-1);
    if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1]);
    else merged.push([range[0], range[1]]);
  }
  return merged;
}

type PreparedField = { text: string; loose: string; romaji?: string };
type PreparedDocument = {
  document: SearchDocument;
  title: PreparedField;
  titleWords: string[];
  names: { label: string; field?: PreparedField }[];
  description: string;
  body: string;
  passages?: readonly (SearchPassage & { normalized: string })[];
  sectionStarts: { no: string; title: string; at: number }[];
};

const prepareField = (value: string): PreparedField => {
  const text = normalizeSearchText(value);
  return { text, loose: looseSearchKey(text) };
};

// Japanese queries need no romanization. Retain it only once it is requested.
const romanized = (field: PreparedField) => (field.romaji ??= looseSearchKey(toRomaji(field.text)));

// Preparation is per public record: a shelf view does not need an index,
// and a chapter-specific search should not read every other chapter.
const preparedCache = new WeakMap<SearchDocument, PreparedDocument>();

function prepare(document: SearchDocument): PreparedDocument {
  const cached = preparedCache.get(document);
  if (cached) return cached;
  const body = document.body ?? "";
  const sectionStarts: PreparedDocument["sectionStarts"] = [];
  if (document.sections?.length && body) {
    let from = 0;
    for (const section of document.sections) {
      const at = body.startsWith(`${section.title}\n`, from)
        ? from
        : body.indexOf(`\n${section.title}\n`, from);
      if (at < 0) continue;
      sectionStarts.push({ ...section, at });
      from = at + section.title.length;
    }
  }
  const title = prepareField(document.title);
  const prepared = {
    document,
    title,
    titleWords: title.text.split(/[\s・･·/／|｜「」『』()（）]+/).filter(Boolean),
    // Keep the label for spelling suggestions, including bracketed readings
    // whose full text is too long to count as an ordinary keyword.
    names: [...(document.keywords ?? []), ...(document.aliases ?? [])].map((label) => ({
      label,
      field: label.length <= 80 ? prepareField(label) : undefined,
    })),
    description: normalizeSearchText(document.description),
    body: normalizeSearchText(body),
    sectionStarts,
  };
  preparedCache.set(document, prepared);
  return prepared;
}

type Term = RecordQueryWord & { loose: string; latin: boolean };

export function parseSearchTerms(query: string): Term[] {
  const words = recordQueryWords(query.slice(0, MAX_QUERY_LENGTH));
  // Keep the eight-term budget, but never drop a scope supplied after the text.
  if (words.length > MAX_TERMS)
    words.sort((a, b) => Number(Boolean(b.reference)) - Number(Boolean(a.reference)));
  return words
    .slice(0, MAX_TERMS)
    .map((word) => {
      const text = normalizeSearchText(word.text);
      return { ...word, text, loose: looseSearchKey(text), latin: /^[a-z0-9.\-_'&]+$/.test(text) };
    });
}

const TITLE_TIER = 10_000;
const ALIAS_TIER = 1_000;
const BODY_SCORE = 100;

function scoreTerm(entry: PreparedDocument, term: Term): number {
  // Reference words have already selected the document, not a word in its body.
  if (term.reference) return TITLE_TIER;
  const { title } = entry;
  const loose = term.loose || term.text;
  // Title
  if (title.text === term.text || title.loose === loose) return TITLE_TIER * 1.0;
  if (title.text.startsWith(term.text) || title.loose.startsWith(loose)) return TITLE_TIER * 0.85;
  if (entry.titleWords.some((word) => word.startsWith(term.text))) return TITLE_TIER * 0.75;
  if (title.text.includes(term.text) || (loose.length > 2 && title.loose.includes(loose)))
    return TITLE_TIER * 0.65;
  if (term.latin && loose.length >= 2) {
    if (romanized(title).startsWith(loose)) return TITLE_TIER * 0.6;
    if (loose.length >= 3 && romanized(title).includes(loose)) return TITLE_TIER * 0.55;
  }
  // Aliases and keywords
  let best = 0;
  for (const { field: name } of entry.names) {
    if (!name) continue;
    let score = 0;
    if (name.text === term.text || name.loose === loose) score = ALIAS_TIER * 4.5;
    else if (name.text.startsWith(term.text) || name.loose.startsWith(loose))
      score = ALIAS_TIER * 4;
    else if (name.text.includes(term.text) || (loose.length > 2 && name.loose.includes(loose)))
      score = ALIAS_TIER * 3.5;
    else if (term.latin && loose.length >= 2 && romanized(name).startsWith(loose))
      score = ALIAS_TIER * 3;
    else if (term.latin && loose.length >= 3 && romanized(name).includes(loose))
      score = ALIAS_TIER * 2.5;
    if (score > best) best = score;
    if (best === ALIAS_TIER * 4.5) break;
  }
  if (best) return best;
  // Description and body
  if (entry.description.includes(term.text)) return 200;
  if (entry.body.includes(term.text)) return BODY_SCORE;
  return 0;
}

const TIER_RANK: Record<MatchTier, number> = { title: 0, alias: 1, text: 2 };

function tierOf(score: number): MatchTier {
  return score >= TITLE_TIER * 0.5 ? "title" : score >= ALIAS_TIER ? "alias" : "text";
}

const snippetUnits = new RegExp(PHRASE_UNIT_SOURCE, "gu");
const continuation = /[\uDC00-\uDFFF\p{M}ﾞﾟ]/u;

/** Drop a partial name from the context, never from the hit. Look just
 * beyond each cut for the reader's quoted units (up to 24 letters + 『』),
 * without scanning a whole dossier again for each visible result. */
function snippetBounds(text: string, start: number, end: number, words: readonly string[]): MatchRange {
  if (end <= start || (!start && end === text.length)) return [start, end];
  let left = start;
  let right = end;
  const offset = Math.max(0, start - 26);
  for (const match of text.slice(offset, end + 26).matchAll(snippetUnits)) {
    const a = offset + match.index;
    const b = a + match[0].length;
    if (a < start && start < b && b < end) {
      left = b;
      if (/[、。／・]/u.test(text[left])) left++;
    }
    if (start < a && a < end && end < b) right = a;
  }
  // The window is centered on one hit, but another can lie at either edge.
  if (left !== start || right !== end) {
    for (const [a, b] of findMatchRanges(text.slice(start, end), words)) {
      if (start + a < left) left = start;
      if (start + b > right) right = end;
    }
  }
  // Offsets are UTF-16. Keep surrogate pairs and voicing marks together.
  while (left < right && continuation.test(text.charAt(left))) left++;
  while (right > left && continuation.test(text.charAt(right))) right--;
  return [left, right];
}

function snippetAround(source: string, at: number, length: number, words: readonly string[] = []): string {
  const cleaned = source.replace(/\s+/g, " ").trim();
  if (cleaned.length <= MAX_SNIPPET_LENGTH) return cleaned;
  if (at < 0) at = 0;
  let start = Math.max(0, at - Math.min(72, Math.max(0, MAX_SNIPPET_LENGTH - length)));
  let end = Math.min(cleaned.length, Math.max(at + length, start + MAX_SNIPPET_LENGTH));
  if (end - start > MAX_SNIPPET_LENGTH) end = start + MAX_SNIPPET_LENGTH;
  if (end === cleaned.length && end - start < MAX_SNIPPET_LENGTH)
    start = Math.max(0, end - MAX_SNIPPET_LENGTH);
  [start, end] = snippetBounds(cleaned, start, end, words);
  const excerpt = cleaned.slice(start, end).trim();
  return `${start > 0 ? "…" : ""}${excerpt}${end < cleaned.length ? "…" : ""}`;
}

/** First occurrence of each word, in the original text's reading order. */
function firstHits(source: string, terms: readonly string[]): MatchRange[] {
  if (!terms.length || !source) return [];
  const cleaned = source.replace(/\s+/g, " ").trim();
  const { text, starts, ends } = normalizeWithSourceOffsets(cleaned);
  const hits: MatchRange[] = [];
  for (const term of terms) {
    const at = text.indexOf(term);
    if (at >= 0) hits.push([starts[at], ends[at + term.length - 1]]);
  }
  return hits.sort(([a], [b]) => a - b);
}

function firstMatch(source: string, terms: readonly string[]) {
  const [first] = firstHits(source, terms);
  return first ? { at: first[0], length: first[1] - first[0] } : { at: -1, length: 0 };
}

/** A passage qualifies only when it contains every body word. If the words
 * are too far apart for one excerpt, mark the omitted middle explicitly. */
function passageSnippet(source: string, required: readonly string[], words: readonly string[]) {
  // Only body hits locate the passage. A title hit can still be highlighted in it.
  const hits = firstHits(source, required);
  if (!hits.length) return snippetAround(source, -1, 0, words);
  const start = hits[0][0];
  const span = Math.max(...hits.map(([, end]) => end)) - start;
  if (span <= MAX_SNIPPET_LENGTH) return snippetAround(source, start, span, words);

  const cleaned = source.replace(/\s+/g, " ").trim();
  const marked = hits.reduce((sum, [a, b]) => sum + b - a, 0);
  const room = Math.floor((MAX_SNIPPET_LENGTH - marked - hits.length + 1) / (2 * hits.length));
  if (room < 0) return snippetAround(source, start, hits[0][1] - start, words);
  // Trim only the outer edges of each continuous passage. Two hits can
  // share a quoted name which neither window would keep on its own.
  const windows: [number, number][] = [];
  for (const [a, b] of hits) {
    const left = Math.max(0, a - room);
    const right = Math.min(cleaned.length, b + room);
    const previous = windows.at(-1);
    if (previous && left <= previous[1]) previous[1] = Math.max(previous[1], right);
    else windows.push([left, right]);
  }
  let end = 0;
  let excerpt = "";
  for (const [a, b] of windows) {
    const [left, right] = snippetBounds(cleaned, a, b, words);
    if (left > end) excerpt += "…";
    excerpt += cleaned.slice(left, right);
    end = right;
  }
  return end < cleaned.length ? excerpt + "…" : excerpt;
}

function describeMatch(
  entry: PreparedDocument,
  terms: readonly Term[],
  tier: MatchTier,
): Pick<SearchResult, "snippet" | "hash" | "section" | "passage" | "snippetRanges"> {
  const { document } = entry;
  const words = terms.map((term) => term.text);
  const target = tier === "text" ? undefined : document.namedTarget;
  const matchedName = target?.names
    .map(normalizeSearchText)
    .find((name) => name.replace(/\s+/g, "") === words.join(""));
  if (target && matchedName) {
    return {
      hash: target.hash,
      snippet: target.snippet,
      snippetRanges: findMatchRanges(target.snippet, [...words, matchedName]),
    };
  }
  if (document.passages && tier === "text") {
    // An episode title or stage can qualify a query, but all words that
    // matched in the text must occur together before we name one scene.
    const required = terms.filter((term) => scoreTerm(entry, term) < ALIAS_TIER);
    // The full text has already been searched. Only resolve chapter-internal
    // offsets when the reader will see a result from this particular chapter.
    entry.passages ??= document.passages.map((passage) => ({
      ...passage,
      normalized: normalizeSearchText(passage.text),
    }));
    const passage = entry.passages.find((candidate) =>
      required.length > 0 && required.every(({ text }) => candidate.normalized.includes(text)),
    );
    if (passage) {
      const snippet = passageSnippet(passage.text, required.map(({ text }) => text), words);
      return {
        snippet,
        hash: passage.hash,
        section: passage.label,
        passage: true,
        snippetRanges: findMatchRanges(snippet, words),
      };
    }
  }
  // A name or alias hit opens the record itself; only a hit in the text
  // opens the chapter it was found in.
  // With "ゼウス 儀礼化", the title already accounts for ゼウス. Locate
  // the body-only term rather than an earlier repetition of the name.
  const bodyWords = tier === "text"
    ? terms.filter((term) => scoreTerm(entry, term) === BODY_SCORE).map((term) => term.text)
    : [];
  const sharedStart = firstSharedParagraph(entry, bodyWords);
  const paragraphStart = sharedStart >= 0 ? sharedStart : firstMatchingParagraph(entry, bodyWords);
  let snippet: string;
  let hash = document.hash;
  let section: string | undefined;
  if (paragraphStart >= 0 && document.body) {
    const chapter = entry.sectionStarts.filter((item) => item.at <= paragraphStart).at(-1);
    if (chapter) {
      hash = `character-section-${chapter.no}`;
      section = `${chapter.no} · ${chapter.title}`;
    }
    // Body text around the hit, from its own paragraph onwards.
    const source = document.body.slice(paragraphStart);
    const end = source.indexOf("\n");
    const paragraph = end < 0 ? source : source.slice(0, end);
    if (sharedStart >= 0) {
      snippet = passageSnippet(paragraph, [...new Set(bodyWords)], words);
    } else {
      const { at, length } = firstMatch(paragraph, bodyWords);
      snippet = snippetAround(source, at, length, words);
    }
  } else {
    const source = document.description || document.body || "";
    const { at, length } = firstMatch(source, words);
    snippet = snippetAround(source, at, length, words);
  }
  return { snippet, hash, section, snippetRanges: findMatchRanges(snippet, words) };
}

/** Prefer a dossier paragraph that supports all body terms before falling
 * back to the first individual mention. Only visible results need this scan. */
function firstSharedParagraph(entry: PreparedDocument, words: readonly string[]): number {
  const source = entry.document.body;
  if (!source || !entry.sectionStarts.length || !words.some((word) => word !== words[0]))
    return -1;
  let originalStart = 0;
  let start = 0;
  for (;;) {
    const newline = entry.body.indexOf("\n", start);
    const paragraph = newline < 0 ? entry.body.slice(start) : entry.body.slice(start, newline);
    if (words.every((word) => paragraph.includes(word))) return originalStart;
    if (newline < 0) return -1;
    start = newline + 1;
    originalStart = source.indexOf("\n", originalStart) + 1;
  }
}

/** Find the original paragraph containing the first hit. NFKC can expand one
 * part of a Japanese record and contract another by the same amount. Line
 * boundaries survive normalization even when character offsets do not. */
function firstMatchingParagraph(entry: PreparedDocument, words: readonly string[]): number {
  const source = entry.document.body;
  if (!source) return -1;
  let first = -1;
  for (const word of words) {
    const at = entry.body.indexOf(word);
    if (at >= 0 && (first < 0 || at < first)) first = at;
  }
  if (first < 0) return -1;

  let sourceStart = 0;
  for (let newline = entry.body.indexOf("\n"); newline >= 0 && newline < first;
    newline = entry.body.indexOf("\n", newline + 1)) {
    sourceStart = source.indexOf("\n", sourceStart) + 1;
  }
  return sourceStart;
}

/** Snippets, chapter links and highlights are worked out only for the
 * results a page actually renders. */
function lazyResult(
  document: SearchDocument,
  terms: readonly Term[],
  score: number,
  tier: MatchTier,
): SearchResult {
  let described: ReturnType<typeof describeMatch> | undefined;
  let titleRanges: MatchRange[] | undefined;
  const describe = () =>
    (described ??= terms.length
      ? describeMatch(prepare(document), terms, tier)
      : {
          snippet: snippetAround(document.description || document.body || "", -1, 0),
          hash: document.hash,
          snippetRanges: [],
        });
  return {
    document,
    score,
    tier,
    get titleRanges() {
      return (titleRanges ??= findMatchRanges(
        document.title,
        terms.map((term) => term.text),
      ));
    },
    get snippet() {
      return describe().snippet;
    },
    get hash() {
      return describe().hash;
    },
    get section() {
      return describe().section;
    },
    get passage() {
      return describe().passage;
    },
    get snippetRanges() {
      return describe().snippetRanges;
    },
  };
}

export function searchDocuments(
  documents: readonly SearchDocument[],
  query: string,
  category = "all",
): SearchResult[] {
  const terms = parseSearchTerms(query);
  const references = terms.flatMap((term) => term.reference ? [term.reference] : []);
  const whole = normalizeSearchText(query.slice(0, MAX_QUERY_LENGTH).trim());
  const wholeLoose = looseSearchKey(whole);
  const scored: { document: SearchDocument; score: number; tier: MatchTier }[] = [];

  for (const document of documents) {
    if (category !== "all" && document.category !== category) continue;
    if (!terms.length) {
      scored.push({ document, score: 0, tier: "text" });
      continue;
    }
    if (references.some((ref) => !matchesStoryReference(ref, document.to, document.hash))) continue;
    const entry = prepare(document);
    let score = 0;
    let weakest = Infinity;
    let matched = true;
    for (const term of terms) {
      const termScore = scoreTerm(entry, term);
      if (!termScore) {
        matched = false;
        break;
      }
      score += termScore;
      weakest = Math.min(weakest, termScore);
    }
    if (!matched) continue;
    // The whole phrase as typed, then shorter titles first among equals.
    if (terms.length > 1) {
      if (entry.title.text === whole || entry.title.loose === wholeLoose) score += TITLE_TIER * 2;
      else if (entry.title.loose.startsWith(wholeLoose)) score += TITLE_TIER;
      else if (entry.title.loose.includes(wholeLoose)) score += TITLE_TIER / 2;
    }
    score += Math.max(0, 40 - entry.title.text.length) / 10;
    scored.push({ document, score, tier: tierOf(weakest) });
  }

  // A stable sort leaves equal scores in source order.
  if (terms.length) scored.sort((first, second) => second.score - first.score);

  // One result per dossier. A secondary record (the World roster card for a
  // person with their own dossier) stands in only when the dossier itself
  // did not match; the group keeps its best score and tier.
  const groups = new Map<string, (typeof scored)[number] & { best: SearchDocument }>();
  for (const item of scored) {
    const { document } = item;
    const key = document.hash === "dossier-profile" ? `${document.to}#dossier-profile` : document.id;
    const current = groups.get(key);
    if (!current) {
      groups.set(key, { ...item, best: document });
      continue;
    }
    if (current.document.secondary && !document.secondary) current.document = document;
    if (TIER_RANK[item.tier] < TIER_RANK[current.tier]) current.tier = item.tier;
  }
  return Array.from(groups.values(), ({ document, score, tier, best }) => {
    const result = lazyResult(document, terms, score, tier);
    // 月城悠真 found on the roster card opens 仮面ライダーサーガ: say why.
    if (best !== document && tier === "title") result.via = best.title;
    return result;
  });
}

/** Results by category, ordered by each group's best hit (or `order` when browsing). */
export function groupSearchResults(
  results: readonly SearchResult[],
  order: readonly string[],
  ranked: boolean,
): { category: string; results: SearchResult[] }[] {
  const groups = new Map<string, SearchResult[]>();
  if (!ranked) for (const category of order) groups.set(category, []);
  for (const result of results) {
    const list = groups.get(result.document.category) ?? [];
    list.push(result);
    groups.set(result.document.category, list);
  }
  return [...groups]
    .filter(([, list]) => list.length)
    .map(([category, list]) => ({ category, results: list }));
}

// Most names use one UTF-16 unit per character. Only split names that
// contain surrogate pairs so a suggestion window never bisects a character.
function spellingCharacters(value: string) {
  return /[\uD800-\uDFFF]/.test(value) ? Array.from(value) : value;
}

// A miss can compare several thousand windows. Keep the three rows needed
// for adjacent transpositions local to this query, including on early exit.
function spellingDistance(first: string) {
  const a = spellingCharacters(first);
  const rows: number[][] = [[], [], []];
  return (second: string, limit: number) => {
    if (Math.abs(first.length - second.length) > limit) return limit + 1;
    const b = spellingCharacters(second);
    let [previousPrevious, previous, current] = rows;
    for (let j = 0; j <= b.length; j++) previous[j] = j;
    for (let i = 1; i <= a.length; i++) {
      current[0] = i;
      let rowBest = i;
      for (let j = 1; j <= b.length; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        let value = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + cost);
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
          value = Math.min(value, previousPrevious[j - 2] + 1);
        current[j] = value;
        rowBest = Math.min(rowBest, value);
      }
      if (rowBest > limit) return limit + 1;
      const spare = previousPrevious;
      previousPrevious = previous;
      previous = current;
      current = spare;
    }
    return previous[b.length];
  };
}

/** Close spellings among titles, keywords and aliases for a query with no results. */
export function suggestSearchQueries(
  documents: readonly SearchDocument[],
  query: string,
  limit = 4,
): string[] {
  const terms = parseSearchTerms(query);
  if (terms.length !== 1 || terms[0].reference) return [];
  const [term] = terms;
  const key = term.loose || term.text;
  const length = Array.from(key).length;
  if (length < 2) return [];
  const allowed = length <= 3 ? 1 : length <= 7 ? 2 : 3;
  const editDistance = spellingDistance(key);
  const candidates = new Map<string, { display: string; distance: number }>();
  const consider = (display: string, target: string, windows: boolean) => {
    if (!target || (term.latin && !/^[a-z0-9]+$/.test(target))) return;
    // The whole name, and for titles each window of about the query's length,
    // so ぜうず finds ゼウス and さいふぁ finds 仮面ライダーサイファー.
    let distance = editDistance(target, allowed);
    // Windows inside a longer name allow one slip (two for long queries), so
    // short queries do not match random stretches of long titles.
    const windowAllowed = length <= 8 ? 1 : 2;
    const chars = spellingCharacters(target);
    for (let start = 0; windows && distance > 0 && start + length - 1 <= chars.length; start += 1) {
      for (let span = length - 1; span <= length + 1; span++) {
        if (span < 2 || start + span > chars.length) continue;
        const part = chars.slice(start, start + span);
        const inside = editDistance(typeof part === "string" ? part : part.join(""), windowAllowed);
        if (inside <= windowAllowed)
          distance = Math.min(distance, inside + (span === length ? 0 : 0.5));
      }
    }
    if (distance === 0 || distance > allowed) return;
    const id = normalizeSearchText(display);
    const previous = candidates.get(id);
    if (!previous || distance < previous.distance) candidates.set(id, { display, distance });
  };
  const keyOf = (field: PreparedField) => (term.latin ? romanized(field) : field.loose);
  for (const document of documents) {
    const entry = prepare(document);
    consider(entry.document.title, keyOf(entry.title), true);
    for (const { label: name, field } of entry.names) {
      // A reading in brackets suggests the name before it: 在原華火（ありはら はなか）.
      const reading = /^(.+?)[（(]([^）)]+)[）)]$/.exec(name);
      if (reading) consider(reading[1].trim(), keyOf(prepareField(reading[2])), true);
      else if (field && name.length <= 16) consider(name, keyOf(field), false);
    }
  }
  return [...candidates.values()]
    .sort(
      (first, second) =>
        first.distance - second.distance || first.display.length - second.display.length,
    )
    .slice(0, limit)
    .map(({ display }) => display);
}
