import { drawPrismStreams, prismStreamStart } from "./rexonance-prism-streams.ts";
import { REXONANCE_ENTRY_SCAN } from "./rexonance-ignition.js";

const ART_WIDTH = 1024;
const ART_HEIGHT = 1475;
const BASE_WIDTH = 571;
const BASE_HEIGHT = 1040;
const BASE_AXIS = 283.5;
const DRIVER = 1;
const SCROLL_SCAN_END = 0.07;
const ENTRY_SCAN_END = REXONANCE_ENTRY_SCAN.from + REXONANCE_ENTRY_SCAN.span;

// R and G quantize these intervals in the arrival PNG. Time past a pixel's
// arrival belongs only to its coat, cooling, and the last of its local motes.
const SCROLL = { from: 0.238, to: 0.736, coat: 0.024, cool: 0.101, flight: 0.052 };
const ENTRY = { from: 470, to: 1880, coat: 37, cool: 92, flight: 132 };
type Clock = typeof SCROLL;

// [wearer y, artwork y, wearer inner/outer landmarks, artwork counterparts].
// The stations register the helmet, chest, elbows, waist, fists, knees and
// boots once. Only the wearer is fitted; the owner's painting is never posed
// or moved on this canvas, including when the scroll is reversed.
const WEARER_STATIONS = [
  [0, 0, 36, 50, 147, 212],
  [85, 112, 36, 50, 147, 212],
  [147, 216, 37, 50, 150, 214],
  [216, 285, 60, 89, 122, 162],
  [242, 320, 88, 123, 137, 187],
  [275, 370, 95, 131, 123, 192],
  [321, 432, 76, 117, 125, 203],
  [381, 519, 64, 92, 148, 224],
  [423, 585, 65, 104, 159, 244],
  [470, 659, 84, 142, 174, 256],
  [522, 726, 115, 160, 173, 278],
  [560, 786, 119, 160, 175, 267],
  [588, 826, 119, 158, 175, 262],
  [640, 903, 44, 56, 116, 156],
  [700, 949, 99, 118, 135, 166],
  [779, 1076, 98, 100, 147, 178],
  [842, 1166, 90, 111, 146, 170],
  [910, 1269, 111, 118, 158, 185],
  [970, 1373, 113, 116, 174, 195],
  [1028, 1466, 119, 112, 200, 223],
  [1040, 1475, 119, 112, 200, 223],
] as const;

const clamp = (x: number) => Math.max(0, Math.min(1, x));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
function smooth(x: number) {
  const t = clamp(x);
  return t * t * (3 - 2 * t);
}

function canvasContext(canvas: HTMLCanvasElement, read = false) {
  const context = canvas.getContext("2d", { willReadFrequently: read });
  if (!context) throw new Error("Rexonance prism canvas is unavailable");
  return context;
}

function surface(doc: Document, width: number, height: number, read = false) {
  const canvas = doc.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return { canvas, context: canvasContext(canvas, read) };
}

