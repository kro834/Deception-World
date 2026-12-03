// S-QUASAR FIRE — S-Quasar's own copy (owner, 2026-12-03: 「レクソナンスの
// アニメーションに使われているコードや機能をコピーしてエスクエーサーに流用
// する」). COPIED FROM src/lib/rexonance-flame.js AT COMMIT 3a1419f6 (826 lines). A copy, not a share:
// Rexonance's file is untouched and a later fix there is ported here by hand.
// S-Quasar's: the fire's kernels are src/lib/teloboros-fire (its own kindling tones: deep blue, never green); the glows' green and pink are deep blue and violet; the retention's route (S-Quasar's own page). The body field, the noise, the pose and the ignition's phases are the shared ones.
//
// The fire of the transformation (owner, 2026-10-21): a translucent,
// emissive medium conforming to the undersuit. It kindles at the soles,
// climbs the figure as an irregular engulf front until the whole undersuit
// is covered, turns from sooty forest green to complete combustion as it
// nears its end, detonates (爆散): the burning shell tears open along
// continuous incandescent seams, and the fragments fly out of them and cool
// into the nanites; it is gone before the suit-up proceeds. Fire on a body is
// mostly what rises off it: tongues lick up off the shoulders, head, arms
// and feet, their tips detaching and vanishing as they rise; the sheet is
// brightest where it is seen edge-on along the silhouette, and flows as a
// translucent haze over the skin. Nothing is a sprite: the WebGL kernel
// (src/lib/rexonance-fire) advects two layers of turbulence upward through
// a distance field of the body, accelerating with height through a static
// remapping (never a position-dependent speed times the clock, which
// sheared the scroll scene's long-running clock into speckle), with every
// drift wrapped into the noise's period on the CPU; a CPU kernel of the
// same maths is the fallback and the unit tests' oracle. Every frame is a
// closed-form function of (phase, clock), so scrubbing is exact.
import { usesTouchBudget } from "./rendering-profile.js";
import {
  NANITE_FIRE_FRAGMENTS,
  NANITE_FIRE_PHASES,
  paintBodySilhouette,
} from "./rexonance-ignition.js";
import {
  FIELD_BODY,
  FIELD_H,
  FIELD_W,
  FIRE_RECT,
  buildFireField,
} from "./rexonance-fire/fire-field.js";
import { buildNoiseTable } from "./rexonance-fire/fire-noise.js";
import {
  FRAGMENT_STRIDE,
  POSE_BURST,
  POSE_COVER,
  POSE_MIX,
  POSE_SLOTS,
  POSE_TONE,
  POSE_VIEW_X0,
  POSE_VIEW_X1,
  POSE_VIEW_Y0,
  POSE_VIEW_Y1,
  poseFire,
  poseFragments,
  poseView,
} from "./rexonance-fire/fire-pose.js";
import {
  createFireRenderer,
  drawFireLayer,
  drawFireSparks,
  fireRendererReady,
  releaseFireRenderer,
  sparkEmerge,
  sparkStretch,
  uploadFireField,
  uploadFireNoise,
} from "./teloboros-fire/fire-renderer.js";
import { FIRE_TUNING } from "./teloboros-fire/fire-tuning.js";
import {
  RASTER_H,
  RASTER_TOUCH_H,
  RASTER_TOUCH_W,
  RASTER_W,
  rasterFire,
} from "./teloboros-fire/fire-raster.js";

/** The Blender atlas of the previous fire stays published (its manifest
 * and deployment hashes are pinned elsewhere); this fire no longer samples
 * it, so no 4 MiB sheet is fetched or decoded for the suit-up. */
export const NANITE_FLAME_ATLAS = Object.freeze({
  src: "/rexonance-flame-natural-20261019/flame.webp",
  width: 1024,
  height: 1024,
  columns: 8,
  rows: 4,
  frames: 32,
  tileWidth: 128,
  tileHeight: 256,
  fps: 16,
});

