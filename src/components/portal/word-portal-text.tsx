// 言葉の覗き穴 (word portal): a record's text with its marked names. The words,
// their phrase units and their reading order are unchanged; a marked name is
// the same <dw-u> inside an inline link with a hairline mark. Presses, holds and
// the window belong to the host (word-portal-host.tsx); until it has loaded, a
// plain click on a name goes through the site's own navigation.
import type { CSSProperties, MouseEvent } from "react";
import { wordPortalAssets, type WordPortalFrom } from "./word-portal-from";
import { wordPortalRouteHash } from "./word-portal-heads";
import { wordPortalNodes, type WordPortalParts } from "@/lib/word-portal-text";
import {
  WORD_PORTAL_TERM_BY_KEY,
  wordPortalHref,
  type WordPortalTerm as Term,
} from "@/lib/word-portal-terms";
import { registerWordPortalTerm, wordPortalGo, wordPortalHostReady } from "@/lib/word-portal-store";
import wordPortalCssUrl from "@/styles-word-portal.css?url";

/** Before the host loads: a plain primary click goes, like any site link. */
function goDirect(event: MouseEvent<HTMLAnchorElement>) {
  if (event.defaultPrevented || wordPortalHostReady()) return;
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
    return;
  const go = wordPortalGo();
  const term = WORD_PORTAL_TERM_BY_KEY.get(event.currentTarget.dataset.wpTerm ?? "");
  if (!go || !term) return;
  event.preventDefault();
  void go({
    to: term.to,
    // As the host goes (a 六詠 file opens on its person part, lead ruling 2026-12-04).
    hash: term.hash ?? wordPortalRouteHash(term.to),
    search: term.search,
    assets: wordPortalAssets(term),
    focusDestination: event.detail === 0,
  });
}

/** A name's advance in ems (a full-width letter 1, a Latin letter or digit about 0.62). */
function advance(unit: string) {
  let em = 0;
  for (const letter of unit) em += letter.charCodeAt(0) < 0x250 ? 0.62 : 1;
  return Math.round(em * 100) / 100;
}

function WordPortalTerm({ term, unit, from }: { term: Term; unit: string; from: WordPortalFrom }) {
  // A name narrower than a press target (碧栄, 脚本) widens its target to
  // 44 px about its own middle; the padding is given back by the margin, so
  // no glyph moves.
  const em = advance(unit);
  const short = em < 3;
  // The sheet's link is the anchor's first child: React hoists it to <head>,
  // and there (not after a text run) server rendering adds no separator.
  return (
    <a
      ref={registerWordPortalTerm}
      className="wp-term"
      href={wordPortalHref(term)}
      draggable={false}
      data-wp-term={term.key}
      data-wp-short={short ? "" : undefined}
      style={short ? ({ "--wp-em": em } as CSSProperties) : undefined}
      data-wp-art={from.art}
      data-wp-pos={from.pos}
      data-wp-from={from.label}
      data-press-skip=""
      onClick={goDirect}
    >
      <link rel="stylesheet" href={wordPortalCssUrl} precedence="default" />
      <dw-u>{unit}</dw-u>
    </a>
  );
}

/** A paragraph's words with its marked names (pass the paragraph's parts). */
export function WordPortalText({ parts, from }: { parts: WordPortalParts; from: WordPortalFrom }) {
  return wordPortalNodes(parts, (term, unit, index) => (
    <WordPortalTerm key={index} term={term} unit={unit} from={from} />
  ));
}
