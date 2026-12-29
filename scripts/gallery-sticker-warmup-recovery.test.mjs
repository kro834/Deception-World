import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
const code = ts.transpileModule(
  readFileSync(new URL("../src/lib/gallery-sticker-warmup.ts", import.meta.url), "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS } },
).outputText;
const flush = async () => {
  for (let i = 0; i < 12; i++) await Promise.resolve();
};
function host() {
  const exports = {},
    images = [],
    idle = new Map(),
    timers = new Map(),
    listeners = new Map();
  let next = 0,
    open = false,
    observe,
    disconnected = false;
  const events = {
    addEventListener: (n, f) => listeners.set(n, f),
    removeEventListener: (n) => listeners.delete(n),
  };
  const navigator = { onLine: true, connection: { ...events } };
  const root = { hasAttribute: () => open };
  class Image {
    constructor() {
      images.push(this);
    }
    decode() {
      return new Promise((resolve, reject) => Object.assign(this, { resolve, reject }));
    }
  }
  const window = {
    document: { documentElement: root, ...events },
    requestIdleCallback: (fn) => {
      idle.set(++next, fn);
      return next;
    },
    cancelIdleCallback: (id) => idle.delete(id),
    setTimeout: (fn, ms) => {
      timers.set(++next, { fn, ms });
      return next;
    },
    clearTimeout: (id) => timers.delete(id),
    ...events,
  };
  runInNewContext(code, {
    exports,
    Image,
    window,
    navigator,
    document: window.document,
    MutationObserver: class {
      constructor(fn) {
        observe = fn;
      }
      observe() {}
      disconnect() {
        disconnected = true;
      }
    },
  });
  return {
    exports,
    images,
    navigator,
    document: window.document,
    idle,
    timers,
    listeners,
    get disconnected() {
      return disconnected;
    },
    menu(value) {
      open = value;
      observe();
    },
    run() {
      for (const fn of idle.values()) fn();
      idle.clear();
    },
  };
}
test("failed stickers retry on the next opening while decoded and pending sources remain deduplicated", async () => {
  const h = host();
  h.exports.scheduleGalleryStickerWarmup(["a", "b"]);
  assert.equal(h.images.length, 0);
  h.menu(true);
  h.run();
  assert.equal(h.images.length, 2);
  h.menu(true);
  h.run();
  assert.equal(h.images.length, 2);
  h.images[0].resolve();
  h.images[1].reject(Error("offline"));
  await flush();
  h.menu(false);
  h.menu(true);
  h.run();
  assert.equal(h.images.length, 3);
  assert.equal(h.images[2].src, "b");
  h.images[2].resolve();
  await flush();
  h.menu(true);
  h.run();
  assert.equal(h.images.length, 3);
});
test("offline and restricted connections can recover without remounting; closing or disposing prevents idle work", () => {
  const h = host();
  h.navigator.onLine = false;
  const stop = h.exports.scheduleGalleryStickerWarmup(["a"]);
  h.menu(true);
  h.run();
  assert.equal(h.images.length, 0);
  h.navigator.onLine = true;
  h.listeners.get("online")();
  h.run();
  assert.equal(h.images.length, 1);
  h.menu(false);
  h.menu(true);
  h.menu(false);
  h.run();
  assert.equal(h.images.length, 1);
  stop();
  assert.equal(h.disconnected, true);
  assert.equal(h.listeners.size, 0);
  h.menu(true);
  h.run();
  assert.equal(h.images.length, 1);
  const restricted = host();
  restricted.navigator.connection.saveData = true;
  restricted.exports.scheduleGalleryStickerWarmup(["a"]);
  restricted.menu(true);
  restricted.run();
  assert.equal(restricted.images.length, 0);
  restricted.navigator.connection.saveData = false;
  restricted.menu(false);
  restricted.menu(true);
  restricted.run();
  assert.equal(restricted.images.length, 1);
});

test("reconnection retries only the late failures from a parallel sticker batch", async () => {
  const h = host();
  const stop = h.exports.scheduleGalleryStickerWarmup(["a", "b", "c", "d", "e"]);
  h.menu(true);
  h.run();
  assert.equal(h.images.length, 3);

  h.navigator.onLine = false;
  h.navigator.onLine = true;
  h.listeners.get("online")();
  h.run();
  assert.equal(h.images.length, 3, "reconnection joins the in-flight batch");

  h.images[0].reject(Error("late offline failure"));
  h.images[1].resolve();
  h.images[2].reject(Error("late offline failure"));
  await flush();
  h.run();
  assert.deepEqual(h.images.slice(3).map((image) => image.src), ["d", "e", "a"]);
  assert.equal(h.timers.size, 3, "the retries share the existing three slots");

  h.images[3].resolve();
  h.images[4].resolve();
  h.images[5].reject(Error("still unavailable"));
  await flush();
  h.run();
  assert.deepEqual(h.images.slice(6).map((image) => image.src), ["c"]);
  h.images[6].resolve();
  await flush();
  h.run();
  assert.equal(h.images.length, 7, "no repeat retry or duplicate successful decode");
  stop();
  assert.equal(h.timers.size, 0);
  assert.equal(h.listeners.size, 0);
});

test("closing the menu after reconnection pauses retries for the old batch", async () => {
  const h = host();
  const stop = h.exports.scheduleGalleryStickerWarmup(["a", "b", "c", "d"]);
  h.menu(true);
  h.run();
  h.navigator.onLine = false;
  h.navigator.onLine = true;
  h.listeners.get("online")();
  h.run();
  h.menu(false);
  h.images[0].reject(Error("late offline failure"));
  h.images[1].resolve();
  h.images[2].resolve();
  await flush();
  h.run();
  assert.equal(h.images.length, 3);

  h.menu(true);
  h.run();
  assert.deepEqual(h.images.slice(3).map((image) => image.src), ["d", "a"]);
  stop();
  assert.equal(h.timers.size, 0);
  assert.equal(h.idle.size, 0);
});

test("a stuck sticker batch releases all three slots and ignores a late decode from the expired request", async () => {
  const h = host();
  const stop = h.exports.scheduleGalleryStickerWarmup(["a", "b", "c", "d", "e"]);
  h.menu(true);
  h.run();
  assert.equal(h.images.length, 3);
  assert.equal(h.timers.size, 3);
  for (const { fn } of [...h.timers.values()]) fn();
  await flush();
  h.run();
  assert.deepEqual(h.images.slice(3).map((image) => image.src), ["d", "e"]);
  h.images[3].resolve();
  h.images[4].resolve();
  await flush();
  h.menu(false);
  h.menu(true);
  h.run();
  assert.deepEqual(h.images.slice(5).map((image) => image.src), ["a", "b", "c"]);
  for (const img of h.images.slice(0, 3)) img.resolve();
  await flush();
  h.images[5].reject(Error("new request failed"));
  h.images[6].resolve();
  h.images[7].resolve();
  await flush();
  h.menu(false);
  h.menu(true);
  h.run();
  assert.equal(h.images.length, 9);
  assert.equal(h.images.at(-1).src, "a", "old success cannot replace a failed new request");
  stop();
  assert.equal(h.timers.size, 0);
  assert.equal(h.listeners.size, 0);
});

for (const condition of ["offline", "saveData", "2g", "hidden"]) {
  test(`a switch to ${condition} during decode suspends subsequent gallery sticker requests`, async () => {
    const h = host();
    const stop = h.exports.scheduleGalleryStickerWarmup(["a", "b", "c", "d", "e"]);
    h.menu(true);
    h.run();
    assert.equal(h.images.length, 3);
    const toggle = (on) => {
      if (condition === "offline") h.navigator.onLine = !on;
      if (condition === "hidden") h.document.hidden = on;
      if (condition === "saveData") h.navigator.connection.saveData = on;
      if (condition === "2g") h.navigator.connection.effectiveType = on ? "slow-2g" : "4g";
    };
    toggle(true);
    for (const img of h.images) img.resolve();
    await flush();
    h.run();
    assert.equal(h.images.length, 3, "do not consume the rest of the queue");
    toggle(false);
    h.listeners.get(condition === "offline" ? "online" : condition === "hidden" ? "visibilitychange" : "change")();
    h.run();
    assert.deepEqual(h.images.slice(3).map((image) => image.src), ["d", "e"]);
    stop();
    assert.equal(h.idle.size, 0);
    assert.equal(h.timers.size, 0);
    assert.equal(h.listeners.size, 0);
  });
}

test("link-speed notifications alone cannot put a failed sticker into an automatic retry loop", async () => {
  const h = host();
  const stop = h.exports.scheduleGalleryStickerWarmup(["a"]);
  h.menu(true);
  h.run();
  h.images[0].reject(Error("not found"));
  await flush();
  h.listeners.get("change")();
  h.run();
  assert.equal(h.images.length, 1);
  h.menu(false);
  h.menu(true);
  h.run();
  assert.equal(h.images.length, 2);
  stop();
});

test("closing the menu pauses the untouched queue without cancelling in-flight stickers", async () => {
  const h = host();
  const stop = h.exports.scheduleGalleryStickerWarmup(["a", "b", "c", "d", "e"]);
  h.menu(true);
  h.run();
  h.images[0].resolve();
  await flush();
  assert.equal(h.idle.size, 1);
  h.menu(false);
  h.images[1].resolve();
  await flush();
  h.run();
  assert.equal(h.images.length, 3);
  assert.equal(h.timers.size, 1, "retain the last in-flight request");
  h.menu(true);
  h.run();
  assert.deepEqual(h.images.map((image) => image.src), ["a", "b", "c", "d", "e"]);
  assert.equal(h.timers.size, 3);
  stop();
  for (const img of h.images) img.resolve();
  await flush();
  h.run();
  assert.equal(h.timers.size, 0);
  assert.equal(h.idle.size, 0);
});
