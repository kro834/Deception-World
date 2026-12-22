// REXONANCE MAX's transformation (owner, 2026-11-12: 「レクソナンスサーガ・マックス
// は緑の炎に焼かれて爆散して変身する。」; 2026-12-09: 「マックスへの変身アニメーショ
// ンも大幅に改善して。」). The standard suit-up, then the finished suit burns in
// Rexonance's forest-green fire, explodes apart, and MAX stands in the blast
// as the fire clears (src/lib/rexonance-max-blast.js), in the scroll and in
// the selected entry.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  MAX_BLAST,
  createRexonanceMaxBlast,
  maxBlastChar,
  maxBlastCracks,
  maxBlastDraw,
  maxBlastFire,
  maxBlastFlash,
  maxBlastGlowing,
  maxBlastHeat,
  maxBlastLit,
  maxBlastReach,
  maxBlastReveal,
  maxBlastRoar,
  maxBlastShade,
  maxBlastSwell,
  maxFlameColour,
} from "../src/lib/rexonance-max-blast.js";
import { MAX_ENTRY, ULTRA_ENTRY, createRexonanceDirectAssembly } from "../src/lib/rexonance-direct-assembly.js";
import {
  ASSEMBLY_BEATS,
  FORM_PLAY_MS,
  MAX_SCROLL_AURA,
  MAX_SCROLL_BLAST,
  ULTRA_SCROLL_BURN,
} from "../src/lib/rexonance-resonance.js";
import { REXONANCE_MOVIE_CLIPS } from "../src/lib/rexonance-movie-clips.ts";
import { planShards, shardOutline, shardSites } from "../src/lib/rexonance-max-shards.js";
import { MAX_FIRE_FRAGMENT } from "../src/lib/rexonance-max-fire-shader.js";
import { createRexonanceUltraBurn } from "../src/lib/rexonance-ultra-burn.js";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const SIZE = { width: 60, height: 120 };
const CORE = [30, 30];
// A canvas reaching 8 px above the figure, 12 beside it, none below.
const BOUNDS = new Float32Array([-12, -8, 72, 120]);

/** A document whose canvases record every call and count what is made. */
function recordingDocument(readPixels = (w, h) => new Uint8ClampedArray(w * h * 4).fill(255)) {
  const calls = [];
  const pixelReads = [];
  const made = { canvases: 0, imageData: 0, gradients: 0, reads: 0 };
  const createElement = () => {
    made.canvases += 1;
    const canvas = { width: 0, height: 0 };
    const state = { globalAlpha: 1, globalCompositeOperation: "source-over", fillStyle: "" };
    const gradient = () => ((made.gradients += 1), { addColorStop() {} });
    const ctx = new Proxy(state, {
      get(target, key) {
        if (key in target) return target[key];
        if (key === "canvas") return canvas;
        if (key === "createImageData")
          return (w, h) => {
            const pixels = new Uint8ClampedArray(w * h * 4);
            const index = made.imageData++;
            pixelReads[index] = 0;
            return {
              width: w,
              height: h,
              get data() {
                pixelReads[index]++;
                return pixels;
              },
            };
          };
        if (key === "getImageData")
          return (x, y, w, h) => ((made.reads += 1), { data: readPixels(w, h) });
        if (key === "createRadialGradient" || key === "createLinearGradient") return gradient;
        return (...args) =>
          calls.push({ target: canvas, method: key, args, alpha: target.globalAlpha, mode: target.globalCompositeOperation, fill: target.fillStyle });
      },
      set(target, key, value) {
        target[key] = value;
        return true;
      },
    });
    canvas.getContext = () => ctx;
    return canvas;
  };
  return { document: { createElement }, calls, made, pixelReads };
}

/** The caller's canvas: records its calls (with the translate in force). */
function sink() {
  const drawn = [];
  const state = { globalAlpha: 1, globalCompositeOperation: "source-over", fillStyle: "", at: [0, 0] };
  const ctx = new Proxy(state, {
    get(t, key) {
      if (key in t) return t[key];
      if (key === "createRadialGradient" || key === "createLinearGradient") return () => ({ addColorStop() {} });
      if (key === "translate") return (x, y) => ((t.at = [t.at[0] + x, t.at[1] + y]), drawn.push({ method: key, args: [x, y] }));
      if (key === "save") return () => ((t.saved = t.at), drawn.push({ method: key }));
      if (key === "restore") return () => ((t.at = t.saved ?? [0, 0]), drawn.push({ method: key }));
      return (...args) => drawn.push({ method: key, args, mode: t.globalCompositeOperation, alpha: t.globalAlpha, fill: t.fillStyle, at: t.at });
    },
    set(t, key, value) {
      t[key] = value;
      return true;
    },
  });
  return { ctx, drawn };
}

