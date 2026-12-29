import assert from "node:assert/strict";
import { test } from "node:test";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { setImmediate } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { createEntryPlayback, ENTRY_PREPARE_MS } from "../src/lib/entry-playback.ts";
import {
  EXTREME_ENTRY_TIMINGS,
  EXTREME_SUITUP_BEATS,
  EXTREME_SUITUP_CORE,
  EXTREME_SUITUP_END_MS,
  EXTREME_SUITUP_WIDTHS,
  extremeSuitupDpr,
  extremeSuitupFigure,
  extremeSuitupSource,
  pickExtremeSuitupWidth,
} from "../src/lib/extreme-entry.ts";
import {
  SUITUP_CORE,
  SUITUP_GEMS,
  SUITUP_HORNS,
  SUITUP_REGIONS,
  buildSuitupPlates,
} from "../src/lib/extreme-suitup-geometry.ts";
import { mountExtremeSuitup } from "../src/lib/extreme-suitup-engine.ts";

/* EXTREME SAGA's entry suit-up (owner, 2026-11-11): mechanical plates
   deploying in the route transition screen only. */

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const gate = read("src/components/load-gate-controller.tsx");
const sequence = read("src/components/extreme-saga/extreme-entry-sequence.tsx");
const stage = read("src/components/extreme-saga/extreme-entry-stage.tsx");
const engine = read("src/lib/extreme-suitup-engine.ts");
const page = read("src/components/extreme-saga/extreme-saga.tsx");

test("the gate plays the suit-up on the extreme dive, full tier only, held by its playback", () => {
  assert.match(
    gate,
    /import\("@\/components\/extreme-saga\/extreme-entry-sequence"\)/,
  );
  assert.doesNotMatch(
    gate,
    /import\s*\{[^}]*ExtremeEntrySequence[^}]*\}\s*from\s*"@\/components\/extreme-saga\/extreme-entry-sequence"/,
  );
  assert.match(
    gate,
    /if \(diveVariant === "extreme" && tier === "full"\) \{\s*extremePlayback = createEntryPlayback\(\);\s*rexonanceCoverCancel\.current = extremePlayback\.cancel;/,
  );
  assert.match(gate, /const result = await clock\.wait\(extremePlayback\.promise\);/);
  assert.match(gate, /!extremePlayback &&\s*!clock\.skipped/);
  assert.match(gate, /extremePlayback\?\.cancel\(\);/);
  assert.match(gate, /<ExtremeEntrySequence phase=\{phase\} playback=\{extremePlayback\} \/>/);
  assert.match(gate, /extreme: EXTREME_ENTRY_TIMINGS,/);
  // The page itself carries no suit-up: transition only.
  assert.doesNotMatch(page, /ExtremeEntrySequence|extreme-suitup/);
});

