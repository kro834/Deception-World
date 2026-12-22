// 言葉の覗き穴 (word portal), batch 2: the records of the text outside the
// episode synopses. Each register of /world is one record (a name is marked
// once in it, not card after card); one person of the roster is one record;
// one dossier page is one record. The text is the owner's own data, passed
// through unchanged; only its parts (units and marks) are computed here.
// Relative imports, so node's tests read the same rules the pages render.
import {
  WORLD_BRIEF,
  WORLD_CAST_ROSTER,
  WORLD_GLOSSARY,
  WORLD_LOCATIONS,
} from "../components/world/world-annex-data.ts";
import {
  WORD_PORTAL_ALL_KINDS,
  bare,
  record,
  type MarkedRecord,
  type WordPortalParts,
  type WordPortalMarkRules,
} from "./word-portal-parts.ts";

export { wordPortalDossierPart } from "./word-portal-dossier.ts";

/** The /world registers that carry marks (each is one record). */
export type WordPortalRegister = "glossary" | "brief" | "locations" | "cast";

const registers = new Map<string, MarkedRecord>();

/** The paragraphs of a /world register (or of one person's roster entry), in render order. */
export function wordPortalRegisterText(register: WordPortalRegister, owner?: string): string[] {
  if (register === "glossary") return WORLD_GLOSSARY.flatMap((entry) => [...entry.body]);
  if (register === "brief") return WORLD_BRIEF.flatMap((entry) => [...entry.body]);
  if (register === "locations") return WORLD_LOCATIONS.map((place) => place.text);
  const entry = WORLD_CAST_ROSTER.find((item) => item.id === owner);
  if (!entry) return [];
  return [
    ...(entry.death ? [entry.death.incident, ...(entry.death.later ? [entry.death.later] : [])] : []),
    ...entry.profile.filter((item) => !item.by).map((item) => item.text),
  ];
}

function registerRecord(register: WordPortalRegister, owner?: string): MarkedRecord {
  const id = `${register}:${owner ?? ""}`;
  let found = registers.get(id);
  if (!found) {
    const rules: WordPortalMarkRules =
      register === "glossary"
        ? // Every term's entry is in this register: no term is marked in it.
          { kinds: WORD_PORTAL_ALL_KINDS, sameBlock: "term" }
        : register === "locations"
          ? // Every place's entry is in this register: no place is marked in it.
            { kinds: WORD_PORTAL_ALL_KINDS, sameBlock: "place" }
          : register === "cast"
            ? // Never the dossier the entry is filed under.
              {
                kinds: WORD_PORTAL_ALL_KINDS,
                self: WORLD_CAST_ROSTER.find((item) => item.id === owner)?.to,
              }
            : { kinds: WORD_PORTAL_ALL_KINDS };
    found = record(wordPortalRegisterText(register, owner), rules);
    registers.set(id, found);
  }
  return found;
}

/**
 * A paragraph of a /world register, marked as part of its whole register
 * (the roster: as part of `owner`'s entry).
 */
export function wordPortalPart(
  register: WordPortalRegister,
  paragraph: string,
  owner?: string,
): WordPortalParts {
  const { paragraphs, parts } = registerRecord(register, owner);
  const index = paragraphs.indexOf(paragraph);
  return index < 0 ? bare(paragraph) : parts[index];
}
