import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { planChecks } from "./harness/selection.mjs";

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "dw-harness-selection-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const write = (path, contents = "") => {
    const absolute = join(root, path);
    mkdirSync(dirname(absolute), { recursive: true });
    writeFileSync(absolute, contents);
  };
  mkdirSync(join(root, "scripts"));
  for (const name of [
    "final-stage-pickups",
    "startup-reading",
    "display-typography",
    "liquid-glass-recovery",
    "side-menu-input",
    "rider-portrait-delivery",
    "gallery-dream-preferences",
    "dream-reading-room-recovery",
    "discussion-post-recovery",
    "gallery-post-recovery",
    "dream-motion-preferences",
    "dream-poster-expansion",
    "dream-poster-polish",
    "dream-poster-stepping",
    "poster-touch",
    "dream-screening-explorer",
    "dream-screening-keyboard",
    "dream-screening-recovery",
    "opening-controls",
    "command-deck",
    "command-deck-poster",
    "discussion-picture-recovery",
    "first-visit-layout",
    "extreme-entry-readiness",
    "route-history",
    "login-chunk-navigation",
    "route-error-recovery",
    "route-warmup-deadline",
    "skip-link-fallback",
    "world-section-nav",
    "world-slide-hover",
    "episode-reading",
    "iphone-edge-menu",
    "compact-menu-motion",
    "archive-history-navigation",
    "gallery-controls-focus",
    "gallery-title-recovery",
    "gallery-viewer-polish",
    "world-reading-recovery",
    "world-theme-video",
    "world-theme-landing",
    "word-portal",
    "ex-saga-driver",
    "world-reading-history",
    "dossier-reading-history",
    "dream-reading-history",
    "document-reading-history",
    "rider-form-navigation",
    "archive-comparison-controls",
    "archive-shareable-state",
    "world-archive-tools",
    "world-map-startup",
    "world-map-chronology",
    "world-map-touch",
    "exhibition-discovery",
    "exhibition-tours",
    "saga-cinema-transition",
    "artwork-recovery-layout",
    "quick-search-recovery",
    "archive-query-hydration",
    "hydration-handover",
    "orbit-menu-dossier",
    "dream-reader-navigation",
    "dream-legibility",
    "transformation-lab-comparison",
    "dream-chapter-stage",
    "dream-navigation-recovery",
    "rexonance-operability",
    "teloboros-assembly",
    "site-health",
  ]) {
    write(`scripts/verify-${name}.mjs`);
  }
  return { root, write };
}

test("World slide hover changes require the local mixed-input browser regression", (t) => {
  const { root } = fixture(t);
  for (const file of [
    "src/lib/press-feedback.js",
    "src/styles-dossier-reader.css",
    "src/styles-saga-streamline.css",
    "src/styles-world-refine.css",
  ]) {
    const plan = planChecks({ files: [file], root });
    const check = plan.checks.find(({ id }) => id === "verify-world-slide-hover");
    assert.ok(check, file);
    assert.equal(check.localOnly, true);
    assert.equal(check.requiresProductionBuild, true);
  }
});

test("a Gallery edit selects existing area and direct source tests only", (t) => {
  const { root, write } = fixture(t);
  write("scripts/gallery-viewer.test.mjs");
  write("scripts/cross-route-a11y.test.mjs", `read("src/components/gallery/gallery-page.tsx")`);
  write(
    "scripts/partial-reference.test.mjs",
    `read("src/components/gallery/gallery-page.tsx.bak")`,
  );
  write("scripts/dream-reader.test.mjs");
  const plan = planChecks({ root, files: ["src/components/gallery/gallery-page.tsx"] });
  assert.deepEqual(plan.areas, ["gallery"]);
  assert.deepEqual(plan.unknownFiles, []);
  assert.deepEqual(
    plan.checks.map(({ id }) => id),
    [
      "typecheck", "selected-node-tests", "verify-gallery-controls-focus",
      "verify-gallery-title-recovery", "verify-gallery-viewer-polish",
      "verify-gallery-dream-preferences", "verify-gallery-post-recovery",
    ],
  );
  assert.deepEqual(plan.checks[1].args, [
    "--test",
    "./scripts/cross-route-a11y.test.mjs",
    "./scripts/gallery-viewer.test.mjs",
  ]);
  assert.deepEqual(plan.checks[2].browsers, ["chrome", "webkit"]);
  assert.equal(plan.checks[2].artifactDirEnv, "OUTPUT_DIR");
});

test("recovery scenarios follow the specific controls and use the loopback preview", (t) => {
  const { root } = fixture(t);
  for (const [file, id] of [
    ["src/components/world/world-annex-early-input.ts", "world-reading-recovery"],
    ["src/components/cinematic/theme-video.tsx", "world-theme-video"],
    ["src/components/cinematic/theme-video.tsx", "world-theme-landing"],
    ["src/styles-theme-video.css", "world-theme-landing"],
    ["src/components/world/world-annex-sections.tsx", "world-theme-video"],
    ["src/components/world/dossier-orbit.tsx", "dossier-reading-history"],
    ["src/lib/world-reading-section.ts", "world-reading-history"],
    ["src/components/dream-chapter/dream-story-navigation.tsx", "dream-reading-history"],
    ["src/components/library/inquiry-navigation.tsx", "document-reading-history"],
    ["src/components/world/use-rider-form-history.ts", "rider-form-navigation"],
    ["public/archive-comparison-modern.css", "archive-comparison-controls"],
    ["public/realm-form-archive-embedded.html", "archive-shareable-state"],
    ["src/styles-world-map.css", "world-archive-tools"],
    ["src/components/world/world-record-context.ts", "world-archive-tools"],
    ["src/components/world/world-record-context.tsx", "world-archive-tools"],
    ["src/components/world/world-annex-data.ts", "world-archive-tools"],
    ["src/styles-world-record-context.css", "world-archive-tools"],
    ["src/lib/zeus-button-context.ts", "world-reading-recovery"],
    ["src/lib/zeus-button-context.ts", "hydration-handover"],
    ["src/lib/early-press.js", "hydration-handover"],
    ["src/lib/route-family.js", "hydration-handover"],
    ["src/components/account/login-page.tsx", "hydration-handover"],
    ["src/routes/world-map.tsx", "world-map-startup"],
    ["src/components/world-map/world-map.tsx", "world-map-startup"],
    ["src/components/world-map/world-map-history.ts", "world-map-startup"],
    ["src/components/world-map/world-map-layout.ts", "world-map-startup"],
    ["src/lib/world-map-data.ts", "world-map-startup"],
    ["src/lib/world-map-search.ts", "world-map-startup"],
    ["src/styles-world-map.css", "world-map-startup"],
    ["src/components/world-map/world-map-motion.ts", "world-map-touch"],
    ["src/components/world-map/world-map.tsx", "world-map-touch"],
    ["src/components/world-map/world-map-layout.ts", "world-map-touch"],
    ["src/components/world-map/world-map-history.ts", "world-map-touch"],
    ["src/lib/world-map-data.ts", "world-map-touch"],
    ["src/routes/world-map.tsx", "world-map-touch"],
    ["src/styles-world-map.css", "world-map-touch"],
    ["src/components/skip-link.tsx", "skip-link-fallback"],
    ["src/routes/__root.tsx", "skip-link-fallback"],
    ["src/styles-route-transitions.css", "skip-link-fallback"],
    ["src/styles-press-feedback.css", "skip-link-fallback"],
    ["src/styles-chrome-elevation.css", "skip-link-fallback"],
    ["src/components/gallery-tours/tours-page.tsx", "skip-link-fallback"],
    ["src/components/saga-cinema/saga-cinema.tsx", "skip-link-fallback"],
    ["src/components/teloboros-saga/teloboros-saga.tsx", "skip-link-fallback"],
    ["src/routes/exhibition.tsx", "skip-link-fallback"],
    ["src/lib/route-family.js", "exhibition-discovery"],
    ["src/lib/viewport-chrome.js", "exhibition-discovery"],
    ["src/styles-teloboros-saga.css", "skip-link-fallback"],
    ["src/lib/side-menu-edge-swipe.ts", "iphone-edge-menu"],
    ["src/lib/side-menu-swipe-lifecycle.js", "iphone-edge-menu"],
    ["src/components/world/world-chrome.tsx", "iphone-edge-menu"],
    ["src/styles-ring-chrome.css", "iphone-edge-menu"],
    ["src/components/world/world-chrome.tsx", "orbit-menu-dossier"],
    ["src/lib/orbit-wheel.js", "orbit-menu-dossier"],
    ["src/lib/orbit-turn.js", "orbit-menu-dossier"],
    ["src/styles-ring-chrome.css", "orbit-menu-dossier"],
    ["src/lib/compact-menu-motion.js", "compact-menu-motion"],
    ["src/lib/ipad-menu-mode.js", "compact-menu-motion"],
    ["src/components/ipad-menu-mode.tsx", "compact-menu-motion"],
    ["src/lib/phone-landscape-menu.js", "compact-menu-motion"],
    ["src/components/phone-landscape-menu.tsx", "compact-menu-motion"],
    ["src/styles-phone-landscape-menu.css", "compact-menu-motion"],
    ["src/components/dream-chapter/dream-story-navigation.tsx", "dream-reader-navigation"],
    ["src/components/transformation-lab/lab-stage.tsx", "transformation-lab-comparison"],
    ["src/routes/login.tsx", "login-chunk-navigation"],
    ["src/lib/load-while-document-active.ts", "login-chunk-navigation"],
    ["src/components/account/login-page.tsx", "login-chunk-navigation"],
    ["src/components/search/use-quick-search-catalogue.ts", "quick-search-recovery"],
    ["src/components/search/recover-search-catalogue.ts", "quick-search-recovery"],
    ["src/components/library/library-page.tsx", "archive-query-hydration"],
    ["src/components/search/search-page.tsx", "archive-query-hydration"],
    ["src/components/search/search-route-page.tsx", "archive-query-hydration"],
    ["src/components/library/library-route-page.tsx", "archive-query-hydration"],
    ["src/routes/search.tsx", "archive-query-hydration"],
    ["src/routes/library.tsx", "archive-query-hydration"],
    ["src/lib/load-while-document-active.ts", "archive-query-hydration"],
    ["src/components/command-deck/command-deck.tsx", "command-deck"],
    ["src/components/discussion/site-discussion.tsx", "discussion-picture-recovery"],
    ["src/lib/discussion/registry.ts", "discussion-picture-recovery"],
    ["src/styles-discussion.css", "first-visit-layout"],
    ["src/styles-search.css", "first-visit-layout"],
    ["src/styles-stage-final-stage.css", "first-visit-layout"],
    ["src/components/world/world-annex.tsx", "first-visit-layout"],
    ["src/components/extreme-saga/extreme-entry-stage.tsx", "extreme-entry-readiness"],
    ["src/components/gallery/gallery-page.tsx", "gallery-title-recovery"],
    ["src/components/gallery/gallery-viewer-image.tsx", "gallery-viewer-polish"],
  ]) {
    const plan = planChecks({ root, files: [file] });
    const check = plan.checks.find((entry) => entry.id === `verify-${id}`);
    assert.ok(check?.localOnly, file);
    if (["login-chunk-navigation", "quick-search-recovery", "archive-query-hydration"].includes(id)) {
      assert.deepEqual(check.browsers, ["chrome", "webkit"]);
    }
    if (
      ["world-map-startup", "world-map-touch", "skip-link-fallback", "compact-menu-motion"].includes(id)
    ) {
      assert.ok(check.requiresProductionBuild);
      const channel = check.env.PW_BROWSER_CHANNEL;
      assert.deepEqual(check.browsers, id === "compact-menu-motion" ? [channel, "webkit"] : [channel]);
      if (id === "compact-menu-motion") assert.equal(check.artifactDirEnv, "OUT_DIR");
    }
    assert.equal(check.baseUrlEnv, "BASE_URL");
    assert.deepEqual(check.args, [`scripts/verify-${id}.mjs`]);
    const explicit = planChecks({ root, files: check.args });
    assert.ok(explicit.checks.some((entry) => entry.id === check.id));
    assert.ok(!explicit.warnings.some((warning) => warning.includes("no harness adapter")));
  }
});