test("MAX and ULTRA clear the filter footprint before clipping a shrinking armour mask", () => {
  for (const make of [createRexonanceMaxBlast, createRexonanceUltraBurn]) {
    for (const coarse of [false, true]) {
      const { document, calls } = recordingDocument();
      const effect = make(document, SIZE, CORE, coarse);
      const standard = {};
      const next = {};
      const { ctx, drawn } = sink();
      const paint = (u) => {
        calls.length = drawn.length = 0;
        effect.draw(ctx, u, standard, next, 4.1);
        const transfers = drawn.filter(
          ({ method, args }) =>
            method === "drawImage" && args.length === 9 &&
            args[0].width === SIZE.width && args[0].height === SIZE.height,
        );
        assert.ok(transfers.length, `${make.name} must draw masked armour at ${u}`);
        for (const { args: [source, x, y, w, h] } of transfers) {
          const pass = calls.filter(({ target }) => target === source);
          assert.equal(
            pass.filter(({ method }) => method === "clearRect").length,
            transfers.filter(({ args }) => args[0] === source).length,
            "clear once per cut, including its border on the first pass",
          );
          const clip = pass.findIndex(({ method }) => method === "clip");
          assert.ok(clip > 0);
          assert.equal(pass[clip - 1].method, "rect");
          assert.deepEqual(pass[clip - 1].args, [x, y, w, h], "the visible bounds stay fixed");
          // A clear inside the clip cannot remove the last pose just outside it.
          assert.ok(
            pass.slice(0, clip).some(({ method, args: [l, t, width, height] }) =>
              method === "clearRect" && l <= Math.max(0, x - 2) && t <= Math.max(0, y - 2) &&
              l + width >= Math.min(SIZE.width, x + w + 2) &&
              t + height >= Math.min(SIZE.height, y + h + 2),
            ),
            `${make.name}: the filter must sample transparent neighbours at ${u}`,
          );
        }
        return transfers[0].args[3] * transfers[0].args[4];
      };
      const wide = paint(0.46);
      assert.ok(paint(0.16) < wide, "scrolling back exposes the earlier frame's edges");
      assert.equal(paint(0.46), wide);
      effect.dispose();
    }
  }
});

test("the play's beats: kindle, the whole figure burns, white heat, the blast, MAX in the fire, out", () => {
  const B = MAX_BLAST;
  // It kindles slowly at the reactor; the front has covered the whole
  // figure (and the floor) before the heat swells.
  assert.ok(B.ignite[0] === 0 && B.ignite[1] > B.front[0] && B.front[0] > 0);
  assert.ok(B.front[1] - B.front[0] >= 0.3, "the fire spreads over a third of the play");
  assert.ok(B.floor[0] > B.front[0] && B.floor[1] <= B.front[1]);
  assert.ok(B.front[1] + B.catch <= B.swell[1], "everything is fully alight by the swell's height");
  // The blast comes out of the swell; MAX is revealed from it; the fire on
  // MAX subsides slowly (longer than it took to spread) and is out before
  // the quiet, before u = 1 (the caller's exact art).
  assert.equal(B.swell[1], B.burst);
  assert.equal(B.flash[0], B.burst);
  assert.ok(B.reveal[0] >= B.burst && B.reveal[1] <= B.clear[0] + 0.03);
  assert.ok(B.clear[1] - B.clear[0] >= 0.25, "slow extinction");
  assert.ok(B.clear[1] < B.quiet && B.quiet < 1);
  assert.ok(B.plates.coarse < B.plates.fine && B.sparks.coarse < B.sparks.fine);
  // Fire climbs: the same distance above the reactor is reached first.
  assert.ok(maxBlastReach(30, 0, CORE) < maxBlastReach(30, 60, CORE));
  assert.equal(maxBlastLit(0), B.front[0]);
  assert.equal(maxBlastLit(1), B.front[1]);
  for (const at of [maxBlastLit(0), maxBlastLit(0.5), maxBlastLit(1)]) {
    assert.equal(maxBlastFire(at - 0.001, at), 0, "nothing burns before the front");
    assert.ok(maxBlastFire(B.swell[1] - 0.02, at) > 0.99, "the whole figure burns at full");
    assert.ok(maxBlastFire(B.burst + 0.02, at) > 0.99, "it still burns as MAX stands in the blast");
    assert.equal(maxBlastFire(B.clear[1], at), 0);
    assert.equal(maxBlastFire(1, at), 0);
    assert.ok(maxBlastChar(B.burst, at) > 0.99, "the old armour is charred before it blows");
  }
  // MAX shows only from the blast, core first, and is whole after it.
  assert.equal(maxBlastReveal(B.burst - 0.001, 0), 0);
  assert.ok(maxBlastReveal(B.reveal[0] + 0.03, 0) > 0.99);
  assert.ok(maxBlastReveal(B.reveal[0] + 0.03, 1) < 0.01);
  assert.equal(maxBlastReveal(B.reveal[1], 1), 1);
  // Monotone in u (a scroll scrubs it both ways).
  for (const r of [0, 0.5, 1]) {
    let last = 0;
    for (let u = 0; u <= 1; u += 0.005) {
      const v = maxBlastReveal(u, r);
      assert.ok(v >= last - 1e-12);
      last = v;
    }
  }
  // The heat: white at the reactor before the blast, a flash at it, gone.
  assert.equal(maxBlastSwell(B.swell[0]), 0);
  assert.ok(maxBlastSwell(B.burst - 0.001) > 0.99);
  assert.equal(maxBlastSwell(B.burst), 0);
  assert.ok(maxBlastFlash(B.burst) > 0.5, "the flash is up at the blast itself");
  assert.equal(maxBlastFlash(B.flash[1] + 0.001), 0);
  assert.ok(maxBlastRoar(B.burst + 0.01) > 0.99 && maxBlastRoar(B.burst - 0.001) === 0);
  assert.equal(maxBlastRoar(B.quiet), 0);
  // MAX is dark in its fire at first and its colours come up as it clears.
  assert.equal(maxBlastShade(B.reveal[0] - 0.001), 0);
  assert.ok(maxBlastShade(B.reveal[0]) > 0 && maxBlastShade(B.reveal[0]) <= B.shade);
  assert.equal(maxBlastShade(B.clear[1]), 0);
  assert.equal(maxBlastHeat(0), 0);
  assert.equal(maxBlastHeat(B.quiet), 0);
});

