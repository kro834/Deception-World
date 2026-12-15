import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createTeloborosEntryPlayback, getTeloborosForm, restoreTeloborosVisit, selectTeloborosForm } from "../src/lib/teloboros-form-selection.ts";
import { readTeloborosHistory, saveTeloborosHistory } from "../src/lib/teloboros-history.ts";
import { ASSEMBLY_BEATS } from "../src/lib/rexonance-resonance.js";
import {
  REXONANCE_ENTRY_TIMINGS,
  REXONANCE_SUIT_BEATS,
  REXONANCE_SUIT_SNAP,
} from "../src/lib/rexonance-calls.ts";
import {
  layoutTeloborosRing,
  TELOBOROS_ENTRY_ADVANCE,
  TELOBOROS_ENTRY_CALL_AT,
  TELOBOROS_ENTRY_CLOCK,
  TELOBOROS_ENTRY_END_MS,
  TELOBOROS_ENTRY_FIGURE,
  TELOBOROS_ENTRY_FLOW,
  TELOBOROS_ENTRY_JET,
  TELOBOROS_ENTRY_RING_STEP,
  TELOBOROS_ENTRY_SOURCES,
  TELOBOROS_ENTRY_TIMINGS,
  TELOBOROS_STAGE_RINGS,
  teloborosEntryCallUnits,
  teloborosEntryPlane,
  teloborosEntryMs,
  teloborosEntryProgress,
  teloborosEntryStations,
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

test("the head closes continuously before the original clamp call", () => {
  const first = teloborosEntryMs(0.68);
  const seated = teloborosEntryMs(0.793);
  assert.ok(seated - first >= 160 && seated - first <= 190);
  assert.ok(REXONANCE_SUIT_SNAP.helm - seated >= 145);
  for (let progress = 0.68; progress <= 0.79; progress += 0.01) {
    assert.ok(Math.abs(teloborosEntryProgress(teloborosEntryMs(progress)) - progress) < 1e-12);
  }
});

test("the entry never starts from an undersuit whose finished driver is missing", () => {
  const entry = read("src/components/teloboros-saga/teloboros-entry-sequence.tsx");
  const stylesheet = read("src/styles-teloboros-entry.css");
  assert.match(entry, /Promise\.all\(pictures\.map\(\(picture\) => picture\.decode\(\)\)\)/);
  assert.match(entry, /pictures\.length !== 2 \|\| pictures\.some\(\(picture\) => picture\.naturalWidth === 0\)/);
  assert.match(entry, /if \(layer\.dataset\.styled === undefined \|\| \(!standins && !live\)\) \{\s*if \(preparationExpired\) fail\(\);/);
  assert.match(stylesheet, /:not\(\[data-standins-ready\]\) :is\(\.rzn-under, \.rzn-driver-standin\) \{\s*visibility: hidden;/);
});

test("a missing stylesheet or broken engine yields to the destination", () => {
  const sequence = read("src/components/teloboros-saga/teloboros-entry-sequence.tsx");
  const entry = sequence.slice(sequence.indexOf("export function TeloborosEntrySequence"));
  const prepare = entry.slice(entry.indexOf("const fail ="), entry.indexOf("const frame ="));
  const frame = entry.slice(entry.indexOf("const frame ="), entry.indexOf("const tick ="));
  assert.match(prepare, /if \(!disposed && active\(\)\) playback\.fail\(\)/);
  assert.match(prepare, /mountTeloborosRxEngine[^;]+;\s*\},\s*\)\.catch\(fail\)/);
  assert.match(prepare, /preparationExpired = true;\s*\}, 1500\)/);
  assert.doesNotMatch(prepare, /clearTimeout\(preparationTimer\)/);
  assert.ok(frame.indexOf("layer.dataset.styled === undefined") < frame.indexOf("playback.frame(now)"));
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
  const gate = read("src/components/load-gate-controller.tsx");
  assert.match(gate, /"\/rexonance-saga-s-quasar": "teloboros"/);
  assert.match(gate, /teloborosPlayback = createTeloborosEntryPlayback\(\)/);
  assert.match(gate, /await clock\.wait\(teloborosPlayback\.promise\)/);
});

