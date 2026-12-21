import { useCallback, useEffect, useState, type CSSProperties } from "react";
import {
  REXONANCE_CALL_BEATS,
  REXONANCE_ENTRY_BLACKOUT_BEATS,
  REXONANCE_ENTRY_BLACKOUT_LINES,
  REXONANCE_ENTRY_BLACKOUT_MS,
  REXONANCE_ENTRY_CALLS,
  REXONANCE_ENTRY_SUIT_COVER_MS,
  REXONANCE_ENTRY_TIMINGS,
  REXONANCE_STAGE_DURATION_MS,
  REXONANCE_STAGE_LABELS,
  REXONANCE_SUIT_ACCENTS,
  REXONANCE_SUIT_DRIVER,
  REXONANCE_SUIT_FIT,
  REXONANCE_SUIT_PARTS,
  REXONANCE_SUIT_PIXELS,
  REXONANCE_SUIT_REVEAL_MS,
  REXONANCE_SUIT_SNAP,
  REXONANCE_SUIT_SPARKS,
  REXONANCE_SUIT_BEATS,
  REXONANCE_SUIT_SYSTEMS,
  type RexonanceStage,
} from "@/lib/rexonance-calls";
import {
  REXONANCE_SUIT_ATLAS,
  REXONANCE_SUIT_BODY,
  REXONANCE_SUIT_FACE,
  REXONANCE_SUIT_FACE_GLOW,
  REXONANCE_SUIT_FIGURE,
  REXONANCE_SUIT_MARKS,
  REXONANCE_SUIT_PIECES,
  REXONANCE_SUIT_SIZE,
  REXONANCE_SUIT_UNDERSUIT,
  type RexonanceSuitPiece,
} from "@/lib/rexonance-suit";
import { SKIN_ENTRY_PARTS } from "@/lib/rexonance-suit-skin-marks";
import { prepareSelectedRexonanceEntry } from "@/lib/rexonance-entry-art";
import { PrismOrbit, PrismTitle } from "./rexonance-entry-prism";
import { RexonanceDriver, RexonancePrismPreload } from "./rexonance-driver";
import { RexonanceSelectedEntry } from "./rexonance-selected-entry";
import { SuitNanites } from "./rexonance-suit-nanites";
import { EntrySkinCanvas, EntrySurge, EntrySurgeBack } from "./rexonance-suit-surge";
import {
  NANITE_FIRE_PHASES,
  REXONANCE_ENTRY_SCAN,
  entryElapsedTime,
  naniteMaterialLanding,
} from "@/lib/rexonance-ignition.js";

type RexonanceCallSequenceProps = {
  mode: "entry" | "stage";
  phase: "covering" | "revealing";
  tier: "full" | "calm" | "reduced";
  stage?: RexonanceStage;
  // rx12: "build" when the suit's pieces are decoded (the gate's warm-up);
  // otherwise the call stands the finished figure whole.
  suit?: "build" | "whole";
  // Owner (2026-11-23): the entry opens on a blacked-out screen with
  // Ultra DEUS！, then REXONANCE！; the suit-up starts after them. LoadGate owns the blackout's
  // timer and lifts it (REXONANCE_ENTRY_BLACKOUT_MS, or REXONANCE_ENTRY_STILL
  // on the still tiers); until then nothing of the suit-up is mounted, so
  // its whole clock starts when the blackout ends.
  blackout?: boolean;
};

// One beat per line of the owner's call (REXONANCE_CALLS, 2026-11-23).
function CallLines({ index }: { index: number }) {
  if (index === 0) {
    return <span>Ultra DEUS！</span>;
  }
  if (index === 1) {
    return <span>REXONANCE！</span>;
  }
  if (index === 2) {
    return (
      <>
        {/* Each line is a call and its answer: SA-GA！, then DEUS！ answers. */}
        <span>
          SA-GA！<span className="rx-call-answer">DEUS！</span>
        </span>
        <span>
          SA-GA！<span className="rx-call-answer">DEUS！</span>
        </span>
        <span>
          SA-GA！<span className="rx-call-answer">DEUS！</span>
        </span>
        <span>
          SA-GA！<span className="rx-call-answer">DEUS！</span>
        </span>
      </>
    );
  }
  if (index === 3) {
    return (
      <>
        <span>REXONANCE！</span>
        <span>REXONANCE！</span>
        <span>REXONANCE！</span>
        <span>REXONANCE！</span>
      </>
    );
  }
  if (index === 4) {
    return (
      <>
        <span>REXONANCE</span>
        <span>DEUS！</span>
      </>
    );
  }
  return <span>{REXONANCE_ENTRY_CALLS[index]}</span>;
}

// The stage card's badge: the helmet of the approved artwork drawn in a
// 240 x 480 space (suitup5, 2026-10-05) — a tall crown of splayed, upswept
// horns over a sharp V visor, the crest plate swapped per form. Outlines
// are point lists; curve() rounds them where the artwork curves.
const SUIT_W = 240;
type Point = readonly [number, number];
const fmt = ([x, y]: Point) => `${x.toFixed(1)},${y.toFixed(1)}`;
const mirror = (points: string) =>
  points
    .split(" ")
    .map((pair) => {
      const [x, y] = pair.split(",");
      return `${(SUIT_W - Number(x)).toFixed(1)},${y}`;
    })
    .join(" ");
