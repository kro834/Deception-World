import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve } from "node:path";

// Run against an already running development or preview server.
// BASE_URL=http://localhost:8080 PW_BROWSER_CHANNEL=chrome npm run verify:ui
const requireFromProject = createRequire(resolve(process.cwd(), "package.json"));
const { chromium } = requireFromProject("playwright");
const baseUrl = process.env.BASE_URL || process.argv[2] || "http://localhost:8080";
const channel = process.env.PW_BROWSER_CHANNEL || process.argv[3] || "chrome";
const viewports = [
  { name: "iPhone", width: 375, height: 667 },
  { name: "iPad landscape", width: 1376, height: 1008 },
  {
    name: "Android Chrome",
    width: 393,
    height: 851,
    deviceScaleFactor: 2.75,
    userAgent:
      "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  },
];
// Headless Chrome reports the host's cores, and Android with 4 or fewer is
// economy (rendering-profile.js): capable-Android checks pin a capable device
// so they do not depend on the machine. configurable, so a later override in
// the same page does not throw.
const CAPABLE = () => {
  for (const [key, value] of [
    ["hardwareConcurrency", 8],
    ["deviceMemory", 8],
  ]) {
    Object.defineProperty(Navigator.prototype, key, { get: () => value, configurable: true });
  }
};
const results = [];

async function waitForOpen(page, selector, open) {
  await page.waitForFunction(
    ({ selector, open }) => document.querySelector(selector)?.open === open,
    { selector, open },
    { timeout: 5000 },
  );
}

async function assertMenuFocus(page, label) {
  await page.waitForFunction(
    () => document.querySelector(".side-panel")?.contains(document.activeElement),
    null,
    { timeout: 3000 },
  );
  const active = await page.evaluate(() => ({
    className: document.activeElement?.className,
    inside: document.querySelector(".side-panel")?.contains(document.activeElement),
  }));
  assert.equal(active.inside, true, `${label}: focus escaped to ${active.className}`);
  return active.className;
}

async function checkMenu(page) {
  const trigger = page.locator(".side-panel-trigger");
  await trigger.tap();
  await page.waitForFunction(() => document.querySelector(".side-panel")?.dataset.open === "true");
  const focus = [await assertMenuFocus(page, "pointer opening")];
  for (const key of ["Shift+Tab", "Tab", "Tab", "Shift+Tab"]) {
    await page.keyboard.press(key);
    focus.push(await assertMenuFocus(page, key));
  }
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => document.querySelector(".side-panel")?.dataset.open === "false");
  assert.equal(await page.evaluate(() => document.documentElement.dataset.sideMenuOpen), undefined);

  // Keyboard opening must also restore focus when Escape closes the menu.
  await trigger.focus();
  await page.keyboard.press("Enter");
  await assertMenuFocus(page, "keyboard opening");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => document.activeElement?.matches(".side-panel-trigger"));
  return { focus, escapeRestoredKeyboardFocus: true };
}

