const QUALITY_PIXEL_BUDGET = 1_500_000;
const GOLD_HIT = 750;
const ROSE_HIT = 1300;

const RUBY = { glow: "255, 22, 72", edge: "#ff4269", core: "#ffd2dc" };
const SAPPHIRE = { glow: "40, 104, 255", edge: "#658fff", core: "#c5e8ff" };
const GOLD = { glow: "250, 151, 31", edge: "#ffbb59", core: "#ffeabe" };
const ROSE = { glow: "255, 16, 102", edge: "#ff458f", core: "#ffd0e5" };
const VIOLET = { glow: "178, 25, 255", edge: "#d46bff", core: "#e7bbff" };

type Palette = typeof GOLD;
type Point = { x: number; y: number };

const METEORS = [
  { side: -1, start: 88, hit: 779, entry: .28, bend: .68, exit: .24, weight: .38 },
  { side: 1, start: 52, hit: 773, entry: -.39, bend: -.72, exit: -.26, weight: .40 },
  { side: -1, start: 139, hit: 765, entry: -.2, bend: .24, exit: -.14, weight: .49 },
  { side: 1, start: 112, hit: 760, entry: .14, bend: -.26, exit: .13, weight: .46 },
  { side: -1, start: 26, hit: 750, entry: .72, bend: .56, exit: -.33, weight: 1 },
  { side: 1, start: 0, hit: 750, entry: -.68, bend: -.57, exit: .36, weight: 1 },
];

function paintGlow(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  radiusX: number,
  radiusY: number,
  palette: Palette,
) {
  context.save();
  context.translate(x, y);
  context.scale(radiusX, radiusY);
  const glow = context.createRadialGradient(0, 0, 0, 0, 0, 1);
  glow.addColorStop(0, palette.core);
  glow.addColorStop(.08, palette.edge);
  glow.addColorStop(.31, `rgba(${palette.glow}, .29)`);
  glow.addColorStop(1, `rgba(${palette.glow}, 0)`);
  context.fillStyle = glow;
  context.fillRect(-1, -1, 2, 2);
  context.restore();
}

function paintRay(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  length: number,
  thickness: number,
  angle: number,
  palette: Palette,
) {
  context.save();
  context.translate(x, y);
  context.rotate(angle);
  const ray = context.createLinearGradient(-length, 0, length, 0);
  ray.addColorStop(0, `rgba(${palette.glow}, 0)`);
  ray.addColorStop(.34, palette.edge);
  ray.addColorStop(.5, palette.core);
  ray.addColorStop(.66, palette.edge);
  ray.addColorStop(1, `rgba(${palette.glow}, 0)`);
  context.fillStyle = ray;
  context.beginPath();
  context.moveTo(-length, 0);
  context.lineTo(0, -thickness);
  context.lineTo(length, 0);
  context.lineTo(0, thickness);
  context.closePath();
  context.fill();
  context.restore();
}

function paintRibbon(
  context: CanvasRenderingContext2D,
  point: (t: number) => Point,
  halfWidth: number,
  alpha: number,
  palette: Palette,
) {
  const segments = 20;
  const points = Array.from({ length: segments + 1 }, (_, index) => point(index / segments));
  const nodes = points.map((center, index) => {
    const from = points[Math.max(0, index - 1)];
    const to = points[Math.min(segments, index + 1)];
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const t = index / segments;
    // Widen toward the head, then close to an acute point.
    const taper = t ** .7 * Math.min(1, (1 - t) * 7);
    const scale = taper / (Math.hypot(dx, dy) || 1);
    return { ...center, nx: -dy * scale, ny: dx * scale };
  });
  const start = points[0];
  const end = points[segments];
  const light = context.createLinearGradient(start.x, start.y, end.x, end.y);
  light.addColorStop(0, `rgba(${palette.glow}, 0)`);
  light.addColorStop(.41, `rgba(${palette.glow}, .68)`);
  light.addColorStop(.79, palette.edge);
  light.addColorStop(1, palette.core);
  context.fillStyle = light;

  function layer(near: number, far: number, opacity: number) {
    context.globalAlpha = alpha * opacity;
    context.beginPath();
    context.moveTo(start.x, start.y);
    for (const { x, y, nx, ny } of nodes) context.lineTo(x + nx * near, y + ny * near);
    for (let i = segments; i >= 0; i -= 1) {
      const { x, y, nx, ny } = nodes[i];
      context.lineTo(x + nx * far, y + ny * far);
    }
    context.closePath();
    context.fill();
  }

  layer(-halfWidth * 1.48, halfWidth * 1.48, .22);
  layer(-halfWidth, halfWidth, .55);
  layer(-halfWidth * .7, -halfWidth * .39, 1);
}

