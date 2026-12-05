import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import sharp from "sharp";
import test from "node:test";
import { NANITE_SKIN } from "../src/lib/nanite-skin.ts";
import { prepareTeloborosEntryUndersuit } from "../src/lib/teloboros-entry-undersuit.ts";
import {
  TELOBOROS_RX_SIZE,
  TELOBOROS_RX_ATLAS,
  TELOBOROS_RX_PIECES,
  TELOBOROS_RX_UNDERSUIT,
  TELOBOROS_RX_FIGURE,
} from "../src/lib/teloboros-rx-suit.ts";

const rawImage = async (url) => {
  const path = new URL(`../public${url.split("?")[0]}`, import.meta.url);
  const { data, info } = await sharp(readFileSync(path))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { data: new Uint8ClampedArray(data), width: info.width, height: info.height };
};

function makeDocument() {
  let canvas;
  return {
    get canvas() {
      return canvas;
    },
    createElement(name) {
      assert.equal(name, "canvas");
      canvas = { width: 0, height: 0, pixels: null };
      const buffer = () =>
        (canvas.pixels ??= new Uint8ClampedArray(canvas.width * canvas.height * 4));
      canvas.getContext = () => ({
        drawImage(image, ...coordinates) {
          if (coordinates.length !== 8) {
            buffer().set(image.data);
            return;
          }
          const [sx, sy, w, h, dx, dy] = coordinates;
          for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
              const src = ((sy + y) * image.width + sx + x) * 4;
              const at = ((dy + y) * canvas.width + dx + x) * 4;
              // Only alpha is read from the composited plate matte.
              const a = image.data[src + 3];
              buffer()[at + 3] = a + buffer()[at + 3] * (1 - a / 255);
            }
          }
        },
        getImageData(x, y, w, h) {
          const data = new Uint8ClampedArray(w * h * 4);
          for (let row = 0; row < h; row++) {
            const i = ((y + row) * canvas.width + x) * 4;
            data.set(buffer().subarray(i, i + w * 4), row * w * 4);
          }
          return { data, width: w, height: h };
        },
        clearRect() {
          buffer().fill(0);
        },
        putImageData(image, _x, _y, dirtyX, dirtyY, dirtyWidth, dirtyHeight) {
          const out = buffer();
          for (let y = dirtyY; y < dirtyY + dirtyHeight; y += 1) {
            const start = (y * canvas.width + dirtyX) * 4;
            const end = start + dirtyWidth * 4;
            out.set(image.data.subarray(start, end), start);
          }
        },
      });
      return canvas;
    },
  };
}

function finish(generator) {
  for (;;) {
    const step = generator.next();
    if (step.done) return step.value;
  }
}

function pixelsOf(source, document) {
  return source === document.canvas ? source.pixels : source.data;
}