/** Backing resolution of the GPU fire (two layers stacked), per tier. */
export const NANITE_FIRE_BACKING = Object.freeze({
  width: 512,
  height: 800,
  touchWidth: 320,
  touchHeight: 500,
});
const RETRY_AFTER = 30000;
const RETENTION_MS = 1000;
// (S-Quasar: its own page retains the GPU objects, as Rexonance's does on
// Rexonance's. The surge layer draws the fire once per playhead, so a frame
// drawn while a rebuilt renderer is not yet ready would stay on screen; with
// the objects kept, the same playhead is the same pixels. Elsewhere — the
// entry's departure page — they are freed a second after the last frame.)
const ROUTES = /^\/rexonance-saga-s-quasar\/?$/;

let environment = globalThis;
let coarse = false;
let noise = null;
let field = null;
let fieldSource = null;
let sprites = null;
let spritesAttempted = false;
// GPU path: one offscreen canvas holding the back layer above the front.
let glCanvas = null;
let gl = null;
let renderer = null;
let glLost = false;
let glFailedAt = -Infinity;
let glWidth = 0;
let glHeight = 0;
// CPU fallback: two small straight-alpha images, one per layer.
let rasterBack = null;
let rasterFront = null;
let rasterBackContext = null;
let rasterFrontContext = null;
let rasterBackPixels = null;
let rasterFrontPixels = null;
let rasterW = 0;
let rasterH = 0;
let rasterFailedAt = -Infinity;
// The frame cache: both layers of one (phase, clock, strength, tier, tone).
const POSE = new Float64Array(POSE_SLOTS);
const FRAGMENTS = new Float32Array(NANITE_FIRE_FRAGMENTS * FRAGMENT_STRIDE);
let frameMode = 0;
let framePhase = NaN;
let frameClock = NaN;
let frameStrength = NaN;
let frameDetail = -1;
let frameTone = NaN;
// The visible part of the fire rect on the destination canvas (rect uv).
const VIEW = new Float64Array([0, 0, 1, 1]);
const frameView = new Float64Array([NaN, NaN, NaN, NaN]);
let lastDrawAt = -Infinity;
let retentionTimer = 0;
let listening = false;

export const naniteFlameReady = () => noise !== null;

const clamp = (n) => Math.min(1, Math.max(0, n));
const now = () => (environment.performance?.now ? environment.performance.now() : Date.now());

/** Local, non-blocking warm-up: builds the shared noise table and the small
 * glow sprites. No network request: the fire is procedural. The renderer's
 * GPU objects are created lazily on the first frame and released when the
 * page hides or leaves the World/Rexonance routes. */
export function warmNaniteFlame(env = globalThis) {
  const document = env.document;
  const connection = env.navigator?.connection;
  if (
    !document?.createElement ||
    document.hidden ||
    document.documentElement?.dataset?.worldEffects === "economy" ||
    /^(slow-)?2g$/.test(connection?.effectiveType || "") ||
    env.matchMedia?.("(prefers-reduced-motion: reduce)").matches ||
    env.matchMedia?.("(forced-colors: active)").matches
  )
    return Promise.resolve(false);
  environment = env;
  // Re-evaluate the input tier on a return visit too.
  // (Owner, 2026-11-23: the small touch raster is the lightweight renderer's.)
  const touch = usesTouchBudget(
    env.matchMedia?.("(pointer: coarse), (any-pointer: coarse)").matches,
    env,
  );
  if (touch !== coarse) {
    coarse = touch;
    releaseBodyFlame();
  }
  if (!listening && typeof env.addEventListener === "function") {
    listening = true;
    env.addEventListener("pagehide", releaseBodyFlame);
  }
  // The tables are built off the mounting task (idle, else a timeout); a
  // frame that arrives first builds them itself.
  if (noise && field) return Promise.resolve(true);
  return new Promise((resolve) => {
    const build = () => {
      try {
        prepare();
      } catch {
        /* A failed sprite canvas still leaves the procedural fire. */
      }
      resolve(noise !== null);
    };
    if (typeof env.requestIdleCallback === "function")
      env.requestIdleCallback(build, { timeout: 500 });
    else if (typeof env.setTimeout === "function") env.setTimeout(build, 0);
    else build();
  });
}

