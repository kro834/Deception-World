import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { createHeadInjector } from "./grok-pwa-shared.mjs";
import { STYLESHEET_RECOVERY_SCRIPT } from "../src/lib/stylesheet-recovery.js";

const origin = "https://example.test";
const builtSheet = `${origin}/assets/styles-inner-interface-B9rDSnk0.css`;

/* A stylesheet that never answers must not keep the page blank. These tests
   run the exact head script against a document whose sheets settle by hand. */
function head(...hrefs) {
  let now = 0;
  let timer = null;
  const capture = { load: new Set(), error: new Set() };
  const headElement = {};
  const links = [];
  const makeLink = (href, media = "") => {
    const own = { load: [], error: [] };
    const link = {
      rel: "stylesheet",
      href,
      media,
      sheet: null,
      parentNode: headElement,
      get isConnected() { return links.includes(link); },
      addEventListener: (type, listener) => own[type].push(listener),
      removeEventListener(type, listener) {
        own[type] = own[type].filter((candidate) => candidate !== listener);
      },
      cloneNode: () => makeLink(link.href, link.media),
      after: (copy) => links.splice(links.indexOf(link) + 1, 0, copy),
      remove() {
        const index = links.indexOf(link);
        if (index !== -1) links.splice(index, 1);
      },
      settle(type = "load") {
        if (type === "load" && link.rel === "stylesheet") link.sheet = {};
        for (const listener of [...capture[type]]) listener({ type, target: link });
        for (const listener of own[type].splice(0)) listener({ type, target: link });
      },
    };
    return link;
  };
  links.push(...hrefs.map((href) => makeLink(href)));
  let removed = 0;
  let parsed = null;
  const document = {
    head: headElement,
    currentScript: { remove: () => removed++ },
    querySelectorAll: () => links.filter((link) => link.rel === "stylesheet"),
    addEventListener(type, listener, options) {
      if (type === "DOMContentLoaded") {
        parsed = listener;
        return;
      }
      // Resource events do not bubble: only capture sees them.
      assert.equal(options, true);
      capture[type].add(listener);
    },
    removeEventListener: (type, listener) => capture[type].delete(listener),
  };
  const window = {
    document,
    location: { origin },
    navigator: { onLine: true },
    setTimeout: (callback, delay) => ((timer = { callback, at: now + delay, delay }), timer),
    clearTimeout: (id) => {
      if (timer === id) timer = null;
    },
  };
  runInNewContext(STYLESHEET_RECOVERY_SCRIPT, { window, Date: { now: () => now } });
  return {
    links,
    navigator: window.navigator,
    removed: () => removed,
    hrefs: () => links.map((link) => link.href),
    delay: () => timer?.delay,
    pass(ms) {
      now += ms;
      while (timer && timer.at <= now) {
        const due = timer;
        timer = null;
        due.callback();
      }
    },
    parsed: () => parsed(),
    listeners: () => capture.load.size + capture.error.size,
  };
}

test("sheets that arrive, or fail, are left alone and the watch ends with the parser", () => {
  const page = head("/a.css", "/b.css");
  assert.equal(page.removed(), 1, "React never meets the script");
  page.links[0].settle();
  page.links[1].settle("error");
  page.pass(60_000);
  assert.deepEqual(page.hrefs(), ["/a.css", "/b.css"]);
  assert.ok(page.links.every((link) => link.media === ""));
  page.parsed();
  assert.equal(page.delay(), undefined);
  assert.equal(page.listeners(), 0);
});

test("a failed initial built sheet gets one non-blocking retry in its original cascade position", () => {
  const page = head("/a.css", builtSheet, "/c.css");
  const failed = page.links[1];
  failed.media = "screen and (min-width: 380px)";
  failed.sheet = {}; // Some browsers expose an empty sheet for an HTTP error.
  failed.settle("error");
  assert.deepEqual(page.hrefs(), ["/a.css", builtSheet, `${builtSheet}?retry=1`, "/c.css"]);
  const copy = page.links[2];
  assert.equal(failed.media, "screen and (min-width: 380px)");
  assert.equal(copy.rel, "preload", "a pending retry cannot hold the page");
  assert.equal(copy.as, "style");
  assert.equal(page.delay(), 12_000, "other pending sheets keep their original first wait");
  page.parsed();
  copy.settle();
  assert.equal(copy.rel, "stylesheet", "returned styles still apply after the parser finishes");
  assert.equal(copy.media, failed.media);
  assert.equal(page.listeners(), 0);
});

