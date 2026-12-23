/* MATTER (2026-12-23): the Rexonance page builds itself as it is scrolled.

   Owner: 「サイトデザインはスクロールで組み上がる方式に、WebGLなどを使って仕上げて」.
   The chapters' titles, the two large figures and the P14 picture are built
   as the suit is: dark lacquered plates with a thin gold edge, long shoulder
   feathers, narrow thigh plates and small joints, come up out of depth group
   by group, each at its own place, and seat into the very glyphs the page
   prints; the suit's gem closes a group. A thin line of nanite light runs
   along each joint and goes out; the same light runs into the tables' rules.
   Then the real DOM stands there and nothing is drawn.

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
/** A picture waits as a faint cast of itself, and its plates are its own. */
const GHOST = 0.14;
/** Where one plate of a picture sets out and where it is home, as shares of
 * the viewport's height; the last of its neighbours is late by LATE. */
const PLATE_FROM = 1.06;
const PLATE_HOME = 0.66;
const LATE = 0.3;
/** A rest seats the plates down to here: one whose middle is still under the
 * fold can reach far up into the screen. */
const REST_REACH = 1.4;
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
const DROP_MS = 1500;
/** One plate's share of a piece's run, and when the last one is seated: the
 * rest of the run lets the last joint's light go out. */
const FLIGHT = 0.26;
const LAST = 0.84;
/** The share of the run where the plates have become the print: the page's own
 * words come up over it in what is left. */
