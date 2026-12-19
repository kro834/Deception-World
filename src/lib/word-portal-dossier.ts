// A dossier only needs its own sections and the public names, never the
// /world registers or episode synopses.
import {
  WORD_PORTAL_ALL_KINDS,
  bare,
  record,
  type MarkedRecord,
  type WordPortalParts,
} from "./word-portal-parts.ts";

type Sections = readonly { body: readonly string[] }[];
const dossiers = new WeakMap<Sections, Map<string, MarkedRecord>>();

/**
 * A paragraph of a dossier page's sections, marked as part of the whole page.
 * `sections` is the page's own array (the call site passes it), so the portal
 * never imports a dossier's module.
 */
export function wordPortalDossierPart(
  sections: Sections,
  path: string,
  paragraph: string,
): WordPortalParts {
  let byPath = dossiers.get(sections);
  if (!byPath) dossiers.set(sections, (byPath = new Map()));
  let found = byPath.get(path);
  if (!found) {
    // Never the page's own person.
    found = record(
      sections.flatMap((section) => [...section.body]),
      { kinds: WORD_PORTAL_ALL_KINDS, self: path },
    );
    byPath.set(path, found);
  }
  const index = found.paragraphs.indexOf(paragraph);
  return index < 0 ? bare(paragraph) : found.parts[index];
}