function paintMeteors(
  context: CanvasRenderingContext2D,
  ms: number,
  width: number,
  x: number,
  y: number,
  spreadY: number,
  lineScale: number,
) {
  for (const meteor of METEORS) {
    if (ms < meteor.start || ms >= meteor.hit + 112) continue;
    const palette = meteor.side < 0 ? RUBY : SAPPHIRE;
    const progress = Math.min(1, (ms - meteor.start) / (meteor.hit - meteor.start));
    const head = progress ** 1.46;
    const linger = Math.max(0, ms - meteor.hit) / 112;
    const tail = Math.max(0, head - .38 - .28 * meteor.weight + .51 * linger);
    if (head - tail < .006) continue;

    const entryX = meteor.side < 0 ? -.04 * width : 1.04 * width;
    const reach = entryX - x;
    const offsetY = meteor.side * (1 - meteor.weight) * spreadY * .046;
    const point = (t: number) => {
      const remainder = 1 - t;
      const first = 3 * remainder * remainder * t;
      const second = 3 * remainder * t * t;
      const origin = remainder * remainder * remainder;
      return {
        x: x + reach * (origin + .73 * first + .31 * second),
        y: y + offsetY + spreadY * (meteor.entry * origin + meteor.bend * first + meteor.exit * second),
      };
    };

    const alpha = meteor.weight * Math.min(1, progress * 8) * (1 - linger) ** 2;
    const end = point(head);
    const behind = point(Math.max(0, head - .025));
    const direction = Math.atan2(end.y - behind.y, end.x - behind.x);
    const thickness = lineScale * (1.6 + meteor.weight ** 2 * (6.4 + progress * 2.5));
    paintRibbon(context, t => point(tail + (head - tail) * t), thickness, alpha, palette);

    const glow = lineScale * (8 + meteor.weight * 13);
    context.globalAlpha = alpha * .75;
    paintGlow(context, end.x, end.y, glow * 1.45, glow * .72, palette);
    context.globalAlpha = alpha;
    paintRay(context, end.x, end.y, glow * 1.7, thickness * .35, direction, palette);
  }
}

const GOLD_STREAMS = [
  { start: 0, life: .91, angle: -.49, sweep: -.98, reach: .76, width: 4.4 },
  { start: .025, life: .84, angle: Math.PI - .36, sweep: -.85, reach: .70, width: 3.6 },
  { start: .055, life: 1.04, angle: .21, sweep: .94, reach: .90, width: 3.1 },
  { start: .09, life: .96, angle: Math.PI + .27, sweep: 1.06, reach: .83, width: 2.45 },
  { start: .13, life: .8, angle: 1.11, sweep: .78, reach: .58, width: 1.3 },
];
const ROSE_STREAMS = [
  { start: 0, life: .73, angle: .12, sweep: .69, reach: .63, width: 4 },
  { start: .025, life: .83, angle: Math.PI - .20, sweep: -.65, reach: .70, width: 3.75 },
  { start: .08, life: .79, angle: -.17, sweep: -.27, reach: .51, width: 2.5 },
];

