/* EXTREME SAGA's entry suit-up: the renderer (Canvas 2D).

   Loaded only by the entry sequence (src/components/extreme-saga/
   extreme-entry-sequence.tsx) while the route transition screen covers a
   navigation to /extreme-saga. Built from the owner's suit art alone:

   - the art is split, once, into a dark undersuit (the body, glow lines
     out, deep shade), the armour (the body with its glow lines held back),
     the glow lines, the horns, and the cape (everything outside the body);
   - the armour is cut into small hexagonal plates (extreme-suitup-geometry.ts)
     packed into one atlas, and each plate flies on its own schedule: it
     leaves from the belt side, unfolds, turns, slides along the body,
     overshoots and locks with a gold edge glint, then its glow line traces
     on; locked plates are baked into one layer, so a frame only draws the
     plates in the air;
   - the belt core ignites first; the star gems flash on; the helmet
     segments fold over the head and the horns extend; the cape unfurls
     with a starfield shimmer; a light sweep, and the playback completes.

   The clock is the renderer's own: it advances only on painted frames (a
   hidden page pauses it, and the playback's watchdog with it). No sound. */

import { usesTouchBudget } from "./rendering-profile.js";
import type { EntryPlayback } from "./entry-playback.ts";
import {
  EXTREME_SUITUP_BEATS,
  EXTREME_SUITUP_END_MS,
  EXTREME_SUITUP_HOLD_MS,
  extremeSuitupDpr,
  extremeSuitupFigure,
  extremeSuitupSource,
  pickExtremeSuitupWidth,
} from "./extreme-entry.ts";
import {
  SUITUP_CORE,
  SUITUP_FLIGHT_MS,
  SUITUP_GEMS,
  SUITUP_HORNS,
  SUITUP_HORN_BASE_Y,
  SUITUP_PLATE_RADIUS_MAX,
  SUITUP_REGIONS,
  buildSuitupPlates,
  pointInPoly,
  type Point,
  type SuitupGroup,
  type SuitupPlate,
  type SuitupRegion,
} from "./extreme-suitup-geometry.ts";

const ART_W = 1024;
const ART_H = 1536;

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const easeOutCubic = (v: number) => 1 - (1 - v) ** 3;
const easeInOutCubic = (v: number) => (v < 0.5 ? 4 * v * v * v : 1 - (-2 * v + 2) ** 3 / 2);
const easeOutBack = (v: number, s = 1.5) => 1 + (s + 1) * (v - 1) ** 3 + s * (v - 1) ** 2;
const beat = (key: keyof typeof EXTREME_SUITUP_BEATS, t: number) => {
  const [a, b] = EXTREME_SUITUP_BEATS[key];
  return clamp01((t - a) / (b - a));
};

type Canvas = HTMLCanvasElement;
type Ctx = CanvasRenderingContext2D;

function makeCanvas(width: number, height: number): [Canvas, Ctx] {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2d context unavailable");
  return [canvas, ctx];
}

function tracePoly(ctx: Ctx | Path2D, poly: readonly Point[], k = 1, dx = 0, dy = 0) {
  ctx.moveTo(poly[0][0] * k + dx, poly[0][1] * k + dy);
  for (let i = 1; i < poly.length; i += 1) ctx.lineTo(poly[i][0] * k + dx, poly[i][1] * k + dy);
  ctx.closePath();
}

/** The horns' box in art units: x, y, width, height. */
const HORN_BOX = [424, 0, 176, 130] as const;

/** Sprites are cut a touch larger than their cells (no hairline seams). The
 * overlap is a fixed width in art px, not a ratio: since the nanosuit pass
 * (2026-11-20) the plates are small, and a 7 % ratio of a 9 px plate is
 * under a device pixel on a phone, which let the baked lattice show. */
const GROW_PX = 1.6;
function grown(plate: { poly: readonly Point[]; at: Point }): Point[] {
  const [cx, cy] = plate.at;
  const r = Math.hypot(plate.poly[0][0] - cx, plate.poly[0][1] - cy) || 1;
  const f = 1 + GROW_PX / r;
  return plate.poly.map(([x, y]) => [cx + (x - cx) * f, cy + (y - cy) * f] as const);
}
/** Smooth 0 → 1 with zero slope at both ends (no visible start or stop). */
const smooth = (v: number) => {
  const x = clamp01(v);
  return x * x * (3 - 2 * x);
};
/** The flight's travel overshoot (easeOutBack's `s`): a few art px past the
 * rest point on a typical path, settling back by 90 % of the flight. */
const SETTLE_S = 0.6;
/* The lip's coverage steps (only their alpha counts: the colour is the
   steel layer's): a thin film from the landing edge, ripples, a rim. */
const LIP_CLEAR = "rgba(255,255,255,0)";
const LIP_SHEET = "rgba(255,255,255,0.32)";
const LIP_RIPPLE = "rgba(255,255,255,0.6)";
const LIP_RIM = "rgba(255,255,255,0.9)";
/** How long a glow line takes to trace on before it is baked. */
const GLOW_MS = 200;
/** How long a lock glint runs along a plate's gold edge. */
const GLINT_MS = 240;
/** Glints are batched into this many alpha steps (one stroke each). */
const GLINT_STEPS = 4;
/** A glint's envelope: a quick smooth rise, then a long ease out (no on/off). */
const glintEnvelope = (v: number) => (v < 0.2 ? smooth(v / 0.2) : (1 - (v - 0.2) / 0.8) ** 2);

/** One plate's pose in flight, written into one shared record (no
 * allocation per plate per frame): centre (art px), turn (rad), scale. */
const POSE = { x: 0, y: 0, turn: 0, sx: 1, sy: 1 };
function pose(plate: SuitupPlate, u: number) {
  // Travel along the quadratic arc from `from` through `via` to `at`; the
  // eased parameter passes 1 by a few percent (the overshoot) and settles
  // back by u = 0.9, with a continuous velocity throughout.
  const q = easeOutBack(clamp01(u / 0.9), SETTLE_S);
  const r = 1 - q;
  POSE.x = r * r * plate.from[0] + 2 * r * q * plate.via[0] + q * q * plate.at[0];
  POSE.y = r * r * plate.from[1] + 2 * r * q * plate.via[1] + q * q * plate.at[1];
  POSE.turn = plate.spin * (1 - easeOutCubic(clamp01(u / 0.8)));
  // It unfolds edge-on into its face as it travels.
  POSE.sx = 0.08 + 0.92 * easeOutCubic(clamp01(u / 0.62));
  POSE.sy = 0.5 + 0.5 * easeOutCubic(clamp01(u / 0.5));
}

