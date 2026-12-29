import {
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type Ref,
  type SyntheticEvent,
} from "react";
import { Link, useRouter } from "@tanstack/react-router";
import { waitForVisualPaint } from "@/lib/visual-paint";
import { RotateCcw, SkipForward } from "lucide-react";
import {
  DREAM_CHAPTER_ENTER_ASSETS,
  SWEET_WAR_ENTER_ASSETS,
  WORLD_ENTER_ASSETS,
  ASSET_REQUEST_TIMEOUT_MS,
  assetsWarmed,
  preloadAssets,
  warmedSource,
} from "@/lib/asset-loader";
import { preloadOpeningDestinationStyles } from "@/lib/opening-destination-styles";
import {
  isColdOpeningLaunch,
  isStandaloneOpening,
  rememberOpeningCompletion,
  shouldResumeOpening,
} from "@/lib/opening-visit-state";
import stageShellCssUrl from "@/styles-stage-shell.css?url";
import {
  OPENING_LOGO_FINAL,
  OPENING_LOGO_FIRST,
  OPENING_LOGO_HEIGHT,
  OPENING_LOGO_SIZES,
  OPENING_LOGO_WIDTH,
} from "@/lib/opening-logo";
import { GuardedLink, useLoadGate } from "@/components/load-gate";
import { ScreeningEndedBadge } from "@/components/screening-ended";
import { SWEET_WAR_LOGO, SWEET_WAR_STATUS } from "@/lib/sweet-war";
import { prefersLightweightRendering } from "@/lib/rendering-profile";
import { Particles } from "./particles";
import { OPENING_BURN } from "./opening-timing";
import type { BurnRun, BurnStats } from "./opening-burn";

// OPENING_SEQUENCE_SECONDS in opening-timing.ts: the ice logo arrives, burns
// from 2.6 s, and the prism logo has cooled and taken over by about 6.1 s.
const SEQUENCE_MS = 7200;

// The burn and dive engines are loaded with import() in idle time, so the
// title's first paint does not carry WebGL code. A failed load is not kept:
// もう一度 or the next entry asks again, instead of the CSS fallbacks for the
// rest of the visit.
type BurnEngine = typeof import("./opening-burn");
type DiveEngine = typeof import("./opening-dive");
let burnEngine: Promise<BurnEngine> | null = null;
let diveEngine: Promise<DiveEngine> | null = null;
// A failed fetch stays failed in the browser's module map, so asking again
// with the plain import would fail without a request: after a failure the
// burn's chunk is taken through chunk-retry (once more at once under a fresh
// URL, and the module it brings is kept), as the dashboard's engines are.
const BURN_RETRY = { attempts: 2, delays: [0], timeoutMs: 0 } as const;
const importBurnEngine = () => import("./opening-burn");
let retriedBurnEngine: ((options?: typeof BURN_RETRY) => Promise<BurnEngine>) | null = null;
const loadBurnEngine = () =>
  (burnEngine ??= (
    retriedBurnEngine
      ? retriedBurnEngine(BURN_RETRY)
      : importBurnEngine().catch(async () => {
          const { keepRetriedImport } = await import("@/lib/chunk-retry.js");
          retriedBurnEngine ??= keepRetriedImport(importBurnEngine);
          return retriedBurnEngine(BURN_RETRY);
        })
  ).catch((error: unknown) => {
    burnEngine = null;
    throw error;
  }));
// The dive's module is shared with the handoff layer (opening-handoff.tsx),
// which runs what this title prepares: both import it under the same URL,
// and after a failed fetch both take the one module the shared retried
// loader keeps (opening-dive-retry.ts: a fresh URL, one instance for both).
const loadDiveEngine = () =>
  (diveEngine ??= import("./opening-dive")
    .catch(async (): Promise<DiveEngine> => {
      const { retryOpeningDive } = await import("./opening-dive-retry");
      return retryOpeningDive();
    })
    .catch((error: unknown) => {
      diveEngine = null;
      throw error;
    }));

// Most taps last longer than this, and a flick usually cancels the pointer
// sooner; a quicker tap primes at pointerup (as RISING THE WORLD does).
const DIVE_TOUCH_PRIME_DELAY_MS = 60;
const failedAtmosphereVideos = new WeakSet<HTMLVideoElement>();

function restoreAtmospherePoster(video: HTMLVideoElement) {
  if (video.error?.code !== MediaError.MEDIA_ERR_DECODE) return;
  // Reset a failed decoder's last frame to the poster. Replay mounts a new
  // video, so resuming this take cannot request the failed clip again.
  failedAtmosphereVideos.add(video);
  video.removeAttribute("src");
  video.load();
}

// スキップ and もう一度 share one spot and the end still replaces the void, so
// a press this soon after the title settles is the second half of a double
// tap (and a replay would swap the picture twice within a second).
const REPLAY_GUARD_MS = 600;

// The browser retains an entry's router key across a reload of the works page.
// Keep a same-document fallback for browsers that disable session storage.
const workIndexReturnEntries = new Set<string>();

// Once the opening has finished in this tab, a return to "/" (browser Back from
// the World) shows the settled title instead of seven seconds again. もう一度
// and the menu's オープニング (which sets the replay flag) still play it.
const openingVisitOptions = () => ({
  installed: isStandaloneOpening(window),
  session: () => window.sessionStorage,
  persistent: () => window.localStorage,
});

// A fresh installed launch may reuse its completed title. Reload and explicit
// opening URLs still request the original sequence, as in an ordinary tab.
function isColdInstalledOpeningLaunch() {
  try {
    const entry = performance.getEntriesByType("navigation")[0] as
      PerformanceNavigationTiming | undefined;
    return isColdOpeningLaunch(entry);
  } catch {
    return false;
  }
}

// A reload or a new document opened at an explicit opening URL asks to play.
// This component only mounts for validated opening queries. Consume the document
// entry once: Back to this title must still show its settled state.
let documentReloadChecked = false;
function consumeTitleReload() {
  if (documentReloadChecked) return false;
  documentReloadChecked = true;
  try {
    const entry = performance.getEntriesByType("navigation")[0] as
      PerformanceNavigationTiming | undefined;
    if (!entry) return false;
    const initial = new URL(entry.name);
    return (
      initial.pathname === "/" &&
      (entry.type === "reload" ||
        (entry.type === "navigate" && initial.search === window.location.search))
    );
  } catch {
    return false;
  }
}

// The title and the dashboard replace each other on "/". A switch made from
// the keyboard removes the focused control with its view, so the arriving
// view takes focus instead of <body> (the dashboard, command-deck.tsx, shares
// this key; whichever view mounts next clears it).
const VIEW_FOCUS_KEY = "dw-home-view-focus";
function noteKeyboardViewSwitch(to: "title" | "dashboard") {
  try {
    window.sessionStorage.setItem(VIEW_FOCUS_KEY, to);
  } catch {
    // Focus then stays where the browser leaves it.
  }
}
function takeKeyboardViewSwitch(view: "title" | "dashboard") {
  try {
    const requested = window.sessionStorage.getItem(VIEW_FOCUS_KEY) === view;
    window.sessionStorage.removeItem(VIEW_FOCUS_KEY);
    return requested;
  } catch {
    return false;
  }
}

