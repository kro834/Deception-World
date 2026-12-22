// BASE_URL=http://127.0.0.1:8586 BROWSER=webkit node scripts/verify-core-controls.mjs
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { checkedUrl } from "./browser-guard.mjs";

const origin = new URL(checkedUrl(process.env.BASE_URL ?? "http://127.0.0.1:8586")).origin;
const isWebKit = process.env.BROWSER === "webkit";
const browser = isWebKit
  ? await webkit.launch()
  : await chromium.launch(
      process.env.PW_BROWSER_EXECUTABLE
        ? { executablePath: process.env.PW_BROWSER_EXECUTABLE }
        : { channel: process.env.PW_BROWSER_CHANNEL ?? "chrome" },
    );
const widths = process.env.PW_VIEWPORT_WIDTH ? [Number(process.env.PW_VIEWPORT_WIDTH)] : [1440, 390, 320];
const retiredDom = [
  "html[data-button-style]",
  "html[data-button-style-load]",
  "html[data-glass-variant]",
  "html[data-glass-ready]",
  "html[data-liquid-lens]",
  "link[data-liquid-glass-sheet]",
  "[data-glass-lens]",
  "#dw-glass-lens",
  ".dream-poster-optics",
].join(", ");

const menuTrigger = (page) => page.getByRole("button", { name: "メニューを開く", exact: true });
const menu = (page) => page.getByRole("dialog", { name: "サイトメニュー" });
const activate = (control, touch) => (touch ? control.tap() : control.press("Enter"));

async function visit(page, path) {
  await page.goto(new URL(path, origin).href, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => !document.documentElement.hasAttribute("data-loading"));
}

async function openMenu(page, touch) {
  await activate(menuTrigger(page), touch);
  await menu(page).waitFor();
}

async function closeMenu(page, touch) {
  await page.keyboard.press("Escape");
  await menu(page).waitFor({ state: "hidden" });
  if (!touch) {
    await page.waitForFunction(() => document.activeElement?.matches(".side-panel-trigger"));
  }
}

async function verifyDashboard(page, touch) {
  await visit(page, "/");
  await activate(page.locator("#command-deck-tab-world[role=tab]"), touch);
  await page.locator('.command-deck[data-scene="world"]').waitFor();
  const next = page.locator(".command-deck").getByRole("button", { name: "次のビジュアル", exact: true });
  await next.click({ trial: true });
  const before = await next.boundingBox();
  assert.ok(before.width >= 44 && before.height >= 44);
  const countSelector = ".command-deck-art-count b";
  const count = await page.locator(countSelector).textContent();
  if (touch) {
    await next.tap();
  } else {
    await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2);
    await page.mouse.down();
    try {
      const pressed = await next.boundingBox();
      assert.ok(Math.abs(pressed.width - before.width) < 1 && Math.abs(pressed.height - before.height) < 1);
    } finally {
      await page.mouse.up();
    }
  }
  await page.waitForFunction(
    ([selector, previous]) => document.querySelector(selector)?.textContent !== previous,
    [countSelector, count],
  );
  const after = await next.boundingBox();
  assert.ok(Math.abs(after.width - before.width) < 1 && Math.abs(after.height - before.height) < 1);
  assert.equal(await page.locator(retiredDom).count(), 0);
}

async function verifyQuality(page, touch) {
  await visit(page, "/library");
  for (const economy of [true, false]) {
    await openMenu(page, touch);
    await activate(menu(page).locator("#command-atlas-tab-system"), touch);
    const group = menu(page).getByRole("group", { name: "描画品質", exact: true });
    const high = group.getByRole("button", { name: "高品質", exact: true });
    const light = group.getByRole("button", { name: "軽量", exact: true });
    for (const button of [high, light]) {
      await button.waitFor();
      const bounds = await button.boundingBox();
      assert.ok(bounds.width >= 44 && bounds.height >= 44);
    }
    assert.equal(await (economy ? high : light).getAttribute("aria-pressed"), "true");
    assert.equal(await menu(page).getByRole("switch", { name: /リキッドグラス/ }).count(), 0);
    const reload = page.waitForEvent("framenavigated", {
      predicate: (frame) => frame === page.mainFrame() && new URL(frame.url()).pathname === "/library",
    });
    await activate(economy ? light : high, touch);
    await reload;
    await page.waitForFunction(
      (lightweight) => (document.documentElement.dataset.worldEffects === "economy") === lightweight,
      economy,
    );
    await menu(page).waitFor({ state: "hidden" });
  }
  await openMenu(page, touch);
  await closeMenu(page, touch);
}

