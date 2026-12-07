// BASE_URL=http://127.0.0.1:8586 node scripts/verify-deception-liquid-glass.mjs
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { checkedUrl } from "./browser-guard.mjs";

const base = checkedUrl(process.env.BASE_URL ?? "http://127.0.0.1:8586");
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
const menuName = "メニューを開く";
const menu = (page) => page.getByRole("dialog", { name: "サイトメニュー" });
const nextArt = (page) => page.getByRole("button", { name: "次のビジュアル", exact: true });
const worldTab = (page) => page.locator("#command-deck-tab-world[role=tab]");
const works = (page) => page.locator(".command-deck-scene-buttons");
const sceneStyle = (page) =>
  works(page).evaluate((node) => {
    const style = getComputedStyle(node);
    return [style.backgroundImage, style.boxShadow];
  });
const artworkStyle = (page) =>
  nextArt(page).evaluate((button) => {
    const style = getComputedStyle(button.querySelector("svg"));
    return { scale: style.scale, duration: style.transitionDuration };
  });

async function openSettings(page, touch) {
  await page.waitForFunction(() => !document.documentElement.hasAttribute("data-loading"));
  const trigger = page.getByRole("button", { name: menuName, exact: true });
  if (touch) await trigger.tap();
  else await trigger.press("Enter");
  await menu(page).waitFor();
  await menu(page).locator("#command-atlas-tab-system").click();
}

async function setGlass(page, on, touch) {
  await openSettings(page, touch);
  const toggle = menu(page).getByRole("switch", { name: /ボタン：リキッドグラス/ });
  assert.equal(await toggle.getAttribute("aria-checked"), String(!on));
  if (touch) await toggle.tap();
  else await toggle.press("Space");
  await page.waitForFunction(
    (enabled) => (document.documentElement.dataset.buttonStyle === "liquid") === enabled,
    on,
  );
  await page.keyboard.press("Escape");
  await menu(page).waitFor({ state: "hidden" });
  if (!touch)
    await page.waitForFunction(() => document.activeElement?.matches(".side-panel-trigger"));
}

async function holdArt(page, shouldShrink) {
  const next = nextArt(page);
  await next.scrollIntoViewIfNeeded();
  const { x, y, width, height } = await next.boundingBox();
  await page.mouse.move(x + width / 2, y + height / 2);
  await page.mouse.down();
  try {
    if (shouldShrink) {
      await page.waitForFunction(() => {
        const glyph = document.querySelector(
          '.command-deck-art-controls > [aria-label="次のビジュアル"] > svg',
        );
        return glyph && Number(getComputedStyle(glyph).scale) < 0.95;
      });
    } else {
      assert.notEqual((await artworkStyle(page)).scale, "0.88");
      assert.ok(
        (await artworkStyle(page)).duration.split(",").every((s) => parseFloat(s) <= 0.00001),
      );
    }
    const pressed = await next.boundingBox();
    assert.ok(Math.abs(pressed.width - width) < 1 && Math.abs(pressed.height - height) < 1);
  } finally {
    await page.mouse.up();
  }
}

