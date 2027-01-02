import { LATEST_PUBLISHED_EPISODE } from "./episode-route-meta.ts";

type StoryReference = { kind: "episode" | "case"; no: string };
export type RecordQueryWord = { text: string; reference?: StoryReference };

// Keep the printed chapter number together. Splitting "EP 6" into two free
// words also finds e.g. the 6 in 原圧(699) in a completely different episode.
export function recordQueryWords(query: string): RecordQueryWord[] {
  const words = query
    .normalize("NFKC")
    .toLowerCase()
    .trim()
    .replace(/(^|\s)第\s*(\d{1,2}(?:-\d{1,2})?|[一二三四五六七八九十])\s*話/g, "$1第$2話")
    .replace(/(^|\s)(ep(?:isode)?|case|エピソード|えぴそーど|ケース|けーす)\.?\s+(?=\d)/g, "$1$2")
    .replace(/(^|\s)([^\s:]+)\s*:\s*(?=\S)/g, (match, space, label) =>
      referenceFor(label) ? space + label + " " : match,
    )
    // Copied links can end in を開く / 本編を開く or append an English
    // motto after a dash. Keep the title and motto as required search terms.
    .replace(
      /(^|\s)([^\s「『]+)(?:\s*[「『]([^」』]+)[」』](?:(?:本編)?を開く$|\s*[—–-]|(?=\s|$))|\s+\/\s+)/g,
      (match, space, label, title) =>
        referenceFor(label) ? space + label + " " + (title ?? "") + " " : match,
    )
    // Quotes around a copied term and a standalone separator between terms
    // are typography. Keep punctuation inside a term, including names and times.
    .replace(/(^|\s)(?:「([^「」]+)」|『([^『』]+)』)(?=\s|$)/g,
      (match, space, quote, innerQuote) => {
        const text = (quote ?? innerQuote).trim();
        return text ? space + text : match;
      },
    )
    .replace(/(?<=\S)\s+\/\s+(?=\S)/g, " ")
    .split(/\s+/)
    .filter(Boolean);

  return words.map((text, index) => {
    // The chronology bar prints 最新 EPn『…』. Keep a stale number from
    // silently opening a different story and leave 最新 alone as free text.
    if (text === "最新" && referenceFor(words[index + 1] ?? "")?.reference?.kind === "episode")
      return episodeReference(LATEST_PUBLISHED_EPISODE.no);
    return referenceFor(text) ?? { text };
  });
}

function episodeReference(no: string): RecordQueryWord {
  return { text: `episode ${no}`, reference: { kind: "episode", no } };
}

function referenceFor(text: string): RecordQueryWord | undefined {
  if (text === "最新話") return episodeReference(LATEST_PUBLISHED_EPISODE.no);
  const ep = /^(?:ep(?:isode)?|エピソード|えぴそーど)\.?(\d{1,2})(-\d{1,2})?$/.exec(text);
  const jp = /^第?(\d{1,2}|[一二三四五六七八九十])(-\d{1,2})?話$/.exec(text);
  const token = ep?.[1] ?? jp?.[1];
  if (token) {
    const number = /^\d+$/.test(token) ? token : String("〇一二三四五六七八九十".indexOf(token));
    return episodeReference(number.padStart(2, "0") + (ep?.[2] ?? jp?.[2] ?? ""));
  }
  const chapter = /^(?:case|ケース|けーす)\.?(\d{1,2})$/.exec(text);
  if (chapter) {
    const no = String(Number(chapter[1]));
    return { text: `case ${no}`, reference: { kind: "case", no } };
  }
}

/** An unsuffixed episode search also finds its numbered parts, never the reverse. */
export function matchesEpisodeNumber(queryNo: string, no: string) {
  return no === queryNo || no.startsWith(`${queryNo}-`);
}

export function matchesStoryReference(ref: StoryReference, path: string, hash?: string) {
  return ref.kind === "episode"
    ? path.startsWith("/world/ep/") && matchesEpisodeNumber(ref.no, path.slice("/world/ep/".length))
    : path === "/dream-chapter" && hash === `dream-case-${ref.no}`;
}
