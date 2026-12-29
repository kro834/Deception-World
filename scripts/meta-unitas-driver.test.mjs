import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import sharp from "sharp";
import {
  attachUnitasFilm,
  mountUnitasDriver,
  scrubUnitasFilm,
  unitasFilmFrame,
} from "../src/lib/meta-unitas-driver.ts";
import {
  UNITAS_DRIVER,
  UNITAS_FILM,
  UNITAS_FILM_SMALL,
} from "../src/lib/meta-unitas-driver-assets.js";
import { META_UNITAS_RX_DRIVER_STANDIN } from "../src/lib/meta-unitas-rx-suit.ts";

class Film extends EventTarget {
  readyState = 0;
  seeking = false;
  seeks = [];
  loads = 0;
  get currentTime() {
    return this.seeks.at(-1) ?? 0;
  }
  set currentTime(time) {
    assert.ok(!this.seeking, "each seek finishes before the next starts");
    this.seeks.push(time);
    this.seeking = true;
    this.readyState = 1;
  }
  fire(type) {
    this.dispatchEvent(new Event(type));
  }
  arrive() {
    this.readyState = 2;
    this.seeking = false;
    this.fire("seeked");
  }
  canPlayType() {
    return "probably";
  }
  removeAttribute(attr) {
    delete this[attr];
  }
  load() {
    this.loads++;
  }
}

test("the 13-second film covers every sample in both directions and never seeks past the last frame", () => {
  const frames = Array.from({ length: 780 }, (_, i) => i);
  assert.deepEqual(
    frames.map((i) => unitasFilmFrame(i / 779)),
    frames,
  );
  assert.deepEqual(
    frames.map((i) => unitasFilmFrame(1 - i / 779)),
    frames.reverse(),
  );
  assert.equal(unitasFilmFrame(-0.01), 0);
  assert.equal(unitasFilmFrame(1.1), 779);
});

test("a fast reversal during a seek follows only the latest position, even if the page then rests", () => {
  const video = new Film();
  const displayed = [];
  const player = scrubUnitasFilm(video, (frame) => displayed.push(frame), assert.fail);
  player.move(779);
  video.readyState = 1;
  video.fire("loadedmetadata");
  assert.ok(video.currentTime >= 779 / 60 && video.currentTime < 13);
  for (const n of [35, 60, 139, 197, 430, 309]) player.move(n);
  video.fire("loadeddata");
  assert.deepEqual(displayed, []);
  video.arrive();
  video.arrive();
  player.move(309);
  assert.deepEqual(displayed, [779, 309]);
  assert.equal(video.seeks.length, 2);
  player.move(0);
  player.close();
  video.arrive();
  video.fire("error");
  player.close();
  assert.deepEqual(displayed, [779, 309]);
  assert.equal(video.loads, 1);
});

test("first sample, decoding failure and seeking failure keep the still available", () => {
  for (const failsOnSeek of [false, true]) {
    const video = new Film();
    const events = [];
    const player = scrubUnitasFilm(
      video,
      (frame) => events.push(frame),
      () => events.push("still"),
    );
    video.readyState = 2;
    video.fire("loadeddata");
    if (failsOnSeek)
      Object.defineProperty(video, "currentTime", {
        set() {
          throw Error("not seekable");
        },
      });
    player.move(455);
    video.fire("error");
    player.move(5);
    video.arrive();
    assert.deepEqual(events, [0, "still"]);
    assert.equal(video.loads, 1);
  }
});

test("the new housing hides the former buckle and leaves the rest of the wearer transparent", async () => {
  const alpha = (path) =>
    sharp("public" + path)
      .resize(693, 1040)
      .extractChannel(3)
      .raw()
      .toBuffer();
  const [plate, old] = await Promise.all([
    alpha(UNITAS_DRIVER),
    alpha(META_UNITAS_RX_DRIVER_STANDIN),
  ]);
  let missed = 0,
    visible = 0;
  plate.forEach((a, i) => {
    if (old[i] > 180 && a < 128) missed++;
    if (a > 128) {
      visible++;
      assert.ok(i % 693 >= 232 && i % 693 <= 462 && i / 693 >= 410 && i / 693 < 513);
    }
  });
  assert.ok(visible > 17500);
  assert.equal(missed, 0);
  for (const film of [UNITAS_FILM_SMALL, UNITAS_FILM]) {
    const file = readFileSync("public" + film);
    assert.ok(file.indexOf("moov") > 0 && file.indexOf("moov") < file.indexOf("mdat"));
    assert.ok(file.includes("avc1") && file.includes("vide") && !file.includes("soun"));
  }
});

