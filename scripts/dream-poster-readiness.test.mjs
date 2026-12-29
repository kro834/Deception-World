import assert from "node:assert/strict";
import test from "node:test";
import { assertPosterSelection, tabId } from "./dream-poster-readiness.mjs";

const retried = {
  selected: tabId(2),
  labelledBy: tabId(2),
  path: "/gallery/g54-480.webp",
  loaded: true,
};

test("poster retry accepts its Gallery reprint and local delivery candidate", () => {
  assertPosterSelection(retried, "retry");
  assertPosterSelection({ ...retried, path: "/dream-chapter-poster-03-delivery.webp" }, "retry");
});

test("poster retry rejects a loaded previous image under the newly selected tab", () => {
  assert.throws(
    () =>
      assertPosterSelection(
        { ...retried, path: "/dream-chapter-poster-thumb-01-480.webp" },
        "retry",
      ),
    /current poster .* must match the selected tab/,
  );
});

test("poster verification requires a loaded candidate and a labelled selection", () => {
  assert.throws(
    () => assertPosterSelection({ ...retried, loaded: false }, "selection"),
    /must be loaded/,
  );
  assert.throws(
    () => assertPosterSelection({ ...retried, selected: undefined }, "selection"),
    /must name the selected tab/,
  );
  assert.throws(
    () => assertPosterSelection({ ...retried, path: "/other.webp" }, "selection"),
    /unrecognized current poster/,
  );
});
