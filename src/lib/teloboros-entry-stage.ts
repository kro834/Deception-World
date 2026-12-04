/* REXONANCE SAGA S-QUASAR — the loading screen's accretion plane
 * (teloboros-entry-sequence.tsx; owner, 2026-12-04). Two pictures of the
 * disc, drawn once for a screen and kept: the still rings (water-blue on the
 * approaching limb, crimson on the receding one — fixed to the screen, as a
 * Doppler shift is to its observer) and the matter that turns (streaks and
 * the bits' relay chords). The page moves them with transforms only; nothing
 * here runs in a frame. Wordless, decorative. */
import {
  TELOBOROS_ENTRY_ADVANCE,
  TELOBOROS_STAGE_BLUE as BLUE,
  TELOBOROS_STAGE_CRIMSON as CRIMSON,
  TELOBOROS_STAGE_REACH,
  TELOBOROS_STAGE_RINGS as RINGS,
  teloborosEntryPlane,
} from "./teloboros-entry.ts";

export type TeloborosEntryStageArt = {
  readonly key: string;
  /** The plane's side (CSS px): the disc's radius is side / (2 × REACH). */
  readonly side: number;
  readonly rings: HTMLCanvasElement;
  readonly flow: HTMLCanvasElement;
};

// (The plane's reach and its still rings are in teloboros-entry.ts: the
// gate's stand-in draws the same rings before this chunk is in.)
export { TELOBOROS_STAGE_REACH };
/** The bits' orbit and the relay's five posts (radius in ring radii, degrees). */
export const TELOBOROS_STAGE_BITS = { orbit: 1.17, at: [20, 92, 164, 236, 308] } as const;

let kept: TeloborosEntryStageArt | null = null;

/** The disc's two pictures for a ring of `radius` CSS px (cached). */
export function teloborosEntryStageArt(view: Window, radius: number): TeloborosEntryStageArt | null {
  const side = Math.round(radius * 2 * TELOBOROS_STAGE_REACH);
  // (The plane lies tilted and turns: one and a half device pixels a CSS
  // pixel is past what shows, and keeps the two textures light on phones.)
  const ratio = Math.min(1.5, view.devicePixelRatio || 1, 2048 / side);
  const key = side + "@" + ratio.toFixed(3);
  if (kept?.key === key) return kept;
  const make = () => {
    const canvas = view.document.createElement("canvas");
    canvas.width = canvas.height = Math.max(2, Math.round(side * ratio));
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.setTransform(ratio, 0, 0, ratio, (side * ratio) / 2, (side * ratio) / 2);
    return { canvas, context };
  };
  const rings = make();
  const flow = make();
  if (!rings || !flow) return null;
  const reach = radius * TELOBOROS_STAGE_REACH;
  {
    const { context } = rings;
    const glow = context.createRadialGradient(0, 0, 0, 0, 0, reach);
    glow.addColorStop(0, "rgba(190, 230, 255, 0)");
    glow.addColorStop(0.42, "rgba(120, 190, 255, 0.14)");
    glow.addColorStop(0.74, "rgba(90, 125, 255, 0.06)");
    glow.addColorStop(1, "rgba(90, 125, 255, 0)");
    context.fillStyle = glow;
    context.beginPath();
    context.arc(0, 0, reach, 0, Math.PI * 2);
    context.fill();
    const doppler = context.createLinearGradient(-reach, 0, reach, 0);
    doppler.addColorStop(0.04, BLUE);
    doppler.addColorStop(0.5, "#ffffff");
    doppler.addColorStop(0.96, CRIMSON);
    context.strokeStyle = doppler;
    for (const [at, width, alpha] of RINGS) {
      context.globalAlpha = alpha;
      context.lineWidth = width;
      context.beginPath();
      context.arc(0, 0, radius * at, 0, Math.PI * 2);
      context.stroke();
    }
    context.globalAlpha = 1;
  }
  {
    const { context } = flow;
    context.lineCap = "round";
    // Matter on its orbits: short bright arcs, golden-angle scattered.
    for (let index = 0; index < 54; index += 1) {
      const orbit = radius * (0.36 + 1.02 * ((index * 0.618034) % 1));
      const length = 0.06 + ((index * 0.37) % 1) * 0.5;
      const from = ((index * 137.508) % 360) * (Math.PI / 180);
      context.globalAlpha = 0.22 + ((index * 0.23) % 1) * 0.5;
      context.lineWidth = index % 5 === 0 ? 2 : 1;
      context.strokeStyle = index % 3 === 0 ? "#ffffff" : "#bfe6ff";
      context.beginPath();
      context.arc(0, 0, orbit, from, from + length);
      context.stroke();
    }
    // The bits' relay: every post hands on to the next but one.
    const posts = TELOBOROS_STAGE_BITS.at.map((degrees) => {
      const angle = (degrees * Math.PI) / 180;
      return [Math.cos(angle) * radius * TELOBOROS_STAGE_BITS.orbit, Math.sin(angle) * radius * TELOBOROS_STAGE_BITS.orbit] as const;
    });
    context.globalAlpha = 0.2;
    context.lineWidth = 1;
    context.strokeStyle = "#8fd0ff";
    context.beginPath();
    posts.forEach((post, index) => {
      const next = posts[(index + 2) % posts.length];
      context.moveTo(post[0], post[1]);
      context.lineTo(next[0], next[1]);
    });
    context.stroke();
    context.globalAlpha = 1;
  }
  kept = { key, side, rings: rings.canvas, flow: flow.canvas };
  return kept;
}

let measured: ((glyph: string) => number) | null = null;
const FAMILY = "Teloboros Display";
const FACE = `760 100px "${FAMILY}"`;

/** A glyph's advance (em) in the calls' face: measured in the page once the
 * face is in (the full-width ！ comes from the platform's own face), the
 * recorded table until then. */
export function teloborosEntryAdvance(view: Window): { readonly advance: (glyph: string) => number; readonly exact: boolean } {
  if (measured) return { advance: measured, exact: true };
  const table = (glyph: string) => TELOBOROS_ENTRY_ADVANCE[glyph] ?? 0.78;
  let ready = false;
  try {
    // check() also answers true where no face of the family is declared yet
    // (on intent from another page the entry's sheet can still be on its
    // way): the fallback's widths would then be kept as exact for good.
    const fonts = view.document.fonts;
    let declared = false;
    fonts?.forEach((face) => {
      if (face.family.replace(/^["']|["']$/g, "") === FAMILY) declared = true;
    });
    ready = declared && Boolean(fonts?.check(FACE));
  } catch {
    ready = false;
  }
  const context = ready ? view.document.createElement("canvas").getContext("2d") : null;
  if (!context) return { advance: table, exact: false };
  context.font = FACE + ', "Helvetica Neue", Arial, sans-serif';
  const seen = new Map<string, number>();
  measured = (glyph: string) => {
    let width = seen.get(glyph);
    if (width === undefined) {
      width = context.measureText(glyph).width / 100 || table(glyph);
      seen.set(glyph, width);
    }
    return width;
  };
  return { advance: measured, exact: true };
}

/** The disc's pictures and the face's advances, made ahead on the entry's
 * intent (the gate's warm-up) so the layer's mount draws and measures
 * nothing. */
export function warmTeloborosEntryStage() {
  if (typeof window === "undefined") return;
  const plane = teloborosEntryPlane({ width: window.innerWidth, height: window.innerHeight });
  teloborosEntryStageArt(window, plane.radius);
  teloborosEntryAdvance(window);
}
