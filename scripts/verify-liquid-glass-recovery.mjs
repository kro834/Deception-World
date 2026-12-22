// BASE_URL=http://127.0.0.1:8082 node scripts/verify-liquid-glass-recovery.mjs
// Faults live solely in a disposable browser context; no server state changes.
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { checkedUrl } from "./browser-guard.mjs";

const base = new URL(checkedUrl(process.env.BASE_URL ?? "http://127.0.0.1:8082"));
const browser =
  process.env.BROWSER === "webkit"
    ? await webkit.launch()
    : await chromium.launch({
        ...(process.env.PW_BROWSER_EXECUTABLE
          ? { executablePath: process.env.PW_BROWSER_EXECUTABLE }
          : { channel: process.env.PW_BROWSER_CHANNEL ?? "chrome" }),
        args:
          process.env.PW_SOFTWARE_RENDER === "1"
            ? ["--disable-gpu", "--renderer-process-limit=2"]
            : [],
      });

// A previous installation may reopen with either appearance saved. Ignore
// both keys without reading, deleting or synchronising the user's preferences.
async function exercise(width, variant) {
  const mobile = width <= 390;
  const context = await browser.newContext({
    viewport: { width, height: mobile ? 844 : 900 },
    hasTouch: mobile,
    reducedMotion: "reduce",
  });
  const retired = [];
  const errors = [];
  try {
    await context.route("**/*", (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (/liquid-glass|glass-chrome|dream-poster-refraction|dream-liquid-optics|button-style/.test(url.pathname)) {
        retired.push(url.pathname);
        return route.abort();
      }
      return url.origin === base.origin && ["GET", "HEAD"].includes(request.method())
        ? route.continue() : route.abort();
    });
    await context.addInitScript(({ origin, saved }) => {
      if (location.origin !== origin) return;
      const keys = ["dw-button-style", "dw-glass-variant"];
      if (saved) {
        localStorage.setItem(keys[0], "liquid");
        localStorage.setItem(keys[1], saved);
      }
      window.obsoletePreferences = [];
      for (const method of ["getItem", "setItem", "removeItem"]) {
        const original = Storage.prototype[method];
        Storage.prototype[method] = function (key, ...values) {
          if (keys.includes(key)) window.obsoletePreferences.push([method, key]);
          return original.call(this, key, ...values);
        };
      }
    }, { origin: base.origin, saved: variant });
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    const menu = page.locator("#site-side-panel");
    const quality = menu.getByRole("group", { name: "描画品質" });
    const opener = page.getByRole("button", { name: "メニューを開く", exact: true });
    const verifyAbsent = async () => {
      assert.equal(await page.locator([
        "[data-button-style]", "[data-button-style-load]", "[data-glass-variant]",
        "[data-glass-ready]", "[data-glass-lens]", "[data-liquid-lens]",
        "[data-liquid-glass-sheet]", ".liquid-pointer-glow", ".liquid-glass-defs",
        ".glass-spec", ".dream-poster-optics", ".liquid-refraction-canvas",
        ".ios-slide-open-lens", ".side-panel-glass-variant",
      ].join(",")).count(), 0);
      assert.equal(await menu.getByText(/リキッドグラス|ガラスの見え方/).count(), 0);
      assert.deepEqual(await page.evaluate(() => ({
        keys: window.obsoletePreferences, loader: "__dwLiquidGlassSheets" in window,
      })), { keys: [], loader: false });
      assert.deepEqual(retired, []);
      assert.deepEqual(errors, []);
    };
    await page.goto(new URL("/world", base).href, { waitUntil: "domcontentloaded" });
    for (const phase of ["open", "reload"]) {
      if (phase === "reload") await page.reload({ waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => !document.documentElement.hasAttribute("data-loading"));
      if (mobile) await opener.tap();
      else await opener.press("Enter");
      await menu.locator("#command-atlas-tab-system").click();
      await quality.waitFor();
      const high = quality.getByRole("button", { name: "高品質", exact: true });
      assert.equal(await high.getAttribute("aria-pressed"), "true");
      assert.equal(await quality.getByRole("button").count(), 2);
      await high.focus();
      await page.evaluate(() => {
        for (const [key, newValue] of [["dw-button-style", "liquid"], ["dw-glass-variant", "tinted"]]) {
          dispatchEvent(new StorageEvent("storage", { key, newValue, storageArea: localStorage }));
        }
        dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
      });
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      await verifyAbsent();
      assert.ok(await high.evaluate((el) => document.activeElement === el), "no focus handoff to a removed switch");
      await page.keyboard.press("Escape");
      await menu.waitFor({ state: "hidden" });
    }
    await page.goto(new URL("/dream-chapter", base).href, { waitUntil: "domcontentloaded" });
    await page.locator(".dream-poster-controls").first().waitFor({ state: "attached" });
    await page.locator(".dream-poster-controls").first().scrollIntoViewIfNeeded();
    await verifyAbsent();
    console.log("PASS", width, variant ?? "fresh", "no retired controls, scripts, sheets, storage access or focus changes");
  } finally {
    await context.close();
  }
}

try {
  for (const [width, variant] of [[320, "tinted"], [390, "clear"], [1280, "tinted"], [1280, null]])
    await exercise(width, variant);
} finally {
  await browser.close();
}
