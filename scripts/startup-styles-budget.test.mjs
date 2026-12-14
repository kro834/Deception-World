import assert from "node:assert/strict";
import { getEventListeners } from "node:events";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";
import * as fonts from "../src/lib/site-fonts.ts";
import { compactStylesheetGroups } from "../src/lib/compact-stylesheet-groups.ts";
import * as buttonStyle from "../src/lib/button-style.js";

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
    if (name === "@/lib/button-style.js") return buttonStyle;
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
  // 2026-12-07: the chrome's glass (lens, specular, press swell, glass panels), after the header grammar.
  "../styles-glass-chrome.css?url",
  // Owner (2026-11-20): the optional liquid glass's three sheets (about 160 KB,
  // every rule scoped to html[data-button-style="liquid"]) are no longer linked
  // on every page. Their place in the cascade is still here, after the spectrum
  // and before the faces: the head script links them there only while the
  // option is on (pinned below).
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
  assert.equal(styles("/rexonance-saga").length, original.length - 25);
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
    assert.equal(actual.length, expected.length - 25, route);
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
    // Nor the chrome's glass that follows it.
    .filter((href) => href !== "../styles-glass-chrome.css?url")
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
  // Owner (2026-11-20): 8 before; the three glass sheets load only with the option on.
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
    assert.ok(members.every((path) => !path.includes("styles-liquid-glass")), "filename-sensitive glass transform keeps its original input");
  }
});

// Owner (2026-11-20): the liquid glass loads only while its option is on.
const GLASS_SHEETS = [
  "../styles-liquid-glass.css?url",
  "../styles-liquid-glass-controls.css?url",
  "../styles-liquid-glass-surfaces.css?url",
];
const glassScript = (routeId) =>
  Array.from(exports.Route.head({ matches: [{ routeId }] }).scripts)
    .map((script) => script.children)
    .filter((children) => children?.includes(buttonStyle.LIQUID_GLASS_SHEETS_GLOBAL));

/* A head for the loader: stylesheet links in order, and the calls it makes. */
function runGlassScript(children, hrefs, { liquid }) {
  const links = hrefs.map((href) => ({ href, sheet: {}, getAttribute: () => href }));
  const made = [];
  const head = {
    insertBefore(node, before) {
      links.splice(before ? links.indexOf(before) : links.length, 0, node);
      node.parentNode = head;
    },
    removeChild(node) {
      links.splice(links.indexOf(node), 1);
      node.parentNode = null;
    },
  };
  for (const link of links) link.parentNode = head;
  const attrs = new Map(liquid ? [["data-button-style-load", "pending"]] : []);
  const timers = new Map();
  let nextTimer = 0;
  const window = Object.assign(new EventTarget(), {
    setTimeout(fn) { timers.set(++nextTimer, fn); return nextTimer; },
    clearTimeout(id) { timers.delete(id); },
  });
  runInNewContext(children, {
    window, Event,
    document: {
      head,
      documentElement: {
        getAttribute: (key) => attrs.get(key) ?? null,
        setAttribute: (key, value) => attrs.set(key, value),
        removeAttribute: (key) => attrs.delete(key),
      },
      querySelectorAll: () => links.filter((link) => !made.includes(link)),
      createElement: () => {
        const attributes = {};
        const listeners = {};
        const node = {
          sheet: null,
          attributes,
          setAttribute: (name, value) => (attributes[name] = value),
          getAttribute: (name) => (name === "href" ? node.href : attributes[name]),
          addEventListener: (type, listener) =>
            type === "error"
              ? (listeners.error ??= []).push(listener)
              : (listeners[type] = listener),
          load() {
            node.sheet = {};
            listeners.load?.();
          },
          fail() {
            for (const listener of listeners.error ?? []) listener();
          },
        };
        made.push(node);
        return node;
      },
    },
  });
  return { window, links, made, attrs, load: window[buttonStyle.LIQUID_GLASS_SHEETS_GLOBAL],
    expire: () => { for (const callback of [...timers.values()]) callback(); } };
}

