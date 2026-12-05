// S-Quasar's scroll flocks (round 2): the copy's provenance, its closed form
// in the playhead, its tones and where it is mounted.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { TELOBOROS_RX_SIZE } from "../src/lib/teloboros-rx-suit.ts";
import { TeloborosScrollSwarm } from "../src/lib/teloboros-scroll-swarm.ts";
import { scrollPieceWindows, surgePieces } from "../src/lib/teloboros-suit-surge.ts";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const source = read("src/lib/teloboros-scroll-swarm.ts");
const layer = read("src/components/teloboros-saga/teloboros-suit-surge.ts");

/** A context that only records what is drawn. */
const recorder = () => {
  const log = [];
  return {
    log,
    beginPath() {},
    moveTo(x, y) {
      log.push(Math.round(x * 100), Math.round(y * 100));
    },
    lineTo() {},
    closePath() {},
    fill() {
      log.push(String(this.fillStyle), this.globalAlpha);
    },
    fillStyle: "",
    globalAlpha: 1,
    globalCompositeOperation: "source-over",
  };
};
const drawn = (swarm, q, skin = false) => {
  const back = recorder();
  const front = recorder();
  const live = swarm.draw(back, front, q, skin, 0.6, 1, 2);
  return { live, log: [...back.log, "|", ...front.log] };
};

test("the flocks are a copy with their source named; the seams are S-Quasar's own plates' edges", () => {
  assert.ok(source.includes("COPIED FROM\n   src/lib/rexonance-scroll-swarm.ts AT COMMIT 5012090e"));
  assert.ok(!/REXONANCE_NANITE_SEAMS|decodeNaniteSeam|rexonance-suit\b/.test(source), "no Rexonance plate data");
  assert.match(source, /function contourOf\(/);
  assert.match(source, /const colours = \["#6fd0f5", "#a48cf0", "#e6f6ff"\];/);
});

test("a closed form of the playhead: the same progress is the same flock after any detour", () => {
  const swarm = new TeloborosScrollSwarm("desktop", surgePieces(), scrollPieceWindows());
  assert.equal(swarm.count, 192 * 12);
  const at = [0.2, 0.33, 0.49, 0.7];
  const first = at.map((q) => drawn(swarm, q));
  drawn(swarm, 0.85);
  drawn(swarm, 0.1);
  at.forEach((q, i) => assert.deepEqual(drawn(swarm, q), first[i], `the same flock at ${q}`));
  assert.ok(first.some((frame) => frame.live > 0), "grains are in flight over the build");
  // Nothing before the fire's fragments cool, nothing from the seal on.
  assert.equal(drawn(swarm, 0.02).live, 0);
  assert.equal(drawn(swarm, 0.86).live, 0);
  assert.equal(drawn(swarm, 1).live, 0);
  // Every tone drawn is one of S-Quasar's three.
  for (const entry of first.flatMap((frame) => frame.log))
    if (typeof entry === "string" && entry.startsWith("#")) assert.ok(["#6fd0f5", "#a48cf0", "#e6f6ff"].includes(entry));
});

test("the device tier sets the flock's size; no plates, no flock", () => {
  const windows = scrollPieceWindows();
  assert.equal(new TeloborosScrollSwarm("phone", surgePieces(), windows).count, 60 * 12);
  assert.equal(new TeloborosScrollSwarm("low", surgePieces(), windows).count, 24 * 12);
  assert.equal(new TeloborosScrollSwarm("desktop", [], windows).count, 0);
});

test("only the page's scene asks for the flocks, on demand", () => {
  assert.match(layer, /import\("\.\.\/\.\.\/lib\/teloboros-scroll-swarm\.ts"\)/);
  assert.match(layer, /^import type \{ TeloborosScrollSwarm \} from "\.\.\/\.\.\/lib\/teloboros-scroll-swarm\.ts";$/m);
  assert.match(read("src/components/teloboros-saga/teloboros-assembly-engine.ts"), /flocks: true,/);
  assert.ok(!/flocks:\s*true/.test(read("src/components/teloboros-saga/teloboros-entry-sequence.tsx")), "the entry never asks for the flocks");
});

test("the visor flocks keep moving between cheek contact and central closure", () => {
  const swarm = new TeloborosScrollSwarm("low", surgePieces(), scrollPieceWindows());
  // Sample each facial target on the head surface, with the inner pair later.
  const samples = Float32Array.from(swarm.groups.slice(0, 4).flatMap((g, i) =>
    [g.targetX, g.targetY, i < 2 ? 0.70 : 0.76, 0, 0, 0]));
  swarm.bindSkin({ w: TELOBOROS_RX_SIZE.width, h: TELOBOROS_RX_SIZE.height, samples, bodySamples: 0, headSamples: 4 }, value => value);
  for (const clock of ["classic", "skin"]) {
    const [cheek, , visor] = swarm.groups;
    const gap = visor[clock] - cheek[clock];
    assert.ok(gap > 0 && gap <= 0.01201);
    const position = q => {
      drawn(swarm, q, clock === "skin");
      return Array.from(swarm.screen.slice(72, 74));
    };
    assert.notDeepEqual(position(cheek[clock]), position(cheek[clock] + gap / 2));
  }
});

test("the scroll visor follows the sampled metal despite an early cheek outlier", () => {
  const swarm = new TeloborosScrollSwarm("phone", surgePieces(), scrollPieceWindows());
  const states = swarm.groups.slice(0, 4);
  const fallback = states.map(g => g.classic);
  const samples = Float32Array.from(states.flatMap((g, i) =>
    [g.targetX, g.targetY, [0.57, 0.67, 0.683, 0.68][i], 0, 0, 0]));
  swarm.bindSkin({ w: TELOBOROS_RX_SIZE.width, h: TELOBOROS_RX_SIZE.height, samples, bodySamples: 0, headSamples: 4 }, value => value);
  const [cheek, otherCheek, visor, otherVisor] = states;
  assert.equal(visor.skin, samples[14], "the central stream stays live until the last sampled visor metal");
  assert.equal(otherVisor.skin, visor.skin);
  assert.equal(cheek.skin, visor.skin - 0.012, "both cheeks land just ahead of the visor");
  assert.equal(otherCheek.skin, cheek.skin);
  assert.deepEqual(states.map(g => g.classic), fallback, "no retiming in the classic fallback");
  const closing = drawn(swarm, visor.skin - 0.003, true);
  drawn(swarm, 0.8, true);
  assert.deepEqual(drawn(swarm, visor.skin - 0.003, true), closing);
});
