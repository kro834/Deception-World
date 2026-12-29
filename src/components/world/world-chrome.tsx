import {
  Fragment,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from "react";
import { flushSync } from "react-dom";
import { GALLERY_CURTAIN_STICKERS } from "@/components/gallery/gallery-curtain-stickers";
import { Link, useRouter, useRouterState } from "@tanstack/react-router";
import { DisplayName } from "@/components/name-text";
import { LATEST_PUBLISHED_EPISODE } from "@/lib/episode-route-meta";
import { CAST_ROSTER_SEARCH, isCastRosterOrigin } from "@/lib/dossier-origin";
import {
  DREAM_CHAPTER_ENTER_ASSETS,
  EXTREME_SAGA_ENTER_ASSETS,
  FAR_FROM_SAGA_ENTER_ASSETS,
  ILLUSIONCULUM_SAGA_ENTER_ASSETS,
  META_UNITAS_SAGA_ENTER_ASSETS,
  REXONANCE_SAGA_ENTER_ASSETS,
  SWEET_WAR_ENTER_ASSETS,
  TELOBOROS_SAGA_ENTER_ASSETS,
  WORLD_ENTER_ASSETS,
  isConstrainedConnection,
} from "@/lib/asset-loader";
import { GuardedLink } from "@/components/load-gate";
import { prefetchMetaUnitasEntry } from "@/lib/meta-unitas-entry-gate";
import { ZeusButtonToggle } from "@/components/zeus-button-toggle";
import { acquireViewportScrollLock } from "@/lib/viewport-scroll-lock.js";
import { commitOrbitTurn, nearestOrbitTurn, type OrbitSelection } from "@/lib/orbit-turn.js";
import { makeOrbitWheelHandler } from "@/lib/orbit-wheel.js";
import { watchSideMenuEdgeSwipe } from "@/lib/side-menu-edge-swipe";
import { watchSideMenuSwipeLifecycle } from "@/lib/side-menu-swipe-lifecycle.js";
import { RELATED_NAV, RIDER_NAV, RIKUEI_NAV } from "./dossier-nav";
import { launcherTile } from "@/lib/thumbnail-images";
import { atlasSceneImage } from "@/lib/atlas-scene-image";
import { OPENING_LOGO_FINAL } from "@/lib/opening-logo";
import { OrbitChart } from "./orbit-chart";
import { UiVectorIcon } from "./ui-vector-icon";
import { worldChapterLine } from "./world-chapter-marker";
import { LibraryCurrentButton } from "@/components/library/library-controls";
import {
  SPECIAL_SITE_PATHS,
  SPECIAL_SITE_SECTIONS,
  SWEET_WAR_SECTIONS,
  type SpecialSiteId,
} from "@/lib/special-site-sections";
import { SWEET_WAR_LOGO } from "@/lib/sweet-war";
import {
  openQuickSearch as dispatchQuickSearch,
  prefetchQuickSearch,
} from "@/components/search/quick-search-events";
import { watchQuickSearchDeparture } from "@/components/search/quick-search-viewport";
import {
  getMenuPageContext,
  markCurrentMenuSection,
  preferredMenuRow,
} from "@/lib/menu-page-context";
import { focusMenuSectionAfterNavigation } from "@/lib/menu-section-focus";
import { IpadMenuToggle } from "@/components/ipad-menu-mode";
import { ColourRangeToggle } from "./colour-range-toggle";
import { RenderQualityControl } from "./render-quality-control";
import { CinemaLink } from "./external-cinema-link";
import { ScreeningEndedBadge } from "@/components/screening-ended";
import { noteBackdropPress, pressBeganOnBackdrop } from "@/lib/backdrop-press";
import {
  claimSideMenuEarlyInput,
  isSideMenuEarlyInputValid,
  type SideMenuEarlyInput,
} from "@/lib/side-menu-early-input.js";

type SiteAnnouncementMetric = {
  value: string;
  label: string;
  detail: string;
};

type SiteAnnouncement = {
  id: string;
  sequence: string;
  date: string;
  title: string;
  image: string;
  imageAlt: string;
  width: number;
  height: number;
  /** Where the poster frames crop the key visual (object-position y):
      `tall` for the board's 4:5 frame, `square` for its 1:1 frame on short
      screens, `thumb` for the phones' 3:4 thumbnail. A poster's wordmark is
      either whole in the frame or out. */
  posterY?: { tall?: string; square?: string; thumb?: string };
  eyebrow?: string;
  lede?: string;
  comparisonTitle?: string;
  metrics?: readonly SiteAnnouncementMetric[];
  body?: string;
  note?: string;
};

const SITE_ANNOUNCEMENTS = [
  {
    id: "chronicle-update-20261206",
    sequence: "CHRONICLE BRIEFING 04",
    date: "2026.12.06",
    title: "ドリームチャプターの大幅改稿と本編第五話『来訪』を公開。",
    image: "/dream-chapter-ciel.jpeg",
    imageAlt: "夢境戦役に挑むシエルの記録ビジュアル",
    width: 1022,
    height: 1539,
    posterY: { tall: "10%", square: "14%", thumb: "12%" },
    eyebrow: "Take back the SAKU. → EP.05 ARRIVAL",
    lede: "本編一年前の夢境戦役からアザト事変、そして『来訪』へ至る正史導線を統合。",
    body: "『ドリームチャプター』CASE 1〜CASE 5（Take back the SAKU.）の記録を大幅ブラッシュアップしました。あわせて本編『ディセプションワールド』では、アザト事変の経緯からEP.01〜EP.05『来訪』特設ページまでを時系列順に辿れます。",
    note: "メニュー内の「物語」および「資料室・しおり」「世界関係図」から各時代の記録へ直接移動できます。",
  },
  {
    id: "rexonance-saga-release",
    sequence: "PRODUCT BRIEFING 03",
    date: "2026.08.27",
    title: "レクソナンスサーガの性能と三つの形態を紹介。",
    image: "/rider-saga-rexonance-thumbnail-20260827.jpeg",
    imageAlt: "水色とピンクの星光をまとい、金色の神装を備えた仮面ライダーレクソナンスサーガ",
    width: 680,
    height: 906,
    eyebrow: "The next generation of SA-GA.",
    lede: "第五の犬として完全覚醒した悠真が、自身の『終焉』を完全制御する。",
    comparisonTitle: "エクスプリームサーガ標準値比",
    metrics: [
      { value: "+81.0%", label: "PUNCH POWER", detail: "372.2t / 205.6t" },
      { value: "+56.5%", label: "KICK POWER", detail: "483.5t / 308.9t" },
      { value: "+480.6%", label: "JUMP HEIGHT", detail: "6000m / 1033.5m" },
      { value: "−89.5%", label: "100m TIME", detail: "0.00021s / 0.002s" },
    ],
    body: "精神的成長に伴う適合値の急上昇によって完全覚醒した悠真が、自己共鳴型のシステムで『終焉』を運用します。KHAOSが候補を生成し、KOSMOSが整合性を検証し、採用と対象の最終判断は悠真自身が行います。",
    note: "公開済みの標準カタログ値から算出。100mは所要時間の短縮率であり、最大出力ではなく標準値の比較です。",
  },
  {
    id: "not-even-close",
    sequence: "TRANSMISSION 02",
    date: "2026.08.26",
    title: "Not Even Close.",
    image: "/announcement-not-even-close.jpeg",
    imageAlt: "金色と青紫色に発光する仮面とDeus. A NEW ERA BEGINS.の文字",
    width: 900,
    height: 1125,
    // Square: Deus. and A NEW ERA BEGINS whole (71-88% of the art), the
    // flare and COMING SOON (92-96%) out.
    posterY: { square: "50%" },
  },
  {
    id: "who-supreme",
    sequence: "TRANSMISSION 01",
    date: "2026.08.23",
    title: "Who Supreme?",
    image: "/announcement-who-supreme.jpeg",
    imageAlt: "青白く発光する仮面とEX. Beyond imagination.の文字",
    width: 960,
    height: 1441,
    // 4:5: the whole mask (to 81% of the art), the EX. mark (85-95%) out.
    // Square: the mask's chin whole at the foot (the horns run off the
    // top), the EX. mark out; at 18% the frame cut through the chin.
    // Thumb (3:4 keeps 89%): the mark cannot leave, so it stands whole
    // with its line under it; centred, its foot touched the frame.
    posterY: { tall: "0%", square: "48%", thumb: "100%" },
  },
] as const satisfies readonly SiteAnnouncement[];

type AnnouncementId = (typeof SITE_ANNOUNCEMENTS)[number]["id"];

function announcementPosterStyle({ posterY }: SiteAnnouncement): CSSProperties | undefined {
  if (!posterY) return undefined;
  return {
    ...(posterY.tall ? { "--poster-y-tall": posterY.tall } : {}),
    ...(posterY.square ? { "--poster-y-square": posterY.square } : {}),
    ...(posterY.thumb ? { "--poster-y-thumb": posterY.thumb } : {}),
  } as CSSProperties;
}

// A Japanese title wraps between its phrases: a break opportunity where a
// particle (hiragana) meets the next word (kanji or katakana), so
// レクソナンスサーガの / 性能と / 三つの / 形態を / 紹介。 The copy is
// unchanged; keep-all (chrome-elevation) holds each phrase whole. WebKit
// split 性 / 能 under balance (2026-10-22). Latin titles keep their spaces.
// The next word never starts on a small kana, ・ or ー (no line starts there).
const TITLE_PHRASE_SEAM =
  /([\u3041-\u309f])(?=(?![\u30a1\u30a3\u30a5\u30a7\u30a9\u30c3\u30e3\u30e5\u30e7\u30ee\u30f5\u30f6])[\u30a1-\u30fa\u4e00-\u9fff])/gu;

// A tail this short (紹介。) rides with the phrase before it: balance left it
// alone under a full line at 48px (1440 / 1920, 2026-10-22).
const TITLE_TAIL_MAX = 3;

function PhrasedTitle({ text }: { text: string }) {
  const phrases = text.replace(TITLE_PHRASE_SEAM, "$1\u200b").split("\u200b");
  if (phrases.length > 1 && phrases[phrases.length - 1].length <= TITLE_TAIL_MAX) {
    phrases.splice(-2, 2, phrases.slice(-2).join(""));
  }
  return phrases.map((phrase, index) => (
    <Fragment key={`${index}-${phrase}`}>
      {index > 0 ? <wbr /> : null}
      {phrase}
    </Fragment>
  ));
}

const YOAKE_MAMORI_LINK = {
  name: "夜明護尊",
  href: "/characters/yoake-mamori",
  assets: ["/character-yoake-mamori.jpeg"],
} as const;

// The atlas uses the published art, never a generated stand-in. Loading stays
// tied to the open menu; file portraits use their small launcher candidate.
const COMMAND_ATLAS_SCENES: Record<string, { title: string; image: string }> = {
  world: { title: "DECEPTION WORLD", image: "/episode-03-deception-world-delivery-600.webp" },
  archive: { title: "FORM ARCHIVE", image: "/rider-realm-royal-240.webp" },
  cinema: { title: "SAGA CINEMA", image: "/episode-03-deception-world-delivery-600.webp" },
  movie: { title: "DREAM CHAPTER", image: "/dream-chapter-poster-05-delivery.webp" },
  gallery: { title: "GALLERY", image: "/gallery/g03-480.webp" },
  rexonance: { title: "REXONANCE SAGA", image: "/record-art/saga-rexonance-20261221-960.webp" },
  extreme: { title: "EXTREME SAGA", image: "/archive-media/saga-34c49e1c8d5b01a9.webp" },
  "far-from": { title: "FAR FROM SAGA", image: "/far-from-saga-20261022/middle-tile-400.webp" },
  illusionculum: {
    title: "ILLUSIONCULUM SAGA",
    image: "/illusionculum-saga-20261023/hero-tile-400.webp",
  },
  "meta-unitas": {
    title: "META UNITAS SAGA",
    image: "/meta-unitas-saga-20261023/middle-tile-400.webp",
  },
  teloboros: { title: "REXONANCE SAGA S-QUASAR", image: "/teloboros-saga/menu.webp?v=20261205" },
  "final-stage": { title: "FINAL STAGE", image: "/final-stage-logo-delivery-640.webp" },
  "sweet-war": { title: "SWEET WAR", image: SWEET_WAR_LOGO },
};

// The mobile cover and the circular badge use the same published artwork.
function AtlasSceneBadge({ src }: { src: string }) {
  return <img {...atlasSceneImage(src)} alt="" decoding="async" />;
}

// A 資料 card's picture, at the card's real width (src/lib/atlas-scene-image.ts).
function AtlasRecordImage({ src }: { src: string }) {
  return <img {...atlasSceneImage(src, "record")} alt="" loading="lazy" decoding="async" />;
}

// The image is decorative because its link already names the destination.
// The caller mounts it only for the open dial region.
function MenuPortrait({ src }: { src: string | undefined }) {
  if (!src) return null;
  return (
    <img className="menu-portrait" src={src} alt="" width={96} height={72} loading="lazy" decoding="async" />
  );
}

// The orbital navigator (2026-11-23, owner: 「m1 d1で。」). The menu's seven
// regions are planets on one dial; the region at the focus point shows its
// groups. A region owns one or more of the atlas groups below: 人物 holds
// RIDERS, RIKUEI, RELATED and UNMANAGED, set apart by a gap, never a label.
const ORBIT_REGIONS = [
  ["find", "資料"],
  ["sections", "ページ内"],
  ["special", "サーガ"],
  ["stories", "物語"],
  ["riders", "人物"],
  ["information", "ギャラリー", "・お知らせ"],
  ["system", "設定"],
] as const;
const ORBIT_REGION_OF_GROUP: Record<string, string> = {
  rikuei: "riders",
  related: "riders",
  unmanaged: "riders",
};
// Small, single-stroke signs keep each destination recognizable while the
// dial turns. The labels remain the only source of the accessible names.
const ORBIT_SIGNS: Record<(typeof ORBIT_REGIONS)[number][0], string> = {
  find: "M4 6v13h16V6M3 3h18v4H3zM9 11h6",
  sections: "M4 4h16v16H4zM8 4v16M12 9h4m-4 5h3",
  special: "M4 3l8 7 8-7-3 10-5 8-5-8zM6 10l6 5 6-5",
  stories: "M12 7C9 4 6 4 2 4v14c4 0 7 0 10 3 3-3 6-3 10-3V4c-4 0-7 0-10 3v14",
  riders: "M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 20c.9-4 3.4-6 8-6s7.1 2 8 6",
  information: "M3 5h18v14H3zM3 16l5-5 5 5 3-3 5 5M16 9h.1",
  system: "M4 8h5m4 0h7M4 16h10m4 0h2M13 8a2 2 0 1 1-4 0 2 2 0 0 1 4 0ZM18 16a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z",
};
const ORBIT_STEP_DEG = 360 / ORBIT_REGIONS.length;
// A drag turns the dial once the pointer has swept this far round it.
const ORBIT_DRAG_SLOP_DEG = 4;
// Side layout: rows hug the circle through their column's edge, never
// closer to the planets than this, and never pulled in further than MAX.
const ORBIT_HUG_MIN_GAP_PX = 96;
const ORBIT_HUG_MAX_PX = 96;
// An outer column's row and an inner one this close above or below it (one
// row gap) stand beside each other: the outer one never steps in further.
const ORBIT_HUG_BESIDE_PX = 6;
// The side layout's media query (styles-ring-chrome.css, section 3).
const ORBIT_SIDE_LAYOUT =
  "(min-width: 1020px), (min-width: 640px) and (max-height: 560px), " +
  "(pointer: coarse) and (orientation: landscape) and (min-width: 480px) and (max-height: 560px)";

// Test doubles of `window` have no matchMedia; the menu then lays out as if
// the query did not match.
const orbitMedia = (query: string) =>
  typeof window.matchMedia === "function" && window.matchMedia(query).matches;

const SIDE_MENU_OPEN_INPUT_EVENT = "deception-world:side-menu-open-input";

// A finger swipe to the right closes the menu (touch only). The first 10px
// decide the gesture: it is the menu's when it runs right and 1.4 times wider
// than it is tall; otherwise the list keeps its native vertical scroll.
// When the release remains in that direction, close past 72px or on a flick
// past 24px faster than 0.5px/ms. Speed is measured over the last ~100ms, so
// a flick after a hold still counts and a few pixels of movement stay a tap.
const SIDE_MENU_SWIPE_SLOP_PX = 10;
const SIDE_MENU_SWIPE_RATIO = 1.4;
const SIDE_MENU_SWIPE_CLOSE_PX = 72;
const SIDE_MENU_SWIPE_FLICK_MIN_PX = 24;
const SIDE_MENU_SWIPE_CLOSE_PX_PER_MS = 0.5;
const SIDE_MENU_SWIPE_SAMPLE_MS = 100;
// A double tap on the menu button (2026-12-17, C1): the second tap lands on
// whatever the opening menu has just put under it, the close button that sits
// on the button's place, the scrim or the sheet, and closed the menu again.
// A press that began this soon after the menu came on screen is that second
// tap, never a reader who has seen the menu: it closes nothing and starts no
// swipe. Keyboard presses (detail 0) are never held back.
const SIDE_MENU_OPEN_SETTLE_MS = 350;
// A press and the click it makes are this close in time; a click without a
// press of its own (assistive technology) is never held back.
const SIDE_MENU_PRESS_CLICK_MS = 1000;

// The page's clock (performance.now()). A test double of `window` may have
// none; it then reads 0.
function pageNow() {
  const clock = window.performance;
  return typeof clock?.now === "function" ? clock.now() : 0;
}

// An input event's time on the page's clock: when the finger came down, not
// when a busy page got round to the event. An engine that still stamps events
// with the epoch is brought onto that clock.
function inputTime(event: { timeStamp: number }) {
  const now = pageNow();
  const stamp = event.timeStamp;
  if (!Number.isFinite(stamp) || stamp <= 0) return now;
  return stamp > now + 60_000 ? stamp - (window.performance?.timeOrigin ?? 0) : stamp;
}
// The menu opens scrolled to the current group's kicker. The side layout has
// no header band: there it rests this far under the panel's top, where it
// always has (the orbit head is a 0px anchor at that top). Under a phone's
// header band it rests one row gap (8px) below the band's edge, where the
// list's first row rests unscrolled, clear of the band's foot.
const SIDE_MENU_GROUP_CLEARANCE_PX = 36;
const SIDE_MENU_BAND_CLEARANCE_PX = 8;
// The header band's soft foot (styles-ring-chrome.css: a band 4px taller than
// the scroll padding, its ink fading out over its last 8px): solid ink to 4px
// above the band's edge, clear 4px below it. Words seen through that foot
// read as cut, not as passing under the head.
const SIDE_MENU_HEAD_INK_PX = -4;
const SIDE_MENU_HEAD_FADE_PX = 4;

/* Where the menu's rows pass under its head (2026-12-17, B1/E-F2). The orbit
   head is a 0px sticky anchor, so its own box is no edge: measured from it, a
   phone opened with the reader's row or its kicker under the band. On a phone
   or portrait tablet the header band is the panel's scroll padding
   (--orbit-header, notch included). The side layout has no band: its rows
   meet the panel's top edge (the scroll padding it inherits from the old head
   only keeps keyboard focus clear of the close button). */
function menuHeadEdge(panel: HTMLElement) {
  const top = panel.getBoundingClientRect().top;
  if (orbitMedia(ORBIT_SIDE_LAYOUT)) return { edge: top, band: false };
  const padding = parseFloat(window.getComputedStyle(panel).scrollPaddingTop) || 0;
  return { edge: top + padding, band: padding > 0 };
}

// Where a group's top comes to rest when the menu scrolls to it.
function menuKickerLine(panel: HTMLElement) {
  const { edge, band } = menuHeadEdge(panel);
  return edge + (band ? SIDE_MENU_BAND_CLEARANCE_PX : SIDE_MENU_GROUP_CLEARANCE_PX);
}

/* The opening measures its rows before their motion has run: on a phone each
   row still waits at its first keyframe, 32px low and shrunk, so its box on
   screen is not where it comes to rest. Offsets ignore transforms; this reads
   the resting box from them, in viewport coordinates. An element outside the
   panel's offset tree (a test double) keeps the box on screen. */
function restingBox(element: HTMLElement, panel: HTMLElement) {
  let top = 0;
  let node: Element | null = element;
  while (node && node !== panel && typeof (node as HTMLElement).offsetTop === "number") {
    top += (node as HTMLElement).offsetTop;
    node = (node as HTMLElement).offsetParent;
  }
  if (node !== panel) {
    const shown = element.getBoundingClientRect();
    return { top: shown.top, bottom: shown.bottom };
  }
  top += panel.getBoundingClientRect().top + panel.clientTop - panel.scrollTop;
  return { top, bottom: top + element.offsetHeight };
}

/* An opening never leaves a line of words in the head's fade. On a menu
   barely taller than the screen (an iPad, a laptop) the kicker step stops at
   the end of the scroll, mid-row: SECTIONS or a row's labels half under the
   head. It steps back up to the nearest spot where no line shows through the
   fall, as long as the reader's own row stays in view; failing that it stays.
   The side layout has no fall: there a line is cut only by the panel's top.
   Each line is read where it comes to rest, its row's opening motion undone.
   One text pass per opening, no layout writes but the scroll. */
function settleClearOfHeadFade(panel: HTMLElement, keep: HTMLElement | null, clearance: number) {
  const doc = panel.ownerDocument;
  const head = panel.querySelector(".side-panel-head");
  if (!head || typeof doc?.createTreeWalker !== "function" || typeof doc.createRange !== "function")
    return;
  const { edge, band } = menuHeadEdge(panel);
  const ink = band ? SIDE_MENU_HEAD_INK_PX : 0;
  const fade = band ? SIDE_MENU_HEAD_FADE_PX : 0;
  const lines: { top: number; bottom: number }[] = [];
  const resting = new Map<Element, (y: number) => number>();
  const walker = doc.createTreeWalker(panel, NodeFilter.SHOW_TEXT);
  const range = doc.createRange();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.nodeValue?.trim() || head.contains(node)) continue;
    const row = node.parentElement?.closest(
      ".side-panel-links > *, .command-atlas-scene, .side-panel-group > p, .command-atlas-chrono-dock",
    );
    let rest = row ? resting.get(row) : undefined;
    if (row instanceof HTMLElement && !rest) {
      const shown = row.getBoundingClientRect();
      const box = restingBox(row, panel);
      const scale = shown.height > 0 ? (box.bottom - box.top) / shown.height : 1;
      rest = (y: number) => box.top + (y - shown.top) * scale;
      resting.set(row, rest);
    }
    range.selectNodeContents(node);
    for (const rect of Array.from(range.getClientRects())) {
      if (rect.width > 0 && rect.height > 0) {
        lines.push(
          rest
            ? { top: rest(rect.top), bottom: rest(rect.bottom) }
            : { top: rect.top, bottom: rect.bottom },
        );
      }
    }
  }
  // Scrolling up by `shift` moves every line down by it.
  const sliced = (shift: number) =>
    lines.some((line) => line.bottom + shift > edge + ink && line.top + shift < edge + fade);
  if (!sliced(0)) return;
  const room = keep
    ? panel.getBoundingClientRect().bottom - clearance - restingBox(keep, panel).bottom
    : Infinity;
  const shifts = lines
    .flatMap((line) => [edge + fade - line.top, edge + ink - line.bottom])
    .filter((shift) => shift > 0 && shift <= panel.scrollTop && shift <= room)
    .sort((a, b) => a - b);
  const clear = shifts.find((shift) => !sliced(shift));
  if (clear !== undefined) panel.scrollTop -= clear;
}

