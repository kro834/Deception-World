import type { CSSProperties } from "react";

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

function Rings({ layer }: { layer: Layer }) {
  const id = (name: string) => `tbq-${name}-${layer}`;
  const near = layer === "front";
  return (
    <svg className="tb-quasar__rings" viewBox="-260 -260 520 520" focusable="false">
      <defs>
        {/* The approaching side runs water-blue and bright, the receding side crimson. */}
        <linearGradient id={id("stream")} gradientUnits="userSpaceOnUse" x1="-240" y1="0" x2="240" y2="0">
          {/* Faint where the far rings cross the title's side, full by the figure. */}
          <stop offset="0" stopColor="#6fcff2" stopOpacity="0" />
          <stop offset=".27" stopColor="#6fcff2" stopOpacity=".16" />
          <stop offset=".4" stopColor="#6fcff2" />
          <stop offset=".5" stopColor="#eafaff" />
          <stop offset=".63" stopColor="#a58bff" />
          <stop offset=".82" stopColor="#e03a66" />
          <stop offset="1" stopColor="#e03a66" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={id("inner")} gradientUnits="userSpaceOnUse" x1="-80" y1="0" x2="80" y2="0">
          <stop offset="0" stopColor="#9ce9ff" />
          <stop offset=".42" stopColor="#ffffff" />
          <stop offset=".7" stopColor="#b9a6ff" />
          <stop offset="1" stopColor="#ef5a80" />
        </linearGradient>
        <radialGradient id={id("glow")}>
          <stop offset=".2" stopColor="#8fd8ff" stopOpacity=".34" />
          <stop offset=".62" stopColor="#7a6be0" stopOpacity=".12" />
          <stop offset="1" stopColor="#7a6be0" stopOpacity="0" />
        </radialGradient>
        <clipPath id={id("half")}>
          <rect x="-260" y={near ? 0 : -260} width="520" height="260" />
        </clipPath>
      </defs>
      {!near && <ellipse rx="150" ry={150 * FLAT} fill={`url(#${id("glow")})`} transform={`rotate(${QUASAR_SLANT})`} />}
      <g transform={`rotate(${QUASAR_SLANT})`} clipPath={`url(#${id("half")})`} fill="none">
        {RINGS.map((r, index) => (
          <ellipse
            key={r}
            className="tb-quasar__ring"
            rx={r}
            ry={r * FLAT}
            stroke={`url(#${id(index < 2 ? "inner" : "stream")})`}
            // In the drawing's own units (no vector-effect: WebKit then paints
            // a user-space gradient in screen space and the rings turn one colour).
            strokeWidth={index === 1 ? 1.5 : index < 4 ? (near ? 0.3 : 0.24) : 0.2}
            opacity={index === 1 ? 0.34 : 1 - index * 0.1}
          />
        ))}
      </g>
    </svg>
  );
}

export function QuasarDisk({ layer }: { layer: Layer }) {
  return (
    <div className="tb-quasar" data-layer={layer} aria-hidden="true">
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
