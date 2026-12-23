import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { PRISM_CONTACT_FLIGHTS, flightPoint, prismPoint } from "../src/lib/rexonance-prism.ts";
import { PRISM_FORMS, REXONANCE_PRISM_FIGURE } from "../src/lib/rexonance-prism-driver.js";
import {
  createRexonanceScrollFlow,
  drawPrismWindow,
  scrollSeedPoint,
} from "../src/lib/rexonance-scroll-choreography.ts";

const resource = (name) => fileURLToPath(new URL("../public" + name, import.meta.url));
const { data: art, info: size } = await sharp(resource(REXONANCE_PRISM_FIGURE))
  .ensureAlpha().raw().toBuffer({ resolveWithObject: true });

function sourceAt(x, y) {
  const px = Math.round(size.width / 2 + (x - 571 / 2) * size.height / 1040);
  const py = Math.round(y * size.height / 1040);
  return [px, py];
}
function checkPaint(x, y) {
  const [px, py] = sourceAt(x, y);
  assert.ok(px >= 0 && px < size.width && py >= 0 && py < size.height);
  assert.ok(art[4 * (py * size.width + px) + 3] > 96, `off the new silhouette at ${px},${py}`);
}

test("every carrier docks on the new print, including the narrower boots and face", () => {
  const pose = new Float32Array(2);
  assert.equal(PRISM_CONTACT_FLIGHTS.length, 17);
  for (const f of PRISM_CONTACT_FLIGHTS) {
    flightPoint(f, 1, pose, 0);
    checkPaint(...pose);
    flightPoint(f, 0.999, pose, 0);
    assert.ok(Math.hypot(f[8] - pose[0], f[9] - pose[1]) < 0.005);
  }
});

test("the charges leave the new buckle and converge on the new reactor", () => {
  const pose = new Float32Array(2);
  for (const side of [-1, 1]) {
    scrollSeedPoint(side, 0, pose, 0, true);
    checkPaint(...pose);
    assert.equal(sourceAt(...pose)[1], 579);
    scrollSeedPoint(side, 1, pose, 0, true);
    assert.deepEqual(sourceAt(...pose), [512, 367]);
  }
  const context = { translate(x, y) { this.lens = [x, y]; } };
  for (const key of ["save", "beginPath", "fill", "ellipse", "lineTo", "moveTo", "restore"])
    context[key] = () => {};
  drawPrismWindow(context, 0.3, true);
  assert.deepEqual(context.lens, prismPoint(512, 579));
});

test("the travelling gold follows the source all the way around the outer ribbons", () => {
  const draw = createRexonanceScrollFlow();
  let positions = [], count = 0;
  const ctx = {
    save() {}, restore() {}, ellipse() {}, fill() {}, bezierCurveTo() {},
    beginPath() { positions = []; },
    moveTo(x, y) { positions.push([x, y]); },
    lineTo(x, y) { positions.push([x, y]); },
    stroke() {
      if (this.strokeStyle !== "#ffd48e" || this.globalAlpha < 0.08) return;
      for (const point of positions) checkPaint(...point);
      count += positions.length;
    },
  };
  for (let frame = 0; frame < 648; frame++)
    draw(ctx, frame / 648, undefined, 1, null, true, true);
  assert.ok(count > 20000);
});

test("the two clocks form one registered suit from the chest outwards, without a last-frame reveal", async () => {
  const { REXONANCE_PRISM_ARRIVAL } = await import("../src/lib/rexonance-prism-driver.js");
  const { data, info } = await sharp(resource(REXONANCE_PRISM_ARRIVAL)).raw().toBuffer({ resolveWithObject: true });
  assert.deepEqual([info.width, info.height, info.channels], [512, 738, 3]);
  const at = (x, y) => {
    const i = 3 * (Math.floor(y / size.height * info.height) * info.width + Math.floor(x / size.width * info.width));
    return { part: data[i + 2], scroll: 0.238 + 0.498 * (data[i] - 1) / 254, entry: 470 + 1410 * (data[i + 1] - 1) / 254 };
  };

  let buckle = 0;
  for (let i = 0; i < data.length; i += 3) {
    if (data[i + 2] === 1) {
      assert.equal(data[i] + data[i + 1], 0);
      buckle++;
    } else {
      assert.ok(data[i] > 0 && data[i + 1] > 0);
    }
  }
  assert.ok(buckle > 3500 && buckle < 6500);
  for (const x of [380, 512, 638]) assert.equal(at(x, 579).part, 1);
  for (const f of PRISM_CONTACT_FLIGHTS) {
    const target = at(...sourceAt(f[8], f[9]));
    assert.ok(target.part > 1 && Math.abs(target.scroll - f[1]) < 0.003, f.join(","));
  }
  const paths = [
    [[512, 367], [345, 297], [223, 579], [251, 770]],
    [[512, 367], [679, 297], [801, 579], [773, 770]],
    [[512, 367], [653, 178], [766, 80], [933, 172], [925, 305], [945, 375]],
    [[512, 367], [423, 781], [398, 947], [353, 1285], [327, 1434]],
    [[512, 367], [454, 182], [512, 200], [450, 70], [461, 30]],
  ];
  for (const path of paths) {
    const samples = path.map(([x, y]) => at(x, y));
    for (const clock of ["scroll", "entry"]) {
      assert.ok(samples.every((sample, i) => i === 0 || sample[clock] > samples[i - 1][clock]),
        clock + " " + JSON.stringify(samples));
    }
  }
  assert.ok(Math.abs(at(512, 200).scroll - 0.669) < 0.003);
  assert.ok(Math.abs(at(945, 375).scroll * 648 - 290) < 15);
});