test("without a plate atlas the entry fits the whole silhouette and can reverse", async () => {
  const undersuit = await rawImage(TELOBOROS_RX_UNDERSUIT);
  const armour = await rawImage(TELOBOROS_RX_FIGURE);
  assert.deepEqual(
    [undersuit.width, undersuit.height],
    [TELOBOROS_RX_SIZE.width, TELOBOROS_RX_SIZE.height],
  );
  assert.deepEqual(
    [armour.width, armour.height],
    [TELOBOROS_RX_SIZE.width, TELOBOROS_RX_SIZE.height],
  );

  // The real suit silhouette, downsampled at the skin's two-pixel field
  // resolution. Each side has a known arrival time so a landed limb can be
  // checked while its counterpart is still bare.
  const fw = Math.ceil(TELOBOROS_RX_SIZE.width / NANITE_SKIN.grid);
  const fh = Math.ceil(TELOBOROS_RX_SIZE.height / NANITE_SKIN.grid);
  const time = new Float32Array(fw * fh).fill(Number.NaN);
  for (let y = 0; y < TELOBOROS_RX_SIZE.height; y += NANITE_SKIN.grid) {
    for (let x = 0; x < TELOBOROS_RX_SIZE.width; x += NANITE_SKIN.grid) {
      const pixel = (y * TELOBOROS_RX_SIZE.width + x) * 4 + 3;
      if (armour.data[pixel] > 0)
        time[(y / NANITE_SKIN.grid) * fw + x / NANITE_SKIN.grid] =
          x < TELOBOROS_RX_SIZE.width / 2 ? 0.2 : 0.65;
    }
  }
  const document = makeDocument();
  const layer = finish(
    prepareTeloborosEntryUndersuit(document, undersuit, armour, TELOBOROS_RX_SIZE, {
      width: fw,
      height: fh,
      time,
    }),
  );
  assert.ok(layer, "preparation returns the entry image");

  const original = pixelsOf(layer.undersuitAt(0), document);
  assert.deepEqual(
    original,
    undersuit.data,
    "the first frame preserves the complete original body",
  );
  const protrudes = (x, y) => {
    const pixel = (y * TELOBOROS_RX_SIZE.width + x) * 4 + 3;
    return undersuit.data[pixel] > armour.data[pixel];
  };
  const boundsHaveProtrusion = (row) => {
    let count = 0;
    for (let y = row.y; y < row.y + row.h; y += 1)
      for (let x = row.x; x < row.x + row.w; x += 1) if (protrudes(x, y)) count += 1;
    return count;
  };
  // These regions include the bare pixels outside the plate rectangles,
  // including the hands beside the gauntlets and the toes below the boots.
  const middle = Math.ceil(TELOBOROS_RX_SIZE.width / 2);
  const leftHand = { x: 0, y: 200, w: middle, h: 450 };
  const rightHand = { x: middle, y: 200, w: TELOBOROS_RX_SIZE.width - middle, h: 450 };
  const leftFoot = { x: 0, y: 650, w: middle, h: TELOBOROS_RX_SIZE.height - 650 };
  const rightFoot = {
    x: middle,
    y: 650,
    w: TELOBOROS_RX_SIZE.width - middle,
    h: TELOBOROS_RX_SIZE.height - 650,
  };
  for (const [name, row] of [
    ["left hand", leftHand],
    ["right hand", rightHand],
    ["left foot", leftFoot],
    ["right foot", rightFoot],
  ])
    assert.ok(boundsHaveProtrusion(row) > 0, `real images contain the ${name}'s outside pixels`);

  const lag = NANITE_SKIN.front.lag;
  const click = NANITE_SKIN.front.click;
  const leftLanded = 0.2 + lag + click;
  const rightLanded = 0.65 + lag + click;
  const snapshot = (progress) =>
    new Uint8ClampedArray(pixelsOf(layer.undersuitAt(progress), document));
  const left = snapshot(leftLanded);
  const right = snapshot(rightLanded);
  const checkBounds = (pixels, row, shouldBeClosed, name) => {
    let checked = 0;
    for (let y = row.y; y < row.y + row.h; y += 1)
      for (let x = row.x; x < row.x + row.w; x += 1) {
        const i = (y * TELOBOROS_RX_SIZE.width + x) * 4 + 3;
        if (!protrudes(x, y)) continue;
        checked += 1;
        assert.equal(
          pixels[i],
          shouldBeClosed ? armour.data[i] : undersuit.data[i],
          `${name} at ${x},${y}`,
        );
      }
    assert.ok(checked > 0, `${name} checks real protruding pixels`);
  };
  checkBounds(left, leftHand, true, "landed left hand");
  checkBounds(left, leftFoot, true, "landed left foot");
  checkBounds(left, rightHand, false, "not-yet-landed right hand");
  checkBounds(left, rightFoot, false, "not-yet-landed right foot");
  checkBounds(right, rightHand, true, "landed right hand");
  checkBounds(right, rightFoot, true, "landed right foot");

  const finished = snapshot(1);
  for (let i = 3; i < finished.length; i += 4)
    assert.equal(
      finished[i],
      Math.min(undersuit.data[i], armour.data[i]),
      `finished silhouette pixel ${i >> 2}`,
    );
  const reverse = [0.2, leftLanded, 0.5, rightLanded, 1, rightLanded, 0.5, leftLanded, 0.2, 0];
  const frames = reverse.map(snapshot);
  for (const progress of new Set(reverse)) {
    const at = reverse.indexOf(progress);
    const again = reverse.lastIndexOf(progress);
    assert.deepEqual(
      frames[at],
      frames[again],
      `the reverse returns to the same pixels at ${progress}`,
    );
  }
  assert.deepEqual(
    frames.at(-1),
    undersuit.data,
    "reverse completion returns to the full undersuit",
  );
  layer.release();
});

