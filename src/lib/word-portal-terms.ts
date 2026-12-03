// 言葉の覗き穴 (word portal): the names in running text that open a window onto
// that person's record. Derived from the cast roster's own `to` ("The existing
// dossier this person is filed under", world-annex-data.ts), formal names only;
// no hand-copied table. The dossier pattern is also the spoiler guard: it
// admits only /riders, /managers and /characters pages, so the Dream Chapter
// shield, the sealed EP.07 record and every in-page fragment stay out.
import { WORLD_CAST_ROSTER } from "../components/world/world-annex-data.ts";

export type WordPortalTerm = { key: string; name: string; to: string; hash?: string };

/** The dossier routes a roster `to` may name (the set world-annex.test allows). */
export const WORD_PORTAL_DOSSIER = /^\/(?:riders|managers|characters)\/[\w-]+$/;

// The rule of world-map-data.ts: a placeholder or unpublished name is never shown.
const publicName = (name: string) => !/[?？]{2}|未公開|非公開/.test(name);

export const WORD_PORTAL_TERMS: readonly WordPortalTerm[] = WORLD_CAST_ROSTER.flatMap((entry) =>
  entry.to && WORD_PORTAL_DOSSIER.test(entry.to) && publicName(entry.name)
    ? [{ key: entry.id, name: entry.name, to: entry.to }]
    : [],
);

export const WORD_PORTAL_TERM_BY_NAME: ReadonlyMap<string, WordPortalTerm> = new Map(
  WORD_PORTAL_TERMS.map((term) => [term.name, term]),
);