test("shared reader controls cover all four histories and archive controls exercise the iframe", (t) => {
  const { root } = fixture(t);
  for (const file of [
    "scripts/reading-history-browser.mjs",
    "src/components/load-gate.tsx",
    "src/lib/reading-return-keys.js",
  ]) {
    const plan = planChecks({ root, files: [file] });
    assert.deepEqual(plan.unknownFiles, []);
    for (const reader of ["world", "dossier", "dream", "document"]) {
      const check = plan.checks.find(({ id }) => id === `verify-${reader}-reading-history`);
      assert.ok(check?.requiresProductionBuild && check.localOnly, file + " " + reader);
    }
  }
  for (const file of ["scripts/reading-history-browser.mjs", "scripts/verify-document-reading-history.mjs"]) {
    const plan = planChecks({ root, files: [file] });
    for (const id of ["lint", "typecheck", "test", "build", "verify-site-health"]) {
      assert.ok(plan.checks.some((check) => check.id === id), file + " " + id);
    }
  }
  const plan = planChecks({ root, files: ["public/archive-comparison-modern.css"] });
  const compare = plan.checks.find(({ id }) => id === "verify-archive-comparison-controls");
  assert.equal(compare.env.IFRAME, "true");
  assert.ok(!plan.checks.some(({ id }) => id.endsWith("-reading-history")));
});

test("shared chapter links select the menus and pages that exercise them", (t) => {
  const { root } = fixture(t);
  for (const file of ["src/lib/menu-page-context.ts", "src/lib/menu-section-focus.ts"]) {
    const plan = planChecks({ root, files: [file] });
    for (const id of ["verify-episode-reading", "verify-exhibition-discovery"])
      assert.ok(plan.checks.some((check) => check.id === id), `${file} → ${id}`);
    assert.deepEqual(plan.probeRoutes, ["/exhibition", "/world/ep/01"]);
  }
});

test("a command deck poster policy edit selects the dedicated WebKit and existing dashboard checks", (t) => {
  const { root } = fixture(t);
  const plan = planChecks({ root, files: ["src/lib/command-deck-poster.ts"] });
  assert.deepEqual(plan.unknownFiles, []);
  const browser = plan.checks.filter(({ kind }) => kind === "browser");
  assert.deepEqual(browser.map(({ id }) => id), [
    "verify-command-deck-poster",
    "verify-command-deck",
    "verify-opening-controls",
  ]);
  const [poster, dashboard] = browser;
  assert.deepEqual(poster.args, ["scripts/verify-command-deck-poster.mjs"]);
  assert.deepEqual(poster.browsers, ["webkit"]);
  assert.deepEqual(poster.env, { PW_BROWSER: "webkit", PW_BROWSER_CHANNEL: "" });
  assert.equal(poster.baseUrlEnv, "BASE_URL");
  assert.equal(poster.localOnly, true);
  assert.equal(poster.requiresProductionBuild, true);
  assert.equal(poster.timeoutMs, 180_000);
  assert.deepEqual(dashboard.browsers, ["chrome", "webkit"]);
  assert.equal(dashboard.artifactDirEnv, "DECK_SHOTS_DIR");
});

test("the deck poster verifier follows the responsive image dependencies, not unrelated opening changes", (t) => {
  const { root } = fixture(t);
  const id = "verify-command-deck-poster";
  for (const path of [
    "src/routes/index.tsx",
    "src/components/command-deck/command-deck.tsx",
    "src/components/artwork-stage/use-decoded-artwork-frames.ts",
    "src/styles-command-deck-works.css",
    "src/styles-artwork-stage.css",
    "public/deception-world-poster-delivery-640.webp",
    "public/work-posters/world-1-384.webp",
    "scripts/verify-command-deck-poster.mjs",
  ]) {
    const plan = planChecks({ root, files: [path] });
    assert.equal(plan.checks.filter((check) => check.id === id).length, 1, path);
    assert.ok(!plan.warnings.some((warning) => warning.includes("no harness adapter")), path);
  }
  for (const path of [
    "src/lib/opening-audio.ts",
    "src/components/gallery/gallery-page.tsx",
    "src/lib/command-deck-poster-legacy.ts",
    "public/work-posters/world-1-384.webp.bak",
  ]) {
    const plan = planChecks({ root, files: [path] });
    assert.ok(!plan.checks.some((check) => check.id === id), path);
  }
});

