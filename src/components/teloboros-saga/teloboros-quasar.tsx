import { type CSSProperties, useEffect, useRef } from "react";

// The S-Quasar signature (2026-12-03): the figure is the quasar's core. A
// tilted accretion disk circles it, the far arcs behind the figure and the
// near arcs before it, and the bits ride its orbits. Everything here is
// decoration: aria-hidden, no words, static vector rings; only the small bit
// sprites move (transform), and only while their host is on screen.

/** cos(tilt): the disk is seen 74° from its axis. */
const FLAT = 0.2756;
/** The disk leans this far (degrees), the slant of the finisher's ring line. */
export const QUASAR_SLANT = -14;
/** Ring radii, in hundredths of the figure's width. */
const RINGS = [44, 58, 68, 92, 126, 172, 232] as const;
/** [ring radius, seconds per orbit, phase (0-1), sprite size in the same unit]. */
const BITS = [
  [44, 19, 0.62, 4.6],
  [58, 30, 0.07, 7.4],
  [58, 30, 0.55, 5.2],
  [68, 44, 0.31, 6.4],
  [68, 44, 0.9, 4.4],
] as const;

type Layer = "back" | "front";
type Stop = readonly [offset: number, colour: readonly [number, number, number], alpha: number];

// One description of the disk's light, drawn twice: as SVG in the served page
// (and wherever a canvas is not to be had), and once to a bitmap after mount.
// The approaching side runs water-blue and bright, the receding side crimson;
// the far rings are faint where they cross the title's side.
const STREAM: readonly Stop[] = [
  [0, [111, 207, 242], 0],
  [0.27, [111, 207, 242], 0.16],
  [0.4, [111, 207, 242], 1],
  [0.5, [234, 250, 255], 1],
  [0.63, [165, 139, 255], 1],
  [0.82, [224, 58, 102], 1],
  [1, [224, 58, 102], 0],
];
const INNER: readonly Stop[] = [
  [0, [156, 233, 255], 1],
  [0.42, [255, 255, 255], 1],
  [0.7, [185, 166, 255], 1],
  [1, [239, 90, 128], 1],
];
const GLOW: readonly Stop[] = [
  [0.2, [143, 216, 255], 0.34],
  [0.62, [122, 107, 224], 0.12],
  [1, [122, 107, 224], 0],
];
const STREAM_REACH = 240;
const INNER_REACH = 80;
const GLOW_REACH = 150;
/** [gradient, width in the drawing's units, opacity] of ring `index` on a layer. */
function ringStroke(index: number, near: boolean) {
  return {
    inner: index < 2,
    width: index === 1 ? 1.5 : index < 4 ? (near ? 0.3 : 0.24) : 0.2,
    opacity: index === 1 ? 0.34 : 1 - index * 0.1,
  };
}
/** ウルトラ burns at full strength, マックス a little under (the rings only). */
const RING_GAIN = { max: 0.78, ultra: 1 } as const;
const rgb = (colour: readonly number[]) => `rgb(${colour.join(" ")})`;

function Stops({ stops }: { stops: readonly Stop[] }) {
  return stops.map(([offset, colour, alpha]) => (
    <stop key={offset} offset={offset} stopColor={rgb(colour)} stopOpacity={alpha === 1 ? undefined : alpha} />
  ));
}

function Rings({ layer }: { layer: Layer }) {
  const id = (name: string) => `tbq-${name}-${layer}`;
  const near = layer === "front";
  return (
    <svg className="tb-quasar__rings" viewBox="-260 -260 520 520" focusable="false">
      <defs>
        <linearGradient id={id("stream")} gradientUnits="userSpaceOnUse" x1={-STREAM_REACH} y1="0" x2={STREAM_REACH} y2="0">
          <Stops stops={STREAM} />
        </linearGradient>
        <linearGradient id={id("inner")} gradientUnits="userSpaceOnUse" x1={-INNER_REACH} y1="0" x2={INNER_REACH} y2="0">
          <Stops stops={INNER} />
        </linearGradient>
        <radialGradient id={id("glow")}>
          <Stops stops={GLOW} />
        </radialGradient>
        <clipPath id={id("half")}>
          <rect x="-260" y={near ? 0 : -260} width="520" height="260" />
        </clipPath>
      </defs>
      {!near && <ellipse rx={GLOW_REACH} ry={GLOW_REACH * FLAT} fill={`url(#${id("glow")})`} transform={`rotate(${QUASAR_SLANT})`} />}
      <g transform={`rotate(${QUASAR_SLANT})`} clipPath={`url(#${id("half")})`} fill="none">
        {RINGS.map((r, index) => {
          const stroke = ringStroke(index, near);
          return (
            <ellipse
              key={r}
              className="tb-quasar__ring"
              rx={r}
              ry={r * FLAT}
              stroke={`url(#${id(stroke.inner ? "inner" : "stream")})`}
              // In the drawing's own units (no vector-effect: WebKit then paints
              // a user-space gradient in screen space and the rings turn one colour).
              strokeWidth={stroke.width}
              opacity={stroke.opacity}
            />
          );
        })}
      </g>
    </svg>
  );
}

/** The same drawing on a canvas, in the cover's own pixels. `core` is the
 * disk's centre and `unit` one hundredth of the figure's width, both in the
 * canvas' pixels. */
