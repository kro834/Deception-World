// 言葉の覗き穴: the way back. When a name's window goes to a record, the
// sentence it was read in is remembered for the rest of the document's life:
// a small ring on the record leads back to that exact line. Module state only;
// the alignment runs only after a return, briefly, and stops when the reader
// takes over (the same rule as the site's own position restoring).

export type WordPortalReturnRecord = {
  /** The source entry: its router index, path and query, and an anchor near the name. */
  sourceIndex: number | null;
  sourcePath: string;
  sourceSearch: string;
  anchor: string | null;
  /** Which name: its key and its place among the names with that key. */
  termKey: string;
  ordinal: number;
  /** Where the name's line sat in the viewport (layout position, no transforms). */
  termTop: number;
  inDetails: boolean;
  keyboard: boolean;
  /** The source record's picture and name (for the ring). */
  art?: string;
  pos?: string;
  label: string;
  /** The destination's pathname, and its entry's router index once arrived. */
  to: string;
  arrivalIndex: number | null;
};

let active: WordPortalReturnRecord | null = null;
const listeners = new Set<() => void>();

export const getWordPortalReturn = () => active;
export function setWordPortalReturn(record: WordPortalReturnRecord | null) {
  if (active === record) return;
  active = record;
  for (const listener of listeners) listener();
}
export function subscribeWordPortalReturn(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** The router's index of the current history entry, when it has a real one. */
export function wordPortalHistoryIndex(): number | null {
  const index = (window.history.state as { __TSR_index?: unknown } | null)?.__TSR_index;
  return typeof index === "number" && Number.isInteger(index) ? index : null;
}

/** An element's top in the document, from layout (the ring chain's hang is a transform). */
export function wordPortalLayoutTop(el: HTMLElement): number {
  let top = 0;
  for (let node: HTMLElement | null = el; node; node = node.offsetParent as HTMLElement | null)
    top += node.offsetTop;
  return top;
}

/** The return record for a name about to go. */
export function wordPortalReturnFrom(
  term: HTMLAnchorElement,
  keyboard: boolean,
): WordPortalReturnRecord {
  const key = term.dataset.wpTerm ?? "";
  const same = [
    ...document.querySelectorAll<HTMLAnchorElement>(`a.wp-term[data-wp-term="${key}"]`),
  ];
  const href = term.getAttribute("href") ?? "";
  return {
    sourceIndex: wordPortalHistoryIndex(),
    sourcePath: window.location.pathname,
    sourceSearch: window.location.search,
    anchor: term.closest<HTMLElement>("[id]")?.id ?? null,
    termKey: key,
    ordinal: Math.max(0, same.indexOf(term)),
    termTop: wordPortalLayoutTop(term) - window.scrollY,
    inDetails: Boolean(term.closest("details")),
    keyboard,
    art: term.dataset.wpArt,
    pos: term.dataset.wpPos,
    label: term.dataset.wpFrom ?? "",
    to: href.split("#")[0],
    arrivalIndex: null,
  };
}

const TAKE_OVER = ["pointerdown", "wheel", "touchmove"] as const;
const SCROLL_KEYS = new Set([" ", "PageUp", "PageDown", "Home", "End", "ArrowUp", "ArrowDown"]);

/**
 * Put the name's line back where it was in the viewport: reopen a folded
 * <details> first, then scroll by the difference, frame by frame while the
 * page settles (up to 4 s). Any input from the reader stops it.
 */
export function alignWordPortalReturn(
  record: WordPortalReturnRecord,
  done?: () => void,
): () => void {
  const root = document.documentElement;
  const started = performance.now();
  let frame = 0;
  let steady = 0;
  let opened = false;
  let stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    window.cancelAnimationFrame(frame);
    for (const type of TAKE_OVER) document.removeEventListener(type, stop, true);
    document.removeEventListener("keydown", onKey, true);
    done?.();
  };
  const onKey = (event: KeyboardEvent) => {
    if (SCROLL_KEYS.has(event.key)) stop();
  };
  for (const type of TAKE_OVER)
    document.addEventListener(type, stop, { capture: true, passive: true });
  document.addEventListener("keydown", onKey, true);

  const step = () => {
    frame = 0;
    if (stopped) return;
    if (performance.now() - started > 4000) return stop();
    frame = window.requestAnimationFrame(step);
    if (root.hasAttribute("data-loading") || root.hasAttribute("data-route-scroll-settling"))
      return;
    const term = document.querySelectorAll<HTMLAnchorElement>(
      `a.wp-term[data-wp-term="${record.termKey}"]`,
    )[record.ordinal];
    if (!term) return;
    const details = term.closest("details");
    if (details && !details.open) {
      details.open = true;
      opened = true;
      return;
    }
    const dy = wordPortalLayoutTop(term) - window.scrollY - record.termTop;
    if (Math.abs(dy) > 2) {
      window.scrollBy({ top: dy, behavior: "instant" });
      steady = 0;
      return;
    }
    steady += 1;
    // Held for a few frames (late layout below can still shift it): done.
    if (steady >= (opened ? 8 : 6)) {
      if (record.keyboard) term.focus({ preventScroll: true });
      stop();
    }
  };
  frame = window.requestAnimationFrame(step);
  return stop;
}