const PRINTED = 0.94;
/** Too faint to see, and still there for whoever asks (see write). */
const FAINT = 0.004;
/** Plates, sparks and rails, in floats a vertex. */
const PLATE_STRIDE = 16;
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
attribute vec4 aHeart;
attribute vec4 aRand;
uniform vec4 uRect;
uniform vec2 uCanvas;
uniform float uP;
uniform vec4 uTall;
uniform vec4 uDone;
varying vec4 vUv;
varying vec3 vNormal;
varying vec3 vGrain;
varying vec3 vPlace;
varying vec4 vCut;
varying vec4 vState;
void main() {
  float start = aRand.x * ${(LAST - FLIGHT).toFixed(3)};
  float t = clamp((uP - start) / ${FLIGHT.toFixed(3)}, 0.0, 1.0);
  // A picture can be taller than the screen: each of its plates goes by its
  // own place on the page (uTall: picture, scroll, viewport, document top).
  float place = uTall.w + aHeart.y;
  if (uTall.x > 0.5) {
    float run = (uTall.y + uTall.z * ${PLATE_FROM.toFixed(2)} - place) / (uTall.z * ${(PLATE_FROM - PLATE_HOME).toFixed(2)});
    t = clamp(run * ${(1 + LATE).toFixed(2)} - aRand.y * ${LATE.toFixed(2)}, 0.0, 1.0);
    if (place < uDone.y) t = mix(t, 1.0, uDone.z);
    if (place < uDone.x) t = 1.0;
  }
  float q = 1.0 - t;
  float far = q * q;
  // It turns about its own length, as a feather of the suit does, never far
  // enough to show its back.
  float angle = (0.62 + aRand.y * 0.62) * far * (aRand.w > 0.5 ? 1.0 : -1.0);
  float lean = (aRand.w - 0.5) * 0.9;
  vec2 along = aHeart.zw;
  vec3 axis = normalize(vec3(along * cos(lean) + vec2(-along.y, along.x) * sin(lean), 0.0));
  float c = cos(angle);
  float s = sin(angle);
  float body = 1.0 - smoothstep(0.84, 1.0, t);
  vec3 local = vec3(aSeat.xy - aHeart.xy, aSeat.z * body);
  vec3 turned = local * c + cross(axis, local) * s + axis * dot(axis, local) * (1.0 - c);
  vec3 normal = aFace.xyz * c + cross(axis, aFace.xyz) * s + axis * dot(axis, aFace.xyz) * (1.0 - c);
  vec3 grain = vec3(along, 0.0);
  grain = grain * c + cross(axis, grain) * s + axis * dot(axis, grain) * (1.0 - c);
  float z = turned.z - mix(1050.0, -260.0, uTall.x) * far + 9.0 * sin(3.14159 * smoothstep(0.7, 1.0, t));
  float scale = ${FOCAL.toFixed(1)} / (${FOCAL.toFixed(1)} - z);
  // A picture's plates close in from its sides, larger than they are at home.
  vec2 away = mix(vec2(0.0, 22.0), vec2((aHeart.x / uRect.z - 0.5) * uCanvas.x * 1.5, uTall.z * 0.16), uTall.x);
  vec2 at = uRect.xy + aHeart.xy + away * far + turned.xy * scale;
  vec2 flat_ = aSeat.xy - aHeart.xy;
  vUv = vec4(aSeat.xy / uRect.zw, dot(flat_, along), dot(flat_, vec2(-along.y, along.x)));
  vNormal = normal;
  vGrain = grain;
  // Lit from one side: a lamp up and to the left of the print.
  vPlace = vec3(uRect.zw * vec2(-0.1, -0.35) - (aHeart.xy + turned.xy), uRect.w * 0.9 + 120.0 - turned.z);
  vCut = vec4(aFace.w, aSeat.w, aRand.z, aRand.y);
  float after = uTall.x > 0.5 ? smoothstep(0.93, 1.0, t) : clamp((uP - start - ${FLIGHT.toFixed(3)}) / ${(1 - LAST).toFixed(3)}, 0.0, 1.0);
  vState = vec4(
    smoothstep(0.8, 1.0, t),
    smoothstep(0.0, 0.16, t),
    smoothstep(0.74, 0.96, t) * (1.0 - after) * (1.0 - after),
    t
  );
  gl_Position = vec4(at.x / uCanvas.x * 2.0 - 1.0, 1.0 - at.y / uCanvas.y * 2.0, clamp(-z / 2400.0 - (aFace.w > 2.5 ? 0.002 : 0.0), -0.9, 0.9), t > 0.0 ? 1.0 : 0.0);
}`;

/* The suit's own make. A plate is deep violet and blue lacquer over brushed
   relief, a step cut inside its thin gold edge, on a dark bronze wall; the
   lamp's streak crosses its grain as it turns. A gem is a lozenge cut in
   facets round a low star. Both stay a third under the art's own light: the
   print is the star. As a plate seats, its print comes up through it and the
   edge closes into the joint. */
const PLATE_FRAGMENT = `
precision mediump float;
uniform sampler2D uPrint;
uniform mediump float uJoint;
uniform float uOwn;
varying vec4 vUv;
varying vec3 vNormal;
varying vec3 vGrain;
varying vec3 vPlace;
varying vec4 vCut;
varying vec4 vState;
float hash(float n) { return fract(sin(n * 12.9898) * 43758.5); }
void main() {
  vec4 print = texture2D(uPrint, vUv.xy);
  vec3 n = normalize(vNormal);
  vec3 lamp = normalize(vPlace);
  vec3 half_ = normalize(lamp + vec3(0.0, 0.0, 1.0));
  float key = clamp(dot(n, lamp), 0.0, 1.0);
  // Brushed along the plate's length, so the streak runs across it.
  float brush = hash(floor(vUv.w * 1.4) + vCut.z * 57.0);
  float across = dot(normalize(vGrain + n * (brush - 0.5) * 0.14), half_);
  float streak = pow(clamp(1.0 - across * across, 0.0, 1.0), 70.0) * smoothstep(0.35, 0.95, dot(n, half_));
  float gloss = pow(clamp(dot(n, half_), 0.0, 1.0), 48.0);
  vec3 lacquer = mix(vec3(0.24, 0.08, 0.62), vec3(0.04, 0.2, 0.68), smoothstep(0.25, 0.8, vCut.z));
  lacquer = mix(lacquer, vec3(0.6, 0.05, 0.46), step(0.72, vCut.z) * 0.8);
  vec3 sheen = mix(vec3(0.42, 0.3, 0.98), vec3(0.24, 0.66, 1.0), smoothstep(0.25, 0.8, vCut.z));
  vec3 plate = lacquer * (0.35 + 1.25 * key) * (0.86 + 0.28 * brush);
  plate += sheen * (streak * 0.56 + gloss * 0.26 + 0.05 * key);
  // The second layer: a step inside the edge, a third of the way to the ridge.
  float inset = clamp(vCut.x * 300.0, 2.6, 9.0);
  float step_ = smoothstep(inset - 1.4, inset - 0.2, vCut.y) - smoothstep(inset + 0.2, inset + 1.6, vCut.y);
  plate *= 1.0 - 0.6 * step_;
  plate += sheen * 0.2 * (smoothstep(inset + 0.8, inset + 1.8, vCut.y) - smoothstep(inset + 2.0, inset + 4.4, vCut.y)) * key;
  // The gem, sparely: a lozenge in facets round a star.
  float away = clamp(1.0 - vCut.y / max(vCut.w, 1.0), 0.0, 1.0);
  float facet = floor((atan(vUv.w, vUv.z) / 6.2832 + 0.5) * 8.0);
  float cut = hash(facet + vCut.z * 9.0);
  vec3 gem = mix(vec3(0.07, 0.2, 0.72), vec3(0.1, 0.5, 0.86), cut) * (0.4 + 0.7 * key);
  gem = mix(vec3(0.72, 0.3, 0.72), gem, smoothstep(0.04, 0.5, away));
  gem += vec3(0.62, 0.6, 0.66) * exp(-away * away * 34.0) + vec3(0.4, 0.6, 0.7) * gloss * 0.4;
  vec3 gold = mix(vec3(0.15, 0.07, 0.028), vec3(0.62, 0.39, 0.2), smoothstep(0.1, 0.8, key));
  gold += vec3(0.5, 0.42, 0.3) * (streak * 0.7 + gloss * 0.8);
  vec3 wall = vec3(0.04, 0.022, 0.03) + gold * 0.3 * key;
  vec3 make = vCut.x < 0.5 ? plate : vCut.x < 1.5 ? gold : vCut.x < 2.5 ? wall : gem;
  // A picture's plate, or a figure's, is that piece of it, under the lamp.
  vec3 own = print.rgb * (0.5 + 0.5 * key + 0.3 * brush * streak) + print.a * sheen * (streak * 0.4 + gloss * 0.16);
  own = vCut.x < 0.5 || vCut.x > 2.5 ? own : vCut.x < 1.5 ? print.rgb * 0.6 + print.a * mix(gold, sheen, 0.5) * 0.8 : print.rgb * 0.24;
  vec4 color = uOwn > 0.5 ? mix(vec4(own, print.a), print, vState.x) : mix(vec4(make, 1.0), vCut.z > 1.5 ? vec4(0.0) : print, vState.x);
  float joint = (1.0 - smoothstep(0.0, 1.7, vCut.y)) + 0.3 * (1.0 - smoothstep(0.0, 9.0, vCut.y));
  float light = joint * vState.z * mix(uOwn > 0.5 ? 0.0 : 0.4, 1.0, print.a) * (vCut.x < 1.5 ? 1.0 : 0.0) * uJoint;
  color.rgb += mix(vec3(0.36, 0.84, 1.0), vec3(1.0), joint * 0.45) * light;
  // Never brighter than it is dense: the chapters' grounds can be light.
  color.a = min(1.0, color.a + light);
  color.rgb = min(color.rgb, vec3(color.a));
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
  gl_FragColor = vec4(mix(vec3(0.42, 0.88, 1.0), vec3(1.0), heart * 0.8) * a, a);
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
  gl_FragColor = vec4(tone * a, a);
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

/** The colour stops of a computed gradient. */
function stopsOf(image: string) {
  return [...image.matchAll(/(rgba?\([^)]+\))\s+([\d.]+)%/g)].map(
    ([, color, at]) => [Number(at) / 100, color] as const,
  );
}

