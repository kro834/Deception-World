import { Fragment, type ReactNode } from "react";
import { withWordBreaks } from "@/lib/name-breaks";
import { emWidth, HEADING_CAP, PROSE_CAP, splitPhraseUnits } from "@/lib/phrase-units.js";

/* ILLUSIONCULUM SAGA — where the owner's headings may break (2026-10-23,
   owner: 「改行も改善して」). The words stay character for character; this
   only adds <wbr> at phrase seams — the names' own (仮面ライダー / イリュージョン
   / クルム / サーガ, after 「・」 and 「／」, the shared name-break rules) and
   after a 「の」 that closes a phrase — for headings set in keep-all, so a
   line never splits a word or leaves one character alone (a unit wider than
   the line still wraps by overflow-wrap). */
const SEAM = "​";

/** A name in its brackets stays on one line up to this width (em): thirteen
 * characters at the lead's 19 px still fit a phone of 320 px. */
const NAME_CAP = 13;

/** The opening bracket and what it holds on to: a short name whole
 * (『オーバークリスタルコア』), else the first character, or the first name or
 * term when one starts there (phrase-units.js), so the bracket's no-break run
 * never cuts a name after 『オ. */
function withOpening(part: string, cap: number, nameCap = 0): ReactNode {
  const name = /^(?:『[^『』]+』|【[^【】]+】|《[^《》]+》)/u.exec(part)?.[0];
  if (name && emWidth(name) <= nameCap)
    return (
      <>
        <span className="ics-nb">{name}</span>
        {withHolds(part.slice(name.length))}
      </>
    );
  const units = splitPhraseUnits(part.slice(1), cap);
  const word = /^.[A-Za-z0-9]+/u.exec(part)?.[0] ?? part.slice(0, 2);
  const head = units && !units[0] ? part[0] + units[1] : word;
  return (
    <>
      <span className="ics-nb">{head}</span>
      {withHolds(part.slice(head.length))}
    </>
  );
}

/** A percentage with the mark that closes it, and a closing bracket with its
 * 「・」, each held in one piece: in keep-all WebKit ends a line inside 「18.91%」
 * and opens the next one with 「、」 or 「・」. */
function withHolds(text: string): ReactNode {
  const pieces = text.split(/(\d+(?:\.\d+)?%[、。]?|\S）・)/u);
  if (pieces.length < 2) return text;
  return pieces.map((piece, index) =>
    index % 2 ? (
      <span key={index} className="ics-nb">
        {piece}
      </span>
    ) : (
      piece
    ),
  );
}

export function phrase(text: string): ReactNode {
  const seamed = withWordBreaks(text).replace(/(の)(?=[^\s、。」』）]{2,})/gu, `$1${SEAM}`);
  const parts = seamed.split(SEAM).filter(Boolean);
  if (parts.length < 2) return text;
  return parts.map((part, index) => (
    <Fragment key={index}>
      {index > 0 ? <wbr /> : null}
      {/* An opening bracket stays with what follows it (WebKit broke after 『). */}
      {/^[『「（《【]./u.test(part) ? withOpening(part, HEADING_CAP) : part}
    </Fragment>
  ));
}

/** The owner's prose with <wbr> at its phrase seams, for keep-all (WebKit has
 * no auto-phrase and otherwise splits 「関係／性」): after a run of kana that
 * closes a phrase (a particle, an ending) before a new word, after 、。and a
 * closing bracket (never before 「・」), and before any opening one, also after
 * a kanji (出入口｜（接続点）); never inside 組み込む. The words are unchanged. */
const PROSE_SEAM =
  /(?<=[\p{Script=Hiragana}])(?=[\p{Script=Han}\p{Script=Katakana}A-Za-z0-9])(?!込)|(?<=[^\s『「（《【・])(?=[『「（《【])|(?<=[、。])(?=[^、。』」）》】])|(?<=[』」）》】])(?=[^\p{Script=Hiragana}、。』」）》】・])/gu;

export function prose(text: string): ReactNode {
  const parts = text.split(PROSE_SEAM);
  if (parts.length < 2) return text;
  return parts.map((part, index) => (
    <Fragment key={index}>
      {index > 0 ? <wbr /> : null}
      {/* An opening bracket stays with what follows it (WebKit broke after 『). */}
      {/^[『「（《【]./u.test(part) ? withOpening(part, PROSE_CAP, NAME_CAP) : withHolds(part)}
    </Fragment>
  ));
}
