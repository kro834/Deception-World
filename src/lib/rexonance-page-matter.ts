/* MATTER (2026-12-23): the Rexonance page builds itself as it is scrolled.

   Owner: 「サイトデザインはスクロールで組み上がる方式に、WebGLなどを使って仕上げて」.
   The chapters' titles, the two large figures and the P14 picture are built
   as the suit is: kite-cut plates like the ones on its knees and skirt, a
   gem in a bevelled gold rim, come up out of depth one after the other, each
   at its own place, and seat into the very glyphs the page prints. A thin
   line of nanite light runs along each joint and goes out; the same light
   runs into the tables' rules. Then the real DOM stands there and nothing is
   drawn.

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
   - A piece never leaves its own print's box, so nothing crosses a line of
     text, and a half-built figure is the figure growing.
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
const ENTER = 0.97;
const SEATED = 0.6;
/** The rules' light runs once their row has come up (the sheet's rxc-seat). */
const RUN_FROM = 0.86;
const RUN_FOR = 0.3;
/** The canvas reaches this far past each edge of the viewport. */
const OVERSCAN = 0.12;
const REST_MS = 170;
const SETTLE_MS = 480;
/** One plate's share of a piece's run, and when the last one is seated: the
 * rest of the run lets the last joint's light go out. */
const FLIGHT = 0.26;
const LAST = 0.84;
/** The share of the run where the plates have become the print: the page's own
 * words come up over it in what is left. */
const PRINTED = 0.94;
/** Plates, sparks and rails, in floats a vertex. */
const PLATE_STRIDE = 14;
const SPARK_STRIDE = 6;
const RAIL_STRIDE = 6;

type Tone = "ice" | "gold" | "white";

type Piece = {
  readonly el: HTMLElement;
  readonly picture: boolean;
  /** 1: chrome and ice; 2: gold; 0: the titles' white. */
  readonly tone: number;
  /** Document pixels, with the plates' room around the print. */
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
  /** The width of its plates. */
  kite: number;
  plates: WebGLBuffer | null;
  plateCount: number;
  sparks: WebGLBuffer | null;
  sparkCount: number;
  texture: WebGLTexture | null;
  stamp: string;
};

type Program = {
  readonly program: WebGLProgram;
  readonly attributes: readonly number[];
  readonly uniforms: Readonly<Record<string, WebGLUniformLocation | null>>;
};

const PLATE_VERTEX = `
precision highp float;
attribute vec4 aSeat;
attribute vec4 aFace;
attribute vec2 aHeart;
attribute vec4 aRand;
uniform vec4 uRect;
uniform vec2 uCanvas;
uniform vec2 uKite;
uniform float uRim;
uniform float uP;
varying vec4 vUv;
varying vec3 vNormal;
varying vec3 vCut;
varying vec4 vState;
void main() {
  float start = aRand.x * ${(LAST - FLIGHT).toFixed(3)};
  float t = clamp((uP - start) / ${FLIGHT.toFixed(3)}, 0.0, 1.0);
  float q = 1.0 - t;
  float far = q * q;
  // It turns about an axis in its own plane, never far enough to show its back.
  float angle = (0.55 + aRand.y * 0.6) * far * (aRand.z > 0.5 ? 1.0 : -1.0);
  vec3 axis = vec3(cos(aRand.w * 6.2832), sin(aRand.w * 6.2832), 0.0);
  float c = cos(angle);
  float s = sin(angle);
  float body = 1.0 - smoothstep(0.84, 1.0, t);
  vec3 local = vec3(aSeat.xy - aHeart, aSeat.z * body);
  vec3 turned = local * c + cross(axis, local) * s + axis * dot(axis, local) * (1.0 - c);
  vec3 normal = aFace.xyz * c + cross(axis, aFace.xyz) * s + axis * dot(axis, aFace.xyz) * (1.0 - c);
  float z = turned.z - 1050.0 * far + 9.0 * sin(3.14159 * smoothstep(0.7, 1.0, t));
  float scale = ${FOCAL.toFixed(1)} / (${FOCAL.toFixed(1)} - z);
  vec2 at = uRect.xy + aHeart + vec2(0.0, 22.0) * far + turned.xy * scale;
  vUv = vec4(aSeat.xy / uRect.zw, (aSeat.xy - aHeart) / uKite);
  vNormal = normal;
  vCut = vec3(aFace.w, aSeat.w, uRim);
  float after = clamp((uP - start - ${FLIGHT.toFixed(3)}) / ${(1 - LAST).toFixed(3)}, 0.0, 1.0);
  vState = vec4(
    smoothstep(0.8, 1.0, t),
    smoothstep(0.0, 0.16, t),
    smoothstep(0.74, 0.96, t) * (1.0 - after) * (1.0 - after),
    t
  );
  gl_Position = vec4(at.x / uCanvas.x * 2.0 - 1.0, 1.0 - at.y / uCanvas.y * 2.0, clamp(-z / 2400.0, -0.9, 0.9), t > 0.0 ? 1.0 : 0.0);
}`;

