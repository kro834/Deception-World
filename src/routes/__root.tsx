import {
  lazy,
  Suspense,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentType,
  type ReactNode,
} from "react";
import { preload } from "react-dom";
import { isFinalStageRecord } from "@/lib/sweet-war";
import { GALLERY_CURTAIN_STICKERS } from "@/components/gallery/gallery-curtain-stickers";
import { scheduleGalleryStickerWarmup } from "@/lib/gallery-sticker-warmup";
import { DeferredCoreFonts, DeferredDisplayFonts, DeferredDreamFonts } from "@/components/site-display-fonts";
import {
  createRootRoute,
  HeadContent,
  Outlet,
  Scripts,
  useRouter,
  useRouterState,
} from "@tanstack/react-router";
import { importWithRetry } from "@/lib/chunk-retry.js";
import { EPISODE_SCENE_NATIVE_KEY, RECORD_RETURN_KEY } from "@/lib/reading-return-keys.js";
// An optional part's chunk is fetched again after a failure (a release
// rolling over, a dropped connection) before the part settles for an empty
// stand-in: React.lazy keeps its first outcome for the whole session, so a
// single failed fetch would otherwise leave the part empty until a reload.
// The component is picked after the import because a retry imports the
// chunk itself under a fresh URL, without the import's own `.then`. Where
// the bundle reaches the module through a namespace the chunk exports
// (`.then((m) => m.n)`), the part is found inside it; a part found nowhere
// is the empty stand-in.
function optionalLazy<M, P extends object>(
  loadChunk: () => Promise<M>,
  pick: (module: M) => ComponentType<P> | undefined,
): ComponentType<P> {
  const pickPart = (module: M) => {
    const part =
      pick(module) ??
      Object.values(module as object)
        .filter((value): value is M => !!value && typeof value === "object")
        .map(pick)
        .find(Boolean);
    if (!part) throw new Error("optional part missing from its chunk");
    return part;
  };
  const importModule = () =>
    importWithRetry(loadChunk).then((module) => ({ default: pickPart(module) }));
  return lazy(() =>
    importModule().catch(() => ({
      default: (() => null) as ComponentType<P>,
    })),
  );
}

const LibraryVisitTracker = optionalLazy(
  () => import("@/components/library/library-controls"),
  (m): ComponentType<{ pathname: string; hash?: string }> => m.LibraryVisitTracker,
);
const LazyInquiryNavigation = optionalLazy(
  () => import("@/components/library/inquiry-navigation"),
  (m): ComponentType<Record<string, never>> => m.InquiryNavigation,
);
const LazySiteDiscussion = optionalLazy(
  () => import("@/components/discussion/site-discussion"),
  (m): ComponentType<{ pathname: string }> => m.SiteDiscussion,
);
import { QuickSearchHost } from "@/components/search/quick-search-host";
import { WordPortalGate } from "@/components/portal/word-portal-gate";
import inquiryNavigationCss from "@/styles-inquiry-navigation.css?url";
import interactionChoreographyCss from "@/styles-interaction-choreography.css?url";
import { AuthProvider } from "@/lib/auth/provider";
import { PreviewHostBridge } from "@/components/preview-host-bridge";
const LazyLegacyDataRetirement = optionalLazy(
  () => import("@/components/legacy-data-retirement"),
  (m): ComponentType<Record<string, never>> => m.LegacyDataRetirement,
);
import { AppGuards as RouteAppGuards } from "@/components/route-scroll-guards";
import { LoadGateProvider } from "@/components/shared-navigation-shell";
import {
  createZeusButtonSettings,
  sharedZeusButtonContext,
  type SharedZeusButtonSettings,
  type ZeusButtonSettings,
} from "@/lib/zeus-button-context";