test("the build-up: the reactor draws the fire in, the charred armour cracks, MAX glows from the blast", () => {
  const B = MAX_BLAST;
  // Drawn in only once the whole figure has burnt, all of it by the blast.
  assert.ok(B.draw[0] > B.front[1] && B.draw[1] <= B.burst);
  assert.equal(maxBlastDraw(B.draw[0]), 0);
  assert.ok(maxBlastDraw(B.burst - 0.001) > 0.99);
  assert.equal(maxBlastDraw(B.burst), 0, "let go at the blast");
  // (The shader keeps the same beats.)
  assert.ok(MAX_FIRE_FRAGMENT.includes(`u < ${B.burst} ? smoothstep(${B.draw[0]}, ${B.draw[1]}, u)`));
  assert.ok(MAX_FIRE_FRAGMENT.includes(`(u - ${B.burst}) / 0.17`));
  // The flames are the figure's size, not its painting's: a frame a quarter
  // wider would send them flat against the top of their sheet.
  assert.ok(MAX_FIRE_FRAGMENT.includes("const float TALL = 1040.0 / 571.0;"));
  assert.ok(MAX_FIRE_FRAGMENT.includes("float wide = TALL / shape.w;"));
  assert.equal(MAX_FIRE_FRAGMENT.match(/shape\.w/g).length, 1);
  // The cracks run from the reactor outward, in armour already charred.
  assert.ok(B.cracks[0] >= B.front[1] && B.cracks[1] <= B.burst);
  assert.equal(maxBlastCracks(B.cracks[0], 0), 0);
  for (let u = B.cracks[0]; u < B.cracks[1]; u += 0.01)
    assert.ok(maxBlastCracks(u, 0) >= maxBlastCracks(u, 1));
  assert.equal(maxBlastCracks(B.burst, 1), 1);
  // MAX is at his own colours well before the exact art.
  assert.equal(maxBlastGlowing(B.reveal[0] - 0.001), 0);
  assert.equal(maxBlastGlowing(B.reveal[0]), 1);
  assert.equal(maxBlastGlowing(B.glow[1]), 0);
  assert.ok(B.glow[1] < B.clear[1]);
});

test("the old armour breaks into shards of itself: every piece from its own place, none lost, none moved at rest", () => {
  const size = { width: 571, height: 1040 };
  const core = [284.2, 275.3];
  const cols = 108;
  const rows = 197;
  // A body: wider at the shoulders, two legs.
  const solid = (i) => {
    const x = (((i % cols) + 0.5) * size.width) / cols;
    const y = ((Math.floor(i / cols) + 0.5) * size.height) / rows;
    return Math.abs(x - 285) < (y < 500 ? 190 : 130) && (y < 620 || Math.abs(x - 285) > 35);
  };
  for (const coarse of [false, true]) {
    const plan = planShards(size, core, cols, rows, solid, coarse);
    assert.deepEqual(plan, planShards(size, core, cols, rows, solid, coarse), "the same break every time");
    assert.ok(plan.pieces.length >= (coarse ? 40 : 70) && plan.pieces.length <= (coarse ? 90 : 140), `${plan.pieces.length}`);
    // The pieces are Voronoi cells: together they cover the armour once.
    const area = (shape) => {
      let sum = 0;
      for (let k = 0; k < shape.length; k += 2) {
        const n = (k + 2) % shape.length;
        sum += shape[k] * shape[n + 1] - shape[n] * shape[k + 1];
      }
      return Math.abs(sum) / 2;
    };
    const sites = shardSites(size, core, coarse);
    const box = [-60, -60, size.width + 60, size.height + 60];
    let whole = 0;
    for (let i = 0; i < sites.length / 2; i += 1) whole += area(shardOutline(sites, i, box));
    assert.ok(Math.abs(whole - 691 * 1160) < 1, "no gap and no overlap");
    const inside = (x, y) => plan.pieces.some((p) => x >= p.x && x <= p.x + p.w && y >= p.y && y <= p.y + p.h);
    for (let i = 0; i < cols * rows; i += 7)
      if (solid(i)) assert.ok(inside((((i % cols) + 0.5) * size.width) / cols, ((Math.floor(i / cols) + 0.5) * size.height) / rows));
    for (const [k, p] of plan.pieces.entries()) {
      // Each keeps its own place on the sheet…
      assert.ok(p.sx >= 0 && p.sy >= 0 && p.sx + p.tw <= plan.width && p.sy + p.th <= plan.height);
      for (const o of plan.pieces.slice(k + 1))
        assert.ok(p.sx + p.tw <= o.sx || o.sx + o.tw <= p.sx || p.sy + p.th <= o.sy || o.sy + o.th <= p.sy);
      // …and leaves away from the reactor, never through MAX.
      if (Math.hypot(p.cx - core[0], p.cy - core[1]) > 160)
        assert.ok(p.dx * (p.cx - core[0]) + p.dy * (p.cy - core[1]) > 0);
    }
    assert.ok(plan.width * plan.height <= 1.3e6, "a small sheet");
  }
});

