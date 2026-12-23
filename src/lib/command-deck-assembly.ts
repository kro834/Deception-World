/** The wall of works builds itself (2026-12-23). Decorative only.
 *
 * The building goes on along the lower edge of the window, in a band a little
 * over a quarter of its height (`frontOf`). There every picture below the first
 * screen (`img[data-build]`) is cut glass: its facets rise from the edge, turn
 * face on and lock. Above the band a picture is whole, and in the band it stands
 * engraved in dim light under the facets, so the reader who stops anywhere sees
 * the picture, and one line of work under it. The offset alone decides the
 * state: nothing runs at rest, and scrolling back takes the picture apart.
 *
 * One canvas and one WebGL2 context serve all pictures. The canvas lies in the
 * document under all text, so the browser scrolls it with the page; each frame
 * moves it to the window and draws in document coordinates. A picture is drawn
 * from the file its <img> chose. Whole, the <img> is shown and nothing is drawn
 * but a few loose pieces of glass at the window's sides, until the last is built.
 *
 * `data-build` may name the light of a phase: violet, gold or ice.
 */
export type CommandDeckAssembly = { setPaused(paused: boolean): void; dispose(): void };

// Drawing surface. A tablet's is tall and dense: at the desktop's size it cost
// Safari on an iPad every tenth frame (Simulator), for detail in flight.
const MAX_PIXELS = 4_200_000;
const MAX_TOUCH_PIXELS = 2_400_000;
const TONES: Record<string, readonly [number, number, number]> = {
  ice: [0.48, 0.91, 1],
  violet: [0.75, 0.72, 0.97],
  gold: [0.93, 0.81, 0.6],
};

const FACET_VERTEX = /* glsl */ `#version 300 es
precision highp float;
layout(location=0) in vec2 a_pos;
layout(location=1) in vec2 a_center;
layout(location=2) in vec4 a_seed;
uniform vec2 u_view;      // canvas size, CSS px
uniform vec4 u_rect;      // x, y, w, h on the canvas, CSS px
uniform vec4 u_crop;      // uv offset, uv scale
uniform vec2 u_front;     // the window's lower edge on the canvas, the band's height
uniform float u_carry;    // loose pieces at the window's sides: how far they turned
out vec2 v_uv;
out vec3 v_bary;
out vec3 v_normal;
out float v_loose;
out float v_alpha;
const float FOCAL = 1000.;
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
  vec3 world;
  mat3 spin;
  float loose;
  if (u_carry >= 0.) {
    loose = .8;
    spin = turn(axis, a_seed.w * 6. + u_carry * (a_seed.x - .5));
    float side = step(.5, a_seed.y);
    float wide = clamp(u_view.x / 390., 1., 2.2);
    float piece = (20. + 24. * a_seed.w) * wide / max(length(size) / 9., 1.);
    float inward = (fract(a_seed.x * 7.) * 24. - 9.) * wide;
    vec2 place = vec2(mix(inward, u_view.x - inward, side),
      u_front.x - 14. - a_seed.z * sqrt(a_seed.z) * u_front.y * 2.2 + sin(u_carry * .7 + a_seed.w * 6.) * 9.);
    world = vec3(place, 0.) + spin * local * piece;
    v_alpha = .8;
  } else {
    // Its height over the window's edge, in bands; pieces lock in no strict row.
    float up = (u_front.x - u_rect.y - center.y) / u_front.y;
    float order = a_seed.x * .72 + abs(a_center.x - .5) * .56;
    float t = clamp(up * 1.6 - order * .6, 0., 1.);
    loose = pow(1. - t, 1.8);
    float reach = clamp(sqrt(size.x * size.y) * .42, 70., 170.);
    spin = turn(axis, loose * (1.1 + 1.9 * a_seed.w));
    vec3 away = vec3((a_seed.yz - .5) * vec2(.9, .5) + vec2(0., .5), .3 + 1.1 * a_seed.x);
    world = vec3(u_rect.xy + center, 0.) + spin * local * (1. - .03 * smoothstep(0., .06, loose))
      + away * reach * loose;
    v_alpha = smoothstep(.0, .22, t);
  }
  // Seen from over the middle of the band, so near pieces grow in place.
  vec2 eye = vec2(u_view.x * .5, u_front.x - u_front.y * .5);
  vec2 p = eye + (world.xy - eye) * FOCAL / (FOCAL - world.z);
  gl_Position = vec4(p.x / u_view.x * 2. - 1., 1. - p.y / u_view.y * 2., 0., 1.);
  v_uv = u_crop.xy + a_pos * u_crop.zw;
  v_bary = vec3(gl_VertexID % 3 == 0, gl_VertexID % 3 == 1, gl_VertexID % 3 == 2);
  v_normal = spin * vec3(0., 0., 1.);
  v_loose = loose;
}`;

