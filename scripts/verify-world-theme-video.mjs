// BASE_URL=http://127.0.0.1:18932 PW_BROWSER_EXECUTABLE=/path/to/chromium node scripts/verify-world-theme-video.mjs
// Runs against a local production preview. The external player is stubbed;
// no YouTube account, playback, or external requests are involved.
import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = new URL(process.env.BASE_URL || "http://127.0.0.1:18932");
assert.ok(["localhost", "127.0.0.1", "::1"].includes(base.hostname));
const browser = await chromium.launch({
  ...(process.env.PW_BROWSER_EXECUTABLE
    ? { executablePath: process.env.PW_BROWSER_EXECUTABLE }
    : { channel: "chrome" }),
  args: ["--disable-gpu", "--renderer-process-limit=2"],
});

const waitForWorld = (page) =>
  page.waitForFunction(
    () =>
      document.querySelector(".site-shell")?.getAttribute("data-mirage-boot") === "done" &&
      !document.documentElement.hasAttribute("data-loading") &&
      !document.documentElement.hasAttribute("data-route-scroll-settling"),
  );

try {
  for (const width of [320, 390, 1280]) {
    const context = await browser.newContext({
      viewport: { width, height: 844 },
      hasTouch: width < 600,
      ...(width < 600 ? { isMobile: true } : {}),
      serviceWorkers: "block",
      reducedMotion: "reduce",
    });
    const requests = [];
    await context.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.hostname === "www.youtube.com" || url.hostname === "www.youtube-nocookie.com") {
        requests.push(url.pathname);
        return route.fulfill({
          status: 200,
          contentType: "text/html",
          body: "<title>Player stub</title>",
        });
      }
      return url.origin === base.origin && ["GET", "HEAD"].includes(route.request().method())
        ? route.continue()
        : route.abort();
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    try {
      await page.goto(new URL("/world", base).href, { waitUntil: "domcontentloaded" });
      const ed = page.locator("#ed.theme-video");
      const placeholder = ed.locator(".theme-video-placeholder");
      await placeholder.waitFor({ state: "visible" });
      // Wait for the hydrated World route and release of its scroll lock,
      // not just for server HTML to appear under an active route transition.
      await waitForWorld(page);
      await page.waitForTimeout(700);
      assert.equal(await page.evaluate(() => window.scrollY), 0, "starts at the top");
      assert.equal(await ed.locator("iframe").count(), 0, "no ED iframe on the initial visit");
      assert.ok(!requests.includes("/embed/fglwAtunAj4"), "no ED request before scrolling");
      const dimensions = await placeholder.boundingBox();
      assert.ok(
        dimensions && dimensions.width > 0 && dimensions.height >= 200,
        "the space is reserved",
      );
      assert.equal(await page.locator("#op iframe").count(), 1, "World OP remains an iframe");
      const watch = ed.getByRole("link", { name: /YouTubeで見る/ });
      assert.equal(await watch.getAttribute("href"), "https://www.youtube.com/watch?v=fglwAtunAj4");

      // Test scrolling separately from hash navigation, so a scroll-jump
      // problem is distinguishable from a player-mount problem.
      const iframe = ed.locator('iframe[src*="fglwAtunAj4"]');
      await Promise.all([
        page.waitForResponse(
          (response) => new URL(response.url()).pathname === "/embed/fglwAtunAj4",
        ),
        ed.evaluate((section) => {
          section.scrollIntoView({ block: "start", behavior: "instant" });
        }),
        iframe.waitFor({ state: "visible" }),
      ]);
      assert.equal(await page.evaluate(() => location.hash), "", "normal scroll needs no hash");
      const frame = await iframe.boundingBox();
      assert.ok(Math.abs(frame.width - dimensions.width) < 1);
      assert.ok(Math.abs(frame.height - dimensions.height) < 1, "player does not shift the layout");
      await watch.focus();
      assert.equal(await watch.evaluate((node) => document.activeElement === node), true);
      assert.deepEqual(errors, []);
      if (width === 320) {
        const sameDocument = await context.newPage();
        await sameDocument.goto(new URL("/world", base).href, {
          waitUntil: "domcontentloaded",
        });
        await waitForWorld(sameDocument);
        await sameDocument.evaluate(() => {
          location.hash = "ed";
        });
        await sameDocument.locator('#ed iframe[src*="fglwAtunAj4"]').waitFor();
        await sameDocument.close();

        const deepLink = await context.newPage();
        await deepLink.goto(new URL("/world#ed", base).href, { waitUntil: "domcontentloaded" });
        const directFrame = deepLink.locator('#ed iframe[src*="fglwAtunAj4"]');
        await directFrame.waitFor();
        const landing = await deepLink.evaluate(() => {
          const section = document.getElementById("ed");
          return {
            hash: location.hash,
            top: section.getBoundingClientRect().top,
            margin: parseFloat(getComputedStyle(section).scrollMarginTop),
          };
        });
        assert.equal(landing.hash, "#ed");
        assert.ok(
          Math.abs(landing.top - landing.margin) <= 3,
          `cold #ed aligns with its scroll margin: ${JSON.stringify(landing)}`,
        );
        assert.ok(
          (await directFrame.boundingBox()).height >= 200,
          "cold #ed keeps the 200px floor",
        );
        await deepLink.close();
      }
      console.log(`PASS ${width}: no initial ED, reserved footprint, direct anchor and fallback`);
    } finally {
      await context.close();
    }
  }

  // An engine without IntersectionObserver can still show the player, and the
  // YouTube link is present in server HTML even when JavaScript is unavailable.
  const fallback = await browser.newContext({ javaScriptEnabled: false });
  await fallback.route("**/*", (route) =>
    new URL(route.request().url()).origin === base.origin ? route.continue() : route.abort(),
  );
  const html = await fallback.request.get(new URL("/world#ed", base).href);
  assert.equal(html.status(), 200);
  assert.match(await html.text(), /https:\/\/www\.youtube\.com\/watch\?v=fglwAtunAj4/);
  await fallback.close();

  const oldEngine = await browser.newContext();
  await oldEngine.addInitScript(() => {
    delete window.IntersectionObserver;
  });
  await oldEngine.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.hostname.endsWith("youtube.com") || url.hostname.endsWith("youtube-nocookie.com"))
      return route.fulfill({ status: 200, contentType: "text/html", body: "player" });
    return url.origin === base.origin ? route.continue() : route.abort();
  });
  const oldPage = await oldEngine.newPage();
  await oldPage.goto(new URL("/world", base).href, { waitUntil: "domcontentloaded" });
  await oldPage.locator('#ed iframe[src*="fglwAtunAj4"]').waitFor({ state: "attached" });
  await oldEngine.close();
  console.log("PASS: server fallback link and missing IntersectionObserver");
} finally {
  await browser.close();
}
