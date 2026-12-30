import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test, { mock } from "node:test";
import postcss from "postcss";
import { REXONANCE_MOVIE_CLIPS } from "../src/lib/rexonance-movie-clips.ts";
import {
  REXONANCE_CHAPTER_EVENT,
  requestAssemblyRestart,
  watchQueuedAssemblyRestart,
  watchRexonanceMovieNavigation,
} from "../src/lib/rexonance-assembly-replay.ts";
import {
  MOVIE_DURATION_MS,
  MOVIE_FIGURE_ASPECT,
  MOVIE_IDLE_COLLAPSE_MS,
  MOVIE_LEAVE_CANCEL_EVENT,
  MOVIE_LEAVE_EVENT,
  MOVIE_LEAVE_WAIT_MS,
  MOVIE_LOAD_RETRY_DELAYS,
  MOVIE_MAX_STEP_MS,
  MOVIE_PLAY_LABELS,
  MOVIE_RESIZE_GRACE_MS,
  MOVIE_RETRY_EVENT,
  MOVIE_SCROLL_KEYS,
  MOVIE_SCROLL_TOLERANCE,
  MOVIE_SEEK_STEPS,
  MOVIE_SHOW_AT,
  MOVIE_SHOW_THRESHOLDS,
  MOVIE_WAKE_EVENT,
  MOVIE_WAKE_INTERVAL_MS,
  mountAssemblyMovie,
} from "../src/lib/assembly-movie.ts";

/* The auto transformation movie (owner, 2026-10-23: 「自動変身ムービーも速度
   調整機能付きでつけて。レクソナンスにもこの機能は実装。」): the control
   (rexonance-assembly-movie.tsx) on both runways, its controller
   (assembly-movie.ts) driving the page's scroll. These pin: the speeds, the
   pause on the reader's own input (wheel, touch, keys, a scroll of their
   own), the end on the final form, the still tiers, the markup's ARIA and
   plain Japanese, both pages' mounts, the lazy import, and the sheets. */

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const FRAME = 1000 / 60;

/* ---------------- a small DOM ---------------- */
function element(tag, attrs = {}) {
  const attributes = new Map();
  const listeners = new Map();
  const node = {
    tag,
    children: [],
    parent: null,
    textContent: "",
    disabled: false,
    tabIndex: 0,
    value: "0",
    focused: false,
    dataset: new Proxy(
      {},
      {
        get: (_, key) =>
          attributes.get(`data-${String(key).replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`),
        set: (_, key, value) => {
          attributes.set(
            `data-${String(key).replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`,
            String(value),
          );
          return true;
        },
        deleteProperty: (_, key) => {
          attributes.delete(`data-${String(key).replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`);
          return true;
        },
        has: (_, key) =>
          attributes.has(`data-${String(key).replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`),
      },
    ),
    getAttribute: (name) => attributes.get(name) ?? null,
    setAttribute: (name, value) => attributes.set(name, String(value)),
    removeAttribute: (name) => attributes.delete(name),
    hasAttribute: (name) => attributes.has(name),
    addEventListener: (type, callback) => listeners.set(type, callback),
    removeEventListener: (type) => listeners.delete(type),
    fire: (type, extra = {}) =>
      listeners.get(type)?.({
        type,
        target: node,
        currentTarget: node,
        preventDefault() {},
        ...extra,
      }),
    style: {
      props: new Map(),
      setProperty(name, value) {
        this.props.set(name, value);
      },
      removeProperty(name) {
        this.props.delete(name);
      },
    },
    focus() {
      node.focused = true;
      if (node.onFocus) node.onFocus(node);
    },
    append(...nodes) {
      for (const child of nodes) {
        child.parent = node;
        node.children.push(child);
      }
      return node;
    },
    contains(other) {
      for (let at = other; at; at = at.parent) if (at === node) return true;
      return false;
    },
    all() {
      return node.children.flatMap((child) => [child, ...child.all()]);
    },
    querySelector(selector) {
      return node.querySelectorAll(selector)[0] ?? null;
    },
    querySelectorAll(selector) {
      return node.all().filter((child) => matches(child, selector));
    },
    listeners,
  };
  for (const [name, value] of Object.entries(attrs)) attributes.set(name, String(value));
  return node;
}
function matches(node, selector) {
  if (selector === ".rzn-frame") return node.getAttribute("class") === "rzn-frame";
  if (selector === ".rzn-movie-clip") return node.getAttribute("class") === "rzn-movie-clip";
  if (selector === ".rzn-movie-play") return node.getAttribute("class") === "rzn-movie-play";
  if (selector === ".rzn-movie-restart") return node.getAttribute("class") === "rzn-movie-restart";
  if (selector === ".rzn-call") return node.getAttribute("class") === "rzn-call";
  if (selector === ".rzn-movie-mini") return node.getAttribute("class") === "rzn-movie-mini";
  if (selector === ".rzn-movie-toggle") return node.getAttribute("class") === "rzn-movie-toggle";
  if (selector === ".rzn-movie-speed-now")
    return node.getAttribute("class") === "rzn-movie-speed-now";
  if (selector === '[role="radio"]') return node.getAttribute("role") === "radio";
  if (selector === ".rzn-movie-seek input") return node.tag === "input";
  throw new Error(`unexpected selector ${selector}`);
}

/** The control's markup as the component renders it, the runway, the window. */
function environment({
  load = "ready",
  withClips = false,
  travel = 2400,
  pinTop = 62,
  top = 5000,
  viewportWidth = 1000,
  figure = { "--rzn-fig-h": "0.86", "--rzn-fig-w": "0.92", "--rzn-fig-x": "0.5", "--rzn-fig-b": "0.035" },
} = {}) {
  const runway = element("div", { class: "rzn-suitup", "data-rzn-load": load });
  // The events the movie sends the engine (wake, retry).
  const sent = [];
  runway.dispatchEvent = (event) => {
    sent.push(event.type);
    runway.listeners.get(event.type)?.(event);
    return !event.defaultPrevented;
  };
  const frame = element("div", { class: "rzn-frame" });
  runway.append(frame);
  runway.offsetHeight = travel + 800;
  frame.offsetHeight = 800;
  frame.offsetWidth = viewportWidth;
  let scrollY = 0;
  // The runway's top in the viewport follows the page's scroll.
  runway.getBoundingClientRect = () => ({ top: top - scrollY });
  const control = element("div", { class: "rzn-movie", "data-state": "idle" });
  const play = element("button", { class: "rzn-movie-play" });
  play.textContent = "再生";
  const restart = element("button", { class: "rzn-movie-restart" });
  const radios = [0.5, 1, 1.5, 2].map((speed) =>
    element("button", {
      role: "radio",
      "aria-checked": speed === 1 ? "true" : "false",
      "data-speed": speed,
    }),
  );
  const seek = element("input", { type: "range" });
  // The pill: 再生／一時停止 with the progress ring, and the speed (the toggle).
  const mini = element("button", { class: "rzn-movie-mini", "aria-label": "再生" });
  mini.disabled = true;
  const toggle = element("button", { class: "rzn-movie-toggle", "aria-expanded": "false" });
  toggle.disabled = true;
  const speedNow = element("span", { class: "rzn-movie-speed-now" });
  speedNow.textContent = "1×";
  toggle.append(speedNow);
  const clip = element("select", { class: "rzn-movie-clip" });
  if (withClips) control.append(clip);
  control.append(mini, toggle, play, restart, ...radios, seek);
  const windowListeners = new Map();
  const documentListeners = new Map();
  const frames = new Map();
  let frameId = 0;
  const scrolls = [];
  const observers = [];
  const mutations = [];
  const html = { dataset: {}, scrollHeight: 20000, clientWidth: viewportWidth };
  const document = {
    hidden: false,
    activeElement: null,
    documentElement: html,
    addEventListener: (type, callback) => documentListeners.set(type, callback),
    removeEventListener: (type) => documentListeners.delete(type),
  };
  const env = {
    document,
    innerHeight: 900,
    get scrollY() {
      return scrollY;
    },
    scrollTo: ({ top: y, behavior }) => {
      assert.equal(behavior, "instant", "the movie's scroll is never smoothed by the page");
      scrollY = Math.max(0, Math.min(y, html.scrollHeight - 900));
      scrolls.push(y);
      // The browser's scroll event for it arrives with the next frame.
      pendingScroll = true;
    },
    getComputedStyle: () => ({
      top: `${pinTop}px`,
      getPropertyValue: (name) => figure[name] ?? "",
    }),
    requestAnimationFrame: (callback) => (frames.set(++frameId, callback), frameId),
    cancelAnimationFrame: (id) => frames.delete(id),
    addEventListener: (type, callback) => windowListeners.set(type, callback),
    removeEventListener: (type) => windowListeners.delete(type),
    IntersectionObserver: class {
      constructor(callback, options) {
        this.callback = callback;
        this.options = options;
        observers.push(this);
      }
      observe(node) {
        this.target = node;
      }
      disconnect() {
        this.target = null;
      }
    },
    MutationObserver: class {
      constructor(callback) {
        this.callback = callback;
        mutations.push(this);
      }
      observe(node, options) {
        this.target = node;
        this.options = options;
      }
      disconnect() {
        this.target = null;
      }
    },
  };
  let pendingScroll = false;
  let stamp = 1000;
  /** One display frame: the page's scroll event, then the animation frame. */
  const tick = (ms = FRAME) => {
    stamp += ms;
    if (pendingScroll) {
      pendingScroll = false;
      windowListeners.get("scroll")?.({ type: "scroll" });
    }
    for (const [id, callback] of [...frames]) {
      frames.delete(id);
      callback(stamp);
    }
  };
  const progress = () => (pinTop - runway.getBoundingClientRect().top) / travel;
  const user = {
    wheel: () => windowListeners.get("wheel")?.({ type: "wheel", target: runway }),
    touch: (target = runway, y = 400) =>
      windowListeners.get("touchstart")?.({ type: "touchstart", target, touches: [{ clientX: 100, clientY: y }] }),
    // A finger moving on the page (it scrolls), or resting (a tap).
    move: (y, target = runway) =>
      windowListeners.get("touchmove")?.({ type: "touchmove", target, touches: [{ clientX: 100, clientY: y }] }),
    drag: (target = runway) => {
      windowListeners.get("touchstart")?.({ type: "touchstart", target, touches: [{ clientX: 100, clientY: 400 }] });
      windowListeners.get("touchmove")?.({ type: "touchmove", target, touches: [{ clientX: 100, clientY: 340 }] });
    },
    pointer: (target = runway) =>
      windowListeners.get("pointerdown")?.({ type: "pointerdown", target }),
    key: (key, target = runway) =>
      windowListeners.get("keydown")?.({ type: "keydown", key, target }),
    // The reader scrolls the page themselves (a scrollbar drag): the scroll
    // lands somewhere the movie did not put it.
    scroll: (y) => {
      // One scroll event for the position now (a browser coalesces).
      pendingScroll = false;
      scrollY = y;
      windowListeners.get("scroll")?.({ type: "scroll" });
    },
  };
  return {
    env,
    runway,
    frame,
    control,
    clip,
    play,
    restart,
    radios,
    seek,
    mini,
    toggle,
    speedNow,
    document,
    html,
    frames,
    scrolls,
    observers,
    mutations,
    tick,
    progress,
    user,
    travel,
    top,
    pinTop,
    scrollY: () => scrollY,
    windowListeners,
    documentListeners,
    sent,
    setLoad: (next) => {
      runway.dataset.rznLoad = next;
      for (const observer of mutations) observer.callback([]);
    },
  };
}

/* ---------------- the controller ---------------- */
test("再生 plays the suit-up from the runway's start to its end over the movie's length, scrolling the page under the frame, and ends on the final form", () => {
  const t = environment();
  const dispose = mountAssemblyMovie(t.control, t.runway, t.env);
  assert.equal(t.control.dataset.state, "idle");
  assert.equal(t.play.disabled, false, "ready: the control is live");
  assert.equal(t.control.dataset.load, "ready");
  t.play.fire("click");
  assert.equal(t.control.dataset.state, "playing");
  assert.equal(t.play.textContent, MOVIE_PLAY_LABELS.pause);
  // The first scroll puts the page at the runway's start (the frame's pin).
  assert.equal(t.scrolls[0], t.top - t.pinTop);
  // Sixty frames: a second of the movie, a 24th of the runway.
  for (let k = 0; k < 61; k += 1) t.tick();
  const after1s = t.progress();
  assert.ok(Math.abs(after1s - 1000 / MOVIE_DURATION_MS) < 0.002, `${after1s}`);
  // The frame stays pinned: the page scrolls by the runway's travel only.
  assert.ok(t.scrollY() >= t.top - t.pinTop && t.scrollY() <= t.top - t.pinTop + t.travel);
  // The seek follows.
  assert.equal(t.seek.value, String(Math.round(after1s * MOVIE_SEEK_STEPS)));
  assert.match(t.seek.getAttribute("aria-valuetext"), /^\d+%$/);
  // To the end: the movie stops on the finished suit, at the runway's end.
  for (let k = 0; k < 60 * 24 + 5 && t.control.dataset.state === "playing"; k += 1) t.tick();
  assert.equal(t.control.dataset.state, "ended");
  assert.equal(t.play.textContent, MOVIE_PLAY_LABELS.play);
  assert.ok(Math.abs(t.progress() - 1) < 1e-9, `ends on the final form (${t.progress()})`);
  assert.equal(t.frames.size, 0, "nothing runs after the end");
  // 再生 at the end plays again from the start.
  t.play.fire("click");
  assert.equal(t.control.dataset.state, "playing");
  t.tick();
  assert.ok(t.progress() < 0.01);
  dispose();
  assert.equal(t.frames.size, 0);
  assert.equal(t.windowListeners.size, 0, "every listener released");
  assert.equal(t.documentListeners.size, 0);
  assert.equal(t.control.dataset.state, "idle");
  assert.equal(t.control.dataset.shown, undefined);
});

test("Rexonance's movie is over with MAX's or ULTRA's change, and can be paused until then", () => {
  for (const id of ["assembly-runway", "far-from-assembly-runway"]) {
    const t = environment();
    t.runway.id = id;
    const dispose = mountAssemblyMovie(t.control, t.runway, t.env);
    try {
      t.observers[0].callback([{ isIntersecting: true }]);
      t.play.fire("click");
      // (The scene's own flag while the change is under way.)
      t.runway.dataset.rznChanging = "";
      for (let i = 0; i < 60 * 24 + 5; i++) t.tick();
      assert.ok(Math.abs(t.progress() - 1) < 1e-9);
      if (id !== "assembly-runway") {
        assert.equal(t.control.dataset.state, "ended", "no other page waits");
        continue;
      }
      assert.equal(t.control.dataset.state, "playing");
      t.document.hidden = true;
      t.documentListeners.get("visibilitychange")();
      assert.equal(t.control.dataset.state, "paused");
      t.document.hidden = false;
      t.documentListeners.get("visibilitychange")();
      assert.equal(t.control.dataset.state, "playing", "the form is still changing at 100%");
      t.windowListeners.get("pagehide")({ type: "pagehide", persisted: true });
      t.windowListeners.get("pageshow")({ type: "pageshow", persisted: true });
      assert.equal(t.control.dataset.state, "playing", "a cached return resumes too");
      t.play.fire("click");
      assert.equal(t.control.dataset.state, "paused");
      assert.equal(t.frames.size, 0);
      t.play.fire("click");
      assert.equal(t.control.dataset.state, "playing", "it goes on, not over again");
      t.tick();
      assert.ok(Math.abs(t.progress() - 1) < 1e-9);
      delete t.runway.dataset.rznChanging;
      t.tick();
      assert.equal(t.control.dataset.state, "ended");
      assert.equal(t.frames.size, 0);
    } finally {
      dispose();
    }
  }
});

test("Rexonance resumes where the reader scrolled back after the movie ended", () => {
  for (const action of ["wheel", "touch", "key", "scrollbar"]) {
    const t = environment();
    t.runway.id = "assembly-runway";
    const dispose = mountAssemblyMovie(t.control, t.runway, t.env);
    try {
      t.observers[0].callback([{ isIntersecting: true }]);
      t.play.fire("click");
      for (let i = 0; i < 60 * 24 + 5; i++) t.tick();
      assert.equal(t.control.dataset.state, "ended");
      const end = t.scrollY();
      t.user.scroll(end - 0.5);
      assert.equal(t.control.dataset.state, "ended", "a rounded endpoint is still the end");
      if (action === "wheel") t.user.wheel();
      if (action === "touch") t.user.drag();
      if (action === "key") t.user.key("PageUp");
      t.user.scroll(end - t.travel / 2);
      assert.equal(t.seek.getAttribute("aria-valuetext"), "50%");
      assert.equal(t.control.dataset.state, "paused", action);
      assert.equal(t.frames.size, 0, "a scrub does not start playback");
      t.mini.fire("click");
      t.tick();
      assert.equal(t.progress(), 0.5, action);
      assert.equal(t.control.dataset.state, "playing");
      t.restart.fire("click");
      assert.equal(t.progress(), 0, "最初から still restarts");
      t.seek.value = String(MOVIE_SEEK_STEPS);
      t.seek.fire("input");
      t.tick();
      t.user.scroll(end - 0.5);
      t.play.fire("click");
      assert.equal(t.progress(), 0, "再生 at the rounded end plays again");
    } finally {
      dispose();
    }
  }
});

