import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { browserChannel } from "./runtime.mjs";

const repositoryRoot = fileURLToPath(new URL("../..", import.meta.url));
const browserTimeoutMs = 180_000;
const extraTest = "src/components/saga-cinema/saga-cinema-data.test.mjs";

// Route names, source names and test names use the same stems in most of the
// repository. Anchoring them to a stem boundary avoids matching asset IDs.
const areaStems = {
  opening:
    /^(?:a-opening|cinematic|opening|command-deck|home-directory|home-menu|ring-home|pwa|grok-pwa|favicon|app-icon|logo-title|atlas-scene-image)(?:[./-]|$)/,
  navigation:
    /^(?:b-routing|load-gate|loading-gate|load-error|load-while-document-active|offline-chunk-failure|not-found|error-component|still-pictures|build-still-phone-pictures|deception-world-poster-delivery-phone|route|router|skip-link|side-menu|home-menu|iphone-edge-menu|menu|compact-menu|orbit-menu|orbit-turn|local-nav|shared-navigation|stable-fragment|phone-landscape-menu|ipad-menu|ipad-standalone-viewport|transition|tap-through|device-shell|viewport|external-cinema|guarded-href|local-history-return|recovery-tiles|inspect-tablet-layout|download|login|account-login|account|staff-registration|command-support)(?:[./-]|$)/,
  world:
    /^(?:c-world|e2-world|stage-world|tablet-world|world|world_\.ep|ring-world|rising|mirage|pickup|re-dive|quote-transcript|episode|turn-card|turn-track|cast-side|cast-turn|build-cast-side|helpers\/cast-side|word-portal|build-word-portal|portal|anime-ui|film-motion|film-direction|keep-line-after-turn|motion-edition|orbit-wheel|other-artwork|ready-poster-loader|selection-arrival)(?:[./-]|$)/,
  dossiers:
    /^(?:d-dossiers|e1-dossiers|dossier|stage-dossier|tablet-dossier|ring-dossier|command-directory|sovereign-file|character|characters|civilian|manager|managers|rider|riders|dante|ciel|varg|lejas|yoake-mamori|dog-dossier|dogs-viewer|cipher-ragnarok|compound-seams|people-plate|file-end|person-reading|turn-card|turn-track|cast-side|build-cast-side|helpers\/cast-side|word-portal|build-word-portal|portal)(?:[./-]|$)/,
  archive:
    /^(?:archive|form-archive|ring-archive|command-archive|iframe|saga-form-archive|realm-form-archive|restore-archive|iphone-archive|cinema-archive-astra|dogs-viewer)(?:[./-]|$)/,
  gallery:
    /^(?:gallery|tablet-gallery|ring-gallery|command-gallery|artwork-stage|artwork-dialog|inspect-tablet-gallery)(?:[./-]|$)/,
  exhibition:
    /^(?:exhibition|use-exhibition|gallery-tour|gallery-tours|quote-exhibition|command-support)(?:[./-]|$)/,
  dream:
    /^(?:dream|stage-dream|ring-dream|anime-ui|reading-astra|tablet-reading|screening-ended|ready-poster-loader)(?:[./-]|$)/,
  rexonance:
    /^(?:rexonance|warm-rexonance|rider-rexonance|stage-rexonance|ring-special|capture-movie|assembly-movie|reload-when-online|heap-retainers|rx14|rx17|p14-calibration|audit-rexonance-94|(?:detail|probe|report|sample)-rexonance-audit94)(?:[./-]|$)/,
  "far-from": /^(?:far-from|saga-far-from)(?:[./-]|$)/,
  illusionculum: /^(?:illusionculum|saga-illusionculum|command-special)(?:[./-]|$)/,
  "meta-unitas": /^(?:meta-unitas|saga-meta-unitas|command-special)(?:[./-]|$)/,
  teloboros: /^(?:teloboros|build-teloboros)(?:[./-]|$)/,
  extreme: /^(?:extreme|stage-extreme|saga-extreme)(?:[./-]|$)/,
  "final-stage": /^(?:final-stage|stage-final-stage|royal-exhibit|sweet-war)(?:[./-]|$)/,
  special:
    /^(?:special\/|(?:special-site|special-sites|special-overlap|special-control|stage-special|saga-(?:reading|showcase|streamline|chapter|form-selection)|reveal-saga-form-tab|showcase-(?:cinema|elevation)|entry-playback|fitted-(?:form-generation|undersuit)|nanite-(?:skin|surface-assets))(?:[./-]|$))/,
  "saga-cinema": /^(?:saga-cinema|cinema-archive-astra)(?:[./-]|$)/,
  search: /^(?:search|quick-search)(?:[./-]|$)/,
  library:
    /^(?:library|inquiry|record|stage-library|ring-library|command-records|recovery-tiles)(?:[./-]|$)/,
  zeus: /^(?:zeus|manager-zeus|sovereign-file|floating-button-wait)(?:[./-]|$)/,
  discussion: /^(?:discussion|archive-discussion|build-discussion|poster-discussion)(?:[./-]|$)/,
  forms:
    /^(?:form-signature|form-pickup|form-slider|over-zeztz|kemonohen|explom|transformation-lab|(?:build-)?ex-saga-driver)(?:[./-]|$)/,
  shared:
    /^(?:chunk-retry|asset-loader|entry-artwork|auto-sized-image|viewport|rendering-profile|device-profile|colour-range|liquid|glass|frosted-controls|future-interface|button-style|content-protection|press-feedback|early-press|return-anchoring-gate|dynamic-gui|fx-motion|interaction-choreography|chrome-unify|command-chrome|ring|phrase-terms|phrase|build-phrase-terms|visual-paint|scroll-playhead|startup|stylesheet-recovery|measure-startup|site-fonts|site-page-registry|font-subsets|preview-host-bridge|route-css-delivery|legacy-data-retirement|name-text|optional-part-boundary|backdrop-press|compact-stylesheet-groups|component-sheet|(?:page-)?peak|plates?|plate-sheet|(?:episode|film|print)-plates|page-grounds|keep-read-content|hydration-handover|dialog-open-flag|page-zoom|image-recovery|name-break-rules|name-breaks|perf-hud|perf-hud-gate|preview-embedder-origin|release-pending-images|render-quality|retired-ultra-mode|thumbnail-images|android-performance|future-spectrum|inner-interface|ios18-performance|ios27-enhancements|saga-streamline|site-chrome|site-display-fonts|site-metric-faces)(?:[./-]|$)/,
  delivery:
    /^(?:build-release-identity|build-thumbnail-variants|build-embedded-archives|brand-check|nanite-surface-assets|vercel|delivery-verify|public-deployment|previous-production-main|switch-vercel-production|destructive-migration|preview-production|production-release|embedded-archives|assemble-source|fetch-source|fetch-public-assets|sync-source-parts|source-parts-parity|migrate)(?:[./-]|$)/,
  harness: /^(?:harness|web-harness|t3-harness|t3-worktree|site-health)(?:[./-]|$)/,
};

const sharedPaths =
  /^src\/(?:router\.tsx|routeTree\.gen\.ts|routes\/__root\.tsx|components\/(?:load-gate(?:-controller)?|shared-navigation-shell|skip-link|content-protection|world\/world-chrome)\.tsx|components\/(?:route-scroll-guards|shared-navigation-context)\.ts|styles(?:-(?:world-addon|world-common|stage|stage-shell|site-astra|name-words|chrome-elevation|route-transitions|route-transition|transition-cinema|control-optics|visual-astra|load-error))?\.css)$/;
