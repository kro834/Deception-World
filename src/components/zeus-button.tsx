import {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ComponentType,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { useRouterState } from "@tanstack/react-router";
import { useLoadGate } from "@/components/load-gate";
import { ZEUS_SEARCH_RING_EVENT, ZEUS_SURFACE_EVENT } from "@/lib/zeus-surface";
import { guardTapThrough } from "@/lib/tap-through-guard";
import { createViewportResizeFilter } from "@/lib/viewport-resize";
import { isAndroidRenderer } from "@/lib/rendering-profile.js";
import {
  clampZeusCenter,
  getZeusDragPosition,
  type ZeusBounds,
  type ZeusDragGeometry,
} from "@/lib/zeus-drag";
const CIEL_BUTTON_SIZES = "(max-width: 560px) 48px, 80px";
const CIEL_BUTTON_SRCSET =
  "/ciel-button-20261018-144.webp 144w, /ciel-button-20261018-216.webp 216w, /ciel-button-20261018-360.webp 360w";
import { waitForFloatingButtonDelay, waitForFloatingButtonPaint } from "@/lib/floating-button-wait";
import { CIEL_INFERNO_GAP_MS, createCielInfernoTrigger } from "@/lib/ciel-inferno-trigger";
import { sharedZeusButtonContext } from "@/lib/zeus-button-context";

type ZeusButtonPosition = { x: number; y: number };
type InfernoView = ComponentType<{
  origin: ZeusButtonPosition;
  onCommit: () => void;
  artSrc?: string;
  artSrcSet?: string;
  routeKey?: string;
}>;
const INFERNO_ART_SRCSET = [216, 720, 1080]
  .map((width) => `/ciel-inferno-20261019/ciel-${width}.webp ${width}w`)
  .join(", ");

type ZeusButtonSettings = {
  enabled: boolean;
  setEnabled: (enabled: boolean) => void;
};

const ENABLED_KEY = "deception-world:zeus-button-enabled";
const POSITION_KEY = "deception-world:zeus-button-position";
const DEFAULT_POSITION: ZeusButtonPosition = { x: 0.95, y: 0.82 };
const LONG_PRESS_MS = 420;
// A press still down at this point shows the hold filling in, so it reads as
// a hold before the drag takes over at LONG_PRESS_MS.
const HOLD_CUE_MS = 160;
// A touch or pen release after this is an abandoned hold, not a tap: it
// stays put. Close to LONG_PRESS_MS, so a slow tap still counts. A mouse has
// no abandoned hold (it drags on the first move), so its click always counts.
const TAP_MAX_MS = 380;
const MOVE_TOLERANCE = 9;
const RETURN_IMAGE_MIN_MS = 360;
// A dock glides; the timer cleans up after the 220ms transition, or at once
// where reduced motion or economy leave no transition.
const GLIDE_MS = 260;
// 2026-10-21 sweep F32: a relocation the reader did not ask for (a settle, a
// disclosure) never glides across the page. The button fades out where it
// is, moves while hidden (so the move is never drawn, and never a layout
// shift), and fades back in at the new spot. Reduced motion and economy cut
// straight to the hidden move.
const FADE_OUT_MS = 120;
const SCROLL_REVEAL_MS = 180;
// Owner (2026-11-20): on phones the button no longer disappears while the
// page scrolls. It tucks toward the nearer side edge and slides back when
// the scrolling stops (styles-chrome-elevation.css moves it with transform
// alone; this file only says which way and how far). While it is tucked, or
// still sliding back, its drawn rectangle is off its resting spot, so every
// placement reads the rectangle through untuckedRect below.
const TUCK_SETTLE_MS = 340;
// Owner (2026-12-03: 「320幅の崩れを直して」): under 360px no spot on a page
// of prose is clear of its words, so a button that would rest over body text
// rests tucked at the nearer side edge instead (the scroll tuck's 34px stays
// on screen and keeps taking taps). A spot the reader dropped it on is theirs.
const ZEUS_NARROW_REST_QUERY = "(max-width: 359px)";
const ZEUS_DOSSIER_REST_QUERY = "(max-width: 760px), (max-height: 500px) and (pointer: coarse)";
const ZEUS_DOSSIER_READING = '.dossier-orbit[data-part="dossier-index"]';
type ZeusDrawnRect = Pick<DOMRect, "left" | "right" | "top" | "bottom" | "width" | "height">;

/* How far the tuck currently draws the button from its resting spot, read
   from the transform as it is drawn (mid-slide included). The button's own
   transform is translate(-50%, -50%) plus the tuck, so the rest is the tuck. */
function readTuckShift(button: HTMLElement) {
  try {
    const transform = window.getComputedStyle(button).transform;
    if (typeof transform !== "string") return 0;
    const matrix = /^matrix(3d)?\(([^)]+)\)$/.exec(transform);
    if (!matrix) return 0;
    const values = matrix[2].split(",").map(Number);
    const shift = (matrix[1] ? values[12] : values[4]) + button.offsetWidth / 2;
    return Number.isFinite(shift) && Math.abs(shift) >= 0.05 ? shift : 0;
  } catch {
    return 0;
  }
}
// A drop this close to a side edge docks on it; a brisk horizontal flick
// toward that rail widens the magnetic capture reach without touching slow drops.
const EDGE_SNAP_PX = 48;
const EDGE_SNAP_FLICK_PX = 76;
const EDGE_FLICK_PX_PER_MS = 0.22;
// 2026-11-28: removed selectors whose markup is gone
const ZEUS_AVOID_SELECTOR = [
  ".ios-slide-open",
  ".episode-pickup-plus",
  ".episode-controls button",
  ".ep-glimpse-strip > button",
  ".ep-glimpse-step",
  ".ep-step-link",
  ".side-panel-trigger",
  ".side-panel-close",
  ".world-column-dialog-close",
  ".form-pickup-close",
  ".episode-pickup-close",
  ".rider-nightmare-dialog-close",
  ".dream-hero-actions a",
  ".dream-dossier-close",
  ".rw-gate-button",
  '.manager-archive-tabs [role="tab"]',
  '.world-column-tabs [role="tab"]',
  ".finale-content .primary-action",
  "footer > a",
  ".manager-pagination > a > span:last-child",
  // PREV / NEXT kicker and name: a mirrored step must not land on the text.
  ".manager-pagination > a > :is(small, b)",
  ".dossier-index-return",
  ".dossier-read-link",
  ".rxs-footer > a",
  // 2026-10-02: Rexonance's P14 baseline pills and its live readout chip, which
  // the button covered at 844x390 (dreamx/rx-audit O3).
  ".rxs-p14-range-labels button",
  ".rxs-p14-comparator output",
  // Disclosure rows: the whole summary, so its drawn open cue counts too.
  ".wa-profile > summary",
  ".wa-doc > summary",
  // The episode rows span the page. Keep the cue and both index links
  // clear without treating the entire stack as one continuous obstacle.
  ".wa-episode-chevron",
  ".wr-record-index a",
  ".wa-episode-index-return",
  ".dream-story-case > summary",
  ".dream-section-fold > summary > i",
  ".dream-section-fold-return",
  // Dream's phone PROFILE switch on the cast tiles (a button, same role).
  ".dream-roster-switch",
  ".dream-roster-toolbar :is(button, select)",
  // 2026-10-02 Track D: the Dream archive's fold rows (CASE, CIRCLE, group, speaker and
  // leaf summaries), only once their list has been revealed: an unrevealed fold is off
  // screen anyway, and matching it would force the layout of its skipped annex on every
  // placement pass (55ms at 4x CPU on a Pixel at the page top).
  '[data-dream-visible="true"] .dream-archive-fold > summary',
  ".wa-open",
  ".wa-contents a",
  ".dream-contents a",
  ".dream-stage-lantern",
  ".dream-reading-doors :is(a, button)",
  ".dream-reading-entry :is(a, button)",
  // Full-width, but a sideways swipe that starts on the button cannot move it.
  ".wa-quote-rail",
  ".wa-quote-controls",
  '.rider-tabs [role="tab"]',
  '.rxs-stage-tabs [role="tab"]',
  '.fst-cast-tabs [role="tab"]',
  ".exs-chapter-index > a",
  ".dream-poster-thumbnails button",
  ".dream-poster-controls button",
  ".dream-chapter-stage-chapters button",
  // 2026-10-31 QA: /gallery's preview filmstrip and its トップに飾る plate.
  // On phones the button rested on the strip's last thumbnail (005).
  ".gallery-stage-candidates > button",
  ".gallery-stage-controls > button",
  ".gallery-print-arrows > button",
  ".gallery-feature-settings > a",
  ".gallery-order select",
  ".gallery-favorites-filter",
  ".gallery-filters > button",
  ".world-story-paths > a",
  ".world-print-reel",
  ".world-stage-control-cluster",
  ".world-rider-browse button",
  ".gallery-feature-save",
  // Same QA: /saga-cinema's chapter reel (the button sat on 終末 on an iPad
  // Pro) and its 自動切替 switch (iPad mini).
  ".chapter-reel > button",
  ".saga-cinema .auto-play",
  // The open poster viewer has its own controls, not the chapter reel.
  '.saga-cinema .gallery-dialog[open] .gallery-dots > button',
  '.saga-cinema .gallery-dialog[open] .gallery-arrow',
  '.saga-cinema .gallery-dialog[open] .gallery-bottom > a',
  // Keep both the single diagram and its comparison readable on phones.
  ".exd-stage .exd-canvas-16x9",
  ".exd-mini-pill",
  ".exd-effort-pill",
  ".exd-row-link",
  ".exd-range-bar input",
  // 2026-12-24: the rebuilt driver page's two rows of controls.
  ".exd-hero-actions",
  ".exd-stage-toolbar",
  ".rxs-comparison-selector select",
  ".rxs-p14-range-labels button",
  "#rxs-p14-baseline",
  // 2026-10-23: Far From #p16's base pills (the rightmost sat under the
  // button at 360px) and the console's view pills.
  ".ffs-p16-switch label",
  ".ffs-console .ffs-views label",
  ".rider-special-site-link",
  ".dream-agent-open",
  ".dream-chapter-nav a",
  ".dossier-reader-links a",
  ".hero-actions .primary-action",
  // rx10 STAGE: the library's rider files and card bookmarks, the record
  // index's field, and the /download and 404 cards' ways back, which the
  // button covered on phones.
  // 2026-11-23 ring redesign: the rider files, kinds, search categories,
  // tour courses, lab stages and dogs became ring nodes the button must not
  // settle on either.
  ".ring-cast-node",
  ".ring-kind",
  // 2026-11-26 (owner's iPhone): /world's 目次 lenses; at rest MOVE sat on
  // 03 at 375px, over the chapter's picture.
  ".ws-map > li > a",
  ".search-ring button",
  ".search-active-filter button",
  ".gallery-tour-ring-node",
  ".lab-ring button",
  ".library-card-actions button",
  ".search-input-row",
  ".dream-record-search-field",
  ".export-page :is(.export-page-alt, .export-page-back)",
  ".app-not-found > a",
  // rx10 review: the ZIP plate, which the button settled on at 390x844 once
  // the card's foot became a way back, and the field's suggestion row.
  ".export-page-btn",
  ".search-suggestions button",
  // rx10 review 2: the library's own search field (the button settled on its
  // right end at 390 and 1024, over the placeholder and the help line).
  ".library-search",
  ".library-browse-submit",
  ".library-scope-row button",
  ".library-filter-row button",
  ".library-archive-links a",
  // 2026-10-22: the quick search's field and close plate (with every row of
  // results under words, a phone's far row put the button on the field), and
  // the 404's recovery tiles (it rested on SEARCH's edge on a sideways phone).
  ".quick-search-field",
  ".quick-search-close",
  ".recovery-tiles > a",
  // 2026-12-24: the one link of a still page's bar (it rested on the ring there).
  ".still-bar > a",
  // A people file's ring: the button rested against the circle beside it.
  ".dossier-orbit-ring > button",
  // The room kept on /login for the choices that come once the session is known:
  // a slow answer put the first of them under the button.
  ".dw-account-checking",
  // The load-error page's ways out (reload, home): on short phones the
  // panel fills the screen and its words left no clear spot but the buttons.
  ".app-load-error-actions :is(button, a)",
  ".wm-detail",
  // Keep shelf controls clear even where native field values have no measurable glyphs.
  ".exhibition-shelf-filters :is(input, select, button)",
  // 2026-12-24: the room's own choice of a work (it rested on the select's arrow).
  ".exhibition-room-choose :is(select, a)",
  // And the work's number in its circle.
  ".exhibition-room-work-number",
  ".exhibition-shelf-work",
  ".search-results-heading p",
  // This scrollable row includes partially visible links at its trailing
  // edge. Keep the whole tap and swipe area free, including between glyphs.
  ".search-section-nav",
  ".search-map-link",
  ".rxs-assembly-controls a",
  // 2026-12-17: a card's rail. The whole print (.gallery-work-open) left no
  // spot free on a phone, so the button stayed where it was, on the hearts.
  ".gallery-favorite-toggle",
  ".gallery-feature-open",
  ".gallery-tour-course-preview",
  /* 2026-11-23 overlap audit. The saga pages' accordion rows (the drawn "+"
     is a pseudo-element of the summary, so the glyph pass cannot see it) and
     their sideways-scrolling spec tables, the lab's transport chips, copy
     button and seek bar, the world map's node plates, view controls and detail links. */
  ".rxs-page summary",
  ".ics-table-scroll",
  ".mus-table-wrap",
  ".lab-transport button",
  // In the still view the notice and disabled Play key sit just below
  // the full figure. Protect the two rows even when Play is unavailable.
  ".lab-stages .lab-stage[data-fallback]:has(.rx-prism-finish) > .lab-stage-status",
  ".lab-workbench .lab-stages:has(.lab-stage[data-fallback] .rx-prism-finish) + .lab-controls > .lab-transport:first-child",
  ".lab-setup summary",
  ".lab-field button",
  ".lab-zoom button",
  ".lab-mobile-switch button",
  ".lab-seek",
  ".fst-page .rxs-local-nav nav a",
  ".wm-index-heading a",
  ".wm-detail :is(a, button)",
  ".wm-view-controls button",
  ".wm-display-mode > button",
  ".wm-search-shell",
  ".wm-filters > button",
  ".wm-chrono-presets > button",
  ".wm-neighbor-pages > button",
  ".wm-timeline-nav > a",
  ".wm-timeline-up",
  ".wm-detail-jump",
  ".wm-node",
  /* 2026-12-06 live QA & static audit: floating comment marks, account CTAs,
     exhibition studio camera buttons, bottom picture-comment summary rows,
     fixed transformation movie controls, and Dream reading-room foot controls. */
  ".discussion-floating-mark",
  ".discussion-trigger",
  ".discussion-picture-trigger",
  ".discussion-picture-index > summary",
  ".discussion-history > summary",
  ".dw-account-action-link",
  // The fields too: their right end was the button's place on every phone.
  ".dw-account-card :is(button, a, input)",
  ".account-login-card :is(button, a)",
  ".exhibition-studio-tools button",
  ".rzn-movie",
  ".rzn-movie-pill",
  ".rzn-movie-sheet",
  ".rzn-movie-row > button",
  ".rzn-movie-seek",
  ".tb-assembly__actions button",
  ".tb-assembly__seek",
  ".dream-reading-bottom :is(button, select)",
].join(",");
// A control taller than this share of the screen would block every spot and
// pin the button home over it; its words still count through the glyphs.
const ZEUS_AVOID_MAX_HEIGHT = 0.45;
// How long after the button mounts a change in the page's height (content
// still arriving) makes it look again.
const ZEUS_ARRIVAL_MS = 8000;
// Candidates past this index (the far corner rows) are taken only when clear.
const ZEUS_NEAR_CANDIDATES = 10;
// The fallback weighs covered words (px²) against distance from home (px).
const ZEUS_FALLBACK_DISTANCE_WEIGHT = 12;
// A flip wider than this (a tablet or desktop, a landscape phone) crosses the
// whole page: the third step up on its own side is tried before it.
const ZEUS_FLIP_MAX_PX = 480;
/* Words the button never rests on: titles and the labels of controls. They are
   measured by their glyph boxes, not their element boxes, so a wide heading or
   a whole-card link moves the button only when it would cover the words
   themselves (レクソナンスサー|ガ). Display figures count as titles. */
