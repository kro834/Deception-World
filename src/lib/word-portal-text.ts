// Only the episode reader needs the complete note arrays and record contexts.
// Dossiers and inline links share the same splitter without importing these.
import { PROSE_CAP } from "./phrase-units.js";
import {
  WORD_PORTAL_ALL_KINDS,
  markWordPortalParts,
  type WordPortalMarkRules,
  type WordPortalParts,
} from "./word-portal-parts.ts";
import type { WordPortalKind } from "./word-portal-terms.ts";
import { WORLD_EPISODE_NOTES } from "../components/world/world-annex-data.ts";
import { WORLD_RECORD_CONTEXTS } from "../components/world/world-record-context.ts";

export {
  WORD_PORTAL_ALL_KINDS,
  WORD_PORTAL_PRIORITY,
  wordPortalCap,
  wordPortalNodes,
  type WordPortalParts,
} from "./word-portal-parts.ts";

export type WordPortalRules = Omit<WordPortalMarkRules, "eligible"> & {
  /** The episode a synopsis tells: places and terms only from their first episode on. */
  episode?: string;
};

const PEOPLE_ONLY: ReadonlySet<WordPortalKind> = new Set(["person"]);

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

/** The reader alone applies the first-episode gate, before a mark uses a slot. */
export function wordPortalMarks(
  paragraphs: readonly string[],
  { episode, ...rules }: WordPortalRules,
  cap: number = PROSE_CAP,
): readonly WordPortalParts[] {
  if (!episode) return markWordPortalParts(paragraphs, rules, cap);
  return markWordPortalParts(
    paragraphs,
    {
      ...rules,
      eligible(term) {
        if (term.kind !== "place" && term.kind !== "term") return true;
        const first = WORD_PORTAL_FIRST_EPISODE.get(term.key);
        if (first && episode.localeCompare(first, "en", { numeric: true }) < 0) return false;
        return true;
      },
    },
    cap,
  );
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
