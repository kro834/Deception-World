import { useEffect, useRef, useState, type CSSProperties } from "react";
import {
  TELOBOROS_STAGE_BLUE,
  TELOBOROS_STAGE_CRIMSON,
  TELOBOROS_STAGE_REACH,
  TELOBOROS_STAGE_RINGS,
  teloborosEntryPlane,
} from "@/lib/teloboros-entry";

/* REXONANCE SAGA S-QUASAR — the loading screen on the still tiers (reduced
   motion, economy, forced colours; owner, 2026-12-04). The route gate
   (load-gate.tsx) shows this instead of the generic dive's mark and
   captions. Wordless, decorative. */

// S-Quasar's cover on the still tiers: the rings of the accretion plane
// (water-blue on the approaching limb, crimson on the receding one) and the
// jet's axis, drawn once and left still. Inline: the entry's own sheet is
// never fetched on a still tier.
const TELOBOROS_STILL_STAGE: CSSProperties = {
  position: "absolute",
  inset: 0,
  // (Above the tier's one opacity shutter, where the rider's mark stands.)
  zIndex: 27,
  overflow: "hidden",
  pointerEvents: "none",
};
const TELOBOROS_STILL_PLANE: CSSProperties = {
  position: "absolute",
  left: "50%",
  // (On the shutter's own prism line: it reads as the disc's equator.)
  top: "calc(50% + clamp(40px, 10vh, 96px))",
  width: "min(124vw, 118vh)",
  aspectRatio: "1",
  translate: "-50% -50%",
  overflow: "visible",
};
// [radius, opacity, stroke] in the plane's own units (200 across). Plain
// scaling strokes: WebKit lays a gradient out in device pixels under
// non-scaling-stroke, and the rings come out one colour.
const TELOBOROS_STILL_RINGS = [
  [34, 0.5, 0.3],
  [50, 0.36, 0.3],
  [66, 0.32, 0.3],
  [84, 0.9, 0.55],
  [96, 0.4, 0.3],
] as const;

/** Under reduced motion the site's sheets stop every CSS animation, so the
 * gate's own opacity shutter cut: dark in one frame, the page in one frame
 * a moment later. A crossfade is not motion: here the cover comes up and
 * gives way as economy's does, by opacity alone (one small animation on the
 * gate, S-Quasar's still cover only). */
function useStillCrossfade(phase: string) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const gate = ref.current?.closest<HTMLElement>(".load-gate");
    if (!gate || !window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const revealing = phase === "revealing";
    const length = Number.parseFloat(gate.style.getPropertyValue(revealing ? "--dwc-reveal" : "--dwc-cover"));
    let fade: Animation | null = null;
    try {
      fade = gate.animate([{ opacity: revealing ? 1 : 0 }, { opacity: revealing ? 0 : 1 }], {
        duration: length > 0 ? length : revealing ? 160 : 100,
        easing: "ease-out",
        fill: "both",
      });
    } catch {
      fade = null;
    }
    return () => fade?.cancel();
  }, [phase]);
  return ref;
}

export function TeloborosStillStage({ phase }: { phase: string }) {
  const ref = useStillCrossfade(phase);
  return (
    <span ref={ref} aria-hidden="true" style={TELOBOROS_STILL_STAGE}>
      <svg viewBox="-100 -100 200 200" style={TELOBOROS_STILL_PLANE} fill="none" focusable="false">
        <defs>
          <linearGradient id="tbe-still-doppler" gradientUnits="userSpaceOnUse" x1="-100" y1="0" x2="100" y2="0">
            <stop offset="0.04" stopColor="#39c8ff" />
            <stop offset="0.5" stopColor="#ffffff" />
            <stop offset="0.96" stopColor="#ff2f6e" />
          </linearGradient>
          <linearGradient id="tbe-still-jet" gradientUnits="userSpaceOnUse" x1="0" y1="-180" x2="0" y2="120">
            <stop offset="0" stopColor="#5ab4ff" stopOpacity="0" />
            <stop offset="0.45" stopColor="#dff4ff" stopOpacity="0.8" />
            <stop offset="0.6" stopColor="#ffe3ee" stopOpacity="0.8" />
            <stop offset="1" stopColor="#ff5082" stopOpacity="0" />
          </linearGradient>
        </defs>
        <rect x="-0.2" y="-180" width="0.4" height="300" fill="url(#tbe-still-jet)" />
        {TELOBOROS_STILL_RINGS.map(([radius, opacity, width]) => (
          <ellipse
            key={radius}
            rx={radius}
            ry={radius * 0.36}
            stroke="url(#tbe-still-doppler)"
            strokeWidth={width}
            opacity={opacity}
          />
        ))}
      </svg>
    </span>
  );
}

