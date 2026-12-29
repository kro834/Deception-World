import assert from "node:assert/strict";
import { getEventListeners } from "node:events";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import { getLocationChangeInfo } from "@tanstack/router-core";
import ts from "typescript";
import {
  preloadRouteWithDeadline,
  ROUTE_WARMUP_DEADLINE_MS,
} from "../src/lib/route-warmup-deadline.ts";
import { createTransitionDecorationClock } from "../src/lib/transition-decoration-clock.ts";
import { createEntryPlayback } from "../src/lib/entry-playback.ts";
import { ILLUSIONCULUM_ENTRY_TIMINGS } from "../src/lib/illusionculum-entry.ts";
import * as sagaFormSelection from "../src/lib/saga-form-selection.ts";
import { failedChunkUrl, loaderChunkUrl } from "../src/lib/chunk-retry.js";
import { isFinalStageRecord } from "../src/lib/sweet-war.ts";
import { guardedHref } from "../src/lib/guarded-href.ts";
import { isWorldReadingSection } from "../src/lib/world-reading-section.ts";
import { parseDreamReaderHash } from "../src/lib/dream-reader-hash.js";
import {
  REXONANCE_ENTRY_BLACKOUT_MS,
  REXONANCE_ENTRY_STILL,
  REXONANCE_ENTRY_TIMINGS,
} from "../src/lib/rexonance-calls.ts";

