import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
  type MouseEvent,
  type ReactNode,
} from "react";
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Images,
  RotateCcw,
  UsersRound,
  Search,
  Shield,
} from "lucide-react";
import { readLocalHistoryReturn, rememberLocalHistoryReturn } from "@/lib/local-history-return";
import { readDeckSelection, saveDeckSelection, type DeckSelection } from "@/lib/command-deck-selection";
import { watchRemovedImages } from "@/lib/release-pending-images.js";
import {
  COMMAND_DECK_LEAD_POSTER,
  drawWorldPoster,
  commandDeckArtworkSizes,
  observeCommandDeckLead,
  retainCommandDeckLead,
} from "@/lib/command-deck-poster";
import { WORLD_POSTERS, worldPosterImage } from "./world-posters";
import { ArtworkStage } from "@/components/artwork-stage/artwork-stage";
import { PosterDiscussionSlot } from "@/components/artwork-stage/poster-discussion-slot";
import { useDecodedArtworkFrames } from "@/components/artwork-stage/use-decoded-artwork-frames";
import { OPENING_LOGO_FIRST } from "@/lib/opening-logo";
import { LATEST_PUBLISHED_EPISODE } from "@/lib/episode-route-meta";
import { episodeThumbnail, LAUNCHER_TILE_IMAGES, posterImage } from "@/lib/thumbnail-images";
import { useLoadGate } from "@/components/shared-navigation-context";
import { useRouter } from "@tanstack/react-router";
import { waitForVisualPaint } from "@/lib/visual-paint";
import { watchSideMenuSwipeLifecycle } from "@/lib/side-menu-swipe-lifecycle.js";
import { ScreeningEndedBadge, isScreeningEnded } from "@/components/screening-ended";
import { SWEET_WAR_LOGO, SWEET_WAR_SRCSET, SWEET_WAR_STATUS, SWEET_WAR_TITLE } from "@/lib/sweet-war";
import {
  DREAM_CHAPTER_ENTER_ASSETS,
  SWEET_WAR_ENTER_ASSETS,
  WORLD_ENTER_ASSETS,
  assetsWarmed,
  isConstrainedConnection,
  preloadAssets,
  promoteQueuedAsset,
} from "@/lib/asset-loader";

type Artwork = { src: string; alt: string; width: number; height: number; srcSet?: string };
type FeaturedJump = { badge: string; label: string; href: string };
const SCENES = [
  {
    id: "world",
    name: "World",
    japanese: "ディセプションワールド",
    title: ["DECEPTION", "WORLD"],
    href: "/world",
    entryLabel: "世界に入る",
    chronology: "MAIN TIMELINE ／ アザト事変後〜現在",
    updateBadge: `EP.${LATEST_PUBLISHED_EPISODE.no} 公開中`,
    stageLead: `夢境戦役から一年後、アザト事変で砕けた碧栄の果て――物語は${LATEST_PUBLISHED_EPISODE.label}へ。`,
    featuredJump: {
      badge: "最新話",
      label: `${LATEST_PUBLISHED_EPISODE.label}を開く`,
      href: LATEST_PUBLISHED_EPISODE.href,
    } as FeaturedJump | undefined,
    accent: "#77d9ee",
    ink: "#c7f3fb",
    links: [
      { label: "物語", href: "/world#story", icon: BookOpen },
      { label: "ライダー", href: "/world#riders", icon: Shield },
      { label: "六詠", href: "/world#manager-archive", icon: UsersRound },
    ],
    artwork: WORLD_POSTERS,
  },
  {
    id: "dream",
    name: "Dream",
    japanese: "ドリームチャプター",
    title: ["DREAM", "CHAPTER"],
    href: "/dream-chapter",
    entryLabel: "ドリームチャプターへ",
    chronology: "PREQUEL -1 YR ／ 本編一年前・夢境戦役",
    updateBadge: "CASE 6「零れる」",
    stageLead: "怪作を取り戻すために戦うシエルたち。ドルミネンス本部の最深部で、怪作の内なる悪夢が目を覚ます。",
    featuredJump: {
      badge: "UPDATED · CASE 6",
      label: "CASE 6「零れる」— Resist Despair.",
      href: "/dream-chapter#dream-case-6",
    } as FeaturedJump | undefined,
    accent: "#bfb1f2",
    ink: "#eae2fb",
    links: [
      { label: "物語の記録", href: "/dream-chapter#cases", icon: BookOpen },
      { label: "登場人物", href: "/dream-chapter#characters", icon: UsersRound },
      { label: "絵看板", href: "/dream-chapter#posters", icon: Images },
    ],
    artwork: [
      {
        src: "/dream-chapter-poster-05.jpeg",
        alt: "ドリームチャプターのキービジュアル",
        width: 1448,
        height: 1086,
      },
      { src: "/dream-chapter-poster-01.jpeg", alt: "ドリームチャプターの絵看板 01", width: 1126, height: 1397 },
      { src: "/dream-chapter-poster-14.jpeg", alt: "ドリームチャプターの絵看板 14", width: 1280, height: 723 },
    ] satisfies Artwork[],
  },
  {
    id: "final",
    name: "Sweet War",
    japanese: "スイートウォー",
    title: ["SWEET", "WAR"],
    href: "/final-stage",
    entryLabel: "スイートウォーへ",
    chronology: null,
    updateBadge: undefined as string | undefined,
    stageLead: SWEET_WAR_STATUS,
    featuredJump: undefined as FeaturedJump | undefined,
    accent: "#ef8eb0",
    ink: "#fde0ea",
    links: [],
    artwork: [
      {
        src: "/sweet-war-logo.webp",
        srcSet: SWEET_WAR_SRCSET,
        alt: `${SWEET_WAR_TITLE}のロゴ`,
        width: 1536,
        height: 1024,
      },
    ] satisfies Artwork[],
  },
] as const;

// The line of time stands one print over each point, each the picture the site
// already gives that point: Dream's lead print, the record art of ヴィンクルム
// (world-map-data.ts ties the form to Azato and to ERA 04 「アザト事変＆
// ヴィンクルム覚醒」, with this very record as evidence), the episode's cover.
const CHRONO_NODES = [
  {
    phase: "PHASE 01 · 本編一年前",
    title: "夢境戦役（ドリームチャプター）",
    sub: "CASE 0–6『Resist Despair.』",
    href: "/dream-chapter#dream-case-6",
    tone: "#bfb1f2",
    print: {
      "data-build": "violet",
      src: "/dream-chapter-poster-05-768.webp",
      srcSet:
        "/work-posters/dream-1-384.webp 384w, /dream-chapter-poster-05-768.webp 768w, /dream-chapter-poster-05-1088.webp 1088w",
      sizes: "(max-width: 659px) 100vw, (max-width: 999px) 67vw, 38.1vw",
      width: 1448,
      height: 1086,
    },
  },
  {
    phase: "PHASE 02 · 本編前夜",
    title: "アザト事変",
    sub: "碧栄壊滅と偽りの討伐令の起点",
    href: "/world#wa-person-azato",
    tone: "#e5c88c",
    print: {
      "data-build": "gold",
      src: "/record-art/saga-vinculum-480.webp",
      srcSet: "/record-art/saga-vinculum-480.webp 480w, /record-art/saga-vinculum-960.webp 960w",
      sizes: "(max-width: 659px) 100vw, (max-width: 999px) 34vw, 19.1vw",
      width: 480,
      height: 720,
    },
  },
  {
    phase: `PHASE 03 · 本編開幕〜EP.${LATEST_PUBLISHED_EPISODE.no}`,
    title: `EP.01〜${LATEST_PUBLISHED_EPISODE.label}`,
    sub: "英国支部防衛戦から南極の地下要塞へ",
    href: LATEST_PUBLISHED_EPISODE.href,
    tone: "#77d9ee",
    print: {
      "data-build": "ice",
      src: LATEST_PUBLISHED_EPISODE.src,
      ...episodeThumbnail(LATEST_PUBLISHED_EPISODE.src, "hero"),
      sizes: "(max-width: 999px) 100vw, 42.9vw",
      width: 1024,
      height: 1536,
    },
  },
] as const;

const DECK_ARTWORK = SCENES.flatMap((scene, sceneIndex) =>
  scene.artwork.map((artwork, artIndex) => ({ artwork, artIndex, sceneIndex })),
);

const deckArtworkIndex = (sceneIndex: number, artIndex: number) =>
  DECK_ARTWORK.findIndex((item) => item.sceneIndex === sceneIndex && item.artIndex === artIndex);

