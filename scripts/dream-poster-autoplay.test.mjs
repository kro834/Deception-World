import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { createReadyPosterLoader } from "../src/lib/ready-poster-loader.js";

// Execute the component's actual effect, including its guards and cleanup,
// rather than keeping a second implementation of its retry loop in the test.
const source = readFileSync(
  new URL("../src/components/dream-chapter/dream-chapter.tsx", import.meta.url),
  "utf8",
);
const tree = ts.createSourceFile(
  "dream-chapter.tsx",
  source,
  ts.ScriptTarget.Latest,
  true,
  ts.ScriptKind.TSX,
);
let effect;
let commit;
let returnFromRoom;
let visibility;
const screeningCallbacks = new Map();
function visit(node) {
  if (
    ts.isVariableDeclaration(node) &&
    ["handleScreeningActive", "cancelShuffle", "selectPoster"].includes(node.name.getText(tree))
  ) {
    screeningCallbacks.set(node.name.getText(tree), node.initializer.arguments[0].getText(tree));
  }
  if (
    ts.isJsxAttribute(node) &&
    node.name.getText(tree) === "onSelection" &&
    node.parent.parent.tagName.getText(tree) === "DreamScreeningLauncher"
  ) {
    returnFromRoom = node.initializer.expression.getText(tree);
  }
  if (ts.isVariableDeclaration(node) && node.name.getText(tree) === "commitPoster") {
    commit = node.initializer.arguments[0].getText(tree);
  }
  if (ts.isCallExpression(node) && node.expression.getText(tree) === "useEffect") {
    const callback = node.arguments[0]?.getText(tree);
    if (callback?.includes("!posterVisible") && callback.includes("cancelShuffle()"))
      visibility = callback;
    if (
      callback?.includes("const selection = posterSelectionId.current") &&
      callback.includes("commitPoster(next)")
    )
      effect = callback;
  }
  ts.forEachChild(node, visit);
}
visit(tree);
assert.ok(effect, "the actual Dream autoplay effect must be found");
const compiled = ts.transpileModule(`globalThis.startAutoplay = ${effect};`, {
  compilerOptions: { target: ts.ScriptTarget.ES2022 },
}).outputText;
const settle = () => new Promise((resolve) => setImmediate(resolve));

function harness(overrides = {}) {
  const timers = new Map();
  const images = [];
  const commits = [];
  const loads = [];
  let serial = 0;
  const clock = {
    setTimeout(callback, delay) {
      timers.set(++serial, { callback, delay });
      return serial;
    },
    clearTimeout: (id) => timers.delete(id),
  };
  class PosterImage extends EventTarget {
    complete = false;
    naturalWidth = 0;
    constructor() {
      super();
      images.push(this);
      this.decoded = new Promise((resolve) => {
        this.resolve = resolve;
      });
    }
    decode() {
      return this.decoded;
    }
    load() {
      this.complete = true;
      this.naturalWidth = 1000;
      this.dispatchEvent(new Event("load"));
    }
    fail() {
      this.dispatchEvent(new Event("error"));
    }
  }
  const loader = createReadyPosterLoader(
    (image, value) => {
      image.src = value;
    },
    {
      ImageClass: PosterImage,
      clock,
    },
  );
  const context = {
    window: clock,
    document: Object.assign(new EventTarget(), { hidden: false }),
    posterLocked: false,
    posterShuffling: false,
    posterLoading: false,
    posterControlsFocused: false,
    posterHeld: { current: false },
    screeningActive: false,
    posterInView: true,
    // Replay the same cases against the previous derived visibility guard.
    posterVisible: true,
    posterMotionEnabled: true,
    menuOpen: false,
    character: null,
    dolminenceRecord: null,
    posterIndex: 0,
    posterSelectionId: { current: 0 },
    posterAutoplayRun: { current: { failures: 0, requested: false } },
    DREAM_POSTERS: [{ src: "one" }, { src: "two" }, { src: "three" }],
    loadPoster(index, priority) {
      loads.push({ index, priority });
      return loader.load(context.DREAM_POSTERS[index].src, priority);
    },
    commitPoster: (index) => commits.push(index),
    ...overrides,
  };
  runInNewContext(compiled, context);
  const cleanup = context.startAutoplay();
  return {
    context,
    timers,
    images,
    commits,
    loads,
    loader,
    cleanup,
    setVisible(visible) {
      context.document.hidden = !visible;
      context.document.dispatchEvent(new Event("visibilitychange"));
    },
    fire(delay) {
      const next = [...timers].find(([, timer]) => timer.delay === delay);
      assert.ok(next, `a ${delay}ms timer must be scheduled`);
      const [id, timer] = next;
      timers.delete(id);
      timer.callback();
    },
  };
}

