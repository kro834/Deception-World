// Runs before hydration on a fresh fragment landing or a rebuilt history entry.
// Native jumps and automatic restoration also scroll the document, so count
// only movement just after a real gesture. Nothing here moves the page.
function installInitialHashScroll(environment) {
  const { hash, href } = environment.location;
  const [entry] = environment.performance?.getEntriesByType?.("navigation") ?? [];
  const returning = entry?.type === "reload" || entry?.type === "back_forward";
  const savedKey = returning && environment.history?.state?.__TSR_key;
  if (!savedKey && (entry?.type !== "navigate" || hash.length < 2)) return;

  let y = environment.scrollY;
  // The gestures since the last scroll event, first and latest. A scroll event
  // carries its frame's time, which a second quick key can already be past.
  let first = Infinity;
  let intent = -Infinity;
  let read = false;
  // On a fresh Saga gallery landing, hydration can start after the finger
  // lands but before the compatibility click. Moving the page then can open
  // the neighbouring second poster. Yield only while that real press is held.
  const sagaGalleryArrival = !returning && environment.location.pathname === "/saga-cinema" && hash === "#visuals";
  let galleryPress = null;
  const beginGalleryPress = (e) => {
    if (!e.isTrusted || e.defaultPrevented || e.pointerType !== "touch" || !e.isPrimary || e.button !== 0) return;
    if (e.target?.closest?.("#open-gallery, #visual-feature")) galleryPress = e.pointerId;
  };
  const endGalleryPress = (e) => {
    if (e.isTrusted && e.pointerId === galleryPress) galleryPress = null;
  };
  const input = (e) => {
    if (!e.isTrusted || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.type === "wheel" && !e.deltaY) return;
    if (e.type === "touchmove" && e.touches.length !== 1) return;
    if (
      e.type === "keydown" &&
      // Tab can move the viewport even when leaving an editable field.
      // Count it only if the document actually scrolls, as for PageDown.
      e.key !== "Tab" &&
      (!["ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown", " "].includes(e.key) ||
        e.target?.closest?.("input, textarea, select, [contenteditable]"))
    )
      return;
    if (first === Infinity || e.timeStamp - intent >= 500) first = e.timeStamp;
    intent = e.timeStamp;
  };
  const scroll = (event) => {
    const from = Math.min(first, intent);
    if (
      event.isTrusted &&
      event.timeStamp >= from &&
      event.timeStamp - intent < 500 &&
      Math.abs(environment.scrollY - y) > 1
    ) {
      read = true;
      stopInput();
    }
    y = environment.scrollY;
    first = Infinity;
  };
  const inputs = ["wheel", "touchmove", "keydown"];
  const exits = ["hashchange", "popstate", "pagehide"];
  const stopInput = () => {
    for (const name of inputs) environment.removeEventListener(name, input, true);
    if (sagaGalleryArrival) {
      environment.removeEventListener("pointerdown", beginGalleryPress, true);
      for (const name of ["pointerup", "pointercancel"]) environment.removeEventListener(name, endGalleryPress, true);
    }
    environment.removeEventListener("scroll", scroll);
  };
  const take = () => {
    if (!read) stopInput();
    for (const name of exits) environment.removeEventListener(name, take);
    delete environment.__dwTakeInitialHashScroll;
    if (savedKey && savedKey !== environment.history?.state?.__TSR_key) return "";
    return (read || galleryPress !== null) && environment.location.href === href ? href : "";
  };
  environment.__dwTakeInitialHashScroll = take;
  // React can stop keydown at document capture while a route is pending.
  for (const name of inputs)
    environment.addEventListener(name, input, { capture: true, passive: true });
  if (sagaGalleryArrival) {
    environment.addEventListener("pointerdown", beginGalleryPress, { capture: true, passive: true });
    for (const name of ["pointerup", "pointercancel"])
      environment.addEventListener(name, endGalleryPress, { capture: true, passive: true });
  }
  for (const name of exits) environment.addEventListener(name, take);
  environment.addEventListener("scroll", scroll, { passive: true });
}

// The initial layout effect and the router's first onRendered callback can
// arrive in either order. Stop listening at the first and share its decision.
let readHref;
let readEntryKey;
export function preserveInitialHashScroll(environment = globalThis.window) {
  if (!environment) return false;
  const entryKey = environment.history?.state?.__TSR_key;
  if (readHref === undefined) {
    readHref = environment.__dwTakeInitialHashScroll?.() ?? "";
    readEntryKey = entryKey;
  }
  return !!readHref && readHref === environment.location.href && readEntryKey === entryKey;
}

// WebKit answers a second press on an in-page link, while its #section is still
// the address, with a pop onto the very entry on screen. The router had just
// filed the reader's place under that entry and restored it over the browser's
// own jump: from the second press on, the link did nothing. Such a pop comes
// from no other place, so there is nothing to restore. (Back and Forward always
// reach another entry, even at the same address.)
let popOntoShown = false;
export const poppedOntoShownEntry = () => popOntoShown;
export function watchShownEntryPops(history) {
  let shown = history.location;
  const stop = history.subscribe(({ action, location }) => {
    const key = location.state.__TSR_key;
    // A later Back can return to this exact key and address after a new
    // visit to a rider. Only the original document arrival owns the gesture.
    if (readHref && (key !== readEntryKey || location.href !== shown.href)) readHref = "";
    popOntoShown =
      action.type !== "PUSH" &&
      action.type !== "REPLACE" &&
      location.hash.length > 1 &&
      location.href === shown.href &&
      key !== undefined &&
      key === shown.state.__TSR_key;
    shown = location;
  });
  return () => {
    popOntoShown = false;
    stop();
  };
}

// Only the server needs the listener setup. The client reads the result.
export function initialHashScrollScript() {
  return `(${installInitialHashScroll.toString()})(window);`;
}