test("entry snapshots the current form without changing the next entry's selection", async () => {
  assert.equal(getTeloborosForm(), "max");
  selectTeloborosForm("ultra");
  const first = createTeloborosEntryPlayback();
  selectTeloborosForm("max");
  const second = createTeloborosEntryPlayback();

  assert.equal(first.form, "ultra");
  assert.equal(second.form, "max");
  assert.equal(first.state, "preparing");
  assert.equal(first.frame(20), 0);
  assert.equal(first.state, "playing");
  first.cancel();
  second.skip();
  assert.equal(await first.promise, "cancelled");
  assert.equal(await second.promise, "skipped");
  assert.equal(getTeloborosForm(), "max");
});

test("chapter entries share one visit and history jumps recover a different visit's form and pause", () => {
  try {
    const first = restoreTeloborosVisit("first-visit");
    selectTeloborosForm("ultra", "first-visit", first);
    first.checkpoint = { form: "ultra", progress: 0.613 };
    assert.equal(restoreTeloborosVisit("assembly-chapter", first), first);
    const second = restoreTeloborosVisit("second-visit");
    assert.equal(second.form, "ultra", "a new visit inherits current form");
    assert.equal(second.checkpoint, undefined, "a new visit starts without the previous pause");
    selectTeloborosForm("max", "second-visit", second);
    second.checkpoint = { form: "max", progress: 0.371 };
    assert.equal(restoreTeloborosVisit("first-visit", second), first, "Back can skip the other route");
    assert.equal(restoreTeloborosVisit("assembly-chapter", second), first, "a chapter entry can also resume its visit");
    assert.equal(restoreTeloborosVisit("second-visit", first), second, "Forward can skip the other route");
    assert.deepEqual(first.checkpoint, { form: "ultra", progress: 0.613 });
    assert.deepEqual(second.checkpoint, { form: "max", progress: 0.371 });
  } finally {
    selectTeloborosForm("max");
  }
});

test("a rebuilt history document only recovers the selected form and pause from its own entry", (t) => {
  const pathname = "/rexonance-saga-s-quasar";
  const href = "https://preview.example" + pathname;
  let storage;
  const navigation = { name: href, type: "navigate" };
  const window = {
    performance: { getEntriesByType: () => [navigation] },
    history: { state: { __TSR_key: "entry" } },
    location: { pathname },
    sessionStorage: {
      getItem: () => storage,
      setItem: (_, value) => { storage = value; },
    },
  };
  Object.defineProperty(globalThis, "window", { configurable: true, value: window });
  t.after(() => { delete globalThis.window; });
  saveTeloborosHistory("entry", { form: "ultra" });
  saveTeloborosHistory("entry", { checkpoint: { form: "ultra", progress: 0.613 } });
  assert.equal(readTeloborosHistory("entry"), undefined);
  navigation.type = "reload";
  assert.equal(readTeloborosHistory("entry"), undefined);
  navigation.type = "back_forward";
  assert.deepEqual(readTeloborosHistory("entry"), {
    key: "entry", form: "ultra", checkpoint: { form: "ultra", progress: 0.613 },
  });
  assert.equal(readTeloborosHistory("other"), undefined);
  navigation.name = "https://preview.example/world";
  assert.equal(readTeloborosHistory("entry"), undefined);
  navigation.name = href;
  saveTeloborosHistory("entry", { checkpoint: undefined });
  assert.deepEqual(readTeloborosHistory("entry"), { key: "entry", form: "ultra", checkpoint: undefined });

  for (let index = 0; index < 12; index++) saveTeloborosHistory("visit-" + index, { form: "max" });
  assert.equal(readTeloborosHistory("entry"), undefined, "the oldest prior entry is evicted");
  window.history.state.__TSR_key = "visit-11";
  assert.equal(readTeloborosHistory("visit-11").form, "max");
  storage = "invalid JSON";
  assert.equal(readTeloborosHistory("visit-11"), undefined);
  delete window.sessionStorage;
  assert.doesNotThrow(() => saveTeloborosHistory("visit-11", { form: "ultra" }));
});

test("a superseding entry gets fresh renderer state even when both requests pick the same form", async () => {
  const old = createTeloborosEntryPlayback();
  const latest = createTeloborosEntryPlayback();
  try {
    assert.equal(old.form, latest.form);
    assert.notEqual(old.id, latest.id);
    assert.equal(old.frame(20), 0);
    old.cancel();
    assert.equal(old.frame(160), null);
    assert.equal(await old.promise, "cancelled");
    assert.equal(latest.frame(160), 0);
    latest.complete();
    assert.equal(await latest.promise, "complete");
  } finally {
    old.cancel();
    latest.cancel();
  }
  const gate = read("src/components/load-gate-controller.tsx");
  assert.match(gate, /<TeloborosEntryLayer\s+key=\{teloborosPlayback\.id\}/);
});

