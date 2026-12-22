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
      grid.current?.querySelectorAll(".gallery-work > figcaption > h3") ?? [],
      (title) => title.parentElement as HTMLElement,
    );
    const below = captions.map((caption) => caption.parentElement?.nextElementSibling as HTMLElement | null);
    if (!captions.length) return;
    const fit = () => {
      const heights = captions.map((caption) => caption.offsetHeight - GALLERY_RAIL);
      below.forEach((card, index) => card?.style.setProperty("--hang-title", `${heights[index]}px`));
    };
    fit();
    // Next frame: moving prints changes the page's height, which other
    // observers of outer elements may not hear about inside this delivery.
    let frame = 0;
    const observer =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(() => {
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(fit);
          });
    captions.forEach((caption) => observer?.observe(caption));
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      below.forEach((card) => card?.style.removeProperty("--hang-title"));
    };
  }, [grid, works, titles]);
}
