/** REXONANCE SAGA S-QUASAR — Rexonance's suit-up engine with S-Quasar's suit
 * (owner, 2026-12-03: 「レクソナンスサーガの装着をエスクエーサーにも適用して。
 * 低クオリティだし、遷移アニメーションでは遅すぎます」).
 *
 * The Rexonance scroll engine (src/lib/rexonance-resonance.js,
 * mountRexonanceAssembly) plays S-Quasar's suit (src/lib/teloboros-rx-suit.ts,
 * built by scripts/build-teloboros-rx-suit.mjs from the owner's art), as it
 * plays Meta Unitas': the undersuit scanned with the driver already worn, the
 * reactor seeded, the armour growing over the body as the nanite skin
 * (src/lib/nanite-skin.ts) — a liquid-metal front leaving the quasar core,
 * chest, waist, arms and legs, the tail, ribbons and bits, the helmet last —
 * the seal, the light, the eyes and the core in pixel squares, and ウルトラ
 * taking the finished マックス over. Only the engine's own options are passed:
 * Rexonance and the other pages play exactly as before.
 *
 * Both the page's #assembly and the route-transition entry drive it through
 * `progress` (an exact playhead, `directProgress`): forward, back and at rest
 * draw the same moment.
 */

import {
  ASSEMBLY_BEATS,
  mountRexonanceAssembly,
  type RexonanceAssemblyConfig,
} from "./rexonance-resonance.js";
import { createNaniteSkinGeneration, type NaniteSkinStyle } from "./nanite-skin.ts";
import { prepareTeloborosEntryUndersuit } from "./teloboros-entry-undersuit.ts";
import { createUltraAssembly } from "./teloboros-ultra-assembly.ts";
import { createUltraFormStars } from "./teloboros-ultra-stars.ts";
import {
  TELOBOROS_RX_ATLAS,
  TELOBOROS_RX_DRIVER,
  TELOBOROS_RX_FACE_GLOW,
  TELOBOROS_RX_FIGURE,
  TELOBOROS_RX_FORMS,
  TELOBOROS_RX_MARKS,
  TELOBOROS_RX_ORNAMENTS,
  TELOBOROS_RX_PIECES,
  TELOBOROS_RX_REACTOR_GLOW,
  TELOBOROS_RX_SIZE,
  TELOBOROS_RX_TILE,
  TELOBOROS_RX_UNDERSUIT,
} from "./teloboros-rx-suit.ts";

/** S-Quasar's palette: water-blue and deep blue, violet crystals, gold edges,
 * white star light. No saturated red in anything that lights or flashes. */
export const TELOBOROS_PALETTE = Object.freeze({
  tones: [
    [104, 204, 255],
    [178, 120, 255],
    [255, 222, 150],
  ],
  rings: ["rgb(104 204 255)", "rgb(178 120 255)", "rgb(255 214 140)"],
  reactorMotes: ["rgb(150 226 255)", "rgb(196 150 255)", "rgb(255 226 160)"],
  lightArms: ["rgb(170 230 255)", "rgb(255 214 140)"],
  coreGlow: ["rgb(236 248 255 / 0.92)", "rgb(96 184 255 / 0.48)", "rgb(120 72 230 / 0)"],
  field: {
    ice: [0.42, 0.8, 1],
    pink: [0.7, 0.46, 1],
    white: [0.96, 0.98, 1],
    leads: [
      [0.5, 0.26],
      [0.34, 0.6],
      [0.66, 0.6],
    ],
  },
} as const satisfies NonNullable<RexonanceAssemblyConfig["palette"]>);

/** The nanite skin's alloy: deep-blue liquid steel with water-blue grain,
 * crossing at 60° like a crystal lattice, gold and star-white at its lip. */
export const TELOBOROS_SKIN_STYLE: NaniteSkinStyle = Object.freeze({
  steel: "rgb(10 26 66)",
  steelAlpha: 0.84,
  line: "rgb(120 214 255)",
  glint: [236, 246, 255] as const,
  motes: ["rgb(150 200 255)", "rgb(255 214 140)", "rgb(244 248 255)"] as const,
  streak: 5,
  triangles: true,
});

/** The chain's form after マックス and its light as it takes over. */
export const TELOBOROS_FORM_CHAIN = Object.freeze(["ultra"] as const);
export const TELOBOROS_FORM_TONES = Object.freeze({ ultra: "#c9b8ff" });

/** The scroll's change into ウルトラ is the stars gathering (owner,
 * 2026-12-03: 「ウルトラへは宇宙の星々が集合する様なかっこいい壮大なエフェクトで」),
 * drawn in the scene's own canvas (src/lib/teloboros-ultra-stars.ts). */
const baseSkinGeneration = createNaniteSkinGeneration({
  style: TELOBOROS_SKIN_STYLE,
  beats: ASSEMBLY_BEATS,
  isManualPose: (context) => Boolean(context.canvas?.closest?.('.tb-assembly[data-mode="manual"]')),
});

