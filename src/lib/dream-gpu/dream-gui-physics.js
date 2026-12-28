// Dream chapter dynamic GUI (Tier A + B). Loaded lazily with the GPU engine;
// Tier C never imports it.
//
// Document-space base rectangles are cached on collect / ResizeObserver / window
// resize / DOM mutation and shifted by passive scroll offsets, eliminating
// synchronous getBoundingClientRect() and querySelector() calls inside rAF.

const DESK = ".dream-programme-desk";
const BODY_SELECTOR = [
  ".dream-programme-ticket",
  ".dream-programme-dossier-chip",
  ".dream-programme-reel-controls button",
  ".dream-programme-spotlight-modes button",
  ".dream-programme-spotlight-controls button",
  ".dream-programme-reel-frame",
].join(",");
const REEL_CONTROLS_BUTTON =
  ".dream-programme-reel-controls button, .dream-programme-spotlight-controls button";
const REEL_WINDOW = ".dream-programme-reel-window";
const REEL_SHEET = ".dream-programme-reel-sheet";
const INK_MAX = 12;
// The site menu and browser navigation also use the edges of the viewport.
const TOUCH_EDGE = 32;

/** Shared with dream-gpu-engine.js. Positions are CSS px in the viewport. */
export const gui = {
  /** ring buffer of { x, y, vx, vy, at, s } */
  ink: [],
  /** the lens target: pointer or focused element */
  lens: { x: -1, y: -1, r: 0, on: 0, focus: false, pressed: 0 },
  /** last section / reel change: performance.now() and its direction */
  turn: { at: -1e9, dir: 1 },
  active: false,
};

const K_STIFF = 210;
const K_DAMP = 14;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const canObserveNode = (target) =>
  Boolean(target) && (typeof Node === "undefined" || target instanceof Node);

function isMotionStopped() {
  if (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches) {
    return true;
  }
  const ds = typeof document !== "undefined" ? document.documentElement?.dataset : null;
  if (!ds) return false;
  return (
    ds.worldEffects === "economy" ||
    ds.worldEffects === "saver" ||
    ds.worldEffects === "static" ||
    ds.motionEnabled === "false"
  );
}

function makeBody(el) {
  const kind = el.matches(".dream-programme-reel-frame")
    ? "panel"
    : el.matches(".dream-programme-ticket")
      ? "ticket"
      : el.matches(".dream-programme-dossier-chip")
        ? "chip"
        : "button";
  const ch = () => ({ v: 0, w: 0, to: 0 });
  return {
    el,
    kind,
    row:
      el.parentElement?.closest(
        "nav, ul, [role=group], .dream-programme-reel-controls, .dream-programme-spotlight-controls",
      ) ?? null,
    tx: ch(),
    ty: ch(),
    rx: ch(),
    ry: ch(),
    s: { v: 1, w: 0, to: 1 },
    q: { v: 0, w: 0, to: 0 },
    base: null,
    rect: { left: 0, top: 0, width: 0, height: 0 },
    pressed: false,
    written: false,
  };
}

const LIMITS = {
  ticket: { lean: 6, tilt: 6, lift: 1.022 },
  chip: { lean: 4, tilt: 10, lift: 1.045 },
  button: { lean: 3, tilt: 8, lift: 1.03 },
  panel: { lean: 0, tilt: 1.8, lift: 1 },
};