// Guarded, one-time resources (never per frame): the noise table, the glow
// sprite sheet and, if no undersuit was prepared, the authored silhouette.
function prepare() {
  if (!noise) noise = buildNoiseTable();
  if (!sprites && !spritesAttempted) {
    spritesAttempted = true;
    sprites = makeSprites();
  }
  if (!field) {
    const alpha = new Uint8Array(FIELD_W * FIELD_H);
    paintBodySilhouette(
      alpha,
      FIELD_W,
      FIELD_H,
      FIELD_BODY.x,
      FIELD_BODY.y,
      FIELD_BODY.width,
      FIELD_BODY.height,
    );
    const bytes = new Uint8Array(FIELD_W * FIELD_H * 4);
    if (buildFireField(alpha, FIELD_W, FIELD_H, bytes)) {
      field = bytes;
      fieldSource = null;
    }
  }
  return noise !== null && field !== null;
}

// Six radial glows on one small sheet: the reactor's green and blue
// light, the white-cyan and pink of an airborne spark, and (the gold end
// tone, FIRE_TONES) the reactor's gold light and a spark's amber halo.
const SPRITE = 64;
const SPRITE_BLUE = 1;
const SPRITE_WHITE = 2;
const SPRITE_PINK = 3;
const SPRITE_GOLD = 4;
const SPRITE_AMBER = 5;
const SPRITES = 6;
function makeSprites() {
  const document = environment.document;
  if (!document?.createElement) return null;
  const canvas = document.createElement("canvas");
  canvas.width = SPRITE * SPRITES;
  canvas.height = SPRITE;
  const c = canvas.getContext("2d");
  if (!c?.createRadialGradient) return null;
  const glows = [
    // (S-Quasar: the core's kindling light is deep blue; it was green.)
    ["rgb(170 200 255 / 0.7)", "rgb(72 104 236 / 0.34)", "rgb(44 36 150 / 0.12)", "rgb(22 18 96 / 0)"],
    [
      "rgb(150 212 255 / 0.56)",
      "rgb(66 134 255 / 0.32)",
      "rgb(104 84 226 / 0.14)",
      "rgb(140 80 204 / 0)",
    ],
    [
      "rgb(246 252 255 / 1)",
      "rgb(190 240 255 / 0.7)",
      "rgb(120 200 255 / 0.2)",
      "rgb(90 160 255 / 0)",
    ],
    [
      // (S-Quasar: a spark's halo is violet; it was pink.)
      "rgb(236 224 255 / 0.9)",
      "rgb(178 120 255 / 0.5)",
      "rgb(130 90 220 / 0.14)",
      "rgb(100 70 190 / 0)",
    ],
    [
      "rgb(255 236 170 / 0.6)",
      "rgb(255 190 72 / 0.34)",
      "rgb(176 100 14 / 0.14)",
      "rgb(120 60 10 / 0)",
    ],
    [
      "rgb(255 232 170 / 0.9)",
      "rgb(255 176 64 / 0.5)",
      "rgb(200 110 24 / 0.14)",
      "rgb(150 70 20 / 0)",
    ],
  ];
  for (let i = 0; i < SPRITES; i += 1) {
    const cx = i * SPRITE + SPRITE / 2;
    const gradient = c.createRadialGradient(cx, SPRITE / 2, 0, cx, SPRITE / 2, SPRITE / 2);
    gradient.addColorStop(0, glows[i][0]);
    gradient.addColorStop(0.24, glows[i][1]);
    gradient.addColorStop(0.58, glows[i][2]);
    gradient.addColorStop(1, glows[i][3]);
    c.fillStyle = gradient;
    c.fillRect(i * SPRITE, 0, SPRITE, SPRITE);
  }
  return canvas;
}

/** Builds the body field from the undersuit's alpha silhouette (any image
 * the scenes pass, at the shared 571×1040 registration). Retained until a
 * different source arrives; the GPU copy follows the renderer's lifetime. */
