import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { keepReadContent, wasRead } from "../src/lib/keep-read-content.js";

const CLOCK = { name: "document clock" };

/* A server page with one reveal of each kind in the window and one of each
   below it, `paintedMs` after its first paint. */
function page({ paintedMs = 3000, reveals = true, arrives = false } = {}) {
  const element = (reveal, top, height = 80) => {
    const classes = new Set([reveal]);
    const attributes = new Map();
    return {
      classes,
      attributes,
      classList: { add: (name) => classes.add(name) },
      matches: (selector) => selector.split(", ").some((name) => classes.has(name.slice(1))),
      textContent: "",
      children: [],
      querySelector: () => null,
      setAttribute: (name, value) => attributes.set(name, value),
      getBoundingClientRect: () => ({ width: height ? 300 : 0, top, bottom: top + height }),
    };
  };
  const blocks = {
    title: element("rxs-reveal", 120),
    tail: element("dg-reveal", 820),
    below: element("rxs-reveal", 900),
    belowDg: element("dg-reveal", 2400),
    closed: element("dg-reveal", 0, 0),
  };
  const animation = (target, over = {}) => ({
    timeline: CLOCK,
    finished: 0,
    finish() {
      this.finished += 1;
    },
    effect: {
      target,
      pseudoElement: over.pseudoElement ?? null,
      getComputedTiming: () => ({ endTime: over.endTime ?? 820 }),
      getKeyframes: () => over.frames ?? [{ opacity: "0" }, { opacity: "1" }],
    },
    ...over,
  });
  let running = [animation(blocks.title, { name: "a ring that already turned" })];
  const observers = [];
  let timer;
  const main = {
    matches: (selector) => arrives && selector === ".rxs-rexonance-page",
    children: Object.values(blocks),
    querySelectorAll: () => (reveals ? Object.values(blocks) : []),
    getAnimations: () => (assert.ok(reveals || arrives, "never listed on a page without reveals"), running),
  };
  const view = {
    innerHeight: 844,
    performance: {
      now: () => 1000 + paintedMs,
      getEntriesByName: () => (paintedMs === null ? [] : [{ startTime: 1000 }]),
    },
    MutationObserver: class {
      constructor(callback) {
        this.callback = callback;
        this.targets = [];
        observers.push(this);
      }
      observe(target, options) {
        this.targets.push([target, options.attributeFilter.join()]);
      }
      disconnect() {
        this.callback = null;
      }
    },
    setTimeout: (run) => ((timer = run), 1),
    clearTimeout: () => (timer = null),
  };
  const doc = {
    defaultView: view,
    documentElement: { name: "html" },
    timeline: CLOCK,
    querySelector: () => main,
  };
  return {
    doc,
    main,
    blocks,
    element,
    animation,
    observers,
    arm(...started) {
      running = [...running, ...started];
      for (const observer of observers) observer.callback?.();
    },
    first: () => running[0],
    expire: () => timer?.(),
  };
}

test("what a reader already has on screen is revealed before the page arms its arrivals", () => {
  const p = page();
  keepReadContent(p.doc);
  assert.ok(p.blocks.title.classes.has("is-visible"));
  assert.ok(p.blocks.tail.attributes.has("data-dg-seen"), "a block that only starts in the window");
  assert.ok(!p.blocks.below.classes.has("is-visible"), "below the window still arrives");
  assert.ok(!p.blocks.belowDg.attributes.has("data-dg-seen"));
  assert.ok(!p.blocks.closed.attributes.has("data-dg-seen"), "a closed part has no box");
});

