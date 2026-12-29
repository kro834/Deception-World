import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const source = readFileSync(
  new URL("../src/components/dream-chapter/dream-reading-room.tsx", import.meta.url),
  "utf8",
);
const ast = ts.createSourceFile(
  "room.tsx",
  source,
  ts.ScriptTarget.Latest,
  true,
  ts.ScriptKind.TSX,
);
const capture = ast.statements.find(
  (node) => ts.isFunctionDeclaration(node) && node.name?.text === "captureReadingAnchor",
);
assert.ok(capture, "the reader captures the text line before typography or viewport changes");
const viewportCode = ts.transpileModule(
  ast.statements
    .filter(
      (node) =>
        ts.isFunctionDeclaration(node) &&
        [
          "visibleParagraph",
          "readingTextNodes",
          "captureReadingAnchor",
          "restoreReadingAnchor",
          "snapshotRoom",
          "restoreRoom",
          "readParagraph",
          "watchReadingViewport",
        ].includes(node.name?.text),
    )
    .map((node) => node.getText(ast))
    .join("\n"),
  { compilerOptions: { target: ts.ScriptTarget.ES2022 } },
).outputText;

function fixture() {
  let reads = 0;
  const text = { nodeType: 3, textContent: "文".repeat(100), length: 100 };
  const paragraphs = [
    { getBoundingClientRect: () => ({ bottom: 150 }) },
    {
      getBoundingClientRect: () => ({ bottom: 360 }),
      childNodes: [{ nodeType: 1, textContent: "02" }, text],
    },
  ];
  const scroller = {
    scrollTop: 300,
    scrollHeight: 2000,
    clientHeight: 600,
    getBoundingClientRect: () => ({ top: 100 }),
    querySelectorAll: () => paragraphs,
    querySelector: () => null,
  };
  const document = {
    createRange() {
      let offset = 0;
      return {
        setStart(node, next) {
          assert.equal(node, text, "the decorative folio cannot become the text anchor");
          offset = next;
        },
        setEnd() {},
        getBoundingClientRect() {
          reads += 1;
          const top = 160 + Math.floor(offset / 10) * 20;
          return { top, bottom: top + 20 };
        },
      };
    },
  };
  const captureAnchor = runInNewContext(`${viewportCode}\ncaptureReadingAnchor`, {
    document,
    Node: { ELEMENT_NODE: 1, TEXT_NODE: 3 },
  });
  return { captureAnchor, scroller, text, paragraphs, reads: () => reads };
}

test("reader anchors the first character on the reading line, not an earlier paragraph or folio", () => {
  const f = fixture();
  const anchor = f.captureAnchor(f.scroller);
  assert.equal(anchor.text, f.text);
  assert.equal(anchor.offset, 10);
  assert.equal(anchor.top, 80);
  assert.ok(f.reads() <= 9, "binary search avoids reading every character's layout");
});

test("reader start and absent viewports need no layout measurement", () => {
  const f = fixture();
  assert.equal(f.captureAnchor(null), null);
  f.scroller.scrollTop = 0;
  assert.equal(f.captureAnchor(f.scroller), null);
  assert.equal(f.reads(), 0);
});

test("reader captures the end explicitly so shorter and taller type both remain at the foot", () => {
  const f = fixture();
  f.scroller.scrollTop = 1399;
  const anchor = f.captureAnchor(f.scroller);
  assert.equal(anchor.end, true);
  assert.equal(f.reads(), 0);
});

test("reader tolerates an empty or non-text paragraph without making an invalid range", () => {
  const f = fixture();
  f.paragraphs[1].childNodes = [{ nodeType: 1, textContent: "02" }];
  assert.equal(f.captureAnchor(f.scroller), null);
  assert.equal(f.reads(), 0);
});