type SideMenuCloseWatcher = { onclose: (() => void) | null; destroy(): void };

function focusSelectedOrbitTab(dial: HTMLElement) {
  dial.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus({
    preventScroll: true,
  });
}

// Keep keyboard focus clear of the fixed header and dial, including after
// a resize. Respect the panel's own scroll padding and leave the page alone.
function revealFocusedMenuRow(panel: HTMLElement, headOnly = false) {
  const item = panel.ownerDocument.activeElement;
  if (
    !(item instanceof HTMLElement) ||
    (!item.matches(":focus-visible") && panel.dataset?.tabNavigation !== "true") ||
    !panel.contains(item) ||
    !item.closest(".side-panel-group") ||
    !item.getClientRects().length
  )
    return;
  revealMenuBox(panel, item, 0, headOnly);
}

function revealMenuBox(panel: HTMLElement, item: HTMLElement, gap = 0, headOnly = false) {
  const style = window.getComputedStyle(panel);
  const viewport = panel.getBoundingClientRect();
  const top = viewport.top + (parseFloat(style.scrollPaddingTop) || 0);
  const bottom = viewport.bottom - Math.max(gap, parseFloat(style.scrollPaddingBottom) || 0);
  const row = restingBox(item, panel);
  // In a short window the gallery cover is taller than the space above the
  // dial. Keep its caption and lower focus edge clear when the cover scrolls.
  if (
    row.bottom - row.top > bottom - top &&
    item.matches('#command-atlas-information a[href="/gallery"]')
  ) {
    const caption = item.querySelector<HTMLElement>(":scope > span");
    if (caption) {
      const label = restingBox(caption, panel);
      row.top = label.top;
      if (row.bottom - row.top > bottom - top) row.bottom = label.bottom;
    }
  }
  if (row.top < top) {
    // Share the spare height between both edges, without scrolling a row
    // that is only just covered all the way down to the dial.
    const room = Math.max(0, bottom - top - (row.bottom - row.top));
    const clearance = headOnly ? Math.min(SIDE_MENU_BAND_CLEARANCE_PX, room / 2) : 0;
    panel.scrollTop -= Math.ceil(top + clearance - row.top);
  } else if (!headOnly && row.bottom > bottom) {
    panel.scrollTop += Math.ceil(Math.min(row.bottom - bottom, row.top - top));
  }
}

// A held key can follow focus into the next layer (or back to the opener).
// One press should perform one action. Tab and arrow keys still repeat.
function preventRepeatedMenuAction(event: KeyboardEvent<HTMLElement>) {
  if (!event.repeat || (event.key !== "Enter" && event.key !== "Escape")) return;
  event.preventDefault();
  event.stopPropagation();
}

// A native dialog can tab out to the browser chrome. Keep both directions
// inside the active notice, including controls portalled from another tree.
function cycleAnnouncementTab(event: globalThis.KeyboardEvent) {
  if (
    event.key !== "Tab" ||
    event.defaultPrevented ||
    event.isComposing ||
    event.keyCode === 229 ||
    event.ctrlKey ||
    event.metaKey
  )
    return;
  const dialog = event.currentTarget as HTMLDialogElement;
  const controls = Array.from(
    dialog.querySelectorAll<HTMLElement>("button, a[href], [tabindex]"),
  ).filter(
    (item) =>
      item.tabIndex >= 0 &&
      !item.matches(":disabled") &&
      !item.closest('[inert], [aria-hidden="true"]') &&
      item.getClientRects().length > 0 &&
      getComputedStyle(item).visibility === "visible",
  );
  if (!controls.length) return;
  const index = controls.findIndex((item) => item === dialog.ownerDocument.activeElement);
  const next = event.shiftKey
    ? index <= 0
      ? controls.length - 1
      : index - 1
    : (index + 1) % controls.length;
  event.preventDefault();
  controls[next].focus();
}

export function SideMenuTrigger({
  open,
  onOpenChange,
  className,
}: {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
} = {}) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const earlyInputRef = useRef<SideMenuEarlyInput | null>(null);
  useLayoutEffect(() => {
    const opener = triggerRef.current;
    if (!opener) return;
    // The document-level watcher can start while this route's server HTML
    // is still dehydrated. Register the ring only after React claims it.
    opener.setAttribute("data-ring-scroll", "");
    return () => opener.removeAttribute("data-ring-scroll");
  }, []);
  useLayoutEffect(() => {
    const opener = triggerRef.current;
    if (opener && onOpenChange) earlyInputRef.current ??= claimSideMenuEarlyInput(opener);
  }, [onOpenChange]);
  useEffect(() => {
    let cancelled = false;
    const input = earlyInputRef.current;
    if (input && onOpenChange) {
      // The menu's input listener is a passive effect. Deliver after all
      // mount effects, so early keyboard activation retains focus metadata.
      // StrictMode cancels its first microtask; the shared ref lets the real
      // setup deliver the consumed packet exactly once, not lose or replay it.
      queueMicrotask(() => {
        if (cancelled || earlyInputRef.current !== input) return;
        earlyInputRef.current = null;
        if (!isSideMenuEarlyInputValid(input)) return;
        window.dispatchEvent(
          new CustomEvent(SIDE_MENU_OPEN_INPUT_EVENT, {
            detail: { keyboard: input.keyboard, opener: input.opener },
          }),
        );
        if (!input.keyboard) input.opener.blur();
        onOpenChange(true);
      });
    }
    return () => {
      cancelled = true;
    };
  }, [onOpenChange]);
  return (
    <button
      ref={triggerRef}
      className={`side-panel-trigger dw-control-surface${className ? ` ${className}` : ""}`}
      type="button"
      aria-expanded={open ?? false}
      aria-controls="site-side-panel"
      aria-haspopup="dialog"
      aria-label="メニューを開く"
      onKeyDownCapture={preventRepeatedMenuAction}
      onClick={
        onOpenChange
          ? (event) => {
              earlyInputRef.current = null;
              const openedByKeyboard = event.detail === 0;
              window.dispatchEvent(
                new CustomEvent(SIDE_MENU_OPEN_INPUT_EVENT, {
                  detail: { keyboard: openedByKeyboard, opener: event.currentTarget },
                }),
              );
              if (!openedByKeyboard) event.currentTarget.blur();
              onOpenChange(true);
            }
          : undefined
      }
    >
      <span className="side-panel-trigger-convergence" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      <span className="side-panel-trigger-ring" aria-hidden="true" />
      <span className="side-panel-trigger-glyph" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
    </button>
  );
}

