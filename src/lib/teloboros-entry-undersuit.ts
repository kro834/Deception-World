// The entry wears the original bodysuit until the neighbouring armour seats.
// Its two paintings have different poses at the hands, shins and boots. Only
// alpha protruding beyond the armour changes; keep the original RGB and all
// silhouette detail inside the finished suit.
import { NANITE_SKIN, NANITE_SKIN_GROUP_BEAT, naniteSkinTimeline } from "./nanite-skin.ts";
import { ASSEMBLY_BEATS } from "./rexonance-resonance.js";

import { TELOBOROS_RX_PIECES } from "./teloboros-rx-suit.ts";

type Field = {
  readonly width: number;
  readonly height: number;
  readonly time: Float32Array;
  readonly region?: Uint8Array;
};

export function* prepareTeloborosEntryUndersuit(
  document: Document,
  undersuit: CanvasImageSource,
  armour: CanvasImageSource,
  size: { readonly width: number; readonly height: number },
  field: Field,
  atlas?: CanvasImageSource | null,
) {
  const { width, height } = size;
  const canvas = Object.assign(document.createElement("canvas"), { width, height });
  let draw: ((progress: number) => CanvasImageSource) | null = null;
  try {
    draw = yield* fitWearer(canvas, undersuit, armour, field, atlas);
    return {
      undersuitAt(progress: number) {
        return draw?.(progress) ?? undersuit;
      },
      release() {
        draw = null;
        canvas.width = canvas.height = 0;
      },
    };
  } finally {
    if (!draw) canvas.width = canvas.height = 0;
  }
}

