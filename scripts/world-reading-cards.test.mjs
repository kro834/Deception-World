import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const annex = read("src/components/world/world-annex.tsx");
const hook = annex.slice(
  annex.indexOf("function useMeasuredGlossaryCards()"),
  annex.indexOf("export function Glossary()"),
);
const js = ts.transpileModule(hook, {
  compilerOptions: { target: ts.ScriptTarget.ES2022 },
}).outputText;

function mount({ supported = true } = {}) {
  let cleanup;
  const cards = Array.from({ length: 2 }, () => ({
    dataset: {},
    style: {
      values: {},
      setProperty(k, v) {
        this.values[k] = v;
      },
      removeProperty(k) {
        delete this.values[k];
      },
    },
  }));
  const root = { children: cards };
  const ios = [],
    ros = [];
  const frames = new Map();
  let nextFrame = 0;
  class IO {
    constructor(fn) {
      this.fn = fn;
      ios.push(this);
    }
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  class RO {
    constructor(fn) {
      this.fn = fn;
      ros.push(this);
    }
    observe() {}
    disconnect() {}
  }
  const fonts = new EventTarget();
  fonts.status = "loaded";
  const columns = new EventTarget();
  columns.matches = false;
  const result = new Function(
    "useRef",
    "useEffect",
    "IntersectionObserver",
    "ResizeObserver",
    "CSS",
    "window",
    "document",
    "getComputedStyle",
    js + "\nreturn useMeasuredGlossaryCards();",
  )(
    () => ({ current: root }),
    (fn) => {
      cleanup = fn();
    },
    IO,
    RO,
    { supports: () => supported },
    {
      matchMedia: () => columns,
      requestAnimationFrame(callback) {
        frames.set(++nextFrame, callback);
        return nextFrame;
      },
      cancelAnimationFrame(frame) {
        frames.delete(frame);
      },
    },
    { fonts },
    () => ({
      paddingTop: "10px",
      paddingBottom: "10px",
      borderTopWidth: "1px",
      borderBottomWidth: "1px",
    }),
  );
  return {
    cards,
    ios,
    ros,
    frames,
    fonts,
    columns,
    result,
    cleanup,
    paint() {
      for (const [frame, callback] of [...frames]) {
        frames.delete(frame);
        callback();
      }
    },
    reveal: (card = cards[0], visible = true) =>
      ios
        .at(-1)
        .fn([{ target: card, isIntersecting: visible, boundingClientRect: { height: 120 } }]),
  };
}

test("fresh and unsupported cards keep natural layout, and only an actually visible measured content box is cached", () => {
  const state = mount();
  assert.ok(state.cards.every((card) => !card.dataset.readingMeasured));
  state.reveal(state.cards[0], false);
  assert.ok(!state.cards[0].dataset.readingMeasured, "below the fold, never seen");
  state.reveal();
  assert.ok(
    !state.cards[0].dataset.readingMeasured,
    "a card on screen keeps its layout: switching it there is a layout shift per card",
  );
  state.reveal(state.cards[0], false);
  assert.equal(
    state.cards[0].style.values["--reading-block-size"],
    "98px",
    "padding and borders are excluded",
  );
  assert.equal(state.cards[0].dataset.readingMeasured, "true");
  assert.ok(!state.cards[1].dataset.readingMeasured);
  state.cleanup();
  assert.ok(!state.cards[0].dataset.readingMeasured);
  const unsupported = mount({ supported: false });
  assert.equal(unsupported.ios.length, 0);
  assert.equal(unsupported.ros.length, 0);
});

test("width, font and column changes discard measured heights, including callbacks from a retired observer", () => {
  const state = mount();
  const read = () => [true, false].forEach((visible) => state.reveal(state.cards[0], visible));
  read();
  assert.equal(state.cards[0].dataset.readingMeasured, "true");
  const stale = state.ios[0];
  const resize = (width, height = 844) => state.ros[0].fn([{ contentRect: { width, height } }]);
  resize(390);
  assert.equal(
    state.cards[0].dataset.readingMeasured,
    "true",
    "keep layout writes out of resize delivery",
  );
  resize(320);
  assert.equal(state.frames.size, 1, "coalesce width changes before paint");
  state.paint();
  assert.ok(!state.cards[0].dataset.readingMeasured);
  resize(320, 700);
  assert.equal(state.frames.size, 0, "height-only delivery does not reset the cache");
  for (const isIntersecting of [true, false])
    stale.fn([{ target: state.cards[0], isIntersecting, boundingClientRect: { height: 120 } }]);
  assert.ok(!state.cards[0].dataset.readingMeasured);
  read();
  assert.equal(state.cards[0].dataset.readingMeasured, "true");
  resize(390);
  state.fonts.status = "loading";
  state.fonts.dispatchEvent(new Event("loading"));
  assert.ok(!state.cards[0].dataset.readingMeasured);
  assert.equal(state.frames.size, 0, "font invalidation consumes the queued refresh");
  state.fonts.status = "loaded";
  state.fonts.dispatchEvent(new Event("loadingdone"));
  state.reveal(state.cards[0], false);
  assert.ok(!state.cards[0].dataset.readingMeasured, "seen before the font, not since");
  read();
  assert.equal(state.cards[0].dataset.readingMeasured, "true");
  state.columns.matches = true;
  state.columns.dispatchEvent(new Event("change"));
  assert.ok(!state.cards[0].dataset.readingMeasured);
  resize(320);
  assert.equal(state.frames.size, 1);
  state.cleanup();
  assert.equal(state.frames.size, 0, "unmount cancels the queued refresh");
});

test("only measured single-column static terms defer rendering, while hashes, focus, print and unsupported CSS retain normal layout", () => {
  const css = read("src/styles-world-common.css");
  assert.match(
    css,
    /@supports \(content-visibility: auto\) and \(contain-intrinsic-block-size: auto 1px\)/,
  );
  assert.match(css, /@media screen and \(max-width: 1099px\)/);
  assert.match(css, /html:not\(\[data-route-restoring\]\):not\(:has\(:target\)\)/);
  assert.match(css, /\.wa-glossary\s*> div\[data-reading-measured="true"\]:not\(:focus-within\)/);
  assert.match(css, /contain-intrinsic-block-size: auto var\(--reading-block-size\)/);
  // A card that skips is no scroll anchor: WebKit moved the page as it came back.
  assert.match(
    css,
    /contain-intrinsic-block-size: auto var\(--reading-block-size\);\s*(?:\/\*[^*]*\*\/\s*)?overflow-anchor: none;/,
  );
  assert.equal([...css.matchAll(/content-visibility:\s*auto;/g)].length, 1);
  assert.match(annex, /<dl ref=\{register\} className="wa-glossary">/);
});
