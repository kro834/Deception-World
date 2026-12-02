/** A reversible, image-aligned illustration of instantaneous nanomachine formation.
 * Every visible point is a function of progress, never accumulated frame state. */
import { buildWinding, drawWinding } from "./teloboros-winding.ts";

export const ASSEMBLY_DURATION_MS = 11500;
export const ASSEMBLY_PHASES = [
  { at: 0, label: "コア接続", detail: "エクスサーガドライバーから、全身へ。" },
  { at: 0.23, label: "装甲形成", detail: "腰から巻き上がった二筋の流れが、胸の渦に合流する。" },
  { at: 0.5, label: "四肢締結", detail: "左右に分かれた流れが腕と脚に巻き付き、結晶装甲を閉じる。" },
  { at: 0.79, label: "頭部閉鎖", detail: "最後の装甲片が収束し、頭部を閉じる。" },
  { at: 1, label: "全系同期", detail: "装甲、ビット、演算系。ひとつの意思へ。" },
] as const;

export const ASSEMBLY_FORMS = {
  max: {
    label: "マックス",
    src: "/teloboros-saga/armor.webp",
    chest: [0.52, 0.27],
    waist: [0.5, 0.41],
  },
  ultra: {
    label: "ウルトラ",
    src: "/teloboros-saga/ultra-armor.webp",
    chest: [0.5, 0.24],
    waist: [0.5, 0.39],
  },
} as const;
export type AssemblyForm = keyof typeof ASSEMBLY_FORMS;
export type AssemblyState = {
  progress: number;
  mode: "scroll" | "manual" | "play";
  reduced: boolean;
};
export type AssemblyAction =
  | { type: "scroll" | "seek" | "link"; progress: number }
  | { type: "play" | "pause" }
  | { type: "tick"; elapsed: number }
  | { type: "reduced"; value: boolean };