const source = readFileSync(new URL("../src/components/load-gate-controller.tsx", import.meta.url), "utf8");
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText;
const dossierFrameCode = ts.transpileModule(
  readFileSync(new URL("../src/lib/dossier-anchor-frame.ts", import.meta.url), "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
).outputText;
const scrollCode = ts.transpileModule(
  readFileSync(new URL("../src/components/route-scroll-guards.ts", import.meta.url), "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS } },
).outputText;
const riderReturnCode = ts.transpileModule(
  readFileSync(new URL("../src/components/world/rider-return-state.ts", import.meta.url), "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS } },
).outputText;
const entryPreparationCode = ts.transpileModule(
  readFileSync(new URL("../src/lib/rexonance-entry-preparation.ts", import.meta.url), "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS } },
).outputText;

async function flushUntil(ui, ready, message, { timers = false, limit = 24 } = {}) {
  for (let index = 0; index < limit && !ready(); index++) {
    await ui.flushFrames();
    if (timers) await ui.flushTimers();
  }
  assert.ok(ready(), message);
}

async function reachRexonanceHold(ui) {
  await flushUntil(
    ui,
    () => {
      const gate = ui.gates.at(-1);
      return (
        gate?.active &&
        gate.phase === "covering" &&
        gate.rexonanceCall &&
        ui.activeObservers() === 1 &&
        ui.pendingTimers() > 0
      );
    },
    "the painted Rexonance call must reach its cancellable, timed hold",
  );
}

// A missing frame, leaked hold or never-settling preparation must fail the
// regression in a bounded flush budget, not leave the whole test run hung.
async function settleGo(ui, pending) {
  let settled = false;
  let failure;
  void pending.then(
    () => {
      settled = true;
    },
    (error) => {
      failure = error;
      settled = true;
    },
  );
  await flushUntil(
    ui,
    () => settled,
    "the route operation must settle without a stuck frame or hold",
    { timers: true },
  );
  if (failure) throw failure;
}

test("a missing Rexonance renderer continues under the normal cover", async () => {
  const ui = mount("/world", {
    prepareCalls: () => ({ promise: Promise.resolve(null), cancel() {} }),
  });
  const pending = ui.go({ to: "/rexonance-saga" });
  assert.equal(ui.gates.filter((gate) => gate.active).length, 0);
  ui.releaseWarmup();
  for (let index = 0; index < 20; index++) {
    await ui.flushFrames();
    await ui.flushTimers();
  }
  await settleGo(ui, pending);
  assert.equal(ui.navigations.length, 1);
  assert.ok(ui.gates.some((gate) => gate.active && gate.rexonanceCall === null));
  assert.equal(ui.activeObservers(), 0);
  assert.equal(ui.root.dataset.loading, undefined);
  ui.cleanup();
});

test("the Rexonance cover snapshots the selected form across preparation and reveal", async () => {
  let currentForm = "ultra";
  let finishPreparing;
  const ui = mount("/world", {
    getRexonanceStage: () => currentForm,
    prepareCalls: () => ({
      promise: new Promise((resolve) => { finishPreparing = resolve; }),
      cancel() {},
    }),
    warmSuit() {
      assert.fail("a selected form does not prepare the standard suit plan");
    },
  });

  const pending = ui.go({ to: "/rexonance-saga" });
  await flushUntil(ui, () => Boolean(finishPreparing), "renderer preparation starts");
  currentForm = "max";
  finishPreparing(() => null);
  ui.releaseWarmup();
  await settleGo(ui, pending);
  const cover = ui.gates.find((gate) => gate.active && gate.phase === "covering");
  const reveal = ui.gates.find((gate) => gate.active && gate.phase === "revealing");
  assert.equal(cover?.rexonanceStage, "ultra");
  assert.equal(reveal?.rexonanceStage, "ultra");
  ui.cleanup();
});

for (const action of ["BACK", "hidden", "unmount"]) {
  test(`${action} cancels pending cinematic preparation before any cover paints`, async () => {
    let release;
    const ui = mount("/world", {
      prepareCalls: () => ({
        promise: new Promise((resolve) => {
          release = resolve;
        }),
        cancel: () => release(null),
      }),
    });
    const pending = ui.go({ to: "/rexonance-saga" });
    assert.equal(ui.gates.filter((gate) => gate.active).length, 0);
    if (action === "BACK") ui.history("BACK");
    else if (action === "hidden") ui.visibility(true);
    else ui.cleanup();
    await settleGo(ui, pending);
    release(() => null);
    assert.equal(ui.navigations.length, 0);
    assert.equal(ui.root.dataset.loading, undefined);
    assert.equal(ui.root.dataset.routeScrollSettling, undefined);
    if (action !== "unmount") ui.cleanup();
  });
}

function mount(
  pathname = "/world",
  {
    controllerLoaded = true,
    hiddenPanel = false,
    hasTarget = () => true,
    intersectionObserver,
    navigationType = "navigate",
    savedWindow,
    initialScrollY,
    preload, prepareCalls, suitReady = false, warmSuit, preparePlan, loadPlan, navigate, warmAssets,
    getRexonanceStage = () => "standard",
    illusionculumLayer,
  } = {},
) {
  class KeyboardEvent extends Event {
    constructor(type, options = {}) {
      super(type);
      this.key = options.key;
      this.shiftKey = options.shiftKey ?? false;
    }
  }
  class PointerEvent extends Event {}
  const effects = [],
    frames = new Map(),
    timers = new Map(),
    timerDelays = new Map(),
    subscribers = new Set(),
    renderedSubscribers = new Set();
  const motion = new EventTarget();
  motion.matches = false;
  const observers = new Set();
  class MutationObserver {
    constructor(callback) {
      this.callback = callback;
    }
    observe() {
      observers.add(this);
    }
    disconnect() {
      observers.delete(this);
    }
  }
  const panelObservers = new Set();
  const panel = { getClientRects: () => (hiddenPanel ? [] : [{}]) };
  class ResizeObserver {
    constructor(callback) {
      this.callback = callback;
    }
    observe(target) {
      assert.equal(target, panel);
      panelObservers.add(this);
    }
    disconnect() {
      panelObservers.delete(this);
    }
  }
  const navigations = [],
    gates = [],
    alignments = [],
    fallbacks = [],
    queries = [],
    routePreloads = [],
    routeSheets = [],
    signals = [];
  let serial = 0;
  let suitWarmHolds = 0;
  const pauseWarmup = () => {
    suitWarmHolds += 1;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      suitWarmHolds -= 1;
    };
  };
  let releaseWarmup;
  const warmup = new Promise((resolve) => {
    releaseWarmup = resolve;
  });
  const root = {
    dataset: {},
    setAttribute(name, value) {
      this.dataset[name.slice(5).replace(/-([a-z])/g, (_, character) => character.toUpperCase())] =
        String(value);
    },
    removeAttribute(name) {
      delete this.dataset[
        name.slice(5).replace(/-([a-z])/g, (_, character) => character.toUpperCase())
      ];
    },
  };
  const doc = new EventTarget();
  let mains = [{ style: {} }];
  const heading = {
    closest: () => null,
    matches: () => true,
    focus: () => (doc.activeElement = heading),
  };
  Object.assign(doc, {
    hidden: false,
    body: {},
    getElementsByTagName: (name) => name === "main" ? mains : [],
    querySelectorAll: (selector) => (selector === "main h1" && mains.length ? [heading] : []),
    documentElement: root,
    getElementById: (hash) => !hasTarget(hash) ? null : ({
      closest: (selector) => (selector.includes("#dossier-index") ? panel : null),
      scrollIntoView: () => alignments.push(hash),
    }),
    querySelector: (selector) => {
      queries.push(selector);
      return null;
    },
  });
  class History {
    state = { __TSR_key: "origin", __TSR_index: 0 };
    replaceState(state) {
      this.state = structuredClone(state);
    }
  }
  doc.activeElement = doc.body;
  const win = new EventTarget();
  Object.assign(win, {
    location: new URL(pathname, "https://world.example"),
    History,
    history: new History(),
    visualViewport: new EventTarget(),
    scrollY: initialScrollY,
    scrollTo: ({ top }) => (win.scrollY = top),
    performance: { getEntriesByType: () => [{ type: navigationType }] },
    matchMedia: () => motion,
    navigator: { onLine: true },
    requestAnimationFrame: (callback) => {
      frames.set(++serial, callback);
      return serial;
    },
    cancelAnimationFrame: (id) => frames.delete(id),
    setTimeout: (callback, delay) => {
      timers.set(++serial, callback);
      timerDelays.set(serial, delay);
      return serial;
    },
    clearTimeout: (id) => timers.delete(id),
    setInterval: (callback) => {
      timers.set(++serial, callback);
      return serial;
    },
    clearInterval: (id) => timers.delete(id),
  });
  const currentLocation = () => ({
    pathname: win.location.pathname,
    hash: win.location.hash,
    href: win.location.href,
    state: win.history.state,
  });
  const router = {
    preloadRoute: (destination) => {
      routePreloads.push(destination);
      return preload ? preload(destination) : warmup;
    },
    subscribe(type, callback) {
      assert.equal(type, "onRendered");
      renderedSubscribers.add(callback);
      return () => renderedSubscribers.delete(callback);
    },
    history: {
      location: currentLocation(),
      subscribe(callback) {
        subscribers.add(callback);
        return () => subscribers.delete(callback);
      },
    },
  };
  const exports = {};
  // Read the provider's actual JSX again after a transition updates state.
  // No second effect pass or new router subscriptions are needed.
  const state = [];
  let stateSlot = 0;
  const refs = [];
  let refSlot = 0;
  const entryPreparation = {};
  const dossierFrame = {};
  runInNewContext(dossierFrameCode, {
    exports: dossierFrame,
    window: win,
    document: doc,
    AbortController,
    KeyboardEvent,
    PointerEvent,
  });
  const riderReturn = {};
  runInNewContext(riderReturnCode, {
    exports: riderReturn,
    window: win,
    URL,
    require(name) {
      assert.equal(name, "../../lib/route-initial-hash-scroll.js");
      return { preserveInitialHashScroll: () => false };
    },
  });
  runInNewContext(entryPreparationCode, { exports: entryPreparation, window: win });
  const scroll = {};
  const context = {
    exports,
    IntersectionObserver: intersectionObserver,
    window: win,
    get navigator() {
      return win.navigator;
    },
    History,
    document: doc,
    AbortController,
    Event,
    CustomEvent,
    KeyboardEvent,
    PointerEvent,
    MutationObserver,
    ResizeObserver,
    performance: { now: () => 1000 },
    require(name) {
      if (name === "@/lib/dossier-anchor-frame") return dossierFrame;
      if (name === "./world/rider-return-state") return riderReturn;
      if (name === "@/lib/route-initial-hash-scroll.js") return { preserveInitialHashScroll: () => false };
      if (name === "./route-scroll-guards") return scroll;
      if (name === "./shared-navigation-context") return { LoadGateContext: { Provider: "provider" } };
      if (name === "react")
        return {
          createContext: () => ({ Provider: "provider" }),
          useContext: () => tree.props.value,
          lazy: (factory) => factory,
          Suspense: ({ children }) => children,
          useRef: (current) => (refs[refSlot++] ??= { current }),
          useCallback: (callback) => callback,
          useMemo: (callback) => callback(),
          useEffect: (callback) => effects.push(callback),
          useLayoutEffect: (callback) => effects.push(callback),
          useState: (initial, slot = stateSlot++) => [
            slot in state ? state[slot] : typeof initial === "function" ? initial() : initial,
            (value) => {
              // A gate's functional update (the blackout's lift) applies to
              // the latest gate; other states' updaters are not gates.
              if (typeof value === "function" && gates.length) {
                let next;
                try {
                  next = value(gates.at(-1));
                } catch {
                  next = undefined;
                }
                if (next && next !== gates.at(-1) && typeof next === "object" && "active" in next)
                  gates.push(next);
                return;
              }
              state[slot] = value;
              if (value && typeof value === "object" && "active" in value) gates.push(value);
              if (value && typeof value === "object" && "href" in value) fallbacks.push(value);
              if (typeof value === "string") signals.push(value);
            },
          ],
        };
      if (name === "react/jsx-runtime")
        return {
          jsx: (type, props) => ({ type, props }),
          jsxs: (type, props) => ({ type, props }),
        };
      if (name === "@tanstack/react-router")
        return {
          useRouter: () => router,
          useRouterState: ({ select }) => select({
            location: { ...router.history.location, hash: win.location.hash.slice(1) },
          }),
          useElementScrollRestoration: () => savedWindow,
          useNavigate: () => async (destination) => {
            navigations.push(destination);
            await navigate?.(destination);
          },
        };
      if (name === "@/lib/asset-loader")
        return { preloadAssets: warmAssets ?? (async () => undefined) };
      if (name === "@/lib/dossier-arrival-follow") return { settleArrivalsOnScroll: () => {} };
      if (name === "@/lib/route-return-position")
        return {
          watchReturnedPages: () => {},
          holdsReturnedFoot: () => false,
          pauseScrollAnchoring: () => () => {},
          reloadedPlace: () => undefined,
        };
      if (name === "@/lib/world-reading-section") return { isWorldReadingSection };
      if (name === "@/lib/dream-reader-hash.js") return { parseDreamReaderHash };
      if (name === "@/lib/chunk-retry.js") return { failedChunkUrl, loaderChunkUrl };
      if (name === "@/lib/guarded-href") return { guardedHref };
      if (name === "@/lib/sweet-war") return { isFinalStageRecord };
      if (name === "@/lib/transition-decoration-clock") return { createTransitionDecorationClock };
      if (name === "@/lib/route-warmup-deadline")
        return { preloadRouteWithDeadline, ROUTE_WARMUP_DEADLINE_MS };
      if (name === "@/lib/offline-chunk-failure")
        return { canOpenRoute: () => win.navigator.onLine !== false };
      if (name === "@/lib/route-sheets")
        return { preloadRouteSheets: (_router, to) => routeSheets.push([to, routePreloads.length, gates.length]) };
      if (name === "./skip-link") return { isShownElement: () => true };
      if (name === "@/lib/rexonance-calls")
        return {
          REXONANCE_ENTRY_BLACKOUT_MS,
          REXONANCE_ENTRY_STILL,
          REXONANCE_ENTRY_TIMINGS,
          REXONANCE_SUIT_LATE_MS: 300,
        };
      if (name === "@/lib/rexonance-form-selection") return { getRexonanceStage };
      if (name === "@/lib/saga-form-selection") return sagaFormSelection;
      // A missing renderer still opens its route under the ordinary cover.
      if (name === "@/lib/far-from-entry-gate")
        return {
          prepareFarFromTransition: () => ({ promise: Promise.resolve(null), cancel() {} }),
          warmFarFromEntry: async () => false,
          releaseFarFromEntry() {},
        };
      if (name === "@/lib/meta-unitas-entry-gate")
        return {
          prepareMetaUnitasTransition: () => ({ promise: Promise.resolve(null), cancel() {} }),
          warmMetaUnitasEntry: async () => false,
        };
      if (name === "@/lib/entry-playback") return { createEntryPlayback: () => createEntryPlayback(win) };
      if (name === "@/lib/illusionculum-entry") return { ILLUSIONCULUM_ENTRY_TIMINGS };
      if (name === "@/components/illusionculum-saga/illusionculum-entry-sequence")
        return illusionculumLayer;
      if (name === "@/lib/rexonance-route-cover")
        return { syncRexonanceRouteCover: () => undefined };
      if (name === "@/lib/rexonance-entry-preparation") return entryPreparation;
      // Most cases keep layers cold. Prepared-layer cases exercise the
      // bounded plan wait; explicit warmSuit cases hold the real decoder wait.
      if (name === "@/lib/rexonance-suit-warmup")
        return {
          warmRexonanceSuit: warmSuit ?? (() => Promise.resolve(suitReady)),
          isRexonanceSuitReady: () => suitReady,
          // rx13: the idle warm-up never runs here.
          scheduleRexonanceSuitWarm: () => () => {},
          pauseRexonanceSuitWarmup: pauseWarmup,
          suspendRexonancePreparationForIllusionculum: pauseWarmup,
          // The page preload (owner, 2026-10-11) never runs here either.
          scheduleRexonancePagePreload: () => () => {},
        };
      if (name === "./rexonance-saga/rexonance-suit-plan")
        return loadPlan
          ? loadPlan()
          : { prepareRexonanceSuit: preparePlan ?? (() => Promise.resolve(true)) };
      if (name === "@/lib/rexonance-transition-loader")
        return {
          prepareRexonanceTransition:
            prepareCalls ?? (() => ({ promise: Promise.resolve(() => null), cancel() {} })),
        };
      return {};
    },
  };
  runInNewContext(scrollCode, { ...context, exports: scroll });
  runInNewContext(code, context);
  // The shell can mount AppGuards before the optional controller has loaded.
  const tree = controllerLoaded ? exports.LoadGateProvider({ children: null }) : null;
  if (win.location.hash || initialScrollY !== undefined) scroll.AppGuards();
  const cleanups = effects.map((callback) => callback()).filter(Boolean);
  const flush = async (queue) => {
    // Dedicated cinematic modules now prepare before requesting their first paint.
    for (let index = 0; index < 8; index++) await Promise.resolve();
    const pending = [...queue.values()];
    queue.clear();
    pending.forEach((callback) => callback());
    for (let index = 0; index < 8; index++) await Promise.resolve();
  };
  const banner = (className) => {
    stateSlot = 0;
    refSlot = 0;
    const rendered = exports.LoadGateProvider({ children: null });
    const props = rendered.props.children.find((child) => child?.props?.className === className)?.props;
    return props?.hidden ? undefined : props;
  };
  let resolvedLocation = win.location;
  return {
    go: tree?.props.value.go,
    beginOpeningHandoff: tree?.props.value.beginOpeningHandoff,
    window: win,
    document: doc,
    riderReturn,
    doc,
    location: win.location,
    heading,
    // Hold the existing DOM in place, as React does during a head CSS wait.
    mountFeedback(status, retry) {
      const region = (name) => tree.props.children.find((child) => child?.props?.className === name).props;
      const pending = region("route-load-pending");
      const delay = region("route-load-delay");
      const [link, close] = delay.children[1].props.children;
      assert.ok(pending.hidden && delay.hidden);
      assert.equal(link.props.href, undefined);
      pending.ref.current = status;
      link.props.ref.current = retry;
      return close.props.onClick;
    },
    pendingStatus: () => banner("route-load-pending"),
    delayAlert: () => banner("route-load-delay"),
    rendered(href) {
      const next = new URL(href, resolvedLocation);
      const change = getLocationChangeInfo(next, resolvedLocation);
      resolvedLocation = next;
      renderedSubscribers.forEach((callback) => callback({ type: "onRendered", ...change }));
    },
    renderSubscriptions: () => renderedSubscribers.size,
    showMains(next) {
      mains = next;
      observers.forEach((observer) => observer.callback());
    },
    fireDelay(delay) {
      const id = [...timers.keys()].find((key) => timerDelays.get(key) === delay);
      assert.ok(id, `no timer for ${delay} ms`);
      const callback = timers.get(id);
      timers.delete(id);
      callback();
    },
    skipDecoration: () => tree.props.children.find((child) => child?.props?.onSkip)?.props.onSkip(),
    root,
    navigations,
    gates,
    alignments,
    fallbacks,
    queries,
    routePreloads,
    routeSheets,
    signals,
    releaseWarmup,
    setSuitReady: (ready) => {
      suitReady = ready;
    },
    suitWarmHolds: () => suitWarmHolds,
    activeObservers: () => observers.size,
    panelObservers: () => panelObservers.size,
    showPanel: () => {
      hiddenPanel = false;
      panelObservers.forEach((observer) => observer.callback());
    },
    pendingTimers: () => timers.size,
    pendingTimerDelays: () => [...timers.keys()].map((id) => timerDelays.get(id)),
    reduceMotion: () => {
      motion.matches = true;
      motion.dispatchEvent(new Event("change"));
    },
    economy: () => {
      root.dataset.worldEffects = "economy";
      observers.forEach((observer) => observer.callback());
    },
    visibility: (hidden) => {
      doc.hidden = hidden;
      doc.dispatchEvent(new Event("visibilitychange"));
    },
    pagehide: () => win.dispatchEvent(new Event("pagehide")),
    history(type, href, state) {
      if (href) {
        win.location.href = new URL(href, win.location).href;
        win.history.state = state;
        router.history.location = currentLocation();
      }
      subscribers.forEach((callback) =>
        callback({ action: { type }, location: router.history.location }),
      );
    },
    key: (key, shiftKey = false) =>
      doc.dispatchEvent(new KeyboardEvent("keydown", { key, shiftKey })),
    flushFrames: () => flush(frames),
    flushTimers: () => flush(timers),
    cleanup: () => cleanups.forEach((callback) => callback()),
  };
}

for (const to of [
  "/gallery",
  "/riders/leddic",
  "/managers/zeus",
  "/form-archive",
  "/characters/dante",
]) {
  test(`unmount during navigation to ${to} invalidates pending route work`, async () => {
    const ui = mount();
    const pending = ui.go({ to });
    ui.cleanup();
    assert.equal(
      ui.root.dataset.routeScrollSettling,
      undefined,
      "disposal immediately releases scroll motion",
    );
    const gateUpdates = ui.gates.length;
    ui.releaseWarmup();
    for (let index = 0; index < 16; index++) {
      await ui.flushFrames();
      await ui.flushTimers();
    }
    await settleGo(ui, pending);
    assert.equal(ui.navigations.length, 0, "an unmounted provider must not navigate");
    assert.equal(ui.gates.length, gateUpdates, "an unmounted provider must not update its cover");
    assert.equal(ui.root.dataset.loading, undefined);
    assert.equal(ui.root.dataset.routeCover, undefined);
  });
}

for (const mode of ["full", "economy", "reduced"]) {
  test(`gallery ${mode} curtain commits under cover and releases all route locks`, async () => {
    const ui = mount();
    if (mode === "economy") ui.economy();
    if (mode === "reduced") ui.reduceMotion();
    const pending = ui.go({ to: "/gallery" });
    assert.equal(ui.gates.at(-1).variant, "gallery");
    assert.equal(ui.gates.at(-1).phase, "covering");
    await Promise.resolve();
    assert.deepEqual(ui.routePreloads.map(({ to }) => to), ["/gallery"]);
    assert.equal(ui.navigations.length, 0);
    ui.releaseWarmup();
    for (let index = 0; index < 20; index++) {
      await ui.flushFrames();
      await ui.flushTimers();
    }
    await settleGo(ui, pending);
    assert.deepEqual(
      ui.navigations.map(({ to }) => to),
      ["/gallery"],
    );
    assert.ok(ui.gates.some((gate) => gate.variant === "gallery" && gate.phase === "revealing"));
    assert.equal(ui.gates.at(-1).active, false);
    assert.equal(ui.root.dataset.loading, undefined);
    assert.equal(ui.root.dataset.routeCover, undefined);
    assert.equal(ui.root.dataset.routeScrollSettling, undefined);
    ui.cleanup();
  });
}

for (const phase of ["warmup", "hold", "reveal"]) {
  for (const action of ["BACK", "pagehide"]) {
    test(`${action} during gallery ${phase} cannot revive its curtain over a newer route`, async () => {
      const ui = mount();
      const stale = ui.go({ to: "/gallery" });
      await ui.flushFrames();
      await ui.flushFrames();
      if (phase !== "warmup") {
        ui.releaseWarmup();
        await ui.flushFrames();
      }
      if (phase === "reveal") {
        for (let index = 0; index < 16 && ui.gates.at(-1).phase !== "revealing"; index++) {
          await ui.flushTimers();
          await ui.flushFrames();
        }
        assert.equal(ui.gates.at(-1).phase, "revealing");
      }
      if (action === "BACK") ui.history(action);
      else ui.pagehide();
      const latest = ui.go({ to: "/riders/leddic" });
      ui.releaseWarmup();
      await ui.flushFrames();
      assert.equal(ui.gates.at(-1).variant, "leddic");
      assert.equal(ui.root.dataset.loading, "true");
      for (let index = 0; index < 24; index++) {
        await ui.flushFrames();
        await ui.flushTimers();
      }
      await settleGo(ui, Promise.all([stale, latest]));
      assert.equal(
        ui.navigations.filter(({ to }) => to === "/gallery").length,
        phase === "reveal" ? 1 : 0,
      );
      assert.equal(ui.navigations.at(-1).to, "/riders/leddic");
      assert.equal(ui.root.dataset.loading, undefined);
      assert.equal(ui.gates.at(-1).active, false);
      ui.cleanup();
    });
  }
}

for (const action of ["BACK", "FORWARD", "GO"]) {
  test(`${action} during a covered route warmup prevents its later navigation`, async () => {
    const ui = mount();
    const pending = ui.go({ to: "/riders/leddic" });
    assert.equal(ui.root.dataset.loading, "true");
    ui.history(action);
    assert.equal(ui.root.dataset.loading, undefined);
    assert.equal(
      ui.root.dataset.routeScrollSettling,
      undefined,
      "history immediately restores scroll motion",
    );
    ui.releaseWarmup();
    for (let index = 0; index < 8; index++) await ui.flushTimers();
    await settleGo(ui, pending);
    assert.equal(ui.navigations.length, 0, "the superseded destination must not replace history");
    assert.equal(ui.gates.at(-1).active, false);
    ui.cleanup();
  });
}

for (const action of ["BACK", "FORWARD", "GO", "pagehide", "unmount"]) {
  test(`${action} cancels the painted Rexonance call hold and its timer`, async () => {
    const ui = mount();
    const pending = ui.go({ to: "/rexonance-saga" });
    ui.releaseWarmup();
    await reachRexonanceHold(ui);
    assert.equal(ui.activeObservers(), 1, "the live-preference hold is registered");
    if (action === "pagehide") ui.pagehide();
    else if (action === "unmount") ui.cleanup();
    else ui.history(action);
    await settleGo(ui, pending);
    await ui.flushTimers();
    assert.equal(ui.navigations.length, 0, "a cancelled call must never commit later");
    assert.equal(ui.activeObservers(), 0, "the preference observer is released");
    assert.equal(ui.pendingTimers(), 0, "the call timer is cleared immediately");
    assert.equal(ui.root.dataset.loading, undefined);
    assert.equal(ui.root.dataset.routeScrollSettling, undefined);
    if (action !== "unmount") ui.cleanup();
  });
}

test("enabling reduced motion during the Rexonance hold ends its cinematic wait", async () => {
  const ui = mount();
  const pending = ui.go({ to: "/rexonance-saga" });
  ui.releaseWarmup();
  await reachRexonanceHold(ui);
  assert.equal(ui.activeObservers(), 1);
  ui.reduceMotion();
  for (let index = 0; index < 16; index++) {
    await ui.flushFrames();
    await ui.flushTimers();
  }
  await settleGo(ui, pending);
  assert.equal(ui.navigations.length, 1);
  assert.equal(ui.activeObservers(), 0);
  assert.equal(ui.gates.at(-1).active, false);
  assert.equal(ui.root.dataset.loading, undefined);
  ui.cleanup();
});

test("hiding Rexonance before its first painted cover cancels the queued navigation", async () => {
  const ui = mount();
  const pending = ui.go({ to: "/rexonance-saga" });
  // A queued React cover does not exist in the document yet. Backgrounding
  // must cancel the operation itself rather than rely on querying its DOM.
  try {
    ui.visibility(true);
    assert.equal(ui.root.dataset.loading, undefined);
    assert.equal(ui.root.dataset.routeCover, undefined);
    assert.equal(ui.root.dataset.routeScrollSettling, undefined);
    ui.visibility(false);
    ui.releaseWarmup();
    for (let index = 0; index < 16; index++) {
      await ui.flushFrames();
      await ui.flushTimers();
    }
    await settleGo(ui, pending);
    assert.equal(ui.navigations.length, 0, "returning to the tab must not revive a cancelled call");
  } finally {
    ui.cleanup();
  }
});

for (const result of ["late layer", "timeout"]) {
  test(`hiding during Illusionculum preparation cancels the entry before its ${result}`, async () => {
    const { promise, resolve } = Promise.withResolvers();
    const ui = mount("/world", { illusionculumLayer: promise });
    try {
      const pending = ui.go({ to: "/illusionculum-saga" });
      await ui.flushFrames();
      assert.ok(ui.pendingTimerDelays().includes(1800));
      assert.equal(ui.gates.some((gate) => gate.active), false);
      ui.visibility(true);
      const scrollLock = ui.root.dataset.routeScrollSettling;
      const warmHolds = ui.suitWarmHolds();
      ui.visibility(false);
      if (result === "timeout") ui.fireDelay(1800);
      resolve({ IllusionculumEntrySequence: () => null });
      ui.releaseWarmup();
      await settleGo(ui, pending);
      assert.equal(ui.navigations.length, 0);
      assert.equal(ui.delayAlert(), undefined);
      assert.equal(ui.gates.some((gate) => gate.active), false);
      assert.equal(scrollLock, undefined);
      assert.equal(warmHolds, 0);
      await settleGo(ui, ui.go({ to: "/library" }));
      assert.deepEqual(ui.navigations.map(({ to }) => to), ["/library"]);
    } finally {
      ui.cleanup();
    }
  });
}

for (const mode of ["full", "economy", "reduced"]) {
  for (const to of [
    "/rexonance-saga", "/far-from-saga", "/meta-unitas-saga",
    "/illusionculum-saga", "/rexonance-saga-s-quasar",
  ]) {
    test(`controller connecting in a hidden tab respects the ${mode} entry policy for ${to}`, async () => {
      const ui = mount("/world");
      try {
        if (mode === "economy") ui.economy();
        if (mode === "reduced") ui.reduceMotion();
        ui.visibility(true);
        const pending = ui.go({ to, hash: "top" });
        ui.releaseWarmup();
        await settleGo(ui, pending);
        ui.visibility(false);
        const still = mode !== "full" && (to === "/meta-unitas-saga" || to === "/illusionculum-saga");
        assert.deepEqual(ui.navigations.map(({ to }) => to), still ? [to] : []);
        assert.equal(ui.gates.some((gate) => gate.active), still);
        assert.equal(ui.routePreloads.length, still ? 1 : 0);
        assert.equal(ui.root.dataset.loading, undefined);
        if (still) await ui.flushTimers(); // The completed cover releases scroll motion after 360 ms.
        assert.equal(ui.root.dataset.routeScrollSettling, undefined);
        assert.equal(ui.suitWarmHolds(), 0);
        assert.equal(ui.delayAlert(), undefined);
        await settleGo(ui, ui.go({ to: "/library" }));
        assert.equal(ui.navigations.at(-1).to, "/library");
      } finally {
        ui.cleanup();
      }
    });
  }
}

for (const to of ["/far-from-saga", "/meta-unitas-saga", "/illusionculum-saga", "/library"]) {
  test(`the archive's own entry to ${to} remains available when the controller connects hidden`, async () => {
    const ui = mount("/form-archive");
    try {
      ui.visibility(true);
      const pending = ui.go({ to });
      ui.releaseWarmup();
      await settleGo(ui, pending);
      assert.deepEqual(ui.navigations.map(({ to }) => to), [to]);
      assert.equal(ui.gates.find((gate) => gate.active)?.variant, "archive");
      assert.equal(ui.root.dataset.loading, undefined);
    } finally {
      ui.cleanup();
    }
  });
}

for (const [from, to] of [["/world", "/library"], ["/rexonance-saga", "/rexonance-saga"]]) {
  test(`a hidden controller keeps the ordinary link from ${from} to ${to}#top`, async () => {
    const ui = mount(from);
    try {
      ui.visibility(true);
      ui.releaseWarmup();
      await settleGo(ui, ui.go({ to, hash: "top" }));
      assert.deepEqual(ui.navigations.map(({ to, hash }) => [to, hash]), [[to, "top"]]);
      assert.equal(ui.gates.some((gate) => gate.active), false);
    } finally {
      ui.cleanup();
    }
  });
}

for (const phase of ["controller arrival", "fallback warmup"]) {
  test(`Illusionculum never opens a hidden document during ${phase}`, async () => {
    const ui = mount("/world", { illusionculumLayer: new Promise(() => {}) });
    try {
      if (phase === "controller arrival") ui.visibility(true);
      const pending = ui.go({ to: "/illusionculum-saga", hash: "top" });
      if (phase === "fallback warmup") {
        ui.fireDelay(1800);
        await flushUntil(ui, () => ui.routePreloads.length === 1, "the fallback starts warming");
        assert.ok(ui.gates.at(-1).active);
        ui.visibility(true);
      }
      ui.releaseWarmup();
      await settleGo(ui, pending);
      ui.visibility(false);
      assert.equal(ui.navigations.length, 0);
      assert.equal(ui.root.dataset.routeScrollSettling, undefined);
      assert.equal(ui.root.dataset.routeCover, undefined);
      assert.equal(ui.root.dataset.loading, undefined);
      assert.equal(ui.suitWarmHolds(), 0);
      assert.equal(ui.delayAlert(), undefined);
    } finally {
      ui.cleanup();
    }
  });
}

test("a visible Illusionculum fallback completes and releases its visibility policy", async () => {
  const ui = mount("/world", { illusionculumLayer: new Promise(() => {}) });
  try {
    const pending = ui.go({ to: "/illusionculum-saga" });
    ui.fireDelay(1800);
    ui.releaseWarmup();
    await settleGo(ui, pending);
    assert.equal(ui.navigations.at(-1).to, "/illusionculum-saga");
    assert.equal(ui.delayAlert(), undefined);
    assert.equal(ui.gates.find((gate) => gate.active)?.illusionculumPlayback, undefined);
    const next = ui.go({ to: "/riders/leddic" });
    ui.visibility(true);
    assert.equal(ui.root.dataset.loading, "true");
    ui.visibility(false);
    await settleGo(ui, next);
    assert.deepEqual(ui.navigations.map(({ to }) => to), ["/illusionculum-saga", "/riders/leddic"]);
  } finally {
    ui.cleanup();
  }
});

test("enabling economy rendering during the Rexonance hold ends its cinematic wait", async () => {
  const ui = mount();
  const pending = ui.go({ to: "/rexonance-saga" });
  ui.releaseWarmup();
  await reachRexonanceHold(ui);
  assert.equal(ui.activeObservers(), 1);
  ui.economy();
  assert.equal(ui.activeObservers(), 0, "the live preference releases the hold immediately");
  for (let index = 0; index < 16; index++) {
    await ui.flushFrames();
    await ui.flushTimers();
  }
  await settleGo(ui, pending);
  assert.equal(ui.navigations.length, 1);
  assert.equal(ui.gates.at(-1).active, false);
  assert.equal(ui.root.dataset.loading, undefined);
  ui.cleanup();
});

test("a stalled Rexonance warmup releases its cover and a late response cannot navigate", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const ui = mount();
  const pending = ui.go({ to: "/rexonance-saga", hash: "stages" });
  await flushUntil(
    ui,
    () => ui.routePreloads.length === 1,
    "the covered call must start route warming before its deadline is advanced",
  );
  t.mock.timers.tick(ROUTE_WARMUP_DEADLINE_MS);
  await settleGo(ui, pending);
  assert.equal(ui.gates.at(-1).active, false);
  assert.equal(ui.root.dataset.loading, undefined);
  assert.equal(ui.fallbacks.at(-1).href, "/rexonance-saga#stages");
  assert.equal(ui.navigations.length, 0);
  ui.releaseWarmup();
  for (let index = 0; index < 16; index++) {
    await ui.flushFrames();
    await ui.flushTimers();
  }
  assert.equal(ui.navigations.length, 0, "a late warmup must not override the usable source page");
  assert.equal(ui.root.dataset.routeScrollSettling, undefined);

  const retry = ui.go({ to: "/rexonance-saga", hash: "stages" });
  for (let index = 0; index < 20; index++) {
    await ui.flushFrames();
    await ui.flushTimers();
  }
  await settleGo(ui, retry);
  assert.equal(ui.navigations.length, 1, "the expired operation must release the navigation guard");
  assert.equal(ui.gates.at(-1).active, false);
  ui.cleanup();
});

for (const failure of ["reject", "throw"]) {
  test(`a ${failure} during Rexonance warmup hands off to router recovery and releases the cover`, async () => {
    const ui = mount("/world", {
      preload: () => {
        if (failure === "throw") throw new Error("chunk unavailable");
        return Promise.reject(new Error("chunk unavailable"));
      },
    });
    const pending = ui.go({ to: "/rexonance-saga" });
    for (let index = 0; index < 20; index++) {
      await ui.flushFrames();
      await ui.flushTimers();
    }
    await settleGo(ui, pending);
    assert.equal(ui.navigations.length, 1);
    assert.equal(ui.gates.at(-1).active, false);
    assert.equal(ui.root.dataset.loading, undefined);
    assert.equal(ui.activeObservers(), 0);
    ui.cleanup();
  });
}

test("repeated history cancellation permits the next route without reviving Rexonance", async () => {
  const ui = mount();
  const stale = ui.go({ to: "/rexonance-saga" });
  await ui.flushFrames();
  await ui.flushFrames();
  for (const action of ["BACK", "BACK", "FORWARD", "GO", "BACK"]) ui.history(action);
  const latest = ui.go({ to: "/riders/leddic" });
  ui.releaseWarmup();
  for (let index = 0; index < 20; index++) {
    await ui.flushFrames();
    await ui.flushTimers();
  }
  await settleGo(ui, Promise.all([stale, latest]));
  assert.equal(ui.navigations.length, 1);
  assert.equal(ui.navigations[0].to, "/riders/leddic");
  assert.equal(ui.root.dataset.loading, undefined);
  assert.equal(ui.root.dataset.routeScrollSettling, undefined);
  assert.equal(ui.activeObservers(), 0);
  ui.cleanup();
});

for (const phase of ["warmup", "hold", "reveal"]) {
  for (const cancellation of ["hidden", "pagehide", "BACK"]) {
    test(`${cancellation} during Rexonance ${phase} cannot erase a newer route's cover`, async () => {
      const ui = mount();
      const stale = ui.go({ to: "/rexonance-saga" });
      await flushUntil(
        ui,
        () => ui.routePreloads.length === 1,
        "the Rexonance cover must reach route warming before cancellation",
      );
      if (phase !== "warmup") {
        ui.releaseWarmup();
        await reachRexonanceHold(ui);
        assert.equal(ui.activeObservers(), 1, "the call hold is active before advancing");
      }
      if (phase === "reveal") {
        for (let index = 0; index < 16 && ui.gates.at(-1).phase !== "revealing"; index++) {
          await ui.flushTimers();
          await ui.flushFrames();
        }
        assert.equal(ui.gates.at(-1).phase, "revealing");
      }

      if (cancellation === "hidden") ui.visibility(true);
      else if (cancellation === "pagehide") ui.pagehide();
      else ui.history(cancellation);
      assert.equal(ui.root.dataset.loading, undefined);
      assert.equal(ui.root.dataset.routeScrollSettling, undefined);
      assert.equal(ui.activeObservers(), 0);
      ui.visibility(false);
      const latest = ui.go({ to: "/riders/leddic" });
      ui.releaseWarmup();
      // Let the stale operation reach its finally before the new route's
      // cover duration expires. It must not clear the newer operation's lock.
      await ui.flushFrames();
      assert.equal(ui.root.dataset.loading, "true");
      assert.equal(ui.gates.at(-1).variant, "leddic");
      assert.equal(ui.gates.at(-1).active, true);
      for (let index = 0; index < 20; index++) {
        await ui.flushFrames();
        await ui.flushTimers();
      }
      await settleGo(ui, Promise.all([stale, latest]));
      assert.equal(ui.navigations.at(-1).to, "/riders/leddic");
      assert.equal(
        ui.navigations.filter(({ to }) => to === "/rexonance-saga").length,
        phase === "reveal" ? 1 : 0,
      );
      assert.equal(ui.gates.at(-1).active, false);
      assert.equal(ui.root.dataset.loading, undefined);
      assert.equal(ui.root.dataset.routeScrollSettling, undefined);
      ui.cleanup();
    });
  }
}

test("a completed Rexonance entry does not leave its visibility policy on another rider", async () => {
  const ui = mount();
  const rexonance = ui.go({ to: "/rexonance-saga" });
  ui.releaseWarmup();
  for (let index = 0; index < 20; index++) {
    await ui.flushFrames();
    await ui.flushTimers();
  }
  await settleGo(ui, rexonance);
  const leddic = ui.go({ to: "/riders/leddic" });
  ui.visibility(true);
  assert.equal(ui.root.dataset.loading, "true", "only an active Rexonance call uses this policy");
  assert.equal(ui.gates.at(-1).variant, "leddic");
  ui.visibility(false);
  for (let index = 0; index < 20; index++) {
    await ui.flushFrames();
    await ui.flushTimers();
  }
  await settleGo(ui, leddic);
  assert.equal(ui.navigations.at(-1).to, "/riders/leddic");
  assert.equal(ui.gates.at(-1).active, false);
  ui.cleanup();
});

for (const to of ["/rexonance-saga", "/riders/saga"]) {
  test(`${to} only measures docking geometry when its renderer uses a carried file`, async () => {
    const ui = mount();
    const pending = ui.go({ to });
    ui.releaseWarmup();
    for (let index = 0; index < 20; index++) {
      await ui.flushFrames();
      await ui.flushTimers();
    }
    await settleGo(ui, pending);
    const hasDock = to !== "/rexonance-saga";
    assert.equal(ui.queries.includes("main .manager-portrait-frame"), hasDock);
    assert.equal(
      ui.queries.includes("main"),
      hasDock,
      "only carried-file arrivals scan page animations",
    );
    assert.equal(ui.queries.includes(".load-gate.has-cine > .dwc-carry > i"), hasDock);
    const cover = ui.gates.find((gate) => gate.active && gate.phase === "covering");
    const reveal = ui.gates.find((gate) => gate.active && gate.phase === "revealing");
    assert.equal(reveal.scene.tier, cover.scene.tier);
    assert.equal(reveal.scene.reveal, cover.scene.reveal);
    assert.equal(ui.gates.at(-1).active, false);
    if (!hasDock) assert.equal(reveal.scene, cover.scene, "Rexonance preserves its scene metadata");
    ui.cleanup();
  });
}

test("Back before an immediate route's first frame also cancels its navigation", async () => {
  // The dossiers take the file shutter since 2026-10-26; the library is
  // still an immediate route.
  const ui = mount();
  const pending = ui.go({ to: "/library" });
  ui.history("BACK");
  await ui.flushFrames();
  await settleGo(ui, pending);
  assert.equal(ui.navigations.length, 0);
  assert.equal(ui.pendingStatus(), undefined);
  assert.ok(!ui.pendingTimerDelays().includes(1000));
  ui.cleanup();
});

for (const reduced of [false, true]) {
  test(`slow uncovered navigation offers a non-blocking status (reduced motion: ${reduced})`, async () => {
    const ui = mount();
    if (reduced) ui.reduceMotion();
    const pending = ui.go({ to: "/library" });
    await flushUntil(ui, () => ui.routePreloads.length === 1, "Library preload starts");
    assert.equal(ui.pendingStatus(), undefined);
    assert.ok(ui.pendingTimerDelays().includes(1000));
    await ui.flushTimers();
    const status = ui.pendingStatus();
    assert.equal(status.role, "status");
    assert.equal(status["aria-live"], "polite");
    assert.equal(status.children, "ページを読み込んでいます…");
    assert.equal(status.tabIndex, -1);
    assert.equal(ui.root.dataset.loading, undefined);
    assert.equal(ui.root.dataset.routeCover, undefined);
    assert.equal(ui.navigations.length, 0);
    ui.releaseWarmup();
    await pending;
    assert.equal(ui.pendingStatus(), undefined);
    assert.equal(ui.navigations.length, 1);
    ui.cleanup();
  });
}

test("a quick direct route clears its timer and a hash jump never starts one", async () => {
  const ui = mount();
  ui.reduceMotion();
  ui.releaseWarmup();
  await ui.go({ to: "/library" });
  assert.ok(!ui.pendingTimerDelays().includes(1000));
  assert.equal(ui.activeObservers(), 0);
  ui.showMains([]);
  await ui.flushTimers();
  assert.equal(ui.pendingStatus(), undefined);
  const jump = ui.go({ to: "/world", hash: "riders" });
  assert.ok(!ui.pendingTimerDelays().includes(1000));
  await settleGo(ui, jump);
  assert.equal(ui.pendingStatus(), undefined);
  ui.cleanup();
});

for (const action of ["commit", "dismiss", "Back", "move"]) {
  test(`a suspended head can still show and clear native feedback (${action})`, async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const ui = mount("/", { navigate: () => new Promise(() => {}) });
    ui.reduceMotion();
    ui.releaseWarmup();
    const status = { hidden: true };
    const panel = { hidden: true };
    const retry = {
      closest: (name) => name === "aside" && panel,
      focus: () => (ui.doc.activeElement = retry),
      removeAttribute: (name) => delete retry[name],
    };
    const dismiss = ui.mountFeedback(status, retry);
    const pending = ui.go({ to: "/library", focusDestination: true });
    await flushUntil(ui, () => ui.navigations.length === 1, "the history entry starts");
    ui.fireDelay(1000);
    assert.equal(status.hidden, false);
    assert.equal(panel.hidden, true);
    if (action === "move") ui.doc.activeElement = ui.heading;
    t.mock.timers.tick(ROUTE_WARMUP_DEADLINE_MS);
    await pending;
    assert.equal(status.hidden, true);
    assert.equal(panel.hidden, false);
    assert.equal(retry.href, "/library");
    assert.equal(ui.doc.activeElement, action === "move" ? ui.heading : retry);
    if (action === "dismiss") dismiss();
    else if (action === "Back") ui.history("BACK");
    else ui.rendered("/library");
    assert.ok(panel.hidden);
    assert.equal(retry.href, undefined);
    assert.equal(ui.delayAlert(), undefined);
    ui.cleanup();
  });
}

test("a hidden outgoing page keeps one status until the incoming main is attached", async () => {
  const ui = mount("/");
  ui.reduceMotion();
  const pending = ui.go({ to: "/library" });
  ui.fireDelay(1000);
  const hidden = { style: {}, parentElement: { style: { display: "none" } } };
  ui.showMains([hidden]);
  ui.releaseWarmup();
  await pending;
  assert.ok(ui.pendingStatus(), "a resolved navigation can still have an empty outlet");
  assert.equal(ui.activeObservers(), 1);
  assert.equal(ui.root.dataset.loading, undefined);
  ui.showMains([]);
  assert.ok(ui.pendingStatus());
  ui.showMains([hidden, { style: {} }]);
  assert.equal(ui.pendingStatus(), undefined);
  assert.equal(ui.activeObservers(), 0);
  assert.ok(!ui.pendingTimerDelays().includes(ROUTE_WARMUP_DEADLINE_MS));
  ui.cleanup();
});

for (const end of [
  "early main",
  "revealed main",
  "leave after deadline",
  "Back",
  "new route",
  "unmount",
]) {
  test(`a fast commit with an empty outlet retains the original deadline and cleans up on ${end}`, async () => {
    const ui = mount();
    ui.reduceMotion();
    ui.showMains([]);
    ui.releaseWarmup();
    await ui.go({ to: "/library" });
    assert.equal(ui.pendingStatus(), undefined);
    assert.equal(ui.activeObservers(), 1);
    if (end === "early main") {
      ui.showMains([{ style: {} }]);
    } else {
      ui.fireDelay(1000);
      assert.ok(ui.pendingStatus());
      if (end === "revealed main") {
        const main = { style: {}, hidden: true };
        ui.showMains([main]);
        assert.ok(ui.pendingStatus());
        main.hidden = false;
        ui.showMains([main]);
      } else if (end === "leave after deadline") {
        ui.fireDelay(ROUTE_WARMUP_DEADLINE_MS);
        const back = ui.delayAlert().children[1].props.children[1];
        assert.equal(back.type, "a");
        assert.equal(back.props.onClick, undefined);
        assert.equal(ui.activeObservers(), 1);
        ui.pagehide();
        assert.equal(ui.delayAlert(), undefined);
      } else if (end === "Back") ui.history("BACK");
      else if (end === "new route") ui.rendered("/search");
      else ui.cleanup();
    }
    assert.equal(ui.activeObservers(), 0);
    assert.ok(
      !ui.pendingTimerDelays().some((delay) => delay === 1000 || delay === ROUTE_WARMUP_DEADLINE_MS),
    );
    if (end !== "unmount") {
      assert.equal(ui.pendingStatus(), undefined);
      ui.cleanup();
    }
  });
}

test("an empty outlet keeps a native return to the original page, its search and fragment", async () => {
  const ui = mount("/search", {
    navigate: () => {
      ui.location.href = new URL("/library", ui.location).href;
    },
  });
  ui.reduceMotion();
  ui.location.search = "?q=SA-GA&kind=story";
  ui.location.hash = "#results";
  const source = ui.location.href;
  ui.showMains([]);
  ui.releaseWarmup();
  await ui.go({ to: "/library" });
  ui.fireDelay(ROUTE_WARMUP_DEADLINE_MS);
  const [retry, back] = ui.delayAlert().children[1].props.children;
  assert.equal(retry.props.href, "/library");
  assert.equal(back.type, "a");
  assert.equal(back.props.children, "元のページへ戻る");
  assert.equal(new URL(back.props.href, ui.location).href, source);
  assert.equal(ui.navigations.length, 1);
  ui.cleanup();
});

test("a return link keeps a double slash in the source path on the same site", async () => {
  const ui = mount("/");
  ui.location.pathname = "//archive/records";
  ui.reduceMotion();
  ui.showMains([]);
  ui.releaseWarmup();
  await ui.go({ to: "/library" });
  ui.fireDelay(ROUTE_WARMUP_DEADLINE_MS);
  const back = ui.delayAlert().children[1].props.children[1];
  assert.equal(new URL(back.props.href, ui.location).href, ui.location.href);
  ui.cleanup();
});

for (const moved of [false, true]) {
  test(`an empty outlet offers a native retry until late content arrives (focus moved: ${moved})`, async () => {
    const ui = mount("/");
    ui.reduceMotion();
    ui.showMains([]);
    ui.releaseWarmup();
    await ui.go({ to: "/library", focusDestination: true });
    ui.fireDelay(1000);
    assert.ok(ui.pendingStatus());
    const other = {};
    if (moved) ui.doc.activeElement = other;
    ui.fireDelay(ROUTE_WARMUP_DEADLINE_MS);
    assert.equal(ui.pendingStatus(), undefined);
    assert.equal(ui.delayAlert().role, "alert");
    assert.doesNotMatch(ui.delayAlert().children[0].props.children, /元の画面/);
    assert.equal(ui.delayAlert().children[1].props.children[0].props.href, "/library");
    assert.equal(ui.fallbacks.at(-1).focus, !moved);
    ui.showMains([{ style: {} }]);
    assert.equal(ui.doc.activeElement, moved ? other : ui.heading);
    assert.equal(ui.delayAlert(), undefined);
    assert.equal(ui.activeObservers(), 0);
    assert.equal(ui.navigations.length, 1);
    ui.cleanup();
  });
}

for (const action of ["read", "scroll", "Tab", "retry Tab", "other fragment", "Back"]) {
  test(`a late story section respects the reader's choice during an empty outlet (${action})`, async () => {
    const ui = mount("/", {
      navigate: () => {
        ui.location.href = new URL("/world#story", ui.location).href;
      },
    });
    ui.reduceMotion();
    ui.showMains([]);
    ui.releaseWarmup();
    const back = {};
    if (action === "retry Tab") {
      ui.mountFeedback({}, {
        parentElement: { contains: (element) => element === back },
        closest: () => null,
      });
    }
    ui.doc.getElementById = () => null;
    const listeners = () =>
      ["wheel", "keydown", "touchmove", "pointerdown"].map((name) => getEventListeners(ui.doc, name).length);
    const before = listeners();
    await ui.go({ to: "/world", hash: "story", focusDestination: true });
    ui.fireDelay(1000);
    assert.equal(ui.pendingStatus().role, "status");
    assert.equal(ui.doc.activeElement, ui.doc.body);
    if (action === "scroll") ui.doc.dispatchEvent(new Event("wheel"));
    if (action === "Tab") ui.key("Tab");
    if (action === "Back") ui.history("BACK");
    if (action === "other fragment") ui.location.hash = "#riders";
    if (action !== "Back") {
      ui.fireDelay(ROUTE_WARMUP_DEADLINE_MS);
      assert.equal(ui.delayAlert().children[1].props.children[0].props.href, "/world#story");
      if (action === "scroll" || action === "Tab") assert.equal(ui.fallbacks.at(-1).focus, false);
      if (action === "retry Tab") {
        ui.doc.activeElement = back;
        ui.key("Tab");
      }
    }
    const story = {
      ...ui.heading,
      focus: () => (ui.doc.activeElement = story),
      scrollIntoView: () => ui.alignments.push("story"),
    };
    ui.doc.getElementById = (id) => id === "story" ? story : null;
    ui.showMains([{ style: {} }]);
    for (let i = 0; i < 12; i++) {
      await ui.flushFrames();
      await ui.flushTimers();
    }
    assert.equal(ui.doc.activeElement, action === "read" || action === "retry Tab" ? story : ui.doc.body);
    assert.deepEqual(ui.alignments, action === "read" ? Array(7).fill("story") : []);
    assert.equal(ui.delayAlert(), undefined);
    assert.equal(ui.pendingStatus(), undefined);
    assert.equal(ui.activeObservers(), 0);
    assert.deepEqual(listeners(), before);
    assert.equal(ui.root.dataset.routeScrollSettling, undefined);
    ui.cleanup();
  });
}

test("a retry of the current fragment loads a fresh document without replacing native modified clicks", async () => {
  const ui = mount("/");
  ui.reduceMotion();
  ui.showMains([]);
  ui.releaseWarmup();
  await ui.go({ to: "/world", hash: "story" });
  ui.location.href = new URL("/world#story", ui.location).href;
  ui.fireDelay(ROUTE_WARMUP_DEADLINE_MS);
  const retry = ui.delayAlert().children[1].props.children[0];
  let prevented = 0;
  let reloads = 0;
  ui.location.reload = () => reloads++;
  const click = (options = {}) => retry.props.onClick({
    button: 0,
    currentTarget: new URL(retry.props.href, ui.location),
    preventDefault: () => prevented++,
    ...options,
  });
  click({ ctrlKey: true });
  click({ button: 1 });
  click({ defaultPrevented: true });
  click({ currentTarget: new URL("/library#library-main", ui.location) });
  click({ currentTarget: new URL("/world?view=works#story", ui.location) });
  assert.deepEqual([prevented, reloads], [0, 0]);
  click();
  assert.deepEqual([prevented, reloads], [1, 1]);
  ui.location.hash = "#riders";
  click();
  assert.deepEqual([prevented, reloads], [2, 2]);
  ui.cleanup();
});

for (const to of ["/library", "/final-stage"]) {
  test(`with no connection ${to} keeps the page being read, and its retry waits for the connection`, async () => {
    const ui = mount("/world");
    ui.reduceMotion();
    ui.releaseWarmup();
    ui.window.navigator.onLine = false;
    await settleGo(ui, ui.go({ to }));
    assert.deepEqual(ui.navigations, [], "the address and the page stay");
    const retry = ui.delayAlert().children[1].props.children[0];
    assert.equal(retry.props.href, to);
    let prevented = 0;
    const click = () => retry.props.onClick({
      button: 0,
      currentTarget: new URL(retry.props.href, ui.location),
      preventDefault: () => prevented++,
    });
    click();
    assert.equal(prevented, 1, "offline the link would open the browser's error page");
    ui.window.navigator.onLine = true;
    click();
    assert.equal(prevented, 1, "online it is the ordinary link again");
    ui.cleanup();
  });
}

// [destination, code requests so far, cover states so far] at each request.
test("a page's sheets are asked for with its code, and under a cover once the cover stands", async () => {
  const plain = mount("/world");
  const library = plain.go({ to: "/library" });
  await flushUntil(plain, () => plain.routePreloads.length === 1, "the code is asked for");
  assert.deepEqual(plain.routeSheets, [["/library", 0, 0]], "not after the code has arrived");
  plain.releaseWarmup();
  await settleGo(plain, library);
  assert.equal(plain.routeSheets.length, 1);
  plain.cleanup();

  // Rexonance's suit has its preparation to itself; the sheets load while the
  // call plays, not after it.
  const covered = mount("/world");
  const rexonance = covered.go({ to: "/rexonance-saga" });
  await flushUntil(covered, () => covered.routeSheets.length === 1, "the sheets are asked for");
  const [[to, , covers]] = covered.routeSheets;
  assert.equal(to, "/rexonance-saga");
  assert.ok(covers > 0, "the cover is on screen");
  assert.deepEqual(covered.navigations, []);
  covered.releaseWarmup();
  await settleGo(covered, rexonance);
  covered.cleanup();
});

test("an uncovered route can wait for navigation, then clears its status before hash alignment", async () => {
  let finish;
  const ui = mount("/world", {
    navigate: () => new Promise((resolve) => { finish = resolve; }),
  });
  ui.releaseWarmup();
  const pending = ui.go({ to: "/library", hash: "library-browser" });
  await flushUntil(ui, () => ui.navigations.length === 1, "Library navigation starts");
  await ui.flushTimers();
  assert.ok(ui.pendingStatus());
  finish();
  await flushUntil(ui, () => ui.alignments.length > 0, "the destination is now readable");
  assert.equal(ui.pendingStatus(), undefined);
  await settleGo(ui, pending);
  ui.cleanup();
});

test("a slow section alignment after a fast document arrival does not raise a new status", async () => {
  const ui = mount();
  ui.releaseWarmup();
  const pending = ui.go({ to: "/library", hash: "library-browser" });
  await flushUntil(ui, () => ui.alignments.length > 0, "the destination is now readable");
  await ui.flushTimers();
  assert.equal(ui.pendingStatus(), undefined);
  await settleGo(ui, pending);
  ui.cleanup();
});

test("a replacement starts its own wait and Back clears its status", async () => {
  const ui = mount();
  ui.reduceMotion();
  const first = ui.go({ to: "/library" });
  await ui.flushTimers();
  assert.ok(ui.pendingStatus());
  const next = ui.go({ to: "/search" });
  assert.equal(ui.pendingStatus(), undefined);
  await ui.flushTimers();
  await first;
  assert.ok(ui.pendingStatus());
  ui.history("BACK");
  await next;
  assert.equal(ui.pendingStatus(), undefined);
  ui.releaseWarmup();
  await ui.flushTimers();
  assert.equal(ui.navigations.length, 0);
  assert.equal(ui.fallbacks.length, 0);
  ui.cleanup();
});

test("a covered route keeps the pending status for its skip control alone", async () => {
  const ui = mount();
  const pending = ui.go({ to: "/gallery" });
  await ui.flushFrames();
  await ui.flushFrames();
  await ui.flushTimers();
  assert.equal(ui.pendingStatus(), undefined);
  ui.skipDecoration();
  assert.ok(ui.pendingStatus());
  ui.releaseWarmup();
  await settleGo(ui, pending);
  assert.equal(ui.pendingStatus(), undefined);
  ui.cleanup();
});

for (const action of ["PUSH", "REPLACE"]) {
  test(`a newer plain ${action} keeps the Library query when a pending search warms late`, async () => {
    const ui = mount("/library");
    const stale = ui.go({ to: "/search", focusDestination: true });
    await flushUntil(ui, () => ui.routePreloads.length === 1, "search preload starts");
    // The inline result is a plain Link, so its own navigation bypasses go().
    ui.history(action, "/search?q=SA-GA");
    ui.rendered("/search?q=SA-GA");
    ui.releaseWarmup();
    await settleGo(ui, stale);
    assert.equal(ui.navigations.length, 0, "the old query-less search must not replace the link");
    assert.equal(ui.pendingStatus(), undefined);
    assert.equal(ui.delayAlert(), undefined);
    assert.equal(ui.suitWarmHolds(), 0);
    ui.cleanup();
  });
}

for (const action of ["PUSH", "REPLACE"]) {
  test(`a plain ${action} between the opening paints supersedes the World entry`, async () => {
    const ui = mount("/");
    assert.ok(ui.beginOpeningHandoff({}));
    await ui.flushFrames();
    ui.history(action, "/search?q=SA-GA");
    // The new route is still loading. The old link remains mounted for its second paint.
    await ui.flushFrames();
    const stale = ui.go({ to: "/world", transitionCovered: true });
    ui.releaseWarmup();
    await settleGo(ui, stale);
    assert.equal(ui.navigations.length, 0);
    assert.equal(ui.routePreloads.length, 0);
    assert.equal(ui.root.dataset.openingHandoffActive, undefined);
    assert.equal(ui.root.dataset.loading, undefined);
    ui.cleanup();
  });
}

for (const to of ["/library", "/gallery"]) {
  test(`the World button supersedes a pending deck link to ${to} without duplicate entry`, async () => {
    const ui = mount("/");
    try {
      const stale = ui.go({ to });
      await flushUntil(ui, () => ui.routePreloads.length === 1, "the first link starts warming");
      if (to === "/gallery") {
        await ui.flushFrames();
        await ui.flushFrames();
        ui.skipDecoration();
      } else {
        ui.fireDelay(1000);
      }
      assert.ok(ui.pendingStatus());
      const started = ui.beginOpeningHandoff({});
      if (started) assert.equal(ui.beginOpeningHandoff({}), false);
      const world = started && ui.go({ to: "/world", transitionCovered: true });
      ui.releaseWarmup();
      await settleGo(ui, Promise.all([stale, world]));
      assert.deepEqual(ui.navigations.map(({ to }) => to), ["/world"]);
      assert.equal(ui.pendingStatus(), undefined);
      assert.equal(ui.delayAlert(), undefined);
      assert.equal(ui.root.dataset.loading, undefined);
      assert.equal(ui.root.dataset.openingHandoffActive, undefined);
      assert.equal(ui.suitWarmHolds(), 0);
    } finally {
      ui.cleanup();
    }
  });
}

test("same-page search changes and the opening's own push retain the handoff", async () => {
  let activeAtPush;
  const ui = mount("/", {
    navigate: () => {
      ui.history("PUSH", "/world");
      activeAtPush = ui.root.dataset.openingHandoffActive;
    },
  });
  assert.ok(ui.beginOpeningHandoff({}));
  ui.history("REPLACE", "/?view=works");
  assert.equal(ui.root.dataset.openingHandoffActive, "true");
  ui.releaseWarmup();
  await settleGo(ui, ui.go({ to: "/world", transitionCovered: true }));
  assert.equal(activeAtPush, "true");
  assert.deepEqual(ui.navigations.map(({ to }) => to), ["/world"]);
  assert.equal(ui.root.dataset.openingHandoffActive, undefined);
  ui.cleanup();
});

test("a cancelled opening cannot displace the next route's duplicate guard", async () => {
  const ui = mount("/");
  assert.ok(ui.beginOpeningHandoff({}));
  ui.history("BACK");
  assert.equal(ui.root.dataset.openingHandoffActive, undefined);
  const first = ui.go({ to: "/library" });
  await flushUntil(ui, () => ui.routePreloads.length === 1, "the new request starts");
  // The old two-paint wait can still finish after cancellation.
  await ui.go({ to: "/world", transitionCovered: true });
  const duplicate = ui.go({ to: "/library" });
  ui.releaseWarmup();
  await settleGo(ui, Promise.all([first, duplicate]));
  assert.equal(ui.routePreloads.length, 1);
  assert.deepEqual(ui.navigations.map(({ to }) => to), ["/library"]);
  ui.cleanup();
});

test("a covered route keeps its reveal through its own push and a destination filter write", async () => {
  const ui = mount("/world", {
    navigate: () => {
      ui.history("PUSH", "/gallery");
      ui.history("REPLACE", "/gallery?sort=recent");
    },
  });
  const request = ui.go({ to: "/gallery" });
  await ui.go({ to: "/gallery" });
  ui.releaseWarmup();
  await settleGo(ui, request);
  assert.equal(ui.navigations.length, 1);
  assert.ok(ui.gates.some((gate) => gate.variant === "gallery" && gate.phase === "revealing"));
  assert.equal(ui.gates.at(-1).active, false);
  assert.equal(ui.root.dataset.loading, undefined);
  ui.cleanup();
});

test("the reader's same-page filter and the gate's own history write keep the intended route", async () => {
  const ui = mount("/library", {
    navigate: () => ui.history("PUSH", "/search"),
  });
  const request = ui.go({ to: "/search", focusDestination: true });
  await flushUntil(ui, () => ui.routePreloads.length === 1, "search preload starts");
  ui.history("REPLACE", "/library?q=SA-GA");
  ui.releaseWarmup();
  await settleGo(ui, request);
  assert.equal(ui.navigations.length, 1);
  assert.equal(ui.document.activeElement, ui.heading);
  ui.cleanup();
});

test("after a timeout, a plain Library search link retires the alert only when Search renders", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const ui = mount("/library");
  const pending = ui.go({ to: "/search" });
  await flushUntil(ui, () => ui.routePreloads.length === 1, "the main search link starts loading");
  t.mock.timers.tick(ROUTE_WARMUP_DEADLINE_MS);
  await settleGo(ui, pending);
  assert.equal(ui.delayAlert()?.role, "alert");
  ui.releaseWarmup();
  await ui.flushFrames();
  assert.ok(ui.delayAlert(), "a late preload alone did not navigate");
  ui.rendered("/library?q=SA-GA");
  assert.ok(ui.delayAlert(), "editing the filter keeps the current page");
  // The inline full-text Link uses the router directly, bypassing go().
  ui.history("PUSH");
  assert.ok(ui.delayAlert(), "a history write is not a rendered destination");
  ui.rendered("/search?q=SA-GA");
  assert.equal(ui.delayAlert(), undefined);
  ui.cleanup();
  assert.equal(ui.renderSubscriptions(), 0);
});