async function checkStationaryTaps(page) {
  const button = page.locator(".world-column-slide-open");
  await button.scrollIntoViewIfNeeded();
  // A trial click waits for the reveal animation and layout to become stable.
  await button.click({ trial: true });
  const cdp = await page.context().newCDPSession(page);
  const durations = [];
  try {
    for (const holdMs of [18, 140, 300]) {
      await button.click({ trial: true });
      // CDP coordinates bypass Playwright's input stabilization. Allow the
      // compositor's scroll-to-control to catch up, particularly at high DPR.
      await page.waitForTimeout(400);
      const thumb = await button.locator(".ios-slide-open-thumb").boundingBox();
      assert.ok(thumb, "The pickup thumb must be visible");
      const point = { x: thumb.x + thumb.width / 2, y: thumb.y + thumb.height / 2 };
      assert.equal(
        await page.evaluate(
          ({ x, y }) =>
            Boolean(document.elementFromPoint(x, y)?.closest(".world-column-slide-open")),
          point,
        ),
        true,
        "Another element covers the pickup thumb",
      );
      await button.evaluate((element) => {
        element.dataset.testPointerDown = "";
        element.dataset.testPointerUp = "";
        element.addEventListener(
          "pointerdown",
          (event) => {
            element.dataset.testPointerDown = String(event.timeStamp);
          },
          { once: true },
        );
        element.addEventListener(
          "pointerup",
          (event) => {
            element.dataset.testPointerUp = String(event.timeStamp);
          },
          { once: true },
        );
      });
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
      await page.waitForTimeout(holdMs);
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await waitForOpen(page, ".world-column-dialog", true);
      const actualMs = await button.evaluate(
        (element) =>
          Number(element.dataset.testPointerUp) - Number(element.dataset.testPointerDown),
      );
      assert.ok(actualMs >= holdMs - 2, `Touch duration was too short: ${actualMs} ms`);
      durations.push({ requestedMs: holdMs, actualMs: Math.round(actualMs), opened: true });
      await page.keyboard.press("Escape");
      await waitForOpen(page, ".world-column-dialog", false);
    }
  } finally {
    await cdp.detach();
  }
  return durations;
}

async function checkPartialSlide(page, ratio, shouldOpen, verticalDrift = 0) {
  const button = page.locator(".world-column-slide-open");
  await button.click({ trial: true });
  await page.waitForTimeout(400);
  const track = await button.boundingBox();
  const thumb = await button.locator(".ios-slide-open-thumb").boundingBox();
  assert.ok(track && thumb);
  const inset = Math.max(0, (track.height - thumb.height) / 2);
  const travel = track.width - thumb.width - inset * 2;
  const start = { x: thumb.x + thumb.width / 2, y: thumb.y + thumb.height / 2 };
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [start] });
    await page.waitForTimeout(120);
    for (let step = 1; step <= 8; step++) {
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [
          { x: start.x + (travel * ratio * step) / 8, y: start.y + (verticalDrift * step) / 8 },
        ],
      });
      await page.waitForTimeout(16);
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    // Wait through the completion animation so cancellation is not a false pass.
    await page.waitForTimeout(700);
    assert.equal(
      await page.locator(".world-column-dialog").evaluate((element) => element.open),
      shouldOpen,
    );
    return {
      holdMs: 120,
      travel: Math.round(travel),
      movedPercent: ratio * 100,
      opened: shouldOpen,
    };
  } finally {
    await cdp.detach();
  }
}

