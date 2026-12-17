import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import postcss from "postcss";
import ts from "typescript";

// Work that styled or laid out a whole page for nothing (2026-12-17, phone
// 390 at 4x CPU). Each test holds the cause, not a time.
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const gate = read("src/components/load-gate-controller.tsx");

test("the cover's entrance lead never asks a skipped chapter for its animations", () => {
  const start = gate.indexOf("function ownAnimations(");
  const source = gate.slice(start, gate.indexOf("\n}\n", start) + 2);
  const exports = {};
  runInNewContext(
    ts.transpileModule(`${source}\nexport { ownAnimations };`, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText,
    { exports },
  );
  const asked = [];
  const element = (name, options = {}) => ({
    name,
    getAnimations() {
      asked.push(name);
      return [`${name}-animation`];
    },
    ...options,
  });
  const main = element("main", {
    querySelectorAll: () => [
      element("title", { checkVisibility: () => true }),
      // content-visibility: auto, off the screen: drawn, but skipped just now.
      element("chapter", { checkVisibility: (options) => options?.contentVisibilityAuto !== true }),
      element("old-engine"),
    ],
  });
  const found = exports.ownAnimations(main, true);
  assert.deepEqual([...found], ["main-animation", "title-animation", "old-engine-animation"]);
  assert.deepEqual(asked, ["main", "title", "old-engine"], "asking would lay the chapter out");
  // The cover's own layers are all read, as before.
  assert.equal(exports.ownAnimations(main).length, 4);
  assert.match(gate, /ownAnimations\(document\.querySelector\("main"\), true\)/);
});

test("the world-mode flags stay put while one page hands over to the next", async () => {
  // React runs the leaving page's cleanup, then the arriving page's effect.
  const writes = [];
  const attributes = {};
  const dataset = new Proxy(attributes, {
    set(target, name, value) {
      if (target[name] !== value) writes.push(`${name}=${value}`);
      target[name] = value;
      return true;
    },
    deleteProperty(target, name) {
      if (name in target) writes.push(`${name} gone`);
      return delete target[name];
    },
  });
  const media = { matches: false, addEventListener() {}, removeEventListener() {} };
  const target = { addEventListener() {}, removeEventListener() {} };
  const document = {
    ...target,
    hidden: false,
    documentElement: {
      dataset,
      scrollHeight: 2000,
      toggleAttribute: (name, on) => on && writes.push(name),
      removeAttribute() {},
    },
    getElementsByClassName: () => [],
  };
  const window = {
    ...target,
    document,
    scrollY: 0,
    innerHeight: 844,
    matchMedia: () => media,
    requestAnimationFrame: () => 1,
    cancelAnimationFrame() {},
    setTimeout: () => 1,
    clearTimeout() {},
  };
  const effects = [];
  const exports = {};
  runInNewContext(
    ts.transpileModule(read("src/components/world/use-world-mode.ts"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText,
    {
      exports,
      window,
      document,
      navigator: {},
      queueMicrotask,
      HTMLElement: class {},
      require: (name) =>
        name === "react"
          ? { useEffect: (effect) => effects.push(effect) }
          : new Proxy({}, { get: () => () => undefined }),
    },
  );
  const mount = () => {
    exports.useWorldMode();
    return effects.pop()();
  };
  const leaveWorld = mount();
  assert.deepEqual([attributes.mode, attributes.worldPageVisible], ["world", "true"]);
  writes.length = 0;
  leaveWorld();
  const leaveFile = mount();
  await Promise.resolve();
  assert.deepEqual(writes, [], "nothing moved, so nothing is restyled");
  assert.equal(attributes.mode, "world");
  // The title keeps no world mode: the last page puts back what the first found.
  leaveFile();
  await Promise.resolve();
  assert.deepEqual([attributes.mode, attributes.worldPageVisible], [undefined, undefined]);
});

test("a flag set after hydration is never in a rule that names every element", () => {
  // Blink restyles the whole document when such a flag moves.
  const late = /\[data-(?:ring-ready|world-page-visible|press-ready|fx-ready|dg-ready|glass-ready|scroll-motion-ready)/;
  const found = [];
  const walk = (dir) => {
    for (const entry of readdirSync(new URL(`../src/${dir}`, import.meta.url), { withFileTypes: true })) {
      if (entry.isDirectory() && entry.name.startsWith("styles")) walk(`${dir}${entry.name}/`);
      else if (entry.name.endsWith(".css"))
        postcss.parse(read(`src/${dir}${entry.name}`)).walkRules((rule) => {
          for (const selector of rule.selectors)
            if (late.test(selector) && /[\s>+~]\*(?:::?[\w-]+)?$/.test(selector))
              found.push(`${dir}${entry.name}:${rule.source.start.line}`);
        });
    }
  };
  walk("");
  assert.deepEqual(found, []);
});

test("a route's own sheet brings no cascade layer", () => {
  // Its arrival makes Blink lay out all of the page being left: 8,113 objects,
  // 650 to 1,030 ms at 4x CPU, when an episode was opened from the World. All
  // seven copies were the no-script rule that styles.css has for every route.
  const layered = [];
  for (const file of readdirSync(new URL("../src/", import.meta.url))) {
    if (!/^styles-.*\.css$/.test(file)) continue;
    postcss.parse(read(`src/${file}`)).walkAtRules("layer", () => layered.push(file));
  }
  // Not yet: the map's and the gallery's, and S-Quasar's, whose faces cost the same.
  const left = [
    "styles-gallery-image-fallback.css",
    "styles-gallery-viewer.css",
    "styles-teloboros-assembly.css",
    "styles-world-map.css",
  ];
  assert.deepEqual(layered.filter((file) => !left.includes(file)), []);
  // The one rule shows any route's streamed page: its <main>, or the Gallery's.
  assert.match(
    read("src/styles.css"),
    /@layer base \{[\s\S]*?@media \(scripting: none\) \{[^@]*?html:not\(\[data-family="opening"\]\) body > div\[hidden\]\[id\^="S:"\]:has\(> main, > \.world > main, main#main\) \{\s*display: block !important;/,
  );
});