const FACET_FRAGMENT = /* glsl */ `#version 300 es
precision highp float;    // half floats cannot address a phone's 800px picture
uniform sampler2D u_image;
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
  vec3 picture = texture(u_image, v_uv + v_normal.xy * (.012 + .03 * bevel) * loose).rgb;
  // Prism light by the way the facet faces: ice, violet, pink, gold.
  float hue = fract(v_normal.x * .42 + v_normal.y * .31 + .5);
  vec3 prism = mix(vec3(.48, .91, 1.), vec3(.72, .62, 1.), smoothstep(.1, .45, hue));
  prism = mix(prism, vec3(1., .66, .88), smoothstep(.45, .72, hue));
  prism = mix(prism, vec3(.95, .84, .6), smoothstep(.72, .98, hue));
  float sheen = pow(clamp(dot(v_normal, normalize(vec3(-.45, .5, .74))), 0., 1.), 10.);
  float held = smoothstep(0., .45, loose);
  // A white print in flight is tinted glass, not a sheet of paper.
  float white = smoothstep(.55, 1., min(picture.r, min(picture.g, picture.b)));
  vec3 glass = picture * mix(1., .78 + .3 * face, held) * mix(vec3(1.), prism * .5 + .16, held * white);
  glass += prism * held * (.09 + .26 * sheen);
  glass += prism * (1. - smoothstep(.7, 2.4, edge)) * open * .5;
  glass += prism * bevel * held * .16;
  // The edge's own coverage: no multisampling, and no steps on a dense screen.
  float a = v_alpha * mix(1., smoothstep(0., 1.4, edge), open) * (1. - .16 * held);
  color = vec4(min(glass, vec3(1.)) * a, a);
}`;

const PLATE_VERTEX = /* glsl */ `#version 300 es
precision highp float;
uniform vec2 u_view;
uniform vec4 u_rect;
out vec2 v_px;
void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  v_px = corner * (u_rect.zw + 24.) - 12.;
  vec2 p = u_rect.xy + v_px;
  gl_Position = vec4(p.x / u_view.x * 2. - 1., 1. - p.y / u_view.y * 2., 0., 1.);
}`;

// The picture before its facets: engraved in the wall, lit from the band.
const PLATE_FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
uniform vec4 u_rect;
uniform vec4 u_crop;
uniform vec2 u_front;
uniform vec3 u_tone;
uniform sampler2D u_image;
in vec2 v_px;
out vec4 color;
void main() {
  vec2 at = v_px / u_rect.zw;
  if (at.x < 0. || at.y < 0. || at.x > 1. || at.y > 1.) discard;
  vec3 picture = texture(u_image, u_crop.xy + at * u_crop.zw).rgb;
  float light = dot(picture, vec3(.25, .6, .15));
  float up = clamp((u_front.x - u_rect.y - v_px.y) / u_front.y, 0., 1.);
  vec3 engraved = mix(vec3(light) * (u_tone * .6 + .4), picture, .3 + .6 * up);
  // A white print stands as frosted glass, the others as dark.
  color = vec4(engraved * mix(.5 + .42 * up, .8 + .16 * up, light * light), 1.);
}`;

// A rule: the drawn stretch with a point of light at its end.
const LINE_FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
uniform vec4 u_rect;
uniform float u_progress;
uniform vec3 u_from;
uniform vec3 u_tone;
uniform float u_rest;     // how strong the line stays
in vec2 v_px;
out vec4 color;
void main() {
  vec2 size = u_rect.zw;
  bool level = size.x > size.y;
  float span = level ? size.x : size.y;
  float along = level ? v_px.x : v_px.y;
  float head = u_progress * span;
  vec2 tip = level ? vec2(head, size.y * .5) : vec2(size.x * .5, head);
  vec2 inside = step(vec2(0.), v_px) * step(v_px, size);
  float lit = inside.x * inside.y * step(along, head);
  float moving = smoothstep(0., .04, u_progress) * (1. - smoothstep(.9, 1., u_progress));
  float light = exp(-length(v_px - tip) * .36) * moving * .8;
  float tail = lit * exp(-max(head - along, 0.) * .03) * moving;
  float a = clamp(max(lit * u_rest, tail) + light, 0., 1.);
  color = vec4(mix(u_from, u_tone, clamp(along / span, 0., 1.)) * a, a);
}`;