async function checkDreamLayout(page) {
  await page.goto(new URL("/dream-chapter", baseUrl).href, { waitUntil: "domcontentloaded" });
  const stage = page.locator(".dream-poster-stage");
  await stage.scrollIntoViewIfNeeded();
  const layout = await stage.evaluate((element) => {
    const stageRect = element.getBoundingClientRect();
    const posterRect = element.querySelector(".dream-poster-current").getBoundingClientRect();
    const thumbnails = element.querySelector(".dream-poster-thumbnails");
    const thumbnailRect = thumbnails.getBoundingClientRect();
    return {
      width: innerWidth,
      height: innerHeight,
      stageWidth: stageRect.width,
      posterWidth: posterRect.width,
      columns: getComputedStyle(element).gridTemplateColumns,
      posterRight: posterRect.right,
      thumbnailsLeft: thumbnailRect.left,
      thumbnailsRight: thumbnailRect.right,
      stageRight: stageRect.right,
      thumbnailCount: thumbnails.querySelectorAll("button").length,
      thumbnailHeight: thumbnails.querySelector("button").getBoundingClientRect().height,
      thumbnailColumns: getComputedStyle(thumbnails).gridTemplateColumns,
      thumbnailOverflowY: getComputedStyle(thumbnails).overflowY,
      thumbnailClientHeight: thumbnails.clientHeight,
      thumbnailScrollHeight: thumbnails.scrollHeight,
    };
  });
  if (
    layout.width >= 981 &&
    layout.width <= 1440 &&
    layout.height >= 600 &&
    layout.width > layout.height
  ) {
    // The tablet console keeps all fifteen image-led thumbnails in two
    // touch-sized columns and scrolls them inside the poster-height rail.
    assert.equal(layout.thumbnailCount, 15);
    assert.ok(layout.thumbnailsLeft >= layout.posterRight);
    assert.ok(layout.thumbnailsRight <= layout.stageRight);
    assert.equal(layout.thumbnailColumns.split(" ").length, 2);
    assert.ok(layout.thumbnailHeight >= 80);
    assert.equal(layout.thumbnailOverflowY, "auto");
    assert.ok(layout.thumbnailScrollHeight > layout.thumbnailClientHeight);
    await page.locator(".dream-poster-thumbnails button").last().focus();
    const focusedThumbnail = await page.locator(".dream-poster-thumbnails").evaluate((thumbnails) => {
      const rail = thumbnails.getBoundingClientRect();
      const focused = document.activeElement?.getBoundingClientRect();
      return {
        scrollTop: thumbnails.scrollTop,
        visible:
          Boolean(focused) && focused.top >= rail.top - 1 && focused.bottom <= rail.bottom + 1,
      };
    });
    assert.ok(focusedThumbnail.scrollTop > 0);
    assert.equal(focusedThumbnail.visible, true);
  } else if (layout.width <= 1180) {
    assert.ok(
      Math.abs(layout.stageWidth - layout.posterWidth) < 2,
      `Empty poster column: ${JSON.stringify(layout)}`,
    );
  }
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-reduced-transparency", value: "reduce" }],
    });
    const preference = await page.locator(".dream-site-header").evaluate((element) => ({
      matches: matchMedia("(prefers-reduced-transparency: reduce)").matches,
      blur: getComputedStyle(element).backdropFilter,
      background: getComputedStyle(element).backgroundColor,
    }));
    assert.equal(
      preference.matches,
      true,
      "Browser must support the emulated transparency preference",
    );
    assert.equal(preference.blur, "none");
    assert.equal(preference.background, "rgb(19, 12, 23)");
    return { ...layout, preference };
  } finally {
    await cdp.detach();
  }
}

