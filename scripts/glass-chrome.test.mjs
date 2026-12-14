// The chrome's glass (2026-12-07): src/styles-glass-chrome.css and
// src/lib/glass-chrome.js. Contracts: blur stays small and still, motion is
// transform and opacity, every tier has its answer, and the script does
// nothing at rest.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { getEventListeners } from "node:events";
import { runInNewContext } from "node:vm";
import postcss from "postcss";
import ts from "typescript";
import { specificity } from "./glass-selector-buckets.mjs";
import { watchGlassChrome } from "../src/lib/glass-chrome.js";
import { sagaReadingChapters } from "../src/lib/saga-reading-chapters.ts";

const read = (file) => readFileSync(new URL("../" + file, import.meta.url), "utf8");
const css = read("src/styles-glass-chrome.css").replace(/\/\*[\s\S]*?\*\//g, "");
const js = read("src/lib/glass-chrome.js");

/** Top-level-ish rules: [prelude, body] for every block with declarations. */
const rules = () =>
  Array.from(css.matchAll(/([^{}]+)\{([^{}]*)\}/g), (m) => [m[1].replace(/\s+/g, " ").replace(/\( /g, "(").replace(/ \)/g, ")").trim(), m[2]]);
/** Split on top-level commas (not inside parentheses). @param {string} text */
const split = (text) => {
  const parts = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "(") depth++;
    else if (text[i] === ")") depth--;
    else if (text[i] === "," && depth === 0) {
      parts.push(text.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(text.slice(start));
  return parts;
};
const keyframes = () => Array.from(css.matchAll(/@keyframes\s+[\w-]+\s*\{((?:[^{}]*\{[^{}]*\})*)\s*\}/g), (m) => m[1]);

test("the sheet is the last member of the site-chrome bundle and linked after the header grammar", () => {
  const bundle = Array.from(read("src/styles-site-chrome.css").matchAll(/@import "\.\/(.*?)";/g), (m) => m[1]);
  assert.equal(bundle.at(-1), "styles-glass-chrome.css");
  assert.equal(bundle.at(-2), "styles-chrome-unify.css");
  const root = read("src/routes/__root.tsx");
  assert.match(root, /href: chromeUnifyCss \},[\s\S]{0,200}href: glassChromeCss \}/);
  assert.match(root, /<GlassChrome \/>/);
});

test("backdrop blur is at most 24px and never animated", () => {
  const radii = Array.from(css.matchAll(/blur\((\d+(?:\.\d+)?)px\)/g), (m) => Number(m[1]));
  assert.ok(radii.length > 0);
  for (const r of radii) assert.ok(r <= 24, `blur ${r}px`);
  for (const frames of keyframes()) assert.doesNotMatch(frames, /filter/);
  assert.doesNotMatch(css, /transition[^;]*filter/);
});

test("motion is transform and opacity only", () => {
  for (const frames of keyframes())
    for (const [, prop] of frames.matchAll(/([\w-]+)\s*:/g))
      assert.ok(["opacity", "scale", "translate", "transform"].includes(prop), prop);
  for (const [, body] of rules())
    for (const m of body.matchAll(/(?:^|;)\s*transition(?:-property)?\s*:([^;]*)/g))
      for (const part of split(m[1])) {
        const name = part.trim().split(/\s+/)[0];
        if (name === "none") continue;
        assert.ok(["translate", "scale", "opacity", "transform"].includes(name), name);
      }
});

