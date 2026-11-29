// Leaving a page while its pictures are still downloading must release the page (audit #31 for every
// route; src/lib/release-pending-images.js, routes/__root.tsx ReleaseRemovedPages). A picture whose
// request is in flight stays alive as a pending activity and holds the whole removed page, so on a
// slow or stalled connection every visit's page stayed in memory (2026-11-29: leaving /riders/saga
// kept 2182 nodes, /dream-chapter 13679). Per route: every image request is held pending, the World
// is loaded, the route is entered by the router, scrolled a little (lazy pictures ask), left for the
// World, then a forced GC and a heap snapshot count the detached DOM nodes still reachable.
//   BASE_URL=http://127.0.0.1:<port> PW_BROWSER_CHANNEL=chrome node scripts/verify-leave-releases-pictures.mjs [route ...]
import assert from "node:assert/strict";
import { chromium } from "playwright";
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
      // 2026-11-29: not /illusionculum-saga, /meta-unitas-saga, /far-from-saga or /exhibition: their engines
      // own loaders and timers (not <img>) that still retain the page; pass them as arguments to see.
    ];
// A released page leaves a few nodes of the World's own swap; a retained one leaves hundreds.
const LIMIT = Number(process.env.DETACHED_LIMIT ?? 120);
const settled = (page) =>
  page.waitForFunction(
    () => !document.documentElement.hasAttribute("data-loading") && !document.querySelector(".load-gate"),
    undefined,
    { timeout: 90000 },
  );

const browser = await chromium.launch({ channel: process.env.PW_BROWSER_CHANNEL ?? "chrome" });
const failures = [];
try {
  for (const route of ROUTES) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await page.goto(new URL("/world", base).href, { waitUntil: "load" });
    await settled(page);
    await page.waitForTimeout(1500);
    const held = [];
    await page.route("**/*", (request) =>
      request.request().resourceType() === "image" ? held.push(request) : request.continue(),
    );
    await page.evaluate((to) => window.__TSR_ROUTER__.navigate({ to }), route);
    await page.waitForURL((url) => url.pathname === route, { timeout: 60000 });
    await settled(page);
    await page.evaluate(() => scrollTo({ top: innerHeight * 2, behavior: "instant" }));
    await page.waitForTimeout(3500);
    const pending = held.length;
    await page.evaluate(() => window.__TSR_ROUTER__.navigate({ to: "/world" }));
    await page.waitForURL((url) => url.pathname === "/world", { timeout: 60000 });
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
    console.log(`${route.padEnd(22)} pending pictures ${pending}, detached nodes ${report.detachedNodes}`);
    if (!pending) failures.push(`${route}: no picture was pending, the check proves nothing`);
    if (report.detachedNodes > LIMIT)
      failures.push(`${route}: ${report.detachedNodes} detached nodes retained after leaving`);
    await context.close();
  }
} finally {
  await browser.close();
}
assert.deepEqual(failures, [], "leaving a page releases it while its pictures download");
console.log("PASS leaving a route releases its page although its pictures are still downloading");
