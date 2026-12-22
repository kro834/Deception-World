import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import { readFile } from "node:fs/promises";
import { PRISM_STREAMS, drawPrismStreams } from "../src/lib/rexonance-prism-streams.ts";
import { REXONANCE_PRISM_ARRIVAL, REXONANCE_PRISM_FIGURE } from "../src/lib/rexonance-prism-driver.js";

test("the two banks dock at painted, registered points on both assembly clocks", async () => {
  const image = async path => sharp(await readFile(new URL("../public" + path, import.meta.url)));
  const arrival = await (await image(REXONANCE_PRISM_ARRIVAL)).removeAlpha().raw().toBuffer();
  const art = await (await image(REXONANCE_PRISM_FIGURE)).ensureAlpha().raw().toBuffer();
  for (const rail of PRISM_STREAMS) {
    const [, , , , , , x, y, q, ms] = rail;
    const i = 3 * ((y >> 1) * 512 + (x >> 1));
    assert.ok(Math.abs(.238 + .498 * (arrival[i] - 1) / 254 - q) < .001);
    assert.ok(Math.abs(470 + 1410 * (arrival[i + 1] - 1) / 254 - ms) <= 1);
    for (const px of [x, 1024 - x]) assert.ok(art[(y * 1024 + px) * 4 + 3] > 100, px + "," + y);
  }
});

function capture(q, entry, fine) {
  const marks = [];
  let saves = 0;
  const ctx = {
    save() { saves++; }, restore() { saves--; },
    beginPath() {}, closePath() {}, fill() {}, stroke() {},
    moveTo(x, y) { marks.push([x, y]); }, lineTo() {},
    createRadialGradient() { return { addColorStop() {} }; },
    fillRect(...bounds) { marks.push(bounds); },
  };
  drawPrismStreams(ctx, q, entry, fine);
  assert.equal(saves, 0);
  return marks;
}

test("the locked shot stays deterministic on reverse and clears before either colour change", () => {
  for (const entry of [false, true]) {
    const [early, growth, flash, end] = entry ? [198, 815, 1892, 1972] : [.04, .36, .77, .837];
    assert.deepEqual(capture(0, entry, true), []);
    assert.ok(capture(early, entry, false).length > 20);
    const clouds = capture(growth, entry, true);
    assert.ok(clouds.length > 300 && clouds.length < 2200);
    assert.ok(capture(growth, entry, false).length < clouds.length);
    const hasBloom = capture(flash, entry, true).some(([x, y, w, h]) => x + w / 2 === 512 && y + h / 2 === 367);
    assert.equal(hasBloom, !entry, "never double the entry's own ignition");
    if (entry) for (let t = 1880; t < end; t += 8) assert.deepEqual(capture(t, true, true), []);
    assert.deepEqual(capture(end, entry, true), []);
    assert.deepEqual(capture(growth, entry, true), clouds);
  }
});
