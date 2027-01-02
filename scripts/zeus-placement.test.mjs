import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

/* 2026-09-29: the Zeus button keeps off the cast wall's PROFILE rows and the
   other new World and page controls, tries its own side before the far side,
   glides instead of jumping, holds a step for a settle, re-places on a
   disclosure toggle and on a dialog's own scroll, and shows the hold filling
   in (src/components/zeus-button.tsx, src/styles-chrome-elevation.css). */

const read = (path) =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf8").replaceAll("\r\n", "\n");
const zeus = read("src/components/zeus-button.tsx");
const chrome = read("src/styles-chrome-elevation.css");

test("disclosure rows and the new controls are stepped off as whole boxes", () => {
  const avoid = zeus.slice(zeus.indexOf("const ZEUS_AVOID_SELECTOR"), zeus.indexOf('].join(",")'));
  for (const selector of [
    '".wa-profile > summary"',
    '".wa-doc > summary"',
    '".dream-story-case > summary"',
    // 2026-09-30: Dream's phone PROFILE switch.
    '".dream-roster-switch"',
    '".dream-roster-toolbar :is(button, select)"',
    // 2026-10-02 Track D: the Dream archive's revealed fold rows (dreamx/d-ui).
    "'[data-dream-visible=\"true\"] .dream-archive-fold > summary'",
    '".wa-open"',
    '".wa-contents a"',
    '".dream-section-fold > summary > i"',
    '".dream-section-fold-return"',
    '".wa-episode-chevron"',
    '".wr-record-index a"',
    '".wa-episode-index-return"',
    '".dream-contents a"',
    '".wa-quote-rail"',
    '".wa-quote-controls"',
    "'.rider-tabs [role=\"tab\"]'",
    "'.rxs-stage-tabs [role=\"tab\"]'",
    // 2026-10-02: Rexonance's P14 baseline pills and readout (rx-audit O3).
    '".rxs-p14-range-labels button"',
    '".rxs-p14-comparator output"',
    "'.saga-cinema .gallery-dialog[open] .gallery-dots > button'",
    "'.saga-cinema .gallery-dialog[open] .gallery-arrow'",
    "'.saga-cinema .gallery-dialog[open] .gallery-bottom > a'",
    '".exd-stage .exd-canvas-16x9"',
    '".exd-mini-pill"',
    '".exd-range-bar input"',
    '".dossier-reader-links a"',
    '".hero-actions .primary-action"',
  ]) {
    assert.ok(avoid.includes(selector), selector);
  }
  // RE DIVE's 六詠 (and its 欠番 tags) were removed on 2026-11-30.
  assert.ok(!avoid.includes("is-vacant"), "no rule for the removed 欠番 plates");
  // A control taller than most of the screen would pin the button home.
  assert.match(
    zeus,
    /if \(controlRect\.height > viewport\.height \* ZEUS_AVOID_MAX_HEIGHT\) return false;/,
  );
  // Inside a dialog only its own controls count, like its words.
  assert.match(zeus, /const controlRoot: ParentNode = button\.closest\("dialog"\) \?\? document;/);
  // 2026-10-17 round 4: the P14 read-outs count as words at every size (their
  // forged figures are 21px below 390px, under the 24px display floor).
  const words = zeus.slice(
    zeus.indexOf("const ZEUS_AVOID_TEXT_SELECTOR"),
    zeus.indexOf("const ZEUS_DISPLAY_TEXT_SELECTOR"),
  );
  for (const selector of ['".rxs-p14-values strong"', '".rxs-p14-values b"']) {
    assert.ok(words.includes(selector), selector);
  }
});

