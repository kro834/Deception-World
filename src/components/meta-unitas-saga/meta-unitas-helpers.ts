import { createElement, Fragment, type ReactNode } from "react";
import type { MetaUnitasAssemblyForm } from "@/lib/meta-unitas-assembly";

export const FORM_LABELS: Record<MetaUnitasAssemblyForm, string> = {
  middle: "ミドル",
  ultra: "ウルトラ",
};

export const FORM_ACCENTS: Record<MetaUnitasAssemblyForm, string> = {
  middle: "#ff9a4a",
  ultra: "#e9d8ff",
};

/** A heading, a name or a cell, kept in its phrases (2026-10-23, owner:
 * 「改行も改善して」): a line may break only between the record's own units —
 * after 「・」「／」「、」「。」, a closing bracket or a run of 「！」, and before
 * an opening bracket — never inside a word, so no line opens with 「／」 or
 * ends on one stray character. Each unit is one run (.mus-unit, nowrap);
 * the words are unchanged. */
export function jp(text: string): ReactNode {
  const units = text
    .match(/[（「『〈【]?[^・／、。）」』〉】！（「『〈【]*(?:[・／、。）」』〉】]|！+)*/gu)
    ?.filter(Boolean);
  if (!units || units.length < 2 || units.join("") !== text) return text;
  return units.map((unit, index) =>
    createElement(
      Fragment,
      { key: index },
      index > 0 ? createElement("wbr") : null,
      createElement("span", { className: "mus-unit" }, unit),
    ),
  );
}

/** The owner's first sentence, verbatim, as the item's lead; the rest of
 * the owner's text, complete and in order, behind one disclosure
 * (owner, 2026-10-24: 「説明多過ぎるので、洗練させて」). */
export function splitLead(body: readonly string[]) {
  const [first = "", ...others] = body;
  const end = first.indexOf("。");
  const lead = end >= 0 && end < first.length - 1 ? first.slice(0, end + 1) : first;
  const rest = first.slice(lead.length);
  return { lead, rest: rest ? [rest, ...others] : others };
}
