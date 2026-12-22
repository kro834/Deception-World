import assert from "node:assert/strict";
import { chromium } from "playwright";
import { checkedUrl } from "./browser-guard.mjs";

const base = checkedUrl(process.env.BASE_URL || "http://127.0.0.1:8082");
const browser = await chromium.launch({ channel: "chrome" });

async function preferences(session, page, motion, transparency) {
  await session.send("Emulation.setEmulatedMedia", {
    features: [
      { name: "prefers-reduced-motion", value: motion ? "reduce" : "no-preference" },
      { name: "prefers-reduced-transparency", value: transparency ? "reduce" : "no-preference" },
    ],
  });
  await page.waitForFunction(
    ({ motion, transparency }) =>
      matchMedia("(prefers-reduced-motion: reduce)").matches === motion &&
      matchMedia("(prefers-reduced-transparency: reduce)").matches === transparency,
    { motion, transparency },
  );
  // CDP updates matches before the browser delivers MediaQueryList change.
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
}

try {
  for (const width of [320, 390, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 960 } });
    page.setDefaultTimeout(10_000);
    const session = await page.context().newCDPSession(page);
    await preferences(session, page, false, false);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.addInitScript(() => {
      const original = CSSStyleDeclaration.prototype.setProperty;
      window.pointerLightWrites = 0;
      CSSStyleDeclaration.prototype.setProperty = function (property, value, priority) {
        if (property.startsWith("--liquid-pointer-")) window.pointerLightWrites++;
        return original.call(this, property, value, priority);
      };
    });
    await page.goto(new URL("/dream-chapter", base).href);
    const target = page.locator(".dream-character-grid button").first();
    const dialog = page.locator(".dream-dossier-dialog[open]");
    const assertNoTracking = async () => {
      assert.equal(await page.evaluate(() => window.pointerLightWrites), 0);
      assert.equal(
        await page.locator(
          "[data-liquid-pointer], [data-liquid-pointer-active], [data-liquid-pointer-pressed], .liquid-pointer-glow",
        ).count(),
        0,
      );
    };
    await target.waitFor();
    await page.waitForFunction(() => document.documentElement.dataset.scrollMotionReady === "true");
    await target.scrollIntoViewIfNeeded();
    for (const [motion, transparency] of [
      [false, false],
      [true, false],
      [true, true],
      [false, true],
      [false, false],
    ]) {
      await preferences(session, page, motion, transparency);
      await target.hover();
      await target.focus();
      await page.mouse.down();
      await assertNoTracking();
      await page.mouse.up();
      await dialog.waitFor({ state: "visible" });
      await assertNoTracking();
      await dialog.locator(".dream-dossier-close").click();
      await dialog.waitFor({ state: "detached" });
    }
    await target.hover();
    await page.mouse.down({ button: "right" });
    await assertNoTracking();
    await page.mouse.up({ button: "right" });
    assert.equal(await dialog.count(), 0);
    await target.press("Enter");
    await dialog.waitFor({ state: "visible" });
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "detached" });
    await page.waitForFunction((button) => document.activeElement === button, await target.elementHandle());
    await assertNoTracking();
    assert.deepEqual(errors, []);
    console.log(`PASS ${width}px: preference changes, pointer and keyboard activation, no light tracking`);
    await page.close();
  }
} finally {
  await browser.close();
}
