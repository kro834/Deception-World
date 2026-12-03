import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { ASSEMBLY_BEATS } from "../src/lib/rexonance-resonance.js";
import {
  REXONANCE_ENTRY_TIMINGS,
  REXONANCE_SUIT_BEATS,
  REXONANCE_SUIT_SNAP,
} from "../src/lib/rexonance-calls.ts";
import {
  TELOBOROS_ENTRY_CALL_AT,
  TELOBOROS_ENTRY_CLOCK,
  TELOBOROS_ENTRY_END_MS,
  TELOBOROS_ENTRY_SOURCES,
  TELOBOROS_ENTRY_TIMINGS,
  teloborosEntryCallUnits,
  teloborosEntryProgress,
} from "../src/lib/teloboros-entry.ts";
import { TRANSFORMATION_CALL } from "../src/components/teloboros-saga/teloboros-record.ts";
import {
  ULTRA_BLOOM,
  ULTRA_DISPERSE_MS,
  ULTRA_GATHER_MS,
  ULTRA_STAR_TONES,
  ULTRA_SWAP_AT,
  sampleUltraTargets,
} from "../src/lib/teloboros-ultra-stars.ts";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

// Owner (2026-12-03): 「…遷移アニメーションでは遅すぎます」.
test("the entry suit-up runs on Rexonance's suit clock and finishes the suit", () => {
  // The marks the Rexonance entry builds its suit on.
  assert.deepEqual(
    TELOBOROS_ENTRY_CALL_AT,
    [...REXONANCE_SUIT_BEATS.slice(0, 4).map((beat) => beat.start), REXONANCE_SUIT_SNAP.helm],
  );
  const at = (ms) => TELOBOROS_ENTRY_CLOCK.find(([t]) => t === ms)?.[1];
  assert.equal(at(REXONANCE_SUIT_BEATS[1].start), ASSEMBLY_BEATS.scan[1]);
  assert.equal(at(REXONANCE_SUIT_BEATS[2].start), ASSEMBLY_BEATS.motes[1]);
  assert.equal(at(REXONANCE_SUIT_BEATS[3].start), ASSEMBLY_BEATS.deus[1]);
  assert.equal(at(REXONANCE_SUIT_SNAP.helm), ASSEMBLY_BEATS.rexonance[1]);
  // Monotone, closed-form, and the suit whole (the engine's completion)
  // before the cover lifts.
  let last = -1;
  for (let ms = 0; ms <= TELOBOROS_ENTRY_END_MS + 200; ms += 10) {
    const p = teloborosEntryProgress(ms);
    assert.ok(p >= last && Number.isFinite(p), `${ms}`);
    last = p;
  }
  assert.equal(teloborosEntryProgress(0), 0);
  assert.ok(teloborosEntryProgress(TELOBOROS_ENTRY_END_MS) >= ASSEMBLY_BEATS.complete);
});

test("the whole S-Quasar cover is far shorter than before and never longer than Rexonance's", () => {
  assert.equal(TELOBOROS_ENTRY_TIMINGS.cover, TELOBOROS_ENTRY_END_MS);
  assert.ok(TELOBOROS_ENTRY_TIMINGS.cover + TELOBOROS_ENTRY_TIMINGS.reveal <= 2500);
  assert.ok(
    TELOBOROS_ENTRY_TIMINGS.cover + TELOBOROS_ENTRY_TIMINGS.reveal <
      REXONANCE_ENTRY_TIMINGS.cover + REXONANCE_ENTRY_TIMINGS.reveal,
  );
  const verify = read("scripts/verify-route-transitions.mjs");
  assert.match(verify, /"menu-s-quasar": menuDive\("\/world", "\/rexonance-saga-s-quasar#top", "\/rexonance-saga-s-quasar"\)/);
  assert.match(verify, /const S_QUASAR_GONE_MS = 2600;/);
});

test("the calls are the owner's five S-Quasar calls, without 【】, and nothing else", () => {
  assert.deepEqual(TRANSFORMATION_CALL, [
    "Ultra Super QUASAR！",
    "REXONANCE！",
    "SUPER SPEED UP！RIDER！",
    "SA-GA！DEUS！SA-GA！DEUS！BEYOND THE END！",
    "S-QUASAR！",
  ]);
  for (const call of TRANSFORMATION_CALL) assert.equal(teloborosEntryCallUnits(call).join(""), call);
  assert.deepEqual(teloborosEntryCallUnits(TRANSFORMATION_CALL[3]), ["SA-GA！DEUS！", "SA-GA！DEUS！", "BEYOND THE END！"]);
  assert.equal(TELOBOROS_ENTRY_CALL_AT.length, TRANSFORMATION_CALL.length);
  const sequence = read("src/components/teloboros-saga/teloboros-entry-sequence.tsx");
  assert.match(sequence, /const CALL_LINES = TRANSFORMATION_CALL\.map/);
  // No other words on the cover: the old HUD strings are gone.
  for (const gone of ["自己共鳴", "単方向異相変換", "APPROVE", "信号照合中", "REXONANCE SAGA S-QUASAR"])
    assert.ok(!sequence.includes(gone), gone);
});

test("the route is assigned to the single shared gate", () => {
  const gate = read("src/components/load-gate.tsx");
  assert.match(gate, /"\/rexonance-saga-s-quasar": "teloboros"/);
  assert.match(gate, /teloborosPlayback = createEntryPlayback\(\)/);
  assert.match(gate, /await clock\.wait\(teloborosPlayback\.promise\)/);
});