test("a navigation that renders after its own deadline clears the stale retry alert", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let finish;
  const ui = mount("/library", {
    navigate: () => new Promise((resolve) => { finish = resolve; }),
  });
  ui.releaseWarmup();
  const pending = ui.go({ to: "/search" });
  await flushUntil(ui, () => ui.navigations.length === 1, "navigation has begun");
  t.mock.timers.tick(ROUTE_WARMUP_DEADLINE_MS);
  await settleGo(ui, pending);
  assert.equal(ui.delayAlert()?.role, "alert");
  ui.rendered("/search");
  finish();
  await ui.flushFrames();
  assert.equal(ui.delayAlert(), undefined);
  assert.equal(ui.navigations.length, 1);
  ui.cleanup();
});

for (const moved of [false, true]) {
  test(`a Library timeout keeps Search usable and dismissible (focus moved: ${moved})`, async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const ui = mount("/search");
    const link = {};
    const input = {};
    ui.doc.activeElement = link;
    const pending = ui.go({ to: "/library", focusDestination: true });
    await flushUntil(ui, () => ui.routePreloads.length === 1, "requested Library chunk starts");
    ui.fireDelay(1000);
    if (moved) ui.doc.activeElement = input;
    t.mock.timers.tick(ROUTE_WARMUP_DEADLINE_MS);
    await settleGo(ui, pending);
    assert.equal(ui.fallbacks.at(-1).focus, !moved);
    const alert = ui.delayAlert();
    assert.match(alert.children[0].props.children, /元の画面/);
    const close = alert.children[1].props.children[1];
    assert.equal(close.type, "button");
    assert.equal(close.props.children, "閉じる");
    close.props.onClick();
    assert.equal(ui.delayAlert(), undefined);
    assert.equal(ui.navigations.length, 0);
    ui.cleanup();
  });

  test(`a late Library arrival respects intervening controls (focus moved: ${moved})`, async () => {
    const ui = mount("/search");
    const input = {};
    ui.doc.activeElement = {};
    const pending = ui.go({ to: "/library", focusDestination: true });
    await flushUntil(ui, () => ui.routePreloads.length === 1, "Library preload starts");
    ui.fireDelay(1000);
    if (moved) ui.doc.activeElement = input;
    ui.releaseWarmup();
    await settleGo(ui, pending);
    assert.equal(ui.doc.activeElement, moved ? input : ui.heading);
    ui.cleanup();
  });
}

