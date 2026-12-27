import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";
const exports = {};
runInNewContext(ts.transpileModule(readFileSync(new URL("../src/lib/command-deck-selection.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, { exports });
test("deck selection survives a remount and rejects stale or malformed indices", () => {
  let saved;
  const storage = { getItem: () => saved, setItem: (_, value) => { saved = value; } };
  exports.saveDeckSelection(storage, { scene: 1, artwork: 2 });
  assert.equal(JSON.stringify(exports.readDeckSelection(storage, [3, 3, 3])), '{"scene":1,"artwork":2}');
  for (const invalid of ['{', 'null', '{"scene":-1,"artwork":0}', '{"scene":4,"artwork":0}', '{"scene":1,"artwork":9}', '{"scene":1.5,"artwork":0}']) {
    saved = invalid; assert.equal(exports.readDeckSelection(storage, [3, 3, 3]), null);
  }
  assert.equal(exports.readDeckSelection({ getItem() { throw Error("blocked"); } }, [3]), null);
  assert.doesNotThrow(() => exports.saveDeckSelection({ setItem() { throw Error("blocked"); } }, { scene: 0, artwork: 0 }));
});

test("a reload on another work preserves only a valid previous World index", () => {
  let raw;
  const storage = { getItem: () => raw, setItem: (_, value) => { raw = value; } };
  for (const lastWorld of [0, 11, 12, -1, null, "4", 1.1]) {
    exports.saveDeckSelection(storage, { scene: 1, artwork: 2, lastWorld });
    const saved = exports.readDeckSelection(storage, [12, 3, 3]);
    assert.equal(saved.scene, 1);
    assert.equal(saved.artwork, 2);
    assert.equal(saved.lastWorld, lastWorld === 0 || lastWorld === 11 ? lastWorld : undefined);
  }
});

test("Dream and Final remember independent selections, rejecting stale indices", () => {
  let raw;
  const storage = { getItem: () => raw, setItem: (_, value) => { raw = value; } };
  for (const [lastDream, lastFinal] of [[0, 2], [2, 1], [3, -1], [null, "1"]]) {
    exports.saveDeckSelection(storage, { scene: 0, artwork: 9, lastDream, lastFinal });
    const saved = exports.readDeckSelection(storage, [12, 3, 3]);
    assert.equal(saved.lastDream, [0, 2].includes(lastDream) ? lastDream : undefined);
    assert.equal(saved.lastFinal, [1, 2].includes(lastFinal) ? lastFinal : undefined);
  }
});

test("Sweet War restores the logo from either retired Final Stage poster index", () => {
  for (const artwork of [0, 1, 2]) {
    const storage = { getItem: () => JSON.stringify({ scene: 2, artwork, lastWorld: 9, lastDream: 2, lastFinal: artwork }) };
    const saved = exports.readDeckSelection(storage, [12, 3, 1]);
    assert.equal(JSON.stringify(saved), '{"scene":2,"artwork":0,"lastDream":2,"lastFinal":0,"lastWorld":9}');
  }
  for (const artwork of [-1, 1.5, 3, "2"]) {
    const storage = { getItem: () => JSON.stringify({ scene: 2, artwork }) };
    assert.equal(exports.readDeckSelection(storage, [12, 3, 1]), null);
  }
});
