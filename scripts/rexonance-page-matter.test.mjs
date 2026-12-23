// The Rexonance page builds itself with the scroll (owner, 2026-12-23):
// src/lib/rexonance-page-matter.ts. What a reader can rely on: words are never
// left hidden, a landing finds the page finished, and nothing runs at rest.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { mountRexonancePageMatter } from "../src/lib/rexonance-page-matter.ts";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const engine = read("src/lib/rexonance-page-matter.ts");
const hook = read("src/components/rexonance-saga/use-page-matter.ts");
const page = read("src/components/rexonance-saga/rexonance-saga.tsx");
const sheet = read("src/styles-rexonance-chapters.css");

const VIEW = 900;
/** A page of plain boxes: a title at 2000, a runway at 6000, a last line. */
function reader({ context = true } = {}) {
  let now = 1000;
  let y = 0;
  const frames = new Map();
  const timers = new Map();
  const idles = new Map();
  const listeners = new Map();
  let id = 0;
  const calls = { draw: 0, contexts: 0, lost: 0 };
  const on = (scope) => ({
    addEventListener: (type, call) => listeners.set(`${scope}:${type}`, call),
    removeEventListener: (type, call) => {
      if (listeners.get(`${scope}:${type}`) === call) listeners.delete(`${scope}:${type}`);
    },
  });
  const gl = () =>
    new Proxy(
      { drawingBufferWidth: 1 },
      {
        get(target, name) {
          if (name === "getExtension") return () => ({ loseContext: () => (calls.lost += 1) });
          if (name === "getProgramParameter") return () => true;
          if (name === "drawArrays") return () => (calls.draw += 1);
          if (name === "getAttribLocation") return () => 0;
          if (/^(create|getUniform)/.test(String(name))) return () => ({});
          if (/^[A-Z_0-9]+$/.test(String(name))) return 1;
          return name in target ? target[name] : () => {};
        },
      },
    );
  const pen = () =>
    new Proxy(
      {},
      {
        get(target, name) {
          if (name in target) return target[name];
          if (name === "measureText")
            return () => ({ fontBoundingBoxAscent: 88, fontBoundingBoxDescent: 12, actualBoundingBoxLeft: 0, actualBoundingBoxRight: 80 });
          if (name === "getImageData") return (_x, _y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4).fill(255) });
          return () => ({ addColorStop() {} });
        },
        set(target, name, value) {
          target[name] = value;
          return true;
        },
      },
    );
  const style = () => {
    const values = {};
    return new Proxy(values, {
      get: (target, name) =>
        name === "removeProperty" ? (key) => delete target[key] : target[name],
    });
  };
  const seat = { append(node) { node.parent = seat; canvases.add(node); }, offsetLeft: 0, offsetTop: 77, offsetParent: null, clientLeft: 0, clientTop: 0, offsetWidth: 1440, offsetHeight: 0 };
  const canvases = new Set();
  const document = {
    hidden: false,
    ...on("document"),
    documentElement: { clientWidth: 1440, scrollHeight: 14000, dataset: {} },
    createElement(name) {
      if (name === "span") {
        const span = { style: {}, firstChild: { length: 4 }, remove: () => canvases.delete(span) };
        return span;
      }
      const canvas = {
        ownerDocument: document, dataset: {}, style: style(), width: 0, height: 0, ...on("canvas"),
        remove() { canvases.delete(canvas); },
        getContext(kind) {
          if (kind === "2d") return pen();
          if (!context) return null;
          calls.contexts += 1;
          return (canvas.gl ??= gl());
        },
      };
      return canvas;
    },
    createRange: () => ({ setStart() {}, setEnd() {}, getBoundingClientRect: () => ({ left: 80, top: 0, width: 90, height: 120 }) }),
    createTreeWalker(el) {
      const nodes = [{ data: "標準", length: 2, parentElement: { closest: () => null } }];
      return { nextNode: () => nodes.shift() ?? null, el };
    },
  };
  const box = (top, height) => ({
    ownerDocument: document, textContent: "標準", style: style(), dataset: {},
    offsetLeft: 80, offsetTop: top, offsetWidth: 900, offsetHeight: height, offsetParent: null, clientLeft: 0, clientTop: 0,
    closest: () => null, matches: () => false,
    getBoundingClientRect: () => ({ left: 80, top: top - y, width: 900, height }),
  });
  const title = box(2000, 200);
  const after = box(9400, 200);
  const last = box(13500, 200);
  const runway = box(6000, 3000);
  const root = {
    ownerDocument: document, dataset: {}, ...on("page"),
    querySelector: (selector) => (selector === "#assembly-runway" ? runway : null),
    querySelectorAll: (selector) =>
      selector === ".rxc-head > h2" ? [title, after] : selector === ".rxc-end-line > h2" ? [last] : [],
  };
  globalThis.NodeFilter ??= { SHOW_TEXT: 4 };
  const view = {
    ...on("window"), document, innerHeight: VIEW, devicePixelRatio: 1,
    get scrollY() { return y; },
    matchMedia: () => ({ matches: false }),
    getComputedStyle: () => ({ fontWeight: "800", fontFamily: "x", letterSpacing: "0px", backgroundImage: "none", color: "#fff", fontFeatureSettings: "" }),
    requestAnimationFrame: (call) => (frames.set(++id, call), id),
    cancelAnimationFrame: (key) => frames.delete(key),
    setTimeout: (call, ms) => (timers.set(++id, [now + ms, call]), id),
    clearTimeout: (key) => timers.delete(key),
    requestIdleCallback: (call) => (idles.set(++id, call), id),
    cancelIdleCallback: (key) => idles.delete(key),
    performance: { now: () => now },
  };
  document.defaultView = view;
  seat.ownerDocument = document;
  const frame = () => {
    now += 16;
    const due = [...frames.values()];
    frames.clear();
    due.forEach((call) => call(now));
  };
  const idle = () => {
    for (let guard = 0; idles.size && guard < 20; guard += 1) {
      const due = [...idles.values()];
      idles.clear();
      due.forEach((call) => call());
    }
  };
  return {
    title, after, last, calls, canvases, root, frames,
    release: mountRexonancePageMatter(root, seat, view),
    listeners,
    idle,
    frame,
    /** One jump and its frame. */
    land(to) {
      y = to;
      listeners.get("window:scroll")?.();
      frame();
    },
    /** A steady scroll in ordinary steps. */
    scroll(to) {
      const step = Math.sign(to - y) * 40;
      while (Math.abs(to - y) > 40) this.land(y + step);
      this.land(to);
    },
    /** The reader stops: the rest timer, then the frames it asks for. */
    stop() {
      for (let guard = 0; guard < 80; guard += 1) {
        now += 16;
        for (const [key, [at, call]] of [...timers]) if (at <= now) { timers.delete(key); call(); }
        frame();
      }
    },
    fire: (name, event) => listeners.get(name)?.(event),
    hide(hidden) {
      document.hidden = hidden;
      listeners.get("document:visibilitychange")();
    },
  };
}
const shown = (el) => el.style.opacity ?? "whole";