test("episode source, styles, and verifier changes select the reading browser check", (t) => {
  const { root } = fixture(t);
  for (const path of [
    "src/components/world/episode-page.tsx",
    "src/components/world/episode-pages-data.ts",
    "src/components/world/world-chrome.tsx",
    "src/styles-episode-page.css",
    "src/styles-ring-chrome.css",
    "scripts/verify-episode-reading.mjs",
    "scripts/world-reading-scale.mjs",
    "src/components/world/use-reading-fit.ts",
    "src/styles-world-astra.css",
    "src/styles-person-reading.css",
  ]) {
    const plan = planChecks({ root, files: [path] });
    const check = plan.checks.find(({ id }) => id === "verify-episode-reading");
    assert.ok(check, path);
    assert.deepEqual(check.args, ["scripts/verify-episode-reading.mjs"]);
    assert.deepEqual(check.browsers, [check.env.PW_BROWSER_CHANNEL, "webkit"]);
    assert.equal(check.baseUrlEnv, "BASE_URL");
    assert.equal(
      check.env.PW_BROWSER_CHANNEL,
      process.env.PW_BROWSER_CHANNEL === "chromium" ? "chromium" : "chrome",
    );
    assert.ok(!plan.warnings.some((warning) => warning.includes("no harness adapter")));
  }
  const unrelated = planChecks({ root, files: ["src/components/gallery/gallery-page.tsx"] });
  assert.ok(!unrelated.checks.some(({ id }) => id === "verify-episode-reading"));
});

test("S-Quasar keeps Rexonance coverage and selects the Teloboros implementation", (t) => {
  const { root, write } = fixture(t);
  write("scripts/rexonance-entry.test.mjs");
  write("scripts/teloboros-assembly.test.mjs");
  const route = "src/routes/rexonance-saga-s-quasar.tsx";
  const plan = planChecks({ root, files: [route] });
  assert.deepEqual(plan.areas, ["rexonance", "teloboros"]);
  assert.deepEqual(plan.unknownFiles, []);
  assert.deepEqual(plan.checks.find(({ kind }) => kind === "node").args, [
    "--test",
    "./scripts/rexonance-entry.test.mjs",
    "./scripts/teloboros-assembly.test.mjs",
  ]);
  assert.deepEqual(
    plan.checks.filter(({ kind }) => kind === "browser").map(({ id }) => id),
    ["verify-rexonance-operability", "verify-rexonance-operability-webkit", "verify-teloboros-assembly"],
  );
  for (const [file, area] of [
    ["src/routes/rexonance-saga.tsx", "rexonance"],
    ["src/routes/teloboros-saga.tsx", "teloboros"],
  ]) {
    assert.deepEqual(planChecks({ root, files: [file] }).areas, [area]);
  }
});

test("a regular World or login edit does not select the map, skip or menu suites", (t) => {
  const { root } = fixture(t);
  const plan = planChecks({ root, files: ["src/routes/world.tsx", "src/routes/login.tsx"] });
  for (const id of [
    "world-map-startup",
    "world-map-touch",
    "skip-link-fallback",
    "iphone-edge-menu",
    "orbit-menu-dossier",
    "compact-menu-motion",
  ]) {
    assert.ok(!plan.checks.some((check) => check.id === `verify-${id}`), id);
  }
});

test("world-map chronology selects only for its direct implementation or verifier", (t) => {
  const { root } = fixture(t);
  for (const file of [
    "src/components/world-map/world-map.tsx",
    "src/styles-world-map.css",
    "scripts/verify-world-map-chronology.mjs",
  ]) {
    const plan = planChecks({ root, files: [file] });
    const check = plan.checks.find(({ id }) => id === "verify-world-map-chronology");
    assert.ok(check, file);
    assert.equal(check.requiresProductionBuild, true);
    assert.equal(check.localOnly, true);
    assert.equal(check.baseUrlEnv, "BASE_URL");
    assert.equal(check.artifactDirEnv, "AUDIT_OUT");
    assert.deepEqual(check.browsers, ["chrome"]);
    assert.equal(check.env.BROWSER, "chrome");
    assert.deepEqual(check.args, ["scripts/verify-world-map-chronology.mjs"]);
    const webkit = plan.checks.find(({ id }) => id === "verify-world-map-chronology-webkit");
    assert.ok(webkit, file);
    assert.equal(webkit.localOnly, true);
    assert.equal(webkit.requiresProductionBuild, true);
    assert.equal(webkit.artifactDirEnv, "AUDIT_OUT");
    assert.deepEqual(webkit.browsers, ["webkit"]);
    assert.equal(webkit.env.BROWSER, "webkit");
    assert.deepEqual(webkit.args, ["scripts/verify-world-map-chronology.mjs"]);
    assert(!plan.warnings.some((warning) => warning.includes("no harness adapter")));
  }

  const unrelated = planChecks({ root, files: ["src/routes/login.tsx"] });
  assert.ok(!unrelated.checks.some(({ id }) => id === "verify-world-map-chronology"));
});

test("dream reading-room recovery is isolated to its files and plans Chrome and WebKit", (t) => {
  const { root } = fixture(t);
  for (const file of [
    "src/components/dream-chapter/dream-reading-room.tsx",
    "src/components/dream-chapter/dream-reading-room.css",
    "src/components/dream-chapter/dream-reading-launcher.tsx",
    "src/components/dream-chapter/dream-dialog-history.ts",
    "src/components/dream-chapter/dream-reading-style.ts",
    "scripts/verify-dream-reading-room-recovery.mjs",
  ]) {
    const plan = planChecks({ root, files: [file] });
    const chrome = plan.checks.find(({ id }) => id === "verify-dream-reading-room-recovery");
    assert.ok(chrome, file);
    assert.equal(chrome.requiresProductionBuild, true);
    assert.equal(chrome.localOnly, true);
    assert.equal(chrome.baseUrlEnv, "BASE_URL");
    assert.equal(chrome.artifactDirEnv, "OUTPUT_DIR");
    assert.deepEqual(chrome.browsers, ["chrome"]);
    assert.equal(chrome.env.BROWSER, "chrome");
    assert.deepEqual(chrome.args, ["scripts/verify-dream-reading-room-recovery.mjs"]);

    const webkit = plan.checks.find(({ id }) => id === "verify-dream-reading-room-recovery-webkit");
    assert.ok(webkit, file);
    assert.equal(webkit.requiresProductionBuild, true);
    assert.equal(webkit.localOnly, true);
    assert.equal(webkit.baseUrlEnv, "BASE_URL");
    assert.equal(webkit.artifactDirEnv, "OUTPUT_DIR");
    assert.deepEqual(webkit.browsers, ["webkit"]);
    assert.equal(webkit.env.BROWSER, "webkit");
    assert.deepEqual(webkit.args, ["scripts/verify-dream-reading-room-recovery.mjs"]);
    assert(!plan.warnings.some((warning) => warning.includes("no harness adapter")));
  }

  for (const file of [
    "src/components/dream-chapter/dream-chapter.tsx",
    "src/components/world-map/world-map.tsx",
    "src/routes/login.tsx",
  ]) {
    const plan = planChecks({ root, files: [file] });
    assert.ok(!plan.checks.some(({ id }) => id.startsWith("verify-dream-reading-room-recovery")), file);
  }
});

test("browser plans distinguish configurable channels from pinned Chrome and WebKit", (t) => {
  const { root, write } = fixture(t);
  const configurable = [
    "opening-controls",
    "route-history",
    "skip-link-fallback",
    "route-error-recovery",
    "route-warmup-deadline",
    "world-section-nav",
    "orbit-menu-dossier",
    "world-reader-journey",
    "world-reading-recovery",
    "world-map-startup",
    "world-map-touch",
    "world-archive-tools",
    "archive-history-navigation",
    "exhibition-tours",
    "exhibition-discovery",
    "dream-navigation-recovery",
    "dream-reader-navigation",
    "extreme-fightcard",
    "saga-cinema-transition",
    "site-health",
  ];
  const paired = [
    "episode-reading",
    "iphone-edge-menu",
    "compact-menu-motion",
    "menu-roster-redesign",
  ];
  const files = [
    ...configurable,
    ...paired,
    "login-chunk-navigation",
    "gallery-title-recovery",
    "rexonance-operability",
    "transformation-lab-comparison",
  ].map((id) => `scripts/verify-${id}.mjs`);
  for (const path of files) write(path);
  const previous = process.env.PW_BROWSER_CHANNEL;
  t.after(() => {
    if (previous === undefined) delete process.env.PW_BROWSER_CHANNEL;
    else process.env.PW_BROWSER_CHANNEL = previous;
  });
  for (const [channel, expected] of [
    [undefined, "chrome"],
    ["chromium", "chromium"],
    ["chrome-beta", "chrome"],
  ]) {
    if (channel === undefined) delete process.env.PW_BROWSER_CHANNEL;
    else process.env.PW_BROWSER_CHANNEL = channel;
    const plan = planChecks({ root, files });
    const get = (id) => plan.checks.find((item) => item.id === `verify-${id}`);
    for (const id of [...configurable, ...paired]) {
      assert.equal(get(id).env.PW_BROWSER_CHANNEL, expected, id);
      assert.deepEqual(get(id).browsers, paired.includes(id) ? [expected, "webkit"] : [expected], id);
    }
    for (const id of ["login-chunk-navigation", "gallery-title-recovery"]) {
      assert.equal(get(id).env.PW_BROWSER_CHANNEL, "chrome", id);
      assert.deepEqual(get(id).browsers, ["chrome", "webkit"], id);
    }
    assert.deepEqual(get("rexonance-operability").browsers, ["chrome"]);
    assert.deepEqual(get("transformation-lab-comparison").browsers, ["webkit"]);
    const visits = planChecks({
      root,
      files: ["src/routes/exhibition.tsx", "src/routes/saga-cinema.tsx"],
    });
    for (const id of ["exhibition-discovery", "exhibition-tours", "saga-cinema-transition"]) {
      const check = visits.checks.find((item) => item.id === `verify-${id}`);
      assert.equal(check.artifactDirEnv, "OUTPUT_DIR");
      assert.deepEqual(check.env, {
        PW_BROWSER_CHANNEL: expected,
        [id === "saga-cinema-transition" ? "PW_ENGINE" : "PW_BROWSER"]: "chromium",
      });
    }
  }
});

