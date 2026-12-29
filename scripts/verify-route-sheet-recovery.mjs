import assert from "node:assert/strict";
import { chromium } from "playwright";
import { browserChannel, localUrl } from "./harness/runtime.mjs";
import { showMenuRow } from "./verify-menu-region.mjs";

const base = localUrl(process.env.BASE_URL || "http://127.0.0.1:8082");
const sheet = /\/assets\/styles-search-[\w-]{8}\.css$/;
const chunk = /\/assets\/search-route-page-[\w-]{8}\.js$/;
const browser = await chromium.launch({ channel: browserChannel() });

try {
  for (const scenario of ["restored", "healthy", "stylesheet-still-down"]) {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      reducedMotion: "reduce",
      serviceWorkers: "block",
    });
    const page = await context.newPage();
    const requests = { css: [], js: [] };
    const bothRequests = Promise.withResolvers();
    const inject = scenario !== "healthy";
    try {
      await context.route(
        (url) => url.origin !== base || sheet.test(url.pathname) || chunk.test(url.pathname),
        async (route) => {
          const url = new URL(route.request().url());
          if (url.origin !== base) return route.abort("blockedbyclient");
          const kind = sheet.test(url.pathname) ? "css" : "js";
          const queries = requests[kind];
          queries.push(url.search);
          if (requests.css.length && requests.js.length) bothRequests.resolve();
          if (!inject || (queries.length > 1 && (kind === "js" || scenario === "restored")))
            return route.continue();
          // Both assets are in flight before the first two responses fail.
          await bothRequests.promise;
          return route.fulfill({ status: 503, headers: { "cache-control": "no-store" }, body: "" });
        },
      );

      await page.goto(new URL("/world", base).href, { waitUntil: "domcontentloaded" });
      await page.waitForFunction(() =>
        !document.documentElement.hasAttribute("data-loading") &&
        Object.keys(document.querySelector(".side-panel-trigger") ?? {}).some((key) =>
          key.startsWith("__reactProps"),
        ),
      );
      assert.deepEqual(requests, { css: [], js: [] }, "only the menu journey asks for the assets");
      const documentStart = await page.evaluate(() => performance.timeOrigin);
      const row = '.side-panel-links a[href="/search"]';
      await page.locator(".side-panel-trigger").first().press("Enter");
      await showMenuRow(page, row);
      await page.locator(row).first().press("Enter");
      await page.waitForURL(`${base}/search`, { waitUntil: "commit" });
      await page.locator("main.search-main").waitFor();
      await page.locator("#search-title:focus").waitFor();

      const hasStyle = scenario !== "stylesheet-still-down";
      await page.waitForFunction(
        ({ pattern, retry, hasStyle }) => {
          const css = [...document.querySelectorAll('head link[rel="stylesheet"]')].find(
            (link) => new RegExp(pattern).test(new URL(link.href).pathname) && !new URL(link.href).search,
          );
          const copy = css?.nextElementSibling;
          const matched = retry ? copy?.href === css?.href + "?retry=1" : Boolean(css);
          const page = document.querySelector(".search-page");
          return Boolean(matched && page) &&
            Boolean(getComputedStyle(page).getPropertyValue("--search-gold").trim()) === hasStyle;
        },
        { pattern: sheet.source, retry: inject, hasStyle },
        { timeout: 10_000 },
      );
      assert.deepEqual(requests.css, inject ? ["", "?retry=1"] : [""]);
      assert.equal(requests.js[0], "");
      assert.equal(requests.js.length, inject ? 2 : 1);
      if (inject) assert.match(requests.js[1], /^\?retry=1-[a-z0-9]+$/);
      assert.equal(await page.evaluate(() => performance.timeOrigin), documentStart);
      assert.equal(await page.locator(".app-load-error, .route-load-delay:not([hidden])").count(), 0);

      await page.goBack({ waitUntil: "commit" });
      await page.waitForURL(`${base}/world`, { waitUntil: "commit" });
      await page.locator("main.site-shell").waitFor();
      assert.equal(await page.evaluate(() => performance.timeOrigin), documentStart);
      console.log(JSON.stringify({ scenario, requests, hasStyle, sameDocument: true, pass: true }));
    } catch (error) {
      console.error(JSON.stringify({ scenario, requests, path: new URL(page.url()).pathname }));
      throw error;
    } finally {
      bothRequests.resolve();
      await context.close();
    }
  }
} finally {
  await browser.close();
}
