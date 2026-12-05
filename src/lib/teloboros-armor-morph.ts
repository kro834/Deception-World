import {
  CELL_FLIGHT_RADIUS,
  cellNoise,
  drawDispersalCells,
  type DispersalCell,
} from "./teloboros-cell-dispersal.ts";

const COLS = 112;
const ROWS = 168;
const clamp = (x: number) => Math.max(0, Math.min(1, x));
function smooth(a: number, b: number, x: number) {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

// Local switches travel out from the reactor. The visor, reactor and belt
// buckle each register as one intact plate in the two original paintings.
function buildTimingField() {
  const beats = new Float32Array(COLS * ROWS);
  const protection = new Float32Array(beats.length);
  let firstBeat = 1;
  let lastBeat = 0;
  for (let i = 0; i < beats.length; i++) {
    const x = ((i % COLS) + 0.5) / COLS;
    const y = (Math.floor(i / COLS) + 0.5) / ROWS;
    const dx = Math.abs(x - 0.5);
    const reach = Math.min(1, Math.hypot(dx * 2.35, (y - 0.254) * 1.44));
    const face = 1 - smooth(0.8, 1.15, Math.hypot(dx / 0.072, (y - 0.127) / 0.056));
    const core = 1 - smooth(0.8, 1.15, Math.hypot(dx / 0.074, (y - 0.25) / 0.054));
    // The Max driver spans x377–648 and y520–648 of the 1024×1536
    // plate. Keep both its horizontal wings and Ultra's buckle on one beat.
    const beltDistance = Math.hypot(Math.max(0, dx - 0.139), Math.max(0, Math.abs(y - 0.385) - 0.049));
    const belt = 1 - smooth(0, 0.02, beltDistance);
    let beat = 0.23 + 0.52 * reach + 0.017 * Math.sin(y * 39 + dx * 14);
    beat += 0.012 * Math.sin(x * 104 - y * 47) + 0.017 * (cellNoise(i * 7919) - 0.5);
    beat += (0.46 - beat) * face;
    beat += (0.24 - beat) * core;
    beat += (0.39 - beat) * belt;
    beats[i] = beat;
    protection[i] = Math.max(face, core, belt);
    firstBeat = Math.min(firstBeat, beat);
    lastBeat = Math.max(lastBeat, beat);
  }
  return {
    beats,
    protection,
    start: Math.max(0, firstBeat - CELL_FLIGHT_RADIUS),
    end: Math.min(1, lastBeat + CELL_FLIGHT_RADIUS),
  };
}

type TimingField = ReturnType<typeof buildTimingField>;
let timingField: TimingField | undefined;

/** Sample both real silhouettes, including holes, tails and detached bits. */
function sampleCells(
  a: Uint8ClampedArray,
  b: Uint8ClampedArray,
  gaps: Float32Array,
  { beats, protection }: TimingField,
) {
  const cells: DispersalCell[] = [];
  for (let row = 1; row < ROWS - 1; row++) {
    for (let col = 1; col < COLS - 1; col++) {
      const i = row * COLS + col;
      const j = i * 4;
      const alpha = Math.max(a[j + 3], b[j + 3]);
      if (alpha < 65 || protection[i] > 0.7) continue;
      const boundary = [a, b].some(
        (p) =>
          p[j + 3] > 110 &&
          (p[j - 4 + 3] < 110 ||
            p[j + 4 + 3] < 110 ||
            p[j - COLS * 4 + 3] < 110 ||
            p[j + COLS * 4 + 3] < 110),
      );
      const delta = Math.abs(a[j + 3] - b[j + 3]) / 255;
      const texture =
        Math.abs(a[j] - b[j]) + Math.abs(a[j + 1] - b[j + 1]) + Math.abs(a[j + 2] - b[j + 2]);
      gaps[i] =
        (1 - protection[i]) * (boundary || delta > 0.4 ? 0.024 : Math.min(0.009, texture / 45000));
      const chance = boundary ? 0.62 : delta > 0.4 ? 0.29 : texture > 155 ? 0.085 : 0.013;
      if (cellNoise(i * 3137) > chance * 0.43) continue;
      const p = a[j + 3] > b[j + 3] ? a : b;
      const tone = p[j] > p[j + 2] * 1.15 ? 2 : p[j + 1] > 175 ? 1 : p[j + 2] > 90 ? 0 : 3;
      cells.push({
        x: (col + 0.5) / COLS,
        y: (row + 0.5) / ROWS,
        beat: beats[i],
        seed: i,
        strength: (1 - protection[i]) * (boundary || delta > 0.4 ? 1 : 0.79),
        tone,
      });
    }
  }
  return cells;
}

export function createTeloborosArmorMorph(doc: Document) {
  const layer = doc.createElement("canvas");
  const merged = doc.createElement("canvas");
  const mask = doc.createElement("canvas");
  mask.width = COLS;
  mask.height = ROWS;
  const composite = merged.getContext("2d");
  const paint = layer.getContext("2d");
  const brush = mask.getContext("2d", { willReadFrequently: true });
  if (!paint || !brush || !composite) return null;
  const timing = (timingField ??= buildTimingField());
  const pixels = brush.createImageData(COLS, ROWS);
  const gaps = new Float32Array(timing.beats.length);
  let cells: DispersalCell[] = [];
  let maxSource: CanvasImageSource | null = null;
  let ultraSource: CanvasImageSource | null = null;
  function sample(art: CanvasImageSource) {
    brush!.clearRect(0, 0, COLS, ROWS);
    brush!.drawImage(art, 0, 0, COLS, ROWS);
    return brush!.getImageData(0, 0, COLS, ROWS).data;
  }

  return {
    draw(
      ctx: CanvasRenderingContext2D,
      max: CanvasImageSource,
      ultra: CanvasImageSource,
      width: number,
      height: number,
      progress: number,
    ) {
      if (width <= 0 || height <= 0) return;
      if (progress <= timing.start || progress >= timing.end) {
        ctx.drawImage(progress <= timing.start ? max : ultra, 0, 0, width, height);
        return;
      }
      if (maxSource !== max || ultraSource !== ultra) {
        gaps.fill(0);
        try {
          cells = sampleCells(sample(max), sample(ultra), gaps, timing);
        } catch {
          // An unreadable source can still be drawn. Keep the registered local
          // change and allow the playhead to finish on the exact original.
          cells = [];
          mask.width = COLS;
        }
        maxSource = max;
        ultraSource = ultra;
      }
      const scale = Math.min(1, 640 / width, 960 / height);
      const w = Math.max(1, Math.round(width * scale)),
        h = Math.max(1, Math.round(height * scale));
      if (layer.width !== w || layer.height !== h) {
        layer.width = merged.width = w;
        layer.height = merged.height = h;
      }
      composite.clearRect(0, 0, w, h);
      composite.globalCompositeOperation = "lighter";
      for (const incoming of [false, true]) {
        for (let i = 0; i < timing.beats.length; i++) {
          const age = progress - timing.beats[i];
          // An eroded seam opens just behind the outgoing cells. Keep the
          // central hardware solid and land the incoming art under the seam.
          const gap = gaps[i];
          const t = smooth(-0.016, 0.016, age + (incoming ? -gap : gap));
          pixels.data[i * 4 + 3] = Math.round(255 * (incoming ? t : 1 - t));
        }
        brush.putImageData(pixels, 0, 0);
        paint.clearRect(0, 0, w, h);
        paint.drawImage(incoming ? ultra : max, 0, 0, w, h);
        paint.globalCompositeOperation = "destination-in";
        paint.drawImage(mask, 0, 0, w, h);
        paint.globalCompositeOperation = "source-over";
        composite.drawImage(layer, 0, 0);
      }
      ctx.drawImage(merged, 0, 0, width, height);
      drawDispersalCells(ctx, cells, width, height, progress);
    },
    dispose() {
      maxSource = ultraSource = null;
      cells = [];
      mask.width = mask.height = layer.width = layer.height = merged.width = merged.height = 0;
    },
  };
}
