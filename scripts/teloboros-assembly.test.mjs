import assert from "node:assert/strict";
import test from "node:test";
import { existsSync, readFileSync } from "node:fs";
import sharp from "sharp";
import { ASSEMBLY_BEATS } from "../src/lib/rexonance-resonance.js";
import { NANITE_SKIN_GROUP_BEAT } from "../src/lib/nanite-skin.ts";
import {
  ASSEMBLY_COMPLETE,
  ASSEMBLY_FORMS,
  ASSEMBLY_PHASES,
  assemblyPhase,
  assemblyScrollProgress,
  reduceAssembly,
} from "../src/components/teloboros-saga/teloboros-assembly-engine.ts";
import {
  TELOBOROS_FORM_CHAIN,
  TELOBOROS_PALETTE,
  TELOBOROS_SKIN_STYLE,
  teloborosAssemblyConfig,
  teloborosSkinGeneration,
} from "../src/lib/teloboros-rx-engine.ts";
import {
  TELOBOROS_RX_ASSETS,
  TELOBOROS_RX_DRIVER,
  TELOBOROS_RX_FORMS,
  TELOBOROS_RX_ORNAMENTS,
  TELOBOROS_RX_PIECES,
  TELOBOROS_RX_SIZE,
  TELOBOROS_RX_TILE,
} from "../src/lib/teloboros-rx-suit.ts";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const publicFile = (path) => new URL(`../public${path}`, import.meta.url);

