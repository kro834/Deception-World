import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";

const source = readFileSync(new URL("./saga-cinema-data.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText;

function fakeClock() {
  let nextId = 0;
  const scheduled = new Map();
  const cleared = [];
  return {
    scheduled,
    cleared,
    setTimeout(callback, delay) {
      const id = ++nextId;
      scheduled.set(id, { callback, delay });
      return id;
    },
    clearTimeout(id) {
      cleared.push(id);
      scheduled.delete(id);
    },
    fire(id) {
      const timer = scheduled.get(id);
      assert.ok(timer, `timer ${id} should be scheduled`);
      scheduled.delete(id);
      timer.callback();
    },
  };
}

function fixture({ decoded = true, width = 853, legacy = false, stalled = false, clock = fakeClock() } = {}) {
  const images = [];
  class Image {
    decodes = 0;
    constructor() {
      this.naturalWidth = width;
      images.push(this);
      if (legacy) this.decode = undefined;
    }
    set src(value) {
      this.source = value;
      if (!stalled) queueMicrotask(() => (legacy && !decoded ? this.onerror() : this.onload()));
    }
    decode() {
      this.decodes++;
      return decoded ? Promise.resolve() : Promise.reject(new Error("Offline"));
    }
  }
  const exports = {};
  runInNewContext(compiled, {
    exports,
    Image,
    Promise,
    queueMicrotask,
    setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout,
  });
  return { ...exports, images, clock };
}

test("chapter wrapping stays valid across either end and large repeated navigation", () => {
  const data = fixture();
  for (const [input, output] of [
    [-1, 3],
    [4, 0],
    [-9, 3],
    [13, 1],
    [0, 0],
  ]) {
    assert.equal(data.cinemaWrap(input), output);
  }
});

test("chapter labels, full poster alternatives and downloads share the supplied film identity", () => {
  const data = fixture();
  const expected = [
    ["邂逅", "KAIKŌ", "第一部", "kaiko"],
    ["覚醒", "KAKUSEI", "第二部", "kakusei"],
    ["激情", "GEKIJŌ", "第三部", "gekijo"],
    ["終末", "SHŪMATSU", "第四部", "shumatsu"],
  ];
  expected.forEach(([title, roman, part, slug], index) => {
    const film = data.SAGA_CINEMA_FILMS[index];
    assert.equal(film.title, title);
    assert.equal(film.roman, roman);
    assert.equal(film.part, part);
    assert.equal(film.image, `/saga-cinema-assets/chapter-${index + 1}.jpg`);
    assert.equal(data.cinemaNumber(index), `0${index + 1}`);
    assert.equal(data.cinemaPosterAlt(index), `${part}『${title}』のポスター`);
    assert.equal(data.cinemaDownload(index), `kamen-rider-saga-${slug}.jpg`);
  });
});

test("a film or poster deep link resolves to its matching selection", () => {
  const data = fixture();
  for (const view of ["film", "poster"]) {
    data.SAGA_CINEMA_FILMS.forEach(({ slug }, index) => {
      const hash = data.cinemaViewHash(view, index);
      assert.equal(hash, `#${view}-${slug}`);
      const selection = data.readCinemaViewHash(hash);
      assert.equal(selection.view, view);
      assert.equal(selection.index, index);
    });
  }
  assert.equal(data.readCinemaViewHash("#films"), null);
  assert.equal(data.readCinemaViewHash("#film-unknown"), null);
});

test("poster readiness requires decoded pixels and reports failed or empty images", async () => {
  const loaded = fixture();
  await loaded.loadCinemaPoster(2);
  assert.equal(loaded.images[0].source, "/saga-cinema-assets/chapter-3.jpg");
  assert.equal(loaded.clock.scheduled.size, 0);
  assert.deepEqual(loaded.clock.cleared, [1]);

  const failed = fixture({ decoded: false });
  await assert.rejects(failed.loadCinemaPoster(0), /Offline/);
  assert.equal(failed.clock.scheduled.size, 0);
  assert.deepEqual(failed.clock.cleared, [1]);

  const empty = fixture({ width: 0 });
  await assert.rejects(empty.loadCinemaPoster(0), /Poster unavailable/);
  assert.equal(empty.clock.scheduled.size, 0);
  assert.deepEqual(empty.clock.cleared, [1]);
});

test("browsers without decode use native image load/error events", async () => {
  const loaded = fixture({ legacy: true });
  await loaded.loadCinemaPoster(1);
  assert.equal(loaded.clock.scheduled.size, 0);
  assert.deepEqual(loaded.clock.cleared, [1]);

  const failed = fixture({ legacy: true, decoded: false });
  await assert.rejects(failed.loadCinemaPoster(1), /Poster unavailable/);
  assert.equal(failed.clock.scheduled.size, 0);
  assert.deepEqual(failed.clock.cleared, [1]);
});

test("a slow poster releases its deadline and can continue loading for the next visit", async () => {
  const stalled = fixture({ stalled: true });
  const pending = stalled.loadCinemaPoster(0);
  const [[timerId, timer]] = stalled.clock.scheduled;
  assert.equal(timer.delay, 20000);

  stalled.clock.fire(timerId);
  await assert.rejects(pending, /Poster unavailable/);
  assert.equal(stalled.images[0].source, stalled.SAGA_CINEMA_FILMS[0].image);
  assert.equal(stalled.clock.scheduled.size, 0);
  assert.deepEqual(stalled.clock.cleared, [timerId]);
});

test("a pending transfer does not begin a decode that could outlive a cancelled request", async () => {
  const data = fixture({ stalled: true });
  let shown = false;
  const ready = data.loadCinemaPoster(0).then(() => { shown = true; });
  const image = data.images[0];
  assert.equal(image.decodes, 0);
  const pixels = Promise.withResolvers();
  image.decode = () => {
    image.decodes++;
    return pixels.promise;
  };
  image.onload();
  await new Promise(setImmediate);
  assert.equal(image.decodes, 1);
  assert.equal(shown, false, "a loaded but undecoded poster must stay out of view");
  pixels.resolve();
  await ready;
  assert.equal(shown, true);
  assert.equal(data.clock.scheduled.size, 0);
});

test("rapid chapter changes share only each pending poster and its deadline", async () => {
  for (const legacy of [false, true]) {
    const data = fixture({ legacy });
    await Promise.all(Array.from({ length: 24 }, (_, i) => data.loadCinemaPoster(i % 3)));
    assert.equal(data.images.length, 3);
    assert.equal(data.clock.scheduled.size, 0);
    assert.equal(data.clock.cleared.length, 3);
    await data.loadCinemaPoster(0);
    assert.equal(data.images.length, 4, "a finished decode is not held by the site");

    const failed = fixture({ legacy, decoded: false });
    await Promise.all([0, 0].map((index) => assert.rejects(failed.loadCinemaPoster(index))));
    assert.equal(failed.images.length, 1);
    await assert.rejects(failed.loadCinemaPoster(0));
    assert.equal(failed.images.length, 2, "a new choice can retry after failure");
  }
});

test("after timeout only a fresh try retires the old download and a late event cannot retire the new one", async () => {
  const data = fixture({ legacy: true, stalled: true });
  const first = data.loadCinemaPoster(1);
  const original = data.images[0];
  original.complete = false;
  const late = original.onload;
  data.clock.fire(1);
  await assert.rejects(first, /Poster unavailable/);
  assert.equal(original.source, data.SAGA_CINEMA_FILMS[1].image);
  const retry = data.loadCinemaPoster(1);
  assert.equal(data.images.length, 2);
  assert.equal(original.source, "");
  late();
  await new Promise(setImmediate);
  const joined = data.loadCinemaPoster(1);
  assert.equal(data.images.length, 2);
  data.images[1].onload();
  await Promise.all([retry, joined]);
  assert.equal(data.clock.scheduled.size, 0);
});
