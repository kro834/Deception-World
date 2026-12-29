import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const route = readFileSync(new URL("../src/routes/form-archive.tsx", import.meta.url), "utf8");
const hostStyles = readFileSync(new URL("../src/styles-form-archive.css", import.meta.url), "utf8");
const mobileStyles = readFileSync(
  new URL("../public/archive-mobile-stability.css", import.meta.url),
  "utf8",
);
const scrollStability = readFileSync(
  new URL("../public/archive-scroll-stability.js", import.meta.url),
  "utf8",
);
const packageJson = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

const embeddedArchives = [
  new URL("../public/saga-form-archive-embedded.html", import.meta.url),
  new URL("../public/realm-form-archive-embedded.html", import.meta.url),
];

test("the host reserves the bottom safe area while the phone dock is available", () => {
  assert.match(
    hostStyles,
    /@media \(max-width: 620px\) \{[^{}]*#form-archive-frame \{[^}]*height: calc\(100% - var\(--archive-toolbar-height\) - env\(safe-area-inset-bottom, 0px\)\);/,
    "the archive iframe must end above the host inset on phone widths",
  );
});

test("the app uses memory-safe embedded archives and recreates the iframe when switching", () => {
  assert.match(route, /\/saga-form-archive-embedded\.html/);
  assert.match(route, /\/realm-form-archive-embedded\.html/);
  // Owner (2026-10-21): the archives link the Zenith sheet (archive-zenith.css).
  // Owner (2026-10-22): the second Zenith pass re-versions that sheet (zenith2).
  // Owner (2026-10-22): round 2 adds archive-zenith.js and re-versions both (zenith3).
  // Owner (2026-10-22): the round-2 review re-versions the sheet (zenith4).
  // Owner (2026-10-23): the 52px touch compare pickers re-version the sheet (zenith5).
  // Owner (2026-10-23): the 16px touch compare picker text (no iOS focus zoom) re-versions the sheet (zenith6).
  // Owner (2026-10-27): the phone Zeus-button fix changed both embedded archives, so both re-version (zeus).
  // Owner (2026-11-20): 残っていた英字ラベルを削除。The archives link
  // archive-labels.css last, which re-versions both documents (labels1).
  // 2026-11-23 (ring system): both documents link archive-ring.css / .js
  // before the labels sheet, which re-versions them again (ring1).
  // 2026-11-23: bumped with the archive motion profile change (phones equal PC).
  // Both documents deliver artwork retries and fragment history restoration together.
  assert.match(route, /saga-form-archive-embedded\.html\?v=20261224-stage/);
  assert.match(route, /realm-form-archive-embedded\.html\?v=20261224-stage/);
  assert.match(route, /<iframe[\s\S]*?key=\{`\$\{archive\}:\$\{transitionGeneration\}`\}/);
  assert.doesNotMatch(route, /-standalone\.html/);
  // A history step to another form of the same archive reopens it (reopen).
  assert.match(
    route,
    /\(!loaded && !archiveLoadFailed\) \|\|\s*\(next === activeTransitionRef\.current\.archive && !reopen\)/,
  );
  assert.doesNotMatch(route, /setTimeout\(\(\) => setLoaded\(true\), 1800\)/);
  assert.match(route, /saga-archive:ready/);
});

test("archive readiness is owned by the current child frame and transition generation", () => {
  assert.match(route, /const \[clientReady, setClientReady\] = useState\(false\)/);
  assert.match(route, /useEffect\(\(\) => \{\s*setClientReady\(true\);\s*\}, \[\]\)/);
  assert.match(route, /useEffect\(\(\) => \{\s*if \(!clientReady\) return;/);
  assert.match(route, /\}, \[archive, clientReady, releaseArchive, transitionGeneration\]\)/);
  assert.match(route, /\{clientReady \? \(\s*<iframe/);
  assert.match(route, /active\.archive !== expected\.archive/);
  assert.match(route, /active\.generation !== expected\.generation/);
  assert.match(route, /frameRef\.current !== frame/);
  assert.match(route, /event\.source !== expectedWindow/);
  assert.match(route, /new MessageChannel\(\)/);
  assert.match(route, /channel\.port1\.onmessage/);
  assert.match(route, /channel \? \[channel\.port2\] : \[\]/);
  assert.match(scrollStability, /notifyReady\(event\.ports\?\.\[0\]\)/);
  assert.match(route, /fallback\.generation !== activeTransition\.generation/);
  assert.match(route, /fallback\.frame !== frame/);
  assert.match(route, /setArchiveLoadFailed\(true\);\s*}\s*}, ARCHIVE_READY_TIMEOUT_MS\)/);
  assert.match(route, /selectArchive\(archive, knownStateRef\.current, true\)/);
  assert.match(route, /inert=\{!loaded \? true : undefined\}/);
  assert.match(route, /data-archive-generation=\{transitionGeneration\}/);
  assert.match(route, /loadedFrameTransitionRef\.current = activeTransition/);
  assert.match(route, /loadedFrameTransitionRef\.current = null/);
  assert.match(route, /saga-archive:status-request/);
  assert.doesNotMatch(route, /requestAnimationFrame\(\(\) => setLoaded\(true\)\)/);
});

