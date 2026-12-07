import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  posterImageFit,
  refractPosterGlass,
  seatPosterLens,
} from "../src/components/dream-chapter/dream-poster-refraction.ts";

test("the lens uses the same contain, cover and off-center crop as the responsive artwork", () => {
  assert.deepEqual(posterImageFit(100, 50, 50, 50, "contain", "100% 50%"), {
    x: 50,
    y: 0,
    w: 50,
    h: 50,
  });
  assert.deepEqual(posterImageFit(100, 50, 50, 50, "cover", "50% 25%"), {
    x: 0,
    y: -12.5,
    w: 100,
    h: 100,
  });
  assert.deepEqual(posterImageFit(100, 50, 80, 20, "fill", "50% 50%"), {
    x: 0,
    y: 0,
    w: 100,
    h: 50,
  });
});

test("the lens moves inside letterboxed artwork without changing hit areas", () => {
  const home = { x: 880, y: 431, width: 94, height: 44 };
  const art = { left: 390, top: 443, right: 674, bottom: 870 };
  assert.deepEqual(seatPosterLens(home, art), { x: 572, y: 451 });
  assert.deepEqual(seatPosterLens({ ...home, x: 480, y: 510 }, art), { x: 480, y: 510 });
  assert.equal(seatPosterLens(home, { ...art, right: 425 }), null);
});

test("glass preserves a solid color, bends a line at the rim and leaves corners transparent", () => {
  const w = 90;
  const h = 44;
  const pad = 17;
  const stride = w + 2 * pad;
  const data = new Uint8ClampedArray(stride * (h + 2 * pad) * 4);
  const result = new Uint8ClampedArray(w * h * 4);
  const at = (x, y) => (y * w + x) * 4;
  for (let i = 0; i < data.length; i += 4) data.set([115, 82, 53, 255], i);
  refractPosterGlass(data, result, w, h);
  assert.deepEqual([...result.slice(at(45, 22), at(45, 22) + 4)], [115, 82, 53, 255]);
  assert.equal(result[3], 0);

  // A horizontal step just outside the sampling center of the top rim.
  for (let i = 0; i < data.length; i += 4) {
    const y = Math.floor(i / 4 / stride) - pad;
    data.set(y >= 5 ? [255, 255, 255, 255] : [0, 0, 0, 255], i);
  }
  refractPosterGlass(data, result, w, h);
  assert.ok(result[at(45, 2)] > 220, "upper rim bends samples upward into the lens");
  assert.ok(result[at(45, 8)] > 220, "the inner sample stays bright");
});

test("Dream's optics css and lazy renderer are gated behind the existing glass style", () => {
  const text = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
  const route = text("src/components/dream-chapter/dream-chapter.tsx");
  const loader = text("src/components/dream-chapter/dream-liquid-optics.tsx");
  const css = text("src/styles-dream-route-finish.css");
  assert.match(route, /<DreamLiquidOptics pageRef=\{pageRef\} \/>/);
  assert.match(loader, /buttonStyle === "liquid"/);
  assert.match(loader, /worldEffects !== "economy"/);
  assert.match(loader, /prefers-reduced-transparency/);
  assert.match(loader, /void import\("\.\/dream-poster-refraction"\)/);
  assert.equal(css.match(/html\[data-button-style="liquid"\]/g)?.length, 4);
  assert.match(css, /prefers-reduced-motion: reduce/);
});
