// BASE_URL=http://127.0.0.1:8082 MENU_ENGINES=chrome,webkit node scripts/verify-side-menu-input.mjs
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { LATEST_PUBLISHED_EPISODE } from "../src/lib/episode-route-meta.ts";
import { localUrl } from "./harness/runtime.mjs";
import { describeStall, setSettledSize } from "./helpers/settled-size.mjs";

const base = localUrl(process.env.BASE_URL || "http://127.0.0.1:8082");
const panel = '#site-side-panel[data-open="true"]';
const selected = `${panel} [role="tab"][aria-selected="true"]`;
const notice = "#site-announcement-dialog[open]";

// Reach the controls as a reader does. Calling focus() would hide lost focus.
async function tabTo(page, selector, limit, key) {
  for (let step = 0; step < limit; step++) {
    await page.keyboard.press(key);
    if (await page.locator(`${selector}:focus`).count()) return;
  }
  assert.fail(`Tab did not reach ${selector}`);
}

async function wheel(page) {
  const next = await page.locator(selected).evaluate((tab) => {
    const sibling = tab.nextElementSibling ?? tab.parentElement.firstElementChild;
    return sibling.getAttribute("aria-controls");
  });
  await page.locator(selected).hover();
  await page.mouse.wheel(0, 120);
  await page.locator(`${selected}[aria-controls="${next}"][tabindex="0"]:focus`).waitFor();
  return next;
}

async function checkShortDrag(page, interrupt = false) {
  // Start on an unselected tab, move beyond the drag threshold, then
  // release short of a full step. The click is suppressed even on a tab.
  const current = page.locator(selected);
  const before = await current.getAttribute("aria-controls");
  const { x, y, endX, endY } = await current.evaluate((tab) => {
    const other = tab.nextElementSibling ?? tab.parentElement.firstElementChild;
    const rect = other.getBoundingClientRect();
    const dial = tab.closest('[role="tablist"]').getBoundingClientRect();
    const cx = dial.x + dial.width / 2;
    const cy = dial.y + dial.height / 2;
    const x = rect.x + rect.width / 2;
    const y = rect.y + rect.height / 2;
    if (!other.contains(document.elementFromPoint(x, y))) throw new Error("Drag missed the tab");
    const radius = Math.hypot(x - cx, y - cy);
    const end = Math.atan2(y - cy, x - cx) + (12 * Math.PI) / 180;
    return { x, y, endX: cx + radius * Math.cos(end), endY: cy + radius * Math.sin(end) };
  });
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(endX, endY, { steps: 3 });
  await page.locator(`${panel}[data-orbit-dragging="true"]`).waitFor();
  const size = page.viewportSize();
  if (interrupt) {
    await page.setViewportSize({ ...size, width: size.width - 40 });
    await page.locator(`${panel}:not([data-orbit-dragging])`).waitFor();
  }
  await page.mouse.up();
  await page.locator(`${selected}[aria-controls="${before}"]:focus`).waitFor();
  if (interrupt) await page.setViewportSize(size);
}

async function panelTouches(page) {
  const checkHit = async (point, onDial = false) =>
    assert.ok(
      await page.locator(panel).evaluate(
        (menu, { x, y, onDial }) => {
          const hit = document.elementFromPoint(x, y);
          return menu.contains(hit) && Boolean(hit.closest(".command-atlas-index")) === onDial;
        },
        { ...point, onDial },
      ),
      onDial ? "touch must hit the dial" : "touch must hit the menu outside the dial",
    );
  const session = await page.context().newCDPSession(page);
  const touch = (type, ...touchPoints) =>
    session.send("Input.dispatchTouchEvent", { type, touchPoints });
  return { session, touch, checkHit };
}

