/* MATTER (2026-12-23): the Rexonance page builds itself as it is scrolled.

   Owner: 「サイトデザインはスクロールで組み上がる方式に、WebGLなどを使って仕上げて」.
   The chapters' titles, the two large figures and the P14 picture arrive as
   armour shards from depth and seat into the very glyphs the page prints;
   nanite light runs into the tables' rules and settles there. Then the real
   DOM stands in their place and nothing is drawn.

   - One canvas and one context for every chapter. The canvas lives in the
     document, not on the screen: each frame seats it over the viewport and
     draws for that same offset, so when the compositor scrolls ahead of the
     script the matter moves with the page and stays registered with it.
   - A piece's pose is a function of the scroll offset alone, worked out in
     the vertex shader. A frame costs a few uniforms and draws: no layout
     read, no allocation, and no frame at all while the page rests.
   - Scrolling back takes a piece apart again. A reader who stops halfway is
     never left with a half-built line: the pieces on screen finish seating
     within half a second and stay.
   - Only what is still below the fold is ever hidden, and only once its
     matter is ready to draw. A fast scroll, a hash link, Back or a reload
     that lands past a piece finds it finished.
   - The server's page is the finished page. Without WebGL, on a lost
     context, in economy, with reduced motion or forced colours it stands.
   - The suit-up owns its chapter: nothing is ever drawn over the runway, and
     while its frame is pinned this layer holds no drawing buffer and no
     picture but the next title's.

   Raw WebGL, as the page's other engines (rexonance-field/field-gl.js): two
   small programs do not need a 3D library on this route. */

const FOCAL = 1100;
/** Where a piece starts to form and where it is seated, as shares of the
 * viewport's height measured from its top. */
const ENTER = 1.03;
const SEATED = 0.66;
/** The rules' light runs once their row has come up (the sheet's rxc-seat). */
const RUN_FROM = 0.86;
const RUN_FOR = 0.3;
/** The canvas reaches this far past each edge of the viewport. */
const OVERSCAN = 0.16;
const REST_MS = 170;
const SETTLE_MS = 480;
/** Shards, chips and rails, in floats a vertex. */
const SHARD_STRIDE = 11;
const CHIP_STRIDE = 6;
const RAIL_STRIDE = 6;

type Tone = "ice" | "gold" | "white";

type Piece = {
  readonly el: HTMLElement;
  readonly picture: boolean;
  /** 1: chrome and ice; 2: gold; 0: the titles' white. */
  readonly tone: number;
  /** Document pixels, with the shards' room around the print. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** The scroll offsets where it starts and where it is seated. */
  from: number;
  to: number;
  /** A finished rest: 1 keeps it seated whatever the offset says. */
  held: number;
  armed: boolean;
  /** The opacity last written to the element (-1: none). */
  written: number;
  shown: number;
  shards: WebGLBuffer | null;
  shardCount: number;
  chips: WebGLBuffer | null;
  chipCount: number;
  texture: WebGLTexture | null;
  stamp: string;
};

type Program = {
  readonly program: WebGLProgram;
  readonly attributes: readonly number[];
  readonly uniforms: Readonly<Record<string, WebGLUniformLocation | null>>;
};

const SHARD_VERTEX = `
precision highp float;
attribute vec2 aSeat;
attribute vec2 aHeart;
attribute vec3 aEdge;
attribute vec4 aRand;
uniform vec4 uRect;
uniform vec4 uCam;
uniform vec2 uCanvas;
uniform float uP;
varying vec2 vUv;
varying vec3 vEdge;
varying vec4 vLight;
void main() {
  float t = clamp(uP * 1.7 - aRand.x * 0.7, 0.0, 1.0);
  float q = 1.0 - t;
  float far = q * q;
  float angle = (0.7 + aRand.y * 2.4) * far * (aRand.w > 0.5 ? 1.0 : -1.0);
  vec3 axis = normalize(vec3(aRand.z - 0.5, aRand.w - 0.5, 0.35));
  // In flight a shard is a blade of the suit's crystal, long and narrow; it
  // takes its own cut as it seats.
  vec2 grain = vec2(cos(aRand.y * 6.2832), sin(aRand.y * 6.2832));
  vec2 cut = aSeat - aHeart;
  float blade = min(1.0, far * 1.6);
  cut = grain * dot(cut, grain) * (1.0 + blade * 1.15)
    + vec2(-grain.y, grain.x) * dot(cut, vec2(-grain.y, grain.x)) * (1.0 - blade * 0.5);
  vec3 local = vec3(cut, 0.0);
  float c = cos(angle);
  float s = sin(angle);
  vec3 turned = local * c + cross(axis, local) * s + axis * dot(axis, local) * (1.0 - c);
  vec3 face = vec3(0.0, 0.0, 1.0) * c + cross(axis, vec3(0.0, 0.0, 1.0)) * s + axis * axis.z * (1.0 - c);
  vec2 drift = vec2((aRand.z - 0.5) * 520.0, 60.0 + aRand.w * 220.0) * far;
  float press = 16.0 * sin(3.14159 * smoothstep(0.72, 1.0, t));
  float z = turned.z - (420.0 + aRand.y * 980.0) * far + press;
  float scale = ${FOCAL.toFixed(1)} / (${FOCAL.toFixed(1)} - z);
  vec2 at = uRect.xy + aHeart + drift + turned.xy;
  at = uCam.xy + (at - uCam.xy) * scale;
  vUv = aSeat / uRect.zw;
  vEdge = aEdge;
  float facet = (aRand.z - 0.5) * 0.5;
  vLight = vec4(
    abs(face.x * 0.55 + face.y * 0.62 + facet),
    face.x + face.y * 0.7 + aRand.y,
    smoothstep(0.62, 0.98, t),
    smoothstep(0.02, 0.34, t)
  );
  gl_Position = vec4(at.x / uCanvas.x * 2.0 - 1.0, 1.0 - at.y / uCanvas.y * 2.0, 0.0, 1.0);
}`;