const LazyZeusButtonHost = optionalLazy(
  () => import("@/components/zeus-button"),
  (m): ComponentType<{ children: ReactNode; externalSettings?: ZeusButtonSettings }> =>
    m.ZeusButtonProvider,
);
const LazyIpadMenuMode = optionalLazy(
  () => import("@/components/ipad-menu-mode"),
  (m): ComponentType<Record<string, never>> => m.IpadMenuMode,
);
import { ContentProtection } from "@/components/content-protection";
import { OptionalPartBoundary } from "@/components/optional-part-boundary";
import { SkipLink } from "@/components/skip-link";
const LazyPhoneLandscapeMenu = optionalLazy(
  () => import("@/components/phone-landscape-menu"),
  (m): ComponentType<Record<string, never>> => m.PhoneLandscapeMenu,
);
import { RETIRED_ULTRA_MODE_SCRIPT } from "@/lib/retired-ultra-mode";
import { REXONANCE_LAYOUT_BOOT_SCRIPT } from "@/lib/rexonance-layout-gate.js";
import { watchOpenDialogs } from "@/lib/dialog-open-flag.js";
import { watchPageZoom } from "@/lib/page-zoom.js";
import { watchPresses } from "@/lib/press-feedback.js";
import { keepReadContent } from "@/lib/keep-read-content.js";
import { watchDynamicGui } from "@/lib/dynamic-gui.js";
import { watchFxMotion } from "@/lib/fx-motion.js";
import { watchRingMotion } from "@/lib/ring-motion.js";
import { watchPhraseFit } from "@/lib/phrase-fit.js";
import { watchRootScrollbar } from "@/lib/root-scrollbar.js";
import {
  hasScrollTimelines,
  releasePendingImages,
  releaseScrollTimelines,
} from "@/lib/release-pending-images.js";
import { startPerfHud } from "@/lib/perf-hud-gate.js";
import { SIDE_MENU_EARLY_INPUT_SCRIPT } from "@/lib/side-menu-early-input.js";
import { EARLY_PRESS_SCRIPT } from "@/lib/early-press.js";
import { initialHashScrollScript, watchShownEntryPops } from "@/lib/route-initial-hash-scroll.js";
import { STARTUP_RECOVERY_SCRIPT } from "@/lib/startup-recovery.js";
import { STYLESHEET_RECOVERY_SCRIPT } from "@/lib/stylesheet-recovery.js";
import { CAST_SIDE_SCRIPT } from "@/lib/cast-side";
import { getPresentedPathname } from "@/lib/route-family";
import androidPerformanceCss from "../styles-android-performance.css?url";
import ios18PerformanceCss from "../styles-ios18-performance.css?url";
import ios27EnhancementsCss from "../styles-ios27-enhancements.css?url";
import pickupStabilityCss from "../styles-pickup-stability.css?url";
import appCss from "../styles.css?url";
import routeTransitionsCss from "../styles-route-transitions.css?url";
import frostedControlsCss from "../styles-frosted-controls.css?url";
import futureInterfaceCss from "../styles-future-interface.css?url";
import nameWordsCss from "../styles-name-words.css?url";
import pickupVisibilityCss from "../styles-pickup-visibility.css?url";
import pressFeedbackCss from "../styles-press-feedback.css?url";
import chromeElevationCss from "../styles-chrome-elevation.css?url";
import transitionCinemaCss from "../styles-transition-cinema.css?url";
import openingPlatformCss from "../styles-opening-platform.css?url";
import openingFontsCss from "../styles-site-metric-faces.css?url";
import siteDisplayFontsCss from "../styles-site-display-fonts.css?url";
import fontSubsetsCoreCss from "../styles-font-subsets-core.css?url";
import fontSubsetsDisplayCss from "../styles-font-subsets-display.css?url";
import fontSubsetsDreamCss from "../styles-font-subsets-dream.css?url";
import controlOpticsCss from "../styles-control-optics.css?url";
import openingInterfaceCss from "../styles-opening-interface.css?url";
import innerInterfaceCss from "../styles-inner-interface.css?url";
import siteChromeCss from "../styles-site-chrome.css?url";
import { compactStylesheetGroups } from "@/lib/compact-stylesheet-groups";
import rexonanceCallsCss from "../styles-rexonance-calls.css?url";
import farFromEntryCss from "../styles-far-from-entry.css?url";
import illusionculumEntryCss from "../styles-illusionculum-entry.css?url";
import viewportChromeCss from "../styles-viewport-chrome.css?url";
import stageCss from "../styles-stage.css?url";
import stageShellCss from "../styles-stage-shell.css?url";
import openingShellCss from "../styles-opening-shell.css?url";
import sagaStreamlineCss from "../styles-saga-streamline.css?url";
import siteAstraCss from "../styles-site-astra.css?url";
import commandChromeCss from "../styles-command-chrome.css?url";
import dynamicGuiCss from "../styles-dynamic-gui.css?url";
import fxMotionCss from "../styles-fx-motion.css?url";
import futureSpectrumCss from "../styles-future-spectrum.css?url";
import ringCss from "../styles-ring.css?url";
import ringChromeCss from "../styles-ring-chrome.css?url";
import chromeUnifyCss from "../styles-chrome-unify.css?url";
import { DEVICE_PROFILE_SCRIPT } from "@/lib/device-profile-gate";
import { RETURN_ANCHORING_SCRIPT } from "@/lib/return-anchoring-gate.js";
import { IPAD_STANDALONE_VIEWPORT_SCRIPT } from "@/lib/ipad-standalone-viewport";
import { getViewportChrome, getViewportChromeColor } from "@/lib/viewport-chrome";
import { getRouteFamily, startsInWorldMode } from "@/lib/route-family";
import {
  DREAM_FONTS_URL,
  siteFontLinks,
  SITE_DISPLAY_FONTS_URL,
} from "@/lib/site-fonts";
const CIEL_BUTTON_SIZES = "(max-width: 560px) 48px, 80px";
const CIEL_BUTTON_SRCSET =
  "/ciel-button-20261018-144.webp 144w, /ciel-button-20261018-216.webp 216w, /ciel-button-20261018-360.webp 360w";

const APP_NAME = "Deception World";
const host = import.meta.env.VITE_PUBLIC_HOSTNAME;
const ogImage = host ? `https://${host}/og.jpg` : undefined;
const xBanner = host
  ? `https://og.grok.me/v1/banner.png?host=${encodeURIComponent(host)}&title=${encodeURIComponent(APP_NAME)}&color=000000`
  : undefined;

