// The Teloboros Saga fidelity check (owner, 2026-12-02: the record reaches the
// page unchanged). Every non-empty line of the owner's paste, trimmed of its
// leading layout spaces, must be found whole: as the full text of one element
// of the page's HTML, or, where the page draws it without its marks, in the
// data extracted from the text. A line merged into another, split, shortened
// or reworded is missing.
//
// Compared after collapsing runs of spaces (pure layout), and only these:
//   - the decorative ✦ rule (the first line);
//   - the spec table: the ＜通常形態＞＜ウルトラ＞ header line and every ■ row,
//     whose full-width alignment spaces only line the columns up. A ■ row is
//     found when the page has a table row with its label and its values in
//     order (<th scope="row">label</th><td>value</td>…).
// Found in the extracted data instead of the HTML, because the page shows
// them without their decorative marks or not as text:
//   - the ✦ rule and the two 《\u3000…\u3000》 names at the top (TELOBOROS_RULE,
//     TELOBOROS_NAMES);
//   - the five 【…】 call lines (TRANSFORMATION_CALL_LINES; the page lists
//     them without 【】, and that bracketless text must also be in the HTML);
//   - the ＜…＞ header line (TELOBOROS_SPEC_COLUMNS).
import { readFileSync } from "node:fs";

export const TELOBOROS_OWNER_FILE = new URL("../design/teloboros-saga/owner-text-20261203.txt", import.meta.url);

export function readOwnerText() {
  return readFileSync(TELOBOROS_OWNER_FILE, "utf8");
}

/** Non-empty lines, trimmed of leading/trailing layout spaces (ASCII and U+3000). */
export function ownerLines(text = readOwnerText()) {
  return text
    .split("\n")
    .map((line) => line.replace(/^[ \u3000\t]+|[ \u3000\t]+$/g, ""))
    .filter(Boolean);
}

export const collapseSpaces = (text) =>
  text.replace(/[ \u3000\t]+/g, " ").replace(/ ?： ?/g, "：").trim();

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', "#x27": "'", "#39": "'", nbsp: " " };
const decode = (text) => text.replace(/&(amp|lt|gt|quot|#x27|#39|nbsp);/g, (_, name) => ENTITIES[name]);

/** The page's HTML without the phrase-unit wrappers (<dw-t>, <dw-u>) and <wbr>. */
export function plainHtml(html) {
  return html.replace(/<\/?dw-[tu]>/g, "").replace(/<wbr\s*\/?>/g, "");
}

/** How many times each text is the whole content of one element. */
export function elementTexts(html) {
  const counts = new Map();
  for (const match of plainHtml(html).matchAll(/>([^<>]+)</g)) {
    const text = decode(match[1]);
    counts.set(text, (counts.get(text) ?? 0) + 1);
  }
  return counts;
}

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const escapeHtml = (text) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;");

function specRowInHtml(line, html) {
  const match = line.match(/^■(.+?)[ \u3000]*：[ \u3000]*(.*)$/);
  if (!match) return false;
  const values = match[2].split(/[ \u3000]{2,}|\u3000(?=\S)/).map((value) => value.trim()).filter(Boolean);
  const cells = values.map((value) => `<td[^>]*>${escapeRegExp(escapeHtml(value))}</td>`).join("\\s*");
  return new RegExp(`<th scope="row">${escapeRegExp(escapeHtml(match[1].trim()))}</th>\\s*${cells}\\s*</tr>`).test(
    plainHtml(html),
  );
}

/**
 * @param {{ html: string, data?: { rule: string, names: readonly string[],
 *   callLines: readonly string[], specColumns: readonly string[] } , text?: string }} input
 * Without `data`, only the HTML counts (used to measure an older build).
 */
export function checkTeloborosFidelity({ html, data, text = readOwnerText() }) {
  const lines = ownerLines(text);
  const texts = elementTexts(html);
  const needed = new Map();
  const missing = [];
  const collapsed = [];
  const viaData = [];
  lines.forEach((line, index) => {
    if (index === 0 && line.startsWith("✦")) {
      collapsed.push(line);
      viaData.push(line);
      if (!data || collapseSpaces(data.rule) !== collapseSpaces(line)) missing.push(line);
      return;
    }
    if (/^《.+》$/.test(line) && index < lines.findIndex((item) => /^【[ \u3000]*概要[ \u3000]*】$/.test(item))) {
      viaData.push(line);
      if (!data?.names.includes(line)) missing.push(line);
      return;
    }
    if (line.includes("＜") && /^＜.+＞[ \u3000]+＜.+＞$/.test(line)) {
      collapsed.push(line);
      viaData.push(line);
      const columns = data?.specColumns ?? [];
      if (collapseSpaces(columns.map((column) => `＜${column}＞`).join(" ")) !== collapseSpaces(line)) missing.push(line);
      return;
    }
    if (line.startsWith("■")) {
      collapsed.push(line);
      if (!specRowInHtml(line, html)) missing.push(line);
      return;
    }
    const call = line.match(/^【([^\u3000 ].*[^\u3000 ])】$/);
    if (call && !line.startsWith("【\u3000")) {
      viaData.push(line);
      if (!data?.callLines.includes(line) || !texts.get(call[1])) missing.push(line);
      return;
    }
    needed.set(line, (needed.get(line) ?? 0) + 1);
  });
  for (const [line, count] of needed) {
    const found = texts.get(line) ?? 0;
    for (let extra = found; extra < count; extra += 1) missing.push(line);
  }
  return { compared: lines.length, collapsed, viaData, missing };
}
