const QUALITY_PIXEL_BUDGET = 1_500_000;
const GOLD_HIT = 750;
const ROSE_HIT = 1300;

const RUBY = { glow: "255, 28, 78", edge: "#ff4569", core: "#ffc2cf" };
const SAPPHIRE = { glow: "52, 108, 255", edge: "#6699ff", core: "#cbe0ff" };
const GOLD = { glow: "251, 149, 39", edge: "#ffbc63", core: "#ffe9ad" };
const ROSE = { glow: "248, 54, 128", edge: "#ff75aa", core: "#ffcae0" };

const METEORS = [
  { side: -1, start: 88, hit: 779, entry: .28, bend: .68, exit: .24, weight: .42 },
  { side: 1, start: 52, hit: 773, entry: -.39, bend: -.72, exit: -.26, weight: .46 },
  { side: -1, start: 139, hit: 765, entry: -.2, bend: .24, exit: -.14, weight: .56 },
  { side: 1, start: 112, hit: 760, entry: .14, bend: -.26, exit: .13, weight: .53 },
  { side: -1, start: 26, hit: 745, entry: .62, bend: .48, exit: -.3, weight: 1 },
  { side: 1, start: 0, hit: 750, entry: -.6, bend: -.45, exit: .34, weight: 1 },
];

function paintGlow(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  radiusX: number,
  radiusY: number,
  palette: typeof GOLD,
) {
  context.save();
  context.translate(x, y);
  context.scale(radiusX, radiusY);
  const glow = context.createRadialGradient(0, 0, 0, 0, 0, 1);
  glow.addColorStop(0, palette.core);
  glow.addColorStop(.12, palette.edge);
  glow.addColorStop(.39, `rgba(${palette.glow}, .35)`);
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
  palette: typeof GOLD,
) {
  context.save();
  context.translate(x, y);
  context.rotate(angle);
  const ray = context.createLinearGradient(-length, 0, length, 0);
  ray.addColorStop(0, `rgba(${palette.glow}, 0)`);
  ray.addColorStop(.39, palette.edge);
  ray.addColorStop(.5, palette.core);
  ray.addColorStop(.63, palette.edge);
  ray.addColorStop(1, `rgba(${palette.glow}, 0)`);
  context.fillStyle = ray;
  context.fillRect(-length, -thickness / 2, 2 * length, thickness);
  context.restore();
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
    if (ms < meteor.start || ms >= meteor.hit + 120) continue;
    const palette = meteor.side < 0 ? RUBY : SAPPHIRE;
    const progress = Math.min(1, (ms - meteor.start) / (meteor.hit - meteor.start));
    const head = progress ** 1.38;
    const linger = Math.max(0, ms - meteor.hit) / 120;
    const tail = Math.max(0, head - .43 - .17 * meteor.weight + .49 * linger);
    if (head - tail < .006) continue;

    const entryX = meteor.side < 0 ? -.04 * width : 1.04 * width;
    const reach = entryX - x;
    const offsetY = meteor.side * (1 - meteor.weight) * spreadY * .041;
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

    const start = point(tail);
    const end = point(head);
    const light = context.createLinearGradient(start.x, start.y, end.x, end.y);
    light.addColorStop(0, `rgba(${palette.glow}, 0)`);
    light.addColorStop(.56, `rgba(${palette.glow}, .42)`);
    light.addColorStop(.88, palette.edge);
    light.addColorStop(1, palette.core);

    const alpha = meteor.weight * Math.min(1, progress * 9) * (1 - linger) ** 2;
    context.beginPath();
    context.moveTo(start.x, start.y);
    for (let step = 1; step <= 14; step += 1) {
      const sample = point(tail + (head - tail) * step / 14);
      context.lineTo(sample.x, sample.y);
    }
    context.strokeStyle = light;
    context.globalAlpha = .23 * alpha;
    context.lineWidth = lineScale * (4 + meteor.weight * 4);
    context.stroke();
    context.globalAlpha = alpha;
    context.lineWidth = lineScale * (1 + meteor.weight * 1.25);
    context.stroke();

    const glow = lineScale * (8 + meteor.weight * 11);
    context.globalAlpha = alpha * .84;
    paintGlow(context, end.x, end.y, glow * 1.35, glow, palette);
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
      ? .14 + next() * (Math.PI - .16)
      : index % 4 === 0
        ? next() * 2 * Math.PI
        : (index % 4 === 1 ? 2.66 : -.39) + (next() - .5) * 1.45;
    const speed = .14 + next() ** 1.4 * (rose ? .56 : .83);
    return {
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: .57 + next() * (rose ? 1.03 : 1.14),
      delay: next() ** 1.7 * (rose ? .22 : .16),
      size: .92 + next() ** 1.7 * 1.85,
      pulse: next() * 2 * Math.PI,
      glint: index % 7 === 0,
    };
  });
}

const GOLD_SPARKS = makeSparks(103, false);
const ROSE_SPARKS = makeSparks(63, true);

