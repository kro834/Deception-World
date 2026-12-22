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
  focusWordPortalArrival,
  getWordPortalReturn,
  setWordPortalReturn,
  subscribeWordPortalReturn,
  WORD_PORTAL_ARCHIVE_FRAME,
  WORD_PORTAL_FRAME_AVOID_REQUEST,
  wordPortalArchiveLift,
  wordPortalFrameReport,
  wordPortalHistoryIndex,
  wordPortalOverWords,
  wordPortalReturnFrom,
  wordPortalSeat,
  type WordPortalReturnRecord,
  type WordPortalSeat,
} from "@/lib/word-portal-return";
import {
  WORD_PORTAL_TERM_BY_KEY,
  WORD_PORTAL_TERMS,
  wordPortalRouteHash,
} from "@/lib/word-portal-terms";
import wordPortalCssUrl from "@/styles-word-portal.css?url";
import { wordPortalAssets } from "./word-portal-from";
import {
  lightWordPortalHead,
  loadWordPortalHead,
  wordPortalHeadNow,
  type WordPortalHead,
  type WordPortalHeadTerm,
} from "./word-portal-heads";

/** The marked name's term, from the table by its key (never from its href). */
const termOf = (el: HTMLAnchorElement): WordPortalHeadTerm | null =>
  WORD_PORTAL_TERM_BY_KEY.get(el.dataset.wpTerm ?? "") ?? null;

