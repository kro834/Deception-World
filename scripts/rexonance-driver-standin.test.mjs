import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import { REXONANCE_SUIT_ATLAS, REXONANCE_SUIT_PIECES, REXONANCE_SUIT_SIZE } from "../src/lib/rexonance-suit.ts";
import { REXONANCE_SUIT_DRIVER } from "../src/lib/rexonance-calls.ts";
import { separateDriverPixels } from "../src/lib/rexonance-unlit.js";

test("driver stand-in matches the live unlit composite within native rounding", async () => {
  const { width, height } = REXONANCE_SUIT_SIZE;
  const pieces = REXONANCE_SUIT_PIECES.filter((p) => REXONANCE_SUIT_DRIVER.includes(p.id)).reverse();
  const layers = await Promise.all(pieces.map(async (p) => ({
    input: await sharp(`public${REXONANCE_SUIT_ATLAS.src}`)
      .extract({ left: p.ax, top: p.ay, width: p.w, height: p.h }).png().toBuffer(),
    left: p.x, top: p.y,
  })));
  const expected = await sharp({ create: { width, height, channels: 4, background: "#00000000" } })
    .composite(layers).raw().toBuffer();
  separateDriverPixels(expected);
  // Owner (2026-10-23): SAMで切り抜きを改善 (the driver re-cut, its stand-in in a new folder).
  const { data, info } = await sharp("public/rexonance-zenith-20261023/driver-standin.webp")
    .raw().toBuffer({ resolveWithObject: true });
  assert.equal(info.width, width);
  assert.equal(info.height, height);
  let painted = 0;
  for (let i = 0; i < expected.length; i += 4) {
    assert.equal(data[i + 3], expected[i + 3], `alpha ${i}`);
    if (!expected[i + 3]) continue;
    painted += 1;
    // libvips SIMD compositing rounds differently on Linux x64 and macOS ARM.
    // Keep alpha exact; allow only one 8-bit RGB level, never geometry drift.
    for (let c = 0; c < 3; c++)
      assert.ok(Math.abs(data[i + c] - expected[i + c]) <= 1, `channel ${i + c}: ${data[i + c]} vs ${expected[i + c]}`);
  }
  assert.ok(painted > 5000, "driver is not blank");
});

test("both skin clocks leave the registered driver to its finished layer", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../src/components/rexonance-saga/rexonance-suit-surge.tsx", import.meta.url), "utf8");
  // (2026-11-29: the loaders are owned and released on unmount, audit #31: picture(src, loaders).)
  assert.match(source, /^\s*picture\(DRIVER_STANDIN(?:, loaders)?\),$/m);
  assert.match(source, /if \(driverMask\[i\]\) pixels\.data\[i - 1\] = 0;[\s\S]*?lib\.skinSamples\(pixels\.data/);
  assert.match(source, /context\.drawImage\(art, 0, 0\);\s*context\.globalCompositeOperation = "destination-out";\s*context\.drawImage\(driver, 0, 0, scratch\.width, scratch\.height\);/);
  assert.match(source, /SkinRenderer\.create\(\s*canvas,\s*\{\s*art: scratch,/);
});

test("the movie driver sits on the original belt and covers the old gold disc", async () => {
  const { REXONANCE_PRISM_DRIVER } = await import("../src/lib/rexonance-prism-driver.js");
  const { data, info } = await sharp("public" + REXONANCE_PRISM_DRIVER)
    .ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  assert.equal(info.width, REXONANCE_SUIT_SIZE.width);
  assert.equal(info.height, REXONANCE_SUIT_SIZE.height);
  const at = (x, y) => 4 * (info.width * y + x);
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      const alpha = data[at(x, y) + 3];
      if (x < 171 || x > 396 || y < 373 || y > 465)
        assert.equal(alpha, 0, "outside the waist the approved art is untouched");
      if ((x - 284) ** 2 + (y - 417) ** 2 <= 32 ** 2)
        assert.equal(alpha, 255, "the round disc cannot show through the new glass");
    }
  }
  const left = at(240, 414), right = at(323, 414);
  assert.ok(data[left] - data[left + 1] > 70, "rose chamber on the left");
  assert.ok(data[right + 2] - data[right] > 90, "blue chamber on the right");
  for (const [x, y] of [[284, 418], [284, 394], [284, 439]]) {
    const i = at(x, y);
    assert.ok(Math.min(...data.subarray(i, i + 3)) > 165, "lit centre and two silver rails");
  }
});

