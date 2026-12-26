import { preserveInitialHashScroll } from "../../lib/route-initial-hash-scroll.js";

type RiderSelection = {
  id: string;
  poster?: number;
  locked?: boolean;
};

type ReadingPosition = {
  // The dossier control is visible even when its tall card starts offscreen.
  viewportFraction?: number;
  partialAtHeight?: number;
  keyboard?: boolean;
};

type RiderReturn = RiderSelection & ReadingPosition;
type Entry = { href: string; index: number; value: RiderReturn };
declare module "@tanstack/history" {
  interface HistoryState {
    worldRiderReturn?: Entry;
  }
}

const ENTRY_FIELD = "worldRiderReturn";

function currentEntry(): Entry | null {
  const state = window.history.state;
  const entry = state?.[ENTRY_FIELD] as Entry | undefined;
  return entry && entry.index === state.__TSR_index && entry.href === window.location.href
    ? entry
    : null;
}

export function captureRiderReturn(value: RiderReturn) {
  const state = window.history.state;
  if (typeof state?.__TSR_index !== "number") return;
  const entry: Entry = { index: state.__TSR_index, href: window.location.href, value };
  // Preserve TanStack's cached location, index and native history key.
  try {
    window.History.prototype.replaceState.call(
      window.history,
      { ...state, [ENTRY_FIELD]: entry },
      "",
    );
  } catch {
    // A browser that denies history writes still opens the dossier normally.
  }
}

// The router writes this state on the new entry only when this specific
// navigation commits. A cancelled transition cannot prime a later visit.
export function riderNavigationState(
  to: string,
  hash?: string,
  keyboard = false,
  fromRiderControl = false,
) {
  const index = window.history.state?.__TSR_index;
  if (typeof index !== "number") return undefined;
  const path = window.location.pathname;
  const current = currentEntry()?.value;
  let value: RiderReturn | undefined;
  if (fromRiderControl && path === "/world" && current && to === `/riders/${current.id}`)
    value = current;
  const rider = /^\/riders\/([^/]+)$/.exec(path);
  if (rider && to === "/world" && hash === "riders-return") {
    value = current ? { ...current, keyboard: keyboard || current.keyboard } : { id: rider[1] };
  }
  if (!value) return undefined;
  const url = new URL(to, window.location.href);
  url.hash = hash ?? "";
  return { [ENTRY_FIELD]: { index: index + 1, href: url.href, value } };
}

export function readRiderReturn() {
  if (typeof window === "undefined" || window.location.pathname !== "/world") return null;
  if (!["", "#riders", "#riders-return"].includes(window.location.hash)) return null;
  return currentEntry()?.value ?? null;
}

// The World entry can outlive its trip to a rider. After the reader goes
// elsewhere, the router's newer offset wins, but the chosen artwork stays.
export function retireUnrelatedRiderReturn(previousPathname: string, fileEntry?: Entry) {
  const value = readRiderReturn();
  if (value?.viewportFraction == null) return;
  // The cast directory and episode pickups can open the very same file.
  // Only a visit made through the button carries its return position.
  if (previousPathname === `/riders/${value.id}` && fileEntry?.value?.id === value.id) return;
  retireRiderPosition(value);
}

function retireRiderPosition(value: RiderReturn) {
  const selection = { ...value };
  delete selection.viewportFraction;
  delete selection.partialAtHeight;
  delete selection.keyboard;
  captureRiderReturn(selection);
  return selection;
}