function registerWearer(doc: Document, base: HTMLImageElement, width: number, height: number) {
  const poseWidth = Math.min(768, width);
  const poseHeight = Math.round(poseWidth * height / width);
  const pose = surface(doc, poseWidth, poseHeight);
  const context = pose.context;
  const sx = base.naturalWidth / BASE_WIDTH;
  const sy = base.naturalHeight / BASE_HEIGHT;
  const dx = poseWidth / ART_WIDTH;
  const upper = WEARER_STATIONS.length - 1;
  let station = 1;
  for (let y = 0; y < poseHeight; y += 3) {
    const band = Math.min(3, poseHeight - y);
    const artY = y * ART_HEIGHT / poseHeight;
    const artBand = band * ART_HEIGHT / poseHeight;
    while (station < upper && WEARER_STATIONS[station][1] < artY + artBand / 2) station += 1;
    const a = WEARER_STATIONS[station - 1];
    const b = WEARER_STATIONS[station];
    const scale = (b[0] - a[0]) / (b[1] - a[1]);
    const t = clamp((artY + artBand / 2 - a[1]) / (b[1] - a[1]));
    const sourceY = Math.max(0, mix(a[0], b[0], t) - artBand * scale / 2);
    const sourceH = Math.min(BASE_HEIGHT - sourceY, artBand * scale);
    const inner = mix(a[2], b[2], t);
    const outer = mix(a[4], b[4], t);
    const fittedInner = mix(a[3], b[3], t);
    const fittedOuter = mix(a[5], b[5], t);
    const from = [0, BASE_AXIS - outer, BASE_AXIS - inner, BASE_AXIS + inner, BASE_AXIS + outer, BASE_WIDTH];
    const to = [0, 512 - fittedOuter, 512 - fittedInner, 512 + fittedInner, 512 + fittedOuter, ART_WIDTH];
    for (let i = 1; i < to.length; i += 1) {
      const x = Math.round(to[i - 1] * dx);
      const w = Math.round(to[i] * dx) - x;
      context.drawImage(base, from[i - 1] * sx, sourceY * sy, (from[i] - from[i - 1]) * sx, sourceH * sy,
        x, y, w, band);
    }
  }
  return pose.canvas;
}

function hash(x: number, y: number) {
  const n = Math.imul(x + 61, 374761393) ^ Math.imul(y + 47, 668265263);
  return ((Math.imul(n ^ (n >>> 13), 1274126177) >>> 8) & 0xffff) / 0x10000;
}

function makeSilver(doc: Document, painting: ImageData) {
  const { width, height, data } = painting;
  const silver = surface(doc, width, height);
  const metal = silver.context.createImageData(width, height);
  const bytes = metal.data;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4;
      if (!data[i + 3]) continue;
      const light = 0.24 * data[i] + 0.58 * data[i + 1] + 0.18 * data[i + 2];
      const grain = (hash(x >> 1, y >> 1) - 0.5) * 16;
      const value = 32 + light * 0.86 + grain;
      bytes[i] = value - 7;
      bytes[i + 1] = value + 1;
      bytes[i + 2] = value + 9;
      bytes[i + 3] = data[i + 3];
    }
  }
  silver.context.putImageData(metal, 0, 0);
  return silver.canvas;
}

type Mote = { x: number; y: number; vx: number; vy: number; size: number; curl: number; tone: number; at: number };
const TONES = ["rgb(223 237 244 / 0.79)", "rgb(121 221 255 / 0.76)", "rgb(232 150 250 / 0.76)", "rgb(255 219 153 / 0.74)"];

function arrival(byte: number, clock: Clock) {
  return mix(clock.from, clock.to, (byte - 1) / 254);
}

function gatherMotes(field: ImageData, painting: ImageData, entry: boolean) {
  const clock = entry ? ENTRY : SCROLL;
  const channel = entry ? 1 : 0;
  const { width, height, data } = field;
  const sx = painting.width / width;
  const sy = painting.height / height;
  const particles: Mote[] = [];
  for (let row = 2; row < height - 4; row += 5) {
    for (let col = 2; col < width - 4; col += 5) {
      const x = col + Math.floor(4 * hash(col, row));
      const y = row + Math.floor(4 * hash(row, col));
      const o = (y * width + x) * 4;
      const part = data[o + 2];
      const time = data[o + channel];
      if (part <= DRIVER || !time) continue;
      const px = (x + 0.5) * sx;
      const py = (y + 0.5) * sy;
      const i = (Math.floor(py) * painting.width + Math.floor(px)) * 4;
      if (painting.data[i + 3] < 144) continue;
      // The direction is the local contour's arrival gradient. At a plate
      // boundary compare only samples of the same plate.
      const sample = (dx: number, dy: number) => {
        const offset = o + (dy * width + dx) * 4;
        return data[offset + 2] === part ? data[offset + channel] : time;
      };
      const gx = sample(1, 0) - sample(-1, 0);
      const gy = sample(0, 1) - sample(0, -1);
      const noise = hash(x - 6, y + 5);
      const angle = Math.atan2(gy, gx) + (noise - 0.5) * (gx || gy ? 1.7 : 6.28);
      const size = 0.68 + 2.7 * noise * noise;
      const distance = 12 + 44 * hash(y - 5, x + 3);
      const r = painting.data[i];
      const g = painting.data[i + 1];
      const b = painting.data[i + 2];
      const tone = noise < 0.53 ? 0 : g > r + 15 ? 1 : b > g + 18 ? 2 : 3;
      particles.push({ x: px, y: py, vx: Math.cos(angle) * distance, vy: Math.sin(angle) * distance,
        size, curl: (hash(y + 20, x) - 0.5) * 1.1, tone, at: arrival(time, clock) });
    }
  }
  return particles.sort((a, b) => a.at - b.at);
}

