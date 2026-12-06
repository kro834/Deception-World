import {
  TELOBOROS_RX_DRIVER_STANDIN,
  TELOBOROS_RX_FACE_GLOW,
  TELOBOROS_RX_FIGURE,
  TELOBOROS_RX_MARKS,
  TELOBOROS_RX_SIZE,
  TELOBOROS_RX_TILE,
  TELOBOROS_RX_UNDERSUIT,
} from "../../lib/teloboros-rx-suit.ts";
import {
  SURGE_BEATS,
  SURGE_GROUPS,
  SurgeEngine,
  createSurgeFrame,
  releaseSurgeKit,
  scrollFits,
  scrollLocks,
  scrollPieceWindows,
  scrollSurgeFrame,
  scrollWindows,
  surgeAnchors,
  surgeKit,
  surgeLive,
  surgePieces,
  surgeTier,
} from "../../lib/teloboros-suit-surge.ts";
import { REXONANCE_SCROLL_FLAME } from "../../lib/rexonance-field/field-clock.js";
import { NANITE_FIRE_PHASES, naniteFlameEnvelope } from "../../lib/rexonance-ignition.js";
import {
  drawBodyFlame,
  drawNaniteFlame,
  prepareBodyFlame,
  warmNaniteFlame,
} from "../../lib/teloboros-suit-flame.js";
import type {
  CrescendoArt,
  CrescendoEngine,
  CrescendoFrame,
  CrescendoTier,
} from "../../lib/teloboros-suit-crescendo.ts";
import type { SkinCells, SkinField, SkinFrame, SkinRenderer } from "../../lib/teloboros-suit-skin.ts";
import { TELOBOROS_SKIN_REACH } from "../../lib/teloboros-suit-skin-marks.ts";
import type { TeloborosScrollSwarm } from "../../lib/teloboros-scroll-swarm.ts";

/* S-QUASAR SURGE LAYER — S-Quasar's own copy of the surge parts of Rexonance's
   layer component (owner, 2026-12-03: 「レクソナンスのアニメーションに使われて
   いるコードや機能をコピーしてエスクエーサーに流用する」).

   COPIED FROM src/components/rexonance-saga/rexonance-suit-surge.tsx AT
   COMMIT 3a1419f6 (1283 lines): the canvases and their bleed past the
   figure (BLEED), the crescendo's on-demand mount with its lines taken from
   the art in idle time (mountCrescendo, paintSuit), and the scroll layer's
   frame (the surge's frame, its draw, the crescendo's pass over the same two
   canvases). A copy, not a share: Rexonance's file is untouched; a later fix
   there is ported here by hand.

   What is S-Quasar's:
   - one layer for both scenes. The page's #assembly and the route entry
     play the same engine on an exact playhead (teloboros-rx-engine.ts), so
     this layer has no frame loop of its own: the scene that owns the
     playhead calls `draw(progress, ms)` with each frame it asks of the
     engine. It therefore pauses with its scene (offscreen, hidden tab), and
     the same playhead always draws the same frame — forward, back, at rest,
     under the close-up;
   - the two clocks are the scene's `msAt` (the time its playhead reaches a
     progress): the page's play length, the entry's suit clock
     (teloboros-entry.ts: 0 / 330 / 650 / 1300, the helmet at 1890);
   - the ignition: the engine's own fire is off for S-Quasar (`fire: false`)
     and this layer draws S-Quasar's copy of it (teloboros-suit-flame.js) on
     the same phases and the same closed-form clock — behind the body on the
     back canvas, over it and on the core on the front one — in S-Quasar's
     deep blue from its first lick;
   - the completion's large light is held back where another is due within
     the second: when the chain's ウルトラ follows (its gathering stars are
     that light), and when the reader scrubs back and forth over it.

   Round 2 (owner, 2026-12-04; from the same source file AT COMMIT 5012090e:
   its mountSkin and the skin's part of its scroll frame): on the page's
   #assembly the armour grows as the skin, S-Quasar's copy of Rexonance's
   WebGL skin (teloboros-suit-skin.ts), on a figure-sized canvas over the
   engine's, which stands down (its opacity, never its clock) while the skin
   grows and is whole again under it before it fades. The skin's chunk and
   its field are fetched by the page's scene only (`skin: true`), in full
   motion; without WebGL, or if anything is late or fails, the engine's own
   nanite skin plays as before. While the skin is live the surge's scans,
   swarm and locks are timed by the skin's own reach over each plate
   (teloboros-suit-skin-marks.ts), so they meet the front they belong to.

   Not carried over (Rexonance's own): the entry's seat cells and camera,
   the form burst. S-Quasar's change of form is the gathering stars
   (teloboros-ultra-stars.ts).

   Decorative: aria-hidden canvases that never take input. Full motion only:
   the still tiers never mount it. */

/** The canvases bleed past the figure's box (the art's own 2 : 3): room for
 * the fire's licks, the satellites, the shells. (Less than the source's
 * entry canvases, 1.8 × 1.28: S-Quasar's fire is drawn on these two, where
 * the engine drew its own inside the figure's box, and every pixel of
 * bleed is fire to shade and a larger surface to composite.) */
const BLEED = { left: 0.16, top: 0.1, width: 1.32, height: 1.18 };

type CrescendoLib = typeof import("../../lib/teloboros-suit-crescendo.ts");
type Crescendo = { lib: CrescendoLib; engine: CrescendoEngine; frame: CrescendoFrame };

