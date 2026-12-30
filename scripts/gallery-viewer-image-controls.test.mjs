import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { getEventListeners } from "node:events";
import ts from "typescript";
import {
  galleryImagePanPosition,
  galleryImageResizePosition,
  galleryImageRetrySource,
  gallerySwipeStep,
} from "../src/components/gallery/gallery-viewer-state.ts";

const viewport = {
  width: 300,
  height: 500,
  scrollWidth: 600,
  scrollHeight: 1000,
  left: 150,
  top: 250,
};

test("only a single uninterrupted touch can swipe the viewer to another work", () => {
  const source = readFileSync(
    new URL("../src/components/gallery/gallery-viewer-image.tsx", import.meta.url), "utf8",
  );
  const tracking = source.slice(source.indexOf("const touchRef ="), source.indexOf("const fallbackSource ="));
  const handlers = source.slice(source.indexOf("onPointerDown="), source.indexOf('\n      >\n        <div className="gallery-image-canvas"'));
  const window = Object.assign(new EventTarget(), { innerWidth: 390, visualViewport: { scale: 1 } });
  const moves = [];
  let cleanup;
  const image = runInNewContext(ts.transpileModule(tracking + "\n<div " + handlers + " />;", {
    fileName: "viewer.tsx",
    compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React },
  }).outputText, {
    window, Element: class {}, gallerySwipeStep, zoomed: false, navigationDisabled: false,
    React: { createElement: (_, props) => props }, useRef: (current) => ({ current }),
    useEffect: (effect) => { cleanup = effect(); }, onMove: (step) => moves.push(step),
  });
  const finger = (pointerId, clientX) => ({
    pointerId, clientX, clientY: 250, pointerType: "touch", isPrimary: pointerId === 1, button: 0,
  });
  const start = (x = 280, props = {}) => {
    window.dispatchEvent(new Event("pointerdown"));
    image.onPointerDown({ ...finger(1, x), timeStamp: 0, ...props });
  };
  const end = (id = 1, x = 120, props = {}) =>
    image.onPointerUp({ ...finger(id, x), timeStamp: 200, ...props });
  try {
    start();
    // A second finger touches the toolbar and lifts before the image finger moves.
    window.dispatchEvent(Object.assign(new Event("pointerdown"), finger(2, 140)));
    image.onPointerMove(finger(1, 160));
    end();
    assert.deepEqual(moves, [], "the second finger never had to land on the image");
    start();
    window.visualViewport.scale = 1.5;
    end();
    window.visualViewport.scale = 1;
    start();
    image.onPointerMove(finger(2, 160));
    end();
    start();
    image.onPointerMove({ ...finger(1, 160), defaultPrevented: true });
    end();
    start(280, { defaultPrevented: true });
    end();
    start();
    end(1, 120, { defaultPrevented: true });
    start();
    window.visualViewport.scale = 1.5;
    image.onPointerMove(finger(1, 160));
    window.visualViewport.scale = 1;
    end();
    start();
    end(2);
    start();
    image.onPointerCancel(finger(1, 240));
    end();
    start();
    image.onLostPointerCapture(finger(1, 240));
    end();
    start();
    window.dispatchEvent(new Event("blur"));
    end();
    start();
    image.onPointerMove({ ...finger(1, 277), clientY: 298 });
    end();
    assert.deepEqual(moves, []);
    start();
    end();
    end();
    start(120);
    end(1, 280);
    assert.deepEqual(moves, [1, -1]);
  } finally {
    cleanup?.();
  }
  assert.equal(getEventListeners(window, "pointerdown").length, 0);
  assert.equal(getEventListeners(window, "blur").length, 0);
});