const ZEUS_AVOID_TEXT_SELECTOR = [
  "h1",
  "h2",
  "h3",
  "h4",
  '[role="heading"]',
  "a[href]",
  "button",
  '[role="tab"]',
  "summary",
  "label",
  // 2026-10-17 round 4: Rexonance's P14 read-outs (「96%」, the 100% base).
  // Their forged figures fall to 21px below 390px, under the display-figure
  // floor, so the button could rest on a read-out mid-scroll at 320-375.
  ".rxs-p14-values strong",
  ".rxs-p14-values b",
].join(",");
/* 2026-10-21 sweep F05: the Rexonance page's other read-outs and labels,
   which the button rested on at every width (p, span, small and dd, under
   the display-figure floor or outside the list above): the P14 overview
   figures (the 96 percent) and their labels, the metric rows' titles and
   deltas, the comparison's formula, legend and footnote, the headline
   metrics' labels, the stage slates, the chapter kickers, the CONTENTS
   counter, and the suit-up's call chips and HUD (parts, readout, nanite
   count). Page words only: the archive bridge mirrors the list above, and
   its frame never shows these. */
// 2026-11-28: removed selectors whose markup is gone
const ZEUS_AVOID_PAGE_TEXT_SELECTOR = [
  // The synopsis and rider introduction sit between (not inside) headings.
  // Protect their individual lines while keeping whitespace available.
  ".story-copy > p",
  ".rider-copy-block .rider-description",
  // Keep the dossier's introductory lines and fact values legible at rest.
  "#dossier-profile .manager-quotes q",
  ".manager-facts dd",
  "#dossier-index .manager-copy-body > p",
  "#dossier-index .manager-copy-heading > :is(p, span)",
  ".rxs-p14-overview :is(dt, dd)",
  ".rxs-p14-metrics article > :not(.rxs-p14-values)",
  ".rxs-comparison-formula",
  ".rxs-comparison-key",
  ".rxs-comparison-note",
  ".rxs-headline-metrics :is(small, p)",
  ".rxs-section-heading > p",
  ".rxs-rexonance-page .rxs-section-heading > span",
  ".rxs-rexonance-page :is(.rxs-hero-lede, .rxs-stage-panel > div > p, .rxs-system-grid p, .rxs-p14-copy p)",
  ".rzn-call .rzn-chip",
  ".rzn-parts .rzn-part",
  ".rzn-readout",
  ".rzn-nanites",
  // The read-outs' column labels (P1 / P14), the comparator's help line and
  // method note, the form sequence's count and the form's huge outlined code
  // on the stage panel.
  ".rxs-p14-values i",
  "#rxs-p14-baseline-help",
  ".rxs-p14-method-note",
  // The P14 overview's kicker and the suit-up's live status line.
  ".rxs-p14-copy > small",
  ".rxs-assembly-status",
  ".rzn-form-code",
  // 2026-10-23: the Extreme form panel's ability chips (DARK MATTER CHARGING),
  // which the button settled on mid-scroll at 390.
  ".rxs-stage-panel ul > li",
  // Extreme's architecture cards' codes (the same chip words, iPad portrait).
  ".rxs-system-grid article > header > small",
  // 2026-10-25 iPad sweep: the library hero's eyebrow and lead line, which the button
  // settled on at 1024x768 (the rider tiles fill the right-hand spots).
  ".library-intro-copy > p",
  ".library-archive-intro > .library-hero-lede",
  ".library-search-note",
  // Illusionculum's hero call chips (04 ILLUSIONCULUM! at 1024x768).
  ".ics-calls > li",
  // 2026-10-25 polish: its spec values and evaluation lines (390, mid-scroll).
  ".ics-specs dd",
  ".tb-page .teloboros-specs :is(th, td)",
  ".ics-evaluation p",
  // 2026-11-16 polish: search intro, library stats, MUS saga hero, FFS copy
  ".search-intro p",
  // 2026-11-28: each result section's count pill (「46」 at the head's right
  // end). It is a b under the display floor, so the button rested on it at 402.
  ".search-group-head :is(span, b)",
  ".mus-hero-ultra",
  ".mus-calls li",
  ".mus-overview-copy",
  ".ffs-copy p",
  ".ffs-stage-copy p",
  ".ffs-articles p",
  // The comparison runs from the per-metric figures through the table
  // note to its source. Keep a move off one line from hiding the next.
  ".ffs-p16-metric > :is(.ffs-p16-values, p)",
  ".ffs-p16-table > p",
  ".ffs-p16-source > p",
  // 2026-11-23 iOS sweep: Dream's hero headline (a p, under the display
  // floor), whose last words the button covered on an iPhone 18 Pro.
  ".dream-hero-catch > span",
  ".dream-roster :is(.dream-roster-affiliation, .dream-roster-profile, .dream-roster-death, blockquote)",
  // Same sweep: the tours entrance's artwork caption (iPad Air landscape).
  ".gallery-tour-opening-artwork figcaption",
  ".ep-glimpse-caption",
  ".ep-stage",
  ".ep-hero-specs :is(dt, dd)",
  // At larger reading sizes the next scene can occupy this spot too.
  ".ep-prose > p",
  /* 2026-11-23 overlap audit: the saga pages' spec sheets and cards (the
     9000TOPS cells, the metric figures and their notes, the lead and note
     lines of the Illusionculum and Meta Unitas copy blocks), and the lab's
     reduced-motion caption and part record. */
  ".rxs-page :is(td, th, dt, dd, small, figcaption, li)",
  ".rxs-page :is(.ffs-metric, .ffs-text-rows) :is(header, p, strong)",
  ".rxs-page :is(.ics-note, .ffs-note, .ics-lead-line, .mus-lead)",
  ".lab-stage-status",
  ".tl-part-record p",
  ".tl-part-record-heading",
  ".lab-field-label",
  ".exhibition-shelf-count",
  // The world map's index rows span the screen but their words sit at the
  // left: counted as words, not as whole boxes, so a spot beside a label
  // stays open (as whole boxes the 111 rows left none and hid the button).
  ".wm-index-grid > button",
  // 2026-11-28: the map's node labels. A node's own box is its glyph (about
  // 30x19px); its label is an SVG text beside it that the box does not
  // include in WebKit, so the button could rest on the words.
  ".wm-node text",
  // 2026-12-24: the map's open words (its key now stands among the filters), the
  // library's names and links, and the gallery's title, introduction and foot.
  ".wm-page :is(.wm-lead, .wm-footer > p, .wm-event-excerpt, .wm-timeline-summary, .wm-links-relation, .wm-link-group > h5, .wm-index-work-head)",
  ".library-result-links a",
  ".library-card h3",
  ".library-card-description",
  ".gallery-horizon-title",
  ".gallery-intro-description",
  ".gallery-footer > p",
  // 2026-12-24: the rebuilt driver page's lead, prose and ledgers, line by line.
  ".exd-hero-lede",
  ".exd-prose",
  ".exd-meta-ledger",
  ".exd-prose-note",
  ".exd-section-lead",
  ".exd-core-desc",
  ".exd-pullquote-text",
  ".exd-update-text",
  ".exd-ledger-item",
  ".exd-plate-call",
  ".exd-eval-suite",
  ".exd-table-meta",
  ".exd-page :is(th, td, dd)",
  // Its chart's large figures with their names, and the wordmark.
  ".exd-chart-val",
  ".exd-chart-label",
  ".exd-lockup-word",
  // /download's note, whose line ends the button rested on at 390.
  ".export-page > small",
  ".wa-profile[open] .wa-profile-body p",
  ".rider-partner-copy > p",
  ".rider-nightmare-card-copy > p",
  ".dream-dolminence-intro",
  ".dream-agent-copy p",
].join(",");

