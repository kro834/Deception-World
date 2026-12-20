import {
  advanceCompactMenuSpring,
  getCompactMenuPose,
  paintCompactMenuShell,
  captureCompactMenuStyles,
  restoreCompactMenuStyles,
} from "./compact-menu-motion.js";
export { advanceCompactMenuSpring as advanceIpadMenuSpring } from "./compact-menu-motion.js";

export const IPAD_MENU_STORAGE_KEY = "dw-ipad-compact-menu-v1";
const CHANGE_EVENT = "dw-ipad-menu-change";
export const IPAD_MENU_MOTION_SETTLE_MS = 900;
const HEADER_SELECTORS = {
  gallery: ".gallery-topbar",
  world: ".topbar",
  dream: ".dream-site-header",
};

/** The compact trigger replaces the chrome only once its complete measured
 * height has scrolled out, including Dream's separate navigation row.
 * @param {boolean} previous @param {number} scrollY @param {number} exitDistance
 * @param {boolean} locked
 */
export function getIpadMenuScrolled(previous, scrollY, exitDistance, locked = false) {
  if (locked || !Number.isFinite(scrollY)) return previous;
  return Number.isFinite(exitDistance) && exitDistance > 0 && scrollY >= exitDistance;
}

/** A header-to-floating vector in CSS pixels, read only at a real scroll
 * boundary. Invalid/detached geometry must not launch a viewport-sized streak.
 * @param {{left:number,top:number,width:number,height:number}|null} headerRect
 * @param {{left:number,top:number,width:number,height:number}|null} floatingRect
 * @param {{width:number,height:number}} viewport
 */
export function getIpadMenuMotionGeometry(headerRect, floatingRect, viewport) {
  if (!headerRect || !floatingRect || !viewport) return null;
  const rects = [headerRect, floatingRect];
  if (
    rects.some(
      (rect) =>
        ![rect.left, rect.top, rect.width, rect.height].every(Number.isFinite) ||
        rect.width <= 0 ||
        rect.height <= 0,
    )
  )
    return null;
  if (
    ![viewport.width, viewport.height].every(Number.isFinite) ||
    viewport.width <= 0 ||
    viewport.height <= 0
  )
    return null;
  const x = headerRect.left + headerRect.width / 2 - floatingRect.left - floatingRect.width / 2;
  const y = headerRect.top + headerRect.height / 2 - floatingRect.top - floatingRect.height / 2;
  const round = (value) => Math.round(value * 100) / 100;
  return {
    x: round(Math.max(-viewport.width, Math.min(viewport.width, x))),
    y: round(Math.max(-viewport.height - 120, Math.min(viewport.height + 120, y))),
  };
}

/** @param {{ getItem: (key: string) => string | null }} storage @param {boolean} fallback */
export function readIpadMenuPreference(storage, fallback = true) {
  try {
    // Older installations had no saved setting until the visitor touched it.
    // Explicit OFF remains personal; absent or damaged settings use iPad's ON default.
    return storage.getItem(IPAD_MENU_STORAGE_KEY) !== "0";
  } catch {
    return fallback;
  }
}

/** A primitive snapshot keeps hydration stable and useSyncExternalStore cheap. */
export function getIpadMenuSnapshot() {
  if (typeof document === "undefined") return "unavailable";
  const root = document.documentElement;
  if (root.getAttribute("data-ipad-viewport") !== "contained") return "unavailable";
  return root.getAttribute("data-ipad-menu") === "compact" ? "on" : "off";
}

export const getIpadMenuServerSnapshot = () => "unavailable";

/** @param {() => void} notify */
export function subscribeIpadMenuMode(notify) {
  window.addEventListener(CHANGE_EVENT, notify);
  return () => window.removeEventListener(CHANGE_EVENT, notify);
}

export function refreshIpadMenuMode() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(CHANGE_EVENT));
}

/** Persist only a personal display setting; never modify shared gallery data.
 * @param {boolean} enabled
 */
