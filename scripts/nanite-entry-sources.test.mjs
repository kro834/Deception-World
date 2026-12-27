import test from "node:test";
import * as suit from "../src/lib/meta-unitas-rx-suit.ts";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { refinedNaniteSource, NANITE_SURFACE_SOURCES } from "../src/lib/nanite-surface-assets.js";
import { REXONANCE_NANITE_ASSETS, REXONANCE_NANITE_CELLS } from "../src/lib/rexonance-nanites.ts";
import { FAR_FROM_NANITE_CELLS } from "../src/lib/far-from-nanites.ts";
import { FAR_FROM_ENTRY_KITS, FAR_FROM_ENTRY_KIT_ASSETS } from "../src/lib/far-from-entry-kits.ts";
import { ILLUSIONCULUM_PRELOAD_URLS } from "../src/lib/illusionculum-preload.ts";

function naniteWarmup() {
  const source = readFileSync(
    new URL("../src/lib/rexonance-nanites-warmup.ts", import.meta.url),
    "utf8",
  );
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const requests = [],
    prepared = [],
    exports = {};
  let hooks;
  runInNewContext(code, {
    exports,
    AbortController,
    Map,
    Promise,
    window: { matchMedia: () => ({ matches: false }) },
    document: { hidden: false, documentElement: { dataset: {} } },
    navigator: {},
    fetch: async (source) => {
      requests.push(source);
      return { ok: true, blob: async () => ({ source }) };
    },
    createImageBitmap: async (blob) => ({ source: blob.source, close() {} }),
    require(name) {
      if (name.includes("nanite-surface-assets")) return { refinedNaniteSource };
      if (name.includes("rexonance-nanites.ts")) return { REXONANCE_NANITE_ASSETS };
      if (name.includes("rexonance-suit-warmup"))
        return { registerRexonanceNaniteWarm: (value) => (hooks = value) };
      if (name.includes("rexonance-suit-extras"))
        return { prepareRexonanceNanites: (priority) => prepared.push(priority) };
      throw Error(`unexpected import ${name}`);
    },
  });
  return { exports, requests, prepared, hooks };
}

test("Rexonance entry warmup fetches refined cells once and old/new lookups share the same bitmap", async () => {
  const { exports, requests } = naniteWarmup();
  assert.equal(await exports.warmRexonanceNanites("high"), true);
  assert.equal(await exports.warmRexonanceNanites("high"), true);
  assert.deepEqual(requests, REXONANCE_NANITE_ASSETS.map(refinedNaniteSource));
  assert.equal(new Set(requests).size, requests.length);
  const old = REXONANCE_NANITE_CELLS.src,
    current = refinedNaniteSource(old);
  assert.equal(requests.includes(old), false);
  assert.equal(exports.rexonanceNaniteSource(old), exports.rexonanceNaniteSource(current));
  assert.equal(exports.rexonanceNaniteSource(old).source, current);
  exports.releaseRexonanceNaniteSources();
  assert.equal(exports.rexonanceNaniteSource(old), null);
});

// 2026-12-17: the kit was released on leaving World/Rexonance, and the very next navigation fetched,
// decoded and prepared it again (34 MB of canvases, 7 MB of bitmaps) for a page with no doorway.
test("a kit given back is made again by a doorway, not by the pages that follow", async () => {
  const { exports, requests, prepared, hooks } = naniteWarmup();
  const settle = () => new Promise((resolve) => setImmediate(resolve));
  await exports.warmRexonanceNanites();
  await settle();
  hooks.resume();
  await settle();
  assert.equal(requests.length, REXONANCE_NANITE_ASSETS.length);
  assert.equal(prepared.length, 2, "an unfinished preparation goes on on the next page");
  exports.releaseRexonanceNaniteSources();
  hooks.resume();
  await settle();
  assert.equal(requests.length, REXONANCE_NANITE_ASSETS.length, "nothing is fetched");
  assert.equal(prepared.length, 2, "nothing is prepared");
  hooks.warm("low");
  await settle();
  assert.equal(requests.length, 2 * REXONANCE_NANITE_ASSETS.length);
  assert.equal(prepared.length, 3);
});

test("Far From entry rendering and prefetch share exact UV contracts and the refined sources", () => {
  for (const [i, source] of [REXONANCE_NANITE_CELLS, FAR_FROM_NANITE_CELLS].entries()) {
    const { src, ...layout } = source;
    const { src: entrySource, ...entryLayout } = FAR_FROM_ENTRY_KITS[i];
    assert.deepEqual(entryLayout, layout);
    assert.equal(entrySource, refinedNaniteSource(src));
    assert.ok(FAR_FROM_ENTRY_KIT_ASSETS.includes(entrySource));
    assert.equal(FAR_FROM_ENTRY_KIT_ASSETS.includes(src), false);
  }
});
test("Illusionculum intent requests current cells; arbitrary base, face and eye art pass unchanged", () => {
  assert.ok(
    ILLUSIONCULUM_PRELOAD_URLS.includes(
      NANITE_SURFACE_SOURCES["/illusionculum-nanites-20261027/cells.webp"],
    ),
  );
  assert.equal(
    ILLUSIONCULUM_PRELOAD_URLS.includes("/illusionculum-nanites-20261027/cells.webp"),
    false,
  );
  for (const source of [
    "/rexonance-suit-20261023/face.webp",
    "/rexonance-suit-20261023/figure.webp",
    "/rexonance-suit-20261023/undersuit-cosmic-20261205.webp",
    "/illusionculum-suit-20261023/standard.webp",
  ])
    assert.equal(refinedNaniteSource(source), source);
});