// Both long selector lists run on every settled placement. Keep the original
// order and let the browser do the matching. Skip a branch only if its first
// required class is absent from this document, including hidden elements.
function avoidanceIndex(selector: string) {
  // Keep commas inside :is(...) and attribute tests with their own branch.
  // For syntax outside these flat lists fall back to the unabridged query.
  const parts = selector.match(/(?:\([^()\\]*\)|\[[^\]\\]*\]|[^,()[\]'"\\])+/g);
  const rules = parts?.join(",") === selector
    ? parts.map((rule) => ({ rule, required: /^\.([\w-]+)(?=\s|$)/.exec(rule)?.[1] }))
    : null;
  return { selector, rules };
}

const controlsForPage = avoidanceIndex(ZEUS_AVOID_SELECTOR);
const textForPage = avoidanceIndex(ZEUS_AVOID_PAGE_TEXT_SELECTOR);

function pageAvoidanceClasses(root: ParentNode) {
  // A dialog's matching ancestor can be outside that dialog. Leave those
  // short subtrees and case-insensitive quirks mode to the original queries.
  if (root !== document || document.compatMode !== "CSS1Compat") return null;
  const classes = new Set<string>();
  // The queries leave the far records out, so their classes are not needed.
  for (const element of queryNear(root, "[class]")) {
    const value = element.getAttribute("class");
    if (!value) continue;
    // Class delimiters use HTML whitespace; SVG className is not a string.
    for (const name of value.split(/[\t\n\f\r ]+/)) classes.add(name);
  }
  return classes;
}

function narrowAvoidance(index: ReturnType<typeof avoidanceIndex>, classes: Set<string> | null) {
  if (!classes || !index.rules) return index.selector;
  return index.rules
    .filter(({ required }) => !required || classes.has(required))
    .map(({ rule }) => rule)
    .join(",");
}

/* Where no spot is clear of words on a saga page (the .rxs-page family: Rexonance,
   Extreme, Illusionculum, Meta Unitas, Far From), the Form Archive, the world map,
   the 404, the account pages or an episode (2026-12-24)
   (a full-width instrument table or accordion, the chapter map's rows, the index's
   rows, hero lead on 375, one picture beside a page's controls on a sideways
   phone; 2026-11-23 audit extended it from Rexonance alone),
   the button steps aside in place (fades out) instead of resting on them, and
   comes back at the next settle that finds a clear spot (2026-10-21 sweep F05).
   Elsewhere it keeps the least-covering spot, as before. */
const ZEUS_PARK_PAGE_SELECTOR = ".rxs-page, .tb-page, .form-archive-page, .wm-page, .app-not-found, .dw-account, .episode-page";
/* Art the button keeps off as it keeps off words (2026-10-21 sweep F05): the
   key visual pinned beside Rexonance's chapters. Its drawn box, cut to the
   screen, counts as covered words, so a step (the far side's above all) does
   not land on the figure while a clear spot remains, and a fallback weighs
   the figure like the words it would hide. */
const ZEUS_AVOID_ART_SELECTOR = ".rxs-hero-visual img";
/* 2026-10-23: a dossier's roster tiles (portrait, numeral and name; the
   current file too), which the button settled on mid-scroll at 390 on the
   rider files. Weighed as art, not stepped off as controls: on a phone the
   grid fills the screen's foot, and as controls they would block every spot
   and pin the button home on a tile; as art the least-covering spot wins. */
// Include the form portrait itself, including while its fire layer is visible.
// 2026-12-24: and the driver that opens its own page (taller than a control may
// be), the one picture of a still page (404, login, staff, download), and the
// faces in the world map's index. And the large pictures of the same day: an
// episode's pictures, a record's cover on /library and /search, Meta Unitas.
const ZEUS_AVOID_TILE_SELECTOR =
  ".dossier-roster > li, #manager-archive .manager-slot-grid > .signal, .rxs-rexonance-page .rxs-stage-panel > figure, .exs-page #exs-stage-panel > figure, .lab-engine, .exd-hero-plate, .app-not-found-plate, .dw-account-plate, .export-page-plate, .wm-index-work[data-run=faces] .wm-index-sigil, .ep-hero-art, .ep-beside, .ep-glimpse-stage, .library-card-picture, .search-result-card .dxl-art, .mus-hero-visual img, .other-archive-card img, #manager-archive .is-dogs img, .dream-character-grid button > img, .dream-dolminence-grid button > img";
const ZEUS_DISPLAY_TEXT_SELECTOR = "strong, b";
const ZEUS_DISPLAY_TEXT_MIN_PX = 24;
// At the end of the page nothing more scrolls out from under the button, so
// any text there counts.
const ZEUS_END_TEXT_SELECTOR = "p, li, dt, dd, small, span, em, q, blockquote, figcaption, time";
const ZEUS_TEXT_GAP = 6;
const ZEUS_CONTROL_GAP = 10;
/* A sheet's own band for the button (2026-10-22): on a phone the quick search
   spans the screen and its results scroll under every other spot, so the
   button rests at the far end of the sheet's foot, which the sheet keeps free
   for it (styles-quick-search.css). Only while the reader has not moved it
   since it arrived in the sheet, and only where the band is on screen (an
   open keyboard covers it); elsewhere the steps below apply as before. */
const ZEUS_DOCK_SELECTOR = "dialog.quick-search .quick-search-foot";
// The band spans the screen (a phone), not a floating sheet's width.
const ZEUS_DOCK_MIN_SHARE = 0.85;
// From the band's far end: the button's ring (7px) and its air.
const ZEUS_DOCK_INSET = 16;
const ZeusButtonContext =
  (typeof sharedZeusButtonContext !== "undefined" ? sharedZeusButtonContext : null) ??
  createContext<ZeusButtonSettings | null>(null);

type ZeusRect = { left: number; right: number; top: number; bottom: number };

const meetsAny = (rect: ZeusRect, zones: ZeusRect[]) =>
  zones.some(
    (zone) =>
      rect.left < zone.right &&
      rect.right > zone.left &&
      rect.top < zone.bottom &&
      rect.bottom > zone.top,
  );

/* A sandboxed frame (the form archive) cannot be read from here, so it
   reports its own words and fixed controls (public/archive-zeus-bridge.js)
   as boxes in its viewport. They are kept per frame and placed on screen
   through the frame's box when a spot is chosen. */
const FRAME_AVOID_MESSAGE = "deception-world:frame-avoid";
const FRAME_AVOID_MAX = 480;
type FrameAvoid = { words: ZeusRect[]; controls: ZeusRect[] };
const frameAvoid = new Map<MessageEventSource, FrameAvoid>();

const readFrameBoxes = (value: unknown): ZeusRect[] => {
  if (!Array.isArray(value)) return [];
  const boxes: ZeusRect[] = [];
  for (const item of value.slice(0, FRAME_AVOID_MAX)) {
    if (!Array.isArray(item) || item.length !== 4) continue;
    const [left, top, right, bottom] = item as unknown[];
    if (![left, top, right, bottom].every((n) => typeof n === "number" && Number.isFinite(n)))
      continue;
    boxes.push({
      left: left as number,
      top: top as number,
      right: right as number,
      bottom: bottom as number,
    });
  }
  return boxes;
};

/* Each reporting frame's boxes moved onto the page, cut to the frame's own
   box. A frame that has left the page (the archive switched) is forgotten. */
function readFrameAvoid(pick: (entry: FrameAvoid) => ZeusRect[]) {
  const placed: ZeusRect[] = [];
  if (frameAvoid.size === 0) return placed;
  const frames = Array.from(document.querySelectorAll("iframe"));
  for (const [source, entry] of frameAvoid) {
    const frame = frames.find((candidate) => candidate.contentWindow === source);
    if (!frame) {
      frameAvoid.delete(source);
      continue;
    }
    const rect = frame.getBoundingClientRect();
    const left = rect.left + frame.clientLeft;
    const top = rect.top + frame.clientTop;
    const clip = {
      left,
      top,
      right: left + frame.clientWidth,
      bottom: top + frame.clientHeight,
    };
    for (const box of pick(entry)) {
      const onPage = {
        left: Math.max(clip.left, box.left + left),
        top: Math.max(clip.top, box.top + top),
        right: Math.min(clip.right, box.right + left),
        bottom: Math.min(clip.bottom, box.bottom + top),
      };
      if (onPage.right > onPage.left && onPage.bottom > onPage.top) placed.push(onPage);
    }
  }
  return placed;
}

/* World's and Dream's records, one long section after another, hold most of
   their page's elements and no fixed control: one well off the screen has
   nothing under a spot. A settle therefore asks only the rest of the page.
   Asking all of it was the longest task of a pause in scrolling: four selector
   queries over 11 600 elements in Blink, and in WebKit a walk for entrances
   that also laid out every act the browser had skipped. */
const ZEUS_RECORD_SECTION = ".world-annex, .dream-section, .dream-annex";
const ZEUS_RECORD_REACH_PX = 240;
function queryNear(root: ParentNode, selector: string): HTMLElement[] {
  const main = root === document ? document.querySelector?.("body > main") : null;
  const far = new Set(
    Array.from(main?.children ?? []).filter((section) => {
      if (!section.matches(ZEUS_RECORD_SECTION)) return false;
      const { top, bottom } = section.getBoundingClientRect();
      return bottom < -ZEUS_RECORD_REACH_PX || top > window.innerHeight + ZEUS_RECORD_REACH_PX;
    }),
  );
  if (!main || far.size === 0) return Array.from(root.querySelectorAll<HTMLElement>(selector));
  const found: HTMLElement[] = [];
  const add = (part: Element, inside = true) => {
    if (part.matches(selector)) found.push(part as HTMLElement);
    if (inside) for (const element of part.querySelectorAll<HTMLElement>(selector)) found.push(element);
  };
  add(document.documentElement, false);
  add(document.body, false);
  for (const part of document.body.children) {
    if (part !== main) {
      add(part);
      continue;
    }
    add(main, false);
    for (const section of main.children) if (!far.has(section)) add(section);
  }
  return found;
}

/* Words that are not drawn (a closed disclosure's contents) are passed over
   before they are measured. Reading their box lays them out: at the end of
   /world that laid out every closed PROFILE, fetched the Japanese font slices
   for their rarer kanji, and each slice's arrival relaid the whole page
   mid-scroll. Engines without checkVisibility measure everything, as before. */
const drawn = (element: Element) =>
  typeof element.checkVisibility !== "function" || element.checkVisibility();

/* A timed entrance still running under a spot (a chapter's title sliding out
   of its mask, rows cascading in): its words are not yet where they will
   rest, or not yet drawn, when scrolling settles. Returns how long until the
   last one ends, so the spot is looked at again then (2026-10-21 sweep F05).
   Scroll-driven and endless animations are left out: they rest when the
   page does, or never end. */
// 2000: Illusionculum's hero call cascade ends at 1610ms, just past 1600, so
// a placement at first paint never looked again (iPad 1024x768, 2026-10-25).
const ZEUS_ENTRANCE_MAX_MS = 2000;
// Only what moves, reveals or resizes words; a colour change leaves them be.
const ZEUS_ENTRANCE_PROPERTY =
  /^(?:transform|translate|scale|rotate|opacity|clip|visibility|inset|left|top|right|bottom|width|height|margin)/i;
const movesWords = (animation: Animation, effect: KeyframeEffect) => {
  if (typeof CSSTransition !== "undefined" && animation instanceof CSSTransition) {
    return ZEUS_ENTRANCE_PROPERTY.test(animation.transitionProperty);
  }
  return effect
    .getKeyframes()
    .some((frame) => Object.keys(frame).some((key) => ZEUS_ENTRANCE_PROPERTY.test(key)));
};
const blinkAnimationList = () =>
  typeof document.getAnimations === "function" &&
  /\bChrome\/\d+/.test(navigator.userAgent) &&
  !/\b(?:CriOS|FxiOS|EdgiOS|OPiOS)\b/.test(navigator.userAgent);
/* The animations of the elements under the spots, each element's own list.
   Not document.getAnimations(): WebKit crashed the page ("Page crashed")
   sorting the document's whole list, which can hold stale animations of
   pseudo-elements (a record dialog's ::after) after a record has been opened
   and closed (2026-10-23). An element's own list leaves its pseudo-elements
   out, and only the elements whose box meets a spot are asked. */
function spotAnimations(button: HTMLElement, zones: ZeusRect[]): Animation[] {
  const body = document.body;
  if (!body || typeof body.querySelectorAll !== "function") {
    return typeof document.getAnimations === "function" ? document.getAnimations() : [];
  }
  const found: Animation[] = [];
  // Blink (Chrome, Edge, Samsung Internet) lists the document's animations
  // without WebKit's crashing sort, so it is asked for them directly and only
  // their targets are measured. Walking every element of the page and reading
  // its box was the largest script cost of a long page (Dream: about a fifth
  // of the main thread while scrolling, 2026-11-29). Pseudo-element animations
  // are left out, as an element's own list leaves them out.
  // Only a running, clock-timed animation can be an entrance (readEntrance):
  // the boxes of World's 430 scroll-driven ones, many of them inside closed
  // disclosures, are not read (2026-12-17).
  if (blinkAnimationList()) {
    for (const animation of document.getAnimations()) {
      if (animation.timeline !== document.timeline || animation.playState !== "running") continue;
      const effect = animation.effect as KeyframeEffect | null;
      const target = effect?.target;
      if (!effect || !(target instanceof Element) || effect.pseudoElement) continue;
      if (target === button || button.contains(target) || !body.contains(target)) continue;
      if (!meetsAny(target.getBoundingClientRect(), zones)) continue;
      found.push(animation);
    }
    return found;
  }
  for (const element of queryNear(document, "*")) {
    if (element === button || button.contains(element)) continue;
    if (typeof element.getAnimations !== "function") continue;
    if (!meetsAny(element.getBoundingClientRect(), zones)) continue;
    found.push(...element.getAnimations());
  }
  return found;
}
function readEntrance(button: HTMLElement, zones: ZeusRect[]) {
  let remaining = 0;
  for (const animation of spotAnimations(button, zones)) {
    if (animation.playState !== "running" || animation.timeline !== document.timeline) continue;
    const effect = animation.effect as KeyframeEffect | null;
    const target = effect?.target;
    if (!effect || !(target instanceof Element)) continue;
    if (target === button || button.contains(target)) continue;
    const { endTime } = effect.getComputedTiming();
    const now = Number(animation.currentTime ?? 0);
    const rate = Math.abs(animation.playbackRate) || 1;
    if (typeof endTime !== "number" || !Number.isFinite(endTime) || !Number.isFinite(now)) continue;
    const left = (endTime - now) / rate;
    if (left <= remaining || left > ZEUS_ENTRANCE_MAX_MS) continue;
    if (!movesWords(animation, effect)) continue;
    if (!meetsAny(target.getBoundingClientRect(), zones)) continue;
    remaining = left;
  }
  return remaining;
}

/* The glyph boxes of the words inside the candidate spots. Only elements whose
   box meets a spot are walked, so this is a handful of ranges, read once when
   scrolling settles. Inside a dialog only its own words count: the page
   behind it is covered anyway. */
function readAvoidText(
  button: HTMLElement,
  zones: ZeusRect[],
  pageEnd: boolean,
  classes: Set<string> | null = null,
) {
  const root: ParentNode = button.closest("dialog") ?? document;
  const glyphs: ZeusRect[] = [];
  const walked = new Set<Element>();
  const range = document.createRange();
  const collect = (query: string, accept?: (element: HTMLElement) => boolean) => {
    const selector = query === ZEUS_AVOID_PAGE_TEXT_SELECTOR ? narrowAvoidance(textForPage, classes) : query;
    if (!selector) return;
    for (const element of queryNear(root, selector)) {
      if (element === button || button.contains(element)) continue;
      if (!drawn(element)) continue;
      // A title inside a card link is walked once, with the link.
      // Reject that duplicate before reading its box: the parent test is
      // independent of the candidate zones and does not need layout.
      if (walked.has(element) || element.parentElement?.closest(selector)) continue;
      if (!meetsAny(element.getBoundingClientRect(), zones)) continue;
      const style = window.getComputedStyle(element);
      if (style.visibility === "hidden" || style.opacity === "0") continue;
      if (accept && !accept(element)) continue;
      walked.add(element);
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!node.nodeValue?.trim()) continue;
        // A walked card's own closed disclosure is not drawn either.
        if (node.parentElement && !drawn(node.parentElement)) continue;
        // Words kept for screen readers only overflow a clipped 1px box.
        const holder = node.parentElement?.getBoundingClientRect();
        if (holder && (holder.width < 2 || holder.height < 2)) continue;
        range.selectNodeContents(node);
        for (const rect of Array.from(range.getClientRects())) {
          if (rect.width > 0 && rect.height > 0 && meetsAny(rect, zones)) glyphs.push(rect);
        }
      }
    }
  };
  collect(ZEUS_AVOID_TEXT_SELECTOR);
  collect(ZEUS_AVOID_PAGE_TEXT_SELECTOR);
  collect(
    ZEUS_DISPLAY_TEXT_SELECTOR,
    (element) =>
      Number.parseFloat(window.getComputedStyle(element).fontSize) >= ZEUS_DISPLAY_TEXT_MIN_PX,
  );
  // A dossier sheet scrolls independently. Its small body copy must count
  // before the document's end too; otherwise the button can settle on a
  // paragraph after an inner scroll. Keep this broader pass inside the
  // active dialog so covered page text never displaces its controls.
  if (root !== document || pageEnd) collect(ZEUS_END_TEXT_SELECTOR);
  // A framed archive's words, as it last reported them.
  if (root === document) {
    for (const word of readFrameAvoid((entry) => entry.words)) {
      if (meetsAny(word, zones)) glyphs.push(word);
    }
    for (const art of queryNear(root, `${ZEUS_AVOID_ART_SELECTOR},${ZEUS_AVOID_TILE_SELECTOR}`)) {
      if (!drawn(art)) continue;
      const box = art.getBoundingClientRect();
      const shown = {
        left: Math.max(0, box.left),
        top: Math.max(0, box.top),
        right: Math.min(window.innerWidth, box.right),
        bottom: Math.min(window.innerHeight, box.bottom),
      };
      if (shown.right <= shown.left || shown.bottom <= shown.top) continue;
      if (!meetsAny(shown, zones)) continue;
      const style = window.getComputedStyle(art);
      if (style.visibility === "hidden" || style.opacity === "0") continue;
      glyphs.push(shown);
    }
  }
  return glyphs;
}

/* Owner (2026-11-26): while the button rests over body text (a paragraph, a
   list, a quote) it dims, so the words under it stay legible. Read once per
   placement from a few hit tests inside the button's resting box: the
   elements under those points (the button and its dialog's own chrome
   excluded) whose glyphs meet the box. Placement and paint only: where the
   button goes is unchanged. */
const ZEUS_PROSE_SELECTOR =
  ".dw-prose, [data-prose], p, li, dd, q, blockquote, figcaption";

function readOverProse(button: HTMLElement, box: ZeusRect): boolean {
  if (typeof document.elementsFromPoint !== "function") return false;
  const width = box.right - box.left;
  const height = box.bottom - box.top;
  if (width <= 0 || height <= 0) return false;
  const cx = box.left + width / 2;
  const cy = box.top + height / 2;
  const points: Array<[number, number]> = [
    [cx, cy],
    [cx - width * 0.3, cy],
    [cx + width * 0.3, cy],
    [cx, cy - height * 0.3],
    [cx, cy + height * 0.3],
  ];
  const seen = new Set<Element>();
  const range = document.createRange();
  for (const [x, y] of points) {
    if (x < 0 || y < 0 || x > window.innerWidth || y > window.innerHeight) continue;
    for (const element of document.elementsFromPoint(x, y)) {
      if (element === button || button.contains(element)) continue;
      const prose = element.closest(ZEUS_PROSE_SELECTOR);
      if (!prose || seen.has(prose)) continue;
      seen.add(prose);
      if (prose.closest("header, nav, button, a[href], [role='tab']")) continue;
      if (!drawn(prose)) continue;
      const walker = document.createTreeWalker(prose, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!node.nodeValue?.trim()) continue;
        range.selectNodeContents(node);
        for (const rect of Array.from(range.getClientRects())) {
          if (rect.width > 0 && rect.height > 0 && meetsAny(rect, [box])) return true;
        }
      }
    }
  }
  return false;
}

/* The iPad's compact launcher, while it floats (styles-viewport-chrome.css):
   its drawn box, or null. The button stacks over it with this gap. */
const ZEUS_STACK_GAP = 12;
function readCompactLauncher(): ZeusRect | null {
  const root = document.documentElement;
  if (
    typeof root?.getAttribute !== "function" ||
    root.getAttribute("data-ipad-menu") !== "compact" ||
    root.getAttribute("data-ipad-menu-scrolled") !== "true"
  )
    return null;
  for (const trigger of document.querySelectorAll<HTMLElement>(".side-panel-trigger")) {
    if (!drawn(trigger)) continue;
    if (window.getComputedStyle(trigger).position !== "fixed") continue;
    const box = trigger.getBoundingClientRect();
    if (box.width < 1 || box.height < 1) continue;
    return { left: box.left, right: box.right, top: box.top, bottom: box.bottom };
  }
  return null;
}

/* A fixed or sticky bar across the top of the screen (a header, a chapter
   nav). Only the steps away from home are kept off it; a spot the reader
   chose is theirs. One hit test and a short ancestor walk per settle. */
function readTopBar(button: HTMLElement, x: number, y: number): ZeusRect | null {
  const hit = document.elementFromPoint?.(x, y) ?? null;
  for (
    let element: Element | null = hit;
    element && element !== document.body && element !== document.documentElement;
    element = element.parentElement
  ) {
    if (element === button || button.contains(element)) return null;
    const { position } = window.getComputedStyle(element);
    if (position !== "fixed" && position !== "sticky") continue;
    const rect = element.getBoundingClientRect();
    return rect.height > 0 && rect.height < window.innerHeight * 0.4 ? rect : null;
  }
  return null;
}

/* The centre of the dock in the button's sheet (ZEUS_DOCK_SELECTOR), or null:
   no band, a band narrower than the screen, too short to hold the button, or
   one the clamp would pull up (under a keyboard). One box read. */
function readDock(
  button: HTMLElement,
  viewport: { width: number },
  size: { width: number; height: number },
  bounds: ZeusBounds,
): ZeusButtonPosition | null {
  const band = button.closest("dialog")?.querySelector<HTMLElement>(ZEUS_DOCK_SELECTOR);
  if (!band || !drawn(band)) return null;
  const rect = band.getBoundingClientRect();
  if (rect.width < viewport.width * ZEUS_DOCK_MIN_SHARE || rect.height < size.height) return null;
  const dock = {
    x: rect.right - ZEUS_DOCK_INSET - size.width / 2,
    y: rect.top + rect.height / 2,
  };
  const placed = clampZeusCenter(dock.x, dock.y, bounds);
  return Math.abs(placed.y - dock.y) > 2 ? null : placed;
}

// The stylesheet has no glide under reduced motion or economy; skip the writes.
const reducedGlide = () =>
  document.documentElement?.dataset?.worldEffects === "economy" ||
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;

function readPosition(): ZeusButtonPosition {
  try {
    const stored = window.localStorage.getItem(POSITION_KEY);
    if (!stored) return DEFAULT_POSITION;
    const parsed = JSON.parse(stored) as Partial<ZeusButtonPosition>;
    if (
      typeof parsed.x === "number" &&
      typeof parsed.y === "number" &&
      Number.isFinite(parsed.x) &&
      Number.isFinite(parsed.y)
    ) {
      return {
        x: Math.max(0, Math.min(1, parsed.x)),
        y: Math.max(0, Math.min(1, parsed.y)),
      };
    }
  } catch {
    /* Use the default position when storage is unavailable or malformed. */
  }
  return DEFAULT_POSITION;
}

