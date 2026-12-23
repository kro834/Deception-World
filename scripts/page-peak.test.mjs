import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { build } from "vite";
import { keepPeak } from "../src/components/peak/peak-life.ts";
import { mountPagePeak, peakProgress, peakSpan } from "../src/lib/page-peak.ts";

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
      .map((line) => [
        line.slice(0, line.indexOf(":")).trim(),
        line.slice(line.indexOf(":") + 1).trim(),
      ]),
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
  assert.match(
    body(`:is(.pk-primary, .pk-text)${over}:focus-visible`),
    /animation: none;\s*outline: 3px solid var\(--pk-text\);/,
  );
  assert.match(
    body(`.pk-door${over}:focus-visible`),
    /animation: none;\s*outline: 3px solid transparent;/,
  );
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
  const saved = {
    document: globalThis.document,
    window: globalThis.window,
    MutationObserver: globalThis.MutationObserver,
  };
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
  for (const calm of [
    { reduced: true },
    { forced: true },
    { html: { "data-world-effects": "economy" } },
  ]) {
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
  assert.deepEqual(
    Object.values(page.listeners).map((set) => set.size),
    [0, 0, 0],
  );

  // Left while the browser was still busy, or while the chunk was on its way.
  const early = stand();
  early.close();
  await early.rest();
  assert.deepEqual(early.log, []);
});

/* ==========================================================================
   Half two: the engine (src/lib/page-peak.ts), by P0b.
   ========================================================================== */

/** An element, window or document that knows who listens to it. */
class Heard {
  listeners = new Map();
  addEventListener(type, run) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type).add(run);
  }
  removeEventListener(type, run) {
    this.listeners.get(type)?.delete(run);
  }
  fire(type, event = {}) {
    for (const run of [...(this.listeners.get(type) ?? [])]) run({ target: this, ...event });
  }
  heard() {
    return [...this.listeners.values()].reduce((sum, set) => sum + set.size, 0);
  }
}

/** A page of 6000px with pictures (`top`, `width`, `height`, own size) in
 * their plates, and a WebGL2 context that writes down what it is told. */
