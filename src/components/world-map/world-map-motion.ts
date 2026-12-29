import type { layoutWorldMap } from "./world-map-layout";
import type { MapView } from "./world-map-history";

type Layout = ReturnType<typeof layoutWorldMap>;
export type MapScene = { centre: string; view: MapView; layout: Layout };

// Past the mark and back, in every engine that has the Web Animations API.
const SPRING = "cubic-bezier(0.25, 1.25, 0.4, 1)";

export const stillMap = () =>
  document.documentElement.dataset.worldEffects === "economy" ||
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** One change of centre, played once. The chosen record flies to the hub, the
 * records both centres share glide to their new places, and the rest spring out
 * of the hub. Each spoke grows about the hub on its record's own clock, so its
 * end stays on the disc. The SVG already stands at the final layout: only the
 * individual translate, scale and opacity are animated, over its attributes. */
export function flyToCentre(svg: SVGSVGElement, from: MapScene, to: MapScene) {
  if (stillMap() || document.hidden || from.layout.compact !== to.layout.compact) return;
  const bounds = svg.getBoundingClientRect();
  if (bounds.bottom < 0 || bounds.top > window.innerHeight) return;
  // Where a record stood on the canvas, in the new hub's units.
  const { view } = from;
  const dx = from.layout.origin.x + view.x - to.layout.origin.x;
  const dy = from.layout.origin.y + view.y - to.layout.origin.y;
  const before = new Map(
    from.layout.points
      .filter((p) => p.opacity > 0)
      .map((p) => [p.id, { x: dx + p.x * view.zoom, y: dy + p.y * view.zoom, r: p.r * view.zoom }]),
  );
  const nodes = svg.querySelectorAll<SVGGElement>(".wm-node");
  const edges = svg.querySelectorAll<SVGPathElement>(".wm-edge");
  const played = to.layout.points.filter((p) => p.opacity > 0);
  const step = Math.min(16, 260 / played.length);
  played.forEach((point, i) => {
    const node = nodes[i];
    if (!node) return;
    const old = before.get(point.id);
    const timing = {
      duration: i ? 620 : 560,
      delay: old ? 0 : 40 + i * step,
      easing: SPRING,
      fill: "backwards" as const,
    };
    const start = old ?? { x: 0, y: 0 };
    node.animate(
      [
        {
          translate: `${start.x - point.x}px ${start.y - point.y}px`,
          opacity: old ? 1 : 0,
        },
        { opacity: 1, offset: 0.3 },
        { translate: "0px 0px", opacity: 1 },
      ],
      timing,
    );
    if (old && Math.abs(old.r - point.r) > 1)
      for (const part of node.querySelectorAll(".wm-node-disc, .wm-node-art, .wm-node-glyph"))
        part.animate([{ scale: old.r / point.r }, { scale: 1 }], timing);
    // Names wait until their records have almost arrived.
    for (const name of node.querySelectorAll("text"))
      name.animate([{ opacity: 0 }, { opacity: 0, offset: 0.5 }, { opacity: 1 }], {
        ...timing,
        easing: "linear",
      });
    if (i)
      edges[i - 1]?.animate(
        old
          ? [{ opacity: 0 }, { opacity: 0, offset: 0.6 }, { opacity: 1 }]
          : [{ scale: 0, opacity: 1 }, { scale: 1, opacity: 1 }],
        old ? { ...timing, easing: "linear" } : timing,
      );
  });
  for (const part of svg.querySelectorAll(".wm-late"))
    part.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: 360,
      delay: 320,
      easing: "ease-out",
      fill: "backwards",
    });
}

/** Geometry is read where the records will stand, never in mid-flight. */
export function landMap(svg: SVGSVGElement | null) {
  for (const animation of svg?.getAnimations?.({ subtree: true }) ?? []) animation.finish();
}

const DIAL_DRAG = 54;

/** Measure from contact, even if the browser coalesces a drag into one event. */
export function dialDragOffset(startX: number, x: number) {
  const distance = startX - x;
  if (Math.abs(distance) < 8) return;
  return (distance - Math.sign(distance) * 8) / DIAL_DRAG;
}

// Use the whole uninterrupted direction, including any initial hold. That
// gives the same release speed whether the browser reports one move or many.
export function sampleDialDrag(
  held: { runX: number; runTime: number; last: number; time: number; speed: number },
  x: number,
  time: number,
) {
  // A vertical move or stationary release cannot restart the flick clock.
  if (x === held.last) return;
  if ((held.last - x) * held.speed < 0) {
    held.runX = held.last;
    held.runTime = held.time;
  }
  const duration = Math.max(1, time - held.runTime);
  // Retain the 60 Hz response for an ordinary constant-speed drag.
  const response = 1 - 0.6 ** ((duration * 60) / 1000);
  held.speed = ((held.runX - x) / DIAL_DRAG / duration) * response;
  held.last = x;
  held.time = time;
}

/** Turn the dial from one place to another, then report. Returns its cancel. */
export function turnDial(
  from: number,
  to: number,
  paint: (turn: number) => void,
  done: () => void,
) {
  const distance = Math.abs(to - from);
  const duration = Math.min(520, 220 + distance * 45);
  let frame = 0;
  let start = 0;
  const step = (now: number) => {
    start ||= now;
    const t = Math.min(1, (now - start) / duration);
    if (t === 1) {
      paint(to);
      done();
      return;
    }
    // Ease out with a small overshoot, like the ring system's springs.
    const u = 1 - t;
    paint(from + (to - from) * (1 - u * u * u * (1 - 2.3 * t)));
    frame = requestAnimationFrame(step);
  };
  frame = requestAnimationFrame(step);
  return () => cancelAnimationFrame(frame);
}