const openingAuditRequested = () =>
  typeof window !== "undefined" && new URLSearchParams(window.location.search).has("opening-audit");

// The shared pre-paint gate also selects economy for iOS/iPadOS 18 and
// four-core Android. Keep runtime work aligned with that CSS renderer without
// reading document state into the server/client hydration tree.
const hasEconomyOpeningProfile = () => document.documentElement?.dataset.worldEffects === "economy";

type OpeningTitleTestHook = {
  readonly phase: SequencePhase;
  readonly burn: BurnStats | null;
  /** Resolves once the burn engine is loaded and, for WebGL, compiled (or given up). */
  ready: () => Promise<string>;
  /** Audit clock: seconds since the title started playing; every animation is paused on it. */
  seek: (t: number) => void;
  finish: () => void;
};

declare global {
  interface Window {
    __openingTest?: { title?: OpeningTitleTestHook; dive?: unknown };
    __openingBurnStats?: BurnStats;
  }
}

function whenIdle(callback: () => void, timeout = 900) {
  if (typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(callback, { timeout });
    return () => window.cancelIdleCallback(id);
  }
  const id = window.setTimeout(callback, 16);
  return () => window.clearTimeout(id);
}

type SequencePhase = "idle" | "playing" | "complete" | "diving";

// The static scene layers are memoised: a phase change (for example the press
// on ENTER THE WORLD) re-renders only what the phase changes.
const HudRings = memo(function HudRings({ rootRef }: { rootRef: Ref<SVGSVGElement> }) {
  const ticks = Array.from({ length: 60 }, (_, i) => {
    const a = (i / 60) * Math.PI * 2;
    const inner = i % 5 === 0 ? 70 : 74;
    const n = (v: number) => v.toFixed(2);
    return {
      i,
      x1: n(100 + Math.cos(a) * inner),
      y1: n(100 + Math.sin(a) * inner),
      x2: n(100 + Math.cos(a) * 78),
      y2: n(100 + Math.sin(a) * 78),
      sw: i % 5 === 0 ? "0.6" : "0.25",
    };
  });

  return (
    <svg ref={rootRef} className="cine-hud" viewBox="0 0 200 200" aria-hidden="true">
      <g fill="none" stroke="currentColor" className="text-ice/80" strokeWidth="0.35">
        <g className="cine-hud-orbits">
          <ellipse cx="100" cy="100" rx="92" ry="31" strokeDasharray="1.5 5.5" />
          <ellipse
            cx="100"
            cy="100"
            rx="92"
            ry="31"
            strokeDasharray="18 9"
            transform="rotate(60 100 100)"
          />
          <ellipse
            cx="100"
            cy="100"
            rx="92"
            ry="31"
            strokeDasharray="4 11"
            transform="rotate(120 100 100)"
          />
        </g>
        <g className="cine-hud-spin">
          <circle cx="100" cy="100" r="78" />
          <circle cx="100" cy="100" r="86" strokeDasharray="2 6" />
          {ticks.map((t) => (
            <line key={t.i} x1={t.x1} y1={t.y1} x2={t.x2} y2={t.y2} strokeWidth={t.sw} />
          ))}
        </g>
        <g className="cine-hud-spin-rev">
          <circle cx="100" cy="100" r="52" strokeDasharray="12 8" />
          <circle cx="100" cy="100" r="44" />
        </g>
        <g className="cine-hud-reticle">
          <path d="M100 7v18M100 175v18M7 100h18M175 100h18" />
          <path d="M100 33l4 7-4 7-4-7zM100 153l4 7-4 7-4-7z" />
          <circle cx="100" cy="100" r="7" strokeDasharray="2 3" />
        </g>
      </g>
    </svg>
  );
});

const CinematicDepthField = memo(function CinematicDepthField() {
  return (
    <div className="cine-depth-field" aria-hidden="true">
      <div className="cine-depth-grid" />
      <div className="cine-aperture">
        <i />
        <i />
        <i />
      </div>
      <div className="cine-orbit cine-orbit-a" />
      <div className="cine-orbit cine-orbit-b" />
      <div className="cine-prism-field">
        {Array.from({ length: 12 }, (_, index) => (
          <i key={index} />
        ))}
      </div>
      <div className="cine-impact-bloom">
        <i />
        <i />
      </div>
    </div>
  );
});

// The depth boot (styles-opening-cinema.css, "The depth boot"): the power-on
// line, the floor grid plane that travels toward the camera with the push
// and holds under the held title, and the fire light the burn throws on the
// stage. Textless ornament; every boot is finite and gated there.
const CinematicHolo = memo(function CinematicHolo() {
  return (
    <>
      <div className="cine-cinema cine-holo cine-holo-back" aria-hidden="true">
        <i className="cine-holo-floor">
          <b />
        </i>
        <i className="cine-fire-light" />
      </div>
      <div className="cine-cinema cine-holo cine-holo-front" aria-hidden="true">
        <i className="cine-holo-boot" />
      </div>
    </>
  );
});

// The cinema light (styles-opening-cinema.css): the pre-roll strike, the halo
// and the god rays behind the title, the two streamline trails that race
// through with the trace, the two anamorphic streaks over it and the frame
// rails. Textless ornament; every boot is finite and gated there.
const CinematicLight = memo(function CinematicLight() {
  return (
    <>
      <div className="cine-cinema cine-cinema-back" aria-hidden="true">
        <i className="cine-strike" />
        <i className="cine-halo" />
        <i className="cine-rays" />
        <i className="cine-trail cine-trail-a" />
        <i className="cine-trail cine-trail-b" />
      </div>
      <div className="cine-cinema cine-cinema-front" aria-hidden="true">
        <i className="cine-streak cine-streak-a" />
        <i className="cine-streak cine-streak-b" />
        <i className="cine-rails" />
      </div>
    </>
  );
});

const CinematicEditorialFrame = memo(function CinematicEditorialFrame() {
  return (
    <div className="cine-editorial" aria-hidden="true">
      <div className="cine-editorial-frame">
        <i className="cine-editorial-frame-top" />
        <i className="cine-editorial-frame-right" />
        <i className="cine-editorial-frame-bottom" />
        <i className="cine-editorial-frame-left" />
      </div>
      {/* Owner (2026-11-20): the frame's English file code and coordinates
          are gone (10-23: no secondary labels). The title's own words stay. */}
      <div className="cine-editorial-type">
        <div className="cine-editorial-word" aria-hidden="true">
          <span>
            <b>DECEPTION</b>
          </span>
          <span>
            <b>WORLD</b>
          </span>
        </div>
        <p className="cine-editorial-caption">THE WORLD IS MADE OF DECEPTION.</p>
      </div>
    </div>
  );
});

