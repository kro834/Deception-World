import {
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
import { naniteFlameEnvelope } from "../../lib/rexonance-ignition.js";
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

   Not carried over (Rexonance's own): its WebGL skin and the skin's cells
   and retract, the scroll swarm, the entry's seat cells and camera, the form
   burst, the leave. S-Quasar's armour is the engine's nanite skin and its
   change of form is the gathering stars (teloboros-ultra-stars.ts).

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
  dispose(): void;
};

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
  // The cascade on the scene's clock.
  const pieceWindows = scrollPieceWindows();
  const windows = scrollWindows(pieceWindows);
  const toMs = (values: Float32Array) => Float64Array.from(values, (at) => (at >= 0 ? options.msAt(at) : -1));
  const lockMs = toMs(scrollLocks(pieceWindows));
  const fitMs = toMs(scrollFits(pieceWindows));
  const finalMs = options.msAt(SURGE_BEATS.light);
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
  let figureSettled = false;
  let fireSettled = false;
  let pendingArt = false;
  const arrived = () => {
    if (gone) return;
    host.dataset.tbsSurge =
      crescendoSettled && figureSettled && fireSettled && !pendingArt ? "ready" : "live";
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
  const draw = (q: number, at?: number, presence = 1) => {
    if (gone || !engine) return;
    measure();
    if (!size) return;
    const ms = at === undefined ? options.msAt(q) : at;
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
    if (flame <= 0 && !surgeLive(frame) && !(pass && made && made.lib.crescendoBusy(pass))) {
      engine.clear();
      return;
    }
    engine.draw(frame);
    const layers = engine.layers();
    if (flame > 0 && layers) {
      const clock = q * 12;
      drawBodyFlame(layers.back, TELOBOROS_RX_SIZE, flame, clock, 1, "back", flamePhase, 0);
      drawNaniteFlame(layers.front, TELOBOROS_RX_MARKS.core, flame, clock, 1, 0);
      drawBodyFlame(layers.front, TELOBOROS_RX_SIZE, flame, clock, 1, "front", flamePhase, 0);
    }
    if (pass && made && layers) made.engine.draw(layers, pass);
  };
  /* -- end of the draw passes -- */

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
    fade(ms) {
      if (gone) return;
      back.style.transition = front.style.transition = `opacity ${Math.max(0, ms)}ms linear`;
      back.style.opacity = front.style.opacity = "0";
    },
    dispose() {
      if (gone) return;
      gone = true;
      delete host.dataset.tbsSurge;
      crescendo?.engine.dispose();
      crescendo = null;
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