const configPaths =
  /^(?:\.github\/workflows\/.*|package(?:-lock)?\.json|vite\.config\.ts|tsconfig\.json|eslint\.config\.mjs|vercel\.json|startup\.sh|\.vercelignore|\.env\.example)$/;
const implementationPaths =
  /^(?:t3\.json$|(?:src|public|server|scripts|archives|migrations|supabase)\/|\.(?:[cm]?[jt]sx?|css|glsl|html|toml|yaml|yml)$)/i;
const sharedAreas = ["opening", "navigation", "world", "archive"];
const fontTools = /^scripts\/(?:build_dw_parallax\.py|build-font-subsets\.mjs|verify-display-typography\.mjs|font-subsets\/(?:kanji\.py|woff2-glyphs\.mjs))$/;
// Keep a page-specific change in the same two-engine check as its fonts.
// These are the mastheads, responsive reading columns and search results
// measured in verify-display-typography.
const displaySources = new RegExp(
  [
    /^public\/fonts\/(?:dw-parallax\.woff2$|subsets\/)/,
    /^src\/components\/(?:search\/search-(?:page\.tsx|engine\.ts|ui\.tsx)|library\/library-page\.tsx|zeus-button\.tsx)$/,
    /^src\/components\/world\/(?:(?:world-(?:home|exploration|special)|episode-page|manager-stub|reveal-text)\.tsx|use-reading-fit\.ts|world-poster-reel\.css)$/,
    /^src\/components\/dream-chapter\/dream-(?:reading-room\.(?:tsx|css)|scene-reference\.css)$/,
    /^src\/lib\/(?:name-break-rules|phrase-units|phrase-fit)\.js$/,
    /^src\/styles(?:-(?:chrome-unify|dossier-horizon|dossier-zenith|people-plate|ring-library|world-artwork-stage|world-wall|world-horizon|stage-world|episode-page|home-directory|command-deck-works|film-direction|font-subsets-\w+|opening-fonts|site-display-fonts|reading-astra))?\.css$/,
  ].map((pattern) => pattern.source).join("|"),
);
const specialAreas = [
  "rexonance",
  "far-from",
  "illusionculum",
  "meta-unitas",
  "teloboros",
  "extreme",
  "final-stage",
];
const releaseTestAreas = ["delivery", "harness"];

const dreamLegibilityWidths = "320,390,768,1024,1194,1440";
const areaRoutes = {
  opening: "/",
  world: "/world",
  archive: "/form-archive",
  gallery: "/gallery",
  exhibition: "/exhibition",
  search: "/search",
  library: "/library",
  rexonance: "/rexonance-saga",
  dream: "/dream-chapter",
  extreme: "/extreme-saga",
  "far-from": "/far-from-saga",
  illusionculum: "/illusionculum-saga",
  "meta-unitas": "/meta-unitas-saga",
  "final-stage": "/final-stage",
  "saga-cinema": "/saga-cinema",
  teloboros: "/rexonance-saga-s-quasar",
  forms: "/ex-saga-driver",
  dossiers: "/characters/dante",
  zeus: "/managers/zeus",
};

// Some files live under another section's name. Keep its related checks
// and probe a page that actually loads the changed module or stylesheet.
const pageSources = new Map([
  ["src/future-spectrum-edge.png", { area: "shared", routes: ["/", "/world", "/dream-chapter", "/library"] }],
  ["src/components/world/lejas-page.tsx", { area: "dossiers", routes: ["/managers/lejas"] }],
  [
    "src/components/world/yoake-mamori-page.tsx",
    { area: "dossiers", routes: ["/characters/yoake-mamori"] },
  ],
  [
    "src/components/world/related-page.tsx",
    { area: "dossiers", routes: ["/characters/luna", "/characters/terra"] },
  ],
  ["src/components/world/rider-page.tsx", { routes: ["/riders/saga"] }],
  ["src/components/world/manager-stub.tsx", { routes: ["/managers/opus"] }],
  ["src/styles-world-gallery.css", { area: "gallery", routes: [areaRoutes.gallery] }],
  ["src/styles-command-directory.css", { area: "world", routes: [areaRoutes.world] }],
  ["src/components/account/login-page.tsx", { routes: ["/login"] }],
  ["src/styles-account-login.css", { routes: ["/login", "/staff-registration"] }],
  ["src/styles-download.css", { routes: ["/download"] }],
]);

const tourPrintSource = /^(?:scripts\/build-gallery-tour-covers\.mjs|public\/gallery\/tours\/g\d+-\d+\.webp)$/;
const episodePrintSource =
  /^(?:public\/episodes\/(?:(\d{2})\/cover-\d+|previews\/[\w-]+-288)\.webp|src\/lib\/episode-teaser-images\.ts)$/;

// Choose the page per normalized change, before merging areas. For example,
// the gallery and tours share checks but have different entry points.
function probeRoutesFor(source, areas) {
  const pageSource = pageSources.get(source);
  if (pageSource) return pageSource.routes;
  if (/^src\/lib\/menu-(?:page-context|section-focus)\.ts$/.test(source))
    return ["/exhibition", "/world/ep/01"];
  if (source === "scripts/verify-exhibition-tours.mjs") return ["/gallery-tours", "/exhibition"];
  if (source === "scripts/verify-artwork-recovery-layout.mjs") return ["/gallery-tours", "/saga-cinema"];
  if (source === "scripts/verify-over-zeztz-custom-art-layout.mjs")
    return ["/riders/over-zeztz"];
  if (tourPrintSource.test(source)) return ["/gallery-tours"];
  const print = episodePrintSource.exec(source);
  if (print) return print[1] ? [`/world/ep/${print[1]}`] : ["/world/ep/03", "/world/ep/06"];
  if (/(?:^|\/)(?:styles-|verify-)?gallery-tours?(?:[./-]|$)/.test(source))
    return ["/gallery-tours"];
  if (/(?:^|\/)(?:styles-|verify-)?world-map(?:[./-]|$)/.test(source)) return ["/world-map"];
  if (/(?:^|\/)(?:styles-|verify-)?transformation-lab(?:[./-]|$)/.test(source))
    return ["/transformation-lab"];
  if (
    /\/(?:world_\.ep\.\$no|(?:styles-)?episode-page|episode-route-meta|verify-episode-reading)/.test(
      source,
    )
  )
    return ["/world/ep/01"];
  if (/\/(?:cinematic\/title-sequence|styles-opening-|verify-opening-controls)/.test(source))
    return ["/?opening=1"];
  if (source === "src/routes/riders/$id.tsx") return ["/riders/saga"];
  const index = /^src\/routes\/(characters|managers|riders)\/index\.tsx$/.exec(source);
  if (index) return ["/" + index[1]];
  if (source === "src/routes/teloboros-saga.tsx") return [areaRoutes.teloboros];
  const page = /^src\/routes\/((?:(?:characters|managers)\/)?[a-z][a-z0-9-]*)\.tsx$/.exec(source);
  if (page && areas.length) return [page[1] === "index" ? "/" : "/" + page[1]];
  const targets = areas.flatMap((area) =>
    area === "special" ? specialAreas : area === "shared" ? sharedAreas : [area],
  );
  if (source === "src/lib/site-page-registry.ts") targets.push("library", "search");
  return targets.map((area) => areaRoutes[area]).filter(Boolean);
}