test("a slow Library chunk leaves Search and its history intact until the reader retries", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const ui = mount("/search");
  const destination = { to: "/library", hash: "library-browser" };
  const pending = ui.go(destination);
  await flushUntil(ui, () => ui.routePreloads.length === 1, "requested Library chunk starts");
  assert.equal(ui.navigations.length, 0);
  await ui.flushTimers();
  assert.ok(ui.pendingStatus());
  t.mock.timers.tick(ROUTE_WARMUP_DEADLINE_MS);
  await settleGo(ui, pending);
  assert.equal(ui.pendingStatus(), undefined);
  assert.equal(ui.fallbacks.at(-1).href, "/library#library-browser");
  ui.releaseWarmup();
  await ui.flushFrames();
  await ui.flushTimers();
  assert.equal(ui.navigations.length, 0, "a late module cannot push history");
  await settleGo(ui, ui.go(destination));
  assert.deepEqual(ui.navigations.map(({ to, hash }) => [to, hash]), [["/library", "library-browser"]]);
  ui.cleanup();
});

for (const pathname of [
  "/rexonance-saga",
  "/extreme-saga",
  "/final-stage",
  "/riders/saga",
  "/managers/zeus",
  "/form-archive",
]) {
  test(`an in-page menu link on ${pathname} aligns its hash without replaying a route cover`, async () => {
    const ui = mount(pathname);
    const pending = ui.go({ to: pathname, hash: "performance" });
    for (let index = 0; index < 12; index++) {
      await ui.flushFrames();
      await ui.flushTimers();
    }
    await settleGo(ui, pending);
    assert.equal(ui.navigations.length, 1);
    assert.ok(ui.alignments.length >= 3, "the section must stay aligned while its layout settles");
    assert.equal(ui.gates.filter((gate) => gate.active).length, 0);
    assert.equal(ui.root.dataset.loading, undefined);
    ui.cleanup();
  });
}

