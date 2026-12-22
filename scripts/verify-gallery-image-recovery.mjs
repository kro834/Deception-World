// BASE_URL=http://127.0.0.1:4413 node scripts/verify-gallery-image-recovery.mjs
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { browserChannel, localEnvironment, localUrl } from "./harness/runtime.mjs";

const base = localUrl(process.env.BASE_URL || "http://127.0.0.1:4413");
const print = ".artwork-stage__image--current .gallery-feature-open img";
const card = '[data-gallery-artwork="g08"] .gallery-work-frame img';
const post = {
  id: "u-12345678-1234-4123-8123-123456789abc",
  sequence: 1,
  width: 1024,
  height: 1536,
  createdAt: "2026-12-01T00:00:00Z",
  url: "/fixture/original.webp",
  variants: [{ width: 480, url: "/fixture/thumbnail.webp" }],
};

for (const type of [chromium, webkit]) {
  const browser = await type.launch({
    env: localEnvironment(),
    channel: type === chromium ? browserChannel() : undefined,
  });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
    page.setDefaultTimeout(10000);
    const requests = [];
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    // Exercise offline waiting without interrupting the local app's own script downloads.
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "onLine", { configurable: true, value: false });
    });
    await page.route("**/*", (route) => {
      const request = route.request();
      const { origin, pathname, searchParams } = new URL(request.url());
      if (origin !== base || request.method() !== "GET") return route.abort();
      if (pathname === "/api/gallery")
        return route.fulfill({ json: { posts: [post], titles: {}, viewer: { signedIn: false } } });
      if (pathname.startsWith("/api/")) return route.abort();
      const retry = searchParams.get("retry");
      if (pathname.startsWith("/fixture/")) {
        requests.push({ pathname, retry });
        return route.fulfill({ path: "public/gallery/g01-480.webp" });
      }
      if (/^\/gallery\/g(03|08)-/.test(pathname) || /^\/gallery\/g04-(?!288)/.test(pathname)) {
        requests.push({ pathname, retry });
        if (!retry || pathname.startsWith("/gallery/g04-"))
          return route.fulfill({ status: 503, body: "Unavailable" });
      }
      return route.continue();
    });

    await page.goto(base + "/gallery", { waitUntil: "domcontentloaded" });
    await page.locator(".gallery-arrival").waitFor({ state: "hidden" });
    await page.locator(card).scrollIntoViewIfNeeded();
    await page.waitForFunction((selector) => {
      const image = document.querySelector(selector);
      return image?.currentSrc && image.complete && !image.naturalWidth;
    }, card);
    const failedSize = await page.locator(card).evaluate((image) => image.clientWidth);
    const gridRequests = () =>
      requests.filter(({ pathname }) => pathname.startsWith("/gallery/g08-"));
    assert.ok(failedSize > 0 && failedSize < 200, "broken thumbnail widened its frame");
    assert.deepEqual(gridRequests(), [{ pathname: "/gallery/g08-288.webp", retry: null }]);
    assert.ok(!requests.some(({ retry }) => retry), "retried offline");
    await page.evaluate(() => {
      delete navigator.onLine;
      window.dispatchEvent(new Event("online"));
    });
    for (const selector of [card, print]) {
      await page.waitForFunction((selector) => {
        const image = document.querySelector(selector);
        return image?.naturalWidth && new URL(image.currentSrc).searchParams.get("retry") === "1";
      }, selector);
    }
    assert.equal(await page.locator(card).evaluate((image) => image.clientWidth), failedSize);
    assert.deepEqual(
      gridRequests().map(({ retry }) => retry),
      [null, "1"],
    );
    const retryFailed = page.waitForResponse(
      (response) =>
        /\/gallery\/g04-\d+\.webp\?retry=1$/.test(response.url()) && response.status() === 503,
    );
    await page.locator('.gallery-stage-candidates [aria-label="004をプレビュー"]').tap();
    await page.locator(".artwork-stage__error[role=alert]").waitFor();
    await retryFailed;
    assert.ok(await page.locator(".artwork-stage__error[role=alert]").isVisible());
    await page.locator('.gallery-stage-candidates [aria-label="002をプレビュー"]').tap();
    await page.waitForFunction((selector) => {
      const image = document.querySelector(selector);
      return image?.naturalWidth && image.currentSrc.includes("/g02-");
    }, print);
    // At 390 CSS px and DPR 1 the stage first selects 480w. When that
    // fails, ArtworkStage drops srcset and tries the 900w src. Pin both
    // URLs so an extra request for either width cannot pass as a fallback.
    assert.deepEqual(
      requests.filter(({ pathname }) => pathname.startsWith("/gallery/g04-")),
      [
        { pathname: "/gallery/g04-480.webp", retry: null },
        { pathname: "/gallery/g04-900.webp", retry: null },
        { pathname: "/gallery/g04-900.webp", retry: "1" },
      ],
      "the responsive print falls back once and retries only that fallback once",
    );

    const beforeFilter = gridRequests();
    await page.locator(".gallery-search input").fill("U001");
    await page.waitForFunction(() => document.querySelectorAll(".gallery-work-open").length === 1);
    const uploaded = page.locator(".gallery-work-open img");
    await uploaded.scrollIntoViewIfNeeded();
    await page.waitForFunction(
      () => document.querySelector(".gallery-work-open img")?.naturalWidth,
    );
    assert.match(
      await uploaded.evaluate((image) => image.currentSrc),
      /\/fixture\/thumbnail\.webp$/,
    );
    assert.ok(
      !requests.some(({ pathname }) => pathname === post.url),
      "unneeded original download",
    );
    assert.deepEqual(gridRequests(), beforeFilter, "filtering downloaded a removed thumbnail");
    assert.deepEqual(errors, []);
    await page.close();

    // A real offline context differs from a 503. The selected print may have
    // to wait indefinitely. The old work must not be presented under its number.
    for (const width of [320, 390]) {
      const context = await browser.newContext({
        viewport: { width, height: 844 },
        hasTouch: true,
        serviceWorkers: "block",
      });
      try {
        const preview = await context.newPage();
        preview.setDefaultTimeout(10000);
        preview.on("pageerror", (error) => errors.push(error.message));
        await preview.route("**/*", (route) => {
          const { origin, pathname } = new URL(route.request().url());
          if (origin !== base || route.request().method() !== "GET") return route.abort();
          if (pathname === "/api/gallery")
            return route.fulfill({ json: { posts: [], titles: {} } });
          return pathname.startsWith("/api/") ? route.abort() : route.continue();
        });
        await preview.goto(base + "/gallery", { waitUntil: "networkidle" });
        await preview.waitForFunction((selector) => {
          const image = document.querySelector(selector);
          return image?.naturalWidth && image.currentSrc.includes("/g03-");
        }, print);
        if (type === chromium) {
          // Do not let an ElementHandle pin the parser-started print.
          await preview.evaluate((selector) => {
            window.firstGalleryPrint = new WeakRef(document.querySelector(selector));
          }, print);
        }
        await context.setOffline(true);
        await preview.locator('.gallery-stage-candidates [aria-label="004をプレビュー"]').tap();
        const alert = preview
          .getByRole("alert")
          .filter({ hasText: "画像を読み込めませんでした。" });
        await alert.waitFor();
        assert.equal(await preview.locator(".gallery-feature figcaption").innerText(), "004");
        assert.equal(await preview.locator(".artwork-stage__image--out").count(), 0);
        assert.equal(
          await preview.locator(".artwork-stage__image--current :is(a, button):visible").count(),
          0,
        );
        await alert.tap();
        assert.equal(await preview.locator("dialog[open]").count(), 0);
        await context.setOffline(false);
        await preview.waitForFunction((selector) => {
          const image = document.querySelector(selector);
          return image?.naturalWidth && image.currentSrc.includes("/g04-");
        }, print);
        await alert.waitFor({ state: "hidden" });
        await preview.locator(print).tap();
        await preview.locator(".gallery-viewer[open]").waitFor();
        assert.equal(new URL(preview.url()).searchParams.get("work"), "g04");
        await preview.keyboard.press("Escape");
        await preview.locator(".gallery-viewer[open]").waitFor({ state: "hidden" });
        if (type === chromium) {
          const cdp = await context.newCDPSession(preview);
          await cdp.send("Runtime.releaseObjectGroup", { objectGroup: "console" });
          for (let round = 0; round < 3; round++) await cdp.send("HeapProfiler.collectGarbage");
          assert.ok(await preview.evaluate(() => !window.firstGalleryPrint.deref()),
            "the retired gallery print is still held by a viewport listener");
        }
        assert.deepEqual(errors, []);
      } finally {
        await context.close();
      }
    }
    console.log(type.name(), "gallery image recovery, persistent failure and post thumbnail: ok");
  } finally {
    await browser.close();
  }
}
