/* Back/Forward to a page this document has not loaded yet: the reader reloaded
   another page, or a phone dropped the tab and rebuilt it, and then went Back.
   The router puts the saved offset back once, when the page first renders, and
   with its chunks cold that page is still short. An episode was an empty screen
   (2500 landed at 0). /world had only the headings of its annex, so 11000 and
   30000 both fell on the footer, which the browser's scroll anchoring then
   followed down past 27,000 px of chapters mounting above it.

   The offset alone cannot tell such a page from a finished one: 11000 is a valid
   place on the short page too. So the height the page had is kept with it. While
   a returned page is still shorter than when it was left, the offset is put back
   each time it grows, until it is whole again or the reader takes over. A page
   that comes back whole (every return within one document) is left alone. */
type HistoryEntry = { state: { __TSR_key?: string } };
type Change = { fromLocation?: HistoryEntry; toLocation: HistoryEntry };
type ReturnRouter = {
  subscribe: (event: "onBeforeLoad" | "onRendered", listener: (change: Change) => void) => () => void;
};
type LeftPlace = { x: number; y: number; width: number; height: number; unsettled?: boolean };

// The router keeps its own offsets across a reload in the same way.
export const LEFT_PLACES_KEY = "dw-left-places-v1";
const LEFT_PLACES_LIMIT = 64;
const RETURN_WAIT_MS = 10_000;

function readLeftPlaces(): Map<string, LeftPlace> {
  const places = new Map<string, LeftPlace>();
  try {
    const saved = JSON.parse(window.sessionStorage.getItem(LEFT_PLACES_KEY) ?? "[]");
    for (const [key, x, y, width, height] of saved) {
      if (typeof key === "string" && [x, y, width, height].every(Number.isFinite))
        places.set(key, { x, y, width, height });
    }
  } catch {
    // Blocked or damaged storage: the places last as long as this document.
  }
  return places;
}

// A few lines' difference is the page's own. A missing part is far more.
const cameBackShort = (height: number, place: LeftPlace) => height < place.height * 0.99;

export function watchReturnedPages(
  router: ReturnRouter,
  options: {
    watchInput: (onInput: () => void) => () => void;
    /** A more exact landmark than the offset owns this arrival. */
    skip: () => boolean;
  },
) {
  if (typeof ResizeObserver !== "function") return () => {};
  const root = document.documentElement;
  const places = readLeftPlaces();
  let current: string | undefined = window.history.state?.__TSR_key;
  let pending: { key: string; stop: () => void } | undefined;

  const leave = (key: string | undefined) => {
    if (!key) return;
    if (pending?.key === key) {
      // Left again before it was whole. Where it stands now is not where the
      // reader had read to, so the earlier place stays the true one.
      const place = places.get(key);
      if (place) place.unsettled = true;
      return;
    }
    places.delete(key);
    const { scrollX: x, scrollY: y, innerWidth: width } = window;
    if (y <= 0) return;
    places.set(key, { x, y, width, height: root.scrollHeight });
    if (places.size > LEFT_PLACES_LIMIT) places.delete(places.keys().next().value!);
  };

  const restore = (key: string, place: LeftPlace) => {
    const started = performance.now();
    const check = () => {
      if (
        window.history.state?.__TSR_key !== key ||
        performance.now() - started > RETURN_WAIT_MS
      )
        return stop();
      const height = root.scrollHeight;
      if (height - window.innerHeight >= place.y - 1 && Math.abs(window.scrollY - place.y) > 2)
        window.scrollTo({ top: place.y, left: place.x, behavior: "instant" });
      if (height >= place.height - 1) stop();
    };
    const observer = new ResizeObserver(check);
    const stopInput = options.watchInput(() => stop());
    const stop = () => {
      observer.disconnect();
      stopInput();
      if (pending?.stop === stop) pending = undefined;
    };
    pending = { key, stop };
    // (It also reports once for the height the page has now.)
    observer.observe(document.body);
  };

  const stopLeaving = router.subscribe("onBeforeLoad", ({ fromLocation, toLocation }) => {
    const key = fromLocation?.state.__TSR_key;
    if (key !== toLocation.state.__TSR_key) leave(key);
  });
  const stopArriving = router.subscribe("onRendered", ({ fromLocation, toLocation }) => {
    const key = toLocation.state.__TSR_key;
    current = key;
    if (!key || key === fromLocation?.state.__TSR_key) return;
    pending?.stop();
    const place = places.get(key);
    // After a rotation the same offset is another place.
    if (!place || place.width !== window.innerWidth || options.skip()) return;
    if (!place.unsettled && !cameBackShort(root.scrollHeight, place)) return;
    place.unsettled = false;
    restore(key, place);
  });
  const onPageHide = () => {
    leave(current);
    pending?.stop();
    try {
      const saved = [...places].map(([key, { x, y, width, height }]) => [key, x, y, width, height]);
      window.sessionStorage.setItem(LEFT_PLACES_KEY, JSON.stringify(saved));
    } catch {
      // Private or full storage: the next document starts without them.
    }
  };
  window.addEventListener("pagehide", onPageHide);
  return () => {
    stopLeaving();
    stopArriving();
    pending?.stop();
    window.removeEventListener("pagehide", onPageHide);
  };
}