export function restoreRiderControl(
  value: RiderReturn,
  control: HTMLButtonElement,
  getSelection: () => RiderSelection,
) {
  // The dossier opener is a more precise landmark than the page offset,
  // but it too must yield when the reader has already moved before hydration.
  if (value.viewportFraction != null && preserveInitialHashScroll()) {
    value = retireRiderPosition(value);
  }
  const key = window.history.state?.__TSR_key;
  const copy = control.closest(".rider-copy-block");
  const stop = restoreReadingControl(value, control, key, () => {
    // The entrance is a temporary 14px translation. On a busy renderer it
    // can finish after the last alignment, leaving the button too high.
    if (!copy) return 0;
    const style = window.getComputedStyle(copy);
    return style.animationName === "riderCopyIn" && style.transform !== "none"
      ? new window.DOMMatrixReadOnly(style.transform).m42
      : 0;
  });
  if (!key) return stop;
  // Leaving the document bypasses the route subscription. At departure
  // remember where the reader left this opener, even after alignment ended.
  const onPageHide = () => {
    if (!control.isConnected || window.history.state?.__TSR_key !== key) return;
    const current = readRiderReturn();
    if (current?.id !== value.id) return;
    const selection = getSelection();
    if (current.viewportFraction == null || selection.id !== current.id) {
      captureRiderReturn(selection);
      return;
    }
    const viewport = window.visualViewport;
    const height = viewport?.height ?? window.innerHeight;
    const top = viewport?.offsetTop ?? 0;
    const rect = control.getBoundingClientRect();
    if (!(height > 0 && rect.height > 0)) return;
    const fraction = (rect.top - top) / height;
    if (!Number.isFinite(fraction)) return;
    if (rect.bottom <= top || rect.top >= top + height) {
      captureRiderReturn(selection);
      return;
    }
    const departure: RiderReturn = {
      ...selection,
      viewportFraction: fraction,
      keyboard: document.activeElement === control,
    };
    if (rect.top < top || rect.bottom > top + height) departure.partialAtHeight = height;
    captureRiderReturn(departure);
  };
  window.addEventListener("pagehide", onPageHide, { once: true });
  return () => {
    window.removeEventListener("pagehide", onPageHide);
    stop();
  };
}

export function restoreReadingControl(
  value: ReadingPosition,
  control: HTMLElement,
  entryKey: string | undefined = window.history.state?.__TSR_key,
  entranceOffset?: () => number,
) {
  const fraction = value.viewportFraction;
  if (fraction == null) return () => {};
  const href = window.location.href;
  const timers: number[] = [];
  const viewport = window.visualViewport;
  const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
  let stopped = false;
  let frame = 0;
  let focused = false;
  const inputs = [
    "pointerdown",
    "touchstart",
    "wheel",
    "keydown",
    "hashchange",
    "pagehide",
  ] as const;
  // The hashchange for Back itself can arrive after the directory has mounted
  // and before its first alignment. Only a different entry ends the return.
  const sameEntry = () =>
    location.href === href && (!entryKey || window.history.state?.__TSR_key === entryKey);
  const stop = (event?: Event) => {
    if (stopped || (event?.type === "hashchange" && sameEntry())) return;
    stopped = true;
    cancelAnimationFrame(frame);
    for (const timer of timers) window.clearTimeout(timer);
    observer?.disconnect();
    window.removeEventListener("scroll", schedule);
    window.removeEventListener("resize", schedule);
    viewport?.removeEventListener("resize", schedule);
    for (const type of inputs) window.removeEventListener(type, stop, { capture: true });
  };
  const align = () => {
    frame = 0;
    if (!control.isConnected || !sameEntry()) return stop();
    const height = viewport?.height ?? window.innerHeight;
    const rect = control.getBoundingClientRect();
    const savedTop = height * fraction;
    // Keep a partially visible button at the edge until a rotation changes
    // the available height. Then bring the whole control back into view.
    const target =
      value.partialAtHeight === height
        ? savedTop
        : Math.max(0, Math.min(height - rect.height, savedTop));
    const delta = rect.top - (entranceOffset?.() ?? 0) - (viewport?.offsetTop ?? 0) - target;
    if (Math.abs(delta) > 1) window.scrollBy({ top: delta, behavior: "instant" });
    if (value.keyboard && !focused && !document.documentElement.hasAttribute("data-loading")) {
      control.focus({ preventScroll: true });
      focused = document.activeElement === control;
    }
  };
  function schedule() {
    if (!stopped && !frame) frame = requestAnimationFrame(align);
  }
  // The router can restore a saved offset after our first paint. Watch its
  // scroll and any reflow, without measuring another 100 idle frames.
  for (const type of inputs) window.addEventListener(type, stop, { capture: true, passive: true });
  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", schedule);
  viewport?.addEventListener("resize", schedule);
  observer?.observe(control.closest("main") ?? control);
  for (const delay of [120, 300, 600, 1000, 1500]) {
    timers.push(window.setTimeout(schedule, delay));
  }
  timers.push(window.setTimeout(stop, 1800));
  schedule();
  return stop;
}
