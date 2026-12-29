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

async function verifySettingsKeyboardFocus(browser) {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    reducedMotion: "reduce",
    serviceWorkers: "block",
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    await page.route("**/*", (route) => {
      const request = route.request();
      return new URL(request.url()).origin === base && ["GET", "HEAD"].includes(request.method())
        ? route.continue() : route.abort();
    });
    const session = await page.context().newCDPSession(page);
    const setGamut = (value) => session.send("Emulation.setEmulatedMedia", {
      features: [{ name: "color-gamut", value }],
    });
    await setGamut("srgb");
    await page.goto(`${base}/library`, { waitUntil: "domcontentloaded" });
    const opener = '.side-panel-trigger[data-ring-scroll][aria-controls="site-side-panel"]';
    await page.locator(opener).waitFor();
    await tabTo(page, opener, 8, "Tab");
    await page.keyboard.press("Enter");
    await page.locator(`${panel} .side-panel-close:focus`).waitFor();
    await tabTo(page, selected, 3, "Tab");
    await page.keyboard.press("End");
    await page.locator(`${selected}#command-atlas-tab-system:focus`).waitFor();
    await page.keyboard.press("Enter");

    const settings = page.getByRole("tabpanel", { name: "設定", exact: true });
    const top = settings.getByRole("link", { name: "トップ", exact: true });
    const range = `${panel} #command-atlas-system .colour-range-toggle`;
    await tabTo(page, range, 5, "Tab");
    await setGamut("p3");
    await page.locator(range).waitFor({ state: "detached" });
    assert.ok(await top.evaluate((link) => link.matches(":focus-visible")),
      "when the focused colour-range switch disappears, keyboard focus moves to the next settings row");

    await setGamut("srgb");
    await page.locator(range).waitFor();
    assert.ok(await top.evaluate((link) => link === document.activeElement),
      "returning colour-range switch leaves the current focus alone");
    await page.keyboard.press("Shift+Tab");
    await page.locator(`${range}:focus-visible`).waitFor();
    await page.keyboard.press("Escape");
    await page.locator(`${opener}:focus`).waitFor();
    assert.deepEqual(errors, []);
    console.log("PASS Chromium settings focus across a colour-gamut change");
  } finally {
    await page.close();
  }
}

