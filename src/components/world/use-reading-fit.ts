import { useEffect } from "react";
import { FIT_ATTRIBUTE, measureOverflow } from "@/lib/phrase-fit.js";

const readingBlocks = {
  story: '#story .story-copy > p[data-text-reveal="copy"]',
  notes: "#episode-notes .wa-episode-synopsis > p",
  episode: "#ep-story .ep-prose > p",
  dossier: `#dossier-index .manager-copy-body > p,
    #identity-records :is(figcaption, .rider-nightmare-card-copy) > h2,
    #identity-records figcaption > p:not(:first-child),
    #identity-records .rider-partner-copy > p`,
};
const wrappedWords = `dw-u[${FIT_ATTRIBUTE}], dw-u[data-reading-wrap]`;

// A text-only zoom can change a paragraph's type and height while the viewport
// stays the same. The shared fitter handles normal layout and viewport changes.
export function useReadingFit(section: keyof typeof readingBlocks, page?: string) {
  useEffect(() => {
    if (typeof ResizeObserver === "undefined") return;
    const sizes = new WeakMap<Element, { font: string; width: number }>();
    let frame = 0;
    const changed = new Set<Element>();
    const refit = () => {
      frame = 0;
      const units: Element[] = [];
      for (const block of changed) {
        units.push(...block.querySelectorAll("dw-u:not(.visually-hidden *)"));
      }
      // Restore nowrap before measuring. Keep inline text and links intact.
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
        const edge = block.getBoundingClientRect().right;
        for (const word of block.querySelectorAll("dw-u:not(.visually-hidden *)")) {
          if (!fit.has(word) && word.getBoundingClientRect().right > edge + 1.5) {
            overhang.push(word);
          }
        }
      }
      changed.clear();
      for (const unit of fit) unit.setAttribute(FIT_ATTRIBUTE, "");
      for (const word of overhang) word.setAttribute("data-reading-wrap", "");
    };
    const observer = new ResizeObserver((entries) => {
      for (const { target, contentRect } of entries) {
        if (!contentRect.width) continue;
        const font = getComputedStyle(target).fontSize;
        const previous = sizes.get(target);
        sizes.set(target, { font, width: contentRect.width });
        // When a column widens, a word may fit on its own before it fits
        // with its bracket. Recheck either kind of wrap before it is lifted.
        if (
          target.scrollWidth > target.clientWidth + 1 ||
          (previous && previous.font !== font) ||
          (previous && previous.width !== contentRect.width && target.querySelector(wrappedWords))
        ) {
          changed.add(target);
        }
      }
      // A wrap can change the observed height. Write outside the resize loop.
      if (changed.size && !frame) frame = requestAnimationFrame(refit);
    });
    for (const block of document.querySelectorAll(readingBlocks[section])) observer.observe(block);
    return () => {
      observer.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  }, [section, page]);
}
