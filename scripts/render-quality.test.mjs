import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { prefersLightweightRendering } from "../src/lib/rendering-profile.js";
import {
  confirmRenderQuality,
  readRenderQuality,
  RENDER_QUALITY_KEY,
  RENDER_QUALITY_HISTORY_KEY,
  saveRenderQuality,
} from "../src/lib/render-quality.ts";

test("render quality defaults to high and persists an explicit lightweight choice", () => {
  const values = new Map();
  const storage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
  const attrs = new Map();
  const root = {
    dataset: {},
    setAttribute: (key, value) => attrs.set(key, value),
    removeAttribute: (key) => attrs.delete(key),
  };
  assert.equal(readRenderQuality(storage), "high");
  assert.equal(
    prefersLightweightRendering({ hardwareConcurrency: 2, connection: { saveData: true } }),
    false,
  );
  assert.equal(saveRenderQuality("lightweight", storage, root), true);
  assert.equal(readRenderQuality(storage), "lightweight");
  assert.equal(JSON.parse(values.get(RENDER_QUALITY_KEY)).quality, "lightweight");
  assert.equal(attrs.get("data-world-effects"), "economy");
  assert.equal(saveRenderQuality("high", storage, root), true);
  assert.equal(readRenderQuality(storage), "high");
  assert.equal(attrs.has("data-world-effects"), false);
});

test("storage and history failures do not falsely apply a choice", () => {
  const storage = {
    getItem() {
      throw new Error("blocked");
    },
    setItem() {
      throw new Error("blocked");
    },
  };
  const attrs = new Map();
  const root = {
    setAttribute: (key, value) => attrs.set(key, value),
    removeAttribute: (key) => attrs.delete(key),
  };
  assert.equal(readRenderQuality(storage), "high");
  assert.equal(saveRenderQuality("lightweight", storage, root), false);
  assert.equal(attrs.has("data-world-effects"), false);
});

test("the menu control offers explicit persistent high and lightweight choices", () => {
  const component = readFileSync(
    new URL("../src/components/world/render-quality-control.tsx", import.meta.url),
    "utf8",
  );
  assert.match(component, /高品質/);
  assert.match(component, /軽量/);
  assert.match(component, /aria-pressed=\{quality === value\}/);
  assert.match(component, /saveRenderQuality\(next\)/);
  assert.match(component, /window\.location\.reload\(\)/);
});

test("Save-Data suppresses search prefetch while leaving explicit loading available", () => {
  const source = readFileSync(
    new URL("../src/components/search/quick-search-events.ts", import.meta.url),
    "utf8",
  );
  const prefetch = source.slice(source.indexOf("export function prefetchQuickSearch"));
  assert.match(prefetch, /connection\?\.saveData/);
  assert.ok(prefetch.indexOf("return;") < prefetch.indexOf("loadQuickSearch()"));
  assert.match(
    source,
    /export const loadQuickSearch = \(\) => import\("\.\/quick-search-dialog"\)/,
  );
});

test("blocked localStorage retains the newer per-entry choice and preserves Tanstack history fields", () => {
  const storage = {
    getItem() {
      throw Error("blocked");
    },
    setItem() {
      throw Error("blocked");
    },
  };
  const history = {
    state: { __TSR_index: 3, key: "router-key", existing: { value: 1 } },
    replaceState(state) {
      this.state = state;
    },
  };
  assert.equal(saveRenderQuality("lightweight", storage, undefined, history), true);
  assert.equal(readRenderQuality(storage, history), "lightweight");
  assert.equal(history.state.__TSR_index, 3);
  assert.equal(history.state.key, "router-key");
  assert.deepEqual(history.state.existing, { value: 1 });
  assert.equal(saveRenderQuality("high", storage, undefined, history), true);
  assert.equal(readRenderQuality(storage, history), "high");
});