async function checkOrbitSelectionOnFocus(page) {
  const menu = page.getByRole("dialog", { name: "サイトメニュー", exact: true });
  const dial = menu.getByRole("tablist", { name: "メニューの領域", exact: true });
  const focusedTab = (name) =>
    dial.getByRole("tab", { name, exact: true, selected: true }).and(page.locator(":focus"));
  await page.keyboard.press("End");
  await focusedTab("設定").waitFor();

  const name = "ギャラリー・お知らせ";
  await dial.getByRole("tab", { name, exact: true }).evaluate((tab) => {
    // Inspect the state at focus time. Waiting for the next frame misses the mismatch.
    tab.addEventListener(
      "focus",
      () => {
        const controlled = tab.ownerDocument.getElementById(tab.getAttribute("aria-controls"));
        window.orbitSelectionOnFocus = {
          selected: tab.getAttribute("aria-selected"),
          tabIndex: tab.tabIndex,
          panelVisible: Boolean(controlled?.getClientRects().length),
        };
      },
      { once: true },
    );
  });
  await page.keyboard.press("ArrowLeft");
  const tab = focusedTab(name);
  await tab.waitFor();
  const controlled = menu.getByRole("tabpanel", { name, exact: true });
  await controlled.waitFor();
  assert.equal(await controlled.getAttribute("id"), await tab.getAttribute("aria-controls"));
  assert.deepEqual(await page.evaluate(() => window.orbitSelectionOnFocus), {
    selected: "true",
    tabIndex: 0,
    panelVisible: true,
  });

  await page.keyboard.press("Home");
  await page.keyboard.press("ArrowRight");
  await focusedTab("ページ内").waitFor();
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

async function verifyShortGalleryTabCycle(browser, engine) {
  const page = await browser.newPage({
    viewport: { width: 568, height: 320 },
    reducedMotion: "reduce",
    serviceWorkers: "block",
  });
  const tabKey = engine === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab";
  const reverseTab = `Shift+${tabKey}`;
  const opener = '.command-deck .side-panel-trigger[aria-controls="site-side-panel"]';
  const close = page.locator(`${panel} .side-panel-close:focus`);
  const announcement = page.locator(`${panel} .side-panel-announcement-trigger:focus`);
  const gallery = page.locator(`${panel} #command-atlas-information a[href="/gallery"]:focus`);
  const checkCaption = async (key) => {
    await page.keyboard.press(key);
    await gallery.waitFor();
    const bounds = await gallery.evaluate(async (link) => {
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const menu = link.closest("aside");
      const box = menu.getBoundingClientRect();
      const style = getComputedStyle(menu);
      const caption = link.querySelector(":scope > span").getBoundingClientRect();
      return {
        focused: document.hasFocus() && document.activeElement === link,
        top: caption.top,
        bottom: caption.bottom,
        head: box.top + parseFloat(style.scrollPaddingTop),
        dial: box.bottom - parseFloat(style.scrollPaddingBottom),
      };
    });
    assert.ok(
      bounds.focused && bounds.top >= bounds.head - 1 && bounds.bottom <= bounds.dial + 1,
      `${engine} ${key}: gallery caption must stay between the header and dial: ${JSON.stringify(bounds)}`,
    );
  };
  try {
    await page.route("**/*", (route) =>
      new URL(route.request().url()).origin === base ? route.continue() : route.abort(),
    );
    await page.goto(base + "/", { waitUntil: "domcontentloaded" });
    await tabTo(page, opener, 16, tabKey);
    await page.keyboard.press("Enter");
    await close.waitFor();
    await tabTo(page, selected, 3, tabKey);
    await page.keyboard.press("End");
    await page.locator(`${selected}[id="command-atlas-tab-system"]:focus`).waitFor();
    await page.keyboard.press("ArrowLeft");
    await page.locator(`${selected}[id="command-atlas-tab-information"]:focus`).waitFor();

    await checkCaption(tabKey);
    await page.keyboard.press(tabKey);
    await announcement.waitFor();
    await page.keyboard.press(tabKey);
    await close.waitFor();
    await page.keyboard.press(reverseTab);
    await announcement.waitFor();
    await checkCaption(reverseTab);
    await page.keyboard.press("Escape");
    await page.locator(`${opener}[aria-expanded="false"]:focus`).waitFor();
    console.log(`PASS ${engine} short homepage menu cycles with a readable gallery caption`);
  } finally {
    await page.close();
  }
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
    // A 640 × 552 content viewport at 200% zoom reflows to 320 × 276.
    await checkFocusedRow(page, row, 320, 276);
    const close = await page.locator(`${panel} .side-panel-close`).boundingBox();
    assert.ok(
      close && close.y >= 0 && close.y + close.height <= page.viewportSize().height,
      "the close button stays visible as the zoomed menu scrolls",
    );
    await page.keyboard.press("Escape");
    await page.locator(panel).waitFor({ state: "hidden" });
    assert.deepEqual(errors, []);
    console.log(`PASS ${engine} short pointer window: visible row and seven usable dial controls`);
  } finally {
    await page.close();
  }
}

