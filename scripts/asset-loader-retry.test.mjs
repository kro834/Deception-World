import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { ASSET_REQUEST_TIMEOUT_MS, assetsWarmed, preloadAssets } from "../src/lib/asset-loader.ts";

const source = readFileSync(new URL("../src/lib/asset-loader.ts", import.meta.url), "utf8");

test("resource timing entries cannot mark an asset as warmed", () => {
  assert.doesNotMatch(source, /performance\.getEntriesByName|browserHasAsset/);
});

test("a failed request is not warmed and can be retried", async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  const url = "/asset-loader-request-retry.bin?case=request";
  let fetchCalls = 0;
  globalThis.fetch = async () => {
    fetchCalls += 1;
    throw new Error("temporary network failure");
  };

  await preloadAssets([url], () => undefined);
  assert.equal(assetsWarmed([url]), false);

  await preloadAssets([url], () => undefined);
  assert.equal(fetchCalls, 2);
  assert.equal(assetsWarmed([url]), false);
});

test("images use one native request and warm only after successful decode", async (t) => {
  const originalFetch = globalThis.fetch;
  const hadImage = Object.hasOwn(globalThis, "Image");
  const originalImage = globalThis.Image;
  t.after(() => {
    globalThis.fetch = originalFetch;
    if (hadImage) globalThis.Image = originalImage;
    else delete globalThis.Image;
  });

  const url = "/asset-loader-decode-retry.webp?case=decode";
  let fetchCalls = 0;
  let decodeCalls = 0;
  let decodeSucceeds = false;

  class FakeImage {
    decoding = "auto";
    naturalWidth = 0;
    src = "";

    async decode() {
      decodeCalls += 1;
      if (!decodeSucceeds) throw new Error("temporary decode failure");
      this.naturalWidth = 32;
    }
  }

  globalThis.Image = FakeImage;
  globalThis.fetch = async () => {
    fetchCalls += 1;
    return new Response(new Uint8Array([1, 2, 3]), {
      status: 200,
      headers: { "content-length": "3" },
    });
  };

  await preloadAssets([url], () => undefined);
  assert.equal(assetsWarmed([url]), false);

  decodeSucceeds = true;
  await preloadAssets([url], () => undefined);
  assert.equal(assetsWarmed([url]), true);

  await preloadAssets([url], () => undefined);
  assert.equal(fetchCalls, 0, "native image loading must not duplicate a fetch request");
  assert.equal(decodeCalls, 2);
});

test("concurrent image warmups share one native decode", async (t) => {
  const hadImage = Object.hasOwn(globalThis, "Image");
  const originalImage = globalThis.Image;
  t.after(() => {
    if (hadImage) globalThis.Image = originalImage;
    else delete globalThis.Image;
  });
  let decodeCalls = 0;
  globalThis.Image = class {
    naturalWidth = 32;
    async decode() {
      decodeCalls += 1;
      await Promise.resolve();
    }
  };
  const url = "/asset-loader-shared-native.webp";
  await Promise.all([preloadAssets([url], () => undefined), preloadAssets([url], () => undefined)]);
  assert.equal(decodeCalls, 1);
  assert.equal(assetsWarmed([url]), true);
});

test("revisioned URLs retain independent ready and in-flight identities", async (t) => {
  const originalImage = globalThis.Image;
  t.after(() => {
    if (originalImage) globalThis.Image = originalImage;
    else delete globalThis.Image;
  });
  let decodes = 0;
  globalThis.Image = class {
    naturalWidth = 32;
    async decode() {
      decodes += 1;
    }
  };
  const v1 = "/revision-test.webp?v=1";
  const v2 = "/revision-test.webp?v=2";
  await preloadAssets([v1], () => {});
  assert.equal(assetsWarmed([v2]), false);
  await preloadAssets([v2], () => {});
  await Promise.all([3, 4].map((v) => preloadAssets([`/revision-test.webp?v=${v}`], () => {})));
  assert.equal(decodes, 4);
});

