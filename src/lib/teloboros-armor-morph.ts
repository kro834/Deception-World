/** Registered landmarks of the approved 1024 × 1536 full-body artwork.
 * Each row maps the same feature in both forms, from the horn tips and
 * shoulder blades down to the belt, gauntlets, knees and boots. */
const WIDTH = 1024;
const HEIGHT = 1536;
type Point = readonly [number, number];
type Row = readonly [maxY: number, ultraY: number, maxX: readonly number[], ultraX: readonly number[], start: number, end: number];

const edge = [0, 136, 356, 512, 670, 888, WIDTH];
const rows: readonly Row[] = [
  [0, 0, edge, edge, 0.53, 0.86],
  [36, 46, [0, 125, 422, 512, 600, 875, WIDTH], [0, 165, 455, 512, 567, 859, WIDTH], 0.53, 0.86],
  [204, 172, [0, 237, 423, 512, 602, 781, WIDTH], [0, 190, 427, 512, 597, 835, WIDTH], 0.48, 0.8],
  [336, 322, [0, 153, 355, 512, 668, 849, WIDTH], [0, 98, 355, 512, 669, 928, WIDTH], 0.2, 0.64],
  [415, 373, [0, 148, 353, 532, 674, 846, WIDTH], [0, 127, 348, 519, 678, 904, WIDTH], 0.05, 0.51],
  [633, 597, [0, 68, 350, 518, 675, 956, WIDTH], [0, 48, 375, 512, 649, 977, WIDTH], 0.17, 0.63],
  [828, 750, [0, 95, 264, 511, 761, 932, WIDTH], [0, 45, 247, 512, 774, 976, WIDTH], 0.32, 0.76],
  [1052, 1004, [0, 150, 385, 512, 635, 869, WIDTH], [0, 123, 394, 512, 630, 902, WIDTH], 0.45, 0.88],
  [1460, 1452, [0, 136, 325, 512, 700, 888, WIDTH], [0, 156, 346, 512, 677, 868, WIDTH], 0.57, 0.96],
  [HEIGHT, HEIGHT, edge, edge, 0.57, 0.96],
];

const clamp = (n: number) => Math.max(0, Math.min(1, n));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (a: number, b: number, n: number) => {
  const t = clamp((n - a) / (b - a));
  return t * t * (3 - 2 * t);
};

const columns = edge.length;
const textureCenters = rows.map(([, , , , start, end]) => (start + end) / 2);
const maxPoints: Point[] = rows.flatMap(([y, , xs]) => xs.map((x) => [x, y] as const));
const ultraPoints: Point[] = rows.flatMap(([, y, , xs]) => xs.map((x) => [x, y] as const));
type Tri = readonly [number, number, number];
const triangles: Tri[] = [];
for (let row = 0; row < rows.length - 1; row++) {
  for (let col = 0; col < columns - 1; col++) {
    const i = row * columns + col;
    triangles.push([i, i + 1, i + columns + 1], [i, i + columns + 1, i + columns]);
  }
}

function textureMap(points: Point[], [a, b, c]: Tri) {
  const [x, y] = points[a];
  const ux = points[b][0] - x;
  const uy = points[b][1] - y;
  const vx = points[c][0] - x;
  const vy = points[c][1] - y;
  const area = ux * vy - uy * vx;
  return { x, y, u0: vy / area, u1: -uy / area, v0: -vx / area, v1: ux / area };
}

const maps = triangles.map((triangle) => ({
  triangle,
  max: textureMap(maxPoints, triangle),
  ultra: textureMap(ultraPoints, triangle),
}));

/** Both sources are registered to a single moving mesh. Blending only after
 * warping keeps each plate on one silhouette as it changes length or shape. */