function screen(pictures, options = {}) {
  const { wide = 1440, high = 900, dense = 1, coarse = false, long = 6000, scroll = 0 } = options;
  const log = { reads: 0, lost: 0, textures: 0, uploads: [], progress: [], bitmaps: [], draws: 0 };
  const queue = [];
  const timers = new Map();
  const observers = new Set();
  const saved = {
    MutationObserver: globalThis.MutationObserver,
    ResizeObserver: globalThis.ResizeObserver,
  };
  for (const name of Object.keys(saved))
    globalThis[name] = class {
      constructor(run) {
        this.run = run;
        this.seen = [];
      }
      observe(target, how) {
        this.seen.push([target, how]);
        observers.add(this);
      }
      disconnect() {
        this.seen = [];
        observers.delete(this);
      }
    };
  const gl = new Proxy(
    {
      createProgram: () => ({}),
      createShader: () => ({}),
      getProgramParameter: () => true,
      getUniformLocation: (_, name) => name,
      uniform1f: (name, value) => name === "u_p" && log.progress.push(value),
      createTexture: () => (log.textures++, {}),
      deleteTexture: () => log.textures--,
      texImage2D: (...given) => log.uploads.push(given.at(-1)),
      readPixels: (...given) => given.at(-1).fill(options.blank ? 0 : 90),
      drawArrays: () => log.draws++,
      getExtension: (name) =>
        name === "WEBGL_lose_context" ? { loseContext: () => log.lost++ } : null,
    },
    { get: (known, name) => known[name] ?? (/^[A-Z_\d]+$/.test(name) ? name : () => undefined) },
  );
  const measured = (box) => () => (log.reads++, box());
  const plain = {
    transform: "none",
    opacity: "1",
    overflowX: "visible",
    overflowY: "visible",
    backgroundImage: "none",
  };
  const styles = new Map();
  const win = Object.assign(new Heard(), {
    scrollY: scroll,
    innerHeight: high,
    devicePixelRatio: dense,
    navigator: {},
    requestAnimationFrame: (run) => queue.push(run),
    cancelAnimationFrame: (id) => (queue[id - 1] = null),
    setTimeout: (run) => (timers.set(timers.size + 1, run), timers.size),
    clearTimeout: (id) => timers.delete(id),
    matchMedia: () => ({ matches: coarse }),
    getComputedStyle: (element) => (log.reads++, { ...plain, ...styles.get(element) }),
    createImageBitmap: async (source, how) => {
      const bitmap = {
        width: how.resizeWidth,
        height: how.resizeHeight,
        close: () => log.bitmaps.pop(),
      };
      log.bitmaps.push(bitmap);
      return bitmap;
    },
  });
  const canvas = Object.assign(new Heard(), {
    style: {},
    setAttribute() {},
    getContext: (_, how) => ((log.asked = how), options.none ? null : gl),
    remove: () => (host.children = host.children.filter((child) => child !== canvas)),
  });
  const html = { clientWidth: wide, scrollHeight: long, dataset: {} };
  const doc = Object.assign(new Heard(), {
    defaultView: win,
    documentElement: html,
    body: {},
    hidden: false,
    createElement: () => canvas,
  });
  const host = {
    style: {},
    children: [],
    append: (child) => host.children.push(child),
    getBoundingClientRect: measured(() => ({ left: 0, top: 0 - win.scrollY })),
    firstElementChild: { offsetHeight: high, firstElementChild: { offsetHeight: high } },
  };
  const main = Object.assign(new Heard(), {
    ownerDocument: doc,
    contains: (other) => other === host,
  });
  main.querySelectorAll = () => prints;
  const print = ({ top, width = 548, height = 824, own = [1200, 1800], left = 0, over = {} }) => {
    const rect = measured(() => ({
      left,
      right: left + width,
      top: top - win.scrollY,
      bottom: top + height - win.scrollY,
    }));
    const plate = { parentElement: main, contains: () => false, getBoundingClientRect: rect };
    styles.set(plate, {
      overflowX: "hidden",
      overflowY: "hidden",
      backgroundColor: "rgb(31, 39, 66)",
      ...over,
    });
    const marks = new Set();
    const image = {
      src: `/${top}.webp`,
      srcset: "",
      currentSrc: `/${top}.webp`,
      naturalWidth: own[0],
      naturalHeight: own[1],
      complete: true,
      isConnected: true,
      dataset: { peak: "gold" },
      parentElement: plate,
      link: { matches: () => false },
      closest: () => image.link,
      getBoundingClientRect: rect,
      decode: async () => {},
      setAttribute: (name) => marks.add(name),
      removeAttribute: (name) => marks.delete(name),
      get building() {
        return marks.has("data-peak-building");
      },
    };
    styles.set(image, {
      width: `${width}px`,
      height: `${height}px`,
      objectFit: "cover",
      objectPosition: "50% 50%",
    });
    return image;
  };
  const prints = pictures.map(print);
  const peak = mountPagePeak(main, host);
  const rest = () => new Promise((resolve) => setImmediate(resolve));
  const page = {
    log,
    prints,
    print,
    peak,
    canvas,
    host,
    html,
    doc,
    win,
    main,
    observers,
    timers,
    on: () => canvas.style.visibility === "visible",
    /** Run every frame that is asked for, and what it waits for. */
    async frames(most = 20) {
      let ran = 0;
      for (await rest(); queue.some(Boolean) && ran < most; ran++) {
        for (const run of queue.splice(0)) run?.();
        await rest();
      }
      return ran;
    },
    async to(y, step = 60) {
      while (win.scrollY !== y) {
        win.scrollY += Math.sign(y - win.scrollY) * Math.min(step, Math.abs(y - win.scrollY));
        win.fire("scroll");
        await page.frames();
      }
    },
    /** The reader's hand is still: every timer runs out. */
    async still() {
      for (const [id, run] of [...timers]) {
        timers.delete(id);
        run();
      }
      await page.frames();
    },
    change(target) {
      for (const observer of observers)
        if (observer.seen.some(([one]) => one === target)) observer.run();
    },
    close() {
      peak?.dispose();
      Object.assign(globalThis, saved);
    },
  };
  return page;
}