function drawMotes(context: CanvasRenderingContext2D, motes: readonly Mote[], q: number, lead: number, coat: number) {
  let first = 0;
  let last = motes.length;
  while (first < last) {
    const middle = (first + last) >>> 1;
    if (motes[middle].at < q - coat * 0.62) first = middle + 1;
    else last = middle;
  }
  for (let tone = 0; tone < TONES.length; tone += 1) {
    context.fillStyle = TONES[tone];
    context.beginPath();
    for (let i = first; i < motes.length; i += 1) {
      const mote = motes[i];
      if (mote.at > q + lead) break;
      if (mote.tone !== tone) continue;
      const age = (q - mote.at) / lead;
      const left = Math.max(0, -age);
      const pull = left * left;
      const curl = Math.sin(Math.PI * left) * mote.curl;
      const x = mote.x + pull * mote.vx - curl * mote.vy;
      const y = mote.y + pull * mote.vy + curl * mote.vx;
      const size = mote.size * smooth((1 + age) / 0.38) * (1 - smooth((q - mote.at) / (coat * 0.62)));
      // Each mote lengthens into the direction of travel and contracts on
      // the very texel from which the metal grows.
      const tail = size * left * 0.14;
      context.moveTo(x + size, y);
      context.lineTo(x + tail * mote.vx, y + size * 0.66 + tail * mote.vy);
      context.lineTo(x - size, y);
      context.lineTo(x, y - size * 0.66);
      context.closePath();
    }
    context.fill();
  }
}

function readArrival(field: ImageData) {
  const { width, height, data } = field;
  const scroll = new Uint8Array(width * height);
  const entry = new Uint8Array(scroll.length);
  let driver = false;
  for (let y = 0, i = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1, i += 1) {
      const o = i * 4;
      if (data[o + 2] === DRIVER) {
        driver = true;
        continue;
      }
      // The PNG extends each plate's time into its transparent margin.
      // Extremely soft stray pixels beyond that margin still settle by
      // height, so the last direct draw cannot expose an old silhouette.
      const onFace = y < height * 0.21 && Math.abs(x / width - 0.5) < 0.13;
      const outside = Math.round(onFace ? 226 : mix(73, 223, y / height));
      const assigned = data[o + 2] > DRIVER;
      scroll[i] = (assigned && data[o]) || outside;
      entry[i] = (assigned && data[o + 1]) || outside;
    }
  }
  if (!driver) throw new Error("Rexonance prism arrival artwork has no driver");
  return { scroll, entry };
}