test("the two supplied full figures keep their painted helmet, neck and hardware registered through the burn", async () => {
  for (const [form, path] of Object.entries(PRISM_FORMS)) {
    const { data, info } = await sharp(resource(path)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    assert.deepEqual([info.width, info.height], [size.width, size.height]);
    const source = fileURLToPath(new URL(`../design/rexonance-portraits-20261221/${form}-standing.webp`, import.meta.url));
    const original = await sharp(source).extract({ left: 0, top: form === "max" ? 6 : 8, width: 1024, height: 1475 })
      .ensureAlpha().raw().toBuffer();
    // All colour in the original must survive black-matte removal. Check
    // the image composited over black, including fine tips and trailing ends.
    for (let n = 0; n < data.length; n += 4) {
      for (let c = 0; c < 3; c++) {
        if (Math.abs(original[n + c] - data[n + c] * data[n + 3] / 255) > 10)
          assert.fail(`${form}: painting changed at pixel ${n / 4}`);
      }
    }
    const pixel = (x, y) => data.subarray(4 * (y * size.width + x), 4 * (y * size.width + x) + 4);
    for (const [x, y] of [[0, 0], [512, 1060], [512, 1474], [875, 450], [0, 500]])
      assert.equal(pixel(x, y)[3], 0, `${form} background at ${x},${y}`);
    for (let y = 241; y < 290; y++) for (let x = 483; x < 538; x++)
      assert.equal(pixel(x, y)[3], 255, "the black shadow under the visor belongs to the helmet");
    assert.ok(pixel(512, 579).every(v => v > 235), "the driver stays on the same centre");
    const [red, green, blue] = pixel(515, 242);
    const facetWidth = y => {
      let count = 0;
      for (let x = 502; x <= 522; x++) {
        const [r, g, b] = pixel(x, y);
        if (g > 140 && g > r + 50 && g > b + 30) count++;
      }
      return count;
    };
    if (form === "max") {
      assert.ok(red < 60 && green > 200 && blue > 155, "turquoise visor");
      assert.equal(facetWidth(164), 0, "gold fin without emerald");
    } else {
      assert.ok(red > 210 && green < 115 && blue > 200, "magenta visor stem");
      assert.ok(facetWidth(164) >= 11, "ULTRA has a broad emerald facet");
      assert.ok(facetWidth(123) < facetWidth(149) && facetWidth(149) < facetWidth(164));
      assert.ok(facetWidth(185) < facetWidth(164), "the point closes above the visor");
    }
  }
});

test("MAX and ULTRA preserve dark painted details and transparent ribbon gaps on light stages", async () => {
  // Coordinates are native registered artwork coordinates, not viewport pixels.
  // Per-form anchors are on visually inspected interior paint (away from edges).
  // In particular, they are near-black; a black composite alone cannot detect
  // erasing these samples. Retain explicit exterior and enclosed-gap checks.
  const darkPaint = {
    max: [[536, 384], [431, 715], [596, 734], [296, 412], [724, 411]],
    ultra: [[497, 394], [474, 702], [552, 700], [292, 400], [734, 402]],
  };
  const gapCenters = [[245, 840], [777, 840], [512, 1060]];
  for (const [form, path] of Object.entries(PRISM_FORMS)) {
    const { data, info } = await sharp(resource(path)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    assert.deepEqual([info.width, info.height, info.channels], [1024, 1475, 4]);
    const source = fileURLToPath(new URL(`../design/rexonance-portraits-20261221/${form}-standing.webp`, import.meta.url));
    const original = await sharp(source).extract({ left: 0, top: form === "max" ? 6 : 8, width: 1024, height: 1475 })
      .ensureAlpha().raw().toBuffer();
    const index = (x, y) => 4 * (y * info.width + x);
    const light = (c, alpha) => (c * alpha + 232 * (255 - alpha)) / 255;
    const check = (rgba) => {
      for (const [x, y] of darkPaint[form]) {
        const n = index(x, y);
        assert.equal(rgba[n + 3], 255, `${form} dark paint lost at ${x},${y}`);
        for (let c = 0; c < 3; c++) {
          assert.ok(Math.abs(light(rgba[n + c], rgba[n + 3]) - original[n + c]) <= 10,
            `${form} dark paint changed on light background at ${x},${y}`);
        }
      }
      for (const [x, y] of gapCenters) {
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
          const n = index(x + dx, y + dy);
          assert.equal(rgba[n + 3], 0, `${form} ribbon/leg gap closed at ${x + dx},${y + dy}`);
        }
      }
    };
    check(data);
    // Negative controls: these are small, intentional mutations of a copy,
    // not asset changes. Each mutation is invisible to the old <=10 black
    // composite threshold at its modified pixel.
    for (const [x, y] of darkPaint[form]) {
      const n = index(x, y);
      assert.ok(Math.max(...original.subarray(n, n + 3)) <= 10);
      const erased = Buffer.from(data);
      erased[n + 3] = 0;
      assert.throws(() => check(erased), /dark paint lost/);
    }
    for (const [x, y] of gapCenters) {
      const n = index(x, y);
      assert.ok(Math.max(...original.subarray(n, n + 3)) <= 10);
      const filled = Buffer.from(data);
      filled.set([0, 0, 0, 255], n);
      assert.throws(() => check(filled), /gap closed/);
    }
  }
});
