import assert from "node:assert/strict";
import test from "node:test";
import { buildLibraryExport } from "../src/lib/library-hub.ts";

test("exported chapter bookmarks keep distinct direct links without replacing pathname fields", () => {
  const now = Date.UTC(2026, 11, 4);
  const data = buildLibraryExport({
    version: 1,
    bookmarks: ["dream-case-1", "dream-case-2", "saga", "ciel"],
    recent: [],
  }, [], now);

  assert.equal(data.version, 1);
  assert.deepEqual(data.bookmarks.map(({ id, path, href }) => [id, path, href]), [
    ["dream-case-1", "/dream-chapter", "/dream-chapter#dream-case-1"],
    ["dream-case-2", "/dream-chapter", "/dream-chapter#dream-case-2"],
    ["saga", "/riders/saga", undefined],
    ["ciel", "", undefined],
  ]);
});