test("explicit failures do not retry other origins, body sheets or a failed retry", () => {
  const page = head(
    builtSheet,
    builtSheet.replace(origin, "https://other.test"),
    `${builtSheet}?retry=1`,
    `${builtSheet}#part`,
    `${origin}/archive.css`,
    `${origin}/assets/styles-body-A1b2C3d4.css`,
  );
  const start = [...page.links];
  start.at(-1).parentNode = {};
  for (const link of start) link.settle("error");
  const copy = page.links[1];
  assert.equal(copy.href, `${builtSheet}?retry=1`);
  copy.settle("error");
  assert.equal(copy.rel, "preload");
  page.pass(60_000);
  assert.deepEqual(page.links, [start[0], copy, ...start.slice(1)]);
});

test("if the original fails after the stalled retry starts, its pending copy stops blocking", () => {
  const page = head(builtSheet);
  page.pass(12_000);
  const [original, copy] = page.links;
  assert.equal(copy.media, "");
  original.settle("error");
  assert.equal(copy.rel, "preload", "the one pending retry cannot hold paint or load");
  assert.equal(copy.media, "", "a pending preload retains the intended media");
  page.parsed();
  copy.settle();
  assert.equal(copy.rel, "stylesheet");
  copy.settle();
  assert.equal(copy.media, "");
  assert.equal(page.links.length, 2);
});

test("a terminal error after the parser, including WebKit's non-null error sheet, retries once without restarting the watcher", () => {
  const page = head(builtSheet);
  const [original] = page.links;
  original.sheet = {};
  page.parsed();
  assert.equal(page.listeners(), 0);
  original.settle("error");
  const copy = page.links[1];
  assert.equal(copy?.href, `${builtSheet}?retry=1`);
  original.settle("error");
  copy.settle();
  assert.equal(copy.rel, "stylesheet");
  assert.equal(page.links.length, 2);
  assert.equal(page.delay(), undefined);
});

test("document-ready handoff leaves settled or repurposed initial links alone", () => {
  for (const disposition of ["success", "moved", "changed-address"]) {
    const page = head(builtSheet);
    const [original] = page.links;
    page.parsed();
    if (disposition === "success") original.settle();
    if (disposition === "moved") original.parentNode = {};
    if (disposition === "changed-address") original.href = builtSheet.replace("inner", "other");
    original.settle("error");
    assert.equal(page.links.length, 1, disposition);
    assert.equal(page.delay(), undefined, disposition);
  }
});

test("an offline explicit error does not spend its one request while disconnected", () => {
  const page = head(builtSheet);
  page.navigator.onLine = false;
  page.links[0].settle("error");
  page.pass(60_000);
  assert.deepEqual(page.hrefs(), [builtSheet]);
});

test("a sheet that never answers is asked for once more, in its own place, and the copy frees the page", () => {
  const page = head("/a.css", "/b.css?v=1", "/c.css");
  page.links[0].settle();
  page.links[2].settle();
  page.pass(11_999);
  assert.equal(page.links.length, 3, "not before the line has been quiet for 12 s");
  page.pass(1);
  assert.deepEqual(page.hrefs(), ["/a.css", "/b.css?v=1", "/b.css?v=1&retry=1", "/c.css"]);
  const [, stalled, copy] = page.links;
  assert.equal(stalled.media, "", "still holding the paint: the styles may be a moment away");
  assert.equal(copy.rel, "preload");
  assert.equal(copy.as, "style");
  copy.settle();
  assert.equal(copy.rel, "stylesheet");
  assert.equal(stalled.media, "", "the copy still has to apply");
  copy.settle();
  assert.equal(stalled.media, "not all");
  stalled.settle();
  assert.equal(stalled.media, "", "a late original counts again, in the same place");
  page.pass(60_000);
  assert.equal(page.links.length, 4, "never a third request");
});