const CJK = (glyph: string) => glyph.charCodeAt(0) > 0x2e7f;
const KANA = /[\u3040-\u30ff]/;

/** Prints an element's own glyphs into a canvas, each where the page set it.
 * Canvas text has no `palt`, so a kana is centred in the advance the layout
 * gave it (less the space the engine set beside a digit); every other glyph
 * stands on its own origin. */
function printGlyphs(el: HTMLElement, box: DOMRect, pad: number, ratio: number) {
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
    const across = /90deg/.test(own.backgroundImage);
    const gradient = context.createLinearGradient(
      pad, pad, across ? pad + box.width : pad, across ? pad : pad + box.height,
    );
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
  const sizes: number[] = [];
  for (const { at, style } of set) {
    context.font = `${style.fontWeight} 100px ${style.fontFamily}`;
    const face = context.measureText("0");
    const extent = face.fontBoundingBoxAscent + face.fontBoundingBoxDescent;
    if (!extent) return null;
    // The first line of a title can be set in its own size: the line box
    // says which.
    sizes.push((at.height / extent) * 100);
  }
  const beside = (index: number, other: number) =>
    Boolean(set[other]) && set[other].at.top === set[index].at.top && !CJK(set[other].glyph);
  // The space between a digit and a Japanese glyph (`text-autospace`, an
  // eighth of an em): Chromium ends the glyph before it with it, WebKit starts
  // the glyph after it. A digit with more than its own advance says which.
  let lead = 0;
  let tail = 0;
  for (let index = 1; index < set.length; index += 1) {
    if (!CJK(set[index].glyph) || !beside(index, index - 1)) continue;
    const { glyph, at, style } = set[index - 1];
    const size = sizes[index - 1];
    context.font = `${style.fontWeight} ${size}px ${style.fontFamily}`;
    const extra = at.width - context.measureText(glyph).width - (parseFloat(style.letterSpacing) || 0);
    if (extra > size * 0.05) tail = extra / size;
    else if (view.CSS?.supports?.("text-autospace", "normal")) lead = 0.125;
    break;
  }
  for (let index = 0; index < set.length; index += 1) {
    const { glyph, at, style } = set[index];
    const size = sizes[index];
    context.font = `${style.fontWeight} ${size}px ${style.fontFamily}`;
    const baseline = at.top - box.top + pad + context.measureText("0").fontBoundingBoxAscent;
    let x = at.left - box.left + pad;
    const before = CJK(glyph) && beside(index, index - 1) ? lead * size : 0;
    x += before;
    if (KANA.test(glyph)) {
      const ink = context.measureText(glyph);
      const after = (beside(index, index + 1) ? tail * size : 0) + (parseFloat(style.letterSpacing) || 0);
      const inkWidth = ink.actualBoundingBoxLeft + ink.actualBoundingBoxRight;
      x += (at.width - before - after - inkWidth) / 2 + ink.actualBoundingBoxLeft;
    }
    context.fillText(glyph, x, baseline);
  }
  return set.length ? canvas : null;
}

/** A picture as the page shows it: fitted, faded and cut by its own sheet,
 * with the quiet its figures lay on it (`veils`). */
function printPicture(
  image: HTMLImageElement,
  /** The same picture, already decoded at its size where the browser can. */
  source: CanvasImageSource,
  width: number,
  height: number,
  ratio: number,
) {
  const document = image.ownerDocument;
  const view = document.defaultView!;
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(width * ratio);
  canvas.height = Math.ceil(height * ratio);
  const context = canvas.getContext("2d");
  if (!context) return null;
  const style = view.getComputedStyle(image);
  const { w, h, x, y } = fitOf(image, style, width, height);
  context.scale(ratio, ratio);
  const cut = /polygon\((.*)\)/.exec(style.clipPath)?.[1];
  if (cut) {
    cut.split(",").forEach((point, index) => {
      const [px, py] = point.trim().split(/\s+(?![^(]*\))/).map((value, axis) => lengthOf(value, axis ? height : width));
      if (index) context.lineTo(px, py);
      else context.moveTo(px, py);
    });
    context.clip();
  }
  context.drawImage(source, x, y, w, h);
  const paint = (image_: string, left: number, top: number, wide: number, tall: number) => {
    const across = /90deg/.test(image_);
    const gradient = context.createLinearGradient(left, top, across ? left + wide : left, across ? top : top + tall);
    for (const [at, color] of stopsOf(image_)) gradient.addColorStop(at, color);
    context.fillStyle = gradient;
    context.fillRect(left, top, wide, tall);
  };
  context.globalCompositeOperation = "destination-in";
  const masks = style.maskImage || style.webkitMaskImage || "";
  for (const mask of masks.split(/,\s*(?=linear-gradient)/))
    if (stopsOf(mask).length > 1) paint(mask, 0, 0, width, height);
  // A figure's veil is a child of the figure, over the picture.
  context.globalCompositeOperation = "source-atop";
  const home = image.getBoundingClientRect();
  for (const figure of image.parentElement?.querySelectorAll<HTMLElement>(":scope > .rxc-figures > .rxc-figure") ?? []) {
    const veil = view.getComputedStyle(figure, "::before");
    if (stopsOf(veil.backgroundImage).length < 2) continue;
    const at = figure.getBoundingClientRect();
    const [left, top] = [parseFloat(veil.left), parseFloat(veil.top)];
    paint(veil.backgroundImage, at.left - home.left + left, at.top - home.top + top, parseFloat(veil.width), parseFloat(veil.height));
  }
  return canvas;
}