test("the fire is Rexonance's forest green: never gold, never lime, pale only at its core", () => {
  const rgb = (t) => maxFlameColour(t).match(/\d+/g).slice(0, 3).map(Number);
  for (let t = 0; t <= 1.0001; t += 0.05) {
    const [r, g, b] = rgb(t);
    assert.ok(g >= r && g >= b, `${t}: green leads (${r} ${g} ${b})`);
    assert.ok(r < 0.9 * g || t > 0.9, `${t}: no gold or lime (${r} ${g})`);
  }
  // The body of the fire is a forest green, not a bright lime.
  const [r, g, b] = rgb(0.6);
  assert.ok(g < 200 && r < 80 && b < 90, `${r} ${g} ${b}`);
  // The module paints no gold of its own.
  const source = read("src/lib/rexonance-max-blast.js");
  assert.doesNotMatch(source, /gold|#ffd|#fc[0-9a-f]|rgb\(2[0-5]\d 2[01]\d \d{1,2} /i);
  assert.match(source, /RAMP_SOOTY/);
  // Fine points, no streaks: nothing is stroked but the plates' rims, once.
  assert.doesNotMatch(source, /lineTo\([^)]*\)[\s\S]{0,80}stroke\(\)[\s\S]{0,40}\/\/ trail/);
});

test("completed reveal skips armour masks while CPU fire keeps moving and seeks back", () => {
  const { document, pixelReads, calls } = recordingDocument();
  const blast = createRexonanceMaxBlast(document, SIZE, CORE, false);
  const standard = {};
  const max = {};
  const { ctx, drawn } = sink();
  blast.prepare(standard, max);
  // Jump straight into the aftermath with no earlier flame to keep it alive.
  const cold = pixelReads.slice();
  blast.draw(ctx, 0.72, standard, max, 0.5, BOUNDS);
  assert.deepEqual(pixelReads.slice(0, 3), cold.slice(0, 3));
  assert.ok(pixelReads[3] > cold[3]);

  const partial = (MAX_BLAST.reveal[0] + MAX_BLAST.reveal[1]) / 2;
  blast.draw(ctx, partial, standard, max, 1, BOUNDS);
  const before = pixelReads.slice();

  for (const u of [MAX_BLAST.reveal[1], 0.72]) {
    drawn.length = 0;
    blast.draw(ctx, u, standard, max, 2 * u, BOUNDS);
    assert.ok(drawn.some((c) => c.method === "drawImage" && c.args[0] === max));
    assert.deepEqual(pixelReads.slice(0, 3), before.slice(0, 3));
  }
  assert.ok(pixelReads[3] > before[3], "the fallback heat field still animates");
  drawn.length = 0;
  blast.draw(ctx, partial, standard, max, 2, BOUNDS);
  assert.deepEqual(pixelReads.slice(0, 3), before.slice(0, 3));
  assert.ok(drawn.some((c) => c.method === "drawImage" && c.mode === "destination-out"));
  assert.ok(!drawn.some((c) => c.method === "drawImage" && c.args[0] === max));
  calls.length = 0;
  blast.draw(ctx, partial - 0.01, standard, max, 2.1, BOUNDS);
  assert.ok(pixelReads[0] > before[0]);
  assert.equal(calls.filter((c) => c.method === "putImageData").length, 4, "three masks plus CPU fire");
});