const catmull = (p0: Point, p1: Point, p2: Point, p3: Point, t: number): Point => {
  const at = (k: 0 | 1) =>
    0.5 *
    (2 * p1[k] +
      (-p0[k] + p2[k]) * t +
      (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t * t +
      (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t * t * t);
  return [at(0), at(1)];
};
// A closed outline through key points, rounded between them; a point
// written "x,y*" stays a sharp corner (tips, chins, plate edges).
const curve = (spec: string, steps = 2) => {
  const nodes = spec.split(" ").map((token) => ({
    p: token.replace("*", "").split(",").map(Number) as unknown as Point,
    sharp: token.endsWith("*"),
  }));
  const n = nodes.length;
  const out: Point[] = [];
  nodes.forEach((a, i) => {
    const b = nodes[(i + 1) % n];
    const p0 = a.sharp ? a.p : nodes[(i - 1 + n) % n].p;
    const p3 = b.sharp ? b.p : nodes[(i + 2) % n].p;
    for (let step = 0; step < steps; step += 1) out.push(catmull(p0, a.p, b.p, p3, step / steps));
  });
  return out.map(fmt).join(" ");
};

// Helmet: a tall crown of splayed, upswept horns over a sharp V visor.
const SUIT_SHELL = curve(
  "120,37 131,40 138,47 141,58 139,70 133,80 120,91* 107,80 101,70 99,58 102,47 109,40",
);
const SUIT_CREST = curve("103,12* 100,25 100,37 103,49 109,59 115,67* 112,55 108,42 105,27");
const SUIT_HORN = curve("92,36* 95,49 101,59 106,66* 102,57 97,47");
const SUIT_SPIKE = curve("120,31* 123,44 122,58 120,67* 118,58 117,44");
// MAX adds faceted temple fins; ULTRA fans out tall outer horns, temple fins, cheek blades, and a forehead jewel.
const SUIT_FIN = curve("90,52* 95,62 103,70* 98,63");
const SUIT_BLADE = curve("92,64* 98,72 106,79* 100,70");
const SUIT_ULTRA_SPIKE = curve("120,24* 124,44 123,58 120,66* 117,58 116,44");
const SUIT_ULTRA_HORN = curve("91,32* 94,46 100,57 106,65* 102,56 96,44");
const SUIT_ULTRA_FIN = curve("88,49* 93,60 103,69* 97,60");
const SUIT_CRESTS = {
  standard: [SUIT_CREST, mirror(SUIT_CREST), SUIT_HORN, mirror(SUIT_HORN), SUIT_SPIKE],
  max: [
    SUIT_CREST,
    mirror(SUIT_CREST),
    SUIT_SPIKE,
    SUIT_FIN,
    mirror(SUIT_FIN),
    SUIT_HORN,
    mirror(SUIT_HORN),
  ],
  ultra: [
    SUIT_CREST,
    mirror(SUIT_CREST),
    SUIT_ULTRA_SPIKE,
    SUIT_ULTRA_HORN,
    mirror(SUIT_ULTRA_HORN),
    SUIT_ULTRA_FIN,
    mirror(SUIT_ULTRA_FIN),
    SUIT_BLADE,
    mirror(SUIT_BLADE),
    "120,40 124,49 120,58 116,49",
  ],
  // EXCELSIOR: ULTRA's crown with its temple fins and a larger jewel.
  excelsior: [
    SUIT_CREST,
    mirror(SUIT_CREST),
    SUIT_ULTRA_SPIKE,
    SUIT_ULTRA_HORN,
    mirror(SUIT_ULTRA_HORN),
    SUIT_ULTRA_FIN,
    mirror(SUIT_ULTRA_FIN),
    SUIT_BLADE,
    mirror(SUIT_BLADE),
    SUIT_FIN,
    mirror(SUIT_FIN),
    "120,36 126,49 120,62 114,49",
  ],
} as const;
const SUIT_FACE = curve("120,61 112,59 103,59* 105,68 110,77 116,85 120,91*");
const SUIT_EYE = "103,61 109,63 116,72 120,79 120,86 115,79 108,70";

// Closed outlines as one path: "M" starts each outline, its other points are
// implicit line-tos, "Z" closes it.
const outline = (shapes: readonly string[]) => shapes.map((points) => `M${points}Z`).join("");

// The badge's light (rx4): opaque black armour lit from the top left, the
// crown in gold. Stops are [offset, colour, opacity].
type SuitStop = readonly [number, string, string];
type SuitGradient = { fill: readonly SuitStop[]; rim: readonly SuitStop[] };
const SUIT_LIGHT: Record<string, SuitGradient> = {
  white: {
    fill: [
      [0, "#ffffff", "0.96"],
      [0.07, "#dcedff", "0.55"],
      [0.2, "#22364a", "0.98"],
      [0.6, "#0c1520", "1"],
      [1, "#03060c", "1"],
    ],
    rim: [
      [0, "#ffffff", "1"],
      [0.3, "#e8f4fc", "0.95"],
      [1, "#6c8ca3", "0.65"],
    ],
  },
  gold: {
    fill: [
      [0, "#fff7dc", "0.98"],
      [0.1, "#f2d896", "0.85"],
      [0.32, "#8e6c2e", "1"],
      [0.7, "#3b2a10", "1"],
      [1, "#160f05", "1"],
    ],
    rim: [
      [0, "#fff9e6", "1"],
      [0.35, "#f0d49a", "0.95"],
      [1, "#8a6a30", "0.75"],
    ],
  },
};
const SUIT_AXES = { fill: ["0", "0", "0.3", "1"], rim: ["0", "0", "0.2", "1"] } as const;

function SuitLight() {
  return (
    <svg className="rx-suit-defs" width="0" height="0" focusable="false">
      <defs>
        {Object.entries(SUIT_LIGHT).map(([tone, light]) => (
          <g key={tone}>
            {(["fill", "rim"] as const).map((kind) => {
              const [x1, y1, x2, y2] = SUIT_AXES[kind];
              return (
                <linearGradient
                  key={kind}
                  id={`rx-suit-${kind}-${tone}`}
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                >
                  {light[kind].map(([offset, color, opacity]) => (
                    <stop key={offset} offset={offset} stopColor={color} stopOpacity={opacity} />
                  ))}
                </linearGradient>
              );
            })}
          </g>
        ))}
      </defs>
    </svg>
  );
}

// The stage card's accent: the helmet, its crest plate swapped for the form.
function SuitBadge() {
  const view = "73 4 94 91";
  return (
    <div className="rx-suit-badge">
      <SuitLight />
      <i className="rx-suit-badge-halo" />
      <svg className="rx-suit-badge-helmet" viewBox={view}>
        <path className="rx-suit-bevel" d={outline([SUIT_SHELL])} />
        <path d={outline([SUIT_SHELL])} />
        <path className="rx-suit-sheen" d={outline([SUIT_SHELL])} />
        <path className="rx-suit-badge-visor" d={outline([SUIT_FACE, mirror(SUIT_FACE)])} />
      </svg>
      {/* The form's crest plate swaps in and seats with a rim glint. */}
      {(["standard", "max", "ultra", "excelsior"] as const).map((form) => (
        <div key={form} className={`rx-suit-crest is-${form}`}>
          <svg viewBox={view}>
            <path d={outline(SUIT_CRESTS[form])} />
          </svg>
          <svg className="rx-suit-crest-glint" viewBox={view}>
            <path d={outline(SUIT_CRESTS[form])} />
          </svg>
        </div>
      ))}
      <svg className="rx-suit-badge-eyes" viewBox={view}>
        <path d={outline([SUIT_EYE, mirror(SUIT_EYE)])} />
      </svg>
    </div>
  );
}

// rx12 (2026-10-10, owner): the suit-up is the approved full-body artwork
// itself, cut by scripts/build-rexonance-suit.mjs (src/lib/rexonance-suit.ts
// holds its files and places, in delivery pixels of the figure). The bare
// undersuit is scanned in; rx13 (2026-10-11, owner): the armour forms right
// on it out of nanites and fits plate by plate, up the body — 60 plates
// from one atlas, each assembled from micro-tiles of the art that stream in
// and lock (the nanite engine, rexonance-suit-nanites.tsx) or, without it,
// growing from its seam through its gathered nanite mosaic (the DOM plates
// below). The DEUS！ accents clank hardest with a spark (the body itself
// never moves: owner, 「全身が上下するのも治して」); the tail
// grows midway, the helmet seats last, and the face's lights fill with
// pixel squares that hold, then scatter. Every DOM layer is a small box that
// moves by transform and opacity on the call clock.
const FIG = REXONANCE_SUIT_SIZE;
const pct = (value: number, total: number) => `${((value / total) * 100).toFixed(3)}%`;
const place = (x: number, y: number, w: number, h: number): CSSProperties => ({
  left: pct(x, FIG.width),
  top: pct(y, FIG.height),
  width: pct(w, FIG.width),
  height: pct(h, FIG.height),
});
const at = ([x, y]: readonly [number, number]): CSSProperties => ({
  left: pct(x, FIG.width),
  top: pct(y, FIG.height),
});

// rx13: the plates fit one after another (REXONANCE_SUIT_FIT): each one's
// nanites gather on the body, then it grows from its seam (a frame that
// slides over it while its art holds still: two transforms) and seats with
// a short clank; the accents clank hardest. Back to front: ribbons and the
// tail behind, then legs, waist, arms, chest, shoulders, the helmet.
const SUIT_ORDER = [
  "ribbon",
  "tail",
  "legs",
  "waist",
  "arms",
  "chest",
  "shoulders",
  "helm",
] as const;
const SUIT_STACK = SUIT_ORDER.flatMap((group) =>
  REXONANCE_SUIT_PIECES.filter((piece) => piece.group === group).reverse(),
);
const SUIT_GROW = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] } as const;
const entrySpan = (start: number, duration: number) =>
  entryElapsedTime(start + duration) - entryElapsedTime(start);