export function DossierTopbar({
  fileLabel,
  returnHash,
  returnLabel,
  returnAriaLabel = returnLabel,
}: {
  fileLabel: string;
  returnHash: string;
  returnLabel: string;
  returnAriaLabel?: string;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const fromCastRoster = useRouterState({
    select: (state) => isCastRosterOrigin(state.location.search),
  });
  const targetHash = fromCastRoster ? "cast-roster" : returnHash;
  const targetLabel = fromCastRoster ? "人物一覧へ戻る" : returnLabel;
  const targetAriaLabel = fromCastRoster ? "人物一覧へ戻る" : returnAriaLabel;

  return (
    <>
      <SideMenuLayer
        open={menuOpen}
        onOpenChange={setMenuOpen}
        dossierSearch={fromCastRoster ? CAST_ROSTER_SEARCH : undefined}
      />
      <header className="manager-topbar">
        <GuardedLink
          to="/world"
          hash={targetHash}
          assets={[]}
          className="brand"
          aria-label={`${fileLabel}からDeception Worldへ戻る`}
        >
          <span className="brand-sigil">
            <i>DW</i>
          </span>
          <span>
            <b>DECEPTION WORLD</b>
            <small>{fileLabel}</small>
          </span>
        </GuardedLink>
        <div className="detail-topbar-actions">
          <GuardedLink
            to="/world"
            hash={targetHash}
            assets={[]}
            className="manager-back"
            aria-label={targetAriaLabel}
          >
            <span>{targetLabel}</span>
            <i aria-hidden="true">
              <UiVectorIcon kind="arrow-left" size={14} />
            </i>
          </GuardedLink>
          <SideMenuTrigger open={menuOpen} onOpenChange={setMenuOpen} />
        </div>
      </header>
    </>
  );
}

/** A local fragment retains the router's parsed query and native-link
 * serialization, including literal quotes, search filters and tour position. */
function MenuSectionLink({
  pathname,
  id,
  label,
  onNavigate,
}: {
  pathname: string;
  id: string;
  label: string;
  onNavigate: () => void;
}) {
  const router = useRouter();
  const cancelFocus = useRef<(() => void) | null>(null);
  useEffect(() => () => cancelFocus.current?.(), [pathname, id]);
  return (
    <Link
      to={pathname}
      hash={id}
      search={(previous) => previous}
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
        // The router serializes a shared URL's %20 as +. Compare the query
        // in that form, keeping parameter order and literal + (%2B) intact.
        const current = new URL(window.location.href);
        const destination = new URL(event.currentTarget.href);
        const revisit =
          current.origin === destination.origin &&
          current.pathname === destination.pathname &&
          current.hash === destination.hash &&
          current.searchParams.toString() === destination.searchParams.toString();
        const moveFocus = event.detail === 0;
        cancelFocus.current?.();
        onNavigate();
        if (!moveFocus && !revisit) return;
        event.preventDefault();
        cancelFocus.current = focusMenuSectionAfterNavigation({
          pathname,
          id,
          moveFocus,
          navigate: revisit
            ? undefined
            : () => router.navigate({ to: pathname, hash: id, search: (previous) => previous }),
          watchNavigation: (listener) =>
            router.subscribe("onBeforeNavigate", ({ toLocation }) =>
              listener(toLocation.pathname, toLocation.hash),
            ),
        });
      }}
    >
      <span>{label}</span>
    </Link>
  );
}

function MenuQuickSearch({
  onOpen,
  compact = false,
}: {
  onOpen: () => void;
  compact?: boolean;
}) {
  return (
    <button
      type="button"
      className="side-panel-link-button side-panel-quick-search"
      aria-haspopup="dialog"
      aria-keyshortcuts="/ Control+K Meta+K"
      onPointerEnter={prefetchQuickSearch}
      onFocus={prefetchQuickSearch}
      onClick={onOpen}
    >
      {compact ? (
        <svg viewBox="0 0 24 24" width="19" height="19" fill="none" aria-hidden="true">
          <circle cx="10.8" cy="10.8" r="5.8" stroke="currentColor" strokeWidth="1.7" />
          <path d="m15 15 4.1 4.1" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
        </svg>
      ) : null}
      <span>クイック検索</span>
      {compact ? null : (
        <i>
          <kbd aria-hidden="true">/</kbd>
        </i>
      )}
    </button>
  );
}