test("the renderer makes everything once; a frame allocates nothing and the body never moves", () => {
  for (const coarse of [false, true]) {
    const { document, made, calls } = recordingDocument();
    const blast = createRexonanceMaxBlast(document, SIZE, CORE, coarse);
    const standard = { art: "standard" };
    const max = { art: "max" };
    const { ctx, drawn } = sink();
    blast.prepare(standard, max);
    const before = { ...made };
    const steps = [0.02, 0.1, 0.3, 0.5, 0.57, 0.58, 0.6, 0.65, 0.7, 0.8, 0.9, 0.97, 0.3, 0.6];
    let sheets = 0;
    for (const [k, u] of steps.entries()) {
      drawn.length = calls.length = 0;
      blast.draw(ctx, u, standard, max, 1.3 + k * 0.1, BOUNDS);
      for (const c of drawn.filter((c) => c.method === "drawImage" && (c.args[0] === standard || c.args[0] === max)))
        assert.deepEqual(c.args.slice(1), [0, 0, SIZE.width, SIZE.height], `the art stays put at ${u}`);
      // The fire is one sheet over the whole figure, rising above it, inside
      // the canvas's reach (clipped to it); no flame is drawn on its own
      // (owner, 2026-12-11: 「点々としています。全体で燃える様に」).
      const fire = drawn.filter(
        (c) => c.method === "drawImage" && c.args.length === 9 && c.mode === "screen" && c.args[5] === 0 && c.args[7] === SIZE.width && c.args[6] < 0,
      );
      if (u > 0.2 && u < MAX_BLAST.clear[0]) assert.equal(fire.length, 1, `${u}: one sheet of fire`);
      if (fire.length) {
        sheets += 1;
        assert.ok(drawn.some((c) => c.method === "clip"), `${u}: the sheet stays inside the canvas`);
      }
      // (No embers: the sheet's little square sprites, 16 px, before the blast.)
      const sprites = drawn.filter((c) => c.method === "drawImage" && c.args.length === 9 && c.args[3] === 16 && c.args[4] === 16 && u < MAX_BLAST.burst);
      assert.equal(sprites.length, 0, `${u}: no flame of its own before the blast`);
      // …and no glow or ring is cut by its edges (untransformed sprites
      // wider than a tongue: the glows, 64 px, and the ring, 128).
      for (const c of drawn.filter((c) => c.method === "drawImage" && c.args.length === 9 && c.args[3] === c.args[4] && c.args[3] >= 64 && c.at[0] === 0 && c.at[1] === 0)) {
        const [x, y, w, h] = c.args.slice(5);
        assert.ok(x >= -12 - 1e-6 && y >= -8 - 1e-6 && x + w <= 72 + 1e-6 && y + h <= 120 + 1e-6, `${u}: ${[x, y, w, h]}`);
      }
      // After the quiet nothing of the play is drawn but the art.
      if (u >= MAX_BLAST.quiet) assert.ok(drawn.every((c) => c.method !== "drawImage" || c.args[0] === standard || c.args[0] === max));
    }
    assert.ok(sheets > 0);
    assert.deepEqual(made, before, "no canvases, image data or gradients per frame");
    assert.equal(made.reads, before.reads);
    blast.dispose();
  }
});

test("a held MAX pose reuses its masks but the whole fire still moves; scrubbing restores the masks", () => {
  for (const coarse of [false, true]) {
    const { document, made, calls } = recordingDocument();
    const blast = createRexonanceMaxBlast(document, SIZE, CORE, coarse);
    const standard = {};
    const max = {};
    const { ctx, drawn } = sink();
    blast.prepare(standard, max);
    const before = { ...made };
    const frame = (u, clock) => {
      calls.length = drawn.length = 0;
      blast.draw(ctx, u, standard, max, clock, BOUNDS);
      const uploads = calls.filter((c) => c.method === "putImageData");
      // Only the heat field extends above the figure.
      const isHeat = (c) => c.target.height > Math.ceil((c.target.width * SIZE.height) / SIZE.width);
      const heat = uploads.filter(isHeat);
      assert.equal(heat.length, 1, `one heat upload at ${u}`);
      assert.ok(drawn.some((c) => c.method === "drawImage" && c.args[0] === heat[0].target));
      const masks = calls.filter((c) => c.method === "drawImage" && c.mode === "destination-in");
      return {
        heat: heat[0].args[0].data.slice(),
        masks: masks.map((c) => c.args[0]),
        updates: uploads.filter((c) => !isHeat(c)).map((c) => c.args[0].data.slice()),
      };
    };
    const start = frame(0.6, 1);
    assert.equal(start.updates.length, 3, "char, glow and reveal");
    assert.equal(new Set(start.masks).size, 3);
    const held = frame(0.6, 1.03);
    assert.equal(held.updates.length, 0, "no new mask uploads");
    assert.deepEqual(held.masks, start.masks, "all layers still draw through their masks");
    assert.notDeepEqual(held.heat, start.heat, "clock-dependent fire is never cached");
    // A seek may have left the entire burn window without painting u=0 or u=1.
    blast.resetHeat();
    blast.resetHeat();
    const resumed = frame(0.6, 1);
    assert.equal(resumed.updates.length, 0, "leaving the burn keeps the registered masks");
    assert.deepEqual(resumed.heat, start.heat, "the fire starts cold at the same pose");
    assert.deepEqual(frame(0.6, 1.03).heat, held.heat, "the noise restarts with the fire");
    const moved = frame(0.62, 1.04);
    assert.notDeepEqual(moved.updates, start.updates);
    const [begin, end] = MAX_BLAST.reveal;
    assert.equal(frame(end, 1.05).updates.length, 0, "the last reveal cell is complete");
    assert.equal(frame(0.7, 1.06).updates.length, 0, "MAX stays fully revealed");
    assert.deepEqual(frame(0.6, 1.07).updates, start.updates, "reverse restores every mask byte");
    assert.equal(frame(begin, 1.08).updates.length, 2, "only the char and glow remain");
    assert.deepEqual(frame(0.6, 1.09).updates, start.updates, "the reveal restarts cleanly");
    assert.deepEqual(made, before, "no new canvases, image data, gradients or reads");
    blast.dispose();
  }
});