export function prepareBodyFlame(source, size, env = environment) {
  if (!source || !size?.width || !size?.height || !env.document?.createElement) return false;
  if (fieldSource === source && field) return true;
  try {
    const canvas = env.document.createElement("canvas");
    canvas.width = FIELD_W;
    canvas.height = FIELD_H;
    const c = canvas.getContext("2d", { willReadFrequently: true });
    if (!c?.drawImage || !c.getImageData) return false;
    c.clearRect(0, 0, FIELD_W, FIELD_H);
    c.drawImage(source, FIELD_BODY.x, FIELD_BODY.y, FIELD_BODY.width, FIELD_BODY.height);
    const data = c.getImageData(0, 0, FIELD_W, FIELD_H).data;
    const alpha = new Uint8Array(FIELD_W * FIELD_H);
    for (let i = 0; i < alpha.length; i += 1) alpha[i] = data[i * 4 + 3];
    const bytes = new Uint8Array(FIELD_W * FIELD_H * 4);
    if (!buildFireField(alpha, FIELD_W, FIELD_H, bytes)) return false;
    field = bytes;
    fieldSource = source;
    frameMode = 0;
    if (renderer && !glLost) uploadFireField(renderer, field);
    return true;
  } catch {
    // A blocked/low-memory canvas keeps the authored silhouette's fire.
    return false;
  }
}

function onContextLost(event) {
  if (event?.preventDefault) event.preventDefault();
  glLost = true;
  frameMode = 0;
}
function onContextRestored() {
  // Rebuild lazily on the next frame; the CPU field and noise are retained.
  glLost = false;
  releaseRenderer();
}
function releaseRenderer() {
  if (renderer) releaseFireRenderer(renderer);
  renderer = null;
  frameMode = 0;
}

// Guarded, one-time GPU setup: a failure or a lost context leaves the CPU
// kernel drawing, and is retried only after the documented cooldown.
function prepareRenderer() {
  if (renderer) return fireRendererReady(renderer) && !glLost;
  if (glLost) return false;
  if (now() - glFailedAt < RETRY_AFTER) return false;
  const document = environment.document;
  if (!document?.createElement) return false;
  try {
    const width = coarse ? NANITE_FIRE_BACKING.touchWidth : NANITE_FIRE_BACKING.width;
    const height = coarse ? NANITE_FIRE_BACKING.touchHeight : NANITE_FIRE_BACKING.height;
    if (!glCanvas || glWidth !== width || glHeight !== height) {
      if (glCanvas) {
        glCanvas.removeEventListener?.("webglcontextlost", onContextLost);
        glCanvas.removeEventListener?.("webglcontextrestored", onContextRestored);
      }
      glCanvas = document.createElement("canvas");
      glCanvas.width = width;
      glCanvas.height = height * 2;
      if (glCanvas.dataset) glCanvas.dataset.rexonanceFire = "body";
      glWidth = width;
      glHeight = height;
      gl = null;
    }
    if (!gl) {
      const attributes = {
        alpha: true,
        premultipliedAlpha: true,
        antialias: false,
        depth: false,
        stencil: false,
        preserveDrawingBuffer: true,
        powerPreference: "low-power",
      };
      gl = glCanvas.getContext("webgl2", attributes) || glCanvas.getContext("webgl", attributes);
      if (gl && typeof gl.createShader === "function") {
        glCanvas.addEventListener?.("webglcontextlost", onContextLost, false);
        glCanvas.addEventListener?.("webglcontextrestored", onContextRestored, false);
      } else gl = null;
    }
    renderer = gl ? createFireRenderer(gl) : null;
    if (!renderer) {
      glFailedAt = now();
      return false;
    }
    uploadFireNoise(renderer, noise);
    uploadFireField(renderer, field);
    return true;
  } catch {
    glFailedAt = now();
    renderer = null;
    return false;
  }
}

// Guarded, one-time CPU fallback surfaces.
function prepareRaster() {
  if (rasterBackContext) return true;
  if (now() - rasterFailedAt < RETRY_AFTER) return false;
  const document = environment.document;
  if (!document?.createElement) return false;
  try {
    rasterW = coarse ? RASTER_TOUCH_W : RASTER_W;
    rasterH = coarse ? RASTER_TOUCH_H : RASTER_H;
    const back = document.createElement("canvas");
    const front = document.createElement("canvas");
    back.width = front.width = rasterW;
    back.height = front.height = rasterH;
    if (back.dataset) back.dataset.rexonanceFire = "back";
    if (front.dataset) front.dataset.rexonanceFire = "front";
    const b = back.getContext("2d");
    const f = front.getContext("2d");
    if (!b?.createImageData || !f?.putImageData) {
      rasterFailedAt = now();
      return false;
    }
    rasterBackPixels = b.createImageData(rasterW, rasterH);
    rasterFrontPixels = f.createImageData(rasterW, rasterH);
    rasterBack = back;
    rasterFront = front;
    rasterBackContext = b;
    rasterFrontContext = f;
    return true;
  } catch {
    rasterFailedAt = now();
    return false;
  }
}