/* A root part that only watches the document (or keeps the reader's place)
   and draws nothing. An error thrown in one of its effects would otherwise
   reach the root route's own boundary, whose error page replaces the whole
   document; behind OptionalPartBoundary that part alone stops, as a missing
   optional chunk does, and the page stays. These parts live for the whole
   document (their effects run once), so a dropped one stays off until the
   next load rather than retrying on the next page: one that failed halfway
   could otherwise attach its listeners twice. */
function droppable(Part: ComponentType<Record<string, never>>) {
  function DroppablePart() {
    return (
      <OptionalPartBoundary>
        <Part />
      </OptionalPartBoundary>
    );
  }
  return DroppablePart;
}

/* The route scroll guards (src/components/route-scroll-guards.ts AppGuards) place the
   reader on arrival, reload and Back/Forward. Nothing on the page depends on
   them to show: without them the router's own scroll restoration and the
   browser's defaults apply. So a failure there drops them, not the page. The
   cleanups of their effects that had started run as they unmount, which lets
   go of the document flags they hold (data-route-restoring,
   data-route-scroll-settling). They are not retried on the next page: they
   read the document's reload position once, on their first render, and a
   remount would take a later page for that reload. */
const AppGuards = droppable(RouteAppGuards);

/* A link to a #section pressed twice (src/lib/route-initial-hash-scroll.js). */
const RepeatedSectionLinks = droppable(function RepeatedSectionLinks() {
  const { history } = useRouter();
  useEffect(() => watchShownEntryPops(history), [history]);
  return null;
});

/* html[data-page-zoomed]: a page enlarged with two fingers also moves sideways
   (src/lib/page-zoom.js). */
const PageZoomFlag = droppable(function PageZoomFlag() {
  useEffect(() => watchPageZoom(), []);
  return null;
});

/* html[data-dialog-open] stands in for :has(dialog[open]) in the World
   sheets' motion gates (src/lib/dialog-open-flag.js). */
const DialogOpenFlag = droppable(function DialogOpenFlag() {
  useEffect(() => watchOpenDialogs(), []);
  return null;
});

/* html[data-press-ready] + [data-press]: one press response on every control
   (src/lib/press-feedback.js, src/styles-press-feedback.css). */
const PressFeedback = droppable(function PressFeedback() {
  useEffect(() => watchPresses(), []);
  return null;
});

/* A page that was read before React took it over keeps what is on screen
   (src/lib/keep-read-content.js). Ahead of every part that arms an arrival. */
const KeepReadContent = droppable(function KeepReadContent() {
  useEffect(() => keepReadContent(), []);
  return null;
});

/* html[data-dg-ready] + .dg-reveal[data-dg-seen] / --dg-progress: the shared
   dynamic GUI kit (src/lib/dynamic-gui.js, src/styles-dynamic-gui.css). */
const DynamicGui = droppable(function DynamicGui() {
  useEffect(() => watchDynamicGui(), []);
  return null;
});

/* The gallery curtain's stickers, fetched and decoded on idle so they are on
   the cloth from the curtain's first frame (src/lib/gallery-sticker-warmup.ts). */
/* html[data-fx-ready] + [data-fx-hover]: the desktop tilt and magnet on a
   spring (src/lib/fx-motion.js, src/styles-fx-motion.css). */
const FxMotion = droppable(function FxMotion() {
  useEffect(() => watchFxMotion(), []);
  return null;
});

/* html[data-ring-ready] + .ring-enter[data-ring-in] / --ring-p / --ring-kick:
   the ring system's arrivals, scroll progress and scroll-linked bounce
   (src/lib/ring-motion.js, src/styles-ring.css). */
const RingMotion = droppable(function RingMotion() {
  useEffect(() => watchRingMotion(), []);
  return null;
});

/* dw-u[data-dw-fit]: a protected phrase unit wider than its own box may wrap
   (src/lib/phrase-fit.js, src/styles-name-words.css). */
const PhraseFit = droppable(function PhraseFit() {
  useEffect(() => watchPhraseFit(), []);
  return null;
});

/* html[data-root-scrollbar]: the page's scrollbar takes room, so its gutter
   stays open and a cover never changes the page's width
   (src/lib/root-scrollbar.js, src/styles.css). */
const RootScrollbar = droppable(function RootScrollbar() {
  useEffect(() => watchRootScrollbar(), []);
  return null;
});

/* Leaving a page releases it (audit #31, src/lib/release-pending-images.js): an
   <img> of a page that has gone and is still downloading (a slow or stalled
   connection) stays alive as a pending activity and holds the whole removed page
   (leaving /riders/saga with its pictures pending kept 2182 nodes). Every page
   is a child of <body>, so its removal is seen here and its unfinished
   pictures are ended; a node that is back in the document by then (moved, not
   removed) is left alone. */