export function createTeloborosArmorMorph(doc: Document) {
  const base = doc.createElement("canvas");
  const incoming = doc.createElement("canvas");
  const silhouette = doc.createElement("canvas");
  const first = base.getContext("2d");
  const second = incoming.getContext("2d");
  const alpha = silhouette.getContext("2d");
  if (!first || !second || !alpha) return null;

  const xs = new Float64Array(maxPoints.length);
  const ys = new Float64Array(maxPoints.length);
  const maskRows = new Float64Array((rows.length - 1) * 4 + 1);
  const maskAlpha = new Float64Array(maskRows.length);

  function warp(ctx: CanvasRenderingContext2D, art: CanvasImageSource, kind: "max" | "ultra") {
    for (const { triangle, [kind]: map } of maps) {
      const [a, b, c] = triangle;
      const x = xs[a];
      const y = ys[a];
      const ux = xs[b] - x;
      const uy = ys[b] - y;
      const vx = xs[c] - x;
      const vy = ys[c] - y;
      const a0 = ux * map.u0 + vx * map.u1;
      const b0 = uy * map.u0 + vy * map.u1;
      const c0 = ux * map.v0 + vx * map.v1;
      const d0 = uy * map.v0 + vy * map.v1;
      // About half a pixel of overlap prevents dark seams from independently
      // antialiased triangle edges. The source artwork still supplies the alpha.
      const centerX = (x + xs[b] + xs[c]) / 3;
      const centerY = (y + ys[b] + ys[c]) / 3;
      ctx.save();
      ctx.beginPath();
      for (const i of triangle) {
        const dx = xs[i] - centerX;
        const dy = ys[i] - centerY;
        const outset = 0.7 / Math.max(1, Math.hypot(dx, dy));
        const px = xs[i] + dx * outset;
        const py = ys[i] + dy * outset;
        if (i === a) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.clip();
      ctx.setTransform(a0, b0, c0, d0, x - a0 * map.x - c0 * map.y, y - b0 * map.x - d0 * map.y);
      ctx.drawImage(art, 0, 0, WIDTH, HEIGHT);
      ctx.restore();
    }
  }

  function mask(ctx: CanvasRenderingContext2D, opacity: CanvasRenderingContext2D, width: number, height: number, sides: number, invert: boolean) {
    const gradient = opacity.createLinearGradient(0, 0, 0, height);
    for (let i = 0; i < maskRows.length; i++) {
      const amount = invert ? 1 - maskAlpha[i] : maskAlpha[i];
      gradient.addColorStop(maskRows[i], `rgba(0,0,0,${amount})`);
    }
    opacity.clearRect(0, 0, width, height);
    opacity.globalCompositeOperation = "source-over";
    opacity.fillStyle = gradient;
    opacity.fillRect(0, 0, width, height);
    // The long floating ribbons span several body plates. Fade them as one
    // silhouette at the sides so a chest or leg seam cannot cut across them.
    const body = opacity.createLinearGradient(0, 0, width, 0);
    const ribbons = opacity.createLinearGradient(0, 0, width, 0);
    const sidesAlpha = invert ? 1 - sides : sides;
    for (const [position, weight] of [[0.15, 0], [0.29, 1], [0.71, 1], [0.85, 0]]) {
      body.addColorStop(position, `rgba(0,0,0,${weight})`);
      ribbons.addColorStop(position, `rgba(0,0,0,${(1 - weight) * sidesAlpha})`);
    }
    opacity.globalCompositeOperation = "destination-in";
    opacity.fillStyle = body;
    opacity.fillRect(0, 0, width, height);
    opacity.globalCompositeOperation = "lighter";
    opacity.fillStyle = ribbons;
    opacity.fillRect(0, 0, width, height);
    ctx.globalCompositeOperation = "destination-in";
    ctx.drawImage(silhouette, 0, 0);
    ctx.globalCompositeOperation = "source-over";
  }

  return {
    draw(ctx: CanvasRenderingContext2D, max: CanvasImageSource, ultra: CanvasImageSource, width: number, height: number, progress: number) {
      if (width <= 0 || height <= 0) return;
      if (progress <= 0 || progress >= 1) {
        ctx.drawImage(progress <= 0 ? max : ultra, 0, 0, width, height);
        return;
      }
      const scale = Math.min(1, 640 / width, 960 / height);
      const w = Math.max(1, Math.round(width * scale));
      const h = Math.max(1, Math.round(height * scale));
      if (base.width !== w || base.height !== h) {
        base.width = incoming.width = silhouette.width = w;
        base.height = incoming.height = silhouette.height = h;
      }
      first.clearRect(0, 0, w, h);
      second.clearRect(0, 0, w, h);
      for (let row = 0; row < rows.length; row++) {
        const [y0, y1, x0, x1, start, end] = rows[row];
        const position = ease(start - 0.04, end + 0.04, progress);
        const y = mix(y0, y1, position) * h / HEIGHT;
        for (let col = 0; col < columns; col++) {
          const i = row * columns + col;
          xs[i] = mix(x0[col], x1[col], position) * w / WIDTH;
          ys[i] = y;
        }
      }
      // The texture follows each moving plate with a brief local handover.
      // Intermediate stops keep the seam moving along a plate instead of
      // holding both silhouettes at half opacity across an entire row.
      for (let i = 0; i < maskRows.length; i++) {
        const row = Math.min(rows.length - 2, Math.floor(i / 4));
        const fraction = i / 4 - row;
        const center = mix(textureCenters[row], textureCenters[row + 1], fraction);
        maskRows[i] = clamp(mix(ys[row * columns], ys[(row + 1) * columns], fraction) / h);
        maskAlpha[i] = ease(center - 0.062, center + 0.062, progress);
      }
      warp(first, max, "max");
      warp(second, ultra, "ultra");
      const sides = ease(0.36, 0.67, progress);
      mask(first, alpha, w, h, sides, true);
      mask(second, alpha, w, h, sides, false);
      first.globalCompositeOperation = "lighter";
      first.drawImage(incoming, 0, 0);
      first.globalCompositeOperation = "source-over";
      ctx.drawImage(base, 0, 0, width, height);
    },
    dispose() {
      base.width = base.height = incoming.width = incoming.height = silhouette.width = silhouette.height = 0;
    },
  };
}
