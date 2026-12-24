import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";

const source = readFileSync(
  new URL("../src/components/discussion/discussion-marks.ts", import.meta.url),
  "utf8",
);
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

function fixture(photos) {
  const listeners = new Map();
  const frameQueue = new Map();
  let frameId = 0;
  let documentTop = 0;
  let nestedTop = 0;
  let viewportTop = 0;
  let blocked = false;
  let foreground;
  let markVisibility;
  let resizeLayout;
  let changedContent;
  let observedChrome;
  let imageReads = 0;
  let positionWrites = 0;
  let arrivals = 0;
  const style = {
    visibility: "visible",
    opacity: "1",
    position: "static",
    getPropertyValue: () => "",
  };
  const add = (name, handler) => {
    if (!listeners.has(name)) listeners.set(name, new Set());
    listeners.get(name).add(handler);
  };
  const remove = (name, handler) => listeners.get(name)?.delete(handler);
  const window = {
    addEventListener: add,
    removeEventListener: remove,
    visualViewport: {
      get offsetTop() { return viewportTop; },
      width: 390,
      height: 370,
      addEventListener: (name, handler) => add("visual-" + name, handler),
      removeEventListener: (name, handler) => remove("visual-" + name, handler),
    },
    requestAnimationFrame(handler) {
      const id = ++frameId;
      frameQueue.set(id, handler);
      return id;
    },
    cancelAnimationFrame(id) { frameQueue.delete(id); },
  };
  const main = {};
  const document = {
    documentElement: { matches: () => blocked },
    body: {},
    querySelectorAll: () => [main],
    elementsFromPoint: () => foreground ?? [images[0]],
  };
  const images = photos.map(({ bottom, position = "static", side = "" }) => ({
    position, side,
    parentElement: null,
    isConnected: true,
    closest: () => null,
    contains: () => false,
    matches: () => false,
    getBoundingClientRect() {
      imageReads++;
      const top = position === "sticky" ? 0 : documentTop;
      return { left: 6, right: 180, bottom: bottom - top - nestedTop, width: 174, height: 150 };
    },
  }));
  const buttons = photos.map(() => ({
    hidden: true,
    style: new Proxy({}, {
      set(record, key, value) {
        positionWrites++;
        record[key] = value;
        return true;
      },
    }),
  }));
  const layer = {
    contains: (node) => buttons.includes(node),
    querySelectorAll: () => buttons,
    getBoundingClientRect: () => ({ left: 0, top: -documentTop }),
  };
  const exports = {};
  runInNewContext(compiled, {
    exports, window, document,
    getComputedStyle: (image) => ({
      ...style,
      position: image.position,
      getPropertyValue: (property) => property === "--discussion-mark-side" ? image.side : "",
    }),
    IntersectionObserver: class {
      constructor(fn) { markVisibility = fn; }
      observe() {}
      disconnect() {}
    },
    ResizeObserver: class {
      constructor(fn) { resizeLayout = fn; }
      observe() {}
      disconnect() {}
    },
    MutationObserver: class {
      constructor(fn) { this.fn = fn; }
      observe(target) {
        if (target === main) changedContent = this.fn;
        else observedChrome = this.fn;
      }
      disconnect() {}
    },
  });
  const dispose = exports.mountDiscussionMarks(layer, images, "[inert]", () => arrivals++);
  function flush() {
    for (const [id, run] of frameQueue) {
      frameQueue.delete(id);
      run();
    }
  }
  markVisibility(images.map((target) => ({ target, isIntersecting: true })));
  flush();
  return {
    images, buttons, dispose, flush,
    get imageReads() { return imageReads; },
    get positionWrites() { return positionWrites; },
    get arrivals() { return arrivals; },
    scroll(amount, nested = false) {
      if (nested) nestedTop += amount;
      else documentTop += amount;
      for (const listener of listeners.get("scroll")) listener({ target: nested ? {} : document });
      flush();
    },
    resize(amount) {
      nestedTop += amount;
      resizeLayout();
      flush();
    },
    moveWithoutResize(amount) {
      nestedTop += amount;
      changedContent();
      flush();
    },
    setViewportOffset(amount) {
      viewportTop = amount;
      for (const listener of listeners.get("visual-scroll")) listener();
      flush();
    },
    occlude(...hits) {
      foreground = hits;
      observedChrome();
      flush();
    },
    setBlocked(value) {
      blocked = value;
      observedChrome();
      flush();
    },
    pendingListeners() {
      return [...listeners.values()].reduce((total, set) => total + set.size, 0);
    },
  };
}

