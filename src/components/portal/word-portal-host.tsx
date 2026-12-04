// 言葉の覗き穴 (word portal): the host. Loaded lazily by the gate once a page
// has a marked name, and kept for the session in the root tree. It mounts the
// window's layer once (a portal on <body>, hidden while closed) and hands the
// names to the controller, which moves the layer by transform and opacity only.
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type MouseEvent,
} from "react";
import { createPortal, flushSync } from "react-dom";
import { useRouter, useRouterState } from "@tanstack/react-router";
import { useLoadGate } from "@/components/load-gate";
import {
  createWordPortalController,
  type WordPortalController,
} from "@/lib/word-portal-controller";
import {
  onWordPortalTerms,
  setWordPortalHostReady,
  wordPortalTerms,
} from "@/lib/word-portal-store";
import {
  alignWordPortalReturn,
  getWordPortalReturn,
  setWordPortalReturn,
  subscribeWordPortalReturn,
  wordPortalHistoryIndex,
  wordPortalOverWords,
  wordPortalReturnFrom,
  wordPortalSeat,
  type WordPortalReturnRecord,
  type WordPortalSeat,
} from "@/lib/word-portal-return";
import { WORD_PORTAL_TERMS } from "@/lib/word-portal-terms";
import wordPortalCssUrl from "@/styles-word-portal.css?url";
import { wordPortalAssets } from "./word-portal-from";
import {
  lightWordPortalHead,
  loadWordPortalHead,
  wordPortalHeadNow,
  wordPortalRouteHash,
  type WordPortalHead,
  type WordPortalHeadTerm,
} from "./word-portal-heads";

const termOf = (el: HTMLAnchorElement): WordPortalHeadTerm => ({
  key: el.dataset.wpTerm ?? "",
  name: (el.textContent ?? "").trim(),
  to: el.getAttribute("href") ?? "",
});

const decoded = new Set<string>();
/** Warm the head's picture so the window opens on it. */
function warm(head: WordPortalHead) {
  const art = head.art;
  if (!art || decoded.has(art.src)) return;
  decoded.add(art.src);
  const image = new Image();
  if (art.sizes) image.sizes = art.sizes;
  if (art.srcSet) image.srcset = art.srcSet;
  image.src = art.src;
  void image.decode().catch(() => undefined);
}

/** A head ready within `ms`, or none. */
function headWithin(term: WordPortalHeadTerm, ms: number) {
  return Promise.race([
    loadWordPortalHead(term),
    new Promise<undefined>((resolve) => window.setTimeout(resolve, ms)),
  ]);
}

/** The record's opening: its numeral, picture, name, title and lines. */
function WordPortalHeadView({ head }: { head: WordPortalHead | null }) {
  if (!head) return null;
  return (
    <div
      className={`wp-head${head.pending ? " is-pending" : ""}`}
      style={head.tone ? ({ "--wp-tone": head.tone } as CSSProperties) : undefined}
    >
      <i className="wp-head-ground" />
      <i className="wp-head-orbit is-outer" />
      <i className="wp-head-orbit is-inner" />
      {head.numeral ? (
        <span className="wp-head-numeral" data-wp-block="">
          {head.numeral}
        </span>
      ) : null}
      <span className="wp-head-card">
        {head.art ? (
          <img
            src={head.art.src}
            srcSet={head.art.srcSet}
            sizes={head.art.sizes}
            style={{ objectPosition: head.art.pos }}
            alt=""
            decoding="async"
            draggable={false}
          />
        ) : null}
      </span>
      <p className="wp-head-name" data-wp-block="">
        {head.name}
      </p>
      {head.title ? (
        <p className="wp-head-title" data-wp-block="">
          {head.title}
        </p>
      ) : null}
      {head.tag ? (
        <p className="wp-head-tag" data-wp-block="">
          {head.tag}
        </p>
      ) : null}
      {head.quotes.length ? (
        <div className="wp-head-quotes">
          {head.quotes.slice(0, 3).map((quote) => (
            <q key={quote} data-wp-block="">
              {quote}
            </q>
          ))}
        </div>
      ) : null}
    </div>
  );
}

const DOCKS = ".record-return-navigation, .inquiry-navigation";

/** Dossiers that more than one marked name is filed under. */
const SHARED_DOSSIERS = new Set(
  WORD_PORTAL_TERMS.filter(
    (term, _, all) => all.filter((other) => other.to === term.to).length > 1,
  ).map((term) => term.to),
);

/** Short motion still running in the orbit (its turn, its parts' entrance). */
const settling = (el: Element) =>
  el.getAnimations({ subtree: true }).filter((animation) => {
    const timing = animation.effect?.getComputedTiming();
    const left = Number(timing?.endTime) - Number(timing?.localTime ?? 0);
    return animation.playState === "running" && Number.isFinite(left) && left <= 3000;
  });