test("theme navigation covers both engines including WebKit's fragment focus", (t) => {
  const { root } = fixture(t);
  const plan = planChecks({ root, files: ["src/styles-theme-video.css"] });
  const rows = plan.checks.filter((check) => check.args.includes("scripts/verify-world-theme-landing.mjs"));
  assert.deepEqual(rows.map((check) => check.id), ["verify-world-theme-landing", "verify-world-theme-landing-webkit"]);
  assert.deepEqual(rows.map((check) => check.env.PW_ENGINE), ["chromium", "webkit"]);
  assert.ok(rows.every((check) => check.localOnly && check.requiresProductionBuild));
});

test("portal text and hit targets follow changes to the shared terms and dossiers", (t) => {
  const { root } = fixture(t);
  const script = "scripts/verify-word-portal.mjs";
  for (const file of [
    script,
    "scripts/build-word-portal-world.mjs",
    "src/lib/word-portal-world.generated.ts",
    "src/lib/word-portal-dossier.ts",
    "src/components/portal/word-portal-text.tsx",
    "src/styles-word-portal.css",
  ]) {
    const plan = planChecks({ root, files: [file] });
    const rows = plan.checks.filter((check) => check.args.includes(script));
    assert.deepEqual(rows.map((check) => check.env.PW_ENGINE), ["chromium", "webkit"], file);
    assert.ok(rows.every((check) => check.localOnly && check.requiresProductionBuild));
    assert.ok(rows.every((check) => check.env.PHASES === "A"));
    assert.ok(!plan.warnings.some((warning) => warning.includes(script)), file);
  }
  const unrelated = planChecks({ root, files: ["src/components/world/world-chrome.tsx"] });
  assert.ok(!unrelated.checks.some((check) => check.args.includes(script)));
});

test("cinema and tour recovery run locally in both engines on changes to their controls", (t) => {
  const { root } = fixture(t);
  const script = "scripts/verify-artwork-recovery-layout.mjs";
  for (const file of [
    script,
    "scripts/build-gallery-tour-covers.mjs",
    "public/gallery/tours/g113-704.webp",
    "public/gallery/tours/g113-640.webp",
    "src/components/gallery-tours/tour-data.ts",
    "src/components/gallery-tours/tour-entrance.tsx",
    "src/components/gallery-tours/tours-page.tsx",
    "src/components/gallery-tours/tour-theatre.tsx",
    "src/styles-gallery-tour-theatre.css",
    "src/components/saga-cinema/saga-cinema.tsx",
    "src/components/saga-cinema/saga-cinema.css",
    "src/components/zeus-button.tsx",
    "src/lib/release-pending-images.js",
  ]) {
    const plan = planChecks({ root, files: [file] });
    const recovery = plan.checks.filter((check) => check.args.includes(script));
    assert.deepEqual(recovery.map((check) => check.env.PW_ENGINE), ["chromium", "webkit"], file);
    assert.ok(recovery.every((check) => check.localOnly && check.requiresProductionBuild), file);
    if (file === "scripts/build-gallery-tour-covers.mjs" || file.startsWith("public/gallery/tours/")) {
      assert.deepEqual(plan.probeRoutes, ["/gallery-tours"]);
      assert.deepEqual(plan.warnings, []);
    }
    if (file === script) {
      assert.deepEqual(plan.probeRoutes, ["/gallery-tours", "/saga-cinema"]);
      assert.deepEqual(plan.warnings, []);
    }
  }
  const unrelated = planChecks({ root, files: ["src/routes/world.tsx"] });
  assert.ok(!unrelated.checks.some((check) => check.args.includes(script)));
});

test("EX-SD11 plate changes select both local browser checks, including generated previews", (t) => {
  const { root, write } = fixture(t);
  write("scripts/verify-form-signatures.mjs");
  const script = "scripts/verify-ex-saga-driver.mjs";
  for (const file of [
    script,
    "scripts/build-ex-saga-driver-previews.mjs",
    "src/components/ex-saga-driver/ex-saga-driver.tsx",
    "src/components/ex-saga-driver/ex-saga-driver-previews.generated.css",
    "src/styles-ex-saga-driver.css",
  ]) {
    const plan = planChecks({ root, files: [file] });
    const checks = plan.checks.filter((check) => check.args.includes(script));
    assert.deepEqual(checks.map((check) => check.env.PW_ENGINE), ["chromium", "webkit"], file);
    assert.ok(checks.every((check) => check.localOnly && check.requiresProductionBuild));
    assert.ok(plan.probeRoutes.includes("/ex-saga-driver"), file);
    assert.deepEqual(plan.warnings, [], file);
  }
});

test("an episode cover-only change checks the episode and probes that exact route", (t) => {
  const { root } = fixture(t);
  for (const episode of ["06", "07"]) {
    const plan = planChecks({ root, files: [`public/episodes/${episode}/cover-1344.webp`] });
    assert.deepEqual(plan.probeRoutes, [`/world/ep/${episode}`]);
    assert.ok(plan.checks.some((check) => check.id === "verify-episode-reading"));
    assert.deepEqual(plan.warnings, []);
  }
});

test("teaser tabs trigger the seven-tab and comment return episode checks", (t) => {
  const { root } = fixture(t);
  for (const file of ["src/lib/episode-teaser-images.ts", "public/episodes/previews/rider-cipher-288.webp"]) {
    const plan = planChecks({ root, files: [file] });
    assert.deepEqual(plan.probeRoutes, ["/world/ep/03", "/world/ep/06"]);
    assert.ok(plan.checks.some((check) => check.id === "verify-episode-reading"));
    assert.deepEqual(plan.warnings, []);
  }
});

test("screenshot verifiers accept isolated run directories and retain standalone defaults", (t) => {
  const { root, write } = fixture(t);
  const defaults = {
    "opening-controls": join(root, "output/playwright/opening-controls"),
    "dante-dossier": null,
    "rexonance-operability": null,
    "meta-unitas-entry": join(root, "output/playwright/meta-unitas-entry/fixed-webkit-phone"),
    "search-observatory": join(root, "output/playwright/astra-search-chromium"),
  };
  const scripts = Object.keys(defaults).map((id) => `verify-${id}.mjs`);
  const helpers = ["browser-guard.mjs", "browser-case-groups.mjs", "verify-menu-region.mjs", "harness/runtime.mjs", "helpers/webkit-outside-script.mjs"];
  for (const script of [...scripts, ...helpers]) {
    write(`scripts/${script}`, readFileSync(new URL(script, import.meta.url)));
  }
  const callData = "src/components/meta-unitas-saga/meta-unitas-data.ts";
  write(callData, readFileSync(new URL("../" + callData, import.meta.url)));
  // Exercise each verifier's real startup and stop before any browser or network use.
  write("node_modules/playwright/package.json", '{"type":"module","exports":"./index.js"}');
  write(
    "node_modules/playwright/index.js",
    `const stop = (channel) => { throw new Error("fixture launch boundary: " + channel); };
     export const chromium = { launch(options) { stop(options.channel); } };
     export const webkit = { launch() { stop("webkit"); } };`,
  );
  const plan = planChecks({ root, files: scripts.map((name) => `scripts/${name}`) });
  for (const [id, defaultDir] of Object.entries(defaults)) {
    const check = plan.checks.find((item) => item.id === `verify-${id}`);
    assert.equal(check.artifactDirEnv, "OUTPUT_DIR", id);
    const output = join(root, "artifacts", check.id);
    const temp = join(root, `${id}-temp`);
    const fallback = defaultDir ?? temp;
    for (const dir of [output, undefined]) {
      const run = spawnSync(check.command, check.args, {
        cwd: root,
        env: { ...check.env, TMPDIR: temp, TEMP: temp, TMP: temp, [check.artifactDirEnv]: dir },
        encoding: "utf8",
        timeout: 10000,
      });
      assert.ifError(run.error);
      assert.ok(run.stderr.includes(`Error: fixture launch boundary: ${check.browsers[0]}`), id);
      assert.ok(existsSync(dir ?? fallback), id);
      if (dir) assert.ok(!existsSync(fallback), id);
    }
  }
});

