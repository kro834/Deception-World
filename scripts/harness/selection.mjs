import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const repositoryRoot = fileURLToPath(new URL("../..", import.meta.url));
const browserTimeoutMs = 180_000;
const extraTest = "src/components/saga-cinema/saga-cinema-data.test.mjs";

// Route names, source names and test names use the same stems in most of the
// repository. Anchoring them to a stem boundary avoids matching asset IDs.
const areaStems = {
  opening:
    /^(?:a-opening|cinematic|opening|command-deck|home-directory|ring-home|pwa|grok-pwa|favicon|app-icon|logo-title|atlas-scene-image)(?:[./-]|$)/,
  navigation:
    /^(?:b-routing|load-gate|loading-gate|load-error|load-while-document-active|not-found|error-component|route|router|side-menu|menu|compact-menu|orbit-menu|local-nav|shared-navigation|stable-fragment|phone-landscape-menu|ipad-menu|ipad-standalone-viewport|transition|tap-through|device-shell|viewport|external-cinema|guarded-href|local-history-return|recovery-tiles|inspect-tablet-layout|download|login|account-login|account|staff-registration|command-support)(?:[./-]|$)/,
  world:
    /^(?:c-world|e2-world|stage-world|tablet-world|world|world_\.ep|ring-world|rising|mirage|pickup|re-dive|quote-transcript|episode|turn-card|turn-track|cast-side|cast-turn|build-cast-side|helpers\/cast-side|word-portal|build-word-portal|portal|anime-ui|film-motion|film-direction|motion-edition|orbit-wheel|other-artwork|ready-poster-loader|selection-arrival)(?:[./-]|$)/,
  dossiers:
    /^(?:d-dossiers|e1-dossiers|dossier|stage-dossier|tablet-dossier|ring-dossier|command-directory|sovereign-file|character|characters|civilian|manager|managers|rider|riders|dante|ciel|varg|lejas|yoake-mamori|dog-dossier|dogs-viewer|cipher-ragnarok|compound-seams|person-reading|turn-card|turn-track|cast-side|build-cast-side|helpers\/cast-side|word-portal|build-word-portal|portal)(?:[./-]|$)/,
  archive:
    /^(?:archive|form-archive|ring-archive|command-archive|iframe|saga-form-archive|realm-form-archive|restore-archive|iphone-archive|cinema-archive-astra|dogs-viewer)(?:[./-]|$)/,
  gallery:
    /^(?:gallery|tablet-gallery|ring-gallery|command-gallery|artwork-stage|artwork-dialog|inspect-tablet-gallery)(?:[./-]|$)/,
  exhibition:
    /^(?:exhibition|use-exhibition|gallery-tour|gallery-tours|quote-exhibition|command-support)(?:[./-]|$)/,
  dream:
    /^(?:dream|stage-dream|ring-dream|anime-ui|reading-astra|tablet-reading|screening-ended|ready-poster-loader)(?:[./-]|$)/,
  rexonance:
    /^(?:rexonance|warm-rexonance|rider-rexonance|stage-rexonance|ring-special|capture-movie|assembly-movie|reload-when-online|heap-retainers|rx14|rx17|audit-rexonance-94|(?:detail|probe|report|sample)-rexonance-audit94)(?:[./-]|$)/,
  "far-from": /^(?:far-from|saga-far-from)(?:[./-]|$)/,
  illusionculum: /^(?:illusionculum|saga-illusionculum|command-special)(?:[./-]|$)/,
  "meta-unitas": /^(?:meta-unitas|saga-meta-unitas|command-special)(?:[./-]|$)/,
  teloboros: /^(?:teloboros|build-teloboros)(?:[./-]|$)/,
  extreme: /^(?:extreme|stage-extreme|saga-extreme|p14-calibration)(?:[./-]|$)/,
  "final-stage": /^(?:final-stage|stage-final-stage|royal-exhibit)(?:[./-]|$)/,
  special:
    /^(?:special\/|(?:special-site|special-sites|special-overlap|special-control|stage-special|saga-(?:reading|showcase|streamline|chapter|form-selection)|reveal-saga-form-tab|showcase-(?:cinema|elevation)|entry-playback|fitted-(?:form-generation|undersuit)|nanite-(?:skin|surface-assets))(?:[./-]|$))/,
  "saga-cinema": /^(?:saga-cinema|cinema-archive-astra)(?:[./-]|$)/,
  search: /^(?:search|quick-search)(?:[./-]|$)/,
  library:
    /^(?:library|inquiry|record|stage-library|ring-library|command-records|recovery-tiles)(?:[./-]|$)/,
  zeus: /^(?:zeus|manager-zeus|sovereign-file|floating-button-wait)(?:[./-]|$)/,
  discussion: /^(?:discussion|archive-discussion|build-discussion|poster-discussion)(?:[./-]|$)/,
  forms:
    /^(?:form-signature|form-pickup|form-slider|over-zeztz|kemonohen|explom|transformation-lab|ex-saga-driver)(?:[./-]|$)/,
  shared:
    /^(?:chunk-retry|asset-loader|auto-sized-image|viewport|rendering-profile|device-profile|liquid|glass|frosted-controls|future-interface|button-style|content-protection|press-feedback|dynamic-gui|fx-motion|interaction-choreography|chrome-unify|command-chrome|ring|phrase-terms|phrase|build-phrase-terms|visual-paint|scroll-playhead|startup|measure-startup|site-fonts|site-page-registry|font-subsets|preview-host-bridge|route-css-delivery|legacy-data-retirement|name-text|optional-part-boundary|backdrop-press|compact-stylesheet-groups|dialog-open-flag|image-recovery|name-break-rules|name-breaks|perf-hud|perf-hud-gate|preview-embedder-origin|release-pending-images|render-quality|retired-ultra-mode|thumbnail-images|android-performance|future-spectrum|inner-interface|ios18-performance|ios27-enhancements|saga-streamline|site-chrome|site-display-fonts|site-metric-faces)(?:[./-]|$)/,
  delivery:
    /^(?:build-release-identity|build-embedded-archives|brand-check|nanite-surface-assets|vercel|delivery-verify|public-deployment|previous-production-main|switch-vercel-production|destructive-migration|preview-production|production-release|embedded-archives|assemble-source|fetch-source|fetch-public-assets|sync-source-parts|source-parts-parity|migrate)(?:[./-]|$)/,
  harness: /^(?:harness|web-harness|t3-harness|t3-worktree|site-health)(?:[./-]|$)/,
};

