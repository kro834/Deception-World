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

test("only ULTRA has the taller pointed forehead and a wide emerald facet between the horns", async () => {
  for (const [form, path] of Object.entries(PRISM_FORMS)) {
    const { data, info } = await sharp(resource(path)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    assert.deepEqual([info.width, info.height], [size.width, size.height]);
    let added = 0;
    for (let n = 0; n < size.width * size.height; n++) {
      const a = 4 * n + 3;
      if (data[a] === art[a]) continue;
      assert.equal(form, "ultra");
      assert.ok(Math.abs(n % size.width - 512) <= 6 && n >= size.width * 88 && n < size.width * 114);
      if (data[a] > 180 && art[a] < 50) added++;
    }
    if (form !== "ultra") continue;
    assert.ok(added > 5, "the crest extends above High's fin");
    const facetWidth = y => {
      let green = 0;
      for (let x = 502; x <= 522; x++) {
        const i = 4 * (y * size.width + x);
        if (data[i + 1] > 140 && data[i + 1] > data[i] + 50 && data[i + 1] > data[i + 2] + 30) green++;
      }
      return green;
    };
    assert.ok(facetWidth(149) >= 11, "the new gem has two broad facets");
    assert.ok(facetWidth(149) > facetWidth(123) && facetWidth(149) > facetWidth(178));
  }
});