/* The gem on the suit's knees and skirt: a lozenge in a broad copper-gold rim,
   cut in eight facets round a white-pink star, blue out to the setting. As
   the plate seats, its print comes up through it and the rim closes into the
   joint. */
const PLATE_FRAGMENT = `
precision mediump float;
uniform sampler2D uPrint;
varying vec4 vUv;
varying vec3 vNormal;
varying vec3 vCut;
varying vec4 vState;
void main() {
  vec4 print = texture2D(uPrint, vUv.xy);
  vec3 n = normalize(vNormal);
  float key = clamp(dot(n, vec3(-0.42, -0.56, 0.71)), 0.0, 1.0);
  float fill = clamp(dot(n, vec3(0.62, 0.3, 0.72)), 0.0, 1.0);
  float shine = pow(clamp(dot(n, vec3(-0.225, -0.3, 0.927)), 0.0, 1.0), 22.0);
  vec2 l = vUv.zw;
  float away = abs(l.x) + abs(l.y);
  float angle = atan(l.y, l.x) / 6.2832 + 0.5;
  float ring = step(0.44, away);
  float facet = floor(angle * 8.0 + ring * 0.5);
  float cut = fract(sin(facet * 12.99 + ring * 7.3 + vCut.z * 3.1) * 43.7);
  float spoke = abs(fract(angle * 8.0 + 0.5) - 0.5) * away;
  float line = max((1.0 - smoothstep(0.004, 0.016, spoke)) * smoothstep(0.08, 0.2, away), 1.0 - smoothstep(0.004, 0.018, abs(away - 0.44)));
  vec3 blue = mix(vec3(0.08, 0.34, 1.0), vec3(0.16, 0.78, 1.0), cut * cut);
  vec3 deep = mix(vec3(0.10, 0.07, 0.56), vec3(0.42, 0.1, 0.86), step(0.62, cut));
  vec3 gem = mix(blue, deep, smoothstep(0.4, 0.74, away) * 0.8);
  gem = mix(vec3(1.0, 0.42, 0.94), gem, smoothstep(0.02, 0.36, away + (cut - 0.5) * 0.16));
  gem *= (0.5 + 0.5 * cut) * (0.5 + 0.75 * key + 0.15 * fill);
  gem += vec3(0.72, 0.9, 1.0) * line * 0.34;
  gem += vec3(1.0, 0.96, 1.0) * (exp(-away * away * 46.0) + 0.5 * exp(-abs(l.x) * 46.0 - away * 3.4) + 0.5 * exp(-abs(l.y) * 46.0 - away * 3.4));
  gem += vec3(0.86, 0.95, 1.0) * shine * 0.28;
  float lit = clamp(key * 0.8 + fill * 0.26, 0.0, 1.0);
  float crown = sin(clamp(vCut.y / vCut.z, 0.0, 1.0) * 3.14159);
  vec3 gold = mix(vec3(0.24, 0.105, 0.04), vec3(0.86, 0.53, 0.29), smoothstep(0.12, 0.72, lit));
  gold = mix(gold, vec3(1.0, 0.87, 0.68), smoothstep(0.7, 1.0, lit) * 0.8 + shine * 0.4);
  gold *= 0.46 + 0.72 * crown;
  vec3 wall = vec3(0.085, 0.04, 0.03) + gold * 0.12;
  vec3 make = vCut.x < 0.5 ? gem : vCut.x < 1.5 ? gold : wall;
  vec4 color = mix(vec4(make, 1.0), print, vState.x);
  float joint = (1.0 - smoothstep(0.0, 1.7, vCut.y)) + 0.3 * (1.0 - smoothstep(0.0, 9.0, vCut.y));
  float light = joint * vState.z * mix(0.4, 1.0, print.a) * (vCut.x < 1.5 ? 1.0 : 0.0);
  color.rgb += mix(vec3(0.36, 0.84, 1.0), vec3(1.0), joint * 0.45) * light;
  color.a = min(1.0, color.a + light * 0.6);
  color *= vState.y;
  if (color.a < 0.004) discard;
  gl_FragColor = color;
}`;

