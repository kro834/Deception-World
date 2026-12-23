/** A page's one great picture builds itself while the reader scrolls to it
 * (2026-12-24). Decorative only: <PagePeak/> fetches this when the page rests,
 * and wherever it does not run the finished picture stands.
 *
 * The method is /world's (world-assembly.ts; the two pages have their own
 * copies): the picture first stands engraved in its ground, then its facets
 * rise, turn face on and lock over it. There a band along the window's lower
 * edge builds, and a picture as high as the window would never be whole. Here
 * the picture's own way up the window does it: nothing yet as its top edge
 * enters, whole when its centre stands just under the middle (`peakSpan`).
 *
 * The offset alone decides the state, both ways, and nothing runs at rest. Only
 * a picture that lies wholly below the window is ever taken apart. So the first
 * screen, a page entered by reload, Back or a hash, and whatever a jump lands on
 * stand finished, and a picture once whole stays whole until it has left again.
 *
 * One canvas and one WebGL2 context serve the page. The canvas lies still over
 * the picture and the browser scrolls both, so a hard flick shows no hole and a
 * frame changes no style. Whole, the <img> is shown, the canvas is one pixel.
 */

/** The light the facets carry while a picture builds itself. */
export type PeakTone = "ice" | "gold" | "violet";

export type PagePeak = {
  /** A pinned suit-up or an open modal dialog: stop drawing, free the buffer, show the image. */
  setPaused(on: boolean): void;
  /** Remove the canvas and the listeners, show every image, lose the context. */
  dispose(): void;
  /** For the tests. */
  stats(): { prints: number; bufferPixels: number; textureBytes: number; frames: number };
};

// Drawing surface. A tablet's is tall and dense: at the desktop's size it cost
// Safari on an iPad every tenth frame (Simulator), for detail in flight.
const MAX_PIXELS = 4_200_000;
const MAX_TOUCH_PIXELS = 2_400_000;
// A texture's longest side where a page has one picture, two, or more.
const MAX_SIDE = [1800, 1200, 900];
const TONES: Record<string, readonly [number, number, number]> = {
  ice: [0.48, 0.91, 1],
  violet: [0.75, 0.72, 0.97],
  gold: [0.93, 0.81, 0.6],
};

// Bottom rows start after the top ones; pieces of a row lock in no strict order.
const ORDER = /* glsl */ `
float built(float order) { return clamp(u_p * 1.6 - order * .6, 0., 1.); }`;

const FACET_VERTEX = /* glsl */ `#version 300 es
precision highp float;
layout(location=0) in vec2 a_pos;
layout(location=1) in vec2 a_center;
layout(location=2) in vec4 a_seed;
uniform vec2 u_view;      // canvas size, CSS px
uniform vec4 u_rect;      // x, y, w, h on the canvas, CSS px
uniform vec4 u_crop;      // uv offset, uv scale
uniform vec2 u_eye;       // where the reader looks from, on the canvas
uniform float u_p;        // 0 its top edge enters the window, 1 whole
uniform float u_reach;    // how far pieces come from
out vec2 v_uv;
out vec3 v_bary;
out vec3 v_normal;
out float v_loose;
out float v_alpha;
const float FOCAL = 1000.;
${ORDER}
mat3 turn(vec3 axis, float angle) {
  float s = sin(angle), c = cos(angle), k = 1. - c;
  return mat3(
    c + axis.x * axis.x * k, axis.x * axis.y * k + axis.z * s, axis.x * axis.z * k - axis.y * s,
    axis.x * axis.y * k - axis.z * s, c + axis.y * axis.y * k, axis.y * axis.z * k + axis.x * s,
    axis.x * axis.z * k + axis.y * s, axis.y * axis.z * k - axis.x * s, c + axis.z * axis.z * k);
}
void main() {
  vec2 size = u_rect.zw;
  vec2 center = a_center * size;
  vec3 local = vec3((a_pos - a_center) * size, 0.);
  vec3 axis = normalize(vec3(a_seed.y - .5, a_seed.z - .5, (a_seed.w - .5) * .5) + vec3(.001));
  float t = built(a_seed.x * .3 + a_center.y * .7);
  float loose = pow(1. - t, 1.8);
  mat3 spin = turn(axis, loose * (1.1 + 1.9 * a_seed.w));
  vec3 away = vec3((a_seed.yz - .5) * vec2(.9, .5) + vec2(0., .5), .3 + 1.1 * a_seed.x);
  vec3 world = vec3(u_rect.xy + center, 0.) + spin * local * (1. - .03 * smoothstep(0., .06, loose))
    + away * u_reach * loose;
  v_alpha = smoothstep(.0, .22, t);
  vec2 p = u_eye + (world.xy - u_eye) * FOCAL / (FOCAL - world.z);
  gl_Position = vec4(p.x / u_view.x * 2. - 1., 1. - p.y / u_view.y * 2., 0., 1.);
  if (t <= 0.) gl_Position = vec4(2., 2., 2., 1.);  // still only engraved
  v_uv = u_crop.xy + a_pos * u_crop.zw;
  v_bary = vec3(gl_VertexID % 3 == 0, gl_VertexID % 3 == 1, gl_VertexID % 3 == 2);
  v_normal = spin * vec3(0., 0., 1.);
  v_loose = loose;
}`;