test("a Final Stage bookmark can arrive after the Sweet War markup is replaced", async () => {
  for (const [hash, late] of [["riders", false], ["characters", true]]) {
    let mounted = false;
    const ui = mount("/final-stage#" + hash, {
      controllerLoaded: false,
      hasTarget: () => mounted,
    });
    assert.deepEqual(ui.alignments, [], "the front page has no archive sections");
    if (late) {
      await ui.flushFrames();
      await ui.flushFrames();
      for (const delay of [90, 150, 240, 420]) {
        assert.ok(ui.pendingTimerDelays().includes(delay));
        await ui.flushTimers();
      }
    }
    mounted = true;
    await ui.flushFrames();
    assert.deepEqual(ui.alignments, [hash], "land on the first frame with the record");
    await flushUntil(ui, () => !ui.root.dataset.routeScrollSettling, "release the scroll hold", { timers: true });
    ui.cleanup();
  }
});

test("late Final Stage sections cannot override other fragments, history or reader input", async () => {
  for (const action of ["unknown", "other page", "back_forward", "BACK", "wheel", "Tab", "new hash"]) {
    const href = action === "unknown" ? "/final-stage#unrelated" :
      action === "other page" ? "/world#riders" : "/final-stage#riders";
    let mounted = false;
    const ui = mount(href, {
      controllerLoaded: false,
      hasTarget: () => mounted,
      navigationType: action === "back_forward" ? "back_forward" : "navigate",
      savedWindow: action === "back_forward" ? { scrollX: 0, scrollY: 1234 } : undefined,
    });
    if (action === "BACK") ui.history("BACK", href, { __TSR_key: "previous" });
    if (action === "wheel") ui.doc.dispatchEvent(new Event("wheel"));
    if (action === "Tab") ui.key("Tab");
    if (action === "new hash") ui.location.hash = "#characters";
    mounted = true;
    for (let i = 0; i < 8; i++) {
      await ui.flushFrames();
      await ui.flushTimers();
    }
    assert.deepEqual(ui.alignments, [], action);
    assert.equal(ui.root.dataset.routeScrollSettling, undefined, action);
    ui.cleanup();
  }
});