const sharedPaths =
  /^src\/(?:router\.tsx|routeTree\.gen\.ts|routes\/__root\.tsx|components\/(?:load-gate|skip-link|content-protection|world\/world-chrome)\.tsx|styles(?:-(?:world-addon|world-common|stage|stage-shell|site-astra|name-words|chrome-elevation|route-transitions|route-transition|transition-cinema|control-optics|visual-astra|load-error))?\.css)$/;
const configPaths =
  /^(?:\.github\/workflows\/.*|package(?:-lock)?\.json|vite\.config\.ts|tsconfig\.json|eslint\.config\.mjs|vercel\.json|startup\.sh|\.vercelignore|\.env\.example)$/;
const implementationPaths =
  /^(?:t3\.json$|(?:src|public|server|scripts|archives|migrations|supabase)\/|\.(?:[cm]?[jt]sx?|css|glsl|html|toml|yaml|yml)$)/i;
const sharedAreas = ["opening", "navigation", "world", "archive"];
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

// The lead-image policy is shared by the server preload and the mounted deck.
const commandDeckSource =
  /^src\/(?:components\/command-deck\/|lib\/command-deck-poster\.ts$|styles-command-deck[^/]*\.css$)/;
const leadPosterDependency =
  /^(?:src\/(?:components\/(?:command-deck|artwork-stage)\/|lib\/command-deck-poster\.ts$|routes\/index\.tsx$|styles-(?:command-deck[^/]*|artwork-stage)\.css$)|public\/(?:deception-world-poster-delivery(?:-\d+)?|work-posters\/world-1-384)\.webp$)/;