test("backgrounding cancels S-Quasar entry at every motion tier", () => {
  const gate = read("src/components/load-gate-controller.tsx");
  const riderRequest = gate.slice(gate.indexOf("if (riderTransitionVariant && !isArchiveTransition)"));
  assert.match(riderRequest, /if \(diveVariant === "teloboros"\) \{\s+if \(document\.hidden\)/);
  assert.ok(riderRequest.indexOf("teloborosTransition.current = requestId") < riderRequest.indexOf("holdManagedScrollMotion()"));
  assert.match(gate, /teloborosTransition\.current !== null\)\s*\) \{\s+cancelTransition\(\)/);
});

test("the entry renderer, its engine and stylesheet are loaded on demand and warmed on intent", () => {
  const gate = read("src/components/load-gate-controller.tsx");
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
  const [undersuit, ...armour] = TELOBOROS_ENTRY_SOURCES;
  assert.equal(undersuit, "/teloboros-rx-suit-20261203/undersuit-cosmic-20261205.webp");
  for (const source of armour) assert.match(source, /^\/teloboros-rx-suit-20261203\/[^?]+\?v=20261205$/);
});

// Owner (2026-12-04): 「読み込み画面もFableを使って、今までにないデザインとアニメーションにして」.
// 降着活字: the calls are the accretion disc; a beat relays the ring one station round.
const STATIONS = teloborosEntryStations(TRANSFORMATION_CALL);
const advance = (glyph) => TELOBOROS_ENTRY_ADVANCE[glyph] ?? 0.78;
const SCREENS = [
  [320, 568],
  [390, 844],
  [402, 714],
  [844, 390],
  [820, 1180],
  [1440, 900],
  [1920, 1080],
];

test("the ring's stations are the owner's five calls on their beats, the chant's units in turn", () => {
  assert.equal(STATIONS.length, 7);
  assert.deepEqual(
    STATIONS.map((station) => station.call),
    [0, 1, 2, 3, 3, 3, 4],
  );
  // Nothing but the owner's text, in order.
  TRANSFORMATION_CALL.forEach((call, index) => {
    assert.equal(
      STATIONS.filter((station) => station.call === index)
        .map((station) => station.text)
        .join(""),
      call,
    );
    assert.equal(STATIONS.find((station) => station.call === index).at, TELOBOROS_ENTRY_CALL_AT[index]);
  });
  for (let index = 1; index < STATIONS.length; index += 1) assert.ok(STATIONS[index].at > STATIONS[index - 1].at);
  // The chant's last unit still has its share of the beat before the last call.
  assert.ok(TELOBOROS_ENTRY_CALL_AT[4] - STATIONS[5].at >= 180);
  // Every glyph of the calls has a recorded advance (the layout before the face is measured).
  for (const glyph of new Set(TRANSFORMATION_CALL.join(""))) assert.ok(TELOBOROS_ENTRY_ADVANCE[glyph] > 0, glyph);
});

test("the stage follows from the screen alone and its near arc always ends inside it", () => {
  for (const [width, height] of SCREENS) {
    const plane = teloborosEntryPlane({ width, height });
    assert.ok(plane.flat >= 0.3 && plane.flat <= 0.46, `${width}x${height} flat ${plane.flat}`);
    assert.ok(plane.core > 0 && plane.core < plane.feet && plane.feet < height, `${width}x${height}`);
    // The near arc (the calls' baseline), with the perspective's gain, is on the screen.
    if (plane.flat > 0.3) assert.ok(plane.feet + plane.radius * plane.flat * 1.19 <= height * 0.95, `${width}x${height}`);
    assert.equal(plane.tall, width <= 760 || height >= width);
  }
  // The same box the sheet gives the figure.
  const css = read("src/styles-teloboros-entry.css");
  const { wide, tall } = TELOBOROS_ENTRY_FIGURE;
  assert.match(css, new RegExp(`\\.tbe-engine \\{[^}]*top: ${wide.top * 100}%;[^}]*height: ${wide.height * 100}%;`));
  assert.match(
    css,
    new RegExp(
      `@media \\(max-width: 760px\\), \\(orientation: portrait\\) \\{\\s*\\.tbe-engine \\{\\s*top: ${tall.top * 100}%;\\s*height: min\\(${tall.height * 100}%, ${tall.heightOfWidth * 100}vw\\);`,
    ),
  );
});

