import assert from "node:assert/strict";
import { getEventListeners } from "node:events";
import { existsSync, readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";
import * as fonts from "../src/lib/site-fonts.ts";
import { compactStylesheetGroups } from "../src/lib/compact-stylesheet-groups.ts";

const read = (file) => readFileSync(new URL("../" + file, import.meta.url), "utf8");
const source = read("src/routes/__root.tsx").replaceAll("import.meta.env", "({})");
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText;
const exports = {};
runInNewContext(code, {
  exports,
  require(name) {
    if (name === "react")
      return { lazy: (factory) => factory, Suspense: ({ children }) => children };
    if (name === "@tanstack/react-router") return { createRootRoute: (config) => config };
    if (name === "@/lib/site-fonts") return fonts;
    if (name === "@/lib/compact-stylesheet-groups") return { compactStylesheetGroups };
    if (name === "@/lib/viewport-chrome") return { getViewportChromeColor: () => "#000" };
    if (name.endsWith("?url")) return { default: name };
    return {};
  },
});
const styles = (routeId) =>
  Array.from(exports.Route.head({ matches: [{ routeId }] }).links)
    .filter((link) => link.rel === "stylesheet")
    .map((link) => link.href);

const original = [
  "../styles-android-performance.css?url",
  "../styles-ios18-performance.css?url",
  "../styles-ios27-enhancements.css?url",
  "../styles-pickup-stability.css?url",
  "../styles.css?url",
  "../styles-route-transitions.css?url",
  "../styles-frosted-controls.css?url",
  "../styles-future-interface.css?url",
  "../styles-name-words.css?url",
  "../styles-pickup-visibility.css?url",
  "../styles-press-feedback.css?url",
  "../styles-chrome-elevation.css?url",
  "../styles-transition-cinema.css?url",
  "../styles-rexonance-calls.css?url",
  // Owner (2026-10-22): FAR FROM's entry call plays in the transition screen
  // too, so its differences ride beside the call sheet on every page.
  "../styles-far-from-entry.css?url",
  // Owner (2026-10-23): ILLUSIONCULUM's entry plays in the transition screen too.
  "../styles-illusionculum-entry.css?url",
  "../styles-viewport-chrome.css?url",
  "@/styles-inquiry-navigation.css?url",
  "../styles-stage.css?url",
  "../styles-stage-shell.css?url",
  // Owner (2026-10-16): the new key visual's pink light trails, site-wide except the title.
  "../styles-saga-streamline.css?url",
  "@/styles-interaction-choreography.css?url",
  // The requested Astra site-wide chrome uses one static, scoped sheet.
  "../styles-site-astra.css?url",
  // The requested dashboard shares its metal panels with the existing chrome.
  "../styles-command-chrome.css?url",
  // Owner (2026-10-26): the dynamic GUI kit (.dg-*) on every page, last.
  "../styles-dynamic-gui.css?url",
  // Owner (2026-10-30): the future-motion layer (springs, scan arrivals, cascades) after the kit.
  "../styles-fx-motion.css?url",
  // Owner (2026-11-22): the ring system (円環 composition, bouncing springs)
  // and the shared chrome that wears it, right after the motion layer.
  "../styles-ring.css?url",
  "../styles-ring-chrome.css?url",
  // Owner (2026-10-30): 未来的でダイナミックな色合い — the future spectrum's colour and surfaces, after the kit.
  "../styles-future-spectrum.css?url",
  // 2026-11-26: one header grammar over every bar, after the spectrum (not on the title).
  "../styles-chrome-unify.css?url",
  "../styles-site-metric-faces.css?url",
  // Zen Kaku Gothic New: the Google sheet served from this origin with metric overrides.
  "../styles-site-display-fonts.css?url",
  // Owner (2026-11-06): Noto Sans JP and Zen Kaku cut to the site's characters,
  // after the Google faces so they are tried first (font-subsets.test.mjs).
  "../styles-font-subsets-core.css?url",
  "../styles-font-subsets-display.css?url",
  // Optical centring nudges (layout only), the last sheet on every page but the title.
  "../styles-control-optics.css?url",
];

const bundleFiles = ["opening-platform", "opening-interface", "inner-interface", "site-chrome"];
const bundleMembers = (file) =>
  Array.from(read(file).matchAll(/@import "\.\/(.*?)";/g), (match) => match[1]);
const bundles = Object.fromEntries(bundleFiles.map((name) => [
  `../styles-${name}.css?url`,
  bundleMembers(`src/styles-${name}.css`).map((name) =>
    name === "styles-interaction-choreography.css" || name === "styles-inquiry-navigation.css"
      ? `@/${name}?url`
      : `../${name}?url`,
  ),
]));
const expand = (hrefs) => hrefs.flatMap((href) => bundles[href] ?? [href]);

test("Rexonance keeps its complete initial font cascade", () => {
  assert.deepEqual(expand(styles("/rexonance-saga")), original);
  assert.equal(styles("/rexonance-saga").length, 11);
  assert.ok(styles("/rexonance-saga").every((href) => !href.includes("fonts.googleapis.com")));
});

test("reading routes defer only the Unicode fallback and keep local faces in order", () => {
  const expected = original.filter((href) => href !== "../styles-site-display-fonts.css?url");
  for (const route of [
    "/dream-chapter",
    "/world", "/world_/ep/$no", "/gallery", "/library", "/final-stage",
    "/extreme-saga",
    "/characters/dante",
    "/search",
  ]) {
    const actual = styles(route);
    assert.deepEqual(expand(actual), expected, route);
    assert.equal(actual.length, 10, route);
    assert.ok(actual.every((href) => !href.includes("fonts.googleapis.com")), route);
  }
  const deferred = read("src/components/site-display-fonts.tsx");
  assert.match(deferred, /readyState === "complete"/);
  assert.match(deferred, /addEventListener\("load", load/);
  assert.match(deferred, /local\.before\(link\)/);
});

test("opening removes only unused record UI CSS and preserves the same shell tokens", () => {
  // Owner (2026-10-14): faster startup only; Rexonance's complete head above is pinned unchanged.
  const omitted = new Set([
    "../styles-pickup-stability.css?url",
    "../styles-name-words.css?url",
    "../styles-pickup-visibility.css?url",
    "@/styles-inquiry-navigation.css?url",
  ]);
  const expected = original
    .filter((href) => !omitted.has(href))
    .filter((href) => href !== "../styles-site-display-fonts.css?url")
    // No display faces on the title, so no display subsets either.
    .filter((href) => href !== "../styles-font-subsets-display.css?url")
    // The title's controls take their nudges inside the opening's own sheets.
    .filter((href) => href !== "../styles-control-optics.css?url")
    .filter((href) => href !== "../styles-saga-streamline.css?url")
    .filter((href) => href !== "@/styles-interaction-choreography.css?url")
    // Owner (2026-10-30): the future spectrum paints no title surface, so the title skips it.
    .filter((href) => href !== "../styles-future-spectrum.css?url")
    // The title's dashboard header is styled in its own sheet.
    .filter((href) => href !== "../styles-chrome-unify.css?url")
    .map((href) =>
      href === "../styles-stage-shell.css?url" ? "../styles-opening-shell.css?url" : href,
    );
  const actual = styles("/");
  assert.deepEqual(
    expand(actual),
    expected,
    "bundles expand to the complete unchanged title/dashboard cascade",
  );
  // 2026-11-22: 18 before; the two ring sheets ride inside the interface bundle.
  assert.equal(actual.length, expected.length - 19);
  assert.equal(actual.filter((href) => href.startsWith("../")).length, 5);
  const tokenBlock = (file) => read(file).match(/html\[data-family\] \{[\s\S]*?\n\}/)[0];
  assert.equal(
    tokenBlock("src/styles-opening-shell.css"),
    tokenBlock("src/styles-stage-shell.css"),
  );
  assert.ok(
    read("src/styles-opening-shell.css").length < read("src/styles-stage-shell.css").length * 0.03,
  );
  for (const file of [
    "src/styles-pickup-stability.css",
    "src/styles-pickup-visibility.css",
    "src/styles-name-words.css",
    "src/styles-inquiry-navigation.css",
  ])
    assert.doesNotMatch(read(file), /\.cine-|\.load-gate|--op-/);
});

test("stylesheet bundles inline every rule in original order without runtime import waterfalls", async () => {
  const { preprocessCSS, resolveConfig } = await import("vite");
  const { fileURLToPath } = await import("node:url");
  const { glassSelectorBuckets } = await import("./glass-selector-buckets.mjs");
  const config = await resolveConfig({
    configFile: false,
    css: { postcss: { plugins: [glassSelectorBuckets()] } },
  }, "build");
  const transform = async (file) => (await preprocessCSS(
    read(file), fileURLToPath(new URL(`../${file}`, import.meta.url)), config,
  )).code;
  const normalize = (css) => css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s+/g, "");
  for (const name of [...bundleFiles, "world-chapters", "world-reading-chrome", "world-section-chrome"]) {
    const file = `src/styles-${name}.css`;
    const members = bundleMembers(file).map((name) => `src/${name}`);
    const bundled = await transform(file);
    const originals = await Promise.all(members.map(transform));
    assert.doesNotMatch(bundled, /@import\b/);
    assert.equal(normalize(bundled), normalize(originals.join("\n")), name);
    assert.ok(!members.includes("src/styles.css"), "Tailwind keeps its own compilation");
    assert.ok(members.every((path) => !path.includes("styles-liquid-glass")), "bundles must not carry the retired option");
  }
});

test("startup never links or reactivates the retired material, even on restored visits", () => {
  for (const route of ["/", "/world", "/dream-chapter", "/rexonance-saga", "/gallery", "/library", "/search"]) {
    const head = exports.Route.head({ matches: [{ routeId: route }] });
    assert.doesNotMatch(JSON.stringify(head), /dw-button-style|dw-glass-variant|data-glass-ready|liquid-glass|glass-chrome|__dwLiquidGlassSheets/);
  }
});

test("the removed material has no dormant runtime, menu, stylesheet or renderer", () => {
  for (const file of [
    "components/button-style-toggle.tsx", "components/liquid-glass-defs.tsx",
    "components/dream-chapter/dream-liquid-optics.tsx", "components/dream-chapter/dream-poster-refraction.ts",
    "lib/button-style.js", "lib/button-style.d.ts", "lib/glass-chrome.js", "styles-glass-chrome.css",
    ...["", "-controls", "-surfaces", "-route-optics"].map((suffix) => `styles-liquid-glass${suffix}.css`),
    ...["", "-controls", "-curvature", "-curvature-map", "-hold", "-light", "-springs", "-tone"]
      .map((suffix) => `lib/liquid-glass${suffix}.ts`),
  ]) assert.equal(existsSync(new URL(`../src/${file}`, import.meta.url)), false, file);

  const menu = read("src/components/world/world-chrome.tsx");
  assert.doesNotMatch(menu + read("src/lib/perf-hud.ts") + source,
    /ButtonStyleToggle|LiquidGlassDefs|data-button-style|dw-button-style|dw-glass-variant|glass-chrome|リキッドグラス/);
  assert.match(menu, /<RenderQualityControl\b/);
  assert.match(menu, /<ZeusButtonToggle\b/);
});

test("fallback faces wait for load, stay before local subsets and survive remounts without duplicates", () => {
  const module = {};
  const cleanups = [];
  const view = new EventTarget();
  const links = [];
  const makeLink = (href) => ({
    href,
    setAttribute(name, value) { this[name] = value; },
    getAttribute(name) { return this[name]; },
    addEventListener(name, fn) { this[name] = fn; },
    before(link) {
      link.mediaOnInsert = link.media;
      links.splice(links.indexOf(this), 0, link);
    },
    remove() { links.splice(links.indexOf(this), 1); },
  });
  const core = makeLink("@/styles-font-subsets-core.css?url");
  const display = makeLink("@/styles-font-subsets-display.css?url");
  links.push(core, display);
  const document = {
    readyState: "loading",
    head: { querySelectorAll: () => links },
    createElement: () => makeLink(""),
  };
  runInNewContext(ts.transpileModule(read("src/components/site-display-fonts.tsx"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText, {
    exports: module, window: view, document,
    require: (name) => name === "react"
      ? { useEffect: (fn) => cleanups.push(fn()) }
      : { default: name },
  });
  module.DeferredCoreFonts();
  module.DeferredDisplayFonts();
  assert.deepEqual(links, [core, display]);
  assert.equal(getEventListeners(view, "load").length, 2);
  cleanups.pop()();
  view.dispatchEvent(new Event("load"));
  assert.equal(links.length, 3, "the departed display route left no pending request");
  document.readyState = "complete";
  module.DeferredCoreFonts();
  module.DeferredDisplayFonts();
  assert.deepEqual(links.map((link) => link.href), [
    "@/styles-opening-fonts.css?url", core.href,
    "@/styles-site-display-fonts.css?url", display.href,
  ]);
  for (const i of [0, 2]) {
    assert.equal(links[i].rel, "stylesheet");
    assert.equal(links[i].fetchpriority, "low");
    assert.equal(links[i].mediaOnInsert, undefined, "local styles keep their normal priority");
  }
  links[0].error();
  assert.equal(links.length, 3);
  module.DeferredCoreFonts();
  assert.equal(links.length, 4);
  assert.equal(links[1], core);
  for (const cleanup of cleanups) cleanup();
  assert.equal(getEventListeners(view, "load").length, 0);

  // On a cold Dream visit a pending external sheet used to block the load
  // event even though the Japanese subset and reader were already usable.
  assert.match(read("src/routes/__root.tsx"),
    /<DeferredDreamFonts href=\{DREAM_FONTS_URL\} subset=\{fontSubsetsDreamCss\}/);
  document.readyState = "interactive";
  const dream = makeLink("dream-subset");
  links.push(dream);
  const mount = () => module.DeferredDreamFonts({ href: "supplemental", subset: dream.href });
  mount();
  assert.equal(links.length, 5, "only the local Dream sheet before load");
  cleanups.pop()();
  view.dispatchEvent(new Event("load"));
  assert.equal(links.length, 5, "leaving before load cancels the supplement");
  mount();
  document.readyState = "complete";
  view.dispatchEvent(new Event("load"));
  assert.deepEqual(links.slice(4).map((link) => link.href), ["supplemental", dream.href]);
  assert.equal(links[4].fetchpriority, "low");
  assert.equal(links[4].mediaOnInsert, "not all", "a late font cannot hold the reading or screening sheet");
  links[4].sheet = { media: { mediaText: links[4].media } };
  links[4].load();
  assert.equal(links[4].sheet.media.mediaText, "all", "apply the loaded supplement");
  assert.equal(links[4].media, "not all", "changing the link itself would restart a no-store request in WebKit");
  assert.equal(links[5], dream, "the local subset still wins");
  cleanups.pop()();
  assert.deepEqual(links.slice(4), [dream], "remove just this visit's external sheet");
  mount();
  assert.equal(links[4].href, "supplemental", "a warm visit needs no second load event");
  assert.equal(links[4].mediaOnInsert, "not all", "also keep a warm visit non-blocking");
  links[4].load();
  assert.equal(links[4].media, "all", "fallback if the sheet is not exposed at load");
  cleanups.pop()();
  assert.equal(getEventListeners(view, "load").length, 0);
});