// The lead-image policy is shared by the server preload and the mounted deck.
const commandDeckSource =
  /^src\/(?:components\/command-deck\/|lib\/command-deck-poster\.ts$|styles-command-deck[^/]*\.css$)/;
const leadPosterDependency =
  /^(?:src\/(?:components\/(?:command-deck|artwork-stage)\/|lib\/command-deck-poster\.ts$|routes\/index\.tsx$|styles-(?:command-deck[^/]*|artwork-stage)\.css$)|public\/(?:deception-world-poster-delivery(?:-\d+)?|work-posters\/world-1-384)\.webp$)/;

// Each entry describes a checked-in verifier that propagates failed assertions.
// The existing scripts differ in URL, engine and screenshot environment names.
// "chromium" accepts PW_BROWSER_CHANNEL. Resolve it to the actual channel in
// plans and reports. "chrome" and "webkit" are fixed browser requirements.
// The four readers share a driver and the route guard. A change to an
// individual reader should run its own real Back/Forward journey.
const readingHistorySuites = Object.entries({
  world: /\/(?:world-reading-section|rider-return-state|world-home)\.tsx?$/,
  dream: /\/(?:dream-story-navigation|dream-chapter-navigation|dream-chapter)\.(?:js|tsx)$/,
  dossier: /\/(?:dossier-orbit|dossier-anchor-frame|dossier-reader)\.tsx?$/,
  document: /\/(?:inquiry-navigation|world-reading-section|dream-chapter-navigation)\.(?:js|tsx?)$/,
}).map(([reader, match]) => ({
  id: reader + "-reading-history",
  match,
  browsers: ["chromium"],
  requiresProductionBuild: true,
  localOnly: true,
  timeoutMs: 900000,
  readingHistory: true,
}));

// Exercise the built routes in isolation. Several of these probes deliberately
// fail image requests, chunks or mock POSTs and must never target a live site.
const localProductionChecks = [
  {
    id: "startup-reading",
    match:
      /\/(?:__root|router|load-gate(?:-controller)?|shared-navigation-[^/]+|route-scroll-guards|startup-recovery|entry-artwork|route-initial-hash-scroll|return-anchoring-gate)\.(?:[jt]sx?)$/,
  },
  {
    id: "stylesheet-recovery",
    match:
      /^(?:src\/(?:lib\/stylesheet-recovery\.js|routes\/__root\.tsx)|scripts\/(?:grok-pwa-shared|verify-stylesheet-recovery)\.mjs)$/,
  },
  {
    id: "side-menu-input",
    match:
      /\/(?:(?:world-chrome|menu-page-context|menu-section-focus|styles-ring-chrome|styles-orbit-menu)\.(?:tsx?|css)|orbit-turn\.js)$/,
    env: { MENU_ENGINES: "chrome" },
  },
  {
    id: "rider-portrait-delivery",
    match:
      /\/(?:rider-page|file-end|dossier-images|thumbnail-images|image-recovery|build-thumbnail-variants)\.(?:mjs|tsx?)$/,
  },
  {
    id: "gallery-dream-preferences",
    match:
      /\/(?:gallery-page|gallery-preferences|dream-reader-state|dream-reading-room|dream-story-navigation)\.[jt]sx?$/,
    env: { T3_VERIFIER_LOCK: "parent" },
  },
  {
    id: "render-quality-recovery",
    match: /\/(?:render-quality(?:-control)?\.tsx?|device-profile-gate\.js)$/,
  },
  {
    id: "dream-reading-room-recovery",
    match:
      /^(?:scripts\/verify-dream-reading-room-recovery\.mjs|src\/components\/dream-chapter\/(?:dream-reading-room\.(?:tsx|css)|dream-reading-launcher\.tsx|dream-dialog-history\.ts|dream-reading-style\.ts))$/,
    artifactDirEnv: "OUTPUT_DIR",
    variants: [
      { env: { BROWSER: "chrome" } },
      { suffix: "-webkit", browsers: ["webkit"], env: { BROWSER: "webkit" } },
    ],
  },
  ...["discussion", "gallery"].map((area) => ({
    id: area + "-post-recovery",
    match:
      area === "discussion"
        ? /\/(?:discussion|site-discussion|gallery-discussion-post-fixture)\.(?:mjs|tsx?)$/
        : /\/(?:gallery-page|gallery-community-client|gallery-discussion-post-fixture)\.(?:mjs|tsx?)$/,
  })),
  ...[
    "motion-preferences",
    "poster-expansion",
    "poster-polish",
    "poster-stepping",
    "screening-explorer",
    "screening-keyboard",
    "screening-recovery",
  ].map((id) => ({
    id: "dream-" + id,
    match:
      /\/(?:dream-chapter|dream-screening-[^/]+|dream-motion|thumbnail-images|image-recovery|ready-poster-loader|poster-swipe|poster-shuffle|styles-dream-[^/]+)\.(?:[jt]sx?|css)$/,
    ...(id.startsWith("screening-") ? { artifactDirEnv: "AUDIT_OUT" } : {}),
  })),
  {
    id: "liquid-glass-recovery",
    match:
      /^src\/(?:routes\/__root\.tsx|components\/(?:world\/world-chrome|button-style-toggle|liquid-glass-defs)\.tsx|lib\/button-style\.js|styles-liquid-glass(?:-[^/]+)?\.css)$/,
    // Keep both engines checking that old saved values cannot restore the retired option.
    env: { GLASS_CASES: "" },
    variants: [
      { env: { BROWSER: "chromium" } },
      { suffix: "-webkit", browsers: ["webkit"], env: { BROWSER: "webkit" } },
    ],
  },
].map((suite) => ({
  browsers: ["chromium"],
  requiresProductionBuild: true,
  localOnly: true,
  timeoutMs: 900_000,
  ...suite,
}));

