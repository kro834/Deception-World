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
  const listeners = new Map(["online", "focus", "pageshow"].map((type) => [type, new Set()]));
  const visibility = new Set();
  let id = 0;
  return {
    navigator: { onLine },
    location: { origin: ORIGIN },
    document: {
      hidden: false,
      addEventListener(type, listener) {
        assert.equal(type, "visibilitychange");
        visibility.add(listener);
      },
      removeEventListener(type, listener) {
        assert.equal(type, "visibilitychange");
        visibility.delete(listener);
      },
    },
    timers,
    online: listeners.get("online"),
    listenerCounts: () => [...listeners.values(), visibility].map((registered) => registered.size),
    setTimeout(callback, delay) {
      timers.set(++id, { callback, delay });
      return id;
    },
    clearTimeout: (timer) => timers.delete(timer),
    addEventListener: (type, listener) => listeners.get(type).add(listener),
    removeEventListener: (type, listener) => listeners.get(type).delete(listener),
    runTimers() {
      for (const [timer, { callback }] of [...timers]) {
        timers.delete(timer);
        callback();
      }
    },
    dispatch(type) {
      const registered = type === "visibilitychange" ? visibility : listeners.get(type);
      for (const listener of [...registered]) listener();
    },
    goOnline() {
      this.navigator.onLine = true;
      this.dispatch("online");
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

test("offline retries release removed frames before reconnecting, preserving newly attached ones", () => {
  const view = fakeView({ onLine: false });
  const root = fakeRoot();
  let active = false;
  let notify;
  class Observer {
    constructor(callback) {
      notify = callback;
    }
    observe(target, options) {
      assert.equal(target, root);
      assert.deepEqual(options, { childList: true, subtree: true });
      active = true;
    }
    disconnect() {
      active = false;
    }
  }
  root.ownerDocument = { defaultView: { MutationObserver: Observer } };
  const cleanup = watchImageRecovery(root, "img", view);
  assert.equal(active, false, "a healthy page has no extra observer");
  const current = fakeImage({ src: "/now.webp" });
  root.fail(current);
  for (let i = 0; i < 10; i++) {
    const previous = fakeImage({ src: "/old.webp" });
    root.fail(previous);
    assert.equal(active, true);
    previous.isConnected = false;
    notify([{ removedNodes: [previous] }]);
    assert.equal(view.online.size, 1, "only the visible picture waits for connectivity");
  }
  notify([{ removedNodes: [current] }]);
  assert.equal(view.online.size, 1, "a moved picture still belongs to the live document");
  view.goOnline();
  assert.equal(current.getAttribute("src"), "/now.webp?retry=1");
  assert.equal(active, false);
  assert.equal(view.online.size, 0);
  view.navigator.onLine = false;
  root.fail(fakeImage({ src: "/next.webp" }));
  assert.equal(active, true);
  cleanup();
  assert.equal(active, false);
  assert.equal(view.online.size, 0);
});

for (const signal of ["focus", "pageshow", "visibilitychange"]) {
  test(`a visible page can recover through ${signal} after missing online`, () => {
    const image = fakeImage({ src: "/cover.webp", complete: true });
    const root = fakeRoot([image]);
    const view = fakeView({ onLine: false });
    const stop = watchImageRecovery(root, "img", view);
    view.dispatch(signal);
    assert.equal(image.getAttribute("src"), "/cover.webp", "still offline");

    view.navigator.onLine = true;
    view.document.hidden = true;
    view.dispatch(signal);
    assert.equal(image.getAttribute("src"), "/cover.webp", "still hidden");

    view.document.hidden = false;
    view.dispatch(signal);
    assert.equal(image.getAttribute("src"), "/cover.webp?retry=1");
    assert.deepEqual(view.listenerCounts(), [0, 0, 0, 0]);
    stop();
  });
}

test("offline images share one set of listeners and only the current broken image retries", () => {
  const broken = fakeImage({ src: "/cover.webp" });
  const replaced = fakeImage({ src: "/old.webp" });
  const recovered = fakeImage({ src: "/recovered.webp", srcset: "/recovered-720.webp 720w" });
  const detached = fakeImage({ src: "/detached.webp" });
  broken.setAttribute("alt", "公式話の表紙");
  const root = fakeRoot();
  const view = fakeView({ onLine: false });
  const stop = watchImageRecovery(root, "img", view);
  for (const image of [broken, replaced, recovered, detached]) root.fail(image);
  assert.deepEqual(view.listenerCounts(), [1, 1, 1, 1]);

  replaced.setAttribute("src", "/new.webp");
  replaced.currentSrc = ORIGIN + "/old.webp";
  recovered.naturalWidth = 720;
  detached.isConnected = false;
  view.goOnline();
  assert.equal(broken.getAttribute("src"), "/cover.webp?retry=1");
  assert.equal(broken.getAttribute("alt"), "公式話の表紙");
  assert.equal(replaced.getAttribute("src"), "/new.webp");
  assert.equal(recovered.getAttribute("srcset"), "/recovered-720.webp 720w");
  assert.equal(detached.getAttribute("src"), "/detached.webp");

  root.fail(broken);
  view.dispatch("pageshow");
  assert.equal(broken.getAttribute("src"), "/cover.webp?retry=1");
  assert.equal(view.timers.size, 0);
  assert.deepEqual(view.listenerCounts(), [0, 0, 0, 0]);
  stop();
});

test("leaving the page releases offline waits as well as delayed retries", () => {
  const offline = fakeImage({ src: "/offline.webp" });
  const delayed = fakeImage({ src: "/delayed.webp" });
  const root = fakeRoot();
  const view = fakeView({ onLine: false });
  const stop = watchImageRecovery(root, "img", view);
  root.fail(offline);
  view.navigator.onLine = true;
  root.fail(delayed);
  assert.equal(view.timers.size, 1);
  assert.deepEqual(view.listenerCounts(), [1, 1, 1, 1]);

  stop();
  assert.equal(root.listening, 0);
  assert.deepEqual(view.listenerCounts(), [0, 0, 0, 0]);
  assert.equal(view.timers.size, 0);
  view.dispatch("visibilitychange");
  view.runTimers();
  assert.equal(offline.getAttribute("src"), "/offline.webp");
  assert.equal(delayed.getAttribute("src"), "/delayed.webp");
});

test("a new responsive choice cancels the smaller candidate's stale retry", () => {
  const srcset = "/small.webp 360w, /large.webp 720w";
  for (const state of ["loading", "ready", "failed"]) {
    const image = fakeImage({
      src: "/fallback.webp",
      srcset,
      currentSrc: `${ORIGIN}/small.webp`,
      complete: true,
    });
    const root = fakeRoot([image]);
    const view = fakeView();
    const stop = watchImageRecovery(root, "img", view);
    assert.equal(view.timers.size, 1);
    // During the new fetch currentSrc may still point at the failed file.
    if (state === "loading") image.complete = false;
    else image.currentSrc = `${ORIGIN}/large.webp`;
    if (state === "ready") image.naturalWidth = 720;
    if (state === "failed") root.fail(image);
    view.runTimers();
    if (state === "failed") {
      assert.equal(image.getAttribute("src"), "/large.webp?retry=1");
      assert.equal(image.getAttribute("srcset"), null);
    } else {
      assert.equal(image.getAttribute("src"), "/fallback.webp", state);
      assert.equal(image.getAttribute("srcset"), srcset, state);
    }
    if (state === "loading") {
      // Wait for the replacement without making a request for the old URL.
      assert.equal(view.timers.size, 1);
      image.complete = true;
      image.naturalWidth = 720;
      image.currentSrc = `${ORIGIN}/large.webp`;
      view.runTimers();
      assert.equal(image.getAttribute("src"), "/fallback.webp");
      assert.equal(image.getAttribute("srcset"), srcset);
    }
    assert.equal(view.timers.size, 0);
    stop();
  }
});

test("a replacement image failing during the original wait gets its own one retry", () => {
  for (const onLine of [true, false]) {
    const image = fakeImage({ src: "/first.webp" });
    const root = fakeRoot();
    const view = fakeView({ onLine });
    const stop = watchImageRecovery(root, "img", view);
    root.fail(image);
    image.setAttribute("src", "/second.webp");
    root.fail(image);
    assert.equal(view.timers.size + view.online.size, 1);
    if (onLine) view.runTimers();
    else view.goOnline();
    assert.equal(image.getAttribute("src"), "/second.webp?retry=1");
    root.fail(image);
    assert.equal(view.timers.size + view.online.size, 0);
    stop();
  }
});

test("a resize can leave a new broken candidate without a second error event", () => {
  for (const onLine of [true, false]) {
    const image = fakeImage({
      src: "/portrait.jpeg",
      srcset: "/small.webp 360w, /large.webp 720w",
      currentSrc: `${ORIGIN}/small.webp`,
      complete: true,
    });
    const root = fakeRoot([image]);
    const view = fakeView({ onLine });
    const stop = watchImageRecovery(root, "img", view);
    // Chromium finishes the replacement request without another error here.
    image.currentSrc = `${ORIGIN}/large.webp`;
    if (onLine) view.runTimers();
    else view.goOnline();
    assert.equal(image.getAttribute("src"), "/large.webp?retry=1");
    assert.equal(image.getAttribute("srcset"), null);
    root.fail(image);
    assert.equal(view.timers.size + view.online.size, 0);
    stop();
  }
});

test("a changed source set or an empty currentSrc is not a failed resize", () => {
  for (const attr of ["src", "srcset", "currentSrc"]) {
    const image = fakeImage({
      src: "/portrait.jpeg",
      srcset: "/small.webp 360w, /large.webp 720w",
      currentSrc: `${ORIGIN}/small.webp`,
      complete: true,
    });
    const root = fakeRoot([image]);
    const view = fakeView();
    const stop = watchImageRecovery(root, "img", view);
    if (attr === "src") image.setAttribute("src", "/different.jpeg");
    if (attr === "srcset") image.setAttribute("srcset", "/different.webp 360w");
    image.currentSrc = attr === "currentSrc" ? "" : `${ORIGIN}/different.webp`;
    view.runTimers();
    assert.equal(image.getAttribute("src"), attr === "src" ? "/different.jpeg" : "/portrait.jpeg");
    assert.ok(image.getAttribute("srcset"));
    assert.equal(view.timers.size + view.online.size, 0);
    stop();
  }
});

test("a slow resize can finish silently after the retry delay, even across reconnect", () => {
  for (const result of ["failed", "ready", "offline", "new-error", "replaced", "detached", "stalled"]) {
    const image = fakeImage({
      src: "/portrait.jpeg",
      srcset: "/small.webp 360w, /large.webp 720w, /largest.webp 960w",
      currentSrc: `${ORIGIN}/small.webp`,
      complete: true,
    });
    const root = fakeRoot([image]);
    const view = fakeView();
    const stop = watchImageRecovery(root, "img", view);
    image.complete = false;
    image.currentSrc = "";
    view.runTimers();
    assert.equal(view.timers.size, 1, result);
    assert.equal(image.getAttribute("src"), "/portrait.jpeg");
    if (result === "detached") {
      stop();
      assert.equal(view.timers.size, 0);
    }
    if (result === "offline") {
      view.navigator.onLine = false;
      view.runTimers();
      assert.equal(view.online.size, 1);
      assert.equal(view.timers.size, 0);
    }
    if (result !== "stalled") {
      image.currentSrc = `${ORIGIN}/large.webp`;
      image.complete = true;
    }
    if (result === "ready") image.naturalWidth = 720;
    if (result === "replaced") image.setAttribute("src", "/replacement.jpeg");
    if (result === "new-error") {
      image.currentSrc = `${ORIGIN}/largest.webp`;
      root.fail(image);
      assert.equal(view.timers.size, 1);
    }
    if (result === "offline") {
      view.navigator.onLine = true;
      view.goOnline();
    }
    for (let i = 0; i < 10; i++) view.runTimers();
    assert.equal(view.timers.size + view.online.size, 0, result);
    const expected = {
      failed: "/large.webp?retry=1",
      offline: "/large.webp?retry=1",
      "new-error": "/largest.webp?retry=1",
      replaced: "/replacement.jpeg",
    };
    assert.equal(image.getAttribute("src"), expected[result] ?? "/portrait.jpeg", result);
    if (image.getAttribute("src").includes("retry=")) {
      root.fail(image);
      assert.equal(view.timers.size, 0);
    } else assert.ok(image.getAttribute("srcset"));
    stop();
  }
});

test("a connection lost during the delay postpones the one retry until reconnect", () => {
  const image = fakeImage({ src: "/cover.webp" });
  const root = fakeRoot();
  const view = fakeView();
  const stop = watchImageRecovery(root, "img", view);
  root.fail(image);
  view.navigator.onLine = false;
  view.runTimers();
  assert.equal(image.getAttribute("src"), "/cover.webp");
  assert.equal(view.timers.size, 0);
  assert.equal(view.online.size, 1);
  view.navigator.onLine = true;
  view.goOnline();
  assert.equal(image.getAttribute("src"), "/cover.webp?retry=1");
  assert.equal(view.online.size, 0);
  stop();
});

test("a connection lost after a slide changes does not retain its obsolete retry", () => {
  for (const change of ["removed", "reused", "recovered"]) {
    const image = fakeImage({ src: "/first.webp", complete: true });
    const root = fakeRoot([image]);
    const view = fakeView();
    const stop = watchImageRecovery(root, "img", view);
    assert.equal(view.timers.size, 1);
    // The slide changes before offline cleanup starts observing removals.
    if (change === "removed") image.isConnected = false;
    if (change === "reused") image.setAttribute("src", "/second.webp");
    if (change === "recovered") image.naturalWidth = 720;
    view.navigator.onLine = false;
    view.runTimers();
    assert.deepEqual(view.listenerCounts(), [0, 0, 0, 0], change);
    assert.equal(view.timers.size, 0);
    view.goOnline();
    assert.equal(image.getAttribute("src"), change === "reused" ? "/second.webp" : "/first.webp");
    stop();
  }
});

test("a picture that already recovered on its own is left responsive", () => {
  const image = fakeImage({ src: "/cover.webp", srcset: "/cover.webp 480w" });
  const root = fakeRoot();
  const view = fakeView();
  const stop = watchImageRecovery(root, "img", view);
  root.fail(image);
  image.complete = true;
  image.naturalWidth = 480;
  view.runTimers();
  assert.equal(image.getAttribute("src"), "/cover.webp");
  assert.equal(image.getAttribute("srcset"), "/cover.webp 480w");
  stop();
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
  assert.match(episode, /useImageRecovery\(mainRef, "\.ep-hero-art img, \.ep-neighbour-art img, \.ep-glimpse img"\)/);
  const shelf = read("src/components/exhibition/exhibition-artwork-browser.tsx");
  assert.match(shelf, /useImageRecovery\(shelfRef\)/);
  assert.match(shelf, /ref=\{shelfRef\}\s+className="exhibition-shelf"/);
  const finalStage = read("src/components/final-stage/final-stage.tsx");
  assert.match(finalStage, /useLayoutEffect\(\(\) => \{\s*const region = royalArmourRef\.current;\s*if \(!royalOpen \|\| !region\) return;\s*return watchImageRecovery\(region, "img", window\);\s*\}, \[royalOpen\]\)/);
  assert.match(finalStage, /useEffect\(\(\) => \{\s*if \(!royalOpen\) return;\s*return watchRemovedImages\(royalArmourRef\.current\);\s*\}, \[royalOpen\]\)/);
  assert.match(finalStage, /ref=\{royalArmourRef\}\s+id="fst-royal-armour"[^>]*>\s*<SubHeading[^>]*>\s*\{royalOpen && \(\s*<RoyalExhibitLoader/);
  const exhibit = read("src/components/final-stage/royal-exhibit.tsx");
  assert.doesNotMatch(exhibit, /(?:use|watch)ImageRecovery\s*\(/, "the exhibit region already covers its lenses");
  // The original in the exhibition room keeps its own message and button.
  const room = read("src/routes/exhibition.tsx");
  assert.doesNotMatch(room, /useImageRecovery/);
});

test("an eager responsive image already changing size at hydration can fail silently", () => {
  for (const outcome of ["broken", "healthy", "removed", "swapped", "empty", "lazy", "slow", "error"]) {
    const image = fakeImage({ src: "/original.jpeg", srcset: "/small.webp 360w, /large.webp 720w" });
    image.setAttribute("loading", outcome === "lazy" ? "lazy" : "eager");
    const root = fakeRoot([image]);
    const view = fakeView();
    const stop = watchImageRecovery(root, "img", view);
    assert.equal(view.timers.size, outcome === "lazy" ? 0 : 1, outcome);
    view.runTimers();
    assert.equal(image.getAttribute("src"), "/original.jpeg", "leave an unfinished request alone");
    image.currentSrc = outcome === "empty" ? "" : ORIGIN + "/large.webp";
    image.complete = outcome !== "slow";
    if (outcome === "healthy") image.naturalWidth = 720;
    if (outcome === "removed") image.isConnected = false;
    if (outcome === "swapped") image.setAttribute("srcset", "/other.webp 960w");
    if (outcome === "error") root.fail(image);
    for (let tick = 0; tick < 10; tick++) view.runTimers();
    const retry = outcome === "broken" || outcome === "error";
    assert.equal(image.getAttribute("src"), retry ? "/large.webp?retry=1" : "/original.jpeg", outcome);
    assert.equal(Boolean(image.getAttribute("srcset")), !retry);
    assert.equal(view.timers.size, 0);
    if (retry) {
      root.fail(image);
      assert.equal(view.timers.size, 0, "never enter a retry loop");
    }
    stop();
  }
});