test("source parts and generated paths plan the same checks and deduplicate pairs", (t) => {
  const { root, write } = fixture(t);
  const source = "src/components/cinematic/title-sequence.tsx";
  const part = `source-parts/${source}/000.part`;
  write(part);
  write("scripts/opening-refinement-performance.test.mjs");
  const plan = planChecks({ root, files: [source] });
  assert.equal(plan.checks[0].id, "sync-source-parts");
  assert.deepEqual(planChecks({ root, files: [part] }), plan);
  assert.deepEqual(planChecks({ root, files: [part, source, source] }), plan);
});

test("shared loading code expands across navigation and sets production-only requirements", (t) => {
  const { root, write } = fixture(t);
  write("scripts/loading-gate-immediate.test.mjs");
  write("scripts/world-home-navigation-accessibility.test.mjs");
  const plan = planChecks({ root, files: ["src/components/load-gate.tsx"] });
  assert.deepEqual(plan.areas, ["archive", "navigation", "opening", "shared", "world"]);
  for (const id of [
    "opening-controls",
    "route-history",
    "world-section-nav",
    "archive-history-navigation",
  ]) {
    assert.ok(
      plan.checks.some((check) => check.id === `verify-${id}`),
      id,
    );
  }
  for (const id of ["route-error-recovery", "route-warmup-deadline"]) {
    assert.equal(
      plan.checks.find((check) => check.id === `verify-${id}`).requiresProductionBuild,
      true,
    );
  }
});

test("root and shared styles route to the cross-page checks", (t) => {
  const { root } = fixture(t);
  for (const path of [
    "src/router.tsx",
    "src/routes/__root.tsx",
    "src/styles.css",
    "src/styles-world-common.css",
  ]) {
    const plan = planChecks({ root, files: [path] });
    assert.ok(plan.areas.includes("shared"), path);
    assert.ok(
      plan.checks.some(({ id }) => id === "verify-route-history"),
      path,
    );
    assert.ok(
      plan.checks.some(({ id }) => id === "verify-archive-history-navigation"),
      path,
    );
  }
});

test("Dream legibility runs each palette and engine in its own audit directory", (t) => {
  const { root } = fixture(t);
  const script = "scripts/verify-dream-legibility.mjs";
  const styles = [
    "src/components/dream-chapter/dream-reading-room.css",
    "src/components/dream-chapter/dream-research-notes.css",
    "src/components/dream-chapter/dream-scene-reference.css",
    "src/styles-dream-cinema-effects.css",
    "src/styles-dream-extra.css",
    "src/styles-dream-glossary-search.css",
    "src/styles-dream-record-explorer.css",
    "src/styles-dream-refinement.css",
    "src/styles-dream-route-finish.css",
  ];
  const audits = (files) => {
    const plan = planChecks({ root, files });
    assert.ok(!plan.warnings.some((warning) => warning.includes("no harness adapter")));
    return plan.checks.filter((check) => check.args.includes(script));
  };
  const expected = [
    ["verify-dream-legibility", "chrome", "0", "320,390,768,1024,1194,1440"],
    ["verify-dream-legibility-forced-colors", "chrome", "1", "320"],
    ["verify-dream-legibility-webkit", "webkit", "0", "320,390,768,1024,1194,1440"],
  ];
  for (const path of [
    ...styles,
    "src/routes/dream-chapter.tsx",
    "src/components/dream-chapter/dream-chapter.tsx",
    "src/styles-dream-karakuri.css",
    script,
  ]) {
    const checks = audits([path]);
    assert.deepEqual(
      checks.map(({ id, env }) => [id, env.BROWSER, env.FORCED_COLORS, env.PW_WIDTHS]),
      expected,
      path,
    );
    for (const check of checks) {
      assert.equal(check.kind, "browser");
      assert.deepEqual(check.args, [script]);
      assert.deepEqual(check.browsers, [check.env.BROWSER]);
      assert.equal(check.baseUrlEnv, "BASE_URL");
      assert.equal(check.artifactDirEnv, "AUDIT_OUT");
      assert.equal(check.requiresProductionBuild, true);
      assert.equal(check.localOnly, true);
      assert.equal(check.timeoutMs, 600_000);
    }
  }
  assert.equal(audits([...styles, script]).length, expected.length);
  assert.deepEqual(audits(["src/styles-gallery.css", "src/styles-dreamlike.css"]), []);
  rmSync(join(root, script));
  const missing = planChecks({ root, files: styles });
  assert.deepEqual(missing.unavailableChecks.map((check) => check.script), [script]);
});

test("Dream stage uses its original BASE and output variable names", (t) => {
  const { root } = fixture(t);
  const { checks } = planChecks({ root, files: ["src/routes/dream-chapter.tsx"] });
  const check = checks.find(({ id }) => id === "verify-dream-chapter-stage");
  assert.equal(check.baseUrlEnv, "BASE");
  assert.equal(check.artifactDirEnv, "AUDIT_OUT");
  assert.deepEqual(check.browsers, ["chrome", "webkit"]);
});

test("heap retainer changes select the Rexonance checks", (t) => {
  const { root, write } = fixture(t);
  write("scripts/heap-retainers.test.mjs");
  const plan = planChecks({ root, files: ["scripts/heap-retainers.mjs"] });
  assert.deepEqual(plan.areas, ["rexonance"]);
  assert.deepEqual(plan.unknownFiles, []);
  assert.deepEqual(
    plan.checks.map(({ id }) => id),
    ["selected-node-tests", "verify-rexonance-operability", "verify-rexonance-operability-webkit"],
  );
  assert.deepEqual(plan.checks[0].args, ["--test", "./scripts/heap-retainers.test.mjs"]);
  const heapPlan = planChecks({ root, files: ["scripts/verify-rexonance-heap.mjs"] });
  assert.ok(!heapPlan.warnings.some((warning) => warning.includes("no harness adapter")));
});

test("unknown runtime paths trigger broad checks and explain the fallback", (t) => {
  const { root } = fixture(t);
  const path = "src/routes/new-entry.tsx";
  const plan = planChecks({ root, files: [path] });
  assert.deepEqual(plan.unknownFiles, [path]);
  assert.ok(plan.warnings.some((warning) => warning.includes(path)));
  for (const id of [
    "sync-source-parts",
    "lint",
    "typecheck",
    "test",
    "build",
    "verify-route-history",
    "verify-site-health",
  ]) {
    assert.ok(
      plan.checks.some((check) => check.id === id),
      id,
    );
  }
});

test("full mode includes static gates and the supplemental test outside scripts", (t) => {
  const { root, write } = fixture(t);
  const extra = "src/components/saga-cinema/saga-cinema-data.test.mjs";
  write(extra);
  write("scripts/direct.test.mjs");
  const plan = planChecks({ root, files: ["scripts/direct.test.mjs"], full: true });
  assert.deepEqual(
    plan.checks.map(({ id }) => id),
    [
      "sync-source-parts",
      "lint",
      "typecheck",
      "test",
      "selected-node-tests",
      "build",
      "verify-site-health",
    ],
  );
  assert.deepEqual(plan.checks[4].args, ["--test", `./${extra}`]);
  assert.deepEqual(plan.checks[5].args, ["node_modules/vite/bin/vite.js", "build"]);
});

