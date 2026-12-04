import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  IMAGE_RECOVERY_DELAY,
  imageRecoverySource,
  imageRetrySource,
  watchImageRecovery,
} from "../src/lib/image-recovery.ts";
import { galleryImageRetrySource } from "../src/components/gallery/gallery-viewer-state.ts";

const ORIGIN = "https://deception.example";
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

function fakeImage({
  src,
  srcset,
  currentSrc = "",
  complete = false,
  naturalWidth = 0,
  className = "",
}) {
  const attributes = new Map([["src", src]]);
  if (srcset) attributes.set("srcset", srcset);
  return {
    localName: "img",
    className,
    isConnected: true,
    complete,
    naturalWidth,
    currentSrc,
    attributes,
    matches(selector) {
      return (
        selector === "img" ||
        selector.split(",").some((part) => part.trim() === `.${className} img`)
      );
    },
    getAttribute: (name) => attributes.get(name) ?? null,
    setAttribute(name, value) {
      attributes.set(name, value);
      if (name === "src") this.currentSrc = new URL(value, ORIGIN).href;
    },
    removeAttribute: (name) => attributes.delete(name),
  };
}

function fakeRoot(images = []) {
  const listeners = new Set();
  return {
    images,
    addEventListener(type, listener, capture) {
      assert.equal(type, "error");
      assert.equal(capture, true, "load errors only reach an ancestor in the capture phase");
      listeners.add(listener);
    },
    removeEventListener: (_type, listener) => listeners.delete(listener),
    querySelectorAll: () => images,
    fail(image) {
      for (const listener of listeners) listener({ target: image });
    },
    get listening() {
      return listeners.size;
    },
  };
}

function fakeView({ onLine = true } = {}) {
  const timers = new Map();
  const online = new Set();
  let id = 0;
  return {
    navigator: { onLine },
    location: { origin: ORIGIN },
    timers,
    online,
    setTimeout(callback, delay) {
      timers.set(++id, { callback, delay });
      return id;
    },
    clearTimeout: (timer) => timers.delete(timer),
    addEventListener: (type, listener) => type === "online" && online.add(listener),
    removeEventListener: (type, listener) => type === "online" && online.delete(listener),
    runTimers() {
      for (const [timer, { callback }] of [...timers]) {
        timers.delete(timer);
        callback();
      }
    },
    goOnline() {
      for (const listener of [...online]) listener();
    },
  };
}

test("the gallery viewer and the page images share one retry mark", () => {
  assert.equal(galleryImageRetrySource, imageRetrySource);
  assert.equal(imageRetrySource("/art.webp", 0), "/art.webp");
  assert.equal(imageRetrySource("/art.webp?size=900#art", 2), "/art.webp?size=900&retry=2#art");
  assert.equal(imageRecoverySource(`${ORIGIN}/rider.webp`, ORIGIN), "/rider.webp?retry=1");
  assert.equal(
    imageRecoverySource("https://cdn.example/rider.webp", ORIGIN),
    "https://cdn.example/rider.webp?retry=1",
  );
  assert.equal(imageRecoverySource("data:image/png;base64,AAAA", ORIGIN), null);
  assert.equal(imageRecoverySource("", ORIGIN), null);
});

test("a failed srcset image asks once more, after a short wait, for the candidate it picked", () => {
  const image = fakeImage({
    src: "/rider-480.webp",
    srcset: "/rider-480.webp 480w, /rider-960.webp 960w",
    currentSrc: `${ORIGIN}/rider-960.webp`,
  });
  const root = fakeRoot([image]);
  const view = fakeView();
  const stop = watchImageRecovery(root, "img", view);
  root.fail(image);
  assert.equal(image.getAttribute("src"), "/rider-480.webp", "nothing changes before the wait");
  assert.equal([...view.timers.values()][0].delay, IMAGE_RECOVERY_DELAY);
  root.fail(image);
  assert.equal(view.timers.size, 1, "a second error while waiting schedules nothing more");
  view.runTimers();
  assert.equal(image.getAttribute("src"), "/rider-960.webp?retry=1");
  assert.equal(image.getAttribute("srcset"), null, "the browser cannot swap to another size");
  // The retry fails too: the picture is left as it is, with no further request.
  root.fail(image);
  assert.equal(view.timers.size, 0);
  assert.equal(view.online.size, 0);
  assert.equal(image.getAttribute("src"), "/rider-960.webp?retry=1");
  stop();
  assert.equal(root.listening, 0);
});

