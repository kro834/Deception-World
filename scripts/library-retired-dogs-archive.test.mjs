import assert from "node:assert/strict";
import test from "node:test";
import * as storage from "../src/lib/library-storage.ts";
import * as hub from "../src/lib/library-hub.ts";

// The DOGS archive page was a Library record from 2026-11-20 until its removal
// on 2026-11-23; visiting it was recorded automatically.
test("a stored visit or bookmark of the removed DOGS archive does not block the Library", () => {
  const legacy = {
    version: 1,
    bookmarks: ["dogs-archive", "saga"],
    recent: [
      { id: "dogs-archive", at: 200 },
      { id: "saga", at: 100 },
    ],
  };
  let raw = JSON.stringify(legacy);
  const disk = {
    getItem: () => raw,
    setItem: (_key, next) => {
      raw = next;
    },
  };
  assert.deepEqual(storage.parseLibrarySaved(raw), legacy);
  storage.writeLibrarySaved(disk, (saved) => storage.addLibraryVisit(saved, "realm", 300));
  assert.deepEqual(
    JSON.parse(raw).recent.map(({ id }) => id),
    ["realm", "dogs-archive", "saga"],
  );
  assert.equal(hub.continueReading(legacy)?.entry.id, "saga");
  assert.throws(() =>
    storage.setLibraryBookmark(storage.emptyLibrarySaved(), "dogs-archive", true),
  );
});