const browserSuites = [
  ...readingHistorySuites,
  {
    id: "world-theme-landing",
    match: /\/(?:theme-video\.tsx|styles-theme-video\.css)$/,
    browsers: ["chromium"],
    requiresProductionBuild: true,
    localOnly: true,
    variants: [
      { env: { PW_ENGINE: "chromium" } },
      { suffix: "-webkit", browsers: ["webkit"], env: { PW_ENGINE: "webkit" } },
    ],
  },
  {
    id: "world-theme-video",
    match: /\/(?:theme-video|world-annex-sections)\.tsx$|\/styles-theme-video\.css$/,
    browsers: ["chromium"],
    requiresProductionBuild: true,
    localOnly: true,
    timeoutMs: 480000,
  },
  {
    id: "rider-form-navigation",
    match: /\/(?:use-rider-form-history|rider-page|slide-open-control)\.tsx?$/,
    browsers: ["chromium"],
    requiresProductionBuild: true,
    localOnly: true,
  },
  {
    id: "archive-comparison-controls",
    match:
      /\/(?:archive-comparison[^/]*|(?:saga|realm)-form-archive(?:-embedded)?)\.(?:js|css|html)$/,
    browsers: ["chromium"],
    env: { IFRAME: "true" },
    requiresProductionBuild: true,
    localOnly: true,
    timeoutMs: 480000,
  },
  {
    id: "archive-shareable-state",
    match:
      /\/(?:form-archive|archive-shareable-state|archive-selection-history|(?:saga|realm)-form-archive(?:-embedded)?)\.(?:tsx?|js|html)$/,
    browsers: ["chromium"],
    requiresProductionBuild: true,
    localOnly: true,
    timeoutMs: 480000,
  },
  {
    id: "command-deck-poster",
    match: leadPosterDependency,
    browsers: ["webkit"],
    env: { PW_BROWSER: "webkit", PW_BROWSER_CHANNEL: "" },
    requiresProductionBuild: true,
    localOnly: true,
  },
  {
    id: "command-deck",
    match: commandDeckSource,
    browsers: ["chrome", "webkit"],
    requiresProductionBuild: true,
    localOnly: true,
    artifactDirEnv: "DECK_SHOTS_DIR",
    timeoutMs: 600000,
  },
  {
    id: "home-menu-mixed-input",
    match:
      /^(?:src\/(?:styles-(?:command-deck-horizon|command-chrome)\.css|components\/command-deck\/home-side-menu\.tsx|lib\/press-feedback\.js)|scripts\/verify-home-menu-mixed-input\.mjs)$/,
    browsers: ["chromium"],
    requiresProductionBuild: true,
    localOnly: true,
  },
  {
    id: "command-deck-startup",
    match:
      /^(?:src\/(?:components\/(?:command-deck\/|load-gate[^/]*\.tsx$|(?:route-scroll-[^/]+|shared-navigation-(?:shell|context))\.tsx?$)|lib\/shared-navigation-start\.ts$|routes\/(?:index|__root)\.tsx$)|scripts\/verify-command-deck-startup\.mjs$)/,
    localOnly: true,
    requiresProductionBuild: true,
    timeoutMs: 120_000,
    variants: [
      { env: { PW_ENGINE: "chromium" } },
      { suffix: "-webkit", browsers: ["webkit"], env: { PW_ENGINE: "webkit" } },
    ],
  },
  {
    // The wall of pictures that builds itself below the first screen.
    id: "home-assembly",
    match:
      /^(?:src\/(?:lib\/command-deck-assembly\.ts|styles-home-directory\.css)|scripts\/verify-home-assembly\.mjs)$/,
    browsers: ["chrome", "webkit"],
    requiresProductionBuild: true,
    localOnly: true,
    // Five windows in two engines, one after the other: the release runner
    // took 248 to 291 s over it where it passed (runs 1184 to 1190,
    // 2026-12-24), of the 300 s it had.
    timeoutMs: 420_000,
  },
  {
    id: "opening-controls",
    browsers: ["chromium"],
    areas: ["opening"],
    artifactDirEnv: "OUTPUT_DIR",
    env: { PW_ENGINE: "chrome" },
  },
  {
    id: "route-history",
    browsers: ["chromium"],
    areas: ["navigation"],
  },
  {
    id: "skip-link-fallback",
    browsers: ["chromium"],
    match:
      /^src\/(?:components\/(?:skip-link|gallery-tours\/tours-page|saga-cinema\/saga-cinema|teloboros-saga\/teloboros-saga)\.tsx|routes\/(?:__root|exhibition)\.tsx|styles-(?:route-transitions|press-feedback|chrome-elevation|teloboros-saga)\.css)$/,
    requiresProductionBuild: true,
    localOnly: true,
  },
  {
    id: "login-chunk-navigation",
    match:
      /^src\/(?:routes\/login\.tsx|components\/account\/login-page\.tsx|lib\/load-while-document-active\.ts)$/,
    browsers: ["chrome", "webkit"],
    requiresProductionBuild: true,
    localOnly: true,
  },
  {
    id: "route-error-recovery",
    browsers: ["chromium"],
    areas: ["navigation"],
    requiresProductionBuild: true,
    artifactDirEnv: "QA_SCREENSHOT_DIR",
  },
  {
    id: "route-sheet-recovery",
    browsers: ["chromium"],
    match: /^(?:src\/lib\/route-sheets\.ts|scripts\/verify-route-sheet-recovery\.mjs)$/,
    requiresProductionBuild: true,
    localOnly: true,
  },
  {
    id: "route-warmup-deadline",
    browsers: ["chromium"],
    match: /(?:load(?:ing)?-gate|route-warmup-deadline)/,
    requiresProductionBuild: true,
    env: { QA_ONE_CASE: "" },
  },
  {
    id: "world-section-nav",
    browsers: ["chromium"],
    areas: ["world"],
  },
  {
    id: "world-slide-hover",
    match: /^src\/(?:lib\/press-feedback\.js|styles-(?:dossier-reader|saga-streamline|world-refine)\.css)$/,
    browsers: ["chromium"],
    requiresProductionBuild: true,
    localOnly: true,
  },
  // A checks each marked paragraph and its hit targets on both engines.
  // The longer Chromium-only gesture and return journeys remain available
  // through the full standalone verifier.
  {
    id: "word-portal",
    match: /^(?:scripts\/build-word-portal-world\.mjs|src\/(?:lib\/word-portal-[^/]+\.ts|components\/portal\/word-portal-[^/]+\.tsx?|styles-word-portal[^/]*\.css))$/,
    browsers: ["chromium"],
    requiresProductionBuild: true,
    localOnly: true,
    timeoutMs: 900_000,
    env: { PHASES: "A" },
    variants: [
      { env: { PW_ENGINE: "chromium" } },
      { suffix: "-webkit", browsers: ["webkit"], env: { PW_ENGINE: "webkit" } },
    ],
  },
  {
    id: "episode-reading",
    assets: episodePrintSource,
    match:
      /^(?:scripts\/world-reading-scale\.mjs|src\/(?:lib\/(?:menu-page-context|menu-section-focus|episode-route-meta)\.ts|routes\/world_\.ep\.\$no\.tsx|components\/world\/(?:episode-pages?(?:-data)?\.tsx?|world-chrome\.tsx|world-home\.tsx|use-reading-fit\.ts|dossier-reader\.tsx)|styles-(?:episode-page|ring-chrome|world-astra|world-common|dossier-reader|dossier-zenith|stage-dossier|person-reading)\.css))$/,
    timeoutMs: 900_000,
    browsers: ["chromium", "webkit"],
  },
  {
    id: "iphone-edge-menu",
    match:
      /\/(?:side-menu-edge-swipe(?:\.test)?\.[cm]?[jt]s|side-menu-swipe-lifecycle\.js|world-chrome\.tsx|styles-ring-chrome\.css)$/,
    browsers: ["chromium", "webkit"],
    requiresProductionBuild: true,
    artifactDirEnv: "ARTIFACT_DIR",
    localOnly: true,
    timeoutMs: 600000,
  },
  {
    id: "compact-menu-motion",
    match:
      /\/(?:compact-menu-motion\.js|(?:ipad-menu-mode|phone-landscape-menu)\.(?:js|tsx)|styles-phone-landscape-menu\.css)$/,
    browsers: ["chromium", "webkit"],
    requiresProductionBuild: true,
    artifactDirEnv: "OUT_DIR",
    localOnly: true,
  },
  {
    id: "menu-roster-redesign",
    match:
      /\/(?:world-chrome|external-cinema-link|world-annex(?:-data)?|dream-chapter(?:-data)?)\.tsx?$|\/styles-(?:ring-chrome|world-cast-directory|dream-annex)\.css$/,
    browsers: ["chromium", "webkit"],
    localOnly: true,
    requiresProductionBuild: true,
  },
  {
    id: "dossier-roster-contrast",
    match: /^(?:src\/styles-ring-dossier\.css|scripts\/verify-dossier-roster-contrast\.mjs)$/,
    browsers: ["chromium"],
    localOnly: true,
    requiresProductionBuild: true,
  },
  {
    id: "dossier-ciel-reading",
    browsers: ["chromium"],
    match: /^(?:src\/(?:components\/(?:zeus-button|world\/(?:dossier-orbit|manager-stub))\.tsx|lib\/zeus-surface\.ts|styles-(?:chrome-elevation|stage-dossier|dossier-reading|ring-dossier|fx-motion|dynamic-gui|sovereign-file)\.css)|scripts\/(?:verify-dossier-ciel-reading|dossier-ciel-viewports)\.mjs)$/,
    localOnly: true,
    requiresProductionBuild: true,
    timeoutMs: 180_000,
    variants: [
      { env: { PW_BROWSER: "chromium" } },
      { suffix: "-motion", env: { PW_BROWSER: "chromium", PW_DOSSIER_MOTION: "normal" } },
      { suffix: "-webkit", browsers: ["webkit"], env: { PW_BROWSER: "webkit" } },
      {
        suffix: "-webkit-motion",
        browsers: ["webkit"],
        env: { PW_BROWSER: "webkit", PW_DOSSIER_MOTION: "normal" },
      },
    ],
  },
  {
    id: "orbit-menu-dossier",
    browsers: ["chromium"],
    match:
      /\/(?:(?:styles-ring-(?:chrome|dossier)|dossier-orbit)\.(?:css|tsx?)|world-chrome\.tsx|orbit-(?:wheel|turn)\.js)$/,
    localOnly: true,
    timeoutMs: 360000,
  },
  {
    id: "world-reader-journey",
    browsers: ["chromium"],
    match: /(?:world-home|rider-return-state|world-artwork-stage|world-reader-journey)/,
    artifactDirEnv: "OUT_DIR",
  },
  {
    id: "world-reading-recovery",
    browsers: ["chromium"],
    match:
      /\/(?:use-world-cast-directory|rider-return-state|world-annex(?:-early-input|-sections)?|world-home|zeus-button-context)\.tsx?$/,
    requiresProductionBuild: true,
    localOnly: true,
  },
  {
    id: "world-map-startup",
    browsers: ["chromium"],
    match:
      /^src\/(?:(?:routes|components\/world-map)\/world-map\.tsx|components\/world-map\/world-map-(?:history|layout)\.ts|lib\/world-map-(?:data|search)\.ts|styles-world-map\.css)$/,
    requiresProductionBuild: true,
    localOnly: true,
  },
  {
    id: "world-map-chronology",
    browsers: ["chromium"],
    match:
      /^(?:scripts\/verify-world-map-chronology\.mjs|src\/(?:(?:routes|components\/world-map)\/world-map\.tsx|components\/world-map\/world-map-(?:history|layout)\.ts|lib\/world-map-(?:data|search)\.ts|styles-world-map\.css))$/,
    artifactDirEnv: "AUDIT_OUT",
    timeoutMs: 900_000,
    requiresProductionBuild: true,
    localOnly: true,
    variants: [
      { env: { BROWSER: "chrome" } },
      { suffix: "-webkit", browsers: ["webkit"], env: { BROWSER: "webkit" } },
    ],
  },
  {
    id: "world-archive-tools",
    browsers: ["chromium"],
    timeoutMs: 360000,
    match:
      /\/(?:(?:styles-)?world-(?:map|record-context)|world-annex(?:-data|-sections)?)\.(?:tsx?|css)$/,
    artifactDirEnv: "AUDIT_OUT",
    requiresProductionBuild: true,
    localOnly: true,
  },
  {
    id: "archive-history-navigation",
    browsers: ["chromium"],
    areas: ["archive"],
    env: { IFRAME: "false" },
  },
  {
    id: "dante-dossier",
    areas: ["dossiers"],
    artifactDirEnv: "OUTPUT_DIR",
    env: { PW_ENGINE: "chromium" },
  },
  {
    id: "gallery-controls-focus",
    areas: ["gallery"],
    browsers: ["chrome", "webkit"],
    artifactDirEnv: "OUTPUT_DIR",
  },
  {
    id: "gallery-title-recovery",
    match: /\/(?:gallery-page|gallery-title[^/]*|styles-gallery)\.(?:tsx?|css)$/,
    browsers: ["chrome", "webkit"],
    artifactDirEnv: "OUTPUT_DIR",
    localOnly: true,
  },
  {
    id: "gallery-viewer-polish",
    match: /\/(?:gallery-viewer[^/]*|gallery-page|styles-gallery)\.(?:tsx?|css)$/,
    browsers: ["chrome", "webkit"],
    artifactDirEnv: "OUTPUT_DIR",
    localOnly: true,
  },
  {
    id: "exhibition-tours",
    browsers: ["chromium"],
    areas: ["exhibition"],
    artifactDirEnv: "OUTPUT_DIR",
    env: { PW_BROWSER: "chromium" },
  },
  {
    id: "exhibition-discovery",
    browsers: ["chromium"],
    match:
      /(?:exhibition|gallery-tours|quote-exhibition|\/menu-(?:page-context|section-focus)\.ts$|^src\/lib\/(?:route-family|viewport-chrome)\.js$)/,
    artifactDirEnv: "OUTPUT_DIR",
    env: { PW_BROWSER: "chromium" },
    localOnly: true,
  },
  {
    id: "dream-navigation-recovery",
    browsers: ["chromium"],
    areas: ["dream"],
    env: { PW_ENGINE: "chromium" },
    requiresProductionBuild: true,
  },
  {
    id: "dream-legibility",
    match:
      /^src\/(?:styles-(?:(?:stage-|ring-|font-subsets-)?dream(?:-[^/]+)?|reading-astra|tablet-reading)\.css|components\/dream-chapter\/.+\.(?:css|tsx)|routes\/dream-chapter\.tsx)$/,
    artifactDirEnv: "AUDIT_OUT",
    requiresProductionBuild: true,
    localOnly: true,
    timeoutMs: 600_000,
    // The runner starts one process per check. This verifier reads one BROWSER.
    variants: [
      { env: { BROWSER: "chrome", PW_WIDTHS: dreamLegibilityWidths, FORCED_COLORS: "0" } },
      {
        suffix: "-forced-colors",
        env: { BROWSER: "chrome", PW_WIDTHS: "320", FORCED_COLORS: "1" },
      },
      {
        suffix: "-webkit",
        browsers: ["webkit"],
        env: { BROWSER: "webkit", PW_WIDTHS: dreamLegibilityWidths, FORCED_COLORS: "0" },
      },
    ],
  },
  {
    id: "dream-reader-navigation",
    browsers: ["chromium"],
    match: /\/(?:dream-chapter|dream-story-navigation)\.tsx$/,
    artifactDirEnv: "AUDIT_OUT",
    requiresProductionBuild: true,
    localOnly: true,
  },
  {
    id: "dream-chapter-stage",
    match: /(?:dream-chapter|dream-stage)/,
    baseUrlEnv: "BASE",
    browsers: ["chrome", "webkit"],
    artifactDirEnv: "AUDIT_OUT",
    env: { CASES: "", LIVE_FONTS: "0" },
  },
  {
    id: "rexonance-operability",
    areas: ["rexonance"],
    artifactDirEnv: "OUTPUT_DIR",
    env: { PW_PROFILE: "" },
    variants: [
      { env: { PW_ENGINE: "chromium" } },
      // WebKit runs every profile serially, unlike the sharded Chrome CI gate.
      {
        suffix: "-webkit",
        browsers: ["webkit"],
        env: { PW_ENGINE: "webkit" },
        timeoutMs: 900_000,
      },
    ],
  },
  {
    id: "extreme-fightcard",
    browsers: ["chromium"],
    areas: ["extreme"],
    artifactDirEnv: "AUDIT_OUT",
  },
  {
    id: "transformation-lab-comparison",
    match: /\/(?:transformation-lab|lab-stage)\.tsx$/,
    browsers: ["webkit"],
    requiresProductionBuild: true,
    localOnly: true,
    // The same cases as one run, in two halves: together they fill the whole
    // limit on a runner that draws in software.
    variants: [
      { env: { LAB_PART: "transport" } },
      { suffix: "-figure", env: { LAB_PART: "figure" } },
    ],
  },
  {
    id: "teloboros-assembly",
    areas: ["teloboros"],
    browsers: ["chrome", "webkit"],
    requiresProductionBuild: true,
  },
  {
    id: "ex-saga-driver",
    match: /^(?:scripts\/build-ex-saga-driver-previews\.mjs|src\/(?:components\/ex-saga-driver\/|styles-ex-saga-driver\.css$|routes\/ex-saga-driver\.tsx$))/,
    browsers: ["chromium"],
    requiresProductionBuild: true,
    localOnly: true,
    variants: [
      { env: { PW_ENGINE: "chromium" } },
      { suffix: "-webkit", browsers: ["webkit"], env: { PW_ENGINE: "webkit" } },
    ],
  },
  {
    id: "special-controls",
    areas: ["illusionculum"],
    env: { PW_ENGINE: "chromium" },
  },
  {
    id: "meta-unitas-entry",
    areas: ["meta-unitas"],
    artifactDirEnv: "OUTPUT_DIR",
    browsers: ["webkit"],
    env: { PW_ENGINE: "webkit", ENTRY_PROFILE: "phone", EXPECT_BROKEN: "0" },
  },
  {
    id: "royal-exhibit-navigation",
    areas: ["final-stage"],
    browsers: ["webkit"],
    requiresProductionBuild: true,
  },
  {
    id: "saga-cinema-transition",
    browsers: ["chromium"],
    areas: ["saga-cinema"],
    artifactDirEnv: "OUTPUT_DIR",
    env: { PW_ENGINE: "chromium" },
  },
  {
    id: "artwork-recovery-layout",
    assets: tourPrintSource,
    match:
      /^src\/(?:components\/(?:gallery-tours\/(?:tours-page\.tsx|tour-(?:entrance\.tsx|theatre\.tsx|data\.ts))|saga-cinema\/saga-cinema\.(?:tsx|css)|zeus-button\.tsx)|styles-gallery-tour-(?:entrance|theatre)\.css|lib\/release-pending-images\.js)$/,
    browsers: ["chromium"],
    requiresProductionBuild: true,
    localOnly: true,
    variants: [
      { env: { PW_ENGINE: "chromium" } },
      { suffix: "-webkit", browsers: ["webkit"], env: { PW_ENGINE: "webkit" } },
    ],
  },
  {
    id: "extreme-entry-readiness",
    match: /(?:\/extreme-entry(?:-sequence|-stage)?\.tsx?|\/extreme-suitup-engine\.ts)$/,
    requiresProductionBuild: true,
    localOnly: true,
  },
  {
    id: "discussion-picture-recovery",
    match:
      /(?:\/components\/discussion\/site-discussion\.tsx|\/lib\/discussion\/(?:registry|image-assets\.generated)\.ts)$/,
    requiresProductionBuild: true,
    localOnly: true,
  },
  {
    // What is on screen keeps its place while web faces, comments and measured
    // cards arrive.
    id: "first-visit-layout",
    match:
      /^src\/(?:styles-(?:stage-final-stage|search|discussion|world-common)\.css|components\/(?:discussion\/discussion(?:-shell)?|world\/world-annex)\.tsx)$/,
    requiresProductionBuild: true,
    localOnly: true,
    variants: [
      { env: { PW_ENGINE: "chromium" } },
      { suffix: "-webkit", browsers: ["webkit"], env: { PW_ENGINE: "webkit" } },
    ],
  },
  {
    id: "quick-search-recovery",
    browsers: ["chrome", "webkit"],
    match:
      /\/(?:quick-search[^/]*|use-quick-search-catalogue|recover-search-catalogue|search-data)\.tsx?$/,
    requiresProductionBuild: true,
    localOnly: true,
  },
  {
    id: "archive-query-hydration",
    match:
      /^src\/(?:routes\/(?:library|search)\.tsx|components\/(?:library\/library|search\/search)-(?:route-)?page\.tsx|lib\/load-while-document-active\.ts)$/,
    browsers: ["chrome", "webkit"],
    requiresProductionBuild: true,
    localOnly: true,
  },
  {
    // What a reader on a slow line already has when React takes the page over.
    id: "hydration-handover",
    match:
      /^src\/(?:routes\/__root\.tsx|lib\/(?:early-press|route-family)\.js|lib\/zeus-button-context\.ts|components\/world\/use-world-mode\.ts|components\/account\/login-page\.tsx|styles(?:-world-addon|-account-login)?\.css)$/,
    requiresProductionBuild: true,
    localOnly: true,
    timeoutMs: 300_000,
    variants: [
      { env: { BROWSER: "chrome" } },
      { suffix: "-webkit", browsers: ["webkit"], env: { BROWSER: "webkit" } },
    ],
  },
  {
    id: "search-observatory",
    areas: ["search"],
    artifactDirEnv: "OUTPUT_DIR",
    env: { PW_ENGINE: "chromium" },
  },
  {
    id: "record-discovery",
    areas: ["library"],
    artifactDirEnv: "AUDIT_OUT",
    env: { QA_ENGINE: "chromium", QA_WIDTH: "" },
  },
  {
    id: "zeus-stability",
    areas: ["zeus"],
  },
  {
    id: "form-signatures",
    areas: ["forms"],
    artifactDirEnv: "AUDIT_OUT",
    env: { PW_ENGINE: "chromium", PW_WIDTH: "" },
  },
  {
    id: "over-zeztz-custom-art-layout",
    match: /^(?:src\/styles-pickup-cinema\.css|scripts\/verify-over-zeztz-custom-art-layout\.mjs)$/,
    browsers: ["chromium"],
    localOnly: true,
    requiresProductionBuild: true,
  },
  {
    id: "content-protection",
    match: /(?:content-protection)/,
  },
  {
    id: "site-health",
    browsers: ["chromium"],
    areas: ["far-from", "server", "discussion"],
    timeoutMs: 600_000,
  },
  ...localProductionChecks,
  {
    id: "display-typography",
    browsers: ["chromium"],
    match: displaySources,
    assets: fontTools,
    localOnly: true,
    requiresProductionBuild: true,
    // Phone includes rotation and the 320px reading flow. Keep both cold
    // high-resolution profiles together in their own run on each engine.
    timeoutMs: 360_000,
    variants: [
      { env: { PW_ENGINE: "chromium", TYPE_PROFILES: "phone" } },
      { suffix: "-webkit", browsers: ["webkit"], env: { PW_ENGINE: "webkit", TYPE_PROFILES: "phone" } },
      { suffix: "-wide", env: { PW_ENGINE: "chromium", TYPE_PROFILES: "wide" } },
      { suffix: "-wide-webkit", browsers: ["webkit"], env: { PW_ENGINE: "webkit", TYPE_PROFILES: "wide" } },
    ],
  },
  {
    id: "final-stage-pickups",
    areas: ["final-stage"],
    localOnly: true,
    requiresProductionBuild: true,
    variants: [
      { env: { PW_ENGINE: "chromium" } },
      { suffix: "-webkit", browsers: ["webkit"], env: { PW_ENGINE: "webkit" } },
    ],
  },
  {
    id: "poster-touch",
    match: /\/(?:poster-(?:shuffle|swipe)\.ts|world-home\.tsx|world-poster-reel\.(?:tsx|css)|dream-chapter\.tsx|styles-dream-film\.css)$/,
    browsers: ["chrome", "webkit"],
    requiresProductionBuild: true,
    localOnly: true,
  },
  {
    id: "world-map-touch",
    match:
      /^src\/(?:(?:routes|components\/world-map)\/world-map\.tsx|components\/world-map\/world-map-(?:history|layout|motion)\.ts|lib\/world-map-data\.ts|styles-world-map\.css)$/,
    browsers: ["chromium"],
    requiresProductionBuild: true,
    localOnly: true,
  },
];