export function paintQuasarDisk(
  context: CanvasRenderingContext2D,
  layer: Layer,
  core: readonly [number, number],
  unit: number,
  gain: number,
) {
  const near = layer === "front";
  const colour = ([, value, alpha]: Stop) => `rgb(${value.join(" ")} / ${alpha})`;
  const line = (stops: readonly Stop[], reach: number) => {
    const gradient = context.createLinearGradient(-reach, 0, reach, 0);
    for (const stop of stops) gradient.addColorStop(stop[0], colour(stop));
    return gradient;
  };
  context.save();
  context.translate(core[0], core[1]);
  context.scale(unit, unit);
  context.rotate((QUASAR_SLANT * Math.PI) / 180);
  if (!near) {
    context.save();
    context.scale(1, FLAT);
    const glow = context.createRadialGradient(0, 0, 0, 0, 0, GLOW_REACH);
    for (const stop of GLOW) glow.addColorStop(stop[0], colour(stop));
    context.fillStyle = glow;
    context.beginPath();
    context.arc(0, 0, GLOW_REACH, 0, Math.PI * 2);
    context.fill();
    context.restore();
  }
  const stream = line(STREAM, STREAM_REACH);
  const inner = line(INNER, INNER_REACH);
  RINGS.forEach((r, index) => {
    const stroke = ringStroke(index, near);
    context.globalAlpha = stroke.opacity * gain;
    context.lineWidth = stroke.width;
    context.strokeStyle = stroke.inner ? inner : stream;
    context.beginPath();
    // The near half is the lower one (the canvas' y runs down).
    context.ellipse(0, 0, r, r * FLAT, 0, near ? 0 : Math.PI, near ? Math.PI : Math.PI * 2);
    context.stroke();
  });
  context.restore();
}

/** Where the picture's core sits in a box of `width` × `height` under cover
 * fit and top origin, and the drawing's unit there (the stylesheet's own sums:
 * left 50cqw + max(2cqw, 1.5cqh), top max(41.33cqw, 31cqh), unit max(1cqw, .75cqh)). */
export function quasarCore(width: number, height: number) {
  const drawn = Math.max(width, height * 0.75);
  return { x: width / 2 + drawn * 0.02, y: Math.max(width * 1.3333, height) * 0.31, unit: drawn / 100 };
}

const BITMAP_PIXELS = 12_000_000;

/** Draws the layer's rings once into a canvas the size of the cover (again
 * only when the cover's box or the form changes). Two large SVGs were costing
 * WebKit a long frame each time they came back into its tile cache; a bitmap
 * comes back as it left. Until it is drawn, and where it cannot be, the SVG. */
function useDiskBitmap(layer: Layer, form: keyof typeof RING_GAIN) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const node = canvas.current;
    const cell = node?.parentElement;
    const cover = cell?.closest<HTMLElement>(".tb-hero");
    const context = node?.getContext("2d");
    if (!node || !cell || !cover || !context || typeof ResizeObserver === "undefined") return;
    let frame = 0;
    const draw = () => {
      frame = 0;
      const box = cell.getBoundingClientRect();
      const frameBox = cover.getBoundingClientRect();
      if (!box.width || !box.height || !frameBox.width || !frameBox.height) return;
      const scale = Math.min(window.devicePixelRatio || 1, 3, Math.sqrt(BITMAP_PIXELS / (frameBox.width * frameBox.height)));
      const width = Math.round(frameBox.width * scale);
      const height = Math.round(frameBox.height * scale);
      if (node.width !== width || node.height !== height) {
        node.width = width;
        node.height = height;
      } else {
        context.clearRect(0, 0, width, height);
      }
      node.style.left = `${frameBox.left - box.left}px`;
      node.style.top = `${frameBox.top - box.top}px`;
      node.style.width = `${frameBox.width}px`;
      node.style.height = `${frameBox.height}px`;
      const core = quasarCore(box.width, box.height);
      paintQuasarDisk(
        context,
        layer,
        [(box.left - frameBox.left + core.x) * scale, (box.top - frameBox.top + core.y) * scale],
        core.unit * scale,
        RING_GAIN[form],
      );
      cell.setAttribute("data-bitmap", "");
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(draw);
    };
    const watch = new ResizeObserver(schedule);
    watch.observe(cover);
    watch.observe(cell);
    schedule();
    return () => {
      watch.disconnect();
      if (frame) cancelAnimationFrame(frame);
      cell.removeAttribute("data-bitmap");
      node.width = node.height = 0;
    };
  }, [layer, form]);
  return canvas;
}

export function QuasarDisk({ layer, form }: { layer: Layer; form: keyof typeof RING_GAIN }) {
  const bitmap = useDiskBitmap(layer, form);
  return (
    <div className="tb-quasar" data-layer={layer} aria-hidden="true">
      <canvas className="tb-quasar__bitmap" ref={bitmap} />
      <div className="tb-quasar__core">
        {layer === "back" && <i className="tb-quasar__jet" />}
        <Rings layer={layer} />
        {BITS.map(([radius, seconds, phase, size], index) => (
          <span
            className="tb-quasar__orbit"
            key={index}
            data-near={Math.sin(2 * Math.PI * phase) > 0 ? "" : undefined}
            style={{
              "--r": radius,
              "--t": `${seconds}s`,
              "--p": phase,
              "--s": size,
              // Where the bit rests when nothing moves (the still tiers).
              "--cx": Number((-Math.cos(2 * Math.PI * phase)).toFixed(4)),
              "--cy": Number(Math.sin(2 * Math.PI * phase).toFixed(4)),
            } as CSSProperties}
          >
            <span className="tb-quasar__x">
              <span className="tb-quasar__y">
                <i className="tb-quasar__bit" />
              </span>
            </span>
          </span>
        ))}
      </div>
    </div>
  );
}

/** A section boundary as the limb of a ring: the surface above dips into the
 * one below ("down"), or the one below rises into the one above ("up"). */
export function QuasarLimb({ dip, tone }: { dip: "down" | "up"; tone: "night" | "pearl" | "line" }) {
  return <i className="tb-limb" data-dip={dip} data-tone={tone} aria-hidden="true" />;
}