test("every tier has its answer", () => {
  // Economy: no backdrop work on the panels or the lens.
  const economy = rules().filter(([sel]) => sel.includes('[data-world-effects="economy"]') && !sel.includes(":not([data-world-effects"));
  assert.ok(economy.length >= 2);
  for (const [, body] of economy) assert.match(body, /backdrop-filter: none/);
  // Every blur sits outside economy.
  for (const [sel, body] of rules())
    if (/blur\(/.test(body)) assert.ok(!/html\[data-world-effects="economy"\]/.test(sel), sel);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(css, /@media \(prefers-reduced-transparency: reduce\), \(prefers-contrast: more\)/);
  assert.match(css, /@media \(forced-colors: active\)/);
  // The springs only run with motion allowed.
  assert.match(css, /@media \(prefers-reduced-motion: no-preference\)\s*\{[\s\S]*animation: glass-grow/);
});

test("the quick-search panel stays opaque when economy and accessibility preferences overlap", () => {
  const paints = [];
  postcss.parse(css).walkDecls("background", (decl) => {
    const rule = decl.parent;
    if (rule.selector.endsWith(".quick-search-panel")) paints.push({
      media: rule.parent.params ?? "",
      weight: specificity(rule.selector.replace(/\s+/g, " ")),
      value: decl.value,
    });
  });
  const economy = paints.findIndex((paint) => paint.value.includes("/ 0.94"));
  assert.ok(economy >= 0);
  for (const feature of ["prefers-reduced-transparency: reduce", "prefers-contrast: more", "forced-colors: active"]) {
    const fallback = paints.findIndex((paint) => paint.media.includes(feature));
    assert.ok(fallback > economy, feature);
    assert.deepEqual(paints[fallback].weight, paints[economy].weight, feature);
    assert.equal(paints[fallback].value, feature.startsWith("forced") ? "Canvas" : "rgb(var(--qs-ink-rgb, 6 13 23))");
  }
});

for (const [feature, background] of [
  ["prefers-reduced-transparency: reduce", "rgb(10 16 26)"],
  ["prefers-contrast: more", "rgb(10 16 26)"],
  ["forced-colors: active", "Canvas"],
]) {
  test(`the phone chapter popover is opaque and unfiltered with ${feature}`, () => {
    const panels = [];
    postcss.parse(css).walkRules((rule) => {
      if (rule.selector.endsWith("#saga-reading-chapters")) panels.push(rule);
    });
    const glass = panels.find((rule) => rule.parent.params === "(max-width: 1099.98px)");
    const fallback = panels.find((rule) => rule.parent.params?.includes(feature));
    assert.ok(glass && fallback, "both the glass and its fallback must be present");
    // Match the glass's specificity and importance so later source order
    // wins. The economy guard must add no weight.
    assert.ok(panels.indexOf(fallback) > panels.indexOf(glass));
    const weight = (rule) => specificity(rule.selector.replace(/\s+/g, " "));
    assert.deepEqual(weight(fallback), weight(glass));
    for (const prop of ["background", "-webkit-backdrop-filter", "backdrop-filter"]) {
      const ordinary = glass.nodes.find((decl) => decl.prop === prop);
      const accessible = fallback.nodes.find((decl) => decl.prop === prop);
      assert.match(ordinary.value, prop === "background" ? /linear-gradient/ : /blur\(20px\)/);
      assert.equal(accessible?.value, prop === "background" ? background : "none", prop);
      assert.equal(!!accessible.important, !!ordinary.important, prop);
    }
  });
}

test("forced colours clear the quick-search magnifier's focus glow", () => {
  const filters = [];
  postcss.parse(read("src/styles-quick-search.css")).walkDecls("filter", (decl) => {
    const rule = decl.parent;
    if (rule.selector === ".quick-search-field:focus-within svg")
      filters.push([rule.parent.params, decl.value]);
  });
  assert.match(filters[0][1], /drop-shadow/);
  assert.deepEqual(filters.at(-1), ["(forced-colors: active)", "none"]);
});

test("forced colours keep the full-search bar opaque and its magnifier legible", () => {
  const sheet = postcss.parse(read("src/styles-search.css"));
  for (const [target, expected] of [
    ["> header.search-topbar", { background: "Canvas" }],
    [".search-input-row > svg", { color: "CanvasText", filter: "none" }],
  ]) {
    for (const [prop, value] of Object.entries(expected)) {
      const paints = [];
      sheet.walkDecls(prop, (decl) => {
        const selector = decl.parent.selector.replace(/\s+/g, " ");
        if (selector.endsWith(target)) paints.push({ selector, media: decl.parent.parent, value: decl.value });
      });
      const ordinary = paints.findLast((paint) => paint.media === sheet);
      const forced = paints.at(-1);
      assert.equal(forced.selector, ordinary.selector);
      assert.equal(forced.media.name, "media");
      assert.equal(forced.media.params, "(forced-colors: active)");
      assert.equal(forced.media.parent.type, "root");
      assert.equal(forced.value, value);
    }
  }
});

test("the older optional glass keeps the chrome to itself", () => {
  for (const [sel] of rules()) {
    if (/^(from|to|\d+%)$/.test(sel) || sel === ".glass-spec" || sel.startsWith(":where(")) continue;
    for (const part of split(sel))
      assert.match(part, /:not\(\[data-button-style="liquid"\]\)|html\[data-glass-ready\]/, part.trim());
  }
});

test("the current tab drops its pill only once the script has drawn the lens", () => {
  const drop = rules().find(([, body]) => /background: transparent !important/.test(body));
  assert.ok(drop);
  for (const part of split(drop[0])) {
    assert.match(part, /html\[data-glass-ready\]/);
    assert.match(part, /\[data-glass-lens\]/);
  }
  // A keyboard focus keeps its halo on the current tab.
  const glow = rules().find(([, body]) => /box-shadow: none !important/.test(body));
  for (const part of split(glow[0])) assert.match(part, /:not\(:focus-visible\)/);
  // Refraction is an opt-in the script sets, never a requirement.
  assert.match(css, /\[data-glass-refract\][^{]*\{[^}]*backdrop-filter: url\(#dw-glass-lens\)/);
});

test("the script answers the pointer once a frame and nothing at rest", () => {
  assert.match(js, /addEventListener\("pointermove", onMove, \{ passive: true \}\)/);
  assert.match(js, /if \(!frame\) frame = view\.requestAnimationFrame\(paint\)/);
  // Fine pointers, motion allowed, not economy, read at event time.
  assert.match(js, /!fine\.matches \|\|\s*calm\.matches \|\|\s*economy\(\)/);
  assert.match(js, /pointerType !== "mouse" && event\.pointerType !== "pen"/);
  // No timers or loops that run on their own.
  assert.doesNotMatch(js, /setInterval/);
  // Lens and panels are measured from layout, not on every frame.
  assert.doesNotMatch(js, /requestAnimationFrame\(scan\)[\s\S]*requestAnimationFrame\(scan\)[\s\S]*requestAnimationFrame\(scan\)/);
});

// The compact Saga menu is a two-column grid. While it is open, scrolling
// the document can take the observer straight from 01 to 03 in one frame.
function chapterMenu() {
  const attrs = new Map();
  const style = new Map();
  const track = {
    isConnected: true,
    offsetLeft: 8, offsetTop: 60, clientLeft: 1, clientTop: 1, offsetWidth: 302,
    hasAttribute: (name) => attrs.has(name),
    setAttribute: (name, value) => attrs.set(name, value),
    removeAttribute: (name) => attrs.delete(name),
    style: { setProperty: (name, value) => style.set(name, value) },
    querySelector: () => links.find((link) => link.current),
    querySelectorAll: () => links,
  };
  const records = [];
  const links = sagaReadingChapters("illusionculum").map(({ hash }, i) => ({
    offsetParent: track, offsetLeft: 9 + 144 * (i % 2), offsetTop: 9 + 48 * Math.floor(i / 2),
    offsetWidth: 140, offsetHeight: 44,
    closest: () => track,
    getAttribute: (name) => name === "href" ? "#" + hash : null,
    setAttribute(name, value) {
      assert.equal(name, "aria-current");
      this.current = value;
      records.push({ type: "attributes", attributeName: name, target: this });
    },
    removeAttribute(name) { this.setAttribute(name, null); },
  }));
  let mutate, cross;
  const observations = new Map();
  const frames = new Map(), timers = new Map(), media = [];
  let id = 0;
  const view = Object.assign(new EventTarget(), {
    navigator: {},
    MutationObserver: class {
      constructor(callback) { mutate = callback; }
      observe(target, options) { observations.set(target, options); }
      disconnect() { observations.clear(); }
    },
    matchMedia(query) {
      const result = Object.assign(new EventTarget(), { media: query, matches: false });
      media.push(result);
      return result;
    },
    requestAnimationFrame(fn) { frames.set(++id, fn); return id; },
    cancelAnimationFrame: (key) => frames.delete(key),
    setTimeout(fn) { timers.set(++id, fn); return id; },
    clearTimeout: (key) => timers.delete(key),
  });
  const rootAttrs = new Map();
  const root = {
    clientHeight: 390,
    getAttribute: (name) => rootAttrs.get(name) ?? null,
    setAttribute: (name, value) => rootAttrs.set(name, value),
    removeAttribute: (name) => rootAttrs.delete(name),
  };
  const spec = {
    mounted: false, paints: 0,
    style: { setProperty() { spec.paints++; } },
    setAttribute() {},
    remove() { this.mounted = false; },
  };
  const hoverAttrs = new Map();
  const control = {
    closest: (selector) => selector.startsWith(".topbar") ? control : null,
    getBoundingClientRect: () => ({ left: 0, top: 0 }),
    clientLeft: 0, clientTop: 0,
    setAttribute: (name, value) => hoverAttrs.set(name, value),
    removeAttribute: (name) => hoverAttrs.delete(name),
    append(node) { node.mounted = true; },
  };
  view.getComputedStyle = () => ({ position: "relative" });
  const doc = Object.assign(new EventTarget(), {
    defaultView: view, documentElement: root, body: {},
    createElement: () => spec,
    querySelectorAll: () => [track],
    getElementById: (hash) => links.find((link) => link.getAttribute("href") === "#" + hash),
  });
  const context = {
    exports: {}, window: view, document: doc,
    IntersectionObserver: class {
      constructor(callback) { cross = callback; }
      observe() {}
      disconnect() {}
    },
  };
  runInNewContext(ts.transpileModule(read("src/lib/local-nav-current.ts"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, context);
  const stop = context.exports.mountLocalNavCurrent(track);
  const dispose = watchGlassChrome(doc);
  function flush() {
    const callbacks = [...frames.values()];
    frames.clear();
    for (const callback of callbacks) callback();
    assert.equal(frames.size, 0);
  }
  function select(index) {
    cross(links.map((target, i) => ({ target, isIntersecting: i === index })));
    mutate(records.splice(0));
    assert.equal(frames.size, 1);
    flush();
  }
  return {
    attrs, style, links, timers, select, flush, rootAttrs,
    rootWatch: observations.get(root),
    bodyWatch: observations.get(doc.body),
    spec, hoverAttrs,
    move() {
      const event = Object.assign(new Event("pointermove"), { pointerType: "mouse", clientX: 13, clientY: 10 });
      Object.defineProperty(event, "target", { value: control });
      doc.dispatchEvent(event);
    },
    rootPreference(name, value) {
      if (value === null) rootAttrs.delete(name);
      else rootAttrs.set(name, value);
      if (observations.get(root).attributeFilter.includes(name))
        mutate([{ type: "attributes", attributeName: name, target: root }]);
    },
    buttonStyle(value) {
      this.rootPreference("data-button-style", value);
      flush();
    },
    fine: media.find((m) => m.media.includes("pointer: fine")),
    plain: media.find((m) => m.media.includes("prefers-reduced-transparency")),
    calm: media.find((m) => m.media.includes("prefers-reduced-motion")),
    cleanup() { dispose(); stop(); },
  };
}

test("the chapter lens follows same-column jumps and centres a differently sized link", () => {
  const menu = chapterMenu();
  const { style, links, attrs } = menu;
  menu.select(0);
  assert.equal(style.get("--lens-y"), "8px");
  menu.select(2);
  assert.equal(links[2].current, "location");
  assert.equal(style.get("--lens-y"), "56px");
  assert.ok(attrs.has("data-lens-moving"));
  links[4].offsetWidth = 126;
  links[4].offsetHeight = 48;
  menu.select(4);
  assert.equal(style.get("--lens-x"), "1px");
  assert.equal(style.get("--lens-y"), "104px");
  assert.equal(style.get("--lens-h"), "48px");
  assert.equal(style.get("--lens-sx"), "0.9");
  menu.cleanup();
  assert.equal(menu.timers.size, 0);
});

test("live transparency, contrast and forced colour changes hand selection back to the current link", () => {
  const menu = chapterMenu();
  const { plain, attrs, timers, style, rootWatch, bodyWatch } = menu;
  assert.equal(rootWatch?.attributes, true);
  assert.deepEqual(rootWatch.attributeFilter, ["data-button-style", "data-world-effects"]);
  assert.equal(bodyWatch?.attributes, true);
  assert.equal(bodyWatch.subtree, true);
  assert.equal(bodyWatch.childList, true);
  assert.deepEqual(new Set(bodyWatch.attributeFilter), new Set(["aria-current", "open"]));
  assert.match(plain.media, /prefers-contrast: more.*forced-colors: active/);
  menu.select(0);
  menu.select(1);
  assert.equal(timers.size, 1);
  plain.matches = true;
  plain.dispatchEvent(new Event("change"));
  menu.flush();
  assert.equal(attrs.has("data-glass-lens"), false);
  assert.equal(attrs.has("data-lens-moving"), false);
  assert.equal(timers.size, 0);
  menu.select(4);
  plain.matches = false;
  plain.dispatchEvent(new Event("change"));
  menu.flush();
  assert.ok(attrs.has("data-glass-lens"));
  assert.equal(style.get("--lens-y"), "104px");
  assert.equal(timers.size, 0);
  menu.buttonStyle("liquid");
  assert.equal(attrs.has("data-glass-lens"), false);
  menu.buttonStyle(null);
  assert.ok(attrs.has("data-glass-lens"));
  menu.cleanup();
  assert.equal(getEventListeners(plain, "change").length, 0);
});

test("a stationary pointer loses its reflection when display preferences change", () => {
  const menu = chapterMenu();
  const { fine, plain, calm, hoverAttrs, spec, move, flush } = menu;
  const setMedia = (query, matches) => {
    query.matches = matches;
    query.dispatchEvent(new Event("change"));
  };
  setMedia(fine, true);
  menu.select(0);
  for (const [name, change, keepLens] of [
    ["contrast", (on) => setMedia(plain, on), false],
    ["liquid", (on) => menu.rootPreference("data-button-style", on ? "liquid" : null), false],
    ["economy", (on) => menu.rootPreference("data-world-effects", on ? "economy" : null), true],
    ["touch", (on) => setMedia(fine, !on), true],
    ["reduced motion", (on) => setMedia(calm, on), true],
  ]) {
    move();
    flush();
    assert.ok(spec.mounted && hoverAttrs.has("data-glass-hover"), name);
    const before = spec.paints;
    move(); // A queued paint must not survive an opt-out.
    change(true);
    assert.ok(!spec.mounted && !hoverAttrs.has("data-glass-hover"), name);
    move();
    flush();
    assert.equal(spec.mounted, false, name);
    assert.equal(spec.paints, before, name);
    assert.equal(menu.attrs.has("data-glass-lens"), keepLens, name);
    change(false);
    flush();
    assert.ok(menu.attrs.has("data-glass-lens"), name);
  }
  move();
  menu.cleanup();
  flush();
  assert.equal(spec.mounted, false);
  assert.equal(getEventListeners(fine, "change").length, 0);
});

test("reduced motion stops lens travel and swelling, including a preference change mid-flight", () => {
  const menu = chapterMenu();
  menu.select(0);
  menu.select(2);
  assert.equal(menu.timers.size, 1);
  menu.calm.matches = true;
  menu.calm.dispatchEvent(new Event("change"));
  assert.equal(menu.timers.size, 0, "stop the in-flight swell immediately");
  assert.equal(menu.attrs.has("data-lens-moving"), false);
  assert.equal(menu.rootAttrs.get("data-glass-ready"), "still");
  menu.select(0);
  menu.select(1);
  assert.equal(menu.timers.size, 0);
  assert.equal(menu.attrs.has("data-lens-moving"), false);
  assert.equal(menu.style.get("--lens-x"), "152px");
  menu.calm.matches = false;
  menu.calm.dispatchEvent(new Event("change"));
  assert.equal(menu.rootAttrs.get("data-glass-ready"), "");
  menu.select(0);
  assert.equal(menu.timers.size, 1);
  menu.cleanup();
  assert.equal(getEventListeners(menu.calm, "change").length, 0);
  assert.equal(menu.rootAttrs.has("data-glass-ready"), false);
  const lens = [];
  postcss.parse(css).walkRules((rule) => {
    const selector = rule.selector.replace(/\s+/g, " ");
    if (/\[data-(?:glass-lens|lens-moving)\]::after$/.test(selector))
      lens.push({ selector, body: rule.toString(), parent: rule.parent });
  });
  assert.ok(lens.some(({ selector, body, parent }) =>
    selector.includes('[data-glass-ready="still"]') && parent.type === "root" &&
    /transition: none/.test(body)), "the live preference also works with cached WebKit media rules");
  for (const [animated, reduced] of [[/translate 620ms/, /transition: none/], [/1\.08/, /scale: var\(--lens-sx, 1\) 1;/]]) {
    const index = lens.findIndex(({ body }) => animated.test(body));
    assert.ok(index >= 0);
    const fallback = lens.slice(index + 1).find(({ selector, body }) =>
      selector === lens[index].selector && reduced.test(body));
    assert.equal(fallback?.parent.name, "media");
    assert.equal(fallback.parent.params, "(prefers-reduced-motion: reduce)");
    assert.equal(fallback.parent.parent.type, "root");
  }
});