const ReleaseRemovedPages = droppable(function ReleaseRemovedPages() {
  useEffect(() => {
    if (typeof MutationObserver !== "function") return undefined;
    const observer = new MutationObserver((records) => {
      for (const record of records)
        for (const node of record.removedNodes)
          if (
            node.nodeType === 1 &&
            ((node as Element).matches("main") || (node as Element).querySelector("main"))
          )
            releasePendingImages(node as Element);
    });
    observer.observe(document.body, { childList: true });
    return () => observer.disconnect();
  }, []);
  return null;
});

/* …and in WebKit its scroll-driven animations first, or nothing of the page is
   ever freed (releaseScrollTimelines). Ahead of the outlet, whose page goes in the
   same commit: React runs this cleanup before it takes that page's nodes out. */
const ReleaseLeavingPage = droppable(function ReleaseLeavingPage() {
  const router = useRouter();
  const page = useRouterState({ select: ({ matches }) => matches[matches.length - 1]?.pathname });
  const driven = useRef(false);
  const stayed = useRef<(() => void) | null>(null);
  useEffect(
    () =>
      router.subscribe("onBeforeNavigate", () => {
        driven.current = hasScrollTimelines();
      }),
    [router],
  );
  useLayoutEffect(() => {
    stayed.current?.();
    return () => {
      stayed.current = driven.current ? releaseScrollTimelines() : null;
    };
  }, [page]);
  return null;
});

/* ?perf=1: the on-device performance overlay, fetched only when on
   (src/lib/perf-hud-gate.js; src/lib/perf-hud.ts is a dynamic import). */
const PerfHudGate = droppable(function PerfHudGate() {
  useEffect(() => startPerfHud(), []);
  return null;
});

const GalleryStickerWarmup = droppable(function GalleryStickerWarmup() {
  useEffect(() => scheduleGalleryStickerWarmup(GALLERY_CURTAIN_STICKERS), []);
  return null;
});

function LibrarySession() {
  const location = useRouterState({ select: (state) => state.location });
  if (location.pathname === "/") return null;
  return (
    <OptionalPartBoundary resetKey={location.pathname}>
      <Suspense fallback={null}>
        <LibraryVisitTracker pathname={location.pathname} hash={location.hash} />
      </Suspense>
    </OptionalPartBoundary>
  );
}

// Direct visits to the reading pages usually have no return controls. Keep the
// SSR boundary and let the original owner handle every ambiguous or saved visit.
function InquiryNavigation() {
  const { pathname, href, state } = useRouterState({ select: (route) => route.location });
  const [first, forget] = useState(() => {
    if (
      typeof window === "undefined" ||
      !["/world", "/dream-chapter", "/gallery"].includes(pathname) ||
      href !== pathname ||
      window.location.pathname !== pathname ||
      window.location.search ||
      window.location.hash ||
      !state.__TSR_key ||
      !Number.isSafeInteger(state.__TSR_index)
    )
      return null;
    try {
      const [navigation] = performance.getEntriesByType(
        "navigation",
      ) as PerformanceNavigationTiming[];
      const entry = window.history.state;
      if (
        navigation?.type === "navigate" &&
        entry?.__TSR_key === state.__TSR_key &&
        entry.__TSR_index === state.__TSR_index &&
        !entry.episodeSceneJourney &&
        !entry.episodeSceneDocumentJourney &&
        window.sessionStorage.getItem(RECORD_RETURN_KEY) === null &&
        window.sessionStorage.getItem(EPISODE_SCENE_NATIVE_KEY) === null
      )
        return { href, key: state.__TSR_key, index: state.__TSR_index };
    } catch {
      // Blocked storage still supports in-memory return navigation.
    }
    return null;
  });
  const quiet =
    first &&
    first.href === href &&
    first.key === state.__TSR_key &&
    first.index === state.__TSR_index &&
    !state.episodeSceneJourney &&
    !state.episodeSceneDocumentJourney;
  useEffect(() => {
    // A later Back to this exact entry can carry a newly opened record.
    if (first && !quiet) forget(null);
  }, [first, quiet]);
  if (pathname === "/") return null;
  return (
    <OptionalPartBoundary resetKey={pathname}>
      <Suspense fallback={null}>{!quiet && <LazyInquiryNavigation />}</Suspense>
    </OptionalPartBoundary>
  );
}

function IpadMenuMode() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  if (pathname === "/") return null;
  return (
    <OptionalPartBoundary resetKey={pathname}>
      <Suspense fallback={null}>
        <LazyIpadMenuMode />
      </Suspense>
    </OptionalPartBoundary>
  );
}

function ZeusButtonHost({ shared }: { shared: SharedZeusButtonSettings }) {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const enabled = useSyncExternalStore(
    shared.subscribe,
    () => shared.enabled,
    () => true,
  );
  const settings = useMemo(() => ({ enabled, setEnabled: shared.setEnabled }), [enabled, shared]);
  if (pathname === "/") return null;
  return (
    <OptionalPartBoundary resetKey={pathname}>
      <Suspense fallback={null}>
        <LazyZeusButtonHost externalSettings={settings}>{null}</LazyZeusButtonHost>
      </Suspense>
    </OptionalPartBoundary>
  );
}