async function checkEpisodeSwipes(page) {
  const grid = page.locator(".episode-grid");
  const lastIndex = (await grid.locator(".episode-card").count()) - 1;
  await grid.scrollIntoViewIfNeeded();
  // Let the section's entrance motion settle before choosing touch coordinates.
  await page.waitForTimeout(900);
  const cdp = await page.context().newCDPSession(page);
  const aligned = async (index) =>
    page.waitForFunction(
      (index) => {
        const grid = document.querySelector(".episode-grid");
        const card = grid.querySelectorAll(".episode-card")[index];
        const left = Math.min(
          grid.scrollWidth - grid.clientWidth,
          Math.max(0, card.offsetLeft - (grid.clientWidth - card.clientWidth) / 2),
        );
        return Math.abs(grid.scrollLeft - left) <= 2 && card.classList.contains("is-active");
      },
      index,
      { timeout: 5000 },
    );
  try {
    for (const direction of [1, -1]) {
      for (let step = 1; step <= lastIndex; step++) {
        const index = direction === 1 ? step : lastIndex - step;
        const box = await grid.boundingBox();
        const x = box.x + box.width * (direction === 1 ? 0.8 : 0.2);
        const y = box.y + Math.min(220, box.height / 2);
        const spacing = await grid.evaluate((element, index) => {
          const card = element.querySelectorAll(".episode-card")[index];
          const left = Math.min(
            element.scrollWidth - element.clientWidth,
            Math.max(0, card.offsetLeft - (element.clientWidth - card.clientWidth) / 2),
          );
          return Math.abs(left - element.scrollLeft);
        }, index);
        const travel = Math.min(box.width * 0.6, spacing * 0.75);
        const point = (x) => ({ x, y, id: 1, radiusX: 4, radiusY: 4, force: 1 });
        await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point(x)] });
        // A controlled single-card slide must decelerate before release. A
        // fixed-speed viewport-wide flick can legitimately cross several cards
        // on iPad; that is tested separately below, without constraining count.
        for (let frame = 1; frame <= 20; frame++) {
          const progress = 1 - (1 - frame / 20) ** 3;
          await cdp.send("Input.dispatchTouchEvent", {
            type: "touchMove",
            touchPoints: [point(x - direction * travel * progress)],
          });
          await page.waitForTimeout(20);
        }
        await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        try {
          await aligned(index);
        } catch (error) {
          const state = await grid.evaluate((element) => ({
            left: element.scrollLeft,
            active: [...element.children].findIndex((card) => card.classList.contains("is-active")),
          }));
          throw new Error(
            `Swipe ${direction}/${step} expected EP${index + 1}: ${JSON.stringify(state)}`,
            { cause: error },
          );
        }
      }
    }
    // Simulate a browser losing its native snap after an interrupted gesture.
    // The JS fallback must finish alignment without requiring another swipe.
    await grid.evaluate((element) => {
      element.style.scrollSnapType = "none";
      const card = element.querySelectorAll(".episode-card")[1];
      element.scrollLeft = card.offsetLeft - (element.clientWidth - card.clientWidth) / 2 - 40;
    });
    await aligned(1);
    await grid.evaluate((element) => element.style.removeProperty("scroll-snap-type"));
    const box = await grid.boundingBox();
    const x = box.x + box.width * 0.8;
    const y = box.y + Math.min(220, box.height / 2);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    for (let step = 1; step <= 8; step++) {
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x: x - (box.width * 0.6 * step) / 8, y }],
      });
      await page.waitForTimeout(16);
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await page.waitForFunction(
      () => {
        const grid = document.querySelector(".episode-grid");
        const cards = [...grid.querySelectorAll(".episode-card")];
        const index = cards.findIndex((card) => card.classList.contains("is-active"));
        if (index <= 1) return false;
        const card = cards[index];
        const left = Math.min(
          grid.scrollWidth - grid.clientWidth,
          Math.max(0, card.offsetLeft - (grid.clientWidth - card.clientWidth) / 2),
        );
        return Math.abs(grid.scrollLeft - left) <= 2;
      },
      null,
      { timeout: 5000 },
    );
    const last = String(lastIndex + 1).padStart(2, "0");
    return {
      forward: `01 → ${last}`,
      backward: `${last} → 01`,
      interruptedSnapRecovered: true,
      fastFlickAligned: true,
    };
  } finally {
    await cdp.detach();
  }
}

async function checkThumbAndTextPanning(page) {
  const drag = await checkPartialSlide(page, 0.55, true, 120);
  await page.keyboard.press("Escape");
  await waitForOpen(page, ".world-column-dialog", false);
  const button = page.locator(".world-column-slide-open");
  await button.click({ trial: true });
  await page.waitForTimeout(400);
  const box = await button.boundingBox();
  const x = box.x + box.width - 44,
    y = box.y + box.height / 2;
  const before = await page.evaluate(() => scrollY);
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    for (let i = 1; i <= 10; i++) {
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x, y: y - i * 15 }],
      });
      await page.waitForTimeout(20);
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await page.waitForTimeout(300);
    const after = await page.evaluate(() => scrollY);
    assert.ok(after > before + 50, `Label blocked vertical scrolling: ${before} -> ${after}`);
    await waitForOpen(page, ".world-column-dialog", false);
    return { diagonalDragOpened: drag.opened, labelScroll: after - before };
  } finally {
    await cdp.detach();
  }
}

