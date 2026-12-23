/** /world builds itself while the reader scrolls (2026-12-23). Decorative only.
 *
 * The building goes on along the lower edge of the window, in a band a little
 * over a quarter of its height (`frontOf`): there each `img[data-build]` stands
 * engraved in dim light, and its facets rise, turn face on and lock over it.
 * Above the band a picture is whole. The offset alone decides the state: nothing
 * runs at rest, and scrolling back takes the picture apart.
 *
 * One canvas and one WebGL2 context serve the page. The canvas lies in the
 * document over the sections' grounds and under their words and controls
 * (styles-world-wall.css), so the browser scrolls it with the page; each frame
 * moves it to the window. A picture is drawn from the file its <img> chose, with
 * its own transparency: a suit comes together out of its own plates. Whole, the
 * <img> is shown and the canvas is empty.
 *
 * The method is the front door's (command-deck-assembly.ts); the two pages have
 * their own copies, so one can change without the other.
 *
 * `data-build` names the light of the engraving: violet, gold or ice.
 */
export type WorldAssembly = { setPaused(paused: boolean): void; dispose(): void };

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
  // Its height over the window's edge, in bands; pieces lock in no strict row.
  float up = (u_front.x - u_rect.y - center.y) / u_front.y;
  float order = a_seed.x * .72 + abs(a_center.x - .5) * .56;
  float t = clamp(up * 1.6 - order * .6, 0., 1.);
  float loose = pow(1. - t, 1.8);
  float reach = clamp(sqrt(size.x * size.y) * .42, 70., 170.);
  mat3 spin = turn(axis, loose * (1.1 + 1.9 * a_seed.w));
  vec3 away = vec3((a_seed.yz - .5) * vec2(.9, .5) + vec2(0., .5), .3 + 1.1 * a_seed.x);
  vec3 world = vec3(u_rect.xy + center, 0.) + spin * local * (1. - .03 * smoothstep(0., .06, loose))
    + away * reach * loose;
  v_alpha = smoothstep(.0, .22, t);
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
  vec4 seen = texture(u_image, v_uv + v_normal.xy * (.012 + .03 * bevel) * loose);
  if (seen.a < .004) discard;
  vec3 picture = seen.rgb / seen.a;                 // the texture is premultiplied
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
  float a = v_alpha * mix(1., smoothstep(0., 1.4, edge), open) * (1. - .16 * held) * seen.a;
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
  vec4 seen = texture(u_image, u_crop.xy + at * u_crop.zw);
  if (seen.a < .004) discard;
  vec3 picture = seen.rgb / seen.a;
  float light = dot(picture, vec3(.25, .6, .15));
  float up = clamp((u_front.x - u_rect.y - v_px.y) / u_front.y, 0., 1.);
  vec3 engraved = mix(vec3(light) * (u_tone * .6 + .4), picture, .3 + .6 * up);
  // A white print stands as frosted glass, the others as dark.
  color = vec4(engraved * mix(.5 + .42 * up, .8 + .16 * up, light * light) * seen.a, seen.a);
}`;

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

type Engine = WorldAssembly & { setHeld(held: boolean): void };

/** The first screen's posters turn in depth when they are swapped, two full
 * prints at a time. From the start of a swap (the stage's data-moving) to its
 * end this layer neither starts nor uploads. */
export function mountWorldAssembly(root: HTMLElement): WorldAssembly {
  const stage = root.querySelector<HTMLElement>("#top .artwork-stage");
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
  canvas.className = "world-assembly";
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
  const release = () => context.getExtension("WEBGL_lose_context")?.loseContext();
  if (
    !facets ||
    !plates ||
    !context.getProgramParameter(facets, context.LINK_STATUS) ||
    !context.getProgramParameter(plates, context.LINK_STATUS)
  ) {
    release();
    return idle;
  }
  const at = (built: WebGLProgram, name: string) => context.getUniformLocation(built, name);
  const facetView = at(facets, "u_view");
  const facetRect = at(facets, "u_rect");
  const facetCrop = at(facets, "u_crop");
  const facetFront = at(facets, "u_front");
  const plateView = at(plates, "u_view");
  const plateRect = at(plates, "u_rect");
  const plateCrop = at(plates, "u_crop");
  const plateFront = at(plates, "u_front");
  const plateTone = at(plates, "u_tone");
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
  ruler.className = "world-assembly-ruler";
  ruler.setAttribute("aria-hidden", "true");
  ruler.append(tallest);
  root.append(canvas, ruler);

  const print = (image: HTMLImageElement): Print => ({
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
  });
  let prints: Print[] = images.map(print);
  /** The chapters arrive after the page and the shown rider changes: a new
   * layout asks which pictures stand in it. */
  const collect = () => {
    const now = root.querySelectorAll<HTMLImageElement>("img[data-build]");
    if (now.length === prints.length && prints.every((entry, i) => entry.image === now[i])) return;
    const known = new Map(prints.map((entry) => [entry.image, entry]));
    prints = [...now].map((image) => {
      const kept = known.get(image);
      known.delete(image);
      return kept ?? print(image);
    });
    known.forEach(drop);
  };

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
  let rootTop = 0;
  let rootHeight = 0;
  let canvasTop = -1;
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

  /** object-fit: cover, as the <img> itself crops. (Where it is contain, the
   * print's place is already the painted picture's.) */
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
    collect();
    const box = root.getBoundingClientRect();
    rootTop = box.top + win.scrollY;
    rootHeight = box.height;
    windowHeight = Math.max(1, ruler.offsetHeight || win.innerHeight);
    margin = Math.round(clamp(windowHeight * 0.13, 80, 140));
    viewWidth = Math.max(1, root.clientWidth);
    viewHeight = Math.max(tallest.offsetHeight, windowHeight) + margin * 2;
    const most = win.matchMedia("(pointer: coarse)").matches ? MAX_TOUCH_PIXELS : MAX_PIXELS;
    const scale = Math.min(
      win.devicePixelRatio || 1,
      2,
      Math.sqrt(most / (viewWidth * viewHeight)),
    );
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
      if (style.objectFit === "contain" && print.image.naturalWidth) {
        const ratio = print.image.naturalWidth / print.image.naturalHeight;
        const [px = "50%", py = "50%"] = style.objectPosition.split(" ");
        const w = Math.min(print.w, print.h * ratio);
        const h = w / ratio;
        print.x += ((print.w - w) * (parseFloat(px) || 0)) / 100;
        print.y += ((print.h - h) * (parseFloat(py) || 0)) / 100;
        print.w = w;
        print.h = h;
      }
      // A picture that fades into its panel (a mask) stands as it is.
      const frame = print.image.parentElement;
      if (frame && win.getComputedStyle(frame).maskImage !== "none") {
        drop(print);
        print.w = 0;
      }
      if (print.texture) fit(print, style);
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
    context.framebufferTexture2D(
      context.FRAMEBUFFER,
      context.COLOR_ATTACHMENT0,
      context.TEXTURE_2D,
      texture,
      level,
    );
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
      const chromium = "userAgentData" in win.navigator;
      if (chromium) {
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
      // Chromium resizes on the main thread, a long frame on a tablet. Its file
      // was chosen for this very size: the graphics card scales the rest.
      bitmap = await win.createImageBitmap(picture, {
        ...(chromium
          ? {}
          : {
              resizeWidth: width,
              resizeHeight: Math.max(8, Math.round(width / natural)),
              resizeQuality: "high",
            }),
        premultiplyAlpha: "premultiply",
      });
      while (held && !disposed && !lost) await new Promise<void>((done) => (released = done));
      if (disposed || lost || !prints.includes(print)) return;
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
      context.texParameteri(
        context.TEXTURE_2D,
        context.TEXTURE_MIN_FILTER,
        context.LINEAR_MIPMAP_LINEAR,
      );
      context.texParameteri(context.TEXTURE_2D, context.TEXTURE_WRAP_S, context.CLAMP_TO_EDGE);
      context.texParameteri(context.TEXTURE_2D, context.TEXTURE_WRAP_T, context.CLAMP_TO_EDGE);
      if (!chromium && !holdsPicture(texture, bitmap.width, bitmap.height)) {
        // Seen once in Safari on an iPhone: the facets were cut from an empty
        // texture and flew in black. Ask once more, then let the picture stand.
        // Reading back waits for the graphics process, which costs Chromium,
        // whose bitmap comes from the decoded file, a long frame per picture.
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

  /** The band's height: what is lower than this over the window's edge is being
   * built, what is higher is whole. */
  const frontOf = (height: number) => clamp(height * 0.27, 120, 300);

  function draw() {
    frame = 0;
    if (disposed || lost || paused || doc.hidden) return;
    if (!measured) measure();
    const offset = win!.scrollY - rootTop;
    const below = win!.innerHeight;
    const front = frontOf(below);
    // The browser scrolls ahead of this thread. Further down than this the
    // pictures stay whole, so a hard flick runs past pictures, not past holes.
    const soon = below + windowHeight * 0.4;
    let busy = false;
    let next: Print | null = null;
    let nearest = Infinity;
    for (const print of prints) {
      const from = print.y - offset; // place in the window
      // What the first screen shows belongs to it and is never taken apart.
      const whole = from + print.h <= below - front || print.y + rootTop < below;
      const near = from < windowHeight * 2.6 && from + print.h > -windowHeight * 0.4;
      if (!near) {
        if (print.texture) drop(print);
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
      if (print.texture && (from >= below || whole)) print.armed = true;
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
    if (!busy) {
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
    }
    context.clear(context.COLOR_BUFFER_BIT);
    const edge = offset + below - canvasTop;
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
    context.uniform2f(facetView, viewWidth, viewHeight);
    context.uniform2f(facetFront, edge, front);
    for (const print of prints) {
      if (!print.drawn) continue;
      context.bindTexture(context.TEXTURE_2D, print.texture);
      context.uniform4f(facetRect, print.x, print.y - canvasTop, print.w, print.h);
      context.uniform4f(facetCrop, print.crop[0], print.crop[1], print.crop[2], print.crop[3]);
      context.drawArrays(context.TRIANGLES, print.first, print.count);
    }
  }
  function request() {
    if (!frame && !disposed && !lost && !paused) frame = win!.requestAnimationFrame(draw);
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
    if ((event.target as HTMLElement).matches?.("img[data-build]")) relayout();
  };
  function stop() {
    if (lost) return;
    lost = true;
    if (frame) win!.cancelAnimationFrame(frame);
    frame = 0;
    for (const print of prints) show(print);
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
