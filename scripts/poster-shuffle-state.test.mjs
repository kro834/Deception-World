import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { drawPoster } from "../src/lib/poster-shuffle.ts";

const home = readFileSync(
  new URL("../src/components/world/world-home.tsx", import.meta.url),
  "utf8",
);
const source = home.slice(
  home.indexOf("  const requestPoster = async"),
  home.indexOf("  const goEpisode ="),
);
const cancel = home.slice(
  home.indexOf("  const cancelPosterShuffle ="),
  home.indexOf("  useEffect(() => mountFilmMotion"),
);
const policy = home.slice(
  home.indexOf("const POSTER_SHUFFLE_PREVIEW_START_MS ="),
  home.indexOf("const POSTERS ="),
);
const posterCatalog = home.slice(home.indexOf("const POSTERS ="), home.indexOf("const RIDERS ="));
const compiled = ts.transpileModule(
  `${policy}\n${cancel}\n${source}\nglobalThis.shuffle = shufflePoster; globalThis.reset = requestPoster;`,
  {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  },
).outputText;

test("returning to a broken World poster cannot clear its retry control as a cache hit", async () => {
  const restore = home.slice(
    home.indexOf("if (ticket.poster != null"),
    home.indexOf("if (ticket.locked != null"),
  );
  const { outputText } = ts.transpileModule(restore, {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  });
  for (const [complete, width, src, retry] of [
    [true, 0, "/first.webp", true],
    [true, 900, "/first.webp", false],
    [false, 0, "/first.webp", false],
    [true, 0, null, false],
  ]) {
    const calls = [];
    const failures = [];
    const posterRestoring = { current: false };
    const image = { complete, naturalWidth: width, getAttribute: () => src };
    runInNewContext(outputText, {
      POSTERS: [{}],
      ticket: { poster: 0 },
      shellRef: { current: { querySelector: () => image } },
      cancelPosterShuffle() {},
      shuffleRunId: { current: 1 },
      posterRestoring,
      goPoster(index, options) {
        calls.push([index, !!options?.retry]);
        // show() immediately resolves true for the same index without retry.
        return Promise.resolve(!options?.retry);
      },
      setPosterFailure: (index) => failures.push(index),
    });
    await Promise.resolve();
    assert.deepEqual(calls, [[0, retry]]);
    assert.deepEqual(failures, [retry ? 0 : null]);
    assert.equal(posterRestoring.current, false);
  }
});

const settle = () => new Promise((resolve) => setImmediate(resolve));

function harness({
  reducedMotion = true,
  mediaReduced = false,
  economy = false,
  connection,
  random = 0,
  deferPresentation = false,
  catalog = [{ src: "first" }, { src: "second" }, { src: "third" }],
} = {}) {
  const timers = new Map();
  const images = [];
  const posters = [];
  const promotions = [];
  const presentations = [];
  const busy = [];
  const failures = [];
  const shuffleActive = { current: false };
  const shuffleRunId = { current: 0 };
  let now = 0;
  let timerId = 0;
  let pendingPresentation;
  const advance = async (duration) => {
    const deadline = now + duration;
    while (true) {
      const next = [...timers.values()].sort((a, b) => a.at - b.at)[0];
      if (!next || next.at > deadline) break;
      timers.delete(next.id);
      now = next.at;
      next.callback();
      await settle();
    }
    now = deadline;
    await settle();
  };
  const context = {
    drawPoster,
    shuffleSeen: { current: new Set() },
    ambientPaused: false,
    heroInViewRef: { current: true },
    useCallback: (callback) => callback,
    motionReduced: reducedMotion,
    poster: 0,
    brokenPosterKey: null,
    posterFrames: { current: { key: 0 } },
    posterRestoring: { current: false },
    POSTERS: catalog,
    shuffleActive,
    shuffleRunId,
    shuffleTimers: { current: [] },
    setShuffling: (value) => busy.push(value),
    setLocked: () => {},
    setPosterResetting: () => {},
    setPosterInteraction: () => {},
    cancelPosterFrame: () => pendingPresentation?.(false),
    setPosterFailure: (value) => failures.push(value),
    goPoster: async (value, { canShow, transition } = {}) => {
      context.cancelPosterFrame();
      const ready = deferPresentation
        ? await new Promise((resolve) => {
            const publish = (ready) => {
              if (pendingPresentation !== publish) return;
              pendingPresentation = undefined;
              resolve(ready);
            };
            pendingPresentation = publish;
            presentations.push(publish);
          })
        : true;
      if (!ready || canShow?.() === false) return false;
      if (value !== context.poster) {
        posters.push(value);
        promotions.push({ value, at: now, transition });
      }
      context.poster = value;
      return true;
    },
    loadPoster: (index, priority = "high") => {
      const image = { index, priority, load: () => {} };
      images.push(image);
      return new Promise((resolve) => {
        image.resolve = () => resolve(true);
        image.timeout = () => resolve(false);
      });
    },
    document: {
      hidden: false,
      activeElement: null,
      documentElement: { dataset: economy ? { worldEffects: "economy" } : {} },
      querySelector: () => null,
    },
    navigator: { connection },
    performance: { now: () => now },
    posterShuffleButton: { current: null },
    window: {
      matchMedia: () => ({ matches: mediaReduced }),
      crypto: { getRandomValues: (values) => values.fill(random) },
      clearTimeout: (id) => timers.delete(id),
      setTimeout: (callback, delay) => {
        const id = ++timerId;
        timers.set(id, { id, at: now + delay, callback });
        return id;
      },
    },
  };
  runInNewContext(compiled, context);
  return { ...context, advance, timers, images, posters, promotions, presentations, busy, failures };
}