// The glass rings (2026-11-23, the ring redesign): the four approved Blender
// hero layers stand concentric with the logo's dial, behind the wordmark
// (styles-opening-ring.css). Each layer assembles from its own depth on the
// bounce spring and locks with the logo; its picture (<b>) drifts to rest
// over the sequence. Textless; the pictures are fetched at mount at low
// priority, and the stack fades in at rest if they arrive late.
// The layers in paint order (OPENING_RINGS.layers in opening-timing.ts).
const GLASS_RING_LAYERS = ["outer", "mid", "inner", "holo"] as const;
const GLASS_RING_SOURCES = GLASS_RING_LAYERS.map(
  (layer) => `/ring-glass-20261123/hero-${layer}.webp`,
);

const GlassRings = memo(function GlassRings({ rootRef }: { rootRef: Ref<HTMLDivElement> }) {
  return (
    <div ref={rootRef} className="cine-glass-rings" aria-hidden="true">
      {GLASS_RING_LAYERS.map((layer) => (
        <i key={layer} className={`cine-glass-ring cine-glass-ring-${layer}`}>
          <b />
        </i>
      ))}
    </div>
  );
});

function LogoLayer({
  logo,
  className,
  imageRef,
  alt = "",
  priority = "low",
  onLoad,
}: {
  logo: typeof OPENING_LOGO_FIRST;
  className: string;
  imageRef?: Ref<HTMLImageElement>;
  alt?: string;
  priority?: "high" | "low";
  onLoad?: (event: SyntheticEvent<HTMLImageElement>) => void;
}) {
  return (
    <img
      ref={imageRef}
      src={logo.src}
      srcSet={logo.srcSet}
      sizes={OPENING_LOGO_SIZES}
      crossOrigin="anonymous"
      alt={alt}
      className={className}
      width={OPENING_LOGO_WIDTH}
      height={OPENING_LOGO_HEIGHT}
      loading="eager"
      decoding="async"
      fetchPriority={priority}
      draggable={false}
      onLoad={onLoad}
    />
  );
}

