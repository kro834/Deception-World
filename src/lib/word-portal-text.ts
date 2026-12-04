// 言葉の覗き穴: the marked text of a record. A paragraph is split into phrase
// units exactly as the phrase runtime splits it (src/lib/phrase-children.js
// phraseText), and the first mention of each name in the record is marked. The
// rendered string, its units and their line breaks stay the same: a marked
// unit is the same <dw-u>, only wrapped in the term's inline link.
//
// Rules (batch 2, PLAN-B2 §2.6, §4):
// - only a whole unit spelled exactly as the data spells the name is marked;
// - first mention per record; what a record is depends on the text (one
//   episode; one register of /world; one person of the roster; one dossier);
// - an episode record marks a place or a glossary term only from the first
//   episode the record context files it under (the spoiler gate); a record
//   whose array is not an episode synopsis and that names no rules marks
//   people only (fails closed);
// - never a mark onto the page or entry the text sits on (self), nor onto an
//   entry of the block the text sits in (same block);
// - at most max(1, floor(characters / 42)) marks a paragraph, people first,
//   then places, glossary terms and forms; a mark that does not fit moves to
//   the name's next whole-unit mention in the record.
import type { ReactNode } from "react";
import { jsx } from "react/jsx-runtime";
import { PROSE_CAP, splitPhraseUnits } from "./phrase-units.js";
import {
  WORD_PORTAL_TERM_BY_NAME,
  type WordPortalKind,
  type WordPortalTerm,
} from "./word-portal-terms.ts";
import { WORLD_EPISODE_NOTES } from "../components/world/world-annex-data.ts";
import { WORLD_RECORD_CONTEXTS } from "../components/world/world-record-context.ts";

export type WordPortalParts = {
  text: string;
  /** splitPhraseUnits(text, cap): plain runs at even indices, units at odd. */
  units: readonly string[] | null;
  /** Aligned with `units`: the term a unit opens, or null. */
  marks: readonly (WordPortalTerm | null)[];
};

export type WordPortalRules = {
  /** The kinds the record may mark (people are batch 1's). */
  kinds: ReadonlySet<WordPortalKind>;
  /** The episode a synopsis tells: places and terms only from their first episode on. */
  episode?: string;
  /** The pathname the text sits on, or its entry's own dossier: never marked. */
  self?: string;
  /** A kind whose entries all live in the block the text sits in: never marked. */
  sameBlock?: WordPortalKind;
};

/** The order a paragraph's marks are given in (§4.1): forms last, so they never move another. */
export const WORD_PORTAL_PRIORITY: readonly WordPortalKind[] = ["person", "place", "term", "form"];
export const WORD_PORTAL_ALL_KINDS: ReadonlySet<WordPortalKind> = new Set(WORD_PORTAL_PRIORITY);
const PEOPLE_ONLY: ReadonlySet<WordPortalKind> = new Set(["person"]);

/** The mark cap of a paragraph: one per 42 characters, at least one. */
export const wordPortalCap = (text: string) => Math.max(1, Math.floor(Array.from(text).length / 42));

/** The episode each synopsis array tells, by the array's identity (the call sites pass it as is). */
const EPISODE_OF = new Map<readonly string[], string>(
  WORLD_EPISODE_NOTES.map((note) => [note.synopsis, note.no]),
);

/** The first episode whose record context files a place or a term (the spoiler gate). */
export const WORD_PORTAL_FIRST_EPISODE: ReadonlyMap<string, string> = (() => {
  const first = new Map<string, string>();
  for (const { no, groups } of WORLD_RECORD_CONTEXTS)
    for (const { links } of groups)
      for (const { href } of links) {
        const match = /^#wa-(location|term)-(.+)$/.exec(href);
        if (!match) continue;
        const key = `${match[1] === "location" ? "place" : "term"}:${match[2]}`;
        if (!first.has(key)) first.set(key, no);
      }
  return first;
})();

function allowed(term: WordPortalTerm, rules: WordPortalRules) {
  if (!rules.kinds.has(term.kind)) return false;
  if (rules.self && term.to === rules.self) return false;
  if (rules.sameBlock && term.kind === rules.sameBlock) return false;
  if (rules.episode && (term.kind === "place" || term.kind === "term")) {
    const first = WORD_PORTAL_FIRST_EPISODE.get(term.key);
    if (first && Number(rules.episode) < Number(first)) return false;
  }
  return true;
}

/** Mark a record's paragraphs under `rules` (uncached; see wordPortalRecord). */
export function wordPortalMarks(
  paragraphs: readonly string[],
  rules: WordPortalRules,
  cap: number = PROSE_CAP,
): readonly WordPortalParts[] {
  const split = paragraphs.map((text) => splitPhraseUnits(text, cap) as string[] | null);
  const marks = split.map((units) => (units ? units.map((): WordPortalTerm | null => null) : []));
  const room = paragraphs.map(wordPortalCap);
  const seen = new Set<string>();
  for (const kind of WORD_PORTAL_PRIORITY) {
    if (!rules.kinds.has(kind)) continue;
    split.forEach((units, p) => {
      if (!units) return;
      for (let index = 1; index < units.length; index += 2) {
        const term = WORD_PORTAL_TERM_BY_NAME.get(units[index]);
        if (!term || term.kind !== kind || seen.has(term.key) || !allowed(term, rules)) continue;
        // Full: the name waits for its next whole-unit mention.
        if (room[p] <= 0) continue;
        room[p] -= 1;
        seen.add(term.key);
        marks[p][index] = term;
      }
    });
  }
  return paragraphs.map((text, p) => ({ text, units: split[p], marks: marks[p] }));
}

const records = new WeakMap<readonly string[], readonly WordPortalParts[]>();

/**
 * One record's paragraphs, each name marked at its first whole-unit mention.
 * An episode synopsis (the note's own array, as /world and /world/ep/NN pass
 * it) is gated by its episode; any other array marks people only.
 */
export function wordPortalRecord(
  paragraphs: readonly string[],
  cap: number = PROSE_CAP,
): readonly WordPortalParts[] {
  const cached = cap === PROSE_CAP ? records.get(paragraphs) : undefined;
  if (cached) return cached;
  const episode = EPISODE_OF.get(paragraphs);
  const parts = wordPortalMarks(
    paragraphs,
    episode ? { kinds: WORD_PORTAL_ALL_KINDS, episode } : { kinds: PEOPLE_ONLY },
    cap,
  );
  if (cap === PROSE_CAP) records.set(paragraphs, parts);
  return parts;
}

/**
 * The paragraph's children as phraseText builds them, with each marked unit
 * rendered by `renderTerm` (which wraps that same <dw-u>). dw-t and dw-u are
 * outside the runtime's text pass, so nothing here is phrased a second time.
 */
export function wordPortalNodes(
  parts: WordPortalParts,
  renderTerm: (term: WordPortalTerm, unit: string, index: number) => ReactNode,
): ReactNode {
  const { text, units, marks } = parts;
  if (!units) return text;
  if (units.length === 3 && !units[0] && !units[2]) {
    const term = marks[1];
    return term ? renderTerm(term, units[1], 1) : jsx("dw-u", { children: units[1] });
  }
  const nodes: ReactNode[] = [];
  for (let index = 0; index < units.length; index += 1) {
    const unit = units[index];
    if (index % 2) {
      const term = marks[index];
      nodes.push(term ? renderTerm(term, unit, index) : jsx("dw-u", { children: unit }, index));
    } else if (unit) nodes.push(unit);
  }
  return jsx("dw-t", { children: nodes });
}