test("document scroll moves marks with their photographs without geometry reads or new styles", () => {
  const page = fixture([{ bottom: 175 }]);
  const [mark] = page.buttons;
  assert.equal(mark.hidden, false);
  assert.equal(mark.style.top, "127px");
  assert.equal(mark.style.left, "132px");
  const { imageReads, positionWrites } = page;
  page.scroll(40);
  page.scroll(60);
  assert.equal(mark.hidden, false);
  assert.equal(page.imageReads, imageReads);
  assert.equal(page.positionWrites, positionWrites);
  page.scroll(50);
  assert.equal(mark.hidden, true, "a clipped target leaves the tab order");
  page.scroll(-30);
  assert.equal(mark.hidden, false);
  assert.equal(page.positionWrites, positionWrites);
  page.dispose();
  assert.equal(page.pendingListeners(), 0);
});

test("nested scroll, resized geometry and viewport bounds update their visible marks", () => {
  const page = fixture([{ bottom: 175 }]);
  const [mark] = page.buttons;
  page.scroll(20, true);
  assert.equal(mark.style.top, "107px");
  page.resize(-12);
  assert.equal(mark.style.top, "119px");
  page.moveWithoutResize(-6);
  assert.equal(mark.style.top, "125px");
  page.setViewportOffset(130);
  assert.equal(mark.hidden, true);
  page.setViewportOffset(0);
  assert.equal(mark.hidden, false);
  page.setBlocked(true);
  assert.equal(mark.hidden, true);
  page.setBlocked(false);
  assert.equal(mark.hidden, false);
  page.occlude({ matches: (selector) => selector === "[data-turn-edge]" }, page.images[0]);
  assert.equal(mark.hidden, false, "a portrait's rim does not steal its comment target");
  page.occlude({ matches: () => false, contains: () => false }, page.images[0]);
  assert.equal(mark.hidden, true, "an overlapping control blocks its comment target");
  page.dispose();
});

test("sticky photographs reposition and overlapping buttons keep only the front target", () => {
  const page = fixture([{ bottom: 175, position: "sticky" }, { bottom: 175 }]);
  const [back, front] = page.buttons;
  page.occlude({ matches: () => false, contains: () => true });
  assert.equal(back.hidden, true);
  assert.equal(front.hidden, false);
  page.scroll(50);
  assert.equal(back.hidden, false);
  assert.equal(back.style.top, "177px", "a sticky portrait moves relative to the document");
  assert.equal(front.style.top, "127px");
  page.dispose();
});

test("artwork with a decorative seal can reserve the usual corner without moving on scroll", () => {
  const page = fixture([{ bottom: 175, side: "start" }]);
  const [mark] = page.buttons;
  assert.equal(mark.style.left, "10px");
  const { positionWrites } = page;
  page.scroll(40);
  assert.equal(mark.hidden, false);
  assert.equal(page.positionWrites, positionWrites);
  page.dispose();
});

test("a mark that comes into view is reported once, so the round button can make room", () => {
  // 2026-12-24: on the first episode's first phone screen the button had
  // chosen its place before the mark came, and the two lay 10px over each other.
  const page = fixture([{ bottom: 175 }]);
  assert.equal(page.arrivals, 1);
  page.scroll(40);
  assert.equal(page.arrivals, 1, "a mark that stays in view is not news");
  page.setBlocked(true);
  assert.equal(page.arrivals, 1, "nor is one that leaves");
  page.setBlocked(false);
  assert.equal(page.arrivals, 2);
  page.dispose();

  const site = readFileSync(
    new URL("../src/components/discussion/site-discussion.tsx", import.meta.url),
    "utf8",
  );
  assert.match(
    site,
    /mountDiscussionMarks\([^;]*document\.dispatchEvent\(new Event\(ZEUS_SURFACE_EVENT\)\)/,
  );
});