/** A computed length or share of `whole`, or a sum of the two. */
function lengthOf(value: string, whole: number) {
  let sum = 0;
  for (const [, sign, amount, unit] of value.matchAll(/(^|[-+]\s+|\()?(-?[\d.]+)(px|%)/g))
    sum += (sign?.startsWith("-") ? -1 : 1) * Number(amount) * (unit === "%" ? whole / 100 : 1);
  return sum;
}

/** Where `object-fit` and `object-position` put a picture in its box. */
function fitOf(image: HTMLImageElement, style: CSSStyleDeclaration, width: number, height: number) {
  const across = width / image.naturalWidth;
  const down = height / image.naturalHeight;
  const contain = style.objectFit === "contain";
  const filled = style.objectFit === "fill";
  const scale = contain ? Math.min(across, down) : Math.max(across, down);
  const w = filled ? width : image.naturalWidth * scale;
  const h = filled ? height : image.naturalHeight * scale;
  const [left, top] = style.objectPosition.split(" ");
  return { w, h, x: lengthOf(left, width - w), y: lengthOf(top, height - h) };
}

type Point = readonly [number, number];

/** Keeps the part of a convex shape where x * nx + y * ny <= d. */
function trim(shape: readonly Point[], nx: number, ny: number, d: number) {
  const next: Point[] = [];
  shape.forEach((a, index) => {
    const b = shape[(index + 1) % shape.length];
    const da = a[0] * nx + a[1] * ny - d;
    const db = b[0] * nx + b[1] * ny - d;
    if (da <= 0) next.push(a);
    if (da <= 0 !== db <= 0) {
      const u = da / (da - db);
      next.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]);
    }
  });
  return next;
}

/** The suit's plates by group: the lean from the horizontal, how much longer
 * than wide they are, and their share of the common area. The small joints
 * stand at a group's end, toward the next. */
const KINDS = [
  // The shoulders' feathers, one way and the other.
  { lean: 0.98, long: 5.4, share: 1.6 },
  // The thighs' narrow plates.
  { lean: 1.42, long: 4.2, share: 1 },
  { lean: 2.08, long: 4.8, share: 1.35 },
  // The skirt's broad blades.
  { lean: 0.66, long: 3.4, share: 1.25 },
] as const;

/** Cuts a print into armour, only where there is ink: slanted groups, each of
 * one kind of plate, each plate with a relief, a gold edge and a wall; a gem
 * closes every group. */