test("no page links the liquid glass sheets until the option is on", () => {
  for (const route of ["/", "/world", "/gallery", "/rexonance-saga", "/characters/dante"]) {
    assert.ok(styles(route).every((href) => !href.includes("liquid-glass")), route);
    const scripts = glassScript(route);
    assert.equal(scripts.length, 1, route);
    // The same script on every route, so a navigation never runs it again.
    assert.equal(scripts[0], glassScript("/world")[0]);
    const head = Array.from(exports.Route.head({ matches: [{ routeId: route }] }).scripts);
    const at = (text) => head.findIndex((script) => script.children === text);
    assert.ok(at(scripts[0]) > at(buttonStyle.BUTTON_STYLE_SCRIPT), "after the style is decided");
  }
});

test("with the option on the glass sheets take their old place in the cascade, in order", () => {
  for (const route of ["/", "/world", "/gallery"]) {
    const [children] = glassScript(route);
    const hrefs = styles(route);
    const off = runGlassScript(children, hrefs, { liquid: false });
    assert.equal(off.made.length, 0, "off: nothing is requested");
    assert.equal(typeof off.load, "function");
    const on = runGlassScript(children, hrefs, { liquid: true });
    assert.deepEqual(on.made.map((link) => link.href), GLASS_SHEETS);
    for (const link of on.made) {
      assert.equal(link.rel, "stylesheet");
      assert.equal(link.attributes.blocking, undefined, "optional sheets must not block first paint");
    }
    const order = on.links.map((link) => link.href);
    const first = order.indexOf(GLASS_SHEETS[0]);
    assert.deepEqual(order.slice(first, first + 3), GLASS_SHEETS);
    // After the spectrum and the header grammar (the interface bundle on the
    // title), before the faces. 2026-12-07: the chrome's glass sits between;
    // every rule of it steps aside while the option is on.
    const beforeGlass = expand(order.slice(0, first));
    if (route === "/") assert.equal(beforeGlass.at(-1), "../styles-ring-chrome.css?url");
    else assert.deepEqual(beforeGlass.slice(-3), [
      "../styles-future-spectrum.css?url", "../styles-chrome-unify.css?url",
      "../styles-glass-chrome.css?url",
    ]);
    assert.equal(order[first + 3], "../styles-site-metric-faces.css?url");
    assert.deepEqual(order.filter((href) => !href.includes("liquid-glass")), hrefs);
  }
});

test("the switch links the sheets once and turns the glass on only when all three have loaded", () => {
  const [children] = glassScript("/world");
  const page = runGlassScript(children, styles("/world"), { liquid: false });
  page.load(true);
  assert.equal(page.made.length, 3);
  assert.equal(page.attrs.get("data-button-style-load"), "pending");
  page.made[0].load();
  page.made[1].load();
  assert.equal(page.attrs.has("data-button-style"), false);
  page.made[2].load();
  assert.equal(page.attrs.get("data-button-style"), "liquid");
  assert.equal(page.attrs.has("data-button-style-load"), false);
  // After switching off, healthy cached links can answer the next request at once.
  page.load(false);
  assert.equal(page.attrs.has("data-button-style"), false);
  page.load(true);
  assert.equal(page.made.length, 3);
  assert.equal(page.attrs.get("data-button-style"), "liquid");
});

test("a glass sheet that failed to load is linked again, in its place, by the next switch", () => {
  const [children] = glassScript("/world");
  const page = runGlassScript(children, styles("/world"), { liquid: true });
  assert.equal(page.made.length, 3);
  page.made[0].load();
  page.made[2].load();
  page.made[1].fail();
  assert.ok(!page.links.includes(page.made[1]), "the failed link leaves");
  assert.equal(page.attrs.get("data-button-style-load"), "error");
  assert.equal(page.attrs.has("data-button-style"), false);
  page.load(true);
  assert.equal(page.made.length, 4);
  assert.equal(page.made[3].href, GLASS_SHEETS[1]);
  const order = page.links.map((link) => link.href);
  const first = order.indexOf(GLASS_SHEETS[0]);
  assert.deepEqual(order.slice(first, first + 3), GLASS_SHEETS);
  assert.equal(page.attrs.has("data-button-style"), false);
  page.made[3].load();
  assert.equal(page.attrs.get("data-button-style"), "liquid");
});

test("a timeout cannot apply partial glass; stale events cannot settle a retry", () => {
  const [children] = glassScript("/world");
  for (const liquid of [false, true]) {
    const p = runGlassScript(children, styles("/world"), { liquid });
    if (!liquid) p.load(true);
    const [a,b,c] = p.made;
    a.load(); b.load(); p.expire();
    assert.equal(p.attrs.get("data-button-style-load"), "error");
    assert.equal(p.attrs.has("data-button-style"), false);
    p.load(true);
    c.load(); c.fail();
    assert.equal(p.attrs.get("data-button-style-load"), "pending");
    assert.equal(p.attrs.has("data-button-style"), false);
    p.made[3].load();
    assert.equal(p.attrs.get("data-button-style"), "liquid");
    p.expire();
    assert.equal(p.attrs.get("data-button-style"), "liquid");
  }
});