test("the suit-up is skippable: the button, Escape and the skip all end the playback", () => {
  assert.match(gate, /if \(extremePlayback\) farFromSkip\.current = extremePlayback\.skip;/);
  assert.match(gate, /const extremeSkippable = extreme && !revealing;/);
  assert.match(gate, /illusionculumSkippable \|\| extremeSkippable/);
  assert.match(gate, /\(gate\.variant === "extreme" && Boolean\(gate\.extremePlayback\)\)/);
  assert.match(
    gate,
    /<ExtremeEntrySequence[^]*?\{extremeSkippable \? \([^]*?className="ffe-skip"[^]*?onClick=\{onSkip\}/,
  );
});

test("reduced motion and economy never mount it: the gate's short fade instead", () => {
  // Only the full tier creates the playback; the reduced tier takes the
  // gate's 100 ms / 160 ms fade.
  assert.match(gate, /const timings = reduceMotion\s*\? \{ cover: 100, reveal: 160 \}/);
  assert.match(
    gate,
    /variant === "extreme" && scene\?\.tier === "full" && Boolean\(extremePlayback\)/,
  );
  assert.equal(EXTREME_ENTRY_TIMINGS.reveal > 0, true);
});

test("the playback pauses its watchdog while hidden, and the renderer its clock", () => {
  let now = 0;
  const jobs = new Map();
  let id = 0;
  const playback = createEntryPlayback({
    setTimeout(run, ms) {
      jobs.set(++id, { run, at: now + ms });
      return id;
    },
    clearTimeout(token) {
      jobs.delete(token);
    },
  });
  playback.frame(0);
  playback.pause();
  assert.equal(jobs.size, 0, "no watchdog while hidden");
  now += ENTRY_PREPARE_MS * 2;
  playback.resume();
  assert.equal(jobs.size, 1);
  assert.equal(playback.state, "playing");
  playback.skip();
  assert.equal(playback.state, "skipped");
  assert.match(engine, /visibilitychange/);
  assert.match(engine, /playback\.pause\(\)/);
  assert.match(engine, /t \+= Math\.min\(64, delta\)/);
  // A device that cannot keep up drops to 1x (smooth on slow phones).
  assert.match(engine, /dprLimit = 1;/);
});

test("returning to the entry holds its last phase and canvas resolution", async (t) => {
  const frames = new Map();
  let nextFrame = 0;
  const window = {
    devicePixelRatio: 2,
    matchMedia: () => ({ matches: false }),
    addEventListener() {},
    removeEventListener() {},
    requestAnimationFrame(run) {
      frames.set(++nextFrame, run);
      return nextFrame;
    },
    cancelAnimationFrame: (id) => frames.delete(id),
  };
  // Canvas operations are inert here. The mounted renderer still runs its
  // actual clock, visibility handler and backing-store sizing.
  class ImageData {
    constructor(width, height) {
      this.data = new Uint8ClampedArray(width * height * 4);
    }
  }
  const gradient = { addColorStop() {} };
  const noop = () => {};
  const context = new Proxy(
    {
      getImageData: (_x, _y, width, height) => new ImageData(width, height),
      createLinearGradient: () => gradient,
      createRadialGradient: () => gradient,
    },
    { get: (target, key) => target[key] ?? noop },
  );
  const makeCanvas = () => ({
    style: {},
    getContext: () => context,
    getBoundingClientRect: () => ({ width: 800, height: 540 }),
  });
  const document = Object.assign(new EventTarget(), { hidden: false, createElement: makeCanvas });
  const globals = {
    window,
    document,
    ImageData,
    Image: class {
      naturalWidth = 8;
      naturalHeight = 12;
      async decode() {}
    },
    Path2D: class {
      moveTo() {}
      lineTo() {}
      closePath() {}
    },
  };
  const canvas = makeCanvas();
  const playback = createEntryPlayback();
  const originalGlobals = new Map();
  let dispose;
  t.after(() => {
    try {
      dispose?.();
    } finally {
      playback.cancel();
      for (const [name, descriptor] of originalGlobals) {
        if (descriptor) Object.defineProperty(globalThis, name, descriptor);
        else delete globalThis[name];
      }
    }
  });
  for (const [name, value] of Object.entries(globals)) {
    originalGlobals.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, value });
  }
  const phases = [];
  dispose = mountExtremeSuitup(canvas, playback, { onFrame: (time) => phases.push(time) });
  await setImmediate();

  const paint = (time) => {
    assert.equal(frames.size, 1, "exactly one frame is scheduled");
    const [id, run] = frames.entries().next().value;
    frames.delete(id);
    run(time);
  };
  for (let time = 0; time <= 160; time += 16) paint(time);
  assert.equal(phases.at(-1), 160);
  const width = canvas.width;
  assert.equal(width, 2 * parseFloat(canvas.style.width));

  const visibility = (hidden) => {
    document.hidden = hidden;
    document.dispatchEvent(new Event("visibilitychange"));
  };
  visibility(true);
  const queuedWhileHidden = frames.size;
  visibility(false);
  paint(6160);
  assert.equal(phases.at(-1), 160, "the hidden interval does not advance the assembly");
  assert.equal(canvas.width, width, "the hidden interval does not lower the canvas DPR");
  assert.equal(queuedWhileHidden, 0);
  paint(6176);
  assert.equal(phases.at(-1), 176);

  paint(6276);
  assert.equal(phases.at(-1), 240, "visible slow frames retain the 64 ms cap");
  assert.equal(canvas.width, width / 2, "a slow visible frame can still reduce DPR");
});