function paintSparks(
  context: CanvasRenderingContext2D,
  seconds: number,
  x: number,
  y: number,
  spanX: number,
  spanY: number,
  lineScale: number,
  sparks: ReturnType<typeof makeSparks>,
  palette: typeof GOLD,
) {
  for (const spark of sparks) {
    const age = seconds - spark.delay;
    if (age <= 0 || age >= spark.life) continue;

    const pace = 2.2 * age / (1 + 2.6 * age);
    const tailAge = Math.max(0, age - .11);
    const tailPace = 2.2 * tailAge / (1 + 2.6 * tailAge);
    const size = spark.size * lineScale;
    const fade = (1 - age / spark.life) ** .98;
    const flicker = .72 + .28 * Math.sin(age * 34 + spark.pulse);
    const alpha = Math.min(1, age * 48) * fade * flicker;
    const tipX = x + spark.vx * pace * spanX;
    const tipY = y + (spark.vy * pace + .23 * age * age) * spanY;
    const startX = x + spark.vx * tailPace * spanX;
    const startY = y + (spark.vy * tailPace + .23 * tailAge * tailAge) * spanY;

    context.globalAlpha = alpha * (.65 - .36 * age / spark.life);
    context.strokeStyle = palette.edge;
    context.lineWidth = Math.max(.5, size * .65);
    context.beginPath();
    context.moveTo(startX, startY);
    context.lineTo(tipX, tipY);
    context.stroke();

    context.globalAlpha = alpha;
    context.fillStyle = palette.core;
    context.fillRect(tipX - size / 2, tipY - size / 2, size, size);

    if (spark.glint && alpha > .3) {
      const glow = size * 3 + 1.5;
      context.globalAlpha = alpha * .57;
      paintGlow(context, tipX, tipY, glow, glow, palette);
      context.globalAlpha = alpha * .74;
      paintRay(context, tipX, tipY, glow, size * .55, -.17, palette);
    }
  }
}

// The engraved gold scale spins out from the star. Fade the circumference
// as it passes the lettering so the print is left completely unobstructed.
function paintCrown(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, age: number) {
  const radius = width * (.045 + .78 * (1 - (1 - age) ** 3));
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-.7 + age * 1.8);
  ctx.globalAlpha = .88 * (1 - age) ** 2;
  ctx.strokeStyle = GOLD.core;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(0, 0, radius, .3, Math.PI * 1.12);
  ctx.stroke();
  ctx.strokeStyle = GOLD.edge;
  ctx.lineWidth = 2;
  ctx.setLineDash([1, Math.max(3, radius * .03)]);
  ctx.beginPath();
  ctx.arc(0, 0, radius * .96, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.arc(0, 0, radius * 1.015, Math.PI * 1.2, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

// Pin the final white-gold glints to the facets in the supplied 1536×1024 art.
const FACETS = [
  [1730, .246, .094, .065], [1860, .318, .702, .046],
  [2000, .52, .50, .09], [2170, .80, .218, .058], [2410, .882, .825, .043],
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
    const x = mark.left - stage.left + mark.width * .516;
    const y = mark.top - stage.top + mark.height * .502;
    const spanX = Math.max(mark.width * 1.1, width * .87);
    const spanY = Math.min(height * .57, Math.max(mark.height * .78, width * .42));
    const lineScale = Math.min(1.75, Math.max(.9, mark.width / 570));

    if (ms < 900) paintMeteors(context, ms, width, x, y, spanY, lineScale);

    const gold = (ms - GOLD_HIT) / 1000;
    if (gold >= -.025 && gold < .53) {
      const flash = gold < 0 ? Math.max(0, 1 + gold / .025) ** 3 : Math.exp(-gold * 6);
      const bloomRadius = Math.min(spanX * .30, 300) * (1 + Math.max(gold, 0) * 1.8);
      context.globalAlpha = flash * .74;
      paintGlow(context, x, y, bloomRadius, bloomRadius * .44, GOLD);
      context.globalAlpha = flash * .71;
      paintRay(context, x + spanX * .014, y, spanX * (.42 + gold * .15), 1.55 * lineScale, -.018, GOLD);
      context.globalAlpha = flash * .65;
      paintRay(context, x, y, 19 * lineScale, 1.4 * lineScale, 1.34, GOLD);
      context.globalAlpha = flash * .92;
      paintGlow(context, x, y, 25 * lineScale, 11 * lineScale, GOLD);
    }
    if (gold > 0 && gold < .88) paintCrown(context, x, y, mark.width, gold / .88);
    if (gold > 0 && gold < 1.87) {
      paintSparks(context, gold, x, y, spanX, spanY, lineScale, GOLD_SPARKS, GOLD);
    }

    const rose = (ms - ROSE_HIT) / 1000;
    if (rose >= 0 && rose < 1.83) {
      const roseX = mark.left - stage.left + mark.width * .53;
      const roseY = mark.top - stage.top + mark.height * .79;
      if (rose < .43) {
        const gleam = Math.exp(-rose * 6);
        context.globalAlpha = gleam * .67;
        paintGlow(context, roseX, roseY, Math.max(23, mark.width * .11), 19 * lineScale, ROSE);
        context.globalAlpha = gleam * .7;
        paintRay(context, roseX, roseY, spanX * .23, 1.15 * lineScale, .048, ROSE);
      }
      paintSparks(context, rose, roseX, roseY, spanX * .83, spanY * .69, lineScale, ROSE_SPARKS, ROSE);
    }
    for (const [peak, u, v, size] of FACETS) {
      const intensity = Math.max(0, 1 - Math.abs(ms - peak) / 230) ** 2;
      if (intensity <= 0) continue;
      const cx = mark.left - stage.left + mark.width * u;
      const cy = mark.top - stage.top + mark.height * v;
      const reach = Math.max(28, mark.width * size) * (.48 + .52 * intensity);
      context.globalAlpha = intensity;
      paintGlow(context, cx, cy, reach * .61, reach * .48, GOLD);
      paintRay(context, cx, cy, reach, 1.35 * lineScale, -.12, GOLD);
      paintRay(context, cx, cy, reach * .56, lineScale, 1.45, GOLD);
    }
    context.globalAlpha = 1;
  };
}