function paintStreams(
  context: CanvasRenderingContext2D,
  age: number,
  x: number,
  y: number,
  spanX: number,
  spanY: number,
  lineScale: number,
  rose: boolean,
) {
  const streams = rose ? ROSE_STREAMS : GOLD_STREAMS;
  for (const [index, stream] of streams.entries()) {
    const progress = (age - stream.start) / stream.life;
    if (progress <= 0 || progress >= 1) continue;
    const head = 1 - (1 - progress) ** 2.35;
    const tail = Math.max(0, head - .67 + progress * .31);
    const alpha = Math.min(1, progress * 13) * (1 - progress) ** 1.45;
    paintRibbon(context, t => {
      const stretch = tail + (head - tail) * t;
      const angle = stream.angle + stream.sweep * stretch;
      const reach = stream.reach * stretch;
      return {
        x: x + Math.cos(angle) * reach * spanX,
        y: y + Math.sin(angle) * reach * spanY,
      };
    }, stream.width * lineScale, alpha, rose ? (index === 1 ? VIOLET : ROSE) : GOLD);
  }
}

function makeSparks(count: number, rose: boolean) {
  // Precompute the burst so the same time always produces the same frame.
  let seed = rose ? 7529 : 6211;
  const next = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  return Array.from({ length: count }, (_, index) => {
    const angle = rose
      ? (index % 2 === 0 ? .37 : 2.73) + (next() - .5) * 1.6
      : index % 4 === 0
        ? next() * 2 * Math.PI
        : (index % 4 === 1 ? 2.66 : -.39) + (next() - .5) * 1.45;
    const speed = .18 + next() ** 1.38 * (rose ? .82 : .99);
    const glint = index % 7 === 0;
    return {
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: .61 + next() * (rose ? 1.06 : 1.18) + (glint ? .19 : 0),
      delay: next() ** 1.65 * (rose ? .22 : .18),
      size: .78 + next() ** 1.7 * 1.75,
      glint,
      palette: rose ? (index % 3 === 0 ? VIOLET : ROSE) : GOLD,
    };
  });
}

const GOLD_SPARKS = makeSparks(106, false);
const ROSE_SPARKS = makeSparks(68, true);

function paintSparks(
  context: CanvasRenderingContext2D,
  seconds: number,
  x: number,
  y: number,
  spanX: number,
  spanY: number,
  lineScale: number,
  sparks: ReturnType<typeof makeSparks>,
) {
  for (const spark of sparks) {
    const age = seconds - spark.delay;
    if (age <= 0 || age >= spark.life) continue;

    const pace = 2.65 * age / (1 + 2.85 * age);
    const tailAge = Math.max(0, age - (spark.glint ? .15 : .095));
    const tailPace = 2.65 * tailAge / (1 + 2.85 * tailAge);
    const life = age / spark.life;
    const size = spark.size * lineScale * (1 - .46 * life);
    const alpha = Math.min(1, age * 46) * (1 - life) ** 1.43;
    const tipX = x + spark.vx * pace * spanX;
    const tipY = y + (spark.vy * pace + .19 * age * age) * spanY;
    const startX = x + spark.vx * tailPace * spanX;
    const startY = y + (spark.vy * tailPace + .19 * tailAge * tailAge) * spanY;

    context.globalAlpha = alpha * (.53 - .3 * life);
    context.strokeStyle = spark.palette.edge;
    context.lineWidth = Math.max(.55, size * .68);
    context.beginPath();
    context.moveTo(startX, startY);
    context.lineTo(tipX, tipY);
    context.stroke();

    context.globalAlpha = alpha;
    context.fillStyle = spark.palette.core;
    const reach = size * (spark.glint ? 3.1 : .76);
    context.beginPath();
    context.moveTo(tipX - reach, tipY);
    context.lineTo(tipX - size * .21, tipY - size * .29);
    context.lineTo(tipX, tipY - reach * .68);
    context.lineTo(tipX + size * .21, tipY - size * .29);
    context.lineTo(tipX + reach, tipY);
    context.lineTo(tipX + size * .21, tipY + size * .29);
    context.lineTo(tipX, tipY + reach * .68);
    context.lineTo(tipX - size * .21, tipY + size * .29);
    context.closePath();
    context.fill();
  }
}

