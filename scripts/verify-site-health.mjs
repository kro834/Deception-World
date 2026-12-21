import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = process.env.BASE_URL || "http://127.0.0.1:8082";
const baseOrigin = new URL(base).origin;
const isLocalPreview = ["127.0.0.1", "localhost", "::1"].includes(new URL(base).hostname);
const routes = [
  "/",
  "/?opening=1",
  "/world",
  "/world/ep/01",
  "/world/ep/02",
  "/world/ep/03",
  "/world/ep/04",
  "/world/ep/05",
  "/world/ep/06",
  "/world-map",
  "/characters",
  "/characters/dante",
  "/characters/terra",
  "/characters/luna",
  "/characters/yoake-mamori",
  "/managers",
  "/managers/zeus",
  "/managers/rex-loi",
  "/managers/shuza",
  "/managers/lejas",
  "/managers/opus",
  "/managers/reemu",
  "/riders",
  "/riders/saga",
  "/riders/realm",
  "/riders/lore",
  "/riders/vandal",
  "/riders/leddic",
  "/riders/argenome",
  "/riders/over-zeztz",
  "/riders/cipher",
  "/form-archive",
  "/transformation-lab",
  "/ex-saga-driver",
  "/dream-chapter",
  "/rexonance-saga",
  "/extreme-saga",
  "/far-from-saga",
  "/illusionculum-saga",
  "/meta-unitas-saga",
  "/rexonance-saga-s-quasar",
  "/teloboros-saga",
  "/final-stage",
  "/saga-cinema",
  "/gallery",
  "/gallery-tours",
  "/exhibition",
  "/library",
  "/search",
  "/download",
  "/login",
  "/staff-registration",
  "/no-such-record",
];
// The three directory indexes land on different sections of the World page.
const destinations = new Map([
  ["/?opening=1", "/?opening=true"],
  ["/characters", "/world#manager-archive-other"],
  ["/managers", "/world#manager-archive"],
  ["/riders", "/world#riders-return"],
  ["/teloboros-saga", "/rexonance-saga-s-quasar"],
  ["/login", "/login?returnTo=%2Fworld"],
]);
const results = [];
const widths = [320, 768, 1440];
const browsers = [];
try {
  // Do not leave the phone behind two other foreground tabs in a shared
  // browser. Each size owns its browser, renderer, cache and scroll clock.
  // Keep the route order, viewport settings and all observation windows.
  for (const width of widths) {
    const browser = await chromium.launch({ channel: process.env.PW_BROWSER_CHANNEL || "chrome" });
    browsers.push({ browser, width });
  }
  const active = new Map();
  const started = Date.now();
  const reportProgress = () => console.log("Site health progress", Date.now() - started, [...active]);
  const progress = setInterval(reportProgress, 30000);
  progress.unref();
  await Promise.all(browsers.map(async ({ browser, width }) => {
    const context = await browser.newContext({
      viewport: { width, height: 900 },
      hasTouch: true,
      reducedMotion: "reduce",
    });
    // Keep the HTTP cache for this width, but release the previous document,
    // its history and its GPU surfaces before starting another direct visit.
    for (const route of routes) {
      active.set(width, "open " + route);
      const page = await context.newPage();
      page.on("console", (message) => {
        const step = /^health-scroll (\d+) (\d+) (\d+) (visible|hidden)$/.exec(message.text());
        if (step) active.set(width, `scroll ${route} #${step[1]} y=${step[2]}/${step[3]} ${step[4]}`);
      });
      const pageErrors = [];
      const httpErrors = [];
      page.on("pageerror", (error) => pageErrors.push(error.message));
      page.on("response", (response) => {
        if (
          response.status() >= 400 &&
          new URL(response.url()).origin === baseOrigin &&
          response.request().resourceType() !== "document"
        ) {
          const url = new URL(response.url());
          // Local preview without Supabase env intentionally returns 503 on GET /api/gallery.
          const expectedUnconfiguredGallery =
            isLocalPreview &&
            response.status() === 503 &&
            response.request().method() === "GET" &&
            (url.pathname === "/api/gallery" || url.pathname === "/api/gallery/");
          if (!expectedUnconfiguredGallery) {
            httpErrors.push([response.status(), response.url()]);
          }
        }
      });
      const response = await page.goto(new URL(route, base).href, {
        waitUntil: "domcontentloaded",
      });
      await page.waitForTimeout(900);
      // Keep the same scroll steps and observation intervals, issuing them
      // in the renderer without a round trip to Node between every step.
      active.set(width, "scroll " + route);
      await page.evaluate(async () => {
        for (let step = 0; step < 30; step++) {
          console.debug("health-scroll", step, Math.round(scrollY), document.documentElement.scrollHeight, document.visibilityState);
          window.scrollBy({ top: innerHeight * 0.85, behavior: "instant" });
          const done = scrollY + innerHeight >= document.documentElement.scrollHeight - 1;
          await new Promise((resolve) => setTimeout(resolve, 65));
          if (done) break;
        }
      });
      await page.waitForTimeout(300);
      active.set(width, "inspect " + route);
      const scan = await page.evaluate(() => {
        const duplicateIds = [];
        const ids = new Set();
        for (const node of document.querySelectorAll("[id]")) {
          if (ids.has(node.id)) duplicateIds.push(node.id);
          ids.add(node.id);
        }
        const brokenImages = [...document.images]
          .filter((img) => img.complete && !img.naturalWidth && img.currentSrc)
          .map((img) => img.currentSrc);
        const emptyButtons = [...document.querySelectorAll("button")]
          .filter(
            (node) =>
              !node.textContent.trim() &&
              !node.getAttribute("aria-label") &&
              !node.getAttribute("aria-labelledby") &&
              !node.title,
          )
          .map((node) => node.className);
        // The skip link deliberately finds the visible heading at activation;
        // it keeps the current URL hash rather than requiring an id="main".
        const missingAnchors = [...document.querySelectorAll("a[href]:not(.dw-skip-link)")]
          .map((node) => new URL(node.href))
          .filter(
            (url) =>
              url.origin === location.origin &&
              url.pathname === location.pathname &&
              url.hash &&
              !document.getElementById(decodeURIComponent(url.hash.slice(1))),
          )
          .map((url) => url.hash);
        return {
          overflow: document.documentElement.scrollWidth - innerWidth,
          duplicateIds,
          brokenImages,
          emptyButtons,
          missingAnchors: [...new Set(missingAnchors)],
        };
      });
      const expected = new URL(destinations.get(route) ?? route, baseOrigin);
      const landed = new URL(page.url());
      // These pages write the current form or playback state after hydration.
      if (route === "/form-archive" || route === "/transformation-lab") landed.search = "";
      const result = {
        width,
        route,
        status: response?.status(),
        // HTTP omits fragments. Check the full destination after the page settles.
        documentMatches: response?.url() === expected.origin + expected.pathname + expected.search,
        pageMatches: landed.href === expected.href,
        ...scan,
        pageErrors,
        httpErrors,
      };
      await page.close();
      results.push(result);
      console.log(JSON.stringify(result));
    }
    await context.close();
    active.delete(width);
  })).finally(() => clearInterval(progress));
  assert.equal(results.length, widths.length * routes.length);
  for (const width of widths) {
    assert.deepEqual(results.filter((row) => row.width === width).map((row) => row.route), routes);
  }
  for (const result of results) {
    const label = `${result.width}px ${result.route}`;
    assert.equal(result.status, result.route === "/no-such-record" ? 404 : 200, label);
    assert.ok(result.documentMatches, `${label}: unexpected document URL`);
    assert.ok(result.pageMatches, `${label}: unexpected page URL after navigation`);
    assert.ok(result.overflow <= 1, `${label}: horizontal document overflow`);
    for (const key of [
      "duplicateIds",
      "brokenImages",
      "emptyButtons",
      "missingAnchors",
      "pageErrors",
      "httpErrors",
    ]) {
      assert.deepEqual(result[key], [], `${label}: ${key}`);
    }
  }
  console.log(`${results.length}/${results.length} site health checks passed`);
} finally {
  await Promise.all(browsers.map(({ browser }) => browser.close()));
}