test("reduced-motion shuffle stays busy during decode and completes without preview animation", async () => {
  const state = harness();
  state.shuffle();
  assert.deepEqual(state.busy, [true]);
  assert.equal(state.shuffleActive.current, true);
  state.shuffle();
  assert.equal(state.images.length, 1, "repeat activation must not start a second shuffle");
  state.images[0].resolve();
  await settle();
  assert.deepEqual(state.busy, [true, false]);
  assert.equal(state.shuffleActive.current, false);
  assert.equal(state.posters.length, 1);
  assert.equal(
    state.timers.size,
    0,
    "the shared loader owns the deadline; there are no preview steps",
  );
});

test("the spinner waits for the actual frame even after detached preload succeeds", async () => {
  const state = harness({ deferPresentation: true });
  state.shuffle();
  state.images[0].resolve();
  await settle();
  assert.equal(state.presentations.length, 1);
  assert.deepEqual(state.busy, [true]);
  assert.deepEqual(state.posters, []);

  state.presentations[0](true);
  await settle();
  assert.deepEqual(state.posters, [state.images[0].index]);
  assert.deepEqual(state.busy, [true, false]);
});

test("a timed-out reduced-motion shuffle clears busy state and cannot replace the poster later", async () => {
  const state = harness();
  state.shuffle();
  state.images[0].timeout();
  await settle();
  assert.deepEqual(state.busy, [true, false]);
  assert.equal(state.shuffleActive.current, false);
  assert.deepEqual(state.posters, []);
  assert.equal(state.failures.at(-1), state.images[0].index, "failure keeps the retry destination");
  state.images[0].resolve();
  await settle();
  assert.deepEqual(state.posters, []);
  assert.deepEqual(state.busy, [true, false]);
});

test("cancelled reduced-motion decode cannot overwrite a newer interaction", async () => {
  const state = harness();
  state.shuffle();
  state.shuffleRunId.current += 1;
  state.shuffleActive.current = false;
  state.setShuffling(false);
  state.images[0].resolve();
  await settle();
  assert.deepEqual(state.posters, []);
  assert.deepEqual(state.busy, [true, false]);
});

test("normal-motion previews skip undecoded posters and use a decoded print on a later beat", async () => {
  const state = harness({ reducedMotion: false, random: 1 });
  state.shuffle();

  assert.equal(state.images.length, 2, "only the final and one next poster are requested");
  await state.advance(170);
  assert.deepEqual(state.posters, [], "an undecoded preview must not replace the current poster");

  state.images[1].load();
  await state.advance(50);
  assert.deepEqual(state.posters, [], "loaded pixels are skipped while decode remains pending");

  state.images[1].resolve();
  await settle();
  assert.deepEqual(state.posters, [1], "a decoded preview can be shown on a later beat");
  assert.equal(state.promotions[0].transition, "shuffle-preview");

  state.images[0].resolve();
  await state.advance(1500);
  assert.deepEqual(state.posters, [1, 2], "the shuffle never cycles back to a prior print");
  assert.equal(state.promotions[1].transition, "shuffle-final");
  assert.ok(state.promotions[1].at - state.promotions[0].at >= 350);
  assert.deepEqual(state.busy, [true, false]);
});