function bodyPath(k: number, withHorns: boolean) {
  const path = new Path2D();
  for (const region of SUITUP_REGIONS) tracePoly(path, region.poly, k);
  if (withHorns) for (const horn of SUITUP_HORNS) tracePoly(path, horn, k);
  return path;
}

/** A region's wave in closed form: its plates leave in order of their
 * distance from the region's anchor, `min`…`min + span` art px, over
 * `room` ms from `begin`, each flying `flight` ms (extreme-suitup-geometry.ts
 * schedules them so, give or take a 30 ms jitter). */
type Front = {
  region: SuitupRegion;
  min: number;
  span: number;
  begin: number;
  room: number;
  flight: number;
};

type Prepared = {
  k: number;
  under: Canvas;
  cape: Canvas;
  horns: Canvas;
  atlas: Canvas;
  glowAtlas: Canvas;
  slotW: number;
  slotH: number;
  plates: (SuitupPlate & {
    slot: number;
    hasGlow: boolean;
    solid: boolean;
    baked: 0 | 1 | 2;
  })[];
  sparkles: { x: number; y: number; phase: number; size: number }[];
  /** Each region's wave, for the liquid lip (see `lip`). */
  fronts: Front[];
  shimmer: Canvas;
  shimmerCtx: Ctx;
  /** The liquid lip's own layer, at half the art's resolution (its rim is
   * thin; the shimmer's quarter resolution blurred it into a halo). */
  sheet: Canvas;
  sheetCtx: Ctx;
  /** The liquid metal itself (the armour as polished steel), sheet-sized. */
  steel: Canvas;
  art: HTMLImageElement;
};