// The current Meta scene builds a skin from the suit atlas. The former
// Rexonance swarm is still checked above where it is actually drawn.
import { UNITAS_DRIVER } from "../src/lib/meta-unitas-driver-assets.js";
const metaCode = ts.transpileModule(
  readFileSync(new URL("../src/lib/meta-unitas-entry-gate.ts", import.meta.url), "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
).outputText;
const middle = [
  suit.META_UNITAS_RX_FIGURE,
  suit.META_UNITAS_RX_UNDERSUIT,
  suit.META_UNITAS_RX_ATLAS.src,
  UNITAS_DRIVER,
];
const flush = async () => {
  for (let i = 0; i < 30; i++) await Promise.resolve();
};

async function metaFixture(t) {
  // Use the real shared queue and suit manifest, with isolated, local Images.
  const loader = await import(`../src/lib/asset-loader.ts?meta=${encodeURIComponent(t.name)}`);
  const requests = [];
  const imports = [];
  const exports = {};
  const navigator = { connection: {}, onLine: true };
  const document = { hidden: false, documentElement: { dataset: {} } };
  const motion = { matches: false };
  class Image {
    naturalWidth = 100;
    get currentSrc() { return this.src; }
    decode() {
      requests.push(this);
      return this.src === blocked ? new Promise((resolve) => { this.release = resolve; }) : Promise.resolve();
    }
    removeAttribute(name) { delete this[name]; }
  }
  let blocked;
  const original = Object.getOwnPropertyDescriptor(globalThis, "Image");
  Object.defineProperty(globalThis, "Image", { value: Image, configurable: true });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, "Image", original);
    else delete globalThis.Image;
  });
  runInNewContext(metaCode, {
    exports, Promise, Image, navigator, document, window: { matchMedia: () => motion },
    require(name) {
      if (name.includes("nanite-surface-assets")) return { refinedNaniteSource };
      if (name.includes("rexonance-nanites.ts")) return { REXONANCE_NANITE_ASSETS };
      if (name.includes("meta-unitas-driver-assets")) return { UNITAS_DRIVER };
      if (name.includes("meta-unitas-rx-suit")) { imports.push("suit"); return suit; }
      if (name.includes("asset-loader")) return loader;
      if (name.includes("meta-unitas-rx-engine")) { imports.push("engine"); return {}; }
      if (name.includes("meta-unitas-entry-sequence")) { imports.push("call"); return {}; }
      if (name === "./saga-form-selection") return { getMetaUnitasStage: () => "middle" };
      if (name.includes("meta-unitas-entry-playback")) return { META_UNITAS_ENTRY_DURATION_MS: 3100 };
      throw Error(`unexpected import ${name}`);
    },
  });
  return {
    ...exports, requests, imports, document, motion, navigator, loader,
    hold(url) { blocked = url; },
  };
}

test("Meta Unitas warms exactly the current armour, driver and selected form once", async (t) => {
  const f = await metaFixture(t);
  const warm = () => f.warmMetaUnitasEntry();
  assert.deepEqual(await Promise.all([warm(), warm()]), [true, true]);
  assert.deepEqual(f.requests.map((i) => i.src), middle);
  for (const unused of [suit.META_UNITAS_RX_GOLD_ATLAS.src, ...REXONANCE_NANITE_ASSETS]) {
    assert.ok(!f.requests.some((i) => i.src === unused || i.src === refinedNaniteSource(unused)));
  }
  assert.equal(await f.warmMetaUnitasEntry("ultra"), true);
  assert.equal(await f.warmMetaUnitasEntry("ultra"), true);
  assert.deepEqual(f.requests.map((i) => i.src), [...middle, suit.META_UNITAS_RX_FORMS.ultra]);
});

test("Meta skips unavailable, hidden and still previews but keeps deliberate entry usable", async (t) => {
  const f = await metaFixture(t);
  for (const [object, name, value] of [
    [f.document, "hidden", true],
    [f.navigator, "onLine", false],
    [f.navigator.connection, "saveData", true],
    [f.navigator.connection, "effectiveType", "slow-2g"],
    [f.navigator.connection, "effectiveType", "2g"],
    [f.motion, "matches", true],
    [f.document.documentElement.dataset, "worldEffects", "economy"],
  ]) {
    const old = object[name];
    object[name] = value;
    f.prefetchMetaUnitasEntry();
    await flush();
    assert.deepEqual(f.imports, [], name);
    assert.deepEqual(f.requests, [], name);
    object[name] = old;
  }
  f.prefetchMetaUnitasEntry();
  await flush();
  assert.ok(f.imports.includes("engine") && f.imports.includes("call"));
  assert.ok(f.requests.length > 0);
  assert.ok(f.requests.every((i) => i.fetchPriority === "low"));
  assert.equal(await f.warmMetaUnitasEntry(), true);
  assert.equal(f.requests.length, middle.length);
});

test("a stalled Meta decode releases its reservation, so only that file retries", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const f = await metaFixture(t);
  f.hold(middle[0]);
  let settled;
  const first = f.warmMetaUnitasEntry().then((ready) => { settled = ready; });
  await flush();
  const held = f.requests.find((image) => image.release);
  assert.ok(held);
  t.mock.timers.tick(f.loader.ASSET_REQUEST_TIMEOUT_MS + 1);
  await flush();
  assert.equal(settled, false, "the expired batch must settle as incomplete");
  await first;
  f.hold(undefined);
  assert.equal(await f.warmMetaUnitasEntry(), true);
  held.release();
  await flush();
  assert.equal(f.requests.length, middle.length + 1);
  assert.equal(f.requests.at(-1).src, middle[0]);
  assert.ok(f.loader.assetsWarmed(middle));
});
