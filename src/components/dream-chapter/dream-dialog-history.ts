import type { RouterHistory } from "@tanstack/react-router";

/*
 * One history entry per open Dream dialog (owner, 2026-12-12: asked
 * 「人物資料や読書室を開いたまま「戻る」をすると、ページごと前のページに戻って
 * しまいます。資料だけ閉じるように変えますか?」, answered 「1はやって」).
 *
 * Opening a full-screen Dream dialog (dossier, classified file, reading room,
 * screening room) pushes a copy of the current entry. Back or the iOS edge
 * swipe pops only that copy: the dialog's own history subscriber closes it and
 * the reader stays where they were on the page; a second Back leaves the page.
 * Closing by ×, Esc or the backdrop steps back over the copy, so no stray entry
 * is left for a later Back to spend doing nothing. Moving from one dossier to
 * another inside the dialog keeps the same single entry.
 */

const ENTRY_KEY = "dreamDialogEntry";
/** While set, the router leaves the page offset to the dialog's own unlock. */
export const DREAM_DIALOG_HISTORY_HOLD = "data-dream-dialog-history";

type DreamHistory = Pick<
  RouterHistory,
  "location" | "push" | "back" | "forward" | "flush" | "subscribe"
>;

let claims = 0;
// Token of the entry these dialogs pushed (or adopted) and still sit on.
let ownToken: string | null = null;
let cancelRelease: (() => void) | undefined;
// Entries left by Back/×: Forward onto one returns to the page beneath it.
const closedTokens = new Set<string>();
// The router key of the page entry each dialog entry was pushed from.
const pushedFrom = new Map<string, unknown>();
let tokenSeed = 0;

const stateOf = (history: DreamHistory) =>
  history.location.state as unknown as Record<string, unknown> | undefined;

function entryToken(history: DreamHistory): string | null {
  const token = stateOf(history)?.[ENTRY_KEY];
  return typeof token === "string" ? token : null;
}

function usable(history: Partial<DreamHistory> | undefined): history is DreamHistory {
  return (
    typeof window !== "undefined" &&
    !!history?.location &&
    typeof history.push === "function" &&
    typeof history.back === "function"
  );
}

// The key of the entry a step is leaving. A traversal lands later (284 ms, seen),
// and until then that entry still reads as an arrival: a Back pressed straight
// after a dossier's link was stepped on once by the page still shown and once
// more as it mounted again, two entries, out of the site (2026-12-17).
let leaving: unknown = null;
function stepOff(history: DreamHistory, way: "back" | "forward") {
  const key = stateOf(history)?.__TSR_key;
  if (key === leaving) return;
  leaving = key;
  const done = () => {
    clearTimeout(timer);
    stop();
    if (leaving === key) leaving = null;
  };
  // A step that never lands must not hold the entry for good.
  const timer = setTimeout(done, DIALOG_REENTRY_TIMEOUT_MS);
  const stop = history.subscribe(() => {
    if (stateOf(history)?.__TSR_key !== key) done();
  });
  history[way]();
}

type RenderedEvent = { toLocation?: { href?: string; state?: unknown } } | undefined;

let holdRelease: (() => void) | null = null;
/**
 * Keep router scroll restoration off until the traversal it answers has
 * rendered: the first render whose entry `arrived` accepts. An unrelated
 * render that lands before the browser's popstate must not end it early.
 */
function holdRouterScroll(
  router: RouterLike,
  arrived: (token: string | null) => boolean,
) {
  holdRelease?.();
  const root = document.documentElement;
  root.setAttribute(DREAM_DIALOG_HISTORY_HOLD, "");
  const subscription: { stop?: () => void } = {};
  const timer = setTimeout(() => holdRelease?.(), 1000);
  const release = () => {
    if (holdRelease !== release) return;
    holdRelease = null;
    clearTimeout(timer);
    subscription.stop?.();
    root.removeAttribute(DREAM_DIALOG_HISTORY_HOLD);
  };
  holdRelease = release;
  subscription.stop = router.subscribe?.("onRendered", (event) => {
    const token = (event?.toLocation?.state as Record<string, unknown> | undefined)?.[ENTRY_KEY];
    if (arrived(typeof token === "string" ? token : null)) release();
  });
}