test("a picture builds from its top edge in the window to its centre at 55%", () => {
  assert.deepEqual(peakSpan(1000, 824, 900, 9999), [100, 917]);
  assert.deepEqual(peakSpan(1000, 824, 900, 600), [100, 600], "at the page's end it is whole");
  assert.deepEqual(peakSpan(1000, 20, 900, 40), [100, 101], "never backwards");
  const span = peakSpan(1000, 824, 900, 9999);
  assert.deepEqual(
    [0, 100, 508.5, 917, 2000].map((y) => peakProgress(y, span)),
    [0, 0, 0.5, 1, 1],
  );
});

test("only a picture wholly below the window is ever taken apart", async () => {
  // Entered in the middle of the page: by reload, Back or a hash.
  const page = screen([{ top: 400 }, { top: 1400 }, { top: 2300 }], { scroll: 600 });
  await page.frames();
  assert.deepEqual(
    page.prints.map((print) => print.building),
    [false, false, false],
  );
  await page.to(1500);
  assert.deepEqual(
    page.prints.map((print) => print.building),
    [false, false, true],
  );
  page.close();
});

test("the offset alone builds it, both ways, and a frame reads no layout", async () => {
  const page = screen([{ top: 1500 }]);
  await page.frames();
  assert.equal(page.log.uploads.length, 1, "its texture is ready before it comes");
  assert.equal(page.on(), false);
  assert.equal(await page.frames(), 0, "nothing runs at rest");
  const reads = page.log.reads;
  const span = peakSpan(1500, 824, 900, 5100);
  const walk = async (list) => {
    const seen = [];
    for (const y of list) {
      await page.to(y);
      seen.push(page.log.progress.at(-1));
      assert.equal(page.prints[0].building, true);
      assert.equal(page.on(), true);
    }
    assert.deepEqual(
      seen,
      list.map((y) => peakProgress(y, span)),
    );
  };
  const way = [600, 700, 900, 1100, 1400];
  await walk(way);
  await walk(way.toReversed());
  assert.equal(page.log.reads, reads);
  assert.equal(await page.frames(), 0, "nothing runs at rest");
  const { frames } = page.peak.stats();
  page.win.fire("scroll");
  await page.frames();
  assert.equal(page.peak.stats().frames, frames, "the same offset is not drawn twice");
  page.close();
});

test("whole, the image comes first, then the canvas goes and its memory with it", async () => {
  const page = screen([{ top: 1500 }]);
  await page.frames();
  await page.to(1400);
  assert.ok(page.peak.stats().bufferPixels > 548 * 824);
  assert.ok(page.peak.stats().textureBytes > 0);
  page.win.scrollY = 1420;
  page.win.fire("scroll");
  await page.frames(1);
  assert.deepEqual([page.prints[0].building, page.on()], [false, true]);
  assert.equal(page.log.progress.at(-1), 1);
  await page.frames();
  assert.equal(page.on(), false);
  assert.deepEqual(page.peak.stats(), {
    prints: 1,
    bufferPixels: 1,
    textureBytes: 0,
    frames: page.peak.stats().frames,
  });
  assert.equal(page.log.textures, 0);
  // It stays whole on the way up, and builds again once it has left the window.
  await page.to(700);
  assert.deepEqual([page.prints[0].building, page.on()], [false, false]);
  await page.to(500);
  await page.to(700);
  assert.deepEqual([page.prints[0].building, page.on()], [true, true]);
  page.close();
});

test("a jump and the keyboard get the finished picture", async () => {
  const page = screen([{ top: 1500 }]);
  await page.frames();
  await page.to(700);
  assert.equal(page.prints[0].building, true);
  await page.to(1300, 600);
  assert.equal(page.prints[0].building, false, "jumped");

  await page.to(500);
  await page.to(700);
  assert.equal(page.prints[0].building, true);
  page.prints[0].link.matches = (state) => state === ":focus";
  page.main.fire("focusin");
  await page.frames();
  assert.deepEqual([page.prints[0].building, page.on()], [false, false], "focused");
  page.close();
});