/**
 * The way back: a small ring (the glass frame around the source record's
 * picture) on the record a name led to, while the reader stays on it (its own
 * section jumps included). It sits on the record's orbit beside the open part
 * (the approved picture), so it never rests on the record's words; where the
 * record draws no orbit it keeps to the bottom left of the screen, and dims
 * while it rests over the record's words there. It leads to the sentence.
 */
function WordPortalReturn({
  onUse,
}: {
  onUse: (record: WordPortalReturnRecord, keyboard: boolean) => void;
}) {
  const record = useSyncExternalStore(subscribeWordPortalReturn, getWordPortalReturn, () => null);
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const shown = record && pathname === record.to ? record : null;
  const [stacked, setStacked] = useState(false);
  /** In the corner, resting over the record's body text. */
  const [overWords, setOverWords] = useState(false);
  /** undefined until measured (nothing is drawn before), null for the corner. */
  const [seat, setSeat] = useState<WordPortalSeat | null | undefined>(undefined);
  const ring = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!shown) {
      setSeat(undefined);
      return;
    }
    // Measured once the route has settled and the orbit has stopped moving;
    // again when the reader opens another part (the orbit turns) or resizes.
    const root = document.documentElement;
    const since = performance.now();
    let frame = 0;
    let tries = 0;
    let stopped = false;
    let watched: HTMLElement | null = null;
    const turned = new MutationObserver(() => later());
    const later = () => {
      if (!frame && !stopped) frame = window.requestAnimationFrame(measure);
    };
    const measure = () => {
      frame = 0;
      // The route's own settling, for up to 4 s (then measured as it is).
      const waiting = performance.now() - since < 4000;
      if (
        waiting &&
        (root.hasAttribute("data-loading") || root.hasAttribute("data-route-scroll-settling"))
      )
        return later();
      const orbit = document.querySelector<HTMLElement>("main > .dossier-orbit");
      if (orbit !== watched) {
        turned.disconnect();
        watched = orbit;
        if (orbit) turned.observe(orbit, { attributes: true, attributeFilter: ["data-part"] });
      }
      if (!orbit && tries++ < 30) return later();
      const moving = orbit ? settling(orbit) : [];
      if (moving.length) {
        void Promise.all(moving.map((animation) => animation.finished))
          .catch(() => undefined)
          .then(later);
        return;
      }
      setSeat(wordPortalSeat());
    };
    later();
    window.addEventListener("resize", later, { passive: true });
    return () => {
      stopped = true;
      window.cancelAnimationFrame(frame);
      turned.disconnect();
      window.removeEventListener("resize", later);
    };
  }, [shown]);
  useEffect(() => {
    const parent = shown && seat === null ? ring.current?.parentElement : null;
    if (!parent) return;
    // Above the record-return and inquiry docks, which share the corner and
    // mount beside this ring (the root's own children): watched there only.
    const check = () =>
      setStacked(
        [...document.querySelectorAll(DOCKS)].some((dock) => dock.getClientRects().length > 0),
      );
    check();
    const observer = new MutationObserver(check);
    observer.observe(parent, { childList: true });
    return () => observer.disconnect();
  }, [shown, seat]);
  // In the corner the ring can rest over the record's words: it dims there, as
  // the zeus button does (owner 2026-11-26). Read at rest only: when it takes
  // the corner (or steps above a dock) and again once the record has settled
  // under it, when a scroll ends, on a resize, when a fold opens or closes
  // under it, and when the reader opens another part (the part's words arrive
  // without a scroll). Never per frame.
  useEffect(() => {
    const el = shown && seat === null ? ring.current : null;
    if (!el) {
      setOverWords(false);
      return;
    }
    let timer = 0;
    // Until this moment the words under the ring may still be arriving.
    let landing = 0;
    const read = () => {
      window.clearTimeout(timer);
      timer = 0;
      setOverWords(wordPortalOverWords(el));
    };
    // One pending read. A scroll's shorter wait, or its end, never brings it
    // ahead of a part or a fold that is still landing: the orbit scrolls to
    // the top as it switches parts, and that read would see the gap.
    const within = (ms: number) => {
      window.clearTimeout(timer);
      timer = window.setTimeout(read, Math.max(ms, landing - performance.now()));
    };
    const scrolled = () => within(140);
    // Where the engine reports a scroll's end, that cuts the wait short.
    const ended = () => within(0);
    // A fold can open with its height animating, and a part comes in with its
    // own entrance: read once it has landed.
    const folded = () => {
      landing = performance.now() + 260;
      within(260);
    };
    read();
    // Taking the corner is often the orbit's part switch, whose words land
    // after it: read once more when they have.
    folded();
    const orbit = document.querySelector<HTMLElement>("main nav.dossier-orbit");
    const switched = new MutationObserver(folded);
    if (orbit) switched.observe(orbit, { attributes: true, attributeFilter: ["data-part"] });
    window.addEventListener("scroll", scrolled, { passive: true });
    window.addEventListener("resize", scrolled, { passive: true });
    if ("onscrollend" in window) window.addEventListener("scrollend", ended, { passive: true });
    document.addEventListener("toggle", folded, true);
    return () => {
      window.clearTimeout(timer);
      switched.disconnect();
      window.removeEventListener("scroll", scrolled);
      window.removeEventListener("resize", scrolled);
      window.removeEventListener("scrollend", ended);
      document.removeEventListener("toggle", folded, true);
    };
  }, [shown, seat, stacked]);
  if (!shown || seat === undefined) return null;
  const use = (event: MouseEvent<HTMLButtonElement>) => onUse(shown, event.detail === 0);
  const button = (
    <button
      ref={ring}
      type="button"
      className={`wp-return${seat ? " is-seated" : stacked ? " is-stacked" : ""}`}
      style={seat ? { left: seat.left, top: seat.top } : undefined}
      aria-label={`${shown.label}へ戻る`}
      data-press-skip=""
      data-ring-chain="off"
      data-over-text={overWords && seat === null ? "true" : undefined}
      onClick={use}
    >
      <span className="wp-return-win">
        {shown.art ? (
          <img
            src={shown.art}
            alt=""
            width={56}
            height={56}
            decoding="async"
            draggable={false}
            style={{ objectPosition: shown.pos }}
          />
        ) : null}
      </span>
      <i className="wp-return-glass" />
    </button>
  );
  return seat ? createPortal(button, seat.host) : button;
}