async function verifyQuickSearch(page, touch, path) {
  await visit(page, path);
  await openMenu(page, touch);
  await activate(
    menu(page).getByRole("button", { name: "クイック検索", exact: true }).filter({ visible: true }).first(),
    touch,
  );
  const quick = page.locator("dialog.quick-search");
  const input = quick.getByRole("combobox");
  await input.waitFor();
  await input.fill("ゼウス");
  await quick.locator(".quick-search-option.is-record").first().waitFor();
  await input.press("ArrowDown");
  await quick.locator('[role="combobox"][aria-activedescendant]').waitFor();
  const paint = await quick.locator(".quick-search-panel").evaluate((node) => {
    const style = getComputedStyle(node);
    return {
      backdrop: style.backdropFilter || style.webkitBackdropFilter || "none",
      backgroundImage: style.backgroundImage,
      forcedColors: matchMedia("(forced-colors: active)").matches,
    };
  });
  assert.equal(paint.backdrop, "none", "quick search uses its opaque panel");
  if (paint.forcedColors) {
    // Chromium preserves one "none" per gradient layer in forced colors.
    for (const layer of paint.backgroundImage.split(",")) assert.equal(layer.trim(), "none");
  }
  assert.equal(await page.locator(retiredDom).count(), 0);
  await input.press("Escape");
  assert.equal(await input.inputValue(), "");
  await page.keyboard.press("Escape");
  await quick.waitFor({ state: "hidden" });
}

async function verifyDreamPoster(page, touch) {
  await page.locator(".dream-screening-trigger:not(:disabled)").waitFor();
  const next = page.getByRole("button", { name: "次のポスターを表示", exact: true });
  const poster = page.locator(".dream-poster-current > img");
  const lock = page.locator(".dream-poster-lock");
  await next.scrollIntoViewIfNeeded();
  if ((await lock.getAttribute("aria-pressed")) === "false") await activate(lock, touch);
  await next.focus();
  await page.waitForFunction(() => document.querySelector(".dream-poster-current > img")?.naturalWidth > 0);
  const armed = await next.boundingBox();
  assert.ok(armed.width >= 44 && armed.height >= 44);
  // The navigation belongs to the whole figure, including its margins.
  const artwork = await page.locator(".dream-poster-current").boundingBox();
  assert.ok(
    armed.x >= artwork.x - 1 && armed.y >= artwork.y - 1 &&
    armed.x + armed.width <= artwork.x + artwork.width + 1 &&
    armed.y + armed.height <= artwork.y + artwork.height + 1,
    "poster steppers remain inside the figure",
  );
  const source = await poster.evaluate((image) => image.currentSrc);
  await next.press("Enter");
  await page.waitForFunction((previous) => {
    const image = document.querySelector(".dream-poster-current > img");
    return image?.complete && image.naturalWidth && image.currentSrc !== previous;
  }, source);
  assert.ok(await next.evaluate((button) => button === document.activeElement));
  if (touch) {
    const selected = page.locator('.dream-poster-thumbnails [aria-selected="true"]');
    const id = await selected.getAttribute("id");
    await next.tap();
    await page.waitForFunction((previous) =>
      document.querySelector('.dream-poster-thumbnails [aria-selected="true"]')?.id !== previous,
    id);
  }
  assert.equal(await page.locator(retiredDom).count(), 0);
}

try {
  for (const width of widths) {
    const touch = width < 600;
    const context = await browser.newContext({
      viewport: { width, height: width <= 320 ? 740 : touch ? 844 : 900 },
      hasTouch: touch,
      reducedMotion: touch ? "reduce" : "no-preference",
      serviceWorkers: "block",
    });
    try {
      await context.route("**/*", (route) =>
        new URL(route.request().url()).origin === origin ? route.continue() : route.abort(),
      );
      await context.addInitScript((localOrigin) => {
        if (location.origin !== localOrigin) return;
        localStorage.setItem("dw-button-style", "liquid");
        localStorage.setItem("dw-glass-variant", "tinted");
      }, origin);
      const page = await context.newPage();
      page.setDefaultTimeout(25_000);
      const errors = [];
      const retiredRequests = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("request", (request) => {
        const address = request.url();
        if (/liquid-glass|dream-poster-refraction|glass-chrome/.test(new URL(address).pathname))
          retiredRequests.push(address);
      });
      await verifyDashboard(page, touch);
      await verifyQuality(page, touch);
      await verifyQuickSearch(page, touch, "/world");
      await verifyQuickSearch(page, touch, "/dream-chapter");
      await verifyDreamPoster(page, touch);
      if (!isWebKit && !touch) {
        await page.emulateMedia({ contrast: "more", forcedColors: "active" });
        await verifyQuickSearch(page, touch, "/world");
      }
      assert.deepEqual(retiredRequests, [], "old saved preferences never load the retired assets");
      assert.deepEqual(errors, []);
      console.log("PASS " + width + "px: dashboard, settings, quick search, Dream poster and legacy preferences");
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}