test("reader typography reflows synchronously despite global reduced-motion transitions", () => {
  const css = readFileSync(
    new URL("../src/components/dream-chapter/dream-reading-room.css", import.meta.url),
    "utf8",
  );
  assert.match(
    css,
    /\.dream-reading-paper > \[data-room-paragraph\]\s*\{[^}]*transition: none !important;/,
  );
  assert.match(
    css,
    /\.dream-scene-reference p\[data-dream-source-kind="person"\],\s*\.dream-reading-room :is\(\[data-room-paragraph\], #dream-room-ciel-overview-1\) :is\(dw-t, dw-u\)\s*\{[^}]*transition: none !important;/,
  );
  assert.match(
    css,
    /@media \(prefers-reduced-motion: reduce\)\s*\{[^{}]*html\[data-family="dream"\]\s*\{[^}]*transition-property: none !important;/,
  );
  assert.match(css, /\.dream-reading-scroll\s*\{[^}]*overflow-anchor: none;/);
});

function resizingFixture({ observer = true } = {}) {
  let width = 360;
  let height = 537;
  let lineHeight = 24;
  let scrollTop = 0;
  let nextFrame = 0;
  const frames = new Map();
  const scrollListeners = new Set();
  const resizeListeners = new Set();
  const observers = [];
  const perLine = () => Math.max(1, Math.floor((width - 64) / 17));
  const paragraphHeight = () => Math.ceil(500 / perLine()) * lineHeight + 24;
  let headerHeight = 200;
  const paper = {};
  const paragraphTop = (index) => headerHeight + index * paragraphHeight();
  const texts = Array.from({ length: 12 }, (_, index) => ({
    nodeType: 3,
    textContent: "文".repeat(500),
    length: 500,
    isConnected: true,
    index,
  }));
  const paragraphs = texts.map((text, index) => ({
    childNodes: [{ nodeType: 1, textContent: String(index + 1) }, text],
    dataset: { roomParagraph: String(index + 1) },
    getBoundingClientRect: () => ({
      top: 60 + paragraphTop(index) - scrollTop,
      bottom: 60 + paragraphTop(index + 1) - 24 - scrollTop,
    }),
  }));
  for (const [index, text] of texts.entries()) {
    text.parentElement = {
      closest: (selector) => selector === "[data-room-paragraph]" ? paragraphs[index] : null,
    };
  }
  const scroller = {
    get clientWidth() {
      return width;
    },
    get clientHeight() {
      return height;
    },
    get scrollHeight() {
      return paragraphTop(12) + 100;
    },
    get scrollTop() {
      return scrollTop;
    },
    set scrollTop(value) {
      scrollTop = Math.max(0, Math.min(value, this.scrollHeight - height));
    },
    getBoundingClientRect: () => ({ top: 60 }),
    querySelectorAll: () => paragraphs,
    querySelector(selector) {
      if (selector === ".dream-reading-paper") return paper;
      if (selector === "[data-room-paragraph]") return paragraphs[0];
      return paragraphs.find((p) => selector === `[data-room-paragraph="${p.dataset.roomParagraph}"]`);
    },
    addEventListener(_name, callback) {
      scrollListeners.add(callback);
    },
    removeEventListener(_name, callback) {
      scrollListeners.delete(callback);
    },
  };
  const document = {
    createRange() {
      let text;
      let offset;
      return {
        setStart(node, value) {
          text = node;
          offset = value;
        },
        setEnd() {},
        getBoundingClientRect() {
          const top =
            60 +
            paragraphTop(text.index) +
            Math.floor(((text.start ?? 0) + offset) / perLine()) * lineHeight -
            scrollTop;
          return { top, bottom: top + lineHeight };
        },
      };
    },
  };
  const api = runInNewContext(
    `${viewportCode}\n({ watchReadingViewport, captureReadingAnchor, restoreReadingAnchor, snapshotRoom, restoreRoom })`,
    {
      document,
      Node: { ELEMENT_NODE: 1, TEXT_NODE: 3 },
      getComputedStyle(paragraph) {
        assert.equal(paragraph, paragraphs[0]);
        return {
          get fontSize() {
            return (lineHeight === 24 ? 16 : 22) + "px";
          },
        };
      },
      window: {
        addEventListener(_name, callback) {
          resizeListeners.add(callback);
        },
        removeEventListener(_name, callback) {
          resizeListeners.delete(callback);
        },
      },
      requestAnimationFrame(callback) {
        frames.set(++nextFrame, callback);
        return nextFrame;
      },
      cancelAnimationFrame(id) {
        frames.delete(id);
      },
      ResizeObserver: observer
        ? class {
            constructor(callback) {
              this.callback = callback;
              observers.push(this);
            }
            targets = new Set();
            observe(node) {
              this.targets.add(node);
            }
            disconnect() {
              this.disconnected = true;
            }
          }
        : undefined,
    },
  );
  const pin = { current: null };
  const counts = [];
  return {
    ...api,
    scroller,
    paragraphs,
    pin,
    counts,
    frames,
    scrollListeners,
    resizeListeners,
    observers,
    mount: () => api.watchReadingViewport(scroller, pin, (no) => counts.push(no)),
    land(no) {
      scroller.scrollTop = paragraphTop(no - 1) - 24;
      pin.current = { no, top: scroller.scrollTop };
    },
    scroll(delta) {
      scroller.scrollTop += delta;
      for (const callback of scrollListeners) callback();
    },
    resize(nextWidth, nextHeight) {
      width = nextWidth;
      height = nextHeight;
      for (const callback of resizeListeners) callback();
      for (const entry of observers) if (!entry.disconnected) entry.callback();
    },
    flush() {
      const pending = [...frames.values()];
      frames.clear();
      for (const callback of pending) callback();
    },
    glyphTop(anchor) {
      const range = document.createRange();
      range.setStart(anchor.text, anchor.offset);
      return range.getBoundingClientRect().top - 60;
    },
    wrapHeader(delta) {
      headerHeight += delta;
      for (const entry of observers) {
        if (!entry.disconnected && entry.targets.has(paper)) entry.callback();
      }
    },
    enlargeType(next = 32) {
      lineHeight = next;
      for (const entry of observers) {
        if (!entry.disconnected && entry.targets.has(paragraphs[0])) entry.callback();
      }
    },
  };
}

// The phrase JSX pass splits a paragraph into inline runs. Keep the offsets
// continuous across nodes so the range can land beyond the first piece.
function wrapSixthParagraph(f) {
  const block = f.paragraphs[5];
  const leaf = (start, textContent) => ({
    nodeType: 3,
    textContent,
    length: textContent.length,
    index: 5,
    start,
    isConnected: true,
  });
  const inline = (selector, ...childNodes) => {
    const element = {
      nodeType: 1,
      localName: selector.split(".")[0],
      childNodes,
      firstChild: childNodes[0],
      matches: (list) => list.split(",").some((s) => s.trim() === selector),
      closest: (s) => (s === "[data-room-paragraph]" ? block : null),
    };
    for (const child of childNodes) child.parentElement = child.parentNode = element;
    return element;
  };
  const unit = leaf(17, "永遠亭");
  const prose = leaf(20, "文".repeat(48));
  const name = leaf(68, "シエル");
  block.childNodes = [
    inline("span.dream-reading-paragraph-number", leaf(0, "06")),
    inline("dw-t", leaf(0, "文".repeat(17)), inline("dw-u", unit), prose),
    inline("button.dream-scene-word", inline("dw-u", name)),
  ];
  return { unit, prose, name };
}

test("the reading line follows later dw-t text, dw-u and a wrapped scene button", () => {
  const f = resizingFixture();
  const nodes = wrapSixthParagraph(f);
  for (const [key, delta, offset] of [
    ["unit", -24, 0],
    ["prose", 0, 14],
    ["name", 48, 0],
  ]) {
    f.land(6);
    f.scroll(delta);
    const anchor = f.captureReadingAnchor(f.scroller);
    assert.ok(anchor, key);
    assert.equal(anchor.text, nodes[key], key);
    assert.equal(anchor.offset, offset);
    assert.equal(anchor.top, 72);
  }
});

test("a reopened room restores the same glyph in rebuilt wrappers, excluding the folio", () => {
  const f = resizingFixture();
  const old = wrapSixthParagraph(f);
  f.land(6);
  const saved = f.snapshotRoom(f.scroller, "5", 6);
  assert.ok(saved.mark);
  assert.deepEqual({ ...saved.mark }, { paragraph: 6, slot: 2, offset: 14, top: 72 });
  old.prose.isConnected = false;
  const { prose } = wrapSixthParagraph(f);
  f.enlargeType();
  const glyph = { text: prose, offset: saved.mark.offset };
  assert.notEqual(f.glyphTop(glyph), saved.mark.top);
  f.restoreRoom(f.scroller, saved);
  assert.equal(f.glyphTop(glyph), saved.mark.top);
});

test("closing before the next frame saves the corrected line after zoom or a late wrap", () => {
  for (const zoom of [true, false]) {
    const f = resizingFixture();
    f.land(7);
    const controller = f.mount();
    f.flush();
    const before = f.snapshotRoom(f.scroller, "5", 7);
    assert.equal(before.mark.paragraph, 7);
    if (zoom) f.enlargeType();
    else f.wrapHeader(96);
    assert.equal(f.frames.size, 1);
    assert.equal(controller.paragraphNow(), 7);
    const after = f.snapshotRoom(f.scroller, "5", 7);
    assert.deepEqual(after.mark, before.mark);
    assert.equal(f.pin.current.top, after.scrollTop);
    controller.dispose();
    assert.equal(f.frames.size, 0);
  }
});

test("saving a bookmark after scrolling uses the reading line even before the reflow frame", () => {
  for (const zoom of [true, false]) {
    const f = resizingFixture();
    f.land(7);
    const controller = f.mount();
    f.flush();
    f.scroll(16);
    f.flush();
    assert.equal(f.pin.current, null);
    assert.equal(f.counts.at(-1), 7);
    const anchor = f.captureReadingAnchor(f.scroller);
    if (zoom) f.enlargeType(48);
    else f.wrapHeader(250);
    assert.equal(f.frames.size, 1);
    assert.notEqual(f.glyphTop(anchor), anchor.top);
    assert.equal(controller.paragraphNow(), 7);
    assert.equal(f.glyphTop(anchor), anchor.top);
    f.flush();
    assert.equal(f.counts.at(-1), 7);
    controller.dispose();
  }
});

test("an inline biography keeps its own reading line without changing the story resume anchor", () => {
  const f = resizingFixture();
  f.land(6);
  const paragraph = f.paragraphs[5];
  const storyText = paragraph.childNodes[1];
  const personText = { ...storyText };
  const query = f.scroller.querySelector;
  f.scroller.querySelector = (selector) =>
    selector === "#dream-room-ciel-overview-1"
      ? { ...paragraph, childNodes: [personText] }
      : query(selector);
  const live = f.captureReadingAnchor(f.scroller);
  assert.equal(live.text, personText);
  assert.equal(f.captureReadingAnchor(f.scroller, false).text, storyText);
  f.enlargeType();
  f.restoreReadingAnchor(f.scroller, live);
  assert.equal(f.glyphTop(live), live.top);
});

test("viewport reflow restores the saved glyph and moves the explicit paragraph pin", () => {
  const f = resizingFixture();
  f.land(7);
  const controller = f.mount();
  f.flush();
  const anchor = f.captureReadingAnchor(f.scroller);
  const oldScroll = f.scroller.scrollTop;
  f.resize(900, 454);
  f.resize(900, 454);
  assert.equal(f.frames.size, 1, "window and observer notifications share one frame");
  f.flush();
  assert.ok(Math.abs(f.glyphTop(anchor) - anchor.top) < 1);
  assert.notEqual(f.scroller.scrollTop, oldScroll);
  assert.equal(f.pin.current.top, f.scroller.scrollTop);
  assert.equal(f.counts.at(-1), 7);
  assert.ok(f.paragraphs[6].getBoundingClientRect().bottom > 60);
  controller.dispose();
});

test("ordinary scrolling refreshes the line retained through portrait and split reflows", () => {
  const f = resizingFixture();
  f.land(7);
  const controller = f.mount();
  f.flush();
  f.scroll(1200);
  f.flush();
  assert.equal(f.pin.current, null, "the reader can leave an explicit paragraph landing");
  for (const [width, height] of [
    [760, 1180],
    [443, 834],
    [900, 454],
  ]) {
    const anchor = f.captureReadingAnchor(f.scroller);
    f.resize(width, height);
    f.flush();
    assert.ok(Math.abs(f.glyphTop(anchor) - anchor.top) < 1, `${width}x${height}`);
    assert.equal(f.counts.at(-1), anchor.text.index + 1);
    f.flush();
    f.flush();
  }
  controller.dispose();
});

test("text zoom alone keeps the reading line inside a fixed-size scrollport", () => {
  for (const scroll of [0, 1200]) {
    const f = resizingFixture();
    f.land(7);
    const controller = f.mount();
    f.flush();
    if (scroll) {
      f.scroll(scroll);
      f.flush();
    }
    const anchor = f.captureReadingAnchor(f.scroller);
    f.enlargeType();
    for (let i = 0; i < 3; i++) f.flush();
    assert.ok(Math.abs(f.glyphTop(anchor) - anchor.top) < 1, "keep the previous glyph in view");
    assert.equal(f.counts.at(-1), anchor.text.index + 1);
    if (scroll) assert.equal(f.pin.current, null);
    else assert.equal(f.pin.current.top, f.scroller.scrollTop);
    assert.equal(f.frames.size, 0);
    controller.dispose();
  }
});

test("late title and phrase wraps retain the original glyph across text zoom and reset", () => {
  const f = resizingFixture();
  f.land(7);
  const controller = f.mount();
  f.flush();
  const first = controller.capture();
  const initialTop = f.scroller.scrollTop;
  f.enlargeType();
  for (let i = 0; i < 5; i++) f.flush();
  f.scroll(0); // a scroll event caused by the correction itself
  f.flush();
  f.wrapHeader(19);
  for (let i = 0; i < 4; i++) f.flush();
  assert.equal(f.glyphTop(first), first.top);
  assert.equal(controller.capture(), first);
  f.enlargeType(24);
  for (let i = 0; i < 5; i++) f.flush();
  f.wrapHeader(-19);
  for (let i = 0; i < 4; i++) f.flush();
  assert.equal(f.scroller.scrollTop, initialTop);
  assert.equal(f.pin.current.top, initialTop);
  assert.equal(f.frames.size, 0);
  controller.dispose();
});

test("an explicit size change keeps the same glyph through deferred wrapping until scrolling", () => {
  const f = resizingFixture();
  f.land(7);
  const controller = f.mount();
  f.flush();
  f.scroll(1200);
  const first = controller.capture(); // before the next animation frame
  assert.equal(f.pin.current, null, "do not pin the old paragraph to the new scroll position");
  f.enlargeType();
  f.restoreReadingAnchor(f.scroller, first);
  if (f.pin.current) f.pin.current.top = f.scroller.scrollTop;
  controller.remember(first);
  for (const delta of [-84, -84]) {
    f.wrapHeader(delta);
    f.flush();
    assert.equal(f.glyphTop(first), first.top);
    assert.equal(f.counts.at(-1), 8);
  }
  f.scroll(200);
  const wanted = f.scroller.scrollTop;
  for (let i = 0; i < 5; i++) f.flush();
  assert.equal(f.scroller.scrollTop, wanted, "the reader can move during settling");
  assert.notEqual(controller.capture(), first);
  assert.equal(f.frames.size, 0);
  controller.dispose();
});

test("a user scroll wins over a paper reflow in the same frame in either order", () => {
  for (const scrollFirst of [false, true]) {
    const f = resizingFixture();
    f.land(7);
    const controller = f.mount();
    f.flush();
    if (scrollFirst) f.scroll(1200);
    f.wrapHeader(15);
    if (!scrollFirst) f.scroll(1200);
    const target = f.scroller.scrollTop;
    for (let i = 0; i < 5; i++) f.flush();
    assert.equal(f.scroller.scrollTop, target);
    assert.equal(f.pin.current, null);
    assert.equal(f.counts.at(-1), 8);
    controller.dispose();
  }
});

test("automatic clamping to the shortened paper keeps the original place", () => {
  const f = resizingFixture();
  f.land(11);
  const controller = f.mount();
  f.flush();
  const anchor = controller.capture();
  f.resize(900, 454);
  f.scroller.scrollTop = f.scroller.scrollHeight;
  assert.ok(f.scroller.scrollTop < f.pin.current.top);
  for (let i = 0; i < 5; i++) f.flush();
  assert.equal(f.glyphTop(anchor), anchor.top);
  assert.equal(f.pin.current.top, f.scroller.scrollTop);
  assert.equal(f.counts.at(-1), 11);
  controller.dispose();
});

test("a late paper reflow keeps the pre-resize glyph after the scrollport stops changing", () => {
  const f = resizingFixture();
  f.land(7);
  const controller = f.mount();
  f.flush();
  const anchor = f.captureReadingAnchor(f.scroller);
  f.resize(900, 454);
  f.flush();
  // WebKit may wrap the paper one layout after exposing its final viewport.
  f.enlargeType();
  f.flush();
  assert.ok(Math.abs(f.glyphTop(anchor) - anchor.top) < 1);
  f.flush();
  assert.equal(f.frames.size, 0, "resize correction stops after settling");
  controller.dispose();
});

test("an explicit paragraph jump cancels a pending resize correction", () => {
  const f = resizingFixture();
  f.land(7);
  const controller = f.mount();
  f.flush();
  f.resize(900, 454);
  f.flush();
  f.land(3);
  controller.remember();
  const landing = f.scroller.scrollTop;
  f.flush();
  assert.equal(f.scroller.scrollTop, landing);
  assert.equal(f.counts.at(-1), 3);
  controller.dispose();
});

test("scrolling while the settings fold resizes the sheet supersedes its pending correction", () => {
  for (const framesBeforeScroll of [0, 1, 2]) {
    const f = resizingFixture();
    f.land(7);
    const controller = f.mount();
    f.flush();
    f.resize(360, 420);
    for (let i = 0; i < framesBeforeScroll; i++) f.flush();
    f.scroll(900);
    const destination = f.scroller.scrollTop;
    f.flush();
    f.flush();
    f.flush();
    assert.equal(f.scroller.scrollTop, destination, `scrolled after ${framesBeforeScroll} frames`);
    assert.equal(f.pin.current, null);
    assert.equal(f.counts.at(-1), 8);
    assert.equal(f.frames.size, 0);
    controller.dispose();
  }
});

test("a browser clamp during reflow still restores the pre-resize line", () => {
  const f = resizingFixture();
  f.land(9);
  const controller = f.mount();
  f.flush();
  const anchor = f.captureReadingAnchor(f.scroller);
  const before = f.scroller.scrollTop;
  f.resize(900, 454);
  // The browser clamps scrollTop immediately when the wider paper becomes shorter.
  f.scroller.scrollTop = before;
  assert.ok(f.scroller.scrollTop < before);
  f.flush();
  assert.equal(f.glyphTop(anchor), anchor.top);
  assert.equal(f.counts.at(-1), 9);
  controller.dispose();
});

test("a deliberate jump updates the remembered line even before its scroll event", () => {
  const f = resizingFixture();
  const controller = f.mount();
  f.flush();
  f.land(7);
  controller.remember();
  const anchor = f.captureReadingAnchor(f.scroller);
  f.resize(900, 454);
  f.flush();
  assert.ok(Math.abs(f.glyphTop(anchor) - anchor.top) < 1);
  assert.equal(f.counts.at(-1), 7);
  controller.dispose();
});

test("the top and foot survive viewport changes, including the no-observer fallback", () => {
  for (const atEnd of [false, true]) {
    const f = resizingFixture({ observer: false });
    if (atEnd) f.scroller.scrollTop = f.scroller.scrollHeight;
    const controller = f.mount();
    f.flush();
    f.resize(900, 454);
    f.flush();
    assert.equal(
      f.scroller.scrollTop,
      atEnd ? f.scroller.scrollHeight - f.scroller.clientHeight : 0,
    );
    assert.equal(f.counts.at(-1), atEnd ? 12 : 1);
    controller.dispose();
  }
});

test("disposal cancels pending work and Strict Mode remounts one live watcher", () => {
  const f = resizingFixture();
  f.land(7);
  const first = f.mount();
  first.dispose();
  assert.equal(f.frames.size, 0);
  assert.equal(f.scrollListeners.size, 0);
  assert.equal(f.resizeListeners.size, 0);
  assert.equal(f.observers[0].disconnected, true);
  f.observers[0].callback();
  assert.equal(f.frames.size, 0, "an already delivered observer cannot revive disposed work");
  const second = f.mount();
  assert.equal(f.scrollListeners.size, 1);
  assert.equal(f.resizeListeners.size, 1);
  f.flush();
  assert.equal(f.counts.length, 1);
  second.dispose();
});

test("typography and viewport changes share the same glyph restoration", () => {
  const f = resizingFixture();
  f.land(7);
  const anchor = f.captureReadingAnchor(f.scroller);
  f.enlargeType();
  f.restoreReadingAnchor(f.scroller, anchor);
  assert.ok(Math.abs(f.glyphTop(anchor) - anchor.top) < 1);
  assert.match(source, /restoreReadingAnchor\(scroller, anchor\);[\s\S]*?\[size, spacing\]/);
});

const originFunction = ast.statements.find(
  (node) => ts.isFunctionDeclaration(node) && node.name?.text === "restoreReadingOrigin",
);
assert.ok(originFunction);
const originCode = ts.transpileModule(originFunction.getText(ast), {
  compilerOptions: { target: ts.ScriptTarget.ES2022 },
}).outputText;

function originFixture() {
  const calls = [];
  const origin = { top: 320, width: 390, height: 844, pathname: "/dream-chapter" };
  const window = {
    innerWidth: 1024,
    innerHeight: 1366,
    location: { pathname: "/dream-chapter" },
    scrollX: 12,
    scrollY: 9000,
    scrollTo(position) {
      calls.push(position);
      this.scrollY = position.top;
      this.scrollX = position.left;
    },
  };
  const trigger = {
    isConnected: true,
    getBoundingClientRect: () => ({ top: 12000 - window.scrollY, height: 52 }),
  };
  const restore = runInNewContext(`${originCode}\nrestoreReadingOrigin`, { window });
  return { restore, window, trigger, origin, calls };
}

test("resized room close brings the opener back to its saved screen position synchronously", () => {
  const f = originFixture();
  f.restore(f.trigger, f.origin);
  assert.equal(f.trigger.getBoundingClientRect().top, 320);
  assert.equal(f.calls.length, 1);
  assert.equal(f.calls[0].behavior, "instant");
  assert.equal(f.window.scrollX, 12);
  f.restore(f.trigger, f.origin);
  assert.equal(f.calls.length, 1, "a second release cannot add another scroll correction");
});

test("opener return clamps the old screen position inside a shorter viewport", () => {
  const f = originFixture();
  f.origin.top = 720;
  f.window.innerHeight = 540;
  f.restore(f.trigger, f.origin);
  assert.equal(f.trigger.getBoundingClientRect().top, 540 - 52 - 16);
  f.origin.top = -100;
  f.restore(f.trigger, f.origin);
  assert.equal(f.trigger.getBoundingClientRect().top, 16);
});

test("unchanged size, a new route or a detached opener preserves the released scroll", () => {
  for (const reason of ["same-size", "new-route", "detached", "no-origin"]) {
    const f = originFixture();
    if (reason === "same-size") {
      f.window.innerWidth = f.origin.width;
      f.window.innerHeight = f.origin.height;
    }
    if (reason === "new-route") f.window.location.pathname = "/world";
    if (reason === "detached") f.trigger.isConnected = false;
    f.restore(f.trigger, reason === "no-origin" ? null : f.origin);
    assert.equal(f.calls.length, 0, reason);
    assert.equal(f.window.scrollY, 9000, reason);
  }
});

test("opener snapshot precedes freezing and correction runs once only for an explicit close", () => {
  const captureAt = source.indexOf("const origin: ReadingOrigin");
  const lockAt = source.indexOf("acquireViewportScrollLock({ freezeBody: true })");
  assert.ok(captureAt > 0 && captureAt < lockAt);
  const releaseAt = source.indexOf("const release = () =>");
  const restoreAt = source.indexOf("restoreReadingOrigin(trigger, origin)");
  assert.ok(source.indexOf("releaseScroll();", releaseAt) < restoreAt);
  assert.match(source, /if \(released\) return;\s*released = true;/);
  assert.match(
    source,
    /if \(closing\.current && !historyDismissed\) restoreReadingOrigin\(trigger, origin\);/,
  );
  // Capture the reading line while the dialog is still laid out.
  assert.match(source, /historyDismissed = true;\s*close\(\);\s*release\(\);/);
  assert.match(source, /if \(window\.location\.pathname === origin\?\.pathname\)/);
  assert.doesNotMatch(originCode, /requestAnimationFrame|setTimeout|queueMicrotask|Promise/);
});