test("cancel removes unfinished sheets and ignores late load/error/timeouts", () => {
  const [children] = glassScript("/world");
  const p = runGlassScript(children, styles("/world"), { liquid: false });
  p.load(true);
  const stale = [...p.made];
  p.load(false);
  assert.equal(p.attrs.size, 0);
  assert.ok(stale.every((link) => !p.links.includes(link)));
  p.expire();
  for (const l of stale) { l.load(); l.fail(); }
  assert.equal(p.attrs.size, 0);
  p.load(true);
  assert.equal(p.made.length, 6);
  for (const l of p.made.slice(3)) l.load();
  assert.equal(p.attrs.get("data-button-style"), "liquid");
});

const styleKey = buttonStyle.BUTTON_STYLE_STORAGE_KEY;
const variantKey = buttonStyle.GLASS_VARIANT_STORAGE_KEY;

// Exercise the real settings subscribers and the head loader on the same page.
function glassPage(t) {
  const page = runGlassScript(glassScript("/library")[0], styles("/library"), { liquid: false });
  const saved = new Map();
  const denied = { read: false, write: false };
  const localStorage = {
    getItem(key) {
      if (denied.read) throw new Error("blocked");
      return saved.get(key) ?? null;
    },
    setItem(key, value) {
      if (denied.write) throw new Error("full");
      saved.set(key, value);
    },
    removeItem(key) {
      if (denied.write) throw new Error("blocked");
      saved.delete(key);
    },
  };
  const previous = [globalThis.window, globalThis.document];
  globalThis.window = Object.assign(page.window, { localStorage, sessionStorage: {} });
  globalThis.document = {
    documentElement: {
      getAttribute: (name) => page.attrs.get(name) ?? null,
      dataset: {
        get buttonStyle() {
          return page.attrs.get("data-button-style");
        },
      },
    },
  };
  const stops = [];
  t.after(() => {
    for (const stop of stops) stop();
    if (previous[0] === undefined) delete globalThis.window;
    else globalThis.window = previous[0];
    if (previous[1] === undefined) delete globalThis.document;
    else globalThis.document = previous[1];
  });
  const state = () => [
    buttonStyle.getButtonStyleStatusSnapshot(),
    buttonStyle.getGlassVariantSnapshot(),
  ];
  const subscribe = (fn = () => {}) => stops.push(buttonStyle.subscribeButtonStyle(fn));
  const show = (persisted = true) =>
    page.window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted }));
  const storage = (key, storageArea = localStorage, newValue = null) =>
    page.window.dispatchEvent(Object.assign(new Event("storage"), { key, storageArea, newValue }));
  return { ...page, saved, denied, state, subscribe, stops, show, storage };
}

test("Back restores both glass choices, still waiting for all sheets, and keeps tint while off", (t) => {
  const p = glassPage(t);
  const changes = [];
  p.subscribe(() => changes.push(p.state()));
  p.saved.set(styleKey, "liquid");
  p.saved.set(variantKey, "tinted");
  p.show(false);
  assert.deepEqual(p.state(), ["default", "clear"]);
  p.show();
  assert.deepEqual(p.state(), ["pending", "tinted"]);
  assert.equal(p.made.length, 3);
  p.made[0].load();
  p.made[1].load();
  p.show();
  assert.equal(buttonStyle.getButtonStyleSnapshot(), "default");
  p.made[2].load();
  assert.deepEqual(p.state(), ["liquid", "tinted"]);
  p.saved.delete(styleKey);
  p.show();
  assert.deepEqual(p.state(), ["default", "tinted"]);
  buttonStyle.setButtonStyle("liquid");
  assert.deepEqual(p.state(), ["liquid", "tinted"]);
  buttonStyle.setButtonStyle("default");
  assert.equal(p.saved.get(variantKey), "tinted");
  assert.equal(p.made.length, 3);
  assert.deepEqual(changes, [
    ["pending", "tinted"],
    ["liquid", "tinted"],
    ["default", "tinted"],
    ["liquid", "tinted"],
    ["default", "tinted"],
  ]);
});