test("the stopped Rexonance seek follows a height change with no scroll event", () => {
  const t = environment();
  t.runway.id = "assembly-runway";
  const dispose = mountAssemblyMovie(t.control, t.runway, t.env);
  try {
    t.observers[0].callback([{ isIntersecting: true }]);
    t.play.fire("click");
    for (let i = 0; i < 60 * 24 + 5; i++) t.tick();
    const before = t.scrolls.length;
    t.runway.offsetHeight += t.travel;
    t.windowListeners.get("resize")({ type: "resize" });
    assert.equal(t.seek.getAttribute("aria-valuetext"), "50%");
    assert.equal(t.seek.value, String(MOVIE_SEEK_STEPS / 2));
    assert.equal(t.control.dataset.state, "paused");
    assert.equal(t.frames.size, 0);
    assert.equal(t.scrolls.length, before, "no automatic scroll to the old position");
    t.play.fire("click");
    assert.equal(t.scrollY(), t.top - t.pinTop + t.travel);
  } finally {
    dispose();
  }
});

for (const action of ["pause", "hold seek"]) {
  test(`Rexonance keeps the movie frame across a turn without the next tick: ${action}`, () => {
    const t = environment();
    t.runway.id = "assembly-runway";
    t.control.dataset.site = "rexonance";
    const dispose = mountAssemblyMovie(t.control, t.runway, t.env);
    try {
      t.observers[0].callback([{ isIntersecting: true }]);
      t.user.scroll(t.top - t.pinTop + t.travel * 0.4);
      t.play.fire("click");
      t.tick();
      if (action === "hold seek") t.seek.fire("pointerdown");
      t.runway.offsetHeight += t.travel;
      t.windowListeners.get("resize")();
      if (action === "pause") t.play.fire("click");
      t.tick();
      const start = t.top - t.pinTop;
      const travel = t.runway.offsetHeight - t.frame.offsetHeight;
      assert.equal(t.scrollY(), start + travel * 0.4, action);
      assert.equal(t.seek.getAttribute("aria-valuetext"), "40%");
      assert.equal(t.frames.size, 0, "the turn must not restart the clock");
      const resumeAt = action === "pause" ? 0.4 : 0.55;
      if (action === "pause") t.play.fire("click");
      else {
        t.seek.value = String(Math.round(MOVIE_SEEK_STEPS * resumeAt));
        t.seek.fire("input");
        assert.equal(t.scrollY(), start + travel * resumeAt, "seek on the new runway");
        t.seek.fire("pointerup");
      }
      t.tick();
      assert.equal(t.scrollY(), start + travel * resumeAt, "resume on the same pose");
      t.tick();
      assert.ok(t.scrollY() > start + travel * resumeAt);
      t.user.drag();
      t.user.scroll(start + travel * 0.6);
      t.tick();
      assert.equal(t.scrollY(), start + travel * 0.6, "a new gesture takes over");
    } finally {
      dispose();
    }
  });
}

// The nav reserve follows the width change on the next frame. Both browsers
// move the runway down with the bar. WebKit also anchors the page scroll.
function turnWithLateNav() {
  const t = environment({ travel: 2259, pinTop: 65 });
  t.runway.id = "assembly-runway";
  t.control.dataset.site = "rexonance";
  const dispose = mountAssemblyMovie(t.control, t.runway, t.env);
  t.observers[0].callback([{ isIntersecting: true }]);
  t.user.scroll(t.top - t.pinTop + 900);
  t.play.fire("click");
  t.seek.value = String(MOVIE_SEEK_STEPS * 0.4);
  t.seek.fire("input");
  t.tick();
  t.runway.offsetHeight = 2400;
  t.frame.offsetHeight = 325;
  const settle = (anchored = false) => {
    const style = t.env.getComputedStyle;
    t.env.getComputedStyle = (element) => ({ ...style(element), top: "77px" });
    t.runway.getBoundingClientRect = () => ({ top: t.top + 12 - t.scrollY() });
    t.frame.offsetHeight = 313;
    if (anchored) t.user.scroll(t.scrollY() + 12);
  };
  return { ...t, settle, dispose };
}

for (const action of ["pause", "hold seek"]) {
  test(`Rexonance follows the late nav reserve on a turn: ${action}`, () => {
    for (const anchored of [true, false]) {
      const t = turnWithLateNav();
      try {
        if (action === "hold seek") t.seek.fire("pointerdown");
        t.windowListeners.get("resize")();
        if (action === "pause") t.play.fire("click");
        assert.equal(t.scrollY(), t.top - 65 + 2075 * 0.4);
        t.settle(anchored);
        t.tick();
        t.tick();
        assert.equal(t.scrollY(), t.top + 12 - 77 + 2087 * 0.4);
        assert.equal(t.seek.getAttribute("aria-valuetext"), "40%");
        assert.equal(t.frames.size, 0);
      } finally {
        t.dispose();
      }
    }
  });
}

test("a WebKit turn can publish its new pin after the movie's resize frame", () => {
  for (const action of ["pause", "hold", "wheel", "unchanged"]) {
    const t = turnWithLateNav();
    try {
      const nav = { getBoundingClientRect: () => ({ height: 76.9 }) };
      t.runway.closest = (selector) =>
        selector === ".rxs-page"
          ? { querySelector: (query) => (query === ".rxs-local-nav" ? nav : null) }
          : null;
      if (action === "hold") t.seek.fire("pointerdown");
      t.windowListeners.get("resize")();
      if (action !== "hold") t.play.fire("click");
      t.tick();
      const count = t.scrolls.length;
      if (action === "wheel") t.user.wheel();
      if (action !== "unchanged") t.settle(true);
      t.tick();
      assert.equal(t.frames.size, 0);
      if (action === "pause" || action === "hold") {
        assert.equal(t.scrollY(), t.top + 12 - 77 + 2087 * 0.4);
      } else {
        assert.equal(t.scrolls.length, count, action);
      }
    } finally {
      t.dispose();
    }
  }
});

test("a late nav measurement never takes the scroll back from a new action", () => {
  for (const interrupt of [
    (t) => t.user.wheel(),
    (t) => t.user.drag(),
    (t) => t.user.key("PageDown"),
    (t) => t.user.pointer(),
    (t) => t.user.scroll(t.scrollY() + 10),
    (t) => t.control.fire(REXONANCE_CHAPTER_EVENT),
    (t) => t.seek.fire("input"),
    (t) => {
      t.seek.value = String(MOVIE_SEEK_STEPS * 0.6);
      t.seek.fire("input");
    },
    (t) => {
      t.document.hidden = true;
      t.documentListeners.get("visibilitychange")();
      t.document.hidden = false;
      t.documentListeners.get("visibilitychange")();
    },
    (t) => t.windowListeners.get("pagehide")(),
    (t) => t.setLoad("static"),
    (t) => t.dispose(),
  ]) {
    const t = turnWithLateNav();
    try {
      t.windowListeners.get("resize")();
      t.play.fire("click");
      interrupt(t);
      const count = t.scrolls.length;
      t.settle();
      t.tick();
      assert.equal(t.scrolls.length, count, String(interrupt));
      assert.equal(t.frames.size, 0);
    } finally {
      t.dispose();
    }
  }
});

test("a turn only repositions an active Rexonance movie on a changed runway", () => {
  for (const action of ["move pin", "wheel", "static", "far from"]) {
    const t = environment();
    t.runway.id = action === "far from" ? "far-from-assembly-runway" : "assembly-runway";
    const dispose = mountAssemblyMovie(t.control, t.runway, t.env);
    try {
      t.observers[0].callback([{ isIntersecting: true }]);
      t.play.fire("click");
      t.tick();
      const before = t.scrolls.length;
      t.windowListeners.get("orientationchange")();
      assert.equal(t.scrolls.length, before, "the layout has not changed yet");
      if (action === "wheel") {
        t.user.wheel();
        t.user.scroll(t.scrollY() + 350);
      }
      if (action === "static") t.runway.dataset.rznLoad = "static";
      const at = t.scrollY();
      t.runway.getBoundingClientRect = () => ({ top: t.top + 120 - t.scrollY() });
      t.windowListeners.get("resize")();
      assert.equal(t.scrollY(), at + (action === "move pin" ? 120 : 0), action);
      assert.equal(t.scrolls.length, before + Number(action === "move pin"), action);
    } finally {
      dispose();
    }
  }
});

test("the speeds: 0.5×, 1×, 1.5× and 2× scale the clock, a radio group with roving focus and arrow keys", () => {
  const t = environment();
  const dispose = mountAssemblyMovie(t.control, t.runway, t.env);
  assert.deepEqual(
    t.radios.map((radio) => radio.getAttribute("aria-checked")),
    ["false", "true", "false", "false"],
  );
  assert.deepEqual(
    t.radios.map((radio) => radio.tabIndex),
    [-1, 0, -1, -1],
    "only the chosen speed is in the tab order",
  );
  const measure = (speed) => {
    const index = [0.5, 1, 1.5, 2].indexOf(speed);
    t.radios[index].fire("click");
    assert.equal(t.radios[index].getAttribute("aria-checked"), "true");
    t.restart.fire("click");
    for (let k = 0; k < 61; k += 1) t.tick();
    const q = t.progress();
    t.play.fire("click"); // pause
    return q;
  };
  const base = 1000 / MOVIE_DURATION_MS;
  for (const speed of [0.5, 1, 1.5, 2]) {
    const q = measure(speed);
    assert.ok(Math.abs(q - base * speed) < 0.002, `${speed}×: ${q} vs ${base * speed}`);
  }
  // Arrow keys move the choice and the focus; Home and End reach the ends.
  t.radios[3].fire("keydown", { key: "ArrowRight" });
  assert.equal(t.radios[0].getAttribute("aria-checked"), "true", "wraps");
  assert.ok(t.radios[0].focused);
  t.radios[0].fire("keydown", { key: "ArrowLeft" });
  assert.equal(t.radios[3].getAttribute("aria-checked"), "true");
  t.radios[3].fire("keydown", { key: "Home" });
  assert.equal(t.radios[0].getAttribute("aria-checked"), "true");
  t.radios[0].fire("keydown", { key: "End" });
  assert.equal(t.radios[3].getAttribute("aria-checked"), "true");
  assert.deepEqual(
    t.radios.map((radio) => radio.tabIndex),
    [-1, -1, -1, 0],
  );
  // A speed changed mid-movie takes effect at once.
  t.radios[1].fire("click");
  t.restart.fire("click");
  for (let k = 0; k < 31; k += 1) t.tick();
  t.radios[3].fire("click");
  for (let k = 0; k < 30; k += 1) t.tick();
  assert.ok(Math.abs(t.progress() - base * (0.5 + 1)) < 0.002, `${t.progress()}`);
  dispose();
});

test("the reader's own input pauses the movie and hands the scroll back: wheel, touch, scroll keys, a scroll of their own", () => {
  for (const [name, act] of [
    ["wheel", (t) => t.user.wheel()],
    ["touch", (t) => t.user.drag()],
    ["ArrowDown", (t) => t.user.key("ArrowDown")],
    ["PageDown", (t) => t.user.key("PageDown")],
    ["Space", (t) => t.user.key(" ")],
    ["End", (t) => t.user.key("End")],
    ["scrollbar", (t) => (t.user.scroll(t.scrollY() + 300), t.user.scroll(t.scrollY() + 300))],
  ]) {
    const t = environment();
    const dispose = mountAssemblyMovie(t.control, t.runway, t.env);
    t.play.fire("click");
    for (let k = 0; k < 20; k += 1) t.tick();
    const y = t.scrollY();
    act(t);
    assert.equal(t.control.dataset.state, "paused", name);
    assert.equal(t.play.textContent, MOVIE_PLAY_LABELS.play, name);
    const scrolled = t.scrolls.length;
    for (let k = 0; k < 10; k += 1) t.tick();
    assert.equal(t.scrolls.length, scrolled, `${name}: the movie scrolls no more`);
    if (name !== "scrollbar") assert.equal(t.scrollY(), y, `${name}: the page stays where it was`);
    // 再生 continues from where the page stands now.
    t.play.fire("click");
    assert.equal(t.control.dataset.state, "playing");
    assert.ok(Math.abs(t.scrolls.at(-1) - t.scrollY()) <= MOVIE_SCROLL_TOLERANCE, name);
    dispose();
  }
  for (const key of ["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "])
    assert.ok(MOVIE_SCROLL_KEYS.has(key), key);
});

test("Rexonance honours a chapter jump before the controller mounts and while the suit loads", () => {
  const t = environment({ load: "preparing" });
  const chapter = element("a");
  chapter.closest = () => chapter;
  const click = (extra) => t.documentListeners.get("click")({ target: chapter, button: 0, ...extra });
  let cancelled = 0;
  t.control.dataset.site = "far-from";
  watchRexonanceMovieNavigation(t.control, t.env, () => cancelled++)();
  assert.equal(t.documentListeners.size + t.windowListeners.size, 0);
  t.control.dataset.site = "rexonance";
  const stopWaiting = watchRexonanceMovieNavigation(t.control, t.env, () => cancelled++);
  for (const modifier of ["altKey", "ctrlKey", "shiftKey", "metaKey", "defaultPrevented"])
    click({ [modifier]: true });
  click({ button: 1 });
  assert.equal(cancelled, 0, "modified clicks and replay's cancelled fallback keep the request");
  click();
  assert.equal(cancelled, 1);
  stopWaiting();
  assert.equal(t.documentListeners.size + t.windowListeners.size, 0);

  const dispose = mountAssemblyMovie(t.control, t.runway, t.env);
  try {
    assert.equal(requestAssemblyRestart(t.runway), true);
    t.windowListeners.get("hashchange")();
    t.setLoad("ready");
    assert.equal(t.control.dataset.state, "idle");
    assert.equal(t.scrolls.length, 0);
  } finally {
    dispose();
  }
  assert.equal(t.documentListeners.size + t.windowListeners.size, 0);
});

test("a router chapter selection cancels a pending or active Rexonance replay without a hashchange", () => {
  const t = environment({ load: "preparing" });
  let cancelled = 0;
  t.control.dataset.site = "rexonance";
  const stopWaiting = watchQueuedAssemblyRestart(t.control, t.env, () => cancelled++);
  t.control.fire(REXONANCE_CHAPTER_EVENT);
  stopWaiting();
  assert.equal(cancelled, 1);
  assert.equal(t.control.listeners.size, 0);

  const dispose = mountAssemblyMovie(t.control, t.runway, t.env);
  try {
    requestAssemblyRestart(t.runway);
    t.control.fire(REXONANCE_CHAPTER_EVENT);
    t.setLoad("ready");
    assert.equal(t.control.dataset.state, "idle");
    assert.equal(t.scrolls.length, 0);
    requestAssemblyRestart(t.runway);
    assert.equal(t.control.dataset.state, "playing");
    t.control.fire(REXONANCE_CHAPTER_EVENT);
    assert.equal(t.control.dataset.state, "paused");
    assert.equal(t.frames.size, 0);
  } finally {
    dispose();
  }
  assert.equal(t.control.listeners.size, 0);
});

