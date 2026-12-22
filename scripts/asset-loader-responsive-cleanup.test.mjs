import assert from "node:assert/strict";
import test from "node:test";
import { REXONANCE_SITE_ARTWORK } from "../src/lib/rexonance-site-artwork.ts";

const source = "/rexonance-p14-core.jpg";
const selected = "https://example.test/rexonance-p14-core-delivery-960.webp";

async function fixture(t, mode) {
  const original = Object.getOwnPropertyDescriptor(globalThis, "Image");
  t.after(() => {
    if (original) Object.defineProperty(globalThis, "Image", original);
    else delete globalThis.Image;
  });
  const images = [];
  let finishDecode;
  class Image {
    constructor() {
      this.attributes = new Map();
      this.removed = [];
      this.srcAssignments = [];
      this.decodes = 0;
      if (mode === "network" || mode === "source-error") this.complete = false;
      if (mode === "cached") this.complete = true;
      this.naturalWidth = 1000;
      if (mode === "events") this.decode = undefined;
      images.push(this);
    }
    set sizes(value) {
      this.attributes.set("sizes", value);
    }
    get sizes() {
      return this.attributes.get("sizes") || "";
    }
    set srcset(value) {
      this.attributes.set("srcset", value);
    }
    get srcset() {
      return this.attributes.get("srcset") || "";
    }
    set src(value) {
      this.srcAssignments.push(value);
      this.attributes.set("src", value);
      if (mode === "events") queueMicrotask(() => this.onload?.());
      if (mode === "source-error") this.onerror?.();
      if (mode === "cached") queueMicrotask(() => this.onload?.());
    }
    get src() {
      return this.attributes.get("src") || "";
    }
    // Removing srcset can change currentSrc; the loader must preserve the
    // selected file first, rather than capture its fallback after cleanup.
    get currentSrc() {
      return this.srcset ? selected : this.src;
    }
    removeAttribute(name) {
      this.removed.push(name);
      if (name === "srcset") this.srcAtSetRemoval = this.src;
      this.attributes.delete(name);
    }
    decode() {
      this.decodes++;
      if (mode === "sync-throw") throw new Error("decoder threw before returning a promise");
      if (mode === "failure") return Promise.reject(new Error("decoder failed"));
      if (mode === "pending" || mode === "cached")
        return new Promise((resolve) => {
          finishDecode = resolve;
        });
      return Promise.resolve();
    }
  }
  Object.defineProperty(globalThis, "Image", { configurable: true, value: Image });
  const loader = await import(`../src/lib/asset-loader.ts?responsive-cleanup=${mode}`);
  return { loader, images, finishDecode: () => finishDecode() };
}

test("a slow response is never decoded before load, even when its natural width is known", async (t) => {
  const f = await fixture(t, "network");
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const start = async () => {
    const pending = f.loader.preloadAssets([source], () => {});
    await new Promise((resolve) => setImmediate(resolve));
    return { image: f.images.at(-1), pending };
  };
  const first = await start();
  const lateLoad = first.image.onload;
  assert.equal(first.image.decodes, 0);
  assert.equal(f.loader.warmedSource(source), selected, "the cover can use the in-flight candidate");
  assert.equal(f.loader.assetsWarmed([source]), false);
  t.mock.timers.tick(f.loader.ASSET_REQUEST_TIMEOUT_MS);
  await first.pending;
  assert.deepEqual(first.image.srcAssignments, [source, ""], "end the native request explicitly");
  assert.equal(first.image.srcAtSetRemoval, "", "never expose the fallback when dropping srcset");
  assert.equal(first.image.srcset, "");
  assert.equal(first.image.sizes, "");
  assert.equal(first.image.onload, null);
  assert.equal(first.image.onerror, null);
  assert.equal(f.loader.warmedSource(source), source);
  const retry = await start();
  lateLoad();
  assert.notEqual(first.image, retry.image);
  assert.equal(first.image.decodes, 0, "the retired load cannot start a decode");
  assert.equal(retry.image.decodes, 0);
  assert.equal(f.loader.warmedSource(source), selected);
  retry.image.complete = true;
  retry.image.onload();
  await retry.pending;
  assert.equal(retry.image.decodes, 1);
  assert.equal(retry.image.srcAtSetRemoval, selected);
  assert.equal(f.loader.assetsWarmed([source]), true);
});

test("a complete cached candidate and its load event share one decode", async (t) => {
  const f = await fixture(t, "cached");
  const pending = f.loader.preloadAssets([source], () => {});
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(f.images[0].decodes, 1);
  assert.equal(f.loader.assetsWarmed([source]), false, "decode must finish before delivery");
  f.finishDecode();
  await pending;
  assert.equal(f.images[0].decodes, 1);
  assert.equal(f.loader.warmedSource(source), selected);
  assert.equal(f.loader.assetsWarmed([source]), true);
});

