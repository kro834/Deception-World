import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
// 2026-11-23: the menu is an orbital dial; a row is shown once its region is chosen.
import { showMenuRow } from "./verify-menu-region.mjs";

const base = process.env.BASE_URL || "http://127.0.0.1:8082";
const browser = await chromium.launch({ channel: process.env.PW_BROWSER_CHANNEL || "chrome" });
const results = [];
try {
  for (const width of process.env.QA_ONE_CASE ? [390] : [390, 1280]) {
    for (const destination of process.env.QA_ONE_CASE
      ? ["zeus"]
      : ["zeus", "form-archive", "saga"]) {
      const path =
        destination === "zeus"
          ? "/managers/zeus"
          : destination === "saga"
            ? "/riders/saga"
            : "/form-archive";
      const page = await browser.newPage({
        viewport: { width, height: 844 },
        reducedMotion: "reduce",
      });
      await page.goto(new URL("/world", base).href);
      await page.waitForTimeout(1200);
      let release;
      const held = new Promise((resolve) => {
        release = resolve;
      });
      let intercepted = false;
      const holdChunk = async (route) => {
        intercepted = true;
        await held;
        await route.continue().catch(() => undefined);
      };
      const chunk = destination === "saga" ? "_id" : destination;
      // Vite emits an eight-character content hash. Match only the route
      // module, not similarly prefixed chunks such as zeus-button or
      // form-archive-index, which cannot prove the route preload stalled.
      const chunkPattern = new RegExp(`/assets/${chunk}-[A-Za-z0-9_-]{8}\\.js(?:\\?.*)?$`);
      await page.route(chunkPattern, holdChunk);
      if (destination === "zeus") {
        await page.locator('#manager-panel-0 a.signal[href="/managers/zeus"]').click();
      } else if (destination === "saga") {
        await page.locator(".side-panel-trigger").click();
        await showMenuRow(page, '.side-panel-links a[href="/riders/saga"]');
        await page.locator('.side-panel-links a[href="/riders/saga"]').click();
      } else {
        await page.locator(".side-panel-trigger").click();
        await showMenuRow(page, '.side-panel-links a[href="/form-archive"]');
        await page.locator('.side-panel-links a[href="/form-archive"]').click();
      }
      await page.waitForFunction(() => document.documentElement.dataset.loading === "true");
      await page.waitForTimeout(13500);
      assert.equal(intercepted, true, "the destination route chunk must actually be held");
      assert.equal(
        await page.locator(".load-gate").count(),
        0,
        "a stalled preload must release its cover",
      );
      assert.equal(await page.evaluate(() => document.documentElement.dataset.loading), undefined);
      assert.equal(
        new URL(page.url()).pathname,
        "/world",
        "timeout must not navigate to a pending route",
      );
      const warning = page.locator(".route-load-delay");
      assert.match(await warning.innerText(), /読み込みが遅れています/);
      assert.equal(
        await warning.getByRole("link", { name: "もう一度開く" }).getAttribute("href"),
        path,
      );
      assert.ok(
        (await warning
          .getByRole("button", { name: "閉じる" })
          .evaluate((node) => node.getBoundingClientRect().height)) >= 44,
      );
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1),
        false,
      );
      // Ciel can be dragged anywhere. Even where its saved location happens
      // to be clear on this device, it must paint below both recovery actions.
      const accessible = await warning.evaluate((panel) => {
        const ciel = document.querySelector("body > .zeus-button");
        return {
          aboveCiel: !ciel || Number(getComputedStyle(panel).zIndex) > Number(getComputedStyle(ciel).zIndex),
          hits: [...panel.querySelectorAll("a, button")].map((action) => {
            const box = action.getBoundingClientRect();
            return action.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
          }),
        };
      });
      assert.deepEqual(accessible, { aboveCiel: true, hits: [true, true] });
      await warning.getByRole("button", { name: "閉じる" }).click();
      release();
      await page.unroute(chunkPattern, holdChunk);
      await page.waitForTimeout(1500);
      assert.equal(
        new URL(page.url()).pathname,
        "/world",
        "late preload completion must not navigate",
      );
      await page.evaluate(() => scrollTo({ top: 400, behavior: "instant" }));
      assert.ok(
        (await page.evaluate(() => scrollY)) > 100,
        "document scrolling must remain available",
      );
      await page.goto(new URL(path, base).href);
      await page
        .locator(destination === "form-archive" ? "#form-archive-frame" : "h1")
        .first()
        .waitFor();
      results.push({ width, destination, pass: true });
      await page.close();
    }
  }
  // A destination's sheets are asked for beside its code, not after it, and the
  // page still appears only with them (src/lib/route-sheets.ts): React shows a
  // page at once when it finds a sheet preloaded under the sheet's own address.
  for (const engine of ["chrome", "webkit"]) {
    const own = engine === "webkit" ? await webkit.launch() : browser;
    const page = await own.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
    await page.goto(new URL("/world", base).href);
    await page.waitForTimeout(1200);
    const code = Promise.withResolvers();
    const sheets = Promise.withResolvers();
    const asked = [];
    await page.route(/\/assets\/search-route-page-[\w-]{8}\.js/, async (route) => {
      await code.promise;
      await route.continue().catch(() => undefined);
    });
    await page.route(/\/assets\/styles-(?:search|ring-library)-[\w-]{8}\.css/, async (route) => {
      asked.push(new URL(route.request().url()).pathname);
      await sheets.promise;
      await route.continue().catch(() => undefined);
    });
    const link = '.side-panel-links a[href="/search"]';
    await page.locator(".side-panel-trigger").click();
    await showMenuRow(page, link);
    await page.locator(link).click();
    for (let tries = 0; asked.length < 2 && tries < 50; tries++) await page.waitForTimeout(100);
    assert.equal(asked.length, 2, `${engine}: the sheets do not wait for the code`);
    code.resolve();
    await page.waitForTimeout(1500);
    const destination = page.locator("main.search-main");
    assert.equal(await destination.count(), 0, `${engine}: the page waits for its sheets`);
    sheets.resolve();
    await destination.waitFor({ timeout: 10_000 });
    assert.equal(
      await page.evaluate(
        () => [...document.querySelectorAll('link[rel="stylesheet"]')].filter((sheet) => !sheet.sheet).length,
      ),
      0,
      `${engine}: every sheet is in when the page appears`,
    );
    assert.equal(asked.length, 2, `${engine}: each sheet is asked for once`);
    results.push({ engine, destination: "search", sheets: "beside the code", pass: true });
    if (own === browser) await page.close();
    else await own.close();
  }
  console.log(JSON.stringify({ results }, null, 2));
} finally {
  await browser.close();
}