// Let the gold dial expand across the stage like the speedometer in the print.
function paintCrown(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  age: number,
  lineScale: number,
) {
  const radius = width * (.054 + .71 * (1 - (1 - age) ** 2.7));
  const fade = Math.min(1, age * 18) * (1 - age) ** 1.8;
  context.save();
  context.translate(x, y);
  context.rotate(-.19 + age * .25);
  context.scale(1, .66);
  context.globalAlpha = fade * .66;
  context.strokeStyle = GOLD.core;
  context.lineWidth = lineScale;
  context.beginPath();
  context.arc(0, 0, radius, 3.4, 5.88);
  context.moveTo(Math.cos(.44) * radius, Math.sin(.44) * radius);
  context.arc(0, 0, radius, .44, 2.7);
  context.stroke();

  context.globalAlpha = fade * .33;
  context.strokeStyle = GOLD.edge;
  const outer = radius + 6 * lineScale;
  context.beginPath();
  context.arc(0, 0, outer, 3.74, 5.57);
  context.moveTo(Math.cos(.7) * outer, Math.sin(.7) * outer);
  context.arc(0, 0, outer, .7, 2.4);
  context.stroke();

  const ticks = width < 450 ? 78 : 112;
  context.beginPath();
  for (let i = 0; i < ticks; i += 1) {
    const angle = (i / ticks) * 2 * Math.PI + age * .49;
    if (Math.abs(Math.sin(angle)) < .22) continue;
    const ux = Math.cos(angle);
    const uy = Math.sin(angle);
    const end = radius - 4 * lineScale;
    const start = end - lineScale * (i % 6 === 0 ? 9 : i % 2 === 0 ? 4.8 : 2.8);
    if (start <= 0) continue;
    context.moveTo(ux * start, uy * start);
    context.lineTo(ux * end, uy * end);
  }
  context.globalAlpha = fade * .89;
  context.stroke();
  context.restore();
}

// Surface glints sit on the gold frame and rose facets in the supplied artwork.
const FACETS = [
  { at: 1680, u: .246, v: .094, reach: .083, palette: GOLD },
  { at: 1830, u: .618, v: .175, reach: .072, palette: GOLD },
  { at: 1990, u: .815, v: .708, reach: .059, palette: ROSE },
  { at: 2110, u: .909, v: .181, reach: .063, palette: GOLD },
  { at: 2290, u: .318, v: .702, reach: .065, palette: ROSE },
  { at: 2440, u: .619, v: .588, reach: .061, palette: GOLD },
  { at: 2720, u: .516, v: .502, reach: .097, palette: GOLD },
];