export function startDreamGui({ tier } = {}) {
  const coarse = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
  const bodies = new Map();
  let list = [];
  let desk = null;
  let raf = 0;
  let last = 0;
  let rectsDirty = true;
  let pageX = typeof scrollX === "number" ? scrollX : 0;
  let pageY = typeof scrollY === "number" ? scrollY : 0;
  let pointer = { x: -1e4, y: -1e4, inside: false, lastMove: 0 };
  let focusEl = null;
  let keyboardFocus = false;
  let reelSheet = null;
  gui.active = true;

  const clearStyle = (b) => {
    b.el.style.removeProperty("translate");
    b.el.style.removeProperty("rotate");
    b.el.style.removeProperty("scale");
    b.written = false;
  };

  const syncScrollCache = () => {
    pageX = typeof scrollX === "number" ? scrollX : 0;
    pageY = typeof scrollY === "number" ? scrollY : 0;
  };

  const refreshBaseRects = () => {
    syncScrollCache();
    for (const b of list) {
      const r = b.el.getBoundingClientRect();
      b.base = {
        left: r.left + pageX - (b.written ? b.tx.v : 0),
        top: r.top + pageY - (b.written ? b.ty.v : 0),
        width: r.width,
        height: r.height,
      };
    }
    rectsDirty = false;
  };

  const ro =
    typeof ResizeObserver === "undefined"
      ? null
      : new ResizeObserver(() => {
          rectsDirty = true;
        });

  const collect = () => {
    const nextDesk = document.querySelector(DESK);
    if (nextDesk !== desk) {
      if (desk && canObserveNode(desk)) ro?.unobserve(desk);
      desk = nextDesk;
      if (desk && canObserveNode(desk)) ro?.observe(desk);
    }
    const nextSheet = desk?.querySelector(REEL_SHEET) ?? null;
    if (nextSheet !== reelSheet) {
      if (reelSheet?.isConnected) {
        reelSheet.style.removeProperty("translate");
        reelSheet.style.removeProperty("rotate");
      }
      reelSheet = nextSheet;
    }
    const els = desk ? [...desk.querySelectorAll(BODY_SELECTOR)] : [];
    const seen = new Set(els);
    for (const [el, b] of bodies) {
      if (!seen.has(el)) {
        clearStyle(b);
        if (canObserveNode(el)) ro?.unobserve(el);
        bodies.delete(el);
      }
    }
    for (const el of els) {
      if (!bodies.has(el)) {
        bodies.set(el, makeBody(el));
        if (canObserveNode(el)) ro?.observe(el);
      }
    }
    list = [...bodies.values()];
    rectsDirty = true;
  };

  const updateViewportRects = () => {
    if (rectsDirty) refreshBaseRects();
    for (const b of list) {
      if (!b.base) {
        const r = b.el.getBoundingClientRect();
        b.base = {
          left: r.left + pageX - (b.written ? b.tx.v : 0),
          top: r.top + pageY - (b.written ? b.ty.v : 0),
          width: r.width,
          height: r.height,
        };
      }
      b.rect.left = b.base.left - pageX;
      b.rect.top = b.base.top - pageY;
      b.rect.width = b.base.width;
      b.rect.height = b.base.height;
    }
  };

  const setTargets = () => {
    updateViewportRects();
    const lead = [];
    for (const b of list) {
      const L = LIMITS[b.kind];
      const r = b.rect;
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      let tx = 0;
      let ty = 0;
      let rx = 0;
      let ry = 0;
      let s = 1;
      const focused = focusEl === b.el && keyboardFocus;
      if (focused) {
        rx = L.tilt * 0.55;
        ry = -L.tilt * 0.4;
        ty = -L.lean * 0.4;
        s = L.lift;
        lead.push([b, 1]);
      } else if (pointer.x > -1e3 && (!coarse || b.pressed)) {
        const dx = pointer.x - cx;
        const dy = pointer.y - cy;
        const hw = r.width / 2;
        const hh = r.height / 2;
        const inside = Math.abs(dx) <= hw && Math.abs(dy) <= hh;
        const ox = Math.max(0, Math.abs(dx) - hw);
        const oy = Math.max(0, Math.abs(dy) - hh);
        const reach = Math.exp(-(ox * ox + oy * oy) / (2 * 60 * 60));
        if (reach > 0.02) {
          const nx = clamp(dx / Math.max(hw, 1), -1.4, 1.4);
          const ny = clamp(dy / Math.max(hh, 1), -1.4, 1.4);
          tx = clamp(nx, -1, 1) * L.lean * reach;
          ty = clamp(ny, -1, 1) * L.lean * 0.7 * reach;
          if (inside) {
            ry = clamp(nx, -1, 1) * L.tilt;
            rx = -clamp(ny, -1, 1) * L.tilt;
            s = L.lift;
            lead.push([b, 1]);
          } else {
            ry = clamp(nx, -1, 1) * L.tilt * 0.25 * reach;
            rx = -clamp(ny, -1, 1) * L.tilt * 0.25 * reach;
          }
        }
      }
      b.tx.to = tx;
      b.ty.to = ty;
      b.rx.to = rx;
      b.ry.to = ry;
      b.s.to = s;
      b.q.to = b.pressed ? 1 : 0;
    }
    for (const [a, k] of lead) {
      if (a.kind === "panel") continue;
      const ar = a.rect;
      const acx = ar.left + ar.width / 2;
      const acy = ar.top + ar.height / 2;
      for (const b of list) {
        if (b === a || b.row !== a.row || b.kind === "panel") continue;
        const br = b.rect;
        const dx = br.left + br.width / 2 - acx;
        const dy = br.top + br.height / 2 - acy;
        const d = Math.hypot(dx, dy) || 1;
        const span = (Math.max(ar.width, ar.height) + Math.max(br.width, br.height)) * 0.75;
        const f = Math.exp(-((d / span) ** 2)) * k * LIMITS[b.kind].lean * 0.8;
        b.tx.to += (dx / d) * f;
        b.ty.to += (dy / d) * f * 0.6;
        b.ry.to += (dx / d) * f * 0.6;
      }
    }
  };

  const stepCh = (c, dt, stiff = K_STIFF, damp = K_DAMP) => {
    const a = (c.to - c.v) * stiff - c.w * damp;
    c.w += a * dt;
    c.v += c.w * dt;
    return Math.abs(c.to - c.v) > 0.004 || Math.abs(c.w) > 0.01;
  };

  const write = (b) => {
    const sx = b.s.v * (1 + b.q.v * 0.042);
    const sy = b.s.v * (1 - b.q.v * 0.082);
    const idle =
      Math.abs(b.tx.v) < 0.01 &&
      Math.abs(b.ty.v) < 0.01 &&
      Math.abs(b.rx.v) < 0.01 &&
      Math.abs(b.ry.v) < 0.01 &&
      Math.abs(sx - 1) < 0.0005 &&
      Math.abs(sy - 1) < 0.0005;
    if (idle) {
      if (b.written) clearStyle(b);
      return;
    }
    const st = b.el.style;
    st.translate = `${b.tx.v.toFixed(2)}px ${b.ty.v.toFixed(2)}px`;
    const ang = Math.hypot(b.rx.v, b.ry.v);
    st.rotate =
      ang < 0.01
        ? "none"
        : `${(b.rx.v / ang).toFixed(4)} ${(b.ry.v / ang).toFixed(4)} 0 ${ang.toFixed(3)}deg`;
    st.scale = `${sx.toFixed(4)} ${sy.toFixed(4)}`;
    b.written = true;
  };

  const drag = { id: -1, x0: 0, y0: 0, x: 0, t: 0, v: 0, on: false, touch: false, width: 0 };
  let blockReelClick = false;
  const viewportWidth = () => document.documentElement.clientWidth || globalThis.innerWidth;
  const zoomed = () => (globalThis.visualViewport?.scale ?? 1) > 1.01;
  const reel = { v: 0, w: 0, to: 0 };

  const writeReel = () => {
    if (!reelSheet?.isConnected) {
      reelSheet = desk?.querySelector(REEL_SHEET) ?? null;
    }
    if (!reelSheet) return;
    if (Math.abs(reel.v) < 0.05 && Math.abs(reel.w) < 0.5 && !drag.on) {
      reelSheet.style.removeProperty("translate");
      reelSheet.style.removeProperty("rotate");
      return;
    }
    reelSheet.style.translate = `${reel.v.toFixed(2)}px 0`;
    reelSheet.style.rotate = `0 1 0 ${clamp(reel.v * 0.03, -6, 6).toFixed(3)}deg`;
  };

  const frame = (now) => {
    raf = 0;
    if (isMotionStopped()) {
      for (const b of list) if (b.written) clearStyle(b);
      reelSheet?.style.removeProperty("translate");
      reelSheet?.style.removeProperty("rotate");
      return;
    }
    const dt = Math.min(1 / 30, (now - last) / 1000 || 1 / 60);
    last = now;
    if (!desk?.isConnected) collect();
    setTargets();
    let moving = false;
    for (const b of list) {
      const m =
        stepCh(b.tx, dt) |
        stepCh(b.ty, dt) |
        stepCh(b.rx, dt) |
        stepCh(b.ry, dt) |
        stepCh(b.s, dt, 260, 16) |
        stepCh(b.q, dt, 420, 13);
      if (m) moving = true;
      write(b);
    }
    if (!drag.on && stepCh(reel, dt, 140, 13)) moving = true;
    writeReel();
    const hovering = !coarse && pointer.inside && now - pointer.lastMove < 400;
    if (moving || drag.on || hovering) kick();
  };

  const kick = () => {
    if (!raf) {
      if (!last || performance.now() - last > 100) last = performance.now();
      raf = requestAnimationFrame(frame);
    }
  };

  let lastInk = 0;
  const pushInk = (x, y, vx, vy, s) => {
    gui.ink.push({ x, y, vx, vy, at: performance.now(), s });
    if (gui.ink.length > INK_MAX) gui.ink.shift();
  };

  let prev = null;
  const onMove = (e) => {
    if (e.pointerType === "touch" && !e.isPrimary) return;
    const now = performance.now();
    const inDesk = Boolean(desk?.contains(e.target));
    pointer = { x: e.clientX, y: e.clientY, inside: inDesk, lastMove: now };
    keyboardFocus = false;
    gui.lens.x = e.clientX;
    gui.lens.y = e.clientY;
    gui.lens.focus = false;
    gui.lens.on =
      inDesk && (e.pointerType === "mouse" || e.pointerType === "pen" || e.buttons > 0) ? 1 : 0;
    gui.lens.r = 0;
    if (prev) {
      const dt = Math.max(8, now - prev.t);
      const vx = ((e.clientX - prev.x) / dt) * 1000;
      const vy = ((e.clientY - prev.y) / dt) * 1000;
      const sp = Math.hypot(vx, vy);
      if (now - lastInk > 33 && sp > 60) {
        lastInk = now;
        pushInk(e.clientX, e.clientY, vx, vy, clamp(sp / 1600, 0.15, 1));
      }
    }
    prev = { x: e.clientX, y: e.clientY, t: now };
    if (inDesk || list.some((b) => b.written)) kick();
    if (drag.id === e.pointerId) onDragMove(e);
  };

  const onLeave = () => {
    pointer = { x: -1e4, y: -1e4, inside: false, lastMove: 0 };
    gui.lens.on = 0;
    prev = null;
    kick();
  };

  const bodyOf = (t) => {
    const el = t?.closest?.(BODY_SELECTOR);
    return el && bodies.get(el);
  };

  const press = (b, on) => {
    if (!b || b.kind === "panel") return;
    b.pressed = on;
    if (!on) {
      b.q.w -= 9;
      b.s.w += 0.9;
    }
    kick();
  };

  let pressed = null;
  let leaveTimer;
  const onDown = (e) => {
    if (e.pointerType === "touch" && !e.isPrimary) {
      if (drag.touch && drag.id !== -1) onDragEnd(true);
      return;
    }
    if (!e.isPrimary || e.button !== 0 || drag.id !== -1) return;
    // A fresh pointer press begins a new click sequence, even outside the reel.
    blockReelClick = false;
    if (!desk?.contains(e.target)) return;
    clearTimeout(leaveTimer);
    if (!desk?.isConnected || list.length === 0) collect();
    pointer = { x: e.clientX, y: e.clientY, inside: true, lastMove: performance.now() };
    gui.lens.x = e.clientX;
    gui.lens.y = e.clientY;
    gui.lens.on = 1;
    gui.lens.pressed = performance.now();
    pushInk(e.clientX, e.clientY, 0, 0, 1);
    const body = bodyOf(e.target);
    if (body) {
      pressed = { id: e.pointerId, body };
      press(body, true);
    }
    const touch = e.pointerType === "touch";
    const width = touch ? viewportWidth() : 0;
    const atEdge = touch && (e.clientX < TOUCH_EDGE || e.clientX > width - TOUCH_EDGE);
    if (e.target.closest?.(REEL_WINDOW) && !atEdge && !(touch && zoomed())) {
      drag.id = e.pointerId;
      drag.x0 = drag.x = e.clientX;
      drag.y0 = e.clientY;
      drag.t = performance.now();
      drag.v = 0;
      drag.on = false;
      drag.touch = touch;
      drag.width = width;
    }
    kick();
  };

  const onUp = (e) => {
    if (pressed && pressed.id === e.pointerId) {
      press(pressed.body, false);
      pressed = null;
    }
    if (coarse && e.isPrimary) {
      clearTimeout(leaveTimer);
      leaveTimer = setTimeout(() => {
        if (drag.id === -1) onLeave();
      }, 600);
    }
    if (drag.id === e.pointerId) {
      onDragEnd(e.type === "pointercancel" || (drag.touch && zoomed()));
    }
  };

  const interruptDrag = () => {
    if (drag.id !== -1) onDragEnd(true);
  };

  const onTouchStart = (e) => {
    if (drag.touch && e.touches.length > 1) interruptDrag();
  };

  const onLostCapture = (e) => {
    if (drag.id === e.pointerId) interruptDrag();
  };

  const onVisibilityChange = () => {
    if (document.hidden) interruptDrag();
  };

  const onDragMove = (e) => {
    const dx = e.clientX - drag.x0;
    const dy = e.clientY - drag.y0;
    if (drag.touch && zoomed()) {
      interruptDrag();
      return;
    }
    if (!drag.on) {
      if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy) * 1.2) {
        if (Math.abs(dy) > 12) interruptDrag();
        return;
      }
      drag.on = true;
      blockReelClick = true;
      // Touch already has implicit pointer capture on the original target.
      if (!drag.touch) {
        try {
          e.target.setPointerCapture?.(e.pointerId);
        } catch {
          /* capture is optional */
        }
      }
    }
    const now = performance.now();
    const dt = Math.max(8, now - drag.t);
    drag.v = drag.v * 0.6 + (((e.clientX - drag.x) / dt) * 1000) * 0.4;
    drag.x = e.clientX;
    drag.t = now;
    const lim = 120;
    reel.v = (lim * dx) / (Math.abs(dx) + lim);
    reel.w = 0;
    kick();
  };

  const onDragEnd = (cancel) => {
    const was = drag.on;
    const dx = drag.x - drag.x0;
    drag.id = -1;
    drag.on = false;
    if (cancel) blockReelClick = true;
    if (!was) return;
    const v = cancel ? 0 : drag.v;
    reel.to = 0;
    if (!cancel && (Math.abs(dx) > 70 || Math.abs(v) > 650)) {
      const dir = (Math.abs(v) > 650 ? -Math.sign(v) : -Math.sign(dx)) || 1;
      const buttons = desk?.querySelectorAll(REEL_CONTROLS_BUTTON);
      const btn = buttons?.[dir < 0 ? 0 : 1];
      if (btn) {
        ghostOut(dir);
        btn.click();
        reel.v = dir * 70;
        reel.w = clamp(v * 0.5, -1800, 1800);
        if (Math.sign(reel.w) === Math.sign(reel.v)) reel.w = -reel.w;
      }
    } else {
      reel.w = v * 0.3;
    }
    kick();
  };

  const onClickCapture = (e) => {
    if (blockReelClick && e.detail > 0 && e.target.closest?.(REEL_WINDOW)) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  const ghostOut = (dir) => {
    gui.turn = { at: performance.now(), dir };
    rectsDirty = true;
    if (tier !== "B") return;
    const win = desk?.querySelector(REEL_WINDOW);
    const sheet = win?.querySelector(REEL_SHEET);
    if (!win || !sheet || typeof sheet.animate !== "function") return;
    const ghost = sheet.cloneNode(true);
    ghost.removeAttribute("id");
    ghost.setAttribute("aria-hidden", "true");
    ghost.inert = true;
    ghost.classList.add("dream-gui-ghost");
    ghost.style.translate = "";
    ghost.style.rotate = "";
    ghost.style.width = `${sheet.offsetWidth}px`;
    ghost.style.height = `${sheet.offsetHeight}px`;
    win.append(ghost);
    const anim = ghost.animate(
      [
        { transform: "translateX(0)", opacity: 1 },
        { transform: `translateX(${-dir * 38}px)`, opacity: 0 },
      ],
      { duration: 420, easing: "cubic-bezier(.3,.6,.2,1)" },
    );
    const done = () => ghost.remove();
    anim.onfinish = done;
    anim.oncancel = done;
    setTimeout(done, 800);
  };

  const onControlClick = (e) => {
    if (!e.isTrusted) return;
    const ctl = e.target.closest?.(REEL_CONTROLS_BUTTON);
    if (!ctl || !desk?.contains(ctl)) return;
    const dir = /前/.test(ctl.getAttribute("aria-label") ?? "") ? -1 : 1;
    ghostOut(dir);
    reel.v = dir * 26;
    reel.w = 0;
    kick();
  };

  const syncFocusLens = (b) => {
    updateViewportRects();
    const r = b.rect;
    gui.lens.x = r.left + r.width / 2;
    gui.lens.y = r.top + r.height / 2;
    gui.lens.r = Math.max(r.width, r.height) / 2 + 12;
  };

  const onFocusIn = (e) => {
    const b = bodyOf(e.target);
    if (!b) return;
    focusEl = b.el;
    let visible = false;
    try {
      visible = e.target.matches(":focus-visible");
    } catch {
      visible = true;
    }
    keyboardFocus = visible;
    if (visible) {
      syncFocusLens(b);
      gui.lens.focus = true;
      gui.lens.on = 1;
      b.el.setAttribute("data-dream-gui-lit", "");
    }
    kick();
  };

  const onFocusOut = (e) => {
    const b = bodyOf(e.target);
    b?.el.removeAttribute("data-dream-gui-lit");
    if (b && focusEl === b.el) {
      focusEl = null;
      keyboardFocus = false;
      if (gui.lens.focus) gui.lens.on = 0;
      gui.lens.focus = false;
    }
    kick();
  };

  const onKeyDown = (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    const b = bodyOf(e.target);
    if (b && !e.repeat) {
      press(b, true);
      gui.lens.pressed = performance.now();
    }
  };

  const onKeyUp = (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    const b = bodyOf(e.target);
    if (b?.pressed) press(b, false);
  };

  const onScroll = () => {
    syncScrollCache();
    if (gui.lens.focus && focusEl) {
      const b = bodies.get(focusEl);
      if (b?.base) {
        gui.lens.x = b.base.left - pageX + b.base.width / 2;
        gui.lens.y = b.base.top - pageY + b.base.height / 2;
      }
    }
  };

  const onResize = () => {
    if (drag.touch && drag.id !== -1 && viewportWidth() !== drag.width) interruptDrag();
    rectsDirty = true;
  };

  const opts = { passive: true };
  const capture = { passive: true, capture: true };
  document.addEventListener("pointermove", onMove, opts);
  document.addEventListener("pointerdown", onDown, capture);
  document.addEventListener("pointerup", onUp, capture);
  document.addEventListener("pointercancel", onUp, capture);
  document.addEventListener("touchstart", onTouchStart, capture);
  document.addEventListener("lostpointercapture", onLostCapture, capture);
  document.addEventListener("contextmenu", interruptDrag, capture);
  document.addEventListener("visibilitychange", onVisibilityChange);
  document.documentElement?.addEventListener?.("pointerleave", onLeave, opts);
  document.addEventListener("click", onClickCapture, true);
  document.addEventListener("click", onControlClick, opts);
  document.addEventListener("focusin", onFocusIn);
  document.addEventListener("focusout", onFocusOut);
  document.addEventListener("keydown", onKeyDown);
  document.addEventListener("keyup", onKeyUp);
  addEventListener("scroll", onScroll, opts);
  addEventListener("resize", onResize, opts);
  addEventListener("blur", interruptDrag, opts);
  const mo =
    typeof MutationObserver === "undefined"
      ? null
      : new MutationObserver(() => {
          if (!desk?.isConnected) collect();
          else {
            reelSheet = desk.querySelector(REEL_SHEET) ?? null;
            rectsDirty = true;
          }
        });
  if (mo && canObserveNode(document.body)) {
    mo.observe(document.body, { childList: true, subtree: true });
  }
  collect();
  if (document.documentElement?.dataset) {
    document.documentElement.dataset.dreamGui = "on";
  }

  return () => {
    gui.active = false;
    gui.lens.on = 0;
    cancelAnimationFrame(raf);
    clearTimeout(leaveTimer);
    mo?.disconnect();
    ro?.disconnect();
    document.removeEventListener("pointermove", onMove);
    document.removeEventListener("pointerdown", onDown, true);
    document.removeEventListener("pointerup", onUp, true);
    document.removeEventListener("pointercancel", onUp, true);
    document.removeEventListener("touchstart", onTouchStart, true);
    document.removeEventListener("lostpointercapture", onLostCapture, true);
    document.removeEventListener("contextmenu", interruptDrag, true);
    document.removeEventListener("visibilitychange", onVisibilityChange);
    document.documentElement?.removeEventListener?.("pointerleave", onLeave);
    document.removeEventListener("click", onClickCapture, true);
    document.removeEventListener("click", onControlClick);
    document.removeEventListener("focusin", onFocusIn);
    document.removeEventListener("focusout", onFocusOut);
    document.removeEventListener("keydown", onKeyDown);
    document.removeEventListener("keyup", onKeyUp);
    removeEventListener("scroll", onScroll);
    removeEventListener("resize", onResize);
    removeEventListener("blur", interruptDrag);
    for (const b of bodies.values()) {
      clearStyle(b);
      b.el.removeAttribute("data-dream-gui-lit");
    }
    reelSheet?.style.removeProperty("translate");
    reelSheet?.style.removeProperty("rotate");
    if (document.documentElement?.dataset) {
      delete document.documentElement.dataset.dreamGui;
    }
  };
}
