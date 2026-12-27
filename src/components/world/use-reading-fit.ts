import { useEffect } from "react";
import { FIT_ATTRIBUTE, measureOverflow } from "@/lib/phrase-fit.js";

const readingBlocks = {
  story: '#story .story-copy > p[data-text-reveal="copy"]',
  notes: "#episode-notes .wa-episode-synopsis > p",
  episode: "#ep-story .ep-prose > p",
  sceneReference: ".dream-reading-room p[data-dream-source-kind='person']",
  dossier: `#dossier-index .manager-copy-body > p,
    #identity-records :is(figcaption, .rider-nightmare-card-copy) > h2,
    #identity-records figcaption > p:not(:first-child),
    #identity-records .rider-partner-copy > p`,
};
const wrappedWords = `dw-u[${FIT_ATTRIBUTE}], dw-u[data-reading-wrap]`;

// A name can fit on its own while the closing punctuation that must follow
// it runs past the line. Only read these ranges in an overflowing paragraph.
function overhangsLine(word: Element, edge: number) {
  if (word.getBoundingClientRect().right > edge) return true;
  const next = (word.closest("a.wp-term") ?? word).nextSibling;
  // RevealText paints one character per span. Plain prose uses text nodes.
  const text = next instanceof Element && next.matches(".tr-c") ? next.firstChild : next;
  if (!(text instanceof Text)) return false;
  const closing = text.data.match(/^[」』）】〉》〕、。！？]+/u)?.[0];
  if (!closing) return false;
  const range = document.createRange();
  range.setStart(text, 0);
  range.setEnd(text, closing.length);
  return range.getBoundingClientRect().right > edge;
}

// A text-only zoom can change a paragraph's type and height while the viewport
// stays the same. The shared fitter handles normal layout and viewport changes.
export function useReadingFit(section: keyof typeof readingBlocks, page?: string) {
  useEffect(() => {
    if (typeof ResizeObserver === "undefined") return;
    // Match the emergency wrapping thresholds of each reading column.
    const narrowEm = section === "sceneReference" ? 15 : 13.5;
    const sizes = new WeakMap<Element, { font: string; width: number }>();
    let frame = 0;
    const changed = new Set<Element>();
    const refit = () => {
      frame = 0;
      const units: Element[] = [];
      for (const block of changed) {
        units.push(...block.querySelectorAll("dw-u:not(.visually-hidden *)"));
      }
      // Once measured, keep names whole unless they exceed the column.
      // Otherwise an already wrapped name measures no wider than its column.
      for (const block of changed) block.setAttribute("data-reading-fitted", "");
      for (const unit of units) {
        unit.removeAttribute(FIT_ATTRIBUTE);
        unit.removeAttribute("data-reading-wrap");
      }
      const fit = new Set(measureOverflow(units, (unit) => getComputedStyle(unit)).fit);
      // An opening bracket can sit outside a protected name. When the browser
      // keeps them together, the name alone may fit but paint past the line.
      // The shared fitter resets its own attribute on every pass.
      const overhang: Element[] = [];
      for (const block of changed) {
        if (block.scrollWidth <= block.clientWidth + 1) continue;
        const edge = block.getBoundingClientRect().right + 1.5;
        for (const word of block.querySelectorAll("dw-u:not(.visually-hidden *)")) {
          if (!fit.has(word) && overhangsLine(word, edge)) {
            overhang.push(word);
          }
        }
      }
      for (const block of changed) {
        const size = sizes.get(block);
        if (size && size.width >= narrowEm * parseFloat(size.font)) {
          block.removeAttribute("data-reading-fitted");
        }
      }
      changed.clear();
      // The document-wide pass may clear its own flag after the emergency
      // wrap takes effect. Keep the measured result until this column changes.
      for (const unit of fit) {
        unit.setAttribute(FIT_ATTRIBUTE, "");
        unit.setAttribute("data-reading-wrap", "");
      }
      for (const word of overhang) word.setAttribute("data-reading-wrap", "");
    };
    const observer = new ResizeObserver((entries) => {
      for (const { target, contentRect } of entries) {
        if (!contentRect.width) continue;
        const font = getComputedStyle(target).fontSize;
        const previous = sizes.get(target);
        sizes.set(target, { font, width: contentRect.width });
        // On a first narrow layout or after a width change the CSS fallback
        // can already have prevented scroll overflow. Measure these columns too.
        const narrow = contentRect.width < narrowEm * parseFloat(font);
        if (
          target.scrollWidth > target.clientWidth + 1 ||
          (previous && previous.font !== font) ||
          (previous?.width !== contentRect.width && (narrow || target.hasAttribute("data-reading-fitted") || target.querySelector(wrappedWords)))
        ) {
          changed.add(target);
        }
      }
      // A wrap can change the observed height. Write outside the resize loop.
      if (changed.size && !frame) frame = requestAnimationFrame(refit);
    });
    const blocks = document.querySelectorAll(readingBlocks[section]);
    for (const block of blocks) observer.observe(block);
    return () => {
      observer.disconnect();
      for (const block of blocks) block.removeAttribute("data-reading-fitted");
      if (frame) cancelAnimationFrame(frame);
    };
  }, [section, page]);
}