export function createSweetWarLight(canvas: HTMLCanvasElement, title: HTMLElement): (ms: number) => void {
  const context = canvas.getContext("2d");
  if (!context) return () => {};

  return (ms) => {
    const stage = canvas.getBoundingClientRect();
    const mark = title.getBoundingClientRect();
    const { width, height } = stage;
    if (width <= 0 || height <= 0) return;

    const dpr = canvas.ownerDocument.defaultView?.devicePixelRatio || 1;
    const ratio = Math.min(dpr, 1.75, 3072 / Math.max(width, height), Math.sqrt(QUALITY_PIXEL_BUDGET / (width * height)));
    const bufferWidth = Math.max(1, Math.floor(width * ratio));
    const bufferHeight = Math.max(1, Math.floor(height * ratio));
    if (canvas.width !== bufferWidth) canvas.width = bufferWidth;
    if (canvas.height !== bufferHeight) canvas.height = bufferHeight;

    context.setTransform(bufferWidth / width, 0, 0, bufferHeight / height, 0, 0);
    context.clearRect(0, 0, width, height);
    if (ms < 0 || ms >= 3200 || mark.width <= 0 || mark.height <= 0) return;

    context.lineCap = "round";
    context.globalAlpha = 1;
    const markX = mark.left - stage.left;
    const markY = mark.top - stage.top;
    const x = markX + mark.width * .516;
    const y = markY + mark.height * .502;
    const spanX = Math.max(mark.width * 1.1, width * .87);
    const spanY = Math.min(height * .57, Math.max(mark.height * .78, width * .42));
    const lineScale = Math.min(1.75, Math.max(.9, mark.width / 570));

    if (ms < 900) paintMeteors(context, ms, width, x, y, spanY, lineScale);

    const gold = (ms - GOLD_HIT) / 1000;
    if (gold >= -.035 && gold < .56) {
      const flash = gold < 0 ? (1 + gold / .035) ** 2 : Math.exp(-gold * 7.6);
      const bloomRadius = Math.min(spanX * .24, 270) * (1 + Math.max(gold, 0) * 1.1);
      context.globalAlpha = flash * .55;
      paintGlow(context, x, y, bloomRadius, bloomRadius * .35, GOLD);
      context.globalAlpha = flash * .93;
      paintRay(context, x, y, spanX * (.47 + gold * .15), 2.7 * lineScale, -.025, GOLD);
      paintRay(context, x, y, Math.min(mark.height * .29, 85), 2.15 * lineScale, 1.57, GOLD);
      context.globalAlpha = flash * .84;
      paintGlow(context, x, y, 24 * lineScale, 15 * lineScale, GOLD);
    }
    if (gold > 0 && gold < .96) paintCrown(context, x, y, mark.width, gold / .96, lineScale);
    if (gold > 0 && gold < 2.15) {
      paintStreams(context, gold, x, y, spanX, spanY, lineScale, false);
      paintSparks(context, gold, x, y, spanX, spanY, lineScale, GOLD_SPARKS);
    }

    const rose = (ms - ROSE_HIT) / 1000;
    if (rose >= -.032 && rose < 2.07) {
      const roseX = markX + mark.width * .53;
      const roseY = markY + mark.height * .79;
      if (rose < .49) {
        const gleam = rose < 0 ? (1 + rose / .032) ** 2 : Math.exp(-rose * 7.2);
        context.globalAlpha = gleam * .71;
        paintGlow(context, roseX, roseY, Math.max(23, mark.width * .17), 29 * lineScale, ROSE);
        context.globalAlpha = gleam * .84;
        paintRay(context, roseX, roseY, spanX * .35, 2.55 * lineScale, .053, ROSE);
        context.globalAlpha = gleam * .62;
        paintRay(context, roseX, roseY + 7 * lineScale, spanX * .28, 1.25 * lineScale, -.095, VIOLET);
      }
      paintStreams(context, rose, roseX, roseY, spanX, spanY * .78, lineScale, true);
      paintSparks(context, rose, roseX, roseY, spanX * .84, spanY * .72, lineScale, ROSE_SPARKS);
    }
    for (const { at, u, v, reach, palette } of FACETS) {
      const duration = ms < at ? 150 : 430;
      const phase = Math.max(0, 1 - Math.abs(ms - at) / duration);
      const intensity = phase * phase * (3 - 2 * phase);
      if (intensity <= 0) continue;
      const cx = markX + mark.width * u;
      const cy = markY + mark.height * v;
      const length = Math.max(26, mark.width * reach) * (.42 + .58 * intensity);
      context.globalAlpha = intensity * .76;
      paintGlow(context, cx, cy, length * .58, length * .33, palette);
      context.globalAlpha = intensity;
      paintRay(context, cx, cy, length, 1.26 * lineScale, -.11, palette);
      paintRay(context, cx, cy, length * .43, .94 * lineScale, 1.45, palette);
    }
    context.globalAlpha = 1;
  };
}