test("the real fists replace the bare fingers even against a later ribbon; boots follow their own side", async () => {
  const [under, armour, atlas] = await Promise.all(
    [TELOBOROS_RX_UNDERSUIT, TELOBOROS_RX_FIGURE, TELOBOROS_RX_ATLAS.src].map(rawImage),
  );
  const width = Math.ceil(under.width / NANITE_SKIN.grid);
  const height = Math.ceil(under.height / NANITE_SKIN.grid);
  const time = new Float32Array(width * height).fill(0.8);
  const region = new Uint8Array(time.length).fill(4);
  // Actual atlas alpha determines which cells belong to each glove/boot;
  // the rest is late decoration. Give each limb a separate arrival time.
  const arrivals = { "arm-l-": 0.31, "arm-r-": 0.42, "leg-l-": 0.51, "leg-r-": 0.57 };
  for (const p of TELOBOROS_RX_PIECES) {
    const prefix = Object.keys(arrivals).find((key) => p.id.startsWith(key));
    if (!prefix) continue;
    for (let y = p.y; y < p.y + p.h; y++) {
      for (let x = p.x; x < p.x + p.w; x++) {
        if (x % 2 || y % 2) continue;
        const index = ((p.ay + y - p.y) * atlas.width + p.ax + x - p.x) * 4 + 3;
        if (atlas.data[index] < 128) continue;
        time[(y / 2) * width + x / 2] = arrivals[prefix];
        region[(y / 2) * width + x / 2] = p.group === "arms" ? 1 : 0;
      }
    }
  }
  const doc = makeDocument();
  const layer = finish(
    prepareTeloborosEntryUndersuit(
      doc,
      under,
      armour,
      TELOBOROS_RX_SIZE,
      { width, height, time, region },
      atlas,
    ),
  );
  const snapshot = (q) => pixelsOf(layer.undersuitAt(q), doc).slice();
  const hands = [
    { lo: 152, hi: 207, before: 0.31, after: 0.38 },
    { lo: 493, hi: 550, before: 0.42, after: 0.49 },
  ];
  for (const hand of hands) {
    const earlier = snapshot(hand.before),
      later = snapshot(hand.after);
    let checked = 0;
    for (let y = 520; y <= 550; y++) {
      for (let x = hand.lo; x <= hand.hi; x++) {
        const i = (y * under.width + x) * 4 + 3;
        if (under.data[i] < 128 || armour.data[i] < 128) continue;
        assert.equal(earlier[i], under.data[i]);
        assert.equal(later[i], 0, `bare finger over ornament at ${x},${y}`);
        checked++;
      }
    }
    assert.ok(checked >= 10, "real fingers overlap the later decoration");
  }
  for (const [x0, x1, before, after] of [
    [0, 345, 0.51, 0.57],
    [346, 692, 0.57, 0.64],
  ]) {
    const earlier = snapshot(before),
      later = snapshot(after);
    let checked = 0;
    for (let y = 970; y < 1002; y++) {
      for (let x = x0; x <= x1; x++) {
        const i = (y * under.width + x) * 4 + 3;
        if (under.data[i] < 128 || armour.data[i] !== 0) continue;
        assert.equal(earlier[i], under.data[i]);
        assert.equal(later[i], 0);
        checked++;
      }
    }
    assert.ok(checked > 100);
  }
  layer.release();
});

