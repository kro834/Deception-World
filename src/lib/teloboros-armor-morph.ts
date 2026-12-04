/** Mesh coordinates follow the original 1024 × 1536 sheets. Separate columns
 * track the ribbons, shoulder/gauntlet, collar and crown on each side. */
const WIDTH = 1024;
const HEIGHT = 1536;
type Point = readonly [number, number];
type Row = readonly [number, number, readonly number[], readonly number[], number];
const edge = [0, 85, 195, 335, 428, 512];
const rows: readonly Row[] = [
  [0, 0, [0, 85, 195, 335, 417, 512], [0, 85, 195, 335, 458, 512], 0.69],
  [34, 42, [0, 100, 218, 330, 422, 512], [0, 90, 205, 350, 456, 512], 0.67],
  [153, 135, [0, 105, 210, 331, 429, 512], [0, 79, 186, 322, 424, 512], 0.63],
  [208, 175, [0, 126, 238, 337, 448, 512], [0, 78, 188, 324, 442, 512], 0.54],
  [336, 322, [0, 103, 155, 356, 422, 512], [0, 62, 100, 355, 423, 512], 0.3],
  [415, 373, [0, 102, 167, 339, 435, 512], [0, 60, 135, 336, 445, 512], 0.17],
  [540, 495, [0, 93, 187, 271, 403, 512], [0, 98, 196, 268, 381, 512], 0.28],
  [636, 597, [0, 85, 190, 260, 369, 512], [0, 61, 143, 246, 371, 512], 0.34],
  [747, 710, [0, 124, 164, 268, 358, 512], [0, 72, 155, 232, 340, 512], 0.42],
  [844, 790, [0, 96, 225, 293, 425, 512], [0, 45, 154, 275, 401, 512], 0.48],
  [975, 915, [0, 100, 209, 279, 398, 512], [0, 164, 222, 315, 395, 512], 0.55],
  [1052, 1004, [0, 144, 201, 266, 386, 512], [0, 127, 209, 324, 395, 512], 0.6],
  [1240, 1300, [0, 184, 235, 309, 364, 512], [0, 96, 228, 306, 365, 512], 0.68],
  [1458, 1452, [0, 176, 230, 292, 371, 512], [0, 199, 245, 301, 371, 512], 0.76],
  [HEIGHT, HEIGHT, edge, edge, 0.83],
];
const clamp = (x: number) => Math.max(0, Math.min(1, x));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
function smooth(a: number, b: number, t: number) {
  const u = clamp((t - a) / (b - a));
  return u * u * (3 - 2 * u);
}
const columns = edge.length * 2 - 1;
const maxPoints: Point[] = [];
const ultraPoints: Point[] = [];
const temporal: number[] = [];
const sweepX: number[] = [];
const sweepY: number[] = [];
for (const [maxY, ultraY, maxX, ultraX, beat] of rows) {
  for (let column = 0; column < columns; column++) {
    const j = Math.min(column, columns - 1 - column);
    const side = column < edge.length - 1 ? -1 : 1;
    const x = side < 0 ? maxX[j] : WIDTH - maxX[j];
    const tx = side < 0 ? ultraX[j] : WIDTH - ultraX[j];
    maxPoints.push([x, maxY]);
    ultraPoints.push([tx, ultraY]);
    // Shoulder blades unfurl about their round socket. The crests telescope
    // upward after the visor closes. The free banners swing outside the fists
    // and swing back into their long Ultra silhouette.
    const shoulder = Math.max(0, 1 - Math.abs(maxY - 300) / 210);
    const crown = smooth(0, 34, maxY) * Math.max(0, 1 - maxY / 245);
    const ribbon = smooth(390, 710, maxY) * (1 - smooth(1210, 1510, maxY));
    const blade = j === 2 ? 1 : j === 1 ? 0.78 : 0;
    const free = j === 1 ? 1 : j === 2 ? 0.55 : 0;
    sweepX.push(side * (blade * shoulder * 48 + (j === 4 ? 29 * crown : 0) + free * ribbon * 24));
    sweepY.push(-blade * shoulder * 52 + (j === 4 ? crown * 32 : 0) + free * ribbon * 36);
    // The colour handoff travels along the blades from socket to tip, and
    // around the ribbon arcs. Adjacent pieces never share a horizontal wipe.
    const delay = [0.115, 0.095, 0.053, -0.013, -0.032, -0.065][j];
    temporal.push(beat + delay + (side < 0 ? 0 : 0.012) * (1 - j / 5));
  }
}