/* Nanites on the joint: each runs along one edge of its plate while the plate
   seats, and is gone with the joint's light. */
const SPARK_VERTEX = `
precision highp float;
attribute vec4 aEdge;
attribute vec2 aRand;
uniform vec4 uRect;
uniform vec2 uCanvas;
uniform float uP;
uniform float uRatio;
varying float vLight;
void main() {
  float start = aRand.x * ${(LAST - FLIGHT).toFixed(3)} + ${(FLIGHT * 0.72).toFixed(3)};
  float t = clamp((uP - start) / ${(FLIGHT * 0.28 + 1 - LAST).toFixed(3)}, 0.0, 1.0);
  vec2 at = uRect.xy + mix(aEdge.xy, aEdge.zw, fract(aRand.y + t * 0.9));
  vLight = smoothstep(0.0, 0.2, t) * (1.0 - smoothstep(0.55, 1.0, t));
  gl_PointSize = (3.0 + fract(aRand.y * 7.0) * 4.0) * uRatio;
  gl_Position = vec4(at.x / uCanvas.x * 2.0 - 1.0, 1.0 - at.y / uCanvas.y * 2.0, -0.95, vLight > 0.0 ? 1.0 : 0.0);
}`;

/* One ice nanite: a hexagon with a lit heart. */
const SPARK_FRAGMENT = `
precision mediump float;
varying float vLight;
void main() {
  vec2 p = abs(gl_PointCoord - 0.5);
  float hex = max(p.x * 0.866 + p.y * 0.5, p.y);
  float body = 1.0 - smoothstep(0.34, 0.46, hex);
  float heart = 1.0 - smoothstep(0.0, 0.26, hex);
  float a = (body * 0.34 + heart * 0.6) * vLight;
  gl_FragColor = vec4(mix(vec3(0.42, 0.88, 1.0), vec3(1.0), heart * 0.8) * a, a * 0.6);
}`;

/* A rule's light: it runs along the seat from its left end, a bright head on
   a thin line, and is absorbed as it arrives. */