const RIDERS = [
  ["saga", "サーガ"],
  ["realm", "レルム"],
  ["lore", "ローア"],
  ["vandal", "ヴァンダール"],
  ["leddic", "レディック"],
  ["argenome", "アルゲノム"],
  ["over-zeztz", "オーバーゼッツ"],
  ["cipher", "サイファー"],
] as const;

// サーガ stands at four places of the wall, so his print needs a larger copy
// than the launcher's (owner's portrait of 2026-12-23).
const SAGA_WALL_PRINT = {
  src: "/rider-saga-portrait-20261223-400.webp",
  srcSet:
    "/rider-saga-portrait-20261223-400.webp 400w, /rider-saga-portrait-20261223.webp 720w, /rider-saga-portrait-20261223-1024.webp 1024w",
  sizes: "(max-width: 759px) 50vw, 33.4vw",
};

// Three rooms in order of size: the lab with the same rider in three forms,
// then the map and the gallery, each on a print shown whole.
const LAB_FORMS = ["saga-rexonance", "saga-rexonance-max", "saga-rexonance-ultra"].map(
  (form, index) => ({
    src: `/record-art/${form}-20261221-480.webp`,
    srcSet: `/archive-media/thumbs/${form}-20261221.webp 240w, /record-art/${form}-20261221-480.webp 480w, /record-art/${form}-20261221-960.webp 960w`,
    sizes: index
      ? "(max-width: 759px) 34vw, 19.4vw"
      : "(max-width: 759px) 67vw, 38.7vw",
  }),
);
const DECK_DESTINATIONS = [
  {
    to: "/transformation-lab",
    label: "変身・フォーム研究室",
    prints: LAB_FORMS,
  },
  {
    to: "/world-map",
    label: "世界関係図",
    prints: [
      {
        src: "/poster-card-16-768.webp",
        srcSet: "/poster-card-16-768.webp 768w, /poster-card-16-delivery.webp 1672w",
        sizes: "(max-width: 759px) 55vw, 42vw",
      },
    ],
  },
  {
    to: "/gallery",
    label: "ギャラリー",
    prints: [
      {
        src: "/gallery/g03-480.webp",
        srcSet: "/gallery/g03-288.webp 288w, /gallery/g03-480.webp 480w, /gallery/g03-900.webp 900w",
        sizes: "(max-width: 759px) 46vw, 42vw",
      },
    ],
  },
] as const;

type Renderer = ReturnType<
  (typeof import("@/lib/command-deck-renderer"))["mountCommandDeckRenderer"]
>;
type Assembly = ReturnType<
  (typeof import("@/lib/command-deck-assembly"))["mountCommandDeckAssembly"]
>;
type HtmlCanvas = ReturnType<
  (typeof import("@/lib/command-deck-html-canvas"))["mountCommandDeckHtmlCanvas"]
>;

// An optional engine's chunk. A failed fetch stays failed in the browser's
// module map, so the next mount's plain import would fail again without a
// request: after a failure the chunk is taken through chunk-retry (once more
// at once under a fresh URL, and the module it brings is kept).
const ENGINE_RETRY = { attempts: 2, delays: [0], timeoutMs: 0 } as const;
function retriedEngine<T>(load: () => Promise<T>) {
  let retried: ((options?: typeof ENGINE_RETRY) => Promise<T>) | null = null;
  return (): Promise<T> =>
    retried
      ? retried(ENGINE_RETRY)
      : load().catch(async () => {
          const { keepRetriedImport } = await import("@/lib/chunk-retry.js");
          retried ??= keepRetriedImport(load);
          return retried(ENGINE_RETRY);
        });
}
const loadDeckRenderer = retriedEngine(() => import("@/lib/command-deck-renderer"));
const loadDeckHtmlCanvas = retriedEngine(() => import("@/lib/command-deck-html-canvas"));
const loadDeckAssembly = retriedEngine(() => import("@/lib/command-deck-assembly"));

function imageProps(art: Artwork, worldPrint: boolean) {
  if (worldPrint) return worldPosterImage(art);
  const sizes = commandDeckArtworkSizes(art.width, art.height, false);
  return {
    src: art.src,
    ...(art.srcSet ? { srcSet: art.srcSet } : posterImage(art.src, sizes)),
    sizes,
  };
}

/* A picture whose sources are set only when React commits it. On the first
   visit React builds the deck twice (the first render is interrupted and
   thrown away, never inserted). Chrome keeps any never-inserted <img> that
   has a srcset alive through a viewport listener on the document's media
   query matcher, and with it the whole discarded copy (~245 nodes held for
   the life of the document); on a slow network an eager <img> with a pending
   request holds it too. A ref runs only for the committed copy, so the
   thrown-away one never gets a source; the committed one gets sizes, srcset
   and src in the order React itself sets them, in the same commit. */
function CommittedImage({
  src,
  srcSet,
  sizes,
  imageRef,
  deferCoverPin,
  documentLead,
  ...props
}: Omit<ComponentProps<"img">, "ref"> & {
  imageRef?: RefObject<HTMLImageElement | null>;
  deferCoverPin?: boolean;
  documentLead?: boolean;
}) {
  const attach = useCallback(
    (node: HTMLImageElement | null) => {
      if (imageRef) imageRef.current = node;
      if (!node) return;
      // Initial document images already have their sources. The lead can
      // retain its selected source before hydration; leave the DOM intact.
      if (documentLead && node.hasAttribute("src")) return;
      if (documentLead && imageRef) {
        // A restored non-World tab has no preloaded image. Its original
        // server attributes describe the no-script fallback.
        node.alt = props.alt ?? "";
        node.width = Number(props.width);
        node.height = Number(props.height);
      }
      const set = (name: string, value: string | undefined) => {
        if (value === undefined) node.removeAttribute(name);
        else if (node.getAttribute(name) !== value) node.setAttribute(name, value);
      };
      if (srcSet === undefined && node.getAttribute("srcset") !== null) {
        // Rewriting a matching responsive cover can revalidate the same
        // URL in WebKit. The smallest active print cannot downsize. Pin it
        // when leaving the lead, or when the lead upgrades to a larger file.
        if (
          deferCoverPin &&
          node.currentSrc === src &&
          node.getAttribute("srcset") === COMMAND_DECK_LEAD_POSTER.srcSet
        ) return;
        // Pin the selected print before dropping the responsive candidates.
        // Removing sizes first lets WebKit request a temporary 100vw source.
        set("src", src);
        set("srcset", undefined);
        set("sizes", sizes);
        return;
      }
      set("sizes", sizes);
      set("srcset", srcSet);
      set("src", src);
    },
    [src, srcSet, sizes, imageRef, deferCoverPin, documentLead, props.alt, props.width, props.height],
  );
  // Only small previews have static sources. The head script sets the main
  // image before hydration and the ref can still start it if that script failed.
  const initial =
    documentLead && !imageRef && typeof document === "undefined"
      ? { sizes, srcSet, src, fetchPriority: "low" as const }
      : {};
  return (
    <img
      {...props}
      {...initial}
      data-world-entry={documentLead && imageRef ? "" : undefined}
      suppressHydrationWarning={documentLead}
      ref={attach}
    />
  );
}

type DeckIntent = { to: string; priority: "low" | "auto" | "high" };

function useDeckWarmup(
  to: string,
  assets: readonly string[],
  prepare: ReturnType<typeof useLoadGate>["prepare"],
) {
  const router = useRouter();
  const warmed = useRef<DeckIntent | null>(null);
  return (priority: DeckIntent["priority"]) => {
    if (priority !== "high" && isConstrainedConnection()) return;
    void prepare?.();
    const previous = warmed.current;
    if (previous?.to === to) {
      if (priority === "high" && previous.priority !== "high") {
        previous.priority = priority;
        for (const url of assets) promoteQueuedAsset(url);
      }
      return;
    }
    const intent = { to, priority };
    warmed.current = intent;
    // Either leg can fail while the other never settles. Release only this
    // reservation and let a new gesture try again, without an automatic loop.
    const release = () => {
      if (warmed.current === intent) warmed.current = null;
    };
    void Promise.resolve().then(() => router.preloadRoute({ to })).then((matches) => {
      if (!matches || matches.some((match) => match.status === "error")) release();
    }, release);
    if (assets.length) {
      void Promise.resolve().then(() => preloadAssets(assets, () => undefined, intent.priority)).then(() => {
        if (!assetsWarmed(assets)) release();
      }, release);
    }
  };
}