test("a detached preview ready past the cutoff is skipped while the cold result remains pending", async () => {
  const state = harness({ reducedMotion: false, random: 1 });
  state.shuffle();
  await state.advance(500);
  state.images[1].resolve();
  await state.advance(1800);
  assert.deepEqual(state.promotions, []);
  assert.deepEqual(state.busy, [true]);

  state.images[0].resolve();
  await settle();
  assert.deepEqual(state.posters, [2]);
  assert.deepEqual(state.busy, [true]);
  await state.advance(500);
  assert.deepEqual(state.busy, [true, false]);
});

test("a slow mounted preview cannot replace or delay the chosen print", async () => {
  const state = harness({ reducedMotion: false, random: 1, deferPresentation: true });
  state.shuffle();
  state.images.forEach((image) => image.resolve());
  await state.advance(180);
  assert.equal(state.presentations.length, 1, "the optional preview is staged");
  await state.advance(700);
  assert.equal(state.presentations.length, 2, "the final frame is staged on time");
  state.presentations[0](true);
  await settle();
  assert.deepEqual(state.posters, [], "a late preview never becomes visible");

  state.presentations[1](true);
  await settle();
  assert.deepEqual(state.posters, [2]);
  assert.equal(state.promotions[0].transition, "shuffle-final");
  await state.advance(500);
  assert.deepEqual(state.busy, [true, false]);
});

test("shuffle reuses the final preload if the next preview has the same source", async () => {
  const state = harness({ reducedMotion: false });
  state.shuffle();
  assert.equal(state.images.length, 1);
  assert.equal(state.images[0].priority, "high");
  state.images[0].resolve();
  await state.advance(1400);
  assert.deepEqual(state.posters, [1]);
  assert.equal(state.promotions[0].transition, "shuffle-final");
});

for (const [label, options] of [
  ["CSS economy", { economy: true }],
  ["Save-Data", { connection: { saveData: true } }],
  ["2G", { connection: { effectiveType: "2g" } }],
  ["slow-2g", { connection: { effectiveType: "slow-2g" } }],
  ["reduced motion before state sync", { mediaReduced: true }],
]) {
  test(`${label} loads only the drawn poster and shows it without an animation delay`, async () => {
    const state = harness({ reducedMotion: false, random: 1, ...options });
    state.shuffle();
    assert.deepEqual(state.images.map(({ index, priority }) => [index, priority]), [[2, "high"]]);
    assert.equal(state.timers.size, 0);
    state.images[0].resolve();
    await settle();
    assert.deepEqual(state.promotions, [{ value: 2, at: 0, transition: "instant" }]);
    assert.deepEqual(state.busy, [true, false]);
  });
}

test("seeds 0 and 14 still draw original World posters 03 and 19", async () => {
  const catalog = runInNewContext(`${posterCatalog}\nPOSTERS;`);
  assert.equal(catalog.length, 32);
  for (const [random, source] of [[0, "/poster-card-03.jpeg"], [14, "/poster-card-19.jpeg"]]) {
    const state = harness({ random, catalog });
    state.shuffle();
    assert.equal(catalog[state.images[0].index].src, source);
  }
});

test("late normal-motion preview decode from a cancelled shuffle cannot affect its successor", async () => {
  const state = harness({ reducedMotion: false, random: 1 });
  state.shuffle();
  const cancelledImages = [...state.images];
  await state.advance(180);
  state.shuffleActive.current = false;
  state.shuffleRunId.current += 1;
  state.shuffle();

  cancelledImages.forEach((image) => image.resolve());
  await state.advance(500);
  assert.deepEqual(
    state.posters,
    [],
    "a stale timer/decode must not replace the successor shuffle's poster",
  );
});

test("a cancelled final settle cannot clear the busy state of a newer shuffle", async () => {
  const state = harness({ reducedMotion: false });
  state.shuffle();
  state.images[0].resolve();
  await state.advance(850);
  assert.deepEqual(state.posters, [1]);
  assert.deepEqual(state.busy, [true]);
  const [oldSettle] = [...state.timers.values()];
  assert.ok(oldSettle, "a successful landing has a pending settle");
  state.shuffleActive.current = false;
  state.shuffleRunId.current += 1;
  state.shuffle();
  oldSettle.callback();
  assert.equal(state.shuffleActive.current, true);
  assert.equal(state.busy.at(-1), true);
});