const RAIL_VERTEX = `
precision highp float;
attribute vec4 aRail;
attribute vec2 aCorner;
uniform vec4 uScroll;
uniform float uTop;
uniform vec2 uCanvas;
varying vec3 vRun;
void main() {
  float p = clamp((uScroll.x + uScroll.y * ${RUN_FROM.toFixed(2)} - aRail.z) / (uScroll.y * ${RUN_FOR.toFixed(2)}), 0.0, 1.0);
  if (aRail.z < uScroll.z) p = 1.0;
  p = mix(p, 1.0, uScroll.w);
  float q = 1.0 - p;
  float head = 1.0 - q * q;
  float along = aCorner.x;
  vec2 at = vec2(aRail.x + (aRail.y - aRail.x) * along, aRail.z - uTop + aCorner.y * 5.0);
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

type Point = readonly [number, number];
/** The setting's width: broad, as on the suit. */
const rimOf = (kite: number) => Math.min(17, Math.max(3, kite * 0.1));
const TALL = 1.55;

/** Cuts a polygon at the print's box. */
function trim(polygon: Point[], w: number, h: number) {
  let shape = polygon;
  const sides: readonly (readonly [0 | 1, number, 1 | -1])[] = [[0, 0, 1], [0, w, -1], [1, 0, 1], [1, h, -1]];
  for (const [axis, at, sign] of sides) {
    const next: Point[] = [];
    shape.forEach((a, index) => {
      const b = shape[(index + 1) % shape.length];
      const inA = (a[axis] - at) * sign >= 0;
      const inB = (b[axis] - at) * sign >= 0;
      if (inA) next.push(a);
      if (inA !== inB) {
        const u = (at - a[axis]) / (b[axis] - a[axis]);
        next.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]);
      }
    });
    shape = next;
  }
  return shape;
}

/** Cuts a print into the suit's kite plates, only where there is ink: a
 * lattice of tall lozenges, each a cut gem, a bevelled rim and a wall. */
function cutPlates(print: HTMLCanvasElement, w: number, h: number, kite: number, seed: number) {
  const random = seeded(seed);
  const columns = Math.max(2, Math.round((w / kite) * 2));
  const rows = Math.max(2, Math.round((h / (kite * TALL)) * 2));
  const stepX = w / columns;
  const stepY = h / rows;
  const context = (() => {
    const reader = print.ownerDocument.createElement("canvas");
    reader.width = columns * 6;
    reader.height = rows * 6;
    const pen = reader.getContext("2d", { willReadFrequently: true });
    pen?.drawImage(print, 0, 0, reader.width, reader.height);
    return pen;
  })();
  if (!context) return null;
  const ink = context.getImageData(0, 0, columns * 6, rows * 6).data;
  // The lattice's corners, each a little off true, shared by its neighbours.
  const corners = new Map<string, Point>();
  const corner = (column: number, row: number): Point => {
    const key = `${column},${row}`;
    let at = corners.get(key);
    if (!at) {
      at = [(column + (random() - 0.5) * 0.24) * stepX, (row + (random() - 0.5) * 0.24) * stepY];
      corners.set(key, at);
    }
    return at;
  };
  const plates: number[] = [];
  const sparks: number[] = [];
  const rim = rimOf(kite);
  const deep = Math.min(26, kite * 0.2);
  let count = 0;
  for (let row = 0; row <= rows; row += 1)
    for (let column = 0; column <= columns; column += 1) {
      if ((row + column) % 2) continue;
      const shape = trim(
        [corner(column, row - 1), corner(column + 1, row), corner(column, row + 1), corner(column - 1, row)],
        w,
        h,
      );
      if (shape.length < 3) continue;
      let inked = false;
      for (let y = Math.max(0, (row - 1) * 6); y < Math.min(rows * 6, (row + 1) * 6) && !inked; y += 1)
        for (let x = Math.max(0, (column - 1) * 6); x < Math.min(columns * 6, (column + 1) * 6) && !inked; x += 1)
          inked =
            Math.abs(x + 0.5 - column * 6) + Math.abs(y + 0.5 - row * 6) < 6.6 &&
            ink[(y * columns * 6 + x) * 4 + 3] > 12;
      if (!inked) continue;
      const cx = shape.reduce((sum, [x]) => sum + x, 0) / shape.length;
      const cy = shape.reduce((sum, [, y]) => sum + y, 0) / shape.length;
      // One after the other, along the line and a little down it.
      const order = Math.min(1, Math.max(0, (cx / w) * 0.8 + (cy / h) * 0.14 + random() * 0.06));
      const spin = random();
      const tone = random();
      const lean = random();
      const vertex = (x: number, y: number, z: number, edge: number, normal: readonly number[], part: number) =>
        plates.push(x, y, z, edge, normal[0], normal[1], normal[2], part, cx, cy, order, spin, tone, lean);
      const tilt = (nx: number, ny: number, nz: number) => {
        const length = Math.hypot(nx, ny, nz) || 1;
        return [nx / length, ny / length, nz / length] as const;
      };
      const inner = shape.map(([x, y]): Point => {
        const reach = Math.hypot(cx - x, cy - y) || 1;
        const by = Math.min(0.42, (rim * 1.7) / reach);
        return [x + (cx - x) * by, y + (cy - y) * by];
      });
      const face = rim * 0.8;
      shape.forEach((a, index) => {
        const next = (index + 1) % shape.length;
        const b = shape[next];
        const ai = inner[index];
        const bi = inner[next];
        // The edge's outward direction.
        const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const side = (b[1] - a[1]) * (a[0] - cx) - (b[0] - a[0]) * (a[1] - cy) >= 0 ? 1 : -1;
        const ox = ((b[1] - a[1]) / length) * side;
        const oy = (-(b[0] - a[0]) / length) * side;
        const wall = [ox, oy, 0] as const;
        vertex(a[0], a[1], -deep, 0, wall, 2);
        vertex(b[0], b[1], -deep, 0, wall, 2);
        vertex(a[0], a[1], 0, 0, wall, 2);
        vertex(b[0], b[1], -deep, 0, wall, 2);
        vertex(b[0], b[1], 0, 0, wall, 2);
        vertex(a[0], a[1], 0, 0, wall, 2);
        const bevel = tilt(ox * 0.75, oy * 0.75, 0.66);
        vertex(a[0], a[1], 0, 0, bevel, 1);
        vertex(b[0], b[1], 0, 0, bevel, 1);
        vertex(ai[0], ai[1], face, rim, bevel, 1);
        vertex(b[0], b[1], 0, 0, bevel, 1);
        vertex(bi[0], bi[1], face, rim, bevel, 1);
        vertex(ai[0], ai[1], face, rim, bevel, 1);
        const gem = tilt(ox * 0.42, oy * 0.42, 0.9);
        vertex(ai[0], ai[1], face, rim, gem, 0);
        vertex(bi[0], bi[1], face, rim, gem, 0);
        vertex(cx, cy, face + kite * 0.09, rim * 4, gem, 0);
        sparks.push(a[0], a[1], b[0], b[1], order, random());
      });
      count += shape.length * 15;
    }
  return { plates: new Float32Array(plates), count, sparks: new Float32Array(sparks), sparkCount: sparks.length / SPARK_STRIDE };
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
  let plateProgram: Program | null = null;
  let sparkProgram: Program | null = null;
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
      gl.deleteBuffer(piece.plates);
      gl.deleteBuffer(piece.sparks);
    }
    piece.texture = null;
    piece.plates = null;
    piece.sparks = null;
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
    plateProgram = sparkProgram = railProgram = null;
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
      // A phone's own pixels are fine enough.
      antialias: !coarse,
      depth: true,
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
    plateProgram = link(gl, PLATE_VERTEX, PLATE_FRAGMENT, ["aSeat", "aFace", "aHeart", "aRand"], ["uRect", "uCanvas", "uKite", "uRim", "uP", "uPrint"]);
    sparkProgram = link(gl, SPARK_VERTEX, SPARK_FRAGMENT, ["aEdge", "aRand"], ["uRect", "uCanvas", "uP", "uRatio"]);
    railProgram = link(gl, RAIL_VERTEX, RAIL_FRAGMENT, ["aRail", "aCorner"], ["uScroll", "uTop", "uCanvas"]);
    if (!plateProgram || !sparkProgram || !railProgram) {
      failed = true;
      close();
      return false;
    }
    canvas.addEventListener("webglcontextlost", lost);
    gl.enable(gl.BLEND);
    gl.enable(gl.SCISSOR_TEST);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthFunc(gl.LEQUAL);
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
        written: -1, shown: 1, kite: 1, plates: null, plateCount: 0, sparks: null, sparkCount: 0, texture: null, stamp: "",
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
    // Few and large: a figure is some thirty plates, a title some forty.
    const kite = piece.picture
      ? piece.w / 4.6
      : piece.tone
        ? piece.h * 0.46
        : Math.max(34, piece.h * 0.3);
    piece.kite = kite;
    const made = cutPlates(print, piece.w, piece.h, kite, Math.round(piece.w * 7 + piece.h));
    if (!made) return;
    piece.texture ??= gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, piece.texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, print);
    print.width = print.height = 0;
    piece.plates ??= gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, piece.plates);
    gl.bufferData(gl.ARRAY_BUFFER, made.plates, gl.STATIC_DRAW);
    piece.plateCount = made.count;
    piece.sparks ??= gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, piece.sparks);
    gl.bufferData(gl.ARRAY_BUFFER, made.sparks, gl.STATIC_DRAW);
    piece.sparkCount = made.sparkCount;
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
  /** Nothing is drawn outside the print's own box: no plate over a line of
   * text, over the runway, or over a neighbour. */
  const frameOn = (context: WebGLRenderingContext, piece: Piece, top: number, span: number) => {
    context.scissor(
      Math.floor(piece.x * ratio),
      Math.floor((span - (piece.y - top) - piece.h) * ratio),
      Math.ceil(piece.w * ratio),
      Math.ceil(piece.h * ratio),
    );
  };
  const bindPlates = (context: WebGLRenderingContext, program: Program, buffer: WebGLBuffer | null) => {
    context.bindBuffer(context.ARRAY_BUFFER, buffer);
    context.vertexAttribPointer(program.attributes[0], 4, context.FLOAT, false, PLATE_STRIDE * 4, 0);
    context.vertexAttribPointer(program.attributes[1], 4, context.FLOAT, false, PLATE_STRIDE * 4, 16);
    context.vertexAttribPointer(program.attributes[2], 2, context.FLOAT, false, PLATE_STRIDE * 4, 32);
    context.vertexAttribPointer(program.attributes[3], 4, context.FLOAT, false, PLATE_STRIDE * 4, 40);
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
      write(piece, smooth(PRINTED - 0.03, 1, p));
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
    gl.scissor(0, 0, canvas.width, canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (lit && plateProgram && sparkProgram) {
      const { attributes, uniforms } = plateProgram;
      gl.useProgram(plateProgram.program);
      gl.enable(gl.DEPTH_TEST);
      for (let index = 0; index < 4; index += 1) gl.enableVertexAttribArray(attributes[index]);
      gl.uniform2f(uniforms.uCanvas, width, span);
      gl.uniform1i(uniforms.uPrint, 0);
      for (const piece of pieces) {
        if (!piece.armed || piece.shown <= 0 || piece.shown >= 1 || !near(piece, y, OVERSCAN)) continue;
        frameOn(gl, piece, top, span);
        gl.bindTexture(gl.TEXTURE_2D, piece.texture);
        bindPlates(gl, plateProgram, piece.plates);
        gl.uniform4f(uniforms.uRect, piece.x, piece.y - top, piece.w, piece.h);
        gl.uniform2f(uniforms.uKite, piece.kite / 2, (piece.kite * TALL) / 2);
        gl.uniform1f(uniforms.uRim, rimOf(piece.kite));
        gl.uniform1f(uniforms.uP, piece.shown / PRINTED);
        gl.drawArrays(gl.TRIANGLES, 0, piece.plateCount);
      }
      for (let index = 0; index < 4; index += 1) gl.disableVertexAttribArray(attributes[index]);
      gl.disable(gl.DEPTH_TEST);
      const light = sparkProgram;
      gl.useProgram(light.program);
      for (let index = 0; index < 2; index += 1) gl.enableVertexAttribArray(light.attributes[index]);
      gl.uniform2f(light.uniforms.uCanvas, width, span);
      gl.uniform1f(light.uniforms.uRatio, ratio);
      for (const piece of pieces) {
        if (!piece.armed || piece.shown <= 0 || piece.shown >= 1 || !near(piece, y, OVERSCAN)) continue;
        frameOn(gl, piece, top, span);
        gl.bindBuffer(gl.ARRAY_BUFFER, piece.sparks);
        gl.vertexAttribPointer(light.attributes[0], 4, gl.FLOAT, false, SPARK_STRIDE * 4, 0);
        gl.vertexAttribPointer(light.attributes[1], 2, gl.FLOAT, false, SPARK_STRIDE * 4, 16);
        gl.uniform4f(light.uniforms.uRect, piece.x, piece.y - top, piece.w, piece.h);
        gl.uniform1f(light.uniforms.uP, piece.shown / PRINTED);
        gl.drawArrays(gl.POINTS, 0, piece.sparkCount);
      }
      for (let index = 0; index < 2; index += 1) gl.disableVertexAttribArray(light.attributes[index]);
      gl.scissor(0, 0, canvas.width, canvas.height);
    }
    if (rules && railProgram) {
      const { attributes, uniforms } = railProgram;
      gl.useProgram(railProgram.program);
      gl.bindBuffer(gl.ARRAY_BUFFER, railBuffer);
      for (let index = 0; index < 2; index += 1) gl.enableVertexAttribArray(attributes[index]);
      gl.vertexAttribPointer(attributes[0], 4, gl.FLOAT, false, RAIL_STRIDE * 4, 0);
      gl.vertexAttribPointer(attributes[1], 2, gl.FLOAT, false, RAIL_STRIDE * 4, 16);
      gl.uniform4f(uniforms.uScroll, y, height, railDone, railSettle);
      gl.uniform1f(uniforms.uTop, top);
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