/* A shard in flight is a plate of the suit's crystal: dark glass, one band of
   its magenta, violet and ice, a copper rim. As it seats, everything outside
   the glyph goes out and the print's own paint comes up through it. */
const SHARD_FRAGMENT = `
precision mediump float;
uniform sampler2D uPrint;
varying vec2 vUv;
varying vec3 vEdge;
varying vec4 vLight;
void main() {
  vec4 print = texture2D(uPrint, vUv);
  float edge = min(vEdge.x, min(vEdge.y, vEdge.z));
  float rim = 1.0 - smoothstep(0.3, 1.5, edge);
  float lip = 1.0 - smoothstep(0.0, 13.0, edge);
  float turn = fract(vLight.y * 0.42 + edge * 0.012 + vUv.y * 0.3);
  vec3 ice = vec3(0.33, 0.86, 1.0);
  vec3 violet = vec3(0.42, 0.27, 0.98);
  vec3 pink = vec3(1.0, 0.34, 0.82);
  vec3 band = turn < 0.42 ? mix(ice, violet, turn / 0.42) : turn < 0.8 ? mix(violet, pink, (turn - 0.42) / 0.38) : mix(pink, ice, (turn - 0.8) / 0.2);
  float glint = smoothstep(0.25, 0.95, vLight.x);
  vec3 glass = band * (0.2 + 0.62 * glint + 0.34 * lip) + vec3(0.93, 0.98, 1.0) * glint * glint * glint * 0.5;
  vec3 copper = vec3(0.98, 0.76, 0.52);
  vec4 plate = vec4(glass + copper * rim * (0.18 + 0.4 * glint), 1.0) * (0.74 + 0.2 * lip);
  vec4 seated = print + vec4(mix(copper, vec3(0.8, 0.95, 1.0), 0.5), 0.0) * print.a * rim * 0.3 * (1.0 - vLight.z);
  gl_FragColor = mix(plate, seated, vLight.z) * vLight.w;
}`;

const CHIP_VERTEX = `
precision highp float;
attribute vec2 aSeat;
attribute vec4 aRand;
uniform vec4 uRect;
uniform vec4 uCam;
uniform vec2 uCanvas;
uniform float uP;
uniform float uRatio;
varying vec4 vTone;
void main() {
  float t = clamp(uP * 1.8 - aRand.x * 0.8, 0.0, 1.0);
  float q = 1.0 - t;
  float far = q * q;
  float sway = aRand.y * 6.2832 + q * 3.2;
  vec2 path = vec2(cos(sway) * 150.0 + (aRand.z - 0.5) * 460.0, 90.0 + aRand.w * 300.0 + sin(sway) * 60.0) * far;
  float scale = ${FOCAL.toFixed(1)} / (${FOCAL.toFixed(1)} + 700.0 * aRand.w * far);
  vec2 at = uCam.xy + (uRect.xy + aSeat + path - uCam.xy) * scale;
  float light = smoothstep(0.02, 0.24, t) * (1.0 - smoothstep(0.82, 1.0, t));
  vec3 tone = aRand.y < 0.62 ? vec3(0.47, 0.91, 1.0) : aRand.y < 0.86 ? vec3(1.0, 0.56, 0.85) : vec3(0.95, 0.85, 0.59);
  vTone = vec4(tone, light);
  gl_PointSize = (3.0 + aRand.z * aRand.z * 11.0) * scale * uRatio;
  gl_Position = vec4(at.x / uCanvas.x * 2.0 - 1.0, 1.0 - at.y / uCanvas.y * 2.0, 0.0, light > 0.0 ? 1.0 : 0.0);
}`;

/* One ice nanite: a hexagon with a lit heart. */
const CHIP_FRAGMENT = `
precision mediump float;
varying vec4 vTone;
void main() {
  vec2 p = abs(gl_PointCoord - 0.5);
  float hex = max(p.x * 0.866 + p.y * 0.5, p.y);
  float body = 1.0 - smoothstep(0.36, 0.46, hex);
  float heart = 1.0 - smoothstep(0.0, 0.24, hex);
  float a = (body * 0.42 + heart * 0.5) * vTone.a;
  gl_FragColor = vec4(mix(vTone.rgb, vec3(1.0), heart * 0.7) * a, a * 0.6);
}`;

/* A rule's light: it runs along the seat from its left end, a bright head on
   a thin line, and is absorbed as it arrives. */
const RAIL_VERTEX = `
precision highp float;
attribute vec4 aRail;
attribute vec2 aCorner;
uniform vec4 uScroll;
uniform vec4 uCam;
uniform vec2 uCanvas;
varying vec3 vRun;
void main() {
  float p = clamp((uScroll.x + uScroll.y * ${RUN_FROM.toFixed(2)} - aRail.z) / (uScroll.y * ${RUN_FOR.toFixed(2)}), 0.0, 1.0);
  if (aRail.z < uScroll.z) p = 1.0;
  p = mix(p, 1.0, uScroll.w);
  float q = 1.0 - p;
  float head = 1.0 - q * q;
  float along = aCorner.x;
  float z = -520.0 * q * q * q;
  float scale = ${FOCAL.toFixed(1)} / (${FOCAL.toFixed(1)} - z);
  vec2 at = vec2(aRail.x + (aRail.y - aRail.x) * along, aRail.z - uCam.z + aCorner.y * 5.0);
  at = uCam.xy + (at - uCam.xy) * scale;
  vRun = vec3(along, aCorner.y, head);
  float lit = p > 0.0 && p < 1.0 ? 1.0 : 0.0;
  gl_Position = vec4(at.x / uCanvas.x * 2.0 - 1.0, 1.0 - at.y / uCanvas.y * 2.0, 0.0, lit);
}`;