test("a title is hidden only once its matter is ready and it is still below the fold", () => {
  const r = reader();
  r.scroll(300);
  assert.equal(shown(r.title), "whole", "nothing is hidden before the layer has the picture");
  r.idle();
  r.scroll(800);
  assert.equal(shown(r.title), "0.004", "armed below the fold");
  assert.equal(shown(r.last), "whole", "a title far away is left alone");
  r.scroll(1300);
  assert.ok(Number(shown(r.title)) < 0.5, "the shards are still seating");
  assert.ok(r.calls.draw > 0);
  r.scroll(1560);
  assert.equal(shown(r.title), "whole", "seated: the page's own title stands");
  assert.equal(r.calls.contexts, 1, "one context");
  assert.equal(r.canvases.size, 1, "one canvas");
});

test("scrolling back takes the title apart again, and it is whole once more on the way down", () => {
  const r = reader();
  r.scroll(300);
  r.idle();
  r.scroll(1700);
  assert.equal(shown(r.title), "whole");
  r.scroll(1200);
  assert.ok(Number(shown(r.title)) < 0.5);
  r.scroll(1700);
  assert.equal(shown(r.title), "whole");
});

test("a jump past the fold, by hash, Back or a flick, lands on finished words", () => {
  const r = reader();
  r.idle();
  r.land(1400);
  assert.equal(shown(r.title), "whole");
  r.idle();
  r.land(1440);
  assert.equal(shown(r.title), "whole", "a title already on screen is never armed");
});