const bootClock = (index: number): CSSProperties => {
  const label = 40 + index * 32;
  const value = 120 + index * 32;
  return {
    "--rx-suit-boot-label-start": `${entryElapsedTime(label)}ms`,
    "--rx-suit-boot-label-duration": `${entrySpan(label, 60)}ms`,
    "--rx-suit-boot-value-start": `${entryElapsedTime(value)}ms`,
    "--rx-suit-boot-value-duration": `${entrySpan(value, 60)}ms`,
  } as CSSProperties;
};
// Where a plate's cell sits in the atlas, as background percentages.
const atlasCell = (piece: RexonanceSuitPiece, half: 0 | 1): CSSProperties => {
  const { width, height, src } = REXONANCE_SUIT_ATLAS;
  const ax = piece.ax + (half * width) / 2;
  const share = (offset: number, size: number, total: number) =>
    total === size ? "0%" : `${((offset / (total - size)) * 100).toFixed(4)}%`;
  return {
    backgroundImage: `url("${src}")`,
    backgroundSize: `${((width / piece.w) * 100).toFixed(4)}% ${((height / piece.h) * 100).toFixed(4)}%`,
    backgroundPosition: `${share(ax, piece.w, width)} ${share(piece.ay, piece.h, height)}`,
  };
};
const pieceClock = (piece: RexonanceSuitPiece) => {
  const fit = REXONANCE_SUIT_FIT[piece.id];
  const start = naniteMaterialLanding(fit - REXONANCE_SUIT_REVEAL_MS, fit);
  const materialStart = NANITE_FIRE_PHASES.materialStart * 2400;
  const gatherStart = Math.max(materialStart, start - 160);
  const elapsedStart = entryElapsedTime(start);
  const elapsedFit = entryElapsedTime(fit);
  const elapsedGather = entryElapsedTime(gatherStart);
  const [gx, gy] = SUIT_GROW[piece.dir];
  return {
    ...place(piece.x, piece.y, piece.w, piece.h),
    "--rx-suit-t": `${elapsedStart}ms`,
    "--rx-suit-grow-duration": `${elapsedFit - elapsedStart}ms`,
    "--rx-suit-gather-start": `${elapsedGather}ms`,
    "--rx-suit-gather-duration": `${Math.max(1, entryElapsedTime(fit + 40) - elapsedGather)}ms`,
    "--rx-suit-gx": gx,
    "--rx-suit-gy": gy,
    "--rx-suit-k": REXONANCE_SUIT_ACCENTS.includes(piece.id) ? 1.07 : 1.025,
    ...(piece.id === "core-swirl"
      ? {
          "--rx-coil-x": `${((REXONANCE_SUIT_MARKS.core[0] - piece.x) / piece.w) * 100}%`,
          "--rx-coil-y": `${((REXONANCE_SUIT_MARKS.core[1] - piece.y) / piece.h) * 100}%`,
        }
      : {}),
  } as CSSProperties;
};
// Sparks: every accent, and the first bite of each run.
const SUIT_SPARKS = REXONANCE_SUIT_SPARKS;

