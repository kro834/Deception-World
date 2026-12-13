import assert from "node:assert/strict";
import test from "node:test";
import { createReadyPosterLoader } from "../src/lib/ready-poster-loader.js";

function harness({
  supportsDecode = true,
  cached = false,
  prepare = (image, source) => { image.src = source; },
} = {}) {
  const images = [];
  const timers = new Map();
  let timerId = 0;
  class PosterImage extends EventTarget {
    complete = cached;
    naturalWidth = cached ? 1000 : 0;
    decodeCalls = 0;
    removed = [];
    constructor() {
      super();
      images.push(this);
      this.decoded = new Promise((resolve, reject) => {
        this.resolve = resolve;
        this.reject = reject;
      });
      if (!supportsDecode) this.decode = undefined;
    }
    decode() {
      this.decodeCalls++;
      return this.decoded;
    }
    removeAttribute(name) {
      this.removed.push(name);
      this[name] = "";
    }
    load() {
      this.complete = true;
      this.naturalWidth = 1000;
      this.dispatchEvent(new Event("load"));
    }
  }
  const loader = createReadyPosterLoader(prepare, {
    ImageClass: PosterImage,
    clock: {
      setTimeout: (callback) => { timers.set(++timerId, callback); return timerId; },
      clearTimeout: (id) => timers.delete(id),
    },
  });
  return { loader, images, timers };
}

test("poster requests share in-flight work and promote preload priority", async () => {
  const { loader, images, timers } = harness();
  const first = loader.load("poster", "low");
  const second = loader.load("poster", "high");
  assert.equal(first, second);
  assert.equal(images.length, 1);
  assert.equal(images[0].fetchPriority, "high");
  let settled = false;
  first.then(() => { settled = true; });
  images[0].load();
  await Promise.resolve();
  assert.equal(settled, false, "network completion alone must not publish the image");
  images[0].resolve();
  assert.equal(await first, true);
  assert.equal(timers.size, 0);
});

test("a failed poster remains retryable and never reports ready", async () => {
  const { loader, images } = harness();
  const first = loader.load("poster");
  images[0].dispatchEvent(new Event("error"));
  assert.equal(await first, false);
  const retry = loader.load("poster");
  assert.equal(images.length, 2);
  images[1].load();
  images[1].resolve();
  assert.equal(await retry, true);
});

test("a stalled request has a deadline; late decode cannot change its result", async () => {
  const { loader, images, timers } = harness();
  const request = loader.load("poster");
  images[0].load();
  [...timers.values()][0]();
  assert.equal(await request, false);
  images[0].resolve();
  assert.equal(await request, false);
  assert.equal(timers.size, 0);
});

test("route disposal settles every request and releases its deadline", async () => {
  const { loader, images, timers } = harness();
  const requests = [loader.load("one"), loader.load("two")];
  images[0].load();
  loader.dispose();
  assert.deepEqual(await Promise.all(requests), [false, false]);
  assert.equal(timers.size, 0);
  images[0].resolve();
  assert.equal(await loader.load("three"), false);
  assert.equal(images.length, 2);
});

test("the load event is a safe fallback where decode is unavailable", async () => {
  const { loader, images } = harness({ supportsDecode: false });
  const request = loader.load("poster");
  images[0].load();
  assert.equal(await request, true);
});

test("cached images are still decoded before becoming eligible", async () => {
  const { loader, images } = harness({ cached: true });
  const request = loader.load("poster");
  images[0].resolve();
  assert.equal(await request, true);
});

test("decode rejection only falls back to a fully loaded, nonempty image", async () => {
  const { loader, images } = harness();
  const request = loader.load("poster");
  images[0].load();
  images[0].naturalWidth = 0;
  images[0].reject(new Error("decode failed"));
  assert.equal(await request, false);
});

function responsivePoster(image, source) {
  image.sizes = "75vw";
  image.srcset = "/poster-480.webp 480w, /poster-720.webp 720w";
  image.src = source;
  image.currentSrc = "https://example.test/poster-480.webp";
}

test("a cached poster gets one decode and keeps the exact candidate without viewport listeners", async () => {
  const { loader, images, timers } = harness({ cached: true, prepare: responsivePoster });
  const request = loader.load("/full.webp");
  const [image] = images;
  image.load(); // A cache hit can still deliver its load event after the complete check.
  assert.equal(image.decodeCalls, 1);
  image.resolve();
  assert.equal(await request, true);
  assert.equal(image.src, "https://example.test/poster-480.webp");
  assert.deepEqual(image.removed, ["srcset", "sizes"]);
  assert.equal(timers.size, 0);
});

for (const outcome of ["resolve", "reject"]) {
  test(`a stale decode cannot publish the replacement candidate on ${outcome}`, async () => {
    const { loader, images } = harness({ prepare: responsivePoster });
    const request = loader.load("/full.webp");
    const [image] = images;
    image.load();
    let settled = false;
    request.then(() => { settled = true; });
    image.currentSrc = "https://example.test/poster-720.webp";
    image.complete = false;
    image[outcome]();
    await Promise.resolve();
    await Promise.resolve();
    assert.equal(settled, false);
    let nextReady;
    image.decoded = new Promise((resolve) => { nextReady = resolve; });
    image.load();
    assert.equal(image.decodeCalls, 2);
    assert.equal(settled, false);
    nextReady();
    assert.equal(await request, true);
    assert.equal(image.src, image.currentSrc);
  });
}

test("a newer load can finish before a superseded decode, even if it rejects later", async () => {
  const { loader, images } = harness({ prepare: responsivePoster });
  const request = loader.load("/full.webp");
  const [image] = images;
  image.load();
  image.currentSrc = "https://example.test/poster-720.webp";
  image.decoded = Promise.resolve();
  image.load();
  assert.equal(image.decodeCalls, 2);
  assert.equal(await request, true);
  image.reject(new Error("stale"));
  await Promise.resolve();
  assert.equal(image.src, image.currentSrc);
  assert.deepEqual(image.removed, ["srcset", "sizes"]);
});

for (const reason of ["error", "timeout", "dispose"]) {
  test(`a poster ${reason} releases responsive candidates without starting the fallback`, async () => {
    const { loader, images, timers } = harness({ prepare: responsivePoster });
    const request = loader.load("/full.webp");
    const [image] = images;
    if (reason === "error") image.dispatchEvent(new Event("error"));
    if (reason === "timeout") [...timers.values()][0]();
    if (reason === "dispose") loader.dispose();
    assert.equal(await request, false);
    assert.equal(timers.size, 0);
    assert.equal(image.src, "");
    assert.equal(image.srcset, "");
    assert.equal(image.sizes, "");
    image.load();
    assert.equal(image.decodeCalls, 0);
  });
}

test("a synchronous decoder exception releases the request and permits a fresh attempt", async () => {
  const { loader, images, timers } = harness({
    cached: true,
    prepare(image, source) {
      responsivePoster(image, source);
      if (images.length === 1) image.decode = () => { throw new Error("decoder unavailable"); };
    },
  });
  assert.equal(await loader.load("/full.webp"), false);
  assert.equal(timers.size, 0);
  assert.equal(images[0].srcset, "");
  const retry = loader.load("/full.webp");
  images[1].resolve();
  assert.equal(await retry, true);
});