test("a reader who stops halfway is left with a finished title, and nothing runs at rest", () => {
  const r = reader();
  r.scroll(300);
  r.idle();
  r.scroll(1250);
  assert.ok(Number(shown(r.title)) < 0.5);
  r.stop();
  assert.equal(shown(r.title), "whole");
  const drawn = r.calls.draw;
  r.stop();
  assert.equal(r.calls.draw, drawn, "no draw at rest");
  assert.equal(r.frames.size, 0, "no frame asked for at rest");
  r.stop();
  for (const canvas of r.canvases) assert.equal(canvas.width, 0, "and no drawing buffer is kept");
});

test("the page's last line is seated by the last offset the scroll has", () => {
  const r = reader();
  r.scroll(11500);
  r.idle();
  r.scroll(14000 - VIEW);
  assert.equal(shown(r.last), "whole");
});

test("while the suit-up's frame is pinned the layer draws nothing and keeps no buffer", () => {
  const r = reader();
  r.scroll(300);
  r.idle();
  r.scroll(5880);
  const drawn = r.calls.draw;
  r.scroll(7400);
  assert.equal(r.calls.draw, drawn);
  for (const canvas of r.canvases) assert.equal(canvas.width, 0);
  assert.equal(shown(r.title), "whole");
});

test("a lost context, a hidden tab, no WebGL and the release all leave the finished page", () => {
  const lost = reader();
  lost.scroll(300);
  lost.idle();
  lost.scroll(800);
  assert.equal(shown(lost.title), "0.004");
  lost.fire("canvas:webglcontextlost", { preventDefault() {} });
  assert.equal(shown(lost.title), "whole");
  assert.equal(lost.canvases.size, 0);

  const hidden = reader();
  hidden.scroll(300);
  hidden.idle();
  hidden.scroll(800);
  hidden.hide(true);
  assert.equal(shown(hidden.title), "whole");
  assert.equal(hidden.calls.lost, 1, "the context is given back");

  const without = reader({ context: false });
  without.scroll(300);
  without.idle();
  without.scroll(1300);
  assert.equal(shown(without.title), "whole");

  const left = reader();
  left.scroll(300);
  left.idle();
  left.scroll(800);
  left.release();
  assert.equal(shown(left.title), "whole");
  assert.equal(left.calls.lost, 1);
  assert.equal(left.canvases.size, 0);
  assert.equal(left.listeners.size, 0, "every listener is taken off");
});

test("the layer never stands between the first paint and the page", () => {
  assert.doesNotMatch(page, /from "@\/lib\/rexonance-page-matter"/);
  assert.match(hook, /import\("@\/lib\/rexonance-page-matter"\)/);
  assert.match(hook, /document\.readyState !== "complete" \|\| root\.hasAttribute\("data-loading"\)/);
  assert.match(hook, /requestIdleCallback/);
  // Reduced motion comes in as `allowed`; the rest is read, and followed, here.
  assert.match(hook, /dataset\.worldEffects === "economy"/);
  assert.match(hook, /attributeFilter: \["data-loading", "data-world-effects"\]/);
  assert.match(page, /usePageMatter\(pageRef, matterRef, lower && motionReady\)/);
  assert.match(hook, /\(forced-colors: active\)/);
  assert.match(hook, /saveData/);
  // The server's page is the finished page.
  assert.doesNotMatch(page, /data-rxc-matter/);
});