test("only page scroll gestures cancel a Rexonance restart during the controller download", () => {
  const t = environment();
  const listeners = t.windowListeners;
  let cancelled = 0;
  const stop = () => cancelled++;
  t.control.dataset.site = "far-from";
  watchQueuedAssemblyRestart(t.control, t.env, stop)();
  assert.equal(listeners.size + t.documentListeners.size, 0);
  t.control.dataset.site = "rexonance";
  const dispose = watchQueuedAssemblyRestart(t.control, t.env, stop);
  const wheel = (extra) => listeners.get("wheel")({ deltaX: 0, deltaY: -1200, ...extra });
  const touch = (clientX, clientY) => ({ clientX, clientY });
  const begin = (...touches) => listeners.get("touchstart")({ touches });
  const move = (...touches) => listeners.get("touchmove")({ touches });
  for (const key of ["ctrlKey", "altKey", "metaKey", "shiftKey", "defaultPrevented"])
    wheel({ [key]: true });
  wheel({ deltaX: 100, deltaY: 1 });
  wheel({ target: { closest: () => t.clip } });
  begin(touch(0, 0));
  move(touch(0, 10));
  move(touch(50, 20));
  begin(touch(0, 0), touch(0, 30));
  move(touch(0, 20));
  assert.equal(cancelled, 0, "zoom, native controls, taps and lateral gestures keep the request");
  assert.equal(listeners.has("scroll"), false, "layout and automatic scrolling never cancel it");
  wheel();
  assert.equal(cancelled, 1);
  begin(touch(0, 50));
  move(touch(5, 30));
  assert.equal(cancelled, 2);
  dispose();
  assert.equal(listeners.size + t.documentListeners.size, 0);
});

test("only keys scrolling the page cancel a Rexonance restart before the controller arrives", () => {
  const t = environment();
  t.control.dataset.site = "rexonance";
  let cancelled = 0;
  const dispose = watchQueuedAssemblyRestart(t.control, t.env, () => cancelled++);
  const item = (kind) => ({ closest: (selector) => selector.split(", ").includes(kind) ? {} : null });
  const press = (key, target, extra) => {
    const event = { type: "keydown", key, target, ...extra };
    t.documentListeners.get("keydown")?.(event);
    t.windowListeners.get("keydown")?.(event);
  };
  try {
    for (const modifier of ["ctrlKey", "metaKey", "altKey", "defaultPrevented"])
      press("End", t.runway, { [modifier]: true });
    for (const kind of ["select", "textarea", "input", '[role="tab"]', "dialog", "#site-side-panel"])
      press("PageDown", item(kind));
    press(" ", item("button"));
    assert.equal(cancelled, 0);
    for (const key of MOVIE_SCROLL_KEYS) press(key, item("a"));
    assert.equal(cancelled, MOVIE_SCROLL_KEYS.size);
    press(" ", item("a"), { shiftKey: true });
    assert.equal(cancelled, MOVIE_SCROLL_KEYS.size + 1);
  } finally {
    dispose();
  }
  assert.equal(t.windowListeners.size + t.documentListeners.size, 0);
});

test("page keys during the suit's retraction keep a pending replay from taking the page back", () => {
  const t = environment();
  t.control.dataset.site = "rexonance";
  let done;
  t.runway.addEventListener(MOVIE_LEAVE_EVENT, (event) => {
    event.preventDefault();
    done = event.detail.done;
  });
  const dispose = mountAssemblyMovie(t.control, t.runway, t.env);
  try {
    requestAssemblyRestart(t.runway);
    t.user.key("PageDown");
    done(true);
    assert.ok(t.sent.includes(MOVIE_LEAVE_CANCEL_EVENT));
    assert.equal(t.scrolls.length, 0);
    assert.equal(t.frames.size, 0);
  } finally {
    dispose();
  }
});

test("an unpin recorded before a new Rexonance form choice cannot cancel that choice", () => {
  for (const load of ["ready", "preparing"]) {
    const t = environment({ load });
    t.control.dataset.site = "rexonance";
    const dispose = mountAssemblyMovie(t.control, t.runway, t.env);
    try {
      const observer = t.observers[0];
      observer.callback([{ isIntersecting: true }]);
      // Focus moved to the form field above the frame. The unpin is
      // recorded, but the observer callback has not run yet.
      const pending = [{ isIntersecting: false }];
      observer.takeRecords = () => pending.splice(0);
      assert.equal(requestAssemblyRestart(t.runway), true);
      observer.callback(observer.takeRecords());
      assert.equal(t.control.dataset.shown, undefined);
      if (load === "preparing") t.setLoad("ready");
      observer.callback([{ isIntersecting: true }]);
      assert.equal(t.control.dataset.state, "playing", load);
      observer.callback([{ isIntersecting: false }]);
      assert.equal(t.control.dataset.state, "idle", "a later unpin still releases playback");
      assert.equal(t.frames.size, 0);
    } finally {
      dispose();
    }
  }
});

test("a form waiting for the scene survives only an unpin that had already happened", () => {
  for (const top of [522, 62]) {
    const t = environment({ load: "preparing" });
    t.control.dataset.site = "rexonance";
    const dispose = mountAssemblyMovie(t.control, t.runway, t.env);
    try {
      const observer = t.observers[0];
      observer.callback([{ isIntersecting: true }]);
      observer.takeRecords = () => [];
      t.frame.getBoundingClientRect = () => ({ top, bottom: top + 800, height: 800 });
      requestAssemblyRestart(t.runway);
      observer.callback([{ isIntersecting: false }]);
      t.setLoad("ready");
      assert.equal(t.control.dataset.state, top === 522 ? "playing" : "idle");
      assert.equal(t.scrolls.length, top === 522 ? 1 : 0);
    } finally {
      dispose();
    }
  }
});

test("Rexonance only releases the movie's scroll when Tab actually moves focus outside it", () => {
  const t = environment();
  t.control.dataset.site = "rexonance";
  const dispose = mountAssemblyMovie(t.control, t.runway, t.env);
  const link = element("a");
  const tab = (target, extra) => {
    t.documentListeners.get("keydown")({ type: "keydown", key: "Tab", ...extra });
    t.documentListeners.get("focusin")({ target });
    t.documentListeners.get("keyup")({ type: "keyup", key: "Tab" });
  };
  try {
    for (const extra of [{}, { shiftKey: true }, { altKey: true }]) {
      requestAssemblyRestart(t.runway);
      tab(t.seek, extra);
      tab(link, { ctrlKey: true });
      tab(link, { metaKey: true });
      tab(link, { defaultPrevented: true });
      t.documentListeners.get("focusin")({ target: link });
      assert.equal(t.control.dataset.state, "playing");
      tab(link, extra);
      assert.equal(t.control.dataset.state, "paused");
      const held = t.scrolls.length;
      t.tick();
      assert.equal(t.scrolls.length, held);
    }
  } finally {
    dispose();
  }
});

test("a key that is not the page's scroll keeps the movie playing: shortcuts, a field's own keys, Space on a button", () => {
  // An element outside the control, as the page's own (`closest` answers
  // for the selectors that name its kind).
  const outside = (...kinds) => ({
    parent: null,
    closest: (selector) => (kinds.some((kind) => selector.split(", ").includes(kind)) ? {} : null),
  });
  const press = (t, key, target, modifiers = {}) =>
    t.windowListeners.get("keydown")?.({ type: "keydown", key, target, ...modifiers });
  const t = environment();
  const dispose = mountAssemblyMovie(t.control, t.runway, t.env);
  t.play.fire("click");
  for (let k = 0; k < 20; k += 1) t.tick();
  const button = outside("button");
  const field = outside("input");
  for (const [name, act] of [
    ["Ctrl+End", () => press(t, "End", t.runway, { ctrlKey: true })],
    ["⌘+ArrowDown", () => press(t, "ArrowDown", t.runway, { metaKey: true })],
    ["Alt+ArrowUp", () => press(t, "ArrowUp", t.runway, { altKey: true })],
    ["Space on a button", () => press(t, " ", button)],
    ["Space in a field", () => press(t, " ", field)],
    ["End in a field", () => press(t, "End", field)],
    ["ArrowDown in a list", () => press(t, "ArrowDown", outside("select"))],
    ["Space in a text area", () => press(t, " ", outside("textarea"))],
  ]) {
    act();
    assert.equal(t.control.dataset.state, "playing", name);
  }
  // The page's own scroll keys still pause it: Shift+Space, and an arrow
  // with a button focused (the button takes only Space; the page scrolls).
  press(t, " ", t.runway, { shiftKey: true });
  assert.equal(t.control.dataset.state, "paused");
  t.play.fire("click");
  assert.equal(t.control.dataset.state, "playing");
  press(t, "ArrowDown", button);
  assert.equal(t.control.dataset.state, "paused");
  dispose();
});

test("input on the control itself is not a scroll: keys and touches inside it, and its own scrolls, keep the movie playing", () => {
  const t = environment();
  const dispose = mountAssemblyMovie(t.control, t.runway, t.env);
  t.play.fire("click");
  for (let k = 0; k < 20; k += 1) t.tick();
  t.user.key(" ", t.play);
  t.user.key("ArrowRight", t.radios[1]);
  t.user.touch(t.seek);
  assert.equal(t.control.dataset.state, "playing");
  // The movie's own scroll events (each frame's) are not the reader's, and
  // one stray scroll (a smooth scroll ending, a layout settling) is not either.
  for (let k = 0; k < 30; k += 1) t.tick();
  t.user.scroll(t.scrollY() + 40);
  t.tick();
  t.tick();
  assert.equal(t.control.dataset.state, "playing");
  // A seek mid-movie jumps the page and plays on from there.
  t.seek.value = String(MOVIE_SEEK_STEPS / 2);
  t.seek.fire("input");
  t.tick();
  assert.equal(t.control.dataset.state, "playing");
  assert.ok(Math.abs(t.progress() - 0.5) < 0.01, `${t.progress()}`);
  assert.equal(t.seek.getAttribute("aria-valuetext"), "50%");
  // 最初から: from the runway's start, playing.
  t.restart.fire("click");
  t.tick();
  assert.ok(t.progress() < 0.01);
  assert.equal(t.control.dataset.state, "playing");
  // A hidden page pauses.
  t.env.document.hidden = true;
  t.documentListeners.get("visibilitychange")();
  assert.equal(t.control.dataset.state, "paused");
  dispose();
});

test("holding a playing scrubber keeps the exact frame until the pointer leaves", () => {
  const t = environment();
  const dispose = mountAssemblyMovie(t.control, t.runway, t.env);
  t.play.fire("click");
  t.tick();
  t.seek.fire("pointerdown");
  t.seek.value = String(MOVIE_SEEK_STEPS * 0.4);
  t.seek.fire("input");
  const held = t.scrollY();
  for (let frame = 0; frame < 90; frame++) t.tick();
  assert.equal(t.scrollY(), held);
  assert.equal(t.control.dataset.state, "playing");
  t.seek.fire("lostpointercapture");
  t.tick();
  t.tick();
  assert.ok(t.scrollY() > held);
  dispose();
});

test("the movie yields to a native vertical pan that starts on the scrubber", () => {
  const t = environment();
  const getComputedStyle = t.env.getComputedStyle;
  t.env.getComputedStyle = (node) => node === t.seek
    ? { touchAction: "pan-y pinch-zoom" }
    : getComputedStyle(node);
  const dispose = mountAssemblyMovie(t.control, t.runway, t.env);
  t.play.fire("click");
  t.tick();
  t.seek.fire("pointerdown", { pointerType: "touch", isPrimary: true });
  t.seek.fire("pointercancel", { pointerType: "touch", isPrimary: true });
  t.seek.fire("lostpointercapture");
  assert.equal(t.control.dataset.state, "paused");
  const scrollCount = t.scrolls.length;
  t.user.scroll(t.scrollY() + 80);
  t.tick();
  t.tick();
  assert.equal(t.scrolls.length, scrollCount, "the next movie frame cannot take back the page");
  dispose();
});

test("a second finger ending first keeps the scrubber held until the native pinch cancels the primary pointer", () => {
  const t = environment();
  const getComputedStyle = t.env.getComputedStyle;
  t.env.getComputedStyle = (node) => node === t.seek
    ? { touchAction: "pan-y pinch-zoom" }
    : getComputedStyle(node);
  const dispose = mountAssemblyMovie(t.control, t.runway, t.env);
  t.play.fire("click");
  t.tick();
  const primary = { pointerType: "touch", isPrimary: true };
  const secondary = { pointerType: "touch", isPrimary: false };
  t.seek.fire("pointerdown", primary);
  t.seek.fire("pointerdown", secondary);
  const held = t.scrollY();
  for (const event of ["pointerup", "pointercancel", "lostpointercapture"]) {
    t.seek.fire(event, secondary);
    t.tick();
    t.tick();
    assert.equal(t.scrollY(), held, `${event} from the second finger leaves the first in charge`);
  }
  t.seek.fire("pointercancel", primary);
  assert.equal(t.control.dataset.state, "paused");
  t.tick();
  t.tick();
  assert.equal(t.scrollY(), held, "the film cannot move the page during the pinch");
  dispose();
});

test("the control shows while the frame is pinned, is live before the scene is ready (a 再生 waits for it), and the still tiers hide it", () => {
  const t = environment({ load: "waiting" });
  // (The markup's buttons are disabled until the controller is here.)
  for (const radio of t.radios) radio.disabled = true;
  const dispose = mountAssemblyMovie(t.control, t.runway, t.env);
  assert.equal(t.play.disabled, false, "never a dead button: live once the controller is here");
  assert.equal(t.restart.disabled, false);
  assert.equal(t.seek.disabled, false);
  assert.ok(t.radios.every((radio) => !radio.disabled), "the speeds too");
  assert.equal(t.control.dataset.load, "waiting");
  assert.equal(t.control.dataset.tier, "motion");
  // Mounted at idle, far from the runway: no speculative preparation…
  assert.deepEqual(t.sent, [], "nothing is asked of the engine before the runway is here");
  t.play.fire("click");
  assert.equal(t.control.dataset.state, "loading", "queued until the scene is ready");
  assert.equal(t.scrolls.length, 0, "nothing scrolls before the scene is ready");
  // Dropped by the frame unpinning (below); first, shown.
  const [observer] = t.observers;
  assert.equal(observer.target, t.frame);
  assert.deepEqual(observer.options, { threshold: [...MOVIE_SHOW_THRESHOLDS] });
  assert.ok(MOVIE_SHOW_THRESHOLDS.includes(MOVIE_SHOW_AT));
  t.sent.length = 0;
  observer.callback([{ isIntersecting: true }]);
  assert.equal(t.control.dataset.shown, "true");
  // …in view, the scene is asked to prepare now.
  assert.deepEqual(t.sent, [MOVIE_WAKE_EVENT]);
  observer.callback([{ isIntersecting: false }]);
  assert.equal(t.control.dataset.shown, undefined);
  observer.callback([{ isIntersecting: true }]);
  // The frame unpinned mid-movie: the movie's turn is over (the control
  // reads idle; on phones it returns to the page).
  t.setLoad("ready");
  t.play.fire("click");
  assert.equal(t.control.dataset.state, "playing");
  observer.callback([{ isIntersecting: false }]);
  assert.equal(t.control.dataset.state, "idle");
  assert.equal(t.play.textContent, MOVIE_PLAY_LABELS.play);
  assert.equal(t.frames.size, 0);
  observer.callback([{ isIntersecting: true }]);
  t.setLoad("waiting");
  // Ready: the control is live.
  t.setLoad("ready");
  assert.equal(t.play.disabled, false);
  t.play.fire("click");
  assert.equal(t.control.dataset.state, "playing");
  // Reduced motion (or economy, forced colours) takes the scene away mid-movie:
  // the control pauses and reads static, the still tier — the sheets hide it.
  t.setLoad("static");
  assert.equal(t.control.dataset.state, "paused");
  assert.equal(t.control.dataset.load, "static");
  assert.equal(t.control.dataset.tier, "still");
  assert.equal(t.play.disabled, true);
  assert.ok(t.radios.every((radio) => radio.disabled));
  dispose();
});