// The context value stays the same object for the whole visit; the switch's
// state is read through it (src/lib/zeus-button-context.ts says why).
function ZeusButtonProvider({ children }: { children: ReactNode }) {
  const [shared] = useState(createZeusButtonSettings);
  useEffect(() => shared.watch(), [shared]);
  const Context = sharedZeusButtonContext;
  const content = (
    <>
      {children}
      <ZeusButtonHost shared={shared} />
    </>
  );
  return Context ? <Context.Provider value={shared}>{content}</Context.Provider> : content;
}

// A missing record says so in the tab and to screen readers, as its heading
// does (the HTTP status is already 404). A route head deeper than this one
// still wins, so the rider route's own head names the same title.
const MISSING_RECORD_TITLE = "記録が見つかりません｜Deception World";

// Dashboard owns its fallback, replay never uses it. Keep Rexonance's
// reviewed font/entrance sequence intact. Ignore the shared root match.
const defersDisplayFonts = (routeId: string) =>
  routeId !== "/" && routeId !== "__root__" && routeId !== "/rexonance-saga";

export const Route = createRootRoute({
  head: ({ matches }) => ({
    meta: [
      { charSet: "utf-8" },
      {
        name: "viewport",
        content:
          "width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content",
      },
      {
        title: matches.some((match) => match.status === "notFound" || match._notFound)
          ? MISSING_RECORD_TITLE
          : APP_NAME,
      },
      { name: "description", content: "仮面ライダーサーガ Deception World — 映画オープニング" },
      // A missing record is not a page of its own; keep it out of search results.
      ...(matches.some((match) => match.status === "notFound" || match._notFound)
        ? [{ name: "robots", content: "noindex" }]
        : []),
      // Keep native Home Screen chrome in the router-owned, initial head.
      // A manifest alone enables installation, but the Apple status-bar
      // contract also needs its capable flag; do not rely on late injection.
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "black" },
      { name: "apple-mobile-web-app-title", content: APP_NAME },
      {
        name: "theme-color",
        content: getViewportChromeColor(matches.at(-1)?.routeId ?? ""),
      },
      { name: "color-scheme", content: "dark" },
      { name: "twitter:card", content: "summary_large_image" },
      { property: "og:type", content: "website" },
      { property: "og:title", content: APP_NAME },
      ...(ogImage
        ? [
            { property: "og:image", content: ogImage },
            { property: "og:image:width", content: "1200" },
            { property: "og:image:height", content: "630" },
          ]
        : []),
      ...(xBanner
        ? [
            { property: "x:game:image", content: xBanner },
            { property: "x:game:image:width", content: "1200" },
            { property: "x:game:image:height", content: "264" },
          ]
        : []),
    ],
    // Runs while the HTML is parsed: the device attributes on <html> (Android,
    // One UI, iOS 18, economy, native progress) are there at the first paint.
    scripts: [
      { children: IPAD_STANDALONE_VIEWPORT_SCRIPT },
      { children: DEVICE_PROFILE_SCRIPT },
      { children: RETIRED_ULTRA_MODE_SCRIPT },
      // The cast turn (owner 2026-12-03): the chosen side, before the first
      // paint, so every page shows it as a still.
      { children: CAST_SIDE_SCRIPT },
      { children: REXONANCE_LAYOUT_BOOT_SCRIPT },
      // These capture interactions only before the initial document hydrates.
      ...(import.meta.env.SSR
        ? [
            // Moved ahead of the stylesheets by its id (scripts/grok-pwa-shared.mjs).
            { id: "stylesheet-recovery", children: STYLESHEET_RECOVERY_SCRIPT },
            { children: SIDE_MENU_EARLY_INPUT_SCRIPT },
            // After the menu's own script, which stops the presses it keeps.
            { children: EARLY_PRESS_SCRIPT },
            { children: STARTUP_RECOVERY_SCRIPT },
            { children: initialHashScrollScript() },
            { children: RETURN_ANCHORING_SCRIPT },
          ]
        : []),
    ],
    links: compactStylesheetGroups([
      // The Zeus button's image, for every route that shows the button. The
      // opening (/) never renders it, so there the preload went unused (a
      // console warning on every visit, and a fetch beside the title's logo).
      // (The root's head sees every match; its type knows only its own id.)
      ...(matches.some((match) => (match.routeId as string) === "/")
        ? []
        : [
            {
              rel: "preload",
              as: "image",
              type: "image/webp",
              href: "/ciel-button-20261018-360.webp",
              imageSrcSet: CIEL_BUTTON_SRCSET,
              imageSizes: CIEL_BUTTON_SIZES,
              fetchPriority: "low" as const,
            },
          ]),
      { rel: "stylesheet", href: androidPerformanceCss },
      { rel: "stylesheet", href: ios18PerformanceCss },
      { rel: "stylesheet", href: ios27EnhancementsCss },
      // The title has no pickup/record UI. Keep the exact original order on every other route.
      ...(matches.some((match) => (match.routeId as string) === "/")
        ? []
        : [{ rel: "stylesheet", href: pickupStabilityCss }]),
      { rel: "icon", type: "image/png", sizes: "32x32", href: "/favicon-32.png" },
      { rel: "icon", type: "image/png", sizes: "64x64", href: "/favicon.png" },
      { rel: "stylesheet", href: appCss },
      { rel: "manifest", href: "/__grok/manifest.webmanifest" },
      { rel: "apple-touch-icon", sizes: "180x180", href: "/__grok/icon-180.png" },
      { rel: "stylesheet", href: routeTransitionsCss },
      { rel: "stylesheet", href: frostedControlsCss },
      { rel: "stylesheet", href: futureInterfaceCss },
      ...(matches.some((match) => (match.routeId as string) === "/")
        ? []
        : [
            { rel: "stylesheet", href: nameWordsCss },
            { rel: "stylesheet", href: pickupVisibilityCss },
          ]),
      { rel: "stylesheet", href: pressFeedbackCss },
      // The shared chrome (menu, announcements, covers, Zeus button, skip
      // link) in one grammar on every route; it outweighs the route sheets.
      { rel: "stylesheet", href: chromeElevationCss },
      { rel: "stylesheet", href: transitionCinemaCss },
      { rel: "stylesheet", href: rexonanceCallsCss },
      { rel: "stylesheet", href: farFromEntryCss },
      { rel: "stylesheet", href: illusionculumEntryCss },
      { rel: "stylesheet", href: viewportChromeCss },
      ...(matches.some((match) => (match.routeId as string) === "/")
        ? []
        : [{ rel: "stylesheet", href: inquiryNavigationCss }]),
      // The site-wide interface tokens; each page family scopes its own
      // stage sheet to html[data-family].
      { rel: "stylesheet", href: stageCss },
      // The command bar and the launcher menu, on every family.
      {
        rel: "stylesheet",
        href: matches.some((match) => (match.routeId as string) === "/")
          ? openingShellCss
          : stageShellCss,
      },
      // The 2026-10-16 key visual's pink light trails, site-wide (not on the
      // title, which is the logo itself).
      ...(matches.some((match) => (match.routeId as string) === "/")
        ? []
        : [
            { rel: "stylesheet", href: sagaStreamlineCss },
            { rel: "stylesheet", href: interactionChoreographyCss },
          ]),
      { rel: "stylesheet", href: siteAstraCss },
      { rel: "stylesheet", href: commandChromeCss },
      // The dynamic GUI kit (.dg-* classes), on every family, last.
      { rel: "stylesheet", href: dynamicGuiCss },
      // The future-motion layer (springs, scan arrivals, cascades), after the kit.
      { rel: "stylesheet", href: fxMotionCss },
      // Owner (2026-11-22): the ring system (円環 composition, springs with
      // overshoot, the bouncing expansion rule), then the shared chrome that
      // wears it. Right after the motion layer on every route (the title's
      // bundle included).
      { rel: "stylesheet", href: ringCss },
      { rel: "stylesheet", href: ringChromeCss },
      // The future spectrum: colour and surfaces over the shared chrome and
      // the base families (paint only; special, Dream, gallery and the title
      // excluded, so the title does not load it).
      ...(matches.some((match) => (match.routeId as string) === "/")
        ? []
        : [
            { rel: "stylesheet", href: futureSpectrumCss },
            // 2026-11-26: one header grammar over every page's bar (the DW
            // ring mark, one trigger, one height), after the spectrum's paint.
            { rel: "stylesheet", href: chromeUnifyCss },
          ]),
      ...(matches.some((match) => (match.routeId as string) === "/")
        ? [{ rel: "dns-prefetch", href: "https://fonts.gstatic.com" }]
        : [
            ...(matches.some((match) => (match.routeId as string) === "/dream-chapter")
              ? [{ rel: "preconnect", href: "https://fonts.googleapis.com" }]
              : []),
            {
              rel: "preconnect",
              href: "https://fonts.gstatic.com",
              crossOrigin: "anonymous" as const,
            },
          ]),
      // The local core sheet already contains the metric-corrected HUD face.
      // Keep all five metric faces critical. The large Noto fallback follows load.
      ...siteFontLinks(matches.some((match) => (match.routeId as string) === "/"))
        .filter(
          (link) =>
            link.href !== SITE_DISPLAY_FONTS_URL ||
            !matches.some((match) => defersDisplayFonts(match.routeId)),
        )
        .map((link) => ({
          ...link,
          href: link.href === SITE_DISPLAY_FONTS_URL ? siteDisplayFontsCss : openingFontsCss,
        })),
      // Owner (2026-11-06): Noto Sans JP and Zen Kaku Gothic New cut to the
      // site's own characters, served from here (scripts/build-font-subsets.mjs).
      // After the Google faces, so these are tried first; a character outside
      // them still falls through to Google's slice.
      { rel: "stylesheet", href: fontSubsetsCoreCss },
      ...(matches.some((match) => (match.routeId as string) === "/")
        ? []
        : [{ rel: "stylesheet", href: fontSubsetsDisplayCss }]),
      // Optical centring nudges for the icon+label pills, submits and chapter
      // tabs whose ink sat off the box centre. After the faces, so it is the last
      // sheet; the title's own sheets carry the nudges its controls need.
      ...(matches.some((match) => (match.routeId as string) === "/")
        ? []
        : [{ rel: "stylesheet", href: controlOpticsCss }]),
    ], [
      // These three device sheets are contiguous on every route.
      { href: openingPlatformCss, members: [androidPerformanceCss, ios18PerformanceCss, ios27EnhancementsCss] },
      ...(matches.some((match) => (match.routeId as string) === "/")
        ? [
            // Includes the same-path dashboard. Keep Tailwind standalone.
            { href: openingInterfaceCss, members: [
              routeTransitionsCss, frostedControlsCss, futureInterfaceCss, pressFeedbackCss,
              chromeElevationCss, transitionCinemaCss, rexonanceCallsCss, farFromEntryCss,
              illusionculumEntryCss, viewportChromeCss, stageCss, openingShellCss,
              siteAstraCss, commandChromeCss, dynamicGuiCss, fxMotionCss, ringCss, ringChromeCss,
            ] },
          ]
        : [
            // Continuous run before the independently warmed stage shell.
            // Its compiled sheet keeps the original cascade and image URLs.
            { href: innerInterfaceCss, members: [
              routeTransitionsCss, frostedControlsCss, futureInterfaceCss, nameWordsCss,
              pickupVisibilityCss, pressFeedbackCss, chromeElevationCss, transitionCinemaCss,
              rexonanceCallsCss, farFromEntryCss, illusionculumEntryCss, viewportChromeCss,
              inquiryNavigationCss, stageCss,
            ] },
            // Starts after stageShellCss so the opening can still warm just the
            // destination shell, without fetching the rest of its styles.
            { href: siteChromeCss, members: [
              sagaStreamlineCss, interactionChoreographyCss, siteAstraCss, commandChromeCss,
              dynamicGuiCss, fxMotionCss, ringCss, ringChromeCss, futureSpectrumCss, chromeUnifyCss,
            ] },
          ]),
    ]),
  }),
  component: RootDocument,
});