test("a frame allocates nothing, reads no layout and never moves the scroll", () => {
  const from = "  const render = (now: number) => {";
  const body = engine.slice(engine.indexOf(from) + from.length, engine.indexOf("  const ask = () => {"));
  assert.ok(body.length > 1500);
  assert.doesNotMatch(body, /\bnew |\[\.\.\.|\.map\(|\.filter\(|=> |getBoundingClientRect|offset(Top|Left|Width|Height)|getComputedStyle/);
  assert.doesNotMatch(engine, /scrollTo\(|scrollBy\(|scrollIntoView|preventDefault\(\);\s*view/);
  assert.doesNotMatch(engine, /from "three"|import /, "raw WebGL, no 3D library on this route");
  // Every shard, chip and rule is placed from the offset, never from a clock.
  assert.doesNotMatch(engine, /uTime|uClock/);
});

test("no slot carries a whole print: the picture is decoded in a worker, and nothing is put into the page to be measured", () => {
  const worker = read("src/lib/rexonance-picture-worker.ts");
  assert.match(engine, /new Worker\(new URL\("\.\/rexonance-picture-worker\.ts", import\.meta\.url\)/);
  assert.match(worker, /cache: "force-cache"/, "from the copy the page already has");
  assert.match(worker, /postMessage\(null\)/, "and the page prints by itself where that fails");
  assert.doesNotMatch(engine, /view\s*\.createImageBitmap\(/, "it would decode on this thread");
  assert.equal(engine.match(/\.append\(/g).length, 1, "only the canvas goes into the page");
});

test("the rows rise only with a live layer, on the scroll's own timeline, by transform and opacity", () => {
  const block = sheet.slice(sheet.indexOf("@supports (animation-timeline: view())"), sheet.indexOf("@keyframes rxc-light"));
  assert.match(block, /prefers-reduced-motion: no-preference/);
  assert.match(block, /:not\(\[data-world-effects="economy"\]\)/);
  assert.match(block, /\[data-rxc-matter="live"\]/);
  const rules = block.slice(block.indexOf("{"));
  assert.equal(rules.match(/animation:/g).length, rules.match(/animation-timeline: view\(\)/g).length);
  // A line on the screen is fully lit, however tall its row or paragraph.
  assert.match(rules, /animation-range:\s*entry 0px entry 56px,\s*entry 0% cover 16%;/);
  const outside = sheet.replace(/@keyframes[\s\S]*?\n\}\n/g, "").replace(block, "");
  assert.doesNotMatch(outside, /opacity: 0;/, "nothing rests hidden without the layer");
  for (const name of ["rxc-light", "rxc-seat"]) {
    const keyframes = sheet.slice(sheet.indexOf(`@keyframes ${name}`)).split("\n}\n")[0];
    for (const [, property] of keyframes.matchAll(/^\s+([\w-]+):/gm))
      assert.ok(["opacity", "transform"].includes(property), `${name}: ${property}`);
  }
});

test("the pictures lie under the canvas and the words over it, and print exactly as they are shown", () => {
  const rule = (selector) => {
    const from = sheet.indexOf(`\n  ${selector} {`);
    assert.notEqual(from, -1, selector);
    return sheet.slice(from, sheet.indexOf("\n  }", from));
  };
  for (const picture of [".rxc-armour", ".rxc-chip", ".rxc-heart", ".rxc-end-figure"])
    assert.match(rule(picture), /z-index: 0;/, picture);
  assert.match(rule("> .rxc-matter"), /z-index: 1;/);
  assert.match(engine, /const PICTURES = "\.rxc-armour, \.rxc-chip > img, \.rxc-heart, \.rxc-end-figure";/);
  // The layer reads the fades from the computed style, where a stop without
  // its place would be lost: every one of them says where it stands.
  const fades = [
    ...sheet.matchAll(/\.rxc-(?:armour|chip > img|heart|end-figure) \{[^}]*?\smask: (linear-gradient\([^;]+);/g),
    ...rule(".rxc-figure::before").matchAll(/background: (linear-gradient\([^;]+);/g),
  ].map(([, value]) => value);
  assert.ok(fades.length >= 4);
  for (const fade of fades) {
    const stops = fade.match(/(?:transparent|#[0-9a-f]{3,6}|rgb\([^)]*\))(?:\s+[\d.]+%)?/g);
    for (const stop of stops) assert.match(stop, /\d%$/, `${stop} in ${fade}`);
  }
});