async function checkFormPickupLayout(page) {
  await page.goto(new URL("/managers/lejas", baseUrl).href);
  await page.waitForTimeout(2200);
  const opener = page.locator(".form-pickup .ios-slide-open").first();
  await opener.focus();
  await page.keyboard.press("Enter");
  await waitForOpen(page, ".form-pickup-dialog", true);
  const dialog = page.locator(".form-pickup-dialog[open]");
  const panel = dialog.locator(".form-pickup-panel");
  const close = dialog.locator(".form-pickup-close");
  const before = await close.boundingBox();
  const layout = await dialog.evaluate((e) => {
    const panel = e.querySelector(".form-pickup-panel");
    const heading = e.querySelector(".form-pickup-heading").getBoundingClientRect();
    const close = e.querySelector(".form-pickup-close").getBoundingClientRect();
    return {
      horizontalOverflow: panel.scrollWidth - panel.clientWidth,
      headingClear: heading.top >= close.bottom,
      statsFit: [...e.querySelectorAll(".form-pickup-stats dt,.form-pickup-stats dd")].every(
        (n) => n.scrollWidth <= n.clientWidth + 1,
      ),
    };
  });
  assert.ok(layout.horizontalOverflow <= 1);
  assert.equal(layout.headingClear, true);
  assert.equal(layout.statsFit, true);
  const box = await panel.boundingBox();
  const cdp = await page.context().newCDPSession(page);
  const x = box.x + box.width * 0.3,
    y = box.y + box.height * 0.8;
  try {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    for (let i = 1; i <= 10; i++) {
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x, y: y - i * 18 }],
      });
      await page.waitForTimeout(20);
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  } finally {
    await cdp.detach();
  }
  await page.waitForTimeout(400);
  assert.ok(await panel.evaluate((e) => e.scrollTop > 0));
  const after = await close.boundingBox();
  assert.ok(Math.abs(before.y - after.y) < 2, "Form close button moved with content");
  await close.tap();
  await waitForOpen(page, ".form-pickup-dialog", false);
  return { ...layout, closeStayedVisible: true };
}

async function checkAndroidRenderer(page) {
  await page.waitForTimeout(1000);
  const rail = page.locator(".manager-archive-tabs");
  await rail.scrollIntoViewIfNeeded();
  await rail.locator('button[role="tab"]').nth(1).tap();
  await page.waitForTimeout(400);
  const state = await page.evaluate(() => ({
    profile: document.documentElement.dataset.worldEffects,
    android: document.documentElement.dataset.androidRenderer,
    nativeProgress: document.documentElement.dataset.nativeScrollProgress,
    headerBlur: getComputedStyle(document.querySelector(".topbar")).backdropFilter,
    railBlur: getComputedStyle(document.querySelector(".manager-archive-tabs")).backdropFilter,
    selected: document
      .querySelector(".manager-archive-tabs button:nth-of-type(2)")
      .getAttribute("aria-selected"),
    canvases: document.querySelectorAll(".liquid-refraction-canvas").length,
    backdropVisible: (() => {
      const layer = document.querySelector(
        ".hero-backdrop-layer, .hero-backdrop, #top .world-stage-image-current",
      );
      return Boolean(layer && getComputedStyle(layer).display !== "none");
    })(),
  }));
  // A capable Android phone keeps full motion and the key art, with CSS-only
  // glass (no backdrop sampling, no WebGL canvas) and native reading progress.
  assert.equal(state.profile, undefined);
  assert.equal(state.android, "true");
  assert.equal(state.nativeProgress, "true");
  assert.equal(state.headerBlur, "none");
  assert.equal(state.railBlur, "none");
  assert.equal(state.canvases, 0);
  assert.equal(state.selected, "true");
  assert.equal(state.backdropVisible, true);
  return state;
}

async function checkArrivalScroll(page) {
  await page.locator(".zeus-signal").tap();
  await page.locator(".load-gate.is-revealing").waitFor();
  const arrival = await page.evaluate(() => ({
    loading: document.documentElement.hasAttribute("data-loading"),
    touchAction: getComputedStyle(document.body).touchAction,
    overlayInput: getComputedStyle(document.querySelector(".load-gate.is-revealing")).pointerEvents,
    y: scrollY,
  }));
  assert.equal(arrival.loading, false, "Destination revealed with scroll lock still active");
  assert.notEqual(arrival.touchAction, "none");
  assert.equal(arrival.overlayInput, "none");
  const { width, height } = page.viewportSize();
  const cdp = await page.context().newCDPSession(page);
  try {
    const x = width * 0.3;
    const y = height * 0.8;
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    for (let step = 1; step <= 8; step++) {
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x, y: y - step * 25 }],
      });
      await page.waitForTimeout(16);
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await page.waitForTimeout(1000);
    const after = await page.evaluate(() => scrollY);
    assert.ok(
      after > arrival.y + 20,
      `Arrival swipe was blocked or reset: ${arrival.y} -> ${after}`,
    );
    return { ...arrival, after };
  } finally {
    await cdp.detach();
  }
}

