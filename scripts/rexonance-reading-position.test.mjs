import assert from "node:assert/strict";
import test from "node:test";
import {
  mountRexonanceReadingPosition,
  rexonanceMoviePlaying,
  rexonanceReadingAnchor,
  rexonanceReadingOffset,
} from "../src/lib/rexonance-reading-position.ts";

/** A page whose runway moves when the window turns, under stub globals. */
function rotatingPage({ movieState = null, still = false } = {}) {
  const saved = {};
  const globals = {
    innerWidth: 390,
    innerHeight: 844,
    scrollY: 9000,
    visualViewport: { scale: 1 },
    location: { pathname: "/rexonance-saga", hash: "#assembly" },
  };
  const listeners = new Map();
  const frames = [];
  const scrolls = [];
  let runwayTop = 8000;
  let reserve = 0;
  const pin = () => (globals.innerWidth === 390 ? 70 : 56);
  const margin = () => pin() + 24 + reserve;
  const frame = {
    get offsetHeight() {
      return Math.min(globals.innerHeight - pin(), 1100);
    },
  };
  const runwayHeight = () => (still ? frame.offsetHeight + 2 : 3000);
  const section = (id, top, height) => ({
    id,
    querySelector: (selector) =>
      id === "assembly-runway" && selector === ".rzn-frame" ? frame : null,
    get offsetHeight() {
      return height();
    },
    getBoundingClientRect: () => ({ top: top() - globals.scrollY }),
  });
  const sections = [
    section(
      "p14",
      () => runwayTop - 2700,
      () => 2000,
    ),
    section(
      "assembly",
      () => runwayTop - 700,
      () => 700,
    ),
    section("assembly-runway", () => runwayTop, runwayHeight),
    section(
      "stages",
      () => runwayTop + runwayHeight() + 128.4,
      () => 2000,
    ),
  ];
  const control = { dataset: { state: movieState ?? "idle" } };
  const seek = {};
  const page = {
    addEventListener: (type, callback) => listeners.set(type, callback),
    removeEventListener: (type) => listeners.delete(type),
    querySelectorAll: () => sections,
    querySelector: (selector) => {
      if (selector === ".rzn-movie-seek input") return seek;
      return selector === '.rzn-movie[data-state="playing"]' && control.dataset.state === "playing"
        ? control
        : null;
    },
  };
  const stubs = {
    ...globals,
    getComputedStyle: (el) =>
      el === frame
        ? { position: still ? "relative" : "sticky", top: still ? "auto" : `${pin()}px` }
        : { scrollMarginTop: el.id === "assembly-runway" ? "0px" : `${margin()}px` },
    requestAnimationFrame: (callback) => frames.push(callback),
    cancelAnimationFrame: (id) => {
      if (id) frames[id - 1] = () => {};
    },
    scrollTo: ({ top }) => {
      scrolls.push(top);
      globals.scrollY = top;
    },
    addEventListener: page.addEventListener,
    removeEventListener: page.removeEventListener,
    ResizeObserver: class {
      observe() {}
      disconnect() {}
    },
  };
  for (const key of Object.keys(stubs)) {
    saved[key] = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, {
      configurable: true,
      get: () => (key in globals ? globals[key] : stubs[key]),
      set: (next) => {
        if (key in globals) globals[key] = next;
        else stubs[key] = next;
      },
    });
  }
  saved.window = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", { configurable: true, value: globalThis });
  const restore = () => {
    for (const [key, descriptor] of Object.entries(saved))
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
  };
  return {
    page,
    control,
    globals,
    scrolls,
    listeners,
    restore,
    reflow(offset, bar = 0) {
      runwayTop += offset;
      reserve += bar;
    },
    /** The window turns: wider, the runway higher up. */
    rotate(height = 390, width = 844, top = 6000) {
      globals.innerWidth = width;
      globals.innerHeight = height;
      runwayTop = top;
      listeners.get("resize")?.();
    },
    flushFrames(count = 4) {
      for (let k = 0; k < count && frames.length; k += 1)
        frames.splice(0).forEach((frame) => frame(0));
    },
  };
}