async function verifyHomeStoryTitles(browser, engine) {
  const page = await browser.newPage({
    hasTouch: true,
    reducedMotion: "reduce",
    serviceWorkers: "block",
  });
  await page.route("**/*", (route) =>
    new URL(route.request().url()).origin === base ? route.continue() : route.abort(),
  );
  try {
    for (const [width, height] of [[320, 568], [480, 320], [540, 320], [568, 320]]) {
      await page.setViewportSize({ width, height });
      await page.goto(base, { waitUntil: "domcontentloaded" });
      await page.getByRole("button", { name: "メニューを開く", exact: true }).tap();
      const stories = page.locator("#command-atlas-tab-stories");
      for (let i = 0; i < 7 && await stories.getAttribute("aria-selected") !== "true"; i++) {
        await page.locator(selected).press("ArrowRight");
      }
      const films = page.locator(
        `${panel}[data-orbit-region="stories"] .side-panel-links > a:is(.side-panel-cinema-link, [href^="/dream-chapter"])`,
      );
      await films.last().locator("img").waitFor({ state: "visible" });
      await page.evaluate(() => document.fonts.ready);
      const titles = await films.locator(":scope > span").evaluateAll((labels) =>
        labels.map((label) => {
          const box = label.getBoundingClientRect();
          const phrases = [...label.querySelectorAll(".side-panel-phrase")];
          const fragments = phrases.flatMap((phrase) => {
            const range = document.createRange();
            range.selectNodeContents(phrase);
            return [...range.getClientRects()];
          });
          const style = getComputedStyle(label);
          const inlineSize = box.width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) -
            parseFloat(style.borderLeftWidth) - parseFloat(style.borderRightWidth);
          const shortTouch = matchMedia("(pointer: coarse) and (orientation: landscape) and (min-width: 480px) and (max-height: 560px)").matches;
          const cramped = shortTouch && inlineSize < 12 * parseFloat(style.fontSize) - 1;
          const link = label.parentElement;
          const row = link.getBoundingClientRect();
          const list = link.parentElement.getBoundingClientRect();
          const listStyle = getComputedStyle(link.parentElement);
          const listInlineSize = list.width - parseFloat(listStyle.paddingLeft) -
            parseFloat(listStyle.paddingRight) - parseFloat(listStyle.borderLeftWidth) -
            parseFloat(listStyle.borderRightWidth);
          const portrait = link.querySelector(".menu-portrait")?.getBoundingClientRect();
          return {
            text: label.textContent,
            fits: fragments.length > 0 && fragments.every((rect) =>
              rect.left >= box.left - 1 && rect.right <= box.right + 1
            ),
            targetFits: row.width >= 44 && row.height >= 44,
            narrowLayoutFits: !shortTouch || listInlineSize >= 244 ||
              (listStyle.containerName === "story-links" && portrait && portrait.bottom <= box.top + 1 &&
                getComputedStyle(link).gridTemplateColumns.trim().split(/\s+/).length === 1),
            wrapModeFits: !cramped || (style.containerName === "story-caption" &&
              phrases.length > 0 && phrases.every((phrase) => {
                const style = getComputedStyle(phrase);
                return style.whiteSpace === "normal" && style.wordBreak === "normal";
              })),
          };
        }),
      );
      assert.equal(titles.length, 2, `${width}×${height}: both film titles`);
      assert.deepEqual(titles.filter(({ fits }) => !fits), [], `${width}×${height}: clipped film titles`);
      assert.deepEqual(titles.filter(({ targetFits }) => !targetFits), [], `${width}×${height}: film hit target smaller than 44px`);
      assert.deepEqual(titles.filter(({ narrowLayoutFits }) => !narrowLayoutFits), [], `${width}×${height}: narrow film column needs the whole row for its title`);
      assert.deepEqual(titles.filter(({ wrapModeFits }) => !wrapModeFits), [], `${width}×${height}: narrow film titles need normal Japanese line breaks`);
    }
    console.log(`PASS ${engine} home Stories titles at 320×568, 480×320, 540×320 and 568×320`);
  } finally {
    await page.close();
  }
}