test("the entry renderer, its engine and stylesheet are loaded on demand and warmed on intent", () => {
  const gate = read("src/components/load-gate.tsx");
  const style = read("src/components/teloboros-saga/teloboros-entry-style.ts");
  const sequence = read("src/components/teloboros-saga/teloboros-entry-sequence.tsx");
  assert.match(gate, /\(\) => import\("@\/components\/teloboros-saga\/teloboros-entry-sequence"\)/);
  assert.doesNotMatch(gate, /from "@\/components\/teloboros-saga\/teloboros-entry-sequence"/);
  assert.match(gate, /\(\s*"@\/components\/teloboros-saga\/teloboros-entry-style"\)/);
  assert.match(gate, /void import\("@\/lib\/teloboros-rx-engine"\)/);
  assert.match(gate, /preloadAssets\(TELOBOROS_ENTRY_SOURCES/);
  assert.match(style, /from "@\/styles-teloboros-entry\.css\?url"/);
  assert.match(sequence, /import\("@\/lib\/teloboros-rx-engine"\)/);
  assert.match(sequence, /mountTeloborosRxEngine\(host, \(\) => shown, window, \{ entry: true \}\)/);
  for (const source of TELOBOROS_ENTRY_SOURCES) assert.match(source, /^\/teloboros-rx-suit-20261203\//);
});

// Owner (2026-12-03): 「ウルトラへは宇宙の星々が集合する様なかっこいい壮大なエフェクトで」.
test("the change into ウルトラ: one bloom, its length, the calm way back, S-Quasar's tones", () => {
  assert.ok(ULTRA_GATHER_MS >= 1200 && ULTRA_GATHER_MS <= 1800);
  assert.ok(ULTRA_DISPERSE_MS < ULTRA_GATHER_MS / 2);
  assert.ok(ULTRA_BLOOM[0] < ULTRA_BLOOM[1] && ULTRA_BLOOM[1] < ULTRA_BLOOM[2]);
  // One swell and one fall in the whole change: at most one flash.
  assert.ok((ULTRA_BLOOM[2] - ULTRA_BLOOM[0]) * ULTRA_GATHER_MS <= 1000 * 0.75);
  assert.ok(ULTRA_SWAP_AT > ULTRA_BLOOM[0] && ULTRA_SWAP_AT < ULTRA_BLOOM[1]);
  assert.equal(ULTRA_STAR_TONES.length, 5);
  const stars = read("src/lib/teloboros-ultra-stars.ts");
  // A frame draws pre-rendered sprites only: no gradient, image data or new
  // object inside it.
  const frame = stars.slice(stars.indexOf("const frame = (now: number) => {"), stars.indexOf("raf = view.requestAnimationFrame(frame);\n    });"));
  assert.ok(frame.length > 500);
  for (const banned of ["createRadialGradient", "getImageData", "new ", "filter", "shadowBlur", "[]", "{ x:"])
    assert.ok(!frame.includes(banned), banned);
  // The same for the change drawn inside the scene (the scroll's form window):
  // its per-frame function starts after its one-time `prepare`.
  const scene = stars.slice(stars.indexOf("export function createUltraFormStars"));
  const draw = scene.slice(scene.indexOf("  return (\n    context: CanvasRenderingContext2D,"));
  assert.ok(draw.length > 500);
  for (const banned of ["createRadialGradient", "getImageData", "new ", "filter", "shadowBlur", "[]", "{ x:", "sprites(", "{ sheet"])
    assert.ok(!draw.includes(banned), "scene change: " + banned);
  // It pauses (finishes) offscreen and when the page hides; the still tiers never start it.
  assert.match(stars, /if \(!entry\.isIntersecting\) finish\(\);/);
  assert.match(stars, /if \(doc\.hidden\) finish\(\);/);
  const ultra = read("src/components/teloboros-saga/teloboros-ultra.ts");
  assert.match(ultra, /prefers-reduced-motion: reduce[\s\S]*forced-colors: active[\s\S]*worldEffects === "economy"/);
});

test("the stars land on the art's bright bands, a third on the core, deterministically", () => {
  const w = 8;
  const h = 12;
  const rgba = new Uint8ClampedArray(w * h * 4);
  // A bright band at row 6, the rest dim.
  for (let i = 0; i < w * h; i += 1) {
    const row = Math.floor(i / w);
    const v = row === 6 ? 250 : 30;
    rgba.set([v, v, v, 255], i * 4);
  }
  const a = sampleUltraTargets(rgba, w, h, 90, [0.5, 0.25]);
  const b = sampleUltraTargets(rgba, w, h, 90, [0.5, 0.25]);
  assert.deepEqual([...a.x], [...b.x]);
  let onBand = 0;
  let onCore = 0;
  for (let k = 0; k < 90; k += 1) {
    assert.ok(a.x[k] >= 0.4 && a.x[k] <= 1.01 || k % 3 !== 0 || Math.abs(a.x[k] - 0.5) < 0.06);
    if (k % 3 === 0) onCore += Math.abs(a.x[k] - 0.5) < 0.06 && Math.abs(a.y[k] - 0.25) < 0.05 ? 1 : 0;
    else onBand += a.y[k] >= 6 / h && a.y[k] <= 7 / h ? 1 : 0;
  }
  assert.equal(onCore, 30);
  assert.ok(onBand > 50, `${onBand}`);
});
