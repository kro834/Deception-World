// Local-only visual regression for failed cinema posters and delayed tour art.
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { getTourArtwork, tourCoverPrints } from "../src/components/gallery-tours/tour-data.ts";
import { browserChannel, localUrl } from "./harness/runtime.mjs";

const base = new URL(localUrl(process.env.BASE_URL || "http://127.0.0.1:9719"));
const engine = process.env.PW_ENGINE === "webkit" ? "webkit" : "chromium";
const browser = await (engine === "webkit" ? webkit : chromium).launch({
  ...(engine === "chromium" ? { channel: browserChannel() } : {}),
  proxy: { server: "http://127.0.0.1:1", bypass: base.hostname },
});
async function visibleTarget(locator) {
  const value = await locator.evaluate((node) => {
    const r = node.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return {
      left: r.left,
      right: r.right,
      top: r.top,
      bottom: r.bottom,
      width: r.width,
      height: r.height,
      viewportWidth: innerWidth,
      viewportHeight: innerHeight,
      hit: Boolean(hit && node.contains(hit)),
    };
  });
  assert.ok(value.width >= 44 && value.height >= 44, JSON.stringify(value));
  assert.ok(value.left >= -1 && value.right <= 1 + value.viewportWidth, JSON.stringify(value));
  assert.ok(value.top >= -1 && value.bottom <= 1 + value.viewportHeight, JSON.stringify(value));
  assert.ok(value.hit, JSON.stringify(value));
  return value;
}

async function checkTourCover({ width, dpr, expected, fail = false, dense = false }) {
  const page = await browser.newPage({
    viewport: { width, height: width < 700 ? 844 : 900 },
    deviceScaleFactor: dpr,
    hasTouch: width < 700,
    reducedMotion: "reduce",
    serviceWorkers: "block",
  });
  // The first visit's picture: every file the frames can choose at these sizes.
  // The two smaller ones (288, 480) belong to the course dial.
  const { medium, full, width: original } = getTourArtwork("g84");
  const prints = tourCoverPrints("g84");
  const files = [...prints.map((entry) => entry.path), medium, full];
  const print =
    { 900: medium, [original]: full }[expected] ??
    prints.find((choice) => choice.width === expected)?.path;
  assert.ok(print, `no ${expected}px file`);
  let failures = 0;
  const requests = [];
  let resume;
  const scripts = new Promise((resolve) => {
    resume = resolve;
  });
  try {
    await page.route("**/*", async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin !== base.origin || !["GET", "HEAD"].includes(request.method()))
        return route.abort();
      if (fail && request.resourceType() === "script") await scripts;
      if (files.includes(url.pathname)) requests.push(url.pathname);
      // Where the chosen file is itself the fallback, only its first request
      // fails: the recovery has to ask for it once more.
      if (fail && url.pathname === print && (print !== medium || !failures++))
        return route.abort("failed");
      return route.continue();
    });
    await page.goto(new URL("/gallery-tours", base).href, { waitUntil: "commit" });
    const selector = ".gallery-tour-opening-mat img";
    if (fail) {
      // The browser has already reported failure when React takes over.
      await page.waitForFunction((selector) => {
        const image = document.querySelector(selector);
        return image?.complete && !image.naturalWidth && image.currentSrc;
      }, selector);
      assert.ok(requests.includes(print));
    }
    resume();
    const course = '.gallery-tour-course[data-tour-id="design-lines"] .gallery-tour-course-cover';
    await page.locator(course).scrollIntoViewIfNeeded();
    const desired = fail ? medium : print;
    for (const source of [selector, course]) {
      await page.waitForFunction((source) => {
        const image = document.querySelector(source);
        return image?.complete && image.naturalWidth > 0;
      }, source);
      const selected = await page.locator(source).evaluate((image) => ({
        source: new URL(image.currentSrc).pathname,
        display: image.getBoundingClientRect().width * devicePixelRatio,
      }));
      assert.equal(selected.source, desired);
      // A 3x phone is deliberately served the 900px file for its whole width.
      if (dense) assert.ok(expected >= selected.display * 0.75, JSON.stringify(selected));
      else if (!fail) assert.ok(selected.display <= expected, JSON.stringify(selected));
    }
    assert.ok(requests.includes(desired));
    // The two frames may each ask for the failed file; the fallback loads once.
    if (fail)
      assert.equal(
        requests.filter((path) => path === medium).length,
        print === medium ? 2 : 1,
        "one retry",
      );
    if (!fail) assert.deepEqual(requests, [desired], "both frames share one transfer");
    console.log(`PASS ${engine}/${width}@${dpr}: ${desired}${fail ? " after early error" : ""}`);
  } finally {
    resume();
    await page.close();
  }
}
async function checkSavedCover() {
  const page = await browser.newPage({
    viewport: { width: 320, height: 844 },
    deviceScaleFactor: 2,
    hasTouch: true,
    reducedMotion: "reduce",
    serviceWorkers: "block",
  });
  const work = getTourArtwork("g79");
  const paths = [];
  try {
    await page.addInitScript(() => {
      localStorage.setItem(
        "deception-world.gallery-tour-progress.v1",
        JSON.stringify({ "rain-motion": { workId: "g79", updatedAt: 1 } }),
      );
    });
    await page.route("**/*", (route) => {
      const req = route.request();
      const url = new URL(req.url());
      if (url.origin !== base.origin || !["GET", "HEAD"].includes(req.method()))
        return route.abort();
      if (url.pathname === work.thumb || url.pathname === work.medium) paths.push(url.pathname);
      return route.continue();
    });
    await page.goto(new URL("/gallery-tours", base).href, { waitUntil: "domcontentloaded" });
    // The opening is as wide as the window: 640 pixels ask for the 900px file.
    await page.waitForFunction((chosen) => {
      const image = document.querySelector(".gallery-tour-opening-mat img");
      return (
        image?.complete && image.naturalWidth > 0 && new URL(image.currentSrc).pathname === chosen
      );
    }, work.medium);
    // A saved work can arrive during hydration. For one frame WebKit used
    // its new srcset against the previous work's sizes, fetching both files.
    assert.deepEqual(paths, [work.medium]);
    console.log(`PASS ${engine}/320@2: a single request for the restored work`);
  } finally {
    await page.close();
  }
}

