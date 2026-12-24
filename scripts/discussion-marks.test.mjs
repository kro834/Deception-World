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
  let contentNames;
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
      opacity: image.opacity ?? style.opacity,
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
      observe(target, options) {
        if (target === main) {
          changedContent = this.fn;
          contentNames = options.attributeFilter;
        } else observedChrome = this.fn;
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
    setAttribute(image, name, opacity) {
      image.opacity = opacity;
      if (contentNames.includes(name)) changedContent();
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

// A picture in a ground of its own (--discussion-mark-side: ground). `things`
// lie in the ground, `next` stand beside it on the same page.
function onGround(image, { left, right, things = [], next = [] }) {
  const thing = (box) => ({
    contains: () => false,
    getBoundingClientRect: () => ({
      ...box,
      width: box.right - box.left,
      height: box.bottom - box.top,
    }),
  });
  const holds = (node) => node === image || node === ground;
  const around = { side: "", parentElement: null, contains: holds };
  const ground = {
    side: "ground",
    parentElement: around,
    contains: holds,
    querySelectorAll: () => [image, ...things.map(thing)],
    getBoundingClientRect: () => ({ left, right }),
  };
  around.children = [ground, ...next.map(thing)];
  image.contains = (node) => node === image;
  image.parentElement = ground;
  image.side = "ground";
}

test("where there is ground beside a picture, its mark stands there and not on the picture", () => {
  const page = fixture([{ bottom: 175 }]);
  const [image] = page.images;
  const [mark] = page.buttons;
  // A step under the picture's foot is not in the way.
  onGround(image, {
    left: 0,
    right: 390,
    things: [{ left: 180, right: 390, top: 175, bottom: 219 }],
  });
  page.resize(0);
  assert.equal(mark.style.left, "192px", "12px from the picture's right edge");
  assert.equal(mark.style.top, "131px", "its foot level with the picture's");
  assert.equal(mark.hidden, false);

  const { imageReads, positionWrites } = page;
  page.scroll(40);
  page.scroll(-40);
  assert.equal(page.imageReads, imageReads, "the place is chosen once for a layout");
  assert.equal(page.positionWrites, positionWrites);

  // At the window's right edge the free side is the left one.
  image.getBoundingClientRect = () => ({
    left: 216, right: 390, top: 25, bottom: 175, width: 174, height: 150,
  });
  page.resize(0);
  assert.equal(mark.style.left, "160px");
  assert.equal(mark.style.top, "131px");
  page.dispose();
});

test("without free ground beside the picture its mark keeps the quiet corner", () => {
  const thumbnail = { left: 230, right: 300, top: 60, bottom: 135 };
  for (const [reason, ground] of [
    ["the ground ends with the picture", { left: 0, right: 180 }],
    ["44px and a margin do not fit", { left: 0, right: 239 }],
    ["a thumbnail in the ground", { left: 0, right: 390, things: [thumbnail] }],
    ["a thumbnail next to the ground", { left: 0, right: 390, next: [thumbnail] }],
  ]) {
    const page = fixture([{ bottom: 175 }]);
    onGround(page.images[0], ground);
    page.resize(0);
    assert.equal(page.buttons[0].style.left, "132px", reason);
    assert.equal(page.buttons[0].style.top, "127px", reason);
    page.dispose();
  }

  // The page's words move past a picture that stays.
  const page = fixture([{ bottom: 175, position: "sticky" }]);
  onGround(page.images[0], { left: 0, right: 390 });
  page.resize(0);
  assert.equal(page.buttons[0].style.left, "132px");
  page.dispose();
});

test("the round button is no cover: it makes room for the marks that it sees", () => {
  // 2026-12-24: on an upright tablet it rested where an episode's mark stands,
  // the mark was hidden for it, and so the button never saw a reason to move.
  const page = fixture([{ bottom: 175 }]);
  const [mark] = page.buttons;
  const round = { matches: (selector) => selector.includes(".zeus-button"), contains: () => false };
  page.occlude(round, page.images[0]);
  assert.equal(mark.hidden, false);
  page.occlude(round, { matches: () => false, contains: () => false }, page.images[0]);
  assert.equal(mark.hidden, true, "whatever else lies there still covers it");
  page.dispose();

  const button = readFileSync(new URL("../src/components/zeus-button.tsx", import.meta.url), "utf8");
  assert.match(button, /className="zeus-button ciel-button"/);
  const controls = button.match(/const ZEUS_AVOID_SELECTOR = \[([\s\S]*?)\n\]/)[1];
  assert.match(controls, /"\.discussion-floating-mark"/, "the marks are controls that it avoids");
});

test("a picture that builds itself gets its mark when it stands", () => {
  // page-peak.ts draws the page's big still on a canvas while the reader scrolls
  // to it; the image is clear until then, and nothing else may tell the marks.
  const sheet = readFileSync(new URL("../src/styles-plates.css", import.meta.url), "utf8");
  const [, name] = sheet.match(/img\[data-peak\]\[([\w-]+)\] \{[^}]*opacity: 0 !important/);
  const page = fixture([{ bottom: 175 }]);
  const [mark] = page.buttons;
  page.setAttribute(page.images[0], name, "0");
  assert.equal(mark.hidden, true);
  page.scroll(10);
  assert.equal(mark.hidden, true);
  page.setAttribute(page.images[0], name, "1");
  assert.equal(mark.hidden, false);
  const reads = page.imageReads;
  page.scroll(10);
  assert.equal(page.imageReads, reads, "it looked when the building began and when it ended; a scroll takes no look");
  page.dispose();
});

test("an episode's cover and stills are the pictures with a ground of their own", () => {
  const sheet = readFileSync(new URL("../src/styles-discussion.css", import.meta.url), "utf8");
  assert.match(
    sheet,
    /\.episode-page :is\(\.ep-hero, \.ep-glimpse-stage\) \{\s*--discussion-mark-side: ground;\s*\}/,
  );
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