test("changing either suit at the same MAX progress invalidates the old mask geometry", () => {
  let height = 1;
  const { document, made, calls } = recordingDocument((w, h) =>
    new Uint8ClampedArray(w * h * 4).fill(255, 0, w * Math.floor(h * height) * 4),
  );
  const blast = createRexonanceMaxBlast(document, SIZE, CORE, true);
  const { ctx } = sink();
  const frame = (standard, max) => {
    calls.length = 0;
    blast.draw(ctx, 0.6, standard, max, 1, BOUNDS);
    // The reveal mask erases the old armour and seats MAX through the same canvas.
    // (At the figure's size: the cracks are cut on sheets of half of it.)
    const masks = calls.filter(
      (c) => c.method === "drawImage" && c.mode === "destination-in" && c.args[3] === SIZE.width,
    );
    assert.equal(masks.length, 4, "char, glow, then two reveal passes");
    const mask = masks.at(-1).args[0];
    assert.equal(masks.at(-2).args[0], mask);
    const upload = calls.find((c) => c.method === "putImageData" && c.target === mask);
    assert.ok(upload, "a replacement triggers a fresh reveal upload");
    return upload.args[0].data.slice();
  };
  const standard = {};
  const max = {};
  const replacement = {};
  const original = frame(standard, max);
  height = 0.5;
  const changed = frame(replacement, max);
  assert.notDeepEqual(changed, original, "draw notices the new standard");
  height = 1;
  const newMax = {};
  blast.prepare(replacement, newMax);
  assert.deepEqual(frame(replacement, newMax), original, "prepare notices the new MAX");
  assert.equal(made.reads, 3, "one registration per art pair");
  blast.dispose();
});

// Inspect the sheet actually drawn, including a repaint from a previous upload.
function fireProbe(coarse, readPixels) {
  const { document, calls } = recordingDocument(readPixels);
  const blast = createRexonanceMaxBlast(document, SIZE, CORE, coarse);
  const { ctx, drawn } = sink();
  const standard = {};
  const max = {};
  let pixels;
  return {
    draw(u, clock, art = max) {
      calls.length = drawn.length = 0;
      blast.draw(ctx, u, standard, art, clock, BOUNDS);
      const sheet = drawn.find(
        (c) => c.method === "drawImage" && c.mode === "screen" &&
          c.args[5] === 0 && c.args[6] < 0 && c.args[7] === SIZE.width,
      );
      if (!sheet) return null;
      const canvas = sheet.args[0];
      const upload = calls.find((c) => c.method === "putImageData" && c.target === canvas);
      if (upload) pixels = upload.args[0].data.slice();
      return {
        pixels,
        uploaded: Boolean(upload),
        width: canvas.width,
        height: canvas.height,
        alpha: sheet.alpha,
      };
    },
    dispose: blast.dispose,
  };
}

test("repainting the same MAX frame keeps the fire and its next random step unchanged", () => {
  for (const coarse of [true, false]) {
    const probe = fireProbe(coarse);
    const control = fireProbe(coarse);
    const first = probe.draw(0.58, 1);
    assert.deepEqual(first, control.draw(0.58, 1));
    const repeated = probe.draw(0.58, 1);
    assert.equal(repeated.uploaded, false);
    assert.equal(repeated.pixels, first.pixels);
    const scrub = probe.draw(0.61, 1);
    assert.ok(scrub.uploaded, "a different pose at the same clock still updates");
    assert.deepEqual(scrub, control.draw(0.61, 1));
    assert.deepEqual(probe.draw(0.61, 1.02), control.draw(0.61, 1.02));
    probe.dispose();
    control.dispose();
  }
});

test("rewinding MAX cools only the receding front, keeping tongues over the lit armour", () => {
  for (const coarse of [true, false]) {
    // A band at the reactor and a distant foot at the very last cell.
    const probe = fireProbe(coarse, (w, h) => {
      const data = new Uint8ClampedArray(w * h * 4);
      const row = Math.floor(h / 4);
      data.fill(255, row * w * 4, (row + 3) * w * 4);
      data.fill(255, -4);
      return data;
    });
    for (let i = 0; i < 6; i++) probe.draw(0.58, i / 60);
    const hot = probe.draw(0.58, 6 / 60);
    assert.ok(hot.pixels.at(-1) > 0, "the foot burns at the peak");
    const rows = Math.ceil((hot.width * SIZE.height) / SIZE.width);
    const band = hot.height - rows + Math.floor(rows / 4);
    const lit = (v, i) => i % 4 === 3 && v > 0;
    for (const [i, u] of [0.29, 0.28, 0.27].entries()) {
      const { pixels, width } = probe.draw(u, (7 + i) / 60);
      assert.ok(pixels.subarray(0, (band - 1) * width * 4).some(lit), "rising heat survives");
      assert.ok(!pixels.subarray((band + 4) * width * 4).some(lit), "no fire from the unlit foot");
    }
    assert.equal(probe.draw(0.02, 0.2), null, "no residual fire before ignition");
    probe.dispose();
  }
});