// Each entry describes a checked-in verifier that propagates failed assertions.
// The existing scripts differ in URL, engine and screenshot environment names.
const browserSuites = [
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
    id: "command-deck-startup",
    match: /^(?:src\/(?:components\/(?:command-deck\/|load-gate[^/]*\.tsx$|route-scroll-[^/]+\.tsx?$)|routes\/(?:index|__root)\.tsx$)|scripts\/verify-command-deck-startup\.mjs$)/,
    localOnly: true,
    requiresProductionBuild: true,
    timeoutMs: 120_000,
    variants: [
      { env: { PW_ENGINE: "chromium" } },
      { suffix: "-webkit", browsers: ["webkit"], env: { PW_ENGINE: "webkit" } },
    ],
  },
  {
    id: "opening-controls",
    areas: ["opening"],
    env: { PW_ENGINE: "chrome" },
  },
  {
    id: "route-history",
    areas: ["navigation"],
  },
  {
    id: "login-chunk-navigation",
    match: /^src\/(?:routes\/login\.tsx|components\/account\/login-page\.tsx|lib\/load-while-document-active\.ts)$/,
    browsers: ["chrome", "webkit"],
    requiresProductionBuild: true,
    localOnly: true,
  },
  {
    id: "route-error-recovery",
    areas: ["navigation"],
    requiresProductionBuild: true,
    artifactDirEnv: "QA_SCREENSHOT_DIR",
  },
  {
    id: "route-warmup-deadline",
    match: /(?:load(?:ing)?-gate|route-warmup-deadline)/,
    requiresProductionBuild: true,
    env: { QA_ONE_CASE: "" },
  },
  {
    id: "world-section-nav",
    areas: ["world"],
  },
  {
    id: "episode-reading",
    match:
      /^(?:scripts\/world-reading-scale\.mjs|src\/(?:routes\/world_\.ep\.\$no\.tsx|components\/world\/(?:episode-pages?(?:-data)?\.tsx?|world-home\.tsx|use-reading-fit\.ts|dossier-reader\.tsx)|styles-(?:episode-page|world-astra|world-common|dossier-reader|dossier-zenith|stage-dossier|person-reading)\.css))$/,
    timeoutMs: 900_000,
    browsers: ["chrome", "webkit"],
  },
  {
    id: "iphone-edge-menu",
    match: /\/(?:side-menu-edge-swipe(?:\.test)?|verify-iphone-edge-menu)\.[cm]?[jt]s$/,
    browsers: ["chromium", "webkit"],
    requiresProductionBuild: true,
    artifactDirEnv: "ARTIFACT_DIR",
    localOnly: true,
    timeoutMs: 600000,
  },
  {
    id: "menu-roster-redesign",
    match: /\/(?:world-chrome|external-cinema-link|world-annex(?:-data)?|dream-chapter(?:-data)?)\.tsx?$|\/styles-(?:ring-chrome|world-cast-directory|dream-annex)\.css$/,
    browsers: ["chrome", "webkit"],
    localOnly: true,
    requiresProductionBuild: true,
  },
  {
    id: "orbit-menu-dossier",
    match: /\/(?:styles-ring-chrome|styles-ring-dossier|dossier-orbit)\.(?:css|tsx?)$/,
    localOnly: true,
    timeoutMs: 360000,
  },
  {
    id: "world-reader-journey",
    match: /(?:world-home|rider-return-state|world-artwork-stage|world-reader-journey)/,
    artifactDirEnv: "OUT_DIR",
  },
  {
    id: "world-reading-recovery",
    match: /\/(?:use-world-cast-directory|rider-return-state|world-annex(?:-early-input|-sections)?|world-home)\.tsx?$/,
    requiresProductionBuild: true,
    localOnly: true,
  },
  {
    id: "world-archive-tools",
    timeoutMs: 360000,
    match: /\/(?:world-map|styles-world-map|world-annex-sections)\.(?:tsx?|css)$/,
    artifactDirEnv: "AUDIT_OUT",
    requiresProductionBuild: true,
    localOnly: true,
  },
  {
    id: "archive-history-navigation",
    areas: ["archive"],
    env: { IFRAME: "false" },
  },
  {
    id: "dante-dossier",
    areas: ["dossiers"],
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
    areas: ["exhibition"],
    env: { PW_BROWSER: "chromium" },
  },
  {
    id: "exhibition-discovery",
    match: /(?:exhibition|gallery-tours|quote-exhibition)/,
    env: { PW_BROWSER: "chromium" },
    localOnly: true,
  },
  {
    id: "dream-navigation-recovery",
    areas: ["dream"],
    env: { PW_ENGINE: "chromium" },
    requiresProductionBuild: true,
  },
  {
    id: "dream-legibility",
    match: /^src\/(?:styles-(?:(?:stage-|ring-|font-subsets-)?dream(?:-[^/]+)?|reading-astra|tablet-reading)\.css|components\/dream-chapter\/.+\.(?:css|tsx)|routes\/dream-chapter\.tsx)$/,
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
    env: { PW_ENGINE: "chromium", PW_PROFILE: "" },
  },
  {
    id: "extreme-fightcard",
    areas: ["extreme"],
    artifactDirEnv: "AUDIT_OUT",
  },
  {
    id: "transformation-lab-comparison",
    match: /\/(?:transformation-lab|lab-stage)\.tsx$/,
    browsers: ["webkit"],
    requiresProductionBuild: true,
    localOnly: true,
  },
  {
    id: "teloboros-assembly",
    areas: ["teloboros"],
    browsers: ["chrome", "webkit"],
    requiresProductionBuild: true,
  },
  {
    id: "special-controls",
    areas: ["illusionculum"],
    env: { PW_ENGINE: "chromium" },
  },
  {
    id: "meta-unitas-entry",
    areas: ["meta-unitas"],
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
    areas: ["saga-cinema"],
    env: { PW_ENGINE: "chromium" },
  },
  {
    id: "extreme-entry-readiness",
    match: /(?:\/extreme-entry(?:-sequence|-stage)?\.tsx?|\/extreme-suitup-engine\.ts)$/,
    requiresProductionBuild: true,
    localOnly: true,
  },
  {
    id: "discussion-picture-recovery",
    match: /(?:\/components\/discussion\/site-discussion\.tsx|\/lib\/discussion\/(?:registry|image-assets\.generated)\.ts)$/,
    requiresProductionBuild: true,
    localOnly: true,
  },
  {
    id: "quick-search-recovery",
    browsers: ["chrome", "webkit"],
    match: /\/(?:quick-search[^/]*|use-quick-search-catalogue|recover-search-catalogue|search-data)\.tsx?$/,
    requiresProductionBuild: true,
    localOnly: true,
  },
  {
    id: "archive-query-hydration",
    match: /^src\/(?:routes\/(?:library|search)\.tsx|components\/(?:library\/library|search\/search)-(?:route-)?page\.tsx|lib\/load-while-document-active\.ts)$/,
    browsers: ["chrome", "webkit"],
    requiresProductionBuild: true,
    localOnly: true,
  },
  {
    id: "search-observatory",
    areas: ["search"],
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
    id: "content-protection",
    match: /(?:content-protection)/,
  },
  {
    id: "site-health",
    areas: ["far-from", "server", "discussion"],
    timeoutMs: 600_000,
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

function areaNames(path) {
  if (path === "t3.json") return ["harness"];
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
      /^world\/(?=form-signature|dossier-|ciel|dante|dog-dossier|rider-page|manager-stub|zeus)/,
      "",
    )
    .replace(/^verify-/, "")
    .toLowerCase();
  const areas = Object.entries(areaStems)
    .filter(([, pattern]) => pattern.test(stem))
    .map(([area]) => area);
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
  return {
    id: `verify-${id}${variant.suffix ?? ""}`,
    kind: "browser",
    command: process.execPath,
    args: [`scripts/verify-${id}.mjs`],
    env: { PW_BROWSER_CHANNEL: "chrome", ...env, ...variant.env },
    baseUrlEnv,
    browsers: variant.browsers ?? browsers,
    artifactDirEnv,
    localOnly,
    requiresProductionBuild,
    timeoutMs,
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
  const broad = unknownFiles.size > 0 || configuration || areas.has("server");
  const allGates = full || broad;
  const gateReason = full
    ? "Full verification requested"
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
      (path) => !path.endsWith(".test.mjs") && suite.match?.test(path),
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
    unknownFiles: [...unknownFiles].sort(),
    warnings,
    unavailableChecks,
  };
}