test("an offline failure waits for the network to come back", () => {
  const image = fakeImage({ src: "/cover.webp", currentSrc: `${ORIGIN}/cover.webp` });
  const root = fakeRoot([image]);
  const view = fakeView({ onLine: false });
  watchImageRecovery(root, "img", view);
  root.fail(image);
  assert.equal(view.timers.size, 0);
  assert.equal(view.online.size, 1);
  view.goOnline();
  assert.equal(image.getAttribute("src"), "/cover.webp?retry=1");
  assert.equal(view.online.size, 0);
});

test("a picture already replaced, or a page already left, is not retried", () => {
  const image = fakeImage({ src: "/ep-05.webp", currentSrc: `${ORIGIN}/ep-05.webp` });
  const root = fakeRoot([image]);
  const view = fakeView();
  const stop = watchImageRecovery(root, "img", view);
  root.fail(image);
  // The next episode reuses the element before the wait ends.
  image.setAttribute("src", "/ep-06.webp");
  view.runTimers();
  assert.equal(image.getAttribute("src"), "/ep-06.webp");
  // The new picture keeps its own single retry.
  root.fail(image);
  view.runTimers();
  assert.equal(image.getAttribute("src"), "/ep-06.webp?retry=1");

  const other = fakeImage({ src: "/ep-07.webp", currentSrc: `${ORIGIN}/ep-07.webp` });
  root.fail(other);
  stop();
  assert.equal(view.timers.size, 0, "leaving the page cancels a waiting retry");
  assert.equal(other.getAttribute("src"), "/ep-07.webp");
});

test("only the chosen pictures recover, including one that failed before hydration", () => {
  const cover = fakeImage({
    src: "/cover.webp",
    currentSrc: `${ORIGIN}/cover.webp`,
    complete: true,
    className: "ep-hero-art",
  });
  const loaded = fakeImage({
    src: "/next.webp",
    currentSrc: `${ORIGIN}/next.webp`,
    complete: true,
    naturalWidth: 640,
    className: "ep-neighbour-art",
  });
  const glimpse = fakeImage({
    src: "/still.webp",
    currentSrc: `${ORIGIN}/still.webp`,
    className: "ep-glimpse-stage",
  });
  const lazy = fakeImage({ src: "/prev.webp", className: "ep-neighbour-art" });
  const root = fakeRoot([cover, loaded, glimpse, lazy]);
  const view = fakeView();
  watchImageRecovery(root, ".ep-hero-art img, .ep-neighbour-art img", view);
  assert.equal(view.timers.size, 1, "only the broken server-rendered cover is picked up");
  root.fail(glimpse);
  assert.equal(view.timers.size, 1);
  view.runTimers();
  assert.equal(cover.getAttribute("src"), "/cover.webp?retry=1");
  assert.equal(loaded.getAttribute("src"), "/next.webp");
  assert.equal(glimpse.getAttribute("src"), "/still.webp");
});

test("the dossier, episode and exhibition pictures are under recovery", () => {
  const rider = read("src/components/world/rider-page.tsx");
  assert.match(rider, /useImageRecovery\(pageRef\)/);
  assert.match(rider, /<main\s+ref=\{pageRef\}\s+className="manager-page rider-dossier-page/);
  const episode = read("src/components/world/episode-page.tsx");
  assert.match(episode, /useImageRecovery\(mainRef, "\.ep-hero-art img, \.ep-neighbour-art img"\)/);
  const shelf = read("src/components/exhibition/exhibition-artwork-browser.tsx");
  assert.match(shelf, /useImageRecovery\(shelfRef\)/);
  assert.match(shelf, /ref=\{shelfRef\}\s+className="exhibition-shelf"/);
  const exhibit = read("src/components/final-stage/royal-exhibit.tsx");
  assert.match(exhibit, /useImageRecovery\(lensesRef\)/);
  assert.match(exhibit, /ref=\{lensesRef\}\s+className=\{compare \? "rr-exhibit-lenses/);
  // The original in the exhibition room keeps its own message and button.
  const room = read("src/routes/exhibition.tsx");
  assert.doesNotMatch(room, /useImageRecovery/);
});
