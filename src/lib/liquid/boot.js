import { acquireViewportScrollLock } from "../viewport-scroll-lock.js";

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const mix = (a, b, t) => a + (b - a) * t;

function nearestTab(px, py, geos) {
  let best = 0, bestD = Infinity;
  for (let i = 0; i < geos.length; i++) {
    const cx = geos[i].x + geos[i].width / 2;
    const cy = geos[i].y + geos[i].height / 2;
    const dx = px - cx, dy = py - cy;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}

const mqCache = new Map();
const mq = (q) => { let l = mqCache.get(q); if (!l) { l = matchMedia(q); mqCache.set(q, l); } return l; };

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

// ── Swipe rail ───────────────────────────────────────────────────────────────
function initRail(root) {
  if (!root) return function () {};
  if (root.dataset.liquidBound === "true") return root.__liquidDispose || function () {};
  root.dataset.liquidBound = "true";
  const events = new AbortController();
  const on = (target, name, handler) => target.addEventListener(name, handler, { signal: events.signal });
  let disposed = false;
  const indicator = root.querySelector(':scope > .rail-indicator');
  const usesTranslate = indicator && 'translate' in indicator.style && root.classList.contains('form-slider') &&
    root.closest('.rxs-rexonance-page');
  // WebKit can strand a compositor transition on the previous tab even
  // with the correct inline destination. Own just this 80ms slide so an
  // interrupted selection starts at the last painted position.
  let slideFrame = 0, slideEnd = null, indicatorX, indicatorY, goalX, goalY;
  const place = (x, y) => {
    indicatorX = x;
    indicatorY = y;
    indicator.style.translate = x.toFixed(2) + 'px ' + y.toFixed(2) + 'px';
  };
  const moveIndicator = ({ x, y }, animate = false) => {
    if (!usesTranslate) {
      indicator.style.transform = 'translate3d(' + x.toFixed(2) + 'px,' + y.toFixed(2) + 'px,0)';
      return;
    }
    if (animate && x === goalX && y === goalY && slideFrame) return;
    clearTimeout(slideEnd);
    if (slideFrame) cancelAnimationFrame(slideFrame);
    slideFrame = 0;
    goalX = x;
    goalY = y;
    if (!animate || indicatorX === undefined || (indicatorX === x && indicatorY === y) || reduce() || disposed)
      return place(x, y);
    const start = performance.now(), fromX = indicatorX, fromY = indicatorY;
    // WebKit can suspend rAF while keyboard focus crosses a long page.
    // The final value is still due after 80ms even without another frame.
    slideEnd = setTimeout(() => {
      if (slideFrame) cancelAnimationFrame(slideFrame);
      slideFrame = 0;
      if (!disposed) place(x, y);
    }, 80);
    const slide = (now) => {
      slideFrame = 0;
      if (disposed) return;
      const t = clamp((now - start) / 80, 0, 1);
      if (t === 1 || reduce()) {
        clearTimeout(slideEnd);
        return place(x, y);
      }
      place(mix(fromX, x, t), mix(fromY, y, t));
      slideFrame = requestAnimationFrame(slide);
    };
    slideFrame = requestAnimationFrame(slide);
  };
  const riderStatus = root.parentElement?.querySelector('[data-rider-selection-status]');
  const statusRest = riderStatus?.textContent;
  const tabs = () => [...root.querySelectorAll(':scope > button[role="tab"]')];
  let gesture = null, holdTimer = null, moveFrame = null, pending = null;
  let active = tabs().findIndex(t => t.getAttribute('aria-selected') === 'true');
  if (active < 0) active = 0;

  const syncTabState = (i) => {
    tabs().forEach((tab, index) => {
      const selected = index === i;
      if (tab.getAttribute('aria-selected') !== String(selected)) tab.setAttribute('aria-selected', String(selected));
      tab.classList.toggle('is-active', selected);
      const tabIndex = selected ? 0 : -1;
      if (tab.tabIndex !== tabIndex) tab.tabIndex = tabIndex;
    });
  };
  syncTabState(active);

  const reduce = () => mq(REDUCED_MOTION).matches;
  const measure = () => {
    const rr = root.getBoundingClientRect();
    const sx = rr.width / Math.max(root.offsetWidth, 1) || 1;
    const sy = rr.height / Math.max(root.offsetHeight, 1) || 1;
    return tabs().map(t => {
      // The pressed tab is temporarily scaled. Reading its painted bounds
      // on release would leave a smaller marker after the tab springs back.
      if (useLayoutBounds && t.offsetParent === root) {
        return { x: t.offsetLeft, y: t.offsetTop, width: t.offsetWidth, height: t.offsetHeight };
      }
      const r = t.getBoundingClientRect();
      return { x: (r.left - rr.left) / sx, y: (r.top - rr.top) / sy, width: r.width / sx, height: r.height / sy };
    });
  };
  const settle = (i, geos = measure()) => {
    const g = geos[i]; if (!g || !indicator) return;
    // Read the available space before changing the indicator styles, avoiding
    // another read-after-write layout inside the same settle.
    const clientWidth = root.clientWidth, clientHeight = root.clientHeight;
    const spareX = Math.max(0, Math.min(...geos.map(box => Math.min(box.x, clientWidth - box.x - box.width))) - 1) * 2;
    const spareY = Math.max(0, Math.min(...geos.map(box => Math.min(box.y, clientHeight - box.y - box.height))) - 1) * 2;
    indicator.style.width = g.width.toFixed(2) + 'px';
    indicator.style.height = g.height.toFixed(2) + 'px';
    moveIndicator(g, !gesture);
    // Enlarge visibly without resizing the hit target or crossing the shell.
    indicator.style.setProperty('--liquid-held-scale-x', String(1 + Math.min(20, spareX) / Math.max(1, g.width)));
    indicator.style.setProperty('--liquid-held-scale-y', String(1 + Math.min(16, spareY) / Math.max(1, g.height)));
    indicator.style.removeProperty('scale');
    root.dataset.liquidInitialized = 'true';
  };
  const select = (i, focus = false) => {
    const list = tabs();
    if (!list.length) return;
    const next = clamp(i, 0, list.length - 1);
    // A controlled tab can roll back while the finger still owns the indicator.
    const selected = list.findIndex(t => t.getAttribute('aria-selected') === 'true');
    const changed = next !== (selected < 0 ? active : selected);
    active = next;
    syncTabState(active);
    if (changed) root.dispatchEvent(new CustomEvent('railselect', { detail: { index: active } }));
    if (focus) list[active].focus({ preventScroll: true });
  };
  let contactIndex = null;
  const setContact = (i) => {
    if (contactIndex === i) return;
    contactIndex = i;
    tabs().forEach((t, k) => {
      if (k === i) t.setAttribute('data-liquid-contact', 'true');
      else t.removeAttribute('data-liquid-contact');
    });
    if (riderStatus) {
      const name = i === null ? null : tabs()[i]?.getAttribute('data-rider-name');
      riderStatus.textContent = name ? `${name}を選択中。指を離して決定。` : statusRest;
    }
  };
  const reset = () => {
    root.dataset.liquidDragging = 'false';
    root.dataset.liquidPressed = 'false';
    root.dataset.liquidHeld = 'false';
    setContact(null);
    clearTimeout(holdTimer);
  };
  const lockScroll = root.classList.contains('liquid-swipe-tabs') || root.classList.contains('rider-tabs');
  // The rider grid covers most of a phone's width in the middle of the page,
  // so on touch it is a page-scroll surface first (touch-action: pan-y,
  // styles-frosted-controls.css). A swipe that starts on it scrolls the page
  // natively: a light outline acknowledges contact, but nothing is measured
  // or locked until a long press engages. Only then does the finger own the rail, and dragging across the
  // tabs selects as before. A quick tap still selects the tapped tab. Mouse
  // and pen keep the immediate press-and-drag.
  const holdToDrag = root.classList.contains('rider-tabs');
  const useLayoutBounds = holdToDrag || root.classList.contains('world-column-tabs');
  const TOUCH_HOLD_MS = 220;
  const TOUCH_SLOP = 11;
  let releasePageLock = null;
  const lockPage = () => {
    if (!lockScroll || releasePageLock) return;
    releasePageLock = acquireViewportScrollLock({ rail: true });
  };
  const unlockPage = () => {
    releasePageLock?.();
    releasePageLock = null;
  };
  // A touch can still generate a click while a trackpad owns the rail.
  // Keep one blocked click per pointer type, until that type presses again.
  const blockedClicks = new Map();
  let compatibilityClickType = null;
  const blockedClickType = ({ pointerId, pointerType }) =>
    pointerId !== undefined && blockedClicks.get(pointerType) === pointerId ? pointerType : null;
  const blockClick = ({ pointerId, pointerType }) => {
    blockedClicks.set(pointerType, pointerId);
    compatibilityClickType = pointerType;
  };
  // An armed touch owns only its contact outline. Release it when the
  // browser takes the finger for a page scroll, without ever locking the page.
  const disarm = (suppressClick = false) => {
    if (suppressClick) blockClick(gesture);
    clearTimeout(holdTimer);
    delete root.dataset.liquidArmed;
    tabs().forEach(t => t.removeAttribute('data-liquid-arming'));
    gesture = null;
    pending = null;
  };
  const cancel = () => {
    if (gesture?.hold === 'armed') { disarm(true); return; }
    if (gesture) blockClick(gesture);
    const pointerId = gesture?.pointerId;
    const wasActive = Boolean(gesture);
    gesture = null;
    if (pointerId !== undefined) {
      try { root.releasePointerCapture(pointerId); } catch { /* Capture may already be lost. */ }
    }
    pending = null;
    if (moveFrame !== null) cancelAnimationFrame(moveFrame);
    moveFrame = null;
    reset();
    unlockPage();
    if (wasActive) settle(active);
  };
  const cancelPointer = (e) => {
    if (gesture && gesture.pointerId === e.pointerId) cancel();
  };

  const process = () => {
    moveFrame = null;
    if (!gesture || !pending) return;
    const m = pending; pending = null;
    // Only a free-scrolling horizontal rail uses fling velocity on release.
    if (!lockScroll) {
      const dt = Math.max(1, m.t - gesture.lastT);
      const vx = (m.x - gesture.lastX) / dt;
      gesture.vx = Math.sign(vx) !== Math.sign(gesture.vx) ? vx : mix(gesture.vx, vx, 1 - Math.exp(-dt / 24));
      gesture.lastX = m.x;
      gesture.lastT = m.t;
    }
    if (gesture.axis === 'pending') return;

    if (lockScroll) {
      const startGeo = gesture.geos[gesture.start];
      const px = gesture.linearAxis === 'vertical' ? startGeo.x + startGeo.width / 2 : (m.x - gesture.rect.left) / gesture.sx - (gesture.grabX || 0);
      const py = gesture.linearAxis === 'horizontal' ? startGeo.y + startGeo.height / 2 : (m.y - gesture.rect.top) / (gesture.sy || 1) - (gesture.grabY || 0);
      const geos = gesture.geos;
      const preview = nearestTab(px, py, geos);
      gesture.raw = preview;
      setContact(preview);
      const g = geos[preview];
      const lw = g.width, lh = g.height;
      const insetX = (Number(indicator?.style.getPropertyValue('--liquid-held-scale-x') || 1) - 1) * lw / 2 + 1;
      const insetY = (Number(indicator?.style.getPropertyValue('--liquid-held-scale-y') || 1) - 1) * lh / 2 + 1;
      const geo = {
        x: clamp(px - lw / 2, insetX, Math.max(insetX, root.clientWidth - lw - insetX)),
        y: clamp(py - lh / 2, insetY, Math.max(insetY, root.clientHeight - lh - insetY)),
        width: lw,
        height: lh,
      };
      if (indicator) {
        const width = geo.width.toFixed(2) + 'px', height = geo.height.toFixed(2) + 'px';
        if (indicator.style.width !== width) indicator.style.width = width;
        if (indicator.style.height !== height) indicator.style.height = height;
        moveIndicator(geo);
      }
      return;
    }

    const px = (m.x - gesture.rect.left) / gesture.sx;
    const geos = gesture.geos, last = geos.length - 1;
    let raw = 0;
    for (let i = 0; i <= last; i++) {
      const c = geos[i].x + geos[i].width / 2;
      if (px <= c) { raw = i === 0 ? 0 : i - 1 + (px - (geos[i - 1].x + geos[i - 1].width / 2)) / (c - (geos[i - 1].x + geos[i - 1].width / 2)); break; }
      raw = i;
    }
    raw = clamp(raw, 0, last);
    const lo = Math.floor(raw), hi = Math.min(last, Math.ceil(raw)), t = raw - lo;
    const from = geos[lo], to = geos[hi];
    const g = {
      x: mix(from.x, to.x, t), y: mix(from.y, to.y, t),
      width: mix(from.width, to.width, t), height: mix(from.height, to.height, t),
    };
    gesture.raw = raw;
    const preview = clamp(Math.round(raw), 0, last);
    setContact(preview);
    if (indicator) {
      const width = g.width.toFixed(2) + 'px', height = g.height.toFixed(2) + 'px';
      if (indicator.style.width !== width) indicator.style.width = width;
      if (indicator.style.height !== height) indicator.style.height = height;
      moveIndicator(g);
    }
  };

  // Rider grid, touch: note the contact and wait for the hold.
  const arm = (e) => {
    const target = e.target.closest('button[role="tab"]');
    if (!target || !root.contains(target)) return;
    gesture = {
      axis: 'pending', hold: 'armed', start: target ? tabs().indexOf(target) : -1, raw: 0, held: false,
      pointerId: e.pointerId, pointerType: e.pointerType,
      startX: e.clientX, startY: e.clientY, lastX: e.clientX, lastY: e.clientY,
      geos: null, rect: null, sx: 1, sy: 1,
    };
    root.dataset.liquidArmed = 'true';
    target.setAttribute('data-liquid-arming', 'true');
    clearTimeout(holdTimer);
    holdTimer = setTimeout(engage, TOUCH_HOLD_MS);
  };
  const tabAt = (x, y, rect, geos) => {
    const sx = rect.width / Math.max(root.offsetWidth, 1) || 1;
    const sy = rect.height / Math.max(root.offsetHeight, 1) || 1;
    return nearestTab((x - rect.left) / sx, (y - rect.top) / sy, geos);
  };
  // The hold engaged: the finger owns the rail from here to release. Read
  // every geometry first, while style is clean, then lock the page and show
  // the held indicator on the pressed tab.
  const engage = () => {
    const g = gesture;
    if (!g || g.hold !== 'armed') return;
    const rect = root.getBoundingClientRect();
    const geos = measure();
    const start = g.start >= 0 ? g.start : tabAt(g.startX, g.startY, rect, geos);
    const target = tabs()[start];
    if (!target || !geos[start]) { disarm(); return; }
    const sx = rect.width / Math.max(root.offsetWidth, 1) || 1;
    const sy = rect.height / Math.max(root.offsetHeight, 1) || 1;
    const first = geos[0];
    const oneRow = geos.every(box => Math.abs(box.y - first.y) < 2);
    const oneColumn = geos.every(box => Math.abs(box.x - first.x) < 2);
    Object.assign(g, {
      hold: 'engaged', held: true, axis: 'free', start, raw: start, geos, rect, sx, sy,
      linearAxis: oneRow ? 'horizontal' : oneColumn ? 'vertical' : null,
      // Pick up the indicator at the point the finger held, rather than snapping
      // its centre under an off-centre press on the first move.
      grabX: (g.lastX - rect.left) / sx - geos[start].x - geos[start].width / 2,
      grabY: (g.lastY - rect.top) / sy - geos[start].y - geos[start].height / 2,
    });
    delete root.dataset.liquidArmed;
    target.removeAttribute('data-liquid-arming');
    settle(start, geos);
    root.dataset.liquidPressed = 'true'; root.dataset.liquidHeld = 'true';
    lockPage();
    try { root.setPointerCapture(g.pointerId); } catch { /* Window handlers still release the lock. */ }
    setContact(start);
  };

  on(root, 'pointerdown', (e) => {
    if (!e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0) || gesture) return;
    // A drag's click can target the capturing rail itself instead of a tab.
    // A fresh press clears stale suppression for its own pointer type.
    blockedClicks.delete(e.pointerType);
    compatibilityClickType = null;
    if (holdToDrag && e.pointerType === 'touch') { arm(e); return; }
    const list = tabs();
    let target = e.target.closest('button[role="tab"]');
    let start = target ? list.indexOf(target) : -1;
    if (start < 0) {
      if (!lockScroll) return;
      const rect0 = root.getBoundingClientRect();
      const sx0 = rect0.width / Math.max(root.offsetWidth, 1) || 1;
      const sy0 = rect0.height / Math.max(root.offsetHeight, 1) || 1;
      start = nearestTab((e.clientX - rect0.left) / sx0, (e.clientY - rect0.top) / sy0, measure());
      target = list[start];
    }
    if (start < 0 || !target) return;
    const rect = root.getBoundingClientRect();
    gesture = {
      axis: 'pending', start, raw: start, held: false, pointerId: e.pointerId, pointerType: e.pointerType,
      startX: e.clientX, startY: e.clientY, lastX: e.clientX, lastT: e.timeStamp,
      vx: 0, geos: measure(), rect,
      sx: rect.width / Math.max(root.offsetWidth, 1) || 1,
      sy: rect.height / Math.max(root.offsetHeight, 1) || 1,
    };
    root.dataset.liquidPressed = 'true'; root.dataset.liquidHeld = 'false';
    // Own the gesture from contact until release, including the hold delay.
    lockPage();
    try { root.setPointerCapture(e.pointerId); } catch { /* Window handlers still release the lock. */ }
    setContact(start);
    // Move once on release (tap), or on hold, not on both down and up.
    clearTimeout(holdTimer);
    holdTimer = setTimeout(() => {
      if (!gesture) return;
      gesture.held = true; root.dataset.liquidHeld = 'true';
      settle(gesture.start);
    }, 105);
  });

  on(root, 'pointermove', (e) => {
    if (!gesture || gesture.pointerId !== e.pointerId) return;
    if (gesture.hold === 'armed') {
      // Moving before the hold is a swipe, not a selection: a vertical one is
      // a page scroll (the browser cancels the pointer), a sideways one simply
      // lets the grid go.
      if (Math.hypot(e.clientX - gesture.startX, e.clientY - gesture.startY) >= TOUCH_SLOP) disarm(true);
      else { gesture.lastX = e.clientX; gesture.lastY = e.clientY; }
      return;
    }
    // Holding is the deliberate gesture threshold. Once it has engaged,
    // even a small move follows the finger; there is no second dead zone.
    if (gesture.hold === 'engaged' && root.dataset.liquidDragging !== 'true') {
      root.dataset.liquidDragging = 'true';
    }
    if (gesture.axis === 'pending') {
      const dx = e.clientX - gesture.startX, dy = e.clientY - gesture.startY;
      const threshold = (gesture.pointerType === 'mouse' ? 7 : 11) + (gesture.held ? 6 : 0);
      if (Math.hypot(dx, dy) < threshold) {
        if (lockScroll) return;
        pending = { x: e.clientX, y: e.clientY, t: e.timeStamp };
        if (moveFrame === null) moveFrame = requestAnimationFrame(process);
        return;
      }
      clearTimeout(holdTimer);
      if (!lockScroll && gesture.pointerType !== 'mouse' && !gesture.held && Math.abs(dy) > Math.abs(dx) * 1.12) {
        cancel(); return;
      }
      if (lockScroll) {
        gesture.axis = 'free';
        const first = gesture.geos[0];
        const oneRow = gesture.geos.every(g => Math.abs(g.y - first.y) < 2);
        const oneColumn = gesture.geos.every(g => Math.abs(g.x - first.x) < 2);
        // Straight rails stay on their single axis. A responsive grid must keep
        // both coordinates live so the pointer can turn across rows and columns.
        gesture.linearAxis = oneRow ? 'horizontal' : oneColumn ? 'vertical' : null;
      } else {
        gesture.axis = 'horizontal';
      }
      lockPage();
      root.dataset.liquidDragging = 'true'; root.dataset.liquidHeld = 'true';
      try { root.setPointerCapture(gesture.pointerId); } catch { /* Native gesture takeover is safe. */ }
    }
    e.preventDefault();
    pending = { x: e.clientX, y: e.clientY, t: e.timeStamp };
    if (moveFrame === null) moveFrame = requestAnimationFrame(process);
  });

  const finish = (e) => {
    // Compatibility MouseEvents can lack pointer identity. Remember the
    // physical release so they can still be blocked after a handoff.
    compatibilityClickType = blockedClickType(e);
    if (!gesture || gesture.pointerId !== e.pointerId) return;
    const g = gesture;
    // A release may arrive before the coalesced move frame. It must not
    // process that old move against the next touch's unmeasured gesture.
    if (moveFrame !== null) cancelAnimationFrame(moveFrame);
    moveFrame = null;
    pending = null;
    if (g.hold === 'armed') {
      // A quick tap selects the tab under the finger; a lift away from the
      // contact point ended a swipe.
      disarm(true);
      if (Math.hypot(e.clientX - g.startX, e.clientY - g.startY) >= TOUCH_SLOP) return;
      const i = g.start >= 0 ? g.start : tabAt(g.startX, g.startY, root.getBoundingClientRect(), measure());
      select(i); settle(i);
      return;
    }
    if (g.axis === 'pending') {
      const moved = Math.hypot(e.clientX - g.startX, e.clientY - g.startY);
      const threshold = (g.pointerType === 'mouse' ? 7 : 11) + (g.held ? 6 : 0);
      // A sloppy tap still counts when the finger lifts over the same tab.
      // Hit-test the geometry measured at pointerdown (the page is locked, so
      // it still holds): elementFromPoint here forced style and layout after
      // the lock, a whole-document recalculation on every tap.
      if (moved >= threshold) {
        const box = g.geos[g.start];
        const px = (e.clientX - g.rect.left) / g.sx, py = (e.clientY - g.rect.top) / (g.sy || 1);
        const over = Boolean(box) && px >= box.x && px <= box.x + box.width && py >= box.y && py <= box.y + box.height;
        if (!over) { cancel(); return; }
      }
      gesture = null; reset(); unlockPage(); select(g.start); settle(g.start); return;
    }
    if (g.axis === 'free') {
      const startGeo = g.geos[g.start];
      const px = g.linearAxis === 'vertical' ? startGeo.x + startGeo.width / 2 : (e.clientX - g.rect.left) / g.sx - (g.grabX || 0);
      const py = g.linearAxis === 'horizontal' ? startGeo.y + startGeo.height / 2 : (e.clientY - g.rect.top) / (g.sy || 1) - (g.grabY || 0);
      const idx = nearestTab(px, py, g.geos);
      blockClick(g);
      gesture = null; reset(); unlockPage(); select(idx);
      requestAnimationFrame(() => { if (!disposed && !gesture) settle(active); });
      return;
    }
    let idx = Math.round(g.raw);
    if (Math.abs(g.vx) > 0.42) idx = g.vx > 0 ? Math.max(idx, g.start + 1) : Math.min(idx, g.start - 1);
    idx = clamp(idx, 0, tabs().length - 1);
    gesture = null; reset(); unlockPage(); select(idx);
    requestAnimationFrame(() => { if (!disposed && !gesture) settle(active); });
  };
  on(root, 'pointerup', finish);
  on(root, 'pointercancel', cancelPointer);
  on(root, 'lostpointercapture', (e) => {
    // Touch pointers are implicitly captured by the pressed tab on Android.
    // Moving capture to the rail emits a bubbling lostpointercapture from that
    // child. Only the rail losing capture of the active pointer cancels it.
    if (e.target === root) cancelPointer(e);
  });
  on(root, 'contextmenu', (e) => e.preventDefault());
  if (holdToDrag) {
    // The browser decides at touchstart whether a touch sequence waits for the
    // page, so the rider grid keeps one non-passive touchmove listener for the
    // page's life. It lets every move through until the rail owns the finger
    // (a hold engaged, or a pen press), then keeps the page from panning.
    root.addEventListener('touchmove', (e) => {
      if (gesture && gesture.hold !== 'armed' && e.cancelable) e.preventDefault();
    }, { passive: false, signal: events.signal });
  }

  // Pointer capture is not guaranteed in Samsung Internet and embedded
  // Android WebViews. Finish/cancel at the window boundary as well so a lift
  // outside the rail, app backgrounding or route transition can never leave
  // the document-wide touchmove lock behind.
  window.addEventListener('pointerup', finish, true);
  window.addEventListener('pointercancel', cancelPointer, true);
  window.addEventListener('blur', cancel);
  window.addEventListener('pagehide', cancel);
  const cancelOtherTouch = (event) => {
    if (!gesture || event.pointerId === gesture.pointerId) return;
    // A second finger cancels the selection even if it lands outside the rail.
    // Mouse and touch can each be primary; let the incoming input take over.
    if ((gesture.pointerType === 'touch' && event.pointerType === 'touch') ||
        (event.isPrimary && event.button === 0 && event.pointerType !== gesture.pointerType)) cancel();
  };
  const cancelWithEscape = (event) => {
    if (holdToDrag && gesture && event.key === 'Escape') {
      event.preventDefault();
      cancel();
    }
  };
  window.addEventListener('pointerdown', cancelOtherTouch, true);
  window.addEventListener('keydown', cancelWithEscape);
  // Rotation invalidates captured coordinates. Toolbar height changes do not:
  // cancelling on every visualViewport resize would interrupt normal iOS drags.
  window.addEventListener('orientationchange', cancel);
  let viewportWidth = window.innerWidth;
  const handleViewportResize = () => {
    if (window.innerWidth === viewportWidth) return;
    viewportWidth = window.innerWidth;
    cancel();
    // A breakpoint can move or resize individual tabs without changing the rail itself.
    scheduleLayout();
  };
  window.addEventListener('resize', handleViewportResize);
  const handleVisibilityChange = () => {
    if (document.hidden) cancel();
  };
  document.addEventListener('visibilitychange', handleVisibilityChange);

  tabs().forEach((t, i) => on(t, 'click', (ev) => {
    // Keyboard/assistive activation has no pointer click to suppress.
    const blockedType = blockedClickType(ev) ?? compatibilityClickType;
    compatibilityClickType = null;
    if (ev.detail !== 0 && blockedType !== null) {
      blockedClicks.delete(blockedType);
      ev.preventDefault();
      ev.stopPropagation();
      return;
    }
    select(i); settle(i);
  }));

  on(root, 'keydown', (e) => {
    // Alt+Arrow is the browser's Back/Forward and Ctrl/Cmd/Shift+Arrow or
    // Home/End belong to the browser or assistive tech: leave them alone.
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const tab = e.target.closest('button[role="tab"]');
    if (!tab || !root.contains(tab)) return;
    const list = tabs();
    const current = list.indexOf(tab);
    if (current < 0 || !list.length) return;
    let next = current;
    // The rider tabs stack as a column on desktop and a grid elsewhere, so
    // Down/Up step through them too instead of scrolling the page. The
    // single-row rails keep the horizontal keys only.
    if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = list.length - 1;
    else if (e.key === 'ArrowRight' || (holdToDrag && e.key === 'ArrowDown')) next = (current + 1) % list.length;
    else if (e.key === 'ArrowLeft' || (holdToDrag && e.key === 'ArrowUp')) next = (current - 1 + list.length) % list.length;
    else return;
    e.preventDefault();
    select(next, true);
    settle(next);
  });

  // Selection semantics update immediately; geometry waits until the
  // route cover has released and bursts share one frame. Measuring here
  // synchronously used to force the entire arriving page's first layout.
  let ro = 0;
  let pendingLayout = false;
  const routeRoot = document.documentElement;
  const covered = () => Boolean(routeRoot?.dataset.routeCover);
  const scheduleLayout = () => {
    if (disposed) return;
    pendingLayout = true;
    if (ro || covered()) return;
    ro = requestAnimationFrame(() => {
      ro = 0;
      if (disposed || covered()) return;
      pendingLayout = false;
      if (gesture && gesture.hold !== 'armed') return;
      settle(active);
    });
  };
  const relayout = () => {
    const i = tabs().findIndex((t) => t.getAttribute('aria-selected') === 'true');
    if (i >= 0) active = i;
    syncTabState(active);
    scheduleLayout();
  };
  const resizeObserver = new ResizeObserver(scheduleLayout);
  resizeObserver.observe(root);
  for (const tab of tabs()) resizeObserver.observe(tab);
  const settleTabMotion = (event) => {
    const tab = event.target;
    if (tab.parentElement !== root || tab.getAttribute('role') !== 'tab') return;
    if (event.type.startsWith('transition') && !['transform', 'translate', 'scale', 'rotate'].includes(event.propertyName)) return;
    // ResizeObserver does not report transforms; measure the resting tab
    // after press feedback or an arriving form has finished.
    scheduleLayout();
  };
  on(root, 'transitionend', settleTabMotion);
  on(root, 'transitioncancel', settleTabMotion);
  on(root, 'animationend', settleTabMotion);
  on(root, 'animationcancel', settleTabMotion);
  const coverObserver = routeRoot && typeof MutationObserver === 'function'
    ? new MutationObserver(() => {
        if (!covered() && pendingLayout) scheduleLayout();
      })
    : null;
  coverObserver?.observe(routeRoot, { attributes: true, attributeFilter: ['data-route-cover'] });
  on(root, 'liquidrelayout', relayout);
  scheduleLayout();

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    cancel();
    events.abort();
    coverObserver?.disconnect();
    pendingLayout = false;
    clearTimeout(holdTimer);
    if (moveFrame !== null) cancelAnimationFrame(moveFrame);
    moveFrame = null;
    clearTimeout(slideEnd);
    if (slideFrame) cancelAnimationFrame(slideFrame);
    if (ro) cancelAnimationFrame(ro);
    ro = 0;
    resizeObserver.disconnect();
    window.removeEventListener('pointerup', finish, true);
    window.removeEventListener('pointercancel', cancelPointer, true);
    window.removeEventListener('blur', cancel);
    window.removeEventListener('pagehide', cancel);
    window.removeEventListener('pointerdown', cancelOtherTouch, true);
    window.removeEventListener('keydown', cancelWithEscape);
    window.removeEventListener('orientationchange', cancel);
    window.removeEventListener('resize', handleViewportResize);
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    delete root.dataset.liquidBound;
    delete root.dataset.liquidInitialized;
    root.__liquidDispose = null;
  };
  root.__liquidDispose = dispose;
  return dispose;
}