test("the entry mount selects this generation while the scroll scene keeps its existing one", () => {
  const engine = readFileSync(
    new URL("../src/lib/teloboros-rx-engine.ts", import.meta.url),
    "utf8",
  );
  assert.match(
    engine,
    /options\.entry \? \{ eager: true, generation: teloborosEntrySkinGeneration \} : \{ prewarm: true \}/,
  );
  assert.match(engine, /export const teloborosEntrySkinGeneration = Object\.freeze\(/);
  assert.match(engine, /export const teloborosSkinGeneration = Object\.freeze\(/);
  assert.match(engine, /generation: teloborosSkinGeneration/);
});

for (const rider of [
  ["far-from-suit", "FAR_FROM_SUIT", { ultra: "ultra-body" }],
  ["meta-unitas-rx-suit", "META_UNITAS_RX", {}],
  ["illusionculum-suit", "ILLUSIONCULUM_SUIT", { ultraMore: "ultra" }],
]) {
  const [module, prefix, intermediate] = rider;
  test(
    prefix + " fits hands and boots to its own plates and draws the selected art in order",
    async () => {
      const suit = await import("../src/lib/" + module + ".ts");
      const { withFittedFormGeneration } = await import("../src/lib/fitted-form-generation.ts");
      const size = suit[prefix + "_SIZE"];
      const pieces = suit[prefix + "_PIECES"];
      const [undersuit, unlit, atlas] = await Promise.all([
        rawImage(suit[prefix + "_UNDERSUIT"]),
        rawImage(suit[prefix + "_FIGURE"]),
        rawImage(suit[prefix + "_ATLAS"].src),
      ]);
      const width = Math.ceil(size.width / NANITE_SKIN.grid);
      const height = Math.ceil(size.height / NANITE_SKIN.grid);
      const time = Float32Array.from({ length: width * height }, (_, i) =>
        i % width < width / 2 ? 0.25 : 0.65,
      );
      const calls = [];
      const doc = makeDocument();
      let disposed = false;
      const base = {
        *prepare() {
          yield;
          return {
            field: { width, height, time },
            form(_ctx, _from, _to, fromKey, toKey, u) {
              calls.push([fromKey, toKey, u]);
              return true;
            },
            release() {
              disposed = true;
            },
          };
        },
      };
      const generation = withFittedFormGeneration(base, "#fff", intermediate);
      const layer = finish(
        generation.prepare({ document: doc, size, undersuit, unlit, atlas, pieces }),
      );
      const snapshot = (progress) => pixelsOf(layer.undersuitAt(progress), doc).slice();
      const middle = snapshot(0.47);
      const end = snapshot(1);
      for (const [group, minY, maxY] of [
        ["arms", 0.44, 0.6],
        ["legs", 0.78, 1],
      ]) {
        for (const side of ["l", "r"]) {
          const matte = new Uint8ClampedArray(size.width * size.height);
          for (const p of pieces.filter(
            (piece) => piece.group === group && piece.id.endsWith("-" + side),
          )) {
            for (let y = 0; y < p.h; y++)
              for (let x = 0; x < p.w; x++) {
                const at = (p.y + y) * size.width + p.x + x;
                const alpha = atlas.data[((p.ay + y) * atlas.width + p.ax + x) * 4 + 3];
                matte[at] = alpha + matte[at] * (1 - alpha / 255);
              }
          }
          let checked = 0,
            covered = 0;
          for (let y = Math.ceil(size.height * minY); y < Math.floor(size.height * maxY); y++) {
            for (let x = 0; x < size.width; x++) {
              const sideWidth = group === "arms" ? 0.3 : 0.49;
              if (side === "l" ? x >= sideWidth * size.width : x < (1 - sideWidth) * size.width)
                continue;
              const at = y * size.width + x;
              const original = undersuit.data[at * 4 + 3];
              if (original < 128) continue;
              if (matte[at]) {
                if (matte[at] === 255 && unlit.data[at * 4 + 3] === 255) {
                  assert.equal(end[at * 4 + 3], original);
                  covered++;
                }
                continue;
              }
              assert.equal(middle[at * 4 + 3], side === "l" ? 0 : undersuit.data[at * 4 + 3]);
              assert.equal(end[at * 4 + 3], 0);
              checked++;
            }
          }
          assert.ok(covered > 0, group + " " + side + " keeps the wearer beneath its plate");
          // In these registered paintings only Meta's left boot leaves opaque
          // toes outside its plate. Both gauntlets have exposed fingers.
          const protrudes = group === "arms" || (prefix === "META_UNITAS_RX" && side === "l");
          assert.equal(checked > 0, protrudes, group + " " + side + " outer contour");
        }
      }
      assert.deepEqual(snapshot(0.47), middle);
      const art = {},
        body = {};
      const drawCalls = [];
      const ctx = {
        save() {},
        restore() {},
        drawImage(image) {
          drawCalls.push(image);
        },
        getTransform() {
          return { a: 1 };
        },
      };
      const key = Object.keys(intermediate)[0] ?? "ultra";
      const bodyKey = intermediate[key];
      const sheets = bodyKey ? { [bodyKey]: body } : {};
      for (const q of [0, 0.4, 0.8, 1])
        layer.selectedForm.draw(ctx, q, undersuit, null, art, sheets, key);
      assert.deepEqual(
        calls.map(([from, to]) => [from, to]),
        [
          ["undersuit", bodyKey ?? key],
          [bodyKey ?? "undersuit", key],
        ],
      );
      assert.deepEqual(drawCalls, [undersuit, art]);
      layer.release();
      assert.equal(disposed, true);
    },
  );
}