test("every call fits its arc, the chant reads whole on rings lined up inward, and the ring only turns one way", () => {
  for (const [width, height] of SCREENS) {
    const plane = teloborosEntryPlane({ width, height });
    const maxArc = ((plane.tall ? 92 : 104) * Math.PI) / 180;
    const layout = layoutTeloborosRing(STATIONS, advance, {
      radius: plane.radius,
      maxArc,
      maxSize: plane.radius * (plane.tall ? 0.14 : 0.155),
      lead: (0.84 / plane.flat) * 0.94,
    });
    STATIONS.forEach((station, index) => {
      assert.ok(layout.half[index] * 2 <= maxArc + 1e-6, `${width}x${height} ${station.text}`);
      assert.ok(layout.size[index] >= plane.radius * 0.07, `${width}x${height} ${station.text} ${layout.size[index]}`);
      // Glyphs run in reading order, centred on the station.
      const offsets = layout.glyph[index];
      assert.equal(offsets.length, [...station.text].length);
      for (let g = 1; g < offsets.length; g += 1) assert.ok(offsets[g] > offsets[g - 1]);
      assert.ok(Math.abs(offsets[0] + offsets[offsets.length - 1]) < layout.half[index] * 0.5);
    });
    // The chant: one size, three rings, the last on the calls' own.
    assert.equal(layout.size[3], layout.size[4]);
    assert.equal(layout.size[4], layout.size[5]);
    assert.ok(layout.radius[3] < layout.radius[4] && layout.radius[4] < layout.radius[5]);
    assert.equal(layout.radius[5], plane.radius);
    assert.ok(layout.radius[3] > plane.radius * 0.4);
    for (const index of [0, 1, 2, 6]) assert.equal(layout.radius[index], plane.radius);
    // (Every station is laid out at the front; the sheet turns it to its waiting place, one way only.)
    assert.match(read("src/styles-teloboros-entry.css"), new RegExp(`\\.tbe-chip \\{[^}]*transform: rotate\\(${TELOBOROS_ENTRY_RING_STEP}rad\\);`));
    // The type's light stays about level from call to call (the flash rule's cells): the largest
    // single line is at most 1.6 times the smallest.
    const lines = [0, 1, 2, 6].map((index) => layout.size[index]);
    assert.ok(Math.max(...lines) / Math.min(...lines) <= 1.6, `${width}x${height} ${lines.map((v) => v.toFixed(1))}`);
  }
});

test("the charge has no number: the jet reaches the edge on the last call and the disc only turns faster", () => {
  assert.equal(TELOBOROS_ENTRY_JET.length, TRANSFORMATION_CALL.length);
  assert.equal(TELOBOROS_ENTRY_FLOW.length, TRANSFORMATION_CALL.length);
  assert.equal(TELOBOROS_ENTRY_JET.at(-1), 1);
  for (let index = 1; index < TELOBOROS_ENTRY_JET.length; index += 1) {
    assert.ok(TELOBOROS_ENTRY_JET[index] > TELOBOROS_ENTRY_JET[index - 1]);
    assert.ok(TELOBOROS_ENTRY_FLOW[index] > TELOBOROS_ENTRY_FLOW[index - 1]);
  }
});

