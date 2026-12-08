import assert from "node:assert/strict";
import test from "node:test";
import {
  ULTRA_DOCK,
  ULTRA_FILL,
  ULTRA_PLATES,
  ULTRA_QUIET,
  ULTRA_SLOTS,
  createUltraAssembly,
  reassignUltraRegions,
  ultraOffset,
  ultraSpring,
} from "../src/lib/rexonance-ultra-assembly.js";

// Owner, 2026-12-07: 「レクソナンス・ウルトラの装着アニメーションを大幅にブラッシュアップして」.

test("ULTRA docks reactor-out in a fixed order and rests before the art-exact frame", () => {
  const starts = ULTRA_PLATES.map((plate) => plate.at);
  assert.deepEqual([...starts].sort((a, b) => a - b), starts, "plates start in order");
  // The chest around the reactor first; the tail and the ribbons last.
  assert.deepEqual(ULTRA_PLATES[0].anchor, [284, 276]);
  assert.ok(ULTRA_PLATES.slice(-3).every((plate) => plate.amp <= 10 && plate.lead === 0));
  // The tail and ribbons are whole before the climax begins (no ghosts under its light).
  for (const plate of ULTRA_PLATES.slice(-3)) assert.ok(plate.at + plate.spread + plate.fill <= 0.765);
  for (const plate of ULTRA_PLATES) {
    // Docked and filled before every effect is quiet, and quiet before 0.86.
    assert.ok(plate.at + ULTRA_DOCK <= ULTRA_QUIET, `docked by ${ULTRA_QUIET}`);
    assert.ok(Math.min(0.79, plate.at - plate.lead + plate.spread) + plate.fill <= ULTRA_QUIET);
    assert.ok(plate.fill <= ULTRA_FILL);
  }
  assert.ok(ULTRA_QUIET < 0.86);
});

test("left and right plates mirror on the reactor's axis", () => {
  for (let r = 0; r + 1 < ULTRA_PLATES.length; r += 1) {
    const [a, b] = [ULTRA_PLATES[r], ULTRA_PLATES[r + 1]];
    if (Math.abs(a.anchor[0] + b.anchor[0] - 568.4) > 1 || a.anchor[1] !== b.anchor[1]) continue;
    assert.ok(b.at > a.at, "the second side follows (a stagger)");
    assert.equal(a.from[0], -b.from[0]);
  }
});

test("the moving plates never outnumber the flight slots", () => {
  let peak = 0;
  for (let p = 0; p < 0.86; p += 0.0005) {
    const moving = ULTRA_PLATES.filter((plate) => p >= plate.at - plate.lead && p < plate.at + ULTRA_DOCK);
    peak = Math.max(peak, moving.length);
  }
  assert.ok(peak <= ULTRA_SLOTS, `peak ${peak}`);
});

test("the docking spring overshoots, then rests with C1 continuity", () => {
  assert.equal(ultraSpring(0), 1);
  assert.equal(ultraSpring(1), 0);
  let low = 1;
  for (let t = 0; t <= 1; t += 0.001) low = Math.min(low, ultraSpring(t));
  assert.ok(low < -0.12 && low > -0.3, `overshoot ${low}`);
  const slope = (t) => (ultraSpring(t + 1e-4) - ultraSpring(t - 1e-4)) / 2e-4;
  assert.ok(Math.abs(slope(1 - 2e-4)) < 0.01, "flat into the seat");
  assert.ok(Math.abs(ultraSpring(0.999)) < 1e-4);
});

test("a plate's path is continuous with continuous speed from hover into the dock", () => {
  for (const plate of ULTRA_PLATES) {
    const h = 1e-5;
    const speed = (p) => (ultraOffset(plate, p + h) - ultraOffset(plate, p - h)) / (2 * h);
    const open = plate.at - plate.lead;
    assert.ok(Math.abs(ultraOffset(plate, plate.at - 1e-7) - ultraOffset(plate, plate.at + 1e-7)) < 1e-4);
    if (!(plate.lead > 0)) continue; // grows in place: unseen before it starts
    const before = speed(plate.at - 3 * h);
    const after = speed(plate.at + 3 * h);
    assert.ok(Math.abs(before - after) < Math.abs(after) * 0.02 + 0.5, `${before} vs ${after}`);
    if (plate.lead > 0) assert.ok(Math.abs(speed(open + 3 * h)) < 0.5, "the hover starts at rest");
  }
});

test("registration gives both cells of a connected ULTRA region one docking window", () => {
  const grid = { cols: 12, rows: 8, w: 571, h: 1040, wide: 571, pad: 0, core: [284, 276] };
  const doc = { createElement: () => ({ getContext: () => null }) };
  const scene = createUltraAssembly(doc, grid);
  const beats = new Float32Array(grid.cols * grid.rows);
  const rgba = new Uint8Array(beats.length * 4);
  // The vertical pair at (3, 2) and (3, 3) starts on plate 5. Its right
  // edges border plates 1 and 4. Their docking windows do not overlap.
  for (const cell of [27, 39, 28, 40]) rgba[cell * 4 + 3] = 255;
  scene.register(rgba, beats);
  const { at, lead, spread } = ULTRA_PLATES[1];
  for (const cell of [27, 39]) {
    assert.ok(beats[cell] >= at - lead - 1e-6 && beats[cell] <= at - lead + spread + 1e-6,
      `cell ${cell} docks at ${beats[cell]}`);
  }
  scene.dispose();
});

test("a stray region moves as a whole to the longest painted border", () => {
  const cols = 12;
  const owners = Uint8Array.from({ length: 96 }, (_, i) => (i % cols < 6 ? 0 : 2));
  const solid = new Uint8Array(96).fill(2);
  const left = 3 * cols + 5;
  owners[left] = owners[left + 1] = 1;
  solid[left - cols] = 0; // Two painted edges to plate 0, three to plate 2.
  const expected = owners.slice();
  expected[left] = expected[left + 1] = 2;
  reassignUltraRegions(owners, solid, cols);
  assert.deepEqual(owners, expected);
});

test("transparent gaps, diagonals and row ends do not join regions", () => {
  const owners = new Uint8Array(96);
  const solid = new Uint8Array(96);
  for (const i of [11, 12, 25]) {
    owners[i] = i === 11 ? 1 : i === 12 ? 2 : 3;
    solid[i] = 1;
  }
  owners[13] = 4; // Transparent neighbour of cells 12 and 25.
  const expected = owners.slice();
  reassignUltraRegions(owners, solid, 12);
  assert.deepEqual(owners, expected);
});