test("what stood in the window is remembered, down to its parts, for the ring's chains", () => {
  const p = page();
  const caption = p.element("caption", 730);
  const later = p.element("caption", 900);
  p.blocks.tail.children = [caption, later];
  p.blocks.below.children = [p.element("caption", 100)];
  keepReadContent(p.doc);
  assert.ok([p.blocks.title, p.blocks.tail, caption].every(wasRead));
  assert.ok(![later, p.blocks.below, p.blocks.below.children[0], p.blocks.closed].some(wasRead));
  const quick = page({ paintedMs: 100 });
  keepReadContent(quick.doc);
  assert.ok(!wasRead(quick.blocks.title), "a quick load keeps its chains");
  const ring = readFileSync(new URL("../src/lib/ring-motion.js", import.meta.url), "utf8");
  assert.match(ring, /const below = rect\.top > line && !wasRead\(part\.el\);/);
});

test("an entrance that arming starts on it is over before that frame", () => {
  const p = page();
  keepReadContent(p.doc);
  assert.deepEqual(
    p.observers[0].targets,
    [
      [p.doc.documentElement, "data-dg-ready,data-motion-ready,data-rsn-arrive"],
      [p.main, "data-dg-ready,data-motion-ready,data-rsn-arrive"],
    ],
  );
  const title = p.animation(p.blocks.title);
  const below = p.animation(p.blocks.below);
  const idle = p.animation(p.blocks.title, { endTime: Infinity });
  const scrolled = p.animation(p.blocks.title, { timeline: { name: "view()" } });
  p.arm(title, below, idle, scrolled);
  assert.equal(title.finished, 1);
  assert.equal(below.finished, 0, "below the window plays");
  assert.equal(idle.finished, 0, "an idle loop has no end");
  assert.equal(scrolled.finished, 0, "scroll-linked motion belongs to the scroll");
  assert.equal(p.first().finished, 0, "motion of the server's page goes on");
});

test("only an entrance that would hide text or a picture is cut short", () => {
  const p = page();
  keepReadContent(p.doc);
  const part = (over) => Object.assign(p.element("hero-part", 200), over);
  const text = part({ textContent: "ファーフロム" });
  const figure = part({ querySelector: () => ({}) });
  const ring = part({});
  const arrive = [p.animation(text), p.animation(figure)];
  const around = [
    p.animation(ring), // a ring, a ray or a shard: nothing to read in it
    p.animation(text, { pseudoElement: "::after" }), // a light across the title
    p.animation(figure, { frames: [{ rotate: "0deg" }, { rotate: "0deg" }] }), // a tremor
    p.animation(text, { frames: [{ opacity: "0" }, { opacity: "0" }] }), // a burst over it
  ];
  p.arm(...arrive, ...around);
  assert.deepEqual(arrive.map(({ finished }) => finished), [1, 1]);
  assert.deepEqual(around.map(({ finished }) => finished), [0, 0, 0, 0]);
});

test("a quick load, an unknown paint and later motion keep their arrivals", () => {
  for (const paintedMs of [0, 399, null]) {
    const p = page({ paintedMs });
    keepReadContent(p.doc);
    assert.ok(!p.blocks.title.classes.has("is-visible"), String(paintedMs));
    assert.equal(p.observers.length, 0);
  }
  const plain = page({ reveals: false });
  keepReadContent(plain.doc);
  assert.equal(plain.observers.length, 0, "a page without reveals");
  for (const end of ["expire", "dispose"]) {
    const p = page();
    const dispose = keepReadContent(p.doc);
    if (end === "expire") p.expire();
    else dispose();
    const later = p.animation(p.blocks.title);
    p.arm(later);
    assert.equal(later.finished, 0, end);
  }
});

test("the Rexonance page has no reveals, and its title is kept all the same", () => {
  const p = page({ reveals: false, arrives: true });
  keepReadContent(p.doc);
  const title = p.animation(p.blocks.title);
  p.arm(title);
  assert.equal(title.finished, 1);
});

test("the root starts it ahead of every part that arms an arrival", () => {
  const root = readFileSync(new URL("../src/routes/__root.tsx", import.meta.url), "utf8");
  const at = (part) => root.indexOf(`<${part} />`);
  assert.ok(at("KeepReadContent") > 0);
  for (const part of ["AppGuards", "Outlet", "DynamicGui", "RingMotion"])
    assert.ok(at("KeepReadContent") < at(part), part);
});