/* What every mount of the layer shares, made once — on intent and in idle
   time where it can be — and released a while after the last layer using it
   has gone:
   - the armour's silhouette for the scans' cut: the finished figure,
     decoded ahead (image.decode()), so no frame decodes it. (A half-size
     canvas copy was tried: in the iOS Simulator, cutting to a canvas made
     more long frames in a fling than cutting to the decoded picture.)
   - the armour's lines for the crescendo, taken from the same figure (the
     entry never takes them under the cover: it uses a set made before, or
     none);
   - the two engines' sprites (their kits): with them made ahead, a mount
     under the route cover creates no canvas but the layer's own two. */
type Shared = {
  users: number;
  release: number;
  silhouette: HTMLImageElement | null;
  art: CrescendoArt | null;
  edge: number;
};
const shared: Shared = { users: 0, release: 0, silhouette: null, art: null, edge: 0 };
/** The crescendo's chunk, once it is in (for its kit's release). */
let crescendoLib: CrescendoLib | null = null;
const SHARED_KEEP_MS = 20_000;

const picture = (source: string) =>
  new Promise<HTMLImageElement | null>((resolve) => {
    const image = new Image();
    image.decoding = "async";
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = source;
  });

const idle = () =>
  new Promise<void>((resolve) => {
    if (typeof window.requestIdleCallback === "function")
      window.requestIdleCallback(() => resolve(), { timeout: 600 });
    else window.setTimeout(resolve, 120);
  });

/* The fire's body field is taken from the undersuit's own silhouette (as the
   engine took it for its own fire). One picture of it is shared by every
   mount: the fire module keeps the field of the picture it was last given,
   so a field made on intent (in idle time) is still there when the entry
   mounts — no pixel work under the cover then. */
let sharedUnder: HTMLImageElement | null = null;
let underLoad: Promise<HTMLImageElement | null> | null = null;
const undersuit = () =>
  (underLoad ??= picture(TELOBOROS_RX_UNDERSUIT).then((image) => {
    sharedUnder = image;
    if (!image) underLoad = null;
    return image;
  }));

type Suit = ReturnType<typeof makeSuit>;
let SUIT: Suit | null = null;
/** The crescendo's suit (the landmarks, the plates, each group's region):
 * the same for every mount, so made once. */
const suitOf = () => (SUIT ??= makeSuit());
const makeSuit = () => {
  const anchors = surgeAnchors();
  const pieces = surgePieces();
  const plates = new Float32Array(pieces.length * 6);
  pieces.forEach((piece, n) => {
    // The glint sits on the plate itself (its centre), not on its seam.
    plates.set([piece.x + piece.w / 2, piece.y + piece.h / 2, piece.x, piece.y, piece.w, piece.h], n * 6);
  });
  // Each group's own plates as one region: its lines light only there.
  const regions = SURGE_GROUPS.map((_, g) => {
    if (typeof Path2D !== "function") return null;
    const region = new Path2D();
    for (const piece of pieces) {
      if (piece.group !== g) continue;
      // (Texels side by side in a row are one rect: far fewer edges to
      // clip against, the same region.)
      const tiles = piece.tiles;
      for (let i = 0; i < tiles.length; ) {
        let run = 1;
        while (
          i + run * 3 < tiles.length &&
          tiles[i + run * 3 + 1] === tiles[i + 1] &&
          tiles[i + run * 3] === tiles[i] + run * TELOBOROS_RX_TILE
        )
          run += 1;
        region.rect(tiles[i], tiles[i + 1], run * TELOBOROS_RX_TILE, TELOBOROS_RX_TILE);
        i += run * 3;
      }
    }
    return region;
  });
  return {
    width: TELOBOROS_RX_SIZE.width,
    height: TELOBOROS_RX_SIZE.height,
    core: TELOBOROS_RX_MARKS.core,
    visor: TELOBOROS_RX_MARKS.visor,
    belt: TELOBOROS_RX_MARKS.belt,
    anchors,
    plates,
    regions,
  };
};

let figureLoad: Promise<HTMLImageElement | null> | null = null;
/** The finished figure (the owner's art in the suit's frame), decoded. */
const figure = () =>
  (figureLoad ??= picture(TELOBOROS_RX_FIGURE).then(async (image) => {
    if (!image) figureLoad = null;
    else await image.decode?.().catch(() => undefined);
    return image;
  }));

/** The armour's silhouette: the finished figure, decoded. */
function buildSilhouette(): Promise<HTMLImageElement | null> {
  if (shared.silhouette) return Promise.resolve(shared.silhouette);
  return figure().then((image) => {
    if (image) shared.silhouette = image;
    return image;
  });
}

let artBuild: Promise<CrescendoArt | null> | null = null;
/** Takes the armour's lines from the finished figure, in idle time. */
function buildArt(lib: CrescendoLib, tier: CrescendoTier): Promise<CrescendoArt | null> {
  if (shared.art && shared.edge === tier.edge) return Promise.resolve(shared.art);
  artBuild ??= (async () => {
    const image = await figure();
    if (!image) return null;
    await idle();
    // Never under the route cover (a touch's intent is only a moment ahead
    // of its press): the entry then plays without the lines, and the page
    // takes them once the cover has gone.
    if (covered()) return null;
    const art = lib.buildCrescendoArt(tier, suitOf(), (context, w, h) => {
      context.drawImage(image, 0, 0, w, h);
      return true;
    });
    if (!art) return null;
    releaseArt();
    shared.art = art;
    shared.edge = tier.edge;
    return art;
  })()
    .catch(() => null)
    .finally(() => {
      artBuild = null;
    });
  return artBuild;
}

