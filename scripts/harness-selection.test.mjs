import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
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
    "opening-controls",
    "command-deck",
    "command-deck-poster",
    "discussion-picture-recovery",
    "extreme-entry-readiness",
    "route-history",
    "login-chunk-navigation",
    "route-error-recovery",
    "route-warmup-deadline",
    "world-section-nav",
    "episode-reading",
    "archive-history-navigation",
    "gallery-controls-focus",
    "gallery-title-recovery",
    "gallery-viewer-polish",
    "world-reading-recovery",
    "world-archive-tools",
    "quick-search-recovery",
    "archive-query-hydration",
    "orbit-menu-dossier",
    "dream-reader-navigation",
    "dream-legibility",
    "transformation-lab-comparison",
    "dream-chapter-stage",
    "dream-navigation-recovery",
    "rexonance-operability",
    "site-health",
  ]) {
    write(`scripts/verify-${name}.mjs`);
  }
  return { root, write };
}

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
    ["src/styles-world-map.css", "world-archive-tools"],
    ["src/styles-ring-chrome.css", "orbit-menu-dossier"],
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
    assert.equal(check.baseUrlEnv, "BASE_URL");
    assert.deepEqual(check.args, [`scripts/verify-${id}.mjs`]);
    const explicit = planChecks({ root, files: check.args });
    assert.ok(explicit.checks.some((entry) => entry.id === check.id));
    assert.ok(!explicit.warnings.some((warning) => warning.includes("no harness adapter")));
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
    "src/styles-episode-page.css",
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
    assert.deepEqual(check.browsers, ["chrome", "webkit"]);
    assert.equal(check.baseUrlEnv, "BASE_URL");
    assert.equal(check.env.PW_BROWSER_CHANNEL, "chrome");
    assert.ok(!plan.warnings.some((warning) => warning.includes("no harness adapter")));
  }
  const unrelated = planChecks({ root, files: ["src/components/gallery/gallery-page.tsx"] });
  assert.ok(!unrelated.checks.some(({ id }) => id === "verify-episode-reading"));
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
    ["selected-node-tests", "verify-rexonance-operability"],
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
    unknownFiles: [],
    warnings: [],
    unavailableChecks: [],
  });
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
  write("scripts/verify-teloboros-assembly.mjs");
  write("scripts/verify-special-controls.mjs");
  write("scripts/verify-meta-unitas-entry.mjs");
  write("scripts/verify-royal-exhibit-navigation.mjs");
  write("scripts/verify-dante-dossier.mjs");
  write("scripts/verify-zeus-stability.mjs");
  write("scripts/verify-exhibition-tours.mjs");
  write("scripts/verify-saga-cinema-transition.mjs");

  const expectedCases = [
    ["src/styles-site-chrome.css", "shared"],
    ["src/styles-site-display-fonts.css", "shared"],
    ["src/styles-site-metric-faces.css", "shared"],
    ["src/styles-android-performance.css", "shared"],
    ["src/styles-ios18-performance.css", "shared"],
    ["src/styles-ios27-enhancements.css", "shared"],
    ["src/styles-inner-interface.css", "shared"],
    ["src/styles-future-spectrum.css", "shared"],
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
    ["src/lib/perf-hud.ts", "shared"],
    ["src/lib/perf-hud-gate.js", "shared"],
    ["src/lib/perf-hud-gate.d.ts", "shared"],
    ["src/lib/dialog-open-flag.js", "shared"],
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
    ["src/lib/ready-poster-loader.js", "world"],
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


test("a navigation runtime or deck change selects cold startup checks on both engines", (t) => {
  const { root, write } = fixture(t);
  write("scripts/verify-command-deck-startup.mjs");
  for (const path of [
    "src/components/load-gate-shell.tsx",
    "src/components/command-deck/command-deck.tsx",
    "src/components/route-scroll-landing.ts",
    "src/routes/__root.tsx",
    "scripts/verify-command-deck-startup.mjs",
  ]) {
    const { checks } = planChecks({ root, files: [path] });
    const startup = checks.filter((check) => check.id.startsWith("verify-command-deck-startup"));
    assert.deepEqual(startup.map((check) => check.env.PW_ENGINE), ["chromium", "webkit"], path);
    assert.ok(startup.every((check) => check.requiresProductionBuild), path);
  }
});