/** Frees the GPU objects and fallback surfaces (the CPU field and noise
 * stay, so a return visit rebuilds in one frame). Called on pagehide, when
 * the page hides or leaves the World/Rexonance routes, and by callers that
 * composite the fire themselves. */
export function releaseBodyFlame() {
  releaseRenderer();
  if (glCanvas) {
    glCanvas.removeEventListener?.("webglcontextlost", onContextLost);
    glCanvas.removeEventListener?.("webglcontextrestored", onContextRestored);
    const lose = gl?.getExtension?.("WEBGL_lose_context");
    if (lose && !glLost) lose.loseContext();
    glCanvas.width = glCanvas.height = 0;
  }
  glCanvas = null;
  gl = null;
  glLost = false;
  glWidth = glHeight = 0;
  if (rasterBack) rasterBack.width = rasterBack.height = 0;
  if (rasterFront) rasterFront.width = rasterFront.height = 0;
  rasterBack = rasterFront = rasterBackContext = rasterFrontContext = null;
  rasterBackPixels = rasterFrontPixels = null;
  frameMode = 0;
  if (retentionTimer) environment.clearTimeout?.(retentionTimer);
  retentionTimer = 0;
}

function checkRetention() {
  retentionTimer = 0;
  if (!renderer && !rasterBackContext) return;
  const document = environment.document;
  const away =
    !document ||
    document.hidden ||
    (environment.location?.pathname !== undefined && !ROUTES.test(environment.location.pathname));
  if (away && now() - lastDrawAt >= RETENTION_MS) releaseBodyFlame();
  else if (environment.setTimeout)
    retentionTimer = environment.setTimeout(checkRetention, RETENTION_MS);
}
function touchRetention() {
  lastDrawAt = now();
  if (!retentionTimer && environment.setTimeout)
    retentionTimer = environment.setTimeout(checkRetention, RETENTION_MS);
}

const valid = (strength, clock, scale) =>
  Number.isFinite(strength) &&
  strength > 0 &&
  Number.isFinite(clock) &&
  Number.isFinite(scale) &&
  scale > 0;

// Renders both layers of one frame into the retained surfaces, once per
// distinct (phase, clock, strength, tier, tone); the front draw reuses them.
function renderFrame(phase, strength, clock, tone) {
  const detail = coarse ? 0 : 1;
  if (
    frameMode &&
    framePhase === phase &&
    frameClock === clock &&
    frameStrength === strength &&
    frameDetail === detail &&
    frameTone === tone &&
    frameView[0] === VIEW[0] &&
    frameView[1] === VIEW[1] &&
    frameView[2] === VIEW[2] &&
    frameView[3] === VIEW[3]
  )
    return frameMode;
  poseFire(phase, strength, clock, detail, POSE, tone);
  poseView(POSE, VIEW[0], VIEW[1], VIEW[2], VIEW[3]);
  poseFragments(phase, FIRE_RECT, FRAGMENTS);
  frameMode = 0;
  if (prepareRenderer()) {
    gl.disable(gl.SCISSOR_TEST);
    gl.viewport(0, 0, glWidth, glHeight * 2);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    drawFireLayer(renderer, POSE, 0, 0, glHeight, glWidth, glHeight);
    drawFireLayer(renderer, POSE, 1, 0, 0, glWidth, glHeight);
    drawFireSparks(renderer, POSE, FRAGMENTS, NANITE_FIRE_FRAGMENTS, 0, 0, glWidth, glHeight);
    frameMode = 1;
  } else if (prepareRaster()) {
    rasterFire(POSE, field, noise, rasterW, rasterH, rasterBackPixels.data, rasterFrontPixels.data);
    rasterBackContext.putImageData(rasterBackPixels, 0, 0);
    rasterFrontContext.putImageData(rasterFrontPixels, 0, 0);
    frameMode = 2;
  }
  if (frameMode) {
    framePhase = phase;
    frameClock = clock;
    frameStrength = strength;
    frameDetail = detail;
    frameTone = tone;
    frameView.set(VIEW);
    touchRetention();
  }
  return frameMode;
}