const zero = (image: CanvasImageSource | null) => {
  if (image && "width" in image && "getContext" in image) image.width = image.height = 0;
};
const releaseArt = () => {
  zero(shared.art?.edge ?? null);
  zero(shared.art?.rim ?? null);
  shared.art = null;
  shared.edge = 0;
};

const hold = () => {
  shared.users += 1;
  if (shared.release) window.clearTimeout(shared.release);
  shared.release = 0;
};

const drop = () => {
  shared.users -= 1;
  if (shared.users > 0 || shared.release) return;
  shared.release = window.setTimeout(() => {
    shared.release = 0;
    if (shared.users > 0) return;
    releaseArt();
    shared.silhouette = null;
    figureLoad = null;
    releaseSurgeKit();
    crescendoLib?.releaseCrescendoKit();
  }, SHARED_KEEP_MS);
};

/** Whether the route cover is up (or on its way). */
const covered = () => Boolean(document.documentElement.dataset.routeCover);

/** Ahead of an entry (the gate's intent warm-up): what the entry would
 * otherwise make — the silhouette, the crescendo's chunk and the armour's
 * lines, both kits, the fire's tables and its body field. Only ahead: the
 * gate also calls this on the press itself, and a touch's intent is only a
 * moment before it, so whatever is not made by the time the cover is up is
 * left to the layer's mount — which runs once the suit clock has started,
 * where its work overlaps the play instead of holding the clock back. */
export function warmTeloborosSurge() {
  if (typeof window === "undefined") return;
  // (The still tiers have no entry suit-up to warm.)
  if (document.documentElement.dataset.worldEffects === "economy") return;
  if (globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  // Kept for the entry about to play (and released if none does).
  hold();
  const builds: Promise<unknown>[] = [
    buildSilhouette(),
    idle().then(() => {
      if (covered()) return;
      surgeKit();
      suitOf();
    }),
  ];
  builds.push(
    import("../../lib/teloboros-suit-crescendo.ts").then(
      (lib) => {
        crescendoLib = lib;
        const tier = lib.crescendoTier();
        if (!tier || covered()) return null;
        lib.crescendoKit();
        return tier.edge ? buildArt(lib, tier) : null;
      },
      () => null,
    ),
  );
  void Promise.all(builds).then(drop, drop);
  // The fire's body field, then its tables (its noise and its glows). In
  // that order: warmed without a field, the fire first builds one from its
  // authored silhouette (Rexonance's body in Rexonance's frame), only for the
  // undersuit's to replace it.
  void undersuit().then(async (image) => {
    await idle();
    if (covered()) return;
    if (image) prepareBodyFlame(image, TELOBOROS_RX_SIZE, window);
    void warmNaniteFlame(window);
  });
}

export type TeloborosSurgeOptions = {
  /** The scene's clock: the time (ms) its playhead reaches a progress. */
  msAt: (progress: number) => number;
  /** How long before the light the charge builds (ms on that clock). */
  chargeMs: number;
  /** The completion's speed on that clock (teloboros-suit-crescendo.ts). */
  pace: "entry" | "scroll";
  /** Whether the armour's lines may be taken from the art here (never under
   * the route cover: the entry uses a set made before, or none). */
  buildArt: boolean;
  /** Something of the layer arrived after its first frame (the crescendo,
   * the lines): the scene draws its playhead again. */
  onChange?: () => void;
  /** The armour grows as the WebGL skin (the page's scene only: its frame
   * holds a canvas.tbs-skin after the engine's canvas). */
  skin?: boolean;
  /** The fire's cooled fragments return as flocks that dock along the
   * plates' edges (teloboros-scroll-swarm.ts; the page's scene only). */
  flocks?: boolean;
};

export type TeloborosSurgeLayer = {
  /** The layer at engine progress `q`; `ms` is the scene's clock there
   * (default `msAt(q)`; the entry passes its own suit clock). `presence`
   * (0–1, default 1) is the surge's own over the engine: the entry holds it
   * at 0 while the engine is still preparing under the cover — only the
   * fire is drawn then — and brings it up once the engine is live. */
  draw(q: number, ms?: number, presence?: number): void;
  /** The figure's box changed. */
  resize(): void;
  clear(): void;
  /** The layer's last frame goes out over `ms` (opacity, on the
   * compositor): the entry's cover lifting over the completion. */
  fade(ms: number): void;
  /** The layer comes up over `ms` (opacity, on the compositor): one that
   * joined a scene already under way. */
  appear(ms: number): void;
  /** The leave (the source's retract; the one play on a clock of its own,
   * about 1.6 s): over the finished マックス, with the skin in hand, the
   * build's reverse plays on the skin's canvas — the lights out, the face
   * open, the helmet down, the armour drawn back to the core — and `end`
   * is called with true when the bare body stands. A scene frame at
   * another playhead calls it off (`end(false)`). False, and nothing
   * played, where it cannot (no skin, another form's art at the end). */
  leave(end: (completed: boolean) => void): boolean;
  cancelLeave(): void;
  dispose(): void;
};

/* -- the skin (S-Quasar's copy of the source's mountSkin) -- */
type SkinLib = typeof import("../../lib/teloboros-suit-skin.ts");
type Skin = {
  lib: SkinLib;
  renderer: SkinRenderer;
  field: SkinField;
  frame: SkinFrame;
  ratio: number;
  /** The cells the front takes in from the air (SkinCells). */
  cells: SkinCells;
};
/** The surge canvases' reach about the core, as the cells' bounds. */
const CELL_BOUNDS = new Float32Array(4);
const cellBounds = (layers: { reachX: number; reachUp: number; reachDown: number }) => {
  const [x, y] = TELOBOROS_RX_MARKS.core;
  CELL_BOUNDS[0] = x - layers.reachX;
  CELL_BOUNDS[1] = y - layers.reachUp;
  CELL_BOUNDS[2] = x + layers.reachX;
  CELL_BOUNDS[3] = y + layers.reachDown;
  return CELL_BOUNDS;
};
/** The reactor's disc (the quasar core's own outline), figure px. */
const REACTOR_DISC = 42;
/** The eyes' box, from their outline. */
const EYES = (() => {
  const xs = TELOBOROS_RX_FACE_GLOW.map(([x]) => x);
  const ys = TELOBOROS_RX_FACE_GLOW.map(([, y]) => y);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] as const;
})();
/** Loads the skin for a canvas (the page's scene: the engine's canvas also
 * carries the undersuit and the driver, so the skin draws them itself while
 * that canvas stands down). Returns its canceller. */