try {
  const widths = process.env.PW_VIEWPORT_WIDTH
    ? [Number(process.env.PW_VIEWPORT_WIDTH)]
    : [1280, 390];
  for (const width of widths) {
    const touch = width === 390;
    const page = await browser.newPage({
      viewport: { width, height: touch ? 844 : 900 },
      hasTouch: touch,
      reducedMotion: touch ? "reduce" : "no-preference",
      serviceWorkers: "block",
      ...(touch && process.env.BROWSER !== "webkit" ? { isMobile: true } : {}),
    });
    const origin = new URL(base).origin;
    await page
      .context()
      .route("**/*", (route) =>
        new URL(route.request().url()).origin === origin ? route.continue() : route.abort(),
      );
    page.setDefaultTimeout(25000);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(new URL("/", base).href, { waitUntil: "domcontentloaded" });
    await worldTab(page).waitFor();
    const tab = worldTab(page);
    if (touch) await tab.tap();
    else await tab.click();
    await page.locator('.command-deck[data-scene="world"]').waitFor();
    const standard = await sceneStyle(page);
    const art = nextArt(page);
    await art.waitFor();
    await art.scrollIntoViewIfNeeded();
    const box = await art.boundingBox();

    // The top dashboard has no settings drawer; it shares the library's preference.
    await page.goto(new URL("/library", base).href, { waitUntil: "domcontentloaded" });
    await setGlass(page, true, touch);
    await page.goto(new URL("/", base).href, { waitUntil: "domcontentloaded" });
    await worldTab(page).waitFor();
    await art.scrollIntoViewIfNeeded();
    const smoked = await sceneStyle(page);
    assert.notDeepEqual(smoked, standard);
    assert.match(smoked[0], /radial-gradient/);
    const optics = await page.locator(".command-deck-art-controls").evaluate((node) => {
      const style = getComputedStyle(node);
      return [style.backdropFilter, document.documentElement.hasAttribute("data-liquid-lens")];
    });
    assert.match(optics[0], /blur\(6px\) saturate\(1.32\)/);
    if (optics[1]) assert.match(optics[0], /url\(/);
    if (touch) {
      const count = page.locator(".command-deck-art-count b");
      const before = await count.textContent();
      await art.tap();
      await page.waitForFunction(
        (value) => document.querySelector(".command-deck-art-count b")?.textContent !== value,
        before,
      );
    } else {
      const glassBox = await art.boundingBox();
      assert.ok(
        Math.abs(glassBox.width - box.width) < 1 && Math.abs(glassBox.height - box.height) < 1,
      );
      await holdArt(page, true);
      await page.emulateMedia({ reducedMotion: "reduce" });
      await holdArt(page, false);
      await page.emulateMedia({ reducedMotion: "no-preference" });
    }

    await page.goto(new URL("/world", base).href, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => document.documentElement.dataset.buttonStyle === "liquid");
    const world = page.getByRole("navigation", { name: "世界の章", exact: true });
    await world.waitFor();
    const story = world.getByRole("link", { name: /ストーリーへ移動/ });
    if (touch) await story.tap();
    else await story.press("Enter");
    await page.waitForURL((url) => url.hash === "#story");
    await story.evaluate((a) => {
      if (a.getBoundingClientRect().height < 24) throw new Error("undersized chapter target");
    });

    const chapterLinks = page.locator(".ws-map > li[data-art] > a");
    assert.equal(await chapterLinks.count(), 6);
    const chapter = chapterLinks.first();
    await chapter.scrollIntoViewIfNeeded();
    const optical = await chapter.evaluate((link) => ({
      filter: getComputedStyle(link.querySelector("img")).filter,
      frame: getComputedStyle(link, "::after").content,
    }));
    assert.match(optical.filter, /#dw-liquid-lens-round-m/);
    assert.equal(optical.frame, "none");

    await page.goto(new URL("/riders/saga#form-records", base).href, {
      waitUntil: "domcontentloaded",
    });
    const form = page
      .locator(".dossier-form-pills > a:not([aria-current], .is-active):visible")
      .first();
    await form.waitFor();
    const target = await form.getAttribute("href");
    assert.ok(target);
    const destination = new URL(target, page.url()).href;
    if (touch) await form.tap();
    else await form.press("Enter");
    await page.waitForURL((url) => destination === url.href);

    for (const [path, selector] of [
      ["/library", ".library-search"],
      ["/search", ".search-input-row"],
    ]) {
      await page.goto(new URL(path, base).href, { waitUntil: "domcontentloaded" });
      const field = page.locator(selector);
      const input = field.locator("input");
      await input.waitFor();
      const liquidSheen = () =>
        field.evaluate((node) =>
          getComputedStyle(node).getPropertyValue("--record-glass-sheen").trim(),
        );
      await page.waitForFunction((query) => {
        const field = document.querySelector(query);
        return field && getComputedStyle(field).getPropertyValue("--record-glass-sheen").trim();
      }, selector);
      const atRest = await liquidSheen();
      await input.fill("シエル");
      assert.equal(await input.inputValue(), "シエル");
      assert.notEqual(await liquidSheen(), atRest);
    }

    await page.goto(new URL("/library", base).href, { waitUntil: "domcontentloaded" });
    await openSettings(page, touch);
    const quality = menu(page).getByRole("button", { name: "軽量", exact: true });
    if (touch) await quality.tap();
    else await quality.press("Enter");
    await page.waitForFunction(() => document.documentElement.dataset.worldEffects === "economy");
    await page.goto(new URL("/", base).href, { waitUntil: "domcontentloaded" });
    await worldTab(page).click();
    await page.locator('.command-deck[data-scene="world"]').waitFor();
    assert.notEqual((await sceneStyle(page))[0], smoked[0]);
    if (!touch) await holdArt(page, false);
    await page.goto(new URL("/library", base).href, { waitUntil: "domcontentloaded" });
    await setGlass(page, false, touch);
    await openSettings(page, touch);
    const highQuality = menu(page).getByRole("button", { name: "高品質", exact: true });
    await highQuality.click();
    await page.waitForFunction(() => !document.documentElement.hasAttribute("data-world-effects"));
    await page.goto(new URL("/", base).href, { waitUntil: "domcontentloaded" });
    await worldTab(page).waitFor();
    await page.locator('.command-deck[data-scene="world"]').waitFor();
    assert.deepEqual(await sceneStyle(page), standard);
    assert.deepEqual(errors, []);
    console.log(
      `PASS ${width}px: glass setting, poster controls, chapter navigation, focus and economy`,
    );
    await page.close();
  }
} finally {
  await browser.close();
}