/** A record's text as its sentences (each held back until the window holds it whole). */
function sentences(text: string): string[] {
  return text.match(/[^。！？]+(?:[。！？]+[」』）]*)?|[。！？」』）]+/g) ?? [text];
}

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
async function headWithin(term: WordPortalHeadTerm, ms: number, signal: AbortSignal) {
  let timer = 0;
  const interrupted = new Promise<undefined>((resolve) => {
    timer = window.setTimeout(resolve, ms);
    signal.addEventListener("abort", () => resolve(undefined), { once: true });
  });
  try {
    return await Promise.race([loadWordPortalHead(term), interrupted]);
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * A plate's type size from its name's advance (record-art's plate run: a
 * full-width letter 1 em, a Latin letter about 0.62) in the plate's 148 px
 * line, letter-spaced 0.04 em: one line up to five ems; beyond, two balanced
 * lines, sized for the longer (a phrase cut can leave one letter more there).
 */
function plateSize(name: string) {
  let em = 0;
  for (const letter of name) em += letter.charCodeAt(0) < 0x250 ? 0.62 : 1;
  const line = em <= 5 ? em : Math.ceil(em / 2) + 1;
  const size = Math.min(em <= 5 ? 30 : 22, 148 / (line * 1.04));
  return `${Math.floor(size * 2) / 2}px`;
}

/** The record's opening: its numeral, picture, name, title and lines. */
function WordPortalHeadView({ head }: { head: WordPortalHead | null }) {
  if (!head) return null;
  const style = {
    ...(head.tone ? { "--wp-tone": head.tone } : {}),
    ...(head.plate ? { "--wp-plate-size": plateSize(head.name) } : {}),
  } as CSSProperties;
  return (
    <div
      className={`wp-head${head.pending ? " is-pending" : ""}${head.plate ? " is-plate" : ""}${head.form ? " is-form" : ""}`}
      style={style}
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
        {head.plate ? <b className="wp-head-plate">{head.name}</b> : null}
      </span>
      {head.plate || head.form ? <i className="wp-head-focus" data-wp-focus="" /> : null}
      {head.form ? <p className="wp-head-form">{head.name}</p> : null}
      {head.plate || head.form ? null : (
        <p className="wp-head-name" data-wp-block="">
          {head.name}
        </p>
      )}
      {head.text ? (
        <p className="wp-head-text">
          {/* On a phone the text is set in the round of the window. */}
          <i className="wp-head-round is-left" />
          <i className="wp-head-round is-right" />
          {sentences(head.text).map((sentence, index) => (
            <span key={index} data-wp-block="">
              {sentence}
            </span>
          ))}
        </p>
      ) : null}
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

/** The archive frame's bottom dock (.mobile-dock) slides in when a jump or a
 * scroll takes the frame's hero out of view: a 320 ms transform transition in
 * both archives' own styles, started by an IntersectionObserver. The frame
 * reports a jump about 90 ms after it settles, so a request this long after
 * that report reads the dock at rest. */
const FRAME_DOCK_SETTLED_MS = 320 + 80;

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
  // A jump within the page (/world → /world#…) keeps the ring on its arrival
  // entry only: the whole page is the record there.
  const shown =
    record &&
    pathname === record.to &&
    (record.to !== record.sourcePath || record.arrivalIndex !== null)
      ? record
      : null;
  const [stacked, setStacked] = useState(false);
  /** In the corner, resting over the record's body text. */
  const [overWords, setOverWords] = useState(false);
  /** undefined until measured (nothing is drawn before), null for the corner. */
  const [seat, setSeat] = useState<WordPortalSeat | null | undefined>(undefined);
  /** In the form archive's corner: how far it rises off the frame's controls. */
  const [lift, setLift] = useState(0);
  const lifted = useRef(0);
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
  // In the form archive's corner the ring rests over the frame, which reports
  // where its titles and controls are (the message the zeus button reads).
  // It keeps off them and off the page's controls: on each report (asked for
  // once here, and again on a resize), never per frame, never under a press.
  useEffect(() => {
    const el = shown && seat === null ? ring.current : null;
    const page = el?.ownerDocument.querySelector<HTMLElement>("main.form-archive-page");
    if (!el || !page) {
      lifted.current = 0;
      setLift(0);
      return;
    }
    const frameNow = () => document.querySelector<HTMLIFrameElement>(WORD_PORTAL_ARCHIVE_FRAME);
    // The next report answers the ring's own request (it asks no further).
    let asked = false;
    // One pending request after a report whose words or controls changed.
    let settle = 0;
    let lastBoxes = "";
    const ask = () => {
      asked = true;
      frameNow()?.contentWindow?.postMessage({ type: WORD_PORTAL_FRAME_AVOID_REQUEST }, "*");
    };
    const onReport = (event: MessageEvent) => {
      const frame = frameNow();
      if (!frame || !event.source || event.source !== frame.contentWindow) return;
      const reported = wordPortalFrameReport(event.data);
      if (!reported) return;
      const answer = asked;
      asked = false;
      window.clearTimeout(settle);
      settle = 0;
      if (el.matches(":active")) return;
      // It holds its place while that stays clear; it moves only when a
      // report puts a box under it.
      const next = Math.round(wordPortalArchiveLift(el, frame, reported, lifted.current));
      if (Math.abs(next - lifted.current) >= 2) {
        lifted.current = next;
        setLift(next);
      }
      // The frame's words moved under it (or the frame arrived): read again.
      setOverWords(wordPortalOverWords(el));
      const boxes = JSON.stringify(reported);
      // A ring that holds still must still learn where the dock comes to rest.
      const changed = boxes !== lastBoxes;
      lastBoxes = boxes;
      // The frame reports once a jump has settled, but its bottom dock is
      // still sliding in then (the archive's own entrance, after the jump
      // takes the hero out of view): ask again once that is over.
      if (changed && !answer)
        settle = window.setTimeout(() => {
          settle = 0;
          ask();
        }, FRAME_DOCK_SETTLED_MS);
    };
    window.addEventListener("message", onReport);
    window.addEventListener("resize", ask, { passive: true });
    ask();
    return () => {
      window.clearTimeout(settle);
      window.removeEventListener("message", onReport);
      window.removeEventListener("resize", ask);
    };
  }, [shown, seat]);
  // In the corner the ring can rest over the record's words: it dims there, as
  // the zeus button does (owner 2026-11-26). Read at rest only: when it takes
  // the corner (or steps above a dock) and again once the record has settled
  // under it, when a scroll ends, on a resize, when a fold opens or closes
  // under it, and when the reader opens another part or tab (the words arrive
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
    // A tab inside the record (a rail of /world's registers) puts its panel's
    // words under the ring, or takes them away, without a scroll.
    const main = document.querySelector<HTMLElement>("main");
    const tabbed = new MutationObserver(folded);
    if (main)
      tabbed.observe(main, { subtree: true, attributes: true, attributeFilter: ["aria-selected"] });
    window.addEventListener("scroll", scrolled, { passive: true });
    window.addEventListener("resize", scrolled, { passive: true });
    if ("onscrollend" in window) window.addEventListener("scrollend", ended, { passive: true });
    document.addEventListener("toggle", folded, true);
    return () => {
      window.clearTimeout(timer);
      switched.disconnect();
      tabbed.disconnect();
      window.removeEventListener("scroll", scrolled);
      window.removeEventListener("resize", scrolled);
      window.removeEventListener("scrollend", ended);
      document.removeEventListener("toggle", folded, true);
    };
  }, [shown, seat, stacked, lift]);
  if (!shown || seat === undefined) return null;
  const use = (event: MouseEvent<HTMLButtonElement>) => onUse(shown, event.detail === 0);
  const button = (
    <button
      ref={ring}
      type="button"
      className={`wp-return${seat ? (seat.host ? " is-seated" : " is-pinned") : stacked ? " is-stacked" : ""}`}
      style={
        seat
          ? {
              left: seat.left,
              top: seat.top,
              ...(seat.size ? { width: seat.size, height: seat.size } : {}),
            }
          : lift
            ? { translate: `0 ${-lift}px` }
            : undefined
      }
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
  return seat?.host ? createPortal(button, seat.host) : button;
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
  /** A keyboard go's entry, focused on arrival. */
  const arrivalFocus = useRef<string | null>(null);
  const stopFocus = useRef<(() => void) | null>(null);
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
      if (!term) return;
      void router
        .preloadRoute({ to: term.to, ...(term.search ? { search: term.search } : {}) })
        .catch(() => undefined);
      follow(term);
    };
    let lookup: AbortController | undefined;
    const controller = createWordPortalController({
      layer,
      onIntent: intent,
      onShow: (el) => {
        const term = el ? termOf(el) : null;
        shownKey.current = term?.key ?? null;
        // Opening measures the head at once, so it renders synchronously;
        // closing (possibly from a router callback) need not.
        if (!term) return setShown(null);
        const head = wordPortalHeadNow(term) ?? lightWordPortalHead(term, true);
        flushSync(() => setShown(head));
        // A failed read is not kept: one that failed between the intent and
        // the window (a desk dwell) is read again here, so the pending card
        // gives way to the head or the light one.
        if (head.pending && term.key && term.to) follow(term);
      },
      onGo: async (el, keyboard) => {
        const term = termOf(el);
        if (!term) return;
        // A dossier two roster names share files one of them in a part of
        // it (a partner): for those, wait for the head to know where. It is the
        // destination route's own chunk, which the navigation loads anyway, so
        // the wait is capped only against a stalled network (and inside the
        // commit's own 2.5 s fallback).
        let head = wordPortalHeadNow(term);
        if (!head && term.kind === "person" && SHARED_DOSSIERS.has(term.to)) {
          // Only the shared dossier can wait here. A later action owns the
          // page even if Back and Forward have returned to this exact URL.
          const origin = router.history.location;
          const href = window.location.href;
          const request = new AbortController();
          lookup = request;
          const cancel = () => request.abort();
          const stop = router.history.subscribe(cancel);
          const options = { capture: true, passive: true, signal: request.signal };
          const anotherPress = (event: globalThis.MouseEvent) => {
            if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
              return;
            // A hold can be followed by a synthetic click on release.
            if (event.type === "click" && event.detail !== 0) return;
            if (event.target instanceof Element && el.contains(event.target)) return;
            cancel();
          };
          window.addEventListener("pointerdown", anotherPress, options);
          window.addEventListener("click", anotherPress, options);
          window.addEventListener("pagehide", cancel, options);
          window.addEventListener("keydown", (event) => {
            if (event.isComposing || event.keyCode === 229 || event.defaultPrevented) return;
            if (event.key === "Tab" || event.key === "Escape") cancel();
          }, options);
          try {
            head = await headWithin(term, 2000, request.signal);
            if (
              request.signal.aborted || router.history.location !== origin ||
              window.location.href !== href || !el.isConnected || termOf(el) !== term
            ) {
              // commit's rejection path closes the old window and its timer.
              throw new DOMException("Portal navigation superseded", "AbortError");
            }
          } finally {
            stop();
            cancel();
            lookup = undefined;
          }
        }
        pending.current = wordPortalReturnFrom(el, keyboard, term.to);
        // A keyboard go to a place's, a term's or a form's own entry lands
        // focus on it (a person's dossier focuses its own heading).
        arrivalFocus.current = keyboard && term.hash ? term.hash : null;
        const shownImage = layer.querySelector<HTMLImageElement>(".wp-head-card img");
        const picture = head?.art ? shownImage?.currentSrc || head.art.src : undefined;
        await goRef.current({
          to: term.to,
          // A place's, a term's or a form's own anchor; a person's part of the
          // dossier from the head (a partner's part, a 六詠 file's person part),
          // or from the address while the head is still on its way.
          hash: term.hash ?? (head ? head.hash : wordPortalRouteHash(term.to)),
          ...(term.search ? { search: term.search } : {}),
          assets: [...(picture ? [picture] : []), ...wordPortalAssets(term)],
          focusDestination: keyboard,
        });
      },
      subscribeResolved: (listener) =>
        router.subscribe("onResolved", (event) => listener(event.toLocation.pathname)),
      pathOf: (el) => termOf(el)?.to ?? null,
    });
    controllerRef.current = controller;
    for (const el of wordPortalTerms()) controller.attach(el);
    const stopTerms = onWordPortalTerms((el, added) =>
      added ? controller.attach(el) : controller.detach(el),
    );
    setWordPortalHostReady(true);
    return () => {
      lookup?.abort();
      setWordPortalHostReady(false);
      stopTerms();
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
        const entry = arrivalFocus.current;
        arrivalFocus.current = null;
        if (pathname === arriving.to) {
          arriving.arrivalIndex = wordPortalHistoryIndex();
          arriving.arrivalLength = window.history.length;
          setWordPortalReturn(arriving);
          if (entry) {
            stopFocus.current?.();
            stopFocus.current = focusWordPortalArrival(entry);
          }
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
      // Leaving the source (a keyboard link, back or forward) ends its
      // alignment: it would scroll and focus the next page's same name.
      if (stopAlign.current && location.pathname !== aligning.current) stopAlign.current();
      const record = getWordPortalReturn();
      if (!record) return;
      if (location.pathname !== record.to) return setWordPortalReturn(null);
      // On the same page the record is the whole page: the ring lives on the
      // arrival entry only, so a Back to the source, a later push or a
      // Forward elsewhere drops it (and an unnumbered arrival, any change).
      if (
        record.to === record.sourcePath &&
        (record.arrivalIndex === null || wordPortalHistoryIndex() !== record.arrivalIndex)
      )
        setWordPortalReturn(null);
    });
    return () => {
      stopResolved();
      stopHistory();
      stopAlign.current?.();
      stopFocus.current?.();
    };
  }, [router]);

  const takeReturn = (record: WordPortalReturnRecord, keyboard: boolean) => {
    setWordPortalReturn(null);
    restoring.current = keyboard && !record.keyboard ? { ...record, keyboard } : record;
    const index = wordPortalHistoryIndex();
    // A link inside a frame (the archive's own anchors) adds an entry to the
    // tab's history that the router does not number, and a step back would be
    // spent on it. The step is taken only while the history holds exactly the
    // entries the router numbered since the arrival.
    const counted =
      record.arrivalLength === null ||
      (index !== null &&
        record.arrivalIndex !== null &&
        window.history.length - record.arrivalLength === index - record.arrivalIndex);
    // Back through the record's own entries (its section jumps included) to
    // the very entry the name was read in; the router restores its place.
    if (
      counted &&
      index !== null &&
      record.sourceIndex !== null &&
      record.arrivalIndex !== null &&
      index >= record.arrivalIndex &&
      index > record.sourceIndex
    ) {
      router.history.go(record.sourceIndex - index);
      return;
    }
    // An entry the router did not number (a native section jump, a frame's
    // link): the same way back as the record's own ← link, then the sentence
    // is aligned.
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
      <link rel="stylesheet" href={wordPortalCssUrl} precedence="component" />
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