function mountSkin(canvas: HTMLCanvasElement, ready: (skin: Skin | null) => void, lost: () => void) {
  let cancelled = false;
  let renderer: SkinRenderer | null = null;
  void (async (): Promise<Skin | null> => {
    const lib = await import("../../lib/teloboros-suit-skin.ts");
    const budget = lib.skinBudget();
    if (cancelled || !budget) return null;
    const [art, fieldPicture, under, driver] = await Promise.all([
      figure(),
      picture(lib.TELOBOROS_SKIN_FIELD),
      undersuit(),
      picture(TELOBOROS_RX_DRIVER_STANDIN),
    ]);
    if (cancelled || !art || !fieldPicture || !driver || !under) return null;
    const { width, height } = TELOBOROS_RX_SIZE;
    // The field's pixels, for the droplets' and the flocks' samples.
    const scratch = document.createElement("canvas");
    scratch.width = fieldPicture.naturalWidth;
    scratch.height = fieldPicture.naturalHeight;
    const base = document.createElement("canvas");
    let field: SkinField;
    try {
      const context = scratch.getContext("2d", { willReadFrequently: true });
      if (!context) return null;
      context.drawImage(fieldPicture, 0, 0);
      const pixels = context.getImageData(0, 0, scratch.width, scratch.height);
      // A driver cell already belongs to the finished belt: no target there.
      context.clearRect(0, 0, scratch.width, scratch.height);
      context.drawImage(driver, 0, 0, scratch.width, scratch.height);
      const driverMask = context.getImageData(0, 0, scratch.width, scratch.height).data;
      for (let i = 3; i < driverMask.length; i += 4) if (driverMask[i]) pixels.data[i - 1] = 0;
      field = lib.skinSamples(pixels.data, scratch.width, scratch.height, budget.samples);
      // The base carries the belt: its own silhouette shows through the shell.
      scratch.width = art.naturalWidth;
      scratch.height = art.naturalHeight;
      context.drawImage(art, 0, 0);
      context.globalCompositeOperation = "destination-out";
      context.drawImage(driver, 0, 0, scratch.width, scratch.height);
      base.width = width;
      base.height = height;
      const paint = base.getContext("2d");
      paint?.drawImage(under, 0, 0, width, height);
      paint?.drawImage(driver, 0, 0, width, height);
      // A breath between the pixel work and the shader's compile.
      await new Promise((resolve) => window.setTimeout(resolve, 0));
      if (cancelled) return null;
      renderer = lib.SkinRenderer.create(
        canvas,
        {
          art: scratch,
          base,
          field: fieldPicture,
          fieldSize: [field.w, field.h],
          eyes: EYES,
          reactor: [TELOBOROS_RX_MARKS.core[0], TELOBOROS_RX_MARKS.core[1], REACTOR_DISC],
          seat: null,
        },
        [width, height],
      );
    } finally {
      scratch.width = scratch.height = 0;
      base.width = base.height = 0;
    }
    if (!renderer) return null;
    if (cancelled) {
      renderer.dispose();
      renderer = null;
      return null;
    }
    canvas.addEventListener("webglcontextlost", lost, { once: true });
    return {
      lib,
      renderer,
      field,
      frame: lib.createSkinFrame(),
      ratio: budget.ratio,
      cells: new lib.SkinCells(
        budget.large,
        budget.fine,
        lib.buildSkinCellSheet((w, h) => {
          const sheet = document.createElement("canvas");
          sheet.width = w;
          sheet.height = h;
          return sheet;
        }),
        width / field.w,
        [width, height],
        undefined,
        TELOBOROS_RX_MARKS.visor,
      ),
    };
  })().then((skin) => { if (!cancelled) ready(skin); }, () => { if (!cancelled) ready(null); });
  return () => {
    cancelled = true;
    canvas.removeEventListener("webglcontextlost", lost);
    renderer?.dispose();
    renderer = null;
  };
}

/* The entry's two cuts, eased (critique, 2026-12-04). On its suit clock the
   fire's burst is only a few frames long, so the engulfing flame went from
   full to fragments in one frame; and the engine lights the finished art within
   a frame of the light. On the entry's pace only:
   - the fire's last whole moment (just before its burst) is held and decays
     over FIRE_TAIL_MS under the burst's fragments;
   - the lit art comes up over the unlit suit across LIT_RAMP_MS before the
     light, so the light itself is the last step of a rise, not all of it.
   Both are closed forms of the suit clock. */
const FIRE_TAIL_MS = 110;
const FIRE_RISE_MS = 34;
const LIT_RAMP_MS = 100;
const LIT_RAMP_GAIN = 0.8;
const ease = (x: number) => {
  const u = x < 0 ? 0 : x > 1 ? 1 : x;
  return u * u * (3 - 2 * u);
};