/** Split the art into its layers and cut the plates (once per play). */
function prepare(art: HTMLImageElement): Prepared {
  const w = art.naturalWidth;
  const h = art.naturalHeight;
  const k = w / ART_W;
  const [source, sctx] = makeCanvas(w, h);
  sctx.drawImage(art, 0, 0, w, h);
  const pixels = sctx.getImageData(0, 0, w, h);
  const data = pixels.data;
  const armour = new ImageData(w, h);
  const glow = new ImageData(w, h);
  const shade = new ImageData(w, h);
  const chrome = new ImageData(w, h);
  const cd = chrome.data;
  const ad = armour.data;
  const gd = glow.data;
  const ud = shade.data;
  const glowMass = new Float32Array(Math.ceil(w / 8) * Math.ceil(h / 8));
  const cols = Math.ceil(w / 8);
  for (let i = 0, p = 0; i < data.length; i += 4, p += 1) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const a = data[i + 3];
    // Blue glow: bright blue over red (the gold and the black scales are not).
    const line = clamp01((b - 70) / 110) * clamp01((b - r - 15) / 60);
    const keep = 1 - line;
    // The armour, its lines held back to a deep steel.
    ad[i] = r * keep + 10 * line;
    ad[i + 1] = g * keep + 14 * line;
    ad[i + 2] = b * keep + 30 * line;
    ad[i + 3] = a;
    gd[i] = r;
    gd[i + 1] = g;
    gd[i + 2] = b;
    gd[i + 3] = a * line;
    // The undersuit: the armour's shape, in deep shade.
    // Highlights are capped, so the gold and the gems do not show through.
    const lum = Math.min(70, ad[i] * 0.3 + ad[i + 1] * 0.5 + ad[i + 2] * 0.2) * 0.3;
    ud[i] = lum * 0.85 + 7;
    ud[i + 1] = lum * 0.95 + 10;
    ud[i + 2] = lum * 1.3 + 22;
    ud[i + 3] = a;
    // The liquid metal: the armour's own relief as polished steel (its
    // shading kept and its colour dropped), so the sheet ahead of the
    // plates reads as metal that will set into them, not as fog.
    const relief = ad[i] * 0.3 + ad[i + 1] * 0.5 + ad[i + 2] * 0.2;
    const steel = Math.min(235, 34 + relief * 1.35);
    cd[i] = steel * 0.8;
    cd[i + 1] = steel * 0.88;
    cd[i + 2] = Math.min(255, steel * 1.02 + 14);
    cd[i + 3] = a;
    if (line > 0.35 && a > 128) {
      const x = p % w;
      const y = (p / w) | 0;
      glowMass[((y >> 3) * cols + (x >> 3)) | 0] += 1;
    }
  }
  const body = bodyPath(k, false);
  const bodyWithHorns = bodyPath(k, true);
  const layer = (image: ImageData, clip: Path2D | null, mode: "in" | "out" = "in") => {
    const [canvas, ctx] = makeCanvas(w, h);
    ctx.putImageData(image, 0, 0);
    if (clip) {
      ctx.globalCompositeOperation = mode === "in" ? "destination-in" : "destination-out";
      ctx.fill(clip);
      ctx.globalCompositeOperation = "source-over";
    }
    return canvas;
  };
  const armourBody = layer(armour, body);
  const glowBody = layer(glow, body);
  const under = layer(shade, body);
  const chromeBody = layer(chrome, body);
  const cape = layer(pixels, bodyWithHorns, "out");
  // The horns, cropped to their own box (HORN_BOX, art units).
  const [hx, hy, hw, hh] = HORN_BOX;
  const [horns, hctx] = makeCanvas(hw * k, hh * k);
  hctx.beginPath();
  for (const horn of SUITUP_HORNS) tracePoly(hctx, horn, k, -hx * k, -hy * k);
  hctx.clip();
  hctx.drawImage(source, -hx * k, -hy * k);

  const alphaAt = ([x, y]: Point) => {
    const px = Math.min(w - 1, Math.max(0, Math.round(x * k)));
    const py = Math.min(h - 1, Math.max(0, Math.round(y * k)));
    return data[(py * w + px) * 4 + 3] > 96;
  };
  const glowAt = (x: number, y: number) => {
    const gx = Math.floor((x * k) / 8);
    const gy = Math.floor((y * k) / 8);
    if (gx < 0 || gy < 0 || gx >= cols) return 0;
    return glowMass[gy * cols + gx] ?? 0;
  };
  const geometry = buildSuitupPlates({ opaque: alphaAt });

  // One fixed slot per plate (every hexagon is the same size).
  const slotW = Math.ceil(Math.sqrt(3) * (SUITUP_PLATE_RADIUS_MAX + GROW_PX) * k) + 4;
  const slotH = Math.ceil(2 * (SUITUP_PLATE_RADIUS_MAX + GROW_PX) * k) + 4;
  const perRow = Math.max(1, Math.floor(2048 / slotW));
  const rows = Math.ceil(geometry.length / perRow);
  const [atlas, actx] = makeCanvas(perRow * slotW, rows * slotH);
  const [glowAtlas, gctx] = makeCanvas(perRow * slotW, rows * slotH);
  const plates = geometry.map((plate, slot) => {
    const sx = (slot % perRow) * slotW;
    const sy = Math.floor(slot / perRow) * slotH;
    const ox = sx + slotW / 2 - plate.at[0] * k;
    const oy = sy + slotH / 2 - plate.at[1] * k;
    let mass = 0;
    for (const [x, y] of plate.poly) mass += glowAt((x + plate.at[0]) / 2, (y + plate.at[1]) / 2);
    mass += glowAt(plate.at[0], plate.at[1]);
    const hasGlow = mass > 2;
    // Mostly body (not a sliver at the silhouette's edge): its machined
    // edges and its lock glint may show.
    const probes = [
      plate.at,
      ...plate.poly.map(([x, y]) => [(x + plate.at[0]) / 2, (y + plate.at[1]) / 2] as Point),
    ];
    const solid =
      probes.filter(
        (probe) => alphaAt(probe) && SUITUP_REGIONS.some((r) => pointInPoly(probe, r.poly)),
      ).length >= 6;
    for (const [ctx, src] of [
      [actx, armourBody],
      ...(hasGlow ? ([[gctx, glowBody]] as const) : []),
    ] as const) {
      ctx.save();
      ctx.beginPath();
      // A little larger than its cell, so locked neighbours close seamlessly.
      tracePoly(ctx, grown(plate), k, ox, oy);
      ctx.clip();
      ctx.drawImage(src, ox, oy);
      ctx.restore();
    }
    return { ...plate, slot, hasGlow, solid, baked: 0 as 0 | 1 | 2 };
  });

  // The waves, as the geometry scheduled them: per group, the distance key's
  // range over all its regions; the helmet folds in its own order (no lip).
  const keyRange = new Map<SuitupGroup, [number, number]>();
  for (const plate of plates) {
    if (plate.group === "helmet") continue;
    const region = SUITUP_REGIONS.find((item) => item.id === plate.region)!;
    const key = Math.hypot(plate.at[0] - region.anchor[0], plate.at[1] - region.anchor[1]);
    const range = keyRange.get(plate.group) ?? [Infinity, -Infinity];
    keyRange.set(plate.group, [Math.min(range[0], key), Math.max(range[1], key)]);
  }
  const fronts: Front[] = [];
  for (const region of SUITUP_REGIONS) {
    const range = keyRange.get(region.group);
    if (!range) continue;
    const [begin, end] = EXTREME_SUITUP_BEATS[region.group];
    fronts.push({
      region,
      min: range[0],
      span: range[1] - range[0] || 1,
      begin,
      room: Math.max(1, end - begin - SUITUP_FLIGHT_MS),
      flight: SUITUP_FLIGHT_MS,
    });
  }

  // The cape's stars: bright points on its deep blue.
  const sparkles: Prepared["sparkles"] = [];
  const capeCtx = cape.getContext("2d")!;
  const capeData = capeCtx.getImageData(0, 0, w, h).data;
  let seed = 7;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let tries = 0; tries < 5000 && sparkles.length < 90; tries += 1) {
    const x = rand() * ART_W;
    const y = 240 + rand() * (ART_H - 260);
    const i = ((Math.round(y * k) * w + Math.round(x * k)) | 0) * 4;
    if (capeData[i + 3] < 220) continue;
    if (capeData[i + 2] < 90 || capeData[i] > 140) continue;
    sparkles.push({ x, y, phase: rand() * Math.PI * 2, size: 2 + rand() * 4.5 });
  }
  const [shimmer, shimmerCtx] = makeCanvas(Math.round(w / 4), Math.round(h / 4));
  const [sheet, sheetCtx] = makeCanvas(Math.round(w / 2), Math.round(h / 2));
  const [steel, steelCtx] = makeCanvas(sheet.width, sheet.height);
  steelCtx.drawImage(chromeBody, 0, 0, steel.width, steel.height);
  chromeBody.width = chromeBody.height = 0;
  source.width = source.height = 0;
  armourBody.width = armourBody.height = 0;
  glowBody.width = glowBody.height = 0;
  return {
    k,
    under,
    cape,
    horns,
    atlas,
    glowAtlas,
    slotW,
    slotH,
    plates,
    sparkles,
    fronts,
    shimmer,
    shimmerCtx,
    sheet,
    sheetCtx,
    steel,
    art,
  };
}

function loadArt(src: string): Promise<HTMLImageElement> {
  const art = new Image();
  art.decoding = "async";
  art.src = src;
  return art
    .decode()
    .catch(
      () =>
        new Promise<void>((resolve, reject) => {
          if (art.complete && art.naturalWidth) resolve();
          else {
            art.onload = () => resolve();
            art.onerror = () => reject(new Error("art"));
          }
        }),
    )
    .then(() => art);
}

