// 言葉の覗き穴 (word portal): a record's text with its marked names. The words,
// their phrase units and their reading order are unchanged; a marked name is
// the same <dw-u> inside an inline link with a hairline mark. Presses, holds and
// the window belong to the host (word-portal-host.tsx); until it has loaded, a
// plain click on a name goes through the site's own navigation.
import type { MouseEvent } from "react";
import { wordPortalAssets, type WordPortalFrom } from "./word-portal-from";
import { wordPortalNodes, type WordPortalParts } from "@/lib/word-portal-text";
import type { WordPortalTerm as Term } from "@/lib/word-portal-terms";
import { registerWordPortalTerm, wordPortalGo, wordPortalHostReady } from "@/lib/word-portal-store";
import wordPortalCssUrl from "@/styles-word-portal.css?url";

/** Before the host loads: a plain primary click goes, like any site link. */
function goDirect(event: MouseEvent<HTMLAnchorElement>) {
  if (event.defaultPrevented || wordPortalHostReady()) return;
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
    return;
  const go = wordPortalGo();
  const to = event.currentTarget.getAttribute("href");
  if (!go || !to) return;
  event.preventDefault();
  void go({ to, assets: wordPortalAssets(to), focusDestination: event.detail === 0 });
}

function WordPortalTerm({ term, unit, from }: { term: Term; unit: string; from: WordPortalFrom }) {
  // The sheet's link is the anchor's first child: React hoists it to <head>,
  // and there (not after a text run) server rendering adds no separator.
  return (
    <a
      ref={registerWordPortalTerm}
      className="wp-term"
      href={term.to}
      draggable={false}
      data-wp-term={term.key}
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