async function checkReducedMotionSwitch(page, opener) {
  const animationNames = () =>
    page.locator(panel).evaluate((menu) => {
      const sky = menu.querySelector(".orbit-sky");
      const group = menu.querySelector(`#command-atlas-${menu.dataset.orbitRegion}`);
      const parts = [
        sky.querySelector("svg"),
        sky.querySelector(".orbit-trace"),
        group.querySelector(".side-panel-links > a"),
      ];
      const names = [
        ...parts.filter(Boolean).map((element) => getComputedStyle(element).animationName),
        getComputedStyle(sky, "::before").animationName,
        getComputedStyle(sky, "::after").animationName,
        getComputedStyle(group.querySelector("p"), "::after").animationName,
      ];
      return [...new Set(names.flatMap((name) => name.split(/,\s*/))
        .filter((name) => /^(orbit-|w16-orbit-)/.test(name)))].sort();
    });
  const setReducedMotion = async (mode) => {
    await page.emulateMedia({ reducedMotion: mode });
    await page.waitForFunction(
      (reduced) => matchMedia("(prefers-reduced-motion: reduce)").matches === reduced,
      mode === "reduce",
    );
    // Media query matches can update before its change event is delivered.
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
  };
  for (const startingMotion of ["no-preference", "reduce"]) {
    await setReducedMotion(startingMotion);
    await opener.press("Enter");
    await page.locator(`${panel} .side-panel-close:focus`).waitFor();
    await tabTo(page, `${selected}:focus`, 6, "Tab");
    await page.keyboard.press("End");
    const settings = page.locator(`${selected}#command-atlas-tab-system:focus`);
    await settings.waitFor();
    if (startingMotion === "no-preference") {
      assert.ok((await animationNames()).includes("orbit-glint"), "the settings turn can animate");
      await setReducedMotion("reduce");
    }
    assert.deepEqual(await animationNames(), [], "reduced motion leaves the settings still");
    const quality = page.locator(panel).getByRole("button", { name: "高品質", exact: true });
    const qualityBefore = await quality.getAttribute("aria-pressed");
    await setReducedMotion("no-preference");
    assert.deepEqual(await animationNames(), [], "restoring motion must not replay the open menu or its last turn");
    assert.equal(await settings.count(), 1, "settings selection and focus are retained");
    assert.equal(await quality.getAttribute("aria-pressed"), qualityBefore);

    await page.keyboard.press("ArrowLeft");
    await page.locator(`${selected}#command-atlas-tab-information:focus`).waitFor();
    const newTurn = await animationNames();
    assert.ok(newTurn.includes("orbit-glint") && newTurn.includes("w16-orbit-cascade-y"));
    assert.ok(!newTurn.includes("orbit-wave"), "a new turn must not replay the menu entrance");
    await page.keyboard.press("Escape");
    await page.locator('.side-panel-trigger[aria-expanded="false"]:focus').waitFor();
    await page.locator("#site-side-panel .orbit-sky").waitFor({ state: "detached" });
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
    const worldReady = () => page.waitForFunction(() =>
      document.documentElement.dataset.worldPageVisible === "true" &&
      !document.querySelector("html[data-loading], html[data-route-scroll-settling], .load-gate"),
    );
    await page.goto(base + "/world", { waitUntil: "domcontentloaded" });
    await worldReady();
    const opener = page.getByRole("button", { name: "メニューを開く", exact: true });
    const sky = page.locator("#site-side-panel .orbit-sky");
    const caption = page.locator(`${panel} #command-atlas-sections .command-atlas-scene > figcaption`);
    const captionFilter = () => caption.evaluate((node) => getComputedStyle(node).filter);
    await checkReducedMotionSwitch(page, opener);
    console.log(`PASS ${engine} live reduced-motion changes keep the settings still and return motion on input`);
    await opener.tap();
    await page.locator(`${selected}[aria-controls="command-atlas-sections"]`).waitFor();
    assert.equal(
      await sky.evaluate((el) => getComputedStyle(el, "::before").animationName),
      "orbit-wave",
      "a fresh opening still animates",
    );
    await page.waitForFunction(() => {
      const menu = document.querySelector("#site-side-panel");
      return menu?.dataset.open === "true" && !menu.hasAttribute("data-orbit-snap") &&
        menu.getAnimations().length === 0 && menu.querySelector(".orbit-sky svg")?.getAnimations().length === 0;
    });
    assert.equal(await sky.locator(".orbit-trace").count(), 0, "no turn while placing the dial");
    assert.match(await captionFilter(), /drop-shadow\(/, "high quality keeps the caption shadows");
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
      if (mode === "economy") {
        await opener.tap();
        await page.locator("#command-atlas-tab-system").tap();
        const lightweight = page.locator(panel).getByRole("button", { name: "軽量", exact: true });
        await Promise.all([
          page.waitForEvent("framenavigated", { predicate: (frame) => frame === page.mainFrame() }),
          lightweight.tap(),
        ]);
        await worldReady();
        assert.equal(await page.locator("html").getAttribute("data-world-effects"), "economy");
      }
      await opener.tap();
      if (mode === "economy") {
        await caption.waitFor();
        assert.equal(await captionFilter(), "none", "lightweight removes the caption's drop-shadow filters");
      }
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

async function verifyDreamCurrentSection(browser, engine) {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    reducedMotion: "reduce",
    serviceWorkers: "block",
  });
  try {
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      return url.origin === base && !url.pathname.startsWith("/api/")
        ? route.continue()
        : route.abort();
    });
    const path = "/dream-chapter";
    const response = await page.goto(base + path, { waitUntil: "domcontentloaded" });
    assert.equal(response.status(), 200);
    await page.waitForFunction(() =>
      document.documentElement.hasAttribute("data-press-ready") &&
      !document.querySelector("html[data-loading], .load-gate"),
    );
    const opener = page.locator(".dream-site-header .side-panel-trigger");
    const sectionTab = page.locator("#command-atlas-tab-sections");
    const sectionLinks = "#command-atlas-sections .side-panel-links > a";
    const showSections = async () => {
      await opener.tap();
      await page.locator(`${panel}:focus`).waitFor();
      assert.equal(
        await page.locator(selected).getAttribute("aria-controls"),
        "command-atlas-stories",
      );
      const story = page.locator('#command-atlas-stories a[href="/dream-chapter#top"]');
      assert.equal(await story.getAttribute("aria-current"), "page");
      await sectionTab.tap();
      await page.locator(sectionLinks).first().waitFor();
    };

    const ids = ["posters", "characters"];
    const marks = [];
    await showSections();
    for (const id of ids) {
      const href = `${path}#${id}`;
      await page.locator(`${sectionLinks}[href="${href}"]`).tap();
      await page.waitForURL(base + href);
      await page.locator(panel).waitFor({ state: "hidden" });
      await page.locator(`.dream-chapter-nav a[href="#${id}"][aria-current="location"]`).waitFor();
      const readingScroll = await page.evaluate(() => scrollY);
      await showSections();
      assert.equal(
        await page.evaluate(() => scrollY),
        readingScroll,
        "menu opening keeps the reading position",
      );
      marks.push(
        await page
          .locator(`${sectionLinks}[aria-current="location"]`)
          .evaluateAll((links) => links.map((link) => link.getAttribute("href"))),
      );
    }
    assert.deepEqual(errors, []);
    assert.deepEqual(
      marks,
      ids.map((id) => [`${path}#${id}`]),
      "only the chapter being read is marked",
    );
    console.log(`PASS ${engine} Dream menu follows both visited chapter links`);
  } finally {
    await page.close();
  }
}