// Spatial handoff is evaluated independently of the mechanical hinge angles.
// Along each free banner the whole strand changes on one beat, while the
// core, shoulder sockets, head and knees each have their own shallow front.
const MASK_W = 80;
const MASK_H = 120;
const starts = new Float32Array(MASK_W * MASK_H);
const spans = new Float32Array(starts.length);
for (let y = 0; y < MASK_H; y++) {
  for (let x = 0; x < MASK_W; x++) {
    const dx = Math.abs((x + 0.5) / MASK_W - 0.5);
    const fy = (y + 0.5) / MASK_H;
    const dy = fy - 0.26;
    const reach = Math.hypot(dx * 2.5, dy * (dy < 0 ? 2.5 : 1.35));
    const peripheral = smooth(0.15, 0.235, dx) * smooth(0.22, 0.36, fy);
    // Both tips belong to the physical crown. Seat them with the visor so a
    // radial texture front cannot leave isolated arcs above the helmet.
    const crown = (1 - smooth(0.11, 0.155, dx)) * (1 - smooth(0.11, 0.175, fy));
    const shoulder = (1 - smooth(0.043, 0.104, Math.abs(fy - 0.211))) * smooth(0.065, 0.12, dx);
    const belt = (1 - smooth(0.02, 0.046, Math.abs(fy - 0.4))) * (1 - smooth(0.145, 0.2, dx));
    // Light crosses the shoulder fan along the blade and the belt along its
    // bezel. The short local blend leaves one readable plate at a time.
    const bodyTime = mix(0.3 + 0.39 * Math.min(1, reach), 0.49, peripheral);
    const shoulderTime = mix(bodyTime, 0.365 + 0.13 * smooth(0.15, 0.42, dx), shoulder);
    const beltTime = mix(shoulderTime, 0.36 + 0.105 * smooth(0.015, 0.153, dx), belt);
    const center = mix(beltTime, 0.55, crown);
    const bodyRadius = mix(0.073, 0.034, peripheral);
    const radius = mix(mix(mix(bodyRadius, 0.032, shoulder), 0.028, belt), 0.03, crown);
    const index = y * MASK_W + x;
    starts[index] = center - radius;
    spans[index] = 1 / (2 * radius);
  }
}