test("reset returns to the first print after a preview and ignores the late final decode", async () => {
  const state = harness({ reducedMotion: false, random: 1 });
  state.shuffle();
  state.images[1].resolve();
  await state.advance(200);
  assert.deepEqual(state.posters, [1]);

  await state.reset(0);
  assert.deepEqual(state.posters, [1, 0]);
  assert.deepEqual(state.busy, [true, false]);
  state.images[0].resolve();
  await state.advance(2000);
  assert.deepEqual(state.posters, [1, 0]);
});

test("a failed landing keeps the last decoded print and the drawn result remains retryable", async () => {
  const state = harness({ reducedMotion: false, random: 1 });
  state.shuffle();
  state.images[1].resolve();
  state.images[0].timeout();
  await state.advance(800);
  assert.deepEqual(state.posters, [1]);
  assert.deepEqual(state.busy, [true, false]);
  assert.equal(state.failures.at(-1), 2);

  await state.reset(2, true);
  assert.deepEqual(state.posters, [1, 2]);
  assert.equal(state.failures.at(-1), null);
});

test("reset and lock are available to cancel image work while shuffle is busy", () => {
  // Reset stays keyboard reachable, including while cancelling a shuffle.
  const reset = home.slice(
    home.indexOf('className="poster-reset'),
    home.indexOf("（RESET）") + 340,
  );
  assert.match(reset, /aria-disabled=\{poster === 0 && !shuffling && !posterResetting\}/);
  assert.match(
    reset,
    /if \(poster !== 0 \|\| shuffling \|\| posterResetting\) void requestPoster\(0\)/,
  );
  assert.match(source, /const requestPoster = async[\s\S]*?cancelPosterShuffle\(\);/);
  assert.match(source, /const requestPoster = async[\s\S]*?await goPoster\(next/);
  const lock = home.slice(
    home.indexOf('"poster-lock dw-control-surface is-locked"'),
    home.indexOf("<output"),
  );
  assert.doesNotMatch(lock, /disabled=\{shuffling\}/);
  assert.match(lock, /cancelPosterShuffle\(\);\s*setLocked/);
});

for (const reducedMotion of [true, false]) {
  test(`offscreen decode is cancelled before the scroll-settled React state (reduced=${reducedMotion})`, async () => {
    const state = harness({ reducedMotion });
    state.shuffle();
    state.heroInViewRef.current = false;
    state.images[0].resolve();
    await settle();
    if (!reducedMotion) await state.advance(800);
    assert.deepEqual(state.posters, []);
    assert.equal(state.shuffleActive.current, false);
    assert.equal(state.busy.at(-1), false);
  });
}

test("a flick requests just its result and lands as soon as the real frame is ready", async () => {
  const state = harness({ reducedMotion: false, random: 1, deferPresentation: true });
  state.shuffle("flick");
  state.shuffle("flick");
  assert.deepEqual(state.images.map((i) => i.index), [2]);
  assert.equal(state.timers.size, 0);
  state.images[0].resolve();
  await settle();
  assert.deepEqual(state.posters, []);
  assert.equal(state.shuffleSeen.current.size, 0);
  state.presentations[0](true);
  await settle();
  assert.deepEqual(state.promotions, [{ value: 2, at: 0, transition: "shuffle-final" }]);
  assert.deepEqual([...state.shuffleSeen.current], [0, 2]);
  await state.advance(500);
  assert.equal(state.shuffleActive.current, false);
});

test("successive shuffle draws cover a round without repeats; failures and cancellations use no slot", async () => {
  for (const size of [15, 32]) {
    const state = harness({ catalog: Array.from({ length: size }, (_, index) => ({ src: String(index) })) });
    state.shuffle();
    state.images.at(-1).timeout();
    await settle();
    assert.equal(state.shuffleSeen.current.size, 0);
    state.shuffle();
    const cancelled = state.images.at(-1);
    await state.reset(0);
    cancelled.resolve();
    await settle();
    assert.equal(state.shuffleSeen.current.size, 0);
    for (let n = 1; n < size; n++) {
      state.shuffle("flick");
      state.images.at(-1).resolve();
      await settle();
    }
    assert.equal(new Set([0, ...state.posters]).size, size);
    const previous = state.posters.at(-1);
    state.shuffle();
    state.images.at(-1).resolve();
    await settle();
    assert.notEqual(state.posters.at(-1), previous);
    assert.equal(state.shuffleSeen.current.size, 2);
  }
});
