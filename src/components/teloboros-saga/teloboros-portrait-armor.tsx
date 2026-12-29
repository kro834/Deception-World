import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { TeloborosForm } from "@/lib/teloboros-artwork";
import { cellNoise, drawDispersalCells, type DispersalCell } from "@/lib/teloboros-cell-dispersal";
import { TeloborosFormPlayhead } from "@/lib/teloboros-form-playhead";
import { PORTRAIT, type PortraitSources } from "./use-teloboros-portrait-armor";

const MASK_WIDTH = 114;
const MASK_HEIGHT = 152;
const PAINT_ASSET_WAIT_MS = 1800;
const VISOR_HANDOFF = 0.57;
const VISOR_EDGE_WIDTH = 0.06;
const clamp = (value: number) => Math.max(0, Math.min(1, value));

function handoff(x: number, y: number, stagger = 0) {
  const side = Math.abs(x - 0.52);
  // Hold the visor together and ease from its beat into the surrounding armor.
  const distance = Math.hypot(Math.max(0, side - 0.116), Math.max(0, y - 0.235));
  const edge = clamp(distance / VISOR_EDGE_WIDTH);
  const shoulder = clamp((0.29 - Math.abs(y - 0.27)) / 0.19);
  const belt = clamp(1 - Math.abs(y - 0.54) / 0.28);
  const armor = 0.35 + side * 0.27 + (1 - shoulder) * 0.095 + belt * 0.045 + y * 0.11 + stagger;
  return VISOR_HANDOFF + (armor - VISOR_HANDOFF) * edge * edge * (3 - 2 * edge);
}

const HANDOFF_RADIUS = 0.022;

type Point = readonly [number, number];

// Outlines traced from both fixed portraits. They include the crown and
// loose bands, which have the greatest difference in silhouette.
const contours: ReadonlyArray<{ tone: number; points: readonly Point[] }> = [
  { tone: 1, points: [[0.405, 0.008], [0.418, 0.075], [0.446, 0.114], [0.52, 0.183], [0.59, 0.13], [0.609, 0.067], [0.597, 0.01]] },
  { tone: 1, points: [[0.08, 0.19], [0.16, 0.166], [0.27, 0.183], [0.36, 0.25], [0.244, 0.247], [0.133, 0.285], [0.035, 0.351]] },
  { tone: 0, points: [[0.02, 0.236], [0.162, 0.221], [0.265, 0.208], [0.371, 0.269], [0.27, 0.292], [0.176, 0.314], [0.062, 0.37]] },
  { tone: 1, points: [[0.638, 0.315], [0.711, 0.292], [0.784, 0.252], [0.819, 0.214], [0.806, 0.279], [0.894, 0.285], [0.828, 0.35]] },
  { tone: 0, points: [[0.65, 0.153], [0.69, 0.091], [0.776, 0.041], [0.868, 0.061], [0.929, 0.116], [0.923, 0.174], [0.84, 0.217]] },
  { tone: 2, points: [[0.075, 0.346], [0.034, 0.422], [0.017, 0.486], [0.106, 0.55], [0.036, 0.688], [0.054, 0.776], [0.148, 0.839], [0.064, 0.958]] },
  { tone: 0, points: [[0.321, 0.34], [0.245, 0.394], [0.187, 0.461], [0.161, 0.553], [0.137, 0.644], [0.209, 0.725]] },
  { tone: 1, points: [[0.731, 0.352], [0.789, 0.409], [0.829, 0.491], [0.865, 0.574], [0.943, 0.628], [0.924, 0.704]] },
  { tone: 2, points: [[0.877, 0.407], [0.977, 0.49], [0.951, 0.571], [0.881, 0.625], [0.948, 0.764], [0.972, 0.851], [0.946, 0.959]] },
  { tone: 0, points: [[0.341, 0.553], [0.344, 0.517], [0.545, 0.501], [0.579, 0.482], [0.613, 0.503], [0.697, 0.513], [0.685, 0.563], [0.589, 0.585], [0.417, 0.566], [0.341, 0.553]] },
  { tone: 0, points: [[0.368, 0.643], [0.268, 0.752], [0.213, 0.875], [0.161, 0.994]] },
  { tone: 1, points: [[0.622, 0.637], [0.699, 0.758], [0.762, 0.884], [0.801, 0.992]] },
];

