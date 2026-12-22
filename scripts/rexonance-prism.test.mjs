import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import { mountSurge } from "./rexonance-scroll-surge-fixture.mjs";
import {
  createSkinFrame,
  prismTexture,
  REXONANCE_SKIN_FIELD,
  SKIN_BAND,
  SKIN_PRISM,
  SKIN_SCROLL,
  SKIN_WHOLE,
  SkinCells,
  skinFrame,
  skinReach,
  skinSamples,
} from "../src/lib/rexonance-suit-skin.ts";
import { PRISM_FLIGHTS, flightPoint, drawPrismFlights } from "../src/lib/rexonance-prism.ts";
import { REXONANCE_MOVIE_CLIPS } from "../src/lib/rexonance-movie-clips.ts";
import { REXONANCE_SCROLL_FLOW } from "../src/lib/rexonance-scroll-choreography.ts";
import { fileURLToPath } from "node:url";

const {
  data,
  info: { width, height },
} = await sharp(fileURLToPath(new URL("../public" + REXONANCE_SKIN_FIELD, import.meta.url)))
  .ensureAlpha()
  .raw()
  .toBuffer({ resolveWithObject: true });
const pixels = prismTexture(data, width, height);
const sample = (x, y) =>
  4 * (Math.floor((y / 1040) * height) * width + Math.floor((x / 571) * width));

test("the reference beats use one texture and preserve the original form and retract field", () => {
  for (let i = 0; i < pixels.length; i += 4) {
    for (let j = i; j <= i + 2; j++) assert.equal(pixels[j], data[j]);
    assert.equal(data[i + 3], 255);
  }
  // Arrival markers measured in the 648-frame reference, on the site's
  // registered artwork. Allow the spread across the sampled plate.
  for (const [x, y, frame] of [
    [284, 275, 165],
    [284, 340, 193],
    [175, 236, 213],
    [395, 236, 208],
    [110, 220, 238],
    [385, 180, 220],
    [457, 49, 237],
    [518, 240, 290],
    [117, 381, 257],
    [96, 550, 280],
    [284, 503, 262],
    [205, 555, 267],
    [175, 690, 307],
    [153, 838, 344],
    [101, 1000, 393],
    [249, 159, 420],
    [284, 145, 430],
    [242, 24, 465],
  ]) {
    const i = sample(x, y);
    assert.ok([128, 255].includes(pixels[i + 2]), [x, y].join(","));
    const isHead = pixels[i + 2] === 255;
    const at = skinReach(SKIN_PRISM, pixels[i + 3] / 255, isHead);
    assert.ok(Math.abs(at * 648 - frame) < 15, [x, y, frame, at * 648].join("/"));
    const position = skinFrame(createSkinFrame(), SKIN_PRISM, at);
    assert.ok(Math.abs((isHead ? position.head : position.body) - pixels[i + 3] / 255) < 1e-6);
  }
  const lag = skinReach(SKIN_PRISM, 0.4 + 2.93 * SKIN_BAND) - skinReach(SKIN_PRISM, 0.4);
  assert.equal(Math.round(lag * 648), 44);
  const atHandoff = skinFrame(createSkinFrame(), SKIN_PRISM, SKIN_SCROLL.back[0]);
  assert.equal(atHandoff.body, SKIN_WHOLE);
  assert.equal(atHandoff.head, SKIN_WHOLE);
  const [armour, mask] = REXONANCE_MOVIE_CLIPS.standard;
  assert.ok(armour.from <= PRISM_FLIGHTS[0][0] && armour.to >= 433 / 648);
  assert.ok(mask.from <= PRISM_FLIGHTS.at(-1)[0] && mask.to > SKIN_PRISM.head[1]);
  assert.ok(REXONANCE_SCROLL_FLOW.mask[1] < 0.68);
});

test("each carrier brakes into its target and replays from the same projected faces", () => {
  const buffer = new Float32Array(42);
  for (const f of PRISM_FLIGHTS) {
    flightPoint(f, 0, buffer, 0);
    flightPoint(f, 1, buffer, 2);
    assert.deepEqual([...buffer.slice(0, 4)], [f[4], f[5], f[8], f[9]]);
    flightPoint(f, 0.999, buffer, 4);
    assert.ok(Math.hypot(f[8] - buffer[4], f[9] - buffer[5]) < 0.005);
  }
  const atlas = {};
  let calls = [];
  const ctx = {
    save() {},
    restore() {},
    beginPath() {},
    lineTo() {},
    moveTo() {},
    stroke() {},
    rotate(v) {
      calls.push(v);
    },
    translate(x, y) {
      calls.push(x, y);
    },
    transform(...matrix) {
      calls.push(...matrix);
    },
    drawImage(sheet, ...args) {
      assert.equal(sheet, atlas);
      assert.ok(this.globalAlpha >= 0 && this.globalAlpha <= 1);
      calls.push(this.globalAlpha, ...args);
    },
  };
  function at(q) {
    calls = [];
    drawPrismFlights(ctx, q, atlas, buffer);
    assert.ok(calls.every(Number.isFinite));
    return calls;
  }
  const sequence = Array.from({ length: 649 }, (_, i) => at(i / 648));
  assert.ok(sequence[149].length && sequence[410].length);
  assert.equal(sequence[0].length + sequence[648].length, 0);
  for (let i = 648; i >= 0; i--) assert.deepEqual(at(i / 648), sequence[i]);
});

test("the same airborne pose, tilt and brightness survive pause, reverse, and a jump to another limb", () => {
  const fieldBytes = pixels.slice();
  for (let i = 0; i < pixels.length; i += 4) fieldBytes[i] = pixels[i + 3];
  const field = skinSamples(fieldBytes, width, height, 2500);
  const cells = new SkinCells(25, 220, null, 571 / width, [571, 1040]);
  const out = new Float32Array(8);
  function snapshot(q, now) {
    const rows = [];
    for (let i = 0; i < cells.count; i++) {
      if (cells.poseAt(out, i, false, field, SKIN_PRISM, q, now, 0.5)) {
        assert.ok(out.every(Number.isFinite));
        rows.push([i, ...out]);
      }
    }
    return rows;
  }
  for (const q of [0.239, 0.32, 0.44, 0.58, 0.66]) {
    const first = snapshot(q, 100);
    assert.ok(first.length > 10);
    snapshot(0.75, 721);
    assert.deepEqual(snapshot(q, 7555), first);
  }
});

test("exact movie frames are consumed only on the standard runway, then scroll and disposal take over", async (t) => {
  const stage = mountSurge({ form: "standard", q: 0.32 });
  t.after(stage.dispose);
  const send = (detail) =>
    stage.host.dispatchEvent(new CustomEvent("rexonance:assembly-film-frame", { detail }));
  await stage.tick(12);
  for (const at of [0.32001, 0.32008, 0.32017, 0.32026]) {
    send(at);
    await stage.tick();
    assert.equal(stage.stats.progress, at);
  }
  send(null);
  stage.q = 0.18;
  await stage.tick(24);
  assert.equal(stage.stats.progress, 0.18);
  stage.dispose();
  send(0.77);
  assert.equal(stage.pending, 0);
});
