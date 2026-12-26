import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";
import * as openingVisitState from "../src/lib/opening-visit-state.ts";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const title = read("src/components/cinematic/title-sequence.tsx");
const css = read("src/styles-opening-refinement.css");

// Exercise the actual entry handlers, not a second implementation of the
// phase machine. The optional committed effects and clock also cover delayed
// starts racing the first-frame entry; DOM/shaders remain browser QA work.
function entryRuntime({
  runEffects = false,
  profileDevice = {},
  prepaintProfile = false,
  withVideo = false,
  withLogo = false,
  diveImport,
  assetApi,
  assetDocument,
  prepare,
} = {}) {
  const state = [];
  const refs = [];
  const callbacks = [];
  const effects = [];
  let pendingEffects = [];
  let stateIndex = 0;
  let refIndex = 0;
  let callbackIndex = 0;
  let effectIndex = 0;
  let now = 0;
  let timerId = 0;
  const timers = new Map();
  const stored = new Map();
  const navigations = [];
  const handoffs = [];
  const chunkRequests = [];
  class Element {
    closest() { return null; }
  }
  const events = new EventTarget();
  const document = assetDocument ?? new EventTarget();
  Object.assign(document, {
    hidden: false,
    visibilityState: "visible",
    activeElement: null,
    documentElement: {
      dataset: {},
      setAttribute(name, value) {
        if (name.startsWith("data-")) {
          const key = name.slice(5).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
          this.dataset[key] = value;
        }
      },
    },
  });
  const runtime = {
    location: { pathname: "/", search: "" },
    sessionStorage: {
      setItem: (key, value) => stored.set(key, value),
      getItem: (key) => stored.get(key) ?? null,
      removeItem: (key) => stored.delete(key),
    },
    matchMedia: () => ({ matches: false }),
    addEventListener: events.addEventListener.bind(events),
    removeEventListener: events.removeEventListener.bind(events),
    setTimeout(callback, delay = 0) {
      const id = ++timerId;
      timers.set(id, { callback, at: now + delay });
      return id;
    },
    clearTimeout: (id) => timers.delete(id),
  };
  runtime.requestAnimationFrame = (callback) => runtime.setTimeout(() => callback(now), 16);
  runtime.cancelAnimationFrame = runtime.clearTimeout;
  const navigator = { hardwareConcurrency: 8, ...profileDevice };
  runtime.navigator = navigator;
  if (prepaintProfile) {
    const profile = {};
    runInNewContext(ts.transpileModule(read("src/lib/device-profile-gate.js"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS },
    }).outputText, { exports: profile });
    runInNewContext(profile.DEVICE_PROFILE_SCRIPT, { window: runtime, document, navigator });
  }
  const video = {
    currentTime: 0,
    plays: 0,
    pauses: 0,
    play() { this.plays++; return Promise.resolve(); },
    pause() { this.pauses++; },
  };
  const Particles = () => undefined;
  const sameDeps = (before, after) =>
    before && after && before.length === after.length && after.every((dep, i) => Object.is(dep, before[i]));
  const react = {
    memo: (component) => component,
    useState: (initial) => {
      const index = stateIndex++;
      if (!(index in state)) state[index] = typeof initial === "function" ? initial() : initial;
      return [
        state[index],
        (value) => {
          state[index] = typeof value === "function" ? value(state[index]) : value;
        },
      ];
    },
    useRef: (initial) => {
      const index = refIndex++;
      return (refs[index] ??= { current: initial });
    },
    useCallback: (callback, deps) => {
      const index = callbackIndex++;
      if (!sameDeps(callbacks[index]?.deps, deps)) callbacks[index] = { callback, deps };
      return callbacks[index].callback;
    },
    useEffect(callback, deps) {
      if (!runEffects) return;
      const index = effectIndex++;
      if (!sameDeps(effects[index]?.deps, deps)) pendingEffects.push({ index, callback, deps });
    },
  };
  const router = {
    history: { location: { state: { __TSR_key: "opening" } } },
    subscribe: () => () => {},
    preloadRoute: async () => undefined,
  };
  const loadGate = {
    prepare,
    go: (options) =>
      new Promise((resolve, reject) => navigations.push({ options, resolve, reject })),
    beginOpeningHandoff: (options) => handoffs.push(options),
  };
  const jsx = (type, props) => ({ type, props });
  // The title and command deck share the original two-paint clock.
  const visualPaint = {};
  runInNewContext(ts.transpileModule(read("src/lib/visual-paint.ts"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText, { exports: visualPaint, window: runtime });
  const exports = {};
  const code = ts.transpileModule(title, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  runInNewContext(code, {
    exports,
    window: runtime,
    document,
    navigator,
    Element,
    HTMLElement: Element,
    performance: { now: () => now, getEntriesByType: () => [] },
    URLSearchParams,
    require: (name) => {
      if (name === "@/lib/visual-paint") return visualPaint;
      if (name === "@/lib/opening-visit-state") return openingVisitState;
      if (name === "react") return react;
      if (name === "react/jsx-runtime") return { jsx, jsxs: jsx, Fragment: "fragment" };
      if (name === "@tanstack/react-router") return { useRouter: () => router };
      if (name === "@/components/load-gate")
        return { useLoadGate: () => loadGate };
      if (name === "@/lib/opening-logo")
        return {
          OPENING_LOGO_FIRST: { src: "/ice.webp" },
          OPENING_LOGO_FINAL: { src: "/prism.webp" },
        };
      if (name === "@/lib/asset-loader")
        return assetApi ?? {
          WORLD_ENTER_ASSETS: ["/world.webp"],
          preloadAssets: async () => undefined,
          assetsWarmed: () => true,
          warmedSource: (source) => source,
        };
      // Startup delivery adds an idle stylesheet hint, not a different title clock/handler.
      if (name === "@/lib/opening-destination-styles") return { preloadOpeningDestinationStyles() {} };
      if (name === "./opening-timing") return { OPENING_BURN: { start: 2.6 } };
      if (name === "./particles") return { Particles };
      // 2026-11-23: the atmosphere video picks its edition by render quality.
      if (name === "@/lib/rendering-profile")
        return {
          prefersLightweightRendering: () => document.documentElement.dataset.worldEffects === "economy",
        };
      if (name === "./opening-burn" || name === "./opening-dive") {
        chunkRequests.push(name);
        return name === "./opening-dive"
          ? diveImport ?? { releaseOpeningDivePrepared() {} }
          : { releaseOpeningBurn() {}, mountOpeningBurn() { return () => {}; } };
      }
      return {};
    },
  });
  const nodes = (node) => {
    if (!node || typeof node !== "object") return [];
    return [node, ...[node.props?.children].flat(2).flatMap(nodes)];
  };
  return {
    state,
    router,
    navigations,
    handoffs,
    stored,
    runtime,
    timers,
    document,
    video,
    chunkRequests,
    holdsPoster(image) { return refs.some((ref) => ref.current?.image === image); },
    coverPrint() { return refs.find((ref) => ref.current?.print)?.current.print; },
    pageHide() { events.dispatchEvent(new Event("pagehide")); },
    key(key, options = {}) {
      const event = new Event("keydown", { cancelable: true });
      const target = new Element();
      if (options.textEntry) target.closest = () => target;
      for (const [name, value] of Object.entries({ key, repeat: false, target, ...options })) {
        if (name !== "handled" && name !== "textEntry") Object.defineProperty(event, name, { value });
      }
      if (options.handled) event.preventDefault();
      events.dispatchEvent(event);
      return event;
    },
    visibility(hidden) {
      document.hidden = hidden;
      document.visibilityState = hidden ? "hidden" : "visible";
      document.dispatchEvent(new Event("visibilitychange"));
    },
    pageShow() {
      const event = new Event("pageshow");
      Object.defineProperty(event, "persisted", { value: true });
      events.dispatchEvent(event);
    },
    unmount() {
      for (const effect of effects) effect?.cleanup?.();
      effects.length = 0;
      pendingEffects = [];
    },
    advance(ms) {
      const target = now + ms;
      for (;;) {
        const next = [...timers.entries()]
          .filter(([, timer]) => timer.at <= target)
          .sort((a, b) => a[1].at - b[1].at)[0];
        if (!next) break;
        const [id, timer] = next;
        timers.delete(id);
        now = timer.at;
        timer.callback();
      }
      now = target;
    },
    render() {
      stateIndex = 0;
      refIndex = 0;
      callbackIndex = 0;
      effectIndex = 0;
      const tree = exports.TitleSequence();
      const all = nodes(tree);
      if (withLogo) all.find((node) => node.props?.className === "cine-logo-core").props.imageRef.current = {
        currentSrc: "/prism.webp",
        getBoundingClientRect: () => ({ left: 40, top: 100, width: 240, height: 160 }),
      };
      if (withVideo) all.find((node) => node.props?.className === "cine-atmosphere").props.ref.current = video;
      const commit = pendingEffects;
      pendingEffects = [];
      for (const { index, callback, deps } of commit) {
        effects[index]?.cleanup?.();
        effects[index] = { deps, cleanup: callback() };
      }
      return {
        tree,
        shortcuts: all
          .filter((node) => node.props?.className?.startsWith("cine-work-shortcut "))
          .map((node) => node.props),
        enter: all.find((node) => node.props?.className === "cine-btn cine-btn-primary").props,
        skip: all.find((node) => node.props?.className === "cine-ghost cine-skip").props,
        replay: all.find((node) => node.props?.className === "cine-btn cine-btn-secondary").props,
        particles: all.find((node) => node.type === Particles).props,
      };
    },
  };
}

const flush = async () => {
  for (let i = 0; i < 6; i++) await Promise.resolve();
};

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((settle, fail) => { resolve = settle; reject = fail; });
  return { promise, resolve, reject };
}

const DIVE_BITMAP_COUNT = 3;

// Use the real module-global preparation/release implementation so the test
// covers invalidating pending decodes, not a fake engine's cleanup counter.
function diveBitmapRuntime() {
  const pendingImages = [];
  const closedImages = [];
  const loadImage = (source) => {
    const result = deferred();
    pendingImages.push({ source, ...result });
    return result.promise;
  };
  const exports = {};
  runInNewContext(ts.transpileModule(read("src/components/cinematic/opening-dive.ts"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText, {
    exports,
    window: { clearTimeout() {}, matchMedia: () => ({ matches: false }) },
    navigator: {},
    require(name) {
      if (name === "./opening-gl") return {
        loadGlImage: loadImage,
        closeGlImage: (image) => closedImages.push(image),
      };
      return {};
    },
  });
  const resolveImages = (from = 0, to = Number.POSITIVE_INFINITY) => {
    for (const [index, image] of pendingImages.entries()) {
      if (index >= from && index < to) image.resolve({ id: index, source: image.source });
    }
  };
  return { engine: exports, pendingImages, closedImages, resolveImages };
}

function assertAllDiveBitmapsClosed(bitmaps, count = DIVE_BITMAP_COUNT) {
  assert.equal(bitmaps.closedImages.length, count, "all dive bitmaps close");
  assert.equal(new Set(bitmaps.closedImages).size, count, "every bitmap closes exactly once");

}

test("the entrance is hidden and disabled throughout idle and playing", () => {
  const ui = entryRuntime();
  for (const phase of ["idle", "playing"]) {
    ui.state[0] = phase;
    const view = ui.render();
    assert.equal(view.enter.disabled, true);
    assert.equal(view.replay.hidden, true);
    assert.equal(view.replay.disabled, true);
    assert.equal(view.tree.props["data-opening-entry"], "pending");
    view.enter.onClick();
    assert.equal(ui.navigations.length, 0);
    assert.equal(ui.handoffs.length, 0);
  }
  assert.match(css, /:not\(\[data-opening-entry="ready"\]\) \.cine-replay-slot\s*\{[^}]*visibility: hidden;[^}]*pointer-events: none;/);
});

test("the ready control deck passes empty pointer hits through while enabled child buttons remain live", () => {
  assert.match(
    css,
    /\.cine-stage\[data-opening-entry="ready"\] \.cine-replay-slot \{[^}]*opacity: 1;[^}]*pointer-events: none;/,
  );
  assert.match(
    css,
    /\.cine-stage\[data-opening-entry="ready"\] \.cine-replay-slot > \.cine-btn:not\(:disabled\) \{\s*pointer-events: auto;/,
  );
});

test("SKIP has its own row above the final entrance at narrow portrait and short landscape sizes", () => {
  assert.match(css, /bottom: calc\(max\(10vh, 72px\) \+ 52px \+ 12px\);/);
  assert.match(css, /bottom: calc\(max\(8vh, 56px\) \+ 52px \+ 12px\);/);
  assert.match(css, /bottom: calc\(30px \+ var\(--dw-btn-h-hero, 52px\) \+ 12px\);/);
});

test("opening begins on its first frame and retains the full sequence duration", () => {
  const ui = entryRuntime({ runEffects: true, profileDevice: { connection: { saveData: true } } });
  ui.render();
  ui.advance(15);
  assert.equal(ui.state[0], "idle");
  ui.advance(1);
  const playing = ui.render();
  assert.equal(ui.state[0], "playing", "the first frame releases the former 120ms hold");
  assert.match(playing.tree.props.className, /is-playing/);
  ui.advance(7199);
  assert.equal(ui.state[0], "playing", "startup savings do not trim the sequence");
  ui.advance(1);
  assert.equal(ui.state[0], "complete");
  ui.unmount();
});

test("unmount before the first frame cancels the scheduled opening", () => {
  const ui = entryRuntime({ runEffects: true, profileDevice: { connection: { saveData: true } } });
  ui.render();
  ui.unmount();
  ui.advance(120);
  assert.equal(ui.state[0], "idle");
});

test("real opening gestures, M presses and repeated replays have no sound control or stage unlock", () => {
  const ui = entryRuntime({ runEffects: true, profileDevice: { connection: { saveData: true } } });
  for (let run = 0; run < 3; run++) {
    ui.render();
    ui.advance(120);
    const playing = ui.render();
    assert.equal(ui.state[0], "playing");
    assert.equal(playing.tree.props.onPointerDown, undefined, "background taps no longer unlock sound");
    const before = [...ui.state];
    const m = ui.key("m");
    assert.deepEqual(ui.state, before, "M does not mutate any opening state");
    assert.equal(m.defaultPrevented, false, "M is not an opening shortcut");
    playing.skip.onClick({ detail: 0 });
    const complete = ui.render();
    assert.equal(ui.state[0], "complete");
    assert.equal(complete.replay.hidden, false);
    complete.replay.onClick({ detail: 0 });
    assert.equal(ui.state[0], "idle");
  }
  ui.unmount();
});

test("skip reveals the final entrance and replay deck", () => {
  const ui = entryRuntime();
  ui.state[0] = "playing";
  const view = ui.render();
  view.skip.onClick({ detail: 1 });
  const complete = ui.render();
  assert.equal(ui.state[0], "complete");
  assert.equal(complete.enter.disabled, false);
  assert.equal(complete.replay.hidden, false);
  assert.equal(complete.replay.disabled, false);
  assert.equal(complete.tree.props["data-opening-entry"], "ready");
});

test("visibility and persisted pageshow preserve entry while its paint and navigation are pending", async () => {
  const ui = entryRuntime({ runEffects: true, withLogo: true });
  ui.state[0] = "complete";
  const ready = ui.render();
  ready.enter.onClick();
  assert.equal(ui.state[0], "diving");
  assert.equal(ui.handoffs.length, 1);
  for (const beforePaint of [true, false]) {
    ui.visibility(true);
    ui.visibility(false);
    ui.pageShow();
    assert.equal(ui.state[0], "diving", "an owned entry must not be recovered as abandoned");
    ui.render().enter.onClick();
    assert.equal(ui.handoffs.length, 1, "returning to the app cannot duplicate the handoff");
    if (beforePaint) {
      ui.advance(32);
      await flush();
      assert.equal(ui.navigations.length, 1, "the original navigation still starts after paint");
    }
  }
  ui.navigations[0].resolve();
  await flush();
  assert.equal(ui.state[0], "complete", "a cancelled route restores usable controls");
  ui.render().enter.onClick();
  ui.advance(32);
  await flush();
  assert.equal(ui.navigations.length, 2, "cancelled entry permits a fresh attempt");
  ui.runtime.location.pathname = "/world";
  ui.navigations[1].resolve();
  await flush();
  ui.unmount();
});

test("failed entry recovers and unmount before paint cannot navigate", async () => {
  for (const unmount of [false, true]) {
    const ui = entryRuntime({ runEffects: true, withLogo: true });
    ui.state[0] = "complete";
    ui.render().enter.onClick();
    if (unmount) ui.unmount();
    ui.advance(32);
    await flush();
    assert.equal(ui.navigations.length, unmount ? 0 : 1);
    if (!unmount) {
      ui.navigations[0].reject(new Error("navigation interrupted"));
      await flush();
      assert.equal(ui.state[0], "complete");
      ui.render().enter.onClick();
      assert.equal(ui.handoffs.length, 2);
      ui.unmount();
      ui.advance(32);
      await flush();
    }
  }
});

test("opening shortcuts leave handled, composing, edited and modified keystrokes alone", () => {
  const ui = entryRuntime({ runEffects: true });
  ui.state[0] = "playing";
  ui.render();
  for (const options of [
    { handled: true }, { isComposing: true }, { metaKey: true },
    { ctrlKey: true }, { altKey: true }, { textEntry: true },
  ]) {
    for (const key of ["Escape", "Enter", " ", "s"]) {
      const event = ui.key(key, options);
      assert.equal(ui.state[0], "playing", `${key} ${JSON.stringify(options)}`);
      assert.equal(event.defaultPrevented, Boolean(options.handled));
    }
  }
  assert.equal(ui.key("Escape").defaultPrevented, true);
  assert.equal(ui.state[0], "complete");
  ui.render();
  ui.advance(600);
  ui.key("r", { ctrlKey: true });
  assert.equal(ui.state[0], "complete");
  ui.key("r");
  assert.equal(ui.state[0], "idle");
  ui.unmount();
});

test("reduced motion keeps the settled title when its replay shortcut is pressed", () => {
  const ui = entryRuntime({ runEffects: true });
  ui.runtime.matchMedia = (query) => ({ matches: query === "(prefers-reduced-motion: reduce)" });
  ui.render();
  assert.equal(ui.state[0], "complete");
  ui.render();
  assert.equal(ui.key("r").defaultPrevented, false);
  assert.equal(ui.state[0], "complete");
  assert.equal(ui.state[2], 0, "a replay was not requested");
  ui.unmount();
});

test("the delayed start preserves the hidden entrance until the score completes", () => {
  const ui = entryRuntime({ runEffects: true });
  ui.render();
  ui.advance(120);
  const playing = ui.render();
  assert.equal(ui.state[0], "playing");
  assert.equal(playing.enter.disabled, true);
  assert.equal(playing.tree.props["data-opening-entry"], "pending");
  ui.advance(10000);
  const complete = ui.render();
  assert.equal(ui.state[0], "complete");
  assert.equal(complete.enter.disabled, false);
  assert.equal(complete.tree.props["data-opening-entry"], "ready");
});

for (const [name, profileDevice] of [
  ["iPadOS 18", { userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) Version/18.6 Safari/605.1", maxTouchPoints: 5 }],
  ["four-core Android", { userAgent: "Mozilla/5.0 (Linux; Android 15) Chrome/134.0", hardwareConcurrency: 4 }],
]) {
  test(`${name} keeps full rendering unless lightweight is explicitly selected`, async () => {
    const ui = entryRuntime({ runEffects: true, profileDevice, withVideo: true });
    const first = ui.render();
    assert.equal(ui.document.documentElement.dataset.worldEffects, undefined);
    assert.equal(first.particles.active, false, "the first SSR-compatible idle frame starts no particles");
    assert.equal(ui.state[1], false, "the committed mount effect keeps the default profile");
    ui.render();
    ui.advance(120);
    const playing = ui.render();
    assert.equal(ui.state[0], "playing");
    assert.doesNotMatch(playing.tree.props.className, /is-economy-opening/);
    assert.equal(playing.particles.active, true);
    ui.advance(3000);
    await flush();
    assert.equal(ui.video.plays, 1);
    assert.deepEqual(ui.chunkRequests, ["./opening-burn"], "the default profile prepares the full opening");
    ui.state[0] = "complete";
    const complete = ui.render();
    complete.enter.onFocus();
    complete.enter.onPointerDown({ pointerType: "touch" });
    ui.advance(1500);
    await flush();
    assert.deepEqual(ui.chunkRequests, ["./opening-burn", "./opening-dive"], "the default profile prepares the full dive");
    ui.unmount();
  });
}

test("a dive chunk arriving after title unmount creates no decoded global assets", async () => {
  const imported = deferred();
  const bitmaps = diveBitmapRuntime();
  const ui = entryRuntime({ runEffects: true, diveImport: imported.promise });
  ui.state[0] = "complete";
  ui.render().enter.onFocus();
  await flush();
  assert.deepEqual(ui.chunkRequests, ["./opening-dive"]);
  ui.unmount();
  imported.resolve(bitmaps.engine);
  await flush();
  assert.equal(bitmaps.pendingImages.length, 0);
});

test("a late dive chunk is allowed during an owned handoff but not during a replay", async () => {
  for (const phase of ["complete", "diving", "playing", "idle"]) {
    const imported = deferred();
    const bitmaps = diveBitmapRuntime();
    const ui = entryRuntime({ runEffects: true, diveImport: imported.promise });
    ui.state[0] = "complete";
    ui.render().enter.onFocus();
    await flush();
    ui.state[0] = phase;
    ui.render();
    imported.resolve(bitmaps.engine);
    await flush();
    const expected = phase === "complete" || phase === "diving" ? DIVE_BITMAP_COUNT : 0;
    assert.equal(bitmaps.pendingImages.length, expected, phase);
    ui.unmount();
    bitmaps.resolveImages();
    await flush();
    assertAllDiveBitmapsClosed(bitmaps, expected);
  }
});

test("unused completed preparation releases all three bitmaps without duplicate closes", async () => {
  const bitmaps = diveBitmapRuntime();
  const prepared = bitmaps.engine.prepareOpeningDive("/prism.webp");
  assert.equal(bitmaps.pendingImages.length, 3);
  assert.ok(bitmaps.pendingImages.every(({ source }) => !source.includes("rain-city")));
  bitmaps.resolveImages();
  await prepared;
  assert.equal(bitmaps.closedImages.length, 0, "a prepared flight owns its decoded inputs");
  bitmaps.engine.releaseOpeningDivePrepared();
  bitmaps.engine.releaseOpeningDivePrepared();
  assertAllDiveBitmapsClosed(bitmaps);
});

test("release closes completed dive images even while the remaining image is stalled", async () => {
  const bitmaps = diveBitmapRuntime();
  const prepared = bitmaps.engine.prepareOpeningDive("/prism.webp");
  const rejected = assert.rejects(prepared, /Opening preparation released/);
  bitmaps.resolveImages(0, 2);
  await flush();
  bitmaps.engine.releaseOpeningDivePrepared();
  assertAllDiveBitmapsClosed(bitmaps, 2);
  bitmaps.resolveImages(2);
  await rejected;
  assertAllDiveBitmapsClosed(bitmaps, 3);
});

test("an already failed dive can retry while both old sibling decodes are pending", async () => {
  const bitmaps = diveBitmapRuntime();
  const first = bitmaps.engine.prepareOpeningDive("/prism.webp");
  const rejected = assert.rejects(first, /Opening assets unavailable/);
  bitmaps.pendingImages[0].reject(new Error("fixture failure"));
  await rejected;
  const next = bitmaps.engine.prepareOpeningDive("/prism.webp");
  assert.notEqual(next, first);
  assert.equal(bitmaps.pendingImages.length, 6);
  bitmaps.resolveImages(1, 3);
  await flush();
  assertAllDiveBitmapsClosed(bitmaps, 2);
  assert.equal(bitmaps.engine.prepareOpeningDive("/prism.webp"), next);
  bitmaps.resolveImages(3);
  await next;
  bitmaps.engine.releaseOpeningDivePrepared();
  assertAllDiveBitmapsClosed(bitmaps, 5);
});

test("replaying a title reuses preparation and unmount closes all three dive images", async () => {
  for (const decodeBeforeReplay of [false, true]) {
    const bitmaps = diveBitmapRuntime();
    const ui = entryRuntime({ runEffects: true, diveImport: Promise.resolve(bitmaps.engine) });
    ui.state[0] = "complete";
    const complete = ui.render();
    complete.enter.onFocus();
    await flush();
    assert.equal(bitmaps.pendingImages.length, DIVE_BITMAP_COUNT);
    if (decodeBeforeReplay) {
      bitmaps.resolveImages();
      await flush();
    }
    complete.replay.onClick({ detail: 0 });
    ui.render();
    assert.equal(ui.state[0], "idle");
    bitmaps.resolveImages();
    await flush();
    ui.state[0] = "complete";
    ui.render().enter.onFocus();
    await flush();
    assert.equal(bitmaps.pendingImages.length, DIVE_BITMAP_COUNT, "replay keeps the existing cache contract");
    ui.unmount();
    assertAllDiveBitmapsClosed(bitmaps);
  }
});

test("unmount invalidates a pending real dive preparation and closes every later bitmap", async () => {
  const bitmaps = diveBitmapRuntime();
  const ui = entryRuntime({ runEffects: true, diveImport: Promise.resolve(bitmaps.engine) });
  ui.state[0] = "complete";
  ui.render().enter.onFocus();
  await flush();
  assert.equal(bitmaps.pendingImages.length, DIVE_BITMAP_COUNT);
  ui.unmount();
  const next = bitmaps.engine.prepareOpeningDive("/prism.webp");
  assert.equal(bitmaps.pendingImages.length, DIVE_BITMAP_COUNT * 2, "abandoned preparation is not reused as a global cache");
  bitmaps.resolveImages(0, DIVE_BITMAP_COUNT);
  await flush();
  assertAllDiveBitmapsClosed(bitmaps);
  assert.equal(bitmaps.engine.prepareOpeningDive("/prism.webp"), next,
    "late completion from the abandoned title cannot release a newer shared preparation");
  bitmaps.resolveImages(DIVE_BITMAP_COUNT);
  await next;
  bitmaps.engine.releaseOpeningDivePrepared();
  assertAllDiveBitmapsClosed(bitmaps, DIVE_BITMAP_COUNT * 2);
});

test("a failed legacy decode closes every successful dive bitmap before allowing retry", async () => {
  for (const failed of [0, 1, 2]) {
    const bitmaps = diveBitmapRuntime();
    const prepared = bitmaps.engine.prepareOpeningDive("/prism.webp");
    const rejected = assert.rejects(prepared, /Opening assets unavailable/);
    bitmaps.pendingImages[failed].reject(new Error("legacy decode unavailable"));
    bitmaps.resolveImages();
    await rejected;
    assert.equal(bitmaps.closedImages.length, DIVE_BITMAP_COUNT - 1);
    assert.equal(new Set(bitmaps.closedImages).size, DIVE_BITMAP_COUNT - 1);

    const retry = bitmaps.engine.prepareOpeningDive("/prism.webp");
    assert.notEqual(retry, prepared);
    assert.equal(bitmaps.pendingImages.length, DIVE_BITMAP_COUNT * 2);
    bitmaps.resolveImages(DIVE_BITMAP_COUNT);
    await retry;
    bitmaps.engine.releaseOpeningDivePrepared();
    assert.equal(bitmaps.closedImages.length, DIVE_BITMAP_COUNT * 2 - 1);
    assert.equal(new Set(bitmaps.closedImages).size, DIVE_BITMAP_COUNT * 2 - 1);
  }
});

test("WebGL preparation happens after a painted playing phase, not on a skipped mount", () => {
  const burn = title.slice(title.indexOf("// Burn priming"), title.indexOf("const startBurn"));
  const gate = burn.indexOf('phase !== "playing"');
  const fetch = burn.indexOf("await loadBurnEngine()");
  assert.ok(gate >= 0 && gate < fetch);
  assert.match(burn, /economyOpening[\s\S]*?prefers-reduced-motion/);
  assert.ok(burn.indexOf("await waitForVisualPaint()") < fetch);
  assert.match(burn, /whenIdle\([\s\S]*?400\)/);
  assert.match(burn, /settlePrime\("cancelled"\)/);
  assert.match(title, /phaseRef\.current !== "complete" \|\|\s*economyOpening/);
  assert.match(title, /\}, 900\);/, "the 1 MB atmosphere waits behind the first title frame");
  // The dust runs on the clock only while the title plays (the audit seeks it).
  assert.match(
    title,
    /<Particles\s+active=\{!economyOpening && phase === "playing"\}[\s\S]*?seekRef=\{audit \? particleSeekRef : undefined\}/,
  );
});

test("the refined scene adds no image/video/font requests and rests without continual frames", () => {
  assert.doesNotMatch(css, /url\(|@import|infinite/);
  assert.match(css, /cine-hud-spin[\s\S]*?animation-play-state: paused/);
  assert.match(css, /cine-camera[\s\S]*?will-change: auto/);
  assert.match(css, /data-opening-entry="ready"[\s\S]*?filter: none/);
  assert.match(css, /cine-btn-secondary\[hidden\][\s\S]*?display: none/);
  assert.equal(title.match(/<LogoLayer\s+logo=\{OPENING_LOGO_FIRST\}/g)?.length, 5);
  assert.equal(title.match(/<LogoLayer\s+logo=\{OPENING_LOGO_FINAL\}/g)?.length, 3);
  assert.ok(statSync(new URL("../public/atmosphere-poster.jpg", import.meta.url)).size < 25_000);
});

// Exercise the title, shared asset queue, dive preparation and GL loader together.
// An Image instance counts a distinct consumer; actual HTTP caching is browser QA.
const deliveryModules = new Map();
function worldDelivery({ stall = false, bitmapFallback = false, small = false } = {}) {
  const baseURI = "https://example.test/";
  const document = Object.assign(new EventTarget(), { baseURI, hidden: false, images: [] });
  const pictures = [], uploads = [];
  const gate = deferred();
  let waiting = stall;
  const selected = baseURI + "deception-world-poster-delivery" + (small ? "-640" : "") + ".webp";
  class Image {
    ownerDocument = document;
    crossOrigin = null;
    naturalWidth = small ? 640 : 1024;
    naturalHeight = small ? 960 : 1536;
    isConnected = false;
    complete = true;
    srcset = "";
    sizes = "";
    decodes = 0;
    constructor() { pictures.push(this); }
    set src(value) { this.url = new URL(value, baseURI).href; }
    get src() { return this.url; }
    get currentSrc() { return this.srcset ? selected : this.url; }
    removeAttribute(name) { this[name] = ""; }
    decode() {
      this.decodes++;
      if (!waiting || !this.srcset) return Promise.resolve();
      waiting = false;
      return gate.promise;
    }
  }
  class ImageBitmap {
    closes = 0;
    constructor(image) { this.width = image.naturalWidth; this.height = image.naturalHeight; }
    close() { this.closes++; }
  }
  const scope = {
    document, URL, Image, ImageBitmap, AbortController, setTimeout, clearTimeout, queueMicrotask,
    window: { clearTimeout, matchMedia: () => ({ matches: false }) }, navigator: {},
    createImageBitmap(image) {
      uploads.push(image);
      if (bitmapFallback && image.src === selected) throw new Error("unsupported bitmap");
      return Promise.resolve(new ImageBitmap(image));
    },
  };
  const instantiate = (file, require) => {
    const exports = {};
    if (!deliveryModules.has(file)) deliveryModules.set(file, ts.transpileModule(read(file), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText);
    runInNewContext(deliveryModules.get(file), { ...scope, exports, require });
    return exports;
  };
  const assets = instantiate("src/lib/asset-loader.ts", createRequire(new URL("../src/lib/asset-loader.ts", import.meta.url)));
  const gl = instantiate("src/components/cinematic/opening-gl.ts", () => ({}));
  const engine = instantiate("src/components/cinematic/opening-dive.ts", name => name === "./opening-gl" ? gl : {});
  const mount = (diveImport = engine, prepare) => entryRuntime({
    assetDocument: document, prepare,
    runEffects: true, withLogo: true, diveImport, assetApi: assets,
  });
  const world = () => pictures.filter(p => p.src?.includes("/deception-world-poster-delivery"));
  return { assets, mount, engine, selected, world, uploads, gate };
}

const deliveryTurn = () => new Promise(resolve => setImmediate(resolve));
async function warmTitle(fixture, diveImport) {
  const ui = fixture.mount(diveImport);
  ui.render();
  ui.advance(650);
  await deliveryTurn();
  return ui;
}
async function focusEnter(ui) {
  ui.state[0] = "complete";
  ui.render().enter.onFocus();
  await deliveryTurn();
}

test("the active title hands its decoded, pinned World candidate to GL exactly once", async () => {
  for (const settings of [{}, { small: true }, { bitmapFallback: true }]) {
    const f = worldDelivery(settings);
    const ui = await warmTitle(f);
    const [poster] = f.world();
    assert.equal(poster.src, f.selected);
    assert.equal(poster.fetchPriority, "low");
    assert.equal(poster.srcset + poster.sizes, "");
    await focusEnter(ui);
    assert.equal(f.world().length, 1, "no second World Image");
    assert.equal(poster.decodes, 1);
    assert.equal(ui.holdsPoster(poster), false);
    assert.equal(f.uploads.filter(image => image === poster).length, 1);
    const prepared = await f.engine.prepareOpeningDive("/prism.webp", f.selected);
    if (settings.bitmapFallback) assert.equal(prepared.world.source, poster);
    else assert.equal(prepared.world.width, poster.naturalWidth);
    f.engine.releaseOpeningDivePrepared();
    await focusEnter(ui);
    assert.equal(f.world().length, 2, "the consumed handoff is not a cache");
    ui.unmount();
  }
});

test("an early ENTER joins the warm-up and does not wait for a second World decode", async () => {
  const f = worldDelivery({ stall: true });
  const ui = await warmTitle(f);
  await focusEnter(ui);
  assert.equal(f.world().length, 1);
  assert.equal(f.uploads.length, 0);
  ui.state[0] = "diving";
  ui.render();
  f.gate.resolve();
  await deliveryTurn();
  assert.equal(f.world().length, 1);
  assert.equal(f.uploads.length, 3);
  assert.ok(f.uploads.includes(f.world()[0]));
  ui.unmount();
});

test("an already warm visit or an invalid title image uses independent current artwork", async () => {
  for (const reason of ["previous", "hidden", "other", "connected", "responsive", "broken", "outside", "incomplete", "cors"]) {
    const f = worldDelivery();
    let ui = await warmTitle(f);
    const [first] = f.world();
    if (reason === "previous") {
      ui.unmount();
      ui = f.mount();
    }
    if (reason === "hidden") { ui.visibility(true); ui.visibility(false); }
    if (reason === "other") first.src = "/deception-world-poster-delivery-640.webp";
    if (reason === "connected") first.isConnected = true;
    if (reason === "responsive") first.srcset = f.selected + " 1024w";
    if (reason === "broken") first.naturalWidth = 0;
    if (reason === "outside") first.ownerDocument = {};
    if (reason === "incomplete") first.complete = false;
    if (reason === "cors") first.crossOrigin = "anonymous";
    await focusEnter(ui);
    assert.equal(f.world().length, 2, reason);
    assert.equal(f.world()[1].src, f.selected);
    assert.ok(!f.uploads.includes(first), reason);
    assert.equal(ui.coverPrint(), undefined, reason);
    ui.unmount();
  }
});

test("an abandoned, replayed or newly lightweight title drops its own warm-up", async () => {
  for (const reason of ["unmount", "replay", "hidden", "economy", "reduce"]) {
    const f = worldDelivery();
    const ui = await warmTitle(f);
    const [poster] = f.world();
    assert.equal(ui.holdsPoster(poster), true);
    if (reason === "unmount") ui.unmount();
    if (reason === "hidden") ui.visibility(true);
    if (reason === "replay") {
      ui.state[0] = "complete";
      ui.render().replay.onClick({ detail: 0 });
    }
    if (reason === "economy" || reason === "reduce") {
      if (reason === "economy") ui.document.documentElement.dataset.worldEffects = "economy";
      else ui.runtime.matchMedia = () => ({ matches: true });
      await focusEnter(ui);
    }
    assert.equal(ui.holdsPoster(poster), false, reason);
    assert.equal(f.uploads.length, 0);
    ui.unmount();
  }
});

test("a stalled shared World request serves a live title, never a departed one", async () => {
  for (const live of [true, false]) {
    const f = worldDelivery({ stall: true });
    const first = f.assets.preloadAssets(f.assets.WORLD_ENTER_ASSETS, () => {});
    const ui = await warmTitle(f);
    const [poster] = f.world();
    if (!live) ui.unmount();
    f.gate.resolve();
    await first;
    await deliveryTurn();
    assert.equal(f.world().length, 1);
    assert.equal(ui.holdsPoster(poster), live);
    if (live) {
      await focusEnter(ui);
      assert.equal(f.world().length, 1);
      assert.ok(f.uploads.includes(poster));
    }
    ui.unmount();
  }
});

test("an unsuccessful responsive decode can retry and transfer only the replacement", async () => {
  const f = worldDelivery({ stall: true });
  const ui = await warmTitle(f);
  const [broken] = f.world();
  f.gate.reject(new Error("decode failed"));
  await deliveryTurn();
  assert.equal(f.assets.assetsWarmed(f.assets.WORLD_ENTER_ASSETS), false);
  assert.equal(ui.holdsPoster(broken), false);
  await focusEnter(ui);
  assert.equal(f.assets.assetsWarmed(f.assets.WORLD_ENTER_ASSETS), true);
  assert.equal(f.world().length, 1);
  assert.ok(!f.uploads.includes(broken));
  assert.ok(f.uploads.includes(f.world()[0]));
  ui.unmount();
});

test("a late or failed dive import cannot keep its title's decoded World image", async () => {
  for (const reason of ["failed", "unmount", "replay"]) {
    const f = worldDelivery();
    const imported = deferred();
    const ui = await warmTitle(f, imported.promise);
    const [poster] = f.world();
    await focusEnter(ui);
    assert.equal(ui.holdsPoster(poster), true);
    if (reason === "failed") imported.reject(new Error("late module failure"));
    else {
      if (reason === "replay") ui.render().replay.onClick({ detail: 0 });
      else ui.unmount();
      imported.resolve(f.engine);
    }
    await deliveryTurn();
    assert.equal(ui.holdsPoster(poster), false, reason);
    assert.equal(f.uploads.length, 0);
    ui.unmount();
  }
});

// Distinguish the one-shot GL handoff from the temporary browser-cache owner.
// No mock here substitutes a different source, render size, or animation clock.
const coverTimer = (ui, f) =>
  [...ui.timers.values()].filter((timer) => timer.at === 650 + f.assets.ASSET_REQUEST_TIMEOUT_MS);

test("the title keeps one print through a settled press without prolonging its deadline", async () => {
  const f = worldDelivery();
  const ui = await warmTitle(f);
  const [poster] = f.world();
  const [deadline] = coverTimer(ui, f);
  assert.ok(deadline);
  await focusEnter(ui);
  assert.equal(ui.holdsPoster(poster), false, "the GL handoff was consumed");
  assert.equal(ui.coverPrint(), poster);
  ui.advance(9600); // decoded at 650ms, then through normal completion and a 3.1s pause
  await focusEnter(ui);
  assert.deepEqual(coverTimer(ui, f), [deadline], "focus and idle do not restart the timer");
  assert.equal(ui.coverPrint(), poster);
  assert.equal(f.world().length, 1);
  assert.equal(poster.decodes, 1);
  ui.advance(f.assets.ASSET_REQUEST_TIMEOUT_MS - 9600);
  assert.equal(ui.coverPrint(), undefined);
  assert.equal(coverTimer(ui, f).length, 0);
  await focusEnter(ui);
  assert.equal(ui.coverPrint(), undefined, "expiry never re-arms an already warm visit");
  ui.unmount();
});

test("a started cover releases its print at the existing paint boundary, a late one on exit", async () => {
  for (const reason of ["displayed", "pending", "failed", "unmounted"]) {
    const f = worldDelivery();
    const ui = await warmTitle(f);
    const [poster] = f.world();
    await focusEnter(ui);
    ui.document.querySelector = (selector) => {
      assert.equal(selector, "[data-opening-handoff-world] img");
      return reason === "displayed" ? { currentSrc: poster.src } : null;
    };
    ui.render().enter.onClick();
    assert.equal(ui.coverPrint(), poster);
    if (reason === "unmounted") ui.unmount();
    ui.advance(32);
    await flush();
    assert.equal(ui.navigations.length, reason === "unmounted" ? 0 : 1);
    if (reason !== "unmounted") {
      assert.equal(ui.coverPrint(), reason === "displayed" ? undefined : poster);
      if (reason === "failed") ui.navigations[0].reject(new Error("cancelled"));
      else ui.navigations[0].resolve();
      await flush();
    }
    assert.equal(ui.coverPrint(), undefined, reason);
    assert.equal(coverTimer(ui, f).length, 0);
    ui.unmount();
  }
});

test("the cover never outlives its title, visibility, quality or preparation", async () => {
  for (const reason of ["hidden","pagehide","replay","light","reduce","unmount","import","cancel"]) {
    const f = worldDelivery();
    const pending = deferred();
    const ui = await warmTitle(f, reason === "import" ? pending.promise : f.engine);
    const [poster] = f.world();
    await focusEnter(ui);
    assert.equal(ui.coverPrint(), poster);
    if (reason === "hidden") ui.visibility(true);
    if (reason === "pagehide") ui.pageHide();
    if (reason === "replay") ui.render().replay.onClick({ detail: 0 });
    if (reason === "unmount") ui.unmount();
    if (reason === "cancel") ui.document.dispatchEvent(new Event("deception-world:cancel-route-transition"));
    if (reason === "import") pending.reject(new Error("failed"));
    if (reason === "light" || reason === "reduce") {
      if (reason === "light") ui.document.documentElement.dataset.worldEffects = "economy";
      else ui.runtime.matchMedia = () => ({ matches: true });
      await focusEnter(ui);
    }
    await deliveryTurn();
    assert.equal(ui.coverPrint(), undefined, reason);
    assert.equal(ui.holdsPoster(poster), false, reason);
    assert.equal(coverTimer(ui, f).length, 0, reason);
    ui.unmount();
  }
});

test("late rejection and expiry of an old print leave its replacement alive", async () => {
  const f = worldDelivery();
  const prints = [], requests = [];
  const ui = entryRuntime({
    runEffects: true, withLogo: true,
    assetApi: {
      ...f.assets, assetsWarmed: () => false, warmedSource: () => f.selected,
      preloadAssets: async (_urls, _progress, _priority, accept) => {
        const print = { src: f.selected, currentSrc: f.selected, complete: true, naturalWidth: 1024, ownerDocument: ui.document, crossOrigin: null };
        prints.push(print);
        accept(print);
      },
    },
    diveImport: {
      prepareOpeningDive() {
        const pending = deferred();
        requests.push(pending);
        return pending.promise;
      },
      releaseOpeningDivePrepared() {},
    },
  });
  await focusEnter(ui);
  const first = [...ui.timers.values()].find(t => t.at === f.assets.ASSET_REQUEST_TIMEOUT_MS);
  assert.ok(first);
  await focusEnter(ui);
  assert.equal(prints.length, 2);
  assert.equal(ui.coverPrint(), prints[1]);
  assert.equal([...ui.timers.values()].filter(t => t.at === first.at).length, 1);
  first.callback();
  requests[0].reject(new Error("superseded"));
  await flush();
  assert.equal(ui.coverPrint(), prints[1]);
  requests[1].reject(new Error("active failed"));
  await flush();
  assert.equal(ui.coverPrint(), undefined);
  ui.unmount();
});

test("a cold offline World press keeps the title usable for a later online retry", async () => {
  const f = worldDelivery();
  const ui = f.mount(f.engine, () => Promise.resolve(false));
  const assigned = [];
  ui.runtime.location.assign = (href) => assigned.push(href);
  ui.runtime.navigator.onLine = false;
  ui.render();
  ui.advance(650);
  await deliveryTurn();
  await focusEnter(ui);
  ui.render().enter.onClick();
  await flush();
  assert.deepEqual(assigned, []);
  assert.equal(ui.coverPrint(), undefined);
  assert.equal(coverTimer(ui, f).length, 0);
  ui.runtime.navigator.onLine = true;
  ui.render().enter.onClick();
  await flush();
  assert.deepEqual(assigned, ["/world"]);
  ui.unmount();
});

test("a cold-start rejection still takes the normal document fallback and ends the hold", async () => {
  const f = worldDelivery();
  const ui = f.mount(f.engine, () => Promise.resolve(false));
  const assigned = [];
  ui.runtime.location.assign = (href) => assigned.push(href);
  ui.render();
  ui.advance(650);
  await deliveryTurn();
  await focusEnter(ui);
  assert.equal(ui.coverPrint(), f.world()[0]);
  ui.render().enter.onClick();
  await flush();
  assert.deepEqual(assigned, ["/world"]);
  assert.equal(ui.coverPrint(), undefined);
  assert.equal(coverTimer(ui, f).length, 0);
  ui.unmount();
});

test("discarding a cover leaves the pending one-shot GL decode available to a live title", async () => {
  for (const reason of ["deadline", "cancelled", "pagehide"]) {
    const f = worldDelivery();
    const pending = deferred();
    const ui = await warmTitle(f, pending.promise);
    const [print] = f.world();
    await focusEnter(ui);
    assert.equal(ui.coverPrint(), print);
    if (reason === "deadline") ui.advance(f.assets.ASSET_REQUEST_TIMEOUT_MS);
    else if (reason === "cancelled") ui.document.dispatchEvent(new Event("deception-world:cancel-route-transition"));
    else {
      ui.pageHide();
      ui.pageShow();
    }
    assert.equal(ui.coverPrint(), undefined, reason);
    assert.equal(coverTimer(ui, f).length, 0, reason);
    assert.equal(ui.holdsPoster(print), true, reason);
    pending.resolve(f.engine);
    await deliveryTurn();
    assert.equal(f.world().length, 1, reason);
    assert.equal(f.uploads.filter((image) => image === print).length, 1, reason);
    assert.equal(ui.holdsPoster(print), false, reason);
    ui.unmount();
  }
});

test("no cover timer starts on a lightweight or hidden title", async () => {
  for (const mode of ["hidden", "light", "reduce"]) {
    const fixture = worldDelivery();
    const title = fixture.mount();
    if (mode === "light") title.document.documentElement.dataset.worldEffects = "economy";
    if (mode === "reduce") title.runtime.matchMedia = () => ({ matches: true });
    title.render();
    if (mode === "hidden") title.visibility(true);
    title.advance(650);
    await deliveryTurn();
    assert.equal(title.coverPrint(), undefined, mode);
    assert.equal(coverTimer(title, fixture).length, 0, mode);
    title.unmount();
  }
});

test("a background title defers both idle and late-import GL work until it is visible", async () => {
  for (const from of ["idle", "pending"]) {
    const f = worldDelivery();
    const late = deferred();
    const ui = await warmTitle(f, late.promise);
    const [poster] = f.world();
    if (from === "pending") await focusEnter(ui);
    else {
      ui.state[0] = "complete";
      ui.render();
    }
    ui.visibility(true);
    ui.advance(1250);
    late.resolve(f.engine);
    await deliveryTurn();
    assert.equal(ui.holdsPoster(poster), false, from);
    assert.equal(ui.coverPrint(), undefined, from);
    assert.equal(f.uploads.length, 0, from);
    assert.equal(f.world().length, 1, "no replacement image below a hidden tab");
    ui.visibility(false);
    ui.advance(1250);
    await deliveryTurn();
    assert.equal(f.uploads.length, DIVE_BITMAP_COUNT, "resume exactly one preparation");
    assert.equal(ui.handoffs.length, 0);
    assert.equal(ui.navigations.length, 0);
    ui.unmount();
  }
});

test("resuming a hidden title honors a newly lightweight visit; an active handoff can still land", async () => {
  for (const action of ["reduce", "economy", "enter"]) {
    const f = worldDelivery();
    const late = deferred();
    const ui = await warmTitle(f, late.promise);
    await focusEnter(ui);
    if (action === "enter") ui.render().enter.onClick();
    ui.visibility(true);
    late.resolve(f.engine);
    await deliveryTurn();
    if (action === "enter") {
      assert.equal(f.uploads.length, DIVE_BITMAP_COUNT, "a handoff still owns its dive");
      ui.advance(32);
      await flush();
      assert.equal(ui.navigations.length, 1);
      ui.navigations[0].resolve();
    } else {
      if (action === "economy") ui.document.documentElement.dataset.worldEffects = "economy";
      else ui.runtime.matchMedia = () => ({ matches: true });
    }
    ui.visibility(false);
    ui.advance(1250);
    await deliveryTurn();
    assert.equal(f.uploads.length, action === "enter" ? DIVE_BITMAP_COUNT : 0, action);
    assert.equal(ui.navigations.length, action === "enter" ? 1 : 0, action);
    ui.unmount();
  }
});

test("a pending touch does not compile shaders after the tab is hidden", async () => {
  let primes = 0;
  const engine = {
    prepareOpeningDive: async () => {},
    primeOpeningDive() { primes++; },
    releaseOpeningDivePrepared() {},
  };
  const ui = entryRuntime({ runEffects: true, withLogo: true, diveImport: engine });
  ui.state[0] = "complete";
  const button = ui.render().enter;
  button.onFocus();
  await deliveryTurn();
  button.onPointerDown({ pointerType: "touch" });
  ui.visibility(true);
  ui.advance(300);
  assert.equal(primes, 0);
  ui.visibility(false);
  button.onPointerDown({ pointerType: "touch" });
  ui.visibility(true);
  // Timers may have been frozen until this tab was shown again.
  ui.advance(20);
  ui.visibility(false);
  ui.advance(80);
  assert.equal(primes, 0);
  button.onPointerDown({ pointerType: "mouse" });
  assert.equal(primes, 1);
  ui.unmount();
});

test("restoring a tab before a queued press or shared decode must not repeat the work", async () => {
  for (const focusAgain of [false, true]) {
    const f = worldDelivery({ stall: true });
    const ui = await warmTitle(f);
    await focusEnter(ui);
    const [first] = f.world();
    ui.visibility(true);
    ui.visibility(false);
    if (focusAgain) await focusEnter(ui);
    f.gate.resolve();
    await deliveryTurn();
    assert.equal(f.world().length, 1, "the earlier request cannot overtake its replacement");
    assert.equal(f.uploads.filter((image) => image === first).length, 1);
    assert.equal(f.uploads.length, DIVE_BITMAP_COUNT);
    ui.unmount();
  }
});

test("returning while ENTER awaits its controller resumes one dive and one navigation", async () => {
  for (const skip of [false, true]) {
    const f = worldDelivery({ stall: skip });
    const late = deferred();
    const controller = deferred();
    const ui = f.mount(late.promise, () => controller.promise);
    ui.document.querySelector = () => null;
    ui.render();
    if (skip) {
      ui.advance(24);
      ui.render().skip.onClick({ detail: 1 });
    } else {
      ui.advance(650);
      await deliveryTurn();
    }
    await focusEnter(ui);
    ui.render().enter.onClick();
    ui.visibility(true);
    ui.advance(100);
    if (!skip) late.resolve(f.engine);
    await deliveryTurn();
    assert.equal(f.uploads.length, 0);
    ui.visibility(false);
    if (skip) {
      // An earlier idle warm-up and an explicit focus now share a decode.
      ui.advance(580);
      await deliveryTurn();
      f.gate.resolve();
      await deliveryTurn();
      late.resolve(f.engine);
    }
    await deliveryTurn();
    assert.equal(ui.handoffs.length, 0, "still waiting for the navigation controller");
    assert.equal(f.uploads.length, DIVE_BITMAP_COUNT);
    if (skip) {
      assert.equal(f.world().length, 1);
      assert.ok(f.uploads.includes(f.world()[0]));
    }
    controller.resolve(true);
    await deliveryTurn();
    ui.render();
    ui.advance(32);
    await deliveryTurn();
    assert.equal(ui.handoffs.length, 1);
    assert.equal(ui.navigations.length, 1);
    ui.navigations[0].resolve();
    await deliveryTurn();
    ui.unmount();
  }
});

test("a cold ENTER follows the replacement cover of this title after a brief hide", async () => {
  for (const outcome of ["fallback", "displayed", "cancelled"]) {
    const f = worldDelivery({ stall: true });
    const controller = deferred();
    const ui = f.mount(f.engine, () => controller.promise);
    const assigned = [];
    ui.runtime.location.assign = (href) => assigned.push(href);
    ui.document.querySelector = (selector) => {
      assert.equal(selector, "[data-opening-handoff-world] img");
      return outcome === "displayed" ? { currentSrc: f.selected } : null;
    };
    ui.render();
    ui.advance(24);
    ui.render().skip.onClick({ detail: 1 });
    ui.render().enter.onFocus();
    ui.render().enter.onClick();
    ui.visibility(true);
    ui.visibility(false);
    f.gate.resolve();
    await deliveryTurn();
    const [poster] = f.world();
    assert.ok(poster);
    assert.equal(ui.coverPrint(), poster);
    assert.equal(f.uploads.filter((image) => image === poster).length, 1);
    controller.resolve(outcome !== "fallback");
    await deliveryTurn();
    ui.advance(32);
    await deliveryTurn();
    assert.deepEqual(assigned, outcome === "fallback" ? ["/world"] : []);
    assert.equal(ui.navigations.length, outcome === "fallback" ? 0 : 1);
    assert.equal(ui.coverPrint(), outcome === "cancelled" ? poster : undefined, outcome);
    if (outcome === "cancelled") ui.navigations[0].reject(new Error("cancelled"));
    if (outcome === "displayed") ui.navigations[0].resolve();
    await deliveryTurn();
    assert.equal(ui.coverPrint(), undefined, outcome);
    ui.unmount();
  }
});

test("a cold ENTER cannot take the cover or navigate for a replay or a remount", async () => {
  for (const next of ["replay", "remount"]) {
    for (const ready of [false, true]) {
      const f = worldDelivery({ stall: true });
      const first = deferred();
      const second = deferred();
      let calls = 0;
      const mount = () => f.mount(f.engine, () => (++calls === 1 ? first : second).promise);
      const skip = (ui) => {
        ui.render();
        ui.advance(24);
        ui.render().skip.onClick({ detail: 1 });
        ui.render().enter.onFocus();
      };
      const previous = mount();
      const assigned = [];
      previous.runtime.location.assign = (href) => assigned.push(href);
      skip(previous);
      previous.render().enter.onClick();
      if (next === "replay") previous.render().replay.onClick({ detail: 0 });
      else previous.unmount();
      const current = next === "replay" ? previous : mount();
      skip(current);
      f.gate.resolve();
      await deliveryTurn();
      const [poster] = f.world();
      assert.ok(poster);
      assert.equal(current.coverPrint(), poster);
      current.document.querySelector = () => null;
      current.render().enter.onClick();
      first.resolve(ready);
      await deliveryTurn();
      assert.equal(previous.handoffs.length, 0, next);
      assert.deepEqual(assigned, [], next);
      assert.equal(current.coverPrint(), poster, next);
      assert.equal(calls, 2, next);
      current.render().enter.onClick();
      assert.equal(calls, 2, "the second request is still pending");
      second.resolve(true);
      await deliveryTurn();
      current.advance(32);
      await deliveryTurn();
      assert.equal(current.handoffs.length, 1, next);
      assert.equal(current.navigations.length, 1, next);
      current.navigations[0].resolve();
      await deliveryTurn();
      assert.equal(current.coverPrint(), undefined, next);
      current.unmount();
    }
  }
});

test("a cold ENTER yields only to another work, a real departure or explicit cancellation", async () => {
  for (const intent of ["/dream-chapter", "/final-stage", "works", "back", "pagehide", "cancel", "same"]) {
    for (const ready of [true, false]) {
      const pending = deferred();
      const ui = entryRuntime({ runEffects: true, withLogo: true, prepare: () => pending.promise });
      const assigned = [];
      ui.runtime.location.assign = (href) => assigned.push(href);
      let navigate;
      ui.router.subscribe = (type, callback) => {
        if (type === "onBeforeNavigate") navigate = callback;
        return () => {};
      };
      ui.render();
      ui.advance(24);
      ui.render().skip.onClick({ detail: 1 });
      ui.render().enter.onClick();
      if (intent.startsWith("/")) {
        const link = ui.render().shortcuts.find(({ to }) => to === intent);
        assert.ok(link);
        link.beforeNavigate?.();
      } else if (intent === "pagehide") {
        ui.pageHide();
        ui.pageShow();
      } else if (intent === "cancel") {
        ui.document.dispatchEvent(new Event("deception-world:cancel-route-transition"));
      } else {
        const fromLocation = { href: "/?opening=1", state: { __TSR_key: "opening", __TSR_index: 2 } };
        navigate({
          fromLocation,
          toLocation: {
            href: intent === "works" ? "/?view=works" : fromLocation.href,
            state: { __TSR_key: "next", __TSR_index: intent === "back" ? 1 : 2 },
          },
        });
      }
      pending.resolve(ready);
      await deliveryTurn();
      ui.advance(32);
      await deliveryTurn();
      const active = intent === "same";
      assert.deepEqual(assigned, active && !ready ? ["/world"] : [], intent);
      assert.equal(ui.handoffs.length, active && ready ? 1 : 0, intent);
      assert.equal(ui.navigations.length, active && ready ? 1 : 0, intent);
      ui.navigations[0]?.resolve();
      await deliveryTurn();
      ui.unmount();
    }
  }
});
