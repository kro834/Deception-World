// BASE_URL=http://127.0.0.1:8586 PW_BROWSER_EXECUTABLE=/usr/bin/chromium node scripts/verify-dream-poster-optics.mjs
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { checkedUrl } from "./browser-guard.mjs";

const url = new URL("/dream-chapter", checkedUrl(process.env.BASE_URL ?? "http://127.0.0.1:8586"));
const browser =
  process.env.BROWSER === "webkit"
    ? await webkit.launch()
    : await chromium.launch(
        process.env.PW_BROWSER_EXECUTABLE
          ? { executablePath: process.env.PW_BROWSER_EXECUTABLE }
          : { channel: process.env.PW_BROWSER_CHANNEL || "chrome" },
      );
const controlsSelector = ".dream-poster-hud-step";
const canvasSelector = ".dream-poster-optics";
const readySelector = controlsSelector + '[data-dream-optics="ready"]';
const noRenderer = (page) => page.locator(canvasSelector).waitFor({ state: "detached" });
const closeEnough = (a, b) => assert.ok(Math.abs(a - b) < 1, `${a} differs from ${b}`);
try {
  for (const viewport of [
    { width: 1280, height: 900 },
    { width: 390, height: 844 },
  ]) {
    const phone = viewport.width < 600;
    const page = await browser.newPage({
      viewport,
      hasTouch: phone,
      reducedMotion: phone ? "reduce" : "no-preference",
    });
    const requests = [];
    page.on("request", (request) => requests.push(request.url()));
    await page.goto(url.href, { waitUntil: "domcontentloaded" });
    const controls = page.locator(controlsSelector);
    const next = page.getByRole("button", { name: "次のポスターを表示", exact: true });
    const poster = page.locator(".dream-poster-current > img");
    await controls.scrollIntoViewIfNeeded();
    await page.waitForFunction(
      () => document.querySelector(".dream-poster-current > img")?.naturalWidth > 0,
    );
    await noRenderer(page);
    assert.ok(!requests.some((address) => address.includes("dream-poster-refraction-")));
    const unchanged = await controls.boundingBox();
    const normalRadius = await next.evaluate((b) => getComputedStyle(b).borderRadius);

    const setGlass = async (checked) => {
      await page.getByRole("button", { name: "メニューを開く", exact: true }).click();
      await page.locator("#command-atlas-tab-system").click();
      const toggle = page.getByRole("switch", { name: /ボタン：リキッドグラス/ });
      assert.equal(await toggle.getAttribute("aria-checked"), String(!checked));
      await toggle.click();
      await page.waitForFunction(
        (value) => (document.documentElement.dataset.buttonStyle === "liquid") === value,
        checked,
      );
      await page.keyboard.press("Escape");
      await page.locator('[role="dialog"]:visible').waitFor({ state: "hidden" });
      await controls.scrollIntoViewIfNeeded();
    };

    const sameArtwork = await poster.evaluate((image) => image.currentSrc);
    await setGlass(true);
    await page.locator(readySelector).waitFor();
    assert.equal(await poster.evaluate((image) => image.currentSrc), sameArtwork);
    const glassBounds = await controls.boundingBox();
    const artBounds = await poster.boundingBox();
    assert.ok(
      glassBounds.x >= artBounds.x &&
        glassBounds.x + glassBounds.width <= artBounds.x + artBounds.width + 1,
    );
    assert.ok(
      glassBounds.y >= artBounds.y &&
        glassBounds.y + glassBounds.height <= artBounds.y + artBounds.height + 1,
    );
    closeEnough(unchanged.width, glassBounds.width);
    closeEnough(unchanged.height, glassBounds.height);
    assert.equal(await next.evaluate((b) => getComputedStyle(b).borderRadius), normalRadius);
    assert.equal(await controls.evaluate((b) => getComputedStyle(b).borderRadius), "999px");
    assert.equal(await next.evaluate((b) => getComputedStyle(b).backgroundImage), "none");
    const sample = (canvas) => {
      const context = canvas.getContext("2d");
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
      let hash = 2166136261;
      let opaque = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i + 3] === 255) opaque += 1;
        hash = Math.imul(hash ^ pixels[i] ^ (pixels[i + 1] << 8) ^ (pixels[i + 2] << 16), 16777619);
      }
      return { hash, opaque, width: canvas.width, height: canvas.height };
    };
    const digest = () => page.locator(canvasSelector).evaluate(sample);
    const initial = await digest();
    assert.ok(initial.opaque > 0 && initial.width * initial.height < 12250);
    if (!phone) {
      await next.hover();
      await page.waitForFunction(() =>
        document.querySelector(".dream-poster-hud-step")?.hasAttribute("data-optics-pointing"),
      );
    } else {
      const transition = await next.evaluate((b) => getComputedStyle(b).transitionDuration);
      assert.ok(transition.split(",").every((value) => Number.parseFloat(value) <= 0.00001));
    }

    await next.focus();
    await next.press("Enter");
    await page.waitForFunction((source) => {
      const image = document.querySelector(".dream-poster-current > img");
      return image?.complete && image.naturalWidth && image.currentSrc !== source;
    }, sameArtwork);
    await page.locator(readySelector).waitFor();
    const sampleMatchesPoster = await page.waitForFunction(() => {
      const img = document.querySelector(".dream-poster-current > img");
      const canvas = document.querySelector(".dream-poster-optics");
      return img?.currentSrc && canvas?.dataset.dreamOpticsSource === img.currentSrc;
    });
    assert.ok(sampleMatchesPoster);
    assert.ok(await next.evaluate((b) => b === document.activeElement));
    if (phone) {
      const selected = page.locator(".dream-poster-thumbnails [aria-selected=true]");
      const index = Number((await selected.getAttribute("id")).split("-").at(-1));
      await next.tap();
      await page.locator(`#dream-poster-tab-${index + 1}[aria-selected=true]`).waitFor();
    }
    // Use a bright landscape poster, rather than assuming different
    // portrait files have different near-black corners under the lens.
    await page.locator("#dream-poster-tab-4").click();
    await page.locator("#dream-poster-tab-4[aria-selected=true]").waitFor();
    await controls.scrollIntoViewIfNeeded();
    await page.locator(readySelector).waitFor();
    await page.waitForFunction(
      ([selector, initialHash]) => {
        const canvas = document.querySelector(selector + " > canvas");
        const img = document.querySelector(".dream-poster-current > img");
        if (!canvas || canvas.dataset.dreamOpticsSource !== img?.currentSrc) return false;
        const pixels = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
        let hash = 2166136261;
        for (let i = 0; i < pixels.length; i += 4)
          hash = Math.imul(
            hash ^ pixels[i] ^ (pixels[i + 1] << 8) ^ (pixels[i + 2] << 16),
            16777619,
          );
        return hash !== initialHash;
      },
      [readySelector, initial.hash],
      { timeout: 6500 },
    );
    await setGlass(false);
    await noRenderer(page);
    assert.equal(await next.evaluate((b) => getComputedStyle(b).borderRadius), normalRadius);
    assert.equal(await controls.evaluate((box) => getComputedStyle(box).translate), "none");

    // Exercise the preference immediately after a completed mount, without
    // changing global state in a running application outside this fixture.
    await setGlass(true);
    await page.locator(readySelector).waitFor();
    await page.emulateMedia({ forcedColors: "active" });
    await noRenderer(page);
    await page.close();
    console.log(
      `PASS ${viewport.width}px: menu, real image sampling, bounds, keyboard, toggle-off, forced colors`,
    );
  }
} finally {
  await browser.close();
}