// The CPU fallback's burst fragments: straight-alpha sparks in the heat
// ramp's tones, stretched by their speed. Colours are prebuilt bands: the
// clean tone's (RAMP_HEAT), and the gold tone's (RAMP_HEAT_GOLD) from a
// tone of a half (a CSS colour cannot mix without building a string).
const HEAT_CSS = [
  "rgb(128 92 219)",
  "rgb(178 120 255)",
  "rgb(214 196 255)",
  "rgb(150 236 255)",
  "rgb(190 245 255)",
  "rgb(240 250 255)",
];
const HEAT_GOLD_CSS = [
  "rgb(196 92 28)",
  "rgb(255 150 40)",
  "rgb(255 190 70)",
  "rgb(255 215 110)",
  "rgb(255 236 170)",
  "rgb(255 250 230)",
];
function paintRasterSparks(context, W, H, strength) {
  const step = coarse ? 2 : 1;
  const grow = sparkStretch(POSE[POSE_BURST]);
  const emerge = sparkEmerge(POSE[POSE_BURST]) * strength;
  if (emerge <= 0) return;
  const bands = POSE[POSE_TONE] >= 0.5 ? HEAT_GOLD_CSS : HEAT_CSS;
  for (let i = 0; i < NANITE_FIRE_FRAGMENTS; i += step) {
    const k = i * FRAGMENT_STRIDE;
    const heat = FRAGMENTS[k + 2];
    if (heat <= 0) continue;
    const x = (FIRE_RECT.x + FRAGMENTS[k] * FIRE_RECT.width) * W;
    const y = (FIRE_RECT.y + FRAGMENTS[k + 1] * FIRE_RECT.height) * H;
    const size = FRAGMENTS[k + 3] * W;
    const speed = Math.sqrt(
      FRAGMENTS[k + 4] * FRAGMENTS[k + 4] + FRAGMENTS[k + 5] * FRAGMENTS[k + 5],
    );
    const stretch = 1 + Math.min(FIRE_TUNING.rasterSparkStretch, speed * grow);
    const across = size * FIRE_TUNING.rasterSparkWidth;
    context.fillStyle = bands[Math.min(5, Math.floor(heat * 6))];
    context.globalAlpha = Math.pow(heat, 0.6) * emerge;
    context.fillRect(x - across / 2, y - (size * stretch) / 2, across, size * stretch);
  }
}

// Which part of the fire rect the context's canvas shows, in rect uv, from
// the caller's transform (figure units to canvas pixels) and the scale
// drawBodyFlame applies on top. The scenes' canvases bleed less than the
// rect past the figure (the entry's a quarter width at the sides), so the
// flash and the ring must fade at the canvas's edge, not the rect's. An
// unknown or rotated transform keeps the whole rect.
// (getTransform hands back one small matrix per draw: the only reading of
// the caller's transform a 2D context offers.)
function measureView(context, W, H, scale) {
  VIEW[0] = VIEW[1] = 0;
  VIEW[2] = VIEW[3] = 1;
  const canvas = context.canvas;
  const m = typeof context.getTransform === "function" ? context.getTransform() : null;
  if (!m || !canvas || !(canvas.width > 0) || !(canvas.height > 0) || m.b || m.c) return;
  // Canvas pixels → figure units → rect uv, per axis.
  const kx = 1 / (m.a * scale * W * FIRE_RECT.width);
  const ky = 1 / (m.d * scale * H * FIRE_RECT.height);
  if (!(kx > 0) || !(ky > 0) || !Number.isFinite(kx) || !Number.isFinite(ky)) return;
  const ox = FIRE_RECT.x / FIRE_RECT.width;
  const oy = FIRE_RECT.y / FIRE_RECT.height;
  poseView(
    VIEW_SCRATCH,
    -m.e * kx - ox,
    -m.f * ky - oy,
    (canvas.width - m.e) * kx - ox,
    (canvas.height - m.f) * ky - oy,
  );
  VIEW[0] = VIEW_SCRATCH[POSE_VIEW_X0];
  VIEW[1] = VIEW_SCRATCH[POSE_VIEW_Y0];
  VIEW[2] = VIEW_SCRATCH[POSE_VIEW_X1];
  VIEW[3] = VIEW_SCRATCH[POSE_VIEW_Y1];
}
const VIEW_SCRATCH = new Float64Array(POSE_SLOTS);