test("far below the window the image stands again, so a hard flick meets a picture", async () => {
  const page = screen([{ top: 3000 }]);
  await page.to(1600);
  assert.equal(page.prints[0].building, false, "500px below");
  assert.equal(page.log.uploads.length, 1);
  await page.to(1800);
  assert.equal(page.prints[0].building, true, "300px below, on the way down");
  await page.to(1700);
  assert.equal(page.prints[0].building, false);
  page.close();
});

test("a quick first step that carries its edge into the window still builds it", async () => {
  // At rest 105px under the window's edge, and two frames of a flick later in it.
  const page = screen([{ top: 1005 }]);
  await page.frames();
  assert.equal(page.on(), false, "at rest it is too far to be taken apart");
  await page.to(120, 120);
  assert.deepEqual([page.prints[0].building, page.on()], [true, true]);
  page.close();
  // A jump that lands on it does not.
  const jumped = screen([{ top: 1005 }]);
  await jumped.frames();
  await jumped.to(600, 600);
  assert.equal(jumped.prints[0].building, false);
  jumped.close();
});

test("a reader who stops above the picture gets the canvas's memory back", async () => {
  const page = screen([{ top: 2400 }]);
  await page.frames();
  await page.to(1200); // its top edge is a third of a window away
  assert.deepEqual([page.on(), page.prints[0].building], [true, true]);
  const { frames } = page.peak.stats();
  await page.still();
  assert.deepEqual([page.on(), page.canvas.width, page.prints[0].building], [false, 1, false]);
  assert.deepEqual([page.peak.stats().frames, page.timers.size], [frames, 0]);
  assert.ok(page.peak.stats().textureBytes > 0, "the picture itself stays ready");
  await page.to(1260);
  assert.equal(page.on(), true, "the next scroll finds it ready");
  await page.to(1450); // where the next pixels of scrolling show it
  await page.still();
  assert.deepEqual([page.on(), page.timers.size], [true, 0]);
  await page.to(1800); // half built: it waits as it is, and nothing runs
  assert.deepEqual([page.on(), page.timers.size], [true, 0]);
  await page.to(1260);
  page.peak.dispose();
  assert.equal(page.timers.size, 0);
  page.close();
});

test("another picture in the same plate stands finished", async () => {
  const page = screen([{ top: 1500 }]);
  await page.frames();
  await page.to(1000);
  const [image] = page.prints;
  image.src = image.currentSrc = "/other.webp";
  page.change(image.parentElement);
  assert.deepEqual([image.building, page.on()], [false, false], "before the next paint");
  await page.to(1100);
  assert.equal(image.building, false);
  // The same through a new element.
  await page.to(500);
  await page.to(1000);
  assert.equal(image.building, true);
  image.isConnected = false;
  page.prints[0] = page.print({ top: 1500 });
  page.change(image.parentElement);
  assert.deepEqual([image.building, page.on()], [false, false]);
  await page.to(1100);
  assert.equal(page.prints[0].building, false);
  page.close();
});

test("paused, everything stands and nothing is kept; later pictures build again", async () => {
  const page = screen([{ top: 1500 }, { top: 3200 }]);
  await page.frames();
  await page.to(1000);
  page.peak.setPaused(true);
  page.peak.setPaused(true);
  assert.deepEqual([page.prints[0].building, page.on()], [false, false]);
  assert.equal(page.peak.stats().bufferPixels, 1);
  assert.equal(page.peak.stats().textureBytes, 0);
  await page.to(1100);
  assert.equal(page.log.textures, 0);
  page.peak.setPaused(false);
  await page.frames();
  assert.equal(page.prints[0].building, false);
  await page.to(2500);
  assert.equal(page.prints[1].building, true);
  page.close();
});