function drawScan(context: CanvasRenderingContext2D, wearer: HTMLCanvasElement, width: number, height: number,
  q: number, entry: boolean) {
  const scan = entry ? smooth((q - REXONANCE_ENTRY_SCAN.from) / REXONANCE_ENTRY_SCAN.span) : clamp(q / SCROLL_SCAN_END);
  const line = Math.round(scan * wearer.height);
  const y = height * line / wearer.height;
  if (line > 0) context.drawImage(wearer, 0, 0, wearer.width, line, 0, 0, width, y);
  if (line < wearer.height && !entry) {
    context.globalAlpha = 0.24;
    context.drawImage(wearer, 0, line, wearer.width, wearer.height - line, 0, y, width, height - y);
    context.globalAlpha = 1;
  }
}

function drawScrollScanLine(context: CanvasRenderingContext2D, width: number, height: number, q: number) {
  if (q <= 0 || q >= SCROLL_SCAN_END) return;
  const scale = height / BASE_HEIGHT;
  const span = BASE_WIDTH * scale * 1.16;
  const left = (width - span) / 2;
  const y = height * q / SCROLL_SCAN_END;
  context.fillStyle = "rgb(121 232 255 / 0.18)";
  context.fillRect(left, y - 26 * scale, span, 24 * scale);
  context.fillStyle = "rgb(121 232 255 / 0.85)";
  context.fillRect(left, y - 1.5 * scale, span, 3 * scale);
}

type Growth = { draw(q: number, entry: boolean): void; dispose(): void };
type GrowthOptions = { nativeResolution?: boolean; onError?: (error: unknown) => void };

/**
 * The animation and the settled figure use the same painting and coordinates.
 * The playhead works on a seek. Only a size change remeasures the canvas.
 */