function normalizePath(root, file) {
  const path = relative(root, resolve(root, file)).split(sep).join("/");
  if (!path || path === ".." || path.startsWith("../") || path.startsWith("/")) return null;
  if (path.startsWith("source-parts/") && path.endsWith(".part")) {
    return { original: path, source: dirname(path).slice("source-parts/".length), part: true };
  }
  return { original: path, source: path, part: false };
}

const crossesReaderRoutes = (path) =>
  path === "scripts/reading-history-browser.mjs" ||
  path === "scripts/verify-document-reading-history.mjs" ||
  path === "src/lib/reading-return-keys.js" ||
  path === "src/lib/root-scrollbar.js" ||
  path === "src/components/route-scroll-guards.ts" ||
  path === "src/components/load-gate-controller.tsx";

function areaNames(path) {
  if (path === "t3.json") return ["harness"];
  if (fontTools.test(path)) return ["shared"];
  if (tourPrintSource.test(path)) return ["exhibition", "gallery"];
  if (episodePrintSource.test(path)) return ["world"];
  if (
    /^(?:src\/lib\/poster-(?:shuffle|swipe)\.ts|scripts\/(?:poster-(?:shuffle-state|swipe)\.test|verify-poster-touch)\.mjs)$/.test(path)
  ) return ["world", "dream"];
  if (path === "scripts/verify-artwork-recovery-layout.mjs") return ["exhibition", "saga-cinema"];
  if (crossesReaderRoutes(path)) return ["navigation", "world", "dossiers", "dream", "library"];
  // The renamed S-Quasar route mounts TeloborosSaga and still shares Rexonance coverage.
  if (path === "src/routes/rexonance-saga-s-quasar.tsx") return ["rexonance", "teloboros"];
  if (path === "src/routes/index.tsx" || path === "src/glsl.d.ts") return ["opening"];
  if (/^src\/(?:components\/cinematic\/theme-video\.tsx|styles-theme-video\.css)$/.test(path)) {
    return ["world", "dream"];
  }
  if (path.startsWith("src/routes/api/gallery/")) return ["gallery"];
  if (
    /^(?:server|migrations|supabase|src\/lib\/auth|src\/routes\/api)(?:\/|$)|^src\/lib\/(?:db|method-not-allowed|site-operator\.server|site-postgres-config)\./.test(
      path,
    )
  ) {
    return ["server"];
  }
  if (/^\.github\/workflows\/.*(?:harness|quality)/.test(path)) return ["harness"];
  if (configPaths.test(path) || path.startsWith("public/__grok/")) return ["delivery"];

  const stem = path
    .replace(/^(?:src\/(?:components|lib|routes)\/|src\/styles-|public\/|archives\/|scripts\/)/, "")
    .replace(
      /^world\/(?=form-signature|dossier-|file-end|ciel|dante|dog-dossier|rider-page|manager-stub|zeus)/,
      "",
    )
    .replace(/^verify-/, "")
    .toLowerCase();
  const areas = Object.entries(areaStems)
    .filter(([, pattern]) => pattern.test(stem))
    .map(([area]) => area);
  const pageArea = pageSources.get(path)?.area;
  if (pageArea && !areas.includes(pageArea)) areas.push(pageArea);
  if (path.startsWith("public/fonts/") || sharedPaths.test(path)) areas.push("shared");
  return areas;
}