export function SideMenuLayer({
  context = "world",
  sweetWar = false,
  dossierSearch,
  open,
  onOpenChange,
}: {
  context?: "world" | "archive" | "movie" | "cinema" | "gallery" | SpecialSiteId;
  sweetWar?: boolean;
  dossierSearch?: typeof CAST_ROSTER_SEARCH;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
} = {}) {
  const panelRef = useRef<HTMLElement>(null);
  const announcementRef = useRef<HTMLDialogElement>(null);
  const announcementTriggerRef = useRef<HTMLButtonElement>(null);
  const announcementStageRef = useRef<HTMLDivElement>(null);
  const announcementBackRef = useRef<HTMLButtonElement>(null);
  const announcementTransitionFrameRef = useRef(0);
  const announcementTransitionKeyboardRef = useRef(false);
  const announcementReturnIdRef = useRef<AnnouncementId | null>(null);
  const announcementOpenedByKeyboardRef = useRef(false);
  const sideMenuRestoreFocusRef = useRef(false);
  // Owner, 2026-12-17 (O4): a close by touch or mouse (the close button, the
  // scrim, a swipe, the back gesture) hands focus back to the menu button
  // too, so a VoiceOver reader keeps their place, without lighting its ring.
  const sideMenuQuietReturnRef = useRef(false);
  const sideMenuOpenerRef = useRef<HTMLButtonElement | null>(null);
  // When the open menu was first on screen, and the latest press on it (C1).
  const sideMenuShownAtRef = useRef(Number.POSITIVE_INFINITY);
  const sideMenuPressAtRef = useRef<number | null>(null);
  const swipeRef = useRef<{
    id: number;
    x: number;
    y: number;
    dragging: boolean;
    // Keep the motion's origin separate from the rolling speed sample:
    // a few noisy pixels after a pause or reversal are not a new flick.
    runStartX: number;
    sampleX: number;
    sampleTime: number;
    lastX: number;
    lastTime: number;
  } | null>(null);
  const [announcementOpen, setAnnouncementOpen] = useState(false);
  const [selectedAnnouncementId, setSelectedAnnouncementId] = useState<AnnouncementId | null>(null);
  const controlled = typeof open === "boolean" && Boolean(onOpenChange);
  const isOpen = controlled ? open : false;
  // Focus, input and the page lock follow isOpen immediately. Keep only the
  // visible painting and its geometry until the sheet has left the viewport.
  // Use the real slide (including a reversed swipe), never a second clock.
  const [keepArtwork, setKeepArtwork] = useState(false);
  const painted = isOpen || keepArtwork;
  useLayoutEffect(() => {
    if (isOpen) {
      setKeepArtwork(true);
      return;
    }
    if (!keepArtwork) return;
    const panel = panelRef.current;
    // Back or Escape can arrive with the close swipe still held. Restore
    // the stylesheet before asking for its transition in that case, too.
    if (panel && swipeRef.current?.dragging) {
      panel.style.removeProperty("translate");
      panel.style.removeProperty("transition");
    }
    const slide = panel?.getAnimations?.().find(
      (animation) => "transitionProperty" in animation && animation.transitionProperty === "translate",
    );
    if (!slide) {
      setKeepArtwork(false);
      return;
    }
    let current = true;
    const release = () => {
      if (current) setKeepArtwork(false);
    };
    // Cancellation (e.g. changing motion preferences) must release it too.
    slide.finished.then(release, release);
    return () => {
      current = false;
    };
  }, [isOpen, keepArtwork]);
  const isSpecialSite =
    context === "rexonance" ||
    context === "extreme" ||
    context === "far-from" ||
    context === "illusionculum" ||
    context === "meta-unitas" ||
    context === "teloboros" ||
    context === "final-stage";
  const router = useRouter();
  // The dossier the reader is on is marked in the menu (aria-current).
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  // Owner 2026-12-17 (O3): "/" has the menu too; there トップ is the current page.
  const topCurrent = pathname === "/" ? ("page" as const) : undefined;
  const locationHash = useRouterState({ select: (state) => state.location.hash });
  const menuPage = getMenuPageContext(pathname);
  const [availableSectionIds, setAvailableSectionIds] = useState<readonly string[] | null>(null);
  useLayoutEffect(() => {
    if (!isOpen || !menuPage) return;
    setAvailableSectionIds(
      menuPage.sections.filter(([id]) => document.getElementById(id)).map(([id]) => id),
    );
  }, [isOpen, menuPage]);
  const atlasFile = [
    ...RIDER_NAV,
    ...RIKUEI_NAV,
    ...RELATED_NAV,
    YOAKE_MAMORI_LINK,
  ].find((file) => file.href === pathname);
  const atlasScene = atlasFile
    ? { title: atlasFile.name, image: launcherTile(pathname) ?? COMMAND_ATLAS_SCENES.world.image }
    : pathname === "/characters/dante"
      ? { title: "ダンテ／ヴァルグ", image: "/character-dante-thumb.webp" }
      : (menuPage ?? COMMAND_ATLAS_SCENES[sweetWar ? "sweet-war" : context]);
  // Keep the unbounded detent and its direction in one render. An active
  // drag writes only the live CSS angle until the detent commits.
  const [{ turn: orbitTurn, travel = 0, remainder: arc = travel }, setOrbitSelection] =
    useState<OrbitSelection>({ turn: 1 });
  const settledOrbitTurnRef = useRef(orbitTurn);
  useLayoutEffect(() => {
    // Viewport cancellation can run from an earlier render's listener.
    settledOrbitTurnRef.current = orbitTurn;
  }, [orbitTurn]);
  const orbitDialRef = useRef<HTMLElement>(null);
  const cancelOrbitMomentumRef = useRef<() => void>(null);
  const orbitDragFrameRef = useRef(0);
  const orbitSkipClickRef = useRef(false);
  const orbitPointerRef = useRef<{
    id: number;
    centerX: number;
    centerY: number;
    startX: number;
    startY: number;
    angle: number;
    turn: number;
    rotation: number;
    moved: boolean;
  } | null>(null);
  const orbitIndex =
    ((Math.round(orbitTurn) % ORBIT_REGIONS.length) + ORBIT_REGIONS.length) % ORBIT_REGIONS.length;
  const orbitRegion = ORBIT_REGIONS[orbitIndex][0];
  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    if (!isOpen) {
      delete panel.dataset.orbitSkipEntrance;
      delete panel.dataset.orbitSkipTurn;
      return;
    }
    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!reducedMotion) return;
    const settle = ({ matches }: MediaQueryList | MediaQueryListEvent) => {
      if (!matches) return;
      panel.dataset.orbitSkipEntrance = "";
      panel.dataset.orbitSkipTurn = "";
    };
    // The media query cancels the active animation. Keep that entrance
    // settled until the menu reopens, and the rows until the region changes.
    if (reducedMotion.matches) settle(reducedMotion);
    else delete panel.dataset.orbitSkipTurn;
    reducedMotion.addEventListener?.("change", settle);
    return () => reducedMotion.removeEventListener?.("change", settle);
  }, [isOpen, orbitRegion]);
  const showSagaArt = painted && orbitRegion === "special";
  const showStoryArt = painted && orbitRegion === "stories";
  const showPersonArt = painted && orbitRegion === "riders";
  // The gallery is the destination link in this tab. Give its route code a
  // head start while the reader chooses it; the curtain still owns the tap.
  useEffect(() => {
    if (!isOpen || orbitRegion !== "information" || pathname === "/gallery" || isConstrainedConnection()) return;
    const timer = window.setTimeout(() => {
      void router.preloadRoute({ to: "/gallery" }).catch(() => undefined);
    }, 85);
    return () => window.clearTimeout(timer);
  }, [isOpen, orbitRegion, pathname, router]);
  const turnOrbitTo = (index: number) => {
    cancelOrbitMomentumRef.current?.();
    setOrbitSelection((selection) => {
      const count = ORBIT_REGIONS.length;
      return commitOrbitTurn(selection, nearestOrbitTurn(selection.turn, index, count), count);
    });
  };
  const orbitPointerAngle = (event: PointerEvent<HTMLElement>, centerX: number, centerY: number) =>
    (Math.atan2(event.clientY - centerY, event.clientX - centerX) * 180) / Math.PI;
  // The dial owns its own drag: it never starts the panel's swipe-to-close.
  const onOrbitPointerDown = (event: PointerEvent<HTMLElement>) => {
    event.stopPropagation();
    if (orbitPointerRef.current || !event.isPrimary || event.button !== 0) return;
    const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
    const centerX = left + width / 2;
    const centerY = top + height / 2;
    orbitSkipClickRef.current = false;
    orbitPointerRef.current = {
      id: event.pointerId,
      centerX,
      centerY,
      startX: event.clientX,
      startY: event.clientY,
      angle: orbitPointerAngle(event, centerX, centerY),
      turn: orbitTurn,
      rotation: 0,
      moved: false,
    };
  };
  const onOrbitPointerMove = (event: PointerEvent<HTMLElement>) => {
    const state = orbitPointerRef.current;
    if (!state || state.id !== event.pointerId) return;
    event.stopPropagation();
    // Close to the hub even a small tremor sweeps several degrees.
    // Keep a finger tap a tap while retaining the exact mouse threshold.
    if (!state.moved && event.pointerType === "touch" &&
        Math.hypot(event.clientX - state.startX, event.clientY - state.startY) < 8) return;
    const angle = orbitPointerAngle(event, state.centerX, state.centerY);
    let delta = angle - state.angle;
    if (delta > 180) delta -= 360;
    if (delta < -180) delta += 360;
    state.angle = angle;
    state.rotation += delta;
    if (!state.moved && Math.abs(state.rotation) < ORBIT_DRAG_SLOP_DEG) return;
    if (!state.moved) {
      state.moved = true;
      orbitSkipClickRef.current = true;
      panelRef.current?.setAttribute("data-orbit-dragging", "true");
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        finishOrbitDrag(false);
        return;
      }
    }
    // Animate the dial while dragging, then seat the destination group once.
    // The angle is the dial's own (D3, 2026-12-17): only its seven planets
    // read it, so a drag frame restyles them alone, not the whole menu.
    if (orbitDragFrameRef.current) return;
    orbitDragFrameRef.current = window.requestAnimationFrame(() => {
      orbitDragFrameRef.current = 0;
      orbitDialRef.current?.style.setProperty(
        "--orbit-turn",
        String(state.turn - state.rotation / ORBIT_STEP_DEG),
      );
    });
  };
  function finishOrbitDrag(commit: boolean) {
    const state = orbitPointerRef.current;
    if (!state) return;
    const dial = orbitDialRef.current;
    orbitPointerRef.current = null;
    window.cancelAnimationFrame(orbitDragFrameRef.current);
    orbitDragFrameRef.current = 0;
    if (dial?.hasPointerCapture(state.id)) dial.releasePointerCapture(state.id);
    if (!state.moved && commit) return; // A normal click chooses the tab.
    const turn = commit
      ? Math.round(state.turn - state.rotation / ORBIT_STEP_DEG)
      : settledOrbitTurnRef.current;
    if (state.moved) {
      panelRef.current?.removeAttribute("data-orbit-dragging");
      const released = Number(dial?.style.getPropertyValue("--orbit-turn") || state.turn);
      dial?.style.setProperty("--orbit-turn", String(turn));
      if (commit) {
        cancelOrbitMomentumRef.current?.();
        setOrbitSelection((selection) =>
          commitOrbitTurn(selection, turn, ORBIT_REGIONS.length, released),
        );
      }
    }
    // Pressing another tab moves mouse focus even when a short drag or
    // cancellation leaves the selected region unchanged and no click follows.
    if (
      (turn - state.turn) % ORBIT_REGIONS.length === 0 &&
      panelRef.current?.dataset.open === "true" &&
      dial?.contains(dial.ownerDocument.activeElement)
    ) {
      focusSelectedOrbitTab(dial);
    }
  }
  const releaseOrbitForKeyboard = () => {
    if (!orbitPointerRef.current) return;
    // The previous press can still produce a click when the pointer lifts.
    orbitSkipClickRef.current = true;
    finishOrbitDrag(false);
  };
  const onOrbitPointerEnd = (event: PointerEvent<HTMLElement>) => {
    if (orbitPointerRef.current?.id !== event.pointerId) return;
    if (event.type === "lostpointercapture" && event.target !== event.currentTarget) return;
    if (event.type === "pointerleave" && orbitPointerRef.current.moved) return;
    event.stopPropagation();
    finishOrbitDrag(event.type === "pointerup");
  };
  // A drag that ends on a planet must not also choose it.
  const onOrbitClickCapture = (event: MouseEvent<HTMLElement>) => {
    if (!orbitSkipClickRef.current || event.detail === 0) return;
    orbitSkipClickRef.current = false;
    event.preventDefault();
    event.stopPropagation();
  };
  const onOrbitKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (
      event.defaultPrevented ||
      event.nativeEvent.isComposing ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    )
      return;
    const count = ORBIT_REGIONS.length;
    const step =
      event.key === "ArrowRight" || event.key === "ArrowDown"
        ? 1
        : event.key === "ArrowLeft" || event.key === "ArrowUp"
          ? -1
          : 0;
    const next = step
      ? (orbitIndex + step + count) % count
      : event.key === "Home"
        ? 0
        : event.key === "End"
          ? count - 1
          : -1;
    if (next < 0) return;
    event.preventDefault();
    releaseOrbitForKeyboard();
    // Commit the selected tab and its panel before handing over keyboard focus.
    flushSync(() => {
      if (step) {
        cancelOrbitMomentumRef.current?.();
        setOrbitSelection((selection) => commitOrbitTurn(selection, selection.turn + step, count));
      } else {
        turnOrbitTo(next);
      }
    });
    orbitDialRef.current
      ?.querySelector<HTMLElement>(`#command-atlas-tab-${ORBIT_REGIONS[next][0]}`)
      ?.focus({ preventScroll: true });
  };
  useEffect(() => {
    const dial = orbitDialRef.current;
    if (!dial || !isOpen) return;
    // The wheel over the dial turns it one detent at a time.
    const { onWheel, cancelMomentum } = makeOrbitWheelHandler(
      () => orbitPointerRef.current !== null,
      (step) =>
        setOrbitSelection((selection) =>
          commitOrbitTurn(selection, selection.turn + step, ORBIT_REGIONS.length),
        ),
    );
    cancelOrbitMomentumRef.current = cancelMomentum;
    dial.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      cancelOrbitMomentumRef.current = null;
      dial.removeEventListener("wheel", onWheel);
    };
  }, [isOpen]);
  // Wheel and drag can change the region while a tab or one of its rows
  // still has keyboard focus. Leave the header and pointer-only opens alone.
  useLayoutEffect(() => {
    const dial = orbitDialRef.current;
    const active = dial?.ownerDocument.activeElement;
    if (!isOpen || !dial || !active || !panelRef.current?.contains(active)) return;
    if (dial.contains(active) || active.closest(".side-panel-group")) {
      focusSelectedOrbitTab(dial);
    }
  }, [isOpen, orbitRegion]);
  // A new directory starts at its first row, including a narrow desktop
  // window. Opening still restores the reader's row in the initial region.
  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (isOpen && panel && panel.dataset.orbitSnap === undefined) {
      panel.scrollTop = 0;
    }
  }, [isOpen, orbitRegion]);
  // 2026-11-28 (owner): no first-open nudge either; the dial turns only when the reader turns it.
  // Desktop: each row of the region in view hugs the dial's curve. Measured
  // once per region (and on resize), written as one custom property per row;
  // the rows move by `translate` only.
  useLayoutEffect(() => {
    const panel = panelRef.current;
    const dial = orbitDialRef.current;
    if (!panel || !dial || !painted) return;
    let placed = new Set<HTMLElement>();
    let level: HTMLElement[] = [];
    const place = () => {
      const side = orbitMedia(ORBIT_SIDE_LAYOUT);
      // A circular tablist: its orientation is the way the next planet lies
      // from the focus point, beside it under the thumb and below it in the
      // side layout. Both arrow pairs turn it either way.
      const orientation = side ? "vertical" : "horizontal";
      if (dial.getAttribute("aria-orientation") !== orientation)
        dial.setAttribute("aria-orientation", orientation);
      // 人物 in the side layout (B2, 2026-12-17): RIDERS and the column beside
      // it (RIKUEI, then RELATED and UNMANAGED) start level, rather than the
      // riders centred against the taller column.
      const people =
        side && panel.dataset.orbitRegion === "riders"
          ? Array.from(
              panel.querySelectorAll<HTMLElement>(
                ':scope > [data-atlas-group="riders"], :scope > [data-atlas-group="rikuei"]',
              ),
            )
          : [];
      for (const group of level) if (!people.includes(group)) group.style.removeProperty("align-self");
      for (const group of people) if (group.style.alignSelf !== "start") group.style.alignSelf = "start";
      level = people;
      if (!side) {
        for (const row of placed) row.style.removeProperty("--orbit-hug");
        placed.clear();
        return;
      }
      // Collect visible geometry before updating styles so one scroll frame
      // never interleaves layout reads with row writes.
      const visible = Array.from(
        panel.querySelectorAll<HTMLElement>(
          ".side-panel-group > p, .side-panel-group .side-panel-links > *, .side-panel-group .command-atlas-scene, .side-panel-group > .command-atlas-chrono-dock",
        ),
      ).filter((row) => row.getClientRects().length > 0 && row.getBoundingClientRect().height > 4);
      const box = dial.getBoundingClientRect();
      const centreX = box.left + box.width / 2;
      const centre = box.top + box.height / 2;
      // A row spans its group's column. Its height is read where it comes to
      // rest, so a row still springing in is not mistaken for a shorter one.
      const edges = new Map<Element, number>();
      const rows = visible.map((row) => {
        const group = row.closest<HTMLElement>(".side-panel-group");
        let edge = group ? edges.get(group) : undefined;
        if (group && edge === undefined) {
          edge = Math.round(group.getBoundingClientRect().left);
          edges.set(group, edge);
        }
        const { top, bottom } = restingBox(row, panel);
        return { row, edge: edge ?? Math.round(row.getBoundingClientRect().left), top, bottom };
      });
      // Each column hugs its own circle, concentric with the dial, through
      // that column's edge: the curve is the one approved (2026-11-23) for
      // the first column, and the second keeps to its own, never to the first
      // column's tighter one (which slid it into the riders). A row never
      // steps further in than a row of the column inside it that stands
      // beside it, so the columns keep at least their gap.
      const shifts = new Map<HTMLElement, number>();
      let inner: typeof rows = [];
      for (const edge of [...new Set(rows.map((row) => row.edge))].sort((a, b) => a - b)) {
        const column = rows.filter((row) => row.edge === edge);
        const radius = Math.max(box.width / 2 + ORBIT_HUG_MIN_GAP_PX, edge - centreX);
        for (const { row, top, bottom } of column) {
          const y = Math.min(radius - 1, Math.abs((top + bottom) / 2 - centre));
          let shift = -Math.min(radius - Math.sqrt(radius ** 2 - y ** 2), ORBIT_HUG_MAX_PX);
          for (const near of inner) {
            if (near.bottom + ORBIT_HUG_BESIDE_PX > top && near.top - ORBIT_HUG_BESIDE_PX < bottom)
              shift = Math.max(shift, shifts.get(near.row) ?? 0);
          }
          shifts.set(row, shift);
        }
        inner = column;
      }
      for (const { row } of rows) {
        const position = `${(shifts.get(row) ?? 0).toFixed(1)}px`;
        if (row.style.getPropertyValue("--orbit-hug") !== position)
          row.style.setProperty("--orbit-hug", position);
      }
      const next = new Set(visible);
      for (const row of placed) if (!next.has(row)) row.style.removeProperty("--orbit-hug");
      placed = next;
    };
    place();
    // Rows that arrive after this pass (the page's chapters, RE DIVE) and a
    // scrolled list keep to the curve too.
    let frame = window.requestAnimationFrame(place);
    const onScroll = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(place);
    };
    window.addEventListener("resize", onScroll);
    panel.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", onScroll);
      panel.removeEventListener("scroll", onScroll);
      for (const row of placed) row.style.removeProperty("--orbit-hug");
      for (const group of level) group.style.removeProperty("align-self");
    };
  }, [painted, orbitRegion, availableSectionIds]);
  // Entering a new region starts at its first control. Re-entering the
  // selected chapter list picks up where the reader is already reading.
  const jumpAtlasGroup = (group: string, keyboard: boolean, reenter = false) => {
    const panel = panelRef.current;
    const target = panel?.querySelector<HTMLElement>(`[data-atlas-group="${group}"]`);
    if (!panel || !target) return;
    // The group comes to rest where the opening puts it: below the header
    // band on a phone, not under it (B1, 2026-12-17).
    const marked = keyboard && reenter && group === "sections"
      ? target.querySelector<HTMLElement>('.side-panel-links > [aria-current="location"]')
      : null;
    const current = marked?.getClientRects().length ? marked : null;
    if (!current) panel.scrollTop += target.getBoundingClientRect().top - menuKickerLine(panel);
    if (keyboard) {
      const control = current ?? Array.from(
        target.querySelectorAll<HTMLElement>("a[href], button:not([disabled])"),
      ).find((item) => item.getClientRects().length > 0);
      if (!control) return;
      // Reveal the control at its resting position, even during its rise.
      // Only the panel scrolls; the locked document stays in place.
      revealMenuBox(panel, control, 16);
      control.focus({ preventScroll: true });
    }
  };
  // RE DIVE (rising-world.tsx) joins the World's sections once reached this
  // session; read when the menu opens.
  const [reDiveReached, setReDiveReached] = useState(false);
  // Owner (2026-10-24): 「他と同じく、事前にデータを読み込む方式にして」 — the Meta
  // Unitas entry's chunk, engine and suit warm when the menu opens.
  useEffect(() => {
    if (isOpen && pathname !== "/meta-unitas-saga") prefetchMetaUnitasEntry?.();
  }, [isOpen, pathname]);
  useLayoutEffect(() => {
    if (!isOpen) return;
    try {
      setReDiveReached(window.sessionStorage.getItem("dw-re-dive") === "1");
    } catch {
      setReDiveReached(false);
    }
  }, [isOpen]);
  const [fileChapters, setFileChapters] = useState<readonly { id: string; label: string }[]>([]);
  useEffect(() => {
    const doc = panelRef.current?.ownerDocument;
    if (!doc) return;
    const rows = doc.querySelectorAll<HTMLAnchorElement>(
      'main.manager-page .dossier-reader-links > a[href^="#"]',
    );
    setFileChapters(
      Array.from(rows, (row) => ({
        id: row.getAttribute("href")!.slice(1),
        label: row.textContent?.trim() ?? "",
      })),
    );
  }, [pathname, isOpen]);
  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!isOpen || !panel || !fileChapters.length) return;
    const current = panel.ownerDocument
      .querySelector('main.manager-page .dossier-reader-links > a[aria-current="location"]')
      ?.getAttribute("href");
    const chapterRows = panel.querySelectorAll<HTMLAnchorElement>(
      "[data-side-menu-sections] .side-panel-links > a",
    );
    for (const row of chapterRows) {
      if (row.pathname !== pathname || !row.hash) continue;
      if (row.hash === current) row.setAttribute("aria-current", "location");
      else row.removeAttribute("aria-current");
    }
  }, [isOpen, pathname, fileChapters]);
  // The World header marks the chapter in view (WorldSectionNav); its row in
  // SECTIONS repeats that mark as aria-current="location", read when the menu
  // opens (the page cannot scroll behind it). When the header has no current
  // chapter, check the reading line for sections such as #top and #re-dive.
  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!isOpen || !panel) return;
    const header = document
      .querySelector('.topbar nav a[aria-current="location"]')
      ?.getAttribute("href");
    // 六詠 lies inside STORY on the page but has its own row here: while it
    // spans the header's reading line (world-chapter-marker.ts), that row is
    // the mark.
    const archive = header === "#story" ? document.getElementById("manager-archive") : null;
    let chapter = header;
    if (archive) {
      const { top, bottom } = archive.getBoundingClientRect();
      const line = worldChapterLine(archive);
      if (top <= line && bottom > line) chapter = "#manager-archive";
    }
    const rows = panel.querySelectorAll<HTMLAnchorElement>(
      '[data-side-menu-sections] .side-panel-links > a[href^="/world#"]',
    );
    if (!chapter && pathname === "/world") {
      for (const row of rows) {
        const hash = row.hash;
        const section = document.getElementById(hash.slice(1));
        if (!section) continue;
        const { top, bottom } = section.getBoundingClientRect();
        const line = worldChapterLine(section);
        if (top <= line && bottom > line) chapter = hash;
      }
    }
    rows.forEach((row) => {
      if (chapter && row.getAttribute("href") === `/world${chapter}`) {
        row.setAttribute("aria-current", "location");
      } else {
        row.removeAttribute("aria-current");
      }
    });
  }, [isOpen, pathname, reDiveReached]);
  useLayoutEffect(() => {
    if (!isOpen || !panelRef.current || (!isSpecialSite && context !== "movie" && !menuPage))
      return;
    markCurrentMenuSection(panelRef.current, pathname);
  }, [isOpen, pathname, isSpecialSite, context, menuPage, availableSectionIds]);
  // Choose after refreshing the chapter marks. A dossier's current chapter
  // precedes its file in DOM order. The open-time section lists (including
  // a newly reached RE DIVE) can finish mounting in a second layout pass.
  const openingRegion = useRef<string | null>(null);
  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!isOpen || !panel) return;
    const row = preferredMenuRow(panel, isSpecialSite || Boolean(menuPage));
    const group = row?.closest<HTMLElement>(".side-panel-group")?.dataset?.atlasGroup;
    const region = group ? (ORBIT_REGION_OF_GROUP[group] ?? group) : "sections";
    const selectedIndex = ORBIT_REGIONS.findIndex(([id]) => id === region);
    const index = selectedIndex < 0 ? 1 : selectedIndex;
    openingRegion.current = ORBIT_REGIONS[index][0];
    // 2026-11-28 (owner: 「サイドメニュー開いたら丸が勝手に一つ動くのを直して」):
    // the dial is already on the reader's region when the menu appears, not
    // spun there on the bounce spring. The planets' transition is off for the
    // two frames this placement takes; turns the reader makes still spring.
    const raf = typeof window.requestAnimationFrame === "function";
    panel?.setAttribute?.("data-orbit-snap", "");
    let frame = raf
      ? window.requestAnimationFrame(() => {
          frame = window.requestAnimationFrame(() => panel?.removeAttribute?.("data-orbit-snap"));
        })
      : 0;
    setOrbitSelection((selection) =>
      selection.turn === index && !selection.travel ? selection : { turn: index },
    );
    return () => {
      openingRegion.current = null;
      if (raf) window.cancelAnimationFrame(frame);
      panel?.removeAttribute?.("data-orbit-snap");
    };
  }, [isOpen, pathname, isSpecialSite, menuPage, availableSectionIds, reDiveReached]);
  const close = () => onOpenChange?.(false);
  // C1: the menu is on screen from the first frame after it opens, which a
  // busy opening can push well past the tap. Each opening starts with no press.
  useLayoutEffect(() => {
    if (!isOpen) return;
    sideMenuPressAtRef.current = null;
    sideMenuQuietReturnRef.current = false;
    sideMenuShownAtRef.current = pageNow();
    const frame =
      typeof window.requestAnimationFrame === "function"
        ? window.requestAnimationFrame(() => {
            sideMenuShownAtRef.current = pageNow();
          })
        : 0;
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      sideMenuShownAtRef.current = Number.POSITIVE_INFINITY;
    };
  }, [isOpen]);
  const noteMenuPress = (event: PointerEvent<HTMLElement>) => {
    sideMenuPressAtRef.current = inputTime(event);
  };
  // A press that began before the menu had been on screen for
  // SIDE_MENU_OPEN_SETTLE_MS (C1). Read once per click.
  const pressCameTooSoon = (event: MouseEvent<HTMLElement>) => {
    const press = sideMenuPressAtRef.current;
    sideMenuPressAtRef.current = null;
    return (
      event.detail !== 0 &&
      press !== null &&
      press < sideMenuShownAtRef.current + SIDE_MENU_OPEN_SETTLE_MS &&
      inputTime(event) - press < SIDE_MENU_PRESS_CLICK_MS
    );
  };
  const selectedAnnouncement: SiteAnnouncement | null =
    SITE_ANNOUNCEMENTS.find((notice) => notice.id === selectedAnnouncementId) ?? null;

  useEffect(() => {
    if (!isOpen && !announcementOpen) return;
    // Hash history keeps this page mounted. Release transient UI as the
    // browser restores its destination, rather than leaving it inert/locked
    // behind the menu (or its nested announcement).
    return router.history.subscribe(({ action }) => {
      if (action.type !== "BACK" && action.type !== "FORWARD" && action.type !== "GO") return;
      sideMenuRestoreFocusRef.current = false;
      announcementOpenedByKeyboardRef.current = false;
      onOpenChange?.(false);
      setAnnouncementOpen(false);
      setSelectedAnnouncementId(null);
    });
  }, [announcementOpen, isOpen, onOpenChange, router]);

  useEffect(() => {
    const rememberInput = (event: Event) => {
      const detail = (event as CustomEvent<{ keyboard?: boolean; opener?: HTMLButtonElement }>)
        .detail;
      sideMenuRestoreFocusRef.current = detail?.keyboard === true;
      sideMenuOpenerRef.current = detail?.opener ?? null;
    };
    window.addEventListener(SIDE_MENU_OPEN_INPUT_EVENT, rememberInput);
    return () => window.removeEventListener(SIDE_MENU_OPEN_INPUT_EVENT, rememberInput);
  }, []);

  useEffect(() => {
    if (!controlled || isOpen || announcementOpen || !onOpenChange) return;
    return watchSideMenuEdgeSwipe(() => {
      sideMenuRestoreFocusRef.current = false;
      sideMenuOpenerRef.current = document.querySelector<HTMLButtonElement>(
        '.side-panel-trigger[aria-controls="site-side-panel"]',
      );
      onOpenChange(true);
    });
  }, [announcementOpen, controlled, isOpen, onOpenChange, pathname, locationHash]);

  // Wait for the chosen region to be in the layout. A hidden row measures
  // zero. Consume this placement once, before paint, never on a manual turn.
  useLayoutEffect(() => {
    if (!controlled || !isOpen) return;
    const panel = panelRef.current;
    if (!panel || openingRegion.current !== orbitRegion) return;
    openingRegion.current = null;
    panel.scrollTop = 0;
    // The reader's own row (a dossier in RIDERS or UNMANAGED) sits below the
    // fold of the long menu on a laptop as on a phone: the menu opens with it
    // in view, clear of the bottom edge by the panel's own bottom padding
    // (32px, plus the home indicator's inset on an iPhone). Only the panel
    // scrolls; scrollIntoView could also move the locked page behind it.
    // World chapters have a current location, not a current file. Keep that
    // row visible even when its whole SECTIONS group cannot fit in landscape.
    // The chapter being read wins over the duplicate site launcher. Without
    // a local chapter, a dossier still opens on its own file as before.
    // The row is measured where it comes to rest, not at the first frame of
    // its opening motion (32px low on a phone).
    const current = preferredMenuRow(panel, isSpecialSite || Boolean(menuPage));
    if (current) {
      const clearance = parseFloat(window.getComputedStyle(panel).paddingBottom) || 24;
      const overflow =
        restingBox(current, panel).bottom + clearance - panel.getBoundingClientRect().bottom;
      if (overflow > 0) panel.scrollTop += overflow;
    }
    // Then the menu opens on the group the reader is in, its cover or kicker
    // (RIDERS, SPECIAL, STORIES) in full below the header band (menuKickerLine:
    // the band is the panel's scroll padding, notch included, not the 0px
    // head), never half inside its fade. Scrolling further only ever moves the
    // current row up, so it stays in view; a group taller than the screen from
    // its kicker to that row keeps the row where it is and lets the kicker pass
    // under the head instead (the kicker is never pulled back down).
    const group = current?.closest<HTMLElement>(".side-panel-group");
    if (group) {
      const below = group.getBoundingClientRect().top - menuKickerLine(panel);
      if (below > 0) panel.scrollTop += below;
    }
    if (current) {
      settleClearOfHeadFade(
        panel,
        current,
        parseFloat(window.getComputedStyle(panel).paddingBottom) || 24,
      );
    }
  }, [
    controlled,
    isOpen,
    orbitRegion,
    isSpecialSite,
    menuPage,
    pathname,
    availableSectionIds,
    reDiveReached,
  ]);

  useEffect(() => {
    if (!controlled || !isOpen) return;
    const panel = panelRef.current;
    if (!panel) return;
    const root = document.documentElement;
    // Pointer activation blurs the trigger before this effect runs. Remember
    // its identity too, so a later Escape can still return keyboard focus.
    const previousFocus = sideMenuOpenerRef.current?.isConnected
      ? sideMenuOpenerRef.current
      : document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    // Android's back gesture asks the browser's CloseWatcher to close the
    // menu without leaving the page. Escape handlers cancel the key before
    // a watcher can close the menu as a second response.
    const Watcher = (window as unknown as { CloseWatcher?: new () => SideMenuCloseWatcher })
      .CloseWatcher;
    let watcher: SideMenuCloseWatcher | null = null;
    if (typeof Watcher === "function") {
      try {
        watcher = new Watcher();
        watcher.onclose = () => {
          sideMenuRestoreFocusRef.current = false;
          sideMenuQuietReturnRef.current = true;
          onOpenChange?.(false);
        };
      } catch {
        watcher = null;
      }
    }
    // While initial focus waits for the panel or its close button to become
    // visible, Escape can reach the body. Keep keyboard dismissal available.
    const onEscapeBeforeFocus = (event: globalThis.KeyboardEvent) => {
      if (
        event.key !== "Escape" ||
        (event.target !== document.body && event.target !== root) ||
        event.defaultPrevented ||
        event.isComposing ||
        event.keyCode === 229 ||
        panel.inert ||
        announcementRef.current?.open
      ) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.repeat) return;
      sideMenuRestoreFocusRef.current = true;
      onOpenChange?.(false);
    };
    let followFocusedRow = true;
    let alignFrame = 0;
    let alignTimer = 0;
    const stopRealignment = () => {
      window.cancelAnimationFrame(alignFrame);
      window.clearTimeout(alignTimer);
    };
    // WebKit can keep pointer focus styling when Shift+Tab wraps from the
    // touch-opened panel onto its last link. Track the actual navigation
    // until the next pointer press, including across a viewport rotation.
    const onNavigationInput = (event: Event) => {
      stopRealignment();
      if ("key" in event) {
        if (event.key === "Tab") panel.dataset.tabNavigation = "true";
      } else {
        delete panel.dataset.tabNavigation;
      }
    };
    const alignFocusedRow = () => {
      if (followFocusedRow && !swipeRef.current && !orbitPointerRef.current)
        revealFocusedMenuRow(panel);
    };
    // Reads the viewport size, so it starts before the page-wide writes below
    // (D1, 2026-12-17): read after them, it forced a whole-page style pass of
    // its own, and the frame then restyled the page again for the inert flags.
    const stopSwipeLifecycle = watchSideMenuSwipeLifecycle(() => {
      finishOrbitDrag(false);
      const pointerId = swipeRef.current?.id;
      swipeRef.current = null;
      panel.style.removeProperty("translate");
      panel.style.removeProperty("transition");
      if (pointerId !== undefined && panel.hasPointerCapture(pointerId)) {
        panel.releasePointerCapture(pointerId);
      }
    }, window, document, {
      cancelOnAdditionalTouch: true,
      isSideLayout: () => orbitMedia(ORBIT_SIDE_LAYOUT),
      activePointerId: () => orbitPointerRef.current?.id ?? swipeRef.current?.id,
      onViewportChange: () => {
        // Firefox can change the scroll range again as the dial is laid
        // out and the rows wrap. Recheck after layout and once after the
        // transition, unless the reader has taken over the scroll.
        stopRealignment();
        if (!panel.contains(document.activeElement) || !followFocusedRow) return;
        alignFocusedRow();
        alignFrame = window.requestAnimationFrame(() => {
          alignFrame = window.requestAnimationFrame(alignFocusedRow);
        });
        alignTimer = window.setTimeout(alignFocusedRow, 360);
      },
    });
    const containBackgroundScroll = (event: TouchEvent | WheelEvent) => {
      if (!(event.target instanceof Node)) {
        event.preventDefault();
        return;
      }
      if (panel.contains(event.target)) {
        // A pan or wheel may leave keyboard focus on a row the reader
        // deliberately scrolled away from. Do not undo it on toolbar resize.
        if ("touches" in event) {
          if (event.touches.length === 1 && !swipeRef.current?.dragging) followFocusedRow = false;
        } else if (event.deltaY && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
          followFocusedRow = false;
        }
        return;
      }
      const announcementDialog = announcementRef.current;
      if (announcementDialog?.open && announcementDialog.contains(event.target)) return;
      event.preventDefault();
    };
    const containBackgroundFocus = (event: FocusEvent) => {
      if (!(event.target instanceof Node)) return;
      if (panel.contains(event.target)) {
        followFocusedRow = true;
        revealFocusedMenuRow(panel);
        const focusedRow = event.target;
        if (
          focusedRow instanceof HTMLElement &&
          focusedRow.closest(".side-panel-group") &&
          orbitMedia("(orientation: landscape) and (max-height: 560px)") &&
          !orbitMedia(ORBIT_SIDE_LAYOUT)
        ) {
          // On short landscape WebKit viewports, the row can still move
          // under the header after focusin. Recheck once unless the reader moved on.
          stopRealignment();
          alignFrame = window.requestAnimationFrame(() => {
            alignFrame = window.requestAnimationFrame(() => {
              if (
                followFocusedRow &&
                document.activeElement === focusedRow &&
                !swipeRef.current &&
                !orbitPointerRef.current
              ) revealFocusedMenuRow(panel, true);
            });
          });
        }
        return;
      }
      const announcementDialog = announcementRef.current;
      if (announcementDialog?.open && announcementDialog.contains(event.target)) return;
      const focusTarget = sideMenuRestoreFocusRef.current
        ? panel.querySelector<HTMLElement>(".side-panel-close")
        : panel;
      focusTarget?.focus({ preventScroll: true });
    };
    document.addEventListener("touchmove", containBackgroundScroll, {
      capture: true,
      passive: false,
    });
    document.addEventListener("wheel", containBackgroundScroll, {
      capture: true,
      passive: false,
    });
    document.addEventListener("focusin", containBackgroundFocus, true);
    document.addEventListener("keydown", onEscapeBeforeFocus);
    panel.addEventListener("keydown", onNavigationInput, true);
    panel.addEventListener("pointerdown", onNavigationInput, true);
    let focusFrame = 0;
    const focusPanel = () => {
      // The reader may have reached a control or opened a notice before
      // the first frame or between visibility retries.
      const active = document.activeElement;
      if (announcementRef.current?.open || (active !== panel && panel.contains(active))) return;
      // The opening CSS visibility transition can still be hidden on the
      // first frame. Retry after layout rather than leaving focus on body.
      if (window.getComputedStyle(panel).visibility !== "visible") {
        focusFrame = window.requestAnimationFrame(focusPanel);
        return;
      }
      const focusTarget = sideMenuRestoreFocusRef.current
        ? panel.querySelector<HTMLElement>(".side-panel-close")
        : panel;
      // WebKit can reveal the sheet one frame before its sticky head. A
      // hidden close button silently rejects focus, even in reduced motion.
      if (focusTarget && window.getComputedStyle(focusTarget).visibility !== "visible") {
        focusFrame = window.requestAnimationFrame(focusPanel);
        return;
      }
      focusTarget?.focus({ preventScroll: true });
    };
    focusFrame = window.requestAnimationFrame(focusPanel);
    // Everything that restyles the whole page happens here, together and
    // after every read: the open flag, the scroll lock and the inert page.
    // The next frame restyles the page once for all three.
    root.dataset.sideMenuOpen = "true";
    const releaseViewportScrollLock = acquireViewportScrollLock();
    // Tab already stays inside the menu; the page behind it leaves the
    // accessibility tree too, so a screen reader cannot wander out. Every
    // branch beside the panel's path up to <body> goes inert, except the
    // announcement dialog opened from the menu, the scrim that closes it and
    // non-content nodes. Only the branches set here are released.
    const inerted: HTMLElement[] = [];
    const path = new Map<HTMLElement, HTMLElement>();
    const forget = (target: Node) => {
      const index = inerted.indexOf(target as HTMLElement);
      return index < 0 ? null : inerted.splice(index, 1)[0];
    };
    const watchInert = (element: HTMLElement) =>
      background.observe(element, { attributeFilter: ["inert"] });
    const isolate = (siblings: Iterable<Node>) => {
      for (const sibling of siblings) {
        const node = sibling.parentElement && path.get(sibling.parentElement);
        if (!node) continue;
        if (sibling !== node && sibling instanceof HTMLElement && sibling.inert) watchInert(sibling);
        if (sibling === node || !(sibling instanceof HTMLElement) || sibling.inert) continue;
        if (sibling.matches("dialog, .side-panel-scrim, script, style, link")) continue;
        sibling.inert = true;
        inerted.push(sibling);
        watchInert(sibling);
      }
      // Our synchronous writes must not be mistaken for another owner's.
      background.takeRecords();
    };
    const relinquish = (records: MutationRecord[]) => {
      for (const record of records) {
        if (record.type === "attributes") forget(record.target);
      }
    };
    // A footer can mount late, and a loading archive can remove its own
    // inert flag. Watch just these direct branches, never their subtrees.
    const background = new MutationObserver((records) => {
      relinquish(records);
      if (!panel.isConnected || panel.inert) return;
      for (const record of records) {
        if (record.type === "childList") {
          // A portal may leave the background for the announcement. A move
          // between background positions in this same batch stays isolated.
          for (const removed of record.removedNodes) {
            if (removed.parentElement && path.has(removed.parentElement)) continue;
            const owned = forget(removed);
            if (owned) owned.inert = false;
          }
        }
        isolate(record.type === "attributes" ? [record.target] : record.addedNodes);
      }
    });
    let node: HTMLElement = panel;
    while (node !== document.body && node.parentElement) {
      const parent: HTMLElement = node.parentElement;
      path.set(parent, node);
      background.observe(parent, { childList: true });
      isolate(parent.children);
      node = parent;
    }
    return () => {
      watcher?.destroy();
      relinquish(background.takeRecords());
      background.disconnect();
      // A row that leaves for another page (or place) lets the page it opens
      // take focus; every other close hands it back to the menu button.
      if (
        !sideMenuRestoreFocusRef.current &&
        !sideMenuQuietReturnRef.current &&
        document.activeElement instanceof HTMLElement &&
        panel.contains(document.activeElement)
      ) {
        document.activeElement.blur();
      }
      window.cancelAnimationFrame(focusFrame);
      stopRealignment();
      panel.removeEventListener("keydown", onNavigationInput, true);
      panel.removeEventListener("pointerdown", onNavigationInput, true);
      delete panel.dataset.tabNavigation;
      stopSwipeLifecycle();
      document.removeEventListener("touchmove", containBackgroundScroll, true);
      document.removeEventListener("wheel", containBackgroundScroll, true);
      document.removeEventListener("focusin", containBackgroundFocus, true);
      document.removeEventListener("keydown", onEscapeBeforeFocus);
      // The page-wide releases together, as on opening (D1): the inert page,
      // the scroll lock and the open flag. Released before focus returns: an
      // inert opener cannot take it.
      for (const element of inerted) element.inert = false;
      releaseViewportScrollLock();
      // LoadGate hands back the scroll lock when settling starts. Its
      // remaining timer only clears the cover flag, so a later close owns this one.
      if (!root.dataset.routeCover || root.dataset.routeCover === "settling") {
        delete root.dataset.sideMenuOpen;
      }
      if (sideMenuRestoreFocusRef.current) {
        previousFocus?.focus({ preventScroll: true });
      } else if (sideMenuQuietReturnRef.current) {
        // Owner, 2026-12-17 (O4): a close by touch hands focus back to the
        // menu button, so VoiceOver keeps the reader's place, and lights no
        // ring after a tap: focusVisible: false where the engine has it; the
        // ring itself is drawn only on :focus-visible.
        previousFocus?.focus({ preventScroll: true, focusVisible: false } as FocusOptions);
      }
      sideMenuRestoreFocusRef.current = false;
      sideMenuQuietReturnRef.current = false;
      sideMenuOpenerRef.current = null;
    };
  }, [controlled, isOpen, onOpenChange, context, isSpecialSite, menuPage]);

  useEffect(() => {
    const dialog = announcementRef.current;
    if (!dialog || !announcementOpen) return;
    const sidePanel = panelRef.current;
    const announcementTrigger = announcementTriggerRef.current;

    if (!dialog.open) {
      try {
        dialog.showModal();
      } catch {
        setAnnouncementOpen(false);
        return;
      }
    }
    const releaseViewportScrollLock = acquireViewportScrollLock();
    dialog.scrollTop = 0;
    // The closed dialog had no scroll box during the layout effect. Reset
    // the list now, before the reader can interact with a reopened notice.
    if (announcementStageRef.current) announcementStageRef.current.scrollTop = 0;
    // Focusing the dialog itself prevents WebKit from auto-focusing (and
    // visually latching) the first close control when showModal() runs.
    dialog.focus({ preventScroll: true });
    dialog.addEventListener("keydown", cycleAnnouncementTab);

    return () => {
      if (dialog.open) dialog.close();
      releaseViewportScrollLock();
      dialog.removeEventListener("keydown", cycleAnnouncementTab);
      if (announcementOpenedByKeyboardRef.current) {
        const returnTarget =
          sidePanel?.dataset.open === "true" && announcementTrigger?.isConnected
            ? announcementTrigger
            : document.querySelector<HTMLButtonElement>(".side-panel-trigger");
        returnTarget?.focus({ preventScroll: true });
      } else {
        if (
          document.activeElement instanceof HTMLElement &&
          dialog.contains(document.activeElement)
        ) {
          document.activeElement.blur();
        }
        // A pointer opener was blurred before showModal. Keep the next Tab
        // or Escape in the still-open menu without lighting up its button.
        if (
          sidePanel?.isConnected &&
          sidePanel.dataset.open === "true" &&
          document.activeElement === document.body
        ) {
          sidePanel.focus({ preventScroll: true });
        }
      }
      announcementOpenedByKeyboardRef.current = false;
    };
  }, [announcementOpen]);

  useLayoutEffect(() => {
    if (!announcementOpen) return;
    if (announcementTransitionFrameRef.current) {
      window.cancelAnimationFrame(announcementTransitionFrameRef.current);
    }
    if (announcementStageRef.current) announcementStageRef.current.scrollTop = 0;
    const keyboardTransition = announcementTransitionKeyboardRef.current;
    const returnId = announcementReturnIdRef.current;
    announcementTransitionFrameRef.current = window.requestAnimationFrame(() => {
      announcementTransitionFrameRef.current = 0;
      announcementTransitionKeyboardRef.current = false;
      announcementReturnIdRef.current = null;
      if (!announcementRef.current?.open) return;
      // Tab may already have reached a control in the new view.
      const active = document.activeElement;
      if (active !== announcementRef.current && announcementRef.current.contains(active)) return;
      if (selectedAnnouncement) {
        if (keyboardTransition) announcementBackRef.current?.focus({ preventScroll: true });
        else announcementRef.current.focus({ preventScroll: true });
      } else if (keyboardTransition && returnId) {
        const returnTarget = Array.from(
          announcementRef.current.querySelectorAll<HTMLButtonElement>(
            ".site-announcement-list-item",
          ),
        ).find((item) => item.dataset.announcementId === returnId);
        returnTarget?.focus({ preventScroll: true });
        // Keep a later keyboard opener visible without scrolling the page or
        // the side menu behind this dialog. Pointer returns still start at 0.
        const stage = announcementStageRef.current;
        if (returnTarget && stage) {
          const targetBounds = returnTarget.getBoundingClientRect();
          const stageBounds = stage.getBoundingClientRect();
          if (targetBounds.bottom > stageBounds.bottom) {
            stage.scrollTop += targetBounds.bottom - stageBounds.bottom;
          } else if (targetBounds.top < stageBounds.top) {
            stage.scrollTop -= stageBounds.top - targetBounds.top;
          }
        }
      } else {
        announcementRef.current.focus({ preventScroll: true });
      }
    });
    return () => {
      if (announcementTransitionFrameRef.current) {
        window.cancelAnimationFrame(announcementTransitionFrameRef.current);
        announcementTransitionFrameRef.current = 0;
      }
    };
  }, [announcementOpen, selectedAnnouncement]);

  const openAnnouncements = (event: MouseEvent<HTMLButtonElement>) => {
    const openedByKeyboard = event.detail === 0;
    announcementOpenedByKeyboardRef.current = openedByKeyboard;
    announcementTransitionKeyboardRef.current = false;
    announcementReturnIdRef.current = null;
    if (!openedByKeyboard) event.currentTarget.blur();
    setSelectedAnnouncementId(null);
    setAnnouncementOpen(true);
  };

  const closeAnnouncement = (restoreFocus = announcementOpenedByKeyboardRef.current) => {
    announcementOpenedByKeyboardRef.current = restoreFocus;
    announcementTransitionKeyboardRef.current = false;
    announcementReturnIdRef.current = null;
    setAnnouncementOpen(false);
    setSelectedAnnouncementId(null);
  };

  const openAnnouncementDetail = (event: MouseEvent<HTMLButtonElement>, id: AnnouncementId) => {
    const openedByKeyboard = event.detail === 0;
    announcementTransitionKeyboardRef.current = openedByKeyboard;
    announcementReturnIdRef.current = id;
    if (!openedByKeyboard) event.currentTarget.blur();
    setSelectedAnnouncementId(id);
  };

  const returnToAnnouncementIndex = (event: MouseEvent<HTMLButtonElement>) => {
    const openedByKeyboard = event.detail === 0;
    announcementTransitionKeyboardRef.current = openedByKeyboard;
    announcementReturnIdRef.current = selectedAnnouncementId;
    if (!openedByKeyboard) event.currentTarget.blur();
    setSelectedAnnouncementId(null);
  };

  const onAnnouncementBackdrop = (event: MouseEvent<HTMLDialogElement>) => {
    if (event.target === event.currentTarget && pressBeganOnBackdrop(event)) {
      closeAnnouncement(false);
    }
  };

  // Swipe right to close (SIDE_MENU_SWIPE_*). Only the finger moves the
  // panel; on release the menu's own transition carries it out or back.
  const releaseSwipe = () => {
    swipeRef.current = null;
    panelRef.current?.style.removeProperty("translate");
    panelRef.current?.style.removeProperty("transition");
  };

  const onPanelPointerDown = (event: PointerEvent<HTMLElement>) => {
    sideMenuRestoreFocusRef.current = false;
    if (!controlled || !isOpen || event.pointerType !== "touch" || !event.isPrimary) return;
    // A double tap's second tap starts no swipe (C1).
    if (inputTime(event) < sideMenuShownAtRef.current + SIDE_MENU_OPEN_SETTLE_MS) return;
    swipeRef.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      dragging: false,
      runStartX: event.clientX,
      sampleX: event.clientX,
      sampleTime: event.timeStamp,
      lastX: event.clientX,
      lastTime: event.timeStamp,
    };
  };

  const onPanelPointerMove = (event: PointerEvent<HTMLElement>) => {
    const swipe = swipeRef.current;
    const panel = panelRef.current;
    if (!swipe || !panel || event.pointerId !== swipe.id) return;
    if (event.clientX !== swipe.lastX) {
      // A pause or reversal ends the previous run of rightward motion.
      if (
        event.timeStamp - swipe.lastTime > SIDE_MENU_SWIPE_SAMPLE_MS ||
        event.clientX < swipe.lastX
      ) {
        swipe.runStartX = event.clientX;
        swipe.sampleX = event.clientX;
        swipe.sampleTime = event.timeStamp;
      } else if (event.timeStamp - swipe.sampleTime > SIDE_MENU_SWIPE_SAMPLE_MS) {
        swipe.sampleX = swipe.lastX;
        swipe.sampleTime = swipe.lastTime;
      }
      swipe.lastX = event.clientX;
      swipe.lastTime = event.timeStamp;
    }
    const dx = event.clientX - swipe.x;
    const dy = event.clientY - swipe.y;
    if (!swipe.dragging) {
      if (Math.abs(dx) <= SIDE_MENU_SWIPE_SLOP_PX && Math.abs(dy) <= SIDE_MENU_SWIPE_SLOP_PX) {
        return;
      }
      if (dx <= SIDE_MENU_SWIPE_SLOP_PX || dx <= SIDE_MENU_SWIPE_RATIO * Math.abs(dy)) {
        swipeRef.current = null;
        return;
      }
      swipe.dragging = true;
      try {
        panel.setPointerCapture(event.pointerId);
      } catch {
        /* the pointer has already gone */
      }
      panel.style.transition = "none";
    }
    panel.style.translate = `${Math.max(0, dx)}px 0`;
  };

  const onPanelPointerUp = (event: PointerEvent<HTMLElement>) => {
    const swipe = swipeRef.current;
    if (!swipe || event.pointerId !== swipe.id) return;
    releaseSwipe();
    if (!swipe.dragging) return;
    const dx = event.clientX - swipe.x;
    if (dx <= SIDE_MENU_SWIPE_RATIO * Math.abs(event.clientY - swipe.y)) return;
    const canFlick =
      event.timeStamp - swipe.lastTime <= SIDE_MENU_SWIPE_SAMPLE_MS &&
      event.clientX >= swipe.lastX &&
      event.clientX - swipe.runStartX > SIDE_MENU_SWIPE_SLOP_PX;
    const speed = canFlick
      ? (event.clientX - swipe.sampleX) / Math.max(1, event.timeStamp - swipe.sampleTime)
      : 0;
    if (
      dx > SIDE_MENU_SWIPE_CLOSE_PX ||
      (dx > SIDE_MENU_SWIPE_FLICK_MIN_PX && speed > SIDE_MENU_SWIPE_CLOSE_PX_PER_MS)
    ) {
      sideMenuRestoreFocusRef.current = false;
      sideMenuQuietReturnRef.current = true;
      close();
    }
  };

  const onPanelPointerCancel = (event: PointerEvent<HTMLElement>) => {
    // A row handing its implicit touch capture to the panel is not an end.
    if (event.type === "lostpointercapture" && event.target !== event.currentTarget) return;
    if (swipeRef.current?.id === event.pointerId) releaseSwipe();
  };

  const cancelMenuSearch = useRef<(() => void) | null>(null);
  useLayoutEffect(() => () => cancelMenuSearch.current?.(), [pathname, locationHash]);

  const openMenuSearch = () => {
    cancelMenuSearch.current?.();
    // Let the native dialog remember the page's menu opener before it takes focus.
    sideMenuRestoreFocusRef.current = true;
    close();
    // A traversal can arrive before the search host receives the request,
    // even if both history entries have the same URL.
    const cancel = () => {
      window.cancelAnimationFrame(frame);
      stop();
      cancelMenuSearch.current = null;
    };
    const stop = watchQuickSearchDeparture(window, cancel);
    const openQuickSearch = () => {
      stop();
      cancelMenuSearch.current = null;
      dispatchQuickSearch();
    };
    const frame = window.requestAnimationFrame(openQuickSearch);
    cancelMenuSearch.current = cancel;
  };

  const onPanelKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (!controlled || !isOpen) return;
    // A held Escape can follow focus back from the announcement dialog.
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      if (event.repeat) return;
      sideMenuRestoreFocusRef.current = true;
      close();
      return;
    }
    if (event.key !== "Tab") return;
    const panel = panelRef.current;
    if (!panel) return;
    const focusable = Array.from(
      panel.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    ).filter(
      (item) =>
        item.tabIndex >= 0 &&
        item.getAttribute("aria-hidden") !== "true" &&
        item.getClientRects().length > 0,
    );
    if (!focusable.length) {
      event.preventDefault();
      panel.focus({ preventScroll: true });
      return;
    }
    const first = focusable[0];
    const last = focusable.at(-1)!;
    if (
      event.shiftKey &&
      (document.activeElement === panel ||
        document.activeElement === first ||
        !panel.contains(document.activeElement))
    ) {
      event.preventDefault();
      // The last row sits below the fold of a long menu: it scrolls into view,
      // clear of the sticky head, so the wrapped focus is never hidden.
      last.focus({ preventScroll: true });
      last.scrollIntoView({ block: "nearest" });
    } else if (
      !event.shiftKey &&
      (document.activeElement === last || !panel.contains(document.activeElement))
    ) {
      event.preventDefault();
      first.focus({ preventScroll: true });
    }
  };

  return (
    <>
      <div
        className="side-panel-scrim"
        data-open={String(isOpen)}
        aria-hidden="true"
        onPointerDownCapture={noteMenuPress}
        onPointerDown={() => {
          sideMenuRestoreFocusRef.current = false;
        }}
        onClick={
          controlled
            ? (event) => {
                if (pressCameTooSoon(event)) return;
                sideMenuQuietReturnRef.current = true;
                close();
              }
            : undefined
        }
      />
      <aside
        ref={panelRef}
        id="site-side-panel"
        className="side-panel"
        data-command-atlas="true"
        data-orbit-menu="true"
        data-orbit-region={orbitRegion}
        data-orbit-direction={isOpen && travel ? (travel > 0 ? "next" : "prev") : undefined}
        data-react-controlled={controlled ? "true" : undefined}
        data-open={String(isOpen)}
        role="dialog"
        data-file-menu={context === "world" ? "true" : undefined}
        aria-modal={true}
        aria-hidden={!isOpen}
        aria-label="サイトメニュー"
        tabIndex={-1}
        inert={controlled ? !isOpen : undefined}
        onPointerDownCapture={noteMenuPress}
        onPointerDown={onPanelPointerDown}
        onPointerMove={onPanelPointerMove}
        onPointerUp={onPanelPointerUp}
        onPointerCancel={onPanelPointerCancel}
        onLostPointerCapture={onPanelPointerCancel}
        onKeyDownCapture={preventRepeatedMenuAction}
        onKeyDown={controlled ? onPanelKeyDown : undefined}
      >
        <span className="side-panel-depth" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        <div className="side-panel-head">
          {painted && (
            <span className="orbit-sky" aria-hidden="true">
              <OrbitChart />
              {isOpen && travel !== 0 && (
                <span
                  key={orbitRegion}
                  className="orbit-trace"
                  style={{
                    "--orbit-travel": arc,
                    "--orbit-reflect": (arc || travel) < 0 ? -1 : 1,
                  } as CSSProperties}
                />
              )}
            </span>
          )}
          <h2 className="command-atlas-heading">サイトメニュー</h2>
          <button
            className="side-panel-close dw-control-surface"
            type="button"
            aria-label="メニューを閉じる"
            onClick={
              controlled
                ? (event) => {
                    // A double tap on the menu button lands its second tap
                    // here, where the button was (C1).
                    if (pressCameTooSoon(event)) return;
                    sideMenuRestoreFocusRef.current = event.detail === 0;
                    sideMenuQuietReturnRef.current = event.detail !== 0;
                    if (event.detail !== 0) event.currentTarget.blur();
                    close();
                  }
                : undefined
            }
          >
            <svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true">
              <path
                d="M6.2 6.2l11.6 11.6M17.8 6.2L6.2 17.8"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
              />
            </svg>
          </button>
          <div className="side-panel-search-dock">
            <MenuQuickSearch onOpen={openMenuSearch} compact />
          </div>
          {/* The dial: a tablist of seven planets. Drag, wheel, arrows and
              Home/End turn it; each planet's angle is one transform read
              from the dial's own --orbit-turn, so the turn runs on the
              compositor and restyles the planets alone. Its orientation
              (set with the layout below) is the way the next planet lies
              from the focus point: beside it under the thumb, below it in
              the side layout; both arrow pairs turn it either way. */}
          <nav
            ref={orbitDialRef}
            className="command-atlas-index"
            aria-label="メニューの領域"
            role="tablist"
            style={{ ["--orbit-turn" as string]: orbitTurn }}
            onPointerDown={onOrbitPointerDown}
            onPointerMove={onOrbitPointerMove}
            onPointerUp={onOrbitPointerEnd}
            onPointerCancel={onOrbitPointerEnd}
            onPointerLeave={onOrbitPointerEnd}
            onLostPointerCapture={onOrbitPointerEnd}
            onClickCapture={onOrbitClickCapture}
            onKeyDown={onOrbitKeyDown}
          >
            {ORBIT_REGIONS.map(([group, label, nextLine], index) => (
              <button
                key={group}
                type="button"
                role="tab"
                id={`command-atlas-tab-${group}`}
                aria-selected={index === orbitIndex}
                aria-controls={`command-atlas-${group}`}
                aria-label={nextLine ? label + nextLine : undefined}
                tabIndex={index === orbitIndex ? 0 : -1}
                style={{ ["--orbit-i" as string]: index }}
                onClick={(event) => {
                  // Enter or Space on a planet goes on into its rows: the
                  // region is in the layout before focus moves there.
                  if (event.detail === 0) {
                    releaseOrbitForKeyboard();
                    flushSync(() => turnOrbitTo(index));
                    jumpAtlasGroup(group, true, index === orbitIndex);
                  } else {
                    turnOrbitTo(index);
                  }
                }}
              >
                <svg className="orbit-sign" aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                  <path d={ORBIT_SIGNS[group]} />
                </svg>
                <span>
                  {label}
                  {nextLine && <span className="command-atlas-label-line">{nextLine}</span>}
                </span>
              </button>
            ))}
          </nav>
        </div>
        <div
          className="side-panel-group"
          data-atlas-group="find"
          id="command-atlas-find"
          role="tabpanel"
          aria-labelledby="command-atlas-tab-find"
        >
          <p>FIND A RECORD</p>
          <div className="side-panel-links dg-focus-scope">
            <MenuQuickSearch onOpen={openMenuSearch} />
            <GuardedLink
              to="/search"
              assets={[]}
              beforeNavigate={close}
              aria-current={pathname === "/search" ? "page" : undefined}
            >
              <span>全文検索</span>
            </GuardedLink>
            <GuardedLink
              to="/library"
              assets={[]}
              beforeNavigate={close}
              aria-current={pathname === "/library" ? "page" : undefined}
            >
              <span>資料室・しおり</span>
            </GuardedLink>
            <GuardedLink
              className="command-atlas-record"
              to="/transformation-lab"
              assets={[]}
              beforeNavigate={close}
              aria-current={pathname === "/transformation-lab" ? "page" : undefined}
            >
              {painted ? <AtlasRecordImage src="/rider-saga-rexonance-thumbnail-20260827-240.webp" /> : null}
              <span>
                変身・
                <wbr />
                フォーム研究室
              </span>
            </GuardedLink>
            <GuardedLink
              className="command-atlas-record"
              to="/ex-saga-driver"
              assets={[]}
              beforeNavigate={close}
              aria-current={pathname === "/ex-saga-driver" ? "page" : undefined}
            >
              {painted ? (
                <img
                  src="/ex-saga-driver-20261204/menu-thumb.webp"
                  alt=""
                  loading="lazy"
                  decoding="async"
                />
              ) : null}
              <span>
                エクスサーガ
                <wbr />
                ドライバー
              </span>
            </GuardedLink>
            <GuardedLink
              className="command-atlas-record"
              to="/world-map"
              assets={[]}
              beforeNavigate={close}
              aria-current={pathname === "/world-map" ? "page" : undefined}
            >
              {painted ? (
                <img
                  src="/episode-03-deception-world-delivery-600.webp"
                  alt=""
                  loading="lazy"
                  decoding="async"
                />
              ) : null}
              <span>世界関係図</span>
            </GuardedLink>
            <GuardedLink
              className="command-atlas-record"
              to="/form-archive"
              assets={[]}
              beforeNavigate={close}
              aria-current={pathname === "/form-archive" ? "page" : undefined}
            >
              {painted ? <AtlasRecordImage src="/rider-realm-royal-240.webp" /> : null}
              <span>
                フォーム
                <wbr />
                アーカイブ
              </span>
            </GuardedLink>
            <LibraryCurrentButton pathname={pathname} hash={locationHash} />
          </div>
        </div>
        <div
          className="side-panel-group"
          data-side-menu-sections
          data-atlas-group="sections"
          id="command-atlas-sections"
          role="tabpanel"
          aria-labelledby="command-atlas-tab-sections"
          onClickCapture={(event) => {
            // WebKit can keep routing PageDown to the hidden panel after a
            // row blurs. Return quietly to the opener on a local tap, before
            // either kind of link closes the panel. A keyboard jump still
            // hands focus to the destination itself.
            if (
              event.detail === 0 || event.button !== 0 || event.defaultPrevented ||
              event.metaKey || event.ctrlKey || event.shiftKey || event.altKey
            ) return;
            const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
            if (
              link instanceof HTMLAnchorElement && link.hash &&
              link.origin === window.location.origin && link.pathname === window.location.pathname
            ) {
              sideMenuRestoreFocusRef.current = false;
              sideMenuQuietReturnRef.current = true;
            }
          }}
        >
          <figure className="command-atlas-scene">
            {painted && orbitRegion === "sections" ? <AtlasSceneBadge src={atlasScene.image} /> : null}
            <figcaption>
              {menuPage?.episode ? (
                <>
                  EP.{menuPage.episode.no}
                  <span className="command-episode-title">「{menuPage.episode.title}」</span>
                </>
              ) : (
                atlasScene.title
              )}
            </figcaption>
          </figure>
          <p>このページ</p>
          <div className="side-panel-links dg-focus-scope">
            {menuPage ? (
              menuPage.sections
                .filter(([id]) => !availableSectionIds || availableSectionIds.includes(id))
                .map(([id, label]) => (
                  <MenuSectionLink
                    key={id}
                    pathname={pathname}
                    id={id}
                    label={label}
                    onNavigate={close}
                  />
                ))
            ) : context === "world" && fileChapters.length > 0 ? (
              <>
                {fileChapters.map(({ id, label }) => (
                  <GuardedLink
                    key={id}
                    to={pathname}
                    hash={id}
                    search={dossierSearch}
                    assets={[]}
                    beforeNavigate={close}
                  >
                    <span>{label}</span>
                  </GuardedLink>
                ))}
                <GuardedLink to="/world" assets={[]} beforeNavigate={close}>
                  <span>ワールドへ戻る</span>
                </GuardedLink>
              </>
            ) : isSpecialSite ? (
              <>
                {(sweetWar ? SWEET_WAR_SECTIONS : SPECIAL_SITE_SECTIONS[context]).map(
                  ([hash, label]) => (
                    <GuardedLink
                      key={hash}
                      to={SPECIAL_SITE_PATHS[context]}
                      hash={hash}
                      assets={[]}
                      beforeNavigate={close}
                    >
                      <span>{label}</span>
                    </GuardedLink>
                  ),
                )}
              </>
            ) : context === "cinema" ? (
              <>
                {[
                  ["top", "トップ"],
                  ["introduction", "作品について"],
                  ["films", "映画4部作"],
                  ["visuals", "ビジュアル"],
                  ["information", "公開情報"],
                ].map(([hash, label]) => (
                  <GuardedLink
                    key={hash}
                    to="/saga-cinema"
                    hash={hash}
                    assets={[]}
                    beforeNavigate={close}
                  >
                    <span>{label}</span>
                  </GuardedLink>
                ))}
              </>
            ) : context === "movie" ? (
              <>
                <GuardedLink to="/dream-chapter" hash="top" assets={[]} beforeNavigate={close}>
                  <span>トップ</span>
                </GuardedLink>
                <GuardedLink to="/dream-chapter" hash="posters" assets={[]} beforeNavigate={close}>
                  <span>ポスター</span>
                </GuardedLink>
                <GuardedLink
                  to="/dream-chapter"
                  hash="characters"
                  assets={[]}
                  beforeNavigate={close}
                >
                  <span>キャラクター</span>
                </GuardedLink>
                <GuardedLink
                  to="/dream-chapter"
                  hash="dolminence"
                  assets={[]}
                  beforeNavigate={close}
                >
                  <span>ドルミネンス</span>
                </GuardedLink>
                <GuardedLink to="/dream-chapter" hash="cases" assets={[]} beforeNavigate={close}>
                  <span>エピソード</span>
                </GuardedLink>
              </>
            ) : (
              <>
                <GuardedLink to="/world" hash="top" assets={[]} beforeNavigate={close}>
                  <span>トップ</span>
                </GuardedLink>
                <GuardedLink to="/world" hash="story" assets={[]} beforeNavigate={close}>
                  <span>ストーリー</span>
                </GuardedLink>
                <GuardedLink to="/world" hash="manager-archive" assets={[]} beforeNavigate={close}>
                  <span>六詠</span>
                </GuardedLink>
                <GuardedLink to="/world" hash="riders" assets={[]} beforeNavigate={close}>
                  <span>八人のライダー</span>
                </GuardedLink>
                <GuardedLink to="/world" hash="records" assets={[]} beforeNavigate={close}>
                  <span>レコード</span>
                </GuardedLink>
                {reDiveReached ? (
                  <GuardedLink to="/world" hash="re-dive" assets={[]} beforeNavigate={close}>
                    <span>機密ファイル</span>
                    <i>CLASSIFIED</i>
                  </GuardedLink>
                ) : null}
              </>
            )}
          </div>
        </div>
        <div
          className="side-panel-group"
          data-atlas-group="special"
          id="command-atlas-special"
          role="tabpanel"
          aria-labelledby="command-atlas-tab-special"
        >
          <p>SPECIAL</p>
          {/* The order (owner, 2026-10-23: 「ファーフロムは一番最後です。」):
              エクスプリーム, レクソナンス, イリュージョンクルム, メタ・ウニタス,
              S-Quasar (レクソナンスサーガ エスクエーサー), then ファーフロム, a
              little larger: in the orbit its row spans the region and its
              poster is taller (styles-ring-chrome.css). Each tile is its
              form's art and its name. */}
          <div className="side-panel-links dg-focus-scope" data-special-tiles="">
            <GuardedLink
              to="/extreme-saga"
              hash="top"
              assets={context === "extreme" ? [] : EXTREME_SAGA_ENTER_ASSETS}
              beforeNavigate={close}
              aria-current={context === "extreme" ? "page" : undefined}
            >
              {showSagaArt && <MenuPortrait src="/archive-media/thumbs/saga-extreme.webp" />}
              <span>
                <DisplayName value="エクスプリームサーガ" />
              </span>
            </GuardedLink>
            <GuardedLink
              to="/rexonance-saga"
              hash="top"
              assets={context === "rexonance" ? [] : REXONANCE_SAGA_ENTER_ASSETS}
              beforeNavigate={close}
              aria-current={context === "rexonance" ? "page" : undefined}
            >
              {showSagaArt && <MenuPortrait src="/archive-media/thumbs/saga-rexonance-20261221.webp" />}
              <span>
                <DisplayName value="レクソナンスサーガ" />
              </span>
            </GuardedLink>
            <GuardedLink
              to="/illusionculum-saga"
              hash="top"
              assets={context === "illusionculum" ? [] : ILLUSIONCULUM_SAGA_ENTER_ASSETS}
              beforeNavigate={close}
              aria-current={context === "illusionculum" ? "page" : undefined}
            >
              {showSagaArt && <MenuPortrait src={COMMAND_ATLAS_SCENES["illusionculum"].image} />}
              <span>
                <DisplayName value="イリュージョンクルムサーガ" />
              </span>
            </GuardedLink>
            <GuardedLink
              to="/meta-unitas-saga"
              hash="top"
              assets={context === "meta-unitas" ? [] : META_UNITAS_SAGA_ENTER_ASSETS}
              beforeNavigate={close}
              aria-current={context === "meta-unitas" ? "page" : undefined}
            >
              {showSagaArt && <MenuPortrait src={COMMAND_ATLAS_SCENES["meta-unitas"].image} />}
              <span>
                <DisplayName value="メタ・ウニタスサーガ" />
              </span>
            </GuardedLink>
            <GuardedLink
              to="/rexonance-saga-s-quasar"
              hash="top"
              assets={context === "teloboros" ? [] : TELOBOROS_SAGA_ENTER_ASSETS}
              beforeNavigate={close}
              aria-current={context === "teloboros" ? "page" : undefined}
            >
              {showSagaArt && <MenuPortrait src={COMMAND_ATLAS_SCENES["teloboros"].image} />}
              <span>
                <DisplayName value="レクソナンスサーガ　エスクエーサー" />
              </span>
            </GuardedLink>
            <GuardedLink
              to="/far-from-saga"
              hash="top"
              assets={context === "far-from" ? [] : FAR_FROM_SAGA_ENTER_ASSETS}
              beforeNavigate={close}
              aria-current={context === "far-from" ? "page" : undefined}
            >
              {showSagaArt && <MenuPortrait src={COMMAND_ATLAS_SCENES["far-from"].image} />}
              <span>
                <DisplayName value="ファーフロムサーガ" />
              </span>
            </GuardedLink>
          </div>
        </div>
        {/* The films' and the site's names wrap between their phrases in
            every engine (WebKit has no auto-phrase): 映画第一作 /
            「ドリームチャプター」, ディセプション / ワールド. The names are
            unchanged, and so are the links' accessible names. */}
        <div
          className="side-panel-group"
          data-atlas-group="stories"
          id="command-atlas-stories"
          role="tabpanel"
          aria-labelledby="command-atlas-tab-stories"
        >
          <p>STORIES</p>
          <div className="side-panel-links dg-focus-scope">
            <CinemaLink beforeNavigate={close} active={context === "cinema"}>
              {showStoryArt && <MenuPortrait src="/saga-cinema-assets/menu-thumbnail-20261012.webp" />}
            </CinemaLink>
            {context === "movie" ? (
              <>
                <GuardedLink
                  to="/dream-chapter"
                  hash="top"
                  assets={[]}
                  beforeNavigate={close}
                  aria-current="page"
                >
                  {showStoryArt && <MenuPortrait src={COMMAND_ATLAS_SCENES.movie.image} />}
                  <span>
                    <span className="side-panel-phrase">映画第一作</span>
                    <wbr />
                    <span className="side-panel-phrase">「ドリームチャプター」</span>
                    <ScreeningEndedBadge />
                  </span>
                </GuardedLink>
                <GuardedLink
                  to="/world"
                  hash="top"
                  assets={WORLD_ENTER_ASSETS}
                  transition="dream"
                  beforeNavigate={close}
                >
                  {showStoryArt && <MenuPortrait src={COMMAND_ATLAS_SCENES.world.image} />}
                  <span>
                    <span className="side-panel-phrase">ディセプション</span>
                    <wbr />
                    <span className="side-panel-phrase">ワールド</span>
                  </span>
                </GuardedLink>
              </>
            ) : (
              <>
                <GuardedLink
                  to="/dream-chapter"
                  assets={DREAM_CHAPTER_ENTER_ASSETS}
                  beforeNavigate={close}
                >
                  {showStoryArt && <MenuPortrait src={COMMAND_ATLAS_SCENES.movie.image} />}
                  <span>
                    <span className="side-panel-phrase">映画第一作</span>
                    <wbr />
                    <span className="side-panel-phrase">「ドリームチャプター」</span>
                    <ScreeningEndedBadge />
                  </span>
                </GuardedLink>
                {/* The special sites stand apart from the World: its way home
                    sits in story order, as it does on the Dream Chapter. */}
                {isSpecialSite || context === "cinema" || Boolean(menuPage) ? (
                  <GuardedLink
                    to="/world"
                    hash="top"
                    assets={WORLD_ENTER_ASSETS}
                    beforeNavigate={close}
                  >
                    {showStoryArt && <MenuPortrait src={COMMAND_ATLAS_SCENES.world.image} />}
                    <span>
                      <span className="side-panel-phrase">ディセプション</span>
                      <wbr />
                      <span className="side-panel-phrase">ワールド</span>
                    </span>
                  </GuardedLink>
                ) : null}
              </>
            )}
            <GuardedLink
              to="/final-stage"
              hash="top"
              assets={sweetWar ? [] : SWEET_WAR_ENTER_ASSETS}
              beforeNavigate={close}
              aria-current={sweetWar ? "page" : undefined}
            >
              {showStoryArt && <MenuPortrait src={SWEET_WAR_LOGO} />}
              <span>スイートウォー</span>
            </GuardedLink>
          </div>
          {/* Owner, 2026-12-17 (the 2026-10-23 / 2026-11-20 rule): no heading
              or descriptors. The three ways in stand in canon order on one
              rail (styles-ring-chrome.css), so the layout says the rest. */}
          <nav className="command-atlas-chrono-dock dg-focus-scope" aria-label="正史時系列と最新章への直行">
            <GuardedLink
              to="/dream-chapter"
              hash="dream-case-6"
              assets={context === "movie" ? [] : DREAM_CHAPTER_ENTER_ASSETS}
              beforeNavigate={close}
              className="command-atlas-chrono-step"
              data-chrono-tone="dream"
            >
              <strong>CASE 6「零れる」</strong>
            </GuardedLink>
            <GuardedLink
              to="/world"
              hash="wa-person-azato"
              assets={pathname === "/world" ? [] : WORLD_ENTER_ASSETS}
              beforeNavigate={close}
              className="command-atlas-chrono-step"
              data-chrono-tone="azato"
            >
              <strong>アザト事変 記録照合</strong>
            </GuardedLink>
            <GuardedLink
              to={LATEST_PUBLISHED_EPISODE.href}
              assets={[LATEST_PUBLISHED_EPISODE.src]}
              beforeNavigate={close}
              aria-current={pathname === LATEST_PUBLISHED_EPISODE.href ? "page" : undefined}
              className="command-atlas-chrono-step"
              data-chrono-tone="arrival"
            >
              <strong>{LATEST_PUBLISHED_EPISODE.label}を開く</strong>
            </GuardedLink>
          </nav>
        </div>
        <>
          <div
            className="side-panel-group side-panel-riders"
            data-atlas-group="riders"
            id="command-atlas-riders"
            role="tabpanel"
            aria-labelledby="command-atlas-tab-riders"
            // The other cast columns are direct grid children in the DOM.
            aria-owns="command-atlas-rikuei command-atlas-related command-atlas-unmanaged"
          >
            <p>RIDERS</p>
            <div className="side-panel-links dg-focus-scope">
              {RIDER_NAV.map((r, i) =>
                r.href ? (
                  <GuardedLink
                    key={r.id}
                    to={r.href}
                    assets={r.assets}
                    beforeNavigate={close}
                    aria-current={pathname === r.href ? "page" : undefined}
                  >
                    {showPersonArt && <MenuPortrait src={launcherTile(r.href)} />}
                    <span>
                      <DisplayName value={r.name} />
                    </span>
                    <i>{String(i + 1).padStart(2, "0")}</i>
                  </GuardedLink>
                ) : null,
              )}
            </div>
          </div>
        </>
        <>
          <>
            <div
              className="side-panel-group side-panel-files side-panel-rikuei"
              data-atlas-group="rikuei"
              id="command-atlas-rikuei"
              role="group"
              aria-labelledby="command-atlas-rikuei-title"
            >
              <p id="command-atlas-rikuei-title">RIKUEI</p>
              <div className="side-panel-links dg-focus-scope">
                {RIKUEI_NAV.map((file) => (
                  <GuardedLink
                    key={file.href}
                    to={file.href!}
                    assets={file.assets}
                    beforeNavigate={close}
                    aria-current={pathname === file.href ? "page" : undefined}
                  >
                    {showPersonArt && <MenuPortrait src={launcherTile(file.href)} />}
                    <span>
                      <DisplayName value={file.name} />
                    </span>
                    <i>{file.id}</i>
                  </GuardedLink>
                ))}
              </div>
            </div>
            <div
              className="side-panel-group side-panel-files side-panel-related"
              data-atlas-group="related"
              id="command-atlas-related"
              role="group"
              aria-labelledby="command-atlas-related-title"
            >
              <p id="command-atlas-related-title">RELATED</p>
              <div className="side-panel-links dg-focus-scope">
                {[
                  ...RELATED_NAV,
                  YOAKE_MAMORI_LINK,
                ].map((file) => (
                  <GuardedLink
                    key={file.href}
                    to={file.href!}
                    assets={file.assets}
                    beforeNavigate={close}
                    aria-current={pathname === file.href ? "page" : undefined}
                  >
                    {showPersonArt && <MenuPortrait src={launcherTile(file.href)} />}
                    <span>
                      <DisplayName value={file.name} />
                    </span>
                  </GuardedLink>
                ))}
              </div>
            </div>
          </>
        </>
        <div
          className="side-panel-group"
          data-atlas-group="unmanaged"
          id="command-atlas-unmanaged"
          role="group"
          aria-labelledby="command-atlas-unmanaged-title"
        >
          <p id="command-atlas-unmanaged-title">UNMANAGED</p>
          <div className="side-panel-links dg-focus-scope">
            <GuardedLink
              to="/characters/dante"
              assets={["/character-dante.webp"]}
              beforeNavigate={close}
              aria-current={pathname === "/characters/dante" ? "page" : undefined}
            >
              {showPersonArt && <MenuPortrait src="/character-dante-thumb.webp" />}
              <span>
                <DisplayName value="ダンテ／ヴァルグ" />
              </span>
              <i>第二の犬</i>
            </GuardedLink>
          </div>
        </div>
        <div
          className="side-panel-group"
          data-atlas-group="information"
          id="command-atlas-information"
          role="tabpanel"
          aria-labelledby="command-atlas-tab-information"
        >
          <p>INFORMATION</p>
          <div className="side-panel-links dg-focus-scope">
            <GuardedLink
              to="/gallery"
              assets={GALLERY_CURTAIN_STICKERS}
              beforeNavigate={close}
              aria-current={pathname === "/gallery" ? "page" : undefined}
            >
              {painted && orbitRegion === "information" && (
                <img
                  className="menu-portrait"
                  src={COMMAND_ATLAS_SCENES.gallery.image}
                  srcSet="/gallery/g03-480.webp 480w, /gallery/g03-900.webp 900w, /gallery/g03-1536.webp 1536w"
                  sizes="auto, (max-width: 640px) calc(100vw - 32px), (max-width: 1019px) 640px, 540px"
                  alt=""
                  width={480}
                  height={320}
                  loading="lazy"
                  decoding="async"
                />
              )}
              <span>ギャラリー</span>
            </GuardedLink>
            <button
              ref={announcementTriggerRef}
              className="side-panel-link-button side-panel-announcement-trigger"
              type="button"
              aria-haspopup="dialog"
              aria-controls="site-announcement-dialog"
              onClick={openAnnouncements}
            >
              <svg className="atlas-notice-sign" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M5 10a7 7 0 0 1 14 0v3l2 4H3l2-4zM10 20q2 3 4 0M12 2v1" />
              </svg>
              <span>お知らせ</span>
            </button>
          </div>
        </div>
        <div
          className="side-panel-group"
          data-atlas-group="system"
          id="command-atlas-system"
          role="tabpanel"
          aria-labelledby="command-atlas-tab-system"
        >
          <p>SYSTEM</p>
          <div className="side-panel-links dg-focus-scope">
            <ZeusButtonToggle />
            <IpadMenuToggle />
            <RenderQualityControl />
            <ColourRangeToggle />
            <GuardedLink to="/" assets={[]} beforeNavigate={close} aria-current={topCurrent}>
              {painted && orbitRegion === "system" && (
                <img
                  className="atlas-route-art"
                  loading="lazy"
                  src="/work-posters/world-5-640.webp"
                  srcSet="/work-posters/world-5-640.webp 640w, /work-posters/world-5-960.webp 960w"
                  sizes="(max-width: 640px) calc(65vw - 20px), (max-width: 1019px) 416px, 351px"
                  alt=""
                  width={640}
                  height={320}
                  decoding="async"
                />
              )}
              <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
                <path d="M3 10 12 3l9 7v10h-6v-6H9v6H3Z" />
              </svg>
              <span>トップ</span>
            </GuardedLink>
            <Link
              to="/"
              search={{ opening: true }}
              onClick={(e) => {
                // The title skips an opening already seen this session (a
                // browser Back); asked for from here, it plays in full. A
                // modified click opens a new tab with its own session, so it
                // leaves this tab's Back alone.
                if (e.defaultPrevented) return;
                if (e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                  try {
                    window.sessionStorage.setItem("dw-opening-replay", "1");
                  } catch {
                    /* storage unavailable: the opening plays anyway */
                  }
                  if (controlled) close();
                }
              }}
            >
              {painted && orbitRegion === "system" && (
                <img
                  className="atlas-route-art atlas-opening-art"
                  loading="lazy"
                  {...OPENING_LOGO_FINAL}
                  sizes="208px"
                  alt=""
                  width={640}
                  height={427}
                  decoding="async"
                />
              )}
              <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
                <circle cx="12" cy="12" r="9.5" />
                <path d="m10 8 6 4-6 4Z" fill="currentColor" stroke="none" />
              </svg>
              <span>オープニング</span>
            </Link>
          </div>
        </div>
      </aside>
      <dialog
        ref={announcementRef}
        id="site-announcement-dialog"
        className="site-announcement-dialog"
        aria-labelledby="site-announcement-hub-title"
        tabIndex={-1}
        onKeyDownCapture={preventRepeatedMenuAction}
        onPointerDown={noteBackdropPress}
        onClick={onAnnouncementBackdrop}
        onCancel={(event) => {
          event.preventDefault();
          closeAnnouncement(true);
        }}
        onClose={(event) => {
          // A queued close from the previous opening can arrive after showModal().
          if (!event.currentTarget.open) setAnnouncementOpen(false);
        }}
      >
        <section
          className="site-announcement-hub"
          data-view={selectedAnnouncement ? "detail" : "index"}
        >
          <span className="site-announcement-aura" aria-hidden="true" />
          <header className="site-announcement-header">
            <div>
              <p>
                INFORMATION
                <span className="site-announcement-kicker-tail">{" / ARCHIVE"}</span>
              </p>
              <h2 id="site-announcement-hub-title">お知らせ</h2>
            </div>
            <span
              className="site-announcement-count"
              aria-label={`お知らせ${SITE_ANNOUNCEMENTS.length}件`}
            >
              {String(SITE_ANNOUNCEMENTS.length).padStart(2, "0")} ACTIVE
            </span>
            <button
              className="site-announcement-close dw-control-surface"
              type="button"
              aria-label="お知らせを閉じる"
              onClick={(event) => {
                event.stopPropagation();
                const restoreFocus = event.detail === 0;
                if (!restoreFocus) event.currentTarget.blur();
                closeAnnouncement(restoreFocus);
              }}
            >
              <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                <path
                  d="M6.2 6.2l11.6 11.6M17.8 6.2L6.2 17.8"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />
              </svg>
            </button>
          </header>
          <div ref={announcementStageRef} className="site-announcement-stage">
            {selectedAnnouncement ? (
              <article
                className={`site-announcement-detail${
                  selectedAnnouncement.metrics?.length ? " is-product-release" : ""
                }`}
              >
                <button
                  ref={announcementBackRef}
                  className="site-announcement-back"
                  type="button"
                  onClick={returnToAnnouncementIndex}
                >
                  <span aria-hidden="true">←</span>
                  一覧へ戻る
                </button>
                <figure className="site-announcement-visual">
                  {announcementOpen ? (
                    <img
                      src={selectedAnnouncement.image}
                      alt={selectedAnnouncement.imageAlt}
                      width={selectedAnnouncement.width}
                      height={selectedAnnouncement.height}
                      loading="eager"
                      decoding="async"
                      fetchPriority="high"
                    />
                  ) : null}
                </figure>
                <div className="site-announcement-copy">
                  <p className="site-announcement-meta">
                    NOTICE / {selectedAnnouncement.sequence}
                    <time dateTime={selectedAnnouncement.date.replaceAll(".", "-")}>
                      {selectedAnnouncement.date}
                    </time>
                  </p>
                  {selectedAnnouncement.eyebrow ? (
                    <span className="site-announcement-eyebrow">
                      {selectedAnnouncement.eyebrow}
                    </span>
                  ) : null}
                  <h3>
                    <PhrasedTitle text={selectedAnnouncement.title} />
                  </h3>
                  {selectedAnnouncement.lede ? (
                    <p className="site-announcement-lede">{selectedAnnouncement.lede}</p>
                  ) : null}
                  {selectedAnnouncement.metrics?.length ? (
                    <section
                      className="site-announcement-release"
                      aria-labelledby={`${selectedAnnouncement.id}-comparison-title`}
                    >
                      <p
                        className="site-announcement-release-title"
                        id={`${selectedAnnouncement.id}-comparison-title`}
                      >
                        {selectedAnnouncement.comparisonTitle}
                      </p>
                      <div className="site-announcement-metrics">
                        {selectedAnnouncement.metrics.map((metric) => (
                          <div className="site-announcement-metric" key={metric.label}>
                            <b>{metric.value}</b>
                            <span>{metric.label}</span>
                            <small>{metric.detail}</small>
                          </div>
                        ))}
                      </div>
                    </section>
                  ) : null}
                  {selectedAnnouncement.body ? (
                    <p className="site-announcement-body">{selectedAnnouncement.body}</p>
                  ) : null}
                  {selectedAnnouncement.note ? (
                    <small className="site-announcement-note">{selectedAnnouncement.note}</small>
                  ) : null}
                </div>
              </article>
            ) : (
              <div className="site-announcement-index">
                <div className="site-announcement-index-copy">
                  <p>新着情報と記録された通信を選択してください。</p>
                  <span>SELECT TRANSMISSION</span>
                </div>
                <ul className="site-announcement-list">
                  {SITE_ANNOUNCEMENTS.map((notice) => (
                    <li key={notice.id}>
                      <button
                        className="site-announcement-list-item"
                        type="button"
                        data-announcement-id={notice.id}
                        onClick={(event) => openAnnouncementDetail(event, notice.id)}
                        aria-label={`${notice.title}を開く`}
                      >
                        <span
                          className="site-announcement-list-visual"
                          aria-hidden="true"
                          style={announcementPosterStyle(notice)}
                        >
                          {announcementOpen ? (
                            <img
                              src={notice.image}
                              alt=""
                              width={notice.width}
                              height={notice.height}
                              loading="lazy"
                              decoding="async"
                              fetchPriority="low"
                            />
                          ) : null}
                        </span>
                        <span className="site-announcement-list-copy">
                          <span>
                            <small>{notice.sequence}</small>
                            <time dateTime={notice.date.replaceAll(".", "-")}>{notice.date}</time>
                          </span>
                          <b>
                            <PhrasedTitle text={notice.title} />
                          </b>
                          <i>OPEN RECORD</i>
                        </span>
                        <span className="site-announcement-list-arrow" aria-hidden="true">
                          ↗
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </section>
      </dialog>
    </>
  );
}