test("returning during a pending zoom keeps focus inside the viewer and respects a later Tab", () => {
  const source = readFileSync(
    new URL("../src/components/gallery/gallery-viewer-image.tsx", import.meta.url), "utf8",
  );
  const start = source.lastIndexOf("useEffect(() => {", source.indexOf("!retryFocusRef.current"));
  const end = source.indexOf("\n  return (\n    <div", start);
  assert.ok(start >= 0 && end > start);
  const effects = ts.transpileModule(source.slice(start, end), {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText;
  for (const next of ["ready", "error", "Tab"]) {
    const document = { activeElement: null };
    const control = (disabled) => ({
      disabled,
      focus(options) {
        assert.equal(options.preventScroll, true);
        if (!this.disabled) document.activeElement = this;
      },
    });
    const viewport = { ...control(false), scrollTo() {} };
    const zoom = control(true);
    const retry = control(false);
    const other = control(false);
    const context = {
      document, zoomed: false, tiled: false, work: { width: 480, height: 720 },
      viewportRef: { current: viewport }, zoomRef: { current: zoom }, retryRef: { current: retry },
      retryFocusRef: { current: false }, wasZoomedRef: { current: true },
      viewingPositionRef: { current: null }, setDetailViewport() {},
      fullStatus: "loading", imageUnavailable: false, showingMedium: false,
      useEffect(effect) { context.settle = effect; },
      useLayoutEffect(effect) { effect(); },
    };
    runInNewContext(effects, context);
    context.settle();
    assert.equal(document.activeElement, viewport);
    if (next === "Tab") document.activeElement = other;
    zoom.disabled = next === "error";
    context.fullStatus = next === "error" ? "error" : "ready";
    context.imageUnavailable = next === "error";
    context.settle();
    assert.equal(document.activeElement, next === "Tab" ? other : next === "error" ? retry : zoom);
  }
});

test("zoom observes the canvas and waits for extent changes before remembering position", () => {
  const source = readFileSync(
    new URL("../src/components/gallery/gallery-viewer-image.tsx", import.meta.url),
    "utf8",
  );
  assert.match(source, /observer\.observe\(viewport\)/);
  assert.match(source, /querySelector\("\.gallery-image-canvas"\)/);
  assert.match(source, /if \(canvas\) observer\.observe\(canvas\)/);
  assert.match(source, /previous\.scrollWidth === next\.scrollWidth/);
  assert.match(source, /previous\.scrollHeight === next\.scrollHeight/);
  assert.match(source, /previous\.scrollWidth !== next\.scrollWidth/);
  assert.match(source, /previous\.scrollHeight !== next\.scrollHeight/);
});

test("panning records position without rerendering a regular image or the same tile crop", () => {
  const source = readFileSync(
    new URL("../src/components/gallery/gallery-viewer-image.tsx", import.meta.url),
    "utf8",
  );
  const scroll = source.slice(source.indexOf("onScroll={(event)"), source.indexOf("onKeyDown={(event)"));
  assert.match(scroll, /viewingPositionRef\.current = next/);
  assert.match(
    scroll,
    /if \(tiled && \(previous\?\.left !== next\.left \|\| previous\?\.top !== next\.top\)\)\s+setDetailViewport\(next\)/,
  );
  assert.equal([...scroll.matchAll(/setDetailViewport\(/g)].length, 1);
  assert.doesNotMatch(source, /setDetailViewport\(readViewport/);
});

test("enlargement centres measured scrollable artwork even when extents are not exactly double", () => {
  assert.deepEqual(galleryImageResizePosition(null, viewport), { left: 150, top: 250 });
  assert.deepEqual(
    galleryImageResizePosition(null, { ...viewport, scrollWidth: 726, scrollHeight: 500 }),
    { left: 213, top: 0 },
  );
  assert.deepEqual(
    galleryImageResizePosition(null, { ...viewport, scrollWidth: 0, scrollHeight: 0 }),
    { left: 0, top: 0 },
  );
});

test("portrait-to-landscape resize keeps the same artwork point in the viewport centre", () => {
  const previous = { ...viewport, left: 210, top: 100 };
  const next = { ...viewport, width: 600, height: 240, scrollWidth: 1200, scrollHeight: 480 };
  assert.deepEqual(galleryImageResizePosition(previous, next), { left: 420, top: 48 });
  const result = galleryImageResizePosition(previous, next);
  assert.equal((result.left + next.width / 2) / next.scrollWidth, 0.6);
  assert.equal((result.top + next.height / 2) / next.scrollHeight, 0.35);
});

test("resize clamps artwork edges and recovers from a temporarily zero-sized viewport", () => {
  assert.deepEqual(galleryImageResizePosition({ ...viewport, left: 900, top: -900 }, viewport), {
    left: 300,
    top: 0,
  });
  assert.deepEqual(
    galleryImageResizePosition({ ...viewport, scrollWidth: 0, scrollHeight: 0 }, viewport),
    { left: 150, top: 250 },
  );
});

test("orientation changes preserve the artwork point through changing contain letterboxing", () => {
  const previous = {
    width: 300,
    height: 500,
    scrollWidth: 600,
    scrollHeight: 1000,
    left: 210,
    top: 100,
  };
  const next = { ...previous, width: 600, height: 240, scrollWidth: 1200, scrollHeight: 480 };
  // Portrait artwork fills the former canvas width, then the new canvas height.
  // Its centre moves from artwork fractions (0.6, 1/3) to the same fractions.
  const artwork = { width: 1000, height: 1500 };
  assert.deepEqual(galleryImageResizePosition(previous, next, artwork), { left: 332, top: 40 });
  assert.deepEqual(galleryImageResizePosition(null, next, artwork), { left: 300, top: 120 });
});

test("all four arrows pan explicitly and stop at each image edge", () => {
  assert.deepEqual(galleryImagePanPosition(viewport, "ArrowLeft"), { left: 105, top: 250 });
  assert.deepEqual(galleryImagePanPosition(viewport, "ArrowRight"), { left: 195, top: 250 });
  assert.deepEqual(galleryImagePanPosition(viewport, "ArrowUp"), { left: 150, top: 175 });
  assert.deepEqual(galleryImagePanPosition(viewport, "ArrowDown"), { left: 150, top: 325 });
  const corner = { ...viewport, left: 0, top: 500 };
  assert.deepEqual(galleryImagePanPosition(corner, "ArrowLeft"), { left: 0, top: 500 });
  assert.deepEqual(galleryImagePanPosition(corner, "ArrowDown"), { left: 0, top: 500 });
  assert.equal(galleryImagePanPosition(viewport, "Escape"), null);
  assert.equal(galleryImagePanPosition(viewport, "Tab"), null);
});

test("retry bypasses failed cache entries without losing existing queries or fragments", () => {
  assert.equal(galleryImageRetrySource("/art.webp", 0), "/art.webp");
  assert.equal(galleryImageRetrySource("/art.webp", 1), "/art.webp?retry=1");
  assert.equal(
    galleryImageRetrySource("/art.webp?size=900#art", 2),
    "/art.webp?size=900&retry=2#art",
  );
  assert.equal(galleryImageRetrySource("/art.webp#art", 3), "/art.webp?retry=3#art");
});

test("a distinct existing thumbnail fills the fit-view gap while the display image is loading", () => {
  const source = readFileSync(
    new URL("../src/components/gallery/gallery-viewer-image.tsx", import.meta.url),
    "utf8",
  );
  assert.match(source, /galleryImageThumbnailVisible\([\s\S]*?work\.preview,[\s\S]*?work\.medium/);
  assert.match(
    source,
    /className="gallery-image-preview"\s+data-ready=\{thumbnailReady\}\s+src=\{work\.preview\}[\s\S]*?aria-hidden="true"[\s\S]*?onLoad=\{\(event\) => \{\s*if \(event\.currentTarget\.isConnected\) setThumbnailReady\(true\)/,
  );
});

test("a renewed fallback cannot inherit an expired image's success or error", () => {
  const source = readFileSync(
    new URL("../src/components/gallery/gallery-viewer-image.tsx", import.meta.url),
    "utf8",
  );
  const check = source.match(/(const img = mediumRef\.current;[\s\S]*?)\}, \[mediumSource\]\)/)[1];
  for (const [current, expected] of [
    [null, "loading"],
    [{ complete: false }, "loading"],
    [{ complete: true, naturalWidth: 480 }, "ready"],
    [{ complete: true, naturalWidth: 0 }, "error"],
  ]) {
    const states = [];
    runInNewContext(check, { mediumRef: { current }, setMediumStatus: (s) => states.push(s) });
    assert.deepEqual(states, [expected]);
  }
});

test("zoom reuses the last successful fit while reserving the standard request for recovery", () => {
  const source = readFileSync(
    new URL("../src/components/gallery/gallery-viewer-image.tsx", import.meta.url),
    "utf8",
  );
  // Preserve the browser-selected URL of the successful fit, not
  // just the fitted <img>'s medium fallback src attribute.
  assert.match(source, /if \(!zoomed\) fitSourceRef\.current = loaded \|\| work\.medium/);
  assert.match(source, /zoomTarget !== activeSource \|\| fitted\.currentSrc !== fitted\.src/);
  assert.match(source, /setFittedKey\(primaryKey\);\s*setFullStatus\("loading"\)/);
  assert.match(source, /zoomed && fittedKey \? "detail" : "primary"/);
  assert.match(source, /\{holdFittedFrame && \(\s*<img\s+key=\{fittedKey\}/);
  assert.match(
    source,
    /const holdFittedFrame =\s*zoomed && fittedKey !== undefined && attempt === 0 &&\s*\(fullStatus === "loading" \|\|\s*\(hasSeparateMedium && fullStatus === "error" && mediumStatus === "loading"\)\)/,
  );
  assert.match(source, /\{holdFittedFrame && \(\s*<img[\s\S]*?src=\{fitSourceRef\.current\}/);
  // A decoded frame may still be usable after its signature changes. Only
  // a failed fallback should relinquish that URL and retry the current fit.
  assert.match(source, /const fallbackSource = fittedCommunitySource \?\? work\.full;/);
  assert.match(source, /loadedCommunityFit \?\? galleryImageRetrySource\(fallbackSource, mediumAttempt\)/);
  assert.match(source, /setLoadedCommunityFit\(source\);\s+setMediumAttempt\(attempt\)/);
  assert.match(source, /setLoadedCommunityFit\(mediumSource\);\s+setMediumStatus\("ready"\)/);
  assert.match(source, /setLoadedCommunityFit\(undefined\);\s+setMediumStatus\("error"\)/);
  assert.match(
    source,
    /\(fullStatus === "error" \|\| \(!holdFittedFrame && \(zoomed \|\| showingMedium\)\)\) && \([\s\S]*?src=\{mediumSource\}/,
  );
});