// Owner (2026-12-03): 「レクソナンスサーガの装着をエスクエーサーにも適用して」.
test("the suit-up is Rexonance's engine with S-Quasar's suit, on an exact playhead", () => {
  const engine = read("src/lib/teloboros-rx-engine.ts");
  assert.match(engine, /mountRexonanceAssembly\(/);
  assert.match(engine, /directProgress: true/);
  assert.match(engine, /createNaniteSkinGeneration\(/);
  const config = teloborosAssemblyConfig();
  assert.equal(config.generation, teloborosSkinGeneration);
  assert.deepEqual(config.size, TELOBOROS_RX_SIZE);
  assert.equal(config.maskTile, TELOBOROS_RX_TILE);
  assert.equal(config.pieces.length, TELOBOROS_RX_PIECES.length);
  // The driver is worn from the first frame, and only the driver.
  assert.deepEqual(config.pieces.filter((piece) => piece.preset).map((piece) => piece.id), [...TELOBOROS_RX_DRIVER]);
  assert.deepEqual([...config.forms.chain], [...TELOBOROS_FORM_CHAIN]);
  assert.equal(config.forms.ultra, TELOBOROS_RX_FORMS.ultra);
  assert.deepEqual([...config.ornaments], [...TELOBOROS_RX_ORNAMENTS]);
  // Every plate's group has a beat in the skin's plan (no stray group).
  for (const piece of TELOBOROS_RX_PIECES) assert.ok(piece.group in NANITE_SKIN_GROUP_BEAT, piece.id);
  // The page's section and the entry never import the 12-02 engine.
  for (const gone of ["teloboros-liquid", "teloboros-nanites", "teloboros-nanite-transport", "teloboros-armor-seams", "teloboros-winding", "teloboros-circuit", "teloboros-entry-formation"]) {
    assert.ok(!existsSync(new URL(`../src/components/teloboros-saga/${gone}.ts`, import.meta.url)), gone);
    for (const source of ["src/components/teloboros-saga/teloboros-assembly-engine.ts", "src/components/teloboros-saga/teloboros-entry-sequence.tsx", "src/components/teloboros-saga/teloboros-assembly.tsx"])
      assert.ok(!read(source).includes(gone), `${source} imports ${gone}`);
  }
  assert.ok(!existsSync(publicFile("/teloboros-saga/astra18-cells.webp")));
});

test("the suit's pictures are the owner's art, in one frame, and the plates tile it", async () => {
  for (const src of [...TELOBOROS_RX_ASSETS, TELOBOROS_RX_FORMS.ultra]) {
    assert.ok(existsSync(publicFile(src)), src);
  }
  for (const src of [TELOBOROS_RX_ASSETS[0], TELOBOROS_RX_ASSETS[1], TELOBOROS_RX_FORMS.ultra, TELOBOROS_RX_ASSETS[3]]) {
    const meta = await sharp(readFileSync(publicFile(src))).metadata();
    assert.deepEqual([meta.width, meta.height], [TELOBOROS_RX_SIZE.width, TELOBOROS_RX_SIZE.height], src);
  }
  // The delivered figure is the owner's armor.webp, resampled, not repainted.
  const [owner, figure] = await Promise.all([
    sharp(readFileSync(publicFile(ASSEMBLY_FORMS.max.src))).resize(64, 96, { fit: "fill" }).ensureAlpha().raw().toBuffer(),
    sharp(readFileSync(publicFile(TELOBOROS_RX_ASSETS[0]))).resize(64, 96, { fit: "fill" }).ensureAlpha().raw().toBuffer(),
  ]);
  let diff = 0;
  for (let i = 0; i < owner.length; i += 1) diff += Math.abs(owner[i] - figure[i]);
  assert.ok(diff / owner.length < 4, `mean difference ${diff / owner.length}`);
  for (const piece of TELOBOROS_RX_PIECES) {
    assert.ok(piece.x >= 0 && piece.y >= 0 && piece.x + piece.w <= TELOBOROS_RX_SIZE.width && piece.y + piece.h <= TELOBOROS_RX_SIZE.height, piece.id);
    const bits = Buffer.from(piece.tiles, "base64");
    assert.ok(bits.some(Boolean), `${piece.id} carries art`);
  }
  // The head is its own plate and lands last (the helmet beat).
  assert.ok(TELOBOROS_RX_PIECES.some((piece) => piece.group === "helm"));
});

test("S-Quasar's palette: water-blue, violet, gold — nothing saturated red lights or flashes", () => {
  const red = ([r, g, b]) => r > 200 && g < 110 && b < 110;
  for (const tone of TELOBOROS_PALETTE.tones) assert.ok(!red(tone), String(tone));
  for (const css of [...TELOBOROS_PALETTE.rings, ...TELOBOROS_PALETTE.reactorMotes, ...TELOBOROS_PALETTE.lightArms, TELOBOROS_SKIN_STYLE.line]) {
    const [r, g, b] = css.match(/\d+/g).map(Number);
    assert.ok(!red([r, g, b]), css);
  }
  assert.ok(!red(TELOBOROS_SKIN_STYLE.glint));
});

test("the phases follow the engine's beats and end on its completion", () => {
  assert.equal(ASSEMBLY_COMPLETE, ASSEMBLY_BEATS.complete);
  assert.equal(assemblyPhase(ASSEMBLY_BEATS.deus[0] - 0.001), 0);
  assert.equal(assemblyPhase(ASSEMBLY_BEATS.deus[0]), 1);
  assert.equal(assemblyPhase(ASSEMBLY_BEATS.complete - 0.001), 3);
  assert.equal(assemblyPhase(ASSEMBLY_BEATS.complete), 4);
  for (let p = 0; p <= 1; p += 0.01) assert.ok(assemblyPhase(p) >= assemblyPhase(Math.max(0, p - 0.01)));
});

test("the section keeps the art-exact end, the close-up and the still tiers", () => {
  const component = read("src/components/teloboros-saga/teloboros-assembly.tsx");
  const controller = read("src/components/teloboros-saga/teloboros-assembly-engine.ts");
  const sheet = read("src/styles-teloboros-assembly.css");
  // The owner's own picture stands in the same rect as the engine's figure
  // and is what shows at rest at 100 %.
  assert.match(component, /className="tb-assembly__still" src=\{ASSEMBLY_FORMS/);
  assert.match(component, /className="rzn-under"/);
  assert.match(component, /className="rzn-driver-standin"/);
  assert.match(component, /className="rzn-canvas"/);
  assert.match(controller, /if \(p >= 0\.999\) root\.dataset\.end = "true"/);
  assert.match(sheet, /:not\(\[data-end\]\) \.tb-assembly__still \{ opacity: 0; \}/);
  assert.match(sheet, /\.tb-assembly__engine \{[^}]*width: min\(100cqw, 100cqh \* 2 \/ 3\); height: min\(100cqh, 100cqw \* 1\.5\)/);
  assert.equal(ASSEMBLY_FORMS.max.src, "/teloboros-saga/armor.webp");
  assert.equal(ASSEMBLY_FORMS.ultra.src, "/teloboros-saga/ultra-armor.webp");
  // The close-up moves the stage, by progress, and returns to identity.
  assert.match(controller, /stage\.style\.transform = `translate\(\$\{x\}px, \$\{y\}px\) scale\(\$\{CLOSE_UP\}\)`/);
  assert.match(controller, /stage\.style\.transform = "";/);
  // The still tiers never fetch the engine: reduced motion, forced colours, economy.
  assert.match(controller, /prefers-reduced-motion: reduce[\s\S]*forced-colors: active[\s\S]*worldEffects === "economy"/);
  assert.match(controller, /if \(!state\.reduced\) mountRenderer\(\);/);
});

test("scroll, manual seek and playback have a single explicit owner", () => {
  let state = { mode: "scroll", progress: 0, reduced: false };
  state = reduceAssembly(state, { type: "scroll", progress: 0.4 });
  assert.equal(state.progress, 0.4);
  state = reduceAssembly(state, { type: "seek", progress: 0.7 });
  assert.equal(state.mode, "manual");
  assert.equal(reduceAssembly(state, { type: "scroll", progress: 0.2 }), state);
  state = reduceAssembly(state, { type: "play" });
  assert.equal(reduceAssembly(state, { type: "scroll", progress: 0.9 }), state);
  state = reduceAssembly(state, { type: "link", progress: 0.2 });
  assert.equal(state.mode, "scroll");
  assert.equal(state.progress, 0.2);
  state = reduceAssembly(state, { type: "seek", progress: 1 });
  state = reduceAssembly(state, { type: "play" });
  assert.equal(state.progress, 0);
  state = reduceAssembly({ ...state, progress: 0.999 }, { type: "tick", elapsed: 64 });
  assert.equal(state.progress, 1);
  assert.equal(state.mode, "manual");
});

test("invalid geometry and stalled playback cannot produce NaN or skip the sequence", () => {
  assert.equal(assemblyScrollProgress(200, 2400, 800), 0);
  assert.equal(assemblyScrollProgress(-800, 2400, 800), 0.5);
  assert.equal(assemblyScrollProgress(-3000, 2400, 800), 1);
  assert.equal(assemblyScrollProgress(0, 700, 800), 1);
  assert.equal(assemblyScrollProgress(92, 2400, 800, 92), 0);
  assert.equal(assemblyScrollProgress(-1600, 2400, 800, 92), 1);
  const state = { mode: "play", progress: 0.3, reduced: false };
  assert.ok(reduceAssembly(state, { type: "tick", elapsed: 600000 }).progress < 0.31);
  assert.equal(reduceAssembly(state, { type: "tick", elapsed: NaN }).progress, 0.3);
  assert.equal(reduceAssembly(state, { type: "tick", elapsed: -50 }).progress, 0.3);
  for (const [i, phase] of ASSEMBLY_PHASES.entries()) assert.equal(assemblyPhase(phase.at), i);
});

test("each phase's line is a clause of the owner's record, byte-exact, with no helper note", () => {
  const owner = readFileSync(new URL("../design/teloboros-saga/owner-text-20261203.txt", import.meta.url), "utf8");
  for (const phase of ASSEMBLY_PHASES) assert.ok(owner.includes(phase.detail), phase.detail);
  const component = readFileSync(new URL("../src/components/teloboros-saga/teloboros-assembly.tsx", import.meta.url), "utf8");
  const sheet = readFileSync(new URL("../src/styles-teloboros-assembly.css", import.meta.url), "utf8");
  for (const source of [component, sheet]) assert.ok(!source.includes("瞬間形成をゆっくり再現します。"));
});

test("reduced motion starts complete and still permits every manually chosen phase", () => {
  let state = reduceAssembly({ mode: "play", progress: 0.3, reduced: false }, { type: "reduced", value: true });
  assert.equal(state.progress, 1);
  assert.equal(state.mode, "manual");
  assert.equal(reduceAssembly(state, { type: "play" }), state);
  assert.equal(reduceAssembly(state, { type: "link", progress: 0.2 }), state);
  for (const phase of ASSEMBLY_PHASES) {
    state = reduceAssembly(state, { type: "seek", progress: phase.at });
    assert.equal(state.progress, phase.at);
    assert.equal(state.mode, "manual");
  }
});

