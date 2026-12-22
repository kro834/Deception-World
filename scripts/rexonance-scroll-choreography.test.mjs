import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { MOVIE_DURATION_MS } from "../src/lib/assembly-movie.ts";
import { REXONANCE_ENTRY_VORTEX_HOLD_MS } from "../src/lib/rexonance-ignition.js";
import {
  createRexonanceScrollFlow,
  REXONANCE_SCROLL_FLOW,
  scrollMaskAmount,
  scrollSeedPoint,
} from "../src/lib/rexonance-scroll-choreography.ts";
import { REXONANCE_SUIT_FIGURE, REXONANCE_SUIT_MARKS } from "../src/lib/rexonance-suit.ts";

function recordFrame(draw, progress) {
  const commands = [];
  const context = {};
  for (const name of ["save", "restore", "translate", "scale", "beginPath", "moveTo", "lineTo", "ellipse", "bezierCurveTo", "fill", "stroke"]) {
    context[name] = (...args) => {
      assert.ok(args.every(Number.isFinite), `non-finite ${name} at ${progress}`);
      commands.push([name, context.strokeStyle, context.fillStyle, context.globalAlpha, ...args]);
    };
  }
  draw(context, progress);
  return commands;
}

test("the seeds leave opposite parts of the fixed driver, cross, then meet at the chest", () => {
  const [beltX, beltY] = REXONANCE_SUIT_MARKS.belt;
  const [coreX, coreY] = REXONANCE_SUIT_MARKS.core;
  const pair = new Float32Array(4);
  scrollSeedPoint(-1, 0, pair, 0);
  scrollSeedPoint(1, 0, pair, 2);
  assert.ok(pair[0] < beltX && pair[2] > beltX);
  assert.ok(Math.abs(pair[1] - beltY) < 8 && Math.abs(pair[3] - beltY) < 8);
  scrollSeedPoint(-1, 0.72, pair, 0);
  scrollSeedPoint(1, 0.72, pair, 2);
  assert.ok(pair[0] > beltX && pair[2] < beltX);
  assert.ok(Math.abs(pair[1] - pair[3]) < 20);
  scrollSeedPoint(-1, 1, pair, 0);
  scrollSeedPoint(1, 1, pair, 2);
  for (let i = 0; i < 4; i += 2)
    assert.ok(Math.hypot(pair[i] - coreX, pair[i + 1] - coreY) < 13);
});

test("the paired chest vortex spends exactly 360 ms of the unchanged movie clock", () => {
  const { gather, vortexEnd } = REXONANCE_SCROLL_FLOW;
  assert.equal(REXONANCE_ENTRY_VORTEX_HOLD_MS, 360);
  assert.equal(Math.round((vortexEnd - gather) * MOVIE_DURATION_MS), REXONANCE_ENTRY_VORTEX_HOLD_MS);
  const draw = createRexonanceScrollFlow();
  const colors = recordFrame(draw, (gather + vortexEnd) / 2)
    .filter(([name]) => name === "stroke").map(([, color]) => color);
  assert.ok(colors.includes("#f556c2") && colors.includes("#5bd8ff"));
  const after = recordFrame(draw, vortexEnd + 0.003)
    .filter(([name]) => name === "stroke").map(([, color]) => color);
  assert.ok(after.includes("#ffd48e"));
  assert.ok(!after.includes("#5bd8ff") && !after.includes("#f556c2"));
});

test("the moving gold remains registered to the painted armour", async () => {
  const figure = fileURLToPath(new URL(`../public${REXONANCE_SUIT_FIGURE}`, import.meta.url));
  const { data, info } = await sharp(figure).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const draw = createRexonanceScrollFlow();
  let samples = 0;
  let onArmour = 0;
  for (let tick = 15; tick < 67; tick += 1) {
    let points = [];
    for (const [name, stroke, , alpha, x, y] of recordFrame(draw, tick / 100)) {
      if (name === "beginPath") points = [];
      if (name === "moveTo" || name === "lineTo") points.push([x, y]);
      if (name !== "stroke" || stroke !== "#ffd48e" || alpha < 0.3) continue;
      samples += points.length;
      for (const [px, py] of points) {
        const pixel = Math.round(py) * info.width + Math.round(px);
        onArmour += Number(data[pixel * info.channels + 3] > 96);
      }
    }
  }
  assert.ok(samples > 1000 && onArmour / samples > 0.99, `${onArmour}/${samples} on the armour`);
});

test("on scroll the mask closes before the settling span without a pause or overshoot", () => {
  const [from, seal, set] = REXONANCE_SCROLL_FLOW.mask;
  assert.equal(scrollMaskAmount(from), 0);
  assert.equal(scrollMaskAmount(seal), 1);
  assert.equal(scrollMaskAmount(set), 1.21);
  let last = 0;
  for (let k = 1; k < 40; k += 1) {
    const q = from + ((set - from) * k) / 40;
    const next = scrollMaskAmount(q);
    assert.ok(next > last && next < 1.21);
    last = next;
  }
  const draw = createRexonanceScrollFlow();
  const edges = recordFrame(draw, (from + seal) / 2).filter(([name]) => name === "bezierCurveTo");
  assert.equal(edges.length, 2);
  const first = edges[0].slice(4);
  const second = edges[1].slice(4);
  const centre = 2 * REXONANCE_SUIT_MARKS.visor[0];
  for (let i = 0; i < first.length; i += 2) {
    assert.ok(Math.abs(first[i] + second[i] - centre) < 1e-9);
    assert.equal(first[i + 1], second[i + 1]);
  }
});

test("the two return arcs share a reversible clock and shed the gold trail first", () => {
  const draw = createRexonanceScrollFlow();
  const rear = (q, share) => recordFrame((ctx) => draw(ctx, q, ctx, share), q)
    .filter(([name, colour]) => name === "stroke" && colour === "#ffbe64");
  const full = rear(0.35, 1);
  assert.equal(full.length, 2);
  assert.deepEqual(rear(0.35, 0.4), []);
  assert.deepEqual(rear(0.72, 1), []);
  assert.deepEqual(rear(0.35, 1), full);
});

test("cues are reversible, use bounded strokes and leave both endpoint frames clear", () => {
  const draw = createRexonanceScrollFlow();
  assert.deepEqual(recordFrame(draw, 0), []);
  assert.deepEqual(recordFrame(draw, 1), []);
  const poses = Array.from({ length: 100 }, (_, i) => i / 100);
  const frames = poses.map((q) => recordFrame(draw, q));
  for (let i = poses.length - 1; i >= 0; i -= 1) {
    const frame = recordFrame(draw, poses[i]);
    assert.deepEqual(frame, frames[i]);
    if (frame.length) {
      assert.equal(frame[0][0], "save");
      assert.equal(frame.at(-1)[0], "restore");
      assert.ok(frame.filter(([name]) => name === "stroke").length <= 36, `stroke budget at ${poses[i]}`);
    }
  }
});
