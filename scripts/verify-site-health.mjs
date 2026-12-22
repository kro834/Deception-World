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
const SCROLL_STALL_MS = 45_000;
const CDP_PROBE_MS = 5_000;
const widths = [320, 768, 1440];
const active = new Map();
const recoveries = new Map();

class RendererStalled extends Error {}

async function probeResponse(work) {
  let timer;
  return Promise.race([
    work.then(
      (value) => ({ status: "answered", value }),
      (error) => ({ status: "error", message: error.message.split("\n")[0] }),
    ),
    new Promise((resolve) => {
      timer = setTimeout(resolve, CDP_PROBE_MS, { status: "timeout" });
    }),
  ]).finally(() => clearTimeout(timer));
}

async function browserProcessInfo(browser) {
  const session = await browser.newBrowserCDPSession();
  try {
    const { processInfo } = await session.send("SystemInfo.getProcessInfo");
    return processInfo.map(({ type, id, cpuTime }) => `${type} ${id}: ${cpuTime.toFixed(1)}s`).join(", ");
  } finally {
    await session.detach();
  }
}

async function watchScroll(page, browser, session, label) {
  let timer;
  let finished = false;
  const stalled = new Promise((_, reject) => {
    const diagnose = async () => {
      const [browserProbe, rendererProbe] = await Promise.all([
        probeResponse(browserProcessInfo(browser)),
        probeResponse(session.send("Runtime.evaluate", { expression: "0", returnByValue: true })),
      ]);
      if (finished) return;
      const browserStatus = browserProbe.value ?? browserProbe.message ?? browserProbe.status;
      const rendererStatus = rendererProbe.status === "timeout"
        ? "no answer in 5 s"
        : rendererProbe.message ?? rendererProbe.status;
      const diagnosis = `Site health stall ${label} | browser ${browserStatus} | renderer ${rendererStatus}`;
      console.log(diagnosis);
      // A handler may be slow, but that alone does not justify restarting.
      // Only a live browser with an unresponsive renderer transport can retry.
      if (browserProbe.status === "answered" && rendererProbe.status === "timeout") {
        reject(new RendererStalled(diagnosis));
      }
    };
    timer = setTimeout(() => void diagnose().catch(reject), SCROLL_STALL_MS);
  });
  try {
    return await Promise.race([
      page.evaluate(() => {
        window.scrollBy({ top: innerHeight * 0.85, behavior: "instant" });
        return scrollY + innerHeight >= document.documentElement.scrollHeight - 1;
      }),
      stalled,
    ]);
  } finally {
    finished = true;
    clearTimeout(timer);
  }
}

function assertHealthy(result) {
  const label = `${result.width}px ${result.route}`;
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

async function inspectWidth(width) {
  const browser = await chromium.launch({ channel: process.env.PW_BROWSER_CHANNEL || "chrome" });
  try {
    const context = await browser.newContext({
      viewport: { width, height: 900 },
      hasTouch: true,
      reducedMotion: "reduce",
    });
    // A new tab for every route has repeatedly stalled Chrome on Linux. Reuse
    // the tab, with a fresh document and tab state for each direct visit.
    const page = await context.newPage();
    const session = await context.newCDPSession(page);
    await page.addInitScript((origin) => {
      if (window === window.top && location.origin === origin) sessionStorage.clear();
    }, baseOrigin);
    let pageErrors = [];
    let httpErrors = [];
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
    const rows = [];
    for (const route of routes) {
      active.set(width, "open " + route);
      pageErrors = [];
      httpErrors = [];
      const response = await page.goto(new URL(route, base).href, {
        waitUntil: "domcontentloaded",
      });
      const label = `${width}px ${route}`;
      const status = response?.status();
      const expected = new URL(destinations.get(route) ?? route, baseOrigin);
      // HTTP omits fragments; keep the full settled page check after scrolling.
      const documentMatches = response?.url() === expected.origin + expected.pathname + expected.search;
      assert.equal(status, route === "/no-such-record" ? 404 : 200, label);
      assert.ok(documentMatches, `${label}: unexpected document URL`);
      await page.waitForTimeout(900);
      // Keep observation time on the Playwright clock. The page being
      // inspected must not be able to strand the entire run by cancelling
      // or throttling an in-page timer. Each scroll still has to complete.
      for (let step = 0; step < 30; step++) {
        active.set(width, `scroll ${route} #${step}`);
        const done = await watchScroll(page, browser, session, `${label} #${step}`).catch((error) => {
          if (error instanceof RendererStalled) {
            assert.deepEqual(pageErrors, [], `${label}: pageErrors before renderer stop`);
            assert.deepEqual(httpErrors, [], `${label}: httpErrors before renderer stop`);
          }
          throw error;
        });
        await page.waitForTimeout(65);
        if (done) break;
      }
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
      const landed = new URL(page.url());
      // These pages write the current form or playback state after hydration.
      if (route === "/form-archive" || route === "/transformation-lab") landed.search = "";
      const result = {
        width,
        route,
        status,
        documentMatches,
        pageMatches: landed.href === expected.href,
        ...scan,
        pageErrors,
        httpErrors,
      };
      // Retire the old document and discard its history before listening for
      // errors from the next direct visit. The context keeps its HTTP cache.
      active.set(width, "retire " + route);
      await page.goto("about:blank", { waitUntil: "domcontentloaded" });
      await session.send("Page.resetNavigationHistory");
      console.log(JSON.stringify(result));
      assertHealthy(result);
      rows.push(result);
    }
    await page.close();
    await context.close();
    return rows;
  } finally {
    await browser.close();
  }
}

async function checkWidth(width) {
  try {
    try {
      return await inspectWidth(width);
    } catch (error) {
      if (!(error instanceof RendererStalled)) throw error;
      // Discard the partial width and replay the entire route order in a
      // fresh browser. A second stop fails the job. CI's deadline is shared.
      recoveries.set(width, `${error.message} | replaying the entire viewport once`);
      console.log(recoveries.get(width));
    }
    const rows = await inspectWidth(width);
    recoveries.set(width, `Site health ${width}px recovery passed (${rows.length} routes)`);
    console.log(recoveries.get(width));
    return rows;
  } finally {
    active.delete(width);
  }
}

const started = Date.now();
// CI prints the tail on failure. Keep the reason for a replay in view.
const progress = setInterval(() => {
  console.log("Site health progress", Date.now() - started, [...active], [...recoveries.values()]);
}, 30_000);
progress.unref();
const completed = await Promise.allSettled(widths.map(checkWidth)).finally(() => clearInterval(progress));
const results = [];
for (const row of completed) {
  if (row.status === "rejected") throw row.reason;
  results.push(...row.value);
}
assert.equal(results.length, widths.length * routes.length);
for (const width of widths) {
  assert.deepEqual(results.filter((row) => row.width === width).map((row) => row.route), routes);
}
console.log(`${results.length}/${results.length} site health checks passed`);