/* ---------------- the markup and the pages ---------------- */
test("the control's markup: a named group, 再生／一時停止 and 最初から, the speed as a radio group, the seek with a name", () => {
  const source = read("src/components/rexonance-saga/rexonance-assembly-movie.tsx");
  assert.match(source, /<div\s+ref=\{ref\}\s+className="rzn-movie"/);
  assert.doesNotMatch(source, /rzn-movie-dock/, "no dock: the control is a fixed layer");
  assert.match(source, /role="group"\s+aria-label="自動変身ムービー"/);
  // The pill: 再生／一時停止 (a named button), and the speed that opens the
  // sheet (aria-expanded, aria-controls the sheet, the speed in its name).
  assert.match(source, /className="rzn-movie-mini" aria-label="再生" disabled/);
  assert.match(source, /className="rzn-movie-toggle"\s+aria-expanded="false"\s+aria-controls=\{sheetId\}/);
  assert.match(source, /`速度 \$\{ASSEMBLY_MOVIE_DEFAULT_SPEED\}× と操作`/);
  assert.match(source, /`工程と速度 \$\{ASSEMBLY_MOVIE_DEFAULT_SPEED\}×`/);
  assert.match(source, /className="rzn-movie-phase-label" aria-hidden="true">工程/);
  assert.match(source, /const sheetId = useId\(\);/);
  assert.match(source, /className="rzn-movie-sheet" id=\{sheetId\}/);
  assert.match(source, /className="rzn-movie-speed-now" aria-hidden="true"/);
  assert.match(source, /className="rzn-movie-chevron" aria-hidden="true"/);
  assert.match(source, /className="rzn-movie-play" disabled>\s*再生\s*</);
  assert.match(source, /className="rzn-movie-restart" disabled>\s*最初から\s*</);
  assert.match(source, /role="radiogroup" aria-label="速度"/);
  assert.match(source, /role="radio"/);
  assert.match(source, /aria-checked=\{speed === ASSEMBLY_MOVIE_DEFAULT_SPEED\}/);
  assert.match(source, /tabIndex=\{speed === ASSEMBLY_MOVIE_DEFAULT_SPEED \? 0 : -1\}/);
  // Every button waits for the controller: a radio focused before it (the
  // control shows on focus) is never one that does nothing.
  assert.match(source, /data-speed=\{speed\}[\s\S]{0,200}?\n\s*disabled\n\s*>/);
  assert.match(source, /aria-label=\{`\$\{speed\}倍速`\}/);
  assert.match(source, /ASSEMBLY_MOVIE_SPEEDS = Object\.freeze\(\[0\.5, 1, 1\.5, 2\] as const\)/);
  assert.match(source, /<span className="rzn-movie-sr">位置<\/span>/);
  assert.match(source, /type="range"[\s\S]*?aria-valuetext="0%"/);
  assert.equal(MOVIE_PLAY_LABELS.play, "再生");
  assert.equal(MOVIE_PLAY_LABELS.pause, "一時停止");
  // No kanji form names anywhere in the control (the FAR FROM page names
  // forms in katakana only); the kicker is decorative.
  assert.doesNotMatch(source, /標準|最大|超|形態名/);
  assert.match(source, /className="rzn-movie-kicker" aria-hidden="true"/);
  // Lazy: the controller's chunk is imported once the page is idle.
  assert.match(source, /import\("@\/lib\/assembly-movie"\)/);
  assert.match(source, /requestIdleCallback\(start, \{ timeout: 2500 \}\)/);
  assert.doesNotMatch(
    source,
    /^import .*assembly-movie"/m,
    "never a static import of the controller",
  );
});

test("both runways carry the control, between the guide and the hidden runway", () => {
  const rexonance = read("src/components/rexonance-saga/rexonance-saga.tsx");
  assert.match(rexonance, /import \{ AssemblyMovie \} from "\.\/rexonance-assembly-movie";/);
  assert.match(
    rexonance,
    /<RexonanceAssemblyGuide\s+runwayRef=\{runwayRef\}\s+calls=\{REXONANCE_ENTRY_CALLS\}\s+formPicker=\{[\s\S]*?\}\s*\/>[\s\S]*?<AssemblyMovie runwayRef=\{runwayRef\} site="rexonance" clips=\{REXONANCE_MOVIE_CLIPS\[stage\]\} \/>\s*<div\s+ref=\{runwayRef\}\s+className="rzn-suitup"\s+aria-hidden="true"/,
  );
  const farFrom = read("src/components/far-from-saga/far-from-suitup.tsx");
  assert.match(
    farFrom,
    /import \{ AssemblyMovie \} from "@\/components\/rexonance-saga\/rexonance-assembly-movie";/,
  );
  assert.match(
    farFrom,
    /<FarFromAssemblyGuide runwayRef=\{runwayRef\} \/>[\s\S]*?<AssemblyMovie runwayRef=\{runwayRef\} site="far-from" \/>\s*<div\s+ref=\{runwayRef\}\s+className="ffs-runway rzn-suitup"\s+aria-hidden="true"/,
  );
  // The movie's length and the controller's scroll contract.
  assert.equal(MOVIE_DURATION_MS, 24000);
  const controller = read("src/lib/assembly-movie.ts");
  assert.match(controller, /behavior: "instant"/);
  assert.match(
    controller,
    /environment\.addEventListener\("wheel", onWheel, \{ passive: true \}\)/,
  );
  assert.match(
    controller,
    /environment\.addEventListener\("touchstart", onTouch, \{ passive: true \}\)/,
  );
  assert.match(
    controller,
    /environment\.addEventListener\("scroll", onScroll, \{ passive: true \}\)/,
  );
});

/* ---------------- the pill and the sheet's opening ---------------- */
/* The control stays clear of the figure's body (owner, 2026-10-23: 「速度調整
   インターフェースが全身にかぶらない様にスマホでは展開式にして、iPadなどでは
   工夫して」): a pill (再生／一時停止 with a progress ring, and the speed) opens
   the sheet; the sheet closes after a choice, a few seconds idle, a scroll or a
   touch outside, Escape, focus leaving, or the frame unpinning. */
function pillEnvironment(options) {
  const t = environment(options);
  const dispose = mountAssemblyMovie(t.control, t.runway, t.env);
  t.toggle.onFocus = (node) => {
    t.document.activeElement = node;
  };
  const [observer] = t.observers;
  observer.callback([{ isIntersecting: true }]);
  const isOpen = () => t.control.dataset.open === "true";
  return { ...t, dispose, observer, isOpen };
}

test("the pill: the speed button opens and closes the sheet with aria-expanded; the toggle is live as soon as the controller mounts", () => {
  const t = pillEnvironment({ load: "waiting" });
  assert.equal(t.toggle.disabled, false, "the toggle needs only the controller");
  assert.equal(t.mini.disabled, false, "再生 is live too: pressed early, it waits for the scene");
  assert.equal(t.toggle.getAttribute("aria-expanded"), "false");
  assert.equal(t.isOpen(), false);
  t.toggle.fire("click");
  assert.equal(t.isOpen(), true);
  assert.equal(t.toggle.getAttribute("aria-expanded"), "true");
  t.toggle.fire("click");
  assert.equal(t.isOpen(), false);
  assert.equal(t.toggle.getAttribute("aria-expanded"), "false");
  t.setLoad("ready");
  assert.equal(t.mini.disabled, false);
  t.dispose();
  assert.equal(t.toggle.getAttribute("aria-expanded"), "false");
  assert.equal(t.control.dataset.open, undefined);
});

test("the pill's 再生／一時停止 plays and pauses like the sheet's, its label follows, and its ring follows the movie", () => {
  const t = pillEnvironment();
  assert.equal(t.mini.getAttribute("aria-label"), MOVIE_PLAY_LABELS.play);
  t.mini.fire("click");
  assert.equal(t.control.dataset.state, "playing");
  assert.equal(t.mini.getAttribute("aria-label"), MOVIE_PLAY_LABELS.pause);
  for (let k = 0; k < 61; k += 1) t.tick();
  const ring = Number(t.control.style.props.get("--rzn-movie-p"));
  assert.ok(Math.abs(ring - (100 * 1000) / MOVIE_DURATION_MS) < 0.5, `ring ${ring}`);
  t.mini.fire("click");
  assert.equal(t.control.dataset.state, "paused");
  assert.equal(t.mini.getAttribute("aria-label"), MOVIE_PLAY_LABELS.play);
  t.dispose();
});

test("the speed shows on the pill: its text and its name follow the choice, and a choice closes the sheet", () => {
  const t = pillEnvironment();
  assert.equal(t.speedNow.textContent, "1×");
  for (const [index, speed] of [0.5, 1, 1.5, 2].entries()) {
    t.toggle.fire("click");
    assert.equal(t.isOpen(), true);
    t.radios[index].fire("click");
    assert.equal(t.isOpen(), false, `a choice (${speed}×) closes the sheet`);
    assert.equal(t.speedNow.textContent, `${speed}×`);
    assert.equal(t.toggle.getAttribute("aria-label"), `速度 ${speed}× と操作`);
  }
  // Arrow keys within the speed group are navigation, not a choice: the sheet stays.
  t.toggle.fire("click");
  t.radios[3].fire("keydown", { key: "ArrowLeft" });
  assert.equal(t.isOpen(), true);
  assert.equal(t.speedNow.textContent, "1.5×");
  t.dispose();
});

test("最初から and 再生 in the sheet close it too, and move the focus back to the toggle", () => {
  const t = pillEnvironment();
  t.toggle.fire("click");
  t.document.activeElement = t.restart;
  t.restart.fire("click");
  assert.equal(t.isOpen(), false);
  assert.equal(t.control.dataset.state, "playing");
  assert.equal(t.toggle.focused, true, "focus leaves the closing sheet for the toggle");
  t.toggle.focused = false;
  t.toggle.fire("click");
  t.document.activeElement = t.play;
  t.play.fire("click");
  assert.equal(t.isOpen(), false);
  assert.equal(t.control.dataset.state, "paused");
  assert.equal(t.toggle.focused, true);
  t.dispose();
});

test("the sheet closes after a few seconds untouched; touching it restarts the wait; a keyboard user's open sheet waits for them", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    assert.equal(MOVIE_IDLE_COLLAPSE_MS, 4000);
    const t = pillEnvironment();
    t.toggle.fire("click");
    mock.timers.tick(MOVIE_IDLE_COLLAPSE_MS - 1);
    assert.equal(t.isOpen(), true);
    mock.timers.tick(1);
    assert.equal(t.isOpen(), false, "closed after the idle wait");
    // Touching the sheet restarts the wait.
    t.toggle.fire("click");
    mock.timers.tick(3000);
    t.control.fire("pointerdown");
    mock.timers.tick(3000);
    assert.equal(t.isOpen(), true);
    mock.timers.tick(1000);
    assert.equal(t.isOpen(), false);
    // So does a change on the seek (an input event bubbling to the control).
    t.toggle.fire("click");
    mock.timers.tick(3500);
    t.control.fire("input");
    mock.timers.tick(3500);
    assert.equal(t.isOpen(), true);
    mock.timers.tick(500);
    assert.equal(t.isOpen(), false);
    // A keyboard user (focus inside, last input a key) is not timed out.
    t.toggle.fire("click");
    t.document.activeElement = t.radios[1];
    t.control.fire("keydown", { key: "ArrowRight" });
    mock.timers.tick(MOVIE_IDLE_COLLAPSE_MS * 3);
    assert.equal(t.isOpen(), true, "waits for the keyboard user");
    // Escape closes it and gives the focus to the toggle.
    t.control.fire("keydown", { key: "Escape" });
    assert.equal(t.isOpen(), false);
    assert.equal(t.toggle.focused, true);
    // The seek being dragged is not idle.
    t.toggle.fire("click");
    t.control.fire("pointerdown");
    t.seek.fire("pointerdown");
    mock.timers.tick(MOVIE_IDLE_COLLAPSE_MS * 2);
    assert.equal(t.isOpen(), true, "not while the seek is held");
    t.seek.fire("pointerup");
    mock.timers.tick(MOVIE_IDLE_COLLAPSE_MS);
    assert.equal(t.isOpen(), false);
    // Disposing leaves no timer behind.
    t.toggle.fire("click");
    t.dispose();
    mock.timers.tick(MOVIE_IDLE_COLLAPSE_MS * 2);
    assert.equal(t.control.dataset.open, undefined);
  } finally {
    mock.timers.reset();
  }
});

test("the sheet closes on the reader's own scroll, wheel, a touch or press outside, focus leaving, and the frame unpinning — not on the movie's own scrolling or a touch inside", () => {
  const t = pillEnvironment();
  const open = () => {
    if (!t.isOpen()) t.toggle.fire("click");
    assert.equal(t.isOpen(), true);
  };
  // The page above settles and the browser keeps the content in place
  // (scroll anchoring): the runway stands where it stood — not the reader.
  open();
  const rect = t.runway.getBoundingClientRect;
  const standing = rect().top;
  const y0 = t.scrollY();
  t.runway.getBoundingClientRect = () => ({ top: standing });
  t.user.scroll(y0 + 300);
  assert.equal(t.isOpen(), true, "a scroll that leaves the content where it was is the layout's");
  t.runway.getBoundingClientRect = () => ({ top: standing + y0 + 300 - t.scrollY() });
  // The reader scrolls the page themselves.
  t.user.scroll(1234);
  assert.equal(t.isOpen(), false, "a scroll of the reader's own");
  // The movie's own scrolling (and the seek's) does not close it.
  open();
  t.seek.value = "80";
  t.seek.fire("input");
  t.tick();
  assert.equal(t.isOpen(), true, "the seek's scroll is the control's own");
  t.play.fire("click");
  open();
  for (let k = 0; k < 5; k += 1) t.tick();
  assert.equal(t.isOpen(), true, "the movie's frames are not the reader's scroll");
  t.user.wheel();
  assert.equal(t.isOpen(), false, "the wheel");
  assert.equal(t.control.dataset.state, "paused");
  open();
  t.user.touch(t.play);
  assert.equal(t.isOpen(), true, "a touch inside the control");
  t.user.touch(t.runway);
  assert.equal(t.isOpen(), false, "a touch outside");
  open();
  t.user.pointer(t.seek);
  assert.equal(t.isOpen(), true, "a press inside the control");
  t.user.pointer(t.runway);
  assert.equal(t.isOpen(), false, "a press outside");
  open();
  t.control.fire("focusout", { relatedTarget: t.play });
  assert.equal(t.isOpen(), true, "focus moving within the control");
  t.control.fire("focusout", { relatedTarget: t.runway });
  assert.equal(t.isOpen(), false, "focus leaving");
  open();
  t.observer.callback([{ isIntersecting: false }]);
  assert.equal(t.isOpen(), false, "the frame unpinned");
  t.dispose();
});

test("the controller measures the room beside the figure from the frame's --rzn-fig-* box, for the sheet's width and the rail's place", () => {
  const figure = { "--rzn-fig-h": "0.86", "--rzn-fig-w": "0.92", "--rzn-fig-x": "0.5", "--rzn-fig-b": "0.035" };
  const t = pillEnvironment({ figure, viewportWidth: 1000 });
  const prop = (name) => t.control.style.props.get(name);
  // Desktop tier: the height is fig-h of the frame's (800), the width follows
  // the picture's aspect, centred; the sides are what is left.
  const figH = Math.min(800 * 0.86, 1000 * 0.92 * MOVIE_FIGURE_ASPECT);
  const figW = figH / MOVIE_FIGURE_ASPECT;
  const left = 500 - figW / 2;
  assert.equal(prop("--mc-left-room"), `${Math.round(left)}px`);
  assert.equal(prop("--mc-right-room"), `${Math.round(1000 - left - figW)}px`);
  assert.equal(prop("--mc-fig-top"), `${Math.round(62 + 800 * (1 - 0.035) - figH)}px`);
  // The stacked tier (phones, portrait tablets) on resize: a shorter figure
  // that stands higher, with wider columns.
  Object.assign(figure, { "--rzn-fig-h": "0.58", "--rzn-fig-b": "0.17" });
  t.windowListeners.get("resize")({ type: "resize" });
  const stacked = 800 * 0.58;
  const stackedLeft = 500 - stacked / MOVIE_FIGURE_ASPECT / 2;
  assert.equal(prop("--mc-left-room"), `${Math.round(stackedLeft)}px`);
  assert.equal(prop("--mc-fig-top"), `${Math.round(62 + 800 * 0.83 - stacked)}px`);
  assert.ok(Number.parseFloat(prop("--mc-left-room")) > left, "the stacked figure leaves more room");
  // The HUD's call: the rail of the stacked tiers starts below its foot.
  assert.equal(prop("--mc-call-bottom"), undefined, "no call, no measure");
  const call = element("div", { class: "rzn-call" });
  call.getBoundingClientRect = () => ({ bottom: 233.4 });
  t.runway.append(call);
  t.windowListeners.get("resize")({ type: "resize" });
  assert.equal(prop("--mc-call-bottom"), "233px");
  // A box that cannot be read leaves the last room (and never throws).
  figure["--rzn-fig-h"] = "";
  t.windowListeners.get("resize")({ type: "resize" });
  assert.equal(prop("--mc-left-room"), `${Math.round(stackedLeft)}px`);
  t.dispose();
});

/* ---------------- the placement rules ---------------- */
function rulesOf(css) {
  const root = postcss.parse(css);
  const out = [];
  root.walkRules((rule) => {
    const at = rule.parent?.type === "atrule" ? `@${rule.parent.name} ${rule.parent.params}` : "";
    const decls = {};
    rule.walkDecls((d) => {
      decls[d.prop] = d.value.replace(/\s+/g, " ");
    });
    out.push({ at, selectors: rule.selectors.map((s) => s.replace(/\s+/g, " ")), decls });
  });
  return out;
}
const hasSel = (rule, part) => rule.selectors.some((s) => s.endsWith(part));
const ruleFor = (rules, part, at = "") => {
  const found = rules.filter((rule) => rule.at === at && rule.selectors.some((s) => s.endsWith(part)));
  assert.ok(found.length > 0, `a rule for ${part} ${at}`);
  return Object.assign({}, ...found.map((rule) => rule.decls));
};