export function ZeusButtonProvider({
  children,
  externalSettings,
}: {
  children: ReactNode;
  externalSettings?: ZeusButtonSettings;
}) {
  const { go } = useLoadGate();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const [enabled, setEnabledState] = useState(true);
  const [position, setPosition] = useState<ZeusButtonPosition>(DEFAULT_POSITION);
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null);
  const [sideMenuOpen, setSideMenuOpen] = useState(false);
  const navigatingRef = useRef(false);
  const navigationRun = useRef<AbortController | null>(null);
  const navigationRouting = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  const [navigating, setNavigating] = useState(false);
  const [returnImage, setReturnImage] = useState(false);
  // Append state after the established navigation state. A rapid-tap session
  // belongs to this persistent provider, not to a route or a moved portal.
  const [secretArmed, setSecretArmed] = useState(false);
  const [secretOrigin, setSecretOrigin] = useState<ZeusButtonPosition | null>(null);
  const [Inferno, setInferno] = useState<InfernoView | null>(null);
  const secretTrigger = useRef<ReturnType<typeof createCielInfernoTrigger> | null>(null);
  if (!secretTrigger.current) secretTrigger.current = createCielInfernoTrigger();
  const secretTimer = useRef<number | null>(null);
  const secretActive = useRef(false);
  // The hidden scene belongs to this document once mounted. Ending its
  // animation leaves the page burned until a real browser reload; never
  // write this transient state into personal settings or session storage.
  const secretCommitted = useRef(false);
  const secretModule = useRef<Promise<typeof import("./ciel-inferno")> | null>(null);

  const resetSecret = useCallback(() => {
    if (secretActive.current) return;
    if (secretTimer.current != null) window.clearTimeout(secretTimer.current);
    secretTimer.current = null;
    secretTrigger.current?.reset();
    setSecretArmed(false);
  }, []);

  const closeSecret = useCallback(() => {
    // Only a still-pending lazy import can be cancelled back to navigation.
    // Once mounted, the scene owns a reload-only burned surface.
    if (secretCommitted.current) return;
    if (secretTimer.current != null) window.clearTimeout(secretTimer.current);
    secretTimer.current = null;
    secretActive.current = false;
    secretTrigger.current?.reset();
    if (mounted.current) {
      setSecretArmed(false);
      setSecretOrigin(null);
    }
  }, []);

  const commitSecret = useCallback(() => {
    secretCommitted.current = true;
    if (secretTimer.current != null) window.clearTimeout(secretTimer.current);
    secretTimer.current = null;
  }, []);

  const tapSecret = useCallback(
    (origin: ZeusButtonPosition) => {
      // If the lazy chunk is still arriving, the changed button itself is
      // an immediate escape hatch. Once mounted the scene owns its reload-only ending.
      if (secretActive.current) {
        closeSecret();
        return;
      }
      if (document.hidden || !mounted.current) return;
      const result = secretTrigger.current!.tap(performance.now());
      if (secretTimer.current != null) window.clearTimeout(secretTimer.current);
      setSecretArmed(true);
      secretTimer.current = window.setTimeout(resetSecret, CIEL_INFERNO_GAP_MS + 20);
      if (result.primed && !secretModule.current) {
        // Nothing heavy loads for ordinary single/double taps or on startup.
        const image = document.createElement("img");
        image.decoding = "async";
        image.fetchPriority = "low";
        image.src = "/ciel-inferno-20261019/ciel-216.webp";
        secretModule.current = import("./ciel-inferno");
        void secretModule.current.then(
          (module) => {
            if (mounted.current) setInferno(() => module.default);
          },
          () => {
            secretModule.current = null;
            closeSecret();
          },
        );
      }
      if (!result.triggered) return;
      if (secretTimer.current != null) window.clearTimeout(secretTimer.current);
      secretActive.current = true;
      // A stalled chunk must not leave the ordinary navigation locked.
      secretTimer.current = window.setTimeout(closeSecret, 12000);
      // Own the tenth tap before its normal pointerup handler can navigate.
      navigationRun.current?.abort();
      navigationRun.current = null;
      navigationRouting.current = null;
      navigatingRef.current = false;
      setNavigating(false);
      setReturnImage(false);
      document.dispatchEvent(new CustomEvent("deception-world:cancel-route-transition"));
      setSecretOrigin({
        x: Math.max(0, Math.min(1, origin.x)),
        y: Math.max(0, Math.min(1, origin.y)),
      });
    },
    [closeSecret, resetSecret],
  );

  useEffect(() => {
    const hide = () => {
      if (document.hidden) closeSecret();
    };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", closeSecret);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", closeSecret);
      if (secretTimer.current != null) window.clearTimeout(secretTimer.current);
      secretTimer.current = null;
      secretActive.current = false;
    };
  }, [closeSecret]);

  useEffect(() => {
    if (!enabled) closeSecret();
  }, [enabled, closeSecret]);

  useEffect(() => {
    mounted.current = true;
    const cancelNavigation = () => {
      const run = navigationRun.current;
      if (!run) return;
      const ownsRoute = navigationRouting.current === run;
      navigationRun.current = null;
      navigatingRef.current = false;
      run.abort();
      setReturnImage(false);
      setNavigating(false);
      if (ownsRoute) {
        navigationRouting.current = null;
        document.dispatchEvent(new CustomEvent("deception-world:cancel-route-transition"));
      }
    };
    const onVisibility = () => {
      if (document.hidden) cancelNavigation();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", cancelNavigation);
    return () => {
      mounted.current = false;
      navigationRun.current?.abort();
      navigationRun.current = null;
      navigationRouting.current = null;
      navigatingRef.current = false;
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", cancelNavigation);
    };
  }, []);

  useEffect(() => {
    try {
      setEnabledState(window.localStorage.getItem(ENABLED_KEY) !== "false");
    } catch {
      setEnabledState(true);
    }
    setPosition(readPosition());
    // A switch flipped or a spot chosen in another tab applies here too.
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === ENABLED_KEY)
        setEnabledState(event.newValue !== "false");
      if (event.key === null || event.key === POSITION_KEY) setPosition(readPosition());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  useEffect(() => {
    let frame = 0;
    const updateTarget = () => {
      frame = 0;
      // The Inferno scene replaces this button. Compact dialogs that own all
      // their controls leave it on the underlying surface.
      const openDialogs = Array.from(
        document.querySelectorAll<HTMLDialogElement>(
          'dialog[open]:not(.ciel-inferno, [data-ciel-portal="off"])',
        ),
      );
      setPortalTarget(openDialogs.at(-1) ?? document.body);
      setSideMenuOpen(Boolean(document.querySelector('.side-panel[data-open="true"]')));
    };
    const scheduleTargetUpdate = (records: MutationRecord[]) => {
      // Animated text and card updates do not change the portal surface.
      const containsSurface = (node: Node) =>
        node instanceof Element &&
        (node.matches("dialog, .side-panel") || Boolean(node.querySelector("dialog, .side-panel")));
      const surfacesChanged = records.some((record) =>
        record.type === "attributes"
          ? record.target instanceof Element && record.target.matches("dialog, .side-panel")
          : [...record.addedNodes, ...record.removedNodes].some(containsSurface),
      );
      if (!surfacesChanged) return;
      if (frame) return;
      frame = window.requestAnimationFrame(updateTarget);
    };
    updateTarget();
    const observer = new MutationObserver(scheduleTargetUpdate);
    observer.observe(document.body, {
      attributes: true,
      attributeFilter: ["open", "data-open"],
      childList: true,
      subtree: true,
    });
    return () => {
      observer.disconnect();
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  const setEnabled = useCallback((next: boolean) => {
    setEnabledState(next);
    try {
      window.localStorage.setItem(ENABLED_KEY, String(next));
    } catch {
      /* The in-memory preference still applies for this session. */
    }
  }, []);

  const savePosition = useCallback((next: ZeusButtonPosition) => {
    setPosition(next);
    try {
      window.localStorage.setItem(POSITION_KEY, JSON.stringify(next));
    } catch {
      /* The in-memory position still applies for this session. */
    }
  }, []);

  const settings = useMemo(() => ({ enabled, setEnabled }), [enabled, setEnabled]);

  const goToTop = useCallback(async () => {
    if (secretActive.current || navigatingRef.current || document.hidden || !mounted.current)
      return;
    const run = new AbortController();
    navigationRun.current = run;
    navigatingRef.current = true;
    setNavigating(true);
    setReturnImage(true);
    const returnImageStartedAt = performance.now();

    try {
      // Give the compact image swap one paint before navigation. The shared
      // fullscreen gate remains reserved for form-archive transitions.
      if (!(await waitForFloatingButtonPaint(run.signal))) return;
      if (navigationRun.current !== run || document.hidden) return;
      document.dispatchEvent(new CustomEvent("deception-world:cancel-route-transition"));
      const openDialogs = Array.from(
        document.querySelectorAll<HTMLDialogElement>("dialog[open]"),
      ).reverse();
      for (const dialog of openDialogs) {
        try {
          dialog.close("ciel-navigation");
        } catch {
          /* A dialog may already be closing through its own transition. */
        }
      }
      document
        .querySelector<HTMLButtonElement>('.side-panel[data-open="true"] .side-panel-close')
        ?.click();
      document.querySelectorAll<HTMLIFrameElement>("iframe").forEach((frame) => {
        frame.contentWindow?.postMessage({ type: "saga-archive:close-transients" }, "*");
      });

      navigationRouting.current = run;
      await go({ to: "/world", hash: "top" });
    } catch {
      // The shared route controller owns failure/retry UI. A pointer or keyboard
      // handler must not leak a rejected promise or leave this control locked.
    } finally {
      if (navigationRouting.current === run) navigationRouting.current = null;
      if (navigationRun.current === run) {
        const remaining = RETURN_IMAGE_MIN_MS - (performance.now() - returnImageStartedAt);
        await waitForFloatingButtonDelay(remaining, run.signal);
        // A hidden tab can resume with a newer run; old completion owns no UI.
        if (navigationRun.current === run) {
          navigationRun.current = null;
          navigatingRef.current = false;
          if (mounted.current) {
            setReturnImage(false);
            setNavigating(false);
          }
        }
      }
    }
  }, [go]);

  const activeSettings = externalSettings ?? settings;

  return (
    <ZeusButtonContext.Provider value={activeSettings}>
      {children}
      {activeSettings.enabled && pathname !== "/" && portalTarget && !(secretOrigin && Inferno)
        ? createPortal(
            <ZeusButton
              position={position}
              sideMenuOpen={sideMenuOpen}
              navigating={navigating}
              returnImage={returnImage}
              onPositionChange={savePosition}
              onNavigate={goToTop}
              onSecretTap={tapSecret}
              onSecretReset={resetSecret}
              onSecretClose={closeSecret}
              secretArmed={secretArmed}
              secretAwakening={Boolean(secretOrigin)}
              routeKey={pathname}
            />,
            portalTarget,
          )
        : null}
      {secretOrigin && Inferno ? (
        <Inferno
          origin={secretOrigin}
          onCommit={commitSecret}
          artSrc="/ciel-inferno-20261019/ciel-1080.webp"
          artSrcSet={INFERNO_ART_SRCSET}
          routeKey={pathname}
        />
      ) : null}
    </ZeusButtonContext.Provider>
  );
}

function ZeusButton({
  position,
  sideMenuOpen,
  navigating,
  returnImage,
  onPositionChange,
  onNavigate,
  onSecretTap,
  onSecretReset,
  onSecretClose,
  secretArmed = false,
  secretAwakening = false,
  routeKey = "",
}: {
  position: ZeusButtonPosition;
  sideMenuOpen: boolean;
  navigating: boolean;
  returnImage: boolean;
  onPositionChange: (position: ZeusButtonPosition) => void;
  onNavigate: () => Promise<void>;
  onSecretTap?: (origin: ZeusButtonPosition) => void;
  onSecretReset?: () => void;
  onSecretClose?: () => void;
  secretArmed?: boolean;
  secretAwakening?: boolean;
  routeKey?: string;
}) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const activePointer = useRef<number | null>(null);
  const holdTimer = useRef<number | null>(null);
  const held = useRef(false);
  const moved = useRef(false);
  const start = useRef({ x: 0, y: 0 });
  const latestPointer = useRef({ x: 0, y: 0 });
  const grabOffset = useRef({ x: 0, y: 0 });
  const pendingPosition = useRef(position);
  // pendingPosition is where the button is shown, which may be a spot it
  // stepped to around a control. Scroll re-placement starts from the chosen
  // home instead, so the button returns once that control has passed.
  const preferredPosition = useRef(position);
  // The position it arrived with on this surface: a sheet's dock holds it
  // only until the reader drops it somewhere (a new saved position).
  const arrivedAt = useRef(position);
  const placementFrame = useRef<number | null>(null);
  const placementTimer = useRef<number | null>(null);
  const dragFrame = useRef<number | null>(null);
  const dragGeometry = useRef<ZeusDragGeometry | null>(null);
  const cancelPointer = useRef<() => void>(() => {});
  const gestureOrigin = useRef(position);
  const droppedHere = useRef(false);
  const cueTimer = useRef<number | null>(null);
  const pressStartedAt = useRef(0);
  // The pending press's hold activation, so a mouse drag can start it early.
  const holdActivate = useRef<(() => void) | null>(null);
  const glideTimer = useRef<number | null>(null);
  // Set by the settle, toggle and dock paths: the next placement is a
  // relocation. Only a dock (the reader's own drop) glides; the others hand
  // off in place (fadeTimer, fadeFrame).
  const glideNext = useRef(false);
  const dockNext = useRef(false);
  const fadeTimer = useRef<number | null>(null);
  const fadeFrame = useRef<number | null>(null);
  // A settle's placement again, once the entrances under its spots have run,
  // and when that settle first waited for them.
  const lookAgain = useRef<() => void>(() => {});
  const entranceSince = useRef<number | null>(null);
  // A safe temporary spot stays put until the reader moves on or that spot
  // becomes obstructed. Passive layout/frame reports must not send it home.
  const stepAway = useRef<{ scrollTop: number } | null>(null);
  // Until when a phone scroll's tuck may still be drawn (Infinity while the
  // page is scrolling, then the slide back; 0 when the button is at rest).
  const tuckedUntil = useRef(0);
  const dragVelocity = useRef<{ x: number; at: number; prevX: number; prevAt: number } | null>(
    null,
  );
  const secretPress = useRef<{ id: number; x: number; y: number; at: number } | null>(null);

  useEffect(() => {
    preferredPosition.current = position;
  }, [position]);

  // A step aside belongs to the page it was taken on: a new route shows the
  // button again (its next settle looks afresh).
  useEffect(() => {
    const button = buttonRef.current;
    if (button?.dataset.parked) delete button.dataset.parked;
  }, [routeKey]);

  /* The button's rectangle at its resting spot: as drawn, minus a tuck. */
  const untuckedRect = useCallback((button: HTMLElement): ZeusDrawnRect => {
    const rect = button.getBoundingClientRect();
    if (tuckedUntil.current === 0) return rect;
    if (Date.now() > tuckedUntil.current) {
      tuckedUntil.current = 0;
      return rect;
    }
    const shift = readTuckShift(button);
    if (shift === 0) return rect;
    return {
      left: rect.left - shift,
      right: rect.right - shift,
      top: rect.top,
      bottom: rect.bottom,
      width: rect.width,
      height: rect.height,
    };
  }, []);

  const cancelDragFrame = useCallback(() => {
    if (dragFrame.current != null) window.cancelAnimationFrame(dragFrame.current);
    dragFrame.current = null;
  }, []);

  const cancelPlacement = useCallback(() => {
    if (placementTimer.current != null) window.clearTimeout(placementTimer.current);
    if (placementFrame.current != null) window.cancelAnimationFrame(placementFrame.current);
    placementTimer.current = null;
    placementFrame.current = null;
  }, []);

  const getViewport = useCallback(() => {
    const viewport = window.visualViewport;
    const width = Math.max(1, viewport?.width ?? window.innerWidth);
    const height = Math.max(1, viewport?.height ?? window.innerHeight);
    const maxOffsetLeft = Math.max(0, window.innerWidth - width);
    const maxOffsetTop = Math.max(0, window.innerHeight - height);
    const clampOffset = (value: number, maximum: number) =>
      Math.max(0, Math.min(maximum, Number.isFinite(value) ? value : 0));
    return {
      width,
      height,
      // iOS reports transient negative offsets while the page rubber-bands
      // above its top edge. Never persist that bounce into the saved position.
      offsetLeft: clampOffset(viewport?.offsetLeft ?? 0, maxOffsetLeft),
      offsetTop: clampOffset(viewport?.offsetTop ?? 0, maxOffsetTop),
    };
  }, []);

  const clearHoldTimer = useCallback(() => {
    if (holdTimer.current != null) window.clearTimeout(holdTimer.current);
    holdTimer.current = null;
    if (cueTimer.current != null) window.clearTimeout(cueTimer.current);
    cueTimer.current = null;
    holdActivate.current = null;
    if (buttonRef.current) {
      delete buttonRef.current.dataset.pressing;
      delete buttonRef.current.dataset.holding;
    }
  }, []);

  /* A glide is an individual translate from the old spot back to zero, so it
     never touches left/top and ends with no translate left behind. */
  const endGlide = useCallback(() => {
    if (glideTimer.current != null) window.clearTimeout(glideTimer.current);
    glideTimer.current = null;
    const button = buttonRef.current;
    if (!button || button.dataset.relocating !== "true") return;
    delete button.dataset.relocating;
    button.style.removeProperty("translate");
  }, []);

  /* A hand-off still fading out keeps its spot and lights up again; one that
     has already moved (hidden) is shown where it now is. */
  const endFade = useCallback(() => {
    if (fadeTimer.current != null) window.clearTimeout(fadeTimer.current);
    if (fadeFrame.current != null) window.cancelAnimationFrame(fadeFrame.current);
    fadeTimer.current = null;
    fadeFrame.current = null;
    const button = buttonRef.current;
    const state = button?.dataset.relocating;
    if (button && (state === "fade-out" || state === "moving")) delete button.dataset.relocating;
  }, []);

  /* The hand-off: fade out in place (pointer events stay on, so a press in
     the meantime still lands on the button and cancels it), then move while
     hidden, and show it again two frames on, after the hidden frame has been
     painted. A placement that arrives mid-fade replaces the pending move. */
  const startFade = useCallback((button: HTMLElement, move: () => void, cut = false) => {
    if (fadeTimer.current != null) window.clearTimeout(fadeTimer.current);
    if (fadeFrame.current != null) window.cancelAnimationFrame(fadeFrame.current);
    fadeTimer.current = null;
    fadeFrame.current = null;
    const run = () => {
      fadeTimer.current = null;
      button.dataset.relocating = "moving";
      move();
      fadeFrame.current = window.requestAnimationFrame(() => {
        fadeFrame.current = window.requestAnimationFrame(() => {
          fadeFrame.current = null;
          if (button.dataset.relocating === "moving") delete button.dataset.relocating;
        });
      });
    };
    if (cut || reducedGlide()) {
      run();
      return;
    }
    button.dataset.relocating = "fade-out";
    fadeTimer.current = window.setTimeout(run, FADE_OUT_MS);
  }, []);

  const startGlide = useCallback(
    (button: HTMLElement, fromX: number, fromY: number, toX: number, toY: number) => {
      const dx = fromX - toX;
      const dy = fromY - toY;
      if (Math.hypot(dx, dy) < 2) return;
      button.style.translate = `${dx}px ${dy}px`;
      // Commit the old spot before the transition is switched on.
      void button.offsetWidth;
      button.dataset.relocating = "true";
      button.style.translate = "0px 0px";
      glideTimer.current = window.setTimeout(endGlide, GLIDE_MS);
    },
    [endGlide],
  );

  const readBounds = useCallback(
    (
      viewport: ReturnType<typeof getViewport>,
      rect: { width: number; height: number },
    ): ZeusBounds => {
      const button = buttonRef.current;
      const computed = button ? window.getComputedStyle(button) : null;
      const safeInset = (name: string) => {
        const value = Number.parseFloat(computed?.getPropertyValue(name) ?? "0");
        return Number.isFinite(value) ? Math.max(0, value) : 0;
      };
      const safe = 12;
      const safeTop = Math.max(safe, safeInset("--zeus-safe-top"));
      const safeRight = Math.max(safe, safeInset("--zeus-safe-right"));
      const safeBottom = Math.max(safe, safeInset("--zeus-safe-bottom"));
      const safeLeft = Math.max(safe, safeInset("--zeus-safe-left"));
      const minX = viewport.offsetLeft + rect.width / 2 + safeLeft;
      const maxX = Math.max(
        minX,
        viewport.offsetLeft + viewport.width - rect.width / 2 - safeRight,
      );
      const minY = viewport.offsetTop + rect.height / 2 + safeTop;
      const maxY = Math.max(
        minY,
        viewport.offsetTop + viewport.height - rect.height / 2 - safeBottom,
      );
      return { minX, maxX, minY, maxY };
    },
    [],
  );

  /* The button's box at rest: its layout size through a scaled dialog. The
     drawn rect still carries the hold's 1.075 scale while it eases out after
     a drop, which would clamp an edge dock a few pixels short. */
  const restingSize = useCallback((button: HTMLElement) => {
    const parent = button.offsetParent;
    let scaleX = 1;
    let scaleY = 1;
    if (parent instanceof HTMLElement) {
      const parentRect = parent.getBoundingClientRect();
      if (parent.offsetWidth > 0) scaleX = parentRect.width / parent.offsetWidth || 1;
      if (parent.offsetHeight > 0) scaleY = parentRect.height / parent.offsetHeight || 1;
    }
    return { width: button.offsetWidth * scaleX, height: button.offsetHeight * scaleY };
  }, []);

  // Mobile browser chrome can change the visual viewport without cancelling
  // a held pointer. Refresh only that snapshot (not every move's layout), so
  // release never reapplies an old normalized position to a new viewport.
  const refreshDragViewport = useCallback(() => {
    const geometry = dragGeometry.current;
    const button = buttonRef.current;
    if (!geometry || !button) return;
    const viewport = getViewport();
    const before = geometry.viewport;
    if (
      viewport.width === before.width &&
      viewport.height === before.height &&
      viewport.offsetLeft === before.offsetLeft &&
      viewport.offsetTop === before.offsetTop
    )
      return;
    const size = restingSize(button);
    geometry.viewport = viewport;
    geometry.bounds = readBounds(viewport, {
      width: size.width * 1.075,
      height: size.height * 1.075,
    });
  }, [getViewport, readBounds, restingSize]);

  const avoidCriticalControls = useCallback(
    (
      preferred: { x: number; y: number },
      report?: { entrance: number; crowded: boolean; waits: boolean },
      docked = false,
    ) => {
      const button = buttonRef.current;
      // A sheet's dock (readDock) is kept free for the button.
      if (!button || docked) return preferred;
      const viewport = getViewport();
      const drawnRect = untuckedRect(button);
      const size = restingSize(button);
      const shown = {
        x: drawnRect.left + drawnRect.width / 2,
        y: drawnRect.top + drawnRect.height / 2,
      };
      const rect = {
        width: size.width,
        height: size.height,
        left: shown.x - size.width / 2,
        right: shown.x + size.width / 2,
        top: shown.y - size.height / 2,
        bottom: shown.y + size.height / 2,
      };
      const bounds = readBounds(viewport, rect);
      const localX = preferred.x - viewport.offsetLeft;
      const localY = preferred.y - viewport.offsetTop;
      const mirrorX = viewport.offsetLeft + viewport.width - localX;
      const mirrorY = viewport.offsetTop + viewport.height - localY;
      const lift = rect.height + 28;
      // Its own side first: the screen-wide flip (306px on a phone, 1296px
      // on a desktop) is the longest jump, taken only when the near steps on
      // this side are blocked. A third step up lands mid-screen over the
      // prose, so it comes after the flip.
      const candidates = [
        preferred,
        { x: preferred.x, y: preferred.y - lift },
        // A page's closing stack of full-width links needs a second step up.
        // That keeps the button near its spot instead of flipping it to the
        // far edge of the screen, over the text there.
        { x: preferred.x, y: preferred.y - lift * 2 },
        // A tall title under the spot: one step down, still before the far
        // side of the screen.
        { x: preferred.x, y: preferred.y + lift },
        { x: mirrorX, y: preferred.y },
        { x: mirrorX, y: preferred.y - lift },
        { x: mirrorX, y: preferred.y - lift * 2 },
        { x: mirrorX, y: preferred.y + lift },
        { x: preferred.x, y: preferred.y - lift * 3 },
        { x: mirrorX, y: preferred.y - lift * 3 },
        // The far rows: taken only when clear (ZEUS_NEAR_CANDIDATES).
        { x: preferred.x, y: mirrorY },
        { x: mirrorX, y: mirrorY },
      ].map((candidate) => clampZeusCenter(candidate.x, candidate.y, bounds));
      if (Math.abs(mirrorX - preferred.x) > ZEUS_FLIP_MAX_PX) {
        // A page-wide flip goes after the third step up on this side
        // (index 8); the far side's own steps keep their order after it.
        candidates.splice(4, 0, ...candidates.splice(8, 1));
      }
      // Owner (2026-11-26): on an iPad, when the compact launcher (the menu
      // opener that leaves the bar) floats in the corner, a button that would
      // sit on it or beside it stacks in one column with it instead: centred
      // over the launcher, 12px above it. Taken only when the spot it was
      // headed for is near the launcher; a spot clear of it is kept.
      const launcher = readCompactLauncher();
      if (launcher) {
        const reach = rect.height;
        const near =
          preferred.x + rect.width / 2 > launcher.left - reach &&
          preferred.x - rect.width / 2 < launcher.right + reach &&
          preferred.y + rect.height / 2 > launcher.top - reach &&
          preferred.y - rect.height / 2 < launcher.bottom + reach;
        if (near) {
          candidates.splice(
            1,
            0,
            clampZeusCenter(
              (launcher.left + launcher.right) / 2,
              launcher.top - ZEUS_STACK_GAP - rect.height / 2,
              bounds,
            ),
          );
        }
      }
      // Inside a dialog only its own controls count, as with its words: the
      // page behind it is covered and cannot be pressed.
      const controlRoot: ParentNode = button.closest("dialog") ?? document;
      const search = controlRoot !== document ? button.closest<HTMLElement>("dialog.quick-search") : null;
      const shortSearch =
        search &&
        (search.dataset.keyboardViewport === "true" || search.dataset.shortViewport !== undefined) &&
        Math.abs((window.visualViewport?.scale ?? 1) - 1) <= 0.01;
      // When the outer field exceeds the 45% limit, its smaller controls
      // still need their own hit areas. Leave pinch zoom to the browser.
      const classes = pageAvoidanceClasses(controlRoot);
      const selector = shortSearch
        ? `${ZEUS_AVOID_SELECTOR},.quick-search-field input,.quick-search-clear`
        : narrowAvoidance(controlsForPage, classes);
      const controls = (selector ? queryNear(controlRoot, selector) : [])
        .filter((control) => control !== button && !button.contains(control))
        .filter((control) => !(control instanceof HTMLButtonElement && control.disabled))
        // Closed/disconnected controls have no drawn box. Keep the no-option
        // check so auto content entering the view still counts before paint.
        .filter(drawn)
        .map((control) => ({ control, rect: control.getBoundingClientRect() }))
        .filter(({ control, rect: controlRect }) => {
          if (controlRect.width < 1 || controlRect.height < 1) return false;
          if (controlRect.height > viewport.height * ZEUS_AVOID_MAX_HEIGHT) return false;
          if (
            controlRect.right <= viewport.offsetLeft ||
            controlRect.left >= viewport.offsetLeft + viewport.width ||
            controlRect.bottom <= viewport.offsetTop ||
            controlRect.top >= viewport.offsetTop + viewport.height
          )
            return false;
          const style = window.getComputedStyle(control);
          return style.visibility !== "hidden" && style.pointerEvents !== "none";
        });
      // A framed archive's fixed controls (its dock, an open sheet) count too.
      for (const controlRect of readFrameAvoid((entry) => entry.controls)) {
        controls.push({ control: button, rect: controlRect as DOMRect });
      }
      // On short screens with the categories beside the search field, the
      // map can block one edge and the results title the other. Try the gap
      // below the field last, as a clear-only step like the far rows.
      if (
        controlRoot === document &&
        !droppedHere.current &&
        viewport.width >= 741 &&
        viewport.height <= 500 &&
        Math.abs((window.visualViewport?.scale ?? 1) - 1) <= 0.01
      ) {
        const row = controls.find(({ control }) =>
          control.closest('.search-page[data-search-mode="find"] .search-input-row'),
        )?.rect;
        if (row) {
          candidates.push(
            clampZeusCenter(bounds.minX, row.bottom + ZEUS_STACK_GAP + rect.height / 2, bounds),
          );
        }
      }
      // Two catalogue columns can have unequal copy. A spare space beside
      // the shorter card's bookmark is usable only if the whole disc fits.
      if (controlRoot === document && viewport.width <= 600 && !droppedHere.current &&
          classes?.has("library-card-actions")) {
        for (const { control, rect: mark } of controls) {
          if (!control.matches(".library-card-actions button")) continue;
          if (Math.abs(mark.bottom - preferred.y) > lift * 2) continue;
          candidates.push(clampZeusCenter(
            mark.right + ZEUS_STACK_GAP + rect.width / 2,
            mark.bottom - rect.height / 2 - ZEUS_TEXT_GAP,
            bounds,
          ));
        }
      }
      const candidateRects = candidates.map((candidate) => ({
        left: candidate.x - rect.width / 2,
        right: candidate.x + rect.width / 2,
        top: candidate.y - rect.height / 2,
        bottom: candidate.y + rect.height / 2,
      }));
      // Where it is shown now, when that is a step away from home. A step
      // the viewport no longer holds (a rotation or a keyboard that came as
      // a minor resize) is not kept: the spot is chosen again in view.
      const away = stepAway.current;
      const shownClamped = clampZeusCenter(shown.x, shown.y, bounds);
      const shownInView =
        Math.abs(shownClamped.x - shown.x) <= 1 && Math.abs(shownClamped.y - shown.y) <= 1;
      const shownRect =
        away && shownInView && Math.hypot(shown.x - preferred.x, shown.y - preferred.y) > 1
          ? {
              left: rect.left,
              right: rect.right,
              top: rect.top,
              bottom: rect.bottom,
            }
          : null;
      const topBar = readTopBar(
        button,
        viewport.offsetLeft + viewport.width / 2,
        bounds.minY - rect.height / 2 + 4,
      );
      const blocked = (candidateRect: ZeusRect, gap = ZEUS_CONTROL_GAP) =>
        controls.some(
          ({ rect: controlRect }) =>
            candidateRect.left < controlRect.right + gap &&
            candidateRect.right > controlRect.left - gap &&
            candidateRect.top < controlRect.bottom + gap &&
            candidateRect.bottom > controlRect.top - gap,
        );
      const scroller = document.scrollingElement ?? document.documentElement;
      const pageEnd = scroller.scrollTop + window.innerHeight >= scroller.scrollHeight - 2;
      // A spot the reader has just dropped the button on is theirs: only the
      // controls move it off. Words count again once the page scrolls.
      const wordZones = [...candidateRects, ...(shownRect ? [shownRect] : [])].map(
        (candidateRect) => ({
          left: candidateRect.left - ZEUS_TEXT_GAP,
          right: candidateRect.right + ZEUS_TEXT_GAP,
          top: candidateRect.top - ZEUS_TEXT_GAP,
          bottom: candidateRect.bottom + ZEUS_TEXT_GAP,
        }),
      );
      const words = droppedHere.current ? [] : readAvoidText(button, wordZones, pageEnd, classes);
      // Words still arriving under these spots: look again once they rest.
      if (report?.waits && !droppedHere.current && !button.closest("dialog")) {
        report.entrance = readEntrance(button, wordZones);
      }
      const coveredWords = (candidateRect: ZeusRect, room = ZEUS_TEXT_GAP) =>
        words.reduce((covered, word) => {
          const width =
            Math.min(candidateRect.right + room, word.right) -
            Math.max(candidateRect.left - room, word.left);
          const height =
            Math.min(candidateRect.bottom + room, word.bottom) -
            Math.max(candidateRect.top - room, word.top);
          return width > 0 && height > 0 ? covered + width * height : covered;
        }, 0);

      // Keep a clear step on a still page. Counting layout/frame reports as
      // permission to return, or retrying on a timer, caused unsolicited
      // A-B-A movement while the reader had already stopped scrolling.
      if (away && shownRect && !droppedHere.current) {
        const shownClear =
          !blocked(shownRect) &&
          !(topBar && meetsAny(shownRect, [topBar])) &&
          coveredWords(shownRect) === 0;
        const movedOn = Math.abs(scroller.scrollTop - away.scrollTop) > viewport.height * 0.6;
        if (shownClear && !movedOn) return shown;
      }

      // Clear of the controls and of the words: the first such spot. Words
      // everywhere (a column of titles): the nearby spot clear of the
      // controls that covers the least of them, weighed by how far it goes.
      // Controls everywhere: stay home, as before.
      // 2026-10-21 sweep F05/F32: a page-wide flip (a tablet or desktop)
      // gives way to a spot on the button's own side that rests on no word
      // and only comes within its breathing room of one.
      const pageWide = Math.abs(mirrorX - preferred.x) > ZEUS_FLIP_MAX_PX;
      let nearMiss: ZeusButtonPosition | null = null;
      let fallback: { candidate: ZeusButtonPosition; score: number } | null = null;
      for (const [index, candidate] of candidates.entries()) {
        const candidateRect = candidateRects[index];
        const farSide = pageWide && Math.abs(candidate.x - preferred.x) > ZEUS_FLIP_MAX_PX;
        // Once an own-side spot rests on no word, the page-wide flip and the
        // far rows give way to it.
        const givesWay = nearMiss !== null && (farSide || index >= ZEUS_NEAR_CANDIDATES);
        const obstructed =
          givesWay ||
          blocked(candidateRect) ||
          (index > 0 && topBar !== null && meetsAny(candidateRect, [topBar]));
        if (obstructed) continue;
        const covered = coveredWords(candidateRect);
        if (covered === 0) return candidate;
        if (pageWide && !farSide && !nearMiss && coveredWords(candidateRect, 0) === 0) {
          nearMiss = candidate;
        }
        if (index >= ZEUS_NEAR_CANDIDATES) continue;
        const score =
          covered +
          ZEUS_FALLBACK_DISTANCE_WEIGHT *
            Math.hypot(candidate.x - preferred.x, candidate.y - preferred.y);
        if (!fallback || score < fallback.score) fallback = { candidate, score };
      }
      if (nearMiss) return nearMiss;
      // When space is short the 10px gaps alone can rule out every spot.
      // Retry in order, keeping a reader's spot if the controls fit.
      if (!fallback && shortSearch) {
        const fit = candidateRects.findIndex(
          (box, index) =>
            !blocked(box, 0) &&
            (index === 0 || (!(topBar && meetsAny(box, [topBar])) && coveredWords(box, 0) === 0)),
        );
        if (fit >= 0) return candidates[fit];
        // Keep the results heading clear by using the upper leading corner.
        // Once that reaches the middle half of the field (the typed line),
        // use whichever leading corner is farther from the text.
        const field = controls.find(({ control }) => control.closest(".quick-search-field"))?.rect;
        if (field) {
          const above =
            bounds.minY + rect.height / 2 <= field.top + field.height / 4 ||
            field.top - bounds.minY >= bounds.maxY - field.bottom;
          return { x: bounds.minX, y: above ? bounds.minY : bounds.maxY };
        }
      }
      // No spot clear of the words and controls (a spot the reader dropped it
      // on is theirs, and never counts as crowded).
      if (report && !droppedHere.current) report.crowded = true;
      return fallback?.candidate ?? candidates[0] ?? preferred;
    },
    [readBounds, getViewport, restingSize, untuckedRect],
  );

  const setVisualCenter = useCallback((targetX: number, targetY: number) => {
    const button = buttonRef.current;
    if (!button) return { x: targetX, y: targetY };

    const currentRect = untuckedRect(button);
    const currentX = currentRect.left + currentRect.width / 2;
    const currentY = currentRect.top + currentRect.height / 2;
    if (Math.abs(targetX - currentX) < 0.25 && Math.abs(targetY - currentY) < 0.25) {
      return { x: currentX, y: currentY };
    }

    let left = Number.parseFloat(button.style.left);
    let top = Number.parseFloat(button.style.top);
    if (!Number.isFinite(left)) left = button.offsetLeft;
    if (!Number.isFinite(top)) top = button.offsetTop;

    // The button is portalled into the topmost dialog so it remains operable.
    // A transformed dialog becomes the containing block of a fixed child, so
    // CSS left/top no longer use viewport coordinates. Correct against the
    // rendered rectangle to keep the exact grabbed point under the finger.
    for (let attempt = 0; attempt < 3; attempt += 1) {
      button.style.left = `${left}px`;
      button.style.top = `${top}px`;
      const rect = untuckedRect(button);
      const deltaX = targetX - (rect.left + rect.width / 2);
      const deltaY = targetY - (rect.top + rect.height / 2);
      if (Math.abs(deltaX) < 0.25 && Math.abs(deltaY) < 0.25) break;

      const parent = button.offsetParent;
      let scaleX = 1;
      let scaleY = 1;
      if (parent instanceof HTMLElement) {
        const parentRect = parent.getBoundingClientRect();
        if (parent.offsetWidth > 0) scaleX = parentRect.width / parent.offsetWidth || 1;
        if (parent.offsetHeight > 0) scaleY = parentRect.height / parent.offsetHeight || 1;
      }
      left += deltaX / scaleX;
      top += deltaY / scaleY;
    }

    const rect = untuckedRect(button);
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  }, [untuckedRect]);

  const placeButton = useCallback(
    (next: ZeusButtonPosition) => {
      const button = buttonRef.current;
      if (!button) return;
      const relocate = glideNext.current;
      const dock = dockNext.current;
      glideNext.current = false;
      dockNext.current = false;
      // Where it is drawn now, mid-glide included; then settle any glide so
      // the placement below measures the real spot. A hand-off still fading
      // out keeps fading: this placement replaces its pending move.
      const drawn = untuckedRect(button);
      const fading = button.dataset.relocating === "fade-out";
      if (!fading) endFade();
      endGlide();
      const viewport = getViewport();
      const size = restingSize(button);
      const bounds = readBounds(viewport, size);
      // The landscape World poster carries the title in its pixels. Follow
      // the stationary control row instead of the changing print, so a
      // shuffle never drags Ciel across the picture. Keep manual positions.
      let homeX = viewport.offsetLeft + next.x * viewport.width;
      const homeY = viewport.offsetTop + next.y * viewport.height;
      if (
        next === DEFAULT_POSITION &&
        document.getElementById?.("poster-stage") &&
        !button.closest("dialog") &&
        (window.visualViewport?.scale ?? 1) === 1 &&
        window.matchMedia?.("(orientation: landscape) and (min-width: 560px)").matches
      ) {
        const row = document.querySelector(".world-stage-controls")?.getBoundingClientRect();
        const lead = document.querySelector(".world-stage-lead")?.getBoundingClientRect();
        // The last row can be either the controls or the lead, depending on
        // the window height. Keep the button by the copy in both layouts.
        if (
          row &&
          Math.max(row.bottom, lead?.bottom ?? 0) >= homeY &&
          row.top < viewport.offsetTop + viewport.height
        ) {
          const textEdge = lead && lead.top < homeY + size.height / 2 ? lead.right : 0;
          // Use the same clearance as blocked(). A smaller gap rejects the
          // row on first placement and can push the button up into the logo.
          homeX =
            Math.max(Math.ceil(row.right) + ZEUS_CONTROL_GAP, textEdge + ZEUS_TEXT_GAP) +
            size.width / 2;
        }
      }
      const { x: centerX, y: centerY } = clampZeusCenter(homeX, homeY, bounds);
      // Only a hand-off waits for words still arriving (below), so only a
      // hand-off looks for them: an arrival, a resize or a resume places at
      // once and does not walk the page's animations for nothing.
      const report = { entrance: 0, crowded: false, waits: relocate && !dock };
      // A sheet's dock, until the reader moves the button there (a drop
      // saves a new position object; the portal remounts it per surface).
      // The band is kept free for it, so it is not searched: the rows that
      // scroll out under the band are clipped there, not covered.
      const sheetDock =
        next === arrivedAt.current ? readDock(button, viewport, size, bounds) : null;
      const safeCenter = avoidCriticalControls(
        sheetDock ?? { x: centerX, y: centerY },
        report,
        sheetDock !== null,
      );
      // Words still arriving under these spots (a title running out of its
      // mask, rows cascading in) are not where they will rest: decide once,
      // when they have landed, rather than now and again after.
      // The wait is bounded: entrances chained one after another still get
      // one decision within ZEUS_ENTRANCE_MAX_MS of the settle.
      const now = Date.now();
      const waitingSince = entranceSince.current ?? now;
      if (
        report.entrance > 0 &&
        relocate &&
        !dock &&
        now - waitingSince + report.entrance <= ZEUS_ENTRANCE_MAX_MS &&
        // A paragraph already under the button needs room now. An entrance
        // elsewhere may still be settling, but its timer must not mask text.
        !readOverProse(button, drawn)
      ) {
        entranceSince.current = waitingSince;
        if (placementTimer.current != null) window.clearTimeout(placementTimer.current);
        placementTimer.current = window.setTimeout(() => {
          placementTimer.current = null;
          lookAgain.current();
        }, report.entrance + 48);
        return;
      }
      entranceSince.current = null;
      // Dense records can fill every candidate spot. Step aside until the
      // next clear placement. Focus, its own return, a dock and a dialog
      // keep it in view.
      if (
        report.crowded &&
        !dock &&
        (document.querySelector?.(ZEUS_PARK_PAGE_SELECTOR) ||
          document.querySelector?.(".rxs-rexonance-page")) &&
        document.activeElement !== button &&
        button.dataset.navigating !== "true" &&
        !button.closest("dialog")
      ) {
        if (fading) endFade();
        button.dataset.parked = "true";
        return;
      }
      // Back from the side: it is hidden, so any move lands unseen.
      const parked = button.dataset.parked === "true";
      if (parked) delete button.dataset.parked;
      const move = () => {
        const shownBefore = pendingPosition.current;
        const actual = setVisualCenter(safeCenter.x, safeCenter.y);
        if (Math.hypot(safeCenter.x - centerX, safeCenter.y - centerY) <= 1) {
          stepAway.current = null;
        } else if (
          !stepAway.current ||
          Math.abs(shownBefore.x * viewport.width + viewport.offsetLeft - actual.x) > 1 ||
          Math.abs(shownBefore.y * viewport.height + viewport.offsetTop - actual.y) > 1
        ) {
          // A new step: count from here.
          const scroller = document.scrollingElement ?? document.documentElement;
          stepAway.current = { scrollTop: scroller.scrollTop };
        }
        pendingPosition.current = {
          x: (actual.x - viewport.offsetLeft) / viewport.width,
          y: (actual.y - viewport.offsetTop) / viewport.height,
        };
        // Dim over body text (owner, 2026-11-26), from the spot it rests on.
        const overProse = readOverProse(button, {
          left: actual.x - size.width / 2,
          right: actual.x + size.width / 2,
          top: actual.y - size.height / 2,
          bottom: actual.y + size.height / 2,
        });
        if (overProse) {
          if (button.dataset.overText !== "true") button.dataset.overText = "true";
        } else if (button.dataset.overText) {
          delete button.dataset.overText;
        }
        const restTuck =
          overProse &&
          !droppedHere.current &&
          ((window.matchMedia?.(ZEUS_NARROW_REST_QUERY).matches ?? false) ||
            (report.crowded &&
              !button.closest("dialog") &&
              (window.matchMedia?.(ZEUS_DOSSIER_REST_QUERY).matches ?? false) &&
              document.querySelector(ZEUS_DOSSIER_READING) !== null));
        if (restTuck) {
          const width = Math.max(1, window.innerWidth);
          const centre = Math.max(0, Math.min(width, actual.x));
          const side = centre >= width / 2 ? 1 : -1;
          const style = button.style as CSSStyleDeclaration | undefined;
          style?.setProperty?.("--zeus-tuck-x", `${(side > 0 ? width - centre : -centre).toFixed(1)}px`);
          style?.setProperty?.("--zeus-tuck-side", String(side));
          button.dataset.restTuck = "true";
          tuckedUntil.current = Number.POSITIVE_INFINITY;
        } else if (button.dataset.restTuck) {
          delete button.dataset.restTuck;
          if (button.dataset.scrolling !== "true") tuckedUntil.current = Date.now() + TUCK_SETTLE_MS;
        }
        return actual;
      };
      const travel = Math.hypot(
        safeCenter.x - (drawn.left + drawn.width / 2),
        safeCenter.y - (drawn.top + drawn.height / 2),
      );
      if (relocate && !dock && travel >= 2) {
        startFade(button, move, parked);
        return;
      }
      if (fading) endFade();
      if (!relocate && travel >= 2) {
        // A jump with no hand-off (arriving, a resize, a resume): hidden for
        // the frame it lands in, then lit where it rests, never drawn moving.
        startFade(button, move, true);
        return;
      }
      const actual = move();
      if (relocate && dock && !reducedGlide()) {
        startGlide(
          button,
          drawn.left + drawn.width / 2,
          drawn.top + drawn.height / 2,
          actual.x,
          actual.y,
        );
      }
    },
    [
      avoidCriticalControls,
      readBounds,
      getViewport,
      setVisualCenter,
      endGlide,
      endFade,
      startGlide,
      startFade,
      restingSize,
      untuckedRect,
    ],
  );

  const restoreGestureOrigin = useCallback(() => {
    buttonRef.current?.style.removeProperty("translate");
    dragGeometry.current = null;
    const viewport = getViewport();
    // Restore the displayed origin, not the expanded drag bounds or a new
    // collision candidate. Otherwise cancellation itself shifts the button.
    setVisualCenter(
      viewport.offsetLeft + gestureOrigin.current.x * viewport.width,
      viewport.offsetTop + gestureOrigin.current.y * viewport.height,
    );
    pendingPosition.current = { ...gestureOrigin.current };
  }, [getViewport, setVisualCenter]);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      if (activePointer.current == null) placeButton(position);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [placeButton, position]);

  useEffect(() => {
    const settleMs = isAndroidRenderer(navigator) ? 140 : 72;
    const phone = window.matchMedia?.(
      "(max-width: 760px), (max-height: 500px) and (pointer: coarse)",
    );
    let scrollRevealTimer: number | null = null;
    const revealAfterScroll = () => {
      if (scrollRevealTimer != null) window.clearTimeout(scrollRevealTimer);
      scrollRevealTimer = null;
      if (buttonRef.current) delete buttonRef.current.dataset.scrolling;
      // The slide back is still drawn for a moment. A narrow screen's rest
      // tuck (ZEUS_NARROW_REST_QUERY) stays drawn until a placement ends it.
      if (buttonRef.current?.dataset.restTuck === "true") return;
      if (tuckedUntil.current !== 0) tuckedUntil.current = Date.now() + TUCK_SETTLE_MS;
    };
    /* Which side edge is nearer, and how far the button's centre is from it:
       from the position it was last placed at, so a scroll reads no layout. */
    const aimTuck = (button: HTMLElement) => {
      const width = Math.max(1, window.innerWidth);
      const centre = Math.max(0, Math.min(width, pendingPosition.current.x * width));
      const side = centre >= width / 2 ? 1 : -1;
      const style = button.style as CSSStyleDeclaration | undefined;
      style?.setProperty?.("--zeus-tuck-x", `${(side > 0 ? width - centre : -centre).toFixed(1)}px`);
      style?.setProperty?.("--zeus-tuck-side", String(side));
      tuckedUntil.current = Number.POSITIVE_INFINITY;
    };
    let railPlacementPending = false;
    let placementSuspended = document.hidden;
    const railLocked = () => document.documentElement.getAttribute("data-rail-lock") !== null;
    const schedulePlacement = () => {
      if (placementSuspended || document.hidden) return;
      if (railLocked()) {
        railPlacementPending = true;
        return;
      }
      if (activePointer.current != null || placementFrame.current != null) return;
      railPlacementPending = false;
      placementFrame.current = window.requestAnimationFrame(() => {
        placementFrame.current = null;
        if (activePointer.current != null) return;
        if (placementSuspended || document.hidden) return;
        // The rail can acquire its lock after this frame was requested.
        if (railLocked()) {
          railPlacementPending = true;
          return;
        }
        placeButton(preferredPosition.current);
      });
    };
    // Rail dragging owns the moving controls. Reconcile their final geometry
    // once on release, rather than measuring every control during the gesture.
    const railObserver = new MutationObserver(() => {
      if (railPlacementPending && !railLocked()) schedulePlacement();
    });
    railObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-rail-lock"],
    });
    lookAgain.current = () => {
      glideNext.current = true;
      schedulePlacement();
    };
    const onScroll = () => {
      if ((activePointer.current != null && !held.current) || secretPress.current)
        cancelPointer.current();
      if (activePointer.current != null) {
        if (held.current) refreshDragViewport();
        return;
      }
      droppedHere.current = false;
      entranceSince.current = null;
      if (phone?.matches ?? window.innerWidth <= 760) {
        const button = buttonRef.current;
        if (button) {
          if (button.dataset.scrolling !== "true") aimTuck(button);
          button.dataset.scrolling = "true";
        }
        if (scrollRevealTimer != null) window.clearTimeout(scrollRevealTimer);
        scrollRevealTimer = window.setTimeout(revealAfterScroll, SCROLL_REVEAL_MS);
      }
      if (placementTimer.current != null) window.clearTimeout(placementTimer.current);
      // Collision checks read the geometry of every visible critical control.
      // Run that work once scrolling settles instead of on every scroll frame.
      placementTimer.current = window.setTimeout(() => {
        placementTimer.current = null;
        glideNext.current = true;
        schedulePlacement();
      }, settleMs);
    };
    /* Opening or closing a disclosure (a cast PROFILE, a Dream case) moves
       the page under the button without a scroll. toggle does not bubble,
       so it is caught on the way down; the wait covers an opening that
       animates its height. */
    const onLayoutChange = () => {
      if (activePointer.current != null) return;
      if (placementTimer.current != null) window.clearTimeout(placementTimer.current);
      placementTimer.current = window.setTimeout(
        () => {
          placementTimer.current = null;
          glideNext.current = true;
          schedulePlacement();
        },
        Math.max(settleMs, 220),
      );
    };
    // The new category buttons already accept taps. Free them on the next
    // frame, without waiting for a disclosure animation or a scroll.
    const onSearchRingChange = () => {
      if (activePointer.current != null || dockNext.current || buttonRef.current?.closest("dialog"))
        return;
      // Supersede a stale scroll/entrance check, including a timer due
      // before the next frame. Keep an already scheduled frame.
      if (placementTimer.current != null) window.clearTimeout(placementTimer.current);
      placementTimer.current = null;
      entranceSince.current = null;
      glideNext.current = false;
      schedulePlacement();
    };
    // A dossier dialog scrolls inside itself, not the window. Only a scroll
    // inside the dialog that holds the button counts; page rails do not.
    const onInnerScroll = (event: Event) => {
      const dialog = buttonRef.current?.closest("dialog");
      if (!dialog || event.target === dialog.ownerDocument) return;
      if (!dialog.contains(event.target as Node)) return;
      onScroll();
    };
    // A framed archive reports its words once its own scroll settles. A
    // report never cancels a press on the button (a tap in the archive can
    // land just before one); only an archive scroll lets words count again
    // over a spot the reader dropped the button on.
    const onFrameAvoid = (event: MessageEvent) => {
      const data = event.data as {
        type?: unknown;
        reason?: unknown;
        words?: unknown;
        controls?: unknown;
      } | null;
      if (!data || data.type !== FRAME_AVOID_MESSAGE || !event.source) return;
      const source = event.source;
      const frame = Array.from(document.querySelectorAll("iframe")).find(
        (candidate) => candidate.contentWindow === source,
      );
      if (!frame) return;
      frameAvoid.set(source, {
        words: readFrameBoxes(data.words),
        controls: readFrameBoxes(data.controls),
      });
      if (activePointer.current != null) return;
      if (data.reason === "scroll") droppedHere.current = false;
      schedulePlacement();
    };
    // Crossing this CSS breakpoint changes the footprint from 60 to 72px.
    // Even a first resize (normally treated as toolbar scroll) must move
    // the default World button before the new disc covers the poster.
    const compactLandscape = window.matchMedia?.("(max-height: 500px) and (orientation: landscape)");
    const onWorldButtonResize = () => {
      if (
        activePointer.current != null || preferredPosition.current !== DEFAULT_POSITION ||
        !document.getElementById?.("poster-stage") || buttonRef.current?.closest("dialog")
      ) return;
      stepAway.current = null;
      glideNext.current = false;
      schedulePlacement();
    };
    const significantResize = createViewportResizeFilter();
    const onResize = () => {
      if (dragGeometry.current) {
        const before = dragGeometry.current.viewport;
        const after = getViewport();
        if (
          Math.abs(after.width - before.width) >= 1 ||
          Math.abs(after.height - before.height) >= 160
        ) {
          cancelPointer.current();
        }
      }
      // A URL bar collapsing mid-scroll only re-clamps once the gesture settles.
      if (!significantResize()) {
        onScroll();
        return;
      }
      // Rotation, split view or a keyboard changes the cached drag bounds.
      // Cancel the gesture before the next sample can use obsolete geometry.
      revealAfterScroll();
      cancelPointer.current();
      stepAway.current = null;
      if (placementTimer.current != null) {
        window.clearTimeout(placementTimer.current);
        placementTimer.current = null;
      }
      schedulePlacement();
    };
    // Home Screen apps can resume with a different split-view, keyboard or
    // viewport without delivering a resize while suspended. Reconcile once
    // on return, without persisting this temporary safety placement.
    const onResume = () => {
      if (document.hidden) return;
      placementSuspended = false;
      revealAfterScroll();
      cancelPointer.current();
      cancelPlacement();
      stepAway.current = null;
      glideNext.current = false;
      schedulePlacement();
    };
    const onVisibility = () => {
      if (document.hidden) {
        placementSuspended = true;
        railPlacementPending = false;
        revealAfterScroll();
        cancelPlacement();
      } else onResume();
    };
    const onSuspend = () => {
      placementSuspended = true;
      railPlacementPending = false;
      revealAfterScroll();
      cancelPlacement();
    };
    // A phone reserves the end of its search footer for the undragged
    // button. Move its hit target with the footer, before the reader can tap
    // a newly exposed result. A free button still settles with the sheet.
    const dockSheet = buttonRef.current?.closest("dialog");
    const dockBand = dockSheet?.querySelector(ZEUS_DOCK_SELECTOR);
    let dockTimer: number | null = null;
    const followDock = () => {
      if (dockTimer != null) window.clearTimeout(dockTimer);
      dockTimer = null;
      if (activePointer.current != null) return;
      const ownedPhoneDock = () =>
        preferredPosition.current === arrivedAt.current && window.innerWidth <= 640;
      if (ownedPhoneDock()) {
        glideNext.current = false;
        if (railLocked()) schedulePlacement();
        else if (!placementSuspended && !document.hidden) {
          // ResizeObserver runs before paint. Scheduling another frame leaves
          // the old button over the newly exposed results for one frame.
          placeButton(preferredPosition.current);
        }
      }
      // The entrance also moves the band by transform, which does not resize it.
      // Reconcile its position after the initial movement.
      dockTimer = window.setTimeout(() => {
        dockTimer = null;
        if (activePointer.current != null) return;
        glideNext.current = !ownedPhoneDock();
        schedulePlacement();
      }, 280);
    };
    const dockObserver =
      dockBand && typeof ResizeObserver === "function"
        ? new ResizeObserver(followDock)
        : null;
    if (dockSheet) dockObserver?.observe(dockSheet);
    if (dockBand) dockObserver?.observe(dockBand);
    /* 2026-10-31 QA: a page whose controls lay out after the first placement
       (/gallery's preview filmstrip, on a busy phone) left the button on them
       until the reader scrolled. While the page is arriving, a change in its
       height looks again once it settles; then the observer goes (no timer:
       the first change after the window disconnects it). */
    let arrivalSeen = false;
    const arrivalStart = Date.now();
    const arrivalObserver =
      typeof ResizeObserver === "function"
        ? new ResizeObserver((_entries, observer) => {
            if (Date.now() - arrivalStart > ZEUS_ARRIVAL_MS) {
              observer.disconnect();
              return;
            }
            if (!arrivalSeen) {
              arrivalSeen = true;
              return;
            }
            onLayoutChange();
          })
        : null;
    arrivalObserver?.observe(document.body);
    // Both the iPad and landscape iPhone launchers move when their root flags change.
    // Waiting for scroll-settle and then gliding would leave this higher-z
    // button over the new menu target. Reconcile only that footprint change,
    // in the mutation microtask, without changing the reader's saved spot.
    const root = document.documentElement;
    const readCompactMenuFootprint = () => {
      if (root.getAttribute("data-phone-landscape-hidden") === "true") return "phone-landscape";
      return root.getAttribute("data-ipad-menu") === "compact" &&
        root.getAttribute("data-ipad-menu-scrolled") === "true"
        ? (root.getAttribute("data-viewport-chrome") ?? "")
        : "";
    };
    let compactMenuFootprint = readCompactMenuFootprint();
    const reconcileCompactMenu = () => {
      const nextFootprint = readCompactMenuFootprint();
      if (nextFootprint === compactMenuFootprint) return;
      compactMenuFootprint = nextFootprint;
      // An active drag owns its position; its existing release placement
      // already avoids critical controls, including the menu opener.
      if (activePointer.current != null) return;
      cancelPlacement();
      glideNext.current = false;
      if (railLocked() || placementSuspended || document.hidden) schedulePlacement();
      else placeButton(preferredPosition.current);
    };
    const compactMenuObserver = new MutationObserver(reconcileCompactMenu);
    compactMenuObserver.observe(root, {
      attributes: true,
      attributeFilter: [
        "data-ipad-menu",
        "data-ipad-menu-scrolled",
        "data-viewport-chrome",
        "data-phone-landscape-hidden",
      ],
    });
    compactLandscape?.addEventListener?.("change", onWorldButtonResize);
    window.addEventListener("resize", onResize, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("message", onFrameAvoid);
    window.addEventListener("orientationchange", onResize, { passive: true });
    window.addEventListener("pageshow", onResume, { passive: true });
    window.addEventListener("pagehide", onSuspend, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);
    window.visualViewport?.addEventListener("resize", onResize, { passive: true });
    window.visualViewport?.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("toggle", onLayoutChange, { capture: true, passive: true });
    document.addEventListener(ZEUS_SURFACE_EVENT, onLayoutChange);
    document.addEventListener(ZEUS_SEARCH_RING_EVENT, onSearchRingChange);
    document.addEventListener("scroll", onInnerScroll, { capture: true, passive: true });
    return () => {
      placementSuspended = true;
      railPlacementPending = false;
      railObserver.disconnect();
      compactMenuObserver.disconnect();
      dockObserver?.disconnect();
      arrivalObserver?.disconnect();
      if (dockTimer != null) window.clearTimeout(dockTimer);
      revealAfterScroll();
      lookAgain.current = () => {};
      document.removeEventListener("toggle", onLayoutChange, { capture: true });
      document.removeEventListener(ZEUS_SURFACE_EVENT, onLayoutChange);
      document.removeEventListener(ZEUS_SEARCH_RING_EVENT, onSearchRingChange);
      document.removeEventListener("scroll", onInnerScroll, { capture: true });
      compactLandscape?.removeEventListener?.("change", onWorldButtonResize);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("message", onFrameAvoid);
      window.removeEventListener("orientationchange", onResize);
      window.removeEventListener("pageshow", onResume);
      window.removeEventListener("pagehide", onSuspend);
      document.removeEventListener("visibilitychange", onVisibility);
      window.visualViewport?.removeEventListener("resize", onResize);
      window.visualViewport?.removeEventListener("scroll", onScroll);
      if (placementTimer.current != null) window.clearTimeout(placementTimer.current);
      placementTimer.current = null;
      if (placementFrame.current != null) window.cancelAnimationFrame(placementFrame.current);
      placementFrame.current = null;
    };
  }, [placeButton, getViewport, refreshDragViewport, cancelPlacement]);

  /* A permanent non-passive window touchmove listener makes every page scroll
     wait for the main thread. Install it only while a held drag owns the
     finger; the button is re-portalled into dialogs, so it is not bound to the
     current button node either. */
  const touchGuardArmed = useRef(false);
  const preventHeldTouchScroll = useCallback((event: TouchEvent) => {
    if (event.touches.length > 1) {
      cancelPointer.current();
      return;
    }
    if (held.current && activePointer.current != null && event.cancelable) {
      event.preventDefault();
    }
  }, []);
  const disarmTouchGuard = useCallback(() => {
    if (!touchGuardArmed.current) return;
    touchGuardArmed.current = false;
    window.removeEventListener("touchmove", preventHeldTouchScroll, { capture: true });
  }, [preventHeldTouchScroll]);
  const armTouchGuard = useCallback(() => {
    if (touchGuardArmed.current) return;
    touchGuardArmed.current = true;
    window.addEventListener("touchmove", preventHeldTouchScroll, {
      passive: false,
      capture: true,
    });
  }, [preventHeldTouchScroll]);

  /* WebKit decides when a touch begins whether its moves can be cancelled,
     and a window listener added mid-gesture may come too late. The button
     keeps its own non-passive listener (only this small target is affected);
     it re-binds whenever the button is re-portalled, because that remounts it. */
  useEffect(() => {
    const button = buttonRef.current;
    if (!button) return;
    button.addEventListener("touchmove", preventHeldTouchScroll, { passive: false });
    return () => button.removeEventListener("touchmove", preventHeldTouchScroll);
  }, [preventHeldTouchScroll]);

  useEffect(
    () => () => {
      clearHoldTimer();
      cancelDragFrame();
      cancelPlacement();
      disarmTouchGuard();
      endGlide();
      endFade();
    },
    [clearHoldTimer, cancelDragFrame, cancelPlacement, disarmTouchGuard, endGlide, endFade],
  );

  /* Pointer capture is not guaranteed in Samsung Internet or embedded
     WebViews. If the finger leaves the button, terminate the pending long
     press at the window boundary so the document-wide touch guard cannot be
     stranded. Normal pointerup reaches the React handler first and makes this
     fallback a no-op. */
  useEffect(() => {
    const cancelDanglingPointer = (event?: PointerEvent) => {
      if (secretPress.current && (!event || event.pointerId === secretPress.current.id)) {
        secretPress.current = null;
        onSecretReset?.();
      }
      if (activePointer.current == null || (event && event.pointerId !== activePointer.current))
        return;
      const button = buttonRef.current;
      const pointerId = activePointer.current;
      const wasHeld = held.current;
      clearHoldTimer();
      cancelDragFrame();
      activePointer.current = null;
      held.current = false;
      dragVelocity.current = null;
      disarmTouchGuard();
      moved.current = true;
      if (button) {
        delete button.dataset.edgeSnap;
        button.dataset.dragging = "false";
        button.setAttribute("aria-grabbed", "false");
        if (wasHeld) restoreGestureOrigin();
        try {
          if (button.hasPointerCapture(pointerId)) button.releasePointerCapture(pointerId);
        } catch {
          /* Native gesture takeover already released capture. */
        }
      }
    };
    const cancelOnBlur = () => cancelDanglingPointer();
    const cancelWhenHidden = () => {
      if (document.hidden) cancelDanglingPointer();
    };
    // Another finger belongs to native pinch/scroll immediately; do not
    // leave the first finger's pending hold armed until its next movement.
    const cancelOnAnotherPointer = (event: PointerEvent) => {
      if (
        (activePointer.current != null || secretPress.current) &&
        event.pointerId !== (activePointer.current ?? secretPress.current?.id) &&
        (event.pointerType !== "mouse" || (event.isPrimary && event.button === 0))
      ) {
        cancelDanglingPointer();
      }
    };
    window.addEventListener("pointerdown", cancelOnAnotherPointer, {
      capture: true,
      passive: true,
    });
    window.addEventListener("pointerup", cancelDanglingPointer);
    window.addEventListener("pointercancel", cancelDanglingPointer);
    window.addEventListener("blur", cancelOnBlur);
    window.addEventListener("pagehide", cancelOnBlur);
    document.addEventListener("visibilitychange", cancelWhenHidden);
    cancelPointer.current = cancelOnBlur;
    return () => {
      window.removeEventListener("pointerdown", cancelOnAnotherPointer, { capture: true });
      window.removeEventListener("pointerup", cancelDanglingPointer);
      window.removeEventListener("pointercancel", cancelDanglingPointer);
      window.removeEventListener("blur", cancelOnBlur);
      window.removeEventListener("pagehide", cancelOnBlur);
      document.removeEventListener("visibilitychange", cancelWhenHidden);
      cancelPointer.current = () => {};
    };
  }, [clearHoldTimer, cancelDragFrame, disarmTouchGuard, restoreGestureOrigin, onSecretReset]);

  const moveToPointer = (clientX: number, clientY: number) => {
    const button = buttonRef.current;
    const geometry = dragGeometry.current;
    if (!button || !geometry) return;
    const next = getZeusDragPosition(geometry, clientX, clientY);
    // Individual translate composes with the existing press/return scale.
    // Unlike left/top + getBoundingClientRect, it does not relayout each frame.
    button.style.translate = `${next.translate.x}px ${next.translate.y}px`;
    pendingPosition.current = next.normalized;
    // The MOVE tag rides above the finger, or below it at the top edge.
    const side = next.center.y - geometry.bounds.minY < 40 ? "below" : "above";
    if (button.dataset.moveTag !== side) button.dataset.moveTag = side;
    const nearEdge =
      next.center.x - geometry.bounds.minX < EDGE_SNAP_PX ||
      geometry.bounds.maxX - next.center.x < EDGE_SNAP_PX;
    if (nearEdge) {
      if (button.dataset.edgeSnap !== "true") button.dataset.edgeSnap = "true";
    } else if (button.dataset.edgeSnap) {
      delete button.dataset.edgeSnap;
    }
  };

  /* A drop close to a side edge docks on it, so a spot meant for the edge
     does not end up a few pixels short of it. A directional flick toward a
     side rail extends the magnetic capture reach; a drop elsewhere stays. */
  const dockToEdge = (
    button: HTMLElement,
    spot: ZeusButtonPosition,
    releaseX?: number,
    releaseAt?: number,
  ) => {
    const viewport = getViewport();
    const bounds = readBounds(viewport, restingSize(button));
    const x = viewport.offsetLeft + spot.x * viewport.width;
    const sample = dragVelocity.current;
    let vx = 0;
    if (sample && releaseX != null && releaseAt != null && Number.isFinite(releaseAt)) {
      const anchorAt = releaseAt - sample.at >= 8 ? sample.at : sample.prevAt;
      const anchorX = releaseAt - sample.at >= 8 ? sample.x : sample.prevX;
      const dt = releaseAt - anchorAt;
      if (dt > 0 && dt <= 140) vx = (releaseX - anchorX) / dt;
    }
    const leftSnapPx = vx < -EDGE_FLICK_PX_PER_MS ? EDGE_SNAP_FLICK_PX : EDGE_SNAP_PX;
    const rightSnapPx = vx > EDGE_FLICK_PX_PER_MS ? EDGE_SNAP_FLICK_PX : EDGE_SNAP_PX;
    let dockX: number | null = null;
    if (x - bounds.minX < leftSnapPx) dockX = bounds.minX;
    else if (bounds.maxX - x < rightSnapPx) dockX = bounds.maxX;
    if (dockX == null || Math.abs(dockX - x) < 1) return null;
    return { x: (dockX - viewport.offsetLeft) / viewport.width, y: spot.y };
  };

  const finishPointer = (event: ReactPointerEvent<HTMLButtonElement>, cancelled = false) => {
    if (cancelled && secretPress.current?.id === event.pointerId) {
      secretPress.current = null;
      onSecretReset?.();
    }
    if (activePointer.current !== event.pointerId) return;
    clearHoldTimer();
    cancelDragFrame();
    const wasHeld = held.current;
    activePointer.current = null;
    if (wasHeld && !cancelled) {
      droppedHere.current = true;
      refreshDragViewport();
      moveToPointer(event.clientX, event.clientY);
      event.currentTarget.style.removeProperty("translate");
      dragGeometry.current = null;
      const viewport = getViewport();
      setVisualCenter(
        viewport.offsetLeft + pendingPosition.current.x * viewport.width,
        viewport.offsetTop + pendingPosition.current.y * viewport.height,
      );
      const docked = dockToEdge(
        event.currentTarget,
        pendingPosition.current,
        event.clientX,
        event.timeStamp,
      );
      if (docked) {
        // The saved spot is the edge; the placement that follows glides there.
        glideNext.current = true;
        dockNext.current = true;
        pendingPosition.current = docked;
      }
      onPositionChange(pendingPosition.current);
      // A touch drop may move/dock the button before WebKit hit-tests its
      // compatibility click. Never let that click activate the card below.
      if (event.pointerType !== "mouse") guardTapThrough();
    } else if (wasHeld && cancelled) {
      restoreGestureOrigin();
    }
    dragVelocity.current = null;
    held.current = false;
    disarmTouchGuard();
    delete event.currentTarget.dataset.edgeSnap;
    event.currentTarget.dataset.dragging = "false";
    event.currentTarget.setAttribute("aria-grabbed", "false");
    try {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    } catch {
      /* Pointer capture may already be released by the browser. */
    }
    const releaseDistance = Math.hypot(
      event.clientX - start.current.x,
      event.clientY - start.current.y,
    );
    // A hold let go before the drag took over is an abandoned move, not a tap.
    const abandonedHold =
      event.pointerType !== "mouse" && event.timeStamp - pressStartedAt.current > TAP_MAX_MS;
    if (
      !cancelled &&
      !wasHeld &&
      !moved.current &&
      !abandonedHold &&
      releaseDistance <= MOVE_TOLERANCE
    ) {
      clearHoldTimer();
      activePointer.current = null;
      held.current = false;
      // data-navigating turns pointer-events off before the touch's click is
      // hit-tested, so that click would open the card beneath. A mouse click
      // still targets the pressed button.
      if (event.pointerType !== "mouse") guardTapThrough();
      void onNavigate();
    }
  };

  return (
    <button
      ref={buttonRef}
      type="button"
      className="zeus-button ciel-button"
      data-navigation-character="ciel"
      data-dragging="false"
      data-navigating={String(navigating)}
      data-return-loading={String(returnImage)}
      data-menu-open={String(sideMenuOpen)}
      data-secret-armed={String(secretArmed)}
      data-secret-awakening={String(secretAwakening)}
      aria-grabbed="false"
      aria-busy={navigating}
      aria-label={
        secretAwakening
          ? "シエルボタン。演出を終了"
          : "シエルボタン。押すとトップへ戻り、長押しすると移動できます"
      }
      onPointerDownCapture={(event) => {
        if (
          !onSecretTap ||
          !event.isPrimary ||
          (event.pointerType === "mouse" && event.button !== 0)
        ) {
          secretPress.current = null;
          onSecretReset?.();
          return;
        }
        secretPress.current = {
          id: event.pointerId,
          x: event.clientX,
          y: event.clientY,
          at: event.timeStamp,
        };
      }}
      onPointerMoveCapture={(event) => {
        const press = secretPress.current;
        if (
          press &&
          Math.hypot(event.clientX - press.x, event.clientY - press.y) > MOVE_TOLERANCE
        ) {
          secretPress.current = null;
          onSecretReset?.();
        }
      }}
      onPointerUpCapture={(event) => {
        const press = secretPress.current;
        secretPress.current = null;
        if (!press || !onSecretTap) return;
        if (
          press.id !== event.pointerId ||
          held.current ||
          event.timeStamp - press.at > TAP_MAX_MS ||
          Math.hypot(event.clientX - press.x, event.clientY - press.y) > MOVE_TOLERANCE
        ) {
          onSecretReset?.();
          return;
        }
        const rect = event.currentTarget.getBoundingClientRect();
        // Busy taps have no ordinary gesture handler. Still swallow their
        // compatibility clicks if the tenth tap removes this button.
        if (navigating && event.pointerType !== "mouse") guardTapThrough();
        onSecretTap({
          x: (rect.left + rect.width / 2) / Math.max(1, window.innerWidth),
          y: (rect.top + rect.height / 2) / Math.max(1, window.innerHeight),
        });
      }}
      onPointerCancelCapture={() => {
        secretPress.current = null;
        onSecretReset?.();
      }}
      onPointerDown={(event) => {
        if (navigating) return;
        if (!event.isPrimary || (event.pointerType === "mouse" && event.button !== 0)) return;
        if (activePointer.current != null) return;
        const target = event.currentTarget;
        cancelPlacement();
        cancelDragFrame();
        // Freeze a relocation where it is actually drawn. Landing it at its
        // destination first made an iPad-sized dodge jump out from under the
        // finger before the hold even began.
        const glidingRect =
          target.dataset.relocating === "true" ? untuckedRect(target) : null;
        endGlide();
        // A hand-off still fading out stays where it is (its move is dropped).
        endFade();
        if (glidingRect) {
          const frozen = setVisualCenter(
            glidingRect.left + glidingRect.width / 2,
            glidingRect.top + glidingRect.height / 2,
          );
          const viewport = getViewport();
          pendingPosition.current = {
            x: (frozen.x - viewport.offsetLeft) / viewport.width,
            y: (frozen.y - viewport.offsetTop) / viewport.height,
          };
        }
        gestureOrigin.current = { ...pendingPosition.current };
        pressStartedAt.current = event.timeStamp;
        activePointer.current = event.pointerId;
        start.current = { x: event.clientX, y: event.clientY };
        latestPointer.current = { x: event.clientX, y: event.clientY };
        const rect = untuckedRect(event.currentTarget);
        grabOffset.current = {
          x: event.clientX - (rect.left + rect.width / 2),
          y: event.clientY - (rect.top + rect.height / 2),
        };
        moved.current = false;
        held.current = false;
        clearHoldTimer();
        dragVelocity.current = Number.isFinite(event.timeStamp)
          ? {
              x: event.clientX,
              at: event.timeStamp,
              prevX: event.clientX,
              prevAt: event.timeStamp,
            }
          : null;
        holdTimer.current = window.setTimeout(activateHold, LONG_PRESS_MS);
        holdActivate.current = activateHold;
        target.dataset.pressing = "true";
        // Past a tap's length the hold starts filling in (styles), so the
        // wait before the drag reads as progress, not as nothing happening.
        cueTimer.current = window.setTimeout(() => {
          cueTimer.current = null;
          if (activePointer.current === event.pointerId && !held.current) {
            delete target.dataset.pressing;
            target.dataset.holding = "true";
          }
        }, HOLD_CUE_MS);
        function activateHold() {
          if (activePointer.current !== event.pointerId) return;
          if (holdTimer.current != null) window.clearTimeout(holdTimer.current);
          holdTimer.current = null;
          holdActivate.current = null;
          const rect = untuckedRect(target);
          const viewport = getViewport();
          const parent = target.offsetParent;
          const scale = { x: 1, y: 1 };
          if (parent instanceof HTMLElement) {
            const parentRect = parent.getBoundingClientRect();
            if (parent.offsetWidth > 0) scale.x = parentRect.width / parent.offsetWidth || 1;
            if (parent.offsetHeight > 0) scale.y = parentRect.height / parent.offsetHeight || 1;
          }
          dragGeometry.current = {
            origin: { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 },
            grab: { ...grabOffset.current },
            // Reserve the expanded hold size before its scale transition starts.
            bounds: readBounds(viewport, {
              width: rect.width * 1.075,
              height: rect.height * 1.075,
            }),
            scale,
            viewport,
          };
          held.current = true;
          armTouchGuard();
          delete target.dataset.pressing;
          delete target.dataset.holding;
          target.dataset.dragging = "true";
          target.setAttribute("aria-grabbed", "true");
          // A short tick where the platform has one (Android); iOS has none.
          try {
            if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(10);
          } catch {
            /* Vibration is optional. */
          }
          try {
            target.setPointerCapture(event.pointerId);
          } catch {
            /* The document-wide guards still terminate an uncaptured drag. */
          }
          moveToPointer(latestPointer.current.x, latestPointer.current.y);
        }
      }}
      onPointerMove={(event) => {
        if (activePointer.current !== event.pointerId) return;
        latestPointer.current = { x: event.clientX, y: event.clientY };
        const distance = Math.hypot(
          event.clientX - start.current.x,
          event.clientY - start.current.y,
        );
        if (!held.current) {
          // A mouse drag cannot be a page scroll, so it moves the button at
          // once instead of waiting out the hold.
          if (distance > MOVE_TOLERANCE && event.pointerType === "mouse" && holdActivate.current) {
            const activate = holdActivate.current;
            clearHoldTimer();
            activate();
            return;
          }
          if (distance > MOVE_TOLERANCE) {
            moved.current = true;
            clearHoldTimer();
            activePointer.current = null;
            try {
              if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                event.currentTarget.releasePointerCapture(event.pointerId);
              }
            } catch {
              /* Native scrolling may already have released capture. */
            }
          }
          return;
        }
        event.preventDefault();
        if (Number.isFinite(event.timeStamp)) {
          const sample = dragVelocity.current;
          if (!sample) {
            dragVelocity.current = {
              x: event.clientX,
              at: event.timeStamp,
              prevX: event.clientX,
              prevAt: event.timeStamp,
            };
          } else if (event.timeStamp - sample.at >= 16) {
            dragVelocity.current = {
              x: event.clientX,
              at: event.timeStamp,
              prevX: sample.x,
              prevAt: sample.at,
            };
          } else {
            dragVelocity.current = { ...sample, x: event.clientX, at: event.timeStamp };
          }
        }
        if (dragFrame.current == null) {
          dragFrame.current = window.requestAnimationFrame(() => {
            dragFrame.current = null;
            if (held.current && activePointer.current != null) {
              moveToPointer(latestPointer.current.x, latestPointer.current.y);
            }
          });
        }
      }}
      onPointerUp={(event) => finishPointer(event)}
      onPointerCancel={(event) => finishPointer(event, true)}
      onLostPointerCapture={(event) => finishPointer(event, true)}
      onClick={(event) => {
        event.preventDefault();
        if (event.detail === 0) {
          if (onSecretTap) {
            const rect = event.currentTarget.getBoundingClientRect();
            onSecretTap({
              x: (rect.left + rect.width / 2) / Math.max(1, window.innerWidth),
              y: (rect.top + rect.height / 2) / Math.max(1, window.innerHeight),
            });
          }
          void onNavigate();
        }
      }}
      onContextMenu={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        if (event.repeat && (event.key === "Enter" || event.key === " ")) event.preventDefault();
        if (event.key === "Escape" && secretAwakening) {
          event.preventDefault();
          onSecretClose?.();
        }
        if (event.key === "Escape" && (activePointer.current != null || secretPress.current)) {
          event.preventDefault();
          cancelPointer.current();
        }
      }}
      onDragStart={(event) => event.preventDefault()}
    >
      <span className="zeus-button-aura" aria-hidden="true" />
      <span className="zeus-button-secret-hit" aria-hidden="true" />
      {secretAwakening ? (
        <img
          className="zeus-button-secret-image"
          src="/ciel-inferno-20261019/ciel-216.webp"
          width={216}
          height={216}
          alt=""
          decoding="async"
          draggable={false}
        />
      ) : null}
      <img
        className="zeus-button-image is-default"
        src="/ciel-button-20261018-360.webp"
        srcSet={CIEL_BUTTON_SRCSET}
        sizes={CIEL_BUTTON_SIZES}
        width={360}
        height={360}
        alt=""
        decoding="async"
        fetchPriority="low"
        draggable={false}
      />
      <img
        className="zeus-button-image is-returning"
        src="/ciel-button-20261018-360.webp"
        srcSet={CIEL_BUTTON_SRCSET}
        sizes={CIEL_BUTTON_SIZES}
        width={360}
        height={360}
        alt=""
        loading="eager"
        decoding="async"
        fetchPriority="low"
        draggable={false}
      />
      <span className="zeus-button-move" aria-hidden="true">
        MOVE
      </span>
    </button>
  );
}