function buildPortraitField() {
  const handoffMask = Float32Array.from({ length: MASK_WIDTH * MASK_HEIGHT }, (_, index) => {
    const col = index % MASK_WIDTH;
    const row = Math.floor(index / MASK_WIDTH);
    const x = (col + 0.5) / MASK_WIDTH;
    const y = (row + 0.5) / MASK_HEIGHT;
    const tile = Math.floor(col / 2 + (row % 4 < 2 ? 0.5 : 0)) + Math.floor(row / 2) * MASK_WIDTH;
    const stagger = (cellNoise((tile + 1) * 1193) - 0.5) * 0.045;
    return handoff(x, y, stagger);
  });

  const firstHandoff = Math.min(...handoffMask) - HANDOFF_RADIUS;
  const lastHandoff = Math.max(...handoffMask) + HANDOFF_RADIUS;

  const cells: DispersalCell[] = [];
  for (const { tone, points } of contours) {
    for (let index = 1; index < points.length; index++) {
      const [x0, y0] = points[index - 1];
      const [x1, y1] = points[index];
      const count = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 72));
      for (let step = 0; step < count; step++) {
        const seed = cells.length + 1;
        const fraction = (step + 0.5) / count;
        const jitter = (cellNoise(seed * 1597) - 0.5) * 0.038;
        const x = clamp(x0 + (x1 - x0) * fraction + jitter);
        const y = clamp(y0 + (y1 - y0) * fraction + jitter * 0.62);
        cells.push({ x, y, beat: handoff(x, y), seed, strength: 0.64 + Math.abs(jitter) * 12, tone });
      }
    }
  }
  return { cells, handoffMask, firstHandoff, lastHandoff };
}

let portraitField: ReturnType<typeof buildPortraitField> | undefined;

type DecodedPortraits = Record<TeloborosForm, HTMLImageElement>;

function createPortraitPainter(canvas: HTMLCanvasElement, art: DecodedPortraits) {
  const output = canvas.getContext("2d");
  const incoming = canvas.ownerDocument.createElement("canvas");
  const blend = incoming.getContext("2d");
  const mask = canvas.ownerDocument.createElement("canvas");
  mask.width = MASK_WIDTH;
  mask.height = MASK_HEIGHT;
  const maskContext = mask.getContext("2d");
  if (!output || !blend || !maskContext) {
    incoming.width = incoming.height = 0;
    mask.width = mask.height = 0;
    return null;
  }

  const { cells, handoffMask, firstHandoff, lastHandoff } = (portraitField ??= buildPortraitField());
  const pixels = maskContext.createImageData(MASK_WIDTH, MASK_HEIGHT);
  let width = 0;
  let height = 0;
  let artWidth = 0;
  let artHeight = 0;
  let artLeft = 0;
  let needsResize = true;

  return {
    resize() {
      needsResize = true;
    },
    paint(progress: number) {
      if (output.isContextLost?.() || blend.isContextLost?.() || maskContext.isContextLost?.()) return false;
      if (needsResize) {
        const displayWidth = canvas.clientWidth;
        const displayHeight = canvas.clientHeight;
        if (displayWidth === 0 || displayHeight === 0) return false;
        const scale = Math.min(window.devicePixelRatio, 1.5, 1180 / Math.max(displayWidth, displayHeight));
        width = Math.max(1, Math.round(displayWidth * scale));
        height = Math.max(1, Math.round(displayHeight * scale));
        canvas.width = incoming.width = width;
        canvas.height = incoming.height = height;
        const cover = Math.max(width / PORTRAIT.width, height / PORTRAIT.height);
        artWidth = PORTRAIT.width * cover;
        artHeight = PORTRAIT.height * cover;
        artLeft = (width - artWidth) * 0.5;
        needsResize = false;
      }

      output.clearRect(0, 0, width, height);
      output.drawImage(progress >= lastHandoff ? art.ultra : art.max, artLeft, 0, artWidth, artHeight);
      if (progress === 0 || progress === 1) return true;

      if (progress > firstHandoff && progress < lastHandoff) {
        for (let index = 0; index < handoffMask.length; index++) {
          const phase = clamp((progress - handoffMask[index]) / (2 * HANDOFF_RADIUS) + 0.5);
          pixels.data[index * 4 + 3] = 255 * phase * phase * (3 - 2 * phase);
        }
        maskContext.putImageData(pixels, 0, 0);
        blend.clearRect(0, 0, width, height);
        blend.drawImage(art.ultra, artLeft, 0, artWidth, artHeight);
        blend.globalCompositeOperation = "destination-in";
        blend.drawImage(mask, artLeft, 0, artWidth, artHeight);
        blend.globalCompositeOperation = "source-over";
        output.drawImage(incoming, 0, 0);
      }
      output.save();
      output.translate(artLeft, 0);
      drawDispersalCells(output, cells, artWidth, artHeight, progress);
      output.restore();
      return true;
    },
    dispose() {
      incoming.width = incoming.height = 0;
      mask.width = mask.height = 0;
      canvas.width = canvas.height = 0;
    },
  };
}

