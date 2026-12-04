import test from "node:test";
import assert from "node:assert/strict";
import { createEpisodeReadingHistory } from "../src/lib/episode-reading-history.ts";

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
