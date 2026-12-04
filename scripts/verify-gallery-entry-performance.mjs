// Example: BASE_URL=https://127.0.0.1:8813 OUTPUT=/tmp/gallery-baseline COUNT=5 TAP_DELAY=0 node scripts/verify-gallery-entry-performance.mjs
// Run one engine and build at a time. A fresh browser context is used for each run.
// TAP_DELAY=0 measures the first eligible touch; TAP_DELAY=650 records a separate visual trial.
// Analyze the recorded video afterwards: node scripts/analyze-gallery-entry-performance.mjs /tmp/gallery-baseline
// DECODE_CONFIRM=1 enables intrusive decode confirmation for calibration only.
import { observeGalleryDecode } from "./gallery-entry-decode.mjs";
import { markGalleryPixelClock } from "./gallery-entry-pixels.mjs";
import { createRequire } from "node:module";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
const require = createRequire(import.meta.url);
const { webkit, chromium } = require("playwright");
const base = process.env.BASE_URL;
if (!base)
  throw new Error("BASE_URL is required; use the same shaped local network for both builds");
const out = resolve(process.env.OUTPUT || "output/playwright/gallery-entry-performance");
const count = Number(process.env.COUNT || 5);
const engine = process.env.ENGINE || "webkit";
const tapDelay = Number(process.env.TAP_DELAY || 140);
const scenarios = (process.env.SCENARIOS || "direct,revisit,world").split(",");
await mkdir(out, { recursive: true });
const browser = await { webkit, chromium }[engine].launch({ headless: true });
const browserVersion = browser.version();
const playwrightVersion = require("playwright/package.json").version;
const results = [];
for (const scenario of scenarios)
  for (let run = 1; run <= count; run++) {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      ignoreHTTPSErrors: true,
      recordVideo: { dir: `${out}/videos`, size: { width: 390, height: 844 } },
    });
    const page = await context.newPage();
    const requests = [];
    const requestDetails = new WeakMap();
    let started = Date.now();
    let tap = null;
    let tapped = false;
    let measuring = scenario === "direct";
    page.on("request", (req) => {
      if (!/\.(avif|webp|png|jpe?g)(\?|$)/i.test(req.url())) return;
      const row = { url: req.url(), start: Date.now(), status: "pending" };
      requests.push(row);
      requestDetails.set(req, row);
    });
    page.on("response", (response) => {
      const row = requestDetails.get(response.request());
      if (row) {
        row.status = response.status();
        row.response = Date.now();
        row.headers = response.headers();
      }
    });
    page.on("requestfinished", (req) => {
      const row = requestDetails.get(req);
      if (row) row.end = Date.now();
    });
    page.on("requestfailed", (req) => {
      const row = requestDetails.get(req);
      if (row) {
        row.end = Date.now();
        row.failure = req.failure()?.errorText;
      }
    });
    await page.addInitScript(observeGalleryDecode, process.env.DECODE_CONFIRM === "1");
    await page.exposeBinding("galleryVisible", async (_source, data) => {
      if (!measuring || tapped) return;
      tapped = true;
      tap = { ...data, received: Date.now() };
      try {
        const shot = `${out}/${engine}-${new URL(base).port}-${scenario}-${run}-visible.png`;
        const beforeTap =
          tapDelay >= 500
            ? new Promise((resolve) => setTimeout(resolve, 250))
                .then(() =>
                  page.screenshot({ path: shot.replace("-visible.png", "-before-tap.png") }),
                )
                .then(() => {
                  tap.beforeTapScreenshot = shot.replace("-visible.png", "-before-tap.png");
                })
                .catch((e) => {
                  tap.beforeTapScreenshotError = String(e);
                })
            : Promise.resolve();
        if (tapDelay > 0) await new Promise((resolve) => setTimeout(resolve, tapDelay));
        tap.inputStarted = Date.now();
        const input = page.touchscreen.tap(data.x, data.y).then(() => {
          tap.sent = Date.now();
        });
        const capture = page
          .screenshot({ path: shot })
          .then(() => {
            tap.screenshot = shot;
          })
          .catch((e) => {
            tap.screenshotError = String(e);
          });
        await Promise.all([input, capture, beforeTap]);
      } catch (e) {
        tap.error = String(e);
      }
    });
    await page.addInitScript(() => {
      let records = [];
      window.__galleryFrames = records;
      window.__galleryTouch = null;
      document.addEventListener(
        "touchstart",
        (event) => {
          const target = event.target;
          window.__galleryTouch = {
            at: performance.now(),
            target: target instanceof Element ? target.outerHTML.slice(0, 500) : null,
            link:
              target instanceof Element
                ? (target.closest("a")?.getAttribute("href") ?? null)
                : null,
          };
        },
        true,
      );
      window.__galleryDialogOpenedAt = null;
      new MutationObserver(() => {
        const dialog = document.querySelector(".gallery-viewer[open]");
        if (dialog && window.__galleryDialogOpenedAt === null)
          window.__galleryDialogOpenedAt = performance.now();
      }).observe(document, {
        subtree: true,
        attributes: true,
        childList: true,
        attributeFilter: ["open"],
      });
      window.__galleryMeasureEnabled = false;
      window.__galleryReset = () => {
        records.length = 0;
        notified = false;
        window.__galleryMeasureEnabled = true;
        window.__galleryOrigin = null;
        document.addEventListener(
          "click",
          (event) => {
            if (event.target.closest?.('a[href="/gallery"]'))
              window.__galleryOrigin = performance.now();
          },
          { capture: true, once: true },
        );
      };
      let notified = false;
      function loop() {
        if (!window.__galleryMeasureEnabled && location.pathname !== "/gallery") {
          requestAnimationFrame(loop);
          return;
        }
        const img =
          document.querySelector(".artwork-stage__image--current a.gallery-feature-open img") ||
          document.querySelector("a.gallery-feature-open img");
        if (img) {
          const r = img.getBoundingClientRect();
          const x = Math.min(innerWidth - 1, Math.max(1, r.left + r.width / 2)),
            y = Math.min(innerHeight - 1, Math.max(1, r.top + r.height / 2));
          const hit = document.elementFromPoint(x, y);
          let style = img,
            opacity = 1,
            hidden = false;
          while (style) {
            const s = getComputedStyle(style);
            opacity *= Number(s.opacity);
            if (s.visibility === "hidden" || s.display === "none") hidden = true;
            style = style.parentElement;
          }
          const inView =
            r.width > 0 &&
            r.height > 0 &&
            r.bottom > 0 &&
            r.top < innerHeight &&
            r.right > 0 &&
            r.left < innerWidth;
          const curtainCover = [...document.querySelectorAll(".gallery-curtain-panel")].some(
            (el) => {
              const q = el.getBoundingClientRect(),
                s = getComputedStyle(el);
              return (
                s.display !== "none" &&
                s.visibility !== "hidden" &&
                Number(s.opacity) > 0.05 &&
                x >= q.left &&
                x < q.right &&
                y >= q.top &&
                y < q.bottom
              );
            },
          );
          const uncovered =
            !!hit && (hit === img || img.parentElement.contains(hit)) && !curtainCover;
          const ready = img.complete && img.naturalWidth > 0;
          const visible = inView && !hidden && opacity > 0.05 && !curtainCover && ready;
          const state = {
            t: performance.now(),
            epochMs: performance.timeOrigin + performance.now(),
            rect: { x: r.x, y: r.y, width: r.width, height: r.height },
            src: img.currentSrc,
            ready,
            inView,
            opacity,
            uncovered,
            curtainCover,
            visible,
            hit: hit?.className?.toString().slice(0, 100),
            x,
            y,
          };
          records.push(state);
          if (visible && !notified) {
            notified = true;
            window.galleryVisible(state);
          }
        }
        requestAnimationFrame(loop);
      }
      requestAnimationFrame(loop);
    });
    let pixelClock = null;
    let preparationRequests = [];
    let preparationDecode = [];
    let dialogOpenedAt = null;
    let touchTarget = null;
    let error = null,
      setup = null,
      navigationStart = null,
      viewer = false,
      frames = [],
      resources = [],
      decode = [],
      viewerImage = null,
      measureOrigin = 0;
    try {
      if (scenario === "revisit") {
        await page.goto(base + "/gallery", { waitUntil: "domcontentloaded", timeout: 60000 });
        await page.locator(".gallery-grid .gallery-work-open").nth(1).click({ timeout: 90000 });
        await page.locator("dialog[open]").waitFor();
        const details = page.locator("dialog[open] .gallery-viewer-tools");
        if (!(await details.evaluate((e) => e.open))) await details.locator("summary").click();
        await page
          .locator("dialog[open]")
          .getByRole("button", { name: /^トップに飾る$/ })
          .click();
        setup = await page.evaluate(() =>
          localStorage.getItem("deception-world.gallery-feature.v1"),
        );
        preparationDecode = await page.evaluate(() => window.__galleryDecode ?? []);
        await page.goto(base + "/gallery-tours", { waitUntil: "load", timeout: 60000 });
        await page.waitForTimeout(1500);
      } else if (scenario === "world") {
        await page.goto(base + "/world", { waitUntil: "domcontentloaded", timeout: 60000 });
        await page.getByRole("button", { name: "メニューを開く" }).first().click();
        await page.locator("#command-atlas-tab-information").click();
      }
      // Ignore preparation frames and requests; the same context retains the real cache and local storage.
      tapped = false;
      tap = null;
      if (scenario === "world")
        preparationDecode = await page.evaluate(() => window.__galleryDecode ?? []);
      preparationRequests = requests.slice();
      requests.length = 0;
      measuring = true;
      pixelClock = await markGalleryPixelClock(page);
      await page.waitForTimeout(120);
      if (scenario === "direct" || scenario === "revisit") {
        started = Date.now();
        await page.goto(base + "/gallery", { waitUntil: "domcontentloaded", timeout: 60000 });
      } else {
        await page.evaluate(() => window.__galleryReset());
        started = Date.now();
        await page
          .locator(
            scenario === "world"
              ? '#command-atlas-information a[href="/gallery"]'
              : 'a[href="/gallery"]',
          )
          .first()
          .click({ timeout: 60000 });
      }
      navigationStart = started;
      await page.waitForFunction(() => window.__galleryFrames?.some((x) => x.visible), null, {
        timeout: 90000,
      });
      await page.waitForTimeout(1200);
      viewer =
        (await page.locator("dialog.gallery-viewer[open], .gallery-viewer[open]").count()) > 0;
      ({ frames, resources, measureOrigin, decode, viewerImage, dialogOpenedAt, touchTarget } =
        await page.evaluate(() => ({
          dialogOpenedAt: window.__galleryDialogOpenedAt,
          touchTarget: window.__galleryTouch,
          decode: window.__galleryDecode ?? [],
          viewerImage: document.querySelector(".gallery-viewer[open] img")?.currentSrc ?? null,
          frames: window.__galleryFrames || [],
          measureOrigin: window.__galleryOrigin || 0,
          resources: performance
            .getEntriesByType("resource")
            .filter((e) => /\.(avif|webp|png|jpe?g)(\?|$)/i.test(e.name))
            .map((e) => ({
              name: e.name,
              startTime: e.startTime,
              responseEnd: e.responseEnd,
              transferSize: e.transferSize,
              encodedBodySize: e.encodedBodySize,
              decodedBodySize: e.decodedBodySize,
            })),
        })));
    } catch (e) {
      error = String(e);
      try {
        frames = await page.evaluate(() => window.__galleryFrames || []);
      } catch (captureError) {
        error += `; frame capture failed: ${String(captureError)}`;
      }
    }
    const expectedId = scenario === "revisit" ? "g02" : "g03";
    const viewerExpectedWork =
      viewer &&
      Boolean(viewerImage) &&
      new URL(viewerImage).pathname.startsWith(`/gallery/${expectedId}-`);
    const row = {
      base,
      engine,
      browserVersion,
      playwrightVersion,
      scenario,
      run,
      started,
      navigationStart,
      setup,
      tap,
      viewer,
      viewerImage,
      expectedArtworkId: expectedId,
      viewerExpectedWork,
      dialogOpenedAt,
      touchTarget,
      tapDelay,
      decode,
      frames,
      resources,
      measureOrigin,
      preparationRequests,
      preparationDecode,
      pixelClock,
      requests,
      error,
    };
    results.push(row);
    await writeFile(
      `${out}/${engine}-${new URL(base).port}-${scenario}-${run}.json`,
      JSON.stringify(row, null, 2),
    );
    console.log(
      JSON.stringify({
        scenario,
        run,
        error,
        setup,
        visible: frames.find((x) => x.visible)?.t,
        tap,
        viewer,
        requests: requests.length,
      }),
    );
    await context.close();
    row.video = await page.video().path();
    await writeFile(
      `${out}/${engine}-${new URL(base).port}-${scenario}-${run}.json`,
      JSON.stringify(row, null, 2),
    );
  }
await browser.close();
await writeFile(
  `${out}/${engine}-${new URL(base).port}-summary.json`,
  JSON.stringify(results, null, 2),
);
const csvRows = [
  [
    "engine",
    "port",
    "scenario",
    "run",
    "visible_candidate_ms",
    "tap_sent_after_start_ms",
    "correct_viewer_open",
    "saved_feature",
    "image_url",
    "error",
  ],
  ...results.map((row) => [
    row.engine,
    new URL(row.base).port,
    row.scenario,
    row.run,
    row.frames.find((frame) => frame.visible)?.t - row.measureOrigin,
    row.tap?.sent - row.started,
    row.viewerExpectedWork,
    row.setup,
    row.tap?.src,
    row.error,
  ]),
];
await writeFile(
  `${out}/${engine}-${new URL(base).port}-summary.csv`,
  csvRows
    .map((row) => row.map((value) => `"${String(value ?? "").replaceAll('"', '""')}"`).join(","))
    .join("\n") + "\n",
);
if (results.some((row) => row.error || !row.viewerExpectedWork)) process.exitCode = 1;