for (const kind of ["decode", "image-events", "fetch", "stream"]) {
  test(`a stalled ${kind} settles, stays unwarmed, and can be retried`, async (t) => {
    const originalImage = globalThis.Image;
    const originalFetch = globalThis.fetch;
    t.after(() => {
      if (originalImage) globalThis.Image = originalImage;
      else delete globalThis.Image;
      globalThis.fetch = originalFetch;
    });
    t.mock.timers.enable({ apis: ["setTimeout"] });
    let cancelled = false;
    let calls = 0;
    let succeed = false;
    const url = `/deadline-${kind}.${kind.startsWith("image") || kind === "decode" ? "webp" : "bin"}`;
    if (kind === "decode" || kind === "image-events") {
      globalThis.Image = class {
        naturalWidth = 32;
        onload = null;
        decode =
          kind === "decode"
            ? () => {
                calls += 1;
                return succeed ? Promise.resolve() : new Promise(() => {});
              }
            : undefined;
        set src(value) {
          if (kind === "image-events") {
            calls += 1;
            if (succeed) this.onload?.();
          }
        }
        removeAttribute() {
          cancelled = true;
        }
      };
    } else {
      delete globalThis.Image;
      globalThis.fetch = async (_url, options) => {
        calls += 1;
        options.signal.addEventListener("abort", () => {
          cancelled = true;
        });
        if (succeed) return new Response(new Uint8Array([1]));
        if (kind === "fetch") return new Promise(() => {});
        return new Response(
          new ReadableStream({
            pull() {
              return new Promise(() => {});
            },
          }),
        );
      };
    }
    const pending = preloadAssets([url], () => {});
    // Let both fetch headers and reader/decode setup run before advancing time.
    for (let i = 0; i < 8; i += 1) await Promise.resolve();
    t.mock.timers.tick(ASSET_REQUEST_TIMEOUT_MS + 1);
    await pending;
    assert.equal(cancelled, true);
    assert.equal(assetsWarmed([url]), false);
    succeed = true;
    await preloadAssets([url], () => {});
    assert.equal(calls, 2);
    assert.equal(assetsWarmed([url]), true);
  });
}

async function queueFixture(t) {
  const saved = Object.getOwnPropertyDescriptor(globalThis, "Image");
  const started = [];
  const progress = new Map();
  const pending = new Map();
  const flush = async () => { for (let i = 0; i < 20; ++i) await Promise.resolve(); };
  class Image {
    naturalWidth = 64;
    decode() {
      started.push([this.src, this.fetchPriority]);
      return new Promise((resolve, reject) => pending.set(this.src, { resolve, reject }));
    }
  }
  Object.defineProperty(globalThis, "Image", { configurable: true, value: Image });
  const loader = await import(`../src/lib/asset-loader.ts?queue=${encodeURIComponent(t.name)}`);
  const load = (name, priority = "low") => {
    const updates = [];
    progress.set(name, updates);
    return loader.preloadAssets([name + ".webp"], (n) => updates.push(n), priority);
  };
  const finish = async (...names) => {
    for (const name of names) {
      const key = name + ".webp";
      pending.get(key)?.resolve();
      pending.delete(key);
    }
    await flush();
  };
  t.after(async () => {
    while (pending.size) await finish(...[...pending.keys()].map((key) => key.slice(0, -5)));
    if (saved) Object.defineProperty(globalThis, "Image", saved);
    else delete globalThis.Image;
  });
  return { load, finish, flush, started, progress, pending, promote: loader.promoteQueuedAsset };
}

test("a pressed link takes an available foreground slot even when it was queued on hover", async (t) => {
  const f = await queueFixture(t);
  const work = [f.load("a"), f.load("b"), f.load("c"), f.load("d")];
  await f.flush();
  assert.equal(f.started.length, 2, "preserve the two speculative slots");
  work.push(f.load("d", "high"));
  await f.flush();
  assert.deepEqual(f.started.at(-1), ["d.webp", "high"]);
  await f.finish("d", "a");
  assert.deepEqual(f.started.at(-1), ["c.webp", "low"]);
  await f.finish("b", "c");
  await Promise.all(work);
  assert.equal(f.started.length, 4, "one request for each distinct file");
  for (const updates of f.progress.values()) assert.equal(updates.at(-1), 100);
});

