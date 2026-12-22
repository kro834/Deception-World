import assert from "node:assert/strict";
import { chromium } from "playwright";
// 2026-11-23: the menu is an orbital dial; a row is shown once its region is chosen.
import { showMenuRow } from "./verify-menu-region.mjs";

const base = process.env.BASE_URL || "http://127.0.0.1:8082";
const browser = await chromium.launch({ channel: process.env.PW_BROWSER_CHANNEL || "chrome" });
const results = [];
try {
  for (const width of [320, 390, 1280]) {
    for (const recovery of ["reload", "world"]) {
      const page = await browser.newPage({
        viewport: { width, height: 844 },
        reducedMotion: "reduce",
      });
      await page.goto(new URL("/world", base).href);
      await page.waitForTimeout(1200);
      const refuseChunk = (route) => route.abort("failed");
      await page.route("**/assets/rexonance-saga-*.js", refuseChunk);
      await page.locator(".side-panel-trigger").click();
      await showMenuRow(page, '.side-panel-links a[href="/rexonance-saga#top"]');
      await page.locator('.side-panel-links a[href="/rexonance-saga#top"]').click();
      await page.locator(".app-load-error").waitFor({ timeout: 20000 });
      assert.match(
        await page.locator(".app-load-error").innerText(),
        /ページを読み込めませんでした/,
      );
      const layout = await page.evaluate(() => ({
        overflow: document.documentElement.scrollWidth > innerWidth + 1,
        heights: [...document.querySelectorAll(".app-load-error-actions > *")].map(
          (node) => node.getBoundingClientRect().height,
        ),
      }));
      assert.equal(layout.overflow, false);
      assert.ok(layout.heights.every((height) => height >= 48));
      if (process.env.QA_SCREENSHOT_DIR && recovery === "reload") {
        await page.screenshot({ path: `${process.env.QA_SCREENSHOT_DIR}/load-error-${width}.png` });
      }
      await page.unroute("**/assets/rexonance-saga-*.js", refuseChunk);
      if (recovery === "reload") {
        await page.getByRole("button", { name: "ページを再読み込み" }).click();
        await page.locator(".rxs-page").waitFor();
      } else {
        await page.getByRole("link", { name: "WORLD ARCHIVEへ戻る" }).click();
        await page.waitForURL("**/world");
        await page.locator(".hero#top").waitFor();
      }
      assert.equal(await page.locator(".app-load-error").count(), 0);
      results.push({ width, recovery, pass: true });
      await page.close();
    }
  }
  // No connection. The site's own navigation keeps the page being read; the
  // router's plain links open the recovery page in place. Neither may hand the
  // reader to the browser's error page, and both work once the network is back.
  {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      reducedMotion: "reduce",
    });
    const page = await context.newPage();
    await page.goto(new URL("/world", base).href);
    await page.waitForTimeout(1200);
    const link = '.side-panel-links a[href="/library"]';
    await page.locator(".side-panel-trigger").click();
    await showMenuRow(page, link);
    await context.setOffline(true);
    await page.locator(link).click();
    const panel = page.locator(".route-load-delay");
    await panel.waitFor({ timeout: 20000 });
    assert.equal(new URL(page.url()).pathname, "/world");
    assert.ok(await page.locator("main.site-shell").isVisible());
    await panel.locator("a").first().click();
    await page.waitForTimeout(300);
    assert.equal(new URL(page.url()).pathname, "/world", "the retry waits for the connection");
    await context.setOffline(false);
    await panel.locator("a").first().click();
    await page.locator("main#library-main, .library-intro-copy").first().waitFor({ timeout: 20000 });
    results.push({ recovery: "offline menu", pass: true });

    await page.goto(new URL("/gallery", base).href);
    await page.locator(".gallery-brand").waitFor();
    await page.waitForFunction(() =>
      Object.keys(document.querySelector(".gallery-brand") ?? {}).some((key) => key.startsWith("__reactProps")),
    );
    await context.setOffline(true);
    await page.locator(".gallery-brand").click();
    const error = page.locator(".app-load-error");
    await error.waitFor({ timeout: 20000 });
    assert.match(await error.innerText(), /オフラインです。/);
    const reload = page.getByRole("button", { name: "ページを再読み込み" });
    assert.ok(await reload.isDisabled());
    await context.setOffline(false);
    await reload.click();
    await page.locator(".hero#top").waitFor({ timeout: 20000 });
    results.push({ recovery: "offline router link", pass: true });
    await context.close();
  }
  console.log(JSON.stringify({ results }, null, 2));
} finally {
  await browser.close();
}