export function setIpadMenuMode(enabled) {
  if (getIpadMenuSnapshot() === "unavailable") return;
  const root = document.documentElement;
  root.setAttribute("data-ipad-menu-preference", enabled ? "on" : "off");
  if (enabled) root.setAttribute("data-ipad-menu", "compact");
  else {
    root.removeAttribute("data-ipad-menu");
    root.removeAttribute("data-ipad-menu-scrolled");
    root.removeAttribute("data-ipad-menu-motion");
  }
  try {
    window.localStorage.setItem(IPAD_MENU_STORAGE_KEY, enabled ? "1" : "0");
    root.removeAttribute("data-ipad-menu-unsaved");
  } catch {
    // The DOM remains the in-memory preference when storage is unavailable.
    root.setAttribute("data-ipad-menu-unsaved", "true");
  }
  refreshIpadMenuMode();
}

/**
 * Observe the native document scroller; never replace it or change its lock.
 * Header dimensions are read only after route/size changes, not on scrolling.
 * Style observation checks only lock properties, ignoring our own CSS variables.
 * @param {Window & typeof globalThis} [win]
 * @param {Document} [doc]
 */
export function watchIpadMenuMode(win = window, doc = document) {
  const root = doc.documentElement;
  let frame = 0;
  let disposed = false;
  let measureDirty = true;
  let scrolled = root.getAttribute("data-ipad-menu-scrolled") === "true";
  let headerHeight = 0;
  let exitDistance = 0;
  let header = null;
  let nav = null;
  let scrollRequested = false;
  let reconcileRequested = true;
  let motionTimer = 0;
  let motionGeneration = 0;
  let motionFrame = 0;
  let flight = null;
  let headerScroll = 0;
  const reducedMotion =
    typeof win.matchMedia === "function"
      ? win.matchMedia("(prefers-reduced-motion: reduce)")
      : null;
  const forcedColors =
    typeof win.matchMedia === "function" ? win.matchMedia("(forced-colors: active)") : null;
  let lastOverflow = root.style.overflow;
  let lastBodyPosition = doc.body.style.position;
  const isIpad = () => root.getAttribute("data-ipad-viewport") === "contained";
  const isEnabled = () => root.getAttribute("data-ipad-menu") === "compact";
  const signal = () => win.dispatchEvent(new Event(CHANGE_EVENT));
  const applyPreference = (enabled) => {
    root.setAttribute("data-ipad-menu-preference", enabled ? "on" : "off");
    if (enabled && isIpad()) root.setAttribute("data-ipad-menu", "compact");
    else root.removeAttribute("data-ipad-menu");
  };
  const loadPreference = () => {
    let enabled = root.getAttribute("data-ipad-menu-preference") !== "off";
    try {
      const storage = win.localStorage;
      if (root.getAttribute("data-ipad-menu-unsaved") === "true") {
        // A missed save in another tab may have confirmed this choice.
        // A missing or damaged value defaults to ON but cannot confirm it.
        if (storage.getItem(IPAD_MENU_STORAGE_KEY) === (enabled ? "1" : "0"))
          root.removeAttribute("data-ipad-menu-unsaved");
      } else enabled = readIpadMenuPreference(storage, enabled);
    } catch {
      // Keep the in-memory choice if storage is unavailable.
    }
    applyPreference(enabled);
  };
  const setPixels = (name, value) => {
    const next = `${value}px`;
    if (root.style.getPropertyValue(name) !== next) root.style.setProperty(name, next);
  };
  const clearMotion = () => {
    motionGeneration++;
    if (motionFrame) win.cancelAnimationFrame(motionFrame);
    motionFrame = 0;
    if (flight) {
      restoreCompactMenuStyles(flight.element, flight.originalStyles);
    }
    flight = null;
    if (motionTimer) win.clearTimeout(motionTimer);
    motionTimer = 0;
    root.removeAttribute("data-ipad-menu-motion");
    root.style.removeProperty("--ipad-menu-origin-x");
    root.style.removeProperty("--ipad-menu-origin-y");
  };
  const paintFlight = () => {
    if (!flight) return;
    paintCompactMenuShell(flight.element, flight.state, flight.host);
  };
  const tickFlight = (timestamp) => {
    motionFrame = 0;
    if (!flight || disposed) return;
    // Timestamp-less test hosts still take a normal frame. Visibility and
    // layout changes cancel the flight, so there is no hidden-tab catch-up.
    const now = Number.isFinite(timestamp) ? timestamp : flight.lastTime + 1000 / 60;
    const dt = flight.lastTime ? now - flight.lastTime : 1000 / 60;
    flight.lastTime = now;
    flight.steps++;
    flight.state = advanceCompactMenuSpring(flight.state, flight.target, dt);
    paintFlight();
    motionFrame = win.requestAnimationFrame(tickFlight);
  };
  const startMotion = (direction, geometry, trigger, originRect, targetRect) => {
    // Keep the in-flight world coordinates and momentum before clearing the
    // old completion. The real 60px hit target never travels with this layer.
    const previousFlight = flight;
    clearMotion();
    if (
      !geometry ||
      reducedMotion?.matches ||
      forcedColors?.matches ||
      root.getAttribute("data-world-effects") === "economy" ||
      doc.hidden ||
      typeof win.setTimeout !== "function"
    )
      return;
    setPixels("--ipad-menu-origin-x", geometry.x);
    setPixels("--ipad-menu-origin-y", geometry.y);
    const element = trigger?.querySelector?.(".side-panel-trigger-convergence");
    if (element && originRect && targetRect) {
      root.setAttribute("data-ipad-menu-motion", direction);
      flight = {
        element,
        direction,
        // The child is positioned in its button's padding box, not the
        // viewport: Safari/route skins can establish a fixed containing block.
        host: {
          x: targetRect.left + (trigger.clientLeft || 0),
          y: targetRect.top + (trigger.clientTop || 0),
        },
        originalStyles:
          previousFlight?.element === element
            ? previousFlight.originalStyles
            : captureCompactMenuStyles(element),
        state:
          previousFlight?.element === element
            ? previousFlight.state
            : { pose: getCompactMenuPose(originRect, direction === "expand"), velocity: {} },
        target: getCompactMenuPose(targetRect, direction === "converge"),
        lastTime: previousFlight?.lastTime || 0,
        steps: 0,
      };
      paintFlight();
      motionFrame = win.requestAnimationFrame(tickFlight);
    }
    const generation = motionGeneration;
    const started = win.performance?.now();
    const finish = () => {
      if (!disposed && generation === motionGeneration) clearMotion();
    };
    motionTimer = win.setTimeout(() => {
      if (disposed || generation !== motionGeneration) return;
      // A stalled paint can consume the whole spring lifetime before its
      // first visible step. Allow one bounded recovery, still cancellable
      // on reversal, resize, a hidden tab or a change of motion preference.
      if (flight && flight.steps < 2 && !doc.hidden &&
          started != null && win.performance.now() - started >= IPAD_MENU_MOTION_SETTLE_MS - 1) {
        motionTimer = win.setTimeout(finish, IPAD_MENU_MOTION_SETTLE_MS);
        return;
      }
      finish();
    }, IPAD_MENU_MOTION_SETTLE_MS);
  };
  const clearGeometry = () => {
    root.style.removeProperty("--ipad-header-scroll");
    root.style.removeProperty("--ipad-header-height");
    root.style.removeProperty("--ipad-header-exit-distance");
  };
  const measure = () => {
    const route = root.getAttribute("data-viewport-chrome");
    const selector = HEADER_SELECTORS[route];
    const nextHeader = selector ? doc.querySelector(selector) : null;
    const nextNav = route === "dream" ? doc.querySelector(".dream-chapter-nav") : null;
    if (nextHeader !== header || nextNav !== nav) {
      resizeObserver?.disconnect();
      header = nextHeader;
      nav = nextNav;
      if (header) resizeObserver?.observe(header);
      if (nav) resizeObserver?.observe(nav);
    }
    headerHeight = Math.max(0, header?.offsetHeight || 0);
    exitDistance = headerHeight ? headerHeight + Math.max(0, nav?.offsetHeight || 0) : 0;
    setPixels("--ipad-header-height", headerHeight);
    setPixels("--ipad-header-exit-distance", exitDistance);
    measureDirty = false;
  };
  const update = () => {
    if (frame) win.cancelAnimationFrame(frame);
    frame = 0;
    if (disposed) return;
    const scrollBoundary = scrollRequested && !measureDirty && !reconcileRequested;
    scrollRequested = false;
    reconcileRequested = false;
    if (!isIpad() || !isEnabled()) {
      if (!isIpad()) root.removeAttribute("data-ipad-menu");
      scrolled = false;
      root.removeAttribute("data-ipad-menu-scrolled");
      clearGeometry();
      clearMotion();
      measureDirty = true;
      return;
    }
    const locked = doc.body.style.position === "fixed" || root.style.overflow === "hidden";
    // Fixed-body modals report scrollY=0. Freeze the departing header as well as
    // the trigger state until their normal document position is restored.
    if (locked) {
      clearMotion();
      return;
    }
    if (measureDirty) measure();
    const nextScrolled = getIpadMenuScrolled(scrolled, win.scrollY, exitDistance);
    const animate =
      scrollBoundary &&
      nextScrolled !== scrolled &&
      !reducedMotion?.matches &&
      !forcedColors?.matches &&
      root.getAttribute("data-world-effects") !== "economy" &&
      !doc.hidden;
    const trigger = animate ? header?.querySelector?.(".side-panel-trigger") : null;
    const oldRect = trigger?.getBoundingClientRect?.();
    // Capture the last painted header button before publishing this scroll's
    // header displacement. A large gesture must not invent an off-screen origin.
    if (Number.isFinite(win.scrollY)) {
      const nextHeaderScroll = Math.min(exitDistance, Math.max(0, win.scrollY));
      if (flight?.direction === "expand") {
        const displacement = headerScroll - nextHeaderScroll;
        flight.target.y += displacement;
        flight.host.y += displacement;
      }
      headerScroll = nextHeaderScroll;
      setPixels("--ipad-header-scroll", headerScroll);
    }
    scrolled = nextScrolled;
    const value = scrolled ? "true" : "false";
    if (root.getAttribute("data-ipad-menu-scrolled") !== value) {
      root.setAttribute("data-ipad-menu-scrolled", value);
    }
    if (animate) {
      // Publish the settled hit box first: Zeus collision handling and touch
      // focus use the real launcher, never the travelling decorative ribbons.
      const newRect = trigger?.getBoundingClientRect?.();
      startMotion(
        scrolled ? "converge" : "expand",
        getIpadMenuMotionGeometry(scrolled ? oldRect : newRect, scrolled ? newRect : oldRect, {
          width: win.innerWidth,
          height: win.innerHeight,
        }),
        trigger,
        oldRect,
        newRect,
      );
    }
  };
  const schedule = () => {
    if (!disposed && !frame) frame = win.requestAnimationFrame(update);
  };
  const scheduleMeasure = () => {
    scrollRequested = false;
    reconcileRequested = true;
    clearMotion();
    measureDirty = true;
    schedule();
  };
  const resizeObserver =
    typeof win.ResizeObserver === "function" ? new win.ResizeObserver(() => {
      // An initial or repeated observation need not cancel a live reversal.
      // Only these two measured heights determine the scroll threshold.
      if (header && header.offsetHeight === headerHeight &&
          (nav?.offsetHeight || 0) === exitDistance - headerHeight) return;
      scheduleMeasure();
    }) : null;
  const onScroll = () => {
    // Other devices and an explicit personal OFF choice need no scroll work.
    if (isIpad() && isEnabled()) {
      scrollRequested = true;
      schedule();
    }
  };
  const preferenceChanged = () => {
    scrollRequested = false;
    reconcileRequested = true;
    clearMotion();
    measureDirty = true;
    update();
    signal();
  };
  const storageChanged = (event) => {
    if (!isIpad() || (event.key !== null && event.key !== IPAD_MENU_STORAGE_KEY)) return;
    let value;
    try {
      const storage = win.localStorage;
      if (event.storageArea !== storage) return;
      // Another write can overtake a queued change or clear before delivery.
      value = storage.getItem(IPAD_MENU_STORAGE_KEY);
    } catch {
      return;
    }
    if (
      root.getAttribute("data-ipad-menu-unsaved") === "true" &&
      (value !== event.newValue || (value !== "0" && value !== "1"))
    )
      return;
    root.removeAttribute("data-ipad-menu-unsaved");
    const enabled = value !== "0";
    if (enabled === isEnabled()) return;
    applyPreference(enabled);
    preferenceChanged();
  };
  // A cached document may have missed storage events.
  const restored = (event) => {
    if (!event.persisted || !isIpad()) return;
    const previous = isEnabled();
    loadPreference();
    if (previous !== isEnabled()) preferenceChanged();
  };
  if (isIpad()) loadPreference();
  update();
  win.addEventListener("scroll", onScroll, { passive: true });
  win.addEventListener(CHANGE_EVENT, scheduleMeasure);
  win.addEventListener("storage", storageChanged);
  win.addEventListener("pageshow", restored);
  win.addEventListener("resize", scheduleMeasure, { passive: true });
  const observer = new win.MutationObserver((records) => {
    let changed = false;
    let deviceChanged = false;
    for (const record of records) {
      if (record.target === root && record.attributeName !== "style" &&
          record.oldValue === root.getAttribute(record.attributeName)) continue;
      if (record.target === root && record.attributeName === "data-ipad-viewport") {
        deviceChanged = true;
      } else if (record.target === root && record.attributeName === "data-world-effects") {
        changed = true;
      } else if (record.target === root && record.attributeName === "data-viewport-chrome") {
        changed = true;
        measureDirty = true;
      }
    }
    if (lastOverflow !== root.style.overflow || lastBodyPosition !== doc.body.style.position) {
      lastOverflow = root.style.overflow;
      lastBodyPosition = doc.body.style.position;
      changed = true;
    }
    if (deviceChanged) {
      if (isIpad()) loadPreference();
      // Notify the toggle after restoring the choice. The same event schedules measurement.
      signal();
    } else if (changed) {
      scrollRequested = false;
      reconcileRequested = true;
      clearMotion();
      schedule();
    }
  });
  observer.observe(root, {
    attributes: true,
    attributeOldValue: true,
    attributeFilter: ["style", "data-ipad-viewport", "data-viewport-chrome", "data-world-effects"],
  });
  observer.observe(doc.body, { attributes: true, attributeFilter: ["style"] });
  // Lazy routes can commit their header after the pathname effect has already
  // run. A ResizeObserver cannot discover an element that did not exist yet.
  // Normal DOM churn only checks cached connectivity; no queries or layout
  // reads are needed while the expected chrome remains mounted.
  const treeObserver = new win.MutationObserver(() => {
    if (!isIpad() || !isEnabled()) return;
    const route = root.getAttribute("data-viewport-chrome");
    if (!HEADER_SELECTORS[route]) return;
    if (
      !header ||
      header.isConnected === false ||
      (route === "dream" && (!nav || nav.isConnected === false))
    ) {
      scheduleMeasure();
    }
  });
  treeObserver.observe(doc.body, { childList: true, subtree: true });
  const cancelMotion = () => {
    scrollRequested = false;
    reconcileRequested = true;
    clearMotion();
  };
  doc.addEventListener?.("visibilitychange", cancelMotion);
  reducedMotion?.addEventListener?.("change", cancelMotion);
  forcedColors?.addEventListener?.("change", cancelMotion);
  signal();
  return () => {
    disposed = true;
    clearMotion();
    if (frame) win.cancelAnimationFrame(frame);
    observer.disconnect();
    treeObserver.disconnect();
    resizeObserver?.disconnect();
    win.removeEventListener("scroll", onScroll);
    win.removeEventListener(CHANGE_EVENT, scheduleMeasure);
    win.removeEventListener("storage", storageChanged);
    win.removeEventListener("pageshow", restored);
    win.removeEventListener("resize", scheduleMeasure);
    doc.removeEventListener?.("visibilitychange", cancelMotion);
    reducedMotion?.removeEventListener?.("change", cancelMotion);
    forcedColors?.removeEventListener?.("change", cancelMotion);
  };
}