test("embedded archives externalize base64 images and load the mobile stability layer", () => {
  for (const file of embeddedArchives) {
    assert.ok(existsSync(file), `${file.pathname} should exist`);
    const html = readFileSync(file, "utf8");
    assert.doesNotMatch(html, /data:image\//);
    assert.match(html, /data-embedded-archive="true"/);
    assert.match(html, /data-archive-kind="(?:saga|realm)"/);
    assert.match(html, /archive-mobile-stability\.css/);
    // Both archives need the current anchor and ability table fixes even with cached CSS.
    assert.match(html, /archive-mobile-stability\.css\?v=20261229-ability-scroll/);
    assert.match(html, /archive-scroll-stability\.js\?v=20261215-history/);
    assert.equal(html.match(/archive-art-recovery\.js\?v=1/g)?.length, 1);
    assert.equal(html.match(/archive-art-recovery\.css\?v=1/g)?.length, 1);
    assert.match(html, /data-archive-ready-signal/);
    assert.match(html, /saga-archive:ready/);
    assert.ok(statSync(file).size < 1_000_000, `${file.pathname} should stay below 1 MB`);

    for (const match of html.matchAll(/\/archive-media\/([^"')\s]+)/g)) {
      assert.ok(
        existsSync(new URL(`../public/archive-media/${match[1]}`, import.meta.url)),
        `archive media ${match[1]} should exist`,
      );
    }
  }
});

function watchStalledArtwork() {
  const source = readFileSync(new URL("../public/archive-art-recovery.js", import.meta.url), "utf8");
  const setup = source.slice(source.indexOf("  const loadingHintDelay"), source.indexOf("  function start()"));
  const attributes = new Map([["src", "/archive-media/saga-art.webp"]]);
  const requests = [];
  const handlers = new Map();
  const timers = new Map();
  const button = {
    setAttribute(name, value) { this[name] = value; },
    addEventListener(type, handler) { this[type] = handler; },
    remove() {},
  };
  const surface = { append() {}, setAttribute() {}, removeAttribute() {} };
  const image = {
    currentSrc: "http://127.0.0.1:8157/archive-media/saga-art.webp",
    complete: false, naturalWidth: 0, dataset: {},
    getAttribute: (name) => attributes.get(name),
    setAttribute(name, value) { attributes.set(name, value); requests.push(value); },
    closest: () => surface,
    addEventListener: (type, handler) => handlers.set(type, handler),
    removeEventListener: (type) => handlers.delete(type),
  };
  const navigator = { onLine: true };
  const watcher = vm.runInNewContext(`${setup}\nwatchArtwork(image, surface, null, new Set());`, {
    URL, image, surface, performance: { timeOrigin: 1 }, navigator,
    document: { baseURI: "http://127.0.0.1:8157/", createElement: () => button },
    window: {
      setTimeout(callback, delay) { timers.set(delay, callback); return delay; },
      clearTimeout: (timer) => timers.delete(timer),
    },
  });
  return { watcher, requests, attributes, image, button, handlers, timers, navigator };
}

test("an archive picture stalled past its deadline retries once when the connection returns", () => {
  const { watcher, requests, attributes, image, button, handlers, timers } = watchStalledArtwork();
  watcher.reconnect(new Map());
  assert.deepEqual(requests, [], "a request within its normal wait is allowed to finish");
  timers.get(8_000)();
  assert.equal(button.hidden, false, "the original request is still pending, but retry is now offered");
  watcher.reconnect(new Map());
  assert.equal(requests.length, 1, "an online event recovers a request that never returned");
  assert.match(requests[0], /saga-art\.webp\?dw-image-retry=/);
  assert.equal(attributes.get("src"), "/archive-media/saga-art.webp");

  timers.get(8_000)();
  watcher.reconnect(new Map());
  assert.equal(requests.length, 1, "further online events will honor the single automatic retry");
  image.currentSrc = requests[0];
  image.complete = true;
  image.naturalWidth = 1200;
  handlers.get("load")();
  assert.equal(button.hidden, true, "a late recovery still clears retry UI");
});

for (const outcome of ["timeout", "error"]) {
  test(`a single early online event recovers an archive request after ${outcome}`, () => {
    const { watcher, requests, image, button, handlers, timers } = watchStalledArtwork();
    const candidates = new Map();
    watcher.reconnect(candidates);
    assert.deepEqual(requests, [], "wait for the original request");
    if (outcome === "timeout") timers.get(8_000)();
    else {
      // The lightbox may already have retried this picture from the same event.
      candidates.set(image.currentSrc, `${image.currentSrc}?dw-image-retry=lightbox`);
      image.complete = true;
      handlers.get("error")();
    }
    assert.equal(requests.length, 1, `no second online event is needed after ${outcome}`);
    assert.equal(requests[0], candidates.get(image.currentSrc), "both views share one retry URL");
    assert.equal(button["aria-disabled"], "true");
    button.click();
    watcher.reconnect(new Map());
    assert.equal(requests.length, 1, "the automatic retry is already in progress");
    timers.get(8_000)();
    assert.equal(button["aria-disabled"], "false");
    button.click();
    assert.equal(requests.length, 2, "a manual retry remains available");
    assert.notEqual(requests[0], requests[1]);
  });
}

test("a detail still waiting across two reconnects uses the newly opened lightbox's retry", () => {
  const detail = watchStalledArtwork();
  const first = new Map();
  detail.watcher.reconnect(first);
  const lightbox = watchStalledArtwork();
  const latest = new Map();
  for (const view of [detail, lightbox]) {
    view.navigator.onLine = false;
    view.watcher.updateAvailability();
    view.navigator.onLine = true;
    view.watcher.reconnect(latest);
  }
  lightbox.timers.get(8_000)();
  detail.image.complete = true;
  detail.handlers.get("error")();
  assert.equal(first.size, 0, "do not allocate a second candidate from the old notification");
  assert.equal(latest.size, 1);
  assert.deepEqual(detail.requests, [latest.get(detail.image.currentSrc)]);
  assert.deepEqual(lightbox.requests, detail.requests);
});

test("a second notification keeps a shared URL already issued to the other view", () => {
  const detail = watchStalledArtwork();
  const lightbox = watchStalledArtwork();
  const first = new Map();
  detail.watcher.reconnect(first);
  lightbox.watcher.reconnect(first);
  lightbox.timers.get(8_000)();
  const later = new Map();
  detail.watcher.reconnect(later);
  lightbox.watcher.reconnect(later);
  detail.timers.get(8_000)();
  assert.equal(first.size, 1);
  assert.equal(later.size, 0);
  assert.deepEqual(detail.requests, lightbox.requests);
});

test("a stale online notification leaves the archive retry for the real reconnection", () => {
  const { watcher, requests, image, handlers, navigator } = watchStalledArtwork();
  navigator.onLine = false;
  image.complete = true;
  handlers.get("error")();
  watcher.reconnect(new Map());
  assert.equal(requests.length, 0, "the network is no longer available");
  navigator.onLine = true;
  watcher.reconnect(new Map());
  assert.equal(requests.length, 1);
});

test("early reconnection cannot retry resolved, abandoned or newly offline artwork", () => {
  for (const outcome of ["loaded", "switched", "offline"]) {
    const { watcher, requests, image, handlers, timers, navigator } = watchStalledArtwork();
    const deadline = timers.get(8_000);
    watcher.reconnect(new Map());
    if (outcome === "loaded") {
      image.complete = true;
      image.naturalWidth = 1200;
      handlers.get("load")();
    } else if (outcome === "switched") watcher.dispose();
    else navigator.onLine = false;
    deadline();
    assert.deepEqual(requests, [], outcome);
    if (outcome === "offline") {
      navigator.onLine = true;
      watcher.reconnect(new Map());
      assert.equal(requests.length, 1, "the retry budget is still available on reconnection");
    }
  }
});

test("coarse-pointer devices trim continuous GPU effects without removing interactions", () => {
  assert.match(mobileStyles, /@media \(any-pointer: coarse\)/);
  assert.match(mobileStyles, /content-visibility: auto/);
  assert.match(mobileStyles, /\.v6s-fx-orbit/);
  assert.match(mobileStyles, /\.archive-nav \{\s*transform: none !important/);
  assert.doesNotMatch(mobileStyles, /translateY\(64px\)/);
  assert.doesNotMatch(mobileStyles, /pointer-events:\s*none/);
});

test("embedded archives use one root scroller and recover stale locks throughout the session", () => {
  assert.match(mobileStyles, /touch-action: pan-y/);
  assert.match(
    mobileStyles,
    /:is\(#edition-panel-saga, #edition-panel-realm\) > \.edition-body \{[\s\S]*?overflow: visible !important/,
  );
  assert.match(
    mobileStyles,
    /data-archive-kind="realm"\]:has\([\s\S]*?#realm--saga-forms-performance-v5\.is-selector-sheet-open[\s\S]*?\[id\$="form-selector"\]\[aria-modal="true"\][\s\S]*?\)/,
  );
  assert.match(mobileStyles, /data-archive-kind="saga"[\s\S]*?overflow-y: scroll/);
  assert.match(mobileStyles, /data-archive-kind="realm"[\s\S]*?overflow-y: scroll/);
  assert.match(
    mobileStyles,
    /\.compare-chip-slider[\s\S]*?touch-action: pan-x pan-y pinch-zoom !important/,
  );
  assert.match(mobileStyles, /\.archive-hero,[\s\S]*?\.hero-grid,[\s\S]*?min-width: 0/);
  assert.match(
    mobileStyles,
    /\.archive-hero \{\s*grid-template-columns: minmax\(0, 1fr\) !important/,
  );
  assert.match(route, /scrolling="yes"/);
  assert.match(scrollStability, /releaseStaleScrollLock/);
  assert.match(scrollStability, /forceResetTransientUi/);
  assert.match(scrollStability, /isActiveArchiveRoot/);
  assert.match(scrollStability, /archiveKind === "realm"/);
  assert.match(scrollStability, /new MutationObserver/);
  assert.match(scrollStability, /pointercancel/);
  assert.match(scrollStability, /touchcancel/);
  assert.match(scrollStability, /is-selector-sheet-closing[\s\S]*?420/);
  assert.match(scrollStability, /document\.documentElement\.style\.removeProperty\(property\)/);
  assert.match(
    scrollStability,
    /classList\.remove\("is-selector-sheet-open", "is-selector-sheet-closing"\)/,
  );
  assert.match(scrollStability, /scrim instanceof HTMLElement\) scrim\.hidden = true/);
  assert.match(route, /contentWindow\?\.postMessage\([\s\S]*?saga-archive:close-transients/);
  assert.match(scrollStability, /saga-archive:ready/);
});

test("production builds regenerate embedded archives and expose the public release probe", () => {
  assert.equal(packageJson.scripts["archive:embed"], "node scripts/build-embedded-archives.mjs");
  assert.equal(
    packageJson.scripts.prebuild,
    "node scripts/build-phrase-terms.mjs && npm run archive:embed && node scripts/build-release-identity.mjs",
  );
  assert.equal(packageJson.scripts["verify:public"], "node scripts/verify-public-deployment.mjs");
});