test("a removed verifier, an unadapted verifier and an escaped path stay visible", (t) => {
  const { root } = fixture(t);
  rmSync(join(root, "scripts/verify-opening-controls.mjs"));
  const plan = planChecks({
    root,
    files: [
      "scripts/verify-opening-controls.mjs",
      "scripts/verify-public-deployment.mjs",
      "../foreign.test.mjs",
    ],
  });
  assert.deepEqual(plan.unknownFiles, ["../foreign.test.mjs"]);
  assert.ok(plan.warnings.some((warning) => warning.includes("no longer exists")));
  assert.ok(plan.warnings.some((warning) => warning.includes("no harness adapter")));
  assert.ok(plan.warnings.some((warning) => warning.includes("outside the repository")));
  assert.ok(!plan.checks.some((check) => check.id === "verify-public-deployment"));
  assert.ok(plan.unavailableChecks.some((check) => check.id === "verify-opening-controls"));
  assert.ok(!plan.unavailableChecks.some((check) => check.id === "verify-public-deployment"));
});

test("documentation-only changes need no application check in targeted mode", (t) => {
  const { root } = fixture(t);
  const plan = planChecks({ root, files: ["AGENTS.md", "docs/web-harness.md"] });
  assert.deepEqual(plan, {
    checks: [],
    areas: [],
    probeRoutes: [],
    unknownFiles: [],
    warnings: [],
    unavailableChecks: [],
  });
});

test("probes use the affected entry even when several pages share a verification area", (t) => {
  const { root } = fixture(t);
  for (const [file, route] of [
    ["src/routes/rexonance-saga-s-quasar.tsx", "/rexonance-saga-s-quasar"],
    ["src/routes/teloboros-saga.tsx", "/rexonance-saga-s-quasar"],
    ["src/components/teloboros-saga/teloboros-saga.tsx", "/rexonance-saga-s-quasar"],
    ["src/routes/index.tsx", "/"],
    ["source-parts/src/components/cinematic/title-sequence.tsx/01.part", "/?opening=1"],
    ["src/routes/exhibition.tsx", "/exhibition"],
    ["src/components/gallery-tours/tours-page.tsx", "/gallery-tours"],
    ["src/styles-gallery-tour-theatre.css", "/gallery-tours"],
    ["src/components/world-map/world-map.tsx", "/world-map"],
    ["src/components/world/episode-page.tsx", "/world/ep/01"],
    ["src/routes/world_.ep.$no.tsx", "/world/ep/01"],
    ["src/routes/form-archive.tsx", "/form-archive"],
    ["src/components/transformation-lab/lab-stage.tsx", "/transformation-lab"],
    ["src/routes/ex-saga-driver.tsx", "/ex-saga-driver"],
    ["src/routes/characters/dante.tsx", "/characters/dante"],
    ["src/routes/characters/index.tsx", "/characters"],
    ["src/routes/managers/index.tsx", "/managers"],
    ["src/routes/riders/index.tsx", "/riders"],
    ["src/routes/riders/$id.tsx", "/riders/saga"],
    ["src/routes/search.tsx", "/search"],
  ]) {
    assert.deepEqual(planChecks({ root, files: [file] }).probeRoutes, [route], file);
  }
  const files = ["src/routes/world.tsx", "src/styles-world-map.css", "src/routes/world-map.tsx"];
  assert.deepEqual(planChecks({ root, files }).probeRoutes, ["/world", "/world-map"]);
});

test("page changes select the registry test even when it constructs the route filename", (t) => {
  const { root, write } = fixture(t);
  const registryTest = "scripts/site-page-registry.test.mjs";
  write(registryTest, "for (const page of SITE_PAGE_ENTRIES) read(page.path)");
  const selectsRegistry = (file) =>
    planChecks({ root, files: [file] }).checks.some((c) => c.args.includes(`./${registryTest}`));
  for (const file of [
    "src/routes/exhibition.tsx",
    "src/routes/gallery-tours.tsx",
    "src/routes/meta-unitas-saga.tsx",
    "src/routes/rexonance-saga-s-quasar.tsx",
    "src/routes/saga-cinema.tsx",
    "source-parts/src/routes/exhibition.tsx/01.part",
  ]) assert.ok(selectsRegistry(file), file);
  assert.ok(!selectsRegistry("src/components/exhibition/exhibition-bar.tsx"));
  assert.ok(!selectsRegistry("src/routes/characters/dante.tsx"));
  const registry = planChecks({ root, files: ["src/lib/site-page-registry.ts"] });
  assert.deepEqual(registry.probeRoutes, ["/", "/form-archive", "/library", "/search", "/world"]);
});

test("component and stylesheet probes follow their owning pages and retain related checks", (t) => {
  const { root, write } = fixture(t);
  write("scripts/verify-dante-dossier.mjs");
  write("scripts/verify-extreme-fightcard.mjs");
  write("scripts/dossier-cinema.test.mjs");
  for (const [file, routes, areas] of [
    ["src/components/world/lejas-page.tsx", ["/managers/lejas"], ["dossiers", "world"]],
    ["src/components/world/yoake-mamori-page.tsx", ["/characters/yoake-mamori"], ["dossiers", "world"]],
    ["src/components/world/related-page.tsx", ["/characters/luna", "/characters/terra"], ["dossiers", "world"]],
    ["source-parts/src/components/world/rider-page.tsx/01.part", ["/riders/saga"], ["dossiers"]],
    ["src/components/world/manager-stub.tsx", ["/managers/opus"], ["dossiers"]],
    ["src/styles-world-gallery.css", ["/gallery"], ["gallery", "world"]],
    ["src/styles-command-directory.css", ["/world"], ["dossiers", "world"]],
    ["src/components/account/login-page.tsx", ["/login"], ["navigation"]],
    ["src/styles-account-login.css", ["/login", "/staff-registration"], ["navigation"]],
    ["src/styles-download.css", ["/download"], ["navigation"]],
  ]) {
    const plan = planChecks({ root, files: [file] });
    assert.deepEqual(plan.probeRoutes, routes, file);
    assert.deepEqual(plan.areas, areas, file);
    if (areas.includes("dossiers"))
      assert.ok(plan.checks.some((c) => c.args.includes("./scripts/dossier-cinema.test.mjs")), file);
  }
  const p14 = planChecks({ root, files: ["src/styles-p14-calibration.css"] });
  assert.deepEqual(p14.probeRoutes, ["/rexonance-saga"]);
  assert.deepEqual(p14.checks.filter((c) => c.kind === "browser").map((c) => c.id), [
    "verify-rexonance-operability",
    "verify-rexonance-operability-webkit",
  ]);
});

test("command-deck, ring, portal, cast-side, sovereign, account, discussion and episode route stems resolve to targeted areas", (t) => {
  const { root, write } = fixture(t);
  write("scripts/verify-dante-dossier.mjs");
  write("scripts/verify-zeus-stability.mjs");
  write("scripts/command-deck-mode.test.mjs");
  write("scripts/ring-system.test.mjs");
  write("scripts/word-portal.test.mjs");
  write("scripts/sovereign-file.test.mjs");
  write("scripts/download-comments.test.mjs");
  write("scripts/discussion-pilot.test.mjs");
  write("scripts/dynamic-gui.test.mjs");
  write("scripts/fx-motion.test.mjs");
  write("scripts/chrome-unify.test.mjs");
  write("scripts/phrase-units.test.mjs");
  write("scripts/interaction-choreography.test.mjs");

  const mappedCases = [
    ["src/components/command-deck/command-deck.tsx", "opening"],
    ["src/styles-command-deck-works.css", "opening"],
    ["src/styles-home-directory.css", "opening"],
    ["src/components/ring/ring.tsx", "shared"],
    ["src/styles-ring-gallery.css", "gallery"],
    ["src/components/turn-card/turn-face.tsx", "world"],
    ["src/lib/cast-side.ts", "dossiers"],
    ["src/lib/word-portal-controller.ts", "world"],
    ["src/components/portal/word-portal-gate.tsx", "world"],
    ["src/lib/dynamic-gui.js", "shared"],
    ["src/styles-fx-motion.css", "shared"],
    ["src/styles-press-feedback.css", "shared"],
    ["src/styles-chrome-unify.css", "shared"],
    ["src/styles-sovereign-file.css", "zeus"],
    ["src/routes/download.tsx", "navigation"],
    ["src/routes/login.tsx", "navigation"],
    ["src/lib/load-while-document-active.ts", "navigation"],
    ["src/styles-account-login.css", "navigation"],
    ["src/routes/staff-registration.tsx", "navigation"],
    ["src/styles-discussion.css", "discussion"],
    ["src/components/discussion/site-discussion.tsx", "discussion"],
    ["src/routes/world_.ep.$no.tsx", "world"],
    ["src/lib/phrase-terms.generated.js", "shared"],
    ["src/styles-interaction-choreography.css", "shared"],
    ["src/styles-not-found.css", "navigation"],
  ];

  for (const [path, expectedArea] of mappedCases) {
    const plan = planChecks({ root, files: [path] });
    assert.deepEqual(plan.unknownFiles, [], path);
    assert.ok(plan.areas.includes(expectedArea), `${path} -> ${expectedArea}`);
    assert.ok(
      !plan.warnings.some((warning) => warning.includes("No narrow verification mapping")),
      path,
    );
  }

  const epPlan = planChecks({ root, files: ["src/routes/world_.ep.$no.tsx"] });
  assert.ok(epPlan.checks.some(({ id }) => id === "verify-episode-reading"));

  const zeusPlan = planChecks({ root, files: ["src/styles-sovereign-file.css"] });
  assert.ok(zeusPlan.checks.some(({ id }) => id === "verify-zeus-stability"));
  assert.ok(
    zeusPlan.checks
      .find(({ id }) => id === "selected-node-tests")
      ?.args.includes("./scripts/sovereign-file.test.mjs"),
  );

  const discussionPlan = planChecks({ root, files: ["src/styles-discussion.css"] });
  assert.ok(discussionPlan.checks.some(({ id }) => id === "verify-site-health"));
  assert.ok(
    discussionPlan.checks
      .find(({ id }) => id === "selected-node-tests")
      ?.args.includes("./scripts/discussion-pilot.test.mjs"),
  );

  const phrasePlan = planChecks({ root, files: ["src/lib/phrase-terms.generated.js"] });
  assert.ok(
    phrasePlan.checks
      .find(({ id }) => id === "selected-node-tests")
      ?.args.includes("./scripts/phrase-units.test.mjs"),
  );

  const choreographyPlan = planChecks({
    root,
    files: ["src/styles-interaction-choreography.css"],
  });
  assert.ok(
    choreographyPlan.checks
      .find(({ id }) => id === "selected-node-tests")
      ?.args.includes("./scripts/interaction-choreography.test.mjs"),
  );

  const notFoundPlan = planChecks({ root, files: ["src/styles-not-found.css"] });
  assert.ok(notFoundPlan.checks.some(({ id }) => id === "verify-route-history"));
});