test("portrait phone playback panels keep both actions and four speed targets on separate rows", () => {
  const rules = rulesOf(read("src/styles-assembly-movie.css"));
  const phone = "@media (max-width: 479.98px) and (orientation: portrait)";
  const row = ruleFor(rules, ".rzn-movie-row", phone);
  const speeds = ruleFor(rules, ".rzn-movie-speeds", phone);
  assert.equal(row["grid-template-columns"], "repeat(2, minmax(0, 1fr))");
  assert.equal(speeds["grid-column"], "1 / -1");
  assert.equal(speeds["grid-template-columns"], "repeat(4, minmax(0, 1fr))");
  for (const selector of [".rzn-movie-row > button", ".rzn-movie-speeds > button"]) {
    assert.equal(ruleFor(rules, selector, phone)["min-height"], "44px");
  }
  assert.equal(ruleFor(rules, ".rzn-movie-seek > input", phone).height, "44px");
});

test("a coarse-only phone or tablet gets native slider gestures and 44px movie controls", () => {
  const rules = rulesOf(read("src/styles-assembly-movie.css"));
  const touch = "@media (any-pointer: coarse)";
  assert.equal(ruleFor(rules, ".rzn-movie", touch)["--mc-pill"], "46px", "44px remains inside the pill border");
  const seek = ruleFor(rules, ".rzn-movie-seek > input", touch);
  assert.equal(seek["min-block-size"], "44px");
  assert.equal(seek["touch-action"], "pan-y pinch-zoom");
  const buttons = ruleFor(rules, ":is(.rzn-movie-toggle, .rzn-movie-row > button, .rzn-movie-speeds > button, .rzn-movie-clip)", touch);
  assert.equal(buttons["min-inline-size"], "44px");
  assert.equal(buttons["min-block-size"], "44px");
});