const RAIL_FRAGMENT = `
precision mediump float;
varying vec3 vRun;
void main() {
  float behind = vRun.z - vRun.x;
  float line = 1.0 - smoothstep(0.08, 0.3, abs(vRun.y));
  float glow = (1.0 - abs(vRun.y)) * (1.0 - abs(vRun.y));
  float head = exp(-max(behind, 0.0) * 22.0) * step(0.0, behind);
  float tail = exp(-max(behind, 0.0) * 3.4) * step(0.0, behind);
  float out_ = 1.0 - smoothstep(0.86, 1.0, vRun.z);
  float a = (line * tail * 0.55 + glow * head * 0.6) * out_;
  vec3 tone = mix(vec3(0.47, 0.91, 1.0), vec3(1.0, 0.98, 0.92), head);
  gl_FragColor = vec4(tone * a, a * 0.5);
}`;

const smooth = (a: number, b: number, value: number) => {
  const u = Math.min(1, Math.max(0, (value - a) / (b - a)));
  return u * u * (3 - 2 * u);
};

/** A seeded run of numbers, so a piece breaks the same way every time. */
function seeded(seed: number) {
  let state = seed >>> 0 || 1;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/** An element's place in the document from its layout alone: transforms in
 * flight (the rows' rise) never reach it. */
function placeOf(el: HTMLElement) {
  let x = 0;
  let y = 0;
  for (let at: HTMLElement | null = el; at; at = at.offsetParent as HTMLElement | null) {
    x += at.offsetLeft;
    y += at.offsetTop;
    if (at !== el) {
      x += at.clientLeft;
      y += at.clientTop;
    }
  }
  return { x, y, w: el.offsetWidth, h: el.offsetHeight };
}

/** The colour stops of a computed vertical gradient. */
function stopsOf(image: string) {
  return [...image.matchAll(/(rgba?\([^)]+\))\s+([\d.]+)%/g)].map(
    ([, color, at]) => [Number(at) / 100, color] as const,
  );
}

const CJK = (glyph: string) => glyph.charCodeAt(0) > 0x2e7f;
/** Under `palt` these keep their left bearing and lose only the right one. */
const CLOSING = /[、。，．」』）]/;

type Gaps = { readonly before: number; readonly after: number };
/** Where the engine puts `text-autospace` between a kana and a digit: in the
 * kana's own advance (Chromium after it, WebKit before it), in ems. */
function gapsOf(seat: HTMLElement, el: HTMLElement): Gaps {
  const document = seat.ownerDocument;
  const style = document.defaultView!.getComputedStyle(el);
  const probe = document.createElement("span");
  probe.textContent = "の1のの";
  probe.style.cssText = "position:absolute;visibility:hidden;white-space:nowrap;letter-spacing:0;font-size:100px";
  probe.style.fontFamily = style.fontFamily;
  probe.style.fontWeight = style.fontWeight;
  probe.style.fontFeatureSettings = style.fontFeatureSettings;
  seat.append(probe);
  const range = document.createRange();
  const width = (index: number) => {
    range.setStart(probe.firstChild!, index);
    range.setEnd(probe.firstChild!, index + 1);
    return range.getBoundingClientRect().width;
  };
  const plain = width(3);
  const gaps = { before: Math.max(0, width(2) - plain) / 100, after: Math.max(0, width(0) - plain) / 100 };
  probe.remove();
  return gaps;
}

/** Prints an element's own glyphs into a canvas, each where the page set it.
 * Canvas text has no `palt`, so a kana is centred in the advance the layout
 * gave it (less the space the engine set beside a digit); the digits and the
 * Latin stand on their own origin. */
function printGlyphs(el: HTMLElement, box: DOMRect, pad: number, ratio: number, gaps: Gaps) {
  const document = el.ownerDocument;
  const view = document.defaultView!;
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil((box.width + pad * 2) * ratio);
  canvas.height = Math.ceil((box.height + pad * 2) * ratio);
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.scale(ratio, ratio);
  context.textBaseline = "alphabetic";
  const own = view.getComputedStyle(el);
  const stops = stopsOf(own.backgroundImage);
  let paint: string | CanvasGradient = own.color;
  if (stops.length > 1) {
    const gradient = context.createLinearGradient(0, pad, 0, pad + box.height);
    for (const [at, color] of stops) gradient.addColorStop(at, color);
    paint = gradient;
  }
  const range = document.createRange();
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const set: { glyph: string; at: DOMRect; style: CSSStyleDeclaration }[] = [];
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    const parent = node.parentElement;
    if (!parent || parent.closest(".rsn-count, .visually-hidden")) continue;
    const style = view.getComputedStyle(parent);
    for (let index = 0; index < node.length; index += 1) {
      if (/\s/.test(node.data[index])) continue;
      range.setStart(node, index);
      range.setEnd(node, index + 1);
      const at = range.getBoundingClientRect();
      if (at.width) set.push({ glyph: node.data[index], at, style });
    }
  }
  context.fillStyle = paint;
  for (let index = 0; index < set.length; index += 1) {
    const { glyph, at, style } = set[index];
    context.font = `${style.fontWeight} 100px ${style.fontFamily}`;
    const face = context.measureText("0");
    const extent = face.fontBoundingBoxAscent + face.fontBoundingBoxDescent;
    if (!extent) return null;
    // The first line of a title can be set in its own size: the line box
    // says which.
    const size = (at.height / extent) * 100;
    context.font = `${style.fontWeight} ${size}px ${style.fontFamily}`;
    const baseline = at.top - box.top + pad + (face.fontBoundingBoxAscent / 100) * size;
    let x = at.left - box.left + pad;
    if (CJK(glyph) && !CLOSING.test(glyph)) {
      const ink = context.measureText(glyph);
      const beside = (other: (typeof set)[number] | undefined) =>
        other && other.at.top === at.top && !CJK(other.glyph);
      const before = beside(set[index - 1]) ? gaps.before * size : 0;
      const after =
        (beside(set[index + 1]) ? gaps.after * size : 0) + (parseFloat(style.letterSpacing) || 0);
      const inkWidth = ink.actualBoundingBoxLeft + ink.actualBoundingBoxRight;
      x += before + (at.width - before - after - inkWidth) / 2 + ink.actualBoundingBoxLeft;
    }
    context.fillText(glyph, x, baseline);
  }
  return set.length ? canvas : null;
}

