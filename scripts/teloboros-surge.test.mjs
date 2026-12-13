// S-Quasar's surge, crescendo and fire: its own copies of Rexonance's
// (owner, 2026-12-03: 「レクソナンスのアニメーションに使われているコードや機能を
// コピーしてエスクエーサーに流用する」).
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { ASSEMBLY_BEATS } from "../src/lib/rexonance-resonance.js";
import { ASSEMBLY_DURATION_MS } from "../src/components/teloboros-saga/teloboros-assembly-engine.ts";
import {
  TELOBOROS_ENTRY_CALL_AT,
  TELOBOROS_ENTRY_END_MS,
  teloborosEntryMs,
  teloborosEntryProgress,
} from "../src/lib/teloboros-entry.ts";
import { teloborosAssemblyConfig } from "../src/lib/teloboros-rx-engine.ts";
import { TELOBOROS_RX_DRIVER, TELOBOROS_RX_PIECES } from "../src/lib/teloboros-rx-suit.ts";
import {
  SHARD_TONES,
  SURGE_BEATS,
  SURGE_GROUPS,
  SURGE_LOCK_MS,
  SURGE_TONES,
  SurgeEngine,
  createSurgeFrame,
  scrollFits,
  scrollLocks,
  scrollPieceWindows,
  scrollSurgeFrame,
  scrollWindows,
  surgeLive,
  surgePieces,
} from "../src/lib/teloboros-suit-surge.ts";
import {
  CRESCENDO_ENTRY_PACE,
  CRESCENDO_FINALE_MS,
  CRESCENDO_SCROLL_PACE,
  CRESCENDO_TONES,
  CrescendoEngine,
  RIM_FILL,
  RIM_KEY,
  clockCrescendoFrame,
  createCrescendoFrame,
  crescendoBusy,
  crescendoLines,
  finale,
} from "../src/lib/teloboros-suit-crescendo.ts";
import { RAMP_HEAT, RAMP_SOOTY } from "../src/lib/teloboros-fire/fire-tuning.js";
import { RAMP_SOOTY as REXONANCE_SOOTY } from "../src/lib/rexonance-fire/fire-tuning.js";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

const COPIES = {
  "src/lib/teloboros-suit-surge.ts": "src/lib/rexonance-suit-surge.ts",
  "src/lib/teloboros-suit-crescendo.ts": "src/lib/rexonance-suit-crescendo.ts",
  "src/components/teloboros-saga/teloboros-suit-surge.ts": "src/components/rexonance-saga/rexonance-suit-surge.tsx",
  "src/lib/teloboros-suit-flame.js": "src/lib/rexonance-flame.js",
  "src/lib/teloboros-fire/fire-tuning.js": "src/lib/rexonance-fire/fire-tuning.js",
  "src/lib/teloboros-fire/fire-shaders.js": "src/lib/rexonance-fire/fire-shaders.js",
  "src/lib/teloboros-fire/fire-raster.js": "src/lib/rexonance-fire/fire-raster.js",
  "src/lib/teloboros-fire/fire-renderer.js": "src/lib/rexonance-fire/fire-renderer.js",
};

test("every copy names its source file and the source commit, and Rexonance never imports a copy", () => {
  for (const [copy, source] of Object.entries(COPIES)) {
    // (The crescendo's copy writes its source's name with brackets:
    // Rexonance's own test pins every mention of that name under src/.)
    const head = read(copy).slice(0, 2600).replace(/\s*\n\s*(\/\/|\*)?\s*/g, " ").replace(/[[\]]/g, "");
    assert.ok(head.includes(source), `${copy} names ${source}`);
    assert.match(head, /COMMIT 3a1419f6/, copy);
    assert.match(head, /A copy, not a share/, copy);
    // The source is still there to port from, and knows nothing of the copy.
    assert.doesNotMatch(read(source), /teloboros/i, source);
  }
  for (const path of ["src/lib/rexonance-resonance.js", "src/lib/rexonance-ignition.js", "src/lib/nanite-skin.ts"])
    assert.doesNotMatch(read(path), /teloboros-(suit|fire)/, path);
});