// A newly selected room disables its launcher while loading and can leave
// focus on body. Record input from the instant Back lands, before either
// React's cleanup or the deferred release has had a chance to run.
function watchBackFocus(history: DreamHistory, token: string, opener?: HTMLElement | null) {
  if (!opener || !pushedFrom.has(token)) return;
  const key = pushedFrom.get(token);
  const actions = ["pointerdown", "touchstart", "wheel", "keydown", "click", "focusin", "pagehide"];
  let cancelled = false;
  let closing: DialogReturn | undefined;
  let heldBeforeBack = false;
  const cancel = () => {
    if (cancelled) return;
    cancelled = true;
    stopHistory();
    for (const name of actions) window.removeEventListener(name, onAction, true);
  };
  const onAction = (event: Event) => {
    // Closing the native dialog can briefly restore its button before blur.
    if (event.type === "focusin" && (event.target === opener || event.target === document.body))
      return;
    cancel();
  };
  const watchInput = () => {
    for (const name of actions) window.addEventListener(name, onAction, { capture: true, passive: true });
  };
  const restoreIfLost = () => {
    if (
      stateOf(history)?.__TSR_key === key &&
      opener.isConnected &&
      document.activeElement === document.body
    )
      opener.focus({ preventScroll: true });
  };
  const stopHistory = history.subscribe(({ action }) => {
    if (closing) {
      // WebKit can blur the already restored quote button immediately before
      // popstate. Repair only that exact return, in the same history callback.
      cancel();
      if (heldBeforeBack && (action.type === "BACK" || action.type === "GO") &&
          closing.matches(history.location)) restoreIfLost();
      return;
    }
    if (entryToken(history) === token) return;
    if (stateOf(history)?.__TSR_key !== key) return cancel();
    watchInput();
  });
  const retainOnClose = (visit: DialogReturn) => {
    if (cancelled) return;
    closing = visit;
    watchInput();
    // Also retire the listeners if Back is blocked or never lands.
    void visit.ready.then(cancel);
  };
  const beforeBack = () => {
    if (!closing || document.activeElement !== opener) return cancel();
    heldBeforeBack = true;
  };
  const restore = () => {
    if (cancelled) return;
    // The dossier itself lets go of the old trigger in the next frame.
    requestAnimationFrame(() => {
      if (cancelled) return;
      cancel();
      restoreIfLost();
    });
  };
  return { cancel, restore, retainOnClose, beforeBack };
}

type RouterLike = {
  history: Partial<DreamHistory>;
  subscribe?: (event: "onRendered", listener: (event: RenderedEvent) => void) => () => void;
};

type DialogReturn = {
  router: RouterLike;
  ready: Promise<boolean>;
  matches: (location: DreamHistory["location"]) => boolean;
  applies: () => boolean;
  finish: (allowReentry: boolean) => void;
};

let dialogReturn: DialogReturn | null = null;
const DIALOG_REENTRY_TIMEOUT_MS = 5000;

/** A reader may request the room again while its previous entry is closing. */
export function readDreamDialogReturn(router: RouterLike) {
  if (dialogReturn?.router !== router) return null;
  if (!dialogReturn.applies()) dialogReturn = null;
  return dialogReturn;
}

// TanStack can re-encode a query when it publishes onRendered. Keep the
// path and fragment byte-for-byte and preserve parameter order and duplicates.
function normalizeRenderedSearch(href: string) {
  const start = href.indexOf("?");
  const hash = href.indexOf("#");
  if (start < 0 || (hash >= 0 && hash < start)) return href;
  const end = hash < 0 ? href.length : hash;
  const query = new URLSearchParams(href.slice(start, end));
  return href.slice(0, start + 1) + query.toString() + href.slice(end);
}

function rememberDialogReturn(
  router: RouterLike,
  history: DreamHistory,
  token: string,
  key: unknown,
) {
  dialogReturn?.finish(false);
  const source = history.location;
  let resolve!: (allowReentry: boolean) => void;
  const ready = new Promise<boolean>((done) => { resolve = done; });
  let finished = false;
  const holdingOldEntry = () =>
    entryToken(history) === token && history.location.href === source.href;
  const visit: DialogReturn = {
    router,
    ready,
    matches: ({ href, state }) =>
      href === source.href &&
      state.__TSR_index === source.state.__TSR_index - 1 &&
      !(ENTRY_KEY in state) &&
      (key === undefined || state.__TSR_key === key),
    // An expired request may be retried once the obsolete copy is gone.
    applies: () => !finished || holdingOldEntry(),
    finish: (allowReentry) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      stopHistory?.();
      stopRender?.();
      if (dialogReturn === visit && (allowReentry || !holdingOldEntry())) dialogReturn = null;
      resolve(allowReentry);
    },
  };
  const timer = setTimeout(() => visit.finish(false), DIALOG_REENTRY_TIMEOUT_MS);
  const stopHistory = history.subscribe?.(() => {
    if (!holdingOldEntry() && !visit.matches(history.location)) visit.finish(false);
  });
  const stopRender = router.subscribe?.("onRendered", (event) => {
    const state = event?.toLocation?.state as DreamHistory["location"]["state"] | undefined;
    if (!state || !visit.matches(history.location) || !visit.matches({ ...history.location, state }))
      return;
    const href = event?.toLocation?.href;
    if (
      href === source.href ||
      (typeof key === "string" && href !== undefined &&
        normalizeRenderedSearch(href) === normalizeRenderedSearch(source.href))
    ) visit.finish(true);
  });
  dialogReturn = visit;
  return visit;
}