/** The P14 picture as the page shows it: cropped alike, faded alike. */
function printPicture(image: HTMLImageElement, width: number, height: number, ratio: number) {
  const document = image.ownerDocument;
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(width * ratio);
  canvas.height = Math.ceil(height * ratio);
  const context = canvas.getContext("2d");
  if (!context) return null;
  const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
  const w = image.naturalWidth * scale;
  const h = image.naturalHeight * scale;
  context.scale(ratio, ratio);
  context.drawImage(image, (width - w) / 2, (height - h) / 2, w, h);
  // The sheet's own fades (styles-rexonance-chapters.css, .rxc-chip > img).
  const wide = document.defaultView!.matchMedia("(min-width: 768px)").matches;
  context.globalCompositeOperation = "destination-in";
  const fade = (stops: readonly (readonly [number, number])[], x: number, y: number) => {
    const gradient = context.createLinearGradient(0, 0, x, y);
    for (const [at, alpha] of stops) gradient.addColorStop(at, `rgb(0 0 0 / ${alpha})`);
    context.fillStyle = gradient;
    context.fillRect(0, 0, width, height);
  };
  if (wide) fade([[0.02, 0], [0.58, 1]], width, 0);
  fade(wide ? [[0, 0], [0.16, 1], [0.62, 1], [0.98, 0]] : [[0, 0], [0.14, 1], [0.52, 1], [0.98, 0]], 0, height);
  return canvas;
}

/** Breaks a print into shards: a jittered lattice, two facets a cell, only
 * where there is ink. Returns the shards and seats for the light. */
function breakUp(print: HTMLCanvasElement, w: number, h: number, cell: number, chips: number, seed: number) {
  const random = seeded(seed);
  const columns = Math.max(2, Math.round(w / cell));
  const rows = Math.max(2, Math.round(h / cell));
  // The ink, read once from a small copy.
  const reader = print.ownerDocument.createElement("canvas");
  const rw = (reader.width = columns * 4);
  const rh = (reader.height = rows * 4);
  const context = reader.getContext("2d", { willReadFrequently: true });
  if (!context) return null;
  context.drawImage(print, 0, 0, rw, rh);
  const ink = context.getImageData(0, 0, rw, rh).data;
  const inked = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < rw && y < rh ? ink[(y * rw + x) * 4 + 3] : 0;
  const points = new Float32Array((columns + 1) * (rows + 1) * 2);
  for (let row = 0; row <= rows; row += 1)
    for (let column = 0; column <= columns; column += 1) {
      const at = (row * (columns + 1) + column) * 2;
      const rim = column === 0 || column === columns || row === 0 || row === rows;
      points[at] = ((column + (rim ? 0 : (random() - 0.5) * 0.72)) / columns) * w;
      points[at + 1] = ((row + (rim ? 0 : (random() - 0.5) * 0.72)) / rows) * h;
    }
  const shards = new Float32Array(columns * rows * 6 * SHARD_STRIDE);
  let length = 0;
  let count = 0;
  const corner = [0, 0, 0];
  const facet = (a: number, b: number, c: number, order: number) => {
    corner[0] = a;
    corner[1] = b;
    corner[2] = c;
    const hx = (points[a * 2] + points[b * 2] + points[c * 2]) / 3;
    const hy = (points[a * 2 + 1] + points[b * 2 + 1] + points[c * 2 + 1]) / 3;
    const area = Math.abs(
      (points[b * 2] - points[a * 2]) * (points[c * 2 + 1] - points[a * 2 + 1]) -
        (points[c * 2] - points[a * 2]) * (points[b * 2 + 1] - points[a * 2 + 1]),
    );
    const r0 = Math.min(1, Math.max(0, order * 0.72 + random() * 0.28));
    const r1 = random();
    const r2 = random();
    const r3 = random();
    for (let k = 0; k < 3; k += 1) {
      const p = corner[k] * 2;
      const u = corner[(k + 1) % 3] * 2;
      const v = corner[(k + 2) % 3] * 2;
      shards[length++] = points[p];
      shards[length++] = points[p + 1];
      shards[length++] = hx;
      shards[length++] = hy;
      // Distances to the three edges, in pixels: the rim's own ruler.
      const height = area / (Math.hypot(points[u] - points[v], points[u + 1] - points[v + 1]) || 1);
      shards[length++] = k === 0 ? height : 0;
      shards[length++] = k === 1 ? height : 0;
      shards[length++] = k === 2 ? height : 0;
      shards[length++] = r0;
      shards[length++] = r1;
      shards[length++] = r2;
      shards[length++] = r3;
    }
    count += 1;
  };
  const seats: number[] = [];
  for (let row = 0; row < rows; row += 1)
    for (let column = 0; column < columns; column += 1) {
      let lit = 0;
      for (let y = -1; y < 5; y += 1)
        for (let x = -1; x < 5; x += 1) lit = Math.max(lit, inked(column * 4 + x, row * 4 + y));
      if (lit < 12) continue;
      const a = row * (columns + 1) + column;
      const order = column / columns;
      if ((row + column) % 2) {
        facet(a, a + 1, a + columns + 1, order);
        facet(a + 1, a + columns + 2, a + columns + 1, order);
      } else {
        facet(a, a + 1, a + columns + 2, order);
        facet(a, a + columns + 2, a + columns + 1, order);
      }
      seats.push(((column + 0.5) / columns) * w, ((row + 0.5) / rows) * h, order);
    }
  const light = new Float32Array(chips * CHIP_STRIDE);
  for (let index = 0; index < chips && seats.length; index += 1) {
    const seat = Math.floor(random() * (seats.length / 3)) * 3;
    light[index * CHIP_STRIDE] = seats[seat] + (random() - 0.5) * cell;
    light[index * CHIP_STRIDE + 1] = seats[seat + 1] + (random() - 0.5) * cell;
    light[index * CHIP_STRIDE + 2] = Math.min(1, seats[seat + 2] * 0.7 + random() * 0.3);
    light[index * CHIP_STRIDE + 3] = random();
    light[index * CHIP_STRIDE + 4] = random();
    light[index * CHIP_STRIDE + 5] = random();
  }
  return { shards: shards.subarray(0, length), count, light };
}

