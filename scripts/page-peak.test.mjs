import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { build } from "vite";
import { keepPeak } from "../src/components/peak/peak-life.ts";

const src = fileURLToPath(new URL("../src/", import.meta.url));
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

/* ==========================================================================
   Half one: the layer that does not move (src/styles-plates.css and
   src/components/peak/). The engine's own tests are half two, below.
   ========================================================================== */

const sheet = read("src/styles-plates.css").replace(/\/\*[\s\S]*?\*\//g, "");
/** The declarations of a selector outside every at-rule. */
function rule(selector) {
  const plain = sheet.replace(/@media[^{]+\{(?:[^{}]*\{[^{}]*\})*\s*\}/g, "");
  const found = [...plain.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find(([, names]) =>
    names.split(",").some((name) => name.trim() === selector),
  );
  assert.ok(found, selector);
  return Object.fromEntries(
    found[2]
      .split(";")
      .filter((line) => line.trim())
      .map((line) => [line.slice(0, line.indexOf(":")).trim(), line.slice(line.indexOf(":") + 1).trim()]),
  );
}

test("the tokens", () => {
  const tokens = rule(":root");
  assert.equal(tokens["--pk-ink"], "#05080f");
  assert.equal(tokens["--pk-paper-ink"], "#0b1220");
  assert.equal(tokens["--pk-text"], "#f3f8ff");
  assert.equal(tokens["--pk-muted"], "#a5b5c4");
  assert.equal(tokens["--pk-t-peak"], "clamp(32px, 10.5vw, 168px)");
  assert.equal(tokens["--pk-t-open"], "clamp(34px, 8vw, 116px)");
  assert.equal(tokens["--pk-t-chapter"], "clamp(34px, 6.2vw, 112px)");
  assert.equal(tokens["--pk-t-head"], "clamp(28px, 2.5vw, 36px)");
  assert.equal(tokens["--pk-t-num"], "clamp(56px, 8.4vw, 120px)");
  assert.equal(tokens["--pk-measure"], "34em");
  assert.equal(tokens["--pk-lh"], "1.95");
  // The page's own --ring-key cannot be read here: :root would take the root's.
  assert.equal(tokens["--pk-light"], "#7ae8ff");
});

test("the gutter has three steps, and each clears the notch of a phone held sideways", () => {
  const steps = [...sheet.matchAll(/(?:min-width: (\d+)px\) \{\s*)?:root \{[^}]*?--pk-gutter: ([^;]+);/g)];
  assert.deepEqual(
    steps.map(([, from, value]) => [from, value.replace(/\s+/g, " ")]),
    [[undefined, "16px"], ["720", "24px"], ["1100", "58px"]].map(([from, step]) => [
      from,
      `max(${step}, env(safe-area-inset-left, 0px), env(safe-area-inset-right, 0px))`,
    ]),
  );
});

test("a field lets the engine's layer lie between its ground and its words", () => {
  // One stacking context between the canvas and the ground, and the canvas lies under or over all of it.
  for (const selector of [".pk-field", ".pk-field[data-split]", ".pk-blend"])
    assert.deepEqual(
      Object.keys(rule(selector)).filter((name) => !/^(?:background|color|--.+)$/.test(name)),
      [],
      selector,
    );
  assert.equal(rule(".pk-layer")["z-index"], "1");
  assert.equal(rule(".pk-words")["z-index"], "2");
  assert.equal(rule(".pk-words").position, "relative");
});

test("a painted ground runs on beside its picture and above it, and ends at its foot", () => {
  const blend = rule(".pk-blend");
  // A picture without light, or a page's own ground: the field is flat.
  assert.equal(blend.background, "var(--pk-blend, none), var(--pk-ground, var(--pk-ink))");
  for (const [name, own, flush] of [["x", "x", "0px"], ["y", "y", "0px"], ["w", "w", "100%"], ["h", "h", "100%"]])
    assert.equal(blend[`--pk-b${name}`], `var(--pb-${own}, ${flush})`);
  const [left, right, above, ...more] = blend["--pk-blend"].split(/,\s*(?=linear-gradient)/);
  assert.equal(more.length, 0);
  const colours = (gradient) => [...gradient.matchAll(/--pl-(\w+)/g)].map(([, name]) => name);
  // The engine builds the picture on the first and the last colour named here.
  assert.deepEqual(colours(left), ["l1", "l2", "l3", "l4"]);
  assert.deepEqual(colours(right), ["r1", "r2", "r3", "r4"]);
  assert.deepEqual(colours(above), ["l1", "tm", "r1"]);
  for (const side of [left, right]) {
    assert.match(side, /^linear-gradient\(\s*180deg/);
    // As tall as the field, so that a % of it means the same in a stop as in the page's own rule.
    assert.match(side, /100% no-repeat$/);
    assert.deepEqual([...side.matchAll(/var\(--pk-bh\) \* ([\d.]+)/g)].map(([, part]) => part), ["0.125", "0.375", "0.625", "0.875"]);
    assert.match(side, /transparent 0\s*\)/);
  }
  // A pixel of the sides lies under the picture; the band above ends before its foot.
  assert.match(left, /0 0 \/ calc\(var\(--pk-bx\) \+ 1px\) 100%/);
  assert.match(right, /100% 0 \/ calc\(100% - var\(--pk-bx\) - var\(--pk-bw\) \+ 1px\) 100%/);
  assert.match(above, /0 0 \/ 100% calc\(var\(--pk-by\) \+ var\(--pk-bh\) - 1px\) no-repeat$/);
});

test("a plate cannot move the page, and its hand-over costs Safari no layout", () => {
  const plate = rule(".pk-plate");
  assert.equal(plate.contain, "strict");
  assert.equal(plate.overflow, "hidden");
  assert.ok(!("background" in plate), "the ground is painted on the field only");
  for (const selector of [".pk-plate > img", ".pk-plate > picture > img"]) {
    const image = rule(selector);
    assert.equal(image.opacity, "0.999");
    assert.equal(image.transform, "translateZ(0)");
    assert.equal(image["will-change"], "opacity, transform");
  }
});

test("the layer takes no room, no pointer and no reader", () => {
  const layer = rule(".pk-layer");
  assert.equal(layer.position, "absolute");
  assert.equal(layer.width, "0");
  assert.equal(layer.height, "0");
  assert.equal(layer.visibility, "hidden");
  assert.equal(layer["pointer-events"], "none");
  assert.equal(rule(".pk-ruler").height, "100svh");
  assert.equal(rule(".pk-ruler > div").height, "100lvh");
  const component = read("src/components/peak/page-peak.tsx");
  assert.match(component, /className="pk-layer" aria-hidden="true" style=\{PLACE\}/);
  assert.match(component, /position: "absolute", width: 0, height: 0, visibility: "hidden"/);
  assert.match(component, /<PlateSheet \/>/);
  assert.match(read("src/components/peak/plate-sheet.tsx"), /linkComponentSheet\(platesCssUrl\);/);
});

test("one ring in the ground's own ink, and no shadow, whatever an old family rule gives a pager's links", () => {
  const over = ":not(#r):not(#r)";
  const body = (selector) => sheet.slice(sheet.indexOf(`${selector} {`)).split("}")[0];
  assert.match(body(`:is(.pk-door, .pk-primary, .pk-text)${over}`), /\{\s*box-shadow: none;\s*$/);
  assert.match(body(`:is(.pk-primary, .pk-text)${over}:focus-visible`), /animation: none;\s*outline: 3px solid var\(--pk-text\);/);
  assert.match(body(`.pk-door${over}:focus-visible`), /animation: none;\s*outline: 3px solid transparent;/);
  assert.match(body(".pk-door:focus-visible::after"), /border: 3px solid var\(--pk-text\);/);
});

test("a page's first script carries neither the engine nor what watches over it", () => {
  const component = read("src/components/peak/page-peak.tsx");
  assert.match(component, /import\("\.\/peak-life"\)/);
  assert.doesNotMatch(component, /^import \{[^}]*\} from "\.\/peak-life"/m);
  assert.doesNotMatch(component, /page-peak"/);
});

/** What an entry's first script weighs, gzipped, without what every page has already. */
async function weigh(code) {
  const { output } = await build({
    configFile: false,
    logLevel: "silent",
    publicDir: false,
    resolve: { alias: { "@": src.slice(0, -1) } },
    plugins: [
      {
        name: "first-script",
        resolveId: (id) => (id === "first-script" ? `\0${id}` : null),
        load: (id) => (id === "\0first-script" ? code : null),
      },
    ],
    build: {
      write: false,
      rolldownOptions: {
        input: "first-script",
        external: [/^react/],
        preserveEntrySignatures: "strict",
      },
    },
  });
  const entry = output.find((item) => item.isEntry);
  // Vite's own helper for `import()` came with the site's first script.
  assert.deepEqual(entry.imports.filter((name) => !/^react|\/preload-helper-/.test(name)), [], "all of it is weighed");
  return gzipSync(entry.code, { level: 9 }).length;
}

test("a page's first script stays inside its budget: 3.5 KB for the people, 3 KB elsewhere", async (t) => {
  // Decided 2026-12-24 for all a page adds before its first scroll: the shared part must leave room.
  const layer = await weigh('export { PagePeak } from "@/components/peak/page-peak.tsx";');
  const field = 'export { fieldOn } from "@/lib/plate.ts";';
  for (const [family, limit, code] of [
    ["people", 3584, 'export { fieldOn, plate, plateStyle } from "@/lib/print-plates.ts";'],
    ["episodes", 3072, `${field} export { episodePlate, episodePlateStyle } from "@/lib/episode-plates.ts";`],
    ["final stage, cinema", 3072, `${field} export { filmPlate, filmPlateStyle } from "@/lib/film-plates.ts";`],
    ["gallery", 3072, `${field} export { galleryPlate, galleryPlateStyle } from "@/lib/gallery-plates.ts";`],
  ]) {
    const bytes = (await weigh(code)) + layer;
    t.diagnostic(`${family}: ${bytes} of ${limit} bytes`);
    assert.ok(bytes <= limit, `${family}: ${bytes} bytes`);
  }
});

/** The files that load together with a module: what it and its own import, but not `import()` and types. */
function together(file, seen = new Set()) {
  if (seen.has(file)) return seen;
  seen.add(file);
  const code = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  for (const [, names, from] of code.matchAll(/^(?:im|ex)port\s+(?:([^"';]*?)\s*from\s*)?"([^"]+)"/gm)) {
    const types = /^type\b/.test(names ?? "") || /^\{\s*(?:type\s[^,}]+,?\s*)+\}$/.test(names ?? "");
    if (types || !/^[@.]\.?\//.test(from)) continue;
    const path = from.startsWith("@/") ? join(src, from.slice(2)) : join(dirname(file), from);
    const found = ["", ".ts", ".tsx", "/index.ts", "/index.tsx"]
      .map((end) => path + end)
      .find((name) => /\.tsx?$/.test(name) && statSync(name, { throwIfNoEntry: false })?.isFile());
    if (found) together(found, seen);
  }
  return seen;
}

test("a page loads one table of pictures, its own", () => {
  const routes = readdirSync(join(src, "routes"), { recursive: true }).filter((name) => /\.tsx?$/.test(name));
  assert.ok(routes.length > 30);
  const reach = new Set();
  for (const route of routes) {
    const files = [...together(join(src, "routes", route))].map((file) => file.slice(src.length));
    for (const file of files) reach.add(file);
    const tables = files.filter((file) => /^lib\/(?!peak-)\w+-plates\.ts$/.test(file));
    assert.ok(tables.length <= 1, `${route} loads ${tables.join(" and ")}: hand the plate down from the page that owns it`);
  }
  // The walk really goes from the routes into the pages.
  for (const file of ["components/world/rider-page.tsx", "components/world/episode-page.tsx", "components/final-stage/final-stage.tsx"])
    assert.ok(reach.has(file), file);
});

test("on paper and in forced colours the finished picture stands, without the layer", () => {
  assert.equal(rule("img[data-peak][data-peak-building]").opacity, "0 !important");
  const calm = sheet.slice(sheet.indexOf("@media print, (forced-colors: active)"));
  assert.match(calm, /\.pk-layer \{\s*display: none;/);
  assert.match(calm, /img\[data-peak\]\[data-peak-building\] \{\s*opacity: 1 !important;/);
  assert.match(calm, /\.pk-field,\s*\.pk-field\[data-split\],\s*\.pk-blend \{\s*background: none;/);
  assert.match(sheet, /@media \(scripting: none\) \{\s*\.pk-door-cell \{\s*display: none;/);
});

/** A page around <PagePeak/>'s layer, as far as its life reads it. */
function stand({ html = {}, ready = "complete", reduced = false, forced = false } = {}) {
  const attributes = new Map(Object.entries(html));
  const listeners = { load: new Set(), reduced: new Set(), forced: new Set() };
  const modes = {
    "(prefers-reduced-motion: reduce)": { matches: reduced, on: listeners.reduced },
    "(forced-colors: active)": { matches: forced, on: listeners.forced },
  };
  const observers = new Set();
  const idle = [];
  const log = [];
  const saved = { document: globalThis.document, window: globalThis.window, MutationObserver: globalThis.MutationObserver };
  globalThis.document = {
    readyState: ready,
    documentElement: {
      dataset: {
        get worldEffects() {
          return attributes.get("data-world-effects");
        },
      },
      hasAttribute: (name) => attributes.has(name),
    },
  };
  globalThis.window = {
    matchMedia(query) {
      const mode = modes[query];
      return {
        get matches() {
          return mode.matches;
        },
        addEventListener: (_, listener) => mode.on.add(listener),
        removeEventListener: (_, listener) => mode.on.delete(listener),
      };
    },
    requestIdleCallback: (run) => idle.push(run),
    cancelIdleCallback: (id) => (idle[id - 1] = null),
    addEventListener: (type, listener) => listeners[type].add(listener),
    removeEventListener: (type, listener) => listeners[type].delete(listener),
  };
  globalThis.MutationObserver = class {
    constructor(run) {
      this.run = run;
    }
    observe(_, { attributeFilter }) {
      this.names = attributeFilter;
      observers.add(this);
    }
    disconnect() {
      observers.delete(this);
    }
  };
  const page = { name: "main" };
  const host = { parentElement: page };
  const state = { paused: false };
  const life = keepPeak(
    host,
    async () => {
      log.push("load");
      return (root, layer) => {
        assert.equal(root, page);
        assert.equal(layer, host);
        log.push("mount");
        return {
          setPaused: (on) => log.push(on ? "paused" : "running"),
          dispose: () => log.push("disposed"),
        };
      };
    },
    () => state.paused,
  );
  return {
    log,
    life,
    listeners,
    observers,
    state,
    set(name, value) {
      if (value === undefined) attributes.delete(name);
      else attributes.set(name, value);
      for (const observer of observers) if (observer.names.includes(name)) observer.run();
    },
    mode(query, matches) {
      modes[query].matches = matches;
      for (const listener of modes[query].on) listener();
    },
    loaded() {
      globalThis.document.readyState = "complete";
      for (const listener of listeners.load) listener();
    },
    waiting: () => idle.filter(Boolean).length,
    async rest() {
      for (const run of idle.splice(0)) run?.();
      await new Promise((resolve) => setImmediate(resolve));
    },
    close() {
      life.leave();
      Object.assign(globalThis, saved);
    },
  };
}

test("the engine is fetched only when the page has loaded, uncovered and idle", async () => {
  const page = stand({ ready: "interactive", html: { "data-loading": "" } });
  assert.equal(page.waiting(), 0);
  page.loaded();
  assert.equal(page.waiting(), 0, "a cover still lies over the page");
  page.set("data-loading");
  assert.equal(page.waiting(), 1);
  page.set("data-world-effects", "standard");
  assert.equal(page.waiting(), 1, "asked once");
  assert.deepEqual(page.log, []);
  await page.rest();
  assert.deepEqual(page.log, ["load", "mount", "running"]);
  page.close();
});

test("menus, dialogs, covers and the page itself pause it", async () => {
  const page = stand();
  await page.rest();
  page.log.length = 0;
  page.set("data-dialog-open", "");
  page.set("data-dialog-open");
  page.set("data-side-menu-open", "true");
  page.set("data-side-menu-open");
  page.set("data-route-cover", "");
  page.set("data-route-cover");
  page.state.paused = true;
  page.life.sync();
  page.state.paused = false;
  page.life.sync();
  assert.deepEqual(page.log, Array(4).fill(["paused", "running"]).flat());
  page.close();
});

test("reduced motion, economy and forced colours keep it out, and end it mid-visit", async () => {
  for (const calm of [{ reduced: true }, { forced: true }, { html: { "data-world-effects": "economy" } }]) {
    const page = stand(calm);
    await page.rest();
    assert.deepEqual(page.log, [], JSON.stringify(calm));
    page.close();
  }
  const page = stand();
  await page.rest();
  page.set("data-world-effects", "economy");
  assert.equal(page.log.at(-1), "disposed");
  page.set("data-world-effects", "standard");
  await page.rest();
  assert.deepEqual(page.log.slice(-3), ["load", "mount", "running"]);
  page.mode("(prefers-reduced-motion: reduce)", true);
  assert.equal(page.log.at(-1), "disposed");
  page.close();
});

test("leaving the page ends it and leaves no listener behind", async () => {
  const page = stand();
  await page.rest();
  page.close();
  assert.equal(page.log.at(-1), "disposed");
  assert.equal(page.observers.size, 0);
  assert.deepEqual(Object.values(page.listeners).map((set) => set.size), [0, 0, 0]);

  // Left while the browser was still busy, or while the chunk was on its way.
  const early = stand();
  early.close();
  await early.rest();
  assert.deepEqual(early.log, []);
});

/* ==========================================================================
   Half two: the engine (src/lib/page-peak.ts), by P0b.
   ========================================================================== */
