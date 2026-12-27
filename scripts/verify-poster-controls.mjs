import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";

const geometry = (page) =>
  page.evaluate(() => {
    const stage = document.querySelector(".world-stage-controls");
    return {
      storyTop: document.getElementById("story").getBoundingClientRect().top + scrollY,
      width: stage.offsetWidth,
      height: stage.offsetHeight,
      buttons: [...stage.querySelectorAll("button")].map((button) => button.offsetWidth),
    };
  });

function assertStable(actual, expected, state) {
  assert.ok(Math.abs(actual.storyTop - expected.storyTop) <= 1, `${state} moved the story`);
  assert.deepEqual(
    { ...actual, storyTop: 0 },
    { ...expected, storyTop: 0 },
    `${state} resized the controls`,
  );
}

async function assertPosterTools(page, width) {
  const tools = page.locator(".world-stage-controls");
  const dock = tools.locator(".discussion-poster-mark");
  await dock.waitFor({ state: "visible" });
  const checks = await tools.evaluate((track) => {
    const print = document.querySelector(".world-stage-image-current").getBoundingClientRect();
    const keys = [...track.querySelectorAll(".world-stage-control-cluster button, output, .discussion-poster-mark")];
    const rects = keys.map((node) => node.getBoundingClientRect());
    const overlaps = (a, b) =>
      Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
      Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
    return {
      separated: rects.every((rect, i) => rects.slice(i + 1).every((other) => !overlaps(rect, other))),
      offPrint: rects.every((rect) => !overlaps(rect, print)),
      onScreen: rects.every((rect) => rect.left >= -1 && rect.right <= innerWidth + 1),
      touchSize: keys.every((key, i) => key.tagName !== "BUTTON" || (rects[i].width >= 44 && rects[i].height >= 44)),
    };
  });
  for (const [check, result] of Object.entries(checks)) assert.ok(result, `${width}px poster controls: ${check}`);
}

// Exercise the real contact strip, including a pending print overtaken by
// another key press. The main artwork must stay decoded until its replacement.
async function verifyReel(page, width) {
  const reel = page.locator(".world-print-reel");
  const center = reel.locator('button[aria-current="true"]');
  const selected = async (number) => {
    await page.waitForFunction((n) => {
      const image = document.querySelector(".world-stage-image-current");
      const current = document.querySelector('.world-print-reel [aria-current="true"]');
      const counter = document.querySelector(".world-stage-readout output");
      return current?.getAttribute("aria-label")?.startsWith(n + " / 32") &&
        counter?.getAttribute("aria-busy") === "false" &&
        parseInt(counter.textContent, 10) === n && image.complete && image.naturalWidth > 0 &&
        current.getAttribute("aria-label").endsWith(image.alt);
    }, number);
  };
  const geometry = await page.evaluate(() => {
    const onScreen = (node) => {
      const box = node.getBoundingClientRect();
      const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      return box.width >= 44 && box.height >= 44 && node.contains(hit);
    };
    const keys = [...document.querySelectorAll(".world-print-key")].filter((el) => el.offsetWidth);
    const primary = document.querySelector(".world-stage-actions .primary-action");
    const label = document.querySelector(".poster-shuffle .world-stage-state-label > span:not([data-inactive])");
    const button = label.closest("button").getBoundingClientRect();
    const text = label.getBoundingClientRect();
    return {
      keys: keys.length >= 5 && keys.every(onScreen),
      focus: keys.filter((el) => el.tabIndex === 0).length === 1,
      entry: onScreen(primary),
      fits: text.left >= button.left && text.right <= button.right && label.scrollWidth <= label.clientWidth + 1,
    };
  });
  for (const [check, result] of Object.entries(geometry)) {
    assert.ok(result, width + "px reel " + check);
  }
  await center.focus();
  await center.press("Home");
  await selected(1);
  await center.press("ArrowLeft");
  await selected(32);
  await center.press("ArrowRight");
  await selected(1);
  let unlock;
  const pending = new Promise((resolve) => { unlock = resolve; });
  const pattern = "**/poster-card-04-delivery.webp";
  await page.route(pattern, async (route) => {
    await pending;
    await route.continue().catch(() => undefined);
  });
  const held = page.waitForRequest(pattern);
  try {
    await reel.getByRole("button", { name: /^3 \/ 32/ }).tap();
    await held;
    await center.focus();
    await center.press("ArrowRight");
    await selected(4);
  } finally {
    unlock();
  }
  await page.unrouteAll({ behavior: "wait" });
  await selected(4);
  assert.equal(await center.evaluate((el) => el === document.activeElement), true);
  assert.equal(await page.locator(".poster-lock").getAttribute("aria-pressed"), "true");
  await center.press("End");
  await selected(32);
  await page.locator(".poster-reset").tap();
  await selected(1);
  await page.locator(".poster-lock").tap();
  assert.equal(await page.locator(".poster-lock").getAttribute("aria-pressed"), "false");
}