const FACET_FRAGMENT = /* glsl */ `#version 300 es
precision highp float;    // half floats cannot address a phone's 800px picture
uniform sampler2D u_image;
uniform vec3 u_tone;
uniform vec2 u_size;      // the canvas in device px
uniform vec4 u_soft;      // device px over which its left, right, top and bottom edge fade
in vec2 v_uv;
in vec3 v_bary;
in vec3 v_normal;
in float v_loose;
in float v_alpha;
out vec4 color;
void main() {
  if (v_alpha < .004) discard;
  vec3 w = max(fwidth(v_bary), vec3(1e-5));
  vec3 d = v_bary / w;                              // px to each edge
  float edge = min(d.x, min(d.y, d.z));
  float loose = clamp(v_loose, 0., 1.);
  float open = smoothstep(0., .03, loose);          // 0: locked, meets its neighbours
  float face = abs(v_normal.z);
  // Thick glass bends the picture near its bevel while the facet is turned.
  float bevel = 1. - smoothstep(0., 11., edge);
  // The closer to its place, the sharper: a whole picture is as crisp here as
  // in its <img> (Chromium's file is larger than the box, WebKit's is not).
  vec4 seen = texture(u_image, v_uv + v_normal.xy * (.012 + .03 * bevel) * loose, -.7 * (1. - loose));
  if (seen.a < .004) discard;
  vec3 picture = seen.rgb / seen.a;                 // the texture is premultiplied
  // Prism light by the way the facet faces: ice, violet, pink, gold.
  float hue = fract(v_normal.x * .42 + v_normal.y * .31 + .5);
  vec3 prism = mix(vec3(.48, .91, 1.), vec3(.72, .62, 1.), smoothstep(.1, .45, hue));
  prism = mix(prism, vec3(1., .66, .88), smoothstep(.45, .72, hue));
  prism = mix(prism, vec3(.95, .84, .6), smoothstep(.72, .98, hue));
  prism = mix(prism, u_tone, .4);
  float sheen = pow(clamp(dot(v_normal, normalize(vec3(-.45, .5, .74))), 0., 1.), 10.);
  float held = smoothstep(0., .45, loose);
  // A white print in flight is tinted glass, not a sheet of paper.
  float white = smoothstep(.55, 1., min(picture.r, min(picture.g, picture.b)));
  vec3 glass = picture * mix(1., .78 + .3 * face, held) * mix(vec3(1.), prism * .5 + .16, held * white);
  glass += prism * held * (.09 + .26 * sheen);
  // The lit edge goes out as the facet settles: whole pictures carry no mesh.
  glass += prism * (1. - smoothstep(.7, 2.4, edge)) * smoothstep(.0, .34, loose) * .55;
  glass += prism * bevel * held * .16;
  // Nothing in flight is cut off where the canvas ends inside the window.
  vec4 rim = clamp(vec4(gl_FragCoord.x, u_size.x - gl_FragCoord.x, u_size.y - gl_FragCoord.y, gl_FragCoord.y) / u_soft, 0., 1.);
  // The edge's own coverage: no multisampling, and no steps on a dense screen.
  float a = v_alpha * mix(1., smoothstep(0., 1.4, edge) * rim.x * rim.y * rim.z * rim.w, open) * (1. - .16 * held) * seen.a;
  color = vec4(min(glass, vec3(1.)) * a, a);
}`;

const PLATE_VERTEX = /* glsl */ `#version 300 es
precision highp float;
uniform vec2 u_view;
uniform vec4 u_rect;
out vec2 v_at;
void main() {
  v_at = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vec2 p = u_rect.xy + v_at * u_rect.zw;
  gl_Position = vec4(p.x / u_view.x * 2. - 1., 1. - p.y / u_view.y * 2., 0., 1.);
}`;