function* fitWearer(
  canvas: HTMLCanvasElement,
  undersuit: CanvasImageSource,
  armour: CanvasImageSource,
  field: Field,
  atlas?: CanvasImageSource | null,
) {
  const { width, height } = canvas;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return () => undersuit;
  const simple = naniteSkinTimeline(ASSEMBLY_BEATS);
  let target: Uint8ClampedArray;
  let image: ImageData;
  try {
    context.drawImage(armour, 0, 0, width, height);
    target = context.getImageData(0, 0, width, height).data;
    context.clearRect(0, 0, width, height);
    context.drawImage(undersuit, 0, 0, width, height);
    image = context.getImageData(0, 0, width, height);
  } catch {
    // If readback is unavailable the skin itself fades in as one image.
    // Draw its matching silhouette using compositing alone.
    let previous = -1;
    return (progress: number) => {
      const u = Math.max(
        0,
        Math.min(1, (progress - simple.body[0]) / (simple.helm[1] - simple.body[0])),
      );
      if (u === 0) return undersuit;
      if (u === previous) return canvas;
      context.clearRect(0, 0, width, height);
      context.globalCompositeOperation = "source-over";
      context.globalAlpha = 1 - u * u * (3 - 2 * u);
      context.fillRect(0, 0, width, height);
      context.globalAlpha = 1;
      context.drawImage(armour, 0, 0, width, height);
      context.globalCompositeOperation = "source-in";
      context.drawImage(undersuit, 0, 0, width, height);
      context.globalCompositeOperation = "source-over";
      previous = u;
      return canvas;
    };
  }
  yield;

  // Extend the existing arrival field into transparent areas from their
  // closest suit cell. This includes toes below a boot and hands beside a
  // gauntlet even where the paintings have no horizontal overlap.
  const times = field.time.slice();
  const hasField = times.some(Number.isFinite);
  yield* extendArrival(times, field.width);

  if (atlas) {
    // These windows separate the bare hands from the thighs in the source
    // pose. Fingers extend 49 px below the closed fists. Below the knees
    // each half contains a single shin and boot.
    const limbs = [
      { prefix: "arm-l-", group: "arms", x: 120, y: 431, w: 101, h: 140 },
      { prefix: "arm-r-", group: "arms", x: 480, y: 431, w: 102, h: 140 },
      { prefix: "leg-l-", group: "legs", x: 0, y: 666, w: 346, h: height - 666 },
      { prefix: "leg-r-", group: "legs", x: 346, y: 666, w: width - 346, h: height - 666 },
    ];
    for (const limb of limbs) {
      context.clearRect(0, 0, width, height);
      for (const p of TELOBOROS_RX_PIECES) {
        if (p.id.startsWith(limb.prefix))
          context.drawImage(atlas, p.ax, p.ay, p.w, p.h, p.x, p.y, p.w, p.h);
      }
      const matte = context.getImageData(limb.x, limb.y, limb.w, limb.h).data;
      const grid = NANITE_SKIN.grid;
      const left = Math.ceil(limb.x / grid),
        top = Math.ceil(limb.y / grid);
      const cols = Math.ceil((limb.x + limb.w) / grid) - left;
      const rows = Math.ceil((limb.y + limb.h) / grid) - top;
      const local = new Float32Array(cols * rows).fill(NaN);
      for (let y = 0; y < limb.h; y++) {
        for (let x = 0; x < limb.w; x++) {
          const ax = limb.x + x,
            ay = limb.y + y;
          const i = (ay * width + ax) * 4 + 3;
          const plate = matte[(y * limb.w + x) * 4 + 3];
          target[i] = Math.min(target[i], plate);
          if (plate < 128 || ax % grid || ay % grid || !hasField) continue;
          const cell = (ay / grid) * field.width + ax / grid;
          if (field.region && field.region[cell] !== NANITE_SKIN_GROUP_BEAT[limb.group]) continue;
          local[(ay / grid - top) * cols + ax / grid - left] = field.time[cell];
        }
      }
      if (hasField && local.some(Number.isFinite)) {
        yield* extendArrival(local, cols);
        for (let y = 0; y < rows; y++)
          times.set(local.subarray(y * cols, (y + 1) * cols), (y + top) * field.width + left);
      }
      yield;
    }
    // Outside the first dirty rectangle the pristine image must still stand.
    context.clearRect(0, 0, width, height);
    context.drawImage(undersuit, 0, 0, width, height);
  }

  const indices: number[] = [];
  const alpha: number[] = [];
  const closed: number[] = [];
  const at: number[] = [];
  // An empty field uses plainNaniteSkin's whole-suit fade.
  const duration = hasField ? NANITE_SKIN.front.click : simple.helm[1] - simple.body[0];
  let first = Infinity;
  let last = -Infinity;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const pixel = y * width + x;
      const a = pixel * 4 + 3;
      if (image.data[a] <= target[a]) continue;
      const cell =
        Math.floor(y / NANITE_SKIN.grid) * field.width + Math.floor(x / NANITE_SKIN.grid);
      const time = hasField ? times[cell] + NANITE_SKIN.front.lag : simple.body[0];
      first = Math.min(first, time);
      last = Math.max(last, time + duration);
      indices.push(pixel);
      alpha.push(image.data[a]);
      closed.push(target[a]);
      at.push(time);
    }
    if ((y & 127) === 127) yield;
  }

  // Bin just the protruding pixels by arrival. A frame only revisits bins
  // traversed since the previous draw, also when the playhead moves back.
  const buckets: number[][] = Array.from({ length: 128 }, () => []);
  const bucket = (q: number) =>
    Math.min(buckets.length - 1, Math.max(0, Math.floor(q * buckets.length)));
  for (let k = 0; k < at.length; k++) buckets[bucket(at[k])].push(k);
  let previous = 0;
  return (progress: number): CanvasImageSource => {
    if (progress <= first) return undersuit;
    progress = Math.min(last, progress);
    if (progress === previous) return canvas;
    let left = width,
      top = height,
      right = -1,
      bottom = -1;
    const from = bucket(Math.min(previous, progress) - duration);
    const to = bucket(Math.max(previous, progress));
    for (let b = from; b <= to; b++) {
      for (const k of buckets[b]) {
        const u = Math.max(0, Math.min(1, (progress - at[k]) / duration));
        const value = Math.round(alpha[k] + (closed[k] - alpha[k]) * u * u * (3 - 2 * u));
        const pixel = indices[k];
        const a = pixel * 4 + 3;
        if (image.data[a] === value) continue;
        image.data[a] = value;
        const x = pixel % width;
        const y = Math.floor(pixel / width);
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
    }
    previous = progress;
    if (right >= left)
      context.putImageData(image, 0, 0, left, top, right - left + 1, bottom - top + 1);
    return canvas;
  };
}

function* extendArrival(times: Float32Array, width: number) {
  const queue = new Int32Array(times.length);
  let end = 0;
  for (let i = 0; i < times.length; i++) if (Number.isFinite(times[i])) queue[end++] = i;

  const visit = (next: number, time: number) => {
    if (Number.isFinite(times[next])) return;
    times[next] = time;
    queue[end++] = next;
  };
  for (let head = 0; head < end; head++) {
    const i = queue[head];
    const x = i % width;
    const t = times[i];
    if (x > 0) visit(i - 1, t);
    if (x + 1 < width) visit(i + 1, t);
    if (i >= width) visit(i - width, t);
    if (i + width < times.length) visit(i + width, t);
    if ((head & 32767) === 32767) yield;
  }
}