function listTests(root) {
  const tests = readdirSync(join(root, "scripts"), { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".test.mjs"))
    .map((entry) => `scripts/${entry.name}`);
  if (existsSync(join(root, extraTest))) tests.push(extraTest);
  return tests.sort();
}

function mentionsFile(root, test, content, file) {
  // This test derives its route filenames from SITE_PAGE_ENTRIES at runtime.
  if (
    test === "scripts/site-page-registry.test.mjs" &&
    /^src\/routes\/[a-z][a-z0-9-]*\.tsx$/.test(file)
  )
    return true;
  const path = relative(join(root, dirname(test)), join(root, file))
    .split(sep)
    .join("/");
  const references = [file, path.startsWith("../") ? path : `./${path}`];
  if (file.startsWith("src/")) references.push(`@/${file.slice(4)}`);
  if (file.startsWith("public/")) references.push(file.slice("public".length));
  return references.some((reference) =>
    ['"', "'", "`"].some(
      (quote) =>
        content.includes(`${quote}${reference}${quote}`) ||
        content.includes(`${quote}${reference}?`),
    ),
  );
}

function browserCheck(suite, reason, variant) {
  const {
    id,
    env = {},
    browsers = ["chrome"],
    baseUrlEnv = "BASE_URL",
    artifactDirEnv,
    localOnly = false,
    requiresProductionBuild = false,
    timeoutMs = browserTimeoutMs,
  } = suite;
  const targets = (variant.browsers ?? browsers).map((name) =>
    name === "chromium" ? browserChannel() : name,
  );
  return {
    id: `verify-${id}${variant.suffix ?? ""}`,
    kind: "browser",
    command: process.execPath,
    args: [`scripts/verify-${id}.mjs`],
    env: {
      PW_BROWSER_CHANNEL: targets.find((name) => name !== "webkit"),
      ...env,
      ...variant.env,
    },
    baseUrlEnv,
    browsers: targets,
    artifactDirEnv,
    localOnly,
    requiresProductionBuild,
    timeoutMs: variant.timeoutMs ?? timeoutMs,
    reason,
  };
}