test("MAX's airborne fire fades through the clearing, with a clean start after quiet or a seek", () => {
  for (const coarse of [true, false]) {
    const probe = fireProbe(coarse);
    const peak = probe.draw(0.58, 0);
    assert.equal(probe.draw(MAX_BLAST.clear[0], 0.02).alpha, peak.alpha);
    assert.equal(probe.draw(0.8, 0.03).alpha, peak.alpha, "the blast's afterglow stays intact");
    const afterglow = probe.draw(0.84, 0.035);
    assert.ok(afterglow.alpha > peak.alpha * 0.7 && afterglow.alpha < peak.alpha * 0.72);
    const fading = probe.draw(0.88, 0.04);
    const last = probe.draw(0.94, 0.06);
    assert.ok(fading.alpha < afterglow.alpha && fading.alpha > last.alpha);
    assert.ok(last.alpha > 0 && last.alpha < 0.01, "the last wisps are nearly transparent");
    assert.equal(probe.draw(MAX_BLAST.clear[1], 0.08), null);
    for (const u of [0, 0.02, MAX_BLAST.quiet, 1]) {
      assert.deepEqual(probe.draw(0.58, 0), peak, "a new run starts from a clean field");
      probe.draw(0.58, 0.02);
      assert.equal(probe.draw(u, 0.04), null);
      assert.equal(probe.draw(0.02, 0.06), null);
    }
    probe.draw(0.58, 0.02);
    assert.deepEqual(probe.draw(0.58, 0, {}), peak, "new art starts clean");
    probe.dispose();
  }
});

