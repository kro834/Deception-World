import { useEffect, type RefObject } from "react";
import { isKeyboardDossierLink, scheduleDossierFrame } from "@/lib/dossier-anchor-frame";
import { useRouter } from "@tanstack/react-router";

export function revealFormPill(nav: HTMLElement, link: Element) {
  if (!nav.clientWidth || nav.scrollWidth <= nav.clientWidth) return;
  const bounds = nav.getBoundingClientRect();
  const pill = link.getBoundingClientRect();
  const inset = link.matches(":focus-visible") ? 5 : 0;
  if (pill.left < bounds.left + inset || pill.right > bounds.right - inset) {
    nav.scrollLeft += (pill.left + pill.right - bounds.left - bounds.right) / 2;
  }
}

type Place = { element: HTMLElement; keyboard: boolean; top?: number };

/** Native hash entries can share a history index. Remember each keyed entry's
 * last place across both rails. For A → B → C, going forward to B resumes at
 * the link to C the reader left from, which may be in the partner's rail. */
export function useRiderFormHistory(pageRef: RefObject<HTMLElement | null>) {
  const router = useRouter();
  useEffect(() => {
    const page = pageRef.current;
    if (!page?.querySelector(".dossier-form-pills")) return;
    const places = new Map<string, Place>();
    let previous = router.history.location.state.__TSR_key;
    let pending: (Place & { element: HTMLAnchorElement }) | undefined;
    let cancelResume: (() => void) | undefined;

    const remember = (event: MouseEvent) => {
      pending = undefined;
      if (event.defaultPrevented || event.button || !previous) return;
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (!(event.target instanceof Element)) return;
      const link = event.target.closest<HTMLAnchorElement>(".dossier-form-pills a");
      if (link && link.hash !== window.location.hash) {
        pending = {
          element: link,
          keyboard: isKeyboardDossierLink(event, link),
          top: link.getBoundingClientRect().top,
        };
      }
    };

    page.addEventListener("click", remember);
    const unsubscribe = router.history.subscribe(({ location }) => {
      const key = location.state.__TSR_key;
      const from = previous;
      previous = key;
      if (!from || !key || key === from) return;
      cancelResume?.();
      const start = pending;
      pending = undefined;
      if (start?.element.href === window.location.href) {
        const id = start.element.hash.slice(1);
        const target = id && page.querySelector<HTMLElement>(`#${CSS.escape(id)}`);
        if (target) {
          places.set(from, start);
          places.set(key, { element: target, keyboard: start.keyboard });
        }
        return;
      }

      const place = places.get(key);
      const leaving = places.get(from);
      if (!place || !leaving) return;
      const focus = document.activeElement;
      cancelResume = scheduleDossierFrame(() => {
        const { element, top } = place;
        if (key !== previous || focus !== document.activeElement || !element.offsetWidth) return;
        // Firefox can leave the page at the destination record on traversal.
        // Restore a clipped source pill to the position the reader left,
        // including when the selected record belongs to the other rail.
        const rect = element.getBoundingClientRect();
        if (
          top !== undefined &&
          (place.keyboard || (window.location.hash === "#form-records" && window.scrollY === 0)) &&
          (rect.top < 0 || rect.bottom > window.innerHeight)
        ) {
          const y = Math.max(0, Math.min(top, window.innerHeight - rect.height));
          window.scrollBy({ top: rect.top - y, behavior: "instant" });
        }
        if (
          !place.keyboard &&
          leaving.element !== focus &&
          !focus?.matches(".dossier-form-pills a:focus-visible")
        )
          return;
        if (element instanceof HTMLAnchorElement) {
          const rail = element.closest("nav");
          if (rail) revealFormPill(rail, element);
        } else if (!element.hasAttribute("tabindex")) {
          element.tabIndex = -1;
          element.addEventListener("blur", () => element.removeAttribute("tabindex"), {
            once: true,
          });
        }
        element.focus({ preventScroll: true });
      });
    });
    return () => {
      cancelResume?.();
      page.removeEventListener("click", remember);
      unsubscribe();
    };
  }, [pageRef, router]);
}