/** Plan checks against the current checkout from repo-relative changed paths. */
export function planChecks({ files, root = repositoryRoot, full = false }) {
  const checks = [];
  const warnings = [];
  const unavailableChecks = [];
  const unknownFiles = new Set();
  const areas = new Set();
  const probeRoutes = new Set();
  const changes = [];
  for (const file of [...new Set(files)].sort()) {
    const change = normalizePath(root, file);
    if (!change) {
      unknownFiles.add(file);
      warnings.push(`Ignored path outside the repository: ${file}`);
      continue;
    }
    if (!change.part && /^(?:docs\/|design\/|\.claude\/)|\.(?:md|mdx)$/i.test(change.source)) {
      continue;
    }
    changes.push(change);
    const matchedAreas = areaNames(change.source);
    matchedAreas.forEach((area) => areas.add(area));
    for (const route of probeRoutesFor(change.source, matchedAreas)) probeRoutes.add(route);
    if (
      !matchedAreas.length &&
      !change.source.endsWith(".test.mjs") &&
      (implementationPaths.test(change.source) || change.original.startsWith("source-parts/"))
    ) {
      unknownFiles.add(change.original);
    }
  }

  if (areas.has("shared")) sharedAreas.forEach((area) => areas.add(area));
  if (areas.has("special")) specialAreas.forEach((area) => areas.add(area));
  if (areas.has("server")) areas.add("delivery");
  if (unknownFiles.size) areas.add("navigation");

  const runtime = changes.some(
    ({ source }) =>
      /^(?:src|server|public|archives)\//.test(source) && !source.endsWith(".test.mjs"),
  );
  const configuration = changes.some(({ source }) => configPaths.test(source));
  // Preserve the full gates these shared, formerly unmapped checks received.
  const crossReader = changes.some(({ source }) => crossesReaderRoutes(source));
  // Build scripts and shared startup modules retain their broad verification
  // even when their targeted probes have an adapter.
  const sharedBuild = changes.some(({ source }) =>
    fontTools.test(source) ||
    /^(?:scripts\/build-thumbnail-variants\.mjs|src\/lib\/entry-artwork\.ts|src\/components\/shared-navigation-[^/]+\.tsx?)$/.test(
      source,
    ),
  );
  const broad =
    unknownFiles.size > 0 || configuration || areas.has("server") || crossReader || sharedBuild;
  const allGates = full || broad;
  const gateReason = full
    ? "Full verification requested"
    : crossReader
      ? "Cross-document reading history needs broad verification"
      : "Build or unmapped change needs broad verification";
  if (unknownFiles.size) {
    warnings.push(
      `No narrow verification mapping for: ${[...unknownFiles].join(", ")}. Broad checks selected.`,
    );
  }

  const needsSync = changes.some(
    ({ source, part }) => part || existsSync(join(root, "source-parts", source)),
  );
  if (allGates || needsSync) {
    checks.push({
      id: "sync-source-parts",
      kind: "gate",
      command: process.execPath,
      args: ["scripts/sync-source-parts.mjs", "--check"],
      env: {},
      timeoutMs: 30_000,
      reason: allGates ? gateReason : "Source-part parity may have changed",
    });
  }
  const addNpmGate = (id, args, timeoutMs, reason = gateReason) =>
    checks.push({ id, kind: "gate", command: "npm", args, env: {}, timeoutMs, reason });
  if (allGates) addNpmGate("lint", ["run", "lint"], 300_000);
  if (allGates || runtime) {
    addNpmGate(
      "typecheck",
      ["run", "typecheck"],
      300_000,
      allGates ? gateReason : "Application source changed",
    );
  }
  if (allGates) addNpmGate("test", ["test"], 600_000);

  const tests = new Set();
  const changedPaths = [...new Set(changes.map(({ source }) => source))];
  const knownVerifiers = new Set(browserSuites.map(({ id }) => `scripts/verify-${id}.mjs`));
  // The runner adds this specialized forced-GC suite for Rexonance or --memory.
  knownVerifiers.add("scripts/verify-rexonance-heap.mjs");
  for (const path of changedPaths) {
    if (
      /^scripts\/verify-.*\.mjs$/.test(path) &&
      !path.endsWith(".test.mjs") &&
      !knownVerifiers.has(path)
    ) {
      warnings.push(`Changed verifier has no harness adapter: ${path}`);
    }
  }
  for (const path of changedPaths.filter((path) => path.endsWith(".test.mjs"))) {
    if (existsSync(join(root, path))) tests.add(path);
    else warnings.push(`Changed test no longer exists: ${path}`);
  }

  if (allGates && existsSync(join(root, extraTest))) tests.add(extraTest);
  if (!allGates && changedPaths.length) {
    const testAreas = new Set(areas);
    if (areas.has("delivery")) releaseTestAreas.forEach((area) => testAreas.add(area));
    for (const test of listTests(root)) {
      if (tests.has(test) || areaNames(test).some((area) => testAreas.has(area))) {
        tests.add(test);
        continue;
      }
      const content = readFileSync(join(root, test), "utf8");
      if (changedPaths.some((path) => path !== test && mentionsFile(root, test, content, path))) {
        tests.add(test);
      }
    }
  }
  const testPaths = [...tests]
    .filter((path) => !allGates || !/^scripts\/[^/]+\.test\.mjs$/.test(path))
    .sort();
  if (testPaths.length) {
    checks.push({
      id: "selected-node-tests",
      kind: "node",
      command: process.execPath,
      args: ["--test", ...testPaths.map((path) => `./${path}`)],
      env: {},
      timeoutMs: 420_000,
      reason: allGates
        ? "Tests outside the npm test discovery directory"
        : "Changed, referenced or area-specific tests",
    });
  }

  if (allGates) {
    checks.push({
      id: "build",
      kind: "gate",
      command: process.execPath,
      args: ["node_modules/vite/bin/vite.js", "build"],
      env: {},
      timeoutMs: 900_000,
      reason: gateReason,
    });
  }

  for (const suite of browserSuites) {
    const script = `scripts/verify-${suite.id}.mjs`;
    const matchesAreas = suite.areas?.filter((area) => areas.has(area)) ?? [];
    const explicit = changedPaths.includes(script);
    const matchesPath = changedPaths.some(
      (path) =>
        !path.endsWith(".test.mjs") &&
        (suite.match?.test(path) || suite.assets?.test(path) ||
          (suite.readingHistory &&
            (crossesReaderRoutes(path) || path === "src/components/load-gate.tsx"))),
    );
    const broadCheck = (full || broad) && suite.id === "site-health";
    if (!explicit && !matchesAreas.length && !matchesPath && !broadCheck) continue;
    if (!existsSync(join(root, script))) {
      warnings.push(`Selected browser verifier no longer exists: ${script}`);
      unavailableChecks.push({
        id: `verify-${suite.id}`,
        script,
        reason: "Selected browser verifier no longer exists",
      });
      continue;
    }
    const reason = explicit
      ? "Browser verifier changed"
      : broadCheck
        ? gateReason
        : matchesAreas.length
          ? `Affected area: ${matchesAreas.join(", ")}`
          : "Affected source or assets";
    for (const variant of suite.variants ?? [{}]) {
      checks.push(browserCheck(suite, reason, variant));
    }
  }

  return {
    checks,
    areas: [...areas].sort(),
    probeRoutes: [...probeRoutes].sort(),
    unknownFiles: [...unknownFiles].sort(),
    warnings,
    unavailableChecks,
  };
}