test("the scroll close-up and waist use one decoded sample, including on Ultra, then release it", async () => {
  for (const mode of ["small", "wide", "entry", "saveData", "full-response"]) {
    const fullResponse = mode === "full-response";
    const film = new Film();
    const plate = Object.assign(new EventTarget(), {
      complete: true,
      naturalWidth: 1386,
      src: UNITAS_DRIVER,
    });
    const sources = [];
    const calls = [];
    const ctx = {
      save() {},
      restore() {},
      clearRect() {},
      fillRect() {},
      drawImage(src) {
        sources.push(src);
      },
      createRadialGradient() {
        return { addColorStop() {} };
      },
    };
    const detail = { getContext: () => ctx };
    const doc = {
      defaultView: {
        innerWidth: mode === "wide" ? 1440 : 390,
        fetch: async () =>
          fullResponse
            ? new Response("whole movie", { status: 200, headers: { "Content-Type": "video/mp4" } })
            : new Response(new Uint8Array(2), { status: 206 }),
        navigator: { connection: { saveData: mode === "saveData" } },
      },
      createElement: (tag) => (tag === "video" ? film : { getContext: () => ctx }),
    };
    const runway = {
      ownerDocument: doc,
      closest: () => mode === "entry",
      querySelector: (s) => (s === ".rzn-driver-standin" ? plate : detail),
    };
    const scene = mountUnitasDriver(runway, () => {});
    const body = {
      save() {},
      restore() {},
      drawImage(...args) {
        calls.push(args);
      },
    };
    await new Promise((resolve) => setImmediate(resolve));
    scene.draw(body, 0.2, "standard");
    if (mode === "entry" || mode === "saveData") {
      assert.equal(film.src, undefined);
    } else {
      const src = film.src;
      if (fullResponse) {
        assert.match(src, /^blob:/);
        assert.equal(await (await fetch(src)).text(), "whole movie");
      } else {
        assert.equal(src, mode === "wide" ? UNITAS_FILM : UNITAS_FILM_SMALL);
      }
      assert.equal(film.muted, true);
      film.readyState = 1;
      film.fire("loadedmetadata");
      film.arrive();
      scene.draw(body, 0.3, "standard");
      assert.ok(sources.includes(film));
      assert.ok(
        sources.some((s) => s !== film && s !== plate),
        "the image survived the next seek",
      );
      film.fire("error");
      if (fullResponse) {
        await assert.rejects(fetch(src), "a failed film is released while the runway stays mounted");
      }
    }
    scene.draw(body, 0.6, "ultra");
    assert.equal(ctx.fillStyle !== undefined, true, "platinum emission applied");
    assert.ok(
      calls.every(
        ([surface, x, y, w, h]) =>
          surface === detail && x + w / 2 === 347 && Math.abs(y + h * 0.535 - 460) < 1,
      ),
    );
    scene.release();
    assert.equal(detail.width + detail.height, 0);
  }
});

test("a full 200 response is reused for seeking and can no longer be read after leaving", async () => {
  const film = new Film();
  const calls = [];
  const detach = attachUnitasFilm(film, UNITAS_FILM_SMALL, async (src, options) => {
    calls.push([src, options.headers.Range]);
    return new Response("whole movie", { status: 200, headers: { "Content-Type": "video/mp4" } });
  });
  await new Promise((done) => setImmediate(done));
  assert.deepEqual(calls, [[UNITAS_FILM_SMALL, "bytes=0-1"]]);
  assert.match(film.src, /^blob:/);
  assert.equal(await (await fetch(film.src)).text(), "whole movie");
  detach();
  await assert.rejects(fetch(film.src));
});

test("a late or failed media response never restarts a discarded stage", async () => {
  const film = new Film();
  let finish, signal;
  const detach = attachUnitasFilm(film, UNITAS_FILM, async (src, options) => {
    signal = options.signal;
    return {
      status: 200,
      blob: () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    };
  });
  await Promise.resolve();
  detach();
  finish(new Blob(["late"]));
  await new Promise((done) => setImmediate(done));
  assert.ok(signal.aborted);
  assert.equal(film.src, undefined);
  for (const response of [
    async () => new Response(null, { status: 404 }),
    async () => {
      throw new Error("offline");
    },
  ]) {
    const stop = attachUnitasFilm(film, UNITAS_FILM, response);
    await new Promise((done) => setImmediate(done));
    assert.equal(film.src, undefined);
    stop();
  }
});