// The published Japanese glyphs are served locally. Request the supplemental
// faces after document load so a slow external stylesheet cannot hold it open.
// The local sheet comes last for the same priority on direct and in-app visits.
// On an in-app visit both are fetched as soon as Dream is asked for, and linked
// in the commit that shows it: seventy faces arriving on the page being left
// laid all of that page out again, behind the cover.
function DreamFontLinks({ shown }: { shown: boolean }) {
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  if (!shown) {
    preload(DREAM_FONTS_URL, { as: "style" });
    preload(fontSubsetsDreamCss, { as: "style" });
    return null;
  }
  return (
    <>
      {hydrated ? (
        <DeferredDreamFonts href={DREAM_FONTS_URL} subset={fontSubsetsDreamCss} />
      ) : (
        <noscript><link rel="stylesheet" href={DREAM_FONTS_URL} /></noscript>
      )}
      <link rel="stylesheet" href={fontSubsetsDreamCss} />
    </>
  );
}

function DiscussionAfterContent({ pathname }: { pathname: string }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    // This effect runs outside the lazy discussion's error boundary. Without
    // an observer we cannot follow the loading cover or the dashboard swap.
    if (pathname === "/login" || typeof MutationObserver !== "function") return;
    const root = document.documentElement;
    let timer = 0;
    let shown = false;
    const begin = () => {
      // "/" swaps the dashboard and the title in place (the deck's オープニング,
      // Back to the title): the page's comments belong to the dashboard only.
      if (pathname === "/" && !document.querySelector(".command-deck")) {
        window.clearTimeout(timer);
        timer = 0;
        if (shown) {
          shown = false;
          setReady(false);
        }
        return;
      }
      if (shown || timer || document.hidden || root.hasAttribute("data-loading")) return;
      timer = window.setTimeout(
        () => {
          timer = 0;
          if (document.hidden || root.hasAttribute("data-loading")) return;
          // "/" keeps watching for the title taking the dashboard's place.
          if (pathname !== "/") observer.disconnect();
          shown = true;
          setReady(true);
        },
        window.location.hash.startsWith("#discussion-") ? 0 : 280,
      );
    };
    const observer = new MutationObserver(begin);
    observer.observe(root, { attributeFilter: ["data-loading"] });
    if (pathname === "/") observer.observe(document.body, { childList: true, subtree: true });
    document.addEventListener("visibilitychange", begin);
    begin();
    return () => {
      observer.disconnect();
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", begin);
    };
  }, [pathname]);
  if (!ready) return null;
  return (
    <OptionalPartBoundary>
      <Suspense fallback={null}>
        <LazySiteDiscussion pathname={pathname} />
      </Suspense>
    </OptionalPartBoundary>
  );
}