async function checkListScroll(page) {
  // A vertical stroke in the directory scrolls its rows, not the page.
  // The dial itself consumes touch gestures, so check the first hit.
  const { session, touch, checkHit } = await panelTouches(page);
  const { width, height } = page.viewportSize();
  const start = { id: 1, x: Math.round(width / 4), y: Math.round(height / 5) };
  const url = page.url();
  const menu = page.locator(panel);
  const position = () =>
    menu.evaluate((box) => ({
      scroll: box.scrollTop,
      background: scrollY,
      locked:
        document.documentElement.dataset.sideMenuOpen === "true" &&
        [document.documentElement, document.body].every(
          (node) => getComputedStyle(node).overflowY === "hidden",
        ),
    }));
  const before = await position();
  assert.ok(before.locked && before.background > 8, "the underlying page must be locked mid-scroll");
  assert.ok(before.scroll > 8, "the list must have room to scroll back");
  await checkHit(start);
  await touch("touchStart", start);
  for (let step = 1; step <= 8; step++) {
    await touch("touchMove", { ...start, y: start.y + step * 14 });
  }
  await touch("touchEnd");
  await session.detach();
  await page.waitForFunction(
    ({ panel, scroll }) => document.querySelector(panel)?.scrollTop < scroll - 8,
    { panel, scroll: before.scroll },
  );
  assert.equal(await menu.getAttribute("data-orbit-region"), "riders");
  const after = await position();
  assert.ok(after.locked);
  assert.equal(after.background, before.background);
  assert.equal(page.url(), url);
}

// C1 (2026-12-17): a double tap on the menu button. Its second tap lands
// where the button was, on the close button of the menu it has just opened
// (or the scrim while the sheet slides in), and closed it again. The menu
// stays open; a reader's later tap on the close button closes it and (O4,
// owner 2026-12-17) hands focus back to the menu button without a ring.
async function checkDoubleTap(page, trigger) {
  const box = await page.locator(trigger).boundingBox();
  const x = Math.round(box.x + box.width / 2);
  const y = Math.round(box.y + box.height / 2);
  for (const gap of [120, 300]) {
    await page.touchscreen.tap(x, y);
    await page.waitForTimeout(gap);
    await page.touchscreen.tap(x, y);
    await page.waitForTimeout(800);
    assert.equal(
      await page.locator("#site-side-panel").getAttribute("data-open"),
      "true",
      `a double tap ${gap}ms apart leaves the menu open`,
    );
    await page.locator(`${panel} .side-panel-close`).tap();
    await page.waitForFunction(
      (selector) =>
        document.activeElement === document.querySelector(selector) &&
        !document.documentElement.hasAttribute("data-side-menu-open"),
      trigger,
    );
    assert.equal(
      await page.locator(trigger).evaluate((button) => button.matches(":focus-visible")),
      false,
      "a tap leaves no focus ring on the menu button",
    );
  }
}

async function checkSwipeRecovery(page) {
  // Reuse the touch-enabled 390 × 844 viewport. Start above the bottom dial
  // and cross the 72 CSS px close threshold on each identical right swipe.
  const { width, height } = page.viewportSize();
  const start = { id: 1, x: Math.round(width * 0.2), y: Math.round(height * 0.62) };
  const end = { ...start, x: start.x + 83 };
  const { session, touch, checkHit } = await panelTouches(page);
  const url = page.url();
  for (const cancel of ["panel", "dial", null]) {
    await checkHit(start);
    await touch("touchStart", start);
    await touch("touchMove", { ...start, x: start.x + 25 });
    await touch("touchMove", end);
    await page.waitForFunction(
      (s) => parseFloat(document.querySelector(s)?.style.translate) > 72,
      panel,
    );
    if (cancel) {
      // The dial stops propagation. A second finger there must still cancel
      // the panel swipe before either finger is lifted.
      const second = { ...start, id: 2, x: Math.round(width * 0.72) };
      if (cancel === "dial") {
        const box = await page.locator(selected).boundingBox();
        second.x = box.x + box.width / 2;
        second.y = box.y + box.height / 2;
      }
      await checkHit(second, cancel === "dial");
      await touch("touchStart", end, second);
      await page.waitForFunction((s) => {
        const menu = document.querySelector(s);
        return menu && !menu.style.translate && !menu.style.transition;
      }, panel);
    }
    await touch("touchEnd");
    if (cancel) await page.locator(`${panel}:focus`).waitFor();
    else
      await page
        .locator('html:not([data-side-menu-open]) #site-side-panel[data-open="false"][inert]')
        .waitFor({ state: "attached" });
    assert.equal(page.url(), url, "the swipe must not activate a row");
  }
  await session.detach();
}

