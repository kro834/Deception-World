// Ultra's stars seat the original painting at their landing sites. The same
// local clock removes the underlying hand/boot silhouette, including holes.
import { sampleUltraTargets, ultraStarSprites, ULTRA_STAR_TONES } from "./teloboros-ultra-stars.ts";

const ULTRA_TRAIL_TONES = ULTRA_STAR_TONES.map(([r, g, b]) => `rgba(${r},${g},${b},0.52)`);
const clamp = (n: number) => Math.min(1, Math.max(0, n));
const smooth = (n: number) => {
  const t = clamp(n);
  return t * t * (3 - 2 * t);
};
const noise = (i: number) => {
  const n = Math.sin(i * 12.9898 + 3) * 43758.5453;
  return n - Math.floor(n);
};

function seat(x: number, y: number, cx: number, cy: number) {
  const side = Math.abs(x - cx);
  const reach = Math.hypot(side * 1.65, (y - cy) * 0.99);
  const helmet = (1 - smooth((side - 0.065) / 0.055)) * (1 - smooth((y - 0.135) / 0.045));
  // The buckle switches intact. The detached bits and tail seat after the
  // chest and gauntlets, with the crown closing the constellation.
  const belt =
    (1 - smooth((side - 0.13) / 0.03)) * (1 - smooth((Math.abs(y - 0.384) - 0.04) / 0.018));
  const sweep = 0.14 + Math.min(0.56, reach * 0.84) + 0.018 * Math.sin(y * 66 + side * 22);
  const body = sweep + (0.45 - sweep) * belt;
  return body + (0.76 - body) * helmet;
}

export function createUltraAssembly(
  doc: Document,
  size: { width: number; height: number },
  core: readonly [number, number],
  coarse: boolean,
) {
  const { width: w, height: h } = size;
  const cx = core[0] / w,
    cy = core[1] / h;
  const cols = coarse ? 80 : 112;
  const rows = Math.round((cols * h) / w);
  const mask = Object.assign(doc.createElement("canvas"), { width: cols, height: rows });
  const plate = Object.assign(doc.createElement("canvas"), { width: w, height: h });
  const brush = mask.getContext("2d", { willReadFrequently: true });
  const paint = plate.getContext("2d");
  const pixels = brush?.createImageData(cols, rows);
  const beats = new Float32Array(cols * rows);
  for (let i = 0; i < beats.length; i++) {
    beats[i] = seat(((i % cols) + 0.5) / cols, (Math.floor(i / cols) + 0.5) / rows, cx, cy);
  }
  const count = coarse ? 76 : 150;
  const { sheet, bloom } = ultraStarSprites(doc);
  const sprite = sheet.height;
  let source: CanvasImageSource | null = null;
  let flights: {
    x: number;
    y: number;
    beat: number;
    start: number;
    angle: number;
    radius: number;
    tone: number;
    size: number;
  }[] = [];
  function register(art: CanvasImageSource) {
    source = art;
    if (!brush) return;
    brush.clearRect(0, 0, cols, rows);
    brush.drawImage(art, 0, 0, cols, rows);
    let target;
    try {
      target = sampleUltraTargets(brush.getImageData(0, 0, cols, rows).data, cols, rows, count, [
        cx,
        cy,
      ]);
    } catch {
      return;
    }
    flights = Array.from({ length: count }, (_, i) => {
      const x = target.x[i],
        y = target.y[i];
      const beat = seat(x, y, cx, cy) + noise(i) * 0.05;
      return {
        x: x * w,
        y: y * h,
        beat,
        start: Math.max(-0.09, beat - 0.18 - noise(i + 4) * 0.22),
        angle: noise(i + 11) * Math.PI * 2,
        radius: w * (0.42 + noise(i + 17) * 0.54),
        tone: i % ULTRA_STAR_TONES.length,
        size: w * (0.008 + noise(i + 23) * 0.016),
      };
    });
  }
  return {
    draw(
      ctx: CanvasRenderingContext2D,
      p: number,
      under: CanvasImageSource,
      driver: CanvasImageSource | null,
      art: CanvasImageSource | null,
    ) {
      if (p >= 0.9 && art) {
        ctx.drawImage(art, 0, 0, w, h);
        return;
      }
      ctx.drawImage(under, 0, 0, w, h);
      if (driver) ctx.drawImage(driver, 0, 0, w, h);
      if (!art) return;
      if (art !== source) register(art);
      // Before the first landing, only the wearer, driver and stars are visible.
      if (p >= 0.1 && brush && paint && pixels) {
        for (let i = 0; i < beats.length; i++)
          pixels.data[i * 4 + 3] = 255 * smooth((p - beats[i]) / 0.075);
        brush.putImageData(pixels, 0, 0);
        ctx.globalCompositeOperation = "destination-out";
        ctx.drawImage(mask, 0, 0, w, h);
        paint.globalCompositeOperation = "copy";
        paint.drawImage(art, 0, 0, w, h);
        paint.globalCompositeOperation = "destination-in";
        paint.drawImage(mask, 0, 0, w, h);
        ctx.globalCompositeOperation = "source-over";
        ctx.drawImage(plate, 0, 0);
      } else if (p >= 0.1) {
        ctx.clearRect(0, 0, w, h);
        const t = smooth(p / 0.83);
        ctx.globalAlpha = 1 - t;
        ctx.drawImage(under, 0, 0, w, h);
        if (driver) ctx.drawImage(driver, 0, 0, w, h);
        ctx.globalAlpha = t;
        ctx.drawImage(art, 0, 0, w, h);
      }
      ctx.globalCompositeOperation = "lighter";
      for (const star of flights) {
        if (p < star.start || p > star.beat + 0.08) continue;
        const t = smooth((p - star.start) / (star.beat - star.start));
        const tail = 1 - t;
        const theta = star.angle + t * 3.9;
        const x = core[0] + (star.x - core[0]) * t + Math.cos(theta) * star.radius * tail;
        const y = core[1] + (star.y - core[1]) * t + Math.sin(theta) * star.radius * tail;
        const landed = smooth((p - star.beat) / 0.08);
        ctx.globalAlpha = (0.28 + 0.72 * t) * (1 - landed) * smooth((p - star.start) / 0.04);
        // A short tangent trails each travelling star. The four-point landing
        // glint remains sharp and the trails stop at the suit's surface.
        if (!coarse && t > 0.04 && t < 0.98) {
          const back = Math.max(0, t - 0.018);
          const prev = star.angle + back * 3.9;
          ctx.strokeStyle = ULTRA_TRAIL_TONES[star.tone];
          ctx.lineWidth = star.size * 0.1;
          ctx.beginPath();
          ctx.moveTo(
            core[0] + (star.x - core[0]) * back + Math.cos(prev) * star.radius * (1 - back),
            core[1] + (star.y - core[1]) * back + Math.sin(prev) * star.radius * (1 - back),
          );
          ctx.lineTo(x, y);
          ctx.stroke();
        }
        const d = star.size * (1 + t * 0.6);
        ctx.drawImage(sheet, star.tone * sprite, 0, sprite, sprite, x - d / 2, y - d / 2, d, d);
      }
      const ignition = smooth((p - 0.08) / 0.12) * (1 - smooth((p - 0.2) / 0.18));
      if (ignition > 0) {
        const d = w * (0.16 + ignition * 0.16);
        ctx.globalAlpha = ignition * 0.53;
        ctx.drawImage(bloom, core[0] - d / 2, core[1] - d / 2, d, d);
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
    },
    dispose() {
      mask.width = mask.height = plate.width = plate.height = 0;
      flights = [];
      source = null;
    },
  };
}