export function PortraitArmor({ form, from, sources, onSettle }: {
  form: TeloborosForm;
  from: TeloborosForm;
  sources: PortraitSources;
  onSettle: (form: TeloborosForm, paintedToEnd?: boolean) => void;
}) {
  const overlay = useRef<HTMLSpanElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const playhead = useRef<TeloborosFormPlayhead | null>(null);
  const lastPaint = useRef<number | undefined>(undefined);
  const [decoded, setDecoded] = useState<{ sources: PortraitSources; art: DecodedPortraits | null } | null>(null);
  const painter = useRef<ReturnType<typeof createPortraitPainter>>(null);

  if (playhead.current === null) {
    playhead.current = new TeloborosFormPlayhead();
    playhead.current.snap(from === "ultra" ? 1 : 0);
  }

  useEffect(() => {
    let stale = false;
    const max = new Image();
    const ultra = new Image();
    const complete = (art: DecodedPortraits | null) => {
      if (stale) return;
      stale = true;
      window.clearTimeout(timeout);
      setDecoded({ sources, art });
    };
    const timeout = window.setTimeout(() => complete(null), PAINT_ASSET_WAIT_MS);
    max.src = sources.max;
    ultra.src = sources.ultra;
    void Promise.all([max.decode(), ultra.decode()]).then(
      () => complete({ max, ultra }),
      () => complete(null),
    );
    return () => { stale = true; window.clearTimeout(timeout); };
  }, [sources]);

  useLayoutEffect(() => {
    const node = overlay.current;
    const surface = canvas.current;
    if (!node || !surface || decoded?.sources !== sources || !decoded.art) return;
    const layer = createPortraitPainter(surface, decoded.art);
    if (!layer) return;
    painter.current = layer;
    const observer = new ResizeObserver(() => layer.resize());
    observer.observe(surface);
    return () => {
      observer.disconnect();
      painter.current = null;
      lastPaint.current = undefined;
      delete node.dataset.ready;
      layer.dispose();
    };
  }, [decoded, sources]);

  useLayoutEffect(() => {
    const node = overlay.current;
    const surface = canvas.current;
    const motion = playhead.current;
    if (!node || !surface || !motion || decoded?.sources !== sources) return;
    const layer = painter.current;
    if (!layer) {
      onSettle(form);
      return;
    }

    const end = form === "ultra" ? 1 : 0;
    let frame = 0;
    const settle = () => {
      cancelAnimationFrame(frame);
      delete node.dataset.ready;
      onSettle(form);
    };
    const paint = (now: number) => {
      const previous = lastPaint.current;
      const progress = motion.follow(end, previous === undefined ? 0 : now - previous);
      lastPaint.current = now;
      if (!layer.paint(progress)) return settle();
      if (!node.hasAttribute("data-ready")) node.dataset.ready = "";
      if (motion.settled) onSettle(form, true);
      else frame = requestAnimationFrame(paint);
    };
    surface.addEventListener("contextlost", settle, { once: true });
    frame = requestAnimationFrame(paint);
    return () => {
      cancelAnimationFrame(frame);
      surface.removeEventListener("contextlost", settle);
    };
  }, [form, onSettle, decoded, sources]);

  return (
    <span className="tb-portrait-armor" ref={overlay} data-target={form} aria-hidden="true">
      <canvas className="tb-portrait-armor__canvas" ref={canvas} />
    </span>
  );
}