test("the loading screen is the compositor's: a beat writes styles once, a frame measures and allocates nothing", () => {
  const sequence = read("src/components/teloboros-saga/teloboros-entry-sequence.tsx");
  const stage = sequence.slice(sequence.indexOf("function mountStage("), sequence.indexOf("export function TeloborosEntrySequence"));
  assert.ok(stage.length > 1500);
  // Nothing is measured in the page: the stage follows from the screen's size.
  for (const banned of ["getBoundingClientRect", "offsetWidth", "offsetHeight", "clientWidth", "getComputedStyle"])
    assert.ok(!sequence.includes(banned), banned);
  // The relay returns early when the station has not changed.
  assert.match(stage, /station\(index: number\) \{\s+if \(index === shown\) return;/);
  // The frame: one loop over the stations, one call; no closures, no queries.
  const frame = sequence.slice(sequence.indexOf("const frame = (now: number) => {"), sequence.indexOf("const visibility = () => {"));
  // (And the stage never holds the suit-up: a relay that throws drops the stage, the clock runs on.)
  assert.match(frame, /if \(relayed && stageRef\.current\) \{\s+try \{\s+stageRef\.current\.station\(station\);\s+\} catch \{\s+stageRef\.current = null;\s+\}\s+\}/);
  assert.match(sequence, /try \{\s+stage = mountStage\(layer\);\s+\} catch \{\s+stage = null;\s+\}/);
  // And no frame that throws leaves the cover up: the entry gives way to the page.
  assert.match(sequence, /const tick = \(now: number\) => \{\s+try \{\s+frame\(now\);\s+\} catch \{\s+raf = 0;\s+if \(!disposed && active\(\)\) playback\.fail\(\);\s+\}\s+\};/);
  assert.ok(!sequence.includes("requestAnimationFrame(frame)"));
  const relay = frame.slice(frame.indexOf("let station = 0;"), frame.indexOf("relayed = true;"));
  for (const banned of ["=>", "querySelector", "forEach", ".map(", "[...", "style."]) assert.ok(!relay.includes(banned), banned);
  // The turning is one animation, sped on the call; the canvases are drawn ahead, once.
  assert.match(stage, /const lap = FLOW_TURN_MS \/ TELOBOROS_ENTRY_FLOW\[now\.call\];/);
  // (A rate other than 1, or a keyframe that leaves a property out, takes an animation off the compositor in WebKit.)
  assert.ok(!stage.includes("updatePlaybackRate") && !stage.includes("playbackRate"));
  assert.match(stage, /\{ transform: at\(0\.2\), opacity: 1, offset: 0\.2 \},/);
  assert.match(read("src/components/load-gate-controller.tsx"), /import\("@\/lib\/teloboros-entry-stage"\)\s*\.then\(\(\{ warmTeloborosEntryStage \}\) => warmTeloborosEntryStage\(\)\)/);
  const art = read("src/lib/teloboros-entry-stage.ts");
  assert.match(art, /if \(kept\?\.key === key\) return kept;/);
  assert.ok(!art.includes("requestAnimationFrame"));
  // The sheet moves transforms and opacity only.
  const css = read("src/styles-teloboros-entry.css");
  for (const [, list] of css.matchAll(/transition:\s*([^;]+);/g)) {
    for (const part of list.split(/,(?![^(]*\))/)) assert.match(part.trim(), /^(transform|opacity)\s/, part);
  }
  for (const [, name, body] of css.matchAll(/@keyframes ([\w-]+) \{([\s\S]*?)\n\}/g)) {
    for (const [, property] of body.matchAll(/^\s{4}([a-z-]+):/gm)) assert.ok(["transform", "opacity"].includes(property), `${name}: ${property}`);
  }
  for (const banned of ["filter", "clip-path", "mask", "box-shadow", "text-shadow", "infinite"]) assert.ok(!css.includes(banned), banned);
});

test("nothing but the calls is written on the cover, and the still tiers are wordless too", () => {
  const sequence = read("src/components/teloboros-saga/teloboros-entry-sequence.tsx");
  const jsx = sequence.slice(sequence.lastIndexOf("  return (\n    <div"));
  // The only text children are the calls' own glyphs.
  assert.match(jsx, /\{\[\.\.\.unit\]\.map\(\(glyph, glyphIndex\) => \(\s+<span key=\{glyphIndex\} className="tbe-glyph">\s+\{glyph\}\s+<\/span>/);
  assert.match(jsx, /className=\{"tbe-entry tbe-quasar is-" \+ phase\}[\s\S]*?aria-hidden="true"/);
  for (const [, text] of jsx.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/=>\s*\(/g, "").matchAll(/>([^<>{}]+)</g)) assert.equal(text.trim(), "", text);
  const css = read("src/styles-teloboros-entry.css");
  for (const [, content] of css.matchAll(/content:\s*([^;]+);/g)) assert.equal(content.trim(), '""');
  // One even crossfade for every change of the type, and the chant's light passes from unit to unit.
  for (const [, list] of css.matchAll(/\.tbe-chip[^{]*\{[^}]*transition:\s*([^;]+);/g)) assert.match(list, /opacity 0\.0[78]s linear( 0\.02s)?$/);
  assert.match(sequence, /const cue = call < now\.call \? "gone" : call > now\.call \|\| u > index \? "" : u === index \? "on" : "dim";/);
  // A leaving call falls in toward the core (it never crosses the screen's edge still lit).
  assert.match(css, /\.tbe-chip\[data-cue="gone"\] \{\s+transform: scale\(0\.76\);/);
  // The cover gives way as one opacity (no dark gap between the figure and the page).
  assert.match(css, /\.tbe-quasar\.is-revealing \{[^}]*opacity: 0;\s+transition: opacity var\(--dwc-reveal, 360ms\)/);
  assert.doesNotMatch(css, /is-revealing :is\([^)]*\) \{[^}]*opacity/);
  // Nothing slides off as a slab: the halves only close (the arrival); two thin fronts of light run out.
  assert.doesNotMatch(css, /is-revealing \.tbe-half/);
  assert.match(css, /\.tbe-quasar\.is-revealing \.tbe-edge\.is-l \{\s+transform: translate3d\(-52vw, 0, 0\);/);
  // Without its sheet the decoration is not shown at all; the arrival waits only a moment for it.
  assert.equal((jsx.match(/hidden=\{!styled\}/g) ?? []).length, 6);
  assert.match(sequence, /const ARRIVAL_WAIT_MS = (\d+);/);
  assert.ok(Number(sequence.match(/const ARRIVAL_WAIT_MS = (\d+);/)[1]) <= 200);
  // Reduced motion and economy: the still plane instead of the generic dive's mark and captions.
  const gate = read("src/components/load-gate-controller.tsx");
  assert.match(gate, /\) : variant === "teloboros" \? \([\s\S]{0,400}<TeloborosStillStage phase=\{phase\} \/>/);
  assert.match(gate, /style=\{metaUnitas \|\| extreme \|\| variant === "teloboros" \? DIVE_STATUS_HIDDEN : undefined\}/);
  assert.match(gate, /import \{ TeloborosStillStage \} from "@\/components\/teloboros-saga\/teloboros-entry-still";/);
  const still = read("src/components/teloboros-saga/teloboros-entry-still.tsx");
  assert.match(still, /<span ref=\{ref\} aria-hidden="true" style=\{TELOBOROS_STILL_STAGE\}>/);
  assert.ok(!/<text|<animate|>[^<>{}\s][^<>{}]*</.test(still.slice(still.indexOf("export function TeloborosStillStage"))));
  // Reduced motion: the cover crossfades (opacity only) instead of cutting.
  assert.match(still, /window\.matchMedia\("\(prefers-reduced-motion: reduce\)"\)\.matches\) return;/);
  assert.match(still, /gate\.animate\(\[\{ opacity: revealing \? 1 : 0 \}, \{ opacity: revealing \? 0 : 1 \}\]/);
});

// 2026-12-04: on a first visit (a cold cache, the CDN's latency) the entry's
// chunk and sheet were still on their way when the cover came up, and the
// cover stood flat and empty (verify-route-transitions, prod 53f9aabe). The
// cover's own ground and the stage's still rings stand in, inline, until they are in.
test("a first visit's cover is never flat: the ground and the still rings stand in", () => {
  const gate = read("src/components/load-gate-controller.tsx");
  const layer = gate.slice(gate.indexOf("function TeloborosEntryLayer("));
  assert.match(layer, /if \(Sequence\) return <Sequence phase=\{phase\} playback=\{playback\} late=\{late\} \/>;[\s\S]{0,400}<TeloborosEntryStandIn \/>/);
  const sequence = read("src/components/teloboros-saga/teloboros-entry-sequence.tsx");
  assert.match(sequence, /\{!styled && cover === "plain" \? <TeloborosEntryStandIn \/> : null\}/);
  const still = read("src/components/teloboros-saga/teloboros-entry-still.tsx");
  const standIn = still.slice(still.indexOf("const TELOBOROS_STAND_IN"));
  // The same plane and rings as the stage (one list, in the gate's own chunk), drawn once, nothing fetched or moving.
  assert.match(still, /teloborosEntryPlane,\n\} from "@\/lib\/teloboros-entry";/);
  assert.match(standIn, /TELOBOROS_STAGE_RINGS\.map/);
  assert.match(read("src/lib/teloboros-entry-stage.ts"), /TELOBOROS_STAGE_RINGS as RINGS,/);
  assert.ok(!/url\(\/|src=|<image|<animate|requestAnimationFrame|<text|>[^<>{}\s][^<>{}]*</.test(standIn));
  assert.deepEqual(TELOBOROS_STAGE_RINGS.map(([at]) => at), [0.42, 0.6, 0.8, 1.035, 1.17, 1.34]);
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
  const draw = scene.slice(scene.indexOf("  const draw = (\n    context: CanvasRenderingContext2D,"), scene.indexOf("  return {\n    draw,"));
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