function DeckLink({
  href,
  ...props
}: {
  href: string;
  className?: string;
  children: ReactNode;
  "aria-label"?: string;
}) {
  const [to, hash] = href.split("#");
  const assets =
    to === "/world"
      ? WORLD_ENTER_ASSETS
      : to === "/dream-chapter"
        ? DREAM_CHAPTER_ENTER_ASSETS
        : to === "/final-stage"
          ? SWEET_WAR_ENTER_ASSETS
          : [];
  const { go, prepare } = useLoadGate();
  const warmDestination = useDeckWarmup(to, assets, prepare);
  const hoverTimer = useRef<number | null>(null);
  const stopHover = () => {
    if (hoverTimer.current === null) return;
    window.clearTimeout(hoverTimer.current);
    hoverTimer.current = null;
  };
  useEffect(() => stopHover, []);
  const warm = (priority: "low" | "high") => {
    stopHover();
    warmDestination(priority);
  };
  return (
    <a
      {...props}
      href={href}
      onPointerEnter={(event) => {
        if (event.pointerType === "touch") return;
        stopHover();
        hoverTimer.current = window.setTimeout(() => warm("low"), 85);
      }}
      onPointerLeave={stopHover}
      onFocus={() => warm("low")}
      onTouchStart={() => warm("high")}
      onClick={(event) => {
        if (
          event.defaultPrevented ||
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        ) return;
        stopHover();
        event.preventDefault();
        event.stopPropagation();
        if (event.detail !== 0) event.currentTarget.blur();
        void go({ to, hash, assets, focusDestination: event.detail === 0 });
      }}
    />
  );
}

/** The primary World door retains the title's existing covered dive. Other
 * deck links keep their own route transitions and their native href fallback. */
function DeckWorldEntry({
  logoRef,
  children,
}: {
  logoRef: RefObject<HTMLImageElement | null>;
  children: ReactNode;
}) {
  const { beginOpeningHandoff, go, prepare } = useLoadGate();
  const warmDestination = useDeckWarmup("/world", WORLD_ENTER_ASSETS, prepare);
  const pending = useRef<symbol | null>(null);
  const mounted = useRef(true);
  const navigating = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      // History already cancels the provider; a query-only departure can
      // unmount this door before go() takes ownership of its cover as well.
      if (pending.current && !navigating.current) {
        document.dispatchEvent(new CustomEvent("deception-world:cancel-route-transition"));
      }
    };
  }, []);

  const enterWorld = async (keyboard: boolean, sourceAnchor: HTMLAnchorElement) => {
    const logo = logoRef.current;
    if (pending.current) return;
    if (!logo) {
      await go({ to: "/world", assets: WORLD_ENTER_ASSETS, focusDestination: keyboard }).catch(
        () => undefined,
      );
      return;
    }
    const request = Symbol();
    pending.current = request;
    navigating.current = false;
    const preparation = prepare?.("enter-world");
    if (preparation && preparation !== true) {
      const href = window.location.href;
      // Releasing a cancelled press must not wait for the module. A second
      // press can own the same link by the time the first promise resolves.
      const cancel = () => {
        if (pending.current === request) pending.current = null;
      };
      const cancelOtherActivation = (event: globalThis.MouseEvent) => {
        if (event.button !== 0 || !(event.target instanceof Element)) return;
        // A menu request supersedes entry even if the menu module is still loading.
        if (event.target.closest(".command-deck-menu button.side-panel-trigger")) {
          cancel();
          return;
        }
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        const link = event.target.closest("a[href]");
        if (link && link !== sourceAnchor) cancel();
      };
      window.addEventListener("popstate", cancel);
      window.addEventListener("pagehide", cancel);
      document.addEventListener("click", cancelOtherActivation, true);
      const ready = await preparation.finally(() => {
        window.removeEventListener("popstate", cancel);
        window.removeEventListener("pagehide", cancel);
        document.removeEventListener("click", cancelOtherActivation, true);
      });
      if (!mounted.current || pending.current !== request || window.location.href !== href) {
        cancel();
        return;
      }
      if (!ready) {
        pending.current = null;
        if (window.navigator.onLine !== false) window.location.assign("/world");
        return;
      }
    }
    const measured = logo.getBoundingClientRect();
    const viewport = window.visualViewport;
    const left = viewport?.offsetLeft ?? 0;
    const top = viewport?.offsetTop ?? 0;
    const width = Math.max(1, viewport?.width ?? window.innerWidth);
    const height = Math.max(1, viewport?.height ?? window.innerHeight);
    // Start from the logo on the work tab whenever it is inside the viewport.
    const ringX = measured.left + measured.width * 0.573;
    const ringY = measured.top + measured.height * 0.315;
    const visible =
      measured.width > 0 &&
      measured.height > 0 &&
      ringX >= left &&
      ringX <= left + width &&
      ringY >= top &&
      ringY <= top + height;
    const fallbackWidth = Math.min(208, width * 0.72);
    const fallbackHeight = (fallbackWidth * 2) / 3;
    const logoRect = visible
      ? measured
      : {
          left: left + width * 0.5 - fallbackWidth * 0.573,
          top: top + height * 0.42 - fallbackHeight * 0.315,
          width: fallbackWidth,
          height: fallbackHeight,
        };
    const hudSize = Math.min(620, width * 0.84);
    const started = beginOpeningHandoff({
      logoRect,
      // The CSS dial must expand around the same ring as the logo. Its
      // default viewport-centred box belongs to the old centred title.
      hudRect: {
        left: logoRect.left + logoRect.width * 0.573 - hudSize / 2,
        top: logoRect.top + logoRect.height * 0.315 - hudSize / 2,
        width: hudSize,
        height: hudSize,
      },
      logoSrc: logo.currentSrc || logo.src || undefined,
      videoCurrentTime: 0,
      videoPlaying: false,
      reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
      economy: document.documentElement.dataset.worldEffects === "economy",
    });
    if (!started) {
      pending.current = null;
      return;
    }
    try {
      // Share the title's two-paint handoff, including its frozen-tab fail-safe.
      await waitForVisualPaint();
      if (!mounted.current) return;
      navigating.current = true;
      await go({
        to: "/world",
        assets: WORLD_ENTER_ASSETS,
        transitionCovered: true,
        focusDestination: keyboard,
      });
    } catch {
      // LoadGate owns cancellation and releases the cover. A failed entry may
      // be retried from the same dashboard without a local disabled state.
    } finally {
      pending.current = null;
    }
  };
  const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    event.preventDefault();
    event.stopPropagation();
    if (event.detail !== 0) event.currentTarget.blur();
    void enterWorld(event.detail === 0, event.currentTarget);
  };
  return (
    <a
      href="/world"
      className="command-deck-enter"
      aria-label="ディセプションワールドの世界に入る"
      onPointerEnter={(event) => { if (event?.pointerType !== "touch") warmDestination("auto"); }}
      onFocus={() => warmDestination("auto")}
      onTouchStart={() => warmDestination("high")}
      onClick={onClick}
    >
      {children}
    </a>
  );
}

