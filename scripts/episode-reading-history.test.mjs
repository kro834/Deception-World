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

test("a gallery that opens past its first still remembers every other choice, the first included", () => {
  const history = createEpisodeReadingHistory();
  history.save("01", "a", { ...empty, galleryIndex: 2, galleryStart: 2 });
  assert.equal(history.read("01", "a"), undefined, "the still it opened on is no choice");
  // Leaving a restored visit again keeps it: the place it opens on by itself has not moved.
  for (let visit = 0; visit < 2; visit += 1) {
    history.save("01", "a", { ...empty, galleryIndex: 0, galleryStart: 2 });
    assert.equal(history.read("01", "a").galleryIndex, 0);
  }

  const data = readFileSync(
    new URL("../src/components/world/episode-pages-data.ts", import.meta.url),
    "utf8",
  );
  const starts = [
    ...data.matchAll(
      /\n {4}key: \{\n {6}src: "([^"]+)"[\s\S]*?\n {4}stills: \[\n([\s\S]*?)\n {4}\],\n(?: {4}\/\/[^\n]*\n)* {4}galleryStart: \{ wide: "([^"]+)", upright: "([^"]+)" \},/g,
    ),
  ];
  assert.equal(starts.length, 7);
  for (const [, key, stills, ...names] of starts)
    for (const name of names) assert.match(stills, new RegExp(`src: "/episodes/\\d\\d/${name}\\.webp"`), key);
});

function episodeArrival({
  folded = false,
  focus = false,
  savedWindowY,
  history = createEpisodeReadingHistory(),
  entry = "entry",
  hash = "ep-scene-09",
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
  const state = { __TSR_key: entry, episodeSceneFocus: focus };
  const window = { location: { pathname: path, hash: `#${hash}` }, history: { state } };
  let nextFrame;
  runInNewContext(source.slice(first, last), {
    document: { getElementById: () => target },
    episodeReadingHistory: history, hash, isWorldEpisodeSceneId, no: "03", path, savedWindowY, state, window,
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

test("Back keeps a manually closed scene even when everything else was left at the default", () => {
  const history = createEpisodeReadingHistory();
  const closed = { ...empty, closedScene: "ep-scene-09" };
  const returning = { folded: true, history, savedWindowY: 4200 };
  for (const sceneIndexOpen of [false, true]) {
    history.save("03", "entry", { ...closed, sceneIndexOpen });
    history.save("04", "next", empty);
    for (const savedWindowY of [0, 4200]) {
      assert.deepEqual(episodeArrival({ ...returning, savedWindowY }), { calls: [], open: false });
    }
    assert.equal(history.read("03", "entry").sceneIndexOpen, sceneIndexOpen);
    assert.equal(episodeArrival({ ...returning, entry: "another" }).open, true);
    assert.equal(episodeArrival({ ...returning, hash: "ep-scene-08" }).open, true);
    // A new jump without a saved scroll position still opens its destination.
    assert.deepEqual(episodeArrival({ folded: true, history, focus: true }), {
      calls: ["open references", "align", "focus"], open: true,
    });
    history.save("03", "entry", open);
    assert.equal(episodeArrival(returning).open, true);
  }
});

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