// Deterministic scatter (seeded, so server and client draw the same).
const seeded = (seed: number) => {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
};
const inside = (polygon: readonly (readonly [number, number])[], px: number, py: number) => {
  let hit = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const [xi, yi] = polygon[i];
    const [xj, yj] = polygon[j];
    if (yi > py !== yj > py && ((xj - xi) * (py - yi)) / (yj - yi) + xi - px > 0) hit = !hit;
  }
  return hit;
};
const square = (x: number, y: number, size: number) =>
  `M${x.toFixed(2)} ${y.toFixed(2)}h${size}v${size}h-${size}z`;
// Nano pass (2026-11-21; owner: 「実際のナノマシンと同程度の大きさに」): the
// call's motes and light cells were 3–8 figure px — squares and hexagons a
// viewer could count. A nanite is far below a pixel, so each is now about a
// device px (figure px ~1.3–2 device px here), three times as many: the
// air and the lights fill with a fine haze of points, never a mosaic.
const NANO_SIZES = [0.5, 0.6, 0.7, 0.8] as const;
const NANO_MORE = 3;
// A pointy-top hexagon of that width about (x, y), for the reactor's light
// (since the nano pass a point under a device px: its shape never shows).
const hexagon = (x: number, y: number, size: number) => {
  const r = size * 0.58;
  const w = r * 0.866;
  const f = (value: number) => value.toFixed(2);
  return `M${f(x)} ${f(y - r)}L${f(x + w)} ${f(y - r / 2)}L${f(x + w)} ${f(y + r / 2)}L${f(x)} ${f(y + r)}L${f(x - w)} ${f(y + r / 2)}L${f(x - w)} ${f(y - r / 2)}z`;
};
type Squares = { cyan: string; pink: string; white: string };
// The seed's nanite motes (330 ms): squares hanging in the air round the body,
// thickest near it (figure pixels).
const suitMotes = (): Squares => {
  const random = seeded(1410);
  const out: Squares = { cyan: "", pink: "", white: "" };
  for (let n = 0; n < 220 * NANO_MORE; n += 1) {
    const angle = random() * Math.PI * 2;
    const reach = 0.28 + 0.72 * Math.sqrt(random());
    const x = FIG.width / 2 + Math.cos(angle) * reach * FIG.width * 0.62;
    const y = FIG.height * 0.47 + Math.sin(angle) * reach * FIG.height * 0.52;
    const size = NANO_SIZES[n % 4];
    const tone = n % 9 === 0 ? "white" : x < FIG.width / 2 ? "cyan" : "pink";
    out[tone] += square(x, y, size);
  }
  return out;
};
// REXONANCE DEUS！'s pixel squares: a mass filling the face's lights, in
// groups that land in turn and burst outward in turn.
const suitPixels = (): Squares[] => {
  const random = seeded(2010);
  const glow = REXONANCE_SUIT_FACE_GLOW;
  const xs = glow.map(([x]) => x);
  const ys = glow.map(([, y]) => y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const groups: Squares[] = Array.from({ length: REXONANCE_SUIT_PIXELS.groups }, () => ({
    cyan: "",
    pink: "",
    white: "",
  }));
  for (let found = 0, tries = 0; found < 156 * NANO_MORE && tries < 4000 * NANO_MORE; tries += 1) {
    const x = x0 + random() * (x1 - x0);
    const y = y0 + random() * (y1 - y0);
    if (!inside(glow, x, y)) continue;
    const size = NANO_SIZES[found % 4];
    // Ice along the outer wings, pink down the centre, a few burn white.
    const centre = Math.abs(x - REXONANCE_SUIT_MARKS.visor[0]) < 14 + (y - y0) * 0.12;
    const tone = found % 7 === 0 ? "white" : centre ? "pink" : "cyan";
    groups[found % groups.length][tone] += square(x - size / 2, y - size / 2, size);
    found += 1;
  }
  return groups;
};
// The reactor's light forms the same way as the eyes (owner, 2026-10-23:
// it popped in whole): cells fill the disc, hold, then scatter. They are
// hexagons, the skin's own cells (2026-11-11: flat squares on the liquid
// front read as a mosaic), and under the skin they scatter only a little
// way before they are gone (styles-rexonance-calls.css --rx-suit-out).
const REACTOR_REACH = 34;
const suitReactorPixels = (): Squares[] => {
  const random = seeded(2023);
  const [cx, cy] = REXONANCE_SUIT_MARKS.core;
  const groups: Squares[] = Array.from({ length: REXONANCE_SUIT_PIXELS.groups }, () => ({
    cyan: "",
    pink: "",
    white: "",
  }));
  for (let found = 0, tries = 0; found < 96 * NANO_MORE && tries < 2000 * NANO_MORE; tries += 1) {
    const x = cx + (random() * 2 - 1) * REACTOR_REACH;
    const y = cy + (random() * 2 - 1) * REACTOR_REACH;
    const r = Math.hypot(x - cx, y - cy);
    if (Math.max(r, REACTOR_REACH) !== REACTOR_REACH) continue;
    const size = NANO_SIZES[found % 4];
    const inner = Math.min(r, REACTOR_REACH * 0.45) === r;
    const tone = found % 7 === 0 ? "white" : inner ? "pink" : "cyan";
    groups[found % groups.length][tone] += hexagon(x, y, size);
    found += 1;
  }
  return groups;
};
const REACTOR_BOX = (() => {
  const [cx, cy] = REXONANCE_SUIT_MARKS.core;
  const r = REACTOR_REACH + 6;
  return { x: cx - r, y: cy - r, w: r * 2, h: r * 2 };
})();
// Drawn once, on the first entry, then reused.
let SUIT_SQUARES: { motes: Squares; pixels: Squares[]; reactor: Squares[] } | undefined;
const suitSquares = () =>
  (SUIT_SQUARES ??= { motes: suitMotes(), pixels: suitPixels(), reactor: suitReactorPixels() });
// The face's box, a little wider than its lights, that the squares burst from.
const FACE_BOX = (() => {
  const { x, y, w, h } = REXONANCE_SUIT_FACE;
  return { x: x - 8, y: y - 8, w: w + 16, h: h + 16 };
})();
// Each burst group flies its own way: a scale from the visor and a turn.
const SUIT_BURST = [
  [3.4, -14],
  [4.6, 10],
  [3, 22],
  [5.2, -6],
  [3.9, -24],
  [4.8, 16],
] as const;

function SquarePaths({ squares }: { squares: Squares }) {
  return (
    <>
      <path className="is-cyan" d={squares.cyan} />
      <path className="is-pink" d={squares.pink} />
      <path className="is-white" d={squares.white} />
    </>
  );
}

// Each label lands on the line its group snaps on (the helmet's on the
// last call). Under the skin (2026-11-11: the armour grows from the reactor
// as one front, .rx-suit[data-skin]) each lights by SUIT_SKIN_LOCK instead.
const SUIT_PART_LINE = { LEGS: 0, ARMS: 2, CHEST: 3, HEAD: 3 } as const;
// Owner (2026-11-19): under the skin a body part's plates now seat on the
// call's own fits (rexonance-entry-seat.ts), so its label lights on its
// DEUS！ again; the helmet's still lights as the head's front reaches it.
const SUIT_SKIN_LOCK = {
  LEGS: REXONANCE_SUIT_SNAP.legs,
  ARMS: REXONANCE_SUIT_SNAP.arms,
  CHEST: REXONANCE_SUIT_SNAP.chest,
  HEAD: SKIN_ENTRY_PARTS.HEAD,
} as const;
// The halos' places and widths (figure pixels): the core and the eyes.
const SUIT_HALOS = [
  { name: "core", at: REXONANCE_SUIT_MARKS.core, size: 150 },
  { name: "eyes", at: REXONANCE_SUIT_MARKS.visor, size: 170 },
] as const;
// The phases of the resonance rings from the core.
const SUIT_PHASES = ["ice", "violet", "gold"] as const;
// One ring per REXONANCE！ quarter-beat: four calls, the ice phase again on the
// fourth (owner, 2026-10-17: 「4つめの『REXONANCE！』が発光しなかったりする」).
const SUIT_RINGS = [...SUIT_PHASES, "ice"] as const;

function Suit({ suit, animate }: { suit: "build" | "whole"; animate: boolean }) {
  const { motes, pixels, reactor } = suitSquares();
  const visor = REXONANCE_SUIT_MARKS.visor;
  // rx13: the nanite engine (micro-tiles on a canvas) takes over the plates
  // once it is ready in time; until then, or without it, the DOM plates play.
  // Owner (2026-10-16, 超大幅な改善): when the nanite kit is ready too, the
  // engine's own swarm (Blender hex chips in an orbital cocoon) replaces
  // the seed's SVG motes while it runs (the engine reports again, not
  // rich, once its swarm is over, so the motes' own end state returns and
  // the finished frame is the classic call's exactly).
  const [swarm, setSwarm] = useState("svg" as "svg" | "canvas");
  const [nanites, setNanites] = useState<"dom" | "canvas">("dom");
  const onNanites = useCallback((rich?: boolean) => {
    setNanites("canvas");
    setSwarm(rich ? "canvas" : "svg");
  }, []);
  return (
    <div
      className="rx-suit"
      data-suit={suit}
      data-nanites={nanites}
      data-swarm={swarm}
      style={
        {
          "--rx-suit-material-start": `${entryElapsedTime(NANITE_FIRE_PHASES.materialStart * 2400)}ms`,
          "--rx-suit-heading-duration": `${entrySpan(60, 300)}ms`,
          // The fire lights at this scan's end (entryFlamePhase).
          "--rx-suit-scan-duration": `${entrySpan(REXONANCE_ENTRY_SCAN.from, REXONANCE_ENTRY_SCAN.span)}ms`,
          "--rx-suit-sweep-duration": `${entrySpan(70, 330)}ms`,
          "--rx-suit-under-duration": `${entrySpan(330, 60)}ms`,
          "--rx-suit-core-start": `${entryElapsedTime(370)}ms`,
          "--rx-suit-core-duration": `${entrySpan(370, 420)}ms`,
        } as CSSProperties
      }
    >
      {/* Interior HUD: the visor's curved edges and a heading strip. */}
      <i className="rx-suit-rim is-left" />
      <i className="rx-suit-rim is-right" />
      <i className="rx-suit-heading" />
      {/* The light rig behind the figure: a backlight in the two tones, a
          floor under the boots and a faint lattice; it wakes with the HUD. */}
      <i className="rx-suit-stage">
        <i className="rx-suit-floor" />
      </i>
      <div className="rx-suit-figure">
        {/* The surge (2026-10-30): its back canvas under the figure. */}
        {animate && suit === "build" ? <EntrySurgeBack /> : null}
        {/* The opening call pair scans the bare undersuit top to bottom: a frame that
            slides down over a picture that holds still (two transforms).
            The finished figure stands in it for the still tiers, or when
            the pieces were not ready in time. */}
        <i className="rx-suit-scan">
          <i
            className="rx-suit-under"
            style={{ backgroundImage: `url("${REXONANCE_SUIT_UNDERSUIT}")` }}
          >
            {animate && suit === "build" && (
              <canvas className="rx-suit-fitted-wearer" width={0} height={0} />
            )}
          </i>
          <i
            className="rx-suit-whole"
            style={{ backgroundImage: `url("${REXONANCE_SUIT_FIGURE}")` }}
          />
        </i>
        {REXONANCE_SUIT_MARKS.joints.map((joint, index) => (
          <i
            key={joint.join()}
            className="rx-suit-joint"
            style={
              {
                ...at(joint),
                "--rx-suit-j": index,
                "--rx-suit-joint-start": `${entryElapsedTime(330 + index * 24)}ms`,
                "--rx-suit-joint-duration": `${entrySpan(330 + index * 24, 900)}ms`,
              } as CSSProperties
            }
          />
        ))}
        {/* The seed (330 ms): nanite motes gather in the air round the body. */}
        <svg className="rx-suit-motes" viewBox={`0 0 ${FIG.width} ${FIG.height}`}>
          <SquarePaths squares={motes} />
        </svg>
        {SUIT_HALOS.map(({ name, at: point, size }) => (
          <i
            key={name}
            className={`rx-suit-halo is-${name}`}
            style={{ ...at(point), width: pct(size, FIG.width) }}
          />
        ))}
        <div className="rx-suit-build">
          {/* The bodysuit between the plates, as painted: it takes the
              undersuit's place once the helmet is on. */}
          <i
            className="rx-suit-body"
            style={{
              ...place(
                REXONANCE_SUIT_BODY.x,
                REXONANCE_SUIT_BODY.y,
                REXONANCE_SUIT_BODY.w,
                REXONANCE_SUIT_BODY.h,
              ),
              backgroundImage: `url("${REXONANCE_SUIT_BODY.src}")`,
            }}
          />
          {/* Each plate's nanites gather on the body first ... */}
          {SUIT_STACK.filter((piece) => !REXONANCE_SUIT_DRIVER.includes(piece.id)).map((piece) => (
            <i
              key={piece.id}
              className={`rx-suit-mote is-${piece.group}`}
              style={{ ...pieceClock(piece), ...atlasCell(piece, 1) }}
            />
          ))}
          {/* ... then the plate grows through them from its seam. */}
          {SUIT_STACK.map((piece) => (
            <i
              key={piece.id}
              className={`rx-suit-plate is-${piece.group}${REXONANCE_SUIT_DRIVER.includes(piece.id) ? " is-driver" : ""}`}
              data-piece={piece.id}
              style={pieceClock(piece)}
            >
              <i className="rx-suit-art" style={atlasCell(piece, 0)} />
              {piece.id === "helmet-visor" ? (
                <i className="rx-suit-art is-right" style={atlasCell(piece, 0)} />
              ) : null}
            </i>
          ))}
          {/* ... or, at full motion, its micro-tiles stream in and lock, and
              (rx17) gold nanites form its gold right after it seats. The
              engine runs only while the suit builds (a late switch inside
              the opening beat mounts it then). */}
          {animate && suit === "build" ? <SuitNanites onReady={onNanites} /> : null}
          {/* The skin (2026-11-11): the armour grown as one front, over the
              engine's canvases while they stand down. */}
          {animate && suit === "build" ? <EntrySkinCanvas /> : null}
          {/* The face's lights, lit: they come on under the pixel squares. */}
          <i
            className="rx-suit-face"
            style={{
              ...place(
                REXONANCE_SUIT_FACE.x,
                REXONANCE_SUIT_FACE.y,
                REXONANCE_SUIT_FACE.w,
                REXONANCE_SUIT_FACE.h,
              ),
              backgroundImage: `url("${REXONANCE_SUIT_FACE.src}")`,
            }}
          />
          {/* A spark at the seam as a plate bites (the accents brightest). */}
          {SUIT_STACK.filter((piece) => SUIT_SPARKS.includes(piece.id)).map((piece) => (
            <i
              key={piece.id}
              className={`rx-suit-spark${REXONANCE_SUIT_ACCENTS.includes(piece.id) ? " is-accent" : ""}`}
              style={
                {
                  ...at(piece.seat),
                  "--rx-suit-s": `${entryElapsedTime(REXONANCE_SUIT_FIT[piece.id])}ms`,
                } as CSSProperties
              }
            />
          ))}
        </div>
        {/* REXONANCE DEUS！: the face's lights fill with pixel squares,
            group by group, and each group bursts outward from the visor. */}
        {pixels.map((group, index) => {
          // Each group draws the face's squares at its burst's full size,
          // about the visor, and starts scaled down onto the face: the
          // squares stay crisp as they fly out (a compositor scale up would
          // blur them).
          const [burst, turn] = SUIT_BURST[index];
          const box = {
            x: visor[0] - (visor[0] - FACE_BOX.x) * burst,
            y: visor[1] - (visor[1] - FACE_BOX.y) * burst,
            w: FACE_BOX.w * burst,
            h: FACE_BOX.h * burst,
          };
          return (
            <svg
              key={SUIT_BURST[index].join()}
              className="rx-suit-pixels"
              viewBox={`${FACE_BOX.x} ${FACE_BOX.y} ${FACE_BOX.w} ${FACE_BOX.h}`}
              style={
                {
                  ...place(box.x, box.y, box.w, box.h),
                  transformOrigin: `${pct(visor[0] - box.x, box.w)} ${pct(visor[1] - box.y, box.h)}`,
                  "--rx-suit-i": index,
                  "--rx-suit-burst": burst,
                  "--rx-suit-r": `${turn}deg`,
                } as CSSProperties
              }
            >
              <SquarePaths squares={group} />
            </svg>
          );
        })}
        {reactor.map((group, index) => {
          const [burst, turn] = SUIT_BURST[index];
          const [cx, cy] = REXONANCE_SUIT_MARKS.core;
          const box = {
            x: cx - (cx - REACTOR_BOX.x) * burst,
            y: cy - (cy - REACTOR_BOX.y) * burst,
            w: REACTOR_BOX.w * burst,
            h: REACTOR_BOX.h * burst,
          };
          return (
            <svg
              key={`reactor-${SUIT_BURST[index].join()}`}
              className="rx-suit-reactor-pixels"
              viewBox={`${REACTOR_BOX.x} ${REACTOR_BOX.y} ${REACTOR_BOX.w} ${REACTOR_BOX.h}`}
              style={
                {
                  ...place(box.x, box.y, box.w, box.h),
                  transformOrigin: "50% 50%",
                  "--rx-suit-i": index,
                  "--rx-suit-burst": burst,
                  "--rx-suit-r": `${turn}deg`,
                } as CSSProperties
              }
            >
              <SquarePaths squares={group} />
            </svg>
          );
        })}
        {SUIT_RINGS.map((phase, index) => (
          <i
            key={index}
            className={`rx-suit-ring is-${phase}`}
            style={{ ...at(REXONANCE_SUIT_MARKS.core), "--rx-suit-k": index } as CSSProperties}
          />
        ))}
        <i className="rx-suit-lock" style={at(visor)} />
        {/* ... and its front canvas over it, with the layer's clock. */}
        {animate && suit === "build" ? <EntrySurge /> : null}
        <RexonanceDriver />
        {animate && <i className="rx-buckle-light" />}
      </div>
      <div className="rx-suit-callouts">
        {REXONANCE_SUIT_PARTS.map((part) => (
          <p
            key={part}
            className={`rx-suit-callout is-${part.toLowerCase()}`}
            style={
              {
                "--rx-suit-i": SUIT_PART_LINE[part],
                "--rx-suit-skin-lock": `${entryElapsedTime(SUIT_SKIN_LOCK[part])}ms`,
              } as CSSProperties
            }
          >
            <span className="rx-suit-label">{part}</span>
            <i />
          </p>
        ))}
        <p className="rx-suit-callout is-lock">
          <span className="rx-suit-label">LOCK</span>
        </p>
      </div>
      <div className="rx-suit-boot">
        <p
          className="rx-suit-boot-title"
          style={{ ...bootClock(0), "--rx-suit-i": 0 } as CSSProperties}
        >
          SYSTEM CHECK
        </p>
        {REXONANCE_SUIT_SYSTEMS.map(([name, status], index) => (
          <p
            key={name}
            style={{ ...bootClock(index + 1), "--rx-suit-i": index + 1 } as CSSProperties}
          >
            {name}
            <b>{status}</b>
          </p>
        ))}
      </div>
    </div>
  );
}

// Decorative only. LoadGate owns navigation, live status, cancellation and
// cover timing; the stage coordinator owns selection and the component's life.
// No browser reads or independent timers: server and client render identically.
export function RexonanceCallSequence({
  mode,
  phase,
  tier,
  stage = "standard",
  suit = "whole",
  blackout = false,
}: RexonanceCallSequenceProps) {
  const entry = mode === "entry";
  const selected = entry && stage !== "standard" ? stage : null;
  const [selectedArt, setSelectedArt] = useState<{
    stage: RexonanceStage;
    art: ReturnType<typeof prepareSelectedRexonanceEntry>;
  } | null>(null);
  useEffect(() => {
    if (!selected || tier !== "full") return;
    const preparation = new AbortController();
    setSelectedArt({ stage: selected, art: prepareSelectedRexonanceEntry(selected, preparation.signal) });
    return () => preparation.abort();
  }, [selected, tier]);
  const clock = entry && tier === "full" ? entryElapsedTime : (time: number) => time;
  const beatDuration = (beat: { readonly start: number; readonly duration: number }) =>
    clock(beat.start + beat.duration) - clock(beat.start);
  if (entry && blackout) {
    // The blackout: Ultra DEUS！, then REXONANCE！, on the dark screen, before
    // the suit-up; each line punches in on its own beat (the still tiers show
    // both at once, without motion).
    return (
      <div
        className="rx-call-sequence"
        data-mode={mode}
        data-phase={phase}
        data-tier={tier}
        data-stage={stage}
        data-blackout=""
        aria-hidden="true"
        style={
          {
            "--rx-call-reveal": `${REXONANCE_ENTRY_TIMINGS.reveal}ms`,
            "--rx-call-blackout": `${REXONANCE_ENTRY_BLACKOUT_MS}ms`,
          } as CSSProperties
        }
      >
        <div className="rx-call-blackout">
          {!selected && tier === "full" && <RexonancePrismPreload />}
          {tier === "full" && <PrismTitle />}
          {REXONANCE_ENTRY_BLACKOUT_BEATS.map((beat, index) => {
            const timing = {
              "--rx-call-blackout-start": `${beat.start}ms`,
              "--rx-call-blackout-duration": `${beat.duration}ms`,
            } as CSSProperties;
            return (
              <div
                key={REXONANCE_ENTRY_CALLS[index]}
                className="rx-call-blackout-beat"
                data-line={index}
                style={timing}
              >
                <i className="rx-call-blackout-accent" />
                <div className="rx-call-blackout-line" data-call={REXONANCE_ENTRY_CALLS[index]}>
                  <CallLines index={index} />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }
  return (
    <div
      className="rx-call-sequence"
      data-mode={mode}
      data-prism-entry={entry ? "" : undefined}
      data-phase={phase}
      data-tier={tier}
      data-stage={stage}
      aria-hidden="true"
      style={
        {
          // The suit-up's own cover, on its own clock (after the blackout).
          "--rx-call-cover": `${REXONANCE_ENTRY_SUIT_COVER_MS}ms`,
          "--rx-call-reveal": `${REXONANCE_ENTRY_TIMINGS.reveal}ms`,
          "--rx-call-stage-duration": `${REXONANCE_STAGE_DURATION_MS}ms`,
          "--rx-call-frame-duration": `${clock(560)}ms`,
          // The call and its answer, for the ornaments that keep their beat.
          // The seed's mark keeps the shared sheet's name (FAR FROM's RIDER！).
          "--rx-call-rider-start": `${clock(REXONANCE_SUIT_BEATS[1].start)}ms`,
          "--rx-call-chant-start": `${clock(REXONANCE_SUIT_BEATS[2].start)}ms`,
          "--rx-call-chant-duration": `${beatDuration(REXONANCE_SUIT_BEATS[2])}ms`,
          "--rx-call-response-start": `${clock(REXONANCE_SUIT_BEATS[3].start)}ms`,
          "--rx-call-response-duration": `${beatDuration(REXONANCE_SUIT_BEATS[3])}ms`,
          "--rx-call-final-start": `${clock(REXONANCE_SUIT_BEATS[4].start)}ms`,
          // rx12: the suit's box keeps the artwork's aspect.
          ...(entry ? { "--rx-suit-ar": (FIG.width / FIG.height).toFixed(4) } : null),
        } as CSSProperties
      }
    >
      {/* Three blades: the dark ground opens as an aperture (textless). */}
      <div className="rx-call-ground">
        <i />
        <i />
        <i />
      </div>
      <div className="rx-call-frame">
        <i className="rx-call-axis rx-call-axis-horizontal" />
        <i className="rx-call-axis rx-call-axis-vertical" />
        <i className="rx-call-brackets" />
      </div>
      {entry ? (
        <div className="rx-call-aperture">
          <i />
          <i />
          <i />
        </div>
      ) : (
        <div className="rx-call-signature">
          <i />
        </div>
      )}
      {entry && tier === "full" && <PrismOrbit />}
      {selected && (
        <RexonanceSelectedEntry
          key={`${selected}-${phase}`}
          stage={selected}
          motion={tier === "full" && phase === "covering"}
          art={selectedArt?.stage === selected ? selectedArt.art : null}
        />
      )}
      {entry && !selected && <Suit suit={suit} animate={tier === "full"} />}
      {!entry && <SuitBadge />}
      <div className="rx-call-caption">
        <span>SELF RESONANCE</span>
        <span>{entry ? "P14 / FINAL ARRIVAL" : `P14 / ${REXONANCE_STAGE_LABELS[stage]}`}</span>
      </div>
      <div className="rx-call-words">
        {entry ? (
          // The suit-up's lines: the first two (Ultra DEUS！, REXONANCE！) were
          // the blackout's. Each keeps its mark on the suit-up's clock, which
          // starts after it.
          REXONANCE_ENTRY_CALLS.map((call, index) => {
            if (index < REXONANCE_ENTRY_BLACKOUT_LINES) return null;
            const beat = REXONANCE_CALL_BEATS[index];
            const local = {
              start: beat.start - REXONANCE_ENTRY_BLACKOUT_MS,
              duration: beat.duration,
            };
            return (
              <div
                key={`${index}-${call}`}
                className={`rx-call-beat${index === 4 ? " rx-call-final" : ""}${index === 2 ? " rx-call-chant" : ""}${index === 3 ? " rx-call-repetition" : ""}`}
                data-call={call}
                style={
                  {
                    "--rx-call-start": `${clock(local.start)}ms`,
                    "--rx-call-duration": `${beatDuration(local)}ms`,
                  } as CSSProperties
                }
              >
                <CallLines index={index} />
              </div>
            );
          })
        ) : (
          <div className="rx-call-beat rx-call-final">
            <CallLines index={4} />
            <small className="rx-call-operating-stage">
              <span>OPERATING STAGE</span>
              <b>{REXONANCE_STAGE_LABELS[stage]}</b>
            </small>
          </div>
        )}
      </div>
      <div className="rx-call-meter">
        <i />
      </div>
      {/* After the blackout the suit-up fades up out of the dark. */}
      {entry ? <i className="rx-call-veil" /> : null}
    </div>
  );
}
