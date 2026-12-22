import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { createEpisodeReadingHistory } from "../src/lib/episode-reading-history.ts";
import { isWorldEpisodeSceneId } from "../src/lib/episode-scene-paths.ts";

const open = { storyOpen: true, galleryIndex: 2, previewIndex: 6 };
const empty = { storyOpen: false, galleryIndex: 0, previewIndex: 0 };
test("a reading snapshot belongs to the exact history entry and episode only", () => {
  const history = createEpisodeReadingHistory();
  history.save("03", "first", open);
  assert.deepEqual(history.read("03", "first"), { ...open, episode: "03" });
  assert.equal(history.read("03", "another"), undefined);
  assert.equal(history.read("04", "first"), undefined);
  history.save("03", undefined, open);
  assert.equal(history.read("03"), undefined);
  history.save("03", "first", empty);
  assert.equal(history.read("03", "first"), undefined);
});

test("retention is bounded and revisiting an entry refreshes its place", () => {
  const history = createEpisodeReadingHistory(2);
  history.save("01", "a", open);
  history.save("02", "b", open);
  history.save("01", "a", { ...open, previewIndex: 1 });
  history.save("03", "c", open);
  assert.equal(history.read("01", "a").previewIndex, 1);
  assert.equal(history.read("02", "b"), undefined);
  assert.ok(history.read("03", "c"));
});

function episodeArrival({
  folded = false,
  focus = false,
  savedWindowY,
  preHydrationRead = false,
  replacedEntry = false,
} = {}) {
  const source = readFileSync(new URL("../src/components/world/episode-page.tsx", import.meta.url), "utf8");
  const first = source.indexOf("  useLayoutEffect(() => {\n    if (!isWorldEpisodeSceneId(hash))");
  const last = source.indexOf("  const renderScene", first);
  assert.ok(first >= 0 && last > first, "the scene arrival effect is present");
  const calls = [];
  const fold = { open: !folded };
  const target = {
    closest: () => fold,
    scrollIntoView: () => calls.push("align"),
    focus: () => calls.push("focus"),
  };
  const path = "/world/ep/03";
  const hash = "ep-scene-09";
  const state = { __TSR_key: "entry", episodeSceneFocus: focus };
  const window = { location: { pathname: path, hash: `#${hash}` }, history: { state } };
  let nextFrame;
  runInNewContext(source.slice(first, last), {
    document: { getElementById: () => target },
    hash, isWorldEpisodeSceneId, path, savedWindowY, state, window,
    openEpisodeSceneReferences: () => calls.push("open references"),
    preserveInitialHashScroll: () => preHydrationRead,
    requestAnimationFrame: (callback) => { nextFrame = callback; return 1; },
    story: { current: { contains: (node) => node === target } },
    useLayoutEffect: (callback) => callback(),
  });
  if (replacedEntry) window.history.state = { __TSR_key: "new entry" };
  nextFrame?.();
  return { calls, open: fold.open };
}

test("scene arrivals preserve the router's history offset and manual reading before hydration", () => {
  for (const savedWindowY of [0, 1800]) {
    assert.deepEqual(episodeArrival({ savedWindowY }), { calls: [], open: true });
    assert.deepEqual(episodeArrival({ folded: true, focus: true, savedWindowY }), {
      calls: [], open: true,
    });
  }
  assert.deepEqual(episodeArrival({ folded: true, preHydrationRead: true }), {
    calls: [], open: false,
  });
});

test("only a newly opened fold or an explicit record return needs a second scene landing", () => {
  assert.deepEqual(episodeArrival(), { calls: [], open: true });
  assert.deepEqual(episodeArrival({ folded: true }), { calls: ["align"], open: true });
  assert.deepEqual(episodeArrival({ focus: true }), {
    calls: ["open references", "align", "focus"], open: true,
  });
  assert.deepEqual(episodeArrival({ focus: true, replacedEntry: true }), {
    calls: ["open references"], open: true,
  });
});