type Tri = readonly [number, number, number];
type Map2D = ReturnType<typeof textureMap>;
function textureMap(points: Point[], [a, b, c]: Tri) {
  const [x, y] = points[a];
  const ux = points[b][0] - x;
  const uy = points[b][1] - y;
  const vx = points[c][0] - x;
  const vy = points[c][1] - y;
  const area = ux * vy - uy * vx;
  return { x, y, u0: vy / area, u1: -uy / area, v0: -vx / area, v1: ux / area };
}
const faces: { tri: Tri; max: Map2D; ultra: Map2D; first: number; last: number }[] = [];
function add(tri: Tri) {
  const [a, b, c] = tri;
  // Include the overshoot on both sides and all cells under a face.
  const vertices = [
    maxPoints[a],
    maxPoints[b],
    maxPoints[c],
    ultraPoints[a],
    ultraPoints[b],
    ultraPoints[c],
  ];
  const lowX = Math.floor(
    clamp((Math.min(...vertices.map((p) => p[0])) - 125) / WIDTH) * (MASK_W - 1),
  );
  const highX = Math.ceil(
    clamp((Math.max(...vertices.map((p) => p[0])) + 125) / WIDTH) * (MASK_W - 1),
  );
  const lowY = Math.floor(
    clamp((Math.min(...vertices.map((p) => p[1])) - 110) / HEIGHT) * (MASK_H - 1),
  );
  const highY = Math.ceil(
    clamp((Math.max(...vertices.map((p) => p[1])) + 110) / HEIGHT) * (MASK_H - 1),
  );
  let first = 1,
    last = 0;
  for (let y = lowY; y <= highY; y++) {
    for (let x = lowX; x <= highX; x++) {
      const i = y * MASK_W + x;
      first = Math.min(first, starts[i]);
      last = Math.max(last, starts[i] + 1 / spans[i]);
    }
  }
  faces.push({
    tri,
    max: textureMap(maxPoints, tri),
    ultra: textureMap(ultraPoints, tri),
    first,
    last,
  });
}
// A shoulder socket is circular even while the blades around it pivot.
// Keep a small ring of material tied to its moving centre. The visor and
// the belt's reactor have their own supports by the same registration.
type Socket = { radius: number; scaleX: number; scaleY: number };
const sockets = new Map<number, Socket>([
  [4 * columns + 3, { radius: 46, scaleX: 0.91, scaleY: 0.91 }],
  [4 * columns + 7, { radius: 46, scaleX: 0.91, scaleY: 0.91 }],
  [2 * columns + 5, { radius: 36, scaleX: 0.94, scaleY: 1.02 }],
  [7 * columns + 5, { radius: 38, scaleX: 1.22, scaleY: 0.79 }],
]);
const supports = new Map<number, number>();
const gridVertices = maxPoints.length;
function support(center: number, neighbour: number, socket: Socket) {
  const key = center * gridVertices + neighbour;
  const found = supports.get(key);
  if (found !== undefined) return found;
  const [x, y] = maxPoints[center];
  const dx = maxPoints[neighbour][0] - x;
  const dy = maxPoints[neighbour][1] - y;
  const ratio = Math.min(0.56, socket.radius / Math.hypot(dx, dy));
  const i = maxPoints.length;
  maxPoints.push([x + dx * ratio, y + dy * ratio]);
  ultraPoints.push([
    ultraPoints[center][0] + dx * ratio * socket.scaleX,
    ultraPoints[center][1] + dy * ratio * socket.scaleY,
  ]);
  temporal.push(temporal[center]);
  sweepX.push(sweepX[center]);
  sweepY.push(sweepY[center]);
  supports.set(key, i);
  return i;
}
function register(triangle: Tri) {
  const index = triangle.findIndex((i) => sockets.has(i));
  if (index < 0) {
    add(triangle);
    return;
  }
  const center = triangle[index];
  const left = triangle[(index + 1) % 3],
    right = triangle[(index + 2) % 3];
  const socket = sockets.get(center)!;
  const a = support(center, left, socket),
    b = support(center, right, socket);
  add([center, a, b]);
  add([a, left, right]);
  add([a, right, b]);
}
for (let row = 0; row < rows.length - 1; row++) {
  for (let col = 0; col < columns - 1; col++) {
    const i = row * columns + col;
    // Mirror diagonals at the spine so that a pair of blades unfolds together.
    if (col < columns / 2 - 0.5) {
      register([i, i + 1, i + columns + 1]);
      register([i, i + columns + 1, i + columns]);
    } else {
      register([i, i + 1, i + columns]);
      register([i + 1, i + columns + 1, i + columns]);
    }
  }
}

// The freestanding tails have different numbers of loops in the two paintings.
// Keep each source's native curve as it retracts; forcing separate loop tips
// onto the same mesh creates hooks and needles when the Ultra texture lands.
function bannerWeight([x, y]: Point) {
  return smooth(0.18, 0.32, Math.abs(x / WIDTH - 0.5)) * smooth(0.24, 0.37, y / HEIGHT);
}
const maxBanners = maxPoints.map(bannerWeight);
const ultraBanners = ultraPoints.map(bannerWeight);
// These two detached bits and the loop of the tail belong to Max. The lower
// boundary of the tail follows the shoulder's actual foreground occlusion.
const ornaments: readonly {
  outline: readonly Point[];
  pivot: Point;
  seat: Point;
  end: number;
  turn: number;
}[] = [
  {
    outline: [
      [55, 0],
      [405, 0],
      [405, 94],
      [294, 94],
      [294, 187],
      [216, 187],
      [216, 216],
      [55, 216],
    ],
    pivot: [191, 101],
    seat: [352, 332],
    end: 0.39,
    turn: 1.45,
  },
  {
    outline: [
      [292, 80],
      [390, 80],
      [390, 190],
      [292, 190],
    ],
    pivot: [333, 138],
    seat: [352, 332],
    end: 0.34,
    turn: -1.2,
  },
  {
    outline: [
      [616, 0],
      [957, 0],
      [957, 379],
      [868, 379],
      [828, 323],
      [803, 285],
      [759, 268],
      [748, 260],
      [780, 190],
      [746, 201],
      [699, 223],
      [653, 250],
      [629, 271],
      [616, 264],
    ],
    pivot: [768, 174],
    seat: [671, 324],
    end: 0.48,
    turn: -0.73,
  },
];
function polygon(ctx: CanvasRenderingContext2D, points: readonly Point[], sx = 1, sy = 1) {
  ctx.beginPath();
  ctx.moveTo(points[0][0] * sx, points[0][1] * sy);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0] * sx, points[i][1] * sy);
  ctx.closePath();
}