function cutPlates(print: HTMLCanvasElement, w: number, h: number, count: number, seed: number) {
  const random = seeded(seed);
  const columns = 160;
  const rows = Math.max(12, Math.round((columns * h) / w));
  const reader = print.ownerDocument.createElement("canvas");
  reader.width = columns;
  reader.height = rows;
  const pen = reader.getContext("2d", { willReadFrequently: true });
  if (!pen) return null;
  pen.drawImage(print, 0, 0, columns, rows);
  const ink = pen.getImageData(0, 0, columns, rows).data;
  const dot = w / columns;
  let left = columns;
  let right = 0;
  let top = rows;
  let bottom = 0;
  for (let y = 0; y < rows; y += 1)
    for (let x = 0; x < columns; x += 1)
      if (ink[(y * columns + x) * 4 + 3] > 12) {
        left = Math.min(left, x);
        right = Math.max(right, x + 1);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y + 1);
      }
  if (right <= left) return null;
  // The box the armour covers: the ink and a little air, inside the print.
  const air = h * 0.05;
  const x0 = Math.max(0, left * dot - air);
  const x1 = Math.min(w, right * dot + air);
  const y0 = Math.max(0, top * dot - air);
  const y1 = Math.min(h, bottom * dot + air);
  const bw = x1 - x0;
  const bh = y1 - y0;
  // The ink in each row up to a column, so a plate asks once a row.
  const sums = new Uint16Array((columns + 1) * rows);
  for (let y = 0; y < rows; y += 1)
    for (let x = 0; x < columns; x += 1)
      sums[y * (columns + 1) + x + 1] = sums[y * (columns + 1) + x] + (ink[(y * columns + x) * 4 + 3] > 12 ? 1 : 0);
  const inked = (shape: readonly Point[]) => {
    let from = Infinity;
    let to = -Infinity;
    for (const [, y] of shape) {
      from = Math.min(from, y);
      to = Math.max(to, y);
    }
    // A cell to spare on every side: a plate left out is a hole in the print.
    for (let y = Math.max(0, Math.floor(from / dot)); y < rows && y * dot < to; y += 1) {
      const line = Math.min(to, Math.max(from, (y + 0.5) * dot));
      let start = Infinity;
      let end = -Infinity;
      for (let index = 0; index < shape.length; index += 1) {
        const a = shape[index];
        const b = shape[(index + 1) % shape.length];
        if (a[1] === b[1] || (line - a[1]) * (line - b[1]) > 0) continue;
        const x = a[0] + ((b[0] - a[0]) * (line - a[1])) / (b[1] - a[1]);
        start = Math.min(start, x);
        end = Math.max(end, x);
      }
      const first = Math.max(0, Math.floor(start / dot) - 1);
      const last = Math.min(columns, Math.ceil(end / dot) + 1);
      if (last > first && sums[y * (columns + 1) + last] > sums[y * (columns + 1) + first]) return true;
    }
    return false;
  };
  const plates: number[] = [];
  // Drawn after every plate: a gem that goes out lets the ones under it show.
  const gems: number[] = [];
  const sparks: number[] = [];
  let vertices = 0;
  /** One plate, or one gem, as a solid. */
  const cast = (shape: readonly Point[], ax: number, ay: number, order: number, edge: number, deep: number, gem: boolean) => {
    const cx = shape.reduce((sum, [x]) => sum + x, 0) / shape.length;
    const cy = shape.reduce((sum, [, y]) => sum + y, 0) / shape.length;
    // (A gem is marked by its tone: it lies over the plates and goes out as
    // it closes them.)
    const tone = random() + (gem ? 2 : 0);
    const lean = random();
    const inner: Point[] = [];
    let reach = Infinity;
    const outward = shape.map((a, index) => {
      const b = shape[(index + 1) % shape.length];
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const nx = (b[1] - a[1]) / length;
      const ny = -(b[0] - a[0]) / length;
      const away = (a[0] - cx) * nx + (a[1] - cy) * ny;
      reach = Math.min(reach, Math.abs(away));
      return away >= 0 ? ([nx, ny] as const) : ([-nx, -ny] as const);
    });
    const spin = gem ? reach : random();
    for (const [x, y] of shape) {
      const by = Math.min(0.5, edge / Math.max(1, reach));
      inner.push([x + (cx - x) * by, y + (cy - y) * by]);
    }
    const vertex = (x: number, y: number, z: number, off: number, nx: number, ny: number, nz: number, part: number) => {
      const length = Math.hypot(nx, ny, nz) || 1;
      (gem ? gems : plates).push(x, y, z, off, nx / length, ny / length, nz / length, part, cx, cy, ax, ay, order, spin, tone, lean);
      vertices += 1;
    };
    shape.forEach((a, index) => {
      const next = (index + 1) % shape.length;
      const b = shape[next];
      const ai = inner[index];
      const bi = inner[next];
      const [ox, oy] = outward[index];
      vertex(a[0], a[1], -deep, 0, ox, oy, 0, 2);
      vertex(b[0], b[1], -deep, 0, ox, oy, 0, 2);
      vertex(a[0], a[1], 0, 0, ox, oy, 0, 2);
      vertex(b[0], b[1], -deep, 0, ox, oy, 0, 2);
      vertex(b[0], b[1], 0, 0, ox, oy, 0, 2);
      vertex(a[0], a[1], 0, 0, ox, oy, 0, 2);
      const rise = edge * 0.8;
      vertex(a[0], a[1], 0, 0, ox * 0.8, oy * 0.8, 0.6, 1);
      vertex(b[0], b[1], 0, 0, ox * 0.8, oy * 0.8, 0.6, 1);
      vertex(ai[0], ai[1], rise, edge, ox * 0.8, oy * 0.8, 0.6, 1);
      vertex(b[0], b[1], 0, 0, ox * 0.8, oy * 0.8, 0.6, 1);
      vertex(bi[0], bi[1], rise, edge, ox * 0.8, oy * 0.8, 0.6, 1);
      vertex(ai[0], ai[1], rise, edge, ox * 0.8, oy * 0.8, 0.6, 1);
      // The relief: a ridge along the plate's length.
      const slope = gem ? 0.5 : 0.34;
      // (A plate's own depth rides under its part number.)
      const part = gem ? 3 : Math.min(0.45, reach / 1000);
      vertex(ai[0], ai[1], rise, edge, ox * slope, oy * slope, 0.92, part);
      vertex(bi[0], bi[1], rise, edge, ox * slope, oy * slope, 0.92, part);
      vertex(cx, cy, rise + reach * 0.3, reach, ox * slope, oy * slope, 0.92, part);
      sparks.push(a[0], a[1], b[0], b[1], order, random());
    });
  };
  const area = (bw * bh) / count;
  // The groups: bands that lean one way and the other, in one or two decks.
  const decks = bh > bw * 0.7 ? 2 : 1;
  const bands = Math.max(2, Math.min(6, Math.round(bw / (bh / decks) / 0.95)));
  const total = bands * decks;
  const seam = Array.from({ length: bands + 1 }, (_, index) => ({
    at: x0 + (bw * (index + (index % bands ? (random() - 0.5) * 0.34 : 0))) / bands,
    lean: index % bands ? (index % 2 ? 0.34 : -0.3) + (random() - 0.5) * 0.16 : 0,
  }));
  const box: Point[] = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const middle = (y0 + y1) / 2;
  const shelf = y0 + bh * (0.46 + random() * 0.1);
  for (let deck = 0; deck < decks; deck += 1)
    for (let band = 0; band < bands; band += 1) {
      let ground: Point[] = box;
      const a = seam[band];
      const b = seam[band + 1];
      if (band) ground = trim(ground, -1, a.lean, -(a.at - a.lean * middle));
      if (band < bands - 1) ground = trim(ground, 1, -b.lean, b.at - b.lean * middle);
      if (decks > 1) ground = deck ? trim(ground, -0.12, -1, -shelf - 0.12 * x0) : trim(ground, 0.12, 1, shelf + 0.12 * x0);
      if (ground.length < 3) continue;
      const group = deck * bands + band;
      const kind = KINDS[(group * 3 + (seed % 2)) % KINDS.length];
      const lean = kind.lean + (random() - 0.5) * 0.22;
      const ax = Math.cos(lean);
      const ay = Math.sin(lean);
      // In the plates' own measure (their length drawn in), a plain cell each.
      const into = ([x, y]: Point): Point => [(x * ax + y * ay) / kind.long, -x * ay + y * ax];
      const back = ([u, v]: Point): Point => [u * kind.long * ax - v * ay, u * kind.long * ay + v * ax];
      const own = ground.map(into);
      const step = Math.sqrt((area * kind.share) / kind.long);
      const us = own.map(([u]) => u);
      const vs = own.map(([, v]) => v);
      const hearts: Point[] = [];
      let odd = 0;
      for (let v = Math.min(...vs) - step * 0.2; v < Math.max(...vs) + step; v += step) {
        odd += 1;
        for (let u = Math.min(...us) - step * (odd % 2 ? 0.1 : 0.6); u < Math.max(...us) + step; u += step) {
          const chance = random();
          if (chance < 0.1) continue;
          hearts.push([u + (random() - 0.5) * step * 0.42, v + (random() - 0.5) * step * 0.2]);
          // A small joint beside a blade, oftener toward the next group.
          const end = Math.min(1, Math.max(0, ((back([u, v])[0] - x0) / bw) * bands - band));
          if (chance > 0.92 - end * end * 0.5)
            hearts.push([u + step * (0.34 + random() * 0.26), v + step * (random() - 0.5) * 0.5]);
        }
      }
      for (const heart of hearts) {
        let cell: Point[] = own;
        for (const other of hearts) {
          if (other === heart || cell.length < 3) continue;
          const nx = other[0] - heart[0];
          const ny = other[1] - heart[1];
          cell = trim(cell, nx, ny, (other[0] ** 2 + other[1] ** 2 - heart[0] ** 2 - heart[1] ** 2) / 2);
        }
        const shape = cell.map(back);
        if (shape.length < 3 || !inked(shape)) continue;
        const cx = shape.reduce((sum, [x]) => sum + x, 0) / shape.length;
        const cy = shape.reduce((sum, [, y]) => sum + y, 0) / shape.length;
        const within = Math.min(1, Math.max(0, ((cx - x0) / bw) * bands - band)) * 0.6 + ((cy - y0) / bh) * 0.25;
        const size = Math.sqrt(area);
        cast(shape, ax, ay, (group + within * 0.95) / total, Math.min(4.4, Math.max(1.1, size * 0.022)), Math.min(24, size * 0.16), false);
      }
      // The gem that closes the group, on the seam to the next.
      const gw = Math.sqrt(area) * 0.3;
      const gy = decks > 1 ? (deck ? shelf + (y1 - shelf) * 0.5 : y0 + (shelf - y0) * 0.5) : middle + (band % 2 ? 0.2 : -0.18) * bh;
      const gx = band < bands - 1 ? b.at + b.lean * (gy - middle) : x1 - bw * 0.06;
      const gem: Point[] = [[gx, gy - gw * 1.7], [gx + gw, gy], [gx, gy + gw * 1.7], [gx - gw, gy]];
      const cut = trim(trim(trim(trim(gem, -1, 0, -x0), 1, 0, x1), 0, -1, -y0), 0, 1, y1);
      if (cut.length > 2 && inked(cut)) cast(cut, 0, 1, (group + 0.97) / total, Math.max(1.6, gw * 0.16), gw * 0.3, true);
    }
  return { plates: new Float32Array([...plates, ...gems]), count: vertices, sparks: new Float32Array(sparks), sparkCount: sparks.length / SPARK_STRIDE };
}