export const teloborosSkinGeneration = Object.freeze({
  overlay: false as const,
  *prepare(input: Parameters<typeof baseSkinGeneration.prepare>[0]) {
    const layer = yield* baseSkinGeneration.prepare(input);
    if (!layer) return null;
    let change: ReturnType<typeof createUltraFormStars> | null = null;
    let direct: ReturnType<typeof createUltraAssembly> | null = null;
    const selectedForm = {
      key: "ultra",
      draw(...args: Parameters<ReturnType<typeof createUltraAssembly>["draw"]>) {
        direct ??= createUltraAssembly(input.document, input.size, input.core, input.coarse);
        direct.draw(...args);
      },
    };
    const releaseSkin = layer.release;
    layer.form = (context, from, to, fromKey, toKey, u) => {
      if (toKey !== "ultra") return false;
      change ??= createUltraFormStars(input.document, input.size, input.core);
      return change.draw(context, from, to, fromKey, toKey, u);
    };
    layer.release = () => {
      direct?.dispose();
      direct = null;
      change?.dispose();
      change = null;
      releaseSkin();
    };
    return Object.assign(layer, { selectedForm });
  },
});

export const teloborosEntrySkinGeneration = Object.freeze({
  overlay: false as const,
  *prepare(input: Parameters<NonNullable<RexonanceAssemblyConfig["generation"]>["prepare"]>[0]) {
    const layer = yield* teloborosSkinGeneration.prepare(input);
    if (!layer) return null;
    // Closing a route while the mask is preparing also releases the already
    // completed skin, which the shared engine has not taken ownership of yet.
    let transferred = false;
    try {
      const wearer = yield* prepareTeloborosEntryUndersuit(
        input.document, input.undersuit, input.unlit, input.size, layer.field, input.atlas,
      );
      const release = layer.release;
      const fitted = Object.assign(layer, {
        undersuitAt: wearer.undersuitAt,
        release() {
          wearer.release();
          release();
        },
      });
      transferred = true;
      return fitted;
    } finally {
      if (!transferred) layer.release();
    }
  },
});

export function teloborosAssemblyConfig(): RexonanceAssemblyConfig {
  return {
    figure: TELOBOROS_RX_FIGURE,
    undersuit: TELOBOROS_RX_UNDERSUIT,
    size: TELOBOROS_RX_SIZE,
    maskTile: TELOBOROS_RX_TILE,
    pieces: TELOBOROS_RX_PIECES.map(({ id, group, x, y, w, h, seat, tiles, ax, ay }) => ({
      id,
      group,
      x,
      y,
      w,
      h,
      seat,
      tiles,
      ax,
      ay,
      // The driver is on the body, finished, from the first frame.
      preset: TELOBOROS_RX_DRIVER.includes(id),
    })),
    ornaments: TELOBOROS_RX_ORNAMENTS,
    core: TELOBOROS_RX_MARKS.core,
    visor: TELOBOROS_RX_MARKS.visor,
    glow: TELOBOROS_RX_FACE_GLOW,
    reactorGlow: TELOBOROS_RX_REACTOR_GLOW,
    reactorRadius: 0,
    // The engine's own fire kindles forest green (Rexonance's). S-Quasar's
    // fire is its own copy (src/lib/teloboros-suit-flame.js: deep blue from
    // the first lick, the same water-blue burst), drawn on the same phases by
    // its surge layer (src/components/teloboros-saga/teloboros-suit-surge.ts).
    fire: false,
    driverFront: true,
    atlas: TELOBOROS_RX_ATLAS.src,
    palette: TELOBOROS_PALETTE,
    generation: teloborosSkinGeneration,
    forms: {
      chain: TELOBOROS_FORM_CHAIN,
      tones: TELOBOROS_FORM_TONES,
      ...TELOBOROS_RX_FORMS,
    },
  };
}

/** Mounts the engine on `host` (an element holding .rzn-frame > canvas.rzn-canvas,
 * .rzn-under and .rzn-driver-standin) on an exact playhead. The host's
 * data-form ("standard" = マックス, "ultra") chooses the end. Returns the
 * disposer; `rexonance:assembly-frame` on the host asks for a redraw. */
export function mountTeloborosRxEngine(
  host: HTMLElement,
  progress: () => number,
  environment: typeof globalThis = window,
  options: { entry?: boolean } = {},
): () => void {
  const dispose = mountRexonanceAssembly(
    host,
    {
      ...teloborosAssemblyConfig(),
      progress,
      directProgress: true,
      // Under the route cover the entry prepares in back-to-back tasks; the
      // page's section prepares in bounded idle slices before the scroll.
      ...(options.entry ? { eager: true, generation: teloborosEntrySkinGeneration } : { prewarm: true }),
    },
    environment,
  );
  host.dispatchEvent(new Event("rexonance:assembly-wake"));
  return dispose;
}