/** Both forms follow the same articulated mesh. A narrow, feathered mask
 * changes the painted plates locally without slicing across the free banners. */
export function createTeloborosArmorMorph(doc: Document) {
  const base = doc.createElement("canvas");
  const incoming = doc.createElement("canvas");
  const body = doc.createElement("canvas");
  const first = base.getContext("2d");
  const second = incoming.getContext("2d");
  const clean = body.getContext("2d");
  const mask = doc.createElement("canvas");
  mask.width = MASK_W;
  mask.height = MASK_H;
  const opacity = mask.getContext("2d");
  if (!first || !second || !clean || !opacity) return null;
  const pixels = opacity.createImageData(MASK_W, MASK_H);

  const maxX = new Float64Array(maxPoints.length);
  const maxY = new Float64Array(maxPoints.length);
  const ultraX = new Float64Array(maxPoints.length);
  const ultraY = new Float64Array(maxPoints.length);

  let cached: CanvasImageSource | null = null;

  function prepareBody(art: CanvasImageSource) {
    if (cached === art) return;
    clean!.save();
    clean!.clearRect(0, 0, body.width, body.height);
    clean!.drawImage(art, 0, 0, body.width, body.height);
    for (const { outline } of ornaments) {
      clean!.save();
      polygon(clean!, outline, body.width / WIDTH, body.height / HEIGHT);
      clean!.clip();
      clean!.clearRect(0, 0, body.width, body.height);
      clean!.restore();
    }
    clean!.restore();
    cached = art;
  }

  function warp(
    ctx: CanvasRenderingContext2D,
    art: CanvasImageSource,
    kind: "max" | "ultra",
    progress: number,
  ) {
    const incomingSide = kind === "ultra";
    const xs = incomingSide ? ultraX : maxX,
      ys = incomingSide ? ultraY : maxY;
    for (const face of faces) {
      if (incomingSide ? progress < face.first : progress >= face.last) continue;
      const [a, b, c] = face.tri;
      const map = face[kind];
      const cx = (xs[a] + xs[b] + xs[c]) / 3;
      const cy = (ys[a] + ys[b] + ys[c]) / 3;
      ctx.save();
      ctx.beginPath();
      for (const i of face.tri) {
        const dx = xs[i] - cx,
          dy = ys[i] - cy;
        const outset = 0.75 / Math.max(1, Math.hypot(dx, dy));
        const x = xs[i] + dx * outset,
          y = ys[i] + dy * outset;
        if (i === a) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.clip();
      const ux = xs[b] - xs[a],
        uy = ys[b] - ys[a];
      const vx = xs[c] - xs[a],
        vy = ys[c] - ys[a];
      const aa = ux * map.u0 + vx * map.u1,
        bb = uy * map.u0 + vy * map.u1;
      const cc = ux * map.v0 + vx * map.v1,
        dd = uy * map.v0 + vy * map.v1;
      ctx.setTransform(
        aa,
        bb,
        cc,
        dd,
        xs[a] - aa * map.x - cc * map.y,
        ys[a] - bb * map.x - dd * map.y,
      );
      ctx.drawImage(art, 0, 0, WIDTH, HEIGHT);
      ctx.restore();
    }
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
      if (progress <= 0 || progress >= 1) {
        ctx.drawImage(progress <= 0 ? max : ultra, 0, 0, width, height);
        return;
      }
      const scale = Math.min(1, 640 / width, 960 / height);
      const w = Math.max(1, Math.round(width * scale)),
        h = Math.max(1, Math.round(height * scale));
      if (base.width !== w || base.height !== h) {
        base.width = incoming.width = body.width = w;
        base.height = incoming.height = body.height = h;
        cached = null;
      }
      prepareBody(max);
      first.clearRect(0, 0, w, h);
      second.clearRect(0, 0, w, h);
      const tuck = smooth(0.22, 0.49, progress) * (1 - smooth(0.49, 0.76, progress));
      for (let i = 0; i < maxX.length; i++) {
        const p = smooth(temporal[i] - 0.21, temporal[i] + 0.16, progress);
        const swing = 4 * p * (1 - p);
        const x0 = maxPoints[i][0];
        const y0 = maxPoints[i][1];
        const free = smooth(0.21, 0.42, Math.abs(x0 / WIDTH - 0.5)) * smooth(420, 690, y0);
        const tuckX = Math.sign(512 - x0) * 84 * free * tuck;
        const tuckY = -52 * free * tuck * smooth(500, 1350, y0);
        const x = mix(x0, ultraPoints[i][0], p) + sweepX[i] * swing + tuckX;
        const y = mix(y0, ultraPoints[i][1], p) + sweepY[i] * swing + tuckY;
        const fold = Math.sign(512 - x0) * 32 * tuck;
        const lift = -30 * smooth(0.3, 0.91, y0 / HEIGHT) * tuck;
        maxX[i] = (mix(x, x0 + fold, maxBanners[i]) * w) / WIDTH;
        maxY[i] = (mix(y, y0 + lift, maxBanners[i]) * h) / HEIGHT;
        ultraX[i] = (mix(x, ultraPoints[i][0] + fold, ultraBanners[i]) * w) / WIDTH;
        ultraY[i] = (mix(y, ultraPoints[i][1] + lift, ultraBanners[i]) * h) / HEIGHT;
      }
      for (const { outline, pivot, seat, end, turn } of ornaments) {
        const p = smooth(0.045, end, progress);
        if (p >= 1) continue;
        const zoom = 1 - p;
        const ax = Math.cos(turn * p) * zoom,
          ay = Math.sin(turn * p) * zoom;
        const x = mix(pivot[0], seat[0], p),
          y = mix(pivot[1], seat[1], p);
        first.save();
        first.setTransform(
          (ax * w) / WIDTH,
          (ay * h) / HEIGHT,
          (-ay * w) / WIDTH,
          (ax * h) / HEIGHT,
          ((x - ax * pivot[0] + ay * pivot[1]) * w) / WIDTH,
          ((y - ay * pivot[0] - ax * pivot[1]) * h) / HEIGHT,
        );
        polygon(first, outline);
        first.clip();
        first.drawImage(max, 0, 0, WIDTH, HEIGHT);
        first.restore();
      }
      warp(first, body, "max", progress);
      warp(second, ultra, "ultra", progress);
      for (let i = 0; i < starts.length; i++) {
        const t = clamp((progress - starts[i]) * spans[i]);
        pixels.data[i * 4 + 3] = Math.round(255 * t * t * (3 - 2 * t));
      }
      opacity.putImageData(pixels, 0, 0);
      first.globalCompositeOperation = "destination-out";
      first.drawImage(mask, 0, 0, w, h);
      second.globalCompositeOperation = "destination-in";
      second.drawImage(mask, 0, 0, w, h);
      second.globalCompositeOperation = "source-over";
      first.globalCompositeOperation = "lighter";
      first.drawImage(incoming, 0, 0);
      first.globalCompositeOperation = "source-over";
      ctx.drawImage(base, 0, 0, width, height);
    },
    dispose() {
      cached = null;
      mask.width = mask.height = 0;
      base.width = base.height = incoming.width = incoming.height = body.width = body.height = 0;
    },
  };
}