test("opening the room preserves a pending manual choice but still stops shuffle", async () => {
  assert.equal(screeningCallbacks.size, 3);
  assert.ok(visibility, "the programme visibility guard must be found");
  const script = ts.transpileModule(
    [...screeningCallbacks, ["observe", visibility]]
      .map(([name, callback]) => `globalThis.${name} = ${callback};`)
      .join("\n"),
    { compilerOptions: { target: ts.ScriptTarget.ES2022 } },
  ).outputText;
  for (const next of [0, 4, null]) {
    const pending = Promise.withResolvers();
    const commits = [];
    const context = {
      DREAM_POSTERS: Array(15),
      posterSelectionId: { current: 0 },
      pendingPosterIndex: { current: null },
      shuffleActive: { current: next == null },
      shuffleRunId: { current: 0 },
      shuffleTimers: { current: [] },
      setPosterShuffling() {},
      setPosterLoadFailed() {},
      setScreeningFallbackIndex: (value) => assert.equal(value, null),
      setPosterLoading(value) { context.loading = value; },
      setScreeningActive(value) { context.screeningActive = value; },
      posterVisible: true,
      posterMotionEnabled: true,
      menuOpen: false,
      character: null,
      dolminenceRecord: null,
      loadPoster: () => pending.promise,
      posterStageRef: { current: null },
      revealPosterTab: () => {},
      commitPoster: (index) => commits.push(index),
    };
    runInNewContext(script, context);
    if (next != null) context.selectPoster(next);
    context.handleScreeningActive(true);
    context.observe();
    assert.equal(context.shuffleActive.current, false);
    assert.equal(context.loading, next != null);
    assert.equal(context.pendingPosterIndex.current, next);
    pending.resolve(true);
    await settle();
    assert.deepEqual(commits, next == null ? [] : [next]);
    assert.equal(context.loading, false);
  }
});

