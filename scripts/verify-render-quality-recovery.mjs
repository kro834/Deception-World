// BASE_URL=http://127.0.0.1:8082 PW_BROWSER_EXECUTABLE=/usr/bin/chromium node scripts/verify-render-quality-recovery.mjs
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { RENDER_QUALITY_HISTORY_KEY, RENDER_QUALITY_KEY } from "../src/lib/render-quality.ts";
import { localUrl } from "./harness/runtime.mjs";

const origin = localUrl(process.env.BASE_URL ?? "http://127.0.0.1:8082");
const isWebKit = process.env.BROWSER === "webkit";
const browser = isWebKit
  ? await webkit.launch()
  : await chromium.launch(
      process.env.PW_BROWSER_EXECUTABLE
        ? { executablePath: process.env.PW_BROWSER_EXECUTABLE }
        : { channel: process.env.PW_BROWSER_CHANNEL ?? "chrome" },
    );
const damaged = "{broken";
const quotaKey = "dw-test-render-quality-quota";
const sentinelKey = "dw-test-unrelated-preference";
const menu = (page) => page.getByRole("dialog", { name: "サイトメニュー" });
const activate = (button, touch) => (touch ? button.tap() : button.press("Enter"));

async function openQuality(page, touch) {
  await page.waitForFunction(
    () =>
      document.documentElement.hasAttribute("data-press-ready") &&
      !document.querySelector("html[data-loading], .load-gate"),
  );
  const open = page.getByRole("button", { name: "メニューを開く", exact: true });
  await activate(open, touch);
  await menu(page).getByRole("tab", { name: "設定", exact: true }).click();
  return menu(page).getByRole("group", { name: "描画品質", exact: true });
}

try {
  console.log(`Testing ${browser.browserType().name()} ${browser.version()} on /library`);
  for (const width of [1440, 390]) {
    const touch = width === 390;
    const context = await browser.newContext({
      viewport: { width, height: touch ? 844 : 900 },
      hasTouch: touch,
      reducedMotion: "reduce",
      serviceWorkers: "block",
    });
    try {
      await context.route("**/*", (route) => {
        const request = route.request();
        return new URL(request.url()).origin === origin &&
          ["GET", "HEAD"].includes(request.method())
          ? route.continue()
          : route.abort();
      });
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.addInitScript(
        ({ origin, key, damaged, quotaKey, sentinelKey }) => {
          if (location.origin !== origin) return;
          if (!sessionStorage.getItem(quotaKey)) {
            localStorage.setItem(key, damaged);
            localStorage.setItem(sentinelKey, "untouched");
            sessionStorage.setItem(quotaKey, "full");
          }
          const setItem = Storage.prototype.setItem;
          Storage.prototype.setItem = function (name, value) {
            if (
              this === localStorage &&
              name === key &&
              sessionStorage.getItem(quotaKey) === "full"
            ) {
              throw new DOMException("Fixture storage limit", "QuotaExceededError");
            }
            return setItem.call(this, name, value);
          };
        },
        { origin, key: RENDER_QUALITY_KEY, damaged, quotaKey, sentinelKey },
      );
      const state = () =>
        page.evaluate(
          ({ key, entryKey }) => ({
            raw: localStorage.getItem(key),
            entry: history.state?.[entryKey],
            economy: document.documentElement.dataset.worldEffects === "economy",
          }),
          { key: RENDER_QUALITY_KEY, entryKey: RENDER_QUALITY_HISTORY_KEY },
        );

      await page.goto(`${origin}/library`, { waitUntil: "domcontentloaded" });
      const quality = await openQuality(page, touch);
      const light = quality.getByRole("button", { name: "軽量", exact: true });
      assert.equal(await quality.getByRole("button", { name: "高品質", pressed: true }).count(), 1);
      assert.deepEqual(await state(), { raw: damaged, entry: undefined, economy: false });
      const reload = page.waitForEvent("framenavigated", {
        predicate: (frame) => frame === page.mainFrame() && frame.url() === `${origin}/library`,
      });
      await activate(light, touch);
      await reload;
      await page.waitForFunction(() => document.documentElement.dataset.worldEffects === "economy");
      assert.equal((await state()).raw, damaged);
      assert.equal((await state()).entry?.quality, "lightweight");
      const reopened = await openQuality(page, touch);
      const active = reopened.getByRole("button", { name: "軽量", exact: true, pressed: true });
      await active.waitFor();
      console.log(
        `${width}px: broken JSON defaulted to high; quota fallback restored lightweight after reload`,
      );

      const fallback = await state();
      const loadedAt = await page.evaluate(() => performance.timeOrigin);
      await activate(active, touch);
      assert.deepEqual(
        await state(),
        fallback,
        "a second quota failure must preserve the fallback",
      );

      await page.evaluate((key) => sessionStorage.setItem(key, "available"), quotaKey);
      await activate(active, touch);
      const persisted = await state();
      assert.equal(persisted.economy, true);
      assert.notEqual(
        persisted.raw,
        damaged,
        "choosing the already active fallback must retry persistence",
      );
      assert.equal(JSON.parse(persisted.raw).quality, "lightweight");
      assert.equal(persisted.entry, undefined, "the stored choice supersedes the entry fallback");
      assert.equal(await page.evaluate(() => performance.timeOrigin), loadedAt, "no extra reload");
      assert.equal(
        await page.evaluate((key) => localStorage.getItem(key), sentinelKey),
        "untouched",
      );
      assert.deepEqual(errors, []);
      const fresh = await context.newPage();
      await fresh.goto(`${origin}/library`, { waitUntil: "domcontentloaded" });
      assert.equal(await fresh.locator("html").getAttribute("data-world-effects"), "economy");
      console.log(`PASS ${width}px: retry persisted the selected quality for a new history entry`);
    } catch (error) {
      console.error(`FAIL ${width}px`, error);
      process.exitCode = 1;
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}
