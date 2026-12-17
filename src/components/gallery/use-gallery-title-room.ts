import { useLayoutEffect, type RefObject } from "react";
import { GALLERY_RAIL } from "./gallery-hang";

/**
 * Titles are public and arrive after the page. The wall is planned without
 * them, so a late title moves no print to another row; it only needs room
 * under its own print. In a row the flex line gives it. In a stack the lower
 * print is placed by its margins, so it is told how tall the title above is.
 */
export function useGalleryTitleRoom(
  grid: RefObject<HTMLDivElement | null>,
  works: readonly unknown[],
  titles: Readonly<Record<string, string>>,
) {
  useLayoutEffect(() => {
    const captions = Array.from(
      grid.current?.querySelectorAll<HTMLElement>(".gallery-work > figcaption:has(h3)") ?? [],
    );
    const below = captions.map((caption) => caption.parentElement?.nextElementSibling as HTMLElement | null);
    if (!captions.length) return;
    const fit = () => {
      const heights = captions.map((caption) => caption.offsetHeight - GALLERY_RAIL);
      below.forEach((card, index) => card?.style.setProperty("--hang-title", `${heights[index]}px`));
    };
    fit();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(fit);
    captions.forEach((caption) => observer?.observe(caption));
    return () => {
      observer?.disconnect();
      below.forEach((card) => card?.style.removeProperty("--hang-title"));
    };
  }, [grid, works, titles]);
}