const LEGACY_RETIREMENT_DONE_KEY = "dw_legacy_retirement_v1_done";
const PHONE_LANDSCAPE_MEDIA_QUERY = "(max-height: 500px) and (orientation: landscape)";

function LegacyDataRetirement() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    try {
      if (
        window.localStorage.getItem(LEGACY_RETIREMENT_DONE_KEY) === "1" &&
        window.sessionStorage.getItem(LEGACY_RETIREMENT_DONE_KEY) === "1"
      ) {
        return;
      }
    } catch {
      // Storage unavailable; still allow cleanup attempt to preserve retry contract.
    }
    let cancelled = false;
    const trigger = () => {
      if (!cancelled) setReady(true);
    };
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(trigger, { timeout: 3000 });
      return () => {
        cancelled = true;
        if (typeof window.cancelIdleCallback === "function") window.cancelIdleCallback(id);
      };
    }
    const timer = window.setTimeout(trigger, 1500);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, []);
  if (!ready) return null;
  return (
    <OptionalPartBoundary>
      <Suspense fallback={null}>
        <LazyLegacyDataRetirement />
      </Suspense>
    </OptionalPartBoundary>
  );
}

function PhoneLandscapeMenu() {
  const [matched, setMatched] = useState(false);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return undefined;
    const mql = window.matchMedia(PHONE_LANDSCAPE_MEDIA_QUERY);
    const sync = () => setMatched(mql.matches);
    sync();
    mql.addEventListener("change", sync);
    return () => mql.removeEventListener("change", sync);
  }, []);
  if (!matched) return null;
  return (
    <OptionalPartBoundary>
      <Suspense fallback={null}>
        <LazyPhoneLandscapeMenu />
      </Suspense>
    </OptionalPartBoundary>
  );
}