test("shared CSS, special-site components, DB boundaries, domain utilities and brand-check source-parts map without falling back to unknownFiles", (t) => {
  const { root, write } = fixture(t);
  write("scripts/verify-extreme-fightcard.mjs");
  write("scripts/verify-special-controls.mjs");
  write("scripts/verify-meta-unitas-entry.mjs");
  write("scripts/verify-royal-exhibit-navigation.mjs");
  write("scripts/verify-dante-dossier.mjs");
  write("scripts/verify-zeus-stability.mjs");

  const expectedCases = [
    ["src/styles-site-chrome.css", "shared"],
    ["src/styles-site-display-fonts.css", "shared"],
    ["src/styles-site-metric-faces.css", "shared"],
    ["src/styles-android-performance.css", "shared"],
    ["src/styles-ios18-performance.css", "shared"],
    ["src/styles-ios27-enhancements.css", "shared"],
    ["src/styles-inner-interface.css", "shared"],
    ["src/styles-future-spectrum.css", "shared"],
    ["src/styles-future-spectrum-xdr.css", "shared"],
    ["src/future-spectrum-edge.png", "shared"],
    ["src/components/name-text.tsx", "shared"],
    ["src/components/optional-part-boundary.tsx", "shared"],
    ["src/components/legacy-data-retirement.tsx", "shared"],
    ["src/lib/render-quality.ts", "shared"],
    ["src/lib/image-recovery.ts", "shared"],
    ["src/lib/backdrop-press.ts", "shared"],
    ["src/lib/compact-stylesheet-groups.ts", "shared"],
    ["src/lib/preview-embedder-origin.ts", "shared"],
    ["src/lib/compound-seams.ts", "dossiers"],
    ["src/lib/name-breaks.ts", "shared"],
    ["src/lib/sweet-war.ts", "final-stage"],
    ["src/styles-sweet-war.css", "final-stage"],
    ["public/sweet-war-logo-640.webp", "final-stage"],
    ["src/lib/perf-hud.ts", "shared"],
    ["src/lib/perf-hud-gate.js", "shared"],
    ["src/lib/perf-hud-gate.d.ts", "shared"],
    ["src/lib/dialog-open-flag.js", "shared"],
    ["src/lib/page-zoom.js", "shared"],
    ["src/lib/name-break-rules.js", "shared"],
    ["src/lib/release-pending-images.js", "shared"],
    ["src/lib/retired-ultra-mode.ts", "shared"],
    ["src/lib/thumbnail-images.ts", "shared"],
    ["src/components/special/form-slider.tsx", "special"],
    ["src/components/special/saga-chapter-header.tsx", "special"],
    ["src/components/special/use-local-assembly-choice.ts", "special"],
    ["src/lib/special-site-sections.ts", "special"],
    ["src/lib/saga-reading-chapters.ts", "special"],
    ["src/lib/saga-form-selection.ts", "special"],
    ["src/lib/reveal-saga-form-tab.ts", "special"],
    ["src/lib/entry-playback.ts", "special"],
    ["src/lib/fitted-form-generation.ts", "special"],
    ["src/lib/fitted-undersuit.ts", "special"],
    ["src/lib/nanite-skin.ts", "special"],
    ["src/lib/nanite-surface-assets.js", "special"],
    ["src/lib/nanite-surface-assets.d.ts", "special"],
    ["src/styles-saga-reading.css", "special"],
    ["src/styles-saga-showcase.css", "special"],
    ["src/styles-saga-streamline.css", "special"],
    ["src/styles-showcase-cinema.css", "special"],
    ["src/styles-showcase-elevation.css", "special"],
    ["src/styles-stage-special.css", "special"],
    ["src/lib/db.ts", "server"],
    ["src/lib/method-not-allowed.ts", "server"],
    ["src/lib/site-operator.server.ts", "server"],
    ["src/lib/site-postgres-config.mjs", "server"],
    ["src/glsl.d.ts", "opening"],
    ["src/lib/atlas-scene-image.ts", "opening"],
    ["src/lib/error-component.tsx", "navigation"],
    ["src/lib/external-cinema-exit.js", "navigation"],
    ["src/lib/guarded-href.ts", "navigation"],
    ["src/lib/ipad-standalone-viewport.js", "navigation"],
    ["src/lib/local-history-return.ts", "navigation"],
    ["src/styles-recovery-tiles.css", "library"],
    ["src/styles-motion-edition.css", "world"],
    ["src/styles-film-direction.css", "world"],
    ["src/styles-other-artwork.css", "world"],
    ["src/lib/film-motion.js", "world"],
    ["src/lib/film-motion.d.ts", "world"],
    ["src/lib/orbit-wheel.js", "world"],
    ["src/lib/orbit-turn.js", "navigation"],
    ["src/lib/ready-poster-loader.js", "world"],
    ["src/lib/poster-swipe.ts", "world"],
    ["src/lib/poster-swipe.ts", "dream"],
    ["src/lib/poster-shuffle.ts", "world"],
    ["src/lib/poster-shuffle.ts", "dream"],
    ["src/lib/selection-arrival.js", "world"],
    ["src/components/cinematic/theme-video.tsx", "world"],
    ["src/components/cinematic/theme-video.tsx", "dream"],
    ["src/styles-theme-video.css", "world"],
    ["src/styles-theme-video.css", "dream"],
    ["src/lib/turn-track.ts", "world"],
    ["src/components/world/dog-dossier-prose.tsx", "dossiers"],
    ["src/styles-dogs-viewer.css", "dossiers"],
    ["src/styles-person-reading.css", "dossiers"],
    ["src/lib/cipher-ragnarok-profile.ts", "dossiers"],
    ["src/components/screening-ended.tsx", "dream"],
    ["src/styles-reading-astra.css", "dream"],
    ["src/styles-tablet-reading.css", "dream"],
    ["src/styles-cinema-archive-astra.css", "archive"],
    ["src/lib/floating-button-wait.ts", "zeus"],
    ["src/lib/reload-when-online.ts", "rexonance"],
    ["src/lib/use-exhibition-artwork-ready.ts", "exhibition"],
    ["source-parts/scripts/brand-check.mjs/01.part", "delivery"],
  ];

  for (const [path, expectedArea] of expectedCases) {
    const plan = planChecks({ root, files: [path] });
    assert.deepEqual(plan.unknownFiles, [], path);
    assert.ok(plan.areas.includes(expectedArea), `${path} -> ${expectedArea}`);
    assert.ok(
      !plan.warnings.some((warning) => warning.includes("No narrow verification mapping")),
      path,
    );
  }

  const specialPlan = planChecks({ root, files: ["src/components/special/form-slider.tsx"] });
  assert.ok(specialPlan.checks.some(({ id }) => id === "verify-rexonance-operability"));
  assert.ok(specialPlan.checks.some(({ id }) => id === "verify-teloboros-assembly"));
  assert.ok(!specialPlan.checks.some(({ id }) => id === "lint"));

  const repoRoot = fileURLToPath(new URL("..", import.meta.url));
  const walk = (dir) => {
    const files = [];
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) files.push(...walk(path));
      else files.push(path);
    }
    return files;
  };
  const repoFiles = [...walk(join(repoRoot, "src")), ...walk(join(repoRoot, "source-parts"))];
  const repoPlan = planChecks({ root: repoRoot, files: repoFiles });
  assert.deepEqual(repoPlan.unknownFiles, []);
});