function chapterTop(t, id) {
  const target = t.page.querySelectorAll().find((el) => el.id === id);
  return (
    target.getBoundingClientRect().top +
    t.globals.scrollY -
    parseFloat(getComputedStyle(target).scrollMarginTop)
  );
}

function backToStages(t, y) {
  t.control.dataset.state = "paused";
  t.globals.location.hash = "#stages";
  t.globals.scrollY = y;
  t.listeners.get("popstate")?.();
}

test("chapter landings below the fixed header survive a turn on both sides of the runway", () => {
  for (const [id, still] of [
    ["assembly", false],
    ["stages", false],
    ["stages", true],
  ]) {
    const t = rotatingPage({ still });
    try {
      const landing = () => chapterTop(t, id);
      t.globals.scrollY = Math.round(landing());
      const dispose = mountRexonanceReadingPosition(t.page);
      t.rotate();
      t.flushFrames();
      assert.ok(Math.abs(t.scrolls.at(-1) - landing()) <= 1, `${id}, still=${still}`);
      dispose();
    } finally {
      t.restore();
    }
  }
});

test("Back to a chapter preserves its landing through a turn during movie playback", () => {
  for (const timing of ["before", "concurrent", "first frame", "settled"]) {
    const t = rotatingPage({ movieState: "playing" });
    try {
      const dispose = mountRexonanceReadingPosition(t.page);
      const saved = Math.round(chapterTop(t, "stages"));
      if (timing === "before") backToStages(t, saved);
      if (timing === "concurrent") {
        t.globals.innerWidth = 844;
        backToStages(t, saved);
      }
      t.rotate();
      if (timing === "first frame" || timing === "settled") {
        t.flushFrames(timing === "settled" ? 4 : 1);
        backToStages(t, saved);
      }
      t.flushFrames();
      assert.ok(Math.abs(t.globals.scrollY - chapterTop(t, "stages")) <= 1, timing);
      dispose();
      assert.equal(t.listeners.size, 0);
    } finally {
      t.restore();
    }
  }
});

test("only a previous width's chapter landing can realign after history restoration", () => {
  for (const mode of [
    "rounded",
    "manual",
    "older",
    "movie",
    "key",
    "scroll",
    "new hash",
    "new route",
  ]) {
    const t = rotatingPage({ movieState: "playing" });
    try {
      const dispose = mountRexonanceReadingPosition(t.page);
      const saved = chapterTop(t, "stages") + (mode === "manual" ? 1.1 : 1);
      t.rotate();
      t.flushFrames();
      if (mode === "older") {
        t.rotate(720, 1200, 6900);
        t.flushFrames();
      }
      backToStages(t, saved);
      t.flushFrames(1);
      if (mode === "key") t.listeners.get("keydown")();
      if (mode === "movie") t.control.dataset.state = "playing";
      if (mode === "new route") t.globals.location.pathname = "/far-from-saga";
      if (mode === "new hash") t.globals.location.hash = "#p14";
      if (mode === "scroll") {
        t.globals.scrollY += 30;
        t.listeners.get("scroll")();
      }
      const expected = mode === "rounded" ? chapterTop(t, "stages") : t.globals.scrollY;
      t.flushFrames();
      assert.equal(t.globals.scrollY, expected, mode);
      dispose();
    } finally {
      t.restore();
    }
  }
});

test("a chapter landing follows the bar and upstream cards as their post-turn layout settles", () => {
  for (const id of ["assembly", "stages"]) {
    const t = rotatingPage({ still: true });
    try {
      t.globals.location.hash = "#" + id;
      t.globals.scrollY = Math.round(chapterTop(t, id));
      const dispose = mountRexonanceReadingPosition(t.page);
      t.rotate();
      t.flushFrames(2);
      assert.ok(Math.abs(t.globals.scrollY - chapterTop(t, id)) <= 1);
      // The header's ResizeObserver updates its reserve on the next frame.
      t.reflow(-23.375, -12);
      t.flushFrames(1);
      t.reflow(-19.453);
      t.flushFrames(1);
      assert.ok(Math.abs(t.globals.scrollY - chapterTop(t, id)) <= 1, id);
      const done = t.scrolls.length;
      t.flushFrames(10);
      t.reflow(125);
      t.flushFrames(5);
      assert.equal(t.scrolls.length, done);
      dispose();
    } finally {
      t.restore();
    }
  }
});