test("a hidden dossier chapter gets the full alignment sequence after its panel opens", async () => {
  const ui = mount("/characters/dante#character-section-04", { hiddenPanel: true });
  assert.equal(ui.panelObservers(), 1);
  for (let index = 0; index < 5; index++) await ui.flushFrames();
  assert.equal(ui.alignments.length, 0, "a hidden part cannot consume the panel's entrance time");
  ui.showPanel();
  await ui.flushFrames();
  assert.equal(ui.panelObservers(), 0);
  await ui.flushFrames();
  for (const delay of [90, 150, 240, 420]) {
    assert.ok(ui.pendingTimerDelays().includes(delay));
    await ui.flushTimers();
  }
  assert.deepEqual(ui.alignments, Array(7).fill("character-section-04"));
  await ui.flushTimers();
  assert.equal(ui.root.dataset.routeScrollSettling, undefined);
  ui.cleanup();
});

for (const action of ["Tab", "BACK", "pagehide", "unmount", "timeout"]) {
  test(`${action} ends a hidden dossier wait without a late jump`, async () => {
    const ui = mount("/characters/dante#character-section-04", { hiddenPanel: true });
    assert.equal(ui.panelObservers(), 1);
    if (action === "BACK") ui.history("BACK");
    else if (action === "pagehide") ui.pagehide();
    else if (action === "unmount") ui.cleanup();
    else if (action === "timeout") await ui.flushTimers();
    else ui.key("Tab");
    await ui.flushFrames();
    assert.equal(ui.panelObservers(), 0);
    ui.showPanel();
    await ui.flushFrames();
    await ui.flushTimers();
    assert.equal(ui.alignments.length, 0);
    assert.equal(ui.root.dataset.routeScrollSettling, undefined);
    if (action !== "unmount") ui.cleanup();
  });
}

for (const action of ["BACK", "FORWARD", "GO", "pagehide", "unmount"]) {
  test(`before the controller loads, ${action} stops a cold hash landing at the same URL`, async () => {
    const href = "/characters/dante#character-section-04";
    const ui = mount(href, { controllerLoaded: false, hiddenPanel: true });
    assert.equal(ui.panelObservers(), 1);
    if (action === "pagehide") ui.pagehide();
    else if (action === "unmount") ui.cleanup();
    else ui.history(action, href, { __TSR_key: "other", __TSR_index: 1 });
    await ui.flushFrames();
    assert.equal(ui.panelObservers(), 0, "the old panel no longer owns the restored entry");
    ui.showPanel();
    await ui.flushFrames();
    await ui.flushTimers();
    assert.deepEqual(ui.alignments, []);
    assert.equal(ui.root.dataset.routeScrollSettling, undefined);
    if (action !== "unmount") ui.cleanup();
  });
}

test("a cold visible hash stops realigning after pagehide even if the controller never arrives", async () => {
  const ui = mount("/world#story", { controllerLoaded: false });
  assert.deepEqual(ui.alignments, ["story"]);
  ui.pagehide();
  for (let step = 0; step < 8; step++) {
    await ui.flushFrames();
    await ui.flushTimers();
  }
  assert.deepEqual(ui.alignments, ["story"], "restoring the document must not replay the jump");
  assert.equal(ui.root.dataset.routeScrollSettling, undefined);
  ui.cleanup();
});

test("a same-page state update keeps a cold chapter landing alive", async () => {
  const href = "/characters/dante#character-section-04";
  const ui = mount(href, { controllerLoaded: false, hiddenPanel: true });
  ui.history("REPLACE", href, { __TSR_key: "updated", __TSR_index: 0 });
  ui.showPanel();
  for (let step = 0; step < 8; step++) {
    await ui.flushFrames();
    await ui.flushTimers();
  }
  assert.deepEqual(ui.alignments, Array(7).fill("character-section-04"));
  assert.equal(ui.panelObservers(), 0);
  assert.equal(ui.root.dataset.routeScrollSettling, undefined);
  ui.cleanup();
  assert.equal(getEventListeners(ui.window, "pagehide").length, 0);
});

test("visible dossiers and other routes align immediately", () => {
  for (const [path, hiddenPanel] of [
    ["/characters/dante#character-section-04", false],
    ["/world#story", true],
  ]) {
    const ui = mount(path, { hiddenPanel });
    assert.equal(ui.panelObservers(), 0);
    assert.equal(ui.alignments.length, 1);
    ui.cleanup();
  }
});