test("integration checks stay registered and run only against the local production preview", () => {
  const pairs = [
    ["src/lib/startup-recovery.js", "startup-reading"],
    ["src/lib/poster-shuffle.ts", "poster-touch"],
    ["src/lib/poster-swipe.ts", "poster-touch"],
    ["src/components/world/world-poster-reel.tsx", "poster-touch"],
    ["src/components/dream-chapter/dream-chapter.tsx", "poster-touch"],
    ["src/lib/button-style.js", "liquid-glass-recovery"],
    ["src/lib/world-map-data.ts", "world-map-startup"],
    ["src/components/world/world-chrome.tsx", "side-menu-input"],
    ["src/lib/orbit-turn.js", "side-menu-input"],
    ["src/components/cinematic/theme-video.tsx", "world-theme-video"],
    ["src/lib/dossier-images.ts", "rider-portrait-delivery"],
    ["src/components/gallery/gallery-page.tsx", "gallery-post-recovery"],
    ["src/components/discussion/discussion.tsx", "discussion-post-recovery"],
    ["src/lib/dream-reader-state.js", "gallery-dream-preferences"],
    ...[
      "motion-preferences", "poster-expansion", "poster-polish", "poster-stepping",
      "screening-explorer", "screening-keyboard", "screening-recovery",
    ].map((id) => ["src/components/dream-chapter/dream-chapter.tsx", "dream-" + id]),
  ];
  for (const [file, id] of pairs) {
    const explicit = 'scripts/verify-' + id + '.mjs';
    for (const path of [file, explicit]) {
      const plan = planChecks({ files: [path] });
      const check = plan.checks.find((item) => item.id === "verify-" + id);
      assert.ok(check, path + " must select " + id);
      assert.equal(check.requiresProductionBuild, true);
      assert.equal(check.localOnly, true);
      assert.equal(check.baseUrlEnv, "BASE_URL");
      assert(!plan.warnings.some((warning) => warning.includes("no harness adapter")));
      if (id === "gallery-dream-preferences") assert.equal(check.env.T3_VERIFIER_LOCK, "parent");
    }
  }
});

test("splitting navigation and image metadata preserves full gates and history checks", () => {
  for (const path of [
    "scripts/build-thumbnail-variants.mjs", "src/lib/entry-artwork.ts",
    "src/components/route-scroll-guards.ts", "src/components/load-gate-controller.tsx",
  ]) {
    const plan = planChecks({ files: [path] });
    assert.deepEqual(plan.unknownFiles, [], path);
    const ids = plan.checks.map((check) => check.id);
    for (const id of ["lint", "typecheck", "test", "build"]) assert.ok(ids.includes(id), path + " " + id);
    if (path.startsWith("src/components/")) {
      for (const reader of ["dream", "document", "dossier", "world"])
        assert.ok(ids.includes("verify-" + reader + "-reading-history"), path + " " + reader);
    }
  }
});

test("a navigation runtime or deck change selects cold startup checks on both engines", (t) => {
  const { root, write } = fixture(t);
  write("scripts/verify-command-deck-startup.mjs");
  for (const path of [
    "src/components/load-gate-shell.tsx",
    "src/components/shared-navigation-shell.tsx",
    "src/components/shared-navigation-context.ts",
    "src/lib/shared-navigation-start.ts",
    "src/components/command-deck/command-deck.tsx",
    "src/components/route-scroll-landing.ts",
    "src/routes/__root.tsx",
    "scripts/verify-command-deck-startup.mjs",
  ]) {
    const { checks } = planChecks({ root, files: [path] });
    const startup = checks.filter((check) => check.id.startsWith("verify-command-deck-startup"));
    assert.deepEqual(startup.map((check) => check.env.PW_ENGINE), ["chromium", "webkit"], path);
    assert.ok(startup.every((check) => check.requiresProductionBuild), path);
    assert.ok(startup.every((check) => check.localOnly && check.baseUrlEnv === "BASE_URL"), path);
  }
});

test("Rexonance runs all profiles in separate pinned Chrome and WebKit processes", (t) => {
  const { root } = fixture(t);
  const script = "scripts/verify-rexonance-operability.mjs";
  for (const files of [
    [script],
    ["src/routes/rexonance-saga.tsx"],
    ["source-parts/src/components/rexonance-saga/rexonance-saga.tsx/01.part", script],
  ]) {
    const { checks } = planChecks({ root, files });
    const runs = checks.filter((check) => check.args[0] === script);
    assert.deepEqual(
      runs.map(({ id, browsers, env, timeoutMs }) => [id, browsers, env.PW_ENGINE, timeoutMs]),
      [
        ["verify-rexonance-operability", ["chrome"], "chromium", 180_000],
        ["verify-rexonance-operability-webkit", ["webkit"], "webkit", 900_000],
      ],
    );
    for (const check of runs) {
      assert.equal(check.env.PW_PROFILE, "");
      assert.equal(check.artifactDirEnv, "OUTPUT_DIR");
      assert.equal(check.baseUrlEnv, "BASE_URL");
    }
  }
});

test("Liquid Glass recovery covers both engines and all scenarios only on relevant changes", (t) => {
  const { root } = fixture(t);
  const script = "scripts/verify-liquid-glass-recovery.mjs";
  const channel = process.env.PW_BROWSER_CHANNEL === "chromium" ? "chromium" : "chrome";
  const runsFor = (files) =>
    planChecks({ root, files }).checks.filter((check) => check.args[0] === script);
  for (const files of [
    [script],
    ["src/routes/__root.tsx"],
    ["src/lib/button-style.js"],
    ["src/components/button-style-toggle.tsx"],
    ["src/components/world/world-chrome.tsx"],
    ["src/components/liquid-glass-defs.tsx"],
    ["src/styles-liquid-glass.css"],
    ["src/styles-liquid-glass-controls.css"],
    ["src/styles-liquid-glass-surfaces.css"],
    ["source-parts/src/components/world/world-chrome.tsx/01.part", script],
  ]) {
    const runs = runsFor(files);
    assert.deepEqual(
      runs.map(({ id, browsers, env }) => [id, browsers, env.BROWSER]),
      [
        ["verify-liquid-glass-recovery", [channel], "chromium"],
        ["verify-liquid-glass-recovery-webkit", ["webkit"], "webkit"],
      ],
      files.join(","),
    );
    assert.equal(runs[0].env.PW_BROWSER_CHANNEL, channel);
    for (const check of runs) {
      assert.equal(check.env.GLASS_CASES, "");
      assert.equal(check.baseUrlEnv, "BASE_URL");
      assert.ok(check.localOnly && check.requiresProductionBuild);
      assert.equal(check.timeoutMs, 900_000);
    }
  }
  assert.deepEqual(runsFor(["src/routes/world.tsx", "scripts/liquid-glass.test.mjs"]), []);
  rmSync(join(root, script));
  const missing = planChecks({ root, files: ["src/lib/button-style.js"] });
  assert.deepEqual(missing.unavailableChecks.map((check) => check.script), [script]);
});

test("Final Stage records check keyboard dismissal and reading position with both engines", () => {
  for (const file of ["src/components/final-stage/final-stage.tsx", "scripts/verify-final-stage-pickups.mjs"]) {
    const plan = planChecks({ files: [file] });
    const checks = plan.checks.filter((check) => check.id.startsWith("verify-final-stage-pickups"));
    assert.deepEqual(checks.map((check) => check.env.PW_ENGINE), ["chromium", "webkit"]);
    assert.ok(checks.every((check) => check.localOnly && check.requiresProductionBuild));
  }
});