function link(
  gl: WebGLRenderingContext,
  vertex: string,
  fragment: string,
  attributes: readonly string[],
  uniforms: readonly string[],
): Program | null {
  const program = gl.createProgram();
  const parts = [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const;
  if (!program) return null;
  for (const [type, source] of parts) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }
  return {
    program,
    attributes: attributes.map((name) => gl.getAttribLocation(program, name)),
    uniforms: Object.fromEntries(uniforms.map((name) => [name, gl.getUniformLocation(program, name)])),
  };
}

const PRINTS: readonly (readonly [string, Tone])[] = [
  [".rxc-head > h2", "white"],
  ["#rxs-assembly-title", "white"],
  [".rxc-end-line > h2", "white"],
  [".rxc-figure > strong", "ice"],
];
const PICTURES = ".rxc-chip > img";
/** The rules the light seats on: each one's own top edge. */
const RAILS =
  ".rxc-map, .rxc-figure > figcaption, .rxc-table tbody tr, .rxc-processing h4, .rxc-processing li, .rxc-readings, .rxc-systems > li, .rxc-engines, .rxc-forms > .rxe-form-comparison";

type Environment = Window & typeof globalThis;

/** Mounts the layer on the finished page. Returns its release. */
export function mountRexonancePageMatter(
  page: HTMLElement,
  /** An empty element at the page's top: the canvas lives in it. */
  seat: HTMLElement,
  view: Environment = window as Environment,
) {
  const document = page.ownerDocument;
  const root = document.documentElement;
  const runway = page.querySelector<HTMLElement>("#assembly-runway");
  const coarse = view.matchMedia("(pointer: coarse)").matches;
  let disposed = false;
  let canvas: HTMLCanvasElement | null = null;
  let gl: WebGLRenderingContext | null = null;
  let shardProgram: Program | null = null;
  let chipProgram: Program | null = null;
  let railProgram: Program | null = null;
  let railBuffer: WebGLBuffer | null = null;
  let railCount = 0;
  let railTops = new Float32Array(0);
  /** Rules above this are finished whatever the offset says. */
  let railDone = 0;
  let railSettle = 0;
  let pieces: Piece[] = [];
  let width = 0;
  let height = 0;
  let ratio = 1;
  let originX = 0;
  let originY = 0;
  let runwayTop = Infinity;
  let runwayEnd = Infinity;
  let maxScroll = 0;
  let frame = 0;
  let idle = 0;
  let restTimer = 0;
  let settleFrom = 0;
  let lastY = view.scrollY;
  let drawn = false;
  let failed = false;
  let measureQueued = false;
  let gaps: Gaps | null = null;

  /* ---------------- the element's own paint ---------------- */
  const write = (piece: Piece, opacity: number) => {
    // Never quite nothing: the floating button keeps off words that are there
    // and steps over ones at exactly 0 (zeus-button.tsx, readAvoidText).
    const next = opacity > 0.995 ? -1 : Math.max(0.01, Math.round(opacity * 100) / 100);
    if (next === piece.written) return;
    piece.written = next;
    if (next < 0) piece.el.style.removeProperty("opacity");
    else piece.el.style.opacity = String(next);
  };
  const stand = () => {
    for (const piece of pieces) {
      piece.armed = false;
      write(piece, 1);
    }
  };

  /* ---------------- the context ---------------- */
  const forget = (piece: Piece) => {
    if (gl) {
      gl.deleteTexture(piece.texture);
      gl.deleteBuffer(piece.shards);
      gl.deleteBuffer(piece.chips);
    }
    piece.texture = null;
    piece.shards = null;
    piece.chips = null;
    piece.stamp = "";
    piece.armed = false;
    write(piece, 1);
  };
  const lost = (event: Event) => {
    event.preventDefault();
    failed = true;
    close(false);
  };
  const close = (lose = true) => {
    for (const piece of pieces) forget(piece);
    const context = gl;
    gl = null;
    shardProgram = chipProgram = railProgram = null;
    railBuffer = null;
    drawn = false;
    delete page.dataset.rxcMatter;
    if (!canvas) return;
    canvas.removeEventListener("webglcontextlost", lost);
    if (context && lose) context.getExtension("WEBGL_lose_context")?.loseContext();
    canvas.width = canvas.height = 0;
    canvas.remove();
    canvas = null;
  };
  /** A lost context never comes back on its canvas: each opening makes one. */
  const open = () => {
    if (gl || failed || disposed) return Boolean(gl);
    const attributes: WebGLContextAttributes = {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: false,
      powerPreference: "low-power",
    };
    canvas = document.createElement("canvas");
    canvas.className = "rxc-matter-canvas";
    canvas.style.display = "none";
    try {
      gl = (canvas.getContext("webgl2", attributes) ||
        canvas.getContext("webgl", attributes)) as WebGLRenderingContext | null;
    } catch {
      gl = null;
    }
    if (!gl || typeof gl.createShader !== "function") {
      gl = null;
      canvas = null;
      failed = true;
      return false;
    }
    seat.append(canvas);
    shardProgram = link(gl, SHARD_VERTEX, SHARD_FRAGMENT, ["aSeat", "aHeart", "aEdge", "aRand"], ["uRect", "uCam", "uCanvas", "uP", "uPrint"]);
    chipProgram = link(gl, CHIP_VERTEX, CHIP_FRAGMENT, ["aSeat", "aRand"], ["uRect", "uCam", "uCanvas", "uP", "uRatio"]);
    railProgram = link(gl, RAIL_VERTEX, RAIL_FRAGMENT, ["aRail", "aCorner"], ["uScroll", "uCam", "uCanvas"]);
    if (!shardProgram || !chipProgram || !railProgram) {
      failed = true;
      close();
      return false;
    }
    canvas.addEventListener("webglcontextlost", lost);
    gl.enable(gl.BLEND);
    gl.enable(gl.SCISSOR_TEST);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.DEPTH_TEST);
    gl.clearColor(0, 0, 0, 0);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 1);
    seatRails();
    page.dataset.rxcMatter = "live";
    return true;
  };

  /* ---------------- the layout, read only when it changes ---------------- */
  const size = () => {
    if (!gl || !canvas) return;
    const w = Math.round(width * ratio);
    const h = Math.round(height * (1 + OVERSCAN * 2) * ratio);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height * (1 + OVERSCAN * 2)}px`;
      gl.viewport(0, 0, w, h);
    }
  };
  let rails = new Float32Array(0);
  const seatRails = () => {
    if (!gl) return;
    railBuffer ??= gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, railBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, rails, gl.STATIC_DRAW);
  };
  const measure = () => {
    measureQueued = false;
    if (disposed) return;
    const home = placeOf(seat);
    originX = home.x;
    originY = home.y;
    // A phone's bars come and go: one height a width, the tallest seen.
    height = width === root.clientWidth ? Math.max(height, view.innerHeight) : view.innerHeight;
    width = root.clientWidth;
    ratio = Math.min(view.devicePixelRatio || 1, coarse ? 2 : 1.5);
    maxScroll = Math.max(0, root.scrollHeight - height);
    if (runway) {
      const at = placeOf(runway);
      runwayTop = at.y;
      runwayEnd = at.y + at.h;
    }
    const before = new Map(pieces.map((piece) => [piece.el, piece]));
    const next: Piece[] = [];
    const add = (el: HTMLElement, picture: boolean, tone: number) => {
      const at = placeOf(el);
      if (!at.w || !at.h) return;
      const pad = picture ? 0 : Math.round(at.h * 0.1);
      const piece: Piece = before.get(el) ?? {
        el, picture, tone, x: 0, y: 0, w: 0, h: 0, from: 0, to: 1, held: 0, armed: false,
        written: -1, shown: 1, shards: null, shardCount: 0, chips: null, chipCount: 0, texture: null, stamp: "",
      };
      before.delete(el);
      piece.x = at.x - pad;
      piece.y = at.y - pad;
      piece.w = at.w + pad * 2;
      piece.h = at.h + pad * 2;
      const middle = piece.y + piece.h / 2;
      // Near the page's end the scroll may not lift a piece to its seat's
      // height: it is seated by the last offset there is.
      piece.to = Math.min(middle - height * SEATED, maxScroll - 24);
      piece.from = Math.min(piece.y - height * ENTER, piece.to - height * 0.3);
      next.push(piece);
    };
    for (const [selector, tone] of PRINTS)
      for (const el of page.querySelectorAll<HTMLElement>(selector))
        add(el, false, tone === "white" ? 0 : el.closest(".is-mobility") ? 2 : 1);
    for (const el of page.querySelectorAll<HTMLElement>(PICTURES)) add(el, true, 1);
    before.forEach((piece) => forget(piece));
    pieces = next.sort((a, b) => a.y - b.y);

    const rules = [...page.querySelectorAll<HTMLElement>(RAILS)]
      .map(placeOf)
      .filter(({ w, y, h }) => w > 0 && h > 0 && !(y > runwayTop && y < runwayEnd))
      .sort((a, b) => a.y - b.y);
    railCount = rules.length;
    railTops = new Float32Array(rules.map(({ y }) => y));
    rails = new Float32Array(railCount * 6 * RAIL_STRIDE);
    let at = 0;
    for (const { x, y, w } of rules)
      for (const [u, v] of [[0, -1], [1, -1], [0, 1], [1, -1], [1, 1], [0, 1]]) {
        rails[at++] = x - originX;
        rails[at++] = x - originX + w;
        rails[at++] = y;
        rails[at++] = 0;
        rails[at++] = u;
        rails[at++] = v;
      }
    seatRails();
    if (drawn) size();
    prepareSoon();
    ask();
  };
  const measureSoon = () => {
    if (measureQueued || disposed) return;
    measureQueued = true;
    view.requestAnimationFrame(measure);
  };

  /* ---------------- the matter, made while the reader is elsewhere ---------------- */
  const near = (piece: Piece, y: number, reach: number) =>
    piece.y < y + height * (1 + reach) && piece.y + piece.h > y - height * reach;
  /** The suit-up's frame is pinned (the bar's height is within the share). */
  const onRunway = (y: number) => y > runwayTop - height * 0.14 && y < runwayEnd - height;
  const build = (piece: Piece) => {
    if (!gl) return;
    const { el } = piece;
    const stamp = `${Math.round(piece.w)}x${Math.round(piece.h)}@${ratio}:${el.textContent}`;
    if (piece.texture && piece.stamp === stamp) return;
    const image = piece.picture ? (el as HTMLImageElement) : null;
    if (image && !(image.complete && image.naturalWidth)) return;
    const pad = piece.picture ? 0 : (piece.h - el.offsetHeight) / 2;
    const print = image
      ? printPicture(image, piece.w, piece.h, Math.min(ratio, 1.5))
      : printGlyphs(el, el.getBoundingClientRect(), pad, ratio, (gaps ??= gapsOf(seat, el)));
    if (!print) return;
    const cell = piece.picture
      ? Math.max(38, piece.w / 13)
      : Math.min(58, Math.max(17, piece.h / (piece.tone ? 5.2 : 9)));
    const chips = coarse ? 70 : 150;
    const made = breakUp(print, piece.w, piece.h, cell, chips, Math.round(piece.w * 7 + piece.h));
    if (!made) return;
    piece.texture ??= gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, piece.texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, print);
    print.width = print.height = 0;
    piece.shards ??= gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, piece.shards);
    gl.bufferData(gl.ARRAY_BUFFER, made.shards, gl.STATIC_DRAW);
    piece.shardCount = made.count * 3;
    piece.chips ??= gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, piece.chips);
    gl.bufferData(gl.ARRAY_BUFFER, made.light, gl.STATIC_DRAW);
    piece.chipCount = chips;
    piece.stamp = stamp;
  };
  /** One piece an idle slot: the nearest below first. */
  const prepare = () => {
    idle = 0;
    if (disposed || document.hidden) return;
    const y = view.scrollY;
    // Under the suit-up only the title after it is made, near its end.
    if (onRunway(y) && y < runwayEnd - height * 2) return;
    let more = false;
    let chosen: Piece | null = null;
    for (const piece of pieces) {
      if (!near(piece, y, 2.4)) {
        if (piece.texture && !near(piece, y, 4)) forget(piece);
        continue;
      }
      if (piece.texture || (onRunway(y) && piece.y < y)) continue;
      if (chosen) more = true;
      // What is ahead of the reader comes before what is behind.
      if (!chosen || (chosen.y < y && piece.y >= y)) chosen = piece;
    }
    if (!chosen && !railCount) return;
    if (!open()) return;
    if (chosen)
      try {
        build(chosen);
      } catch {
        // A print that cannot be made leaves the finished page.
        failed = true;
        close();
        return;
      }
    if (more) prepareSoon();
    ask();
  };
  const prepareSoon = () => {
    if (idle || disposed || failed) return;
    idle = view.requestIdleCallback
      ? view.requestIdleCallback(prepare, { timeout: 900 })
      : view.setTimeout(prepare, 120);
  };

  /* ---------------- the frame ---------------- */
  const progress = (piece: Piece, y: number) => {
    const p = Math.min(1, Math.max(0, (y - piece.from) / (piece.to - piece.from)));
    return p + (1 - p) * piece.held;
  };
  const railsLit = (y: number) => {
    const bottom = y + height * RUN_FROM;
    const top = Math.max(railDone, bottom - height * RUN_FOR);
    for (let index = 0; index < railCount; index += 1) {
      const at = railTops[index];
      if (at > top && at < bottom) return true;
    }
    return false;
  };
  const clear = () => {
    if (!canvas || !drawn) return;
    drawn = false;
    canvas.style.display = "none";
  };
  const bindShards = (context: WebGLRenderingContext, program: Program, buffer: WebGLBuffer | null) => {
    context.bindBuffer(context.ARRAY_BUFFER, buffer);
    context.vertexAttribPointer(program.attributes[0], 2, context.FLOAT, false, SHARD_STRIDE * 4, 0);
    context.vertexAttribPointer(program.attributes[1], 2, context.FLOAT, false, SHARD_STRIDE * 4, 8);
    context.vertexAttribPointer(program.attributes[2], 3, context.FLOAT, false, SHARD_STRIDE * 4, 16);
    context.vertexAttribPointer(program.attributes[3], 4, context.FLOAT, false, SHARD_STRIDE * 4, 28);
  };
  const render = (now: number) => {
    frame = 0;
    if (disposed) return;
    const y = view.scrollY;
    const travelled = y - lastY;
    lastY = y;
    if (!gl || !canvas) return;
    if (onRunway(y)) {
      // The suit-up has the screen: the drawing buffer and the pictures go.
      clear();
      if (canvas.width) {
        canvas.width = canvas.height = 0;
        for (const piece of pieces) if (piece.y < y) forget(piece);
      }
      return;
    }
    // Scrolling back undoes a rest: the pieces it finished come apart again.
    if (travelled < 0) railDone = Math.min(railDone, y + height * RUN_FROM);
    let settling = false;
    if (settleFrom) {
      const s = Math.min(1, (now - settleFrom) / SETTLE_MS);
      railSettle = s;
      settling = s < 1;
    }
    let lit = 0;
    for (const piece of pieces) {
      const below = piece.y > y + height;
      if (below) piece.held = 0;
      else if (settleFrom) piece.held = Math.max(piece.held, railSettle * railSettle * (3 - 2 * railSettle));
      else if (travelled < 0 && piece.held) piece.held = Math.max(0, piece.held + travelled / (height * 0.3));
      if (!piece.texture) continue;
      // Only what is still below the fold is ever armed.
      if (!piece.armed) {
        if (!below || !near(piece, y, 1)) continue;
        piece.armed = true;
      }
      const p = progress(piece, y);
      piece.shown = p;
      write(piece, smooth(0.9, 1, p));
      if (p > 0 && p < 1 && near(piece, y, OVERSCAN)) lit += 1;
    }
    const rules = railsLit(y);
    if (settleFrom && !settling) {
      settleFrom = 0;
      railSettle = 0;
      railDone = y + height * RUN_FROM;
    }
    if (!lit && !rules) {
      clear();
      return;
    }
    const pad = height * OVERSCAN;
    const top = y - pad;
    if (!drawn) {
      size();
      canvas.style.display = "block";
      drawn = true;
    }
    canvas.style.transform = `translate3d(${-originX}px, ${top - originY}px, 0)`;
    const span = height + pad * 2;
    const camX = width / 2;
    const camY = pad + height * 0.84;
    // Nothing over the runway: the canvas is cut at its edge.
    const cut = runwayTop > y ? Math.min(span, runwayTop - top) : span;
    const start = runwayTop > y ? 0 : Math.min(span, Math.max(0, runwayEnd - top));
    gl.scissor(0, 0, canvas.width, canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.scissor(0, Math.floor((span - cut) * ratio), canvas.width, Math.max(0, Math.ceil((cut - start) * ratio)));
    if (lit && shardProgram && chipProgram) {
      const { attributes, uniforms } = shardProgram;
      gl.useProgram(shardProgram.program);
      for (let index = 0; index < 4; index += 1) gl.enableVertexAttribArray(attributes[index]);
      gl.uniform4f(uniforms.uCam, camX, camY, 0, 0);
      gl.uniform2f(uniforms.uCanvas, width, span);
      gl.uniform1i(uniforms.uPrint, 0);
      for (const piece of pieces) {
        if (!piece.armed || piece.shown <= 0 || piece.shown >= 1 || !near(piece, y, OVERSCAN)) continue;
        gl.bindTexture(gl.TEXTURE_2D, piece.texture);
        bindShards(gl, shardProgram, piece.shards);
        gl.uniform4f(uniforms.uRect, piece.x, piece.y - top, piece.w, piece.h);
        gl.uniform1f(uniforms.uP, piece.shown / 0.94);
        gl.drawArrays(gl.TRIANGLES, 0, piece.shardCount);
      }
      for (let index = 0; index < 4; index += 1) gl.disableVertexAttribArray(attributes[index]);
      const light = chipProgram;
      gl.useProgram(light.program);
      for (let index = 0; index < 2; index += 1) gl.enableVertexAttribArray(light.attributes[index]);
      gl.uniform4f(light.uniforms.uCam, camX, camY, 0, 0);
      gl.uniform2f(light.uniforms.uCanvas, width, span);
      gl.uniform1f(light.uniforms.uRatio, ratio);
      for (const piece of pieces) {
        if (!piece.armed || piece.shown <= 0 || piece.shown >= 1 || !near(piece, y, OVERSCAN)) continue;
        gl.bindBuffer(gl.ARRAY_BUFFER, piece.chips);
        gl.vertexAttribPointer(light.attributes[0], 2, gl.FLOAT, false, CHIP_STRIDE * 4, 0);
        gl.vertexAttribPointer(light.attributes[1], 4, gl.FLOAT, false, CHIP_STRIDE * 4, 8);
        gl.uniform4f(light.uniforms.uRect, piece.x, piece.y - top, piece.w, piece.h);
        gl.uniform1f(light.uniforms.uP, piece.shown);
        gl.drawArrays(gl.POINTS, 0, piece.chipCount);
      }
      for (let index = 0; index < 2; index += 1) gl.disableVertexAttribArray(light.attributes[index]);
    }
    if (rules && railProgram) {
      const { attributes, uniforms } = railProgram;
      gl.useProgram(railProgram.program);
      gl.bindBuffer(gl.ARRAY_BUFFER, railBuffer);
      for (let index = 0; index < 2; index += 1) gl.enableVertexAttribArray(attributes[index]);
      gl.vertexAttribPointer(attributes[0], 4, gl.FLOAT, false, RAIL_STRIDE * 4, 0);
      gl.vertexAttribPointer(attributes[1], 2, gl.FLOAT, false, RAIL_STRIDE * 4, 16);
      gl.uniform4f(uniforms.uScroll, y, height, railDone, railSettle);
      gl.uniform4f(uniforms.uCam, camX, camY, top, 0);
      gl.uniform2f(uniforms.uCanvas, width, span);
      gl.drawArrays(gl.TRIANGLES, 0, railCount * 6);
      for (let index = 0; index < 2; index += 1) gl.disableVertexAttribArray(attributes[index]);
    }
    if (settling) ask();
  };
  const ask = () => {
    if (!frame && !disposed && !document.hidden) frame = view.requestAnimationFrame(render);
  };
  const rest = () => {
    restTimer = 0;
    if (disposed || !drawn) {
      prepareSoon();
      return;
    }
    settleFrom = view.performance.now();
    ask();
    prepareSoon();
  };
  const onScroll = () => {
    if (settleFrom) {
      // The reader moves on before the rest is over: it goes on from here.
      settleFrom = 0;
      railDone = Math.max(railDone, railSettle > 0.5 ? lastY + height * RUN_FROM : 0);
      railSettle = 0;
    }
    if (restTimer) view.clearTimeout(restTimer);
    restTimer = view.setTimeout(rest, REST_MS);
    if (gl) ask();
    else if (!onRunway(view.scrollY)) prepareSoon();
  };
  const onVisibility = () => {
    if (document.hidden) {
      // A hidden tab keeps nothing: the page stands finished.
      stand();
      close();
    } else {
      failed = false;
      prepareSoon();
    }
  };
  const resize = view.ResizeObserver ? new view.ResizeObserver(measureSoon) : null;
  resize?.observe(page);
  // A picture that arrives late is made when it is here.
  const onLoad = (event: Event) => {
    if ((event.target as Element | null)?.matches?.(PICTURES)) prepareSoon();
  };
  page.addEventListener("load", onLoad, true);
  view.addEventListener("scroll", onScroll, { passive: true });
  view.addEventListener("resize", measureSoon, { passive: true });
  document.addEventListener("visibilitychange", onVisibility);
  measure();

  return () => {
    disposed = true;
    resize?.disconnect();
    page.removeEventListener("load", onLoad, true);
    view.removeEventListener("scroll", onScroll);
    view.removeEventListener("resize", measureSoon);
    document.removeEventListener("visibilitychange", onVisibility);
    if (frame) view.cancelAnimationFrame(frame);
    if (restTimer) view.clearTimeout(restTimer);
    if (idle) {
      if (view.cancelIdleCallback) view.cancelIdleCallback(idle);
      else view.clearTimeout(idle);
    }
    stand();
    close();
    pieces = [];
  };
}