export const clampProgress = (n: number) => (Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0);
const smooth = (a: number, b: number, n: number) => {
  const t = clampProgress((n - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export function reduceAssembly(state: AssemblyState, action: AssemblyAction): AssemblyState {
  switch (action.type) {
    case "scroll":
      return state.mode === "scroll" && !state.reduced
        ? { ...state, progress: clampProgress(action.progress) }
        : state;
    case "seek":
      return { ...state, mode: "manual", progress: clampProgress(action.progress) };
    case "link":
      return state.reduced ? state : { ...state, mode: "scroll", progress: clampProgress(action.progress) };
    case "play":
      return state.reduced ? state : { ...state, mode: "play", progress: state.progress >= 0.999 ? 0 : state.progress };
    case "pause":
      return { ...state, mode: "manual" };
    case "tick": {
      if (state.mode !== "play" || state.reduced) return state;
      // A hidden tab or a long frame must not jump over a whole formation phase.
      const elapsed = Number.isFinite(action.elapsed) ? Math.max(0, Math.min(64, action.elapsed)) : 0;
      const progress = clampProgress(state.progress + elapsed / ASSEMBLY_DURATION_MS);
      return { ...state, progress, mode: progress === 1 ? "manual" : "play" };
    }
    case "reduced":
      return { progress: 1, mode: "manual", reduced: action.value };
  }
}

export function assemblyScrollProgress(top: number, height: number, viewport: number, inset = 0) {
  const available = Math.max(1, viewport - inset);
  return height > available ? clampProgress((inset - top) / (height - available)) : 1;
}
export function assemblyPhase(progress: number) {
  const p = clampProgress(progress);
  return p >= 0.985 ? 4 : p >= 0.73 ? 3 : p >= 0.43 ? 2 : p >= 0.12 ? 1 : 0;
}

type Point = readonly [number, number];
type Track = readonly [number, number, number, number, number, number];
/** The tracks follow the supplied front view; alpha remains the final silhouette.
 * This is an illustrative order, not an additional claim about the original canon. */
const TRACKS: readonly Track[] = [
  [0.5, 0.42, 0.055, 0.5, 0.26, 0.24],
  [0.5, 0.26, 0.24, 0.32, 0.24, 0.31],
  [0.5, 0.26, 0.24, 0.68, 0.24, 0.32],
  [0.32, 0.24, 0.31, 0.27, 0.39, 0.44],
  [0.27, 0.39, 0.44, 0.23, 0.52, 0.62],
  [0.68, 0.24, 0.32, 0.73, 0.39, 0.46],
  [0.73, 0.39, 0.46, 0.77, 0.52, 0.63],
  [0.47, 0.46, 0.2, 0.39, 0.65, 0.43],
  [0.39, 0.65, 0.43, 0.32, 0.88, 0.63],
  [0.32, 0.88, 0.63, 0.29, 0.97, 0.72],
  [0.53, 0.46, 0.21, 0.62, 0.65, 0.44],
  [0.62, 0.65, 0.44, 0.68, 0.88, 0.64],
  [0.68, 0.88, 0.64, 0.72, 0.97, 0.73],
  [0.67, 0.57, 0.55, 0.84, 0.61, 0.64],
  [0.84, 0.61, 0.64, 0.96, 0.55, 0.73],
  [0.96, 0.55, 0.73, 0.86, 0.45, 0.8],
];
const projectedTracks = TRACKS.map(([ax, ay, at, bx, by, bt]) => {
  const dx = bx - ax;
  const dy = (by - ay) * 1.5;
  return { ax, ay, at, dx, dy, dt: bt - at, invLength: 1 / (dx * dx + dy * dy) };
});

export function formationTime(x: number, y: number, form: AssemblyForm = "max") {
  const config = ASSEMBLY_FORMS[form];
  // The waist/chest anchors are taken from each supplied artwork, not the canvas box.
  const offset = (config.waist[1] - 0.42) * (1 - smooth(0.5, 0.95, y));
  const py = y - offset;
  let time = 1;
  let axisX = 0.5;
  for (const track of projectedTracks) {
    const fromX = x - track.ax;
    const fromY = (py - track.ay) * 1.5;
    const t = Math.max(0, Math.min(1, (fromX * track.dx + fromY * track.dy) * track.invLength));
    const ux = fromX - track.dx * t;
    const uy = fromY - track.dy * t;
    const arrival = track.at + track.dt * t + Math.sqrt(ux * ux + uy * uy) * 1.3;
    if (arrival < time) {
      time = arrival;
      axisX = track.ax + track.dx * t;
    }
  }
  const center = Math.abs(x - 0.5);
  const head = 0.755 + (0.18 - py) * 0.67 + (1 - smooth(0.015, 0.10, center)) * 0.077 * smooth(0.05, 0.13, py);
  // Bound the late head closure to the helmet. The raised pauldrons and the
  // detached Max bits share its vertical band, but follow different trajectories.
  const chin = 0.158 + 0.033 * (1 - smooth(0.02, 0.12, center));
  const helmet = (1 - smooth(0.091, 0.135, center)) * (1 - smooth(chin, chin + 0.03, y));
  const ripple = Math.sin(x * 241 + Math.sin(py * 89) * 2) * Math.sin(py * 367 + x * 59) * 0.011;
  // The front surface closes on a bias around each limb. Each side twists in the
  // opposite direction, meeting the running enamel strands instead of a horizontal wipe.
  const side = x < 0.5 ? -1 : 1;
  const azimuth = Math.atan2((x - axisX) * 16, 0.7);
  const twist = Math.sin(py * 45 + azimuth * side * 2.1) * 0.045;
  time += twist * smooth(0.024, 0.12, Math.abs(x - 0.5) + Math.abs(y - config.waist[1]));
  const cx = x - config.chest[0];
  const cy = (y - config.chest[1]) * 1.5;
  const r = Math.sqrt(cx * cx + cy * cy);
  if (r < 0.16) {
    const sweep = Math.sin(3 * Math.atan2(cy, cx) + r * 40);
    const chestTime = 0.24 + r * 0.26 + sweep * 0.039 * smooth(0.012, 0.042, r);
    time += (chestTime - time) * (1 - smooth(0.074, 0.16, r));
  }
  const plume = smooth(0.63, 0.73, x) * (1 - smooth(0.17, 0.245, y));
  if (plume) {
    const angle = Math.atan2((0.108 - y) / 0.12, (x - 0.765) / 0.17);
    const turn = ((-2.45 - angle + Math.PI * 4) % (Math.PI * 2)) / (Math.PI * 2);
    time += (0.39 + turn * 0.43 - time) * plume;
  }
  if (form === "max" && y < 0.125 && x < 0.37) {
    time = (x > 0.282 ? 0.405 : 0.34) + y * 0.22 + x * 0.025;
  }
  return Math.max(0.055, Math.min(0.932, time + (head - time) * helmet + ripple));
}
export function formationCoverage(time: number, progress: number) {
  return smooth(time - 0.014, time + 0.014, clampProgress(progress));
}

type Dock = { x: number; y: number; fromX: number; fromY: number; radius: number; offset: number; turns: number; at: number; grain: number };
type Pose = { x: number; y: number; z: number; angle: number };
type Renderer = { draw: (progress: number, reduced: boolean) => void; resize: () => void };
const TAU = Math.PI * 2;
const hash = (n: number) => {
  const value = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return value - Math.floor(value);
};

function makeDock(x: number, y: number, at: number, seed: number, form: AssemblyForm): Dock {
  const { waist, chest } = ASSEMBLY_FORMS[form];
  const side = x < 0.5 ? -1 : 1;
  const arm = y > 0.22 && y < 0.555 && Math.abs(x - 0.5) > 0.145;
  const upper = arm || y < chest[1] - 0.015;
  const grain = hash(seed + 3);
  return {
    x, y, at, grain, fromX: arm ? 0.5 + side * 0.19 : upper ? chest[0] : waist[0],
    fromY: upper ? chest[1] : waist[1],
    radius: (0.074 + grain * 0.092) * (y < 0.19 ? 0.76 : 1),
    offset: (seed % 2) * Math.PI + (grain - 0.5) * 0.84,
    turns: side * (1.25 + grain * 0.43),
  };
}

function dockPose(dock: Dock, q: number, pose: Pose) {
  const advance = q * q * (3 - 2 * q);
  const angle = dock.offset + TAU * dock.turns * q;
  const spread = 4 * q * (1 - q) * dock.radius;
  pose.z = Math.sin(angle);
  pose.x = dock.fromX + (dock.x - dock.fromX) * advance + Math.cos(angle) * spread;
  pose.y = dock.fromY + (dock.y - dock.fromY) * advance + pose.z * spread * 0.31;
  pose.angle = (1 - advance) * (dock.turns * 0.81 + pose.z * 0.74);
}

function makeRenderer(canvas: HTMLCanvasElement, image: HTMLImageElement, form: AssemblyForm): Renderer | null {
  const ctx = canvas.getContext("2d", { alpha: true });
  if (!ctx || !image.naturalWidth || !image.naturalHeight) return null;
  const aspect = image.naturalHeight / image.naturalWidth;
  const width = 320;
  const height = Math.round(width * aspect);
  const makeSurface = (w: number, h: number) => {
    const el = document.createElement("canvas");
    el.width = w;
    el.height = h;
    const context = el.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("Canvas 2D unavailable");
    return { canvas: el, ctx: context };
  };
  const sample = makeSurface(width, height);
  sample.ctx.drawImage(image, 0, 0, width, height);
  const pixels = sample.ctx.getImageData(0, 0, width, height);
  const mask = makeSurface(width, height);
  const edge = makeSurface(width, height);
  const maskPixels = mask.ctx.createImageData(width, height);
  const edgePixels = edge.ctx.createImageData(width, height);
  const active: number[] = [];
  const times = new Float32Array(width * height);
  const particles: Dock[] = [];
  for (let i = 0; i < width * height; i++) {
    const at = i * 4;
    if (pixels.data[at + 3] < 24) continue;
    const x = (i % width) / width;
    const y = Math.floor(i / width) / height;
    active.push(i);
    times[i] = formationTime(x, y, form);
    maskPixels.data[at] = maskPixels.data[at + 1] = maskPixels.data[at + 2] = 255;
    const red = pixels.data[at] > pixels.data[at + 1] * 1.3;
    edgePixels.data[at] = red ? 255 : 168;
    edgePixels.data[at + 1] = red ? 135 : 239;
    edgePixels.data[at + 2] = red ? 175 : 255;
    if (hash(i) > 0.988) particles.push(makeDock(x, y, times[i], i, form));
  }
  if (!active.length) return null;
  const nativeWidth = Math.min(900, image.naturalWidth);
  const nativeHeight = Math.round(nativeWidth * aspect);
  const armored = makeSurface(nativeWidth, nativeHeight);
  const base = makeSurface(nativeWidth, nativeHeight);
  base.ctx.drawImage(image, 0, 0, nativeWidth, nativeHeight);
  base.ctx.globalCompositeOperation = "source-in";
  base.ctx.fillStyle = "#071b2a";
  base.ctx.fillRect(0, 0, nativeWidth, nativeHeight);
  base.ctx.globalCompositeOperation = "source-atop";
  base.ctx.globalAlpha = 0.105;
  base.ctx.drawImage(image, 0, 0, nativeWidth, nativeHeight);
  let cssWidth = 1;
  let cssHeight = 1;
  let ratio = 1;
  const resize = () => {
    const box = canvas.getBoundingClientRect();
    cssWidth = Math.max(1, box.width);
    cssHeight = Math.max(1, box.height);
    ratio = Math.min(window.devicePixelRatio || 1, cssWidth < 500 ? 1.5 : 1.75);
    const w = Math.round(cssWidth * ratio);
    const h = Math.round(cssHeight * ratio);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
  };
  const plates: readonly Point[] = [[0.32, 0.25], [0.68, 0.25], [0.39, 0.31], [0.61, 0.31], [0.25, 0.43], [0.75, 0.43], [0.39, 0.57], [0.61, 0.57], [0.35, 0.77], [0.65, 0.77], [0.41, 0.13], [0.59, 0.13]];
  const docks = plates.map(([x, y], i) => makeDock(x, y, formationTime(x, y, form), i, form));
  const winding = buildWinding(ASSEMBLY_FORMS[form].waist, ASSEMBLY_FORMS[form].chest, form === "ultra");
  const pose: Pose = { x: 0, y: 0, z: 0, angle: 0 };
  function drawStream(context: CanvasRenderingContext2D, p: number, w: number, h: number, front: boolean) {
    drawWinding(context, winding, p, w, h, front);
    // Real artwork fragments seat along the same wave as the nanites.
    for (const dock of docks) {
      const q = (p - dock.at + 0.158) / 0.162;
      if (q <= 0 || q >= 1) continue;
      dockPose(dock, q, pose);
      if ((pose.z >= 0) !== front) continue;
      const x = dock.x * w;
      const y = dock.y * h;
      const radius = w * (dock.y < 0.2 ? 0.039 : 0.052);
      context.save();
      context.globalAlpha = smooth(0.08, 0.23, q) * (1 - smooth(0.76, 1, q)) * (0.66 + 0.34 * pose.z);
      context.translate(pose.x * w, pose.y * h);
      context.rotate(pose.angle);
      context.scale(0.42 + 0.58 * (q + (1 - q) * Math.abs(pose.z)), 0.72 + 0.28 * q);
      context.translate(-x, -y);
      context.beginPath();
      context.moveTo(x, y - radius * 1.5);
      context.lineTo(x + radius, y - radius * 0.2);
      context.lineTo(x + radius * 0.55, y + radius * 1.2);
      context.lineTo(x - radius * 0.7, y + radius * 0.9);
      context.lineTo(x - radius, y - radius * 0.4);
      context.closePath();
      context.clip();
      context.drawImage(image, 0, 0, w, h);
      context.restore();
    }
    context.save();
    context.globalCompositeOperation = "screen";
    for (const dock of particles) {
      const q = (p - dock.at + 0.158) / 0.162;
      if (q <= 0 || q >= 1) continue;
      dockPose(dock, q, pose);
      if ((pose.z >= 0) !== front) continue;
      const x = pose.x * w;
      const y = pose.y * h;
      const size = (0.95 + dock.grain * 1.6) * Math.min(1, w / 360) * (front ? 1 : 0.7);
      const tip = size * (1.2 + Math.abs(pose.angle));
      context.globalAlpha = Math.sin(Math.PI * q) * (front ? 0.94 : 0.57);
      context.fillStyle = dock.grain > 0.81 ? winding.metal : dock.grain < 0.4 ? winding.enamel[1] : "#b8f2ff";
      context.beginPath();
      context.moveTo(x + tip * pose.angle, y - tip);
      context.lineTo(x + size, y);
      context.lineTo(x - tip * pose.angle, y + tip);
      context.lineTo(x - size, y);
      context.closePath();
      context.fill();
    }
    context.restore();
  }
  const draw = (rawProgress: number, reduced: boolean) => {
    const p = clampProgress(rawProgress);
    const fit = Math.min(cssWidth / nativeWidth, cssHeight / nativeHeight);
    const w = nativeWidth * fit;
    const h = nativeHeight * fit;
    const ox = (cssWidth - w) / 2;
    const oy = (cssHeight - h) / 2;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, cssWidth, cssHeight);
    ctx.save();
    ctx.translate(ox, oy);
    const moving = !reduced && p > 0 && p < 0.97;
    if (moving) drawStream(ctx, p, w, h, false);
    if (p >= 0.97) {
      ctx.drawImage(image, 0, 0, w, h);
    } else {
      ctx.drawImage(base.canvas, 0, 0, w, h);
      for (const i of active) {
        const at = i * 4;
        maskPixels.data[at + 3] = Math.round(formationCoverage(times[i], p) * 255);
        const front = Math.max(0, 1 - Math.abs(p - times[i]) / 0.021);
        edgePixels.data[at + 3] = reduced ? 0 : Math.round(front * pixels.data[at + 3] * 0.8);
      }
      mask.ctx.putImageData(maskPixels, 0, 0);
      edge.ctx.putImageData(edgePixels, 0, 0);
      armored.ctx.globalCompositeOperation = "source-over";
      armored.ctx.clearRect(0, 0, nativeWidth, nativeHeight);
      armored.ctx.drawImage(image, 0, 0, nativeWidth, nativeHeight);
      armored.ctx.globalCompositeOperation = "destination-in";
      armored.ctx.drawImage(mask.canvas, 0, 0, nativeWidth, nativeHeight);
      ctx.drawImage(armored.canvas, 0, 0, w, h);
      if (!reduced) {
        ctx.save();
        ctx.globalCompositeOperation = "screen";
        ctx.globalAlpha = 0.4;
        ctx.drawImage(edge.canvas, -1, 0, w + 2, h);
        ctx.globalAlpha = 0.9;
        ctx.drawImage(edge.canvas, 0, 0, w, h);
        ctx.restore();
      }
    }
    if (moving) {
      drawStream(ctx, p, w, h, true);
    }
    if (!reduced && p > 0.82 && p < 1) {
      const flare = Math.sin(clampProgress((p - 0.82) / 0.18) * Math.PI);
      const [cx, cy] = ASSEMBLY_FORMS[form].chest;
      const glow = ctx.createRadialGradient(cx * w, cy * h, 0, cx * w, cy * h, w * 0.18);
      glow.addColorStop(0, `rgba(222,250,255,${flare * 0.8})`);
      glow.addColorStop(0.2, `rgba(92,199,255,${flare * 0.22})`);
      glow.addColorStop(1, "rgba(92,199,255,0)");
      ctx.fillStyle = glow;
      ctx.fillRect(cx * w - w * 0.2, cy * h - w * 0.2, w * 0.4, w * 0.4);
    }
    ctx.restore();
  };
  resize();
  return { draw, resize };
}

export function mountTeloborosAssembly(root: HTMLElement, options: { form: AssemblyForm; onFormChange: (form: AssemblyForm) => void }) {
  const canvas = root.querySelector<HTMLCanvasElement>("canvas");
  const still = root.querySelector<HTMLImageElement>(".tb-assembly__still");
  const range = root.querySelector<HTMLInputElement>('input[type="range"]');
  const play = root.querySelector<HTMLButtonElement>("[data-assembly-play]");
  const link = root.querySelector<HTMLButtonElement>("[data-assembly-link]");
  const output = root.querySelector<HTMLOutputElement>("output");
  const description = root.querySelector<HTMLElement>("[data-assembly-description]");
  const status = root.querySelector<HTMLElement>("[data-assembly-status]");
  const phases = [...root.querySelectorAll<HTMLButtonElement>("[data-assembly-phase]")];
  const forms = [...root.querySelectorAll<HTMLButtonElement>("[data-assembly-form]")];
  const nav = root.closest(".tb-page")?.querySelector<HTMLElement>(".tb-nav-shell");
  if (!canvas || !still || !range || !play || !link) return { dispose: () => {}, setForm: (_form: AssemblyForm) => {} };
  const media = window.matchMedia("(prefers-reduced-motion: reduce)");
  let state: AssemblyState = { progress: 1, mode: media.matches ? "manual" : "scroll", reduced: media.matches };
  let renderer: Renderer | null = null;
  let frame = 0;
  let last = 0;
  let visible = false;
  let dirty = true;
  let disposed = false;
  let generation = 0;
  let selected: AssemblyForm = options.form;
  let wanted: AssemblyForm = options.form;
  let pending: HTMLImageElement | null = null;
  let waitingTimer = 0;
  let needsResize = true;
  let topInset = 0;
  const cleanup: (() => void)[] = [];
  const listen = (target: EventTarget, type: string, handler: EventListener) => {
    target.addEventListener(type, handler, { passive: true });
    cleanup.push(() => target.removeEventListener(type, handler));
  };
  const scrollProgress = () => {
    const box = root.getBoundingClientRect();
    return assemblyScrollProgress(box.top, box.height, window.innerHeight, topInset);
  };
  const measureInset = () => {
    const position = nav ? window.getComputedStyle(nav).position : "";
    topInset = nav && (position === "sticky" || position === "fixed") ? nav.getBoundingClientRect().height : 0;
    root.style.setProperty("--assembly-top", `${topInset}px`);
  };
  const updateUi = () => {
    const phase = assemblyPhase(state.progress);
    root.dataset.mode = state.mode;
    root.dataset.reduced = String(state.reduced);
    root.dataset.phase = String(phase);
    root.style.setProperty("--assembly-progress", String(state.progress));
    range.value = String(Math.round(state.progress * 1000));
    range.setAttribute("aria-valuetext", `${Math.round(state.progress * 100)}%、${ASSEMBLY_PHASES[phase].label}`);
    play.textContent = state.mode === "play" ? "一時停止" : state.progress >= 0.999 ? "もう一度再生" : "再生";
    play.setAttribute("aria-pressed", String(state.mode === "play"));
    play.disabled = !renderer || state.reduced;
    link.hidden = state.mode === "scroll" || state.reduced;
    if (output) output.textContent = String(Math.round(state.progress * 100)).padStart(3, "0");
    if (description) description.textContent = ASSEMBLY_PHASES[phase].detail;
    for (const [i, button] of phases.entries()) {
      button.dataset.active = String(i === phase);
      button.setAttribute("aria-pressed", String(i === phase));
    }
  };
  const stop = () => {
    if (frame) window.cancelAnimationFrame(frame);
    frame = 0;
    last = 0;
  };
  const schedule = () => {
    if (!disposed && !frame && visible && !document.hidden) frame = window.requestAnimationFrame(tick);
  };
  const dispatch = (action: AssemblyAction) => {
    state = reduceAssembly(state, action);
    dirty = true;
    updateUi();
    schedule();
  };
  function tick(now: number) {
    frame = 0;
    if (disposed || !visible || document.hidden) { last = 0; return; }
    if (needsResize) { measureInset(); renderer?.resize(); needsResize = false; dirty = true; }
    if (state.mode === "scroll") {
      const next = reduceAssembly(state, { type: "scroll", progress: scrollProgress() });
      dirty ||= next.progress !== state.progress;
      state = next;
    } else if (state.mode === "play" && renderer) {
      state = reduceAssembly(state, { type: "tick", elapsed: last ? now - last : 0 });
      dirty = true;
    }
    last = now;
    if (dirty) {
      updateUi();
      try {
        renderer?.draw(state.progress, state.reduced);
        if (renderer) root.dataset.render = "canvas";
      } catch {
        renderer = null;
        delete root.dataset.render;
        state = reduceAssembly(state, { type: "pause" });
        updateUi();
      }
      dirty = false;
    }
    if (state.mode === "play" && renderer) schedule();
    else last = 0;
  }
  const loadForm = (form: AssemblyForm, existing?: HTMLImageElement) => {
    const request = ++generation;
    wanted = form;
    if (pending && pending !== still) { pending.onload = pending.onerror = null; }
    window.clearTimeout(waitingTimer);
    root.dataset.loading = "true";
    if (status) status.textContent = "";
    const candidate = existing ?? new Image();
    pending = candidate;
    const fail = () => {
      if (disposed || request !== generation) return;
      window.clearTimeout(waitingTimer);
      delete root.dataset.loading;
      wanted = selected;
      if (status) status.textContent = "画像を読み込めませんでした。形態を選ぶと再試行できます。";
      for (const button of forms) button.setAttribute("aria-pressed", String(button.dataset.assemblyForm === selected));
    };
    const commit = () => {
      if (disposed || request !== generation || !candidate.naturalWidth) return;
      window.clearTimeout(waitingTimer);
      let next: Renderer | null = null;
      try { next = makeRenderer(canvas, candidate, form); } catch { /* The existing DOM image is the non-canvas path. */ }
      // Form changes are atomic: a late image cannot replace a newer selection.
      renderer = next;
      selected = form;
      root.dataset.form = form;
      delete root.dataset.loading;
      delete root.dataset.render;
      still.removeAttribute("srcset");
      still.src = candidate.currentSrc || candidate.src;
      still.alt = `テロボロスサーガ・${ASSEMBLY_FORMS[form].label}の全身装甲`;
      if (status) status.textContent = "";
      for (const button of forms) button.setAttribute("aria-pressed", String(button.dataset.assemblyForm === form));
      pending = null;
      dirty = needsResize = true;
      updateUi();
      schedule();
    };
    if (candidate.complete && candidate.naturalWidth) commit();
    else {
      if (existing) {
        const onLoad = () => { candidate.removeEventListener("load", onLoad); candidate.removeEventListener("error", onError); commit(); };
        const onError = () => { candidate.removeEventListener("load", onLoad); candidate.removeEventListener("error", onError); fail(); };
        candidate.addEventListener("load", onLoad);
        candidate.addEventListener("error", onError);
        cleanup.push(() => { candidate.removeEventListener("load", onLoad); candidate.removeEventListener("error", onError); });
      } else {
        candidate.onload = commit;
        candidate.onerror = fail;
        candidate.decoding = "async";
        candidate.src = ASSEMBLY_FORMS[form].src;
      }
      waitingTimer = window.setTimeout(() => {
        if (!disposed && request === generation && status) status.textContent = "装甲画像を読み込んでいます。";
      }, 1800);
    }
    for (const button of forms) button.setAttribute("aria-pressed", String(button.dataset.assemblyForm === wanted));
  };
  root.dataset.enhanced = "true";
  for (const button of [...phases, ...forms]) button.disabled = false;
  range.disabled = false;
  listen(range, "input", () => dispatch({ type: "seek", progress: Number(range.value) / 1000 }));
  listen(play, "click", () => { last = 0; dispatch({ type: state.mode === "play" ? "pause" : "play" }); });
  listen(link, "click", () => dispatch({ type: "link", progress: scrollProgress() }));
  phases.forEach((button, i) => listen(button, "click", () => dispatch({ type: "seek", progress: ASSEMBLY_PHASES[i].at })));
  forms.forEach((button) => listen(button, "click", () => {
    const form = button.dataset.assemblyForm as AssemblyForm;
    if (form in ASSEMBLY_FORMS) {
      options.onFormChange(form);
      if (form !== selected || root.dataset.loading || !renderer) loadForm(form);
    }
  }));
  const visibility = () => {
    const box = root.getBoundingClientRect();
    visible = box.bottom > topInset && box.top < window.innerHeight;
    if (!visible || document.hidden) stop();
    else { dirty = true; schedule(); }
  };
  const observer = typeof IntersectionObserver === "function" ? new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) { dirty = true; schedule(); } else stop();
  }) : null;
  observer?.observe(root);
  listen(window, "scroll", () => {
    if (!observer) visibility();
    if (state.mode === "scroll") { dirty = true; schedule(); }
  });
  listen(window, "resize", () => { needsResize = true; visibility(); });
  listen(document, "visibilitychange", visibility);
  listen(window, "pageshow", () => { needsResize = true; visibility(); });
  listen(window, "pagehide", stop);
  listen(media, "change", () => { last = 0; dispatch({ type: "reduced", value: media.matches }); });
  const resizeObserver = typeof ResizeObserver === "function" ? new ResizeObserver(() => {
    needsResize = true;
    dirty = true;
    schedule();
  }) : null;
  resizeObserver?.observe(canvas);
  resizeObserver?.observe(root);
  if (nav) resizeObserver?.observe(nav);
  measureInset();
  loadForm(options.form, still);
  visibility();
  updateUi();
  const dispose = () => {
    disposed = true;
    generation++;
    stop();
    window.clearTimeout(waitingTimer);
    if (pending && pending !== still) pending.onload = pending.onerror = null;
    observer?.disconnect();
    resizeObserver?.disconnect();
    cleanup.forEach((fn) => fn());
    delete root.dataset.enhanced;
    delete root.dataset.render;
    delete root.dataset.loading;
  };
  return {
    dispose,
    setForm(form: AssemblyForm) {
      if (!disposed && form !== wanted) loadForm(form);
    },
  };
}
