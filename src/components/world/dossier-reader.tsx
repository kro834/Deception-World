import { useEffect, useState } from "react";
import { useHydrated } from "@tanstack/react-router";
import { DossierOrbit } from "./dossier-orbit";

type Chapter = { no: string; title: string; kicker: string };
type ReaderDestination = { id: string; label: string };

/* A Japanese heading's phrase seams: after a particle or an ending (の, を,
   に, より ...) where the next word starts in kanji or katakana (not on a
   small kana or ー), so 変身後の / 能力を / 活かした / 遠距離戦。 */
const PHRASE_SEAM =
  /(より|から|まで|ので|[のをにへとがはでもやてたずなく])(?=(?![\u30a1\u30a3\u30a5\u30a7\u30a9\u30c3\u30e3\u30e5\u30e7\u30ee\u30f5\u30f6])[\u30a1-\u30fa\u4e00-\u9fff])/gu;
// A clause can end at its comma. A long parenthetical reading can start
// on the next line and split at its own dot. At large text sizes even
// the second half can be longer than a line (暁天｜穿).
const PUNCTUATION_SEAM =
  /、(?![ぁぃぅぇぉっゃゅょゎゕゖァィゥェォッャュョヮヵヶー])(?=[\p{L}\p{N}「『])|\p{Script=Han}(?=（)|（[ァ-ヺー]+・(?=[ァ-ヺー]+）)|ギョウテン(?=セン）)/gu;
const PHRASE_MARK = "\ue000";

/** A dossier heading that wraps between its phrases (2026-10-22). WebKit
 * has no word-break: auto-phrase; its keep-all found no break in a line
 * such as 変身後の能力を活かした遠距離戦。 and split the last character off
 * (。 alone on a line), and its normal breaking split words (瞬 / 間). <wbr>
 * at the seams gives it the phrase breaks Chrome finds; the text is as
 * written. */
export function PhrasedText({ text }: { text: string }) {
  return text
    .replace(PHRASE_SEAM, `$1${PHRASE_MARK}`)
    .replace(PUNCTUATION_SEAM, `$&${PHRASE_MARK}`)
    .split(PHRASE_MARK)
    .flatMap((phrase, index) => (index ? [<wbr key={`seam-${index}`} />, phrase] : [phrase]));
}

/* What somebody says also breaks after its verbs and adjectives (死なないと
   いけない / 運命って); in a title that would part 言い訳. The last three have
   no particle or verb to go by (せんでも / ええ, ぜぇんぶ / 見え, ぁぁぁ / めん). */
const SPOKEN_SEAM =
  /には(?=[\u3041-\u3096])|[いるう](?=[\u4e00-\u9fff])|でも(?=ええ)|んぶ(?=見)|ぁ(?=めん)/gu;

/** One of a person's lines. Large under their name, it breaks between phrases. */
export function Quote({ text }: { text: string }) {
  return (
    <q>
      <PhrasedText text={text.replace(SPOKEN_SEAM, `$&${PHRASE_MARK}`)} />
    </q>
  );
}

/** Native anchors keep the archive navigable before hydration, too. */
export function DossierContents({ sections }: { sections: readonly Chapter[] }) {
  const [fragment, setFragment] = useState("");
  useEffect(() => {
    const syncFragment = () => setFragment(window.location.hash);
    syncFragment();
    window.addEventListener("hashchange", syncFragment);
    window.addEventListener("popstate", syncFragment);
    return () => {
      window.removeEventListener("hashchange", syncFragment);
      window.removeEventListener("popstate", syncFragment);
    };
  }, []);

  const links = (
    <nav className="dossier-contents" aria-label="人物資料の章">
      {sections.map((section) => (
        <a
          key={section.no}
          href={`#character-section-${section.no}`}
          aria-current={fragment === `#character-section-${section.no}` ? "location" : undefined}
        >
          <span className="dossier-contents-number">{section.no}</span>
          <span className="dossier-contents-copy">
            <small>{section.kicker}</small>
            <b>
              <PhrasedText text={section.title} />
            </b>
          </span>
          <span className="dossier-contents-arrow" aria-hidden="true">
            ↗
          </span>
        </a>
      ))}
    </nav>
  );

  if (sections.length <= 3) return links;
  return (
    <details className="dossier-chapter-index">
      <summary>
        <span>章目次</span>
        <small>{`全${sections.length}章`}</small>
      </summary>
      {links}
    </details>
  );
}