/** Back/front sample the same frame of the body fire. Phase is the shared
 * ignition clock, not wall-clock history; an omitted phase lets strength
 * stand for how far along a full torch is (legacy callers). `tone` is the
 * fire's end tone (fire-tuning.js FIRE_TONES): 0, the default, the clean
 * cyan-blue combustion Rexonance ends in; 1 the gold Far From ends in. */
export function drawBodyFlame(
  context,
  size,
  strength,
  clock,
  scale = 1,
  layer = "all",
  phase = 0,
  tone = 0,
) {
  if (Number.isFinite(phase) && phase >= NANITE_FIRE_PHASES.flameEnd) return;
  if (
    !valid(strength, clock, scale) ||
    !size ||
    !Number.isFinite(size.width) ||
    size.width <= 0 ||
    !Number.isFinite(size.height) ||
    size.height <= 0 ||
    !prepare()
  )
    return;
  if (layer === "all") {
    drawBodyFlame(context, size, strength, clock, scale, "back", phase, tone);
    drawBodyFlame(context, size, strength, clock, scale, "front", phase, tone);
    return;
  }
  const W = size.width;
  const H = size.height;
  const power = clamp(strength);
  const progress =
    Number.isFinite(phase) && phase > 0 ? phase : NANITE_FIRE_PHASES.burstStart * power;
  const end = Number.isFinite(tone) ? clamp(tone) : 0;
  measureView(context, W, H, scale);
  const mode = renderFrame(progress, power, clock, end);
  if (!mode) return;
  const back = layer === "back";
  context.save();
  try {
    if (scale !== 1) context.scale(scale, scale);
    context.globalCompositeOperation = "source-over";
    context.globalAlpha = 1;
    const dx = FIRE_RECT.x * W;
    const dy = FIRE_RECT.y * H;
    const dw = FIRE_RECT.width * W;
    const dh = FIRE_RECT.height * H;
    if (mode === 1)
      context.drawImage(glCanvas, 0, back ? 0 : glHeight, glWidth, glHeight, dx, dy, dw, dh);
    else {
      context.drawImage(back ? rasterBack : rasterFront, dx, dy, dw, dh);
      if (!back) {
        context.globalCompositeOperation = "lighter";
        paintRasterSparks(context, W, H, power);
      }
    }
  } finally {
    context.restore();
  }
}

/** The reactor's light: the core takes the fire's colour as the engulf
 * reaches the chest, and flares white at the detonation. Two glow draws
 * (three between tones: the combustion's light is blue at tone 0, gold at
 * tone 1, both between; a draw of alpha 0 is skipped). */
export function drawNaniteFlame(context, core, strength, clock, scale = 1, tone = 0) {
  if (
    !valid(strength, clock, scale) ||
    !core ||
    !Number.isFinite(core[0]) ||
    !Number.isFinite(core[1]) ||
    !prepare() ||
    !sprites
  )
    return;
  const power = clamp(strength);
  const cover = POSE[POSE_COVER];
  const mix = POSE[POSE_MIX];
  const burst = POSE[POSE_BURST];
  const reach = clamp((cover - 0.3) / 0.3) * (1 - burst * 0.6);
  if (reach <= 0.001) return;
  const end = Number.isFinite(tone) ? clamp(tone) : 0;
  const pulse = 0.86 + 0.14 * Math.sin(clock * 9.1) * Math.sin(clock * 5.3 + 0.7);
  const radius = (118 + 60 * burst) * (0.7 + 0.3 * reach);
  const cx = core[0];
  const cy = core[1];
  context.save();
  try {
    if (scale !== 1) context.scale(scale, scale);
    context.globalCompositeOperation = "lighter";
    context.globalAlpha = power * reach * pulse * 0.42 * (1 - mix);
    if (context.globalAlpha > 0.004)
      context.drawImage(
        sprites,
        0,
        0,
        SPRITE,
        SPRITE,
        cx - radius,
        cy - radius,
        radius * 2,
        radius * 2,
      );
    context.globalAlpha = power * reach * pulse * 0.42 * mix * (1 - end);
    if (context.globalAlpha > 0.004)
      context.drawImage(
        sprites,
        SPRITE * SPRITE_BLUE,
        0,
        SPRITE,
        SPRITE,
        cx - radius,
        cy - radius,
        radius * 2,
        radius * 2,
      );
    context.globalAlpha = power * reach * pulse * 0.42 * mix * end;
    if (context.globalAlpha > 0.004)
      context.drawImage(
        sprites,
        SPRITE * SPRITE_GOLD,
        0,
        SPRITE,
        SPRITE,
        cx - radius,
        cy - radius,
        radius * 2,
        radius * 2,
      );
  } finally {
    context.restore();
  }
}