async function checkFocusedRow(page, row, width, height) {
  await page.setViewportSize({ width, height });
  await page.waitForFunction(
    ({ link, width, height }) => {
      if (innerWidth !== width || innerHeight !== height) return false;
      const menu = link.closest("#site-side-panel");
      const r = link.getBoundingClientRect();
      const viewport = menu.getBoundingClientRect();
      const style = getComputedStyle(menu);
      const top = viewport.top + (parseFloat(style.scrollPaddingTop) || 0);
      const bottom = viewport.bottom - parseFloat(style.paddingBottom);
      return (
        link === document.activeElement &&
        (link.matches(":focus-visible") || getComputedStyle(link).outlineStyle !== "none") &&
        r.top >= top - 1 &&
        r.bottom <= bottom + 1 &&
        link.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
      );
    },
    { link: row, width, height },
  );
}

// A desktop pointer keeps the dial below the list at this width. The
// touch-only rotation above the phone breakpoint uses a different layout.
async function verifyShortWindow(browser, engine) {
  const page = await browser.newPage({
    viewport: { width: 390, height: 700 },
    hasTouch: false,
    reducedMotion: "reduce",
    serviceWorkers: "block",
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/*", (route) =>
    new URL(route.request().url()).origin === base ? route.continue() : route.abort(),
  );
  try {
    await page.goto(base + "/characters/dante", { waitUntil: "domcontentloaded" });
    const opener = page.locator('.side-panel-trigger[data-ring-scroll][aria-controls="site-side-panel"]');
    await page.waitForFunction(() =>
      document.documentElement.hasAttribute("data-press-ready") &&
      !document.querySelector("html[data-loading], .load-gate"),
    );
    await opener.click();
    await page.locator(`${panel}:focus`).waitFor();
    // A tall, narrow window without a touch pointer used to give a flexible
    // first row all the free height, leaving a blank sheet below the title.
    await setSettledSize(page, { width: 390, height: 844 });
    const sections = page.locator("#command-atlas-tab-sections");
    await sections.click();
    const cover = page.locator("#command-atlas-sections .command-atlas-scene");
    await cover.locator("img").evaluate((image) => image.decode());
    const headingBox = await page.locator(`${panel} .command-atlas-heading`).boundingBox();
    const coverBox = await cover.boundingBox();
    const gap = coverBox.y - headingBox.y - headingBox.height;
    assert.ok(gap >= 0 && gap < 64, `title-to-artwork gap: ${gap}px`);
    assert.ok(coverBox.height >= 96, "the current page artwork occupies the top of the menu");
    await page.keyboard.press("Escape");
    await page.locator(panel).waitFor({ state: "hidden" });
    await setSettledSize(page, { width: 390, height: 700 });
    await opener.click();
    await page.locator(`${panel}:focus`).waitFor();
    const current = `${panel} a[aria-current="page"]`;
    await tabTo(page, current, 32, engine === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab");
    const row = await page.locator(current).elementHandle();
    for (const [width, height] of [[844, 390], [568, 320], [320, 568]]) {
      await checkFocusedRow(page, row, width, height);
      const buttons = await page.locator(`${panel} .command-atlas-index > button`).evaluateAll((items) =>
        items.map((item) => {
          const rect = item.getBoundingClientRect();
          return {
            width: rect.width,
            height: rect.height,
            hit: item.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)),
          };
        }),
      );
      assert.equal(buttons.length, 7);
      assert.ok(buttons.every((b) => b.hit && b.width >= 44 && b.height >= 44), JSON.stringify(buttons));
      const search = await page.locator(`${panel} .side-panel-search-dock > button`).evaluate((item) => {
        const r = item.getBoundingClientRect();
        const text = item.querySelector("span").getBoundingClientRect();
        return {
          hit: item.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)),
          fits: r.top >= 0 && r.bottom <= innerHeight && text.left >= r.left && text.right <= r.right,
          width: r.width,
          height: r.height,
        };
      });
      assert.ok(search.hit && search.fits && search.width >= 44 && search.height >= 44, JSON.stringify(search));
    }
    await page.keyboard.press("Escape");
    await page.locator(panel).waitFor({ state: "hidden" });
    assert.deepEqual(errors, []);
    console.log(`PASS ${engine} short pointer window: visible row and seven usable dial controls`);
  } finally {
    await page.close();
  }
}

// The input cases below use reduced motion. Here use the live sheet and
// inspect the frame where it becomes inert, before its pictures are retired.
async function verifyOrbitMotion(browser, engine) {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    reducedMotion: "no-preference",
    serviceWorkers: "block",
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/*", (route) =>
    new URL(route.request().url()).origin === base ? route.continue() : route.abort(),
  );
  try {
    await page.goto(base + "/world", { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() =>
      document.documentElement.dataset.worldPageVisible === "true" &&
      !document.querySelector("html[data-loading], html[data-route-scroll-settling], .load-gate"),
    );
    const opener = page.getByRole("button", { name: "メニューを開く", exact: true });
    const sky = page.locator("#site-side-panel .orbit-sky");
    await opener.tap();
    await page.locator(`${selected}[aria-controls="command-atlas-sections"]`).waitFor();
    await page.waitForFunction(() => {
      const menu = document.querySelector("#site-side-panel");
      return menu?.dataset.open === "true" && !menu.hasAttribute("data-orbit-snap") &&
        menu.getAnimations().length === 0 && menu.querySelector(".orbit-sky svg")?.getAnimations().length === 0;
    });
    assert.equal(await sky.locator(".orbit-trace").count(), 0, "no turn while placing the dial");
    await page.locator("#command-atlas-tab-special").tap();

    const checkTurn = async (region, direction, motion) => {
      const list = page.locator(`${panel}[data-orbit-region="${region}"] #command-atlas-${region}`);
      await list.waitFor();
      const state = await list.evaluate((group) => {
        const menu = group.closest("aside");
        const row = group.querySelector(".side-panel-links > a");
        const traces = menu.querySelectorAll(".orbit-trace");
        return {
          direction: menu.dataset.orbitDirection,
          trace: [...traces].map((trace) => getComputedStyle(trace).animationName.split(/,\s*/)),
          row: getComputedStyle(row).animationName,
          label: getComputedStyle(row.querySelector("span")).animationName,
          readable: Number(getComputedStyle(row).opacity) >= .75,
        };
      });
      assert.deepEqual(state, {
        direction, trace: [motion ? ["orbit-trace", "orbit-glint"] : ["none"]],
        row: motion ? "w16-orbit-cascade-y" : "none", label: "none", readable: true,
      });
    };
    await checkTurn("special", "next", true);
    // Real arrow presses land on the dial, including in WebKit where a tap
    // on a button does not necessarily focus it.
    if (!(await page.locator(`${selected}:focus`).count())) {
      const key = engine === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab";
      await tabTo(page, selected, 5, key);
    }
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowLeft");
    await checkTurn("special", "prev", true);
    const art = page.locator("#command-atlas-special a img").first();
    await art.evaluate((image) => image.decode());
    await art.evaluate((image) => {
      const menu = image.closest("aside");
      const chart = menu.querySelector(".orbit-sky svg");
      const observer = new MutationObserver(() => {
        if (menu.dataset.open !== "false") return;
        observer.disconnect();
        window.exitFrame = {
          slide: menu.getAnimations().some((a) => a.transitionProperty === "translate"),
          inert: menu.inert && menu.getAttribute("aria-hidden") === "true",
          art: menu.contains(image) && menu.contains(chart),
          fading: chart.getAnimations().some((a) => a.transitionProperty === "opacity"),
        };
      });
      observer.observe(menu, { attributes: true, attributeFilter: ["data-open"] });
    });
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => window.exitFrame);
    assert.deepEqual(await page.evaluate(() => window.exitFrame), {
      slide: true, inert: true, art: true, fading: true,
    });
    await sky.waitFor({ state: "detached" });
    assert.equal(await art.count(), 0);
    console.log(`PASS ${engine} switch, reverse and hold the original artwork through the exit`);

    for (const mode of ["reduce", "economy"]) {
      await page.emulateMedia({ reducedMotion: mode === "reduce" ? "reduce" : "no-preference" });
      if (mode === "economy")
        await page.evaluate(() => document.documentElement.dataset.worldEffects = "economy");
      await opener.tap();
      await page.locator("#command-atlas-tab-special").tap();
      await checkTurn("special", "next", false);
      await page.keyboard.press("Escape");
      await sky.waitFor({ state: "detached" });
      console.log(`PASS ${engine} ${mode}: no list or light-trail animation`);
    }
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
}