/**
 * Claim the dialog entry before the scroll lock freezes the page: the router
 * files the reader's offset for the entry beneath as this push leaves it.
 * The returned release takes "navigation" when a link inside the dialog
 * closed it (that link's destination now sits above the entry). A "revisit"
 * to the same fragment has no new entry and must still step back after paint.
 * "retain-focus" protects the reading room's own immediate focus restoration
 * across that step only if the opener actually received focus.
 * `opener` gets focus back when Back closes the dialog onto the page it was
 * opened from, as × and Escape return it; each dialog leaves focus alone on a
 * traversal, which may have gone somewhere else.
 */
export function claimDreamDialogEntry(router: RouterLike, opener?: HTMLElement | null) {
  const history = router.history;
  if (!usable(history)) return () => {};
  claims += 1;
  if (cancelRelease) dialogReturn?.finish(true);
  cancelRelease?.();
  cancelRelease = undefined;
  const current = entryToken(history);
  if (current && (current === ownToken || claims === 1)) {
    // Another Dream dialog took over the open entry, or a reload left this
    // page on one: reuse it rather than stacking a second.
    ownToken = current;
    closedTokens.delete(current);
  } else {
    const here = history.location;
    const token = `${Date.now().toString(36)}-${(tokenSeed += 1)}`;
    pushedFrom.set(token, stateOf(history)?.__TSR_key);
    holdRouterScroll(router, (arrived) => arrived === token);
    history.push(here.href, {
      ...here.state,
      [ENTRY_KEY]: token,
      __hashScrollIntoViewOptions: false,
    } as typeof here.state);
    // Commit before any later step back can be queued against the old entry.
    history.flush?.();
    ownToken = token;
  }
  const focus = watchBackFocus(history, ownToken, opener);
  let released = false;
  return (reason?: "navigation" | "revisit" | "retain-focus") => {
    if (released) return;
    released = true;
    claims -= 1;
    const token = ownToken;
    if (reason === "navigation") {
      focus?.cancel();
      ownToken = null;
      return;
    }
    cancelRelease?.();
    // A dossier that opens another in its place releases and claims within
    // one commit; only a release nothing takes over again steps back.
    const returning = claims === 0 && token && entryToken(history) === token
      ? rememberDialogReturn(router, history, token, pushedFrom.get(token))
      : null;
    if (reason === "retain-focus" && returning) focus?.retainOnClose(returning);
    else if (reason) focus?.cancel();
    const finishRelease = () => {
      cancelRelease = undefined;
      if (!token || claims > 0 || ownToken !== token) {
        focus?.cancel();
        returning?.finish(false);
        return;
      }
      ownToken = null;
      closedTokens.add(token);
      if (entryToken(history) !== token) {
        // Back already left it.
        if (!returning?.matches(history.location)) returning?.finish(false);
        focus?.restore();
        return;
      }
      focus?.beforeBack();
      holdRouterScroll(
        router,
        (arrived) => arrived !== token && entryToken(history) !== token,
      );
      stepOff(history, "back");
    };
    const deferRelease = () => {
      const timer = setTimeout(finishRelease, 0);
      cancelRelease = () => {
        clearTimeout(timer);
        focus?.cancel();
      };
    };
    // Publish the return above immediately for any new launcher. Only Back
    // waits for the queued fragment scroll, which popstate would cancel.
    if (reason === "revisit") {
      const frame = requestAnimationFrame(deferRelease);
      cancelRelease = () => cancelAnimationFrame(frame);
    } else deferRelease();
  };
}

/**
 * Page-level care for entries no dialog holds any more: a reload with a dialog
 * open, or coming Back past one a link inside the dialog left behind. Arriving
 * on such an entry from above continues to the page beneath it (the same
 * address); arriving from that page goes on to the link's destination, unless
 * Back or × closed the dialog there, so no press seems to do nothing.
 * The direction is read from where the reader came from, not the router's
 * action: a native #fragment entry carries no router index, so the router can
 * report a Back onto this entry as a Forward.
 */
export function watchDreamDialogEntries(router: RouterLike) {
  const history = router.history;
  if (!usable(history) || typeof history.subscribe !== "function") return () => {};
  if (claims === 0 && entryToken(history)) stepOff(history, "back");
  let previousKey = stateOf(history)?.__TSR_key;
  return history.subscribe(({ action }) => {
    const cameFrom = previousKey;
    previousKey = stateOf(history)?.__TSR_key;
    if (claims > 0 || !["BACK", "FORWARD", "GO"].includes(action.type)) return;
    const token = entryToken(history);
    if (!token || token === ownToken) return;
    const fromBeneath = pushedFrom.has(token) && pushedFrom.get(token) === cameFrom;
    stepOff(history, fromBeneath && !closedTokens.has(token) ? "forward" : "back");
  });
}
