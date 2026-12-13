import type { MouseEvent } from "react";
import { useRouterState } from "@tanstack/react-router";
import { isEpisodePageNo } from "@/lib/episode-route-meta";
import { cancelHashAlignment } from "./route-scroll-guards";

// The tallest sticky header (the World and dossier bars) ends at 76 px.
const HEADER_CLEARANCE = 96;
const EMBED_MARK_MS = 2400;

// Native fragment targets before the click handler hydrates. The handler
// still chooses the visible reading heading and preserves the current hash.
const SSR_SKIP_IDS: Readonly<Record<string, string>> = {
  "/download": "export-heading",
  "/dream-chapter": "dream-title",
  "/extreme-saga": "exs-title",
  "/far-from-saga": "ffs-title",
  "/final-stage": "fst-title",
  "/form-archive": "form-archive-main",
  "/gallery": "gallery-title",
  "/illusionculum-saga": "ics-title",
  "/library": "library-main",
  "/login": "main-content",
  "/meta-unitas-saga": "mus-title",
  "/rexonance-saga": "rxs-title",
  "/search": "search-title",
  "/staff-registration": "staff-registration-title",
  "/transformation-lab": "lab-title",
  "/world": "top",
  "/world-map": "world-map-title",
};

/* The page's own heading: the reading position a keyboard route arrival
   parks on (load-gate focusRouteDestination), so a skip and an arrival land
   in the same place. A heading only one layout shows (display: none in the
   other) is passed over. */
export function isShownElement(element: HTMLElement) {
  return element.getClientRects().length > 0;
}

function skipTarget() {
  const shown = isShownElement;
  let target =
    Array.from(document.querySelectorAll<HTMLElement>("main h1")).find(shown) ??
    Array.from(document.querySelectorAll<HTMLElement>("h1")).find(shown) ??
    // A page without a heading (the form archive) reads in its embedded document.
    Array.from(document.querySelectorAll<HTMLElement>("main iframe[title]:not([inert])")).find(shown) ??
    document.querySelector<HTMLElement>("main");
  // Hidden markers are not a place to read; their section is.
  const hidden = target?.closest<HTMLElement>('[aria-hidden="true"]');
  if (hidden) target = hidden.parentElement;
  return target;
}

/* Where the mark is drawn: the heading itself, or, for a heading kept for
   screen readers only (the Dream Chapter's is drawn as its logo), the block
   that holds it. */
function skipMark(target: HTMLElement) {
  let mark: HTMLElement | null = target;
  while (mark) {
    const box = mark.getBoundingClientRect();
    if (box.width > 8 && box.height > 8) return mark;
    mark = mark.parentElement;
  }
  return null;
}

function skipToContent(event: MouseEvent<HTMLAnchorElement>) {
  // After hydration choose the visible content without changing the current hash.
  event.preventDefault();
  const target = skipTarget();
  if (!target) return;
  // Enter and assistive activation can skip without a prior Tab or pointer
  // press. The unchanged URL must not scroll back to the old fragment.
  cancelHashAlignment();
  const focusable = target.matches(
    "a[href],button,input,select,textarea,summary,iframe,[tabindex]",
  );
  if (!focusable) {
    target.tabIndex = -1;
    target.dataset.routeFocus = "true";
  }
  // A skip, unlike a route arrival, was asked for, so where reading starts is
  // marked (styles-route-transitions.css). Enter reaches the link as a click
  // with no pointer detail; a pointer never sets the mark.
  const mark = event.detail === 0 ? skipMark(target) : null;
  if (mark) mark.dataset.skipMark = "true";
  // Focus stays on an embedded document while the reader works inside it,
  // so its frame is shown briefly instead.
  if (mark && target instanceof HTMLIFrameElement) {
    window.setTimeout(() => mark.removeAttribute("data-skip-mark"), EMBED_MARK_MS);
  }
  // Focusable and marked for this visit only, so a later click on its text
  // does not select the whole heading.
  target.addEventListener(
    "blur",
    () => {
      if (!focusable) {
        target.removeAttribute("tabindex");
        target.removeAttribute("data-route-focus");
      }
      mark?.removeAttribute("data-skip-mark");
    },
    { once: true },
  );
  target.focus({ preventScroll: true });
  // A heading already in view below the header stays where it is, so the
  // first view keeps its composition. Otherwise a heading is centred, clear
  // of the header; a whole <main> or embedded document (a page without an h1)
  // is brought to its start.
  const box = target.getBoundingClientRect();
  const tall = box.height > window.innerHeight / 2;
  const inView =
    box.top >= HEADER_CLEARANCE &&
    (tall ? box.top < window.innerHeight : box.bottom <= window.innerHeight);
  if (!inView) target.scrollIntoView({ block: tall ? "start" : "center" });
}

/* First Tab stop on every route but the opening (本文へスキップ): past the
   header and its menu to the page's heading. The opening at "/" has no
   header, and its first stop is its own SKIP; a second "skip" beside it
   would only ask which one is meant. */
export function SkipLink() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  if (pathname === "/") return null;
  // The episode route's own number check, so a newly published episode
  // needs no change here; an unknown number renders the 404 (#main).
  const episodeNo = /^\/world\/ep\/([^/]+)$/i.exec(pathname)?.[1];
  const fallbackId = SSR_SKIP_IDS[pathname.toLowerCase()] ??
    (episodeNo !== undefined && isEpisodePageNo(episodeNo) ? "episode-title" : "main");
  return (
    <a className="dw-skip-link" href={`#${fallbackId}`} onClick={skipToContent}>
      本文へスキップ
    </a>
  );
}