async function verify(browser, engine) {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
    hasTouch: true,
    reducedMotion: "reduce",
    serviceWorkers: "block",
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/*", (route) =>
    new URL(route.request().url()).origin === base ? route.continue() : route.abort(),
  );
  const tabKey = engine === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab";
  page.setDefaultTimeout(5000);
  const trigger = '.side-panel-trigger[data-ring-scroll][aria-controls="site-side-panel"]';
  const visit = async (path) => {
    await page.goto(base + path, { waitUntil: "domcontentloaded", timeout: 30000 });
    await page.waitForFunction(
      (selector) =>
        document.querySelector(selector) &&
        !document.querySelector("html[data-loading], .load-gate"),
      trigger,
      { timeout: 30000 },
    );
    return page.waitForSelector(trigger);
  };
  const opener = await visit("/world");
  const restored = (origin = opener) =>
    page.waitForFunction(
      (button) =>
        document.activeElement === button &&
        button.getAttribute("aria-expanded") === "false" &&
        document.querySelector("#site-side-panel").inert &&
        !document.documentElement.hasAttribute("data-side-menu-open"),
      origin,
    );
  const openNotice = async () => {
    await page.locator("#command-atlas-tab-information").tap();
    await page.locator(".side-panel-announcement-trigger").tap();
    await page.locator(notice).waitFor();
  };

  await tabTo(page, trigger, 16, tabKey);
  await page.keyboard.press("Enter");
  await page.locator(`${panel} .side-panel-close:focus`).waitFor();
  await tabTo(page, selected, 3, tabKey);
  if (engine === "chrome") {
    await checkShortDrag(page);
    await checkShortDrag(page, true);
    console.log("PASS chrome short and interrupted drags preserve selected tab focus");
  }
  const group = await wheel(page);
  await page.keyboard.press("Enter");
  await page.locator(`#${group} :is(a[href], button):focus`).waitFor();
  // Let the dial's 160 ms wheel lock expire before a second deliberate turn.
  await page.waitForTimeout(200);
  await wheel(page);
  await page.keyboard.press("Escape");
  await restored();
  console.log(`PASS ${engine} wheel from a tab and a row, Enter, Escape and opener focus`);

  await setSettledSize(page, { width: 390, height: 844 });
  const dismissNotice = async () => {
    await page.locator(trigger).tap();
    await page.locator(`${panel}:focus`).waitFor();
    await openNotice();
    await page.locator(`${notice} .site-announcement-close`).tap();
    await page.locator(notice).waitFor({ state: "detached" });
    await page.locator(`${panel}:focus`).waitFor();
    await page.keyboard.press("Escape");
    await restored();
  };
  const hasWatcher = await page.evaluate(() => typeof window.CloseWatcher === "function");
  await dismissNotice();
  console.log(`PASS ${engine} touch dismissal and keyboard Escape (CloseWatcher=${hasWatcher})`);
  await checkDoubleTap(page, trigger);
  console.log(`PASS ${engine} a double tap leaves the menu open; a tap on close returns focus quietly`);

  // A second down without an intervening up produces a real repeating key.
  const hold = async (key, afterFirstPress) => {
    await page.keyboard.down(key);
    await afterFirstPress();
    await page.keyboard.down(key);
    await page.keyboard.up(key);
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(resolve)));
    await afterFirstPress();
  };
  await hold("Enter", () => page.locator(`${panel} .side-panel-close:focus`).waitFor());
  await hold("Enter", restored);
  // Use a short window so the last announcement is below the fold.
  await setSettledSize(page, { width: 1280, height: 650 });
  await page.keyboard.press("Enter");
  await page.locator(`${panel} .side-panel-close:focus`).waitFor();
  await openNotice();
  const reverseTab = `Shift+${tabKey}`;
  const lastNotice = page.locator(`${notice} .site-announcement-list-item`).last();
  const noticeClose = page.locator(`${notice} .site-announcement-close:focus`);
  await page.keyboard.press(tabKey);
  await noticeClose.waitFor();
  await page.keyboard.press(reverseTab);
  assert.ok(await lastNotice.evaluate((item) => item.matches(":focus") && document.hasFocus()));
  const noticeId = await lastNotice.getAttribute("data-announcement-id");
  assert.ok(noticeId);
  await page.keyboard.press("Enter");
  const back = page.locator(`${notice} .site-announcement-back:focus`);
  await back.waitFor();
  await page.keyboard.press(tabKey);
  await noticeClose.waitFor();
  await page.keyboard.press(reverseTab);
  await back.waitFor();
  await page.keyboard.press("Enter");
  const returnItem = page.locator(`${notice} .site-announcement-list-item:focus`);
  await returnItem.waitFor();
  assert.equal(await returnItem.getAttribute("data-announcement-id"), noticeId);
  await page.keyboard.press(tabKey);
  await noticeClose.waitFor();
  const stage = page.locator(`${notice} .site-announcement-stage`);
  assert.ok(await stage.evaluate((box) => box.scrollTop > 0), "last entry must scroll the list");
  console.log(`PASS ${engine} Tab and Shift+Tab stay in the notice list and detail`);
  await hold("Escape", async () => {
    await page.locator(notice).waitFor({ state: "detached" });
    await page.locator(`${panel} .side-panel-announcement-trigger:focus`).waitFor();
  });
  await page.keyboard.press("Enter");
  await stage.waitFor();
  assert.equal(await stage.evaluate((box) => box.scrollTop), 0, "reopen at the start of the list");
  await page.keyboard.press("Escape");
  await page.locator(`${panel} .side-panel-announcement-trigger:focus`).waitFor();
  console.log(`PASS ${engine} detail returns to its own item and reopening starts at the top`);
  await page.keyboard.press("Escape");
  await restored();
  console.log(`PASS ${engine} held Enter and Escape activate once until released`);
  await setSettledSize(page, { width: 390, height: 844 });
  // A browser watcher must not mask an Escape that missed the panel. This
  // override is confined to the current document and ends at the next visit.
  if (hasWatcher) {
    await page.evaluate(() => {
      Object.defineProperty(window, "CloseWatcher", { configurable: true, value: undefined });
    });
    await dismissNotice();
    console.log(`PASS ${engine} Escape and opener focus with CloseWatcher disabled`);
  }

  // Keep the synthetic swipe last in this document. Chromium can consume
  // the next tap as a fling cancellation without delivering any click.
  if (engine === "chrome") {
    await page.locator(trigger).tap();
    await page.locator(`${panel}:focus`).waitFor();
    // C1 (2026-12-17): a press in the first 350ms the menu is on screen is a
    // double tap's second tap and starts no swipe. A reader's swipe comes later.
    await page.waitForTimeout(450);
    await checkSwipeRecovery(page);
    console.log("PASS chrome second finger cancels the drag and the next single swipe closes");
  }

  await page.setViewportSize({ width: 844, height: 390 });
  for (const [path, region] of [
    ["/characters/dante", "riders"],
    [LATEST_PUBLISHED_EPISODE.href, "stories"],
  ]) {
    const origin = await visit(path);
    for (const opening of ["first", "reopened"]) {
      await origin.tap();
      await page.locator(`${panel}:focus`).waitFor();
      assert.equal(
        await page.locator(selected).getAttribute("aria-controls"),
        `command-atlas-${region}`,
        `${path} ${opening} region`,
      );
      // A locator action on the row would scroll the very error out of view.
      const row = page.locator(`${panel} a[aria-current="page"][href="${path}"]`);
      assert.ok(
        await row.evaluate((link) => {
          const r = link.getBoundingClientRect();
          return (
            r.width > 0 &&
            r.height > 0 &&
            r.left >= -1 &&
            r.top >= -1 &&
            r.right <= innerWidth + 1 &&
            r.bottom <= innerHeight + 1 &&
            link.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
          );
        }),
        `${path} ${opening} current row must be visible and reachable`,
      );
      await page.keyboard.press("Escape");
      await restored(origin);
    }
    console.log(`PASS ${engine} landscape ${path} retains the current row on reopen`);
  }

  // Rotate with actual keyboard focus on a row. A hit test alone misses
  // the dial's pointer-transparent plate, so also check its reserved space.
  await page.setViewportSize({ width: 390, height: 844 });
  const button = await visit("/characters/dante");
  if (engine === "chrome") {
    // Leave the page room to move in the same direction as the list.
    await page.mouse.move(210, 530);
    await page.mouse.wheel(0, 350);
    await page.waitForFunction(() => scrollY > 8);
  }
  await button.tap();
  await page.locator(`${panel}:focus`).waitFor();
  const current = `${panel} a[aria-current="page"]`;
  await tabTo(page, current, 32, reverseTab);
  const row = await page.locator(current).elementHandle();
  for (const [width, height] of [
    [844, 390],
    [639, 780],
    [768, 1024],
    [768, 640],
  ]) {
    await checkFocusedRow(page, row, width, height);
  }
  if (engine === "chrome") {
    await checkListScroll(page);
    console.log("PASS chrome vertical swipe scrolls the list alone and keeps the menu open");
  }
  await page.keyboard.press("Escape");
  await restored(button);
  console.log(`PASS ${engine} keyboard focus stays visible on rotation and a short tablet`);

  // A closed menu must not retain keyboard scrolling on WebKit. Start
  // with touch, so the keyboard-only section focus cannot hide this bug.
  await page.setViewportSize({ width: 390, height: 844 });
  const sectionOpener = await visit("/world");
  await sectionOpener.tap();
  await page.locator(`${panel}:focus`).waitFor();
  await page.locator("#command-atlas-tab-sections").tap();
  const story = page.locator('#command-atlas-sections .side-panel-links a[href$="#story"]:visible').first();
  await story.tap();
  await page.waitForURL(base + "/world#story");
  await page.waitForFunction(() => {
    const node = document.getElementById("story");
    return node && !document.documentElement.matches("[data-side-menu-open],[data-route-scroll-settling]") &&
      Math.abs(node.getBoundingClientRect().top - parseFloat(getComputedStyle(node).scrollMarginTop)) <= 4;
  });
  const before = await page.evaluate(() => scrollY);
  await page.keyboard.press("PageDown");
  await page.waitForFunction((start) => scrollY > start + 40, before);
  console.log(`PASS ${engine} PageDown scrolls the page after a section tap`);
  assert.deepEqual(errors, [], "uncaught browser errors");
}

for (const engine of (process.env.MENU_ENGINES || "chrome").split(",")) {
  assert.ok(["chrome", "webkit"].includes(engine), `Unsupported browser ${engine}`);
  const browser = await (engine === "webkit"
    ? webkit.launch()
    : chromium.launch(
        process.env.PW_EXECUTABLE_PATH
          ? { executablePath: process.env.PW_EXECUTABLE_PATH }
          : { channel: process.env.PW_BROWSER_CHANNEL || "chrome" },
      ));
  try {
    await verifyOrbitMotion(browser, engine);
    await verify(browser, engine);
    await verifyShortWindow(browser, engine);
  } catch (error) {
    for (const page of browser.contexts().flatMap((context) => context.pages())) await describeStall(page);
    throw error;
  } finally {
    await browser.close();
  }
}