test("an original sheet that arrives first removes its pending retry", () => {
  const page = head("/a.css", "/b.css", "/c.css");
  const [first, original, last] = page.links;
  first.settle();
  last.settle();
  page.pass(12_000);
  assert.deepEqual(page.hrefs(), ["/a.css", "/b.css", "/b.css?retry=1", "/c.css"]);
  const pending = page.links[2];
  original.settle();
  pending.settle(); // A detached, already-queued preload event cannot promote the copy.
  assert.equal(pending.rel, "preload");
  assert.deepEqual(page.hrefs(), ["/a.css", "/b.css", "/c.css"]);
  assert.equal(original.media, "");
  page.pass(60_000);
  assert.equal(page.links.length, 3, "a successful original never needs another retry");
});

test("if the second request brings nothing either, the page is shown and a late sheet still applies", () => {
  const page = head("/a.css", "/b.css");
  page.links[0].settle();
  page.pass(12_000);
  const [, stalled] = page.links;
  assert.equal(page.delay(), 15_000, "time for Chromium to replace a dead connection");
  const copy = page.links[2];
  page.pass(14_999);
  assert.equal(stalled.media, "");
  page.pass(1);
  assert.equal(stalled.media, "not all");
  assert.equal(copy.rel, "preload", "the pending copy cannot hold the first paint");
  copy.settle();
  copy.settle();
  assert.equal(copy.media, "", "whichever arrives first applies");
  assert.equal(stalled.media, "not all");
  stalled.settle();
  assert.equal(stalled.media, "");
  page.pass(60_000);
  assert.equal(page.links.length, 3);
});

test("a refused second request shows the page at once", () => {
  const page = head("/b.css");
  page.pass(12_000);
  const [stalled, copy] = page.links;
  copy.settle("error");
  assert.equal(stalled.media, "not all");
});

test("a slow line that still brings sheets is not asked twice", () => {
  const page = head("/a.css", "/b.css", "/c.css");
  page.pass(11_000);
  page.links[0].settle();
  assert.equal(page.delay(), 22_000, "twice the time everything so far has taken");
  page.pass(20_000);
  page.links[1].settle();
  page.pass(40_000);
  assert.equal(page.links.length, 3);
  page.links[2].settle();
  page.parsed();
  assert.deepEqual(page.hrefs(), ["/a.css", "/b.css", "/c.css"]);
});

test("the server puts the script ahead of the stylesheets it watches, without disturbing the rest of the head", () => {
  const viewport = '<meta name="viewport" content="width=device-width"/>';
  const sheet = '<link rel="stylesheet" href="/app.css"/>';
  const script = `<script id="stylesheet-recovery">${STYLESHEET_RECOVERY_SCRIPT}</script>`;
  const gallery = '<script id="gallery-early-artwork">print()</script>';
  const later = "<script>later()</script>";
  const injector = createHeadInjector({ site: {} });
  const html = Buffer.concat([
    ...injector.push(`<!doctype html><html><head>${viewport}${sheet}${later}${script}${gallery}</head>`),
    ...injector.push("<body>本文</body></html>"),
  ]).toString();
  const order = [viewport, gallery, script, sheet, later].map((part) => html.indexOf(part));
  assert.ok(order.every((index) => index > 0));
  assert.deepEqual(order, order.toSorted((a, b) => a - b));
  assert.equal(html.split(script).length, 2);

  const root = readFileSync(new URL("../src/routes/__root.tsx", import.meta.url), "utf8");
  assert.match(root, /import\.meta\.env\.SSR\s*\?\s*\[[^\]]*\{ id: "stylesheet-recovery", children: STYLESHEET_RECOVERY_SCRIPT \}/);
});