test("later layout cannot undo a new gesture, route, scroll, zoom, or movie", () => {
  for (const mode of [
    "wheel",
    "touchstart",
    "keydown",
    "pointerdown",
    "movie",
    "hash",
    "route",
    "scroll",
    "zoom",
    "unmount",
    "reading",
    "still",
  ]) {
    const t = rotatingPage();
    try {
      t.globals.scrollY = chapterTop(t, "assembly") + (mode === "reading" ? 80 : 0);
      const dispose = mountRexonanceReadingPosition(t.page);
      t.rotate();
      t.flushFrames(2);
      assert.equal(t.scrolls.length, 1);
      if (mode === "movie") t.control.dataset.state = "playing";
      if (mode === "hash") t.globals.location.hash = "#stages";
      if (mode === "route") t.globals.location.pathname = "/world";
      if (mode === "zoom") t.globals.visualViewport.scale = 1.5;
      if (mode === "scroll") t.globals.scrollY += 100;
      if (mode === "unmount") dispose();
      t.listeners.get(mode)?.();
      if (mode !== "still") t.reflow(-42, -12);
      t.flushFrames(10);
      assert.equal(t.scrolls.length, 1, mode);
      if (mode !== "unmount") dispose();
    } finally {
      t.restore();
    }
  }
});

test("a paused seek drag can continue across a turn without another pointerdown", () => {
  for (const dragging of [true, false]) {
    const t = rotatingPage({ movieState: "paused" });
    try {
      const dispose = mountRexonanceReadingPosition(t.page);
      t.listeners.get("pointerdown")();
      t.rotate();
      t.flushFrames(1);
      const next = 6000 - 56 + 0.875 * (3000 - (390 - 56));
      if (dragging) t.globals.scrollY = next;
      const target = dragging ? t.page.querySelector(".rzn-movie-seek input") : {};
      t.listeners.get("input")?.({ target });
      t.listeners.get("scroll")();
      t.flushFrames();
      if (dragging) assert.equal(t.globals.scrollY, next);
      else assert.equal(t.scrolls.length, 1, "unrelated fields do not cancel a restore");
      dispose();
      assert.equal(t.listeners.size, 0);
    } finally {
      t.restore();
    }
  }
});

test("the last seek before resize survives either order of scroll and resize delivery", () => {
  const portrait = (q) => 8000 - 70 + q * (3000 - (844 - 70));
  const landscape = (q) => 6000 - 56 + q * (3000 - (390 - 56));
  for (const newLayout of [true, false]) {
    for (const scrollFirst of [false, true]) {
      const t = rotatingPage({ movieState: "paused" });
      try {
        t.globals.scrollY = portrait(0.48);
        const dispose = mountRexonanceReadingPosition(t.page);
        if (newLayout) {
          // The controller can already measure the new pin before resize.
          t.globals.innerWidth = 844;
          t.globals.innerHeight = 390;
          t.reflow(-2000);
        }
        t.globals.scrollY = (newLayout ? landscape : portrait)(0.875);
        t.listeners.get("input")({ target: t.page.querySelector(".rzn-movie-seek input") });
        if (scrollFirst) t.listeners.get("scroll")();
        t.rotate();
        if (!scrollFirst) t.listeners.get("scroll")();
        t.flushFrames();
        assert.equal(t.globals.scrollY, landscape(0.875));
        assert.equal(t.scrolls.length, newLayout ? 0 : 1);
        t.rotate(844, 390, 8000);
        t.flushFrames();
        assert.equal(t.globals.scrollY, portrait(0.875));
        dispose();
      } finally {
        t.restore();
      }
    }
  }
});