function RootDocument() {
  useEffect(() => {
    document.dispatchEvent(new Event("deception-world:startup-ready"));
  }, []);
  // The page on screen, not the one just asked for: the family, the edge colour
  // and the comments change in the commit that shows the new page.
  const pathname = useRouterState({ select: getPresentedPathname });
  const dreamShown = pathname === "/dream-chapter";
  const dreamAsked = useRouterState({
    select: (state) => state.location.pathname === "/dream-chapter",
  });
  const deferredDisplayFonts = useRouterState({
    select: ({ matches }) => matches.some((match) => defersDisplayFonts(match.routeId)),
  });
  const chrome = getViewportChrome(pathname);
  const family = getRouteFamily(pathname);
  const discussionPath = useRouterState({
    select: (state) => pathname === "/final-stage" && isFinalStageRecord(state.location.hash)
      ? "/final-stage#archive"
      : pathname,
  });
  // A missing record shows the 404, which never enters World mode.
  const found = useRouterState({
    select: ({ matches }) => !matches.some((match) => match.status === "notFound" || match._notFound),
  });
  // In the server's markup only: from hydration on, useWorldMode() owns the
  // attribute, and "prepaint" tells it that this page brought it.
  const worldMode =
    import.meta.env.SSR && found && startsInWorldMode(pathname)
      ? { "data-mode": "world", "data-mode-origin": "prepaint" }
      : undefined;
  return (
    <html
      lang="ja"
      data-viewport-chrome={chrome}
      data-family={family}
      {...worldMode}
      suppressHydrationWarning
    >
      <head>
        <HeadContent />
        {(dreamShown || dreamAsked) && <DreamFontLinks shown={dreamShown} />}
      </head>
      <body className="antialiased">
        <SkipLink />
        <ContentProtection />
        {chrome && <div className="viewport-chrome-cover" aria-hidden="true" />}
        {/* A slow start can reveal these controls before hydration. */}
        <aside id="startup-recovery" role="status" hidden suppressHydrationWarning>
          <p>
            一部の機能がまだ使えません。
            <span data-offline="" hidden suppressHydrationWarning>
              インターネットに接続してください。
            </span>
          </p>
          <div>
            <button type="button" data-reload="" suppressHydrationWarning>
              ページを再読み込み
            </button>
            <a data-archive="/world" hidden suppressHydrationWarning>
              WORLD ARCHIVEへ戻る
            </a>
            <button type="button" data-dismiss="">
              閉じる
            </button>
          </div>
        </aside>
        <LegacyDataRetirement />
        <PreviewHostBridge />
        <AuthProvider>
          <LoadGateProvider>
            <ReleaseLeavingPage />
            <ZeusButtonProvider>
              <RepeatedSectionLinks />
              <PageZoomFlag />
              <KeepReadContent />
              <AppGuards />
              <DialogOpenFlag />
              <PressFeedback />
              <LibrarySession />
              <Outlet />
              <DeferredCoreFonts />
              {deferredDisplayFonts && <DeferredDisplayFonts />}
              <DiscussionAfterContent key={discussionPath} pathname={discussionPath} />
              <InquiryNavigation />
              <DynamicGui />
              <FxMotion />
              <RingMotion />
              <PhraseFit />
              <RootScrollbar />
              <ReleaseRemovedPages />
              <PerfHudGate />
              <OptionalPartBoundary resetKey={pathname}>
                <QuickSearchHost />
                <WordPortalGate />
              </OptionalPartBoundary>
              <GalleryStickerWarmup />
              <IpadMenuMode />
              <PhoneLandscapeMenu />
            </ZeusButtonProvider>
          </LoadGateProvider>
        </AuthProvider>
        <Scripts />
      </body>
    </html>
  );
}