test("the scroll: the standard suit-up, then the blast in the form beat, MAX's exact art at its end", () => {
  // It kindles once the suit is sealed and lit, and is out before the exact
  // art (the form beat's end), over the same window as ULTRA's burn.
  assert.ok(MAX_SCROLL_BLAST[0] >= ASSEMBLY_BEATS.seal[1]);
  assert.ok(MAX_SCROLL_BLAST[1] < ASSEMBLY_BEATS.form[1]);
  assert.ok(MAX_SCROLL_BLAST[1] - MAX_SCROLL_BLAST[0] >= 0.05);
  assert.equal(MAX_SCROLL_BLAST[0], ULTRA_SCROLL_BURN[0]);
  assert.ok(MAX_SCROLL_AURA[0] > MAX_SCROLL_BLAST[0] && MAX_SCROLL_AURA[1] <= ASSEMBLY_BEATS.form[1]);
  const scene = read("src/lib/rexonance-resonance.js");
  // MAX is no longer the direct renderer's radial reveal in the scroll.
  assert.match(scene, /return directRexonance && key === "excelsior" && config\.forms\[key\];/);
  assert.match(scene, /const maxSelected = \(\) =>\s*directRexonance && runway\.dataset\.form === "max"/);
  // It is drawn where the change stands (`turn`): on the page its own clock
  // (rexonance-form-play.js), so it is seen whole and ends whatever the
  // scroll does; in the lab the playhead itself.
  assert.match(scene, /const turn = turnAt\(progress\);/);
  assert.match(scene, /directRexonance && !config\.directProgress\s*\? createFormPlay\(/);
  assert.match(scene, /max: \{\s*span: MAX_SCROLL_BLAST,\s*ms: FORM_PLAY_MS\.max,\s*flash: MAX_BLAST\.burst,\s*kept: MAX_BLAST\.burst,\s*quiet: MAX_BLAST\.quiet,/);
  assert.ok(FORM_PLAY_MS.max >= 2500 && FORM_PLAY_MS.max <= 4500);
  assert.match(scene, /maxArt && turn > MAX_SCROLL_BLAST\[0\] && images\.figure/);
  assert.match(scene, /maxBlast\.draw\(context, span\(turn, MAX_SCROLL_BLAST\), high, maxArt, flameClock, null, glare\)/);
  // (Made and registered in idle time before the blast, like ULTRA's burn.)
  assert.match(scene, /maxArt && !maxBlast && !maxWarming && images\.figure && progress > ULTRA_BURN_WARM/);
  assert.match(scene, /maxBlast\?\.dispose\(\)/);
  // MAX's completion light blooms in as the fire clears.
  const css = read("src/styles-rexonance-zenith.css");
  const rules = css.match(/[^{}]*\{[^{}]*--rzn-max-kindle[^{}]*\}/g) ?? [];
  assert.equal(rules.length, 2);
  for (const rule of rules) assert.match(rule, /\.rzn-suitup\[data-form="max"\]\[data-rzn-state\]:not\(\[data-rzn-form-complete\]\)/);
  // The page's surge plays MAX's standard suit-up; the scene's blast, not
  // the form-burst play, completes it (a later change still plays).
  assert.match(
    read("src/components/rexonance-saga/rexonance-saga.tsx"),
    /useScrollSurge\(runwayRef, stage === "standard" \|\| stage === "ultra" \|\| stage === "max"\);/,
  );
  const surge = read("src/components/rexonance-saga/rexonance-suit-surge.tsx");
  assert.match(surge, /rising && !burst && formOn === "standard" && \(form === "ultra" \|\| form === "max"\)/);
  assert.match(surge, /runway\.dataset\.form === "ultra" \|\| runway\.dataset\.form === "max"\s*\? paintSuit\(standardStill\(\)\)/);
  // ULTRA's increase stays ULTRA's.
  assert.match(surge, /form === "ultra" && !leaving \? grown\.lib\.skinUltraGain\(q\) : 0/);
  assert.match(surge, /form === "ultra" && !leaving \? ultraInrushGain\(q\) : 0/);
});

test("the selected entry: the standard suit-up, the green fire and the blast, then MAX's art", () => {
  const E = MAX_ENTRY;
  assert.deepEqual([...E.build], [...ULTRA_ENTRY.build]);
  assert.ok(E.build[1] <= E.blast[0] && E.blast[1] < 0.86, "out before the art-exact frame");
  const run = (standard, room) => {
    const { document } = recordingDocument();
    const direct = createRexonanceDirectAssembly(document, SIZE, CORE, 12, false);
    const { ctx, drawn } = sink();
    const under = { art: "under" };
    const target = { art: "max" };
    const frames = {};
    for (const p of [0.3, 0.4, 0.55, 0.7, 0.75, 0.9]) {
      drawn.length = 0;
      direct.draw(ctx, p, "max", under, null, target, standard, room);
      frames[p] = [...drawn];
    }
    direct.dispose();
    return { frames, target };
  };
  const standard = { art: "standard" };
  const { frames, target } = run(standard, 20);
  const uses = (frame, art) => frame.some((c) => c.method === "drawImage" && c.args[0] === art);
  // The standard suit builds; MAX is not on screen yet…
  assert.ok(!uses(frames[0.3], target));
  // …at the nanites' fine grain, in the standard's own light (no ULTRA
  // violet or cyan, no MAX green confetti)…
  const fills = new Set(frames[0.3].filter((c) => c.method === "fill").map((c) => c.fill));
  for (const fill of ["#c9a2ff", "#9ef0ff", "#60ff80", "#d4ff97"]) assert.ok(!fills.has(fill), fill);
  // …then burns (forest light drawn with screen) and blows apart into MAX.
  assert.ok(frames[0.55].some((c) => c.method === "drawImage" && c.mode === "screen"));
  assert.ok(frames[0.75].some((c) => c.method === "drawImage" && c.mode === "destination-out"));
  assert.ok(uses(frames[0.75], target));
  // The art-exact frame.
  assert.deepEqual(
    frames[0.9].filter((c) => c.method === "drawImage").map((c) => c.args[0]),
    [target],
  );
  // Without the standard art (still decoding), MAX keeps its own reveal.
  const alone = run(null);
  assert.ok(!alone.frames[0.55].some((c) => c.method === "drawImage" && c.mode === "screen"));
  // The entry hands the standard suit to MAX, and room above the figure.
  assert.match(read("src/lib/rexonance-entry-art.ts"), /stage === "ultra" \|\| stage === "max" \? decode\(REXONANCE_PRISM_FIGURE/);
  const entry = read("src/components/rexonance-saga/rexonance-selected-entry.tsx");
  assert.match(entry, /const headroom = stage === "max" \? REXONANCE_MAX_ENTRY_HEADROOM : 0;/);
  assert.match(entry, /context\.translate\(pad, headroom\);/);
});

test("MAX's movie clips name the new beats in plain Japanese", () => {
  const max = REXONANCE_MOVIE_CLIPS.max;
  assert.deepEqual(
    max.map((clip) => clip.label),
    ["装甲の装着", "マスクの収束", "緑の炎に焼かれて爆散"],
  );
  for (const clip of max) assert.ok(clip.from < clip.to && clip.from >= 0 && clip.to <= 1);
  const blast = max.at(-1);
  assert.ok(blast.from <= MAX_SCROLL_BLAST[0] && blast.to >= MAX_SCROLL_BLAST[1]);
});

test("MAX's painter can be readied in two idle slices, and a draw in between finishes it", () => {
  const whole = recordingDocument();
  const stepped = recordingDocument();
  const standard = {};
  const max = {};
  const a = createRexonanceMaxBlast(whole.document, SIZE, CORE, true);
  const b = createRexonanceMaxBlast(stepped.document, SIZE, CORE, true);
  const count = (from) => from.calls.filter((c) => c.method === "stroke").length;
  assert.equal(a.prepare(standard, max), false);
  assert.equal(b.prepare(standard, max, true), true, "the suits are registered, the break is left");
  assert.ok(count(stepped) < count(whole));
  assert.equal(b.prepare(standard, max, true), false);
  assert.equal(count(stepped), count(whole), "the same break");
  const { made } = stepped;
  const before = { ...made };
  assert.equal(b.prepare(standard, max, true), false);
  assert.deepEqual(made, before, "nothing twice");
  const c = recordingDocument();
  const early = createRexonanceMaxBlast(c.document, SIZE, CORE, true);
  early.prepare(standard, max, true);
  early.draw(sink().ctx, 0.6, standard, max, 1, BOUNDS);
  assert.equal(count(c), count(whole));
  for (const blast of [a, b, early]) blast.dispose();
});