test("dispose, economy and a lost context leave the pictures and nothing else", async () => {
  const ends = {
    dispose: (page) => page.peak.dispose(),
    economy: (page) => ((page.html.dataset.worldEffects = "economy"), page.change(page.html)),
    lost: (page) => page.canvas.fire("webglcontextlost"),
  };
  for (const [name, end] of Object.entries(ends)) {
    const page = screen([{ top: 1500 }]);
    await page.frames();
    await page.to(1000);
    assert.equal(page.prints[0].building, true);
    page.win.fire("scroll");
    end(page);
    assert.equal(page.prints[0].building, false, name);
    assert.deepEqual(page.host.children, [], name);
    assert.deepEqual(page.host.style, { contain: "" }, name);
    assert.ok(!("pagePeak" in page.host), name);
    assert.equal(page.canvas.width * page.canvas.height, 1, name);
    assert.equal(page.log.textures, 0, name);
    assert.equal(page.log.lost, 1, name);
    assert.equal(page.observers.size, 0, name);
    for (const one of [page.win, page.doc, page.main, page.canvas])
      assert.equal(one.heard(), 0, name);
    assert.equal(await page.frames(), 0, name);
    page.peak.dispose();
    page.peak.setPaused(true);
    assert.equal(page.log.lost, 1, name);
    page.close();
  }
});

test("a picture the layer cannot follow, and every picture without WebGL2, simply stands", async () => {
  for (const over of [
    { transform: "matrix(1, 0, 0, 1, 0, 4)" },
    { filter: "saturate(0.8)" },
    { clipPath: "polygon(0 0, 100% 0, 100% 90%)" },
    { maskImage: "linear-gradient(#000, transparent)" },
    { opacity: "0.6" },
    { position: "sticky" },
  ]) {
    const page = screen([{ top: 1500, over }]);
    await page.frames();
    await page.to(1000);
    assert.equal(page.prints[0].building, false, JSON.stringify(over));
    assert.equal(page.log.uploads.length, 0);
    page.close();
  }
  const page = screen([{ top: 1500 }], { none: true });
  assert.equal(page.peak, null);
  assert.deepEqual([page.host.children, page.observers.size, page.win.heard()], [[], 0, 0]);
  assert.equal(page.log.asked.failIfMajorPerformanceCaveat, true);
  assert.equal(page.log.asked.antialias || page.log.asked.depth, false);
  page.close();
  // Safari once handed over an empty texture: asked again, then left alone.
  const empty = screen([{ top: 1500 }], { blank: true });
  await empty.frames();
  await empty.to(1000);
  assert.equal(empty.log.uploads.length, 2);
  assert.deepEqual([empty.prints[0].building, empty.log.textures], [false, 0]);
  empty.close();
});

test("what the canvas and the textures may cost", async () => {
  const at = async (pictures, options, y) => {
    const page = screen(pictures, options);
    await page.frames();
    await page.to(y);
    assert.equal(page.on(), true);
    const { width, height } = page.canvas;
    const cost = { ...page.peak.stats(), scale: width / parseFloat(page.canvas.style.width) };
    const [first] = page.log.uploads;
    assert.ok(Math.abs(cost.bufferPixels - width * height) < 1);
    page.close();
    return {
      ...cost,
      side: Math.max(first.width, first.height),
      shape: first.width / first.height,
    };
  };
  const wide = { top: 1500, width: 1440, height: 824, own: [3600, 2060] };
  const desk = await at([wide], { dense: 2 }, 800);
  assert.ok(desk.bufferPixels <= 4.2e6 && desk.bufferPixels > 4.1e6, `${desk.bufferPixels}`);
  assert.equal(desk.side, 1800);
  assert.ok(Math.abs(desk.shape - 3600 / 2060) < 0.01);
  const pad = await at([wide], { dense: 2, coarse: true }, 800);
  assert.ok(pad.bufferPixels <= 2.4e6 && pad.bufferPixels > 2.3e6, `${pad.bufferPixels}`);
  assert.ok(pad.bufferPixels * 8 + pad.textureBytes < 32 * 1024 ** 2);
  const phone = await at(
    [{ top: 1500, width: 390, height: 586 }],
    { wide: 390, high: 844, dense: 3, coarse: true },
    800,
  );
  assert.equal(phone.scale, 2);
  assert.ok(phone.bufferPixels * 8 + phone.textureBytes < 32 * 1024 ** 2);
  const [two, four] = [2, 4].map((count) =>
    Array.from({ length: count }, (_, i) => ({ ...wide, top: 1500 + i * 900 })),
  );
  assert.equal((await at(two, { dense: 2 }, 800)).side, 1200);
  assert.equal((await at(four, { dense: 2 }, 800)).side, 900);
});
