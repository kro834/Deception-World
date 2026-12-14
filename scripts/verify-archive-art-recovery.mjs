// Image-only faults must not block the selected form, replace its original art
// identity or allow a late request to change an already reopened lightbox.
import assert from "node:assert/strict";
import { chromium, devices, webkit } from "playwright";
import { checkedUrl } from "./browser-guard.mjs";

const base = new URL(checkedUrl(process.env.BASE_URL || "http://127.0.0.1:8082"));
const engine = process.env.PW_ENGINE || "chromium";
assert.ok(["chromium", "webkit"].includes(engine));
const browser = await (engine === "webkit"
  ? webkit.launch()
  : chromium.launch({ channel: process.env.PW_BROWSER_CHANNEL || "chrome" }));
const phone = devices["iPhone 13"];
const width = Number(process.env.PW_WIDTH || 390);
const fixtures = [
  { archive: "saga", form: "vertex", previous: "integral", art: "/archive-media/saga-255b467c93c0a5cc.webp" },
  { archive: "realm", form: "royal-nehan", previous: "royal-birth", art: "/archive-media/realm-a95e9c3b8a1b2eb2.jpg" },
];

async function testArtwork(fixture, check) {
  const context = await browser.newContext({
    ...phone,
    viewport: { width, height: 844 },
    reducedMotion: "reduce",
    serviceWorkers: "block",
  });
  const requests = [];
  let imageRoute = (route) => route.abort("failed");
  try {
    await context.route("**/*", async (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== base.origin) return route.abort();
      if (url.pathname !== fixture.art) return route.continue();
      const retry = url.searchParams.get("dw-image-retry");
      requests.push(retry);
      return imageRoute(route, retry);
    });
    const page = await context.newPage();
    const input = new URL("/form-archive", base);
    if (fixture.archive === "realm") input.searchParams.set("archive", fixture.archive);
    input.searchParams.set("form", fixture.form);
    const open = async () => {
      await page.goto(input.href, { waitUntil: "domcontentloaded" });
      await page.locator('#form-archive-main[data-archive-ready="true"]').waitFor({ timeout: 15_000 });
      const handle = await page.locator(`iframe[data-archive-kind="${fixture.archive}"]`).elementHandle();
      const frame = await handle.contentFrame();
      const trigger = frame.locator(".form-detail.is-active .art-trigger");
      const detail = trigger.locator(".form-art");
      assert.equal(await detail.getAttribute("src"), fixture.art);
      const dialog = frame.locator(".image-lightbox");
      const zoom = async () => {
        await trigger.tap({ position: { x: 20, y: 20 } });
        await dialog.locator(".lightbox-close").waitFor();
      };
      const close = async () => {
        await dialog.locator(".lightbox-close").tap();
        await dialog.waitFor({ state: "hidden" });
      };
      return { frame, trigger, detail, dialog, zoom, close };
    };
    const useRoute = (handler) => { imageRoute = handler; };
    const retries = () => [...new Set(requests.filter(Boolean))];
    await check({ open, useRoute, retries });
  } finally {
    await context.close();
  }
}

const naturalWidth = (locator) => locator.evaluate((image) => image.naturalWidth);
async function originalLoaded(frame, selector, path) {
  await frame.waitForFunction(({ selector, path }) => {
    const image = document.querySelector(selector);
    return image?.naturalWidth > 0 && new URL(image.currentSrc).pathname === path;
  }, { selector, path });
}
const reconnect = (frame) => frame.evaluate(() => window.dispatchEvent(new Event("online")));

async function requestStep(promise, label) {
  let timer;
  try {
    await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`Missing artwork retry: ${label}`)), 15000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