/** A precision star glare with horizontal anamorphic streak and cross-spikes, centred at (x, y), art units. */
function star(ctx: Ctx, x: number, y: number, r: number, alpha: number) {
  if (alpha <= 0.01 || r <= 0) return;
  ctx.globalAlpha = Math.min(1, alpha);
  // Concentric radial field
  const glow = ctx.createRadialGradient(x, y, 0, x, y, r * 1.35);
  glow.addColorStop(0, "rgba(255,255,255,0.98)");
  glow.addColorStop(0.2, "rgba(170,215,255,0.72)");
  glow.addColorStop(0.5, "rgba(60,130,255,0.35)");
  glow.addColorStop(1, "rgba(20,50,220,0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, r * 1.35, 0, Math.PI * 2);
  ctx.fill();

  // Horizontal anamorphic flare streak
  const streak = ctx.createLinearGradient(x - r * 5.4, y, x + r * 5.4, y);
  streak.addColorStop(0, "rgba(100,180,255,0)");
  streak.addColorStop(0.35, "rgba(150,210,255,0.45)");
  streak.addColorStop(0.5, "rgba(255,255,255,0.95)");
  streak.addColorStop(0.65, "rgba(150,210,255,0.45)");
  streak.addColorStop(1, "rgba(100,180,255,0)");
  ctx.fillStyle = streak;
  ctx.fillRect(x - r * 5.4, y - r * 0.1, r * 10.8, r * 0.2);

  // Primary 4-point cross spike
  ctx.fillStyle = "rgba(240,248,255,0.95)";
  ctx.beginPath();
  const t = r * 0.085;
  ctx.moveTo(x, y - r * 2.4);
  ctx.lineTo(x + t, y - t);
  ctx.lineTo(x + r * 2.4, y);
  ctx.lineTo(x + t, y + t);
  ctx.lineTo(x, y + r * 2.4);
  ctx.lineTo(x - t, y + t);
  ctx.lineTo(x - r * 2.4, y);
  ctx.lineTo(x - t, y - t);
  ctx.closePath();
  ctx.fill();

  // Secondary diagonal 4-point diffraction spike
  ctx.fillStyle = "rgba(180,220,255,0.65)";
  ctx.beginPath();
  const dt = r * 0.055;
  const dr = r * 1.3;
  ctx.moveTo(x - dr, y - dr);
  ctx.lineTo(x, y - dt);
  ctx.lineTo(x + dr, y - dr);
  ctx.lineTo(x + dt, y);
  ctx.lineTo(x + dr, y + dr);
  ctx.lineTo(x, y + dt);
  ctx.lineTo(x - dr, y + dr);
  ctx.lineTo(x - dt, y);
  ctx.closePath();
  ctx.fill();
}

export type ExtremeSuitupOptions = {
  /** Called with the phase each painted frame (the layer's pilot light hands
   * over on the first; tests and the frame strips read the rest). */
  onFrame?: (t: number) => void;
};

/** Mount the suit-up on `canvas` (sized by its box). The playback starts on
 * the first frame painted after preparation and completes after the sweep.
 * Returns the disposer. */
export function mountExtremeSuitup(
  canvas: HTMLCanvasElement,
  playback: EntryPlayback,
  options: ExtremeSuitupOptions = {},
): () => void {
  let disposed = false;
  let raf = 0;
  let prepared: Prepared | null = null;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    playback.fail();
    return () => undefined;
  }
  // (Owner, 2026-11-23: the 1.5x touch cap is the lightweight renderer's.)
  const coarse = usesTouchBudget(window.matchMedia("(any-pointer: coarse)").matches);
  let cssW = 0;
  let cssH = 0;
  let dpr = 1;
  let scale = 1;
  let ox = 0;
  let oy = 0;
  // A device that cannot keep up draws at 1× for the rest of the play.
  let dprLimit = Number.POSITIVE_INFINITY;
  const layout = () => {
    // The canvas covers only the figure's box (and a margin for its light),
    // not the whole screen: fewer pixels to fill each frame.
    const box = (canvas.parentElement ?? canvas).getBoundingClientRect();
    const areaW = Math.max(1, box.width || window.innerWidth);
    const areaH = Math.max(1, box.height || window.innerHeight);
    dpr = Math.min(dprLimit, extremeSuitupDpr(window.devicePixelRatio, coarse));
    const figure = extremeSuitupFigure(areaW, areaH);
    scale = figure.scale;
    const fx = figure.x;
    const fy = figure.y;
    const margin = 24;
    const x0 = Math.max(0, Math.floor(fx - margin));
    const y0 = Math.max(0, Math.floor(fy - margin));
    cssW = Math.min(areaW, Math.ceil(fx + ART_W * scale + margin)) - x0;
    cssH = Math.min(areaH, Math.ceil(fy + ART_H * scale + margin)) - y0;
    Object.assign(canvas.style, {
      left: `${x0}px`,
      top: `${y0}px`,
      width: `${cssW}px`,
      height: `${cssH}px`,
    });
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    ox = fx - x0;
    oy = fy - y0;
  };
  layout();
  let resized = false;
  const onResize = () => {
    resized = true;
  };
  window.addEventListener("resize", onResize);

  let t = 0;
  let last: number | null = null;
  let slow = 16;
  let frames = 0;
  const requestFrame = () => {
    if (raf || !prepared || document.hidden) return;
    if (playback.state === "preparing" || playback.state === "playing") {
      raf = window.requestAnimationFrame(frame);
    }
  };
  const frame = (now: number) => {
    raf = 0;
    if (disposed || !prepared || document.hidden) return;
    if (playback.frame(now) === null) return;
    if (last !== null) {
      const delta = Math.max(0, now - last);
      t += Math.min(64, delta);
      slow = slow * 0.85 + Math.min(100, delta) * 0.15;
      frames += 1;
      if (frames > 8 && slow > 26 && dpr > 1 && dprLimit > 1) {
        dprLimit = 1;
        resized = true;
      }
    }
    last = now;
    if (resized) {
      resized = false;
      layout();
      buildDevice(prepared);
    }
    draw(prepared, t);
    options.onFrame?.(t);
    if (t >= EXTREME_SUITUP_END_MS + EXTREME_SUITUP_HOLD_MS) playback.complete();
    else requestFrame();
  };
  const onVisibility = () => {
    if (document.hidden) {
      // Keep hidden time out of both the phase and the resolution decision.
      last = null;
      playback.pause();
      if (raf) window.cancelAnimationFrame(raf);
      raf = 0;
    } else {
      playback.resume();
      requestFrame();
    }
  };
  document.addEventListener("visibilitychange", onVisibility);

  const width = pickExtremeSuitupWidth(ART_H * scale, dpr);
  loadArt(extremeSuitupSource(width))
    .then((art) => {
      if (disposed) return;
      prepared = prepare(art);
      buildDevice(prepared);
      requestFrame();
    })
    .catch(() => {
      if (!disposed) playback.fail();
    });

  const base = () => ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * ox, dpr * oy);
  const blit = () => ctx.setTransform(1, 0, 0, 1, Math.round(dpr * ox), Math.round(dpr * oy));

  /* The layers drawn whole every frame are kept at the screen's own
     resolution, so a frame blits them 1:1 instead of resampling the art:
     the build (the undersuit with every locked plate baked in), the cape
     and the finished art. Rebuilt on a resize. */
  type Device = {
    s: number;
    build: Canvas;
    bctx: Ctx;
    cape: Canvas;
    art: Canvas;
    /** Where the unfurling cape is assembled each frame of its beat. */
    capeWork: Canvas;
    capeCtx: Ctx;
  };
  let device: Device | null = null;
  const slotOf = (p: Prepared, slot: number) => {
    const perRow = Math.floor(p.atlas.width / p.slotW);
    return [(slot % perRow) * p.slotW, Math.floor(slot / perRow) * p.slotH] as const;
  };
  const bake = (p: Prepared, d: Device, plate: Prepared["plates"][number], glow: boolean) => {
    const [sx, sy] = slotOf(p, plate.slot);
    const f = d.s / p.k;
    d.bctx.drawImage(
      glow ? p.glowAtlas : p.atlas,
      sx,
      sy,
      p.slotW,
      p.slotH,
      plate.at[0] * d.s - (p.slotW / 2) * f,
      plate.at[1] * d.s - (p.slotH / 2) * f,
      p.slotW * f,
      p.slotH * f,
    );
  };
  const buildDevice = (p: Prepared) => {
    if (device)
      for (const layer of [device.build, device.cape, device.art, device.capeWork]) layer.width = 0;
    const s = dpr * scale;
    const w = Math.ceil(ART_W * s);
    const h = Math.ceil(ART_H * s);
    const [build, bctx] = makeCanvas(w, h);
    bctx.drawImage(p.under, 0, 0, w, h);
    const [cape, cctx] = makeCanvas(w, h);
    cctx.drawImage(p.cape, 0, 0, w, h);
    const [art, actx] = makeCanvas(w, h);
    actx.drawImage(p.art, 0, 0, w, h);
    const [capeWork, capeCtx] = makeCanvas(w, h);
    device = { s, build, bctx, cape, art, capeWork, capeCtx };
    for (const plate of p.plates) {
      if (plate.baked >= 1) bake(p, device, plate, false);
      if (plate.baked === 2 && plate.hasGlow) bake(p, device, plate, true);
    }
    return device;
  };

  function draw(p: Prepared, now: number) {
    const c = ctx!;
    const d = device ?? buildDevice(p);
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = "source-over";
    c.globalAlpha = 1;
    c.clearRect(0, 0, canvas.width, canvas.height);
    // Finished: the owner's art alone, so the build under its soft edges
    // (the finer plates' overlaps) cannot tint a pixel of the final frame.
    if (now >= EXTREME_SUITUP_BEATS.sweep[1]) {
      blit();
      c.drawImage(d.art, 0, 0);
      return;
    }
    base();
    const [cx, cy] = SUITUP_CORE;

    // The cape, behind everything, unfurling from the shoulders.
    const capeU = beat("cape", now);
    if (capeU > 0) {
      const f = easeOutCubic(capeU) * 1.3;
      if (capeU >= 1) {
        blit();
        c.drawImage(d.cape, 0, 0);
        base();
      } else {
        const top = 220;
        // Fine strips (30 until 2026-11-20): at 30 the unfurling edge and
        // its ripple showed as a staircase; at 96 each step is a few CSS px.
        // They are laid at full strength into a work layer (their 1.5 px
        // overlaps then add nothing) and the soft front is cut from it in
        // one gradient: per-strip alpha drew each overlap as a bright line.
        const strips = 96;
        const step = (ART_H - top) / strips;
        const wctx = d.capeCtx;
        wctx.setTransform(1, 0, 0, 1, 0, 0);
        wctx.globalCompositeOperation = "source-over";
        wctx.clearRect(0, 0, d.capeWork.width, d.capeWork.height);
        wctx.setTransform(d.s, 0, 0, d.s, 0, 0);
        for (let i = 0; i < strips; i += 1) {
          const y = top + i * step;
          const n = i / strips;
          if (n >= f) break;
          const sx = 0.3 + 0.7 * easeOutCubic(clamp01((f - n * 0.75) / 0.6));
          const ripple = Math.sin(n * 10 - now * 0.014) * 16 * (1 - capeU);
          wctx.drawImage(
            d.cape,
            0,
            y * d.s,
            d.cape.width,
            (step + 1.5) * d.s,
            512 - 512 * sx + ripple,
            y,
            ART_W * sx,
            step + 1.5,
          );
        }
        // The front: full above f − 0.16, gone by f (as the strips' alpha was).
        const y0 = top + (f - 0.16) * (ART_H - top);
        const y1 = top + f * (ART_H - top);
        const cut = wctx.createLinearGradient(0, y0, 0, y1);
        cut.addColorStop(0, "rgba(0,0,0,0)");
        cut.addColorStop(0.5, "rgba(0,0,0,0.5)");
        cut.addColorStop(1, "rgba(0,0,0,1)");
        wctx.globalCompositeOperation = "destination-out";
        wctx.fillStyle = cut;
        wctx.fillRect(0, y0, ART_W, ART_H - y0);
        wctx.globalCompositeOperation = "source-over";
        blit();
        c.drawImage(d.capeWork, 0, 0);
        base();
        c.globalAlpha = 1;
      }
    }

    // Bake what has locked (its glow line once traced) into the build.
    const hw = p.slotW / 2;
    const hh = p.slotH / 2;
    const perRow = Math.floor(p.atlas.width / p.slotW);
    for (const plate of p.plates) {
      if (plate.baked === 0 && now >= plate.lock) {
        bake(p, d, plate, false);
        plate.baked = plate.hasGlow ? 1 : 2;
      }
      if (plate.baked === 1 && now >= plate.glow + GLOW_MS) {
        bake(p, d, plate, true);
        plate.baked = 2;
      }
    }
    // The dark undersuit fades up under the core's light (nothing locks
    // before the belt's first plates, well after this).
    blit();
    c.globalAlpha = easeOutCubic(clamp01(now / 360));
    c.drawImage(d.build, 0, 0);
    c.globalAlpha = 1;
    base();

    // Glow lines tracing on (the bright pass fades as they settle).
    const unit = 1 / p.k;
    for (const plate of p.plates) {
      if (plate.baked !== 1 || now < plate.glow) continue;
      const v = clamp01((now - plate.glow) / GLOW_MS);
      const sx = (plate.slot % perRow) * p.slotW;
      const sy = Math.floor(plate.slot / perRow) * p.slotH;
      const dx = plate.at[0] - hw * unit;
      const dy = plate.at[1] - hh * unit;
      c.globalAlpha = smooth(v * 1.25);
      c.drawImage(p.glowAtlas, sx, sy, p.slotW, p.slotH, dx, dy, p.slotW * unit, p.slotH * unit);
      // The bright pass rises and falls within the first half only: half as
      // many draws as plates tracing (they are many more since 11-20), and
      // the line has settled to its own colour well before it is baked.
      if (v < 0.5) {
        c.globalCompositeOperation = "lighter";
        c.globalAlpha = Math.sin(Math.PI * 2 * v) * 0.8;
        c.drawImage(p.glowAtlas, sx, sy, p.slotW, p.slotH, dx, dy, p.slotW * unit, p.slotH * unit);
        c.globalCompositeOperation = "source-over";
      }
    }
    c.globalAlpha = 1;

    // The liquid-metal sheet runs just ahead of the landing plates.
    lip(p, now);

    // Plates in the air: they stream out of the belt side along curved
    // paths, unfold and turn as they go, ease a few px past their place and
    // settle into it; at the lock the pose is exactly the rest pose, so the
    // bake that follows changes no pixel (no pop).
    const m = dpr * scale;
    for (const plate of p.plates) {
      if (now < plate.start || now >= plate.lock) continue;
      const u = (now - plate.start) / (plate.lock - plate.start);
      pose(plate, u);
      const cos = Math.cos(POSE.turn);
      const sin = Math.sin(POSE.turn);
      c.setTransform(
        m * cos * POSE.sx,
        m * sin * POSE.sx,
        -m * sin * POSE.sy,
        m * cos * POSE.sy,
        dpr * ox + m * POSE.x,
        dpr * oy + m * POSE.y,
      );
      c.globalAlpha = smooth(u / 0.2);
      const sx = (plate.slot % perRow) * p.slotW;
      const sy = Math.floor(plate.slot / perRow) * p.slotH;
      c.drawImage(
        p.atlas,
        sx,
        sy,
        p.slotW,
        p.slotH,
        -hw * unit,
        -hh * unit,
        p.slotW * unit,
        p.slotH * unit,
      );
    }
    base();
    c.globalAlpha = 1;

    // The linkage guides and the machined edges catching the light, each
    // batched into one path for the whole frame (the plates are many since
    // the nanosuit pass; one stroke per plate cost more than the plates).
    c.globalCompositeOperation = "lighter";
    c.lineJoin = "round";
    c.lineCap = "round";
    c.beginPath();
    for (const plate of p.plates) {
      if (now < plate.start || now >= plate.lock || !plate.solid) continue;
      const u = (now - plate.start) / (plate.lock - plate.start);
      if (u < 0.1 || u > 0.8) continue;
      pose(plate, u);
      // The guide follows the plate's own arc back to where it left.
      c.moveTo(plate.from[0], plate.from[1]);
      c.quadraticCurveTo(plate.via[0], plate.via[1], POSE.x, POSE.y);
    }
    c.globalAlpha = 0.14;
    c.strokeStyle = "rgb(105,219,255)";
    c.lineWidth = 0.6;
    c.stroke();
    c.beginPath();
    for (const plate of p.plates) {
      if (now < plate.start || now >= plate.lock || !plate.solid) continue;
      const u = (now - plate.start) / (plate.lock - plate.start);
      // Only while it is still turning: a settled plate's outline would draw
      // the lattice the bake is there to hide.
      if (u > 0.6) continue;
      pose(plate, u);
      const cos = Math.cos(POSE.turn);
      const sin = Math.sin(POSE.turn);
      for (let i = 0; i < 6; i += 1) {
        const lx = (plate.poly[i][0] - plate.at[0]) * POSE.sx;
        const ly = (plate.poly[i][1] - plate.at[1]) * POSE.sy;
        const px = POSE.x + lx * cos - ly * sin;
        const py = POSE.y + lx * sin + ly * cos;
        if (i === 0) c.moveTo(px, py);
        else c.lineTo(px, py);
      }
      c.closePath();
    }
    c.globalAlpha = 0.2;
    c.strokeStyle = "rgb(170,205,255)";
    c.lineWidth = 0.7;
    c.stroke();

    // The lock: a glint runs along the plate's upper gold edges, with a
    // spark riding it and the latch points flicking; batched by alpha step.
    for (let step = 0; step < GLINT_STEPS; step += 1) {
      c.beginPath();
      let any = false;
      for (const plate of p.plates) {
        const v = (now - plate.lock) / GLINT_MS;
        if (v < 0 || v >= 1 || !plate.solid) continue;
        const e = glintEnvelope(v);
        if (Math.min(GLINT_STEPS - 1, Math.floor(e * GLINT_STEPS)) !== step || e < 0.04) continue;
        any = true;
        const a = plate.poly[5];
        const b = plate.poly[0];
        const d = plate.poly[1];
        c.moveTo(a[0], a[1]);
        c.lineTo(b[0], b[1]);
        c.lineTo(d[0], d[1]);
        if (v < 0.35) {
          const p2 = plate.poly[2];
          const p4 = plate.poly[4];
          c.moveTo(p2[0] - 1, p2[1]);
          c.lineTo(p2[0] + 0.4, p2[1] - 1.4);
          c.moveTo(p4[0] + 1, p4[1]);
          c.lineTo(p4[0] - 0.4, p4[1] + 1.4);
        }
      }
      if (!any) continue;
      const level = (step + 0.5) / GLINT_STEPS;
      c.globalAlpha = 0.75 * level;
      c.strokeStyle = "rgb(255,214,128)";
      c.lineWidth = 1;
      c.stroke();
      // The sparks: one small square each, filled together.
      c.beginPath();
      for (const plate of p.plates) {
        const v = (now - plate.lock) / GLINT_MS;
        if (v < 0 || v >= 1 || !plate.solid) continue;
        const e = glintEnvelope(v);
        if (Math.min(GLINT_STEPS - 1, Math.floor(e * GLINT_STEPS)) !== step || e < 0.04) continue;
        const a = plate.poly[5];
        const b = plate.poly[0];
        const d = plate.poly[1];
        const q = smooth(v);
        const sx = q < 0.5 ? a[0] + (b[0] - a[0]) * q * 2 : b[0] + (d[0] - b[0]) * (q - 0.5) * 2;
        const sy = q < 0.5 ? a[1] + (b[1] - a[1]) * q * 2 : b[1] + (d[1] - b[1]) * (q - 0.5) * 2;
        const r = 0.6 + 1.2 * e;
        c.rect(sx - r, sy - r, r * 2, r * 2);
      }
      c.fillStyle = "rgb(255,246,220)";
      c.fill();
    }
    c.globalAlpha = 1;

    // The belt core: it ignites, then breathes with every wave.
    const ignite = beat("core", now);
    if (ignite > 0) {
      const flicker = ignite < 0.45 ? 0.55 + 0.45 * Math.sin(ignite * 70) ** 2 : 1;
      const pulse = 0.82 + 0.18 * Math.sin(now * 0.009);
      const r = 30 + 26 * easeOutCubic(ignite);
      c.globalAlpha = clamp01(ignite * 2.2) * flicker * pulse;
      const core = c.createRadialGradient(cx, cy, 0, cx, cy, r * 2.2);
      core.addColorStop(0, "rgba(255,255,255,1)");
      core.addColorStop(0.18, "rgba(190,220,255,0.95)");
      core.addColorStop(0.45, "rgba(70,130,255,0.45)");
      core.addColorStop(1, "rgba(20,60,255,0)");
      c.fillStyle = core;
      c.beginPath();
      c.arc(cx, cy, r * 2.2, 0, Math.PI * 2);
      c.fill();
      // The ignition ring.
      if (ignite < 1) {
        c.globalAlpha = (1 - ignite) * 0.9;
        c.strokeStyle = "rgb(150,200,255)";
        c.lineWidth = 3;
        c.beginPath();
        c.arc(cx, cy, 20 + 260 * easeOutCubic(ignite), 0, Math.PI * 2);
        c.stroke();
      }
    }

    // The star gems flash on, the chest first, then outward.
    const [g0, g1] = EXTREME_SUITUP_BEATS.gems;
    SUITUP_GEMS.forEach((gem, index) => {
      const start = g0 + ((g1 - g0 - 260) * index) / (SUITUP_GEMS.length - 1);
      const v = (now - start) / 420;
      if (v < 0 || v >= 1) return;
      const swell =
        v < 0.25 ? easeOutCubic(v / 0.25) : 1 - easeInOutCubic((v - 0.25) / 0.75) * 0.75;
      star(c, gem.at[0], gem.at[1], gem.r * (0.6 + swell * 0.9), swell);
    });

    // The horns extend out of the closed helmet.
    const hornU = beat("horns", now);
    if (hornU > 0) {
      const rise = easeOutBack(hornU, 1.6);
      c.globalCompositeOperation = "source-over";
      c.globalAlpha = clamp01(hornU * 4);
      c.save();
      c.beginPath();
      c.rect(0, 0, ART_W, SUITUP_HORN_BASE_Y);
      c.clip();
      c.drawImage(p.horns, HORN_BOX[0], HORN_BOX[1] + (1 - rise) * 118, HORN_BOX[2], HORN_BOX[3]);
      c.restore();
      if (hornU < 1) {
        c.globalCompositeOperation = "lighter";
        c.globalAlpha = Math.sin(Math.PI * hornU) * 0.7;
        c.save();
        c.beginPath();
        c.rect(0, 0, ART_W, SUITUP_HORN_BASE_Y);
        c.clip();
        c.drawImage(p.horns, HORN_BOX[0], HORN_BOX[1] + (1 - rise) * 118, HORN_BOX[2], HORN_BOX[3]);
        c.restore();
      }
      c.globalAlpha = 1;
    }

    // The cape's starfield: points twinkle as the cloth reaches them, and a
    // shimmer runs across it.
    c.globalCompositeOperation = "lighter";
    if (capeU > 0) {
      const f = easeOutCubic(capeU) * 1.3;
      const fade = 1 - clamp01((now - EXTREME_SUITUP_BEATS.cape[1]) / 500) * 0.6;
      for (const s of p.sparkles) {
        const n = (s.y - 220) / (ART_H - 220);
        if (n > f) continue;
        const tw = 0.5 + 0.5 * Math.sin(now * 0.012 + s.phase);
        c.globalAlpha = tw * clamp01((f - n) / 0.1) * fade;
        c.fillStyle = "rgb(200,225,255)";
        c.fillRect(s.x - s.size, s.y - 0.6, s.size * 2, 1.2);
        c.fillRect(s.x - 0.6, s.y - s.size, 1.2, s.size * 2);
      }
      if (capeU < 1) sheen(p, p.cape, capeU, 0.32);
    }

    // The final pose: the owner's art itself settles over the build, under
    // one light sweep.
    const sweepU = beat("sweep", now);
    if (sweepU > 0) {
      c.globalCompositeOperation = "source-over";
      c.globalAlpha = easeInOutCubic(clamp01(sweepU / 0.7));
      blit();
      c.drawImage(d.art, 0, 0);
      base();
      c.globalAlpha = 1;
      if (sweepU < 1) sheen(p, p.art, sweepU, 0.55);
    }
    c.globalCompositeOperation = "source-over";
    c.globalAlpha = 1;
  }

  /* The liquid lip (nanosuit pass, 2026-11-20): over the band of each region
     whose plates are in the air right now — from where they are locking to
     where the last of them will land — a thin film of liquid steel (the
     armour's own relief, polished) runs out from the belt side ahead of the
     plates, firmest at its leading rim, with two ripples running outward
     through it; the plates settle onto it and cover it. Closed form (the
     wave's own schedule), drawn at half the art's resolution and laid over
     the build once: one blit a frame however many plates there are. Under
     the plates in the air, so the mechanical parts stay the subject. */
  function lip(p: Prepared, now: number) {
    const s = p.sheetCtx;
    const w = p.sheet.width;
    const h = p.sheet.height;
    const f = w / ART_W;
    let any = false;
    for (const run of p.fronts) {
      const life = (now - run.begin) / (run.room + run.flight);
      if (life <= 0 || life >= 1) continue;
      if (!any) {
        s.setTransform(1, 0, 0, 1, 0, 0);
        s.globalCompositeOperation = "source-over";
        s.globalAlpha = 1;
        s.clearRect(0, 0, w, h);
        s.setTransform(f, 0, 0, f, 0, 0);
        any = true;
      }
      // Where plates are locking now, and where they are leaving now.
      const back = run.min + (run.span * (now - run.begin - run.flight)) / run.room;
      const front = run.min + (run.span * (now - run.begin)) / run.room;
      // From the landing edge (the sheet flows into the plates) to a thin
      // bright rim just past the last plate leaving now.
      const r0 = Math.max(0, back - 4);
      const r1 = Math.max(r0 + 8, front + 5);
      const ax = run.region.anchor[0];
      const ay = run.region.anchor[1];
      const band = s.createRadialGradient(ax, ay, r0, ax, ay, r1);
      // Two ripples ride outward through the sheet, faster than its front.
      const ripple = (now * 0.0021) % 1;
      const a = 0.12 + 0.6 * ripple;
      const b = 0.12 + 0.6 * ((ripple + 0.5) % 1);
      const lo = Math.min(a, b);
      const hi = Math.max(a, b);
      band.addColorStop(0, LIP_CLEAR);
      band.addColorStop(0.05, LIP_SHEET);
      band.addColorStop(lo - 0.06, LIP_SHEET);
      band.addColorStop(lo, LIP_RIPPLE);
      band.addColorStop(lo + 0.06, LIP_SHEET);
      band.addColorStop(hi - 0.06, LIP_SHEET);
      band.addColorStop(hi, LIP_RIPPLE);
      band.addColorStop(Math.min(0.8, hi + 0.06), LIP_SHEET);
      band.addColorStop(0.93, LIP_RIM);
      band.addColorStop(1, LIP_CLEAR);
      // In and out with the wave itself: no pop as a region starts or ends.
      s.globalAlpha = smooth(life / 0.1) * smooth((1 - life) / 0.12);
      s.fillStyle = band;
      s.beginPath();
      tracePoly(s, run.region.poly);
      s.fill();
    }
    if (!any) return;
    // The bands become liquid steel, only where the body is (the steel
    // layer carries the body's alpha).
    s.setTransform(1, 0, 0, 1, 0, 0);
    s.globalAlpha = 1;
    s.globalCompositeOperation = "source-in";
    s.drawImage(p.steel, 0, 0);
    s.globalCompositeOperation = "source-over";
    const c = ctx!;
    c.globalCompositeOperation = "source-over";
    c.globalAlpha = 0.85;
    c.drawImage(p.sheet, 0, 0, ART_W, ART_H);
    c.globalAlpha = 1;
  }

  /** A diagonal band of light across `layer`, through its own alpha. */
  function sheen(p: Prepared, layer: CanvasImageSource, u: number, strength: number) {
    const s = p.shimmerCtx;
    const w = p.shimmer.width;
    const h = p.shimmer.height;
    s.globalCompositeOperation = "source-over";
    s.clearRect(0, 0, w, h);
    s.drawImage(layer, 0, 0, w, h);
    s.globalCompositeOperation = "source-in";
    // The band runs from the upper left to the lower right.
    const pos = -0.25 + 1.5 * easeInOutCubic(u);
    const band = s.createLinearGradient(
      w * (pos - 0.16),
      h * (pos - 0.16),
      w * (pos + 0.16),
      h * (pos + 0.16),
    );
    band.addColorStop(0, "rgba(255,255,255,0)");
    band.addColorStop(0.5, "rgba(225,235,255,0.85)");
    band.addColorStop(1, "rgba(255,255,255,0)");
    s.fillStyle = band;
    s.fillRect(0, 0, w, h);
    const c = ctx!;
    c.globalCompositeOperation = "lighter";
    c.globalAlpha = strength * Math.sin(Math.PI * u);
    c.drawImage(p.shimmer, 0, 0, ART_W, ART_H);
    c.globalAlpha = 1;
  }

  return () => {
    disposed = true;
    if (raf) window.cancelAnimationFrame(raf);
    window.removeEventListener("resize", onResize);
    document.removeEventListener("visibilitychange", onVisibility);
    if (prepared) {
      // Let iOS reclaim the layers' memory at once.
      for (const layer of [
        prepared.under,
        prepared.cape,
        prepared.horns,
        prepared.atlas,
        prepared.glowAtlas,
        prepared.shimmer,
        prepared.sheet,
        prepared.steel,
      ]) {
        layer.width = layer.height = 0;
      }
      prepared = null;
    }
    if (device) {
      for (const layer of [device.build, device.cape, device.art, device.capeWork]) {
        layer.width = layer.height = 0;
      }
      device = null;
    }
  };
}