try {
  await checkSavedCover();
  for (const config of [
    { width: 320, dpr: 2, expected: 704 },
    { width: 390, dpr: 3, expected: 900, dense: true },
    { width: 430, dpr: 2, expected: 900 },
    { width: 768, dpr: 1, expected: 900 },
    { width: 1440, dpr: 1, expected: 1536 },
    { width: 390, dpr: 2, expected: 900, fail: true },
    { width: 430, dpr: 2, expected: 900, fail: true },
    // The two chosen files that are not the fallback itself.
    { width: 320, dpr: 2, expected: 704, fail: true },
    { width: 1440, dpr: 1, expected: 1536, fail: true },
    { width: 390, dpr: 3, expected: 900, fail: true },
  ])
    await checkTourCover(config);
  for (const width of [320, 390, 469, 470, 471, 760, 761]) {
    const height = width === 320 ? 640 : width === 390 ? 844 : width >= 760 ? 1024 : 900;
    const page = await browser.newPage({
      viewport: { width, height },
      hasTouch: true,
      reducedMotion: "reduce",
      serviceWorkers: "block",
    });
    await page.route("**/*", (route) => {
      const req = route.request();
      return new URL(req.url()).origin === base.origin && ["GET", "HEAD"].includes(req.method())
        ? route.continue()
        : route.abort();
    });
    let release;
    const held = new Promise((resolve) => {
      release = resolve;
    });
    try {
      await page.route(
        (url) =>
          url.origin === base.origin &&
          url.pathname === "/saga-cinema-assets/chapter-3.jpg" &&
          !url.search,
        (route) => route.abort("failed"),
      );
      await page.goto(new URL("/saga-cinema#poster-gekijo", base).href);
      const gallery = page.locator("#gallery-dialog[open]");
      await gallery.waitFor();
      await page.waitForFunction(() => {
        const image = document.getElementById("gallery-image");
        return image?.complete && image.naturalWidth === 0;
      });
      // Allow the existing floating control to finish its placement before
      // testing the complete target boxes, not just their centre points.
      await page.waitForTimeout(1800);
      const floating = await gallery.locator(".zeus-button").boundingBox();
      assert.ok(floating, "the floating control remains available");
      const floatingRect = {
        left: floating.x,
        right: floating.x + floating.width,
        top: floating.y,
        bottom: floating.y + floating.height,
      };
      const overlaps = (a, b) =>
        a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
      const close = await visibleTarget(
        gallery.getByRole("button", { name: "ギャラリーを閉じる" }),
      );
      const previous = await visibleTarget(gallery.getByRole("button", { name: "前のビジュアル" }));
      const next = await visibleTarget(gallery.getByRole("button", { name: "次のビジュアル" }));
      const thumb = gallery.getByRole("button", { name: "激情", exact: true });
      for (const name of ["邂逅", "覚醒", "激情", "終末"]) {
        const rect = await visibleTarget(gallery.getByRole("button", { name, exact: true }));
        assert.ok(
          !overlaps(previous, rect) && !overlaps(next, rect),
          `${name}: arrows overlap thumbnail`,
        );
        assert.ok(!overlaps(floatingRect, rect), `${name}: floating control overlaps thumbnail`);
      }
      assert.ok(
        !overlaps(floatingRect, previous) && !overlaps(floatingRect, next),
        "floating control overlaps arrows",
      );
      assert.ok(close.top >= 0);
      await gallery.getByRole("status").waitFor();
      await thumb.focus();
      assert.ok(await thumb.evaluate((node) => node === document.activeElement));
      await page.keyboard.press("Enter");
      await page.waitForFunction(() => {
        const image = document.getElementById("gallery-image");
        return (
          image?.src.endsWith("chapter-3.jpg?poster-retry=1") &&
          image.naturalWidth > 0 &&
          !image.dataset.failed
        );
      });
      await gallery.getByRole("status").waitFor({ state: "detached" });
      const last = gallery.getByRole("button", { name: "終末", exact: true });
      const target = await visibleTarget(last);
      await page.touchscreen.tap(target.right - 12, target.top + 12);
      await gallery.locator('[aria-label="終末"][aria-pressed="true"]').waitFor();
      await page.clock.install();
      const original = new URL(getTourArtwork("g07").full, base).href;
      await page.route(original, async (route) => {
        await held;
        return route.continue().catch(() => {});
      });
      await page.goto(new URL("/gallery-tours?tour=starlight&work=g05", base).href);
      await page.locator('.gallery-tour-full-image[data-ready="true"]').waitFor();
      await Promise.all([
        page.waitForRequest(original),
        page.getByRole("button", { name: /次の作品/ }).tap(),
      ]);
      await page.clock.fastForward(31000);
      const alert = page.locator('.gallery-tour-image-message[role="alert"]');
      await alert.waitFor();
      const retry = alert.getByRole("button", { name: "再読み込み" });
      await retry.scrollIntoViewIfNeeded();
      await visibleTarget(retry);
      await visibleTarget(alert.getByRole("link", { name: "画像を別のタブで開く" }));
      const background = await alert.evaluate((node) => getComputedStyle(node).backgroundColor);
      assert.match(background, /^rgba\(8, 15, 26, 0\.94/);
      await retry.tap();
      await page
        .locator('.gallery-tour-full-image[data-ready="true"][src$="tour-retry=1"]')
        .waitFor();
      await alert.waitFor({ state: "detached" });
      console.log(`PASS ${engine}/${width}: failed poster and delayed tour recovery controls`);
    } finally {
      release();
      await page.close();
    }
  }
} finally {
  await browser.close();
}