test("reselecting the active fallback repairs corrupt storage once quota recovers", () => {
  let raw = "{broken";
  let full = true;
  const storage = {
    getItem: () => raw,
    setItem(key, value) {
      assert.equal(key, RENDER_QUALITY_KEY);
      if (full) throw new DOMException("Fixture storage limit", "QuotaExceededError");
      raw = value;
    },
  };
  const route = { __TSR_index: 3, key: "router-key" };
  const entry = { quality: "lightweight", revision: 12 };
  const history = {
    state: { ...route, [RENDER_QUALITY_HISTORY_KEY]: entry },
    replaceState(state) {
      this.state = state;
    },
  };
  const before = history.state;
  assert.equal(confirmRenderQuality("lightweight", storage, history), true);
  assert.equal(raw, "{broken");
  assert.equal(history.state, before);

  full = false;
  assert.equal(confirmRenderQuality("lightweight", storage, history), true);
  assert.deepEqual(JSON.parse(raw), entry);
  assert.deepEqual(history.state, route);
  assert.equal(readRenderQuality(storage), "lightweight");
});

test("reselecting quality respects the newer saved choice and leaves implicit defaults alone", () => {
  const newer = '{"quality":"high","revision":20}';
  let raw = newer;
  const writes = [];
  const storage = { getItem: () => raw, setItem: (...args) => writes.push(args) };
  const history = {
    state: { [RENDER_QUALITY_HISTORY_KEY]: { quality: "lightweight", revision: 12 } },
  };
  assert.equal(confirmRenderQuality("lightweight", storage, history), false);
  assert.equal(confirmRenderQuality("high", storage, history), true);
  raw = "{broken";
  assert.equal(confirmRenderQuality("high", storage, { state: {} }), true);
  assert.deepEqual(writes, []);
});

test("reselecting an active newer entry promotes its revision even for the same stored quality", () => {
  let raw = '{"quality":"lightweight","revision":10}';
  const storage = { getItem: () => raw, setItem: (_key, value) => { raw = value; } };
  const state = { router: "current", [RENDER_QUALITY_HISTORY_KEY]: { quality: "lightweight", revision: 20 } };
  const history = { state, replaceState(next) { this.state = next; } };
  assert.equal(confirmRenderQuality("lightweight", storage, history), true);
  assert.equal(JSON.parse(raw).revision, 20);
  assert.deepEqual(history.state, { router: "current" });
  const older = { state: { [RENDER_QUALITY_HISTORY_KEY]: { quality: "high", revision: 15 } } };
  assert.equal(readRenderQuality(storage, older), "lightweight");
});

test("newer history quality wins over an old readable saved value in helper and prepaint", async () => {
  const storage = {
    getItem: () => "lightweight",
    setItem() {
      throw Error("quota");
    },
  };
  const history = {
    state: { [RENDER_QUALITY_HISTORY_KEY]: { quality: "high", revision: 1 } },
    replaceState(state) {
      this.state = state;
    },
  };
  assert.equal(readRenderQuality(storage, history), "high");
  const { DEVICE_RULES } = await import("../src/lib/device-profile-gate.js");
  const prepaint = new Function("window", "n", `${DEVICE_RULES}; return economy;`);
  assert.equal(prepaint({ history, localStorage: storage }, {}), false);
  history.state[RENDER_QUALITY_HISTORY_KEY] = { quality: "lightweight", revision: 2 };
  assert.equal(prepaint({ history, localStorage: { getItem: () => "high" } }, {}), true);
});

test("quoted quality strings fall back consistently in settings and before paint", async (t) => {
  const { DEVICE_RULES } = await import("../src/lib/device-profile-gate.js");
  const prepaint = new Function("window", "n", `${DEVICE_RULES}; return economy;`);
  const quoted = JSON.stringify("lightweight");
  for (const [label, stored, entry, expected] of [
    ["quoted storage value", quoted, undefined, "high"],
    ["quoted history value", null, quoted, "high"],
    ["valid legacy value", "lightweight", JSON.stringify("high"), "lightweight"],
    ["valid history fallback", quoted, { quality: "lightweight", revision: 1 }, "lightweight"],
  ]) {
    await t.test(label, () => {
      const localStorage = { getItem: () => stored };
      const history = { state: { [RENDER_QUALITY_HISTORY_KEY]: entry } };
      assert.equal(prepaint({ history, localStorage }, {}), expected === "lightweight");
      assert.equal(readRenderQuality(localStorage, history), expected);
    });
  }
});

