import type { CSSProperties } from "react";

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
const TELOBOROS_STILL_RINGS = [
  [34, 0.5, 1],
  [50, 0.36, 1],
  [66, 0.32, 1],
  [84, 0.9, 1.8],
  [96, 0.4, 1],
] as const;

export function TeloborosStillStage() {
  return (
    <span aria-hidden="true" style={TELOBOROS_STILL_STAGE}>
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
        <line x1="0" y1="-180" x2="0.01" y2="120" stroke="url(#tbe-still-jet)" strokeWidth="1.4" vectorEffect="non-scaling-stroke" />
        {TELOBOROS_STILL_RINGS.map(([radius, opacity, width]) => (
          <ellipse
            key={radius}
            rx={radius}
            ry={radius * 0.36}
            stroke="url(#tbe-still-doppler)"
            strokeWidth={width}
            opacity={opacity}
            vectorEffect="non-scaling-stroke"
          />
        ))}
      </svg>
    </span>
  );
}