const presenceOf = (presence: number) => (presence < 0 ? 0 : presence > 1 ? 1 : presence);

/** The flocks' flight in the scene's progress (teloboros-scroll-swarm.ts:
 * from the fire's cooling fragments to the seal). */
const FLOCKS_FROM = REXONANCE_SCROLL_FLAME.start;
const FLOCKS_TO = 0.86;

/** A scrub that re-enters the completion within this long of its last large
 * light plays it without that light (the flash rule: one a second). */
const BLOOM_GAP_MS = 1000;
/** The completion's large light lasts this long of its own play (ms). */
const BLOOM_MS = 1080;

/** Mounts the layer on an engine host (an element holding .rzn-frame with
 * canvas.tbs-surge.is-back before the engine's pictures and
 * canvas.tbs-surge.is-front after its canvas). Null where it cannot draw. */
export function mountTeloborosSurge(
  host: HTMLElement,
  options: TeloborosSurgeOptions,
): TeloborosSurgeLayer | null {
  const frameBox = host.querySelector<HTMLElement>(".rzn-frame");
  const back = frameBox?.querySelector<HTMLCanvasElement>("canvas.tbs-surge.is-back");
  const front = frameBox?.querySelector<HTMLCanvasElement>("canvas.tbs-surge.is-front");
  if (!frameBox || !back || !front) return null;
  const driverPicture = frameBox.querySelector<HTMLImageElement>(".rzn-driver-standin");
  if (typeof back.getContext !== "function" || !back.getContext("2d") || !front.getContext("2d")) return null;
  for (const canvas of [back, front])
    Object.assign(canvas.style, {
      position: "absolute",
      pointerEvents: "none",
      left: `${-BLEED.left * 100}%`,
      top: `${-BLEED.top * 100}%`,
      width: `${BLEED.width * 100}%`,
      height: `${BLEED.height * 100}%`,
      // (The engine's own canvases are laid by their sheets; these are not
      // theirs.)
      maxWidth: "none",
      opacity: "1",
    });
  const tier = surgeTier();
  let engine: SurgeEngine | null = new SurgeEngine(back, front, tier);
  const frame = createSurgeFrame();
  // The cascade on the scene's clock: the engine's own (its nanite skin's),
  // and, once the WebGL skin is live, that skin's reach over each plate.
  const toMs = (values: Float32Array) => Float64Array.from(values, (at) => (at >= 0 ? options.msAt(at) : -1));
  const timingOf = (pieceWindows: Float32Array) => ({
    pieceWindows,
    windows: scrollWindows(pieceWindows),
    lockMs: toMs(scrollLocks(pieceWindows)),
    fitMs: toMs(scrollFits(pieceWindows)),
  });
  const classicTiming = timingOf(scrollPieceWindows());
  let skinTiming: typeof classicTiming | null = null;
  const finalMs = options.msAt(SURGE_BEATS.light);
  // The entry's fire: on its clock the burst (the shell torn open into
  // fragments) is a few frames long, and the engulfing flame was gone in one
  // of them. Its last whole moment, just before the burst, is held and goes
  // out under the burst's own fragments.
  const eased = options.pace === "entry";
  const fireHoldPhase = NANITE_FIRE_PHASES.burstStart - 0.002;
  const fireHoldQ = REXONANCE_SCROLL_FLAME.start + fireHoldPhase * REXONANCE_SCROLL_FLAME.span;
  const fireOutMs = options.msAt(
    REXONANCE_SCROLL_FLAME.start + NANITE_FIRE_PHASES.burstStart * REXONANCE_SCROLL_FLAME.span,
  );
  const fireHold = eased ? naniteFlameEnvelope(fireHoldPhase) : 0;
  // The skin, on demand (the page's scene, full motion).
  const skinCanvas = options.skin ? frameBox.querySelector<HTMLCanvasElement>("canvas.tbs-skin") : null;
  const classicLayers = options.skin
    ? frameBox.querySelectorAll<HTMLElement>(":scope > :is(.rzn-canvas, .rzn-field)")
    : null;
  let skin: Skin | null = null;
  let skinShown = false;
  let classicShown = "";
  const showClassic = (value: number) => {
    const next = value >= 0.999 ? "" : value.toFixed(3);
    if (next === classicShown || !classicLayers) return;
    classicShown = next;
    for (const element of classicLayers) {
      element.style.opacity = next;
      element.style.transition = next ? "none" : "";
    }
  };
  let dropSkin = () => {};
  // The leave in play: its frame request, its start and who asked.
  let leaveRaf = 0;
  let leaveFrom = 0;
  let leaveEnd: ((completed: boolean) => void) | null = null;
  const endLeave = (completed: boolean) => {
    const end = leaveEnd;
    if (!end) return;
    leaveEnd = null;
    if (leaveRaf) cancelAnimationFrame(leaveRaf);
    leaveRaf = 0;
    skin?.cells.clear();
    end(completed);
  };
  // The flocks, on demand (the page's scene, full motion).
  let flocks: TeloborosScrollSwarm | null = null;
  let flocksSettled = !options.flocks;
  const bindFlocks = () => {
    if (!flocks || !skin) return;
    const { field, lib } = skin;
    flocks.bindSkin(field, (value, head) => lib.skinReach(lib.SKIN_SCROLL, value, head));
  };
  let crescendo: Crescendo | null = null;
  let gone = false;
  hold();
  let size = "";
  // The completion's large light: where the playhead last was against it,
  // and the wall time it last showed.
  let inBloom = false;
  let bloomGain = 1;
  let bloomAt = -Infinity;
  // "ready": nothing of the layer is still on its way (the crescendo, the
  // armour's lines, the silhouette, the fire's body field) — the playhead's
  // frame is final.
  let crescendoSettled = false;
  let skinSettled = !options.skin;
  let figureSettled = false;
  let fireSettled = false;
  let pendingArt = false;
  const arrived = () => {
    if (gone) return;
    host.dataset.tbsSurge =
      crescendoSettled && skinSettled && flocksSettled && figureSettled && fireSettled && !pendingArt
        ? "ready"
        : "live";
    options.onChange?.();
  };
  const takeArt = (art: CrescendoArt | null) => {
    pendingArt = false;
    if (!gone && art && crescendo) crescendo.engine.setArt(art);
    arrived();
  };
  host.dataset.tbsSurge = "live";
  // The fire's body field, from the undersuit's own silhouette: already
  // there if it was made on intent, else made once its picture is in.
  const prepareFire = (image: HTMLImageElement | null) => {
    fireSettled = true;
    if (!gone && image?.naturalWidth) prepareBodyFlame(image, TELOBOROS_RX_SIZE, window);
    // (Its tables after its field: warmed without one, the fire builds a
    // field from its authored silhouette first, only to be replaced.)
    if (!gone) void warmNaniteFlame(window);
    arrived();
  };
  // The armour's silhouette for the scans: there already if it was made on
  // intent, else once the figure is decoded (there are no scans until it is).
  const takeSilhouette = (silhouette: HTMLImageElement | null) => {
    figureSettled = true;
    if (!gone && engine && silhouette) engine.silhouette = silhouette;
    arrived();
  };
  if (shared.silhouette) takeSilhouette(shared.silhouette);
  else void buildSilhouette().then(takeSilhouette);
  if (sharedUnder) prepareFire(sharedUnder);
  else void undersuit().then(prepareFire);
  // The crescendo's chunk, on demand; until it arrives (or if it never
  // does) the surge plays without it.
  void import("../../lib/teloboros-suit-crescendo.ts").then(
    (lib) => {
      crescendoLib = lib;
      const budget = lib.crescendoTier();
      if (gone || !engine) return;
      crescendoSettled = true;
      if (!budget) return arrived();
      crescendo = {
        lib,
        engine: new lib.CrescendoEngine(suitOf(), budget),
        frame: lib.createCrescendoFrame(SURGE_GROUPS.length, surgePieces().length),
      };
      if (!budget.edge) return arrived();
      if (shared.art && shared.edge === budget.edge) return takeArt(shared.art);
      if (!options.buildArt) return arrived();
      pendingArt = true;
      arrived();
      void buildArt(lib, budget).then(takeArt);
    },
    () => {
      crescendoSettled = true;
      arrived();
    },
  );

  if (skinCanvas) {
    Object.assign(skinCanvas.style, {
      position: "absolute",
      pointerEvents: "none",
      left: "0",
      top: "0",
      width: "100%",
      height: "100%",
      maxWidth: "none",
    });
    dropSkin = mountSkin(skinCanvas, (made) => {
      if (gone) return;
      skinSettled = true;
      if (!made) return arrived();
      const { lib } = made;
      const pieces = surgePieces();
      const reach = new Float32Array(pieces.length * 2);
      pieces.forEach((piece, n) => {
        const [lo, hi, head] = TELOBOROS_SKIN_REACH[piece.id] ?? [0, 1, 0];
        const from = lib.skinReach(lib.SKIN_SCROLL, lo, head === 1);
        // (Set a few bands behind the lip: the plate is armour then.)
        const to = lib.skinReach(lib.SKIN_SCROLL, hi + lib.SKIN_BAND * 3, head === 1);
        reach[n * 2] = from;
        reach[n * 2 + 1] = Math.max(from + 0.01, to);
      });
      skinTiming = timingOf(reach);
      skin = made;
      bindFlocks();
      host.dataset.tbsSkin = "live";
      arrived();
    }, () => {
      if (gone) return;
      delete host.dataset.tbsSkin;
      skinShown = false;
      // A paused scene will not get another animation frame by itself.
      // Restore the classic image now, then redraw at the current playhead.
      showClassic(1);
      endLeave(false);
      arrived();
    });
  } else if (options.skin) skinSettled = true;

  if (options.flocks)
    void import("../../lib/teloboros-scroll-swarm.ts").then(
      ({ TeloborosScrollSwarm }) => {
        flocksSettled = true;
        if (gone) return;
        flocks = new TeloborosScrollSwarm(tier.name, surgePieces(), classicTiming.pieceWindows);
        bindFlocks();
        arrived();
      },
      () => {
        flocksSettled = true;
        arrived();
      },
    );

  /* -- draw passes: allocation-free from here -- */
  const measure = () => {
    if (size || !engine) return;
    const width = frameBox.clientWidth;
    const height = frameBox.clientHeight;
    if (!width || !height) return;
    size = "set";
    engine.resize({
      width: width * BLEED.width,
      height: height * BLEED.height,
      x: width * BLEED.left,
      y: height * BLEED.top,
      scale: width / TELOBOROS_RX_SIZE.width,
    });
  };
  let overlayCleared = false;
  const draw = (q: number, at?: number, presence = 1) => {
    if (gone || !engine) return;
    if (leaveEnd) {
      // The leave holds the canvases over the finished suit; the reader's
      // own move (a scrub, a scroll) calls it off and the scene is theirs.
      if (q >= 0.999) return;
      endLeave(false);
    }
    if (host.dataset.form === "ultra") {
      // The Ultra engine draws its own shell and stars. Drop the Max skin
      // and its overlays before they can cover the newly selected form.
      if (overlayCleared) return;
      overlayCleared = true;
      if (skinShown) {
        skinShown = false;
        skin?.renderer.clear();
      }
      showClassic(1);
      engine.clear();
      return;
    }
    overlayCleared = false;
    measure();
    if (!size) return;
    const ms = at === undefined ? options.msAt(q) : at;
    // The skin at this playhead (closed-form: it scrubs both ways; its
    // grain's clock is the playhead's own).
    const grown = skin && skinTiming && !skin.renderer.lost ? skin : null;
    const growing = grown ? grown.lib.skinFrame(grown.frame, grown.lib.SKIN_SCROLL, q) : null;
    if (grown && growing && growing.on) {
      const width = frameBox.clientWidth;
      grown.renderer.resize(
        width,
        (width * TELOBOROS_RX_SIZE.height) / TELOBOROS_RX_SIZE.width,
        globalThis.devicePixelRatio || 1,
        grown.ratio,
        1,
      );
      grown.renderer.render(growing, ms / 1000, 1);
      skinShown = true;
      showClassic(growing.classic);
    } else {
      if (skinShown) {
        skinShown = false;
        skin?.renderer.clear();
      }
      showClassic(1);
    }
    const { windows, pieceWindows, lockMs, fitMs } = grown && skinTiming ? skinTiming : classicTiming;
    scrollSurgeFrame(frame, q, ms, windows, pieceWindows, lockMs);
    engine.quiet = presence <= 0;
    frame.swarm *= presence < 1 ? Math.max(0, presence) : 1;
    const made = crescendo;
    let pass: CrescendoFrame | null = null;
    if (made) {
      pass = made.lib.clockCrescendoFrame(
        made.frame,
        ms,
        fitMs,
        lockMs,
        finalMs,
        options.chargeMs,
        options.pace === "entry" ? made.lib.CRESCENDO_ENTRY_PACE : made.lib.CRESCENDO_SCROLL_PACE,
      );
      const form = host.dataset.form;
      if (form !== undefined && form !== "standard") {
        // The chain's next form follows within the second, and its gathering
        // stars are the large light: the charge eases out, no completion.
        pass.finale = -1;
        if (ms >= finalMs) pass.charge = 1 - made.lib.smooth((ms - finalMs) / 160);
      } else {
        // One large light a second, however the playhead is scrubbed.
        const blooming = pass.finale >= 0 && pass.finale < BLOOM_MS;
        if (blooming && !inBloom) {
          const wall = performance.now();
          bloomGain = wall - bloomAt < BLOOM_GAP_MS ? 0 : 1;
          if (bloomGain) bloomAt = wall;
        }
        inBloom = blooming;
        pass.bloom = bloomGain;
      }
    }
    // The fire, on the engine's own phases (rexonance-resonance.js) and its
    // playhead clock.
    const flamePhase = (q - REXONANCE_SCROLL_FLAME.start) / REXONANCE_SCROLL_FLAME.span;
    const flame = naniteFlameEnvelope(flamePhase);
    // The skin's cells gather in the air before its front starts and none is
    // left after the light.
    const celled =
      grown !== null && q > grown.lib.SKIN_SCROLL.cells.from[0] - 0.01 && q < grown.lib.SKIN_SCROLL.light;
    // (The flocks fly from the fire's cooling to the last plate's seat.)
    const flocking = flocks !== null && q > FLOCKS_FROM && q < FLOCKS_TO;
    // The entry's eased cuts: the fire's decay, the lit art's rise.
    // (It comes up over the two frames in which the engulfing flame itself
    // goes — never added to it whole — and then goes out.)
    const tail =
      fireHold > 0 && ms >= fireOutMs && ms < fireOutMs + FIRE_RISE_MS / 2 + FIRE_TAIL_MS
        ? fireHold *
          ease((ms - fireOutMs) / FIRE_RISE_MS) *
          (1 - ease((ms - fireOutMs - FIRE_RISE_MS / 2) / FIRE_TAIL_MS))
        : 0;
    const shownForm = host.dataset.form;
    const lit =
      eased && (shownForm === undefined || shownForm === "standard") && ms >= finalMs - LIT_RAMP_MS && ms < finalMs + 40
        ? LIT_RAMP_GAIN * ease((ms - (finalMs - LIT_RAMP_MS)) / LIT_RAMP_MS) * presenceOf(presence)
        : 0;
    if (
      flame <= 0 &&
      tail <= 0 &&
      lit <= 0 &&
      !surgeLive(frame) &&
      !celled &&
      !flocking &&
      !(pass && made && made.lib.crescendoBusy(pass))
    ) {
      engine.clear();
      return;
    }
    engine.draw(frame);
    const layers = engine.layers();
    if (grown && growing && celled && layers) {
      // The cells the front takes in, then the droplets at its lip: both on
      // the playhead's own clock (the same playhead, the same frame).
      grown.cells.draw(
        layers.back,
        layers.front,
        grown.field,
        grown.lib.SKIN_SCROLL,
        q,
        ms,
        layers.scale,
        grown.renderer.hex,
        cellBounds(layers),
        1,
        1,
        layers.ratio,
      );
      if (growing.shell)
        grown.lib.drawSkinDroplets(
          layers.front,
          grown.field,
          growing,
          TELOBOROS_RX_SIZE.width / grown.field.w,
          ms,
          1 / Math.max(0.05, layers.scale * layers.ratio),
        );
      layers.back.globalCompositeOperation = "source-over";
      layers.front.globalCompositeOperation = "source-over";
    }
    if (tail > 0 && layers) {
      // The fire's last whole moment, held and going out under the burst.
      const clock = fireHoldQ * 12 + (ms - fireOutMs) * 0.004;
      drawBodyFlame(layers.back, TELOBOROS_RX_SIZE, tail, clock, 1, "back", fireHoldPhase, 0);
      drawBodyFlame(layers.front, TELOBOROS_RX_SIZE, tail, clock, 1, "front", fireHoldPhase, 0);
    }
    if (flame > 0 && layers) {
      const clock = q * 12;
      drawBodyFlame(layers.back, TELOBOROS_RX_SIZE, flame, clock, 1, "back", flamePhase, 0);
      drawNaniteFlame(layers.front, TELOBOROS_RX_MARKS.core, flame, clock, 1, 0);
      drawBodyFlame(layers.front, TELOBOROS_RX_SIZE, flame, clock, 1, "front", flamePhase, 0);
    }
    if (lit > 0 && layers && engine.silhouette) {
      // The finished art over the unlit suit, rising to the light.
      layers.front.globalCompositeOperation = "source-over";
      layers.front.globalAlpha = lit;
      layers.front.drawImage(engine.silhouette, 0, 0, TELOBOROS_RX_SIZE.width, TELOBOROS_RX_SIZE.height);
      layers.front.globalAlpha = 1;
    }
    if (pass && made && layers) made.engine.draw(layers, pass);
    if (flocks && flocking && layers) {
      flocks.draw(layers.back, layers.front, q, grown !== null, layers.scale, presence, layers.ratio);
      layers.back.globalCompositeOperation = "source-over";
      layers.front.globalCompositeOperation = "source-over";
    }
    // The same finished driver's alpha is a holdout in the foreground
    // effects. The visible belt stays anchored even under the flame front.
    if (layers && q < SURGE_BEATS.light && driverPicture?.complete && driverPicture.naturalWidth > 0) {
      layers.front.globalCompositeOperation = "destination-out";
      layers.front.globalAlpha = .86;
      layers.front.drawImage(driverPicture, 0, 0, TELOBOROS_RX_SIZE.width, TELOBOROS_RX_SIZE.height);
      layers.front.globalAlpha = 1;
      layers.front.globalCompositeOperation = "source-over";
    }
  };
  /* -- end of the draw passes -- */

  // The leave's own frames (the one clock of its own: wall time, about
  // 1.6 s). Nothing is allocated in one of them either.
  const leaveTick = (now: number) => {
    leaveRaf = 0;
    const grown = skin;
    if (gone || !engine || !leaveEnd || !grown || grown.renderer.lost) return endLeave(true);
    const ms = now - leaveFrom;
    const leaving = grown.lib.skinRetractFrame(grown.frame, ms);
    const width = frameBox.clientWidth;
    grown.renderer.resize(
      width,
      (width * TELOBOROS_RX_SIZE.height) / TELOBOROS_RX_SIZE.width,
      globalThis.devicePixelRatio || 1,
      grown.ratio,
      1,
    );
    grown.renderer.render(leaving, now / 1000, 1);
    skinShown = true;
    showClassic(0);
    // The surge's own passes stand down; its canvases carry the cells the
    // retract sheds and the droplets drawn back to the core.
    engine.quiet = true;
    engine.draw(frame);
    const layers = engine.layers();
    if (layers) {
      grown.cells.draw(
        layers.back,
        layers.front,
        grown.field,
        null,
        ms,
        now,
        layers.scale,
        grown.renderer.hex,
        cellBounds(layers),
        1,
        1,
        layers.ratio,
      );
      if (leaving.shell)
        grown.lib.drawSkinDroplets(
          layers.front,
          grown.field,
          leaving,
          TELOBOROS_RX_SIZE.width / grown.field.w,
          now,
          1 / Math.max(0.05, layers.scale * layers.ratio),
        );
      layers.back.globalCompositeOperation = "source-over";
      layers.front.globalCompositeOperation = "source-over";
    }
    if (ms < grown.lib.SKIN_RETRACT_MS) leaveRaf = requestAnimationFrame(leaveTick);
    else endLeave(true);
  };

  return {
    draw,
    resize() {
      size = "";
    },
    clear() {
      engine?.clear();
    },
    appear(ms) {
      if (gone || typeof back.animate !== "function") return;
      for (const canvas of [back, front])
        canvas.animate([{ opacity: 0 }, { opacity: 1 }], { duration: Math.max(0, ms), easing: "ease-out" });
    },
    cancelLeave: () => endLeave(false),
    leave(end) {
      const form = host.dataset.form;
      if (gone || leaveEnd || !engine || !skin || !skinTiming || skin.renderer.lost) return false;
      if (form !== undefined && form !== "standard") return false;
      measure();
      if (!size) return false;
      leaveEnd = end;
      leaveFrom = performance.now();
      leaveRaf = requestAnimationFrame(leaveTick);
      return true;
    },
    fade(ms) {
      if (gone) return;
      back.style.transition = front.style.transition = `opacity ${Math.max(0, ms)}ms linear`;
      back.style.opacity = front.style.opacity = "0";
    },
    dispose() {
      if (gone) return;
      endLeave(false);
      gone = true;
      delete host.dataset.tbsSurge;
      delete host.dataset.tbsSkin;
      crescendo?.engine.dispose();
      crescendo = null;
      dropSkin();
      skin = null;
      flocks = null;
      showClassic(1);
      engine?.dispose();
      drop();
      engine = null;
      back.width = 0;
      back.height = 0;
      front.width = 0;
      front.height = 0;
    },
  };
}