test("driver energy follows the playhead, fades into the final star and clears on reverse", async () => {
  const { drawPrismWindow } = await import("../src/lib/rexonance-scroll-choreography.ts");
  const at = (q) => {
    const calls = [];
    const ctx = {};
    for (const name of ["save", "restore", "beginPath", "moveTo", "lineTo", "translate", "fill", "ellipse"]) {
      ctx[name] = (...args) => {
        assert.ok(args.every(Number.isFinite));
        calls.push([name, ...args]);
      };
    }
    drawPrismWindow(ctx, q);
    return calls;
  };
  assert.deepEqual(at(0), []);
  const lit = at(0.34);
  assert.equal(lit[0][0], "save");
  assert.deepEqual(lit[1], ["translate", 284, 417]);
  assert.equal(lit.at(-1)[0], "restore");
  const nodes = (n) => at(n).filter(([op]) => op === "ellipse");
  for (let i = 63; i < 808; i++) {
    const lights = nodes(i / 1000);
    assert.equal(lights.length, 10);
    assert.equal(lights[0][1] + lights[5][1], 0);
    assert.equal(lights[0][2] + lights[5][2], 0);
  }
  assert.ok(Math.abs(nodes(0.34)[0][1]) > 25);
  assert.equal(Math.abs(nodes(0.79)[0][1]), 0);
  assert.deepEqual(at(1), []);
  assert.deepEqual(at(0.34), lit);
});

test("the owner's finished pose keeps its full wingspan, feet and open gaps at the assembly scale", async () => {
  const { REXONANCE_PRISM_FIGURE } = await import("../src/lib/rexonance-prism-driver.js");
  const { data, info } = await sharp("public" + REXONANCE_PRISM_FIGURE)
    .raw().toBuffer({ resolveWithObject: true });
  assert.deepEqual([info.width, info.height, info.channels], [1024, 1475, 4]);
  const pixel = (x, y) => data.subarray(4 * (y * info.width + x), 4 * (y * info.width + x + 1));
  const bounds = [info.width, info.height, 0, 0];
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      if (data[4 * (y * info.width + x) + 3] <= 128) continue;
      bounds[0] = Math.min(bounds[0], x);
      bounds[1] = Math.min(bounds[1], y);
      bounds[2] = Math.max(bounds[2], x);
      bounds[3] = Math.max(bounds[3], y);
    }
  }
  assert.deepEqual(bounds, [51, 9, 990, 1465]);
  const scale = REXONANCE_SUIT_SIZE.height / info.height;
  assert.ok(Math.abs((bounds[3] + 1) * scale - 1034) < 1, "sole stays on its mark");
  assert.ok(Math.abs((bounds[3] + 1 - bounds[1]) * scale - 1028) < 1, "same painted height");
  for (const [x, y] of [[450, 72], [915, 181], [512, 367], [512, 579], [193, 1178], [736, 1204], [350, 1415], [665, 1415]])
    assert.equal(pixel(x, y)[3], 255, `solid armour or trim at ${x}, ${y}`);
  for (const [x, y] of [[0, 0], [704, 552], [512, 1354], [1023, 1474]])
    assert.equal(pixel(x, y)[3], 0, "no black backing behind the pose");
  assert.ok(pixel(460, 580)[0] > pixel(460, 580)[1] + 50, "rose chamber");
  assert.ok(pixel(555, 580)[2] > pixel(555, 580)[0] + 50, "blue chamber");
});
