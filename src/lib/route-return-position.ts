/* Back/Forward to a page that is not whole yet when the router puts the saved
   offset back. It does that once, as the page first renders, and the offset is
   clamped to the page as it then stands. Two parts of a page can be missing:

   Its own content, when this document has not loaded it: the reader reloaded
   another page, or a phone dropped the tab and rebuilt it, and then went Back.
   An episode was an empty screen (2500 landed at 0). /world had only the
   headings of its annex, so 11000 and 30000 both fell on the footer, which the
   browser's scroll anchoring then followed down past 27,000 px of chapters
   mounting above it. While the content is still shorter than when it was left,
   the offset is put back each time it grows.

   The comments below it, on every page and every return: they mount once the
   page has arrived, and their thread once they are on screen. A reader at the
   foot of a page came back 335 px short on a phone, with the link they had
   followed off the screen. The page is held as long as it was meanwhile.

   The page is never moved once the reader takes over. One that comes back
   whole under a reader who was not at its foot is where the router put it,
   unless the router does not know: it files an offset only if the page scrolled
   after its own first render. A reader who scrolled while the app was still
   loading (the first page of a visit, on a phone) came back to the top. */
type HistoryEntry = { pathname?: string; state: { __TSR_key?: string } };
type Change = { fromLocation?: HistoryEntry; toLocation: HistoryEntry };
type ReturnRouter = {
  subscribe: (event: "onBeforeLoad" | "onRendered", listener: (change: Change) => void) => () => void;
};
/** `end` is where the page's own content ended, the comments not included. */
type LeftPlace = { x: number; y: number; width: number; end: number; unsettled?: boolean };

// The router keeps its own offsets across a reload in the same way.
export const LEFT_PLACES_KEY = "dw-left-places-v1";
const LEFT_PLACES_LIMIT = 64;
const RETURN_WAIT_MS = 10_000;

function readLeftPlaces(cached?: Map<string, LeftPlace>): Map<string, LeftPlace> {
  const places = new Map<string, LeftPlace>();
  try {
    const saved = JSON.parse(window.sessionStorage.getItem(LEFT_PLACES_KEY) ?? "[]");
    for (const [key, x, y, width, end] of saved) {
      if (typeof key !== "string" || ![x, y, width, end].every(Number.isFinite)) continue;
      const old = cached?.get(key);
      // Keep the unfinished-layout flag only for a place that has not changed.
      places.set(key, old && old.x === x && old.y === y && old.width === width && old.end === end
        ? old : { x, y, width, end });
    }
  } catch {
    // Blocked or damaged storage: the places last as long as this document.
    if (cached) return cached;
  }
  return places;
}

/** Where the entry a reload opens was left, for an offset the router never saw. */
export function reloadedPlace() {
  if (typeof window === "undefined") return undefined;
  const place = readLeftPlaces().get(window.history.state?.__TSR_key);
  return place && { scrollX: place.x, scrollY: place.y };
}

// By layout, not by its box on screen: an entrance can still be moving it.
function contentEnd() {
  for (const main of document.querySelectorAll<HTMLElement>("main")) {
    // React keeps a page it is replacing in the document, hidden.
    if (!main.getClientRects().length) continue;
    let end = main.offsetHeight;
    for (let box: HTMLElement | null = main; box; box = box.offsetParent as HTMLElement | null)
      end += box.offsetTop;
    return end;
  }
  return 0;
}

const isSamePage = (from: HistoryEntry | undefined, to: HistoryEntry) =>
  from?.pathname !== undefined && from.pathname === to.pathname;

// A few lines' difference is the page's own. A missing part is far more.
const cameBackShort = (end: number, place: LeftPlace) => end < place.end * 0.99;

// The height <html> is held at, and the style it was held with. A dialog that
// opened meanwhile puts that style back as it closes (dream-screening-room).
let held = 0;
let heldStyle = "";
function hold(height: number) {
  const { style } = document.documentElement;
  if (height) style.minHeight = `${height}px`;
  else if (heldStyle && style.minHeight === heldStyle) style.minHeight = "";
  if (height) heldStyle = style.minHeight;
  held = height;
}

/* Scroll anchoring moves the page after its offset is put back, by a line the
   browser picked before that (return-anchoring-gate.js). It is off from before
   the page is there until two frames after the last offset. A return within one
   page keeps it: that page is whole, and what folds above the reader (a Dream
   case) is the browser's to make up for. */