async function checkManagerCards(page) {
  const panel = page.locator(".manager-archive-panel.is-managers");
  await panel.scrollIntoViewIfNeeded();
  await page.waitForTimeout(650);
  const cards = await panel.evaluate((element) => {
    const bounds = element.getBoundingClientRect();
    return [...element.querySelectorAll(".signal")].map((card) => {
      const rect = card.getBoundingClientRect();
      const name = card.querySelector("b");
      const label = name.getBoundingClientRect();
      return {
        name: name.textContent,
        top: rect.top,
        bottom: rect.bottom,
        left: rect.left,
        right: rect.right,
        insidePanel: rect.top >= bounds.top - 1 && rect.bottom <= bounds.bottom + 1,
        nameInsideCard:
          label.top >= rect.top &&
          label.bottom <= rect.bottom &&
          label.left >= rect.left &&
          label.right <= rect.right,
      };
    });
  });
  assert.equal(cards.length, 6);
  for (let i = 0; i < cards.length; i++) {
    assert.ok(cards[i].insidePanel, `${cards[i].name}: clipped by the panel`);
    assert.ok(cards[i].nameInsideCard, `${cards[i].name}: clipped name`);
    for (const next of cards.slice(i + 1)) {
      const overlapX = Math.min(cards[i].right, next.right) - Math.max(cards[i].left, next.left);
      const overlapY = Math.min(cards[i].bottom, next.bottom) - Math.max(cards[i].top, next.top);
      assert.ok(overlapX <= 1 || overlapY <= 1, `${cards[i].name} overlaps ${next.name}`);
    }
  }
  return cards;
}

async function checkEpisodeClose(page) {
  await page.locator(".episode-pickup-plus").nth(1).tap();
  await waitForOpen(page, ".episode-pickup-dialog", true);
  // Compare scroller geometry only after the dialog's entrance transform ends.
  // The close button lives outside the panel but moves with that transform.
  await page.locator(".episode-pickup-dialog").evaluate(async (dialog) => {
    await Promise.all(
      dialog.getAnimations().map((animation) => animation.finished.catch(() => {})),
    );
  });
  const panel = page.locator(".episode-pickup-panel");
  const close = page.locator(".episode-pickup-close");
  await close.click({ trial: true });
  // Resolve image dimensions before measuring the available scroll distance.
  await panel.evaluate(async (element) => {
    await Promise.all(
      [...element.querySelectorAll("img")].map((image) => image.decode().catch(() => {})),
    );
  });
  const before = await close.boundingBox();
  assert.ok(before);
  const availableScroll = await panel.evaluate(
    (element) => element.scrollHeight - element.clientHeight,
  );
  await panel.hover();
  await page.mouse.wheel(0, 1500);
  if (availableScroll > 0) {
    await page.waitForFunction(
      () => document.querySelector(".episode-pickup-panel")?.scrollTop > 0,
    );
  }
  const state = await close.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
    return {
      x: rect.x,
      y: rect.y,
      width: rect.width,
      height: rect.height,
      right: rect.right,
      bottom: rect.bottom,
      viewportWidth: innerWidth,
      viewportHeight: innerHeight,
      scrollTop: document.querySelector(".episode-pickup-panel").scrollTop,
      covered: !element.contains(hit),
    };
  });
  assert.ok(
    state.x >= 0 &&
      state.y >= 0 &&
      state.right <= state.viewportWidth &&
      state.bottom <= state.viewportHeight,
    `Close button escaped the viewport: ${JSON.stringify(state)}`,
  );
  assert.ok(
    Math.abs(state.y - before.y) < 2,
    `Close button moved with the scroller: ${before.y} -> ${state.y}`,
  );
  assert.equal(state.covered, false, "Close button is covered or clipped");
  await close.tap();
  await waitForOpen(page, ".episode-pickup-dialog", false);
  return { availableScroll, ...state, closedByTap: true };
}