test("a movie starting or a gesture during a turn takes precedence over a pending restore", () => {
  for (const event of ["play", "pointerdown", "wheel", "touchstart", "keydown"]) {
    const t = rotatingPage();
    try {
      const dispose = mountRexonanceReadingPosition(t.page);
      t.rotate();
      t.flushFrames(1);
      if (event === "play") t.control.dataset.state = "playing";
      else t.listeners.get(event)();
      t.flushFrames();
      assert.deepEqual(t.scrolls, [], event);
      dispose();
    } finally {
      t.restore();
    }
  }
});

test("the movie keeps its final frame when a clip or the full run finishes during a turn", () => {
  for (const [before, end, state] of [
    [0.856, 0.86, "paused"],
    [0.995, 1, "ended"],
  ]) {
    const t = rotatingPage({ movieState: "playing" });
    try {
      const portrait = (q) => 8000 - 70 + q * (3000 - (844 - 70));
      t.globals.scrollY = portrait(before);
      const dispose = mountRexonanceReadingPosition(t.page);
      t.rotate();
      t.flushFrames(1);
      // The final movie tick measures the new runway before stopping.
      t.globals.scrollY = 6000 - 56 + end * (3000 - (390 - 56));
      t.control.dataset.state = state;
      t.listeners.get("scroll")();
      t.flushFrames();
      assert.deepEqual(t.scrolls, [], state);
      t.rotate(844, 390, 8000);
      t.flushFrames();
      assert.ok(Math.abs(t.globals.scrollY - portrait(end)) <= 1, state);
      dispose();
    } finally {
      t.restore();
    }
  }
});

test("a paused suit-up keeps the movie's exact progress when the sticky frame hits its height cap", () => {
  for (const progress of [0, 0.48, 0.91, 1]) {
    const t = rotatingPage({ movieState: "paused" });
    try {
      t.globals.scrollY = 8000 - 70 + progress * (3000 - (844 - 70));
      const dispose = mountRexonanceReadingPosition(t.page);
      t.rotate(1440);
      t.flushFrames();
      assert.ok(
        Math.abs(t.scrolls.at(-1) - (6000 - 56 + progress * (3000 - 1100))) <= 1,
        `q=${progress}`,
      );
      dispose();
    } finally {
      t.restore();
    }
  }
});

test("a turned window keeps the reader's place in the suit-up — unless the auto transformation movie plays, which keeps it itself", () => {
  for (const movieState of ["idle", "paused", "playing"]) {
    const t = rotatingPage({ movieState });
    try {
      const dispose = mountRexonanceReadingPosition(t.page);
      t.rotate();
      t.flushFrames();
      if (movieState === "playing")
        assert.deepEqual(
          t.scrolls,
          [],
          "the movie places the page each frame: no restore under it",
        );
      else assert.equal(t.scrolls.length, 1, `${movieState}: the place is restored`);
      dispose();
    } finally {
      t.restore();
    }
  }
  assert.equal(rexonanceMoviePlaying({ querySelector: () => null }), false);
});

test("orientation restores the suit-up fraction, not portrait pixels", () => {
  const portrait = [
    { id: "assembly", top: 8000, span: 700 },
    { id: "assembly-runway", top: 8700, span: 2200 },
    { id: "stages", top: 11700, span: 2000 },
  ];
  const landscape = [
    { id: "assembly", top: 6000, span: 500 },
    { id: "assembly-runway", top: 6500, span: 1800 },
    { id: "stages", top: 8700, span: 1500 },
  ];
  const anchor = rexonanceReadingAnchor(portrait, 9690);
  assert.deepEqual(anchor, { id: "assembly-runway", fraction: 0.45 });
  assert.equal(rexonanceReadingOffset(landscape, anchor), 7310);
});
test("reading anchors clamp gaps and tolerate a removed chapter", () => {
  const segments = [{ id: "performance", top: 100, span: 200 }];
  assert.equal(rexonanceReadingAnchor(segments, 0), null);
  assert.deepEqual(rexonanceReadingAnchor(segments, 500), { id: "performance", fraction: 1 });
  assert.equal(rexonanceReadingOffset([], { id: "removed", fraction: 0.5 }), null);
});