test("Back from another file keeps the World selection without replaying rider scroll or focus", (t) => {
  const ui = mount("/world#riders");
  t.after(ui.cleanup);
  const { history } = ui.window;
  const { captureRiderReturn, riderNavigationState, readRiderReturn } = ui.riderReturn;
  const selection = { id: "realm", poster: 2, locked: true };
  const ticket = { ...selection, keyboard: true, viewportFraction: 0.6 };
  history.state.other = "keep";
  captureRiderReturn(ticket);
  const world = history.state;
  const rider = {
    __TSR_key: "rider",
    __TSR_index: 1,
    ...riderNavigationState("/riders/realm", undefined, true, true),
  };
  ui.history("PUSH", "/riders/realm", rider);
  ui.history("BACK", "/world#riders", world);
  assert.deepEqual(readRiderReturn(), ticket);
  ui.history("FORWARD", "/riders/realm", rider);
  ui.history("BACK", "/world#riders", world);
  assert.deepEqual(readRiderReturn(), ticket, "Forward then Back restores the control again");

  // Bell's cast entry and the EP 02 pickup also link to Realm. Neither
  // came from the button, even if both URL paths name the same rider.
  for (const href of ["/riders/realm?from=cast-roster", "/riders/realm"]) {
    ui.history("PUSH", href, { __TSR_key: "alternative", __TSR_index: 1 });
    ui.history("BACK", "/world#riders", world);
    assert.deepEqual(readRiderReturn(), selection, href);
  }

  // The reader scrolls up without changing #riders, then opens a manager.
  ui.history("PUSH", "/managers/rex-loi", { __TSR_key: "manager", __TSR_index: 1 });
  ui.history("BACK", "/world#riders", world);
  assert.deepEqual(readRiderReturn(), selection);
  assert.deepEqual(history.state, {
    ...world,
    worldRiderReturn: { ...world.worldRiderReturn, value: selection },
  });
});

test("a dossier scrolled before hydration skips the reset and its listeners", (t) => {
  const provider = mount("/search", { initialScrollY: 0 });
  const fresh = mount("/characters/dante", { initialScrollY: 0 });
  const ui = mount("/characters/dante", { initialScrollY: 476 });
  t.after(provider.cleanup);
  t.after(fresh.cleanup);
  t.after(ui.cleanup);
  // Confirm the same route at the top really arms a reset, and compare
  // with a non-dossier route so both have the same persistent press handlers.
  assert.equal(fresh.root.dataset.routeScrollSettling, "true");
  assert.equal(ui.window.scrollY, 476);
  assert.equal(ui.root.dataset.routeScrollSettling, undefined);
  assert.equal(ui.pendingTimers(), provider.pendingTimers());
  assert.equal(getEventListeners(ui.window.visualViewport, "resize").length, 0);
  for (const [target, events] of [
    ["window", ["pagehide", "pageshow", "resize"]],
    ["document", ["pointerdown", "pointermove", "touchmove", "wheel", "keydown"]],
  ]) {
    for (const event of events) {
      assert.equal(
        getEventListeners(ui[target], event).length,
        getEventListeners(provider[target], event).length,
        event,
      );
    }
  }
});

test("a cross-document Back with a saved position releases the cold hash hold without jumping", () => {
  const saved = { scrollX: 0, scrollY: 1807 };
  for (const [navigationType, savedWindow, expectAlignment] of [
    ["back_forward", saved, false],
    ["back_forward", { ...saved, scrollY: 0 }, false],
    ["back_forward", undefined, true],
    ["reload", saved, true],
    ["navigate", saved, true],
  ]) {
    for (const path of [
      "/world#story",
      "/world#riders-return",
      "/library#inquiry",
      "/library#library-browser",
      "/dream-chapter#cases",
      "/dream-chapter#dream-chapter-index",
      "/dream-chapter#dream-case-2",
      "/dream-chapter#dream-case-2-paragraph-3",
    ]) {
      const ui = mount(path, { navigationType, savedWindow });
      assert.equal(ui.alignments.length, Number(expectAlignment), path);
      assert.equal(ui.root.dataset.routeScrollSettling === "true", expectAlignment, path);
      ui.cleanup();
    }
  }
});

test("Back stops a pending in-page alignment before it can pull restored history back", async () => {
  const ui = mount();
  const pending = ui.go({ to: "/world", hash: "riders" });
  for (let index = 0; index < 8; index++) await Promise.resolve();
  assert.equal(ui.alignments.length, 1);
  ui.history("BACK");
  for (let index = 0; index < 4; index++) {
    await ui.flushFrames();
    await ui.flushTimers();
  }
  await settleGo(ui, pending);
  assert.equal(ui.alignments.length, 1);
  ui.cleanup();
});

for (const shiftKey of [false, true]) {
  test(`${shiftKey ? "Shift+Tab" : "Tab"} intent stops delayed hash alignment before focus is pulled off-screen`, async () => {
    const ui = mount();
    const pending = ui.go({ to: "/world", hash: "riders" });
    for (let index = 0; index < 8; index++) await Promise.resolve();
    assert.equal(ui.alignments.length, 1);
    ui.key("Tab", shiftKey);
    for (let index = 0; index < 4; index++) {
      await ui.flushFrames();
      await ui.flushTimers();
    }
    await settleGo(ui, pending);
    assert.equal(
      ui.alignments.length,
      1,
      "later frames/timers must preserve the user's new focus position",
    );
    ui.cleanup();
  });
}

for (const action of ["BACK", "pagehide", "unmount"]) {
  test(`rx17: ${action} releases the go-owned background warmup pause immediately`, async () => {
    let releasePreparation;
    const ui = mount("/world", {
      prepareCalls: () => ({
        promise: new Promise((resolve) => {
          releasePreparation = resolve;
        }),
        cancel: () => releasePreparation(null),
      }),
    });
    const pending = ui.go({ to: "/rexonance-saga" });
    assert.equal(ui.suitWarmHolds(), 1, "go pauses background work synchronously");
    if (action === "BACK") ui.history("BACK");
    else if (action === "pagehide") ui.pagehide();
    else ui.cleanup();
    assert.equal(ui.suitWarmHolds(), 0, "cancellation releases even before preparation settles");
    await settleGo(ui, pending);
    assert.equal(ui.suitWarmHolds(), 0, "finally cannot release another transition's ownership");
    if (action !== "unmount") ui.cleanup();
  });
}

test("rx17: a successful direct go resumes background warming once it has navigated", async () => {
  const ui = mount();
  ui.reduceMotion();
  const pending = ui.go({ to: "/plain-destination" });
  assert.equal(ui.suitWarmHolds(), 1);
  ui.releaseWarmup();
  await settleGo(ui, pending);
  assert.equal(ui.navigations.length, 1);
  assert.equal(ui.suitWarmHolds(), 0);
  ui.cleanup();
  assert.equal(ui.suitWarmHolds(), 0);
});

for (const action of ["BACK", "hidden", "pagehide", "unmount"]) {
  test(`rx17: ${action} between menu-close frames releases busy and holds before the call mounts`, async () => {
    const ui = mount();
    const pending = ui.go({ to: "/rexonance-saga" });
    await ui.flushFrames();
    assert.equal(
      ui.gates.filter((gate) => gate.active).length,
      0,
      "the closing menu paints before the cover mounts",
    );
    assert.equal(ui.suitWarmHolds(), 1);
    if (action === "BACK") ui.history(action);
    else if (action === "hidden") ui.visibility(true);
    else if (action === "pagehide") ui.pagehide();
    else ui.cleanup();
    assert.equal(ui.suitWarmHolds(), 0);
    assert.equal(ui.root.dataset.routeScrollSettling, undefined);
    await settleGo(ui, pending);
    assert.equal(ui.gates.filter((gate) => gate.active).length, 0);
    assert.equal(ui.navigations.length, 0);
    if (action !== "unmount") {
      ui.visibility(false);
      ui.releaseWarmup();
      await settleGo(ui, ui.go({ to: "/riders/leddic" }));
      assert.equal(
        ui.navigations.at(-1).to,
        "/riders/leddic",
        "the cancelled prepaint operation must release the navigation guard",
      );
      assert.equal(ui.suitWarmHolds(), 0);
      ui.cleanup();
    }
  });
}

test("rx17: the decoded-layer plan wait is high priority and cannot hold navigation past its budget", async () => {
  const priorities = [];
  const ui = mount("/world", {
    suitReady: true,
    preparePlan: (priority) => {
      priorities.push(priority);
      return new Promise(() => {});
    },
  });
  const pending = ui.go({ to: "/rexonance-saga" });
  await flushUntil(ui, () => priorities.length === 1, "decoded layers must prepare their plan");
  assert.deepEqual(priorities, ["high"]);
  assert.equal(ui.gates.filter((gate) => gate.active).length, 0);
  assert.ok(ui.pendingTimers() > 0, "the plan wait has a finite caller-owned deadline");
  assert.ok(
    ui.pendingTimerDelays().includes(1800),
    "decoded images still need the full sliced-plan budget",
  );
  assert.equal(
    ui.pendingTimerDelays().includes(120),
    false,
    "bitmap readiness must not shorten unfinished plan work",
  );
  await ui.flushTimers();
  ui.releaseWarmup();
  await reachRexonanceHold(ui);
  assert.equal(ui.gates.at(-1).rexonanceSuit, "build");
  await settleGo(ui, pending);
  assert.equal(ui.navigations.at(-1).to, "/rexonance-saga");
  assert.equal(ui.suitWarmHolds(), 0);
  ui.cleanup();
});

test("rx17: Back during bounded plan preparation cannot revive a call over the next route", async () => {
  let releasePlan;
  const ui = mount("/world", {
    suitReady: true,
    preparePlan: () =>
      new Promise((resolve) => {
        releasePlan = resolve;
      }),
  });
  const stale = ui.go({ to: "/rexonance-saga" });
  await flushUntil(ui, () => Boolean(releasePlan), "the plan wait must begin before cancellation");
  ui.history("BACK");
  assert.equal(ui.suitWarmHolds(), 0);
  assert.equal(ui.root.dataset.loading, undefined);
  const latest = ui.go({ to: "/riders/leddic" });
  ui.releaseWarmup();
  releasePlan(true);
  await ui.flushFrames();
  assert.equal(ui.gates.at(-1).variant, "leddic");
  assert.equal(ui.root.dataset.loading, "true");
  await settleGo(ui, Promise.all([stale, latest]));
  assert.equal(ui.navigations.filter(({ to }) => to === "/rexonance-saga").length, 0);
  assert.equal(ui.navigations.at(-1).to, "/riders/leddic");
  assert.equal(ui.suitWarmHolds(), 0);
  ui.cleanup();
});

test("rx17: a rejected pre-gate plan preparation leaves the call's fallback and cleanup usable", async () => {
  const ui = mount("/world", {
    suitReady: true,
    preparePlan: () => Promise.reject(new Error("plan unavailable")),
  });
  const pending = ui.go({ to: "/rexonance-saga" });
  ui.releaseWarmup();
  await reachRexonanceHold(ui);
  await settleGo(ui, pending);
  assert.equal(ui.navigations.at(-1).to, "/rexonance-saga");
  assert.equal(ui.gates.at(-1).active, false);
  assert.equal(ui.suitWarmHolds(), 0);
  ui.cleanup();
});

for (const action of ["BACK", "hidden", "pagehide", "unmount"]) {
  test(`rx17: ${action} cancels cold decoder preparation before the cinematic clock starts`, async () => {
    let releaseDecode,
      plans = 0;
    const ui = mount("/world", {
      warmSuit: () =>
        new Promise((resolve) => {
          releaseDecode = resolve;
        }),
      preparePlan: () => {
        plans++;
        return Promise.resolve(true);
      },
    });
    const stale = ui.go({ to: "/rexonance-saga" });
    await flushUntil(
      ui,
      () => ui.pendingTimers() > 0,
      "cold decoding must have a bounded, caller-owned preparation timer",
    );
    assert.ok(ui.signals.includes("running"), "the source page shows preparation feedback");
    assert.equal(ui.gates.filter((gate) => gate.active).length, 0);
    assert.equal(ui.root.dataset.loading, undefined, "the cover and call clock have not started");
    assert.equal(plans, 0, "plan preparation waits for real decoded sources");
    if (action === "BACK") ui.history(action);
    else if (action === "hidden") ui.visibility(true);
    else if (action === "pagehide") ui.pagehide();
    else ui.cleanup();
    assert.equal(ui.pendingTimers(), 0, "cancellation clears the decoder deadline immediately");
    assert.equal(ui.suitWarmHolds(), 0);
    assert.equal(ui.root.dataset.routeScrollSettling, undefined);
    await settleGo(ui, stale);
    ui.setSuitReady(true);
    releaseDecode(true);
    await ui.flushFrames();
    assert.equal(plans, 0, "a late decoder must never prepare or revive the cancelled call");
    assert.equal(ui.gates.filter((gate) => gate.active).length, 0);
    assert.equal(ui.navigations.length, 0);
    if (action !== "unmount") {
      ui.visibility(false);
      ui.releaseWarmup();
      await settleGo(ui, ui.go({ to: "/riders/leddic" }));
      assert.equal(ui.navigations.at(-1).to, "/riders/leddic");
      assert.equal(ui.suitWarmHolds(), 0);
      ui.cleanup();
    }
  });
}