/** A rule of the page and the stretch of scroll that draws it. */
type Rule = {
  element: HTMLElement;
  from: readonly [number, number, number];
  tone: readonly [number, number, number];
  rest: number;
  x: number;
  y: number;
  w: number;
  h: number;
  start: number;
  end: number;
  top: number; // the height of the picture over it
  progress: number;
  armed: boolean;
  hidden: boolean;
  lit: boolean;
};

type Print = {
  image: HTMLImageElement;
  link: HTMLAnchorElement | null;
  tone: readonly [number, number, number];
  x: number;
  y: number;
  w: number;
  h: number;
  crop: [number, number, number, number];
  columns: number;
  rows: number;
  first: number;
  count: number;
  texture: WebGLTexture | null;
  source: string;
  armed: boolean;
  hidden: boolean;
  drawn: boolean;
  wallTop: number;
  wallFoot: number;
};

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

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
  if (!built) return null;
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

type Engine = CommandDeckAssembly & { setHeld(held: boolean): void };

/** The first screen's posters turn in depth when they are swapped, two full
 * prints at a time. This layer leaves the GPU to them: from the start of a swap
 * (the stage's data-moving) to its end it neither starts, draws nor uploads,
 * and then goes on from the scroll offset. */
export function mountCommandDeckAssembly(root: HTMLElement): CommandDeckAssembly {
  const stage = root.querySelector<HTMLElement>(".command-deck-artwork-stage");
  const moving = () => stage?.dataset.moving === "true";
  let paused = false;
  let engine: Engine | null = null;
  const start = () => {
    engine = startAssembly(root);
    engine.setPaused(paused);
  };
  const observer = stage
    ? new MutationObserver(() => {
        if (!engine && !moving()) start();
        engine?.setHeld(moving());
      })
    : null;
  observer?.observe(stage as HTMLElement, { attributes: true, attributeFilter: ["data-moving"] });
  if (!moving()) start();
  return {
    setPaused(next) {
      paused = next;
      engine?.setPaused(next);
    },
    dispose() {
      observer?.disconnect();
      engine?.dispose();
    },
  };
}

