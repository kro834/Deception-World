import assert from "node:assert/strict";
import { chromium } from "playwright";
import { browserChannel, localUrl } from "./harness/runtime.mjs";

const base = new URL(localUrl(process.env.BASE_URL || "http://127.0.0.1:8276"));
const browser = await chromium.launch({
  channel: browserChannel(),
  proxy: { server: "http://127.0.0.1:1", bypass: base.hostname },
});
const name = "仮面ライダーオーバーゼッツ カスタム";
const art = "/overzetts-custom-20261024/rider-over-zeztz-custom-action";
const original = art + ".jpeg";
const delivery = art + "-delivery.webp";

const measure = (dialog) =>
  dialog.evaluate(async (node) => {
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const panel = node.querySelector(".form-pickup-panel");
    const image = node.querySelector(".form-pickup-layout > figure > img");
    const stats = panel.querySelector(".form-pickup-stats");
    return {
      width: image.getBoundingClientRect().width,
      height: image.getBoundingClientRect().height,
      statsTop:
        stats.getBoundingClientRect().top - panel.getBoundingClientRect().top + panel.scrollTop,
      naturalWidth: image.naturalWidth,
      naturalHeight: image.naturalHeight,
      imagePath: new URL(image.currentSrc || image.src).pathname,
      objectFit: getComputedStyle(image).objectFit,
    };
  });

async function verify(width) {
  const phone = width < 700;
  const context = await browser.newContext({
    viewport: { width, height: phone ? 844 : 900 },
    deviceScaleFactor: phone ? 2 : 1,
    isMobile: phone,
    hasTouch: phone,
    reducedMotion: "reduce",
    serviceWorkers: "block",
  });
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  const requests = [];
  let release;
  const held = new Promise((resolve) => {
    release = resolve;
  });
  try {
    await context.route("**/*", async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (
        url.origin !== base.origin ||
        !["GET", "HEAD"].includes(request.method()) ||
        url.pathname.startsWith("/api/") ||
        request.resourceType() === "media"
      )
        return route.abort();
      if (url.pathname === original || url.pathname === delivery) {
        requests.push(url.pathname);
        await held;
      }
      return route.continue().catch(() => {});
    });

    await page.goto(new URL("/riders/over-zeztz#form-records", base).href, {
      waitUntil: "domcontentloaded",
    });
    const opener = page.getByRole("button", { name: name + "をピックアップ", exact: true });
    await opener.scrollIntoViewIfNeeded();
    await Promise.all([page.waitForRequest(new URL(delivery, base).href), opener.press("Enter")]);
    const dialog = page.getByRole("dialog", { name, exact: true });
    await dialog.waitFor();
    await page.waitForFunction(() => document.fonts.status === "loaded");

    const before = await measure(dialog);
    assert.deepEqual(
      requests,
      [delivery],
      "the responsive print is requested while the dialog is open",
    );
    assert.equal(before.naturalWidth, 0, "measure before the delayed print has arrived");
    assert.ok(before.width > 0 && before.height > 0);

    release();
    await dialog.locator(".form-pickup-layout > figure > img").evaluate((image) => image.decode());
    const after = await measure(dialog);
    assert.deepEqual([after.naturalWidth, after.naturalHeight], [1240, 1268]);
    assert.equal(after.imagePath, delivery);
    assert.equal(after.objectFit, "contain");
    assert.deepEqual(requests, [delivery], "one transfer serves the detail figure");
    await dialog.getByRole("button", { name: "閉じる", exact: true }).press("Enter");
    await dialog.waitFor({ state: "hidden" });
    assert.ok(
      await opener.evaluate((node) => document.activeElement === node),
      "return focus to the opener",
    );

    const changes = [
      after.width - before.width,
      after.height - before.height,
      after.statsTop - before.statsTop,
    ];
    console.log(
      `${width}px: image height ${before.height} → ${after.height}, stats top ${before.statsTop} → ${after.statsTop}`,
    );
    assert.ok(
      changes.every((delta) => Math.abs(delta) <= 1),
      "the delayed print must keep its frame and stats in place",
    );
  } finally {
    release();
    await context.close();
  }
}

const failures = [];
try {
  for (const width of [320, 390, 1440]) {
    try {
      await verify(width);
    } catch (error) {
      failures.push(error);
      console.error(`${width}px: ${error.message}`);
    }
  }
} finally {
  await browser.close();
}
assert.equal(failures.length, 0, "Custom print layout checks failed");