test("the art and the engine load only when the sequence mounts (no eager download elsewhere)", () => {
  // The gate's chunk holds the light layer; the engine is a dynamic import.
  assert.match(sequence, /import\("@\/lib\/extreme-suitup-engine"\)/);
  assert.doesNotMatch(sequence, /from "@\/lib\/extreme-suitup-engine"/);
  assert.doesNotMatch(gate, /extreme-suitup-engine|extreme-suitup-20261111|expreme-/);
  // Nothing preloads the suit art: no <link rel=preload>, no route head, no
  // warm-up list, no service worker or asset manifest names it.
  const offenders = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir)) {
      const path = join(dir, entry);
      if (statSync(path).isDirectory()) walk(path);
      else if (/\.(tsx?|jsx?|mjs|css|json|html)$/.test(entry)) {
        const text = readFileSync(path, "utf8");
        if (/extreme-suitup-20261111|expreme-(768|1024)\.webp/.test(text)) offenders.push(path);
      }
    }
  };
  walk(fileURLToPath(new URL("../src", import.meta.url)));
  // The address lives in one light module (the sequence names it in prose).
  assert.deepEqual(offenders.map((path) => path.replace(/^.*\/src\//, "src/")).sort(), [
    "src/components/extreme-saga/extreme-entry-sequence.tsx",
    "src/lib/extreme-entry.ts",
  ]);
  assert.doesNotMatch(sequence, /src=|<img|preload/);
  assert.match(engine, /extremeSuitupSource\(width\)/);
});

test("the suit art ships at its widths, with alpha", () => {
  for (const width of EXTREME_SUITUP_WIDTHS) {
    const file = new URL(`../public${extremeSuitupSource(width)}`, import.meta.url);
    assert.ok(existsSync(file), extremeSuitupSource(width));
    const bytes = readFileSync(file);
    assert.equal(bytes.toString("ascii", 0, 4), "RIFF");
    assert.equal(bytes.toString("ascii", 8, 12), "WEBP");
    // VP8X with the alpha flag (bit 4), or a lossless stream.
    const chunk = bytes.toString("ascii", 12, 16);
    assert.ok(chunk === "VP8L" || (chunk === "VP8X" && (bytes[20] & 0x10) !== 0), "keeps alpha");
    assert.ok(bytes.length < 320_000, `${width}: ${bytes.length} bytes`);
  }
  assert.equal(pickExtremeSuitupWidth(500, 1.5), 768);
  assert.equal(pickExtremeSuitupWidth(900, 2), 1024);
  assert.equal(extremeSuitupDpr(3, true), 1.5);
  assert.equal(extremeSuitupDpr(3, false), 2);
  assert.equal(extremeSuitupDpr(Number.NaN, false), 1);
});

test("the choreography: belt first, then chest, shoulders/arms, legs/boots, gauntlets, helmet, cape", () => {
  const b = EXTREME_SUITUP_BEATS;
  assert.ok(b.core[0] === 0 && b.belt[0] < b.chest[0]);
  assert.ok(b.chest[0] < b.shoulders[0] && b.shoulders[0] <= b.arms[0]);
  assert.ok(b.arms[0] < b.legs[0] && b.legs[0] < b.boots[0]);
  assert.ok(b.boots[0] < b.gauntlets[0] && b.gauntlets[1] <= b.gems[1]);
  assert.ok(b.gems[0] < b.helmet[0] && b.helmet[1] <= b.horns[1]);
  assert.ok(b.helmet[0] < b.cape[0] && b.cape[1] <= b.sweep[1]);
  assert.ok(EXTREME_SUITUP_END_MS >= 2500 && EXTREME_SUITUP_END_MS <= 4000);

  const plates = buildSuitupPlates();
  // 2026-11-20 (nanosuit pass, owner: finer and smoother): the plates are
  // ~0.6× their 11-11 size, about 2 000 of them; the bound still keeps the
  // count sane for a phone's frame (918 before).
  assert.ok(plates.length > 1200 && plates.length < 3000, String(plates.length));
  for (const plate of plates) {
    const [begin, end] = b[plate.group];
    assert.ok(plate.start >= begin && plate.lock <= end, `${plate.region} in its beat`);
    assert.ok(plate.glow > plate.lock, "glow traces on after the lock");
    assert.ok(plate.via.every(Number.isFinite), "a curved flight");
  }
  // The same plates every time.
  assert.deepEqual(buildSuitupPlates().slice(0, 5), plates.slice(0, 5));
  assert.ok(SUITUP_GEMS.length >= 10 && SUITUP_HORNS.length === 2);
});