export function TitleSequence() {
  const [phase, setPhase] = useState<SequencePhase>("idle");
  const [economyOpening, setEconomyOpening] = useState(false);
  const [replayKey, setReplayKey] = useState(0);
  const [audit] = useState(openingAuditRequested);
  const [videoKey, setVideoKey] = useState(0);
  const stageRef = useRef<HTMLElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const logoRef = useRef<HTMLImageElement>(null);
  const firstLogoRef = useRef<HTMLImageElement>(null);
  const lockupRef = useRef<HTMLDivElement>(null);
  const logoBoxRef = useRef<HTMLDivElement>(null);
  const burnHostRef = useRef<HTMLDivElement>(null);
  const hudRef = useRef<SVGSVGElement>(null);
  const ringsRef = useRef<HTMLDivElement>(null);
  const lineRef = useRef<HTMLDivElement>(null);
  const enterRef = useRef<HTMLButtonElement>(null);
  const skipRef = useRef<HTMLButtonElement>(null);
  const workIndexRef = useRef<HTMLAnchorElement>(null);
  // ?opening-audit: the dust canvas draws the frame the title is seeked to.
  const particleSeekRef = useRef<((t: number) => void) | null>(null);
  // A control pressed from the keyboard disables itself (SKIP when the title
  // settles, もう一度 when the replay starts), which would drop focus to <body>.
  // Focus goes on to the control that takes its place.
  const keyboardFocusRef = useRef(false);
  // Decided once per mount, so an effect re-run cannot consume the replay flag twice.
  const skipIntroRef = useRef<boolean | null>(null);
  const videoStartTimerRef = useRef<number | null>(null);
  const videoAutoplayBlockedRef = useRef(false);
  const videoPlayAttemptRef = useRef(0);
  const burnTimerRef = useRef<number | null>(null);
  const burnModuleRef = useRef<BurnEngine | null>(null);
  const burnRunRef = useRef<BurnRun | null>(null);
  const burnPrimeRef = useRef<Promise<string> | null>(null);
  const diveModuleRef = useRef<DiveEngine | null>(null);
  const divePrimeTimerRef = useRef(0);
  const phaseRef = useRef(phase);
  const completedAtRef = useRef(Number.NEGATIVE_INFINITY);
  const mountedRef = useRef(true);
  // Visibility can return between the handoff's first paint and navigation.
  // That operation still owns the diving phase; recovery must not cancel it.
  // A controller can become ready after a replay and another SKIP. Only
  // the current ENTER may navigate or release this title's cover.
  const entryPendingRef = useRef<symbol | null>(null);
  // Keep the selected full-viewport print only from this title's warm-up to
  // the dive. A late completion cannot refill a consumed or abandoned slot.
  const worldForDive = useRef<{ image?: HTMLImageElement; preparing?: boolean } | null>(null);
  const takeWorldImage = useCallback((owner = worldForDive.current) => {
    if (!owner || worldForDive.current !== owner) return;
    worldForDive.current = null;
    const image = owner.image;
    owner.image = undefined;
    return image;
  }, []);
  // WebKit can discard the detached print after the GL upload, then request
  // the same URL for the cover's responsive image. Keep one reference for
  // this title only, never a second handoff to GL or a new request.
  const worldForCover = useRef<{
    owner: NonNullable<typeof worldForDive.current>;
    print: HTMLImageElement;
    timer: number;
  } | null>(null);
  const releaseCover = useCallback((owner?: typeof worldForDive.current) => {
    const held = worldForCover.current;
    if (!held || (owner !== undefined && held.owner !== owner)) return;
    worldForCover.current = null;
    window.clearTimeout(held.timer);
  }, []);
  // A later choice can arrive while ENTER waits for the controller.
  // Once the handoff starts, the provider owns cancellation.
  const abandon = useCallback(() => {
    if (phaseRef.current === "complete") entryPendingRef.current = null;
    releaseCover();
  }, [releaseCover]);
  const releaseWorld = useCallback((owner?: typeof worldForDive.current) => {
    takeWorldImage(owner);
    releaseCover(owner);
  }, [takeWorldImage, releaseCover]);
  const warmWorld = useCallback(() => {
    const owner = (worldForDive.current ??= {});
    return preloadAssets(WORLD_ENTER_ASSETS, () => undefined, "low", (image) => {
      if (
        worldForDive.current === owner && mountedRef.current && !document.hidden &&
        !hasEconomyOpeningProfile() &&
        !window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ) {
        if (owner.image) return;
        const previous = worldForCover.current;
        if (previous) releaseCover(previous.owner);
        owner.image = image;
        // Only the extra cover reference expires. A slow GL import may still
        // consume the original one-shot decode when it arrives.
        worldForCover.current = {
          owner,
          print: image,
          timer: window.setTimeout(() => releaseCover(owner), ASSET_REQUEST_TIMEOUT_MS),
        };
      }
    });
  }, [releaseCover]);
  const { beginOpeningHandoff, go, prepare } = useLoadGate();
  const router = useRouter();
  phaseRef.current = phase;

  useEffect(() => {
    // Arrived from the deck's オープニング by keyboard: its link is gone, so
    // SKIP (or ENTER THE WORLD) takes focus as the title starts.
    if (takeKeyboardViewSwitch("title")) keyboardFocusRef.current = true;
  }, []);

  useEffect(() => {
    const entry = router.history.location.state.__TSR_key;
    if (!entry) return;
    const storageKey = `dw-opening-work-index-return-${entry}`;
    let restore = workIndexReturnEntries.delete(entry);
    try {
      restore ||= window.sessionStorage.getItem(storageKey) === "1";
      if (restore) window.sessionStorage.removeItem(storageKey);
    } catch {
      // Same-document history still works.
    }
    if (restore) workIndexRef.current?.focus({ preventScroll: true });
    // A link activation or Forward goes to the adjacent works entry.
    // Back out of an explicit title replay goes in the opposite direction.
    return router.subscribe("onBeforeNavigate", ({ fromLocation, toLocation }) => {
      if (
        entryPendingRef.current && phaseRef.current === "complete" && fromLocation &&
        (toLocation.href !== fromLocation.href ||
          toLocation.state.__TSR_index !== fromLocation.state.__TSR_index)
      ) abandon();
      const target = workIndexRef.current?.getAttribute("href");
      if (
        fromLocation?.state.__TSR_key !== entry ||
        toLocation.href !== target ||
        toLocation.state.__TSR_index !== fromLocation.state.__TSR_index + 1
      ) return;
      // Only the newest departure can still be returned to with focus: a
      // marker for an entry that is never revisited would otherwise stay.
      workIndexReturnEntries.clear();
      workIndexReturnEntries.add(entry);
      try {
        const stale: string[] = [];
        for (let index = 0; index < window.sessionStorage.length; index++) {
          const key = window.sessionStorage.key(index);
          if (key?.startsWith("dw-opening-work-index-return-") && key !== storageKey)
            stale.push(key);
        }
        for (const key of stale) window.sessionStorage.removeItem(key);
        window.sessionStorage.setItem(storageKey, "1");
      } catch {
        // The in-memory entry covers this document.
      }
    });
  }, [abandon, router]);

  useEffect(() => {
    const connection = navigator as Navigator & {
      connection?: { saveData?: boolean; effectiveType?: string };
    };
    const economy = hasEconomyOpeningProfile();
    setEconomyOpening(economy);
    if (
      connection.connection?.saveData ||
      connection.connection?.effectiveType === "slow-2g" ||
      connection.connection?.effectiveType === "2g"
    ) {
      return;
    }
    let idleId: number | null = null;
    let cancelled = false;
    const warm = () => {
      // Decode the title before destination art can compete with its first
      // visible frame. This is opportunistic preparation, never an entry gate.
      const titleReady = firstLogoRef.current?.decode().catch(() => undefined);
      void Promise.resolve(titleReady).then(() => {
        if (cancelled || document.hidden) return;
        preloadOpeningDestinationStyles(stageShellCssUrl);
        void Promise.all([
          warmWorld(),
          router.preloadRoute({ to: "/world" }).catch(() => undefined),
        ]);
      });
    };
    // Let the title poster and controls paint before the larger world artwork
    // competes for network/decoding time, then use the first idle window so the
    // destination is still warm well before the shortened opening completes.
    const timer = window.setTimeout(() => {
      if (typeof window.requestIdleCallback === "function") {
        idleId = window.requestIdleCallback(warm, { timeout: 900 });
      } else {
        warm();
      }
    }, 650);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      if (idleId != null) window.cancelIdleCallback(idleId);
      releaseWorld();
    };
  }, [router, releaseWorld, warmWorld]);

  // The glass rings' pictures, fetched at mount at low priority (the ice
  // logo's preload stays first) so a cold visit has them for the assembly
  // at 0.5 s. The stack shows when all four are decoded; a late arrival
  // fades in at rest (styles-opening-ring.css).
  useEffect(() => {
    if (typeof Image !== "function") return;
    let cancelled = false;
    void Promise.all(
      GLASS_RING_SOURCES.map((source) => {
        const image = new Image() as HTMLImageElement & { fetchPriority?: string };
        image.decoding = "async";
        image.fetchPriority = "low";
        image.src = source;
        return image.decode();
      }),
    ).then(
      () => {
        if (!cancelled && ringsRef.current) ringsRef.current.dataset.glass = "ready";
      },
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, []);

  // The shine is masked by the prism logo's alpha, from the file its layer
  // chose. A server-rendered image can finish loading before hydration, so
  // the mount checks as well as the load event.
  const syncLogoMask = useCallback(() => {
    const source = logoRef.current?.complete ? logoRef.current.currentSrc : "";
    if (source) logoBoxRef.current?.style.setProperty("--cine-logo-mask", `url("${source}")`);
  }, []);

  useEffect(() => syncLogoMask(), [syncLogoMask]);

  const stopBurn = useCallback(() => {
    if (burnTimerRef.current != null) {
      window.clearTimeout(burnTimerRef.current);
      burnTimerRef.current = null;
    }
    burnRunRef.current?.dispose();
    burnRunRef.current = null;
    const lockup = lockupRef.current;
    if (lockup) {
      delete lockup.dataset.burn;
      delete lockup.dataset.burnPhase;
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      entryPendingRef.current = null;
      releaseWorld();
      if (videoStartTimerRef.current != null) window.clearTimeout(videoStartTimerRef.current);
      window.clearTimeout(divePrimeTimerRef.current);
      stopBurn();
      burnModuleRef.current?.releaseOpeningBurn();
      // A dive that has started owns its uploaded textures; only the unused
      // decoded bitmaps and an unclaimed primed context are dropped here.
      diveModuleRef.current?.releaseOpeningDivePrepared();
    };
  }, [stopBurn, releaseWorld]);

  // Burn priming, well before the burn starts: the engine chunk, both logos as
  // resized ImageBitmaps (decoded off the main thread), then in an idle slice
  // the GL context, the uploads and the (parallel) shader compile.
  useEffect(() => {
    // A skipped/returning or reduced-motion title does not need a burn
    // engine at all. Preparing only after playing has painted removes shader
    // fetch/compile work from hydration and cancels cleanly on an early entry.
    if (
      phase !== "playing" ||
      economyOpening ||
      hasEconomyOpeningProfile() ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      burnPrimeRef.current = Promise.resolve("not-playing");
      return;
    }
    let cancelled = false;
    let cancelIdle: () => void = () => undefined;
    let settlePrime: (result: string) => void = () => undefined;
    const prime = async () => {
      await waitForVisualPaint();
      if (cancelled || phaseRef.current !== "playing") return "cancelled";
      const engine = await loadBurnEngine();
      if (cancelled) return "cancelled";
      burnModuleRef.current = engine;
      if (engine.currentOpeningTier() !== "webgl") return engine.currentOpeningTier();
      const first = firstLogoRef.current;
      const final = logoRef.current;
      const box = logoBoxRef.current;
      if (!first || !final || !box) return "missing";
      // The <img> layers pick the candidate; the burn uses the same files.
      await Promise.all([first.decode(), final.decode()]).catch(() => undefined);
      if (cancelled) return "cancelled";
      const width = engine.burnTextureWidth(box.getBoundingClientRect().width || 800);
      await engine.prepareOpeningBurn(
        first.currentSrc || first.src,
        final.currentSrc || final.src,
        width,
      );
      if (cancelled) return "cancelled";
      await new Promise<void>((resolve) => {
        cancelIdle = whenIdle(() => resolve(), 600);
      });
      if (cancelled) return "cancelled";
      engine.primeOpeningBurn();
      // Resolves when the compile settles (audit and tests wait on it).
      for (let frame = 0; frame < 600 && !cancelled; frame += 1) {
        if (engine.openingBurnReady()) return "webgl";
        await new Promise((resolve) => window.requestAnimationFrame(resolve));
      }
      return engine.openingBurnReady() ? "webgl" : "not-ready";
    };
    burnPrimeRef.current = new Promise<string>((resolve) => {
      settlePrime = resolve;
      cancelIdle = whenIdle(() => {
        void prime().then(resolve, () => resolve("failed"));
      }, 400);
    });
    return () => {
      cancelled = true;
      cancelIdle();
      settlePrime("cancelled");
    };
  }, [economyOpening, phase, replayKey]);

  const startBurn = useCallback((auditRun = false) => {
    burnTimerRef.current = null;
    const lockup = lockupRef.current;
    const host = burnHostRef.current;
    const logoBox = logoBoxRef.current;
    if (!lockup || !host || !logoBox || burnRunRef.current || lockup.dataset.burn) return;
    if (phaseRef.current !== "playing") return;
    const engine = burnModuleRef.current;
    if (!engine) {
      // The engine chunk is not here (offline, slow network): the CSS burn.
      lockup.dataset.burn = "css";
      lockup.dataset.burnPhase = "burning";
      return;
    }
    burnRunRef.current = engine.runOpeningBurn({ lockup, host, logoBox, audit: auditRun });
    window.__openingBurnStats = burnRunRef.current.stats;
  }, []);

  const playAtmosphere = useCallback((video: HTMLVideoElement) => {
    if (failedAtmosphereVideos.has(video)) return;
    if (!video.src) {
      // Keep the same composition and frame rate. 2026-11-23 (owner: phones
      // equal PC in high quality mode): phones play the desktop edition too (a
      // portrait screen covers the 16:9 frame at well over 960 device pixels);
      // only the lightweight renderer takes the 960 px edition.
      video.src = prefersLightweightRendering() ? "/atmosphere-960.mp4" : "/atmosphere.mp4";
    }
    const attempt = ++videoPlayAttemptRef.current;
    const isCurrent = () =>
      videoRef.current === video &&
      attempt === videoPlayAttemptRef.current &&
      !failedAtmosphereVideos.has(video);
    void video.play().then(
      () => {
        // A successful retry restores the ordinary delayed replay path.
        if (isCurrent()) videoAutoplayBlockedRef.current = false;
      },
      (error: unknown) => {
        if (isCurrent() && error instanceof DOMException && error.name === "NotAllowedError") {
          videoAutoplayBlockedRef.current = true;
        }
      },
    );
  }, []);

  const begin = useCallback(() => {
    // The initial delayed start can outlive an ENTER pressed on the first
    // frame. A departed/skipped title must never restart behind the route
    // cover and re-enable its entry while navigation is still pending.
    if (phaseRef.current !== "idle") return;
    phaseRef.current = "playing";
    setPhase("playing");
    if (!audit) {
      if (burnTimerRef.current != null) window.clearTimeout(burnTimerRef.current);
      burnTimerRef.current = window.setTimeout(() => startBurn(), OPENING_BURN.start * 1000);
    }
    const video = videoRef.current;
    if (video && !video.src) {
      video.currentTime = 0;
      if (videoStartTimerRef.current != null) window.clearTimeout(videoStartTimerRef.current);
      // The atmosphere clip stays off the critical
      // startup path. The poster carries the first frames; playback joins once
      // the opening chrome has had a chance to paint.
      // The audit clock keeps the atmosphere on its poster frame.
      if (!economyOpening) {
        videoStartTimerRef.current = window.setTimeout(() => {
          videoStartTimerRef.current = null;
          if (
            phaseRef.current === "playing" &&
            document.visibilityState === "visible" &&
            !hasEconomyOpeningProfile() &&
            !audit
          ) {
            playAtmosphere(video);
          }
        }, 900);
      }
    }
  }, [audit, economyOpening, playAtmosphere, startBurn]);

  const finish = useCallback(() => {
    if (phaseRef.current !== "idle" && phaseRef.current !== "playing") return;
    phaseRef.current = "complete";
    setPhase("complete");
    completedAtRef.current = performance.now();
    stopBurn();
    // Anything primed and unused (a skip before the burn) is released.
    burnModuleRef.current?.releaseOpeningBurn();
    if (videoStartTimerRef.current != null) {
      window.clearTimeout(videoStartTimerRef.current);
      videoStartTimerRef.current = null;
    }
    videoRef.current?.pause();
    rememberOpeningCompletion(openingVisitOptions());
  }, [stopBurn]);

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (skipIntroRef.current === null) {
      const reloaded = consumeTitleReload();
      skipIntroRef.current = shouldResumeOpening({
        ...openingVisitOptions(),
        documentEntryReplay: reloaded,
        coldLaunch: isColdInstalledOpeningLaunch(),
      });
    }
    if (reduced || (replayKey === 0 && skipIntroRef.current)) {
      finish();
      return;
    }
    // Begin on the next paint instead of holding a ready title for 120ms.
    // All sequence/burn clocks still start together in begin(); a hidden
    // document can wait for its next frame rather than playing unseen.
    const frame = window.requestAnimationFrame(() => begin());
    return () => window.cancelAnimationFrame(frame);
  }, [begin, finish, replayKey]);

  useEffect(() => {
    if (phase !== "playing" || audit) return;
    const t = window.setTimeout(() => {
      // SKIP disables as the title settles: a keyboard user waiting on it
      // goes on to ENTER THE WORLD rather than to <body>.
      if (document.activeElement === skipRef.current) keyboardFocusRef.current = true;
      finish();
    }, SEQUENCE_MS);
    return () => window.clearTimeout(t);
  }, [audit, finish, phase]);

  const skip = useCallback(() => {
    finish();
  }, [finish]);

  const replay = useCallback((trustedInput: boolean) => {
    if (phaseRef.current !== "complete") return;
    phaseRef.current = "idle";
    entryPendingRef.current = null;
    releaseWorld();
    stopBurn();
    burnModuleRef.current?.releaseOpeningBurn();
    const video = videoRef.current;
    if (videoStartTimerRef.current != null) {
      window.clearTimeout(videoStartTimerRef.current);
      videoStartTimerRef.current = null;
    }
    video?.pause();
    if (
      trustedInput &&
      video &&
      videoAutoplayBlockedRef.current &&
      !failedAtmosphereVideos.has(video) &&
      !audit &&
      !economyOpening &&
      !hasEconomyOpeningProfile() &&
      document.visibilityState === "visible" &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      // Try again on this element while the replay gesture can authorize play().
      video.currentTime = 0;
      playAtmosphere(video);
    } else {
      // A replaced or failed video must not carry a previous denial or a
      // pending play() result into the newly mounted video.
      videoPlayAttemptRef.current += 1;
      videoAutoplayBlockedRef.current = false;
      setVideoKey((key) => key + 1);
    }
    setPhase("idle");
    setReplayKey((k) => k + 1);
  }, [audit, economyOpening, playAtmosphere, stopBurn, releaseWorld]);

  // The next control takes focus only after a keyboard press, so a tap or a
  // click never leaves a ring behind. It is enabled in the same commit.
  useEffect(() => {
    if (!keyboardFocusRef.current) return;
    const next =
      phase === "complete" ? enterRef.current : phase === "playing" ? skipRef.current : null;
    if (!next) return;
    keyboardFocusRef.current = false;
    const id = window.requestAnimationFrame(() => next.focus({ preventScroll: true }));
    return () => window.cancelAnimationFrame(id);
  }, [phase]);

  // The dive's images (the prism logo, the atmosphere still and the world key
  // visual) are decoded as ImageBitmaps once the title has settled.
  const prepareDive = useCallback(() => {
    if (phaseRef.current !== "complete" || document.hidden) return;
    if (
      economyOpening ||
      hasEconomyOpeningProfile() ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      releaseWorld();
      return;
    }
    // An immediate skip can reach the handoff before the idle warm-up has
    // selected a responsive candidate. Share that request with the renderer.
    const worldArtReady = assetsWarmed(WORLD_ENTER_ASSETS) ? undefined : warmWorld();
    const owner = worldForDive.current;
    if (owner) owner.preparing = true;
    void Promise.all([loadDiveEngine(), worldArtReady])
      .then(([engine]) => {
        // A brief hide/show can join the same decode with a new owner.
        // Only yield to a real successor, never to an idle preload alone.
        if (worldForDive.current?.preparing && worldForDive.current !== owner) return;
        const decodedWorld = takeWorldImage(owner);
        // The import may arrive after focus has already navigated away or a
        // replay has begun. A still-mounted handoff may adopt preparation, but
        // an abandoned title must not create module-global decoded assets.
        if (
          !mountedRef.current ||
          (phaseRef.current !== "complete" && phaseRef.current !== "diving") ||
          (phaseRef.current === "complete" && document.hidden) ||
          economyOpening ||
          hasEconomyOpeningProfile() ||
          window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ) {
          releaseCover(owner);
          return;
        }
        // Register ownership before the async decode: unmount's release
        // invalidates the pending preparation, whose late bitmaps self-close
        // inside opening-dive rather than leaking or clearing a newer run.
        diveModuleRef.current = engine;
        const logo = logoRef.current;
        const source = warmedSource(WORLD_ENTER_ASSETS[0]);
        if (
          decodedWorld &&
          (decodedWorld.ownerDocument !== document || decodedWorld.isConnected ||
            !decodedWorld.complete || !decodedWorld.naturalWidth || decodedWorld.srcset ||
            decodedWorld.sizes || decodedWorld.crossOrigin !== null ||
            decodedWorld.src !== source || decodedWorld.currentSrc !== source)
        )
          releaseCover(owner);
        return engine.prepareOpeningDive(
          logo?.currentSrc || logo?.src || OPENING_LOGO_FINAL.src,
          source,
          decodedWorld,
        );
      })
      .catch(() => {
        releaseWorld(owner);
      });
  }, [economyOpening, releaseCover, releaseWorld, takeWorldImage, warmWorld]);

  useEffect(() => {
    if (phase !== "complete") return;
    return whenIdle(prepareDive, 1200);
  }, [phase, prepareDive]);

  // ENTER THE WORLD pointer contact: the GL context and the shader compile
  // start on a detached canvas before the click. Touch primes a moment later
  // (or at pointerup), so a flick that becomes a scroll creates no context.
  const cancelDivePrime = () => {
    window.clearTimeout(divePrimeTimerRef.current);
    divePrimeTimerRef.current = 0;
  };
  const primeDiveNow = () => {
    cancelDivePrime();
    if (
      document.hidden ||
      !mountedRef.current ||
      phaseRef.current !== "complete" ||
      economyOpening ||
      hasEconomyOpeningProfile() ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    diveModuleRef.current?.primeOpeningDive();
  };
  const primeDive = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (phaseRef.current !== "complete") return;
    prepareDive();
    if (event.pointerType !== "touch") {
      primeDiveNow();
      return;
    }
    cancelDivePrime();
    divePrimeTimerRef.current = window.setTimeout(primeDiveNow, DIVE_TOUCH_PRIME_DELAY_MS);
  };
  const primeDivePending = () => {
    if (divePrimeTimerRef.current) primeDiveNow();
  };

  const restoreTitleAfterEntry = useCallback(() => {
    if (!mountedRef.current || phaseRef.current !== "diving" || window.location.pathname !== "/") {
      return;
    }
    phaseRef.current = "complete";
    setPhase("complete");
  }, []);

  const enterWorld = useCallback(async () => {
    if (phaseRef.current !== "complete" || entryPendingRef.current) return;
    const request = Symbol();
    const preparation = prepare?.();
    if (preparation && preparation !== true) {
      entryPendingRef.current = request;
      let ready = false;
      try {
        ready = await preparation;
        if (entryPendingRef.current !== request) return;
      } finally {
        if (entryPendingRef.current === request) {
          entryPendingRef.current = null;
          if (!ready) releaseCover();
        }
      }
      if (!mountedRef.current || phaseRef.current !== "complete") return;
      if (!ready) {
        if (window.navigator.onLine !== false) window.location.assign("/world");
        return;
      }
    }

    // Returning to this tab during controller startup can replace the cover.
    // Pin its current owner for the handoff and its cleanup.
    const owner = worldForCover.current?.owner ?? worldForDive.current;
    const logo = logoRef.current;
    const hud = hudRef.current;
    const line = lineRef.current;
    if (!logo) return releaseCover(owner);

    const video = videoRef.current;
    // currentSrc can still name the failed clip after load() resets to the poster.
    const videoSrc = video && !failedAtmosphereVideos.has(video)
      ? video.currentSrc || video.src || undefined
      : undefined;
    const started = beginOpeningHandoff({
      logoRect: logo.getBoundingClientRect(),
      videoRect: video?.getBoundingClientRect(),
      hudRect: hud?.getBoundingClientRect(),
      // Shown only once its pictures are in: the dive's copy flies only then.
      ringRect:
        ringsRef.current?.dataset.glass === "ready"
          ? ringsRef.current.getBoundingClientRect()
          : undefined,
      lineRect: line?.getBoundingClientRect(),
      logoSrc: logo.currentSrc || logo.src || undefined,
      videoSrc,
      videoPoster: video?.poster || undefined,
      videoCurrentTime: video?.currentTime ?? 0,
      videoPlaying: Boolean(video && !video.paused),
      reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
      economy: economyOpening,
    });
    if (!started) return releaseCover(owner);

    entryPendingRef.current = request;
    const focused = document.activeElement;
    if (focused instanceof HTMLElement) {
      keyboardFocusRef.current = focused === enterRef.current && focused.matches(":focus-visible");
      focused.blur();
    }
    phaseRef.current = "diving";
    setPhase("diving");

    try {
      // Give the provider-owned handoff layer two painted frames before route
      // work begins. This keeps the dive visible on mobile WebKit without
      // moving the title document or duplicating the transition locally.
      await waitForVisualPaint();
      if (!mountedRef.current || phaseRef.current !== "diving") return;
      // The layer is lazy: two paints alone do not imply its image has a
      // request. Never wait for it, nor discard an unconsumed GL handoff.
      if (
        worldForCover.current?.owner === owner &&
        worldForDive.current !== owner &&
        document.querySelector<HTMLImageElement>("[data-opening-handoff-world] img")?.currentSrc
      )
        releaseCover(owner);
      await go({ to: "/world", assets: WORLD_ENTER_ASSETS, transitionCovered: true });
      // The covered route contract deliberately resolves cancellation and
      // timeout paths without throwing. If the title is still mounted, restore
      // its controls instead of leaving an inert `diving` frame behind.
      restoreTitleAfterEntry();
    } catch {
      restoreTitleAfterEntry();
    } finally {
      releaseCover(owner);
      if (entryPendingRef.current === request) entryPendingRef.current = null;
    }
  }, [beginOpeningHandoff, economyOpening, go, prepare, releaseCover, restoreTitleAfterEntry]);

  useEffect(() => {
    const restoreTitleIfNeeded = () => {
      if (!entryPendingRef.current) restoreTitleAfterEntry();
    };
    const handleVisibilityChange = () => {
      const video = videoRef.current;
      if (document.hidden) {
        cancelDivePrime();
        releaseWorld();
        if (videoStartTimerRef.current != null) {
          window.clearTimeout(videoStartTimerRef.current);
          videoStartTimerRef.current = null;
        }
        video?.pause();
        return;
      }
      restoreTitleIfNeeded();
      // A hidden title can miss its idle warm-up or abandon a pending import.
      if (phaseRef.current === "complete" && !diveModuleRef.current)
        prepareDive();
      if (
        phaseRef.current === "playing" &&
        !economyOpening &&
        !hasEconomyOpeningProfile() &&
        !audit
      ) {
        if (video) playAtmosphere(video);
      }
    };
    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) restoreTitleIfNeeded();
    };
    window.addEventListener("pagehide", abandon);
    document.addEventListener("deception-world:cancel-route-transition", abandon);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("pageshow", handlePageShow);
    return () => {
      window.removeEventListener("pagehide", abandon);
      document.removeEventListener("deception-world:cancel-route-transition", abandon);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("pageshow", handlePageShow);
    };
  }, [abandon, audit, economyOpening, playAtmosphere, prepareDive, restoreTitleAfterEntry, releaseWorld]);

  // ?opening-audit: a frame-exact clock for the flash audit and the contact
  // sheets (scripts/verify-opening-cinematic.mjs). Nothing runs on timers.
  useEffect(() => {
    if (!audit) return;
    const hook: OpeningTitleTestHook = {
      get phase() {
        return phaseRef.current;
      },
      get burn() {
        return burnRunRef.current?.stats ?? null;
      },
      ready: async () => {
        for (let frame = 0; frame < 600 && !burnPrimeRef.current; frame += 1) {
          await new Promise((resolve) => window.requestAnimationFrame(resolve));
        }
        return (await burnPrimeRef.current) ?? "none";
      },
      seek: (t: number) => {
        const stage = stageRef.current;
        if (!stage || phaseRef.current !== "playing") return;
        if (t >= OPENING_BURN.start) startBurn(true);
        burnRunRef.current?.seek(t - OPENING_BURN.start);
        particleSeekRef.current?.(t);
        for (const animation of stage.getAnimations({ subtree: true })) {
          animation.pause();
          // The burn's CSS animations start with the burn.
          const name = "animationName" in animation ? String(animation.animationName) : "";
          const offset = name.startsWith("cine-burn") ? OPENING_BURN.start : 0;
          animation.currentTime = Math.max(0, t - offset) * 1000;
        }
      },
      finish: () => finish(),
    };
    window.__openingTest = { ...window.__openingTest, title: hook };
    return () => {
      if (window.__openingTest?.title === hook) delete window.__openingTest.title;
    };
  }, [audit, finish, startBurn]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Let a focused editor, another handled interaction, IME composition,
      // and browser/assistive shortcuts keep ownership of their keystrokes.
      if (e.defaultPrevented || e.isComposing || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target instanceof Element ? e.target : null;
      if (
        target?.closest("input, textarea, select, [contenteditable]:not([contenteditable='false'])")
      )
        return;
      // A held key repeats. A held Enter or Space would skip the opening and
      // then, once focus reaches it, press ENTER THE WORLD as well.
      if (e.repeat) {
        if (e.key === "Enter" || e.key === " ") e.preventDefault();
        return;
      }
      // Enter and Space keep their native press on a focused control. The
      // letters work there too, since a keyboard skip or replay leaves focus
      // on a button. Text entry, and a browser shortcut held with Cmd, Ctrl
      // or Alt, are left alone.
      const isInteractive = Boolean(
        target?.closest("button, a, input, textarea, select, [contenteditable='true']"),
      );
      const letter = e.key.toLowerCase();
      const isSkipKey = e.key === "Escape" || e.key === " " || e.key === "Enter";
      if (
        phase === "playing" &&
        ((isSkipKey && (!isInteractive || e.key === "Escape")) || letter === "s")
      ) {
        e.preventDefault();
        keyboardFocusRef.current = true;
        skip();
      } else if (
        phase === "complete" &&
        letter === "r" &&
        !window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ) {
        keyboardFocusRef.current = true;
        replay(e.isTrusted);
      } else if (phase === "complete" && e.key === "Enter" && !isInteractive) {
        // A tap leaves focus on <body>, so a hardware Enter (iPad keyboard)
        // enters the world as the tap does. A focused button or link keeps
        // its own native Enter and Space.
        e.preventDefault();
        void enterWorld();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enterWorld, phase, replay, skip]);

  const stageStateClass =
    phase === "playing"
      ? "cine-stage is-playing"
      : phase === "complete"
        ? "cine-stage is-complete"
        : phase === "diving"
          ? "cine-stage is-complete is-diving"
          : "cine-stage";
  const stageClass = `${stageStateClass}${economyOpening ? " is-economy-opening" : ""}`;
  const isWorldTransitioning = phase === "diving";

  return (
    <main
      ref={stageRef}
      className={stageClass}
      aria-label="仮面ライダーサーガ Deception World オープニング"
      aria-busy={isWorldTransitioning}
      data-work-shortcuts={phase !== "idle" && !audit ? "available" : undefined}
      data-opening-entry={
        isWorldTransitioning ? "leaving" : phase === "complete" ? "ready" : "pending"
      }
    >
      <div className="cine-toolbar" hidden={isWorldTransitioning}>
        <Link
          ref={workIndexRef}
          to="/"
          search={{ view: "works" }}
          preload={false}
          className="cine-work-index"
          onClick={(e) => {
            if (e.detail === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
              noteKeyboardViewSwitch("dashboard");
            }
          }}
        >
          <img
            className="cine-work-index-art"
            src="/opening-work-index.webp"
            width={48}
            height={36}
            alt=""
            decoding="async"
            fetchPriority="low"
          />
          <span>作品を選ぶ</span>
        </Link>
        <button
          ref={skipRef}
          type="button"
          className="cine-ghost cine-skip"
          disabled={phase !== "playing"}
          // Once the title holds, SKIP has faded out of the picture: screen
          // readers no longer meet a dead スキップ ahead of ENTER THE WORLD.
          aria-hidden={phase === "complete" || phase === "diving" ? true : undefined}
          onClick={(e) => {
            // detail 0: pressed with Enter or Space, not a pointer.
            keyboardFocusRef.current = e.detail === 0;
            skip();
          }}
          aria-label="オープニングをスキップ"
          aria-keyshortcuts="Escape Enter Space S"
        >
          <SkipForward className="size-4" aria-hidden="true" />
          <span>スキップ</span>
          <kbd aria-hidden="true">ESC</kbd>
        </button>
        <div className="cine-progress" aria-hidden="true">
          <span />
        </div>
      </div>
      <div className="cine-camera" aria-hidden="true">
        <video
          key={videoKey}
          ref={videoRef}
          className="cine-atmosphere"
          poster="/atmosphere-poster.jpg"
          muted
          playsInline
          preload="none"
          loop
          onError={(event) => restoreAtmospherePoster(event.currentTarget)}
        />
        <div className="cine-light-field" />
        <CinematicDepthField />
      </div>
      <CinematicEditorialFrame />
      <CinematicLight />
      <CinematicHolo />
      <div className="cine-scanline" aria-hidden="true" />
      <div className="cine-flare" aria-hidden="true" />
      <HudRings rootRef={hudRef} />
      <Particles
        active={!economyOpening && phase === "playing"}
        lockupRef={lockupRef}
        logoRef={firstLogoRef}
        seekRef={audit ? particleSeekRef : undefined}
      />

      <div ref={lineRef} className="cine-line" />

      <div className="cine-stack">
        <div ref={lockupRef} className="cine-title-lockup">
          <GlassRings rootRef={ringsRef} />
          <div ref={logoBoxRef} className="cine-logo-wrap">
            <LogoLayer logo={OPENING_LOGO_FIRST} className="cine-logo-glow" />
            <LogoLayer logo={OPENING_LOGO_FIRST} className="cine-logo-echo cine-logo-echo-ice" />
            <LogoLayer logo={OPENING_LOGO_FIRST} className="cine-logo-echo cine-logo-echo-gold" />
            <LogoLayer
              logo={OPENING_LOGO_FINAL}
              className="cine-logo-core"
              imageRef={logoRef}
              alt="仮面ライダーサーガ Kamen Rider SA-GA Deception World"
              onLoad={syncLogoMask}
            />
            <LogoLayer
              logo={OPENING_LOGO_FIRST}
              className="cine-logo-first"
              imageRef={firstLogoRef}
              priority="high"
            />
            <div className="cine-logo-shine" />
            {/* The specular sweeps: light raking across the chrome (masked by the logo's alpha). */}
            <i className="cine-spec cine-spec-a" aria-hidden="true">
              <b />
            </i>
            <i className="cine-spec cine-spec-b" aria-hidden="true">
              <b />
            </i>
            <span className="cine-logo-frame" aria-hidden="true" />
          </div>
          {/* The burn: the WebGL canvas is appended here; the other layers are the CSS tier. */}
          <div ref={burnHostRef} className="cine-logo-burn" aria-hidden="true">
            <span className="cine-burn-light" />
            <span className="cine-burn-box">
              <span className="cine-burn-reveal">
                <LogoLayer logo={OPENING_LOGO_FINAL} className="cine-burn-art" />
                <LogoLayer logo={OPENING_LOGO_FINAL} className="cine-burn-art cine-burn-hot" />
              </span>
              <span className="cine-burn-wipe">
                <LogoLayer logo={OPENING_LOGO_FIRST} className="cine-burn-art" />
              </span>
              <span className="cine-burn-flame">
                <i />
                <i />
              </span>
              <span className="cine-burn-embers">
                {Array.from({ length: 10 }, (_, index) => (
                  <i key={index} />
                ))}
              </span>
            </span>
          </div>
          <div className="cine-title-caption" aria-hidden="true">
            <span>THE SECOND SAGA</span>
            <i />
            <span>DECEPTION WORLD</span>
          </div>
        </div>
      </div>

      <div className="cine-vignette" />
      <div className="cine-grain" />
      <div className="cine-letterbox top" />
      <div className="cine-letterbox bottom" />

      <div
        className="cine-chrome cine-replay-slot"
        aria-hidden={phase !== "complete"}
      >
        {phase === "complete" && !audit && (
          <nav className="cine-work-shortcuts" aria-label="ほかの作品">
            <GuardedLink
              to="/dream-chapter"
              beforeNavigate={abandon}
              assets={DREAM_CHAPTER_ENTER_ASSETS}
              className="cine-work-shortcut cine-work-shortcut-dream"
            >
              <span className="cine-work-shortcut-art">
                <img src="/dream-chapter-poster-thumb-05.jpeg" width={320} height={240} alt="" loading="lazy" decoding="async" />
              </span>
              <span className="cine-work-shortcut-caption">
                <span className="cine-work-shortcut-title">ドリームチャプター</span>
                <ScreeningEndedBadge />
              </span>
            </GuardedLink>
            <GuardedLink
              to="/final-stage"
              beforeNavigate={abandon}
              assets={SWEET_WAR_ENTER_ASSETS}
              className="cine-work-shortcut cine-work-shortcut-final"
            >
              <span className="cine-work-shortcut-art">
                <img src={SWEET_WAR_LOGO} width={640} height={427} alt="" loading="lazy" decoding="async" />
              </span>
              <span className="cine-work-shortcut-caption">
                <span className="cine-work-shortcut-title">スイートウォー</span>
                <span className="cine-work-shortcut-status">{SWEET_WAR_STATUS}</span>
              </span>
            </GuardedLink>
          </nav>
        )}
        <button
          ref={enterRef}
          type="button"
          className="cine-btn cine-btn-primary"
          disabled={phase !== "complete"}
          aria-label="ENTER THE WORLD（ディセプションワールドへ入る）"
          onPointerDown={primeDive}
          onPointerUp={primeDivePending}
          onPointerCancel={cancelDivePrime}
          onFocus={prepareDive}
          onClick={() => void enterWorld()}
        >
          <span>ENTER THE WORLD</span>
        </button>
        <button
          type="button"
          className="cine-btn cine-btn-secondary"
          disabled={phase !== "complete"}
          hidden={phase !== "complete"}
          onClick={(e) => {
            if (e.detail > 0 && performance.now() - completedAtRef.current < REPLAY_GUARD_MS)
              return;
            keyboardFocusRef.current = e.detail === 0;
            replay(e.isTrusted);
          }}
          aria-keyshortcuts="R"
        >
          <span className="inline-flex items-center gap-2">
            <RotateCcw className="size-3.5" aria-hidden="true" />
            もう一度
          </span>
        </button>
      </div>
    </main>
  );
}