test("the cascade is the nanite skin's own: chest and shoulders, waist, arms, legs, the ornaments, the helmet last", () => {
  assert.deepEqual([...SURGE_BEATS.motes], [...ASSEMBLY_BEATS.motes]);
  assert.equal(SURGE_BEATS.clamp, ASSEMBLY_BEATS.clamp);
  assert.equal(SURGE_BEATS.light, ASSEMBLY_BEATS.light[0]);
  assert.equal(SURGE_BEATS.form, ASSEMBLY_BEATS.form[0]);
  const pieces = surgePieces();
  // Every plate but the driver (worn from the first frame), every group.
  assert.deepEqual(
    pieces.map((piece) => piece.id).sort(),
    TELOBOROS_RX_PIECES.filter((piece) => !TELOBOROS_RX_DRIVER.includes(piece.id)).map((piece) => piece.id).sort(),
  );
  assert.deepEqual([...new Set(TELOBOROS_RX_PIECES.map((piece) => piece.group))].sort(), [...SURGE_GROUPS].sort());
  const pieceWindows = scrollPieceWindows();
  const windows = scrollWindows(pieceWindows);
  const locks = scrollLocks(pieceWindows);
  const fits = scrollFits(pieceWindows);
  const of = (group) => SURGE_GROUPS.indexOf(group);
  const from = (group) => windows[of(group) * 2];
  const to = (group) => windows[of(group) * 2 + 1];
  // The body's four beats, in the skin's order, one group pulling at a time.
  const [d0, d1] = ASSEMBLY_BEATS.deus;
  const beat = (d1 - d0) / 4;
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ≈ ${b}`);
  for (const [n, group] of [[0, "chest"], [0, "shoulders"], [1, "waist"], [2, "arms"], [3, "legs"]]) {
    near(from(group), d0 + n * beat);
    near(to(group), d0 + (n + 1) * beat);
  }
  for (const group of ["tail", "bits", "ribbon"]) {
    assert.ok(from(group) >= ASSEMBLY_BEATS.rexonance[0] && to(group) <= ASSEMBLY_BEATS.rexonance[1], group);
  }
  assert.ok(from("helm") > from("tail") && to("helm") >= to("ribbon"), "the helmet is last");
  // Each plate is scanned inside the build, and is armour before the seal.
  pieces.forEach((piece, n) => {
    assert.ok(pieceWindows[n * 2] >= d0 - 1e-6 && pieceWindows[n * 2 + 1] > pieceWindows[n * 2], piece.id);
    assert.ok(fits[n] > pieceWindows[n * 2 + 1] && fits[n] < ASSEMBLY_BEATS.clamp, piece.id);
  });
  // The locks follow the same order and are all in before the seal; the
  // ribbons (no one seat) have none.
  const order = ["chest", "shoulders", "waist", "arms", "legs", "tail", "bits", "helm"].map((group) => locks[of(group)]);
  for (let i = 1; i < order.length; i += 1) assert.ok(order[i] > order[i - 1], `lock ${i}`);
  assert.ok(order.at(-1) < ASSEMBLY_BEATS.clamp);
  assert.equal(locks[of("ribbon")], -1);
});

test("the entry's clock: marks 0 / 330 / 650 / 1300, the helmet at 1890, the end at 2130", () => {
  assert.deepEqual([...TELOBOROS_ENTRY_CALL_AT], [0, 330, 650, 1300, 1890]);
  assert.equal(TELOBOROS_ENTRY_END_MS, 2130);
  for (const ms of [0, 100, 330, 500, 650, 1000, 1300, 1700, 1890, 2010, 2130])
    assert.ok(Math.abs(teloborosEntryMs(teloborosEntryProgress(ms)) - ms) < 1e-6, `${ms} ms`);
  assert.equal(teloborosEntryMs(ASSEMBLY_BEATS.deus[0]), 650);
  assert.equal(teloborosEntryMs(ASSEMBLY_BEATS.rexonance[1]), 1890);
  // The light: 120 ms after the helmet, 120 ms before the cover lifts.
  assert.ok(Math.abs(teloborosEntryMs(SURGE_BEATS.light) - 2010) < 1e-6);
  // The locks land between the chant and the seal, in order.
  const locks = [...scrollLocks()].filter((at) => at >= 0).map(teloborosEntryMs);
  assert.ok(Math.min(...locks) > 650 && Math.max(...locks) < 1940);
});

// A context that records what is drawn.
function fakeContext(log) {
  const canvas = { width: 900, height: 1200 };
  const state = {};
  return new Proxy(
    { canvas },
    {
      get(target, key) {
        if (key === "canvas") return canvas;
        if (key in state) return state[key];
        return (...args) => {
          log.push([key, ...args.map((value) => (typeof value === "number" ? Math.round(value * 1000) / 1000 : typeof value))]);
        };
      },
      set(target, key, value) {
        state[key] = value;
        log.push(["=" + String(key), typeof value === "number" ? Math.round(value * 1000) / 1000 : value]);
        return true;
      },
    },
  );
}
function fakeEngine() {
  const backLog = [];
  const frontLog = [];
  const canvas = (log) => {
    const context = fakeContext(log);
    return { width: 0, height: 0, getContext: () => context };
  };
  const engine = new SurgeEngine(canvas(backLog), canvas(frontLog), { swarm: 120, shards: 32, dpr: 1, name: "phone" });
  engine.resize({ width: 600, height: 800, x: 120, y: 60, scale: 0.5 });
  return { engine, backLog, frontLog };
}
const pageMs = (q) => q * ASSEMBLY_DURATION_MS;

test("closed form: the same playhead draws the same frame, whatever came before", () => {
  const pieceWindows = scrollPieceWindows();
  const windows = scrollWindows(pieceWindows);
  const lockMs = Float64Array.from(scrollLocks(pieceWindows), (at) => (at >= 0 ? pageMs(at) : -1));
  const { engine, backLog, frontLog } = fakeEngine();
  const frame = createSurgeFrame();
  const drawAt = (q) => {
    backLog.length = 0;
    frontLog.length = 0;
    engine.draw(scrollSurgeFrame(frame, q, pageMs(q), windows, pieceWindows, lockMs));
    return JSON.stringify([backLog, frontLog]);
  };
  for (const q of [0.12, 0.3, 0.49, 0.7, 0.86]) {
    const first = drawAt(q);
    assert.ok(first.length > 2000, `something is drawn at ${q}`);
    // Forward past it, back before it, a rest elsewhere: the same frame.
    for (const other of [0.95, 0.05, q + 0.011, q - 0.013, 1, 0]) drawAt(other);
    assert.equal(drawAt(q), first, `the frame at ${q}`);
  }
  // Nothing of the surge before the core is seeded, or once the suit is lit.
  for (const q of [0, 0.05, 0.95, 1]) {
    scrollSurgeFrame(frame, q, pageMs(q), windows, pieceWindows, lockMs);
    assert.equal(surgeLive(frame), false, `idle at ${q}`);
  }
  // A lock plays for its own length after its group seats, then is gone.
  const helm = SURGE_GROUPS.indexOf("helm");
  const at = scrollLocks(pieceWindows)[helm];
  scrollSurgeFrame(frame, at - 0.001, pageMs(at - 0.001), windows, pieceWindows, lockMs);
  assert.equal(frame.locks[helm], -1);
  scrollSurgeFrame(frame, at + 0.02, pageMs(at + 0.02), windows, pieceWindows, lockMs);
  assert.ok(Math.abs(frame.locks[helm] - 0.02 * ASSEMBLY_DURATION_MS) < 1);
  assert.ok(frame.locks[helm] < SURGE_LOCK_MS);
});

test("the completion fits both clocks: over before the owner's art on the page, one bloom in the entry", () => {
  const fits = new Float64Array(surgePieces().length).fill(1);
  const locks = new Float64Array(SURGE_GROUPS.length).fill(1);
  const frame = createCrescendoFrame(SURGE_GROUPS.length, surgePieces().length);
  // The page: the light at 0.9; everything of the crescendo is over by 0.99.
  const final = pageMs(SURGE_BEATS.light);
  const at = (q) => clockCrescendoFrame(frame, pageMs(q), fits, locks, final, 720, CRESCENDO_SCROLL_PACE);
  assert.ok(at(0.86).charge > 0.3 && at(0.86).finale === -1, "the charge before the light");
  assert.equal(at(0.9).charge, 0, "the completion takes the charge over");
  assert.ok(at(0.91).finale > 0);
  assert.equal(crescendoBusy(at(0.99)), false, "over before the end");
  assert.equal(crescendoBusy(at(1)), false);
  assert.ok(pageMs(0.99 - SURGE_BEATS.light) * CRESCENDO_SCROLL_PACE >= CRESCENDO_FINALE_MS);
  // The entry: the bloom starts on the light (2010 ms) and is past its peak
  // when the cover starts to lift; the layer fades out with the cover.
  const light = teloborosEntryMs(SURGE_BEATS.light);
  const entry = (ms) => clockCrescendoFrame(frame, ms, fits, locks, light, 300, CRESCENDO_ENTRY_PACE);
  assert.equal(entry(light - 1).finale, -1);
  assert.ok(entry(1900).charge > 0.5);
  const lifted = entry(TELOBOROS_ENTRY_END_MS).finale;
  assert.ok(lifted > 150 && lifted < 300);
  assert.ok(finale.flash(lifted) < 0.3, "past the bloom's peak as the cover lifts");
  // One bloom: the envelope rises once and falls once, never to a second peak.
  let peak = 0;
  let falling = false;
  for (let a = 0; a <= CRESCENDO_FINALE_MS; a += 10) {
    const light1 = finale.flash(a) + finale.shockLight(a, 620);
    if (light1 < peak - 1e-9) falling = true;
    else if (falling) assert.ok(light1 <= peak + 1e-9 && light1 <= finale.flash(a - 10) + finale.shockLight(a - 10, 620) + 1e-9, `no second flash at ${a} ms`);
    peak = Math.max(peak, light1);
  }
  for (const envelope of [finale.flash, finale.rim, finale.glint, finale.settle, finale.linesGlow, finale.echoLight, finale.waveLight])
    assert.ok(envelope(CRESCENDO_FINALE_MS) < 1e-6, "nothing is left on when the play ends");
});

test("the completion's large light can be held back (ウルトラ's stars, a scrub over the light)", () => {
  const suit = {
    width: 693,
    height: 1040,
    core: [346.7, 270.8],
    visor: [346.7, 143.5],
    belt: [346.7, 423.9],
    anchors: SURGE_GROUPS.map(() => [300, 300]),
    plates: new Float32Array(surgePieces().length * 6),
  };
  const engine = new CrescendoEngine(suit, { name: "desktop", rays: 28, edge: 420, dpr: 1, level: 0 });
  const frame = createCrescendoFrame(SURGE_GROUPS.length, surgePieces().length);
  const ellipses = (bloom) => {
    const back = [];
    const front = [];
    frame.now = 1000;
    frame.finale = 120;
    frame.bloom = bloom;
    engine.draw({ back: fakeContext(back), front: fakeContext(front), scale: 0.5, reachX: 500, reachUp: 300, reachDown: 700 }, frame);
    return [...back, ...front].filter(([op]) => op === "ellipse").length;
  };
  assert.ok(ellipses(1) >= 4, "the shells and the ground ring");
  assert.equal(ellipses(0), 0, "no shell, no ground ring without the large light");
  const layer = read("src/components/teloboros-saga/teloboros-suit-surge.ts");
  // ウルトラ follows within the second: no completion, the charge eases out.
  assert.match(layer, /form !== undefined && form !== "standard"\) \{[\s\S]*?pass\.finale = -1;/);
  // A scrub: one large light a second.
  assert.match(layer, /bloomGain = wall - bloomAt < BLOOM_GAP_MS \? 0 : 1;/);
  assert.match(layer, /const BLOOM_GAP_MS = 1000;/);
});

test("S-Quasar's tones: water-blue, deep blue, violet, crimson crystal, gold, star white — no pink, no saturated red, no green fire", () => {
  const red = ([r, g, b]) => r > 200 && g < 110 && b < 110;
  const rgb = (css) => css.match(/\d+/g).slice(0, 3).map(Number);
  for (const tone of [...SURGE_TONES, ...CRESCENDO_TONES]) assert.ok(!red(rgb(tone)), tone);
  for (const pair of SHARD_TONES) for (const css of pair) assert.ok(!red(rgb(css)), css);
  assert.ok(!red(RIM_KEY) && !red(RIM_FILL));
  // Water-blue and violet lead; gold is the edge.
  assert.ok(rgb(SURGE_TONES[0])[2] === 255 && rgb(SURGE_TONES[0])[0] < 140);
  assert.ok(rgb(SURGE_TONES[1])[2] === 255 && rgb(SURGE_TONES[1])[1] < 140);
  for (const path of ["src/lib/teloboros-suit-surge.ts", "src/lib/teloboros-suit-crescendo.ts", "src/components/teloboros-saga/teloboros-suit-surge.ts"]) {
    const code = read(path).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
    // Rexonance's pink and ice are gone from the drawing code.
    assert.doesNotMatch(code, /255 143 216|121 232 255|150 236 255/, path);
    for (const css of code.match(/rgb\(\d+ \d+ \d+/g) ?? []) assert.ok(!red(rgb(css)), `${path} ${css}`);
  }
  // The rim: water-blue from the key side, violet from the fill.
  const { rim } = crescendoLines(new Uint8ClampedArray(8 * 8 * 4).fill(255), 8, 8);
  assert.ok(rim.some((value) => value > 0));
  // The fire kindles deep blue: blue leads green at every stop (Rexonance's
  // kindles forest green), and its fragments cool through violet, not pink.
  for (const [, r, g, b] of RAMP_SOOTY) assert.ok(b > g && b > r, `kindle ${r} ${g} ${b}`);
  assert.ok(REXONANCE_SOOTY.every(([, r, g, b]) => g > b && g > r), "Rexonance's own fire is untouched");
  for (const [, r, g, b] of RAMP_HEAT) assert.ok(b >= r && b >= g, `fragment ${r} ${g} ${b}`);
  const flame = read("src/lib/teloboros-suit-flame.js");
  assert.doesNotMatch(flame, /rgb\(176 255 134|rgb\(60 190 72|rgb\(255 143 216/);
  assert.match(flame, /from "\.\/teloboros-fire\/fire-renderer\.js"/);
  assert.match(flame, /from "\.\/teloboros-fire\/fire-tuning\.js"/);
  assert.match(flame, /from "\.\/teloboros-fire\/fire-raster\.js"/);
  assert.match(read("src/lib/teloboros-fire/fire-shaders.js"), /from "\.\/fire-tuning\.js"/);
  assert.match(read("src/lib/teloboros-fire/fire-raster.js"), /from "\.\/fire-tuning\.js"/);
  assert.match(read("src/lib/teloboros-fire/fire-renderer.js"), /from "\.\/fire-shaders\.js"/);
});

test("the ignition is S-Quasar's from the first frame: the engine's fire is off and the layer draws its own on the same phases", () => {
  assert.equal(teloborosAssemblyConfig().fire, false);
  const layer = read("src/components/teloboros-saga/teloboros-suit-surge.ts");
  assert.match(layer, /from "\.\.\/\.\.\/lib\/teloboros-suit-flame\.js"/);
  assert.match(layer, /\(q - REXONANCE_SCROLL_FLAME\.start\) \/ REXONANCE_SCROLL_FLAME\.span/);
  assert.match(layer, /naniteFlameEnvelope\(flamePhase\)/);
  // The engine's own playhead clock (directProgress): closed form.
  assert.match(layer, /const clock = q \* 12;/);
  assert.match(read("src/lib/rexonance-resonance.js"), /\? progress \* 12/);
  assert.match(layer, /drawBodyFlame\(layers\.back, TELOBOROS_RX_SIZE, flame, clock, 1, "back", flamePhase, 0\)/);
  assert.match(layer, /drawBodyFlame\(layers\.front, TELOBOROS_RX_SIZE, flame, clock, 1, "front", flamePhase, 0\)/);
  assert.match(layer, /drawNaniteFlame\(layers\.front, TELOBOROS_RX_MARKS\.core, flame, clock, 1, 0\)/);
});

test("nothing is allocated in a frame, and nothing runs on wall time or frame timing", () => {
  for (const path of ["src/lib/teloboros-suit-surge.ts", "src/lib/teloboros-suit-crescendo.ts", "src/components/teloboros-saga/teloboros-suit-surge.ts"]) {
    const source = read(path);
    const passes = source.slice(
      source.indexOf("/* -- draw passes: allocation-free from here -- */"),
      source.indexOf("/* -- end of the draw passes -- */"),
    );
    assert.ok(passes.length > 2000, path);
    const code = passes.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
    assert.doesNotMatch(
      code,
      /\bnew \w|\.map\(|\.filter\(|\.forEach\(|\[\.\.\.|Array\.from|getImageData|shadowBlur|\.filter =|createElement|`|\.toFixed\(|for \(const \w+ of \[/,
      path,
    );
    // No array or object literal is built in a frame.
    assert.doesNotMatch(code, /(=|return|\() *\[[^\]]/, path);
    assert.doesNotMatch(code, /(=|return) *\{ *\w+[:,]/, path);
  }
  // The surge plays through the whole build (Rexonance's stands down under
  // its skin), so its frame has no clip path at all: a scan is one sheen
  // strip along the plate's front, cut to the armour's silhouette in one
  // draw; the dust's heads are filled in a batch a tone.
  const surge = read("src/lib/teloboros-suit-surge.ts");
  const frame = surge
    .slice(surge.indexOf("/* -- draw passes: allocation-free from here -- */"), surge.indexOf("/* -- end of the draw passes -- */"))
    .replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
  assert.doesNotMatch(frame, /\.clip\(/);
  assert.match(frame, /front\.globalCompositeOperation = "destination-in";\s+front\.drawImage\(this\.silhouette, 0, 0, W, H\);/);
  assert.match(frame, /front\.drawImage\(strip, 0, 1, SHEEN_W, 2,/);
  assert.equal(frame.match(/drawImage\(this\.sprites\[/g).length, 3, "sprites: a lock's bloom and spark, a satellite's glow");
  // The engines read no clock of their own and have no frame governor.
  for (const path of ["src/lib/teloboros-suit-surge.ts", "src/lib/teloboros-suit-crescendo.ts"]) {
    const code = read(path).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
    assert.doesNotMatch(code, /performance\.now|Date\.now|requestAnimationFrame|setTimeout|Governor|governor/, path);
  }
  // The layer has no frame loop: its scene draws it. Wall time is read only
  // for the scrub's flash limit — and by the leave (round 2: the retract on
  // 「もう一度再生」, the one play on a clock of its own, about 1.6 s), whose
  // frames are its own and stand outside the draw passes.
  const layerSource = read("src/components/teloboros-saga/teloboros-suit-surge.ts");
  const layer = layerSource.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
  const passes = layerSource
    .slice(layerSource.indexOf("/* -- draw passes: allocation-free from here -- */"), layerSource.indexOf("/* -- end of the draw passes -- */"))
    .replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
  assert.ok(!/requestAnimationFrame/.test(passes), "no frame is asked for in the draw passes");
  assert.equal(passes.match(/performance\.now\(\)/g).length, 1);
  assert.equal(layer.match(/requestAnimationFrame\(leaveTick\)/g).length, 2, "the leave's own frames");
  assert.equal(layer.match(/requestAnimationFrame/g).length, 2);
  assert.equal(layer.match(/performance\.now\(\)/g).length, 2, "the flash limit and the leave's start");
  // No shake, no push: an S-Quasar suit-up never moves the body.
  assert.doesNotMatch(read("src/lib/teloboros-suit-surge.ts").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, ""), /shake|scrollPush|translate =/);
});

test("the layer is mounted by the section's renderer and by the entry, on their own playheads", () => {
  const controller = read("src/components/teloboros-saga/teloboros-assembly-engine.ts");
  assert.match(controller, /import\("\.\/teloboros-suit-surge\.ts"\)/);
  assert.match(controller, /msAt: \(progress\) => progress \* ASSEMBLY_DURATION_MS/);
  assert.match(controller, /shown = animationProgress;/);
  assert.match(controller, /host\.dispatchEvent\(new Event\("rexonance:assembly-frame"\)\);\n\s+surge\?\.draw\(animationProgress\);/);
  assert.match(controller, /surge\?\.dispose\(\);/);
  assert.match(controller, /surge\?\.resize\(\);/);
  const section = read("src/components/teloboros-saga/teloboros-assembly.tsx");
  const frame = section.slice(section.indexOf('<div className="rzn-frame">'), section.indexOf("tb-assembly__ground"));
  // Behind the figure first, in front of it last, both inside the engine's
  // box (hidden with it at the art-exact end, clipped with it).
  assert.ok(frame.indexOf("tbs-surge is-back") < frame.indexOf("rzn-under"));
  assert.ok(frame.indexOf("tbs-surge is-front") > frame.indexOf("rzn-canvas"));
  const entry = read("src/components/teloboros-saga/teloboros-entry-sequence.tsx");
  assert.match(entry, /import\("\.\/teloboros-suit-surge"\)/);
  // Mounted once the clock has started and its chunk is in: it never holds
  // the clock back, and one that joins after the fire's first lick fades in.
  assert.match(entry, /if \(layerModule && t > 0\) \{\s+surge = layerModule\.mountTeloborosSurge\(host, \{/);
  assert.match(entry, /if \(layer\.dataset\.styled === undefined \|\| \(!standins && !live\)\) \{/);
  assert.match(entry, /if \(t > SURGE_LATE_MS\) surge\?\.appear\(SURGE_APPEAR_MS\);/);
  // The armour's lines are never taken under the route cover.
  assert.match(read("src/components/teloboros-saga/teloboros-suit-surge.ts"), /if \(covered\(\)\) return null;\s+const art = lib\.buildCrescendoArt/);
  // Nor is anything else of the warm-up made once the cover is up (the gate
  // also warms on the press itself): it is left to the layer's mount.
  const surgeLayer = read("src/components/teloboros-saga/teloboros-suit-surge.ts");
  assert.match(surgeLayer, /const covered = \(\) => Boolean\(document\.documentElement\.dataset\.routeCover\);/);
  assert.match(surgeLayer, /if \(covered\(\)\) return;\s+surgeKit\(\);/);
  // The fire's field is made before its tables are warmed (no throwaway
  // field from the authored silhouette), and never under the cover.
  assert.match(surgeLayer, /if \(covered\(\)\) return;\s+if \(image\) prepareBodyFlame\(image, TELOBOROS_RX_SIZE, window\);\s+void warmNaniteFlame\(window\);/);
  assert.match(entry, /msAt: teloborosEntryMs/);
  assert.match(entry, /buildArt: false/);
  // Until the engine is live only the layer's fire is drawn; the surge
  // rises after (on the suit clock).
  assert.match(entry, /if \(live && surgeFrom === null\) surgeFrom = t;/);
  assert.match(entry, /else surge\?\.draw\(shown, t, surgeFrom === null \? 0 : Math\.min\(1, \(t - surgeFrom\) \/ SURGE_RISE_MS\)\);/);
  // As the cover lifts the layer fades on the compositor: no frame of it is
  // drawn under the reveal, and the completion is never left half lit.
  assert.match(entry, /surge\?\.fade\(SURGE_FADE_MS\);\s+playback\.complete\(\);/);
  assert.doesNotMatch(entry, /surge\?\.draw\(1,/);
  assert.match(read("src/components/teloboros-saga/teloboros-suit-surge.ts"), /back\.style\.opacity = front\.style\.opacity = "0";/);
  assert.ok(entry.indexOf("tbs-surge is-back") < entry.indexOf('className="rzn-under"'));
  assert.ok(entry.indexOf("tbs-surge is-front") > entry.indexOf('className="rzn-canvas"'));
  // Warmed on intent with the engine: the lines are never taken under the cover.
  const gate = read("src/components/load-gate-controller.tsx");
  assert.match(gate, /import\("@\/components\/teloboros-saga\/teloboros-suit-surge"\)\s*\.then\(\(\{ warmTeloborosSurge \}\) => warmTeloborosSurge\(\)\)/);
  assert.match(read("src/styles-teloboros-entry.css"), /\[data-fallback\] \.tbe-engine :is\([^)]*\.tbs-surge\)/);
  // Decorative: no text, no label.
  const layer = read("src/components/teloboros-saga/teloboros-suit-surge.ts");
  assert.doesNotMatch(layer, /fillText|strokeText|textContent|innerHTML|aria-label/);
  for (const path of ["src/lib/teloboros-suit-surge.ts", "src/lib/teloboros-suit-crescendo.ts"])
    assert.doesNotMatch(read(path), /fillText|strokeText/, path);
});
