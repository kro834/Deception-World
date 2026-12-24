import type { ReactNode } from "react";

/* FAR FROM SAGA — a phrase of the record on the page (polish sweep,
   2026-10-23). The owner's words stay character for character; this only
   says where a line may break: each unit is one run (.ffs-phrase-unit,
   white-space: nowrap), and a line breaks between units alone. */

/** A phrase with its 「／」 kept at line ends: a line may break only after a
 * slash, never before it and never inside a word (ミドル／ハイ／… on phones,
 * FARFROM DRIVE ／ 多重供給接続). `word-break: keep-all` alone still let a
 * line open with 「／」 (a fullwidth solidus is no CJK letter to it), so the
 * run up to and including each slash is set unbreakable. A space after a
 * slash stands between the runs, where the line breaks: inside the next run
 * it left the line no place to break at all, and 「多重供給接続」 ran out of
 * its heading unseen (2026-12-04). The words of a run are runs of their own
 * (FARFROM｜DRIVE ／), the space before a slash kept with it, so a name wider
 * than its line (a 320px card, the desktop plate's title column) breaks
 * between its words instead of running out of sight. Two quoted names joined
 * by 「＆」 (『 SA-GA OS 6.1 』＆『 FARFROM SCALER 』) part after the joint: the
 * space inside the bracket let a line close with a lone 「『」 (2026-12-24). A
 * phrase without a slash or a joint comes back as it is. */
export function withSlashBreaks(text: string): ReactNode[] {
  const parts = text.split("／");
  if (parts.length < 2) {
    const names = text.split("＆『");
    if (names.length < 2) return [text];
    return names.map((name, index) => (
      <span key={index} className="ffs-phrase-unit">
        {`${index > 0 ? "『" : ""}${name}${index < names.length - 1 ? "＆" : ""}`}
      </span>
    ));
  }
  const nodes: ReactNode[] = [];
  parts.forEach((part, index) => {
    const unit = index < parts.length - 1 ? `${part}／` : part;
    const lead = /^\s+/.exec(unit)?.[0] ?? "";
    if (lead) nodes.push(lead);
    unit
      .slice(lead.length)
      .split(/ (?!／)/)
      .forEach((word, wordIndex) => {
        if (wordIndex > 0) nodes.push(" ");
        nodes.push(
          <span key={`${index}-${wordIndex}`} className="ffs-phrase-unit">
            {word}
          </span>,
        );
      });
  });
  return nodes;
}

/* The ends a paragraph may keep whole, the longer first: two words (攻撃へ繋げ
   ます。), one word (統合している。), its kana alone (のではない。). */
const LAST_WORDS = [
  /[一-龠々]+[ぁ-ん][一-龠々]+[ぁ-ん]+。$/,
  /[一-龠々]+[ぁ-ん]*。$/,
  /[ぁ-ん]{3,7}。$/,
];

function lastWordAt(text: string) {
  for (const word of LAST_WORDS) {
    const at = text.search(word);
    if (at >= 0 && text.length - at >= 3 && text.length - at <= 10) return at;
  }
  return text.length;
}

/** A paragraph of the record, its words as they are, without two breaks
 * (2026-12-24). A quoted name of up to fifteen letters, brackets included,
 * stays in one line: the site's own pass (src/lib/phrase-units.js) lets one of
 * more than ten part inside (『デュアルエクス/コア』 on a phone). The last word
 * stays in one line too: Safari fills the lines of long prose in order
 * (styles-future-interface.css), and a paragraph closed with 「る。」 alone. */
export function withWholeWords(text: string): ReactNode[] {
  const end = lastWordAt(text);
  const parts = text.slice(0, end).split(/(『[^』\n]{9,13}』)/);
  parts.push(text.slice(end));
  return parts.map((part, index) =>
    index % 2 && part ? (
      <span key={index} className="ffs-phrase-unit">
        {part}
      </span>
    ) : (
      part
    ),
  );
}

/** A call (FAR FROM！FAR FROM！…, SA-GA！DEUS！…) kept in its units: a line
 * may break after a 「！」 (or a run of them) and nowhere else, so a unit
 * with a space in it (FAR FROM！, GRAND FINALE！！) never splits at the
 * space. A call of one unit comes back as it is. */
export function withCallBreaks(call: string): ReactNode[] {
  const units = call.match(/[^！]+！+|[^！]+$/g);
  if (!units || units.length < 2) return [call];
  return units.map((unit, index) => (
    <span key={index} className="ffs-phrase-unit">
      {unit}
    </span>
  ));
}