// The picture before its facets: a relief in its own ground, lit as they come.
const PLATE_FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
uniform vec4 u_crop;
uniform vec3 u_tone;
uniform vec3 u_ground[2]; // the field's colour at the picture's left and right
uniform float u_p;
uniform sampler2D u_image;
in vec2 v_at;
out vec4 color;
${ORDER}
void main() {
  vec4 seen = texture(u_image, u_crop.xy + v_at * u_crop.zw);
  if (seen.a < .004) discard;
  vec3 picture = seen.rgb / seen.a;
  vec3 ground = mix(u_ground[0], u_ground[1], v_at.x);
  float up = built(.15 + .7 * v_at.y);
  // Only what differs from the ground is carved: no box shows around the picture.
  vec3 cut = picture - ground;
  float light = dot(cut, vec3(.25, .6, .15));
  vec3 stone = light * mix(vec3(1.), u_tone * .6 + .4, step(0., light));
  color = vec4((ground + mix(stone, cut, .3 + .7 * up) * (.45 + .55 * up)) * seen.a, seen.a);
}`;

/** The pictures whose building overlaps share one place of the canvas. */
type Place = { x: number; y: number; right: number; foot: number; until: number };

type Print = {
  image: HTMLImageElement;
  link: Element | null;
  tone: readonly [number, number, number];
  file: string;
  ground: number[];
  // What is drawn of the picture, in the page's CSS px, and the offsets it builds between.
  x: number;
  y: number;
  w: number;
  h: number;
  crop: [number, number, number, number];
  span: readonly [number, number];
  place: Place | null;
  columns: number;
  rows: number;
  first: number;
  count: number;
  texture: WebGLTexture | null;
  bytes: number;
  refused: string;
  state: 0 | 1 | 2;
  p: number;
};

// The <img> stands; the canvas has the picture; both have it, for a moment.
const STANDS = 0;
const BUILDS = 1;
const LANDS = 2;

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** The offsets between which a picture builds: its top edge enters the window
 * (`view` high), and its centre stands at 55% of it, or the page has ended. */
export function peakSpan(top: number, height: number, view: number, last: number) {
  const from = top - view;
  return [from, Math.max(from + 1, Math.min(top + height / 2 - 0.55 * view, last))] as const;
}

export const peakProgress = (offset: number, [from, to]: readonly [number, number]) =>
  clamp((offset - from) / (to - from), 0, 1);

// A fixed sequence: the same picture always breaks along the same lines.
function sequence(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function program(gl: WebGL2RenderingContext, vertex: string, fragment: string) {
  const built = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(built, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(built);
  return built;
}

/** The colours of a computed background that are not see-through, 0 to 1.
 * (`color-mix()` is reported as `color(srgb r g b)`, in 0 to 1 already.) */
const coloursIn = (background: string) =>
  [...background.matchAll(/(s?rgb)a?[( ]([^)]+)\)/g)]
    .map(([, space, values]) => {
      const parts = values.split(/[\s,/]+/).map(Number);
      return {
        shown: (parts[3] ?? 1) > 0.5,
        rgb: parts.slice(0, 3).map((v) => (space === "rgb" ? v / 255 : v)),
      };
    })
    .filter((colour) => colour.shown);

/** The colour a picture stands on, left and right, from the nearest box that
 * paints one; a gradient gives its first and its last. */
function groundOf(box: Element | null, win: Window) {
  for (; box; box = box.parentElement) {
    const style = win.getComputedStyle(box);
    const image = coloursIn(style.backgroundImage);
    const colours = image.length ? image : coloursIn(style.backgroundColor);
    if (colours.length) return [...colours[0].rgb, ...colours[colours.length - 1].rgb];
  }
  return [0.02, 0.03, 0.06, 0.02, 0.03, 0.06];
}

/** Builds the `img[data-peak]` pictures inside `root` while the reader
 * scrolls, on one canvas inside `host` (`.pk-layer`). Null where it cannot
 * run (no WebGL2): the finished pictures stand. */
export function mountPagePeak(root: HTMLElement, host: HTMLElement): PagePeak | null {
  const doc = root.ownerDocument;
  const win = doc.defaultView;
  if (!win || typeof win.createImageBitmap !== "function") return null;

  const canvas = doc.createElement("canvas");
  canvas.className = "page-peak";
  canvas.setAttribute("aria-hidden", "true");
  canvas.width = canvas.height = 1;
  let gl: WebGL2RenderingContext | null = null;
  try {
    gl = canvas.getContext("webgl2", {
      alpha: true,
      // Every facet smooths its own edges, and they are drawn from the ground
      // outwards: no multisampling and no depth buffer to keep in memory.
      antialias: false,
      depth: false,
      premultipliedAlpha: true,
      powerPreference: "low-power",
      // A software renderer would cost the reader more than it shows.
      failIfMajorPerformanceCaveat: true,
    });
  } catch {
    return null;
  }
  if (!gl) return null;
  const context = gl;
  const release = () => context.getExtension("WEBGL_lose_context")?.loseContext();
  const plates = program(context, PLATE_VERTEX, PLATE_FRAGMENT);
  const facets = program(context, FACET_VERTEX, FACET_FRAGMENT);
  if (
    !plates ||
    !facets ||
    !context.getProgramParameter(plates, context.LINK_STATUS) ||
    !context.getProgramParameter(facets, context.LINK_STATUS)
  ) {
    release();
    return null;
  }
  const uniforms = (built: WebGLProgram) => {
    const known = new Map<string, WebGLUniformLocation | null>();
    return (name: string) => {
      if (!known.has(name)) known.set(name, context.getUniformLocation(built, name));
      return known.get(name)!;
    };
  };
  const plateAt = uniforms(plates);
  const facetAt = uniforms(facets);
  const facetArray = context.createVertexArray();
  const plateArray = context.createVertexArray();
  const buffer = context.createBuffer();
  context.bindVertexArray(facetArray);
  context.bindBuffer(context.ARRAY_BUFFER, buffer);
  for (const [index, size, offset] of [
    [0, 2, 0],
    [1, 2, 8],
    [2, 4, 16],
  ]) {
    context.enableVertexAttribArray(index);
    context.vertexAttribPointer(index, size, context.FLOAT, false, 32, offset);
  }
  context.enable(context.BLEND);
  context.blendFunc(context.ONE, context.ONE_MINUS_SRC_ALPHA);
  context.clearColor(0, 0, 0, 0);

  let prints: Print[] = [];
  let ended = false;
  let paused = false;
  let measured = false;
  let uploading = false;
  let warmed = false;
  let frame = 0;
  let halt = 0;
  let frames = 0;
  let seen = win.scrollY;
  // The window: its height now, its smallest (Safari's bar shown), its width.
  let below = 1;
  let small = 1;
  let wide = 1;
  let dense = 1;
  let layerX = 0;
  let layerY = 0;
  // The canvas: CSS size, buffer size, and where it lies.
  let viewWidth = 1;
  let viewHeight = 1;
  let width = 1;
  let height = 1;
  let place: Place | null = null;
  let drawn = "";

  const fileOf = (image: HTMLImageElement) => `${image.src} ${image.srcset}`;
  const free = (print: Print) => {
    if (print.texture) context.deleteTexture(print.texture);
    print.texture = null;
    print.bytes = 0;
  };
  /** The finished picture, at once. */
  const stand = (print: Print) => {
    if (print.state !== STANDS) print.image.removeAttribute("data-peak-building");
    print.state = STANDS;
    free(print);
  };
  /** The canvas goes: hidden, and one pixel in memory. */
  const close = () => {
    if (!place) return;
    place = null;
    canvas.style.visibility = "hidden";
    canvas.width = canvas.height = 1;
  };
  const rest = () => {
    if (!prints.some((print) => print.state !== STANDS)) close();
  };
  /** The <img> is back under the canvas, which goes when it has been painted. */
  const land = (print: Print) => {
    print.state = LANDS;
    print.p = 1;
    print.image.removeAttribute("data-peak-building");
    const painted = () =>
      win.requestAnimationFrame(() =>
        win.requestAnimationFrame(() => {
          if (ended || print.state !== LANDS) return;
          stand(print);
          rest();
        }),
      );
    print.image.decode().then(painted, painted);
  };

  /** A new picture in a plate stands finished, before it is ever painted. */
  const swaps = new MutationObserver(() => {
    for (const print of prints)
      if (!print.image.isConnected || print.file !== fileOf(print.image)) {
        stand(print);
        print.file = fileOf(print.image);
      }
    rest();
    relayout();
  });
  const collect = () => {
    const now = [...root.querySelectorAll<HTMLImageElement>("img[data-peak]")];
    if (now.length === prints.length && prints.every((print, i) => print.image === now[i])) return;
    const known = new Map(prints.map((print) => [print.image, print]));
    swaps.disconnect();
    prints = now.map((image) => {
      const kept = known.get(image);
      known.delete(image);
      const plate = image.parentElement!;
      swaps.observe(plate, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["src", "srcset"],
      });
      if (plate.parentElement) swaps.observe(plate.parentElement, { childList: true });
      return (
        kept ?? {
          image,
          link: image.closest("a, button"),
          tone: TONES[image.dataset.peak || "ice"] ?? TONES.ice,
          file: fileOf(image),
          ground: [],
          x: 0,
          y: 0,
          w: 0,
          h: 0,
          crop: [0, 0, 1, 1],
          span: [0, 1],
          place: null,
          columns: 0,
          rows: 0,
          first: 0,
          count: 0,
          texture: null,
          bytes: 0,
          refused: "",
          state: STANDS,
          p: 0,
        }
      );
    });
    known.forEach(stand);
  };

  /** Cut every picture into facets: a jittered grid, each cell split once.
   * The facets are kept in the picture's own units, so only a new count of
   * them needs a new cut. */
  let pattern = "";
  const cut = () => {
    let first = 0;
    for (const print of prints) {
      const cell = clamp(Math.sqrt(print.w * print.h) / 6.5, 30, 92);
      print.columns = clamp(Math.round(print.w / cell), 3, 16);
      print.rows = clamp(Math.round(print.h / cell), 3, 16);
      print.first = first;
      print.count = print.columns * print.rows * 6;
      first += print.count;
    }
    const next = prints.map((print) => print.columns + "x" + print.rows).join();
    if (next === pattern) return;
    pattern = next;
    const data = new Float32Array(first * 8);
    let o = 0;
    prints.forEach((print, index) => {
      const random = sequence(index * 7919 + 17);
      const { columns, rows } = print;
      const points = new Float32Array((columns + 1) * (rows + 1) * 2);
      for (let r = 0, i = 0; r <= rows; r++) {
        for (let c = 0; c <= columns; c++) {
          const dx = c && c < columns ? (random() - 0.5) * 0.74 : 0;
          const dy = r && r < rows ? (random() - 0.5) * 0.74 : 0;
          points[i++] = (c + dx) / columns;
          points[i++] = (r + dy) / rows;
        }
      }
      const facet = (...corners: number[]) => {
        const mean = (axis: number) =>
          corners.reduce((sum, corner) => sum + points[corner * 2 + axis], 0) / 3;
        const own = [mean(0), mean(1), random(), random(), random(), random()];
        for (const corner of corners) {
          data.set([points[corner * 2], points[corner * 2 + 1], ...own], o);
          o += 8;
        }
      };
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < columns; c++) {
          const a = r * (columns + 1) + c;
          const d = a + columns + 1;
          if (random() > 0.5) {
            facet(a, a + 1, d + 1);
            facet(a, d + 1, d);
          } else {
            facet(a, a + 1, d);
            facet(a + 1, d + 1, d);
          }
        }
      }
    });
    context.bindBuffer(context.ARRAY_BUFFER, buffer);
    context.bufferData(context.ARRAY_BUFFER, data, context.STATIC_DRAW);
  };

  /** Where the picture is drawn, and which part of it: object-fit as the <img>
   * does it, cut by the boxes around it. No size where the page shows it in a
   * way this layer cannot follow (a mask, a turn, a fade, a pin): then it stands. */
  const locate = (print: Print, scroll: number) => {
    const { image } = print;
    print.w = 0;
    const { naturalWidth, naturalHeight } = image;
    if (!naturalWidth || !naturalHeight) return;
    // The used size and the centre are the same under a hover's scale.
    const style = win.getComputedStyle(image);
    const box = image.getBoundingClientRect();
    const w = parseFloat(style.width) || 0;
    const h = parseFloat(style.height) || 0;
    if (!w || !h) return;
    const x = (box.left + box.right - w) / 2;
    const y = (box.top + box.bottom - h) / 2;
    const fits = [w / naturalWidth, h / naturalHeight];
    const even =
      style.objectFit === "cover"
        ? Math.max(...fits)
        : style.objectFit === "contain"
          ? Math.min(...fits)
          : 0;
    const full = [naturalWidth * (even || fits[0]), naturalHeight * (even || fits[1])];
    const at = style.objectPosition.split(" ").map((value, i) => {
      const room = [w, h][i] - full[i];
      return value.endsWith("px") ? parseFloat(value) : (room * (parseFloat(value) || 0)) / 100;
    });
    const from = [x + at[0], y + (at[1] ?? at[0])];
    let left = Math.max(x, from[0]);
    let top = Math.max(y, from[1]);
    let right = Math.min(x + w, from[0] + full[0]);
    let foot = Math.min(y + h, from[1] + full[1]);
    for (let wall = image.parentElement; wall && !wall.contains(host); wall = wall.parentElement) {
      const own = win.getComputedStyle(wall);
      if (
        [
          own.transform,
          own.translate,
          own.rotate,
          own.scale,
          own.filter,
          own.clipPath,
          own.maskImage,
        ].some((value) => value && value !== "none") ||
        parseFloat(own.opacity) < 0.99 ||
        /fixed|sticky/.test(own.position)
      )
        return;
      if (own.overflowX === "visible" && own.overflowY === "visible") continue;
      const edge = wall.getBoundingClientRect();
      left = Math.max(left, edge.left);
      top = Math.max(top, edge.top);
      right = Math.min(right, edge.right);
      foot = Math.min(foot, edge.bottom);
    }
    if (right - left < 8 || foot - top < 8) return;
    print.crop = [
      (left - from[0]) / full[0],
      (top - from[1]) / full[1],
      (right - left) / full[0],
      (foot - top) / full[1],
    ];
    // The browser draws an <img> from whole device pixel to whole device pixel.
    const snap = (value: number) => Math.round(value * dense) / dense;
    print.x = snap(left);
    print.y = snap(top + scroll);
    print.w = snap(right) - print.x;
    print.h = snap(foot + scroll) - print.y;
    print.ground = groundOf(image.parentElement, win);
  };

  /** Read the layout once; a frame reads only the scroll offset. */
  const measure = () => {
    measured = true;
    drawn = "";
    collect();
    const page = doc.documentElement;
    const scroll = win.scrollY;
    const layer = host.getBoundingClientRect();
    layerX = layer.left;
    layerY = layer.top + scroll;
    below = win.innerHeight;
    // svh does not follow Safari's collapsing bar: a picture must not move
    // because the bar left. At the page's end the bar is gone (lvh).
    const ruler = host.firstElementChild as HTMLElement | null;
    small = ruler?.offsetHeight || below;
    const large = Math.max(
      small,
      (ruler?.firstElementChild as HTMLElement | null)?.offsetHeight ?? 0,
    );
    wide = page.clientWidth;
    dense = win.devicePixelRatio || 1;
    const end = page.scrollHeight;
    const places: Place[] = [];
    for (const print of prints) {
      locate(print, scroll);
      if (!print.w) {
        stand(print);
        continue;
      }
      print.span = peakSpan(print.y, print.h, small, end - large);
      print.place = null;
    }
    const standing = prints.filter((print) => print.w);
    for (const print of [...standing].sort((a, b) => a.span[0] - b.span[0])) {
      const reach = reachOf(print);
      const own: Place = {
        x: Math.max(0, Math.floor(print.x - reach * 1.6)),
        y: Math.max(0, Math.floor(print.y - reach * 0.6)),
        right: Math.min(wide, Math.ceil(print.x + print.w + reach * 1.6)),
        foot: Math.min(end, Math.ceil(print.y + print.h + reach * 1.4)),
        until: print.span[1],
      };
      const open = places[places.length - 1];
      if (open && print.span[0] - small * 0.6 < open.until) {
        open.x = Math.min(open.x, own.x);
        open.y = Math.min(open.y, own.y);
        open.right = Math.max(open.right, own.right);
        open.foot = Math.max(open.foot, own.foot);
        open.until = Math.max(open.until, own.until);
        print.place = open;
      } else {
        places.push(own);
        print.place = own;
      }
    }
    // One size for every place: only a new layout changes the canvas's box.
    viewWidth = Math.max(1, ...places.map((own) => own.right - own.x));
    viewHeight = Math.max(1, ...places.map((own) => own.foot - own.y));
    for (const own of places) {
      own.x = Math.max(0, Math.min(own.x, wide - viewWidth));
      own.y = Math.max(0, Math.min(own.y, end - viewHeight));
    }
    const most = win.matchMedia("(pointer: coarse)").matches ? MAX_TOUCH_PIXELS : MAX_PIXELS;
    const scale = Math.min(dense, 2, Math.sqrt(most / (viewWidth * viewHeight)));
    width = Math.max(1, Math.floor(viewWidth * scale));
    height = Math.max(1, Math.floor(viewHeight * scale));
    canvas.style.width = viewWidth + "px";
    canvas.style.height = viewHeight + "px";
    // Laid out anew while it builds: the same picture, in its new place.
    const now = prints.find((print) => print.state !== STANDS)?.place;
    if (!now) close();
    else {
      place = null;
      open(now);
    }
    cut();
  };
  const reachOf = (print: Print) => clamp(Math.sqrt(print.w * print.h) * 0.42, 70, 170);

  const open = (next: Place) => {
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      context.viewport(0, 0, width, height);
      drawn = "";
    }
    if (place === next) return;
    place = next;
    drawn = "";
    canvas.style.transform = `translate3d(${next.x - layerX}px,${next.y - layerY}px,0)`;
    canvas.style.visibility = "visible";
  };

  const blank = new Set<string>();
  const probe = context.createFramebuffer();
  const pixel = new Uint8Array(4);
  /** The smallest mip is the mean of the picture: pure black means that
   * nothing arrived (the darkest print of the site averages 7 of 255). */
  const holdsPicture = (texture: WebGLTexture | null, w: number, h: number) => {
    if (!texture) return false;
    context.bindFramebuffer(context.FRAMEBUFFER, probe);
    context.framebufferTexture2D(
      context.FRAMEBUFFER,
      context.COLOR_ATTACHMENT0,
      context.TEXTURE_2D,
      texture,
      Math.floor(Math.log2(Math.max(w, h))),
    );
    pixel.fill(0);
    context.readPixels(0, 0, 1, 1, context.RGBA, context.UNSIGNED_BYTE, pixel);
    context.bindFramebuffer(context.FRAMEBUFFER, null);
    return pixel[0] + pixel[1] + pixel[2] > 0;
  };

  /** One picture at a time, decoded off the main thread. */
  const upload = async (print: Print) => {
    const { image, file } = print;
    const source = image.currentSrc;
    const gone = () => ended || paused || !prints.includes(print) || print.file !== file;
    uploading = true;
    let bitmap: ImageBitmap | null = null;
    try {
      const most = MAX_SIDE[Math.min(prints.length, MAX_SIDE.length) - 1];
      const shape = image.naturalWidth / image.naturalHeight;
      const sized = (longest: number): ImageBitmapOptions => ({
        resizeWidth: Math.max(8, Math.round(longest * Math.min(1, shape))),
        resizeHeight: Math.max(8, Math.round(longest / Math.max(1, shape))),
      });
      const chromium = "userAgentData" in win.navigator;
      if (chromium) {
        // Chromium decodes a blob off the main thread, an <img> on it (60ms on
        // a slow phone). The file is cached, and was chosen for this very size:
        // the graphics card scales the rest. Only what is over the limit is
        // made smaller here, on the main thread.
        const answer = await win.fetch(source, { cache: "force-cache" });
        if (!answer.ok) throw new Error(source);
        const blob = await answer.blob();
        if (gone()) return;
        bitmap = await win.createImageBitmap(blob, { premultiplyAlpha: "premultiply" });
        if (Math.max(bitmap.width, bitmap.height) > most) {
          const whole = bitmap;
          bitmap = await win.createImageBitmap(whole, {
            ...sized(most),
            resizeQuality: "medium",
            premultiplyAlpha: "premultiply",
          });
          whole.close();
        }
      } else {
        // WebKit takes the <img> in under a millisecond, and reports an error
        // for a blob cut off by a departure.
        await image.decode();
        if (gone()) return;
        const longest = Math.max(print.w / print.crop[2], print.h / print.crop[3]);
        bitmap = await win.createImageBitmap(image, {
          ...sized(Math.min(most, longest * (width / viewWidth))),
          resizeQuality: "high",
          premultiplyAlpha: "premultiply",
        });
      }
      if (gone()) return;
      const texture = context.createTexture();
      context.bindTexture(context.TEXTURE_2D, texture);
      context.texImage2D(
        context.TEXTURE_2D,
        0,
        context.RGBA,
        context.RGBA,
        context.UNSIGNED_BYTE,
        bitmap,
      );
      context.generateMipmap(context.TEXTURE_2D);
      for (const [name, value] of [
        [context.TEXTURE_MIN_FILTER, context.LINEAR_MIPMAP_LINEAR],
        [context.TEXTURE_WRAP_S, context.CLAMP_TO_EDGE],
        [context.TEXTURE_WRAP_T, context.CLAMP_TO_EDGE],
      ])
        context.texParameteri(context.TEXTURE_2D, name, value);
      if (!chromium && !holdsPicture(texture, bitmap.width, bitmap.height)) {
        // Seen once in Safari on an iPhone: the facets were cut from an empty
        // texture and flew in black. Ask once more, then let the picture stand.
        // Reading back waits for the graphics process, which costs Chromium,
        // whose bitmap comes from the decoded file, a long frame per picture.
        context.deleteTexture(texture);
        if (blank.has(file)) print.refused = file;
        blank.add(file);
        return;
      }
      free(print);
      print.texture = texture;
      print.bytes = Math.round((bitmap.width * bitmap.height * 16) / 3);
      if (!warmed && !place) warm(print);
    } catch {
      print.refused = file; // This picture simply stands.
    } finally {
      bitmap?.close();
      uploading = false;
      request();
    }
  };

  const paint = (print: Print, box: Place, at: (name: string) => WebGLUniformLocation) => {
    context.bindTexture(context.TEXTURE_2D, print.texture);
    context.uniform2f(at("u_view"), viewWidth, viewHeight);
    context.uniform4f(at("u_rect"), print.x - box.x, print.y - box.y, print.w, print.h);
    context.uniform4fv(at("u_crop"), print.crop);
    context.uniform3fv(at("u_tone"), print.tone);
    context.uniform1f(at("u_p"), print.p);
  };
  const paintPlates = (list: Print[], box: Place) => {
    context.useProgram(plates);
    context.bindVertexArray(plateArray);
    for (const print of list) {
      paint(print, box, plateAt);
      context.uniform3fv(plateAt("u_ground"), print.ground);
      context.drawArrays(context.TRIANGLE_STRIP, 0, 4);
    }
  };
  const paintFacets = (list: Print[], box: Place, scroll: number) => {
    const scale = width / viewWidth;
    const soft = (inside: boolean) => (inside ? 48 * scale : 0.001);
    context.useProgram(facets);
    context.bindVertexArray(facetArray);
    context.uniform2f(facetAt("u_size"), width, height);
    context.uniform4f(
      facetAt("u_soft"),
      soft(box.x > 0),
      soft(box.x + viewWidth < wide),
      soft(box.y > 0),
      soft(true),
    );
    for (const print of list) {
      paint(print, box, facetAt);
      context.uniform1f(facetAt("u_reach"), reachOf(print));
      // Seen from over the lower window, so near pieces grow in place.
      context.uniform2f(
        facetAt("u_eye"),
        (wide / 2 + print.x + print.w / 2) / 2 - box.x,
        scroll + below - small * 0.32 - box.y,
      );
      context.drawArrays(context.TRIANGLES, print.first, print.count);
    }
  };
  /** Drivers finish a program on its first draw. Take that before the first
   * scroll, on the hidden canvas. */
  const warm = (print: Print) => {
    warmed = true;
    if (!print.place) return;
    paintPlates([print], print.place);
    paintFacets([print], print.place, 0);
    context.clear(context.COLOR_BUFFER_BIT);
  };

  function draw() {
    frame = 0;
    if (ended || paused || doc.hidden) return;
    win!.clearTimeout(halt);
    if (!measured) measure();
    const scroll = win!.scrollY;
    const last = seen;
    // The canvas is ready this far ahead of its picture. At rest only where
    // the next pixel of scrolling would show it.
    const ahead = small * (scroll === last ? 0.1 : 0.4);
    const jumps = Math.abs(scroll - last) > small / 2;
    seen = scroll;
    let next: Print | null = null;
    let nearest = Infinity;
    for (const print of prints) {
      if (!print.w) continue;
      const under = print.y - scroll - below; // its top edge under the window
      const was = print.y - (jumps ? scroll : last) - below; // and a frame ago
      const over = scroll - print.y - print.h; // its foot over the window
      const held = print.link?.matches(":focus") ?? false;
      if (print.state === BUILDS) {
        print.p = peakProgress(scroll, print.span);
        // The browser scrolls ahead of this thread. Further down than this the
        // picture stands, so a hard flick runs past pictures, not past holes.
        if (under > ahead) {
          print.state = STANDS;
          print.image.removeAttribute("data-peak-building");
        } else if (print.p >= 1 || held || (jumps && under < 0)) land(print);
      }
      if (print.state !== STANDS) continue;
      // A reader on the keyboard gets the picture they stand on whole. In the
      // window a picture stands: only from wholly below may it be taken apart
      // (a quick first step may carry its edge into the window in one frame).
      if (held || Math.max(under, was) < -4 || Math.max(under, over) > small * 2.5) free(print);
      else if (print.texture) {
        if (under > ahead) continue;
        print.state = BUILDS;
        print.p = peakProgress(scroll, print.span);
        print.image.setAttribute("data-peak-building", "");
      } else if (
        !uploading &&
        under <= small * 1.5 &&
        under < nearest &&
        print.refused !== print.file &&
        print.image.complete
      ) {
        nearest = under;
        next = print;
      }
    }
    if (next) void upload(next);
    const busy = prints.filter((print) => print.state !== STANDS);
    const box = (busy.find((print) => print.state === BUILDS) ?? busy[0])?.place;
    if (!box) {
      close();
      return;
    }
    open(box);
    // A reader who stops above the picture gets the canvas's memory back.
    if (scroll !== last && !busy.some((print) => print.p)) halt = win!.setTimeout(request, 400);
    const list = busy.filter((print) => print.place === box || stand(print));
    const now = list.map((print) => print.p).join();
    if (now === drawn) return;
    drawn = now;
    frames++;
    context.clear(context.COLOR_BUFFER_BIT);
    paintPlates(list, box);
    paintFacets(list, box, scroll);
  }
  function request() {
    if (!frame && !ended && !paused) frame = win!.requestAnimationFrame(draw);
  }
  function relayout() {
    measured = false;
    request();
  }

  // Safari's bar resizes the window on most scrolls without moving anything.
  const onResize = () => {
    const ruler = host.firstElementChild as HTMLElement | null;
    const same =
      measured &&
      doc.documentElement.clientWidth === wide &&
      (ruler?.offsetHeight || win.innerHeight) === small &&
      (win.devicePixelRatio || 1) === dense;
    below = win.innerHeight;
    if (same) request();
    else relayout();
  };
  const onLoad = (event: Event) => {
    if ((event.target as HTMLElement).matches?.("img[data-peak]")) relayout();
  };
  const boxes = new ResizeObserver(relayout);
  boxes.observe(root);
  boxes.observe(doc.body);
  const modes = new MutationObserver(() => {
    if (doc.documentElement.dataset.worldEffects === "economy") end();
  });
  modes.observe(doc.documentElement, {
    attributes: true,
    attributeFilter: ["data-world-effects"],
  });
  /** Everything stands, and nothing listens any more. */
  function end() {
    if (ended) return;
    ended = true;
    win!.cancelAnimationFrame(frame);
    win!.clearTimeout(halt);
    for (const print of prints) stand(print);
    for (const observer of [boxes, modes, swaps]) observer.disconnect();
    win!.removeEventListener("scroll", request);
    win!.removeEventListener("resize", onResize);
    doc.removeEventListener("visibilitychange", request);
    root.removeEventListener("focusin", request);
    root.removeEventListener("focusout", request);
    root.removeEventListener("load", onLoad, true);
    canvas.removeEventListener("webglcontextlost", end);
    canvas.remove();
    canvas.width = canvas.height = 1;
    host.style.contain = "";
    Reflect.deleteProperty(host, "pagePeak");
    release();
  }
  win.addEventListener("scroll", request, { passive: true });
  win.addEventListener("resize", onResize, { passive: true });
  doc.addEventListener("visibilitychange", request);
  root.addEventListener("focusin", request);
  root.addEventListener("focusout", request);
  root.addEventListener("load", onLoad, true);
  canvas.addEventListener("webglcontextlost", end);
  canvas.style.visibility = "hidden";
  // A page that gets shorter must not be kept long by the canvas over it.
  host.style.contain = "size layout";
  host.append(canvas);
  request();

  const peak: PagePeak = {
    setPaused(on) {
      if (paused === on || ended) return;
      paused = on;
      if (!on) {
        request();
        return;
      }
      for (const print of prints) stand(print);
      close();
    },
    dispose: end,
    stats: () => ({
      prints: prints.length,
      bufferPixels: canvas.width * canvas.height,
      textureBytes: prints.reduce((sum, print) => sum + print.bytes, 0),
      frames,
    }),
  };
  // For the browser checks, which have no other way to it.
  Object.assign(host, { pagePeak: peak });
  return peak;
}