test("placement rules: a click-through fixed layer; the sheet docked beside the figure; the pill only where the sheet would stand over it", () => {
  const css = read("src/styles-assembly-movie.css");
  const rules = rulesOf(css);
  const layer = ruleFor(rules, ".rzn-movie");
  assert.equal(layer.position, "fixed");
  assert.equal(layer.inset, "0");
  assert.equal(layer["pointer-events"], "none");
  assert.equal(layer.visibility, "hidden");
  assert.equal(ruleFor(rules, ".rzn-movie > *")["pointer-events"], "auto");
  // Shown while the frame is pinned or the control holds the keyboard's focus:
  // a click or a tap on it must not keep it over the page further down.
  assert.ok(rules.some((rule) => rule.selectors.some((s) => s.endsWith(".rzn-movie[data-shown]")) && rule.selectors.some((s) => s.endsWith(".rzn-movie:has(:focus-visible)")) && rule.decls.visibility === "visible"));
  // Docked by default: the column left of the figure, the foot of the screen.
  const docked = ruleFor(rules, ".rzn-movie .rzn-movie-sheet");
  assert.equal(docked.position, "absolute");
  assert.match(docked.left, /var\(--mc-gutter\)/);
  assert.match(docked.bottom, /env\(safe-area-inset-bottom|var\(--mc-safe-bottom\)/);
  assert.match(docked.width, /clamp\(300px, calc\(var\(--mc-left-room, 33vw\) - 2 \* var\(--mc-gutter\) - 8px\), 560px\)/);
  assert.equal(ruleFor(rules, ".rzn-movie .rzn-movie-pill").position, "absolute");
  const pillBase = rules.find((rule) => rule.at === "" && hasSel(rule, ".rzn-movie .rzn-movie-pill") && rule.decls.display === "none");
  assert.ok(pillBase, "no pill on the docked layout");
  // The pill layouts: phones, tablets, short windows, tall narrow windows.
  const compact = "@media (max-width: 1099.98px), (max-height: 820px), (max-aspect-ratio: 13/10)";
  assert.equal(ruleFor(rules, ".rzn-movie .rzn-movie-pill", compact).display, "flex");
  const sheetCompact = ruleFor(rules, ".rzn-movie .rzn-movie-sheet", compact);
  assert.equal(sheetCompact.display, "none", "the sheet is closed until the pill opens it");
  assert.match(sheetCompact.bottom, /var\(--mc-pill\)/, "above the pill");
  assert.match(sheetCompact.width, /var\(--mc-left-room, 33vw\)/);
  assert.equal(ruleFor(rules, ".rzn-movie[data-open] .rzn-movie-sheet", compact).display, "grid");
  // Stacked layouts: the pill bottom-right; the sheet a rail right of the figure.
  const stacked = "@media (max-width: 760px), (max-width: 1099.98px) and (orientation: portrait)";
  const pillRight = ruleFor(rules, ".rzn-movie .rzn-movie-pill", stacked);
  assert.match(pillRight.right, /var\(--mc-gutter\)/);
  assert.equal(pillRight.left, "auto");
  const rail = ruleFor(rules, ".rzn-movie .rzn-movie-sheet", stacked);
  assert.match(rail.top, /max\(\s*var\(--mc-fig-top, 30svh\),\s*calc\(var\(--mc-call-bottom, 0px\) \+ 10px\)/);
  assert.match(rail.width, /var\(--mc-right-room, 172px\)/);
  assert.equal(rail.left, "auto");
  assert.equal(rail.bottom, "auto");
  // Phones: the sheet over the top of the frame, above the figure's head.
  const phone = ruleFor(rules, ".rzn-movie .rzn-movie-sheet", "@media (max-width: 639.98px)");
  assert.match(phone.top, /var\(--dxs-nav, 62px\) \+ 8px/);
  assert.equal(phone.width, "auto");
  // Phones on their side: the pill left, the sheet above it.
  const landscape = "@media (orientation: landscape) and (max-height: 540px) and (max-width: 1099.98px)";
  assert.equal(ruleFor(rules, ".rzn-movie .rzn-movie-pill", landscape).right, "auto");
  const sideSheet = ruleFor(rules, ".rzn-movie .rzn-movie-sheet", landscape);
  assert.equal(sideSheet.top, "auto");
  assert.match(sideSheet.bottom, /var\(--mc-pill\)/);
  // The pill's size is a touch target.
  assert.match(css, /--mc-pill: 44px;/);
  // The layer's order in the file: layouts after the base, so each tier wins.
  const at = (needle) => css.indexOf(needle);
  assert.ok(at(compact) < at(stacked) && at(stacked) < at("@media (max-width: 639.98px)") && at("@media (max-width: 639.98px)") < at(landscape));
});

test("placement rules: hidden in the still tiers and with the menu or a dialog open; a visible focus ring; every page's sheet carries the pill's palette", () => {
  const css = read("src/styles-assembly-movie.css");
  assert.match(css, /\.rzn-movie\[data-load="static"\],\s*html\[data-family="special"\]\[data-world-effects="economy"\][^{]*\.rzn-movie \{\s*display: none;/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\s*html\[data-family="special"\][^{]*\.rzn-movie \{\s*display: none;/);
  assert.match(css, /@media \(forced-colors: active\) \{\s*html\[data-family="special"\][^{]*\.rzn-movie \{\s*display: none;/);
  // Owner 2026-12-17 (O5): under the menu the control steps back with the
  // page branch the menu makes inert, not with html[data-side-menu-open].
  assert.match(css, /html body[^{,]*\.rzn-movie:is\(\[inert\], \[inert\] \*\),\s*html\[data-dialog-open\][^{]*\.rzn-movie \{\s*visibility: hidden;/);
  assert.match(css, /\.rzn-movie :is\(button, input\):focus-visible \{\s*outline: 2px solid var\(--mc-lit\);/);
  assert.match(css, /\.rzn-movie\[data-site="far-from"\] \{[^}]*--mc-accent: #7fe6ff;/);
  assert.match(css, /\.rzn-movie\[data-site="rexonance"\] \{[^}]*--mc-accent: rgb\(121 232 255\);/);
  // The ring and the glyphs follow the movie's state.
  assert.match(css, /conic-gradient\(\s*var\(--mc-accent\) calc\(var\(--rzn-movie-p, 0\) \* 1%\)/);
  assert.match(css, /\.rzn-movie\[data-state="playing"\]\s*\.rzn-movie-mini::after/);
  assert.match(css, /\.rzn-movie-toggle\[aria-expanded="true"\]\s*\.rzn-movie-chevron/);
  // The pill says 読み込み中 and 再読み込み in words beside its glyph (the
  // buttons' names already: silent to assistive tech), and turns its glyph to
  // a turning ring and a reload arrow.
  for (const [state, words] of [
    ["loading", MOVIE_PLAY_LABELS.loading],
    ["error", MOVIE_PLAY_LABELS.retry],
  ]) {
    const rule = new RegExp(
      `\\.rzn-movie\\[data-state="${state}"\\]\\s*\\.rzn-movie-pill::after \\{\\s*content: "${words}";\\s*content: "${words}" / "";`,
    );
    assert.match(css, rule, state);
    assert.match(css, new RegExp(`\\.rzn-movie\\[data-state="${state}"\\]\\s*\\.rzn-movie-mini::after \\{`), state);
  }
  assert.match(css, /\.rzn-movie\[data-state="error"\]\s*\.rzn-movie-mini::after \{\s*content: "\\21bb";/);
  // Without its controller only 再読み込み is live, and only it shows.
  assert.match(
    css,
    /\.rzn-movie\[data-failed\]\s*:is\(\.rzn-movie-restart, \.rzn-movie-speeds, \.rzn-movie-seek, \.rzn-movie-toggle\) \{\s*display: none;/,
  );
  // The page sheets draw the sheet only: no fixed positioning left in them,
  // and nothing of the old phone dock.
  for (const sheet of ["src/styles-rexonance-editorial.css", "src/styles-far-from-suitup.css"]) {
    const source = read(sheet);
    const from = source.indexOf("The auto transformation movie's control");
    const movie = source.slice(from);
    assert.match(movie, /\.rzn-movie-sheet \{/, sheet);
    assert.doesNotMatch(movie, /position: (fixed|static)/, sheet);
    assert.doesNotMatch(movie, /rzn-movie-dock/, sheet);
    assert.doesNotMatch(movie, /translate\(-50%/, sheet);
    assert.doesNotMatch(movie, /\.rzn-movie \{[^}]*width:/, sheet);
  }
  // Both routes link the placement sheet after the sheet that draws the control.
  const rexonance = read("src/routes/rexonance-saga.tsx");
  assert.match(rexonance, /import assemblyMovieCssUrl from "@\/styles-assembly-movie\.css\?url";/);
  assert.ok(rexonance.indexOf("href: rexonanceEditorialCssUrl") < rexonance.indexOf("href: assemblyMovieCssUrl"));
  const farFrom = read("src/routes/far-from-saga.tsx");
  assert.match(farFrom, /import assemblyMovieCssUrl from "@\/styles-assembly-movie\.css\?url";/);
  assert.ok(farFrom.indexOf("href: farFromSuitupCssUrl") < farFrom.indexOf("href: assemblyMovieCssUrl"));
});

/* ---------------- reliability (owner, 2026-10-23: 「自動変身再生が必ず読み込まれ、
   正常に動作する様にして。」) ---------------- */
/* A 再生 pressed before the scene's assets are ready is queued (読み込み中),
   the engine is asked to prepare at once, and the movie starts by itself
   when the runway reads ready; a failed preparation is retried with a
   backoff, then 再読み込み; the controller leaves nothing behind when it
   goes, and a second mount replaces the first. */
function withTimers(run) {
  mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"], now: 1_000_000 });
  try {
    return run();
  } finally {
    mock.timers.reset();
  }
}

test("a 再生 before the scene is ready waits for it: 読み込み中 (aria-busy), the engine woken, then it plays by itself", () =>
  withTimers(() => {
    for (const site of ["sheet", "pill"]) {
      const t = environment({ load: "waiting" });
      const dispose = mountAssemblyMovie(t.control, t.runway, t.env);
      t.observers[0].callback([{ isIntersecting: true }]);
      t.sent.length = 0;
      (site === "pill" ? t.mini : t.play).fire("click");
      assert.equal(t.control.dataset.state, "loading", site);
      assert.equal(t.play.textContent, MOVIE_PLAY_LABELS.loading);
      assert.equal(t.mini.getAttribute("aria-label"), MOVIE_PLAY_LABELS.loading);
      assert.equal(t.control.getAttribute("aria-busy"), "true");
      assert.equal(t.play.disabled, false, "the button stays live: it reads 読み込み中");
      assert.deepEqual(t.sent, [MOVIE_WAKE_EVENT], "the engine is asked to prepare now");
      // A second press while it waits keeps the wait (no toggle back to idle).
      t.play.fire("click");
      assert.equal(t.control.dataset.state, "loading");
      // The engine is reminded while the scene prepares.
      mock.timers.tick(MOVIE_WAKE_INTERVAL_MS);
      assert.deepEqual(t.sent, [MOVIE_WAKE_EVENT, MOVIE_WAKE_EVENT]);
      t.setLoad("loading");
      t.setLoad("preparing");
      assert.equal(t.control.dataset.state, "loading");
      assert.equal(t.scrolls.length, 0);
      // Ready: it plays at once, from where the page stands.
      t.setLoad("ready");
      assert.equal(t.control.dataset.state, "playing");
      assert.equal(t.play.textContent, MOVIE_PLAY_LABELS.pause);
      assert.equal(t.control.getAttribute("aria-busy"), null);
      for (let k = 0; k < 60; k += 1) t.tick();
      assert.ok(t.progress() > 0.03 && t.progress() < 0.05, `progress ${t.progress()}`);
      // No reminder is left behind once it plays.
      const sent = t.sent.length;
      mock.timers.tick(MOVIE_WAKE_INTERVAL_MS * 3);
      assert.equal(t.sent.length, sent);
      dispose();
    }
    // 最初から before ready: queued from the start.
    const t = environment({ load: "waiting" });
    const dispose = mountAssemblyMovie(t.control, t.runway, t.env);
    t.observers[0].callback([{ isIntersecting: true }]);
    t.user.scroll(t.top - t.pinTop + t.travel / 2);
    t.restart.fire("click");
    assert.equal(t.control.dataset.state, "loading");
    t.setLoad("ready");
    assert.equal(t.control.dataset.state, "playing");
    t.tick();
    assert.ok(t.progress() < 0.01, "最初から starts at the runway's start");
    dispose();
  }));

test("a failed preparation is retried while 再生 waits, with a backoff; when the retries run out 再読み込み, and a press reloads the page", () =>
  withTimers(() => {
    const t = environment({ load: "error" });
    let reloads = 0;
    t.env.location = { reload: () => (reloads += 1) };
    const dispose = mountAssemblyMovie(t.control, t.runway, t.env);
    t.observers[0].callback([{ isIntersecting: true }]);
    t.sent.length = 0;
    // The engine answers a retry by preparing again, and fails again.
    let retried = 0;
    const kept = [];
    t.runway.addEventListener(MOVIE_RETRY_EVENT, (event) => {
      retried += 1;
      kept.push(Boolean(event.detail?.keep));
      t.setLoad("loading");
      t.setLoad("error");
    });
    t.play.fire("click");
    assert.equal(t.control.dataset.state, "loading");
    assert.equal(retried, 1, "a preparation that already failed is retried at once");
    assert.ok(t.sent.includes(MOVIE_WAKE_EVENT));
    for (const delay of MOVIE_LOAD_RETRY_DELAYS) {
      assert.equal(t.control.dataset.state, "loading");
      const before = retried;
      mock.timers.tick(delay - 1);
      assert.equal(retried, before, `not before its backoff (${delay} ms)`);
      mock.timers.tick(1);
      assert.equal(retried, before + 1, `retried after ${delay} ms`);
    }
    assert.equal(t.control.dataset.state, "error", "the retries ran out: never silent");
    // The press starts the engine's requests over; the backoff keeps a slow
    // request going (the engine reuses it: rexonance-resonance.js).
    assert.deepEqual(kept, [false, ...MOVIE_LOAD_RETRY_DELAYS.map(() => true)]);
    assert.equal(t.play.textContent, MOVIE_PLAY_LABELS.retry);
    assert.equal(t.mini.getAttribute("aria-label"), MOVIE_PLAY_LABELS.retry);
    assert.equal(t.control.getAttribute("aria-busy"), null);
    assert.equal(t.play.disabled, false);
    const count = retried;
    mock.timers.tick(60000);
    assert.equal(retried, count, "no retry runs on by itself after that");
    // 再読み込み: a fresh document (a failed chunk, or one it imports, stays
    // failed for this one), only from the buttons labelled 再読み込み.
    t.play.fire("click");
    assert.equal(reloads, 1);
    t.mini.fire("click");
    assert.equal(reloads, 2);
    assert.equal(retried, count, "a reload, not another round in this document");
    t.restart.fire("click");
    assert.equal(reloads, 2);
    assert.ok(retried > count, "最初から retries preparation in this document");
    dispose();
  }));

test("selecting forms after asset retries expire never reloads; recovery plays the latest request once", () =>
  withTimers(() => {
    const t = environment({ load: "error" });
    let reloads = 0;
    t.env.location = { reload: () => reloads++ };
    t.env.navigator = { onLine: false };
    const dispose = mountAssemblyMovie(t.control, t.runway, t.env);
    t.observers[0].callback([{ isIntersecting: true }]);
    t.runway.addEventListener(MOVIE_RETRY_EVENT, () => {
      t.setLoad("loading");
      t.setLoad("error");
    });
    t.play.fire("click");
    for (const delay of MOVIE_LOAD_RETRY_DELAYS) mock.timers.tick(delay);
    assert.equal(t.control.dataset.state, "error");
    t.play.fire("click");
    assert.equal(typeof t.windowListeners.get("online"), "function", "an explicit offline reload is pending");
    for (let switchIndex = 0; switchIndex < 3; switchIndex++) {
      assert.equal(requestAssemblyRestart(t.runway), true);
    }
    for (const delay of MOVIE_LOAD_RETRY_DELAYS) mock.timers.tick(delay);
    assert.equal(reloads, 0);
    t.env.navigator.onLine = true;
    t.windowListeners.get("online")?.();
    t.setLoad("preparing");
    const before = t.scrolls.length;
    t.setLoad("ready");
    t.setLoad("ready");
    assert.equal(t.control.dataset.state, "playing");
    assert.equal(t.scrolls.length, before + 1);
    assert.equal(reloads, 0);
    dispose();
    assert.equal(requestAssemblyRestart(t.runway), false);
  }));

test("an explicit replay retries only the missing Rexonance completion, leaving the base engine alone", () => {
  for (const site of ["rexonance", "far-from", "meta-unitas", "illusionculum"]) {
    const t = environment();
    t.control.dataset.site = site;
    t.runway.dataset.rznFormLoad = "error";
    const dispose = mountAssemblyMovie(t.control, t.runway, t.env);
    try {
      t.observers[0].callback([{ isIntersecting: true }]);
      t.play.fire("click");
      assert.equal(t.control.dataset.state, "playing");
      t.tick();
      t.document.hidden = true;
      t.documentListeners.get("visibilitychange")();
      t.document.hidden = false;
      t.documentListeners.get("visibilitychange")();
      assert.equal(t.control.dataset.state, "playing", "visibility resumes the movie without a new manual request");
      assert.equal(t.sent.includes(MOVIE_RETRY_EVENT), false);
      assert.equal(t.sent.filter((event) => event === "rexonance:assembly-form-retry").length,
        site === "rexonance" ? 1 : 0);
    } finally {
      dispose();
    }
  }
});

test("a pending Rexonance guide restart yields to chapter 03 before the scene is ready", () => {
  const run = (interact, site = "rexonance") => {
    const t = environment({ load: "preparing", withClips: true });
    t.control.dataset.site = site;
    t.document.location = { pathname: "/rexonance-saga", hash: "#assembly" };
    t.runway.dataset.form = "max";
    // A jump straight over the runway need not cross a show threshold.
    t.user.scroll(t.top - t.pinTop - 1400);
    let capture = false;
    const listen = t.env.addEventListener;
    t.env.addEventListener = (type, callback, options) => {
      if (type === "click") capture = options?.capture;
      listen(type, callback, options);
    };
    const dispose = mountAssemblyMovie(t.control, t.runway, t.env);
    const restart = () => assert.equal(requestAssemblyRestart(t.runway), true);
    const change = () => {
      for (const m of t.mutations)
        if (m.options.attributeFilter.includes("data-form")) m.callback([{ attributeName: "data-form" }]);
    };
    const chapter = (href, options = {}) => {
      // GuardedLink stops bubbling at React's root before updating history.
      if (href.startsWith("/") && !capture) return;
      const link = { getAttribute: (key) => key === "href" ? href : null };
      t.windowListeners.get("click")?.({ button: 0, target: { closest: () => link }, ...options });
    };
    try {
      restart();
      assert.equal(t.control.dataset.state, "loading");
      t.user.scroll(t.top - t.pinTop + t.travel + 950);
      const y = t.scrollY();
      interact({ ...t, restart, change, chapter });
      t.setLoad("ready");
      t.setLoad("ready");
      const playing = t.control.dataset.state === "playing";
      assert.equal(t.scrolls.length, playing ? 1 : 0);
      assert.equal(t.scrollY(), playing ? t.top - t.pinTop : y);
      assert.equal(t.windowListeners.has("click"), false);
      assert.equal(t.windowListeners.has("hashchange"), false);
      return playing;
    } finally { dispose(); }
  };
  assert.equal(run(({ runway, change }) => {
    runway.dataset.form = "ultra";
    change();
    runway.dataset.form = "max";
    change();
  }), false, "03 changed form without a new request");
  for (const before of [true, false])
    assert.equal(run(({ runway, restart, change }) => {
      runway.dataset.form = "ultra";
      if (before) restart();
      change();
      if (!before) restart();
    }), true, "only the new guide request plays");
  assert.equal(run(({ chapter }) => chapter("#stages")), false);
  assert.equal(run(({ chapter }) => chapter("/rexonance-saga#stages")), false);
  assert.equal(run(({ document }) => { document.location.hash = "#stages"; }), false, "pushState");
  assert.equal(run(({ document, windowListeners }) => {
    document.location.hash = "#stages";
    windowListeners.get("hashchange")?.();
    document.location.hash = "#assembly";
  }), false, "leaving then returning does not revive a request");
  assert.equal(run(({ chapter }) => chapter("#stages", { ctrlKey: true })), true);
  assert.equal(run(({ chapter }) => chapter("/other#stages")), true);
  assert.equal(run(({ chapter }) => chapter("#stages"), "far-from"), true);
});

test("a chapter jump supersedes an Ultra movie both during suit preparation and after it starts", () => {
  for (const site of ["far-from", "meta-unitas", "illusionculum"]) {
    for (const loading of [true, false]) {
      const actions = ["same chapter", "history", "router", "new tab"];
      if (loading) actions.push("pushState", "other page");
      for (const action of actions) {
        const t = environment({ load: loading ? "preparing" : "ready" });
        const hash = site === "illusionculum" ? "#forms" : "#stages";
        t.control.dataset.site = site;
        t.document.location = { pathname: `/${site}-saga`, hash };
        t.runway.dataset.form = "ultra";
        const dispose = mountAssemblyMovie(t.control, t.runway, t.env);
        try {
          assert.equal(requestAssemblyRestart(t.runway), true);
          assert.equal(t.control.dataset.state, loading ? "loading" : "playing");
          const chapter = element("a", { href: hash });
          chapter.closest = () => chapter;
          if (action === "pushState") t.document.location.hash = "#overview";
          else if (action === "other page") t.document.location.pathname = "/world";
          else if (action === "router") t.control.fire(REXONANCE_CHAPTER_EVENT);
          else if (action === "history") {
            t.document.location.hash = "";
            t.windowListeners.get("hashchange")?.();
          } else {
            t.documentListeners.get("click")?.({ target: chapter, button: 0, ctrlKey: action === "new tab" });
          }
          const previous = t.scrolls.length;
          t.setLoad("ready");
          t.tick();
          if (action === "new tab") {
            assert.equal(t.control.dataset.state, "playing");
            assert.ok(t.scrolls.length > previous);
          } else {
            assert.equal(t.scrolls.length, previous, `${site} ${action} kept the chapter in view`);
            assert.equal(t.frames.size, 0);
            assert.equal(requestAssemblyRestart(t.runway), true);
            assert.equal(t.control.dataset.state, "playing", "a fresh replay remains possible");
          }
        } finally {
          dispose();
        }
        assert.equal(t.windowListeners.size + t.documentListeners.size, 0);
      }
    }
  }
});

test("an Ultra replay waiting for suit assets belongs only to the selected form", () => {
  for (const site of ["far-from", "meta-unitas", "illusionculum"]) {
    const t = environment({ load: "preparing" });
    t.control.dataset.site = site;
    t.runway.dataset.form = "ultra";
    const dispose = mountAssemblyMovie(t.control, t.runway, t.env);
    const select = (form) => {
      t.runway.dataset.form = form;
      for (const observer of t.mutations)
        if (observer.options.attributeFilter.includes("data-form"))
          observer.callback([{ attributeName: "data-form" }]);
    };
    try {
      // The local selector follows the runway. A non-Ultra selection
      // updates the form without requesting another automatic play.
      const y = t.top + t.travel + 930;
      t.user.scroll(y);
      assert.equal(requestAssemblyRestart(t.runway), true);
      assert.equal(t.control.dataset.state, "loading");
      select("standard");
      t.setLoad("ready");
      assert.equal(t.scrollY(), y, site);
      assert.equal(t.control.dataset.state, "idle", site);
      assert.equal(t.frames.size, 0, site);

      t.setLoad("preparing");
      select("ultra");
      assert.equal(requestAssemblyRestart(t.runway), true);
      select("standard");
      select("ultra");
      t.setLoad("ready");
      assert.equal(t.scrolls.length, 0, "returning to Ultra alone does not revive the old request");

      t.setLoad("preparing");
      assert.equal(requestAssemblyRestart(t.runway), true);
      t.setLoad("ready");
      t.setLoad("ready");
      assert.equal(t.scrolls.length, 1, "a new request plays exactly once");
      assert.equal(t.control.dataset.state, "playing", site);
    } finally {
      dispose();
    }
  }
});

test("the still tier rejects form autoplay and cancels a request queued before motion was reduced", () =>
  withTimers(() => {
    const t = environment({ load: "preparing" });
    const dispose = mountAssemblyMovie(t.control, t.runway, t.env);
    t.observers[0].callback([{ isIntersecting: true }]);
    assert.equal(requestAssemblyRestart(t.runway), true);
    t.setLoad("static");
    assert.equal(requestAssemblyRestart(t.runway), false);
    t.setLoad("ready");
    assert.equal(t.control.dataset.state, "idle");
    assert.equal(t.scrolls.length, 0);
    // The media preference can change before the engine publishes "static".
    t.env.matchMedia = () => ({ matches: true });
    assert.equal(requestAssemblyRestart(t.runway), false);
    assert.equal(t.control.dataset.state, "idle");
    assert.equal(t.scrolls.length, 0);
    dispose();
  }));

test("再読み込み pressed offline waits for the network: the page is not traded for the browser's error page", () =>
  withTimers(() => {
    const t = environment({ load: "error" });
    let reloads = 0;
    t.env.location = { reload: () => (reloads += 1) };
    t.env.navigator = { onLine: false };
    const online = () => t.windowListeners.get("online");
    const dispose = mountAssemblyMovie(t.control, t.runway, t.env);
    t.observers[0].callback([{ isIntersecting: true }]);
    t.runway.addEventListener(MOVIE_RETRY_EVENT, () => {
      t.setLoad("loading");
      t.setLoad("error");
    });
    t.play.fire("click");
    for (const delay of MOVIE_LOAD_RETRY_DELAYS) mock.timers.tick(delay);
    assert.equal(t.control.dataset.state, "error");
    t.play.fire("click");
    t.mini.fire("click");
    assert.equal(reloads, 0, "offline: no reload yet");
    assert.equal(t.play.textContent, MOVIE_PLAY_LABELS.retry, "the wording stays");
    assert.equal(typeof online(), "function", "it waits for the network");
    t.env.navigator = { onLine: true };
    online()();
    assert.equal(reloads, 1, "one reload once the network is back");
    assert.equal(online(), undefined);
    // A wait still open when the control goes is dropped with it.
    t.env.navigator = { onLine: false };
    t.play.fire("click");
    assert.equal(typeof online(), "function");
    dispose();
    assert.equal(online(), undefined);
    assert.equal(reloads, 1);
  }));

function withOfflineReload(check) {
  return withTimers(() => {
    const t = environment({ load: "error" });
    let reloads = 0;
    t.env.location = { reload: () => (reloads += 1) };
    t.env.navigator = { onLine: false };
    const dispose = mountAssemblyMovie(t.control, t.runway, t.env);
    try {
      t.observers[0].callback([{ isIntersecting: true }]);
      t.runway.addEventListener(MOVIE_RETRY_EVENT, () => {
        t.setLoad("loading");
        t.setLoad("error");
      });
      t.play.fire("click");
      for (const delay of MOVIE_LOAD_RETRY_DELAYS) mock.timers.tick(delay);
      assert.equal(t.control.dataset.state, "error");
      t.play.fire("click");
      const reconnect = () => t.windowListeners.get("online")?.();
      assert.equal(reloads, 0);
      assert.equal(typeof t.windowListeners.get("online"), "function");
      check(t, reconnect, () => reloads);
    } finally {
      dispose();
    }
  });
}

test("a second explicit reload works when a suspended tab missed the online event", () =>
  withOfflineReload((t, reconnect, reloads) => {
    t.env.navigator.onLine = true;
    t.mini.fire("click");
    assert.equal(reloads(), 1);
    assert.equal(t.windowListeners.has("online"), false);
    reconnect();
    assert.equal(reloads(), 1);
  }));

test("a stale online event cannot reload the movie after the connection drops again", () =>
  withOfflineReload((t, reconnect, reloads) => {
    reconnect();
    assert.equal(reloads(), 0);
    t.env.navigator.onLine = true;
    reconnect();
    assert.equal(reloads(), 1);
  }));

test("a recovered scene retires the offline reload before it can interrupt playback", () =>
  withOfflineReload((t, reconnect, reloads) => {
    t.setLoad("ready");
    t.play.fire("click");
    assert.equal(t.control.dataset.state, "playing");
    t.env.navigator.onLine = true;
    reconnect();
    assert.equal(reloads(), 0);
    assert.equal(t.windowListeners.has("online"), false);
  }));

test("a scene that recovers by itself after the retries ran out (the network back) reads 再生 again, and plays", () =>
  withTimers(() => {
    const t = environment({ load: "error" });
    let reloads = 0;
    t.env.location = { reload: () => (reloads += 1) };
    const dispose = mountAssemblyMovie(t.control, t.runway, t.env);
    t.observers[0].callback([{ isIntersecting: true }]);
    t.runway.addEventListener(MOVIE_RETRY_EVENT, () => {
      t.setLoad("loading");
      t.setLoad("error");
    });
    t.play.fire("click");
    for (const delay of MOVIE_LOAD_RETRY_DELAYS) mock.timers.tick(delay);
    assert.equal(t.control.dataset.state, "error");
    // The engine's own online retry brings the scene up.
    t.setLoad("preparing");
    t.setLoad("ready");
    assert.equal(t.control.dataset.state, "idle");
    assert.equal(t.play.textContent, MOVIE_PLAY_LABELS.play);
    t.play.fire("click");
    assert.equal(reloads, 0);
    assert.equal(t.control.dataset.state, "playing");
    // A later failure starts its own full backoff (a fresh press).
    t.user.wheel();
    t.setLoad("error");
    t.play.fire("click");
    assert.equal(t.control.dataset.state, "loading");
    for (const delay of MOVIE_LOAD_RETRY_DELAYS.slice(0, -1)) mock.timers.tick(delay);
    assert.equal(t.control.dataset.state, "loading", "the whole backoff again");
    dispose();
  }));

test("a waiting 再生 is dropped by the reader's own scroll, the frame unpinning or the still tier — it never starts behind their back", () =>
  withTimers(() => {
    for (const [name, act] of [
      ["wheel", (t) => t.user.wheel()],
      ["drag", (t) => t.user.drag()],
      ["key", (t) => t.user.key("PageDown")],
      ["unpinned", (t) => t.observers[0].callback([{ isIntersecting: false }])],
      ["static", (t) => t.setLoad("static")],
    ]) {
      const t = environment({ load: "waiting" });
      const dispose = mountAssemblyMovie(t.control, t.runway, t.env);
      t.observers[0].callback([{ isIntersecting: true }]);
      t.play.fire("click");
      assert.equal(t.control.dataset.state, "loading", name);
      act(t);
      assert.equal(t.control.dataset.state, "idle", name);
      assert.equal(t.control.getAttribute("aria-busy"), null, name);
      if (name !== "static") t.setLoad("ready");
      for (let k = 0; k < 5; k += 1) t.tick();
      assert.equal(t.scrolls.length, 0, `${name}: nothing plays later`);
      dispose();
    }
  }));

test("the scene going away mid-movie (the engine preparing again) holds the movie, which continues from where it was", () => {
  const t = environment();
  const dispose = mountAssemblyMovie(t.control, t.runway, t.env);
  t.observers[0].callback([{ isIntersecting: true }]);
  t.restart.fire("click");
  for (let k = 0; k < 120; k += 1) t.tick();
  const held = t.progress();
  t.setLoad("preparing");
  assert.equal(t.control.dataset.state, "loading");
  for (let k = 0; k < 10; k += 1) t.tick();
  assert.ok(Math.abs(t.progress() - held) < 1e-6, "held while the scene prepares");
  t.setLoad("ready");
  assert.equal(t.control.dataset.state, "playing");
  t.tick();
  assert.ok(Math.abs(t.progress() - held) < 0.002, "continues from where it was");
  dispose();
});

test("lifecycle: dispose removes every listener, observer and timer, returns the control to its markup, and a second mount replaces the first", () =>
  withTimers(() => {
    const t = environment({ load: "waiting" });
    const dispose = mountAssemblyMovie(t.control, t.runway, t.env);
    t.observers[0].callback([{ isIntersecting: true }]);
    t.play.fire("click");
    assert.equal(t.control.dataset.state, "loading");
    for (const type of ["scroll", "resize", "wheel", "touchstart", "touchmove", "keydown", "pagehide", "pageshow", "orientationchange"])
      assert.ok(t.windowListeners.has(type), type);
    dispose();
    assert.equal(t.windowListeners.size, 0, `window listeners left: ${[...t.windowListeners.keys()]}`);
    assert.equal(t.documentListeners.size, 0);
    assert.ok(t.observers.every((observer) => observer.target === null));
    assert.ok(t.mutations.every((observer) => observer.target === null));
    assert.equal(t.frames.size, 0);
    assert.equal(t.control.dataset.state, "idle");
    assert.equal(t.control.dataset.shown, undefined);
    assert.equal(t.control.dataset.tier, undefined);
    assert.equal(t.control.getAttribute("aria-busy"), null);
    assert.equal(t.play.textContent, MOVIE_PLAY_LABELS.play);
    assert.equal(t.play.disabled, true, "no live button without its controller");
    assert.equal(t.mini.disabled, true);
    assert.ok(t.radios.every((radio) => radio.disabled), "the speeds neither");
    // The scene coming up after the controller went plays nothing.
    t.runway.dataset.rznLoad = "ready";
    t.sent.length = 0;
    mock.timers.tick(MOVIE_WAKE_INTERVAL_MS * 4);
    assert.deepEqual(t.sent, [], "no reminder left running");
    assert.equal(t.scrolls.length, 0);
    dispose();
    // A second mount on the same control (a remount before the first one's
    // cleanup, React StrictMode's double effect) replaces the first.
    const first = mountAssemblyMovie(t.control, t.runway, t.env);
    const second = mountAssemblyMovie(t.control, t.runway, t.env);
    t.observers.at(-1).callback([{ isIntersecting: true }]);
    first();
    t.play.fire("click");
    assert.equal(t.control.dataset.state, "playing", "the stale disposer leaves the live one alone");
    t.tick();
    assert.equal(t.scrolls.length, 2, "one controller scrolls, once a frame");
    second();
    assert.equal(t.windowListeners.size, 0);
  }));

test("a hidden page holds the movie and resumes it on return; the page leaving and coming back from the back/forward cache too", () => {
  const t = environment();
  const dispose = mountAssemblyMovie(t.control, t.runway, t.env);
  t.observers[0].callback([{ isIntersecting: true }]);
  t.restart.fire("click");
  for (let k = 0; k < 60; k += 1) t.tick();
  const held = t.progress();
  t.document.hidden = true;
  t.documentListeners.get("visibilitychange")();
  assert.equal(t.control.dataset.state, "paused");
  t.document.hidden = false;
  t.documentListeners.get("visibilitychange")();
  assert.equal(t.control.dataset.state, "playing", "resumed on return");
  t.tick();
  assert.ok(Math.abs(t.progress() - held) < 0.002);
  // The page leaves (pagehide) and is restored from the back/forward cache.
  t.windowListeners.get("pagehide")({ type: "pagehide", persisted: true });
  assert.equal(t.control.dataset.state, "paused");
  t.windowListeners.get("pageshow")({ type: "pageshow", persisted: true });
  assert.equal(t.control.dataset.state, "playing");
  // A pause of the reader's own is not resumed by a tab switch.
  t.play.fire("click");
  t.document.hidden = true;
  t.documentListeners.get("visibilitychange")();
  t.document.hidden = false;
  t.documentListeners.get("visibilitychange")();
  assert.equal(t.control.dataset.state, "paused");
  dispose();
});

test("a scene released while the page was hidden: the movie waits for it on return and continues from where it was", () =>
  withTimers(() => {
    const t = environment();
    const dispose = mountAssemblyMovie(t.control, t.runway, t.env);
    t.observers[0].callback([{ isIntersecting: true }]);
    t.restart.fire("click");
    for (let k = 0; k < 60; k += 1) t.tick();
    const held = t.progress();
    t.document.hidden = true;
    t.documentListeners.get("visibilitychange")();
    // (A phone's engine is disposed with the hidden page.)
    t.setLoad("waiting");
    assert.equal(t.control.dataset.state, "paused");
    t.document.hidden = false;
    t.documentListeners.get("visibilitychange")();
    assert.equal(t.control.dataset.state, "loading", "waiting for the scene, not dropped");
    t.setLoad("ready");
    assert.equal(t.control.dataset.state, "playing", "resumed once the scene is back");
    t.tick();
    assert.ok(Math.abs(t.progress() - held) < 0.002);
    dispose();
  }));

test("a tap on the page is not a scroll (the movie plays on); a drag is; a resize's settling scrolls are not the reader's", () =>
  withTimers(() => {
    const t = environment();
    const dispose = mountAssemblyMovie(t.control, t.runway, t.env);
    t.observers[0].callback([{ isIntersecting: true }]);
    t.play.fire("click");
    t.user.touch(t.runway, 400);
    t.user.move(404);
    t.windowListeners.get("touchend")({ type: "touchend", target: t.runway });
    assert.equal(t.control.dataset.state, "playing", "a tap");
    t.user.touch(t.runway, 400);
    t.user.move(380);
    assert.equal(t.control.dataset.state, "paused", "a drag");
    // A resize mid-play: the layout's scrolls while it settles are not the reader's.
    t.play.fire("click");
    for (let k = 0; k < 10; k += 1) t.tick();
    t.windowListeners.get("resize")({ type: "resize" });
    t.user.scroll(t.scrollY() + 140);
    t.user.scroll(t.scrollY() + 140);
    assert.equal(t.control.dataset.state, "playing", "the layout settling");
    t.tick();
    assert.ok(Math.abs(t.scrolls.at(-1) - t.scrollY()) <= MOVIE_SCROLL_TOLERANCE, "back where the movie is");
    mock.timers.tick(MOVIE_RESIZE_GRACE_MS + 1);
    t.user.scroll(t.scrollY() + 140);
    t.user.scroll(t.scrollY() + 140);
    assert.equal(t.control.dataset.state, "paused", "after the grace, the reader's again");
    dispose();
  }));

test("a slow frame is caught up (the movie keeps its length), a stall is not jumped over", () => {
  const t = environment();
  const dispose = mountAssemblyMovie(t.control, t.runway, t.env);
  t.observers[0].callback([{ isIntersecting: true }]);
  t.restart.fire("click");
  t.tick();
  const a = t.progress();
  t.tick(200);
  assert.ok(Math.abs(t.progress() - a - 200 / MOVIE_DURATION_MS) < 1e-4, "a 200 ms frame advances 200 ms");
  const b = t.progress();
  t.tick(MOVIE_MAX_STEP_MS * 5);
  assert.ok(Math.abs(t.progress() - b - MOVIE_MAX_STEP_MS / MOVIE_DURATION_MS) < 1e-4, "a stall advances at most one step");
  dispose();
});

test("shown by the share of the frame that fits the window: a frame taller than a short landscape window shows while pinned, and hides on its way out", () => {
  const t = environment();
  const dispose = mountAssemblyMovie(t.control, t.runway, t.env);
  const [observer] = t.observers;
  const entry = (seen, height = 620, root = 390) => ({
    isIntersecting: seen > 0,
    boundingClientRect: { height },
    intersectionRect: { height: seen },
    rootBounds: { height: root },
  });
  observer.callback([entry(328)]);
  assert.equal(t.control.dataset.shown, "true", "pinned under a 62 px bar in a 390 px window");
  observer.callback([entry(150)]);
  assert.equal(t.control.dataset.shown, undefined, "still intersecting, but on its way out");
  observer.callback([entry(800, 800, 900)]);
  assert.equal(t.control.dataset.shown, "true");
  dispose();
});

test("the still tier: a runway with no pinned travel hides the control (data-tier), as the static load does; the sheets hide it by the same rules", () => {
  const t = environment({ travel: 0 });
  const dispose = mountAssemblyMovie(t.control, t.runway, t.env);
  assert.equal(t.control.dataset.tier, "still");
  assert.equal(t.play.disabled, true);
  t.play.fire("click");
  assert.equal(t.control.dataset.state, "idle");
  dispose();
  const css = read("src/styles-assembly-movie.css");
  assert.match(css, /\.rzn-movie\[data-tier="still"\],/);
  assert.match(css, /html\[data-family="special"\]\[data-rzn-constrained\] body[^{]*\.rzn-movie \{\s*display: none;/);
  // The loading state is drawn (a turning ring, a waiting label).
  assert.match(css, /\.rzn-movie\[data-state="loading"\]\s*\.rzn-movie-mini \{[^}]*animation: rzn-movie-spin/);
  assert.match(css, /\.rzn-movie\[data-state="loading"\]\s*\.rzn-movie-play \{[^}]*cursor: progress;/);
  // Both routes read the layout gate on entry (the runway's layout, the
  // engine's gate and the control agree).
  for (const route of ["src/routes/rexonance-saga.tsx", "src/routes/far-from-saga.tsx"])
    assert.match(
      read(route),
      /beforeLoad: \(\{ cause, preload \}\) => \{\s*if \(typeof window !== "undefined" && !preload && cause === "enter"\) syncRexonanceLayoutGate\(\);/,
      route,
    );
});

test("the control's chunk: retried, imported early on approach or intent, never silent; the engine answers the movie's wake and retry", () => {
  const source = read("src/components/rexonance-saga/rexonance-assembly-movie.tsx");
  assert.match(source, /importWithRetry\(\(\) => import\("@\/lib\/assembly-movie"\)/);
  assert.match(source, /rootMargin: ASSEMBLY_MOVIE_PRELOAD_MARGIN/);
  assert.match(source, /window\.addEventListener\("online", start\)/);
  assert.match(source, /control\.addEventListener\("pointerenter", start\)/);
  assert.match(source, /console\.error\("\[movie\] the controller could not be loaded"/);
  // Its retries run out: never an absent control — over the pinned frame (the
  // controller's own show rule) it reads 再読み込み, and a press reloads the
  // page; the rest of the control stays disabled; a later mount takes over.
  assert.match(source, /showFallback\(\);\s*timer = window\.setTimeout\(start, ASSEMBLY_MOVIE_RETRY_LATER_MS\);/);
  // (Offline, the press waits for the network: reload-when-online.ts.)
  assert.match(source, /const onlineReload = createOnlineReload\(\);\s*const reload = onlineReload\.request;/);
  assert.match(source, /observer\.disconnect\(\);\s*onlineReload\.cancel\(\);/);
  assert.match(source, /for \(const button of buttons\) button\.disabled = !actions\.includes\(button\);/);
  assert.match(source, /fallback\?\.\(\);\s*delete control\.dataset\.failed;\s*try \{\s*dispose = module\.mountAssemblyMovie\(control, runway\);/);
  // A controller that throws as it mounts is no controller: the same 再読み込み.
  assert.match(
    source,
    /console\.error\("\[movie\] the controller could not be mounted", error\);\s*control\.dataset\.failed = "true";\s*showFallback\(\);/,
  );
  assert.equal(Number(source.match(/ASSEMBLY_MOVIE_SHOW_AT = ([\d.]+);/)?.[1]), MOVIE_SHOW_AT);
  assert.equal(source.match(/ASSEMBLY_MOVIE_RELOAD_LABEL = "([^"]+)";/)?.[1], MOVIE_PLAY_LABELS.retry);
  const engine = read("src/lib/rexonance-resonance.js");
  assert.match(engine, /runway\.addEventListener\?\.\("rexonance:assembly-wake", wakeAssembly\)/);
  assert.match(engine, /runway\.removeEventListener\?\.\("rexonance:assembly-wake", wakeAssembly\)/);
  assert.equal(MOVIE_WAKE_EVENT, "rexonance:assembly-wake");
  assert.equal(MOVIE_RETRY_EVENT, "rexonance:assembly-retry");
  // A slow connection's late first render keeps a reader who already scrolled
  // (to the runway, say) where they are: a fresh entry, no #section.
  const router = read("src/router.tsx");
  // 2026-12-12: a Dream dialog's own history entry (owner: Back closes only
  // the dialog) may hold restoration first; the first-render rule is unchanged.
  assert.match(
    router,
    /\? !dreamDialogHoldsScroll\(\) && !readerScrolledBeforeFirstRender\(\) && !poppedOntoShownEntry\(\)\s*: false,/,
  );
  assert.match(router, /\(navigation\?\.type \?\? "navigate"\) === "navigate" && window\.scrollY > 0/);
  assert.match(router, /if \(window\.location\.hash\.length > 1\) return false;/);
  // The guide's retry no longer needs the runway near (its button stands above it).
  assert.match(
    engine,
    /const retryAssembly = \(event\) => \{\s*if \(runway\.dataset\.rznLoad !== "error" \|\| !pageActive \|\| document\.hidden \|\| disposed\) return;/,
  );
});

test("the pill never stands over a selector rail docked beside it: it lifts above the tablist (--mc-lift), on every tier", () => {
  const source = read("src/lib/assembly-movie.ts");
  assert.match(source, /MOVIE_RAIL_GAP = 10;/);
  assert.match(source, /MOVIE_RAIL_SELECTOR =\s*'\[role="tablist"\], \.ffs-assembly-controls > :is\(a, button\), \.rxs-assembly-footer \.rxs-assembly-controls > a'/);
  assert.match(source, /querySelectorAll\?\.\(MOVIE_RAIL_SELECTOR\)/);
  assert.match(source, /setProperty\("--mc-lift", `\$\{next\}px`\)/);
  const css = read("src/styles-assembly-movie.css");
  // The pill and the sheet that opens above it (landscape tiers) follow the lift.
  const lifted = css.match(/var\(--mc-safe-bottom\) \+ var\(--mc-lift, 0px\)/g) ?? [];
  assert.equal(lifted.length, 4);
  // Lifted, the pill steps out of the right corner (the floating menu button's).
  assert.match(source, /control\.dataset\.lifted = "true"/);
  assert.match(css, /\.rzn-movie\[data-lifted\] \.rzn-movie-pill \{\s*right: auto;/);
});

test("a play from the start asks the runway first: a page whose suit leaves on its own sequence is waited for, every other page plays at once", () => {
  assert.equal(MOVIE_LEAVE_EVENT, "rexonance:assembly-leave");
  assert.ok(MOVIE_LEAVE_WAIT_MS >= 2000 && MOVIE_LEAVE_WAIT_MS <= 4000);
  const ended = () => {
    const t = environment();
    const dispose = mountAssemblyMovie(t.control, t.runway, t.env);
    t.play.fire("click");
    for (let k = 0; k < 60 * 24 + 70 && t.control.dataset.state === "playing"; k += 1) t.tick();
    assert.equal(t.control.dataset.state, "ended");
    return { t, dispose };
  };
  // No listener (FAR FROM, ILLUSIONCULUM, META UNITAS): asked, not waited for.
  {
    const { t, dispose } = ended();
    const asked = [];
    t.runway.addEventListener(MOVIE_LEAVE_EVENT, (event) => asked.push(event));
    t.play.fire("click");
    assert.equal(asked.length, 1);
    assert.equal(asked[0].cancelable, true);
    assert.equal(typeof asked[0].detail.done, "function");
    assert.equal(t.control.dataset.state, "playing", "plays at once");
    t.tick();
    assert.ok(t.progress() < 0.01);
    // Mid-movie (not from the start) nobody is asked.
    for (let k = 0; k < 30; k += 1) t.tick();
    t.play.fire("click");
    assert.equal(t.control.dataset.state, "paused");
    t.play.fire("click");
    assert.equal(asked.length, 1);
    dispose();
  }
  // Rexonance's retract: the page cancels the event and answers when it is over.
  {
    const { t, dispose } = ended();
    let done = null;
    t.runway.addEventListener(MOVIE_LEAVE_EVENT, (event) => {
      event.preventDefault();
      done = event.detail.done;
    });
    const at = t.scrollY();
    t.play.fire("click");
    assert.equal(t.control.dataset.state, "ended", "waits on the finished suit");
    assert.equal(t.scrollY(), at, "the page has not moved");
    // A second press while it leaves asks nothing more.
    const first = done;
    t.restart.fire("click");
    assert.equal(done, first);
    assert.equal(t.control.dataset.state, "ended");
    done(true);
    assert.equal(t.control.dataset.state, "playing");
    t.tick();
    assert.ok(t.progress() < 0.01, "then from the start");
    // An answer twice is one answer.
    done(true);
    assert.equal(t.control.dataset.state, "playing");
    dispose();
  }
  // The reader took the scroll while it left: no play behind their back.
  {
    const { t, dispose } = ended();
    let done = null;
    t.runway.addEventListener(MOVIE_LEAVE_EVENT, (event) => {
      event.preventDefault();
      done = event.detail.done;
    });
    t.restart.fire("click");
    done(false);
    assert.equal(t.control.dataset.state, "ended");
    assert.equal(t.frames.size, 0);
    // The next press asks again.
    t.restart.fire("click");
    done(true);
    assert.equal(t.control.dataset.state, "playing");
    dispose();
  }
  // The scrubber moved while the suit left (owner, 2026-11-11) — even one
  // step, which the runway's own scroll check would let pass: the play is
  // dropped, the runway told to end its sequence, and a late answer starts
  // nothing behind the reader's hand.
  {
    const { t, dispose } = ended();
    let done = null;
    let cancelled = 0;
    t.runway.addEventListener(MOVIE_LEAVE_EVENT, (event) => {
      event.preventDefault();
      done = event.detail.done;
    });
    t.runway.addEventListener(MOVIE_LEAVE_CANCEL_EVENT, () => (cancelled += 1));
    t.restart.fire("click");
    assert.equal(cancelled, 0);
    t.seek.fire("pointerdown");
    t.seek.value = String(MOVIE_SEEK_STEPS - 1);
    t.seek.fire("input");
    assert.equal(cancelled, 1, "the runway is told at the first input");
    assert.equal(t.control.dataset.state, "paused");
    const at = t.scrollY();
    done(true);
    assert.equal(t.control.dataset.state, "paused", "no play from the start under the scrubber");
    assert.equal(t.scrollY(), at, "the page stays where the scrubber put it");
    assert.equal(t.frames.size, 0);
    // Scrubbing on, fast: nothing more to call off, the page follows each input.
    for (const value of [40, 180, 3, 199, 77, MOVIE_SEEK_STEPS, 120]) {
      t.seek.value = String(value);
      t.seek.fire("input");
    }
    t.seek.fire("pointerup");
    assert.equal(cancelled, 1);
    assert.equal(t.seek.getAttribute("aria-valuetext"), "60%");
    assert.equal(t.control.dataset.state, "paused");
    assert.equal(t.frames.size, 0);
    // The wait's own timer is gone with it: nothing plays later either.
    for (let k = 0; k < 60 * 4; k += 1) t.tick();
    assert.equal(t.control.dataset.state, "paused");
    // The next press from the end asks again.
    t.seek.value = String(MOVIE_SEEK_STEPS);
    t.seek.fire("input");
    assert.equal(t.control.dataset.state, "ended");
    t.play.fire("click");
    assert.equal(cancelled, 1);
    done(true);
    assert.equal(t.control.dataset.state, "playing");
    dispose();
  }
  // The reader's own scroll while it left: the same.
  {
    const { t, dispose } = ended();
    let done = null;
    let cancelled = 0;
    t.runway.addEventListener(MOVIE_LEAVE_EVENT, (event) => {
      event.preventDefault();
      done = event.detail.done;
    });
    t.runway.addEventListener(MOVIE_LEAVE_CANCEL_EVENT, () => (cancelled += 1));
    t.restart.fire("click");
    t.user.wheel();
    assert.equal(cancelled, 1);
    done(true);
    assert.notEqual(t.control.dataset.state, "playing");
    assert.equal(t.frames.size, 0);
    // With no leave waiting, the reader's scroll tells the runway nothing.
    t.user.wheel();
    assert.equal(cancelled, 1);
    dispose();
  }
  // Every other page: nothing waits, so nothing is ever called off.
  {
    const { t, dispose } = ended();
    let cancelled = 0;
    t.runway.addEventListener(MOVIE_LEAVE_CANCEL_EVENT, () => (cancelled += 1));
    t.restart.fire("click");
    t.seek.value = "50";
    t.seek.fire("input");
    t.user.wheel();
    assert.equal(cancelled, 0);
    dispose();
  }
});

function readyMovieLeave(form, site = "rexonance") {
  const t = environment({ withClips: true });
  t.control.dataset.site = site;
  t.runway.dataset.form = form;
  t.document.location = { pathname: "/rexonance-saga", hash: "#assembly-replay" };
  const start = t.top - t.pinTop;
  t.user.scroll(start + t.travel + 130);
  const timers = new Map();
  let timerId = 0;
  t.env.setTimeout = (callback, delay) => {
    assert.equal(delay, MOVIE_LEAVE_WAIT_MS);
    timers.set(++timerId, callback);
    return timerId;
  };
  t.env.clearTimeout = (id) => timers.delete(id);
  let clickCaptured = false;
  const listen = t.env.addEventListener;
  t.env.addEventListener = (type, callback, options) => {
    if (type === "click") clickCaptured = options?.capture;
    listen(type, callback);
  };
  const answers = [];
  t.runway.addEventListener(MOVIE_LEAVE_EVENT, (event) => {
    event.preventDefault();
    answers.push(event.detail.done);
  });
  const dispose = mountAssemblyMovie(t.control, t.runway, t.env);
  const show = (isIntersecting) => t.observers[0].callback([{ isIntersecting }]);
  show(true);
  const replay = () => assert.equal(requestAssemblyRestart(t.runway), true);
  const change = () => {
    for (const observer of t.mutations)
      if (observer.options.attributeFilter.includes("data-form"))
        observer.callback([{ attributeName: "data-form" }]);
  };
  const chapter = (href, { footer = false, ...event } = {}) => {
    // The guarded side menu's click reaches Window in capture only.
    if (href.startsWith("/") && !clickCaptured) return;
    const link = {
      getAttribute: (key) => key === "href" ? href : null,
      closest: (selector) => footer && selector === ".rxs-assembly-footer" ? {} : null,
    };
    t.windowListeners.get("click")?.({ button: 0, target: { closest: () => link }, ...event });
  };
  const settled = () => {
    assert.equal(timers.size, 0, "no leave timeout remains");
    assert.equal(t.windowListeners.has("click"), false, "no capture listener remains");
    assert.equal(t.windowListeners.has("hashchange"), false, "no hash listener remains");
  };
  return { ...t, dispose, start, timers, answers, show, replay, change, chapter, settled };
}

test("a ready Rexonance footer replay yields during the final suit's leave", () => {
  const actions = {
    stages: (t) => t.chapter("#stages"),
    guarded: (t) => {
      // GuardedLink may jump to the already recorded hash.
      t.chapter("/rexonance-saga#stages");
    },
    hashchange: (t) => {
      t.document.location.hash = "#stages";
      t.windowListeners.get("hashchange")?.();
      t.document.location.hash = "#assembly-replay";
    },
    history: (t) => { t.document.location.hash = "#stages"; },
    pageDown: (t) => t.user.key("PageDown"),
    wheel: (t) => t.user.wheel(),
    form: (t) => {
      t.runway.dataset.form = t.runway.dataset.form === "max" ? "ultra" : "max";
      t.change();
    },
  };
  for (const form of ["max", "ultra"])
    for (const [action, move] of Object.entries(actions)) {
      const t = readyMovieLeave(form);
      try {
        if (action === "guarded") t.document.location.hash = "#stages";
        t.replay();
        assert.equal(t.answers.length, 1);
        assert.equal(t.scrolls.length, 0);
        const [timeout] = t.timers.values();
        move(t);
        if (action !== "form") {
          t.user.scroll(t.scrollY() + 740);
          t.show(false);
        }
        // A surge becoming invisible can answer success, in either order
        // with the fallback timer. The old replay must still be abandoned.
        (form === "max" ? t.answers[0] : timeout)(true);
        (form === "max" ? timeout : t.answers[0])(true);
        assert.equal(t.scrolls.length, 0, `${form} ${action} did not take back the scroll`);
        assert.equal(t.control.dataset.state, "idle");
        assert.equal(t.sent.filter((event) => event === MOVIE_LEAVE_CANCEL_EVENT).length, 1);
        t.settled();
      } finally {
        t.dispose();
      }
    }
});

test("Rexonance leaves keep the latest explicit replay and release it on completion or teardown", () => {
  for (const action of ["normal", "footer", "modified", "new before observer", "new after observer", "hidden", "dispose", "other rider"]) {
    const t = readyMovieLeave("max", action === "other rider" ? "far-from" : "rexonance");
    try {
      t.replay();
      const [firstTimeout] = t.timers.values();
      if (action === "footer") {
        t.chapter("#assembly", { footer: true });
        t.replay();
        assert.equal(t.answers.length, 1, "the same fade is kept");
        assert.equal(t.timers.size, 1, "the second click keeps only one timer");
      } else if (action === "modified") {
        t.chapter("#stages", { ctrlKey: true });
      } else if (action.startsWith("new")) {
        t.runway.dataset.form = "ultra";
        if (action === "new before observer") t.replay();
        t.change();
        if (action === "new after observer") {
          t.replay();
          t.answers[0](true);
          firstTimeout();
          assert.equal(t.scrolls.length, 0, "a stale answer cannot start the new request");
        }
      } else if (action === "hidden") {
        t.document.hidden = true;
        t.documentListeners.get("visibilitychange")();
        t.document.hidden = false;
        t.documentListeners.get("visibilitychange")();
      } else if (action === "dispose") {
        t.dispose();
      } else if (action === "other rider") {
        t.chapter("#stages");
        t.document.location.hash = "#stages";
        t.user.key("PageDown");
      }
      t.answers.at(-1)(true);
      firstTimeout();
      t.settled();
      assert.deepEqual(t.scrolls, ["hidden", "dispose"].includes(action) ? [] : [t.start], action);
    } finally {
      t.dispose();
    }
  }
});

test("Far From plays distinct subpixel fire frames and returns the runway to the reader on pause", () => {
  const t = environment({ travel: 1800 });
  t.runway.id = "far-from-assembly-runway";
  t.runway.dataset.form = "ultra";
  const values = [];
  t.runway.addEventListener("rexonance:assembly-film-frame", (event) => values.push(event.detail));
  const dispose = mountAssemblyMovie(t.control, t.runway, t.env);
  t.seek.value = String(Math.round(0.92 * MOVIE_SEEK_STEPS));
  t.seek.fire("input");
  t.play.fire("click");
  for (let k = 0; k < 31; k++) t.tick();
  assert.ok(values.length >= 28);
  assert.ok(values.at(-1) > values[0] && values.at(-1) < 0.925);
  assert.equal(new Set(values).size, values.length);
  assert.ok(new Set(values.map((p) => Math.round(p * t.travel))).size < values.length / 2);
  t.user.wheel();
  assert.equal(t.control.dataset.state, "paused");
  assert.equal(values.at(-1), null);
  dispose();
});

test("native arrows can visit each movie excerpt and leave the same excerpt available for replay", () => {
  const t = environment({ withClips: true });
  t.control.dataset.site = "rexonance";
  const dispose = mountAssemblyMovie(t.control, t.runway, t.env);
  const choose = ({ label, from, to }) => {
    t.clip.value = label;
    t.clip.selectedOptions = [{ dataset: { from: String(from), to: String(to) } }];
    t.clip.fire("change");
    assert.ok(Math.abs(t.progress() - from) < 0.001);
  };
  try {
    t.toggle.fire("click");
    for (const clip of REXONANCE_MOVIE_CLIPS.standard) {
      t.clip.fire("keydown", { key: "ArrowDown" });
      choose(clip);
      t.clip.fire("keyup", { key: "ArrowDown" });
      assert.equal(t.clip.value, clip.label);
      assert.equal(t.control.dataset.open, "true");
    }
    t.clip.fire("blur");
    assert.equal(t.clip.value, "");
    const clip = REXONANCE_MOVIE_CLIPS.standard[1];
    for (const open of ["pointerdown", "keydown"]) {
      t.clip.fire("keydown", { key: "ArrowUp" });
      choose(clip);
      t.clip.fire("keyup", { key: "ArrowUp" });
      t.clip.fire(open, { key: "ArrowDown", altKey: true });
      assert.equal(t.clip.value, "");
      choose(clip);
      assert.equal(t.clip.value, "");
      assert.equal(t.control.dataset.open, undefined);
    }
  } finally {
    dispose();
  }
  assert.equal(t.clip.listeners.size, 0);
});

test("form-specific excerpts stop at their own endpoint and replay without changing the full movie", () => {
  const t = environment({ withClips: true });
  const dispose = mountAssemblyMovie(t.control, t.runway, t.env);
  try {
    for (const [form, clips] of Object.entries(REXONANCE_MOVIE_CLIPS)) {
      t.runway.dataset.form = form;
      for (const { from, to } of clips) {
        t.clip.selectedOptions = [{ dataset: { from: String(from), to: String(to) } }];
        for (let attempt = 0; attempt < 2; attempt++) {
          t.clip.fire("change");
          assert.ok(Math.abs(t.progress() - from) < 0.001);
          assert.equal(t.control.dataset.state, "playing");
          // Cover the full first armour clip through the boots. Require
          // the specified duration (one initial tick and frame rounding).
          const expected = (to - from) * MOVIE_DURATION_MS / FRAME;
          let frames = 0;
          while (frames < expected + 2 && t.frames.size) {
            t.tick();
            frames++;
          }
          assert.ok(Math.abs(frames - 1 - expected) <= 1.0001, form + " clip clock");
          assert.equal(t.control.dataset.state, "paused");
          assert.ok(Math.abs(t.progress() - to) < 0.001);
          assert.equal(t.frames.size, 0);
        }
      }
    }
    t.clip.fire("change");
    t.restart.fire("click");
    for (let i = 0; i < 1500 && t.frames.size; i++) t.tick();
    assert.equal(t.control.dataset.state, "ended", "a form replay owns the entire timeline");
    t.setLoad("error");
    assert.equal(t.clip.disabled, true);
    t.clip.fire("change");
    assert.equal(t.frames.size, 0);
    t.setLoad("static");
    assert.equal(t.clip.disabled, true);
  } finally { dispose(); }
  assert.equal(t.clip.listeners.size, 0);
});

test("only the standard Rexonance flight receives unrounded movie positions and releases them on pause", () => {
  for (const form of ["standard", "ultra", "max"]) {
    const t = environment({ travel: 940 });
    t.runway.id = "assembly-runway";
    t.runway.dataset.form = form;
    const values = [];
    t.runway.addEventListener("rexonance:assembly-film-frame", (event) => values.push(event.detail));
    const dispose = mountAssemblyMovie(t.control, t.runway, t.env);
    try {
      t.seek.value = String(Math.round(0.32 * MOVIE_SEEK_STEPS));
      t.seek.fire("input");
      t.play.fire("click");
      for (let k = 0; k < 61; k++) t.tick(1000 / 120);
      if (form === "standard") {
        assert.equal(values.length, 61);
        assert.equal(new Set(values).size, values.length);
        assert.ok(new Set(values.map(q => Math.round(q * t.travel))).size < 24);
        for (let i = 1; i < values.length; i++) {
          assert.ok(Math.abs(values[i] - values[i - 1] - 1000 / (120 * MOVIE_DURATION_MS)) < 1e-10);
        }
        t.user.wheel();
        assert.equal(values.at(-1), null);
        t.tick();
        assert.equal(values.length, 62);
      } else assert.deepEqual(values, []);
    } finally {
      dispose();
    }
  }
});
