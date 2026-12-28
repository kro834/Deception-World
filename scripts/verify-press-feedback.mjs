import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { checkedUrl } from "./browser-guard.mjs";

const engine = process.env.PW_ENGINE === "webkit" ? webkit : chromium;
const base = checkedUrl(process.env.BASE_URL || "http://127.0.0.1:8189");
const browser = await engine.launch(engine === chromium ? { channel: "chrome" } : {});
try {
  for (const width of [390, 1024, 1366]) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, hasTouch: true });
    try {
      await page.goto(new URL("/library", base).href);
      await page.waitForFunction(() => document.documentElement.hasAttribute("data-press-ready"));
      const trigger = page.getByRole("button", { name: "メニューを開く", exact: true });
      const title = page.locator(".library-card h3 > a").first();
      // The incoming plate scales from .99. Check the layout immediately,
      // then measure the actual hit box when that one entrance has finished.
      await title.evaluate(async (link) => {
        await document.fonts.ready;
        if (link.offsetHeight < 44) throw new Error("library title layout below 44px");
        const card = link.closest(".library-card");
        await Promise.all(card.getAnimations()
          .filter((effect) => effect.animationName === "w12-library-plate-arrive")
          .map((effect) => effect.finished));
      });
      const height = async () => title.evaluate((link) => link.getBoundingClientRect().height);
      const titleHeight = await height();
      assert.ok(titleHeight >= 44, `${width}: library title accepts a finger`);
      for (const interruption of ["scroll", "visibilitychange", "blur"]) {
        // One task keeps this strictly inside the minimum tap hold, without
        // depending on automation transport latency or opening a menu by click.
        const states = await trigger.evaluate((button, type) => {
          for (const event of ["pointerdown", "pointerup"]) {
            button.dispatchEvent(new PointerEvent(event, {
              bubbles: true, isPrimary: true, pointerId: 7, pointerType: "touch", button: 0,
            }));
          }
          const before = button.getAttribute("data-press");
          (type === "blur" ? window : document).dispatchEvent(new Event(type));
          return { before, after: button.getAttribute("data-press") };
        }, interruption);
        assert.deepEqual(states, { before: "touch", after: "out" }, `${width}: ${interruption}`);
        await page.waitForFunction(() => !document.querySelector("[data-press]"));
      }
      // Pointer input still opens/closes the menu; keyboard input restores
      // opener focus (the deliberate pointer path does not force a focus ring).
      await trigger.click();
      const close = page.getByRole("button", { name: "メニューを閉じる", exact: true });
      await close.waitFor({ state: "visible" });
      // The menu rejects a second press within 350ms of its first painted
      // frame. verify-side-menu-input checks those double taps separately.
      await page.evaluate(() => new Promise((resolve) =>
        requestAnimationFrame(() => setTimeout(resolve, 360)),
      ));
      await close.click();
      await close.waitFor({ state: "hidden" });
      await trigger.focus();
      await page.keyboard.press("Enter");
      await close.waitFor({ state: "visible" });
      await page.keyboard.press("Escape");
      await close.waitFor({ state: "hidden" });
      await page.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "メニューを開く");
      assert.equal(await height(), titleHeight, `${width}: switching inputs keeps the library in place`);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      console.log(`PASS ${engine.name()} ${width}: interrupted taps, menu, focus, overflow`);
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
}

// hasTouch alone makes Chromium's primary pointer coarse. Keep the fine
// pointer and hover active while delivering a separate, real touch stream.
if (engine === chromium) {
  const mixed = await chromium.launch({
    channel: "chrome",
    args: ["--blink-settings=availablePointerTypes=6,primaryPointerType=4,availableHoverTypes=3,primaryHoverType=2"],
  });
  try {
    const page = await mixed.newPage({ viewport: { width: 1512, height: 993 }, serviceWorkers: "block" });
    await page.goto(new URL("/world", base).href, { waitUntil: "domcontentloaded" });
    await page.locator("html[data-fx-ready][data-press-ready]").waitFor();
    assert.ok(await page.evaluate(() =>
      matchMedia("(pointer: fine) and (hover: hover) and (any-pointer: coarse)").matches,
    ), "the test must exercise both pointer types");
    const trigger = page.locator(".side-panel-trigger").first();
    const poster = page.locator(".world-print-key").first();
    await poster.click({ trial: true });
    await trigger.hover();
    await page.waitForFunction(() => document.querySelector(".side-panel-trigger[data-fx-hover]"));
    const box = await poster.boundingBox();
    assert.ok(box, "poster control is on screen");
    const input = await page.context().newCDPSession(page);
    await input.send("Input.dispatchTouchEvent", {
      type: "touchStart", touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }],
    });
    await input.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await page.locator("html[data-touch-input]").waitFor();
    assert.equal(await trigger.getAttribute("data-fx-hover"), null);
    assert.equal(await trigger.evaluate((node) => node.style.transform), "");
    await page.mouse.move(10, 10);
    await trigger.hover();
    await page.waitForFunction(() =>
      document.querySelector("html:not([data-touch-input]) .side-panel-trigger[data-fx-hover]"),
    );
    console.log("PASS chromium 1512: touch releases the stationary pointer, mouse hover resumes");
  } finally {
    await mixed.close();
  }
}
