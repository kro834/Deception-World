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
import { PROSE_CAP, splitPhraseUnits } from "./phrase-units.js";
import {
  WORD_PORTAL_ALL_KINDS,
  wordPortalMarks,
  type WordPortalParts,
  type WordPortalRules,
} from "./word-portal-text.ts";

/** The /world registers that carry marks (each is one record). */
export type WordPortalRegister = "glossary" | "brief" | "locations" | "cast";

type MarkedRecord = { paragraphs: readonly string[]; parts: readonly WordPortalParts[] };

function record(paragraphs: readonly string[], rules: WordPortalRules): MarkedRecord {
  return { paragraphs, parts: wordPortalMarks(paragraphs, rules) };
}

/** A paragraph's own parts, unmarked (a paragraph no record holds keeps its words). */
function bare(text: string): WordPortalParts {
  const units = splitPhraseUnits(text, PROSE_CAP) as string[] | null;
  return { text, units, marks: units ? units.map(() => null) : [] };
}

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
    const rules: WordPortalRules =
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
