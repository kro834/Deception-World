// S-Quasar's skin (round 2): the copy's provenance, its bake, its closed form
// and where it is mounted.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  SKIN_SCROLL,
  SKIN_ENTRY,
  SKIN_CELL_POSE,
  SkinCells,
  SkinRenderer,
  SKIN_WHOLE,
  TELOBOROS_SKIN_FIELD,
  createSkinFrame,
  skinFrame,
  skinReach,
} from "../src/lib/teloboros-suit-skin.ts";
import { SKIN_FIELD_SIZE, skinRegionOf, SKIN_REGION } from "../src/lib/teloboros-suit-skin-field.ts";
import { TELOBOROS_SKIN_REACH } from "../src/lib/teloboros-suit-skin-marks.ts";
import { TELOBOROS_RX_MARKS, TELOBOROS_RX_PIECES, TELOBOROS_RX_SIZE } from "../src/lib/teloboros-rx-suit.ts";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const skin = read("src/lib/teloboros-suit-skin.ts");
const field = read("src/lib/teloboros-suit-skin-field.ts");
const layer = read("src/components/teloboros-saga/teloboros-suit-surge.ts");

test("the skin is a copy with its source named, and imports nothing of Rexonance's", () => {
  for (const [text, source] of [
    [skin, "rexonance-suit-[skin].ts"],
    [field, "rexonance-suit-[skin]-field.ts"],
    [read("scripts/build-teloboros-skin.mjs"), "scripts/build-rexonance-skin.mjs"],
  ]) {
    assert.ok(text.includes(source), source);
    assert.match(text, /COMMIT\s+5012090e/);
  }
  assert.doesNotMatch(skin, /^import /m, "the skin's chunk stands alone");
  assert.doesNotMatch(field, /^import /m);
});