test("every region winds one way (the body's nonzero union has no holes)", () => {
  const area = (poly) =>
    poly.reduce((sum, [x, y], i) => {
      const [nx, ny] = poly[(i + 1) % poly.length];
      return sum + x * ny - nx * y;
    }, 0);
  for (const region of SUITUP_REGIONS) assert.ok(area(region.poly) > 0, region.id);
  for (const horn of SUITUP_HORNS) assert.ok(area(horn) > 0, "horn");
});

test("no borrowed assets or sound: the suit-up draws only the owner's art", () => {
  assert.doesNotMatch(engine, /new Audio|AudioContext|\.mp3|\.wav/);
  assert.doesNotMatch(engine + sequence, /iron ?man|marvel|stark/i);
});

// Owner (2026-11-20): the cover is never an empty dark field. The stage
// starts unlit and the engine loads after the layer is up, so the layer
// itself shows the belt core alight from its first frame and hands it to
// the engine's first painted frame (verify-route-transitions: 7–9 flat
// frames from 17 ms before this).
test("a pilot light on the belt core carries the cover until the engine's first frame", () => {
  // One rule places the figure for the engine's canvas and the pilot.
  assert.deepEqual([...SUITUP_CORE], [...EXTREME_SUITUP_CORE]);
  assert.match(engine, /const figure = extremeSuitupFigure\(areaW, areaH\);/);
  assert.match(stage, /extremeSuitupFigure\(/);
  const wide = extremeSuitupFigure(1440, 900);
  assert.ok(Math.abs(wide.scale - (900 * 0.9) / 1536) < 1e-9);
  assert.ok(Math.abs(wide.x - (1440 - 1024 * wide.scale) / 2) < 1e-9);
  assert.ok(Math.abs(wide.y - (900 - 1536 * wide.scale) * 0.5) < 1e-9);
  const tall = extremeSuitupFigure(390, 844);
  assert.ok(Math.abs(tall.scale - (390 * 1.02) / 1024) < 1e-9);
  assert.ok(Math.abs(tall.y - (844 - 1536 * tall.scale) * 0.42) < 1e-9);
  // Placed before the first paint, over the canvas, in the core's colours.
  assert.match(stage, /useLayoutEffect\(\(\) => \{[\s\S]*?EXTREME_SUITUP_CORE\[0\] \* figure\.scale/);
  assert.match(
    stage,
    /<canvas ref=\{canvasRef\}[^>]*\/>\s*<span ref=\{pilotRef\} style=\{PILOT\} \/>/,
  );
  assert.match(stage, /mixBlendMode: "screen"/);
  // The pilot is already in the cover when its controller chunk is still pending.
  assert.match(gate, /<ExtremeEntryStage phase=\{props.phase\} canvasRef=\{canvasRef\} pilotRef=\{pilotRef\} \/>\s*<Suspense fallback=\{null\}>\s*<Layer playback=\{props.playback\} canvasRef=\{canvasRef\} pilotRef=\{pilotRef\} \/>/);
  assert.doesNotMatch(stage, /import\(|<img|extreme-suitup-engine/);
  // It lets go once, on the engine's first painted frame; nothing else of
  // the suit-up's clock, beats or loading changes.
  assert.match(
    sequence,
    /onFrame: \(\) => \{\s*if \(lit\) return;\s*lit = true;\s*if \(pilotRef\.current\) pilotRef\.current\.style\.opacity = "0";/,
  );
  assert.match(engine, /draw\(prepared, t\);\s*options\.onFrame\?\.\(t\);/);
});