/* The full tier's stand-in (2026-12-04): on a first visit the entry's chunk
   and sheet can still be on their way when the cover comes up, and the
   cover then stood flat and empty for a few frames. Until they are in, the
   cover shows the loading screen's own ground and still rings, where the
   stage will draw them (the same plane, from the screen's size alone), so the
   stage joins on a picture, not on a flat frame. Inline and drawn once:
   nothing is fetched, nothing moves. Wordless, decorative. */
const TELOBOROS_STAND_IN: CSSProperties = {
  position: "absolute",
  inset: 0,
  overflow: "hidden",
  pointerEvents: "none",
  // The ground of the cover's two halves (styles-teloboros-entry.css, .tbe-half), as one.
  backgroundColor: "#030814",
  backgroundImage: [
    "radial-gradient(60% 46% at 20% 64%, rgb(46 150 255 / 0.2), transparent 70%)",
    "radial-gradient(60% 46% at 82% 66%, rgb(214 30 86 / 0.14), transparent 70%)",
    "radial-gradient(42% 40% at 50% 36%, rgb(120 170 255 / 0.1), transparent 70%)",
    "linear-gradient(180deg, #02060f, #040a18 60%, #02050c)",
  ].join(", "),
};
// (Rings only: behind the stage's plane and the figure, above the halves.)
const TELOBOROS_STAND_IN_RINGS: CSSProperties = {
  position: "absolute",
  inset: 0,
  zIndex: 1,
  overflow: "hidden",
  pointerEvents: "none",
};
const TELOBOROS_STAND_IN_SVG: CSSProperties = {
  position: "absolute",
  inset: 0,
  width: "100%",
  height: "100%",
};

/** The still rings as the stage lays them: a plane through the figure's
 * feet, tilted back and seen in perspective (the near arc the wider). */
function standInRings(width: number, height: number) {
  const plane = teloborosEntryPlane({ width, height });
  const cx = width / 2;
  const sin = Math.sqrt(1 - plane.flat * plane.flat);
  const path = (radius: number) => {
    let d = "";
    for (let step = 0; step <= 96; step += 1) {
      const angle = (step / 96) * Math.PI * 2;
      const x = Math.cos(angle) * radius;
      const y = Math.sin(angle) * radius;
      const scale = plane.perspective / (plane.perspective - y * sin);
      d += (step ? "L" : "M") + (cx + x * scale).toFixed(1) + " " + (plane.feet + y * plane.flat * scale).toFixed(1);
    }
    return d + "Z";
  };
  const reach = plane.radius * TELOBOROS_STAGE_REACH;
  return {
    cx,
    feet: plane.feet,
    reach,
    flat: plane.flat,
    rings: TELOBOROS_STAGE_RINGS.map(([at, line, alpha]) => ({ d: path(plane.radius * at), line, alpha })),
  };
}

/** `ground={false}`: the rings alone, over the sheet's own ground, for the
 * one frame between the sheet's arrival and the stage's first drawn rings. */
export function TeloborosEntryStandIn({ ground = true }: { ground?: boolean }) {
  const [view] = useState(() =>
    typeof window === "undefined" ? { width: 1440, height: 900 } : { width: window.innerWidth, height: window.innerHeight },
  );
  const [stage] = useState(() => standInRings(view.width, view.height));
  return (
    <span aria-hidden="true" style={ground ? TELOBOROS_STAND_IN : TELOBOROS_STAND_IN_RINGS}>
      <svg viewBox={`0 0 ${view.width} ${view.height}`} preserveAspectRatio="none" style={TELOBOROS_STAND_IN_SVG} fill="none" focusable="false">
        <defs>
          <radialGradient id="tbe-stand-in-glow">
            <stop offset="0" stopColor="rgb(190 230 255)" stopOpacity="0" />
            <stop offset="0.42" stopColor="rgb(120 190 255)" stopOpacity="0.14" />
            <stop offset="0.74" stopColor="rgb(90 125 255)" stopOpacity="0.06" />
            <stop offset="1" stopColor="rgb(90 125 255)" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="tbe-stand-in-doppler" gradientUnits="userSpaceOnUse" x1={stage.cx - stage.reach} y1="0" x2={stage.cx + stage.reach} y2="0">
            <stop offset="0.04" stopColor={TELOBOROS_STAGE_BLUE} />
            <stop offset="0.5" stopColor="#ffffff" />
            <stop offset="0.96" stopColor={TELOBOROS_STAGE_CRIMSON} />
          </linearGradient>
        </defs>
        <ellipse cx={stage.cx} cy={stage.feet} rx={stage.reach} ry={stage.reach * stage.flat} fill="url(#tbe-stand-in-glow)" />
        {stage.rings.map(({ d, line, alpha }) => (
          <path key={d} d={d} stroke="url(#tbe-stand-in-doppler)" strokeWidth={line} opacity={alpha} />
        ))}
      </svg>
    </span>
  );
}
