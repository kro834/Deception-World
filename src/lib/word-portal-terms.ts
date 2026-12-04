// 言葉の覗き穴 (word portal): the names in running text that open a window onto
// their record. Every table is derived from the site's own data, spelled
// exactly as the data spells it; no hand-copied table.
// - People (batch 1): the cast roster's own `to` ("The existing dossier this
//   person is filed under", world-annex-data.ts), formal names only. The
//   dossier pattern is also the spoiler guard: it admits only /riders,
//   /managers and /characters pages, so the Dream Chapter shield, the sealed
//   EP.07 record and every in-page fragment stay out.
// - Places and glossary terms (batch 2): /world's 舞台 and 用語集 entries, at the
//   anchors the record context and the site search already link
//   (#wa-location-…, #wa-term-…).
// - Forms (batch 2): the archive forms no other existing link sends elsewhere,
//   at the search catalogue's own destination (word-portal-forms.generated.ts).
// `to` is always a pathname; the href is written from the whole term
// (wordPortalHref) and never read back.
import {
  WORLD_CAST_ROSTER,
  WORLD_GLOSSARY,
  WORLD_LOCATIONS,
} from "../components/world/world-annex-data.ts";
import { WORD_PORTAL_FORM_ROWS } from "./word-portal-forms.generated.ts";

export type WordPortalKind = "person" | "place" | "term" | "form";
export type WordPortalTerm = {
  kind: WordPortalKind;
  key: string;
  name: string;
  /** A pathname, never with a query or a hash. */
  to: string;
  hash?: string;
  search?: Readonly<Record<string, string>>;
  /** A form's own picture: the archive's thumbnail, as /search shows it. */
  thumb?: { src: string; pos: string };
};

/** The dossier routes a roster `to` may name (the set world-annex.test allows). */
export const WORD_PORTAL_DOSSIER = /^\/(?:riders|managers|characters)\/[\w-]+$/;

// The rule of world-map-data.ts: a placeholder or unpublished name is never shown.
const publicName = (name: string) => !/[?？]{2}|未公開|非公開/.test(name);

export const WORD_PORTAL_TERMS: readonly WordPortalTerm[] = WORLD_CAST_ROSTER.flatMap((entry) =>
  entry.to && WORD_PORTAL_DOSSIER.test(entry.to) && publicName(entry.name)
    ? [{ kind: "person" as const, key: entry.id, name: entry.name, to: entry.to }]
    : [],
);

/** /world 舞台: each place's own entry (world-annex.tsx `wa-location-${place.name}`). */
export const WORD_PORTAL_PLACES: readonly WordPortalTerm[] = WORLD_LOCATIONS.filter((place) =>
  publicName(place.name),
).map((place) => ({
  kind: "place",
  key: `place:${place.name}`,
  name: place.name,
  to: "/world",
  hash: `wa-location-${place.name}`,
}));

/** /world 用語集: each term's own entry (world-annex.tsx `wa-term-${entry.term}`). */
export const WORD_PORTAL_GLOSSARY: readonly WordPortalTerm[] = WORLD_GLOSSARY.filter((entry) =>
  publicName(entry.term),
).map((entry) => ({
  kind: "term",
  key: `term:${entry.term}`,
  name: entry.term,
  to: "/world",
  hash: `wa-term-${entry.term}`,
}));

/** The archive's forms with one destination: the archive opened on the form. */
export const WORD_PORTAL_FORMS: readonly WordPortalTerm[] = WORD_PORTAL_FORM_ROWS.map((row) => ({
  kind: "form",
  key: `form:${row.archive}-${row.id}`,
  name: row.name,
  to: row.to,
  hash: row.hash,
  search: row.search,
  // The search page's own framing of an archive thumbnail (record-art.ts formThumb).
  thumb: row.thumb ? { src: row.thumb, pos: "50% 18%" } : undefined,
}));

/** Every table, people first. */
export const WORD_PORTAL_ALL: readonly WordPortalTerm[] = [
  ...WORD_PORTAL_TERMS,
  ...WORD_PORTAL_PLACES,
  ...WORD_PORTAL_GLOSSARY,
  ...WORD_PORTAL_FORMS,
];

export const WORD_PORTAL_TERM_BY_NAME: ReadonlyMap<string, WordPortalTerm> = new Map(
  WORD_PORTAL_ALL.map((term) => [term.name, term]),
);

export const WORD_PORTAL_TERM_BY_KEY: ReadonlyMap<string, WordPortalTerm> = new Map(
  WORD_PORTAL_ALL.map((term) => [term.key, term]),
);

/** The part a manager's record opens on when the portal goes there: the person
    the window showed, on either side (lead ruling, 2026-12-04: on the rider
    side a 六詠 file opens on 変身記録 by itself). Known from the address, so a
    go never waits for the head to know it, and the link carries it too. */
export const wordPortalRouteHash = (to: string) =>
  to.startsWith("/managers/") ? "dossier-profile" : undefined;

/** The destination as a link: the pathname, its query, its fragment (the site
 * search's own shape); a person's part where the address names it, so a link
 * opened in a new tab lands where the window goes. */
export function wordPortalHref(term: WordPortalTerm): string {
  const query = term.search ? new URLSearchParams(term.search).toString() : "";
  const hash = term.hash ?? wordPortalRouteHash(term.to);
  return `${term.to}${query ? `?${query}` : ""}${hash ? `#${hash}` : ""}`;
}