/** Asks for a program. Nothing is read back here: the driver compiles while
 * the page goes on, and `settle` looks at it in a later slot. */
function request(gl: WebGLRenderingContext, vertex: string, fragment: string) {
  const program = gl.createProgram();
  if (!program) return null;
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  return program;
}
function settle(
  gl: WebGLRenderingContext,
  program: WebGLProgram,
  attributes: readonly string[],
  uniforms: readonly string[],
): Program | null {
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  return {
    program,
    attributes: attributes.map((name) => gl.getAttribLocation(program, name)),
    uniforms: Object.fromEntries(uniforms.map((name) => [name, gl.getUniformLocation(program, name)])),
  };
}

/** A piece in the making: one step an idle slot, so no frame carries it all. */
type Making = {
  readonly piece: Piece;
  readonly stamp: string;
  /** The picture, once it is decoded (`null` while it is on its way). */
  source: CanvasImageSource | null;
  asked: boolean;
  print: HTMLCanvasElement | null;
  cut: ReturnType<typeof cutPlates>;
};

const PRINTS: readonly (readonly [string, Tone])[] = [
  [".rxc-head > h2", "white"],
  ["#rxs-assembly-title", "white"],
  [".rxc-end-line > h2", "white"],
  [".rxc-figure > strong", "ice"],
];
/** The owner's own pictures: what the chapters are built of. */
const PICTURES = ".rxc-armour, .rxc-chip > img, .rxc-heart, .rxc-end-figure";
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
  /** The pictures' plates above this are home, whatever the offset says. */
  let plateDone = 0;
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
  let dropTimer = 0;
  let settleFrom = 0;
  let lastY = view.scrollY;
  let drawn = false;
  let failed = false;
  let measureQueued = false;
  let making: Making | null = null;
  /** The programs the driver is still at. */
  let asked: (WebGLProgram | null)[] | null = null;

  /* ---------------- the element's own paint ---------------- */
  const write = (piece: Piece, opacity: number) => {
    // Never quite nothing: the floating button keeps off words that are there
    // and steps over ones at exactly 0 (zeus-button.tsx, readAvoidText).
    const next = opacity > 0.995 ? -1 : Math.max(FAINT, Math.round(opacity * 100) / 100);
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
    asked = null;
    making = null;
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
      antialias: true,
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
    asked = [
      request(gl, PLATE_VERTEX, PLATE_FRAGMENT),
      request(gl, SPARK_VERTEX, SPARK_FRAGMENT),
      request(gl, RAIL_VERTEX, RAIL_FRAGMENT),
    ];
    canvas.addEventListener("webglcontextlost", lost);
    gl.enable(gl.BLEND);
    gl.enable(gl.SCISSOR_TEST);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthFunc(gl.LEQUAL);
    gl.clearColor(0, 0, 0, 0);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 1);
    return true;
  };
  /** The programs, once the driver has them. False: look again later. */
  const settled = () => {
    if (!gl || !asked) return true;
    const parallel = gl.getExtension("KHR_parallel_shader_compile");
    if (parallel?.COMPLETION_STATUS_KHR)
      for (const program of asked)
        if (program && !gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR)) return false;
    const [plate, spark, rail] = asked;
    asked = null;
    plateProgram = plate && settle(gl, plate, ["aSeat", "aFace", "aHeart", "aRand"], ["uRect", "uCanvas", "uP", "uPrint", "uJoint", "uOwn", "uTall", "uDone"]);
    sparkProgram = spark && settle(gl, spark, ["aEdge", "aRand"], ["uRect", "uCanvas", "uP", "uRatio"]);
    railProgram = rail && settle(gl, rail, ["aRail", "aCorner"], ["uScroll", "uTop", "uCanvas"]);
    if (!plateProgram || !sparkProgram || !railProgram) {
      failed = true;
      close();
      return true;
    }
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
  const stampOf = (piece: Piece) =>
    `${Math.round(piece.w)}x${Math.round(piece.h)}@${ratio}:${piece.el.textContent}`;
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
        written: -1, shown: 1, plates: null, plateCount: 0, sparks: null, sparkCount: 0, texture: null, stamp: "",
      };
      before.delete(el);
      piece.x = at.x - pad;
      piece.y = at.y - pad;
      piece.w = at.w + pad * 2;
      piece.h = at.h + pad * 2;
      if (piece.stamp && piece.stamp !== stampOf(piece)) forget(piece);
      const middle = piece.y + piece.h / 2;
      if (picture) {
        // From its first plate's start to its last one's seat, and a little
        // more: the plates lie on the picture before it takes over.
        piece.from = piece.y - height * PLATE_FROM;
        piece.to = piece.y + piece.h - height * (PLATE_HOME - 0.05);
        next.push(piece);
        return;
      }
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
  /** The picture, decoded and brought to its size away from this thread, where
   * the browser has workers: here it would hold a frame up. */
  let fetching: Worker | null = null;
  const fetchPicture = (now: Making, image: HTMLImageElement) => {
    now.asked = true;
    const have = (source: CanvasImageSource) => {
      if (making !== now) return void (source as Partial<ImageBitmap>).close?.();
      now.source = source;
      prepareSoon();
    };
    if (!view.Worker || !view.createImageBitmap) return have(image);
    const { piece } = now;
    // Never larger than it is.
    const fit = fitOf(image, view.getComputedStyle(image), piece.w, piece.h);
    const scale = Math.min(1, (fit.w / image.naturalWidth) * Math.min(ratio, 1.5));
    let worker: Worker;
    try {
      worker = new Worker(new URL("./rexonance-picture-worker.ts", import.meta.url), { type: "module" });
    } catch {
      return have(image);
    }
    // One picture at a time: a worker still on its way for a piece given up,
    // or for a page that has left, holds that page.
    fetching?.terminate();
    fetching = worker;
    worker.onmessage = ({ data }: MessageEvent<ImageBitmap | null>) => {
      worker.terminate();
      have(data ?? image);
    };
    worker.onerror = () => {
      worker.terminate();
      have(image);
    };
    worker.postMessage({
      url: image.currentSrc || image.src,
      width: Math.max(1, Math.round(image.naturalWidth * scale)),
      height: Math.max(1, Math.round(image.naturalHeight * scale)),
    });
  };
  const printRatio = (piece: Piece) => {
    const image = piece.el as HTMLImageElement;
    const { w } = fitOf(image, view.getComputedStyle(image), piece.w, piece.h);
    return Math.min(ratio, 1.5, image.naturalWidth / w);
  };
  /** One step of a piece: its picture, its print, its cut, its upload. */
  const work = (now: Making) => {
    const { piece } = now;
    const { el } = piece;
    if (!gl || now.stamp !== stampOf(piece)) {
      making = null;
      return;
    }
    if (piece.picture && !now.source) {
      if (!now.asked) fetchPicture(now, el as HTMLImageElement);
      return;
    }
    if (!now.print) {
      now.print = now.source
        ? printPicture(el as HTMLImageElement, now.source, piece.w, piece.h, printRatio(piece))
        : printGlyphs(el, el.getBoundingClientRect(), (piece.h - el.offsetHeight) / 2, ratio);
      (now.source as Partial<ImageBitmap> | null)?.close?.();
      if (now.print) return;
    } else if (!now.cut) {
      // Few and large: some thirty plates a print, some eighty a picture.
      now.cut = cutPlates(now.print, piece.w, piece.h, piece.picture ? 84 : piece.tone ? 30 : 34, Math.round(piece.w * 7 + piece.h));
      if (now.cut) return;
    } else {
      piece.texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, piece.texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, now.print);
      now.print.width = now.print.height = 0;
      piece.plates = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, piece.plates);
      gl.bufferData(gl.ARRAY_BUFFER, now.cut.plates, gl.STATIC_DRAW);
      piece.plateCount = now.cut.count;
      piece.sparks = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, piece.sparks);
      gl.bufferData(gl.ARRAY_BUFFER, now.cut.sparks, gl.STATIC_DRAW);
      piece.sparkCount = now.cut.sparkCount;
    }
    // Made, or not to be made as it stands: either way not asked for again.
    piece.stamp = now.stamp;
    making = null;
  };
  /** One step an idle slot: the nearest piece below first. */
  const prepare = () => {
    idle = 0;
    if (disposed || document.hidden) return;
    const y = view.scrollY;
    // Under the suit-up only the title after it is made, near its end.
    if (onRunway(y) && y < runwayEnd - height * 2) {
      making = null;
      return;
    }
    if (!making) {
      let chosen: Piece | null = null;
      for (const piece of pieces) {
        if (!near(piece, y, 2.4)) {
          if (piece.texture && !near(piece, y, 4)) forget(piece);
          continue;
        }
        if (piece.stamp || (onRunway(y) && piece.y < y)) continue;
        const image = piece.picture ? (piece.el as HTMLImageElement) : null;
        if (image && !(image.complete && image.naturalWidth)) continue;
        // What is ahead of the reader comes before what is behind.
        if (!chosen || (chosen.y < y && piece.y >= y)) chosen = piece;
      }
      if (!chosen && !railCount) return;
      if (!gl) {
        if (open()) prepareSoon(true);
        return;
      }
      if (asked) {
        if (!settled() || gl) prepareSoon(true);
        ask();
        return;
      }
      if (!chosen) return;
      making = { piece: chosen, stamp: stampOf(chosen), source: null, asked: false, print: null, cut: null };
    }
    try {
      work(making);
    } catch {
      // A print that cannot be made leaves the finished page.
      failed = true;
      close();
      return;
    }
    if (!making) ask();
    // (A picture on its way asks again when it is here.)
    if (!(making?.asked && !making.source)) prepareSoon(true);
  };
  const prepareSoon = (going = false) => {
    if (idle || disposed || failed) return;
    idle = view.requestIdleCallback
      ? view.requestIdleCallback(prepare, { timeout: going ? 240 : 900 })
      : view.setTimeout(prepare, going ? 32 : 120);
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
  /** The drawing buffer's memory goes when nothing is being built. */
  const drop = () => {
    dropTimer = 0;
    if (!drawn && canvas) canvas.width = canvas.height = 0;
  };
  const clear = () => {
    if (!canvas || !drawn) return;
    drawn = false;
    canvas.style.display = "none";
    if (dropTimer) view.clearTimeout(dropTimer);
    dropTimer = view.setTimeout(drop, DROP_MS);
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
    context.vertexAttribPointer(program.attributes[2], 4, context.FLOAT, false, PLATE_STRIDE * 4, 32);
    context.vertexAttribPointer(program.attributes[3], 4, context.FLOAT, false, PLATE_STRIDE * 4, 48);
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
      if (canvas.width) canvas.width = canvas.height = 0;
      for (const piece of pieces) if (piece.texture && piece.y < y) forget(piece);
      return;
    }
    // Scrolling back undoes a rest: the pieces it finished come apart again.
    if (travelled < 0) {
      railDone = Math.min(railDone, y + height * RUN_FROM);
      plateDone = Math.min(plateDone, y + height * REST_REACH);
    }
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
      if (piece.picture) {
        const whole = piece.y + piece.h;
        const p = whole < plateDone ? 1 : Math.min(1, Math.max(0, (y - piece.from) / (piece.to - piece.from)));
        // Its plates are all home a little before it stands alone, and for
        // the frame that ends a rest.
        const home = y > piece.to - height * 0.05 || (settleFrom > 0 && !settling && whole < y + height * REST_REACH);
        piece.shown = p;
        write(piece, p >= 1 || home ? 1 : GHOST);
        if (p > 0 && p < 1 && near(piece, y, OVERSCAN)) lit += 1;
        continue;
      }
      const p = progress(piece, y);
      piece.shown = p;
      write(piece, smooth(PRINTED - 0.03, 1, p));
      if (p > 0 && p < 1 && near(piece, y, OVERSCAN)) lit += 1;
    }
    const rules = railsLit(y);
    const eased = settleFrom ? smooth(0, 1, railSettle) : 0;
    let once = false;
    if (settleFrom && !settling) {
      settleFrom = 0;
      railSettle = 0;
      railDone = y + height * RUN_FROM;
      plateDone = Math.max(plateDone, y + height * REST_REACH);
      once = true;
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
        // Each piece lies over the one before it.
        gl.clear(gl.DEPTH_BUFFER_BIT);
        gl.uniform4f(uniforms.uTall, piece.picture ? 1 : 0, y, height, piece.y);
        gl.uniform4f(uniforms.uDone, plateDone, y + height * REST_REACH, eased, 0);
        gl.uniform1f(uniforms.uOwn, piece.picture || piece.tone ? 1 : 0);
        gl.bindTexture(gl.TEXTURE_2D, piece.texture);
        bindPlates(gl, plateProgram, piece.plates);
        gl.uniform4f(uniforms.uRect, piece.x, piece.y - top, piece.w, piece.h);
        gl.uniform1f(uniforms.uP, piece.shown / PRINTED);
        // A picture is bright enough: its joints only show.
        gl.uniform1f(uniforms.uJoint, piece.picture ? 0.34 : 1);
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
        if (piece.picture || !piece.armed || piece.shown <= 0 || piece.shown >= 1 || !near(piece, y, OVERSCAN)) continue;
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
    if (settling || once) ask();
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
    if (dropTimer) view.clearTimeout(dropTimer);
    if (idle) {
      if (view.cancelIdleCallback) view.cancelIdleCallback(idle);
      else view.clearTimeout(idle);
    }
    fetching?.terminate();
    fetching = null;
    making = null;
    stand();
    close();
    pieces = [];
  };
}