test("rx17: cold decoding and high-priority plan finish before the full-timing call mounts", async () => {
  let releaseDecode, releasePlan;
  const priorities = [];
  const ui = mount("/world", {
    warmSuit: () =>
      new Promise((resolve) => {
        releaseDecode = resolve;
      }),
    preparePlan: (priority) => {
      priorities.push(priority);
      return new Promise((resolve) => {
        releasePlan = resolve;
      });
    },
  });
  const pending = ui.go({ to: "/rexonance-saga" });
  await flushUntil(ui, () => ui.pendingTimers() > 0, "cold preparation must begin");
  ui.setSuitReady(true);
  releaseDecode(true);
  await flushUntil(
    ui,
    () => Boolean(releasePlan),
    "decoded layers must prepare the real engine plan",
  );
  assert.deepEqual(priorities, ["high"]);
  assert.equal(ui.gates.filter((gate) => gate.active).length, 0);
  releasePlan(true);
  ui.releaseWarmup();
  await reachRexonanceHold(ui);
  assert.equal(ui.gates.at(-1).rexonanceSuit, "build");
  assert.equal(
    REXONANCE_ENTRY_TIMINGS.cover,
    // Owner (2026-10-22): the fire's hold is 360 ms (cover 2730 + 360);
    // owner (2026-11-23): the blackout comes first; with the canon of that
    // day it holds Ultra DEUS！ then REXONANCE！ (1140 ms).
    1140 + 3090,
    "preparation cannot shorten or extend the call beats",
  );
  await settleGo(ui, pending);
  assert.equal(ui.navigations.at(-1).to, "/rexonance-saga");
  assert.equal(ui.suitWarmHolds(), 0);
  ui.cleanup();
});

test("owner 2026-11-23: the call opens on a REXONANCE！ blackout that the gate lifts before the suit-up", async () => {
  const ui = mount("/world", {
    warmSuit: () => Promise.resolve(true),
    preparePlan: () => Promise.resolve(true),
  });
  const pending = ui.go({ to: "/rexonance-saga" });
  await flushUntil(ui, () => ui.pendingTimers() > 0, "preparation must begin");
  ui.setSuitReady(true);
  ui.releaseWarmup();
  await reachRexonanceHold(ui);
  assert.equal(ui.gates.at(-1).rexonanceBlackout, true, "the call opens on the blackout");
  assert.ok(ui.pendingTimerDelays().includes(REXONANCE_ENTRY_BLACKOUT_MS));
  await settleGo(ui, pending);
  const calls = ui.gates.filter((gate) => gate.active && gate.rexonanceCall);
  const lifted = calls.findIndex(
    (gate) => gate.phase === "covering" && gate.rexonanceBlackout === false,
  );
  const revealing = calls.findIndex((gate) => gate.phase === "revealing");
  assert.ok(lifted > 0, "the blackout lifts while the call still covers");
  assert.ok(revealing > lifted);
  assert.equal(calls[revealing].rexonanceBlackout, false, "the reveal keeps the suit-up");
  assert.equal(ui.navigations.at(-1).to, "/rexonance-saga");
  ui.cleanup();
});

for (const mode of ["economy", "reduced"]) {
  test(`owner 2026-11-23: ${mode} shows the line briefly, then the still, inside its short cover`, async () => {
    const ui = mount("/world");
    if (mode === "economy") ui.economy();
    else ui.reduceMotion();
    const pending = ui.go({ to: "/rexonance-saga" });
    ui.releaseWarmup();
    await reachRexonanceHold(ui);
    assert.equal(ui.gates.at(-1).rexonanceBlackout, true);
    const delays = ui.pendingTimerDelays();
    assert.ok(delays.includes(REXONANCE_ENTRY_STILL.line), String(delays));
    assert.ok(
      delays.every((delay) => delay <= REXONANCE_ENTRY_STILL.cover),
      String(delays),
    );
    await settleGo(ui, pending);
    assert.ok(
      ui.gates.some(
        (gate) =>
          gate.phase === "covering" && gate.rexonanceCall && gate.rexonanceBlackout === false,
      ),
      "the still follows the line under the cover",
    );
    assert.equal(ui.navigations.at(-1).to, "/rexonance-saga");
    ui.cleanup();
  });
}

test("rx17: stalled cold decoding reaches whole fallback after its preparation deadline", async () => {
  let plans = 0;
  const ui = mount("/world", {
    warmSuit: () => new Promise(() => {}),
    preparePlan: () => {
      plans++;
      return Promise.resolve(true);
    },
  });
  const pending = ui.go({ to: "/rexonance-saga" });
  await flushUntil(
    ui,
    () => ui.pendingTimerDelays().includes(1800),
    "cold preparation must have a deadline after the opening paint",
  );
  assert.equal(ui.gates.filter((gate) => gate.active).length, 0);
  await ui.flushTimers();
  ui.releaseWarmup();
  await reachRexonanceHold(ui);
  assert.equal(ui.gates.at(-1).rexonanceSuit, "whole");
  assert.equal(plans, 0);
  await settleGo(ui, pending);
  assert.equal(ui.navigations.at(-1).to, "/rexonance-saga");
  assert.equal(ui.suitWarmHolds(), 0);
  ui.cleanup();
});

test("rx17: a plan chunk resolving after Back cannot start preparation over a newer route", async () => {
  let releaseModule,
    plans = 0;
  const ui = mount("/world", {
    suitReady: true,
    loadPlan: () =>
      new Promise((resolve) => {
        releaseModule = resolve;
      }),
  });
  const stale = ui.go({ to: "/rexonance-saga" });
  await flushUntil(ui, () => Boolean(releaseModule), "the high-intent plan import must start");
  assert.equal(ui.gates.filter((gate) => gate.active).length, 0);
  ui.history("BACK");
  assert.equal(ui.pendingTimers(), 0);
  assert.equal(ui.suitWarmHolds(), 0);
  await settleGo(ui, stale);
  const latest = ui.go({ to: "/riders/leddic" });
  releaseModule({
    prepareRexonanceSuit: () => {
      plans++;
      return Promise.resolve(true);
    },
  });
  ui.releaseWarmup();
  await settleGo(ui, latest);
  assert.equal(plans, 0, "an unabortable late import still checks transition ownership");
  assert.equal(ui.navigations.at(-1).to, "/riders/leddic");
  assert.equal(ui.navigations.filter(({ to }) => to === "/rexonance-saga").length, 0);
  assert.equal(ui.suitWarmHolds(), 0);
  ui.cleanup();
});

for (const mode of ["economy", "reduced"]) {
  test(`rx17: ${mode} entries never wait for cold decoder or plan preparation`, async () => {
    let warms = 0,
      plans = 0;
    const ui = mount("/world", {
      warmSuit: () => {
        warms++;
        return new Promise(() => {});
      },
      preparePlan: () => {
        plans++;
        return new Promise(() => {});
      },
    });
    if (mode === "economy") ui.economy();
    else ui.reduceMotion();
    const pending = ui.go({ to: "/rexonance-saga" });
    ui.releaseWarmup();
    await settleGo(ui, pending);
    assert.equal(warms, 0, "a still entry must not create a decoder wait");
    assert.equal(plans, 0);
    assert.equal(ui.navigations.at(-1).to, "/rexonance-saga");
    assert.equal(ui.suitWarmHolds(), 0);
    ui.cleanup();
  });
}

test("the fixture rejects a stalled operation within its flush budget instead of awaiting forever", async () => {
  let frames = 0;
  const ui = {
    flushFrames: async () => {
      frames += 1;
    },
    flushTimers: async () => {},
  };
  await assert.rejects(
    settleGo(ui, new Promise(() => {})),
    /must settle without a stuck frame or hold/,
  );
  assert.equal(frames, 24);
});

for (const to of ["/gallery", "/managers/zeus", "/form-archive", "/characters/dante"]) {
  test(`skip during ${to} warmup removes decoration but never resolves the route`, async () => {
    const ui = mount();
    const pending = ui.go({ to });
    await ui.flushFrames();
    ui.skipDecoration();
    assert.equal(
      ui.root.dataset.loading,
      undefined,
      "skip immediately releases the decorative lock",
    );
    for (let i = 0; i < 6; i++) await ui.flushFrames();
    assert.equal(ui.navigations.length, 0, "skip is not destination readiness");
    ui.releaseWarmup();
    await settleGo(ui, pending);
    assert.deepEqual(
      ui.navigations.map(({ to }) => to),
      [to],
    );
    assert.equal(ui.root.dataset.loading, undefined);
    ui.cleanup();
  });
}

test("the final selected destination supersedes a pending cover without duplicate history", async () => {
  const ui = mount();
  const stale = ui.go({ to: "/gallery" });
  await ui.flushFrames();
  const latest = ui.go({ to: "/managers/zeus" });
  ui.releaseWarmup();
  await settleGo(ui, stale);
  await settleGo(ui, latest);
  assert.deepEqual(
    ui.navigations.map(({ to }) => to),
    ["/managers/zeus"],
  );
  assert.equal(ui.root.dataset.loading, undefined);
  ui.cleanup();
});

for (const phase of ["hold", "reveal"]) {
  test(`skip during gallery ${phase} settles once without waiting for decorative timers`, async () => {
    const ui = mount();
    const pending = ui.go({ to: "/gallery" });
    ui.releaseWarmup();
    if (phase === "hold") {
      await flushUntil(ui, () => ui.pendingTimerDelays().includes(720), "cover hold starts");
    } else {
      await flushUntil(ui, () => ui.gates.at(-1)?.phase === "revealing", "reveal starts", {
        timers: true,
      });
    }
    ui.skipDecoration();
    let done = false;
    pending.then(() => {
      done = true;
    });
    await flushUntil(
      ui,
      () => done,
      "skip settles using frames, without advancing decorative timers",
    );
    assert.deepEqual(
      ui.navigations.map(({ to }) => to),
      ["/gallery"],
    );
    assert.equal(ui.root.dataset.loading, undefined);
    ui.cleanup();
  });
}

test("repeated selection of the same pending destination keeps one route request and history entry", async () => {
  const ui = mount();
  const pending = ui.go({ to: "/gallery" });
  await ui.go({ to: "/gallery" });
  await flushUntil(ui, () => ui.routePreloads.length === 1, "one shared route preload starts");
  assert.equal(ui.routePreloads.length, 1);
  ui.releaseWarmup();
  await settleGo(ui, pending);
  assert.deepEqual(
    ui.navigations.map(({ to }) => to),
    ["/gallery"],
  );
  ui.cleanup();
});

test("a stalled commit releases its cover and exposes retry", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const ui = mount("/world", {
    navigate: () => new Promise(() => {}),
  });
  ui.releaseWarmup();
  const pending = ui.go({ to: "/gallery", hash: "artworks" });
  await flushUntil(ui, () => ui.navigations.length === 1, "the router must start the commit", {
    timers: true,
  });
  assert.equal(ui.root.dataset.loading, "true");
  t.mock.timers.tick(ROUTE_WARMUP_DEADLINE_MS);
  await settleGo(ui, pending);
  assert.equal(ui.root.dataset.loading, undefined);
  assert.equal(ui.gates.at(-1).active, false);
  assert.equal(ui.fallbacks.at(-1).href, "/gallery#artworks");
  ui.cleanup();
});

test("another direct destination supersedes a pending same-link duplicate", async () => {
  let finish;
  const ui = mount("/world", {
    navigate: ({ to }) => to === "/search" ? new Promise((resolve) => { finish = resolve; }) : undefined,
  });
  const previous = ui.go({ to: "/search" });
  ui.releaseWarmup();
  await flushUntil(ui, () => ui.navigations.length === 1, "the first direct route has started");
  await ui.go({ to: "/search" });
  const latest = ui.go({ to: "/library" });
  await settleGo(ui, Promise.all([previous, latest]));
  finish();
  assert.deepEqual(ui.navigations.map(({ to }) => to), ["/search", "/library"]);
  ui.cleanup();
});

test("the film can navigate while the optional curtain art stays pending", async () => {
  let assetAttempts = 0;
  const ui = mount("/world", {
    warmAssets: () => {
      assetAttempts++;
      return new Promise(() => {});
    },
  });
  const pending = ui.go({ to: "/saga-cinema", assets: ["/cinema.webp"] });
  await flushUntil(ui, () => assetAttempts === 1, "the film art must start warming");
  assert.equal(ui.navigations.length, 0);
  ui.skipDecoration();
  ui.releaseWarmup();
  await flushUntil(ui, () => ui.navigations.length === 1, "film must commit without waiting for art");
  await settleGo(ui, pending);
  assert.equal(ui.root.dataset.loading, undefined);
  ui.cleanup();
});

test("a Saga link mounted after hydration warms fire only on approach", () => {
  const seen = new Set();
  let notify;
  class Observer {
    constructor(callback) { notify = callback; }
    observe(link) { seen.add(link); }
    disconnect() { seen.clear(); }
  }
  const ui = mount("/world", { intersectionObserver: Observer });
  const images = [];
  ui.window.navigator = { connection: {} };
  ui.window.Image = class {
    constructor() { images.push(this); }
    decode() { return Promise.resolve(); }
  };
  const tab = {};
  ui.doc.querySelectorAll = (selector) => selector.includes("#rider-tab-saga") ? [tab] : [];
  ui.window.dispatchEvent(new Event("scroll"));
  assert.ok(seen.has(tab));
  notify([{ isIntersecting: false }]);
  assert.equal(images.length, 0);
  notify([{ isIntersecting: true }]);
  assert.equal(seen.size, 0);
  assert.deepEqual(images.map((image) => [image.src, image.fetchPriority]),
    [["/saga-dive-fire-20261124.webp", "low"]]);
  ui.cleanup();
  assert.equal(getEventListeners(ui.window, "scroll").length, 0);
});
