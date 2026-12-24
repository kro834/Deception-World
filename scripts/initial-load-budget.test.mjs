import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import test from "node:test";
import { preloadAssets } from "../src/lib/asset-loader.ts";
import { REXONANCE_SUIT_ASSETS } from "../src/lib/rexonance-suit.ts";

test("speculative image work is low priority and one native request", async (t) => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "Image");
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, "Image", descriptor);
    else delete globalThis.Image;
  });
  const images = [];
  globalThis.Image = class {
    naturalWidth = 32;
    constructor() {
      images.push(this);
    }
    async decode() {}
  };
  const source = "/initial-load-budget-priority.webp";
  await Promise.all([
    preloadAssets([source], () => {}, "low"),
    preloadAssets([source], () => {}, "high"),
  ]);
  assert.equal(images.length, 1);
  assert.equal(images[0].fetchPriority, "low");
  assert.equal(images[0].decoding, "async");
  await preloadAssets(["/initial-load-budget-demand.webp"], () => {}, "high");
  assert.equal(images[1].fetchPriority, "high");
});

async function suitSchedule(t, pathname, hidden = false) {
  const originals = new Map(
    ["window", "document", "Image", "navigator"].map((key) => [
      key,
      Object.getOwnPropertyDescriptor(globalThis, key),
    ]),
  );
  t.after(() => {
    for (const [key, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  });
  const images = [],
    timers = new Map(),
    idles = new Map();
  let id = 0;
  const document = { hidden, readyState: "complete", documentElement: { dataset: {} } };
  const window = {
    location: { pathname },
    matchMedia: () => ({ matches: false }),
    setTimeout: (fn) => {
      timers.set(++id, fn);
      return id;
    },
    clearTimeout: (key) => timers.delete(key),
    requestIdleCallback: (fn) => {
      idles.set(++id, fn);
      return id;
    },
    cancelIdleCallback: (key) => idles.delete(key),
    removeEventListener() {},
  };
  for (const [key, value] of Object.entries({
    window,
    document,
    navigator: { connection: {} },
    Image: class {
      constructor() {
        images.push(this);
      }
    },
  }))
    Object.defineProperty(globalThis, key, { configurable: true, value });
  const module = await import(`../src/lib/rexonance-suit-warmup.ts?budget=${pathname}-${hidden}`);
  const cancel = module.scheduleRexonanceSuitWarm();
  const flush = (queue) => {
    const jobs = [...queue.values()];
    queue.clear();
    jobs.forEach((fn) => fn());
  };
  return { images, timers, idles, document, cancel, flush };
}

test("opening never downloads the unrelated suit atlas", async (t) => {
  const f = await suitSchedule(t, "/");
  f.flush(f.timers);
  f.flush(f.idles);
  assert.equal(f.images.length, 0);
  assert.equal(f.timers.size, 0);
  assert.ok(
    REXONANCE_SUIT_ASSETS.reduce(
      (total, src) => total + statSync(new URL(`../public${src}`, import.meta.url)).size,
      0,
    ) > 300_000,
    "the opening keeps more than 300KB of unrelated artwork off its path",
  );
  const gate = readFileSync(new URL("../src/components/load-gate-controller.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(gate, /scheduleRexonanceSuitWarm\(\), \[pathname\]/);
  assert.match(gate, /closest\("\.ws-doors"\)[\s\S]*?scheduleRexonanceSuitWarm\(0\)/);
});

// Owner (2026-11-20): the side menu is Rexonance's other doorway. Without
// the per-page warm-up a menu tap prepared the call cold and the cover came
// 400 ms after the press; the menu's opening now prepares it (its scroller
// hides the link from an IntersectionObserver, so data-open starts it).
test("opening the side menu warms the Rexonance call, and nothing does before", () => {
  const gate = readFileSync(new URL("../src/components/load-gate-controller.tsx", import.meta.url), "utf8");
  const doorway = gate.slice(
    gate.indexOf("// The dedicated doorway is far below"),
    gate.indexOf("// FAR FROM's entry, speculatively"),
  );
  assert.match(doorway, /const panel = link\.closest<HTMLElement>\("\.side-panel"\);/);
  assert.match(doorway, /if \(!panel && !link\.closest\("\.ws-doors"\)\) return;/);
  // Every opening arms a fresh schedule: one made on another page, or
  // aborted by an unrelated go(), must not leave the menu's link cold.
  assert.match(
    doorway,
    /const start = \(\) => \{[\s\S]*?stopSuit\?\.\(\);\s*stopSuit = scheduleRexonanceSuitWarm\(0\);\s*stopPage \?\?= scheduleRexonancePagePreload\(/,
  );
  assert.match(
    doorway,
    /if \(panel\) \{\s*if \(panel\.dataset\.open === "true"\) start\(\);\s*if \(typeof MutationObserver[\s\S]*?new MutationObserver\(\(\) => \{\s*if \(panel\.dataset\.open === "true"\) start\(\);/,
  );
  assert.match(doorway, /attributeFilter: \["data-open"\]/);
  // One start: the suit (its chunk, layers and plan) and the page, cancellable.
  assert.equal(doorway.match(/scheduleRexonanceSuitWarm\(0\)/g)?.length, 1);
  assert.match(doorway, /stopWatch\(\);\s*stopPage\?\.\(\);\s*stopSuit\?\.\(\);/);
});

// 2026-12-24: /library's new wall puts the FAR FROM card in the first window. Its
// call (about 98 KB of script) stays out of the first load: the page's first move
// starts the watch, and a press, a hover or the focus warms it at once.
test("a FAR FROM door in the first window waits for the page's first move", () => {
  const gate = readFileSync(new URL("../src/components/load-gate-controller.tsx", import.meta.url), "utf8");
  const doorway = gate.slice(
    gate.indexOf("// FAR FROM's entry, speculatively"),
    gate.indexOf("export function prepareEntry("),
  );
  assert.match(
    doorway,
    /const watch = \(\) => observer\.observe\(link\);\s*if \(panel \|\| window\.scrollY > 0\) watch\(\);\s*else window\.addEventListener\("scroll", watch, \{ once: true, passive: true \}\);/,
  );
  assert.equal(doorway.match(/observer\.observe\(link\)/g)?.length, 1);
  assert.match(doorway, /window\.removeEventListener\("scroll", watch\);\s*observer\.disconnect\(\);/);
  assert.match(gate, /if \(to === "\/far-from-saga"\) prefetchFarFromEntry\(\);/);
});

test("approaching the World doorway can warm the suit at low priority", async (t) => {
  const f = await suitSchedule(t, "/world");
  assert.equal(f.images.length, 0);
  f.flush(f.timers);
  assert.equal(f.images.length, 0);
  f.flush(f.idles);
  assert.equal(f.images.length, REXONANCE_SUIT_ASSETS.length);
  assert.ok(f.images.every((image) => image.fetchPriority === "low"));
  f.cancel();
});

test("suspended or cancelled idle warmup performs no work", async (t) => {
  const f = await suitSchedule(t, "/dream-chapter");
  f.flush(f.timers);
  f.document.hidden = true;
  f.flush(f.idles);
  assert.equal(f.images.length, 0);
  f.cancel();
  assert.equal(f.idles.size, 0);
  assert.equal(f.timers.size, 0);
});

test("Zeus image is low-priority and is not preloaded on the opening", () => {
  const root = readFileSync(new URL("../src/routes/__root.tsx", import.meta.url), "utf8");
  assert.match(root, /routeId as string\) === "\/"\)[\s\S]*?\? \[\]/);
  assert.match(
    root,
    /href: "\/ciel-button-20261018-360.webp",[\s\S]*?fetchPriority: "low" as const/,
  );
});