const browser = await chromium.launch({
  headless: true,
  ...(channel === "bundled" ? {} : { channel }),
});
try {
  for (const viewport of viewports) {
    for (const [name, check] of [
      ["menu focus and Escape", checkMenu],
      ["six manager cards and names do not overlap", checkManagerCards],
      ["episode swipes finish card alignment", checkEpisodeSwipes],
      ["touch scroll during destination reveal", checkArrivalScroll],
      ["stationary 18/140/300 ms touch", checkStationaryTaps],
      ["55% hold and slide opens", (page) => checkPartialSlide(page, 0.55, true)],
      ["20% hold and slide cancels", (page) => checkPartialSlide(page, 0.2, false)],
      ["diagonal thumb drag and vertical label scroll", checkThumbAndTextPanning],
      ["form pickup text and anchored close", checkFormPickupLayout],
      ["episode close after scroll", checkEpisodeClose],
      ...(viewport.userAgent
        ? [["Android CSS-only glass keeps selection working", checkAndroidRenderer]]
        : []),
    ]) {
      if (process.env.UI_TEST_FILTER && !name.includes(process.env.UI_TEST_FILTER)) continue;
      const context = await browser.newContext({
        viewport: { width: viewport.width, height: viewport.height },
        isMobile: true,
        hasTouch: true,
        ...(viewport.userAgent
          ? { userAgent: viewport.userAgent, deviceScaleFactor: viewport.deviceScaleFactor }
          : {}),
      });
      if (viewport.userAgent) await context.addInitScript(CAPABLE);
      const page = await context.newPage();
      page.setDefaultTimeout(7000);
      try {
        await page.goto(new URL("/world", baseUrl).href, {
          waitUntil: "domcontentloaded",
          timeout: 20000,
        });
        await page.locator(".side-panel-trigger").waitFor({ state: "visible" });
        // Initial route restoration runs for 1.8s. Programmatic fixture
        // positioning must happen after it, or it can move our touch target.
        await page.waitForTimeout(2200);
        const details = await check(page);
        results.push({
          viewport: viewport.name,
          size: `${viewport.width}x${viewport.height}`,
          test: name,
          status: "PASS",
          details,
        });
        console.log(JSON.stringify(results.at(-1)));
      } catch (error) {
        results.push({ viewport: viewport.name, test: name, status: "FAIL", error: error.message });
        console.error(JSON.stringify(results.at(-1)));
      } finally {
        await context.close();
      }
    }
  }
  for (const viewport of [
    ...viewports,
    { name: "iPad compact landscape", width: 1024, height: 768 },
  ]) {
    if (process.env.UI_TEST_FILTER) continue;
    const page = await browser.newPage({
      viewport: { width: viewport.width, height: viewport.height },
      hasTouch: true,
      ...(viewport.userAgent
        ? {
            userAgent: viewport.userAgent,
            deviceScaleFactor: viewport.deviceScaleFactor,
            isMobile: true,
          }
        : {}),
    });
    if (viewport.userAgent) await page.addInitScript(CAPABLE);
    try {
      const details = await checkDreamLayout(page);
      results.push({
        viewport: viewport.name,
        test: "Dream poster and reduced transparency",
        status: "PASS",
        details,
      });
      console.log(JSON.stringify(results.at(-1)));
    } catch (error) {
      results.push({
        viewport: viewport.name,
        test: "Dream poster and reduced transparency",
        status: "FAIL",
        error: error.message,
      });
      console.error(JSON.stringify(results.at(-1)));
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
}
const failures = results.filter((result) => result.status === "FAIL");
console.log(
  `${results.length - failures.length}/${results.length} interaction checks passed (${baseUrl}, ${channel})`,
);
if (failures.length) process.exitCode = 1;