// The title and the dashboard replace each other on "/". A switch made from
// the keyboard (the title's 作品を選ぶ, the deck's オープニング) removes the
// focused control with its view, so the arriving view takes focus instead of
// <body>. The title (title-sequence.tsx) shares this key; whichever view
// mounts next clears it.
const VIEW_FOCUS_KEY = "dw-home-view-focus";
function noteKeyboardViewSwitch(to: "title" | "dashboard") {
  try {
    window.sessionStorage.setItem(VIEW_FOCUS_KEY, to);
  } catch { /* Focus then stays where the browser leaves it. */ }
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

/** The eight riders. A dossier opened from the keyboard gives focus back to
 * its rider on return within the same tab. */
function RiderWall({ children }: { children: ReactNode }) {
  const router = useRouter();
  const wall = useRef<HTMLElement>(null);
  useEffect(() => {
    const element = wall.current;
    if (!element) return;
    const restoreOrigin = () => {
      const previous = readLocalHistoryReturn()?.value;
      if (!previous) return;
      const origin = [...element.querySelectorAll("a")].find((a) => a.pathname === previous);
      if (origin) {
        origin.focus({ preventScroll: true });
        rememberLocalHistoryReturn({ value: "" });
      }
    };
    restoreOrigin();
    // Back can cancel a pending dossier before React unmounts this wall.
    return router.subscribe("onResolved", ({ toLocation }) => {
      if (toLocation.pathname === "/") restoreOrigin();
    });
  }, [router]);
  return (
    <section
      ref={wall}
      className="command-deck-riders"
      id="command-deck-riders"
      aria-labelledby="command-deck-riders-title"
      data-ring-chain="off"
      onClickCapture={(event) => {
        if (event.detail || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        const link = (event.target as Element).closest<HTMLAnchorElement>("a[href]");
        if (link) rememberLocalHistoryReturn({ value: link.pathname });
      }}
    >
      {children}
    </section>
  );
}

// A document draw is shared with the streamed image. For client-side visits
// a history key distinguishes a new entrance from Back/Forward.
const historyPosters = new Map<string, DeckSelection>();

function initialDeckSelection(): DeckSelection {
  const first = { scene: 0, artwork: 0 };
  if (typeof window === "undefined") return first;
  const entry = window.history?.state?.__TSR_key;
  const previous = entry && historyPosters.get(entry);
  if (previous) return previous;
  let saved = null;
  try {
    saved = readDeckSelection(window.sessionStorage, SCENES.map((item) => item.artwork.length));
  } catch { /* Storage is optional. */ }
  const documentChoice = (window as Window & { __dwPoster?: number }).__dwPoster;
  if (documentChoice !== undefined && Number.isInteger(documentChoice) &&
      documentChoice >= 0 && documentChoice < SCENES[0].artwork.length) {
    return { ...saved, scene: 0, artwork: documentChoice };
  }
  if (documentChoice === -1 && saved) {
    const navigation = window.performance?.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    if (navigation?.type === "back_forward") return saved;
    return { ...saved, artwork: drawWorldPoster(SCENES[saved.scene].artwork.length, saved.artwork) };
  }
  return { ...saved, scene: 0, artwork: drawWorldPoster(SCENES[0].artwork.length, saved?.scene === 0 ? saved.artwork : saved?.lastWorld) };
}

function deckKeyIndex(event: KeyboardEvent, index: number, total: number) {
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
    return null;
  switch (event.key) {
    case "ArrowLeft": return (index + total - 1) % total;
    case "ArrowRight": return (index + 1) % total;
    case "Home": return 0;
    case "End": return total - 1;
    // Work tabs start as links. Poster buttons already handle Space natively.
    case " ": return event.currentTarget.tagName === "A" ? index : null;
    default: return null;
  }
}

type PosterSwipe = {
  pointerId: number;
  x: number;
  y: number;
  scrollX: number;
  scrollY: number;
  href: string;
};
const POSTER_SWIPE_EDGE = 32;
const MENU_OPEN_INPUT = "deception-world:side-menu-open-input";
const posterPageZoomed = () => {
  const scale = window.visualViewport?.scale ?? 1;
  return scale < 0.99 || scale > 1.01;
};
const posterSwipeAvailable = () => {
  const page = document.documentElement.dataset;
  return !document.hidden && !posterPageZoomed() && !(
    page.sideMenuOpen || page.dialogOpen || page.loading ||
    page.routeCover || page.openingHandoffActive || page.routeRestoring
  );
};

/** All navigation and artwork are server-rendered; the canvas layers only add light and depth. */
export function CommandDeck({
  onReplay,
  documentLead = false,
  menuTrigger,
}: {
  onReplay?: () => void;
  documentLead?: boolean;
  /** The site menu's trigger, last in the bar (owner 2026-12-17, O3). */
  menuTrigger?: ReactNode;
}) {
  const [initial] = useState(initialDeckSelection);
  const [activeSceneIndex, setSceneIndex] = useState(initial.scene);
  const initialIndex = deckArtworkIndex(initial.scene, initial.artwork);
  const [interactive, setInteractive] = useState(false);
  const sceneIndex = documentLead && !interactive ? 0 : activeSceneIndex;
  const swipe = useRef<PosterSwipe | null>(null);
  const posterContacts = useRef(new Map<number, string>());
  const rootRef = useRef<HTMLDivElement>(null);
  const logoRef = useRef<HTMLImageElement>(null);
  const rendererHost = useRef<HTMLDivElement>(null);
  const htmlHost = useRef<HTMLDivElement>(null);
  const renderer = useRef<Renderer | null>(null);
  const htmlCanvas = useRef<HtmlCanvas | null>(null);
  const assembly = useRef<Assembly | null>(null);
  const currentScene = useRef(initial.scene);
  const requestedArtwork = useRef(initialIndex);
  const lastPrint = useRef([initial.lastWorld, initial.lastDream, initial.lastFinal]);
  const artworkRequest = useRef(0);
  const activeArtworkRef = useRef<HTMLImageElement>(null);
  const artworkChoicesRef = useRef<HTMLDivElement>(null);
  const { frames, show, load, settle, cancel, finishPrevious } = useDecodedArtworkFrames(true, initialIndex);
  const [posterFailure, setPosterFailure] = useState<number | null>(null);
  const [brokenArtworkKey, setBrokenArtworkKey] = useState<number | null>(null);
  const [firstArtworkReady, setFirstArtworkReady] = useState(false);
  const [leadSource, setLeadSource] = useState<string | null>(null);
  const [failedCover, setFailedCover] = useState<string | null>(null);
  const scene = SCENES[sceneIndex];
  const activeFrame = frames.current;
  const shown = DECK_ARTWORK[activeFrame.index];
  const artIndex =
    shown.sceneIndex === sceneIndex && brokenArtworkKey !== frames.current.key
      ? shown.artIndex
      : null;
  const readyForControls = interactive || !documentLead;
  const presentedIndex = readyForControls ? artIndex : 0;
  const artwork = scene.artwork[presentedIndex ?? 0];
  const hasPosterChoices = scene.artwork.length > 1;
  const failedArtwork = posterFailure === null ? null : DECK_ARTWORK[posterFailure];
  const canRetryArtwork = failedArtwork?.sceneIndex === sceneIndex;
  const pending = frames.pending ? DECK_ARTWORK[frames.pending.index] : null;

  const waitingForInitialArtwork = activeFrame.key === 0 && artIndex !== null && !firstArtworkReady;
  // The active World tab can share the smallest responsive print until
  // the lead changes. Other works keep the last loaded World file pinned.
  const sharingLead = activeFrame.index === 0 || (activeFrame.key === 0 && initial.scene === 0);
  const worldCover =
    leadSource ??
    (sharingLead && brokenArtworkKey !== activeFrame.key
      ? COMMAND_DECK_LEAD_POSTER.previewSrc
      : null);
  const previewIndex = artIndex ?? pending?.artIndex ?? (posterFailure === null ? 0 : DECK_ARTWORK[posterFailure].artIndex);

  // Keep arrow, swipe and restored selections in view without scrolling the page.
  useEffect(() => {
    const strip = artworkChoicesRef.current;
    if (!strip || artIndex === null || sceneIndex !== 0) return;
    const reveal = () => {
      const button = strip.children[artIndex];
      if (!button || strip.scrollWidth <= strip.clientWidth) return;
      const selected = button.getBoundingClientRect();
      const bounds = strip.getBoundingClientRect();
      if (selected.left < bounds.left) strip.scrollLeft += selected.left - bounds.left;
      else if (selected.right > bounds.right) strip.scrollLeft += selected.right - bounds.right;
    };
    reveal();
    // Resizing the rail changes each snap point. WebKit can retain the old
    // pixel offset. Follow layout changes only, never a manual horizontal swipe.
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(reveal);
    observer.observe(strip);
    return () => observer.disconnect();
  }, [sceneIndex, artIndex]);

  const rememberSelection = useCallback((selectedScene: number, selectedArtwork: number) => {
    lastPrint.current[selectedScene] = selectedArtwork;
    const choice = {
      scene: selectedScene,
      artwork: selectedArtwork,
      lastWorld: lastPrint.current[0],
      lastDream: lastPrint.current[1],
      lastFinal: lastPrint.current[2],
    };
    const entry = window.history?.state?.__TSR_key;
    if (entry) {
      historyPosters.set(entry, choice);
      if (historyPosters.size > 40) historyPosters.delete(historyPosters.keys().next().value!);
    }
    try {
      saveDeckSelection(window.sessionStorage, choice);
    } catch {
      /* Storage may be blocked by browser policy. */
    }
  }, []);

  const requestArtwork = useCallback(async (
    selectedScene: number,
    selectedArtwork: number,
    retry = false,
  ) => {
    const next = deckArtworkIndex(selectedScene, selectedArtwork);
    const requestId = ++artworkRequest.current;
    const retryControl = retry ? document.activeElement : null;
    requestedArtwork.current = next;
    if (!retry) setPosterFailure(null);
    const ready = await show(next, { retry });
    if (artworkRequest.current !== requestId) return;
    setPosterFailure(ready ? null : next);
    if (!ready) return;
    rememberSelection(selectedScene, selectedArtwork);
    if (retryControl && retryControl === document.activeElement) {
      const target = artworkChoicesRef.current?.querySelectorAll("button")[selectedArtwork] ??
        rootRef.current?.querySelector<HTMLElement>(".command-deck-enter");
      target?.focus({ preventScroll: true });
    }
  }, [rememberSelection, show]);

  // A newer selection can supersede a poster whose request has never settled.
  // Stop only the discarded print, keeping the visible and fading frames live.
  useEffect(() => watchRemovedImages(rootRef.current), []);

  useEffect(() => {
    const contacts = posterContacts.current;
    const cancel = () => { swipe.current = null; };
    const reset = () => {
      cancel();
      contacts.clear();
    };
    const onDown = (event: globalThis.PointerEvent) => {
      // A trackpad or mouse click takes over from an unfinished direct gesture.
      if (event.pointerType === "mouse" && event.button === 0) cancel();
      if (event.pointerType !== "touch" && event.pointerType !== "pen") return;
      // A primary contact starts a new sequence for its pointer type.
      // The previous up may have gone to another document. A pen and a
      // finger can both be primary, so never evict the other type here.
      if (event.isPrimary && contacts.size) {
        for (const [id, type] of contacts) {
          if (type === event.pointerType) contacts.delete(id);
        }
      }
      contacts.set(event.pointerId, event.pointerType);
      cancel();
    };
    const onEnd = (event: globalThis.PointerEvent) => {
      contacts.delete(event.pointerId);
      if (event.type === "pointercancel" && event.pointerId === swipe.current?.pointerId) cancel();
    };
    const onTouchStart = (event: TouchEvent) => {
      if (event.touches.length > 1) cancel();
    };
    const onZoom = () => { if (posterPageZoomed()) cancel(); };
    const onClick = (event: globalThis.MouseEvent) => {
      if (event.button === 0 && event.target instanceof Element &&
          event.target.closest(".command-deck-menu button.side-panel-trigger")) cancel();
    };
    const stopLifecycle = watchSideMenuSwipeLifecycle(reset, window, document);
    const capture = { capture: true, passive: true };
    const viewport = window.visualViewport;
    // An extra contact can arrive on any element, including controls outside the panel.
    window.addEventListener("pointerdown", onDown, capture);
    window.addEventListener("pointerup", onEnd, capture);
    window.addEventListener("pointercancel", onEnd, capture);
    window.addEventListener("touchstart", onTouchStart, capture);
    window.addEventListener("contextmenu", cancel, capture);
    window.addEventListener("popstate", reset);
    window.addEventListener(MENU_OPEN_INPUT, cancel);
    document.addEventListener("click", onClick, capture);
    viewport?.addEventListener("resize", onZoom);
    return () => {
      stopLifecycle();
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("pointerup", onEnd, true);
      window.removeEventListener("pointercancel", onEnd, true);
      window.removeEventListener("touchstart", onTouchStart, true);
      window.removeEventListener("contextmenu", cancel, true);
      window.removeEventListener("popstate", reset);
      window.removeEventListener(MENU_OPEN_INPUT, cancel);
      document.removeEventListener("click", onClick, true);
      viewport?.removeEventListener("resize", onZoom);
    };
  }, []);

  useEffect(() => {
    setInteractive(true);
    // Arrived from the title's 作品を選ぶ by keyboard: its link is gone.
    if (takeKeyboardViewSwitch("dashboard")) {
      rootRef.current
        ?.querySelector<HTMLElement>("#command-deck-main")
        ?.focus({ preventScroll: true });
    }
    delete (window as Window & { __dwPoster?: number }).__dwPoster;
    rememberSelection(initial.scene, initial.artwork);
    return () => {
      artworkRequest.current += 1;
    };
  }, [initial, rememberSelection]);

  useEffect(() => {
    const image = activeArtworkRef.current;
    if (image && activeFrame.index === 0 && artIndex === 0) return observeCommandDeckLead(image);
  }, [activeFrame, artIndex]);

  useEffect(() => {
    const image = activeArtworkRef.current;
    if (!image?.complete) return;
    if (image.naturalWidth > 0) {
      if (activeFrame.key === 0) setFirstArtworkReady(true);
      if (sharingLead) {
        setFailedCover(null);
        setLeadSource(activeFrame.index === 0 ? retainCommandDeckLead(image) : image.currentSrc || image.src);
      }
    } else if (image.getAttribute("src")) {
      setBrokenArtworkKey(activeFrame.key);
      setPosterFailure((failed) => failed ?? activeFrame.index);
    }
  }, [activeFrame, sharingLead]);

  // Unlike switched posters the first image has no pending frame to
  // time out. Offer the same retry while still accepting a late load.
  useEffect(() => {
    const image = activeArtworkRef.current;
    if (!waitingForInitialArtwork || pending || !image || image.complete) return;
    const deadline = window.setTimeout(() => {
      if (activeArtworkRef.current !== image || (image.complete && image.naturalWidth > 0)) return;
      setBrokenArtworkKey(activeFrame.key);
      if (requestedArtwork.current === activeFrame.index) {
        setPosterFailure((failed) => failed ?? activeFrame.index);
      }
    }, 8000);
    return () => window.clearTimeout(deadline);
  }, [activeFrame, pending, waitingForInitialArtwork]);

  useEffect(() => {
    const root = rootRef.current;
    const host = rendererHost.current;
    const projection = htmlHost.current;
    if (!root || !host || !projection) return;
    let disposed = false;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const economy = document.documentElement.dataset.worldEffects === "economy";
    const supportsProjection = !economy && typeof HTMLCanvasElement !== "undefined" &&
      "requestPaint" in HTMLCanvasElement.prototype;
    let ready = false;
    let rendererRequested = false;
    let projectionRequested = false;
    let assemblyRequested = false;
    let rendererNear = typeof IntersectionObserver === "undefined";
    let projectionNear = rendererNear;
    const paused = () => document.hidden || motion.matches ||
      document.documentElement.dataset.openingHandoffActive === "true";

    // The backdrop and gallery tile can be several screens apart. They
    // observe their own visibility after mounting. Neither import should
    // hold up the other, even if one chunk never answers.
    const mount = () => {
      if (!ready || disposed || document.hidden || motion.matches) return;
      if (rendererNear && !rendererRequested) {
        rendererRequested = true;
        observer?.unobserve(host);
        void loadDeckRenderer().then(({ mountCommandDeckRenderer }) => {
          if (disposed) return;
          renderer.current = mountCommandDeckRenderer(host, {
            economy,
            maxDpr: economy ? 1 : 1.5,
          });
          renderer.current.setScene(currentScene.current);
          renderer.current.setPaused(paused());
        }).catch(() => { /* Keep the static stage. */ });
      }
      // The pictures below build themselves as the reader scrolls. Until this
      // arrives, and wherever it cannot run, they stand as they were served.
      // Forced colours ask for a plain page: there they simply stand too.
      if (!economy && !assemblyRequested && !window.matchMedia("(forced-colors: active)").matches) {
        assemblyRequested = true;
        void loadDeckAssembly().then(({ mountCommandDeckAssembly }) => {
          if (disposed || motion.matches) {
            assemblyRequested = false;
            return;
          }
          assembly.current = mountCommandDeckAssembly(root);
          assembly.current.setPaused(paused());
        }).catch(() => { /* Keep the finished pictures. */ });
      }
      if (supportsProjection && projectionNear && !projectionRequested) {
        projectionRequested = true;
        observer?.unobserve(projection);
        void loadDeckHtmlCanvas().then(({ mountCommandDeckHtmlCanvas }) => {
          if (disposed) return;
          const activeScene = SCENES[currentScene.current];
          htmlCanvas.current = mountCommandDeckHtmlCanvas(projection, {
            title: activeScene.title.join(" "),
            subtitle: activeScene.japanese,
            accent: activeScene.accent,
          });
          htmlCanvas.current.setPaused(paused());
        }).catch(() => { /* Keep the visible DOM title. */ });
      }
    };
    const observer = typeof IntersectionObserver === "undefined" ? null :
      new IntersectionObserver((entries) => {
        for (const entry of entries) {
          if (entry.target === host) rendererNear = entry.isIntersecting;
          if (entry.target === projection) projectionNear = entry.isIntersecting;
        }
        mount();
      }, { rootMargin: "100px" });
    observer?.observe(host);
    if (supportsProjection) observer?.observe(projection);
    const pause = () => {
      const stop = paused();
      renderer.current?.setPaused(stop);
      htmlCanvas.current?.setPaused(stop);
      if (motion.matches && assembly.current) {
        assembly.current.dispose();
        assembly.current = null;
        assemblyRequested = false;
      }
      assembly.current?.setPaused(stop);
      if (!stop) mount();
    };
    // These reflections are optional. On a slow link, even a low-priority
    // module request can compete for bandwidth with the visible poster.
    const leadPoster = activeArtworkRef.current;
    let mountTimer: number | undefined;
    let posterDeadline: number | undefined;
    const scheduleMount = () => {
      if (posterDeadline !== undefined) window.clearTimeout(posterDeadline);
      if (mountTimer !== undefined) return;
      mountTimer = window.setTimeout(() => {
        ready = true;
        mount();
      }, 180);
    };
    if (leadPoster && !leadPoster.complete) {
      leadPoster.addEventListener("load", scheduleMount, { once: true });
      leadPoster.addEventListener("error", scheduleMount, { once: true });
      posterDeadline = window.setTimeout(scheduleMount, 8000);
    } else {
      scheduleMount();
    }
    document.addEventListener("visibilitychange", pause);
    document.addEventListener("deception-world:opening-handoff", pause);
    motion.addEventListener("change", pause);
    return () => {
      disposed = true;
      window.clearTimeout(mountTimer);
      window.clearTimeout(posterDeadline);
      leadPoster?.removeEventListener("load", scheduleMount);
      leadPoster?.removeEventListener("error", scheduleMount);
      observer?.disconnect();
      document.removeEventListener("visibilitychange", pause);
      document.removeEventListener("deception-world:opening-handoff", pause);
      motion.removeEventListener("change", pause);
      renderer.current?.dispose();
      htmlCanvas.current?.dispose();
      assembly.current?.dispose();
      renderer.current = null;
      htmlCanvas.current = null;
      assembly.current = null;
    };
  }, []);

  const selectScene = (index: number) => {
    if (index === currentScene.current) return;
    swipe.current = null;
    currentScene.current = index;
    setSceneIndex(index);
    const nextArt = drawWorldPoster(SCENES[index].artwork.length, lastPrint.current[index]);
    rememberSelection(index, nextArt);
    const retry = frames.current.index === deckArtworkIndex(index, nextArt) &&
      brokenArtworkKey === frames.current.key;
    void requestArtwork(index, nextArt, retry);
    const next = SCENES[index];
    renderer.current?.setScene(index);
    renderer.current?.pulse();
    htmlCanvas.current?.update({
      title: next.title.join(" "),
      subtitle: next.japanese,
      accent: next.accent,
    });
  };
  const selectArt = (next: number) => {
    swipe.current = null;
    const index = deckArtworkIndex(currentScene.current, next);
    if (
      index === frames.pending?.index ||
      (!pending && next === artIndex && posterFailure === null)
    ) return;
    const retry = index === frames.current.index && brokenArtworkKey === frames.current.key;
    void requestArtwork(currentScene.current, next, retry);
    renderer.current?.pulse();
  };
  const turnArt = (direction: number) => {
    const total = SCENES[currentScene.current].artwork.length;
    const requested = DECK_ARTWORK[requestedArtwork.current].artIndex;
    selectArt((requested + direction + total) % total);
  };
  const startArtSwipe = (event: PointerEvent<HTMLDivElement>) => {
    if (!hasPosterChoices || (event.pointerType !== "touch" && event.pointerType !== "pen")) return;
    swipe.current = null;
    if (event.defaultPrevented || !event.isPrimary ||
        posterContacts.current.size > 1 || !posterSwipeAvailable()) return;
    if (!(event.target as Element).closest(".artwork-stage__aperture")) return;
    if (event.pointerType === "touch") {
      // Match the iPhone menu's 32px edge and leave the opposite edge to Back.
      const viewport = window.visualViewport;
      const left = viewport?.offsetLeft ?? 0;
      const right = left + (viewport?.width ?? window.innerWidth);
      if (event.clientX <= left + POSTER_SWIPE_EDGE || event.clientX >= right - POSTER_SWIPE_EDGE) return;
    }
    swipe.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      scrollX: window.scrollX,
      scrollY: window.scrollY,
      href: window.location.href,
    };
  };
  const cancelArtSwipe = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerId === swipe.current?.pointerId) swipe.current = null;
  };
  const finishArtSwipe = (event: PointerEvent<HTMLDivElement>) => {
    const start = swipe.current;
    if (!start || start.pointerId !== event.pointerId) return;
    swipe.current = null;
    if (
      event.defaultPrevented ||
      !posterSwipeAvailable() ||
      start.href !== window.location.href ||
      start.scrollX !== window.scrollX ||
      start.scrollY !== window.scrollY
    ) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) >= 36 && Math.abs(dx) > 1.5 * Math.abs(dy)) {
      // This gesture changes the poster without a click or a focus change.
      // Only a completed swipe supersedes a pending menu, never a scroll.
      document.dispatchEvent(new CustomEvent("deception-world:deck-poster-swipe"));
      turnArt(dx < 0 ? 1 : -1);
    }
  };
  const movePoster = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const next = deckKeyIndex(event, index, scene.artwork.length);
    if (next === null) return;
    event.preventDefault();
    // Focus follows the requested print immediately. The existing decode
    // gate still owns the pressed state, announcement and history write.
    event.currentTarget.parentElement?.querySelectorAll("button")[next]?.focus();
    selectArt(next);
  };
  const moveWorkTab = (event: KeyboardEvent<HTMLAnchorElement>, index: number) => {
    const next = deckKeyIndex(event, index, SCENES.length);
    if (next === null) return;
    event.preventDefault();
    selectScene(next);
    event.currentTarget.parentElement?.querySelectorAll<HTMLAnchorElement>("a")[next]?.focus();
  };

  return (
    <div
      ref={rootRef}
      className="command-deck"
      data-scene={scene.id}
      style={{ "--deck-accent": scene.accent, "--deck-accent-ink": scene.ink } as CSSProperties}
    >
      <a className="command-deck-skip" href="#command-deck-main">
        本文へスキップ
      </a>
      <div className="command-deck-engine" ref={rendererHost} aria-hidden="true" />
      <div className="command-deck-grain" aria-hidden="true" />
      {/* The selected work's key art as the deck's air: a pre-baked, blurred
          and darkened plate (public/command-deck-backdrop-20261203), chosen by
          data-scene in CSS so only the selected work's plate is fetched. */}
      <div key={scene.id} className="command-deck-backdrop" aria-hidden="true">
        <span className="command-deck-backdrop-shaft" />
        <span className="command-deck-backdrop-aurora" />
      </div>
      <header className="command-deck-header">
        <DeckLink href="/" className="command-deck-brand" aria-label="Deception World トップ">
          <span className="command-deck-brand-mark" aria-hidden="true">
            D<span>W</span>
          </span>
          <span>
            仮面ライダーサーガ
            <br />
            <strong>Deception World</strong>
          </span>
        </DeckLink>
        <nav aria-label="共通ナビゲーション" className="command-deck-header-nav">
          <DeckLink href="/library" aria-label="ライブラリ">
            <BookOpen size={18} aria-hidden="true" />
            <span>ライブラリ</span>
          </DeckLink>
          <DeckLink href="/search" aria-label="全文検索">
            <Search size={19} aria-hidden="true" />
            <span>全文検索</span>
          </DeckLink>
          <a
            href="/?opening=1"
            aria-label="オープニング"
            className="command-deck-replay"
            onClick={(event) => {
              if (
                !onReplay ||
                event.defaultPrevented ||
                event.button !== 0 ||
                event.metaKey ||
                event.ctrlKey ||
                event.shiftKey ||
                event.altKey
              )
                return;
              event.preventDefault();
              if (event.detail === 0) noteKeyboardViewSwitch("title");
              onReplay();
            }}
          >
            <RotateCcw size={16} aria-hidden="true" />
            <span>オープニング</span>
          </a>
        </nav>
        {menuTrigger ? <div className="command-deck-menu">{menuTrigger}</div> : null}
      </header>

      <main id="command-deck-main" className="command-deck-main dg-focus-scope" tabIndex={-1}>
        <section
          className="command-deck-works"
          aria-label="作品選択"
          style={{ "--selected-work": sceneIndex } as CSSProperties}
        >
          <nav
            className="command-deck-scene-buttons"
            role={interactive ? "tablist" : undefined}
            aria-label="作品を切り替える"
          >
            {SCENES.map((item, index) => (
              <a
                key={item.id}
                id={`command-deck-tab-${item.id}`}
                href={item.href}
                data-work={item.id}
                role={interactive ? "tab" : undefined}
                aria-selected={interactive ? sceneIndex === index : undefined}
                aria-controls={interactive ? "command-deck-work-panel" : undefined}
                tabIndex={interactive && sceneIndex !== index ? -1 : undefined}
                className={sceneIndex === index ? "is-selected" : undefined}
                style={{ "--work-accent": item.accent } as CSSProperties}
                onKeyDown={(event) => moveWorkTab(event, index)}
                onClick={(event) => {
                  if (
                    event.defaultPrevented ||
                    event.button !== 0 ||
                    event.metaKey ||
                    event.ctrlKey ||
                    event.shiftKey ||
                    event.altKey
                  )
                    return;
                  event.preventDefault();
                  selectScene(index);
                }}
              >
                <CommittedImage
                  className="command-deck-work-cover"
                  {...(item.id === "world" && worldCover && worldCover !== failedCover
                    ? {
                        // Only the server's initial preview is exempt from
                        // source writes. Updates and failure recovery still run.
                        documentLead: documentLead && !leadSource,
                        ...(!documentLead && !leadSource && imageProps(item.artwork[0], item.id === "world")),
                        src: worldCover,
                        deferCoverPin:
                          activeFrame.index === 0 && artIndex === 0 &&
                          worldCover.endsWith(COMMAND_DECK_LEAD_POSTER.smallestSrc),
                        onError: () => setFailedCover(worldCover),
                      }
                    : item.id === "final" ? { src: SWEET_WAR_LOGO, fetchPriority: "low" }
                    : {
                        src: `/work-posters/${item.id}-1-384.webp`,
                        srcSet: `/work-posters/${item.id}-1-112.webp 112w, /work-posters/${item.id}-1-384.webp 384w`,
                        sizes: "(min-width: 1260px) 235px, (min-width: 660px) 19vw, 30vw",
                      })}
                  alt=""
                  width={item.artwork[0].width}
                  height={item.artwork[0].height}
                  decoding="async"
                />
                <span className="command-deck-work-index" aria-hidden="true">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <span className="command-deck-work-caption">
                  <strong lang="en">{item.name}</strong>
                  <span className="command-deck-scene-ja">
                    {item.id === "world" ? (
                      <>
                        ディセプション
                        <wbr />
                        ワールド
                      </>
                    ) : item.id === "final" ? (
                      <>
                        スイート
                        <wbr />
                        ウォー
                      </>
                    ) : (
                      <>
                        ドリーム
                        <wbr />
                        チャプター
                      </>
                    )}
                  </span>
                </span>
                {item.id === "world" && (
                  <span className="command-deck-logo-panel" aria-hidden="true">
                    <CommittedImage
                      {...OPENING_LOGO_FIRST}
                      imageRef={logoRef}
                      sizes="(max-width: 659px) 52px, 66px"
                      alt=""
                      width="1536"
                      height="1024"
                      decoding="async"
                    />
                  </span>
                )}
                {isScreeningEnded(item.href) ? <ScreeningEndedBadge /> : null}
                {item.updateBadge ? (
                  <span className="command-deck-edition-badge">{item.updateBadge}</span>
                ) : null}
                {sceneIndex === index && (
                  <Check className="command-deck-work-check" size={16} aria-hidden="true" />
                )}
              </a>
            ))}
          </nav>
          <div
            id="command-deck-work-panel"
            className="command-deck-work-panel"
            style={{ "--deck-art-ratio": (artwork.width / artwork.height).toFixed(4) } as CSSProperties}
            role={interactive ? "tabpanel" : "region"}
            aria-labelledby={`command-deck-tab-${scene.id}`}
            onPointerDown={startArtSwipe}
            onPointerUp={finishArtSwipe}
            onPointerCancel={cancelArtSwipe}
            onPointerLeave={cancelArtSwipe}
            onLostPointerCapture={cancelArtSwipe}
          >
            <ArtworkStage
              variant="home"
              className="command-deck-artwork-stage"
              mediaMoving={!!frames.previous}
              artwork={{ ...artwork, id: `${scene.id}-${presentedIndex ?? 0}` }}
              media={
                <>
                  {documentLead && !interactive && (
                    <noscript>
                      <div className="artwork-stage__image artwork-stage__image--current">
                        <img {...imageProps(SCENES[0].artwork[0], true)} alt={SCENES[0].artwork[0].alt} />
                      </div>
                    </noscript>
                  )}
                  {[frames.previous, frames.current, frames.pending].map((frame) => {
                    if (!frame) return null;
                    const item = DECK_ARTWORK[frame.index];
                    const inScene = item.sceneIndex === sceneIndex || !readyForControls;
                    const staged = frame === frames.pending;
                    const active = frame === frames.current;
                    const broken = brokenArtworkKey === frame.key;
                    const waiting = active && waitingForInitialArtwork &&
                      (!documentLead || (interactive && item.sceneIndex !== 0));
                    const layer = staged ? "pending" : active ? "current" : "out";
                    return (
                      <div
                        key={frame.key}
                        className={`artwork-stage__image artwork-stage__image--${layer}`}
                        data-failed={broken || undefined}
                        onAnimationEnd={layer === "out" ? (event) => {
                          if (event.target === event.currentTarget &&
                              (event.animationName === "artwork-stage-out" ||
                               event.animationName === "artwork-stage-fade")) {
                            finishPrevious(frame);
                          }
                        } : undefined}
                        aria-hidden={!readyForControls || !active || !inScene || broken || waiting || undefined}
                        inert={!active || !inScene}
                        style={staged || !inScene || broken || waiting ? { visibility: "hidden" } : undefined}
                      >
                        <CommittedImage
                          {...imageProps(item.artwork, SCENES[item.sceneIndex].id === "world")}
                          documentLead={documentLead && frame.key === 0}
                          imageRef={active && inScene ? activeArtworkRef : undefined}
                          width={item.artwork.width}
                          height={item.artwork.height}
                          alt={active ? item.artwork.alt : ""}
                          decoding="async"
                          onLoad={(event) => {
                            if (active && frame.key === 0) setFirstArtworkReady(true);
                            if (active && (sharingLead || (failedCover && item.sceneIndex === 0))) {
                              const image = event.currentTarget;
                              setFailedCover(null);
                              setLeadSource(frame.index === 0 ? retainCommandDeckLead(image) : image.currentSrc || image.src);
                            }
                            if (staged) void load(frame, event.currentTarget);
                            else if (active && (broken || frame.key === 0)) {
                              if (requestedArtwork.current === frame.index) {
                                // The original may recover while a duplicate retry is decoding.
                                if (frames.pending?.index === frame.index) {
                                  ++artworkRequest.current;
                                  cancel();
                                }
                                if (inScene && posterFailure === frame.index &&
                                  document.activeElement?.closest(".command-deck-poster-recovery")) {
                                  const target = artworkChoicesRef.current?.querySelectorAll("button")[item.artIndex] ??
                                    rootRef.current?.querySelector<HTMLElement>(".command-deck-enter");
                                  target?.focus({ preventScroll: true });
                                }
                              }
                              // A deadline may have queued failure before this render sees it.
                              setBrokenArtworkKey((key) => (key === frame.key ? null : key));
                              setPosterFailure((failed) => (failed === frame.index ? null : failed));
                            }
                          }}
                          onError={() => {
                            if (staged) settle(frame, false);
                            else if (active) {
                              setBrokenArtworkKey(frame.key);
                              // A responsive source can fail on the outgoing print
                              // while the next selection is decoding or awaiting commit.
                              if (inScene && requestedArtwork.current === frame.index) {
                                setPosterFailure((failed) => failed ?? frame.index);
                              }
                            }
                          }}
                        />
                      </div>
                    );
                  })}
                  {readyForControls && (waitingForInitialArtwork || artIndex === null) && (
                    <div
                      className="command-deck-poster-placeholder"
                      aria-hidden="true"
                      style={{
                        backgroundImage: scene.id === "final"
                          ? `url("${SWEET_WAR_LOGO}")`
                          : `url("/work-posters/${scene.id}-${previewIndex + 1}-112.webp")`,
                      }}
                    >
                      {(waitingForInitialArtwork || pending) && <span>読み込み中…</span>}
                    </div>
                  )}
                </>
              }
              controls={(hasPosterChoices || canRetryArtwork) && (
                <div className="command-deck-frame-tools">
                  {hasPosterChoices && (
                    <div
                      className="command-deck-art-controls"
                      role="group"
                      aria-label="ビジュアル切替"
                    >
                      <button type="button" disabled={!interactive} onClick={() => turnArt(-1)} aria-label="前のビジュアル">
                        <ChevronLeft size={20} aria-hidden="true" />
                      </button>
                      <div
                        ref={artworkChoicesRef}
                        className="command-deck-art-strip"
                        role="group"
                        aria-label="ポスターを選ぶ"
                      >
                        {scene.artwork.map((item, index) => (
                          <button
                            type="button"
                            key={item.src}
                            aria-label={`${index + 1}枚目、${item.alt}`}
                            aria-pressed={presentedIndex === index}
                            data-pending={pending?.artIndex === index || undefined}
                            disabled={!interactive}
                            onKeyDown={(event) => movePoster(event, index)}
                            onClick={() => selectArt(index)}
                          >
                            <CommittedImage
                              src={`/work-posters/${scene.id}-${index + 1}-112.webp`}
                              documentLead={documentLead && !interactive}
                              fetchPriority={index >= 3 ? "low" : undefined}
                              alt=""
                              width={item.width}
                              height={item.height}
                              decoding="async"
                            />
                          </button>
                        ))}
                      </div>
                      <button type="button" disabled={!interactive} onClick={() => turnArt(1)} aria-label="次のビジュアル">
                        <ChevronRight size={20} aria-hidden="true" />
                      </button>
                      <span
                        className="command-deck-art-count"
                        aria-live="polite"
                        aria-atomic="true"
                        aria-busy={pending !== null}
                      >
                        <b>{presentedIndex == null ? "–" : String(presentedIndex + 1).padStart(2, "0")}</b>
                        <span aria-hidden="true">/</span>
                        <span className="command-deck-sr">枚目、全</span>
                        {String(scene.artwork.length).padStart(2, "0")}
                        <span className="command-deck-sr">枚</span>
                      </span>
                      <PosterDiscussionSlot />
                    </div>
                  )}
                  {canRetryArtwork && (
                    <div className="command-deck-poster-recovery">
                      <span role="status">画像を読み込めませんでした。</span>
                      <button
                        type="button"
                        aria-disabled={pending !== null}
                        onClick={() => {
                          if (!pending) {
                            void requestArtwork(sceneIndex, failedArtwork.artIndex, true);
                          }
                        }}
                      >
                        {pending ? "読み込み中" : "再試行"}
                      </button>
                    </div>
                  )}
                </div>
              )}
            >
              <div className="command-deck-select">
                <div className="command-deck-title">
                  {scene.chronology && (
                    <p className="command-deck-chronology-kicker">
                      <span>{scene.chronology}</span>
                      {scene.updateBadge ? (
                        <span className="command-deck-kicker-pill">{scene.updateBadge}</span>
                      ) : null}
                    </p>
                  )}
                  <h1 key={scene.id} lang="en" aria-label={scene.title.join(" ")}>
                    <span>{scene.title[0]}</span>
                    <span>{scene.title[1]}</span>
                  </h1>
                  <p className="command-deck-stage-lead">{scene.stageLead}</p>
                </div>
                {scene.id === "world" ? (
                  <DeckWorldEntry logoRef={logoRef}>
                    <strong>{scene.entryLabel}</strong>
                    <ArrowRight size={22} aria-hidden="true" />
                  </DeckWorldEntry>
                ) : (
                  <DeckLink className="command-deck-enter" href={scene.href}>
                    <strong>{scene.entryLabel}</strong>
                    <ArrowRight size={22} aria-hidden="true" />
                  </DeckLink>
                )}
                {scene.featuredJump ? (
                  <div className="command-deck-featured-jump">
                    <DeckLink href={scene.featuredJump.href}>
                      <span className="command-deck-featured-badge">{scene.featuredJump.badge}</span>
                      <strong>{scene.featuredJump.label}</strong>
                      <ArrowUpRight size={16} aria-hidden="true" />
                    </DeckLink>
                  </div>
                ) : null}
                {scene.links.length > 0 && (
                  <nav
                    className="command-deck-chapter-links"
                    aria-label={`${scene.japanese}の内容`}
                  >
                    {scene.links.map(({ href, label, icon: Icon }) => (
                      <DeckLink key={href} href={href}>
                        <Icon size={17} aria-hidden="true" />
                        <span>{label}</span>
                      </DeckLink>
                    ))}
                  </nav>
                )}
              </div>
            </ArtworkStage>
          </div>
        </section>

        <nav className="command-deck-chrono-rail" aria-label="正史時系列ガイド">
          <h2 className="command-deck-chrono-head">
            <span>
              CHRONOLOGY GUIDE<span className="command-deck-sr"> ／ </span>
            </span>
            <strong>正史時系列で辿る</strong>
          </h2>
          <ol className="command-deck-chrono-steps">
            {CHRONO_NODES.map((node) => (
              <li key={node.href} style={{ "--chrono-tone": node.tone } as CSSProperties}>
                <DeckLink href={node.href} className="command-deck-chrono-card">
                  <small>{node.phase}</small>
                  {/* Two units: WebKit breaks inside the word, or after 「（」. */}
                  <strong>
                    {node.title.split(/(?=（)/).map((part) => (
                      <span key={part}>{part}</span>
                    ))}
                  </strong>
                  <span>{node.sub}</span>
                  <img {...node.print} alt="" loading="lazy" decoding="async" />
                </DeckLink>
              </li>
            ))}
          </ol>
        </nav>

        {/* One wall of eight: サーガ takes four places of twelve, the other
            seven and すべて見る one each, so the module fills on any screen. */}
        <RiderWall>
          <h2 id="command-deck-riders-title">ライダーを選ぶ</h2>
          <nav
            aria-label="ライダーショートカット"
            className="command-deck-rider-wall"
          >
            {RIDERS.map(([id, name]) => {
              const { source, variants } = LAUNCHER_TILE_IMAGES[`/riders/${id}`];
              return (
                <DeckLink
                  key={id}
                  href={`/riders/${id}`}
                  aria-label={name}
                  className="command-deck-rider"
                >
                  <img
                    {...(id === "saga"
                      ? SAGA_WALL_PRINT
                      : {
                          src: variants[1].path,
                          srcSet: `${variants[0].path} 240w, ${variants[1].path} 400w, ${source} 720w`,
                          sizes: "(max-width: 759px) 25vw, 16.7vw",
                        })}
                    data-build=""
                    alt=""
                    width="240"
                    height="320"
                    loading="lazy"
                    decoding="async"
                  />
                  <strong>
                    {id === "over-zeztz" ? (
                      <>
                        <span>オーバー</span>
                        <wbr />
                        <span>ゼッツ</span>
                      </>
                    ) : id === "vandal" ? (
                      <>
                        <span>ヴァン</span>
                        <wbr />
                        <span>ダール</span>
                      </>
                    ) : (
                      name
                    )}
                  </strong>
                </DeckLink>
              );
            })}
            <DeckLink href="/riders" className="command-deck-rider-all">
              <ArrowUpRight size={18} aria-hidden="true" />
              <strong>すべて見る</strong>
            </DeckLink>
          </nav>
        </RiderWall>

        <div className="home-directory" data-ring-chain="off">
          <section className="command-deck-discover" aria-labelledby="command-deck-discover-title">
            <h2 id="command-deck-discover-title">展示・資料</h2>
            <div className="command-deck-destinations">
              {DECK_DESTINATIONS.map(({ to, label, prints }) => (
                <DeckLink
                  key={to}
                  href={to}
                  className={
                    to === "/gallery"
                      ? "command-deck-gallery-link"
                      : to === "/transformation-lab"
                        ? "command-deck-lab-link"
                        : undefined
                  }
                >
                  {prints.map((print) => (
                    <img
                      key={print.src}
                      {...print}
                      data-build=""
                      alt=""
                      loading="lazy"
                      decoding="async"
                    />
                  ))}
                  <span>
                    {label}
                    <ArrowUpRight size={20} aria-hidden="true" />
                  </span>
                  {to === "/gallery" && (
                    <div ref={htmlHost} className="command-deck-html-projection" aria-hidden="true" />
                  )}
                </DeckLink>
              ))}
            </div>
          </section>

          <nav className="command-deck-footer" aria-label="資料を探す">
            <DeckLink href="/world#cast-roster">
              <UsersRound size={18} aria-hidden="true" />
              人物一覧
            </DeckLink>
            <DeckLink href="/gallery-tours">
              <Images size={18} aria-hidden="true" />
              展示ツアー
            </DeckLink>
            <DeckLink href="/library">
              <BookOpen size={18} aria-hidden="true" />
              ライブラリ
            </DeckLink>
            <DeckLink href="/search">
              <Search size={18} aria-hidden="true" />
              全文検索
            </DeckLink>
          </nav>
        </div>
      </main>
    </div>
  );
}
