// Leaving a page while its pictures are still downloading must release the page (audit #31 for every
// route; src/lib/release-pending-images.js, routes/__root.tsx ReleaseRemovedPages). A picture whose
// request is in flight stays alive as a pending activity and holds the whole removed page, so on a
// slow or stalled connection every visit's page stayed in memory (2026-11-29: leaving /riders/saga
// kept 2182 nodes, /dream-chapter 13679). Per route: every image request is held pending, the World
// is loaded, the route is entered by the router, scrolled a little (lazy pictures ask), left for the
// World, then a forced GC and a heap snapshot count the detached DOM nodes still reachable. (The World is
// entered from the library and left for it.)
// 2026-11-30: the shared scroll-suit engine (Illusionculum, Meta Unitas, Far From, Rexonance) went on asking for
// pictures after its page had left, and /exhibition's three.js studio left module-wide textures with a dispose
// listener holding its WebGL context; both are covered below (a route followed by ":normal" is left with no
// picture held, to prove a leak that needs no slow network; ":link" also enters it through the library's own
// link, so the route's entry call plays).
//   BASE_URL=http://127.0.0.1:<port> PW_BROWSER_CHANNEL=chrome node scripts/verify-leave-releases-pictures.mjs [route[:normal|:link] ...]
// 2026-12-17, PW_ENGINE=webkit: WebKit keeps every element that is removed while its animation runs on a scroll
// or view timeline (some 460 animations with their elements a visit of /world, counted with macOS `heap`: their
// JS wrappers are collected). A page must be back on the document's own timeline when React takes it out
// (releaseScrollTimelines).
import assert from "node:assert/strict";
import { chromium, devices, webkit } from "playwright";
import { detachedDOMReport } from "./heap-retainers.mjs";

const base = process.env.BASE_URL ?? "http://127.0.0.1:8082";
const ROUTES = process.argv.slice(2).length
  ? process.argv.slice(2)
  : [
      "/library",
      "/riders/saga",
      "/managers/zeus",
      "/gallery",
      "/search",
      "/dream-chapter",
      "/extreme-saga",
      "/illusionculum-saga",
      "/meta-unitas-saga",
      "/far-from-saga",
      "/rexonance-saga",
      "/exhibition:normal",
      // 2026-12-04: the command deck. Its first visit builds the deck twice and the thrown-away copy
      // (never inserted) was held by its <img srcset> viewport listeners and pending pictures (275).
      "/",
      // 2026-12-17: the World itself, entered from the library by a reader who scrolls on. Its annex
      // chapters were built up to six times on that arrival and every thrown-away copy stayed
      // (1,645-31,071 nodes, four runs of four).
      "/world:normal",
      // 2026-12-17: FAR FROM's entry call set React state at its end, while the rendered page waited for its
      // stylesheets: the page was built twice on every first entry and the first copy stayed (5,200 nodes).
      "/far-from-saga:link",
    ];
// A released page leaves a few nodes of the World's own swap; a retained one leaves hundreds.
const LIMIT = Number(process.env.DETACHED_LIMIT ?? 120);
// What must be on the page before it is left, or the check would pass on a page that never started its
// engine (the exhibition's WebGL studio did not render under GPU contention in a first run).
const READY = { "/exhibition": '.exhibition-studio-stage[data-studio-ready="true"]' };
// The page each route is entered from and left for.
const FROM = { "/world": "/library", "/far-from-saga:link": "/library" };
const settled = (page) =>
  page.waitForFunction(
    () => !document.documentElement.hasAttribute("data-loading") && !document.querySelector(".load-gate"),
    undefined,
    { timeout: 90000 },
  );

if (process.env.PW_ENGINE === "webkit") {
  await verifyScrollTimelines();
  process.exit();
}

async function verifyScrollTimelines() {
  const browser = await webkit.launch();
  try {
    const page = await (await browser.newContext({ ...devices["iPhone 15"] })).newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(String(error)));
    await page.addInitScript(() => {
      const driven = (root) => {
        let count = 0;
        for (const element of root.querySelectorAll("*"))
          for (const { timeline } of element.getAnimations())
            if (timeline && timeline !== document.timeline) count += 1;
        return count;
      };
      window.__driven = () => driven(document.body);
      window.__left = [];
      const remove = Node.prototype.removeChild;
      Node.prototype.removeChild = function (node) {
        if (this === document.body && node.nodeType === 1 && (node.matches("main") || node.querySelector("main")))
          window.__left.push(driven(node));
        return remove.call(this, node);
      };
    });
    await page.goto(new URL("/library", base).href, { waitUntil: "load" });
    await settled(page);
    await page.waitForTimeout(2500);
    let seen = 0;
    for (const route of ["/world", "/library", "/rexonance-saga", "/library", "/riders/saga", "/riders/realm", "/gallery", "/world", "/library"]) {
      const before = await page.evaluate(() => ((window.__left = []), window.__driven()));
      seen += before;
      await page.evaluate((to) => void window.__TSR_ROUTER__.navigate({ to }), route);
      await page.waitForURL((url) => url.pathname === route, { timeout: 60000 });
      // The address changes first; the old page stays until the new one has loaded.
      await page.waitForFunction(() => window.__left.length > 0, undefined, { timeout: 60000 }).catch(() => undefined);
      await settled(page);
      await page.waitForTimeout(1200);
      const { left, held } = await page.evaluate(() => ({
        left: window.__left,
        held: document.querySelectorAll("[data-leaving]").length,
      }));
      console.log(`to ${route}: ${before} scroll-driven animations on the page left, ${left.join(" + ")} as it was removed`);
      assert.ok(left.length > 0, `to ${route}: the page's removal was not seen, the check proves nothing`);
      assert.ok(left.every((count) => count === 0), `to ${route}: WebKit keeps what is removed on a scroll timeline`);
      assert.equal(held, 0, `to ${route}: the page on screen is marked as leaving`);
    }
    assert.ok(seen > 50, `only ${seen} scroll-driven animations were met, the check proves nothing`);
    assert.deepEqual(errors, []);
    console.log("leave releases scroll timelines: ok");
  } finally {
    await browser.close();
  }
}