const engine = process.env.PW_ENGINE === "webkit" ? webkit : chromium;
const browser = await engine.launch(engine === chromium ? { channel: "chrome" } : {});
try {
  for (const [width, height] of [[320, 740], [390, 844], [667, 375], [1024, 844]]) {
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: true });
    await page.goto(`${process.env.BASE_URL || "http://localhost:8082"}/world`);
    await page.waitForFunction(
      () => !document.documentElement.hasAttribute("data-route-scroll-settling") &&
        !document.documentElement.hasAttribute("data-loading"),
    );
    const counter = page.locator(".world-stage-controls output");
    const shuffle = page.locator(".poster-shuffle");
    const lock = page.locator(".poster-lock");
    await shuffle.scrollIntoViewIfNeeded();
    await shuffle.focus();
    await page.waitForFunction(
      () =>
        document.querySelector(".world-stage-controls output")?.getAttribute("aria-live") === "polite",
    );
    await page.evaluate(() => document.fonts.ready);
    await assertPosterTools(page, width);
    await verifyReel(page, width);
    await shuffle.focus();
    if (width === 320 || width === 667) {
      console.log(`PASS ${width}×${height}: all poster controls are separate, off the image and touch-sized`);
      await page.close();
      continue;
    }
    const initial = await counter.textContent();
    const unlockedGeometry = await geometry(page);
    // A complete 5.2-second autoplay interval must not replace a focused poster.
    await page.waitForTimeout(5600);
    assert.equal(await counter.textContent(), initial, "focused controls pause autoplay");
    // macOS WebKit uses Option+Tab to include buttons in native focus traversal.
    await page.keyboard.press(engine === webkit ? "Alt+Tab" : "Tab");
    assert.equal(
      await page
        .locator(".world-stage-controls")
        .evaluate((node) => node.contains(document.activeElement)),
      true,
    );
    assert.equal(await counter.getAttribute("aria-live"), "polite");
    await page.locator(".topbar .brand").focus();
    await page.waitForFunction(
      () => document.querySelector(".world-stage-controls output")?.getAttribute("aria-live") === "off",
    );
    await page.waitForFunction(
      (value) => document.querySelector(".world-stage-controls output")?.textContent !== value,
      initial,
      { timeout: 12000 },
    );
    await lock.click();
    assert.equal(await lock.getAttribute("aria-pressed"), "true");
    assertStable(await geometry(page), unlockedGeometry, "locking");
    const locked = await counter.textContent();
    await page.locator(".topbar .brand").focus();
    await page.waitForTimeout(5600);
    assert.equal(
      await counter.textContent(),
      locked,
      "explicit lock survives leaving the controls",
    );
    await page.locator(".poster-reset").click();
    await page.waitForFunction(() =>
      document.querySelector(".world-stage-controls output")?.textContent?.trim().startsWith("01 /"),
    );
    assert.equal(await counter.getAttribute("aria-live"), "polite");
    await shuffle.focus();
    await page.keyboard.press("Enter");
    await page.waitForFunction(
      () => document.querySelector(".poster-shuffle")?.getAttribute("aria-busy") === "true",
    );
    assert.equal(await shuffle.evaluate((node) => node === document.activeElement), true);
    assert.equal(await shuffle.getAttribute("aria-disabled"), "true");
    assert.equal(await counter.getAttribute("aria-busy"), "true");
    assertStable(await geometry(page), unlockedGeometry, "shuffling");
    await page.keyboard.press("Enter"); // A second press must not queue a second shuffle.
    await page.waitForFunction(
      () => document.querySelector(".poster-shuffle")?.getAttribute("aria-busy") === "false",
    );
    assert.equal(await shuffle.evaluate((node) => node === document.activeElement), true);
    assert.equal(await counter.getAttribute("aria-busy"), "false");
    assertStable(await geometry(page), unlockedGeometry, "shuffle completion");
    const targets = await page.locator(".world-stage-control-cluster button").evaluateAll((buttons) =>
      buttons.map((button) => ({
        name: button.getAttribute("aria-label"),
        height: button.getBoundingClientRect().height,
        overflow: button.scrollWidth - button.clientWidth,
      })),
    );
    assert.ok(
      targets.every((target) => target.name && target.height >= 44 && target.overflow <= 1),
    );
    console.log(
      `PASS ${width}px: focus pause, automatic resume, persistent lock, reset and named controls`,
    );
    await page.close();
  }
} finally {
  await browser.close();
}