let anchoringOff = 0;
let anchoringFrame = 0;
export function pauseScrollAnchoring() {
  const { style } = document.documentElement;
  anchoringOff += 1;
  style.overflowAnchor = "none";
  let released = false;
  return () => {
    if (released) return;
    released = true;
    window.cancelAnimationFrame(anchoringFrame);
    anchoringOff -= 1;
    const wait = (frames: number) => {
      anchoringFrame = window.requestAnimationFrame(() => {
        if (anchoringOff) return;
        if (frames > 1) wait(frames - 1);
        else style.overflowAnchor = "";
      });
    };
    wait(2);
  };
}

/** The foot of a returned page is in place, measured from its own end. */
export const holdsReturnedFoot = () => held > 0;

export function watchReturnedPages(
  router: ReturnRouter,
  options: {
    watchInput: (onInput: () => void) => () => void;
    /** A more exact landmark than the offset owns this arrival. */
    skip: () => boolean;
    /** This document's first entry was reloaded, and keeps its place. */
    reloaded?: boolean;
    /** The reader moved in the newly loaded document before hydration. */
    alreadyRead?: boolean;
  },
) {
  // Ends the head script's pause, unless the return below still needs it.
  const { style } = document.documentElement;
  const firstArrival = style.overflowAnchor === "none" ? pauseScrollAnchoring() : undefined;
  if (typeof ResizeObserver !== "function") {
    firstArrival?.();
    return () => {};
  }
  const root = document.documentElement;
  let places = readLeftPlaces();
  let readAfterFreeze = false;
  let { reloaded } = options;
  let current: string | undefined = window.history.state?.__TSR_key;
  // Drop the old offset before both the immediate and the onRendered restore.
  // A later departure records the new position under the same entry key.
  if (current && options.alreadyRead) places.delete(current);
  let traversal: (() => void) | undefined;
  let pending: { key: string; following: boolean; top?: number; stop: () => void } | undefined;
  let stopReloadGuard: (() => void) | undefined;
  const finishReload = () => {
    reloaded = false;
    stopReloadGuard?.();
    stopReloadGuard = undefined;
  };
  // A full-height page can settle before the router's first onRendered.
  // The resize observer no longer owns input during that gap.
  const guardSettledReload = () => {
    if (!reloaded || pending || stopReloadGuard) return;
    const stop = options.watchInput(finishReload);
    const deadline = window.setTimeout(finishReload, RETURN_WAIT_MS);
    stopReloadGuard = () => {
      stop();
      window.clearTimeout(deadline);
    };
  };

  const leave = (key: string | undefined) => {
    // A different document can still be saving its offset when pageshow
    // fires. Read at the first departure after a cache return, before making
    // new local edits, so a later pagehide cannot erase either visit.
    if (readAfterFreeze) {
      readAfterFreeze = false;
      places = readLeftPlaces(places);
    }
    if (!key) return;
    if (pending?.key === key && pending.following && pending.top === undefined) {
      // Left again before it was whole. Where it stands now is not where the
      // reader had read to, so the earlier place stays the true one.
      const place = places.get(key);
      if (place) place.unsettled = true;
      return;
    }
    places.delete(key);
    const { scrollX: x, scrollY: y, innerWidth: width } = window;
    if (y <= 0) return;
    places.set(key, { x, y, width, end: contentEnd() });
    if (places.size > LEFT_PLACES_LIMIT) places.delete(places.keys().next().value!);
  };

  const arrive = (key: string, samePage = false) => {
    pending?.stop();
    hold(0);
    const place = places.get(key);
    // After a rotation the same offset is another place.
    if (!place || place.width !== window.innerWidth || options.skip()) return;
    // The end of the content was on screen: what lay below it is what is late.
    const foot = place.end > place.y && place.end < place.y + window.innerHeight;
    const resumeAnchoring = samePage ? () => {} : pauseScrollAnchoring();
    const put = (top: number) => {
      if (Math.abs(window.scrollY - top) > 2)
        window.scrollTo({ top, left: place.x, behavior: "instant" });
    };
    if (!foot && !place.unsettled && !cameBackShort(contentEnd(), place)) {
      put(place.y);
      return resumeAnchoring();
    }
    place.unsettled = false;

    const check = (firstLayout = false) => {
      // Rotation may happen after the initial width check, while the
      // missing content is still loading. Its old offset no longer fits.
      if (window.history.state?.__TSR_key !== key || place.width !== window.innerWidth) return stop();
      const end = contentEnd();
      if (!foot) {
        // As far down as the page goes yet. Rendered onto a slow phone's empty
        // screen it stands at its top, and the World asks for its chapters only
        // once a reader comes near them: from there it would never grow.
        put(Math.min(place.y, Math.max(0, root.scrollHeight - window.innerHeight)));
        // As tall as it was, no more: text can stand taller until its font is in.
        if (Math.abs(end - place.end) <= 1) stop();
        return;
      }
      if (!entry.following) {
        // Let go under the reader's finger, it would move the page.
        if (Math.max(end, document.body.offsetHeight) >= held - 1) stop();
        return;
      }
      // Measured from the end of the content, so a record folded again above it,
      // or a skipped section's estimate, does not carry the reader away. Once per
      // end: a section's own landing may move the page after this.
      const top = place.y + end - place.end;
      if (top <= 0) return;
      if (top === entry.top) {
        // Between the synchronous restore and the first layout the offset can
        // move without a resize. A later landing or a fragment owns its scroll.
        if (firstLayout && !samePage && !window.location.hash) put(top);
        return;
      }
      entry.top = top;
      hold(top + window.innerHeight);
      put(top);
    };
    let firstLayout = true;
    const observer = new ResizeObserver(() => {
      check(firstLayout);
      firstLayout = false;
    });
    const timer = window.setTimeout(() => {
      finishReload();
      stop();
    }, RETURN_WAIT_MS);
    const stopInput = options.watchInput(() => {
      // The router can still owe this reload its first onRendered. It must
      // not start following the old place again after the reader took over.
      finishReload();
      entry.following = false;
      resumeAnchoring();
      if (foot) check();
      else stop();
    });
    const stop = () => {
      observer.disconnect();
      window.clearTimeout(timer);
      stopInput();
      resumeAnchoring();
      if (pending !== entry) return;
      pending = undefined;
      hold(0);
      guardSettledReload();
    };
    const entry: NonNullable<typeof pending> = { key, following: true, stop };
    pending = entry;
    // Now, in the same task as the router's own restore, so the page is never
    // painted at the clamped offset.
    check();
    if (pending === entry) {
      observer.observe(document.body);
      // The file can grow by exactly what the comments lose on reload. Its
      // end moved even though the body did not. Match offsetHeight's box.
      for (const main of document.querySelectorAll("main")) {
        observer.observe(main, { box: "border-box" });
      }
    }
  };

  const stopLeaving = router.subscribe("onBeforeLoad", ({ fromLocation, toLocation }) => {
    const key = fromLocation?.state.__TSR_key;
    const next = toLocation.state.__TSR_key;
    if (key === next) return;
    leave(key);
    const before = traversal;
    traversal =
      next && places.has(next) && !isSamePage(fromLocation, toLocation) ? pauseScrollAnchoring() : undefined;
    before?.();
  });
  const stopArriving = router.subscribe("onRendered", ({ fromLocation, toLocation }) => {
    const key = toLocation.state.__TSR_key;
    const from = fromLocation?.state.__TSR_key ?? (options.reloaded ? current : undefined);
    const first = reloaded;
    finishReload();
    current = key;
    // The router's own first render may have sent a reloaded page to its top.
    if (key && (first || key !== from)) arrive(key, !first && isSamePage(fromLocation, toLocation));
    traversal?.();
    traversal = undefined;
  });
  const onPageHide = (event: PageTransitionEvent) => {
    finishReload();
    leave(current);
    pending?.stop();
    try {
      const saved = [...places].map(([key, { x, y, width, end }]) => [key, x, y, width, end]);
      window.sessionStorage.setItem(LEFT_PLACES_KEY, JSON.stringify(saved));
      readAfterFreeze = event.persisted;
    } catch {
      // Private or full storage: the next document starts without them.
    }
  };
  window.addEventListener("pagehide", onPageHide);
  if (reloaded && current) {
    arrive(current);
    if (places.has(current)) guardSettledReload();
  }
  firstArrival?.();
  return () => {
    stopLeaving();
    stopArriving();
    finishReload();
    pending?.stop();
    traversal?.();
    window.removeEventListener("pagehide", onPageHide);
  };
}