test("its own side first; the far rows only when clear; the fallback weighs distance", () => {
  const at = (candidate) => zeus.indexOf(candidate);
  const down = at("{ x: preferred.x, y: preferred.y + lift },");
  const flip = at("{ x: mirrorX, y: preferred.y },");
  const up3 = at("{ x: preferred.x, y: preferred.y - lift * 3 },");
  assert.ok(down > 0 && flip > down, "the flip comes after the same-side steps");
  assert.ok(up3 > flip, "a third step up (mid-screen) comes after the flip");
  const list = zeus.slice(at("const candidates = ["), at("].map((candidate) => clampZeusCenter"));
  assert.equal(list.match(/\{ x: /g)?.length, 11, "preferred plus eleven steps");
  assert.match(zeus, /const ZEUS_NEAR_CANDIDATES = 10;/);
  assert.match(zeus, /if \(index >= ZEUS_NEAR_CANDIDATES\) continue;/);
  assert.match(zeus, /ZEUS_FALLBACK_DISTANCE_WEIGHT \*\s*Math\.hypot\(candidate\.x - preferred\.x/);
  // A fixed top bar is off limits to the steps, not to the reader's spot.
  assert.match(zeus, /index > 0 && topBar !== null && meetsAny\(candidateRect, \[topBar\]\)/);
});

test("a clear step stays put until meaningful scrolling or a real obstruction", () => {
  assert.match(zeus, /if \(shownClear && !movedOn\) return shown;/);
  assert.match(
    zeus,
    /Math\.abs\(scroller\.scrollTop - away\.scrollTop\) > viewport\.height \* 0\.6/,
  );
  assert.doesNotMatch(zeus, /ZEUS_STEP_RECHECK_MS|clearSettles/);
});

test("a step the viewport no longer holds is not kept after a rotation", () => {
  // The first resize a page sees only sets the filter's baseline, so a
  // rotation can arrive as a minor resize that keeps stepAway.
  assert.match(zeus, /const shownClamped = clampZeusCenter\(shown\.x, shown\.y, bounds\);/);
  assert.match(zeus, /away && shownInView && Math\.hypot\(shown\.x - preferred\.x/);
});

test("a page-wide flip waits for the third step up; edge docks clamp on the resting size", () => {
  assert.match(zeus, /const ZEUS_FLIP_MAX_PX = 480;/);
  assert.match(
    zeus,
    /if \(Math\.abs\(mirrorX - preferred\.x\) > ZEUS_FLIP_MAX_PX\) \{[\s\S]*?candidates\.splice\(4, 0, \.\.\.candidates\.splice\(8, 1\)\);/,
  );
  assert.match(zeus, /readBounds\(viewport, restingSize\(button\)\)/);
});

test("disclosures and dialog scrolls re-place it, through passive listeners", () => {
  assert.match(
    zeus,
    /document\.addEventListener\("toggle", onLayoutChange, \{ capture: true, passive: true \}\)/,
  );
  assert.match(
    zeus,
    /document\.addEventListener\("scroll", onInnerScroll, \{ capture: true, passive: true \}\)/,
  );
  assert.match(
    zeus,
    /document\.removeEventListener\("toggle", onLayoutChange, \{ capture: true \}\)/,
  );
  assert.match(
    zeus,
    /document\.removeEventListener\("scroll", onInnerScroll, \{ capture: true \}\)/,
  );
  // Page rails never trigger the work; only the button's own dialog.
  assert.match(zeus, /if \(!dialog\.contains\(event\.target as Node\)\) return;\s*onScroll\(\);/);
});

test("placements glide on translate, gated by reduced motion and economy", () => {
  assert.match(
    zeus,
    /button\.dataset\.relocating = "true";\s*button\.style\.translate = "0px 0px";/,
  );
  assert.match(
    zeus,
    /delete button\.dataset\.relocating;\s*button\.style\.removeProperty\("translate"\);/,
  );
  const gated = chrome.slice(
    chrome.indexOf(
      '@media (prefers-reduced-motion: no-preference) {\n  html:not([data-world-effects="economy"]) body .zeus-button-aura::before',
    ),
  );
  assert.match(
    gated,
    /html:not\(\[data-world-effects="economy"\]\) body \.zeus-button\[data-relocating="true"\] \{\s*transition: translate 0\.22s/,
  );
  // Only the settle, toggle and dock paths glide; never the drag itself.
  assert.doesNotMatch(
    zeus.slice(zeus.indexOf("const finishPointer"), zeus.indexOf("return (\n    <button")),
    /startGlide\(/,
  );
});

test("the hold fills in, MOVE rides above the finger, landscape takes the phone size", () => {
  assert.match(
    chrome,
    /\.zeus-button:is\(\[data-holding="true"\], \[data-dragging="true"\]\) \.zeus-button-aura::before \{\s*clip-path: inset\(0 0 0 0\);/,
  );
  assert.match(
    chrome,
    /\.zeus-button\[data-dragging="true"\] \.zeus-button-move \{\s*top: auto;\s*bottom: calc\(100% \+ 12px\);/,
  );
  assert.match(chrome, /\.zeus-button\[data-dragging="true"\] \{\s*contain: layout style;/);
  assert.match(
    chrome,
    /@media \(max-height: 500px\) and \(orientation: landscape\) \{\s*html body \.zeus-button \{\s*--zeus-button-size: 60px;/,
  );
  const forced = chrome.slice(chrome.lastIndexOf("@media (forced-colors: active)"));
  assert.match(
    forced,
    /\.zeus-button-aura::before \{\s*border-color: Highlight;\s*background: none;/,
  );
  assert.match(zeus, /const HOLD_CUE_MS = 160;/);
  // 2026-09-29 review: 320 left a 320-420ms touch press doing nothing; a
  // slow tap now counts up to 380, and a mouse click always counts.
  assert.match(zeus, /const TAP_MAX_MS = 380;/);
  assert.match(
    zeus,
    /event\.pointerType !== "mouse" && event\.timeStamp - pressStartedAt\.current > TAP_MAX_MS/,
  );
});

/* 2026-11-23 overlap audit: the accordion "+" toggles, the saga spec sheets
   (9000TOPS), the lab's reduced-motion caption, the cards' text and the world
   map's rows were covered at rest. They extend the existing avoid lists; the
   button's own mechanism (hysteresis, debounce, parking) is unchanged. */
const list = (start) => {
  const from = zeus.indexOf(start);
  return zeus.slice(from, zeus.indexOf('].join(",")', from));
};

test("the audit's controls are stepped off as whole boxes", () => {
  const avoid = list("const ZEUS_AVOID_SELECTOR");
  for (const selector of [
    // Far From's chapters and every saga page's drawers (the "+" is a pseudo-element).
    '".rxs-page summary"',
    '".ics-table-scroll"',
    '".mus-table-wrap"',
    '".lab-transport button"',
    '".lab-zoom button"',
    '".lab-mobile-switch button"',
    '".lab-seek"',
    '".exhibition-shelf-filters :is(input, select, button)"',
    '".wm-detail :is(a, button)"',
    '".wm-view-controls button"',
    '".wm-display-mode > button"',
    '".wm-search-shell"',
    '".wm-filters > button"',
    '".wm-chrono-presets > button"',
    '".wm-neighbor-pages > button"',
    '".wm-timeline-nav > a"',
    '".wm-timeline-up"',
    '".ep-step-link"',
    '".wm-detail-jump"',
    '".fst-page .rxs-local-nav nav a"',
    '".search-map-link"',
    '".wm-node"',
  ]) {
    assert.ok(avoid.includes(selector), selector);
  }
  // Rows that span the screen with their words at the left count as words:
  // as boxes they would leave no spot and hide the button on the whole page.
  assert.ok(!avoid.includes('".wm-index-grid > button"'));
});

test("the audit's spec text and captions count as words", () => {
  const words = list("const ZEUS_AVOID_PAGE_TEXT_SELECTOR");
  for (const selector of [
    '".rxs-page :is(td, th, dt, dd, small, figcaption, li)"',
    '".rxs-page :is(.ffs-metric, .ffs-text-rows) :is(header, p, strong)"',
    '".rxs-page :is(.ics-note, .ffs-note, .ics-lead-line, .mus-lead)"',
    '".lab-stage-status"',
    '".dream-roster :is(.dream-roster-affiliation, .dream-roster-profile, .dream-roster-death, blockquote)"',
    '".tl-part-record p"',
    '".tl-part-record-heading"',
    '".lab-field-label"',
    '".exhibition-shelf-count"',
    '".wm-index-grid > button"',
  ]) {
    assert.ok(words.includes(selector), selector);
  }
});

test("a crowded saga page or world map steps aside in place instead of resting on words", () => {
  const park = zeus.match(/const ZEUS_PARK_PAGE_SELECTOR = "([^"]+)";/)?.[1] ?? "";
  for (const page of [
    ".rxs-page",
    ".tb-page",
    ".form-archive-page",
    ".wm-page",
    // 2026-12-24: one picture and the page's controls can take the whole screen.
    ".app-not-found",
    ".dw-account",
    // An episode's first screen is its key art and its title.
    ".episode-page",
  ]) {
    assert.ok(park.split(", ").includes(page), page);
  }
  // The lab's first screen on a phone has no spot clear of its stage, so there
  // the button would never appear (verify-transformation-lab-comparison).
  assert.ok(!park.includes(".transformation-lab"), "the lab keeps its button");
  // A typo in a list would make querySelectorAll throw on every placement pass.
  for (const name of [
    "ZEUS_AVOID_SELECTOR",
    "ZEUS_AVOID_TEXT_SELECTOR",
    "ZEUS_AVOID_PAGE_TEXT_SELECTOR",
  ]) {
    const depth = [...list(`const ${name}`)].reduce(
      (n, ch) => n + (ch === "(" ? 1 : ch === ")" ? -1 : 0),
      0,
    );
    assert.equal(depth, 0, `${name} parentheses balance`);
  }
});

test("the one picture of a still page counts as art, and its bar's link as a control", () => {
  // 2026-12-24: the button rested on the rider's crest and on オパス's arm.
  const tiles = zeus.match(/const ZEUS_AVOID_TILE_SELECTOR =\s*"([^"]+)";/)?.[1].split(", ") ?? [];
  for (const [plate, sheet, ...pages] of [
    ["app-not-found-plate", "src/styles-not-found.css", "src/lib/error-component.tsx"],
    [
      "dw-account-plate",
      "src/styles-account-login.css",
      "src/components/account/login-page.tsx",
      "src/routes/staff-registration.tsx",
    ],
    ["export-page-plate", "src/styles-download.css", "src/routes/download.tsx"],
  ]) {
    assert.ok(tiles.includes(`.${plate}`), plate);
    // A picture drawn by ::before has no box the button could read.
    assert.match(read(sheet), new RegExp(`\\.${plate} \\{[^}]*url\\(`), sheet);
    for (const page of pages) {
      assert.ok(read(page).includes(`<i className="${plate}" aria-hidden="true" />`), page);
    }
  }
  const controls = zeus.slice(zeus.indexOf("const ZEUS_AVOID_SELECTOR"), zeus.indexOf('].join(",")'));
  assert.ok(controls.includes('".still-bar > a"'));
});

test("the large pictures of the redesign count as art", () => {
  const tiles = zeus.match(/const ZEUS_AVOID_TILE_SELECTOR =\s*"([^"]+)";/)?.[1].split(", ") ?? [];
  for (const picture of [
    ".ep-hero-art",
    ".ep-beside",
    ".ep-glimpse-stage",
    ".library-card-picture",
    ".search-result-card .dxl-art",
    ".mus-hero-visual img",
  ]) {
    assert.ok(tiles.includes(picture), picture);
  }
});

test("the choices of /login that come late are not left under the button", () => {
  // 2026-12-24: with a slow session answer it rested on the end of the first
  // one for good, in a page that neither scrolls nor changes its height.
  const login = read("src/components/account/login-page.tsx");
  const controls = zeus.slice(zeus.indexOf("const ZEUS_AVOID_SELECTOR"), zeus.indexOf('].join(",")'));
  assert.ok(controls.includes('".dw-account-checking"'));
  assert.ok(login.includes('className="dw-account-checking"'));
  assert.match(
    login,
    /if \(!isPending\) document\.dispatchEvent\(new Event\(ZEUS_SURFACE_EVENT\)\);\s*\}, \[isPending, registering, error\]\);/,
  );
});