test("queued duplicates share their slot and cannot block a different destination", async (t) => {
  const f = await queueFixture(t);
  const work = ["a", "b", "c", "d", "e", "e", "e", "f"].map((name) => f.load(name, "high"));
  await f.flush();
  assert.equal(f.started.length, 4);
  await f.finish("a", "b");
  assert.deepEqual(f.started.slice(-2), [["e.webp", "high"], ["f.webp", "high"]]);
  await f.finish("c", "d", "e", "f");
  await Promise.all(work);
  assert.equal(f.started.length, 6);
});

test("a direct choice overtakes queued automatic warmups without interrupting a started request", async (t) => {
  const f = await queueFixture(t);
  const work = ["a", "b", "c", "d", "auto"].map((name) => f.load(name, "auto"));
  work.push(f.load("tap", "high"));
  await f.flush();
  await f.finish("a");
  assert.deepEqual(f.started.at(-1), ["tap.webp", "high"]);
  await f.finish("tap");
  assert.deepEqual(f.started.at(-1), ["auto.webp", "auto"]);
  await f.finish("b", "c", "d", "auto");
  await Promise.all(work);
});

test("a deck press promotes a reserved URL without starting unsolicited or duplicate work", async (t) => {
  const f = await queueFixture(t);
  const work = [f.load("a"), f.load("b"), f.load("c"), f.load("d")];
  await f.flush();
  f.promote("never-requested.webp");
  f.promote("a.webp");
  f.promote("d.webp");
  f.promote("d.webp");
  await f.flush();
  assert.deepEqual(f.started, [["a.webp", "low"], ["b.webp", "low"], ["d.webp", "high"]]);
  await f.finish("a", "b", "d");
  await f.finish("c");
  await Promise.all(work);
  assert.equal(f.started.length, 4);
});

for (const limit of ["offline", "saveData", "2g", "hidden"]) {
  test(`a queued low-priority warm-up rechecks ${limit} before taking a slot`, async (t) => {
    const f = await queueFixture(t);
    const connection = { saveData: false, effectiveType: "4g" };
    const navigator = { onLine: true, connection };
    const document = { hidden: false };
    for (const [key, value] of Object.entries({ navigator, document })) {
      const before = Object.getOwnPropertyDescriptor(globalThis, key);
      Object.defineProperty(globalThis, key, { configurable: true, value });
      t.after(() => {
        if (before) Object.defineProperty(globalThis, key, before);
        else delete globalThis[key];
      });
    }
    const work = ["a", "b", "c", "d", "e"].map((name) => f.load(name));
    await f.flush();
    assert.equal(f.started.length, 2);
    if (limit === "offline") navigator.onLine = false;
    if (limit === "saveData") connection.saveData = true;
    if (limit === "2g") connection.effectiveType = "2g";
    if (limit === "hidden") document.hidden = true;
    work.push(f.load("d", "high"));
    await f.flush(); // let the promoted decoder reserve its pending promise
    await f.finish("a", "b", "d");
    assert.deepEqual(f.started, [["a.webp", "low"], ["b.webp", "low"], ["d.webp", "high"]]);
    await Promise.all(work);
    for (const updates of f.progress.values()) assert.equal(updates.at(-1), 100);
    Object.assign(connection, { saveData: false, effectiveType: "4g" });
    navigator.onLine = true;
    document.hidden = false;
    const next = [f.load("c"), f.load("d"), f.load("e")];
    await f.flush();
    assert.deepEqual(f.started.slice(3), [["c.webp", "low"], ["e.webp", "low"]]);
    await f.finish("c", "e");
    await Promise.all(next);
  });
}