export function DossierReader({
  name,
  identity = false,
  forms = false,
}: {
  name: string;
  identity?: boolean;
  forms?: boolean;
}) {
  const [active, setActive] = useState("dossier-profile");
  // The server cannot see a chapter fragment. Until the orbit takes over,
  // the reader links are ordinary anchors into one continuous document.
  const hydrated = useHydrated();
  // The exploded-view file (2026-11-23): one part is in the layout at a
  // time, chosen on the orbit round the figure or here. The part chosen is
  // the bar's current destination; the scroll position no longer decides it
  // (the other parts are out of the layout).
  const [part, setPart] = useState("dossier-profile");
  const destinations: ReaderDestination[] = [
    { id: "dossier-profile", label: "人物紹介" },
    ...(identity ? [{ id: "identity-records", label: "関連記録" }] : []),
    { id: "dossier-index", label: "人物資料" },
    ...(forms ? [{ id: "form-records", label: "変身記録" }] : []),
  ];
  const ids = destinations.map((item) => item.id).join(",");

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const sections = ids
      .split(",")
      .map((id) => document.getElementById(id))
      .filter((section): section is HTMLElement => section !== null);
    if (!sections.length) return;
    let observer: IntersectionObserver | undefined;
    let resizeFrame = 0;
    let scrollTimer = 0;
    let syncNow: (() => void) | null = null;

    const observePosition = () => {
      observer?.disconnect();
      // Match native anchor placement, including the fixed header and reader.
      // A percentage-based band can remain above the section after an iPad jump.
      const padding = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
      const margin = parseFloat(getComputedStyle(sections[0]).scrollMarginTop) || 0;
      const height = Math.max(1, window.innerHeight);
      const line = Math.min(height - 1, Math.max(0, padding + margin + 2));
      const intersecting = new Set<Element>();
      const syncActive = (entries: IntersectionObserverEntry[] = []) => {
        for (const entry of entries) {
          if (entry.isIntersecting) intersecting.add(entry.target);
          else intersecting.delete(entry.target);
        }
        // Entries contain only changed intersections, not the current full set.
        // Resolve from document order so upward scrolling and gaps stay stable.
        // Keep the observer's visibility result: fractional layout/animation
        // coordinates can differ slightly from a fresh bounding-rect read.
        // A short final section can never reach the line on a tall screen, so
        // at the end of the page the last section in view is the current one.
        const doc = document.documentElement;
        const atEnd =
          window.scrollY > 0 && window.scrollY + window.innerHeight >= doc.scrollHeight - 2;
        const current = (
          atEnd
            ? sections.filter(
                (section) => section.getBoundingClientRect().top < window.innerHeight - 1,
              )
            : sections.filter(
                (section) =>
                  intersecting.has(section) || section.getBoundingClientRect().top <= line + 1,
              )
        ).at(-1);
        setActive((current ?? sections[0]).id);
      };
      syncNow = syncActive;
      observer = new IntersectionObserver(syncActive, {
        rootMargin: `-${line}px 0px -${Math.max(0, height - line - 1)}px 0px`,
        threshold: 0,
      });
      sections.forEach((section) => observer?.observe(section));
      syncActive();
    };
    // Reaching the page end crosses no observer line, so settle once the
    // scroll stops. Chrome can drop scrollend when a late layout change clamps
    // a wheel scroll, and Safari may lack it, so a trailing debounce on scroll
    // always backs it up; scrollend only settles sooner where it does fire.
    const onScrollEnd = () => syncNow?.();
    const onScroll = () => {
      window.clearTimeout(scrollTimer);
      scrollTimer = window.setTimeout(() => {
        scrollTimer = 0;
        syncNow?.();
      }, 120);
    };
    const onResize = () => {
      if (resizeFrame) return;
      resizeFrame = window.requestAnimationFrame(() => {
        resizeFrame = 0;
        observePosition();
      });
    };
    // Parent route effects install data-mode and its scroll-padding after child
    // effects; measure on the next frame, once that shared chrome is applied.
    onResize();
    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onScroll, { passive: true });
    if ("onscrollend" in window) {
      window.addEventListener("scrollend", onScrollEnd, { passive: true });
    }
    return () => {
      observer?.disconnect();
      syncNow = null;
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("scrollend", onScrollEnd);
      if (resizeFrame) window.cancelAnimationFrame(resizeFrame);
      if (scrollTimer) window.clearTimeout(scrollTimer);
    };
  }, [ids]);

  // `active` (the scroll position's section) still follows the page for
  // anything that reads it later; the bar marks the part.
  void active;
  return (
    <>
      <DossierOrbit name={name} parts={destinations} part={part} onPart={setPart} />
      <nav className="dossier-reader" aria-label={`${name}の資料内を移動`}>
        <span className="dossier-reader-name">{name}</span>
        <div className="dossier-reader-links">
          {destinations.map((item) => (
            <a
              key={item.id}
              id={`dossier-reader-link-${item.id}`}
              href={`#${item.id}`}
              aria-current={hydrated && part === item.id ? "location" : undefined}
            >
              {item.label}
            </a>
          ))}
        </div>
      </nav>
    </>
  );
}
