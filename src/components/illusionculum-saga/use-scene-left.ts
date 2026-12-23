import { useEffect, type RefObject } from "react";

/** The movie's control belongs to the scene. Once the selector under the
 * runway stands whole in the window, the selector's own buttons play the
 * change again and the control steps back (`#suitup[data-scene-left]`,
 * styles-illusionculum-meta-open.css): it used to stand on them. For
 * /illusionculum-saga and /meta-unitas-saga; /far-from-saga has its own. */
export function useSceneLeft(page: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const chapter = page.current?.querySelector("#suitup");
    const rail = chapter?.querySelector('.form-slider[role="tablist"]');
    if (!chapter || !rail || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const last = entries[entries.length - 1];
        chapter.toggleAttribute(
          "data-scene-left",
          last.intersectionRatio >= 0.99 || last.boundingClientRect.top < 0,
        );
      },
      { threshold: [0, 1] },
    );
    observer.observe(rail);
    return () => observer.disconnect();
  }, [page]);
}