export function createPrismGrowth(canvas: HTMLCanvasElement, art: HTMLImageElement, base: HTMLImageElement,
  field: HTMLImageElement, options?: GrowthOptions): Growth {
  const doc = canvas.ownerDocument;
  const artWidth = art.naturalWidth;
  const artHeight = art.naturalHeight;
  const fw = field.naturalWidth;
  const fh = field.naturalHeight;
  if (!artWidth || !artHeight || !fw || !fh || !base.naturalWidth || !base.naturalHeight)
    throw new Error("Rexonance prism growth requires decoded images");

  const context = canvasContext(canvas);
  const scan = surface(doc, fw, fh, true);
  scan.context.drawImage(field, 0, 0);
  const map = scan.context.getImageData(0, 0, fw, fh);
  const arrivals = readArrival(map);
  scan.canvas.width = artWidth;
  scan.canvas.height = artHeight;
  scan.context.drawImage(art, 0, 0);
  const painting = scan.context.getImageData(0, 0, artWidth, artHeight);
  scan.canvas.width = scan.canvas.height = 0;

  const wearer = registerWearer(doc, base, artWidth, artHeight);
  const silver = makeSilver(doc, painting);
  const coat = surface(doc, 0, 0);
  const original = surface(doc, 0, 0);
  const mask = surface(doc, fw * 3, fh);
  const maskImage = mask.context.createImageData(fw * 3, fh);
  const maskWords = new Uint32Array(maskImage.data.buffer);
  const alphaWord = new Uint32Array(new Uint8Array([0, 0, 0, 1]).buffer)[0];
  const baseMask = new Uint32Array(256);
  const silverMask = new Uint32Array(256);
  const artMask = new Uint32Array(256);
  const scrollMotes = gatherMotes(map, painting, false);
  const entryMotes = gatherMotes(map, painting, true);
  baseMask[0] = artMask[0] = 255 * alphaWord;

  let lastQ = NaN;
  let lastEntry = false;
  let lastMask = NaN;
  let lastMaskEntry = false;
  let driverOnly = false;
  let disposed = false;
  let width = 0;
  let height = 0;
  let paintedArt: CanvasImageSource = art;
  let paintedSilver: CanvasImageSource = silver;
  let artCache: ReturnType<typeof surface> | undefined;
  let silverCache: ReturnType<typeof surface> | undefined;
  let resizeError: unknown;

  // A large canvas minified by CSS can shimmer in the 200px full-body
  // viewport. Resolve it at the screen's pixel pitch and return to the
  // original texture for close-ups, without changing the pose or its clock.
  const lab = options?.nativeResolution ? canvas.closest?.<HTMLElement>(".lab-engine") : null;
  function resolution() {
    if (options?.nativeResolution && lab?.dataset.zoom !== "full") return artWidth;
    const cssWidth = Math.min(canvas.clientWidth, canvas.clientHeight * artWidth / artHeight);
    if (!cssWidth) return width || artWidth;
    const view = doc.defaultView;
    // On a small lab stage a single pixel drops the needle-thin horn tips.
    const ratio = Math.max(lab ? 2 : 1, view?.devicePixelRatio || 1) *
      Math.max(1, view?.visualViewport?.scale ?? 1);
    return Math.max(1, Math.min(artWidth, Math.ceil(cssWidth * ratio)));
  }

  function fitResolution(nextWidth: number) {
    width = nextWidth;
    height = Math.max(1, Math.round(width * artHeight / artWidth));
    canvas.width = coat.canvas.width = original.canvas.width = width;
    canvas.height = coat.canvas.height = original.canvas.height = height;
    driverOnly = false;
    if (width === artWidth) {
      paintedArt = art;
      paintedSilver = silver;
      if (artCache) artCache.canvas.width = artCache.canvas.height = 0;
      if (silverCache) silverCache.canvas.width = silverCache.canvas.height = 0;
      return;
    }
    // Sample the painting once for this device size. Both growth and the
    // final frame use this same sample, with no further bitmap reduction in
    // the compositor at typical device pixel ratios.
    artCache ??= surface(doc, 0, 0);
    silverCache ??= surface(doc, 0, 0);
    artCache.canvas.width = silverCache.canvas.width = width;
    artCache.canvas.height = silverCache.canvas.height = height;
    artCache.context.imageSmoothingQuality = silverCache.context.imageSmoothingQuality = "high";
    artCache.context.drawImage(art, 0, 0, width, height);
    silverCache.context.drawImage(silver, 0, 0, width, height);
    paintedArt = artCache.canvas;
    paintedSilver = silverCache.canvas;
  }
  fitResolution(resolution());

  function fillMask(q: number, clock: Clock, entry: boolean) {
    // A single upload of three alpha planes. The RGB timing PNG and the
    // artwork were read once, during preparation; frames never read pixels.
    if (q === lastMask && entry === lastMaskEntry) return;
    lastMask = q;
    lastMaskEntry = entry;
    for (let i = 1; i < 256; i += 1) {
      const dt = q - arrival(i, clock);
      const cover = Math.round(255 * smooth((dt / clock.coat + 0.25) / 1.25));
      const colour = smooth((dt - clock.coat * 0.68) / (clock.cool - clock.coat * 0.68));
      const painted = Math.round(cover * colour);
      baseMask[i] = Math.round(255 * smooth((dt / clock.coat + 0.06) / 1.23)) * alphaWord;
      silverMask[i] = (cover - painted) * alphaWord;
      artMask[i] = painted * alphaWord;
    }
    const values = entry ? arrivals.entry : arrivals.scroll;
    for (let y = 0, i = 0; y < fh; y += 1) {
      const row = y * fw * 3;
      for (let x = 0; x < fw; x += 1, i += 1) {
        const value = values[i];
        const j = row + x;
        maskWords[j] = baseMask[value];
        maskWords[j + fw] = silverMask[value];
        maskWords[j + fw * 2] = artMask[value];
      }
    }
    mask.context.putImageData(maskImage, 0, 0);
  }

  function applyMask(target: CanvasRenderingContext2D, plane: number, operation: GlobalCompositeOperation) {
    target.globalCompositeOperation = operation;
    target.drawImage(mask.canvas, plane * fw, 0, fw, fh, 0, 0, width, height);
    target.globalCompositeOperation = "source-over";
  }

  function draw(q: number, entry: boolean) {
    if (disposed) return;
    if (resizeError) throw resizeError;
    if (context.isContextLost?.() || coat.context.isContextLost?.() || original.context.isContextLost?.()
      || mask.context.isContextLost?.())
      throw new Error("Rexonance prism canvas context was lost");
    const clock = entry ? ENTRY : SCROLL;
    const scanEnd = entry ? ENTRY_SCAN_END : SCROLL_SCAN_END;
    let time = Math.max(0, Math.min(Number.isFinite(q) ? q : 0, clock.to + clock.cool));
    if (time >= scanEnd && time < prismStreamStart(entry)) time = scanEnd;
    if (entry && time <= REXONANCE_ENTRY_SCAN.from) time = 0;
    if (lastQ === time && lastEntry === entry) return;
    context.clearRect(0, 0, width, height);
    if (time >= clock.to + clock.cool) {
      context.drawImage(paintedArt, 0, 0);
    } else {
      const growing = time >= clock.from - clock.coat * 0.25;
      fillMask(growing ? time : 0, clock, entry);
      drawScan(context, wearer, width, height, time, entry);
      applyMask(context, 0, "destination-out");
      if (!entry) drawScrollScanLine(context, width, height, time);

      if (growing || !driverOnly) {
        original.context.globalCompositeOperation = "copy";
        original.context.drawImage(paintedArt, 0, 0);
        applyMask(original.context, 2, "destination-in");
        driverOnly = !growing;
      }
      if (growing) {
        coat.context.globalCompositeOperation = "copy";
        coat.context.drawImage(paintedSilver, 0, 0);
        applyMask(coat.context, 1, "destination-in");
        // Add the two weighted samples of the same painted pixel. Its
        // alpha remains the coat coverage, including along soft edges.
        coat.context.globalCompositeOperation = "lighter";
        coat.context.drawImage(original.canvas, 0, 0);
        coat.context.globalCompositeOperation = "source-over";
      }
      context.drawImage(growing ? coat.canvas : original.canvas, 0, 0);
      if (time >= clock.from - clock.flight && time <= clock.to + clock.coat * 0.62) {
        context.save();
        context.scale(width / artWidth, height / artHeight);
        drawMotes(context, entry ? entryMotes : scrollMotes, time, clock.flight, clock.coat);
        context.restore();
      }
      if (time > 0) {
        context.save();
        context.scale(width / ART_WIDTH, height / ART_HEIGHT);
        drawPrismStreams(context, time, entry, width >= 560);
        context.restore();
      }
    }
    lastQ = time;
    lastEntry = entry;
  }

  const view = doc.defaultView;
  const refresh = () => {
    if (disposed) return;
    const nextWidth = resolution();
    if (width === nextWidth) return;
    try {
      const q = lastQ;
      fitResolution(nextWidth);
      lastQ = NaN;
      if (Number.isFinite(q)) draw(q, lastEntry);
    } catch (error) {
      resizeError = error;
      options?.onError?.(error);
    }
  };
  const observer = view?.ResizeObserver ? new view.ResizeObserver(refresh) : null;
  observer?.observe(canvas);
  lab?.addEventListener("rexonance:assembly-optics", refresh);
  view?.addEventListener("resize", refresh);
  view?.visualViewport?.addEventListener("resize", refresh);

  return {
    draw,
    dispose() {
      if (disposed) return;
      disposed = true;
      observer?.disconnect();
      lab?.removeEventListener("rexonance:assembly-optics", refresh);
      view?.removeEventListener("resize", refresh);
      view?.visualViewport?.removeEventListener("resize", refresh);
      for (const buffer of [canvas, wearer, silver, coat.canvas, original.canvas, mask.canvas,
        artCache?.canvas, silverCache?.canvas]) {
        if (buffer) buffer.width = buffer.height = 0;
      }
    },
  };
}