test("subscriptions share tab sync, reconcile a missed edit, and publish one coherent clear", (t) => {
  const p = glassPage(t);
  p.saved.set(variantKey, "tinted");
  const changes = [];
  for (let i = 0; i < 3; i++) p.subscribe(() => changes.push(p.state()));
  assert.deepEqual(p.state(), ["default", "tinted"], "edit between head and hydration");
  for (const name of ["storage", "pageshow"])
    assert.equal(getEventListeners(p.window, name).length, 1);
  p.saved.set(styleKey, "liquid");
  p.storage(null, p.window.sessionStorage);
  p.storage("unrelated");
  assert.equal(p.made.length, 0);
  p.storage(styleKey); // A queued removal is older than the current saved choice.
  for (const link of p.made) link.load();
  assert.deepEqual(p.state(), ["liquid", "tinted"]);
  changes.length = 0;
  p.saved.clear();
  p.storage(null);
  assert.deepEqual(changes, Array(3).fill(["default", "clear"]));
  p.storage(styleKey, p.window.localStorage, "liquid");
  p.show();
  assert.equal(changes.length, 3, "unchanged snapshots stay quiet");
  p.stops.pop()();
  p.saved.set(variantKey, "tinted");
  p.storage(variantKey);
  assert.deepEqual(changes.slice(3), Array(2).fill(["default", "tinted"]));
  while (p.stops.length) p.stops.pop()();
  for (const name of ["storage", "pageshow", "dw-button-style-change"])
    assert.equal(getEventListeners(p.window, name).length, 0);
});

test("denied storage keeps this page's choices independently until they can be saved", (t) => {
  const p = glassPage(t);
  p.subscribe();
  p.denied.write = true;
  buttonStyle.setButtonStyle("liquid");
  for (const link of p.made) link.load();
  buttonStyle.setGlassVariant("tinted");
  p.show();
  p.storage(null);
  assert.equal(p.saved.size, 0);
  assert.deepEqual(p.state(), ["liquid", "tinted"]);
  p.denied.write = false;
  buttonStyle.setGlassVariant("tinted");
  p.saved.delete(variantKey);
  p.show();
  assert.deepEqual(p.state(), ["liquid", "clear"]);
  buttonStyle.setButtonStyle("liquid");
  buttonStyle.setGlassVariant("tinted");
  p.denied.read = true;
  p.storage(null);
  p.show();
  assert.deepEqual(p.state(), ["liquid", "tinted"]);
  p.denied.read = false;
  p.denied.write = true;
  buttonStyle.setButtonStyle("default");
  buttonStyle.setGlassVariant("clear");
  p.show();
  p.storage(null);
  assert.deepEqual(p.state(), ["default", "clear"]);
  p.denied.write = false;
  buttonStyle.setButtonStyle("default");
  buttonStyle.setGlassVariant("clear");
  assert.equal(p.saved.size, 0);
  p.saved.set(styleKey, "liquid");
  Object.defineProperty(p.window, "localStorage", {
    get() {
      throw new Error("blocked");
    },
  });
  p.storage(styleKey);
  p.show();
  assert.deepEqual(p.state(), ["default", "clear"]);
});

test("restore respects a failed choice, manual retry and cancellation while away", (t) => {
  const p = glassPage(t);
  p.subscribe();
  buttonStyle.setButtonStyle("liquid");
  p.made[0].load();
  p.made[1].fail();
  p.show();
  p.storage(styleKey);
  assert.deepEqual(p.state(), ["error", "clear"]);
  assert.equal(p.made.length, 3, "no unsolicited retry");
  buttonStyle.setButtonStyle("liquid");
  assert.deepEqual(p.state(), ["pending", "clear"]);
  assert.equal(p.made.length, 5, "the successful sheet is reused");
  p.saved.delete(styleKey);
  p.show();
  for (const link of p.made.slice(3)) link.load();
  p.expire();
  assert.deepEqual(p.state(), ["default", "clear"]);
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
    before(link) { links.splice(links.indexOf(this), 0, link); },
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
  }
  links[0].error();
  assert.equal(links.length, 3);
  module.DeferredCoreFonts();
  assert.equal(links.length, 4);
  assert.equal(links[1], core);
  for (const cleanup of cleanups) cleanup();
  assert.equal(getEventListeners(view, "load").length, 0);
});