test("leaving the room reuses only an unchanged healthy programme image", () => {
  assert.ok(returnFromRoom, "the actual Dream screening handoff must be found");
  const script = ts.transpileModule(`globalThis.closeRoom = ${returnFromRoom};`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText;
  for (const [naturalWidth, hasSet] of [[0, true], [0, false], [384, false], [384, true]]) {
    for (const next of [4, 13]) {
      const requests = [];
      const context = {
        posterIndex: 4,
        currentPosterRef: { current: { naturalWidth, hasAttribute: (name) => name === "srcset" && hasSet } },
        selectPoster: (index, source) => requests.push([index, source]),
      };
      runInNewContext(script, context);
      context.closeRoom(next);
      assert.deepEqual(
        requests,
        next === 4 && naturalWidth && hasSet ? [] : [[next, "screening"]],
      );
    }
  }
});

test("a decoded selection restores a failed or retry-pinned tab without fading its failed URL", () => {
  assert.ok(commit, "the actual Dream selection callback must be found");
  const script = ts.transpileModule(`globalThis.commit = ${commit};`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText;
  for (const [naturalWidth, hasSet] of [[0, true], [0, false], [480, false], [480, true]]) {
    for (const next of [0, 1]) {
      let index = 0;
      let revision = 0;
      let previous = null;
      const context = {
        DREAM_POSTERS: ["one", "two"],
        currentPosterRef: { current: { naturalWidth, hasAttribute: () => hasSet } },
        setPosterRevision: (update) => { revision = update(revision); },
        setPosterIndex: (update) => { index = update(index); },
        setPreviousPosterIndex: (value) => { previous = value; },
        setPosterImageFailed: (value) => assert.equal(value, false),
        setPosterLoadFailed: (value) => assert.equal(value, false),
        setScreeningFallbackIndex: (value) => assert.equal(value, null),
      };
      runInNewContext(script, context);
      context.commit(next);
      const healthy = naturalWidth > 0 && hasSet;
      assert.equal(index, next);
      assert.equal(revision, healthy ? 0 : 1);
      assert.equal(previous, healthy && next === 1 ? 0 : null);
    }
  }
});

test("autoplay retries a timeout and load failure, then publishes only a decoded retry", async () => {
  const h = harness();
  h.fire(5200);
  h.fire(8000);
  await settle();
  assert.deepEqual(h.commits, []);
  assert.equal(h.timers.size, 1);
  h.fire(5200);
  h.images[1].fail();
  await settle();
  assert.deepEqual(h.commits, []);
  h.fire(10400);
  h.images[2].load();
  await settle();
  assert.deepEqual(h.commits, [], "network completion alone cannot replace the current poster");
  h.images[2].resolve();
  await settle();
  assert.deepEqual(h.commits, [1]);
  assert.equal(h.timers.size, 0);
  assert.deepEqual(h.loads, [
    { index: 1, priority: "low" },
    { index: 1, priority: "low" },
    { index: 1, priority: "low" },
  ]);
  h.cleanup();
  h.loader.dispose();
});

test("autoplay backs off through five retries, then stops even after the stage leaves view", async () => {
  const h = harness();
  h.fire(5200);
  for (const delay of [5200, 10400, 20800, 30000, 30000]) {
    h.images.at(-1).fail();
    await settle();
    assert.equal(h.timers.size, 1);
    h.fire(delay);
  }
  h.images.at(-1).fail();
  await settle();
  assert.equal(h.loads.length, 6);
  assert.equal(h.timers.size, 0, "the sixth failure does not schedule a seventh attempt");
  assert.deepEqual(h.commits, []);
  h.cleanup();
  h.context.posterInView = h.context.posterVisible = false;
  assert.equal(h.context.startAutoplay(), undefined);
  h.context.posterInView = h.context.posterVisible = true;
  assert.equal(h.context.startAutoplay(), undefined, "returning to the same poster keeps the cutoff");
  assert.equal(h.timers.size, 0);
  h.loader.dispose();
});

test("tab visibility cannot bypass the failure budget or commit a stale poster", async () => {
  const h = harness();
  for (const delay of [5200, 5200, 10400, 20800, 30000, 30000]) {
    h.fire(delay);
    h.setVisible(false);
    h.images.at(-1).fail();
    await settle();
    assert.equal(h.timers.size, 0);
    h.setVisible(true);
  }
  assert.deepEqual(h.commits, []);
  assert.equal(h.loads.length, 6);
  assert.equal(h.timers.size, 0, "resuming the tab must not issue a seventh request");
  h.cleanup();
  h.loader.dispose();
});

test("a pause keeps a later failure and restarting the effect shares the pending load", async () => {
  const h = harness();
  h.fire(5200);
  h.cleanup();
  const resumed = h.context.startAutoplay();
  h.fire(5200);
  assert.equal(h.loads.length, 1);
  h.images[0].fail();
  await settle();
  resumed();
  const cleanup = h.context.startAutoplay();
  h.fire(5200);
  cleanup();
  h.images[1].fail();
  await settle();
  const latest = h.context.startAutoplay();
  assert.equal([...h.timers.values()][0]?.delay, 10_400);
  latest();
  h.loader.dispose();
});

test("cleanup removes a scheduled retry without starting another request", async () => {
  const h = harness();
  h.fire(5200);
  h.images[0].fail();
  await settle();
  assert.equal(h.timers.size, 1);
  h.cleanup();
  assert.equal(h.timers.size, 0);
  assert.equal(h.loads.length, 1);
  h.loader.dispose();
});

test("cleanup invalidates both late success and late failure of a pending load", async () => {
  for (const ready of [true, false]) {
    const h = harness();
    h.fire(5200);
    h.cleanup();
    if (ready) {
      h.images[0].load();
      h.images[0].resolve();
    } else h.images[0].fail();
    await settle();
    assert.deepEqual(h.commits, []);
    assert.equal(h.timers.size, 0, "late failure must not resurrect a retry timer");
    h.loader.dispose();
  }
});

test("a newer manual selection suppresses stale autoplay success and retry", async () => {
  for (const ready of [true, false]) {
    const h = harness();
    h.fire(5200);
    h.context.posterSelectionId.current++;
    if (ready) {
      h.images[0].load();
      h.images[0].resolve();
    } else h.images[0].fail();
    await settle();
    assert.deepEqual(h.commits, []);
    assert.equal(h.timers.size, 0);
    h.cleanup();
    h.loader.dispose();
  }
});

test("late decode from a timed-out attempt cannot defeat its retry", async () => {
  const h = harness();
  h.fire(5200);
  h.images[0].load();
  h.fire(8000);
  await settle();
  h.fire(5200);
  h.images[0].resolve();
  await settle();
  assert.deepEqual(h.commits, []);
  h.images[1].load();
  h.images[1].resolve();
  await settle();
  assert.deepEqual(h.commits, [1]);
  h.cleanup();
  h.loader.dispose();
});

test("all autoplay pause guards leave requests and timers untouched", () => {
  for (const override of [
    { posterLocked: true },
    { posterShuffling: true },
    { posterLoading: true },
    { posterControlsFocused: true },
    { screeningActive: true },
    { posterInView: false, posterVisible: false },
    { posterMotionEnabled: false },
    { menuOpen: true },
    { character: {} },
    { dolminenceRecord: {} },
  ]) {
    const h = harness(override);
    assert.equal(h.cleanup, undefined);
    assert.equal(h.timers.size, 0);
    assert.equal(h.loads.length, 0);
    h.loader.dispose();
  }
});

test("a queued autoplay deadline cannot start a load once the document is hidden", () => {
  const h = harness();
  h.context.document.hidden = true;
  h.fire(5200);
  assert.deepEqual(h.loads, []);
  assert.equal(h.timers.size, 0);
  h.cleanup();
  h.loader.dispose();
});

test("hiding discards the pending autoplay result and returning starts a full interval", async () => {
  for (const returnBeforeDecode of [false, true]) {
    const h = harness();
    h.fire(5200);
    h.images[0].load();
    h.setVisible(false);
    if (returnBeforeDecode) h.setVisible(true);
    h.images[0].resolve();
    await settle();
    assert.deepEqual(h.commits, []);
    assert.equal(h.timers.size, returnBeforeDecode ? 1 : 0);

    if (!returnBeforeDecode) h.setVisible(true);
    assert.equal(h.timers.size, 1);
    h.fire(5200);
    h.images[1].load();
    h.images[1].resolve();
    await settle();
    assert.deepEqual(h.commits, [1]);

    h.cleanup();
    h.setVisible(false);
    h.setVisible(true);
    assert.equal(h.timers.size, 0);
    h.loader.dispose();
  }
});

test("a finger holds the visible print across an autoplay deadline or a late decode", async () => {
  const held = { current: true };
  const h = harness({ posterHeld: held });
  h.fire(5200);
  assert.equal(h.loads.length, 0);
  held.current = false;
  h.fire(5200);
  h.images[0].load();
  held.current = true;
  h.images[0].resolve();
  await settle();
  assert.deepEqual(h.commits, []);
  held.current = false;
  h.fire(5200);
  assert.deepEqual(h.loads.map(({ index }) => index), [1, 1]);
  h.images[1].load();
  h.images[1].resolve();
  await settle();
  assert.deepEqual(h.commits, [1]);
  h.cleanup();
  h.loader.dispose();
});