test("an error during source assignment cannot register a stale candidate", async (t) => {
  const f = await fixture(t, "source-error");
  await f.loader.preloadAssets([source], () => {});
  assert.equal(f.images[0].decodes, 0);
  assert.equal(f.loader.warmedSource(source), source);
  assert.equal(f.loader.assetsWarmed([source]), false);
});

for (const mode of ["decode", "events"]) {
  test(`a successful ${mode} warm-up releases viewport attributes but retains its chosen file`, async (t) => {
    const f = await fixture(t, mode);
    await f.loader.preloadAssets([source], () => {});
    const image = f.images[0];
    assert.deepEqual(
      image.removed,
      ["srcset", "sizes"],
      "drop responsive selection while retaining the decoded source",
    );
    assert.equal(image.sizes, "");
    assert.equal(image.srcset, "");
    assert.equal(image.src, selected, "pin the decoded candidate, never the original fallback");
    assert.deepEqual(image.srcAssignments, [source, selected]);
    assert.equal(image.onload, null);
    assert.equal(image.onerror, null);
    assert.equal(f.loader.assetsWarmed([source]), true);
    assert.equal(
      f.loader.warmedSource(source),
      selected,
      "the URL is saved before currentSrc changes",
    );
    await f.loader.preloadAssets([source], () => {});
    assert.equal(f.images.length, 1, "the response remains warmed and is not fetched again");
  });
}

test("a failed warm-up also releases responsive attributes without claiming a warmed source", async (t) => {
  const f = await fixture(t, "failure");
  await f.loader.preloadAssets([source], () => {});
  assert.deepEqual(f.images[0].removed, ["src", "srcset", "sizes"]);
  assert.equal(f.images[0].src, "");
  assert.equal(f.loader.assetsWarmed([source]), false);
  assert.equal(f.loader.warmedSource(source), source);
});

test("a synchronous decoder failure releases its candidate and remains retryable", async (t) => {
  const f = await fixture(t, "sync-throw");
  for (let attempt = 0; attempt < 2; attempt += 1) {
    await f.loader.preloadAssets([source], () => {});
    const image = f.images[attempt];
    assert.deepEqual(image.removed, ["src", "srcset", "sizes"]);
    assert.equal(image.onload, null);
    assert.equal(image.onerror, null);
    assert.equal(f.loader.assetsWarmed([source]), false);
    assert.equal(f.loader.warmedSource(source), source, "a failed candidate cannot feed the entry cover");
  }
  assert.equal(f.images.length, 2, "failure releases the shared in-flight request for retry");
});

test("a cancelled decode releases all request attributes and cannot record a late success", async (t) => {
  const f = await fixture(t, "pending");
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const pending = f.loader.preloadAssets([source], () => {});
  for (let index = 0; index < 5; index += 1) await Promise.resolve();
  t.mock.timers.tick(f.loader.ASSET_REQUEST_TIMEOUT_MS + 1);
  await pending;
  assert.deepEqual(f.images[0].removed, ["src", "srcset", "sizes"]);
  assert.equal(f.images[0].src, "");
  f.finishDecode();
  await Promise.resolve();
  assert.deepEqual(f.images[0].removed, ["src", "srcset", "sizes"]);
  assert.deepEqual(
    f.images[0].srcAssignments,
    [source],
    "late decode cannot restart an image request",
  );
  assert.equal(f.loader.assetsWarmed([source]), false);
  assert.equal(f.loader.warmedSource(source), source);
});

for (const mode of ["decode", "events", "failure"]) {
  test(`the Rexonance handoff owns just its successful candidate until arrival: ${mode}`, async (t) => {
    const f = await fixture(t, mode);
    const { standard } = REXONANCE_SITE_ARTWORK;
    await f.loader.preloadAssets([standard], () => {}, "low");
    const [image] = f.images;
    assert.equal(image.sizes, "");
    assert.equal(image.srcset, "", "no responsive listener survives a resize");
    assert.equal(f.loader.assetsWarmed([standard]), mode !== "failure");
    assert.equal(f.loader.releaseRexonanceHero(), mode !== "failure");
    assert.equal(f.loader.releaseRexonanceHero(), false, "the handoff releases once");
    if (mode !== "failure") {
      assert.equal(f.loader.warmedSource(standard), selected);
      await f.loader.preloadAssets([standard], () => {}, "high");
      assert.equal(f.images.length, 1, "no second loader request on the press");
    }
  });
}

test("the visible hero can finish before the background decoder without a late hold", async (t) => {
  const f = await fixture(t, "pending");
  const { standard } = REXONANCE_SITE_ARTWORK;
  const job = f.loader.preloadAssets([standard], () => {}, "low");
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(f.images.length, 1);
  assert.equal(f.loader.releaseRexonanceHero(), true);
  f.finishDecode();
  await job;
  assert.equal(f.loader.releaseRexonanceHero(), false);
  assert.equal(f.loader.warmedSource(standard), selected);
});