export function WordPortalHost() {
  const { go } = useLoadGate();
  const router = useRouter();
  const layerRef = useRef<HTMLDivElement>(null);
  const controllerRef = useRef<WordPortalController | null>(null);
  const shownKey = useRef<string | null>(null);
  const [shown, setShown] = useState<WordPortalHead | null>(null);
  const [layerHost, setLayerHost] = useState<HTMLElement | null>(null);
  const goRef = useRef(go);
  goRef.current = go;
  const pending = useRef<WordPortalReturnRecord | null>(null);
  const restoring = useRef<WordPortalReturnRecord | null>(null);
  const stopAlign = useRef<(() => void) | null>(null);
  /** The source page the running alignment belongs to. */
  const aligning = useRef<string | null>(null);

  useEffect(() => setLayerHost(document.body), []);

  useEffect(() => {
    const layer = layerRef.current;
    if (!layer) return;
    const follow = (term: WordPortalHeadTerm) =>
      void loadWordPortalHead(term).then((head) => {
        warm(head);
        if (shownKey.current === head.key) setShown(head);
      });
    const intent = (el: HTMLAnchorElement) => {
      const term = termOf(el);
      if (!term.key || !term.to) return;
      void router.preloadRoute({ to: term.to }).catch(() => undefined);
      follow(term);
    };
    const controller = createWordPortalController({
      layer,
      onIntent: intent,
      onShow: (el) => {
        const term = el ? termOf(el) : null;
        shownKey.current = term?.key ?? null;
        // Opening measures the head at once, so it renders synchronously;
        // closing (possibly from a router callback) need not.
        if (!term) return setShown(null);
        const head = wordPortalHeadNow(term.key) ?? lightWordPortalHead(term, true);
        flushSync(() => setShown(head));
        // A failed read is not kept: one that failed between the intent and
        // the window (a desk dwell) is read again here, so the pending card
        // gives way to the head or the light one.
        if (head.pending && term.key && term.to) follow(term);
      },
      onGo: async (el, keyboard) => {
        const term = termOf(el);
        // A dossier two roster names share files one of them in a part of
        // it (a partner): for those, wait for the head to know where. It is the
        // destination route's own chunk, which the navigation loads anyway, so
        // the wait is capped only against a stalled network (and inside the
        // commit's own 2.5 s fallback).
        const head =
          wordPortalHeadNow(term.key) ??
          (SHARED_DOSSIERS.has(term.to) ? await headWithin(term, 2000) : undefined);
        pending.current = wordPortalReturnFrom(el, keyboard);
        const shownImage = layer.querySelector<HTMLImageElement>(".wp-head-card img");
        const picture = head?.art ? shownImage?.currentSrc || head.art.src : undefined;
        await goRef.current({
          to: term.to,
          hash: head ? head.hash : wordPortalRouteHash(term.to),
          assets: [...(picture ? [picture] : []), ...wordPortalAssets(term.to)],
          focusDestination: keyboard,
        });
      },
      subscribeResolved: (listener) =>
        router.subscribe("onResolved", (event) => listener(event.toLocation.pathname)),
    });
    controllerRef.current = controller;
    const scan = () => {
      for (const el of document.querySelectorAll<HTMLAnchorElement>("a.wp-term"))
        controller.attach(el);
    };
    for (const el of wordPortalTerms()) controller.attach(el);
    scan();
    const stopTerms = onWordPortalTerms((el, added) =>
      added ? controller.attach(el) : controller.detach(el),
    );
    const stopScan = router.subscribe("onResolved", () => window.requestAnimationFrame(scan));
    setWordPortalHostReady(true);
    return () => {
      setWordPortalHostReady(false);
      stopTerms();
      stopScan();
      controller.destroy();
      controllerRef.current = null;
    };
  }, [layerHost, router]);

  // The way back: arriving at the record makes the return active; leaving the
  // record by any other way drops it; arriving back at the source aligns the
  // sentence.
  useEffect(() => {
    const stopResolved = router.subscribe("onResolved", (event) => {
      const pathname = event.toLocation.pathname;
      const arriving = pending.current;
      if (arriving) {
        pending.current = null;
        if (pathname === arriving.to) {
          arriving.arrivalIndex = wordPortalHistoryIndex();
          setWordPortalReturn(arriving);
        }
      }
      // The way back is over once the router lands anywhere but the record
      // it leaves: on the source it aligns the sentence; overtaken by another
      // navigation (or never taken, a failed load) it is dropped, so a later
      // visit to the source by any other way is not aligned.
      const back = restoring.current;
      if (back && (pathname === back.sourcePath || pathname !== back.to)) {
        restoring.current = null;
        if (pathname === back.sourcePath) {
          stopAlign.current?.();
          aligning.current = back.sourcePath;
          stopAlign.current = alignWordPortalReturn(back, () => {
            stopAlign.current = null;
          });
        }
      }
    });
    const stopHistory = router.history.subscribe(({ location }) => {
      const record = getWordPortalReturn();
      if (record && location.pathname !== record.to) setWordPortalReturn(null);
      // Leaving the source (a keyboard link, back or forward) ends its
      // alignment: it would scroll and focus the next page's same name.
      if (stopAlign.current && location.pathname !== aligning.current) stopAlign.current();
    });
    return () => {
      stopResolved();
      stopHistory();
      stopAlign.current?.();
    };
  }, [router]);

  const takeReturn = (record: WordPortalReturnRecord, keyboard: boolean) => {
    setWordPortalReturn(null);
    restoring.current = keyboard && !record.keyboard ? { ...record, keyboard } : record;
    const index = wordPortalHistoryIndex();
    // Back through the record's own entries (its section jumps included) to
    // the very entry the name was read in; the router restores its place.
    if (
      index !== null &&
      record.sourceIndex !== null &&
      record.arrivalIndex !== null &&
      index >= record.arrivalIndex &&
      index > record.sourceIndex
    ) {
      router.history.go(record.sourceIndex - index);
      return;
    }
    // An entry the router did not number (a native section jump): the same
    // way back as the record's own ← link, then the sentence is aligned.
    const search = Object.fromEntries(new URLSearchParams(record.sourceSearch));
    void goRef.current({
      to: record.sourcePath,
      hash: record.anchor ?? undefined,
      ...(Object.keys(search).length ? { search } : {}),
      assets: [],
    });
  };

  // The shown head arrived (or changed) while the window is open: measure it.
  useLayoutEffect(() => {
    controllerRef.current?.headChanged();
  }, [shown]);

  return (
    <>
      <link rel="stylesheet" href={wordPortalCssUrl} precedence="default" />
      <WordPortalReturn onUse={takeReturn} />
      {layerHost
        ? createPortal(
            <div
              ref={layerRef}
              className="wp-layer"
              data-wp-phase="closed"
              data-ring-chain="off"
              aria-hidden="true"
            >
              <i className="wp-dim" />
              <i className="wp-slot" />
              <i className="wp-thread" />
              <div className="wp-clip">
                <div className="wp-inner">
                  <WordPortalHeadView head={shown} />
                </div>
              </div>
              <div className="wp-rim">
                <i className="wp-rim-shade" />
                <i className="wp-rim-glass" />
                <i className="wp-rim-prism" />
              </div>
              <span className="wp-chip" />
            </div>,
            layerHost,
          )
        : null}
    </>
  );
}