/** A burning fragment carried by the nanite engines: an incandescent spark
 * (pink-violet halo, white-cyan core; the halo amber in the gold tone),
 * never a rotated flame image. Their closed-form trajectory supplies its
 * position; two glow draws at most (three between tones). */
export function drawNaniteFirebrand(context, x, y, strength, clock, scale = 1, tone = 0) {
  if (
    !valid(strength, clock, scale) ||
    !Number.isFinite(x) ||
    !Number.isFinite(y) ||
    !prepare() ||
    !sprites
  )
    return;
  const power = clamp(strength);
  const end = Number.isFinite(tone) ? clamp(tone) : 0;
  const flicker = 0.84 + 0.16 * Math.sin(clock * 37 + x * 0.11 + y * 0.07);
  const halo = (16 + 22 * power) * flicker;
  const core = (6 + 9 * power) * flicker;
  context.save();
  try {
    if (scale !== 1) context.scale(scale, scale);
    context.globalCompositeOperation = "lighter";
    context.globalAlpha = power * 0.7 * (1 - end);
    if (context.globalAlpha > 0.004)
      context.drawImage(
        sprites,
        SPRITE * SPRITE_PINK,
        0,
        SPRITE,
        SPRITE,
        x - halo,
        y - halo,
        halo * 2,
        halo * 2,
      );
    context.globalAlpha = power * 0.7 * end;
    if (context.globalAlpha > 0.004)
      context.drawImage(
        sprites,
        SPRITE * SPRITE_AMBER,
        0,
        SPRITE,
        SPRITE,
        x - halo,
        y - halo,
        halo * 2,
        halo * 2,
      );
    context.globalAlpha = power;
    context.drawImage(
      sprites,
      SPRITE * SPRITE_WHITE,
      0,
      SPRITE,
      SPRITE,
      x - core,
      y - core,
      core * 2,
      core * 2,
    );
  } finally {
    context.restore();
  }
}

/** Test and diagnostic access to the retained surfaces and state. */
export function inspectBodyFlame() {
  return {
    mode: frameMode,
    coarse,
    field,
    noise,
    renderer,
    glCanvas,
    glLost,
    rasterBack,
    rasterFront,
    pose: POSE,
    fragments: FRAGMENTS,
    tone: POSE[POSE_TONE],
    retained: Boolean(renderer || rasterBackContext),
  };
}

/** Owner (2026-10-21, 炎を改善): the heat this call once added over the
 * fire (220 radial tongue sprites and 40 sparks, white-green cooling to
 * forest green, placed along the sides of a fixed body profile) is
 * subsumed by the body fire. Its tongues are drawBodyFlame's plume, which
 * rises off the real undersuit silhouette (licks off the shoulders, head,
 * arms and feet, hugging the limbs' sides, accelerating and tearing into
 * detached tips) in the fire's colour of the moment, hot at the base and
 * cooling to the tips; its sparks are the detonation's fragments. Drawn as
 * well, it would lay green sprites over the clean blue torch and double
 * the light, so it stays a no-op with its signature, for the scenes'
 * existing calls (rexonance-resonance.js, rexonance-suit-nanites.tsx). */
export function drawFlameHeat() {}