// ── Side panel ───────────────────────────────────────────────────────────────
function initPanel() {
  const trigger = document.querySelector('.side-panel-trigger');
  const panel = document.querySelector('.side-panel');
  const scrim = document.querySelector('.side-panel-scrim');
  if (!trigger || !panel || !scrim) return;
  // React owns the open state on routed pages. Binding this legacy fallback as
  // well would mutate data-open behind React's back, so any unrelated render
  // could close the panel while leaving aria-expanded and the body lock stale.
  if (panel.dataset.reactControlled === 'true') return;
  if (panel.dataset.liquidBound === 'true') return;
  panel.dataset.liquidBound = 'true';
  const closeBtn = panel.querySelector('.side-panel-close');
  const focusableSelector = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';
  let isOpen = panel.dataset.open === 'true';
  let releasePanelLock = isOpen ? acquireViewportScrollLock() : null;
  const events = new AbortController();
  const on = (target, name, handler) => target.addEventListener(name, handler, { signal: events.signal });

  const focusables = () => [...panel.querySelectorAll(focusableSelector)]
    .filter((element) => element.tabIndex >= 0 && element.getAttribute('aria-hidden') !== 'true');
  const set = (open) => {
    if (open === isOpen) return;
    isOpen = open;
    if (open) releasePanelLock = acquireViewportScrollLock();
    else {
      releasePanelLock?.();
      releasePanelLock = null;
      trigger.focus({ preventScroll: true });
    }
    panel.dataset.open = String(open);
    scrim.dataset.open = String(open);
    panel.setAttribute('aria-hidden', String(!open));
    panel.inert = !open;
    trigger.setAttribute('aria-expanded', String(open));
    if (open) (closeBtn || panel).focus({ preventScroll: true });
  };
  panel.setAttribute('aria-hidden', String(!isOpen));
  panel.inert = !isOpen;
  on(trigger, 'click', () => set(true));
  on(scrim, 'click', () => set(false));
  if (closeBtn) on(closeBtn, 'click', () => set(false));
  panel.querySelectorAll('a').forEach(a => on(a, 'click', () => set(false)));
  on(panel, 'keydown', (e) => {
    if (!isOpen) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      set(false);
      return;
    }
    if (e.key !== 'Tab') return;
    const items = focusables();
    if (!items.length) {
      e.preventDefault();
      panel.focus({ preventScroll: true });
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && (document.activeElement === first || !panel.contains(document.activeElement))) {
      e.preventDefault();
      last.focus({ preventScroll: true });
    } else if (!e.shiftKey && (document.activeElement === last || !panel.contains(document.activeElement))) {
      e.preventDefault();
      first.focus({ preventScroll: true });
    }
  });
  return () => {
    releasePanelLock?.();
    releasePanelLock = null;
    events.abort();
    delete panel.dataset.liquidBound;
  };
}

// A broken rail must not prevent the other controls from mounting.
export function bootRails(scope) {
  if (typeof document === "undefined") return function () {};
  const root = scope || document;
  const disposers = [];
  const mount = (label, init) => {
    try {
      const dispose = init();
      if (dispose) disposers.push(dispose);
    } catch (err) {
      console.error('[controls] ' + label + ' failed:', err);
    }
  };
  root.querySelectorAll('.liquid-swipe-tabs').forEach(el => mount('rail', () => initRail(el)));
  mount('panel', initPanel);
  document.documentElement.setAttribute('data-scroll-motion-ready', 'true');
  root.querySelectorAll('[data-reveal]').forEach(function (el) {
    el.setAttribute('data-visible', 'true');
  });
  return function () {
    disposers.forEach(function (dispose) { dispose(); });
  };
}

export { initRail };