try {
  for (const fixture of fixtures) {
    await testArtwork(fixture, async ({ open, useRoute, retries }) => {
      const { frame, detail, dialog, zoom } = await open();
      const detailRetry = frame.locator(".form-detail.is-active .archive-art-retry");
      await detailRetry.waitFor();
      assert.equal(await naturalWidth(detail), 0);
      assert.equal(await detail.evaluate((image) => getComputedStyle(image).clipPath), "inset(50%)");
      const retryBox = await detailRetry.boundingBox();
      const artBox = await detail.boundingBox();
      assert.ok(retryBox.height >= 44);
      assert.ok(Math.abs(retryBox.x + retryBox.width / 2 - artBox.x - artBox.width / 2) <= 8);
      assert.ok(Math.abs(retryBox.y + retryBox.height / 2 - artBox.y - artBox.height / 2) <= 42);
      await zoom();
      const modalRetry = dialog.getByRole("button", { name: "画像を再読み込み" });
      await modalRetry.waitFor();
      assert.ok((await modalRetry.boundingBox()).height >= 44);
      await reconnect(frame);
      await frame.waitForFunction(() => {
        const image = document.querySelector(".image-lightbox .lightbox-image");
        return image?.complete && image.currentSrc.includes("dw-image-retry=");
      });
      await reconnect(frame);
      assert.equal(retries().length, 1, "both views share a single automatic retry URL");
      assert.equal(await naturalWidth(dialog.locator(".lightbox-image")), 0);

      const gate = Promise.withResolvers();
      useRoute(async (route, retry) => {
        if (!retry) return route.abort("failed");
        await gate.promise;
        return route.continue().catch(() => {});
      });
      try {
        await modalRetry.focus();
        await modalRetry.press("Enter");
        await modalRetry.evaluate((button) => {
          for (let attempt = 0; attempt < 5; attempt++) button.click();
        });
        await frame.waitForFunction(() =>
          document.querySelector(".image-lightbox .archive-art-retry")?.getAttribute("aria-disabled") === "true");
      } finally {
        gate.resolve();
      }
      await originalLoaded(frame, ".image-lightbox[open] .lightbox-image", fixture.art);
      await modalRetry.waitFor({ state: "hidden" });
      assert.equal(retries().length, 2, "repeated activation does not start extra fetches");
      assert.equal(await dialog.locator(".lightbox-close").evaluate((el) => el === document.activeElement), true);
      assert.equal(await detail.getAttribute("src"), fixture.art);
    });

    await testArtwork(fixture, async ({ open, useRoute }) => {
      const { frame, detail } = await open();
      const retry = frame.locator(".form-detail.is-active .archive-art-retry");
      await retry.waitFor();
      useRoute((route) => route.continue());
      await reconnect(frame);
      await originalLoaded(frame, ".form-detail.is-active .form-art", fixture.art);
      await retry.waitFor({ state: "hidden" });
      assert.equal(await detail.getAttribute("data-archive-art"), null);
      assert.equal(await detail.getAttribute("src"), fixture.art, "the discussion art key remains unchanged");
    });

    await testArtwork(fixture, async ({ open, useRoute, retries }) => {
      const gate = Promise.withResolvers();
      const held = Promise.withResolvers();
      const released = Promise.withResolvers();
      useRoute(async (route, retry) => {
        if (!retry) return route.abort("failed");
        held.resolve();
        await gate.promise;
        await route.continue().catch(() => {});
        released.resolve();
      });
      try {
        const { frame, trigger, dialog, zoom, close } = await open();
        await zoom();
        const modalRetry = dialog.getByRole("button", { name: "画像を再読み込み" });
        await modalRetry.tap();
        await requestStep(held.promise, "intercepted");
        await close();
        const previous = frame.locator(".detail-toolbar [data-step='prev']:visible, .mobile-dock [data-step='prev']:visible").first();
        await previous.tap();
        await frame.waitForFunction((form) =>
          document.querySelector(".form-chip[aria-checked=true]")?.dataset.formId === form, fixture.previous);
        await trigger.tap({ position: { x: 20, y: 20 } });
        await dialog.locator(".lightbox-close").waitFor();
        const nextPath = await frame.locator(".form-detail.is-active .form-art").getAttribute("src");
        assert.notEqual(nextPath, fixture.art);
        await originalLoaded(frame, ".image-lightbox[open] .lightbox-image", nextPath);
        gate.resolve();
        await requestStep(released.promise, "released");
        await frame.evaluate(() =>
          new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        await originalLoaded(frame, ".image-lightbox[open] .lightbox-image", nextPath);
        await dialog.locator(".archive-art-retry").waitFor({ state: "hidden" });
        assert.equal(retries().length, 1);
      } finally {
        gate.resolve();
      }
    });

    await testArtwork(fixture, async ({ open, useRoute, retries }) => {
      const gate = Promise.withResolvers();
      useRoute(async (route) => {
        await gate.promise;
        return route.continue().catch(() => {});
      });
      try {
        const { frame } = await open();
        await frame.locator('.form-detail.is-active .form-art[data-archive-art="loading"]').waitFor();
        const waiting = frame.locator(".form-detail.is-active .art-trigger .archive-art-wait");
        await waiting.waitFor({ state: "visible" });
        assert.ok((await waiting.boundingBox()).width >= 16);
        const retry = frame.locator(".form-detail.is-active .archive-art-retry");
        assert.equal(await retry.isVisible(), false, "a slow response first shows only waiting");
        gate.resolve();
        await originalLoaded(frame, ".form-detail.is-active .form-art", fixture.art);
        await waiting.waitFor({ state: "detached" });
        assert.equal(await retry.isVisible(), false);
        assert.deepEqual(retries(), []);
      } finally {
        gate.resolve();
      }
    });

    console.log(`PASS ${engine} ${width}px ${fixture.archive}: delayed, failed, connection recovery, repeated retry and stale response`);
  }
} finally {
  await browser.close();
}