test("the field is S-Quasar's own bake: a third of its figure, every plate reached", () => {
  assert.equal(TELOBOROS_SKIN_FIELD, "/teloboros-skin-20261204/field.png?v=20261205");
  assert.deepEqual(SKIN_FIELD_SIZE, { width: Math.round(TELOBOROS_RX_SIZE.width / 3), height: Math.round(TELOBOROS_RX_SIZE.height / 3) });
  const out = execFileSync(process.execPath, ["scripts/build-teloboros-skin.mjs", "--check"], {
    cwd: new URL("..", import.meta.url),
    encoding: "utf8",
  });
  assert.match(out, /the committed picture is the bake/);
  assert.match(out, /the committed marks are the bake's/);
  for (const piece of TELOBOROS_RX_PIECES) {
    const mark = TELOBOROS_SKIN_REACH[piece.id];
    assert.ok(mark, piece.id);
    assert.ok(mark[0] >= 0 && mark[1] > mark[0] && mark[1] <= 1, piece.id);
    assert.equal(mark[2], piece.group === "helm" ? 1 : 0, piece.id);
  }
  assert.equal(skinRegionOf("helmet"), SKIN_REGION.head);
  assert.equal(skinRegionOf("bits"), SKIN_REGION.ribbon);
  assert.equal(skinRegionOf("leg-l-3"), SKIN_REGION.legs);
  // The front leaves the chest first and the helmet closes last.
  const at = (id) => skinReach(SKIN_SCROLL, TELOBOROS_SKIN_REACH[id][1], TELOBOROS_SKIN_REACH[id][2] === 1);
  assert.ok(at("chest") < at("arm-l-2") && at("arm-l-2") < at("leg-l-3") && at("leg-l-3") < at("helmet"));
});

test("the skin is a closed form of the playhead and stands aside at both ends", () => {
  const a = createSkinFrame();
  const b = createSkinFrame();
  for (const q of [0, 0.1, 0.16, 0.3, 0.49, 0.7, 0.86, 0.9, 1]) {
    skinFrame(a, SKIN_SCROLL, q);
    skinFrame(b, SKIN_SCROLL, 0.5);
    skinFrame(b, SKIN_SCROLL, q);
    assert.deepEqual(a, b, `the same frame at ${q} after a detour`);
  }
  assert.equal(skinFrame(a, SKIN_SCROLL, 0.1).on, false);
  assert.equal(skinFrame(a, SKIN_SCROLL, 0.1).classic, 1);
  const mid = skinFrame(a, SKIN_SCROLL, 0.49);
  assert.ok(mid.on && mid.shell && mid.classic === 0 && mid.body > 0 && mid.body < SKIN_WHOLE);
  // Gone before the light (0.9), the form's change (0.915) and the owner's art.
  assert.equal(skinFrame(a, SKIN_SCROLL, 0.88).classic, 1);
  assert.equal(skinFrame(a, SKIN_SCROLL, 0.88).shell, false);
  assert.equal(skinFrame(a, SKIN_SCROLL, 0.916).on, false);
  assert.equal(skinFrame(a, SKIN_SCROLL, 1).on, false);
});

test("a carrier captures the local surface current, brakes and keeps its heading at contact", () => {
  const count = 128;
  for (const [gx, gy] of [[1, 0], [0, 1]]) {
    const samples = new Float32Array(count * 6);
    for (let i = 0; i < count; i++) samples.set([70, 110, i / (count - 1), gx, gy, 0.5], i * 6);
    const field = { w: 231, h: 347, samples, bodySamples: count, headSamples: 0 };
    const cells = new SkinCells(1, 0, null, 3, [693, 1040]);
    const pose = (q) => {
      const out = new Float32Array(SKIN_CELL_POSE);
      return cells.poseAt(out, 0, false, field, SKIN_SCROLL, q, q * 11500, 1) ? out : null;
    };
    let checked = false;
    for (let t = 0.18; t < 0.59; t += 0.002) {
      const a = pose(t), b = pose(t + 0.001);
      if (!a || !b || a[7] < 0.32 || b[7] > 0.6) continue;
      const duration = 0.001 / (b[7] - a[7]);
      const land = t + (1 - a[7]) * duration;
      const read = (p) => pose(land - (1 - p) * duration);
      const mid = read(0.5), next = read(0.51), late = read(0.99), docked = read(1.001);
      const dx = docked[0] - late[0], dy = docked[1] - late[1];
      assert.ok(Math.hypot(dx, dy) < 0.1 * Math.hypot(next[0] - mid[0], next[1] - mid[1]), "decelerates before contact");
      assert.ok(dx * gx + dy * gy > 0 && Math.abs(dx * gy - dy * gx) < 0.12 * Math.hypot(dx, dy), "approaches along the local field");
      assert.ok(Math.abs(docked[4] - Math.atan2(gy, gx)) < 0.001, "arrives aligned");
      pose(0.81);
      assert.deepEqual(read(0.99), late, "backward seek reconstructs the same flight");
      checked = true;
      break;
    }
    assert.ok(checked, "sampled an actual body flight");
  }
});

test("S-Quasar's tones: no pink in the lip's light", () => {
  assert.match(skin, /const vec3 ICE = vec3\(0\.56, 0\.86, 1\.0\);/);
  assert.match(skin, /const vec3 PINK = vec3\(0\.86, 0\.3, 0\.5\);/);
});

test("only the page's scene asks for the skin, on demand; the entry and the warm-up never fetch it", () => {
  assert.match(layer, /await import\("\.\.\/\.\.\/lib\/teloboros-suit-skin\.ts"\)/);
  assert.match(layer, /^import type \{[^}]*\} from "\.\.\/\.\.\/lib\/teloboros-suit-skin\.ts";$/m);
  assert.match(read("src/components/teloboros-saga/teloboros-assembly-engine.ts"), /skin: true,/);
  assert.ok(!/skin:\s*true|tbs-skin/.test(read("src/components/teloboros-saga/teloboros-entry-sequence.tsx")), "the entry never asks for the skin");
  const warm = layer.slice(layer.indexOf("export function warmTeloborosSurge"), layer.indexOf("export type TeloborosSurgeOptions"));
  assert.ok(!/suit-skin/.test(warm), "the warm-up never fetches the skin");
  assert.match(read("src/components/teloboros-saga/teloboros-assembly.tsx"), /<canvas className="tbs-skin" width=\{0\} height=\{0\} \/>/);
  // The cells and the droplets take the playhead's clock, never wall time.
  const draw = layer.slice(layer.indexOf("/* -- draw passes"), layer.indexOf("/* -- end of the draw passes"));
  assert.match(draw, /grown\.renderer\.render\(growing, ms \/ 1000, 1\);/);
  assert.ok(!/performance\.now\(\)|Date\.now\(\)/.test(draw.replace(/const wall = performance\.now\(\);/, "")), "no wall time in the draw passes but the flash limiter's");
  // Rexonance's own hooks stay Rexonance's (its skin test pins them).
  for (const path of ["src/lib/teloboros-rx-engine.ts", "src/components/teloboros-saga/teloboros-suit-surge.ts", "src/components/teloboros-saga/teloboros-assembly-engine.ts"])
    assert.ok(!/\b(hudParts|covered)\??:\s*\(/.test(read(path)), path);
});

test("the leave: the retract on 「もう一度再生」 only, on its own clock, called off by the reader's own move", () => {
  const page = read("src/components/teloboros-saga/teloboros-assembly-engine.ts");
  const sheet = read("src/styles-teloboros-assembly.css");
  // Only the play control over the finished suit asks, in full motion.
  assert.match(page, /state\.mode !== "play" && state\.progress >= 0\.999 && !state\.reduced && renderer\?\.leave\(endLeaving\)/);
  assert.equal(page.match(/\.leave\(/g).length, 2, "the control's ask and the renderer's pass to the layer");
  assert.match(page, /root\.dataset\.leaving = "";/);
  assert.match(page, /if \(completed\) \{\s+last = 0;\s+dispatch\(\{ type: "play" \}\);/);
  // The scene's box shows the retract in place of the owner's art.
  assert.match(sheet, /\[data-leaving\]:not\(\[data-reduced="true"\]\) \.tb-assembly__engine \{ opacity: 1; \}/);
  assert.match(sheet, /\[data-leaving\]:not\(\[data-reduced="true"\]\) \.tb-assembly__still \{ opacity: 0; \}/);
  // The layer: the skin's own retract; no skin, another form's art → no leave.
  assert.match(layer, /if \(gone \|\| leaveEnd \|\| !engine \|\| !skin \|\| !skinTiming \|\| skin\.renderer\.lost\) return false;/);
  assert.match(layer, /if \(form !== undefined && form !== "standard"\) return false;/);
  assert.match(layer, /grown\.lib\.skinRetractFrame\(grown\.frame, ms\)/);
  assert.match(layer, /if \(ms < grown\.lib\.SKIN_RETRACT_MS\) leaveRaf = requestAnimationFrame\(leaveTick\);\s+else endLeave\(true\);/);
  // A scene frame at another playhead calls it off; at the end it is held.
  assert.match(layer, /if \(leaveEnd\) \{[\s\S]{0,260}if \(q >= 0\.999\) return;\s+endLeave\(false\);/);
});

test("the hand-over at 100 %: the owner's picture takes over once decoded, under the scene's fading last frame", () => {
  const page = read("src/components/teloboros-saga/teloboros-assembly-engine.ts");
  const sheet = read("src/styles-teloboros-assembly.css");
  assert.match(page, /still\.loading = "eager";/);
  assert.match(page, /if \(ready\) decoded = source;/);
  assert.match(page, /still\.decode\(\)\.then\(\(\) => done\(true\), \(\) => done\(false\)\);/);
  assert.match(page, /if \(p >= 0\.86 && stillDecoded\(\) && p >= 0\.999\) root\.dataset\.end = "true";\s+else delete root\.dataset\.end;/);
  assert.match(sheet, /\[data-end\]:not\(\[data-reduced="true"\]\):not\(\[data-leaving\]\) \.tb-assembly__engine \{ transition: opacity 120ms linear; \}/);
});

test("the change into ウルトラ on the suit-up keeps its stars inside the visual column", () => {
  const page = read("src/components/teloboros-saga/teloboros-assembly-engine.ts");
  const stars = read("src/lib/teloboros-ultra-stars.ts");
  assert.match(page, /const visual = root\.querySelector<HTMLElement>\("\.tb-assembly__visual"\);/);
  assert.match(page, /within: visual \?\? figure,/);
  assert.match(stars, /const bounds = options\.within\?\.getBoundingClientRect\(\) \?\? null;/);
  assert.match(stars, /canvas\.style\.clipPath = clip;/);
  // Without the option the field is the viewport's, as before (the hero).
  assert.match(stars, /: \(hash\(i \* 1\.37 \+ 4\) \* 1\.2 - 0\.1\) \* vw0;/);
});

test("the entry's two cuts are eased on its own pace only: the fire decays, the lit art rises to the light", () => {
  assert.match(layer, /const eased = options\.pace === "entry";/);
  assert.match(layer, /const FIRE_TAIL_MS = 110;/);
  assert.match(layer, /const LIT_RAMP_MS = 100;/);
  // The fire's last whole moment, just before its burst, on the scene's own clock.
  assert.match(layer, /const fireHoldPhase = NANITE_FIRE_PHASES\.burstStart - 0\.002;/);
  assert.match(layer, /const fireHold = eased \? naniteFlameEnvelope\(fireHoldPhase\) : 0;/);
  assert.match(layer, /ease\(\(ms - fireOutMs\) \/ FIRE_RISE_MS\) \*\s+\(1 - ease\(\(ms - fireOutMs - FIRE_RISE_MS \/ 2\) \/ FIRE_TAIL_MS\)\)/);
  // The lit art over the unlit suit, only for マックス's own art, never past the light.
  assert.match(layer, /ms >= finalMs - LIT_RAMP_MS && ms < finalMs \+ 40/);
  assert.match(layer, /layers\.front\.drawImage\(engine\.silhouette, 0, 0, TELOBOROS_RX_SIZE\.width, TELOBOROS_RX_SIZE\.height\);/);
  // The page's pace has neither: its fire plays its own burst and its skin lights the art as it grows.
  assert.match(layer, /eased && \(shownForm === undefined \|\| shownForm === "standard"\)/);
});

test("the scroll's last wave does not re-form on the closed visor", () => {
  const [px, py] = TELOBOROS_RX_MARKS.visor;
  const fieldAt = (x, y, head) => ({
    w: 693, h: 1040, samples: Float32Array.of(x, y, 0.9, 1, 0, 0.5),
    bodySamples: head ? 0 : 1, headSamples: head ? 1 : 0,
  });
  const nearVisor = fieldAt(px + 19, py + 14, true);
  const temple = fieldAt(px - 65, py - 40, true);
  const elsewhere = fieldAt(px - 130, py + 158, false);
  const cells = new SkinCells(0, 16, null, 1, [693, 1040], undefined, [px, py]);
  const baseline = new SkinCells(0, 16, null, 1, [693, 1040]);
  const wave = (engine, field, timeline, q) => {
    const out = new Float32Array(SKIN_CELL_POSE);
    return Array.from({ length: engine.count }, (_, i) =>
      engine.poseAt(out, i, true, field, timeline, q, q, 1) ? Array.from(out) : null);
  };
  const times = [0.76, 0.8, 0.83, 0.86];
  assert.ok(times.some(q => wave(baseline, nearVisor, SKIN_SCROLL, q).some(Boolean)));
  assert.ok(times.some(q => wave(cells, temple, SKIN_SCROLL, q).some(Boolean)), "off-visor head details still get the last wave");
  for (const q of times) {
    assert.ok(wave(cells, nearVisor, SKIN_SCROLL, q).every(x => x === null), "closed-visor zone stays clear");
    assert.deepEqual(wave(cells, temple, SKIN_SCROLL, q), wave(baseline, temple, SKIN_SCROLL, q));
    assert.deepEqual(wave(cells, elsewhere, SKIN_SCROLL, q), wave(baseline, elsewhere, SKIN_SCROLL, q));
  }
  const entry = wave(cells, nearVisor, SKIN_ENTRY, 1800);
  assert.ok(entry.some(Boolean));
  assert.deepEqual(entry, wave(baseline, nearVisor, SKIN_ENTRY, 1800), "entry has its own unmodified clock");
  assert.deepEqual(wave(cells, elsewhere, SKIN_SCROLL, 0.8), wave(baseline, elsewhere, SKIN_SCROLL, 0.8));
});

// Deterministic ownership checks, not GPU performance tests. The browser driver
// separately checks live bindings, fallback pixels and reuse of the same canvas.
for (const fault of ["fragment compile", "third texture", "texture upload"]) {
  test(`a partial skin initialization releases everything after ${fault} failure`, () => {
    const live = new Map();
    const allocate = kind => {
      const handle = {};
      live.set(handle, kind);
      return handle;
    };
    const release = handle => { if (handle) assert.ok(live.delete(handle)); };
    let failureReached = false;
    let shaderCount = 0;
    let textureCount = 0;
    const noop = () => {};
    const gl = {
      getExtension: () => null,
      createProgram: () => allocate("program"), deleteProgram: release,
      createShader() { shaderCount++; return allocate("shader"); },
      shaderSource: noop, compileShader: noop, attachShader: noop, deleteShader: release,
      getShaderParameter() {
        if (fault !== "fragment compile" || shaderCount !== 2) return true;
        failureReached = true; return false;
      },
      getShaderInfoLog: () => "simulated shader compile failure",
      linkProgram: noop, getProgramParameter: () => true, useProgram: noop,
      createBuffer: () => allocate("buffer"), deleteBuffer: release,
      bindBuffer: noop, bufferData: noop, getAttribLocation: () => 0,
      enableVertexAttribArray: noop, vertexAttribPointer: noop, getUniformLocation: () => null,
      createTexture() {
        if (++textureCount !== 3 || fault !== "third texture") return allocate("texture");
        failureReached = true; return null;
      },
      deleteTexture: release, activeTexture: noop, bindTexture: noop, pixelStorei: noop, texParameteri: noop,
      texImage2D() {
        if (fault !== "texture upload" || textureCount !== 2) return;
        failureReached = true; throw Error("simulated upload failure");
      },
    };
    const canvas = { getContext: () => gl, removeEventListener: noop };
    assert.equal(SkinRenderer.create(canvas, { art: {}, field: {}, base: {} }, [16, 16]), null);
    assert.equal(failureReached, true);
    assert.deepEqual([...live.values()], [], "no owned WebGL handles survive the fallback");
  });
}