test("speculative Meta warmup has network gates while explicit preparation remains available", () => {
  const source = readFileSync(
    new URL("../src/lib/meta-unitas-entry-gate.ts", import.meta.url),
    "utf8",
  );
  assert.match(source, /connection\?\.saveData/);
  assert.match(
    source,
    /export function prefetchMetaUnitasEntry\(\) \{\s*if \(restrictedSpeculation\(\)\) return;/,
  );
  const start = source.indexOf("export function prepareMetaUnitasTransition");
  const end = source.indexOf("export async function warmMetaUnitasEntry");
  assert.ok(start >= 0 && end > start);
  assert.doesNotMatch(source.slice(start, end), /restrictedSpeculation/);
  assert.match(source, /priority === "low" && restrictedSpeculation\(\)/);
});
test("when both browser persistence APIs reject the choice, DOM and current quality stay unchanged", () => {
  const storage = {
    getItem: () => "high",
    setItem() {
      throw Error("storage blocked");
    },
  };
  const history = {
    state: { __TSR_index: 2 },
    replaceState() {
      throw Error("history blocked");
    },
  };
  const attrs = new Map();
  const root = {
    setAttribute: (key, value) => attrs.set(key, value),
    removeAttribute: (key) => attrs.delete(key),
  };
  assert.equal(saveRenderQuality("lightweight", storage, root, history), false);
  assert.equal(readRenderQuality(storage, history), "high");
  assert.equal(attrs.size, 0);
  const component = readFileSync(
    new URL("../src/components/world/render-quality-control.tsx", import.meta.url),
    "utf8",
  );
  assert.match(component, /if \(saveRenderQuality\(next\)\) \{\s*setQuality\(next\)/);
  assert.match(component, /描画品質を保存できませんでした/);
});

test("successful global choices supersede old Back entries and older blocked-storage fallbacks", async () => {
  const values = new Map();
  const storage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
  const history = {
    state: { __TSR_index: 0 },
    replaceState(state) {
      this.state = state;
    },
  };
  assert.equal(saveRenderQuality("lightweight", storage, undefined, history), true);
  const entryA = { ...history.state };
  assert.ok(!Object.hasOwn(entryA, RENDER_QUALITY_HISTORY_KEY));
  history.state = { __TSR_index: 1 };
  assert.equal(saveRenderQuality("high", storage, undefined, history), true);
  history.state = entryA;
  assert.equal(readRenderQuality(storage, history), "high");
  const blocked = {
    getItem: storage.getItem,
    setItem() {
      throw Error("blocked");
    },
  };
  assert.equal(saveRenderQuality("lightweight", blocked, undefined, history), true);
  const fallbackEntry = { ...history.state };
  assert.equal(readRenderQuality(blocked, history), "lightweight");
  history.state = { __TSR_index: 2 };
  assert.equal(saveRenderQuality("high", storage, undefined, history), true);
  history.state = fallbackEntry;
  assert.equal(readRenderQuality(storage, history), "high");
  const { DEVICE_RULES } = await import("../src/lib/device-profile-gate.js");
  assert.equal(
    new Function("window", "n", `${DEVICE_RULES}; return economy;`)(
      { history, localStorage: storage },
      {},
    ),
    false,
  );
});

// (2026-11-23, owner: 「高品質モードで、スマホでもPC版と同クオリティになる様にして」.)
test("the touch budget belongs to the lightweight renderer: high quality on touch is the desktop budget", async () => {
  const { usesTouchBudget } = await import("../src/lib/rendering-profile.js");
  assert.equal(usesTouchBudget(true, { renderQuality: "high" }), false);
  assert.equal(usesTouchBudget(true, { renderQuality: "lightweight" }), true);
  assert.equal(usesTouchBudget(false, { renderQuality: "lightweight" }), false);
  assert.equal(usesTouchBudget(undefined, { renderQuality: "lightweight" }), false);
  // No explicit choice: the document's own attribute (none here: high).
  assert.equal(usesTouchBudget(true), false);
  const had = Object.getOwnPropertyDescriptor(globalThis, "document");
  globalThis.document = { documentElement: { dataset: { worldEffects: "economy" } } };
  try {
    assert.equal(usesTouchBudget(true), true);
    assert.equal(usesTouchBudget(false), false);
    assert.equal(usesTouchBudget(true, { renderQuality: "high" }), false);
  } finally {
    if (had) Object.defineProperty(globalThis, "document", had);
    else delete globalThis.document;
  }
});