function startAssembly(root: HTMLElement): Engine {
  const idle: Engine = { setPaused() {}, setHeld() {}, dispose() {} };
  const doc = root.ownerDocument;
  const win = doc.defaultView;
  const images = [...root.querySelectorAll<HTMLImageElement>("img[data-build]")];
  if (!win || !images.length || typeof win.createImageBitmap !== "function") return idle;

  const canvas = doc.createElement("canvas");
  canvas.className = "command-deck-assembly";
  canvas.setAttribute("aria-hidden", "true");
  let gl: WebGL2RenderingContext | null = null;
  try {
    gl = canvas.getContext("webgl2", {
      alpha: true,
      // Every facet smooths its own edges, and they are drawn from the wall
      // outwards: no multisampling and no depth buffer to keep in memory.
      antialias: false,
      depth: false,
      premultipliedAlpha: true,
      powerPreference: "low-power",
      // A software renderer would cost the reader more than it shows.
      failIfMajorPerformanceCaveat: true,
    });
  } catch {
    return idle;
  }
  if (!gl) return idle;
  const context = gl;
  const facets = program(context, FACET_VERTEX, FACET_FRAGMENT);
  const plates = program(context, PLATE_VERTEX, PLATE_FRAGMENT);
  const lines = program(context, PLATE_VERTEX, LINE_FRAGMENT);
  const release = () => context.getExtension("WEBGL_lose_context")?.loseContext();
  if (
    !facets ||
    !plates ||
    !lines ||
    !context.getProgramParameter(facets, context.LINK_STATUS) ||
    !context.getProgramParameter(plates, context.LINK_STATUS) ||
    !context.getProgramParameter(lines, context.LINK_STATUS)
  ) {
    release();
    return idle;
  }
  const at = (built: WebGLProgram, name: string) => context.getUniformLocation(built, name);
  const facetView = at(facets, "u_view");
  const facetRect = at(facets, "u_rect");
  const facetCrop = at(facets, "u_crop");
  const facetFront = at(facets, "u_front");
  const facetCarry = at(facets, "u_carry");
  const plateView = at(plates, "u_view");
  const plateRect = at(plates, "u_rect");
  const plateCrop = at(plates, "u_crop");
  const plateFront = at(plates, "u_front");
  const plateTone = at(plates, "u_tone");
  const lineView = at(lines, "u_view");
  const lineRect = at(lines, "u_rect");
  const lineProgress = at(lines, "u_progress");
  const lineFrom = at(lines, "u_from");
  const lineTone = at(lines, "u_tone");
  const lineRest = at(lines, "u_rest");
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

  // svh does not follow Safari's collapsing bar: a picture must not jump
  // because the bar left. The canvas itself covers the tallest window (lvh).
  const ruler = doc.createElement("div");
  const tallest = doc.createElement("div");
  ruler.className = "command-deck-assembly-ruler";
  ruler.setAttribute("aria-hidden", "true");
  ruler.append(tallest);
  root.append(canvas, ruler);

  const prints: Print[] = images.map((image) => ({
    image,
    link: image.closest("a"),
    tone: TONES[image.dataset.build || "ice"] ?? TONES.ice,
    x: 0,
    y: 0,
    w: 0,
    h: 0,
    crop: [0, 0, 1, 1],
    columns: 0,
    rows: 0,
    first: 0,
    count: 0,
    texture: null,
    source: "",
    armed: false,
    hidden: false,
    drawn: false,
    wallTop: 0,
    wallFoot: 0,
  }));

  const works = root.querySelector<HTMLElement>(".command-deck-works");
  const walls = [".command-deck-chrono-rail", ".command-deck-riders", ".home-directory"].map((wall) =>
    prints.filter((print) => print.image.closest(wall)),
  );
  // Each phase's stretch of the line of time, on the foot of its picture.
  const phases = prints.filter((print) => print.image.dataset.build);
  const rules: Rule[] = phases.map((print) => ({
    element: print.image.parentElement as HTMLElement,
    from: print.tone,
    tone: print.tone,
    rest: 1,
    x: 0, y: 0, w: 0, h: 3, top: 0,
    start: 0,
    end: 0,
    progress: 1,
    armed: false,
    hidden: false,
    lit: false,
  }));
  let disposed = false;
  let lost = false;
  let paused = false;
  let held = false;
  let released: (() => void) | null = null;
  let frame = 0;
  let measured = false;
  let windowHeight = 1;
  let viewWidth = 1;
  let viewHeight = 1;
  let margin = 0;
  // Where the loose glass may lie: the empty margins beside the first screen's
  // works, from `sideTop` to `sideFoot`. No word stands there.
  let sideLeft = 0;
  let sideRight = 0;
  let sideTop = 0;
  let sideFoot = 0;
  let rootTop = 0;
  let rootHeight = 0;
  let canvasTop = -1;
  let lastOffset = 0;
  let lastTime = 0;
  let wasQuick = false;
  let shown = false;
  let uploading = false;

  const show = (print: Print) => {
    if (!print.hidden) return;
    print.hidden = false;
    print.image.removeAttribute("data-building");
  };
  const hide = (print: Print) => {
    if (print.hidden) return;
    print.hidden = true;
    print.image.setAttribute("data-building", "");
  };

  const showRule = (rule: Rule) => {
    if (!rule.hidden) return;
    rule.hidden = false;
    rule.element.removeAttribute("data-drawing");
  };
  const hideRule = (rule: Rule) => {
    if (rule.hidden) return;
    rule.hidden = true;
    rule.element.setAttribute("data-drawing", "");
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
      const facet = (a: number, b: number, c: number) => {
        const cx = (points[a * 2] + points[b * 2] + points[c * 2]) / 3;
        const cy = (points[a * 2 + 1] + points[b * 2 + 1] + points[c * 2 + 1]) / 3;
        const s0 = random();
        const s1 = random();
        const s2 = random();
        const s3 = random();
        for (const corner of [a, b, c]) {
          data[o++] = points[corner * 2];
          data[o++] = points[corner * 2 + 1];
          data[o++] = cx;
          data[o++] = cy;
          data[o++] = s0;
          data[o++] = s1;
          data[o++] = s2;
          data[o++] = s3;
        }
      };
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < columns; c++) {
          const a = r * (columns + 1) + c;
          const b = a + 1;
          const d = a + columns + 1;
          const e = d + 1;
          if (random() > 0.5) {
            facet(a, b, e);
            facet(a, e, d);
          } else {
            facet(a, b, d);
            facet(b, e, d);
          }
        }
      }
    });
    context.bindBuffer(context.ARRAY_BUFFER, buffer);
    context.bufferData(context.ARRAY_BUFFER, data, context.STATIC_DRAW);
  };

  /** object-fit: cover, as the <img> itself crops. */
  function fit(print: Print, style = win!.getComputedStyle(print.image)) {
    const { image } = print;
    const ratio = image.naturalWidth / image.naturalHeight;
    const own = print.w / Math.max(1, print.h);
    const [px = "50%", py = "50%"] = style.objectPosition.split(" ");
    const sx = Math.min(1, own / ratio);
    const sy = Math.min(1, ratio / own);
    print.crop[0] = ((1 - sx) * (parseFloat(px) || 0)) / 100;
    print.crop[1] = ((1 - sy) * (parseFloat(py) || 0)) / 100;
    print.crop[2] = sx;
    print.crop[3] = sy;
  }

  /** Read the layout once; a frame reads only the scroll offset. */
  const measure = () => {
    const box = root.getBoundingClientRect();
    rootTop = box.top + win.scrollY;
    rootHeight = box.height;
    windowHeight = Math.max(1, ruler.offsetHeight || win.innerHeight);
    margin = Math.round(clamp(windowHeight * 0.13, 80, 140));
    viewWidth = Math.max(1, root.clientWidth);
    viewHeight = Math.max(tallest.offsetHeight, windowHeight) + margin * 2;
    const most = win.matchMedia("(pointer: coarse)").matches ? MAX_TOUCH_PIXELS : MAX_PIXELS;
    const scale = Math.min(win.devicePixelRatio || 1, 2, Math.sqrt(most / (viewWidth * viewHeight)));
    const width = Math.round(viewWidth * scale);
    const height = Math.round(viewHeight * scale);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      canvas.style.width = viewWidth + "px";
      canvas.style.height = viewHeight + "px";
      context.viewport(0, 0, width, height);
    }
    for (const print of prints) {
      // The used size and the centre are the same under a hover's scale.
      const style = win.getComputedStyle(print.image);
      const place = print.image.getBoundingClientRect();
      print.w = parseFloat(style.width) || 0;
      print.h = parseFloat(style.height) || 0;
      print.x = (place.left + place.right - print.w) / 2 - box.left;
      print.y = (place.top + place.bottom - print.h) / 2 - box.top;
      if (print.texture) fit(print, style);
    }
    // A picture's glass stays in the wall it belongs to: the headings between
    // the walls are read in peace.
    for (const wall of walls) {
      let top = Infinity;
      let foot = 0;
      for (const print of wall) {
        top = Math.min(top, print.y);
        foot = Math.max(foot, print.y + print.h);
      }
      for (const print of wall) {
        print.wallTop = top;
        print.wallFoot = foot;
      }
    }
    const lead = (works ?? root).getBoundingClientRect();
    const art = works?.querySelector(".artwork-stage__aperture")?.getBoundingClientRect();
    // On a phone the print stands alone between its margins; on a wider window
    // the words begin at the works' own edge.
    const beside = art && viewWidth < 660 ? art : lead;
    sideLeft = Math.max(0, beside.left - box.left);
    sideRight = Math.min(viewWidth, beside.right - box.left);
    sideTop = beside.top - box.top;
    sideFoot = beside.bottom - box.top;
    // The lines of one row are drawn in turn, from the older phase to the newer,
    // as the feet of the pictures over them rise through the band.
    for (const rule of rules) {
      const print = phases.find((phase) => phase.image.parentElement === rule.element) as Print;
      rule.x = print.x;
      rule.y = print.y + print.h - rule.h;
      rule.w = print.w;
      rule.top = rule.y - print.y;
      const first = rule.y - windowHeight;
      const across = windowHeight * 0.2;
      rule.start = first + across * (0.2 + (0.8 * print.x) / viewWidth);
      rule.end = first + across * (0.2 + (0.8 * (print.x + print.w)) / viewWidth);
    }
    cut();
    canvasTop = -1;
    measured = true;
  };

  const drop = (print: Print) => {
    if (print.texture) context.deleteTexture(print.texture);
    print.texture = null;
    print.armed = false;
    print.source = "";
    show(print);
  };

  const blank = new Set<string>();
  const probe = context.createFramebuffer();
  const pixel = new Uint8Array(4);
  /** The smallest mip is the mean of the picture: pure black means that
   * nothing arrived (the darkest print on the wall averages 7 of 255). */
  const holdsPicture = (texture: WebGLTexture | null, width: number, height: number) => {
    if (!texture) return false;
    const level = Math.floor(Math.log2(Math.max(width, height)));
    context.bindFramebuffer(context.FRAMEBUFFER, probe);
    context.framebufferTexture2D(context.FRAMEBUFFER, context.COLOR_ATTACHMENT0, context.TEXTURE_2D, texture, level);
    pixel.fill(0);
    context.readPixels(0, 0, 1, 1, context.RGBA, context.UNSIGNED_BYTE, pixel);
    context.bindFramebuffer(context.FRAMEBUFFER, null);
    return pixel[0] + pixel[1] + pixel[2] > 0;
  };

  /** One picture at a time, decoded and sized off the main thread. */
  const upload = async (print: Print) => {
    const { image } = print;
    const source = image.currentSrc;
    if (!print.w) return;
    uploading = true;
    let bitmap: ImageBitmap | null = null;
    try {
      const scale = canvas.width / viewWidth;
      const natural = image.naturalWidth / image.naturalHeight;
      const drawn = Math.max(print.w, print.h * natural) * scale;
      const width = Math.max(8, Math.round(drawn));
      let picture: Blob | HTMLImageElement = image;
      if ("userAgentData" in win.navigator) {
        // Chromium decodes a blob off the main thread, an <img> on it (60ms on
        // a slow phone). The file is cached. WebKit takes the <img> in under a
        // millisecond, and reports an error for a blob cut off by a departure.
        const file = await win.fetch(source, { cache: "force-cache" });
        if (!file.ok) throw new Error(source);
        picture = await file.blob();
        if (disposed || lost) return;
      } else {
        await image.decode();
        if (disposed || lost) return;
      }
      bitmap = await win.createImageBitmap(picture, {
        resizeWidth: width,
        resizeHeight: Math.max(8, Math.round(width / natural)),
        resizeQuality: "high",
      });
      while (held && !disposed && !lost) await new Promise<void>((done) => (released = done));
      if (disposed || lost) return;
      const texture = context.createTexture();
      context.bindTexture(context.TEXTURE_2D, texture);
      context.texImage2D(context.TEXTURE_2D, 0, context.RGBA, context.RGBA, context.UNSIGNED_BYTE, bitmap);
      context.generateMipmap(context.TEXTURE_2D);
      context.texParameteri(context.TEXTURE_2D, context.TEXTURE_MIN_FILTER, context.LINEAR_MIPMAP_LINEAR);
      context.texParameteri(context.TEXTURE_2D, context.TEXTURE_WRAP_S, context.CLAMP_TO_EDGE);
      context.texParameteri(context.TEXTURE_2D, context.TEXTURE_WRAP_T, context.CLAMP_TO_EDGE);
      if (!holdsPicture(texture, bitmap.width, bitmap.height)) {
        // Seen once in Safari on an iPhone: the facets were cut from an empty
        // texture and flew in black. Ask once more, then let the picture stand.
        context.deleteTexture(texture);
        if (blank.has(source)) print.source = source;
        blank.add(source);
        return;
      }
      if (print.texture) context.deleteTexture(print.texture);
      print.texture = texture;
      print.source = source;
      fit(print);
      if (!warmed && !shown) warm(print);
    } catch {
      print.source = source; // This picture simply stands.
    } finally {
      bitmap?.close();
      uploading = false;
      request();
    }
  };

  /** Drivers finish a program on its first draw. Take that before the first
   * scroll, on the hidden canvas. */
  let warmed = false;
  const warm = (print: Print) => {
    warmed = true;
    for (const [built, view, array, mode, count] of [
      [plates, plateView, plateArray, context.TRIANGLE_STRIP, 4],
      [lines, lineView, plateArray, context.TRIANGLE_STRIP, 4],
      [facets, facetView, facetArray, context.TRIANGLES, 3],
    ] as const) {
      context.useProgram(built);
      context.uniform2f(view, viewWidth, viewHeight);
      context.bindVertexArray(array);
      context.bindTexture(context.TEXTURE_2D, print.texture);
      context.drawArrays(mode, 0, count);
    }
    context.clear(context.COLOR_BUFFER_BIT);
  };

  /** Draw only between these edges, in the page's own pixels. */
  const within = (left: number, right: number, top: number, foot: number) => {
    const scale = canvas.width / viewWidth;
    context.enable(context.SCISSOR_TEST);
    context.scissor(
      Math.round(left * scale),
      Math.round(canvas.height - (foot - canvasTop) * scale),
      Math.max(0, Math.round((right - left) * scale)),
      Math.max(0, Math.round((foot - top) * scale)),
    );
  };

  /** The band's height: what is lower than this over the window's edge is being
   * built, what is higher is whole. */
  const frontOf = (height: number) => clamp(height * 0.27, 120, 300);

  function draw() {
    frame = 0;
    if (disposed || lost || paused || held || doc.hidden) return;
    if (!measured) measure();
    const offset = win!.scrollY - rootTop;
    const below = win!.innerHeight;
    const front = frontOf(below);
    // The browser scrolls ahead of this thread. Further down than this the
    // pictures stay whole, so a hard flick runs past pictures, not past holes.
    const soon = below + windowHeight * 0.4;
    // Two frames in a row at more than half the canvas's margin: a hard flick
    // outruns this thread. What it brings into the window comes whole.
    const now = win!.performance.now();
    const quick = Math.abs(offset - lastOffset) > margin * 0.5 && now - lastTime < 50;
    const flick = quick && wasQuick;
    wasQuick = quick;
    lastOffset = offset;
    lastTime = now;
    let busy = false;
    // Something is still to be built further down: its glass lies ready, cut
    // from the first picture of the wall.
    let ahead = false;
    let next: Print | null = null;
    let nearest = Infinity;
    for (const print of prints) {
      const from = print.y - offset; // place in the window
      // What the first screen shows belongs to it and is never taken apart.
      const whole = from + print.h <= below - front || print.y + rootTop < below;
      if (!whole) ahead = true;
      const near = from < windowHeight * 2.6 && from + print.h > -windowHeight * 0.4;
      if (!near) {
        if (print.texture && print !== prints[0]) drop(print);
      } else if (
        !print.texture &&
        !uploading &&
        print.image.complete &&
        print.image.naturalWidth > 0 &&
        print.source !== print.image.currentSrc
      ) {
        const distance = Math.abs(from - windowHeight);
        if (distance < nearest) {
          nearest = distance;
          next = print;
        }
      }
      // Only a picture that is whole or still below the window changes hands,
      // so nothing breaks apart in front of the reader when this layer starts.
      if (from >= below && flick) print.armed = false;
      else if (print.texture && (from >= below || whole)) print.armed = true;
      const built =
        !print.armed ||
        whole ||
        from > soon ||
        // A reader on the keyboard gets the picture they stand on whole.
        (from < below && print.link?.matches(":focus-visible"));
      if (built) show(print);
      else hide(print);
      print.drawn = !built && from < below + margin;
      if (print.drawn) busy = true;
    }
    if (next) void upload(next);
    for (const rule of rules) {
      const progress = rule.h > 0 ? clamp((offset - rule.start) / (rule.end - rule.start), 0, 1) : 1;
      rule.progress = progress;
      const first = rule.y - rule.top + rootTop < below; // its picture stands on the first screen
      if (rule.y - offset >= below && flick) rule.armed = false;
      else if (rule.y - offset >= below || progress === 1) rule.armed = true;
      const drawn = !rule.armed || progress === 1 || first;
      rule.lit = !drawn && progress > 0;
      if (drawn || rule.y - offset > soon) showRule(rule);
      else hideRule(rule);
      if (rule.lit) busy = true;
    }
    const glass =
      ahead && !!prints[0].texture && sideFoot + rootTop > 0 && offset < sideFoot && sideLeft + viewWidth - sideRight > 8;
    if (!busy && !glass) {
      if (shown) {
        shown = false;
        context.clear(context.COLOR_BUFFER_BIT);
        canvas.style.visibility = "hidden";
      }
      return;
    }
    const top = Math.round(clamp(offset - margin, 0, Math.max(0, rootHeight - viewHeight)));
    if (top !== canvasTop) {
      canvasTop = top;
      canvas.style.transform = `translate3d(0,${top}px,0)`;
    }
    if (!shown) {
      shown = true;
      canvas.style.visibility = "visible";
      canvas.dataset.lit = "";
    }
    context.clear(context.COLOR_BUFFER_BIT);
    const edge = offset + below - canvasTop;
    context.useProgram(facets);
    context.uniform2f(facetView, viewWidth, viewHeight);
    context.uniform2f(facetFront, edge, front);
    if (glass) {
      // They turn with the page, under every picture and word.
      context.bindVertexArray(facetArray);
      context.bindTexture(context.TEXTURE_2D, prints[0].texture);
      context.uniform4f(facetRect, 0, 0, prints[0].w, prints[0].h);
      context.uniform4f(facetCrop, prints[0].crop[0], prints[0].crop[1], prints[0].crop[2], prints[0].crop[3]);
      context.uniform1f(facetCarry, offset * 0.006);
      const count = Math.min(120, prints[0].count);
      within(0, sideLeft, sideTop, sideFoot);
      context.drawArrays(context.TRIANGLES, prints[0].first, count);
      within(sideRight, viewWidth, sideTop, sideFoot);
      context.drawArrays(context.TRIANGLES, prints[0].first, count);
      context.disable(context.SCISSOR_TEST);
    }
    context.useProgram(plates);
    context.bindVertexArray(plateArray);
    context.uniform2f(plateView, viewWidth, viewHeight);
    context.uniform2f(plateFront, edge, front);
    for (const print of prints) {
      if (!print.drawn) continue;
      context.bindTexture(context.TEXTURE_2D, print.texture);
      context.uniform4f(plateRect, print.x, print.y - canvasTop, print.w, print.h);
      context.uniform4f(plateCrop, print.crop[0], print.crop[1], print.crop[2], print.crop[3]);
      context.uniform3f(plateTone, print.tone[0], print.tone[1], print.tone[2]);
      context.drawArrays(context.TRIANGLE_STRIP, 0, 4);
    }
    context.useProgram(facets);
    context.bindVertexArray(facetArray);
    context.uniform1f(facetCarry, -1);
    for (const print of prints) {
      if (!print.drawn) continue;
      context.bindTexture(context.TEXTURE_2D, print.texture);
      context.uniform4f(facetRect, print.x, print.y - canvasTop, print.w, print.h);
      context.uniform4f(facetCrop, print.crop[0], print.crop[1], print.crop[2], print.crop[3]);
      within(0, viewWidth, print.wallTop, print.wallFoot);
      context.drawArrays(context.TRIANGLES, print.first, print.count);
    }
    context.disable(context.SCISSOR_TEST);
    context.bindVertexArray(plateArray);
    context.useProgram(lines);
    context.uniform2f(lineView, viewWidth, viewHeight);
    for (const rule of rules) {
      if (!rule.lit) continue;
      context.uniform4f(lineRect, rule.x, rule.y - canvasTop, rule.w, rule.h);
      context.uniform1f(lineProgress, rule.progress);
      context.uniform3f(lineFrom, rule.from[0], rule.from[1], rule.from[2]);
      context.uniform3f(lineTone, rule.tone[0], rule.tone[1], rule.tone[2]);
      context.uniform1f(lineRest, rule.rest);
      context.drawArrays(context.TRIANGLE_STRIP, 0, 4);
    }
  }
  function request() {
    if (!frame && !disposed && !lost && !paused && !held) frame = win!.requestAnimationFrame(draw);
  }
  const relayout = () => {
    measured = false;
    request();
  };

  // Safari's bar resizes the window on most scrolls without moving anything.
  const onResize = () => {
    if (
      measured &&
      root.clientWidth === viewWidth &&
      ruler.offsetHeight === windowHeight &&
      Math.max(tallest.offsetHeight, windowHeight) + margin * 2 === viewHeight
    ) {
      request();
      return;
    }
    relayout();
  };

  const observer = new ResizeObserver(relayout);
  observer.observe(root);
  const onLost = (event: Event) => {
    event.preventDefault();
    stop();
  };
  const onLoad = (event: Event) => {
    if ((event.target as HTMLElement).matches?.("img[data-build]")) request();
  };
  function stop() {
    if (lost) return;
    lost = true;
    if (frame) win!.cancelAnimationFrame(frame);
    frame = 0;
    for (const print of prints) show(print);
    for (const rule of rules) showRule(rule);
    root.removeAttribute("data-assembly");
    observer.disconnect();
    win!.removeEventListener("scroll", request);
    win!.removeEventListener("resize", onResize);
    doc.removeEventListener("visibilitychange", request);
    root.removeEventListener("focusin", request);
    root.removeEventListener("focusout", request);
    root.removeEventListener("load", onLoad, true);
    canvas.removeEventListener("webglcontextlost", onLost);
    canvas.remove();
    ruler.remove();
  }
  win.addEventListener("scroll", request, { passive: true });
  win.addEventListener("resize", onResize, { passive: true });
  doc.addEventListener("visibilitychange", request);
  root.addEventListener("focusin", request);
  root.addEventListener("focusout", request);
  root.addEventListener("load", onLoad, true);
  canvas.addEventListener("webglcontextlost", onLost);
  root.setAttribute("data-assembly", "");
  request();

  return {
    setPaused(next) {
      paused = next;
      request();
    },
    setHeld(next) {
      if (held === next) return;
      held = next;
      if (held) return;
      released?.();
      released = null;
      request();
    },
    dispose() {
      if (disposed) return;
      stop();
      disposed = true;
      released?.();
      for (const print of prints) if (print.texture) context.deleteTexture(print.texture);
      context.deleteBuffer(buffer);
      release();
    },
  };
}