async function checkCurrentSectionBackground(page) {
  const selector = `${panel} #command-atlas-sections .side-panel-links > a[aria-current="location"]`;
  const row = page.locator(selector);
  await row.waitFor();
  const background = () => row.evaluate((element) => {
    const { backgroundColor, backgroundImage } = getComputedStyle(element);
    return { backgroundColor, backgroundImage };
  });
  const ordinary = await background();
  assert.match(ordinary.backgroundImage, /^linear-gradient\(/, "the ordinary current row keeps its gradient");
  try {
    await page.emulateMedia({ contrast: "more" });
    assert.ok(await page.evaluate(() => matchMedia("(prefers-contrast: more)").matches));
    const highContrast = await background();
    assert.equal(highContrast.backgroundImage, "none", "high contrast removes the current row's translucent gradient");
    assert.match(highContrast.backgroundColor, /^rgb\(/, "high contrast paints an opaque current row");
    assert.ok(await row.evaluate((element) => !element.getAnimations().some(
      (animation) => animation.transitionProperty === "background-color" && animation.playState === "running",
    )), "high contrast does not fade the row in from transparency");

    await page.emulateMedia({ forcedColors: "active" });
    assert.ok(await page.evaluate(() => matchMedia("(forced-colors: active)").matches));
    const systemHighlight = await page.evaluate(() => {
      const probe = document.createElement("span");
      probe.style.cssText = "position: fixed; visibility: hidden; forced-color-adjust: none; background-color: Highlight; color: HighlightText";
      document.body.append(probe);
      const { backgroundColor, color } = getComputedStyle(probe);
      probe.remove();
      return { backgroundColor, color };
    });
    await page.waitForFunction(({ selector, systemHighlight }) => {
      const element = document.querySelector(selector);
      if (!element) return false;
      const style = getComputedStyle(element);
      return style.backgroundImage === "none" && style.backgroundColor === systemHighlight.backgroundColor &&
        style.color === systemHighlight.color;
    }, { selector, systemHighlight });
  } finally {
    await page.emulateMedia({ contrast: "no-preference", forcedColors: "none" });
  }
  await page.waitForFunction(({ selector, ordinary }) => {
    const element = document.querySelector(selector);
    if (!element) return false;
    const { backgroundColor, backgroundImage } = getComputedStyle(element);
    return backgroundColor === ordinary.backgroundColor && backgroundImage === ordinary.backgroundImage;
  }, { selector, ordinary });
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
  await checkCurrentSectionBackground(page);
  await tabTo(page, selected, 3, tabKey);
  await checkOrbitSelectionOnFocus(page);
  console.log(`PASS ${engine} the named orbit tab and panel are selected before focus moves`);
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
  // Begin a smooth stream after the previous wheel has gone quiet. Deliver
  // the samples and End together so device and runner timing cannot split it.
  await page.waitForTimeout(260);
  const wheelSelection = await page.locator(`${selected}:focus`).evaluate(async (tab) => {
    const dial = tab.closest('[role="tablist"]');
    const sample = (deltaY) =>
      !dial.dispatchEvent(new WheelEvent("wheel", { deltaY, bubbles: true, cancelable: true }));
    const first = sample(6);
    const end = !tab.dispatchEvent(
      new KeyboardEvent("keydown", { key: "End", bubbles: true, cancelable: true }),
    );
    const tail = [3, 2, 2, 1].map(sample);
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return {
      consumed: first && end && tail.every(Boolean),
      selected: dial.querySelector('[aria-selected="true"][tabindex="0"]')?.id,
      focused: document.activeElement?.id,
    };
  });
  assert.deepEqual(
    wheelSelection,
    { consumed: true, selected: "command-atlas-tab-system", focused: "command-atlas-tab-system" },
    "End keeps the last planet selected and focused through the previous wheel stream",
  );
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

async function verifyHomeEscapeBeforeFocus(browser, engine) {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
    reducedMotion: "reduce",
    serviceWorkers: "block",
  });
  try {
    await page.route("**/*", (route) =>
      new URL(route.request().url()).origin === base ? route.continue() : route.abort(),
    );
    await page.addInitScript(() => {
      Object.defineProperty(window, "CloseWatcher", { configurable: true, value: undefined });
    });
    page.setDefaultTimeout(15000);
    await page.goto(base, { waitUntil: "domcontentloaded", timeout: 30000 });
    const trigger = ".command-deck-menu .side-panel-trigger[data-ring-scroll]";
    const restored = page.locator(`${trigger}[aria-expanded="false"]:focus`);
    const tabKey = engine === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab";
    await page.locator('#site-side-panel[data-react-controlled="true"]').waitFor({
      state: "attached",
      timeout: 30000,
    });
    await tabTo(page, trigger, 16, tabKey);
    const viewportState = () =>
      page.evaluate(() => [
        document.documentElement.style.overflow,
        document.body.style.overflow,
        scrollY,
      ]);
    const before = await viewportState();
    // Keep the same focus gap as a slow first paint, without depending on frame timing.
    const delayFocus = await page.addStyleTag({
      content: "#site-side-panel .side-panel-close { visibility: hidden !important }",
    });
    await page.keyboard.press("Enter");
    await page.waitForFunction(
      () =>
        document.documentElement.dataset.sideMenuOpen === "true" &&
        document.activeElement === document.body,
    );
    await page.keyboard.press("Escape");
    await page.locator('#site-side-panel[data-open="false"][inert]').waitFor({ state: "attached" });
    await restored.waitFor();
    assert.equal(await page.locator("html[data-side-menu-open]").count(), 0);
    assert.deepEqual(await viewportState(), before, "Escape releases the background scroll lock");

    await delayFocus.evaluate((style) => style.remove());
    await page.keyboard.press("Enter");
    await page.locator(`${panel} .side-panel-close:focus`).waitFor();
    await page.keyboard.press("Escape");
    await restored.waitFor();
    console.log(`PASS ${engine} Home Escape closes before initial focus and restores the opener`);
  } finally {
    await page.close();
  }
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
    if (engine === "chrome") await verifySettingsKeyboardFocus(browser);
    await verifyOrbitMotion(browser, engine);
    await verify(browser, engine);
    await verifyShortWindow(browser, engine);
    await verifyShortGalleryTabCycle(browser, engine);
    await verifyHomeStoryTitles(browser, engine);
    await verifyDreamCurrentSection(browser, engine);
    await verifyHomeEscapeBeforeFocus(browser, engine);
  } catch (error) {
    for (const page of browser.contexts().flatMap((context) => context.pages())) await describeStall(page);
    throw error;
  } finally {
    await browser.close();
  }
}