const browser = await chromium.launch({ channel: process.env.PW_BROWSER_CHANNEL ?? "chrome" });
const failures = [];
try {
  for (const entry of ROUTES) {
    const [route, mode] = entry.split(":");
    const stall = !mode;
    const from = FROM[entry] ?? FROM[route] ?? "/world";
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await page.goto(new URL(from, base).href, { waitUntil: "load" });
    await settled(page);
    await page.waitForTimeout(1500);
    const held = [];
    if (stall)
      await page.route("**/*", (request) =>
        request.request().resourceType() === "image" ? held.push(request) : request.continue(),
      );
    if (mode === "link")
      await page.evaluate((to) => {
        const link = [...document.querySelectorAll("main a[href]")].find((a) => a.pathname === to);
        link.click();
      }, route);
    else await page.evaluate((to) => window.__TSR_ROUTER__.navigate({ to }), route);
    await page.waitForURL((url) => url.pathname === route, { timeout: 60000 });
    await settled(page);
    await page.evaluate(() => scrollTo({ top: innerHeight * 2, behavior: "instant" }));
    if (route === "/world") {
      // Through the annex while its chapters arrive, a step a frame, as a reader scrolls: the state
      // updates along the way are what used to throw the unfinished chapters away.
      await page.evaluate(async () => {
        const end = performance.now() + 5000;
        while (performance.now() < end) {
          scrollBy({ top: innerHeight * 0.12, behavior: "instant" });
          await new Promise((resolve) => requestAnimationFrame(resolve));
        }
      });
      const arrived = await page
        .waitForFunction(() => !document.querySelector("[data-annex-pending]"), undefined, { timeout: 40000 })
        .then(() => true, () => false);
      if (!arrived) failures.push("/world: its annex never arrived, the check proves nothing");
    }
    if (READY[route]) {
      await page.evaluate(
        (selector) => document.querySelector(selector)?.scrollIntoView({ block: "center" }),
        ".exhibition-studio",
      );
      // (waitForFunction, not waitForSelector: an element handle is a strong DevTools root and would
      // hold the very page this check says is released.)
      const started = await page
        .waitForFunction((selector) => Boolean(document.querySelector(selector)), READY[route], {
          timeout: 40000,
        })
        .then(() => true, () => false);
      if (!started) failures.push(`${route}: its engine never started, the check proves nothing`);
    }
    await page.waitForTimeout(3500);
    const pending = held.length;
    await page.evaluate((to) => window.__TSR_ROUTER__.navigate({ to }), from);
    await page.waitForURL((url) => url.pathname === from, { timeout: 60000 });
    await settled(page);
    await page.waitForTimeout(2500);
    await cdp.send("Runtime.releaseObjectGroup", { objectGroup: "console" });
    for (let i = 0; i < 3; i += 1) await cdp.send("HeapProfiler.collectGarbage");
    let chunks = [];
    const onChunk = ({ chunk }) => chunks.push(chunk);
    cdp.on("HeapProfiler.addHeapSnapshotChunk", onChunk);
    await cdp.send("HeapProfiler.takeHeapSnapshot", { reportProgress: false, captureNumericValue: false });
    cdp.off("HeapProfiler.addHeapSnapshotChunk", onChunk);
    const report = detachedDOMReport(JSON.parse(chunks.join("")));
    chunks = null;
    console.log(
      `${route.padEnd(22)} ${stall ? `pending pictures ${pending}` : "network normal"}, detached nodes ${report.detachedNodes}`,
    );
    if (stall && !pending) failures.push(`${route}: no picture was pending, the check proves nothing`);
    if (report.detachedNodes > LIMIT)
      failures.push(`${route}: ${report.detachedNodes} detached nodes retained after leaving`);
    await context.close();
  }
} finally {
  await browser.close();
}
assert.deepEqual(failures, [], "leaving a page releases it while its pictures download");
console.log("PASS leaving a route releases its page although its pictures are still downloading");
