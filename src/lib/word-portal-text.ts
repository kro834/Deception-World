// 言葉の覗き穴: the marked text of a record. A paragraph is split into phrase
// units exactly as the phrase runtime splits it (src/lib/phrase-children.js
// phraseText), and the first mention of each roster name in the record is
// marked. The rendered string, its units and their line breaks stay the same:
// a marked unit is the same <dw-u>, only wrapped in the term's inline link.
import type { ReactNode } from "react";
import { jsx } from "react/jsx-runtime";
import { PROSE_CAP, splitPhraseUnits } from "./phrase-units.js";
import { WORD_PORTAL_TERM_BY_NAME, type WordPortalTerm } from "./word-portal-terms.ts";

export type WordPortalParts = {
  text: string;
  /** splitPhraseUnits(text, cap): plain runs at even indices, units at odd. */
  units: readonly string[] | null;
  /** Aligned with `units`: the term a unit opens, or null. */
  marks: readonly (WordPortalTerm | null)[];
};

const records = new WeakMap<readonly string[], readonly WordPortalParts[]>();

/** One record's paragraphs, each name marked at its first whole-unit mention. */
export function wordPortalRecord(
  paragraphs: readonly string[],
  cap: number = PROSE_CAP,
): readonly WordPortalParts[] {
  const cached = cap === PROSE_CAP ? records.get(paragraphs) : undefined;
  if (cached) return cached;
  const seen = new Set<string>();
  const parts = paragraphs.map((text) => {
    const units = splitPhraseUnits(text, cap) as string[] | null;
    const marks: (WordPortalTerm | null)[] = units ? units.map(() => null) : [];
    if (units) {
      for (let index = 1; index < units.length; index += 2) {
        const term = WORD_PORTAL_TERM_BY_NAME.get(units[index]);
        if (!term || seen.has(term.key)) continue;
        seen.add(term.key);
        marks[index] = term;
      }
    }
    return { text, units, marks };
  });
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
