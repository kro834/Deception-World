import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
// 2026-11-23: the menu is an orbital dial; a row is shown once its region is chosen.
import { showMenuRow } from "./verify-menu-region.mjs";

const base = process.env.BASE_URL || "http://localhost:8080";
const engine = process.env.PW_ENGINE || "chromium";
const isWebKit = engine === "webkit";
const browser = await (isWebKit ? webkit : chromium).launch(
  isWebKit ? {} : { channel: process.env.PW_BROWSER_CHANNEL || "chrome" },
);
const results = [];
const viewports = [
  { name: "iphone390x844", width: 390, height: 844 },
  { name: "ipad1280x800", width: 1280, height: 800 },
];

function record(viewport, check, details = {}) {
  results.push({ engine, viewport: viewport.name, check, ...details });
}

async function scrollElement(page, locator, direction = 1, surface = locator) {
  const box = await surface.boundingBox();
  assert.ok(box, "scroll target is visible");
  const x = box.x + Math.min(100, Math.max(16, box.width / 2));
  // Start over visible body content rather than a sticky header/control row.
  const y = box.y + Math.max(36, box.height - 96);
  if (surface !== locator) {
    assert.ok(
      await surface.evaluate((el, { x, y }) => el.contains(document.elementFromPoint(x, y)), { x, y }),
      "the swipe starts on a visible menu group",
    );
  }
  const before = await locator.evaluate((element) => element.scrollTop);

  if (!isWebKit) {
    const cdp = await page.context().newCDPSession(page);
    const touchPoint = (touchY) => ({
      x,
      y: touchY,
      id: 1,
      radiusX: 1,
      radiusY: 1,
      force: 1,
    });
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [touchPoint(y)],
    });
    for (let step = 1; step <= 20; step += 1) {
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [touchPoint(y - (direction * 220 * step) / 20)],
      });
      await page.waitForTimeout(20);
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  } else {
    // WebKit is an optional wheel-only diagnostic; it does not emulate iOS touch.
    await page.mouse.move(x, y);
    await page.mouse.wheel(0, direction * 260);
    await page.waitForTimeout(80);
    if ((await locator.evaluate((element) => element.scrollTop)) <= before + 8) {
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.wheel(0, direction * 520);
    }
  }
  await page.waitForTimeout(180);
  const after = await locator.evaluate((element) => element.scrollTop);
  assert.ok(after > before + 8, `scrollTop did not advance (${before} -> ${after})`);
  return { before, after };
}

async function waitRoute(page, path) {
  await page.goto(new URL(path, base).href, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => !document.documentElement.hasAttribute("data-route-scroll-settling"));
  await page.waitForTimeout(260);
}

// html[data-dialog-open] (src/lib/dialog-open-flag.js) stands in for
// :has(dialog[open]) in the World motion gates. It must match "a dialog is
// open" in every rendered frame, whichever way the dialog opened or closed:
// showModal()/close(), Escape, a close button, or React mounting a portal.
async function watchDialogFrames(page) {
  await page.evaluate(() => {
    const record = { frames: 0, stale: [] };
    window.__dialogFlagFrames = record;
    const tick = () => {
      if (window.__dialogFlagFrames !== record) return;
      const open = document.querySelector("dialog[open]") !== null;
      const flag = document.documentElement.hasAttribute("data-dialog-open");
      record.frames += 1;
      if (open !== flag && record.stale.length < 8) record.stale.push({ open, flag });
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

async function staleDialogFrames(page) {
  return page.evaluate(() => {
    const record = window.__dialogFlagFrames;
    window.__dialogFlagFrames = null;
    return record;
  });
}

const dialogFlag = (page) =>
  page.evaluate(() => ({
    open: document.querySelectorAll("dialog[open]").length,
    flag: document.documentElement.hasAttribute("data-dialog-open"),
  }));

async function expectDialogFlag(page, viewport, name, open, close) {
  assert.deepEqual(
    await dialogFlag(page),
    { open: 0, flag: false },
    `${name}: flag before opening`,
  );
  await watchDialogFrames(page);
  await open();
  await page.waitForFunction(() => document.querySelector("dialog[open]"));
  await page.waitForTimeout(160);
  const opened = await dialogFlag(page);
  assert.ok(opened.open > 0 && opened.flag, `${name}: flag while open ${JSON.stringify(opened)}`);
  await close();
  await page.waitForFunction(() => !document.querySelector("dialog[open]"));
  await page.waitForTimeout(160);
  const closed = await dialogFlag(page);
  const frames = await staleDialogFrames(page);
  assert.deepEqual(closed, { open: 0, flag: false }, `${name}: flag after closing`);
  assert.ok(frames.frames >= 4, `${name}: ${frames.frames} frames watched`);
  assert.deepEqual(frames.stale, [], `${name}: a frame drawn with a stale dialog flag`);
  record(viewport, `${name}: html[data-dialog-open] follows the dialog`, {
    frames: frames.frames,
  });
}

async function checkDialogFlag(page, viewport) {
  await waitRoute(page, "/world");
  const bring = (selector) =>
    page
      .locator(selector)
      .first()
      .evaluate((node) => node.scrollIntoView({ block: "center", behavior: "instant" }));
  const escape = () => page.keyboard.press("Escape");

  await bring(".episode-archive");
  await page.waitForTimeout(160);
  await bring(".episode-pickup-plus");
  await page.waitForTimeout(160);
  await expectDialogFlag(
    page,
    viewport,
    "episode pickup",
    () => page.locator(".episode-pickup-plus").first().click(),
    escape,
  );

  await bring(".world-column-slide-open");
  await page.waitForTimeout(160);
  await expectDialogFlag(
    page,
    viewport,
    "world column pickup",
    async () => {
      await page.locator(".world-column-slide-open").focus();
      await page.keyboard.press("Enter");
    },
    escape,
  );

  // A React portal: the dialog is inserted, then removed on close. The cards
  // sit in the manager archive's third tab.
  await bring(".manager-archive-tabs");
  await page.waitForTimeout(160);
  await page.locator(".manager-archive-tabs [role='tab']").nth(2).click();
  await page.locator(".other-artwork-card").first().waitFor({ state: "attached" });
  await bring(".other-artwork-card");
  await page.waitForTimeout(160);
  await expectDialogFlag(
    page,
    viewport,
    "character artwork",
    () => page.locator(".other-artwork-card").first().click(),
    escape,
  );

  await bring(".rw-gate-button");
  await page.waitForTimeout(160);
  await expectDialogFlag(
    page,
    viewport,
    "RISING",
    () => page.locator(".rw-gate-button").click(),
    () => page.locator(".rw-close").click(),
  );

  await waitRoute(page, "/riders/saga");
  // The rider dossier starts on a different page. Choose the record
  // before testing the keyboard action on its slide-to-open control.
  await page.waitForFunction(() => document.documentElement.dataset.scrollMotionReady === "true");
  await page.locator('.dossier-reader a[href="#identity-records"]').click();
  const nightmare = page.locator(".rider-nightmare-pickup-button");
  await nightmare.waitFor({ state: "visible" });
  await bring(".rider-nightmare-pickup-button");
  await page.waitForTimeout(160);
  await expectDialogFlag(
    page,
    viewport,
    "rider nightmare",
    async () => {
      await nightmare.focus();
      assert.ok(await nightmare.evaluate((el) => el === document.activeElement));
      await page.keyboard.press("Enter");
    },
    escape,
  );
}

async function checkSidePanel(page, viewport) {
  await waitRoute(page, "/world");
  await page.locator(".side-panel-trigger").click();
  const panel = page.locator(".side-panel[data-open='true']");
  await panel.waitFor({ state: "visible" });
  // Visibility changes before the drawer slides into the viewport. CDP touch
  // coordinates must be measured after that finite entrance transition ends.
  await panel.evaluate(async (element) => {
    const transitions = element
      .getAnimations()
      .filter((animation) => animation.effect?.getTiming().iterations !== Infinity);
    await Promise.all(transitions.map((animation) => animation.finished.catch(() => {})));
  });
  const panelMetrics = await panel.evaluate((element) => ({
    scrollHeight: element.scrollHeight,
    clientHeight: element.clientHeight,
  }));
  if (panelMetrics.scrollHeight > panelMetrics.clientHeight) {
    // On phones the bottom dial handles a swipe as a region change. Scroll
    // the visible destinations themselves and keep the same region active.
    const region = await panel.getAttribute("data-orbit-region");
    const group = panel.locator(".side-panel-group:visible").first();
    const panelScroll = await scrollElement(page, panel, 1, group);
    assert.equal(await panel.getAttribute("data-orbit-region"), region);
    record(viewport, "side panel scroll", panelScroll);
  } else {
    record(viewport, "side panel scroll (content fits)", panelMetrics);
  }

  await showMenuRow(page, ".side-panel-announcement-trigger");
  await panel.locator(".side-panel-announcement-trigger").click();
  const announcement = page.locator("#site-announcement-dialog[open]");
  await announcement.waitFor({ state: "visible" });
  assert.equal(
    (await dialogFlag(page)).flag,
    true,
    "announcement open without html[data-dialog-open]",
  );
  const stage = announcement.locator(".site-announcement-stage");
  const firstNotice = announcement.locator(".site-announcement-list-item").first();
  await firstNotice.focus();
  await page.keyboard.press("Enter");
  const back = announcement.locator(".site-announcement-back");
  await back.waitFor({ state: "visible" });
  await page.waitForFunction(() => document.activeElement?.matches(".site-announcement-back"));
  assert.equal(
    await back.evaluate((element) => document.activeElement === element),
    true,
    "keyboard-opened announcement detail did not focus its back control",
  );
  await stage.evaluate((element) => {
    element.scrollTop = element.scrollHeight;
  });
  await page.keyboard.press("Enter");
  await firstNotice.waitFor({ state: "visible" });
  await page.waitForFunction(() =>
    document.activeElement === document.querySelector(".site-announcement-list-item"),
  );
  assert.equal(
    await stage.evaluate((element) => element.scrollTop),
    0,
    "announcement index retained the detail scroll position",
  );
  assert.equal(
    await firstNotice.evaluate((element) => document.activeElement === element),
    true,
    "announcement index did not restore focus to its keyboard opener",
  );
  record(viewport, "announcement index/detail keyboard focus and scroll restoration");
  const lastNotice = announcement.locator(".site-announcement-list-item").last();
  await lastNotice.focus();
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.activeElement?.matches(".site-announcement-back"));
  await page.keyboard.press("Enter");
  await page.waitForFunction(() =>
    document.activeElement === [...document.querySelectorAll(".site-announcement-list-item")].at(-1),
  );
  assert.equal(await lastNotice.evaluate((element) => {
    const bounds = element.getBoundingClientRect();
    const stage = element.closest(".site-announcement-stage").getBoundingClientRect();
    return bounds.top >= stage.top - 1 && bounds.bottom <= stage.bottom + 1;
  }), true, "restored keyboard opener is outside the visible announcement stage");
  await stage.evaluate((element) => { element.scrollTop = 0; });
  const stageMetrics = await stage.evaluate((element) => ({
    scrollHeight: element.scrollHeight,
    clientHeight: element.clientHeight,
  }));
  if (stageMetrics.scrollHeight > stageMetrics.clientHeight) {
    const stageScroll = await scrollElement(page, stage);
    record(viewport, "announcement scroll", stageScroll);
  } else {
    // The index can fit on iPad even though a selected notice's detail is long.
    const notice = announcement.locator(".site-announcement-list-item").first();
    if (await notice.count()) {
      await notice.click();
      await page.waitForTimeout(120);
      const detailMetrics = await stage.evaluate((element) => ({
        scrollHeight: element.scrollHeight,
        clientHeight: element.clientHeight,
      }));
      if (detailMetrics.scrollHeight > detailMetrics.clientHeight) {
        const detailScroll = await scrollElement(page, stage);
        record(viewport, "announcement detail scroll", { ...detailScroll, index: stageMetrics });
      } else {
        record(viewport, "announcement index/detail content fits", { index: stageMetrics, detail: detailMetrics });
      }
    } else {
      record(viewport, "announcement content fits", stageMetrics);
    }
  }

  await announcement.locator(".site-announcement-close").click();
  await announcement.waitFor({ state: "hidden" });
  assert.deepEqual(
    await dialogFlag(page),
    { open: 0, flag: false },
    "announcement closed, flag left",
  );
  const lockedWhileMenuOpen = await page.evaluate(() => ({
    rootOverflow: getComputedStyle(document.documentElement).overflow,
    bodyOverflow: getComputedStyle(document.body).overflow,
    menuOpen: document.querySelector(".side-panel")?.dataset.open,
  }));
  assert.equal(lockedWhileMenuOpen.menuOpen, "true", "closing announcement also closed side panel");
  assert.equal(lockedWhileMenuOpen.rootOverflow, "hidden", "background unlocked while menu remained open");
  assert.equal(lockedWhileMenuOpen.bodyOverflow, "hidden", "body unlocked while menu remained open");
  record(viewport, "announcement close keeps menu background locked", lockedWhileMenuOpen);

  // Once the child dialog closes, the same physical key can repeat on its
  // trigger. Keep the parent open, focused and in place until another action.
  const trigger = panel.locator(".side-panel-announcement-trigger");
  await trigger.press("Enter");
  await announcement.waitFor({ state: "visible" });
  await page.keyboard.down("Escape");
  try {
    await announcement.waitFor({ state: "hidden" });
    await page.waitForFunction(() =>
      document.activeElement?.matches(".side-panel-announcement-trigger"),
    );
    const beforeRepeat = await panel.evaluate((node) => node.scrollTop);
    await page.keyboard.down("Escape");
    const afterRepeat = await page.evaluate(() => new Promise((done) => {
      requestAnimationFrame(() => {
        const panel = document.querySelector("#site-side-panel");
        done({
          open: panel?.dataset.open,
          scroll: panel?.scrollTop,
          focused: document.activeElement?.matches(".side-panel-announcement-trigger"),
          overflow: getComputedStyle(document.body).overflow,
        });
      });
    }));
    assert.deepEqual(afterRepeat, { open: "true", scroll: beforeRepeat, focused: true, overflow: "hidden" });
    record(viewport, "held Escape dismisses only the announcement", { beforeRepeat });
  } finally {
    await page.keyboard.up("Escape");
  }

  await panel.locator(".side-panel-close").click();
  await panel.waitFor({ state: "hidden" });
  const unlocked = await page.evaluate(() => ({
    rootOverflow: getComputedStyle(document.documentElement).overflow,
    bodyOverflow: getComputedStyle(document.body).overflow,
    menuOpen: document.querySelector(".side-panel")?.dataset.open,
  }));
  assert.notEqual(unlocked.rootOverflow, "hidden", "root remains locked after closing menu");
  assert.notEqual(unlocked.bodyOverflow, "hidden", "body remains locked after closing menu");
  assert.equal(unlocked.menuOpen, "false", "side panel did not close");
  record(viewport, "menu close restores page scroll", unlocked);
}

async function checkDreamDialog(page, viewport) {
  await waitRoute(page, "/dream-chapter");
  const trigger = page.locator(".dream-character-grid button").first();
  await trigger.evaluate((element) => element.scrollIntoView({ block: "center", behavior: "instant" }));
  await page.waitForTimeout(120);
  const before = await page.evaluate(() => window.scrollY);
  await trigger.click();
  const dialog = page.locator(".dream-dossier-dialog[open]").first();
  await dialog.waitFor({ state: "visible" });
  assert.equal(
    (await dialogFlag(page)).flag,
    true,
    "dream dossier open without html[data-dialog-open]",
  );
  const metrics = await dialog.evaluate((element) => ({
    scrollHeight: element.scrollHeight,
    clientHeight: element.clientHeight,
  }));
  assert.ok(metrics.scrollHeight > metrics.clientHeight, "dream dossier is not scrollable");
  const scroll = await scrollElement(page, dialog);
  record(viewport, "dream dossier scroll", { ...scroll, documentBefore: before });
  await dialog.locator(".dream-dossier-close").click();
  await dialog.waitFor({ state: "hidden" });
  assert.deepEqual(
    await dialogFlag(page),
    { open: 0, flag: false },
    "dream dossier closed, flag left",
  );
  const after = await page.evaluate(() => window.scrollY);
  assert.ok(Math.abs(after - before) < 8, `dream close did not restore document position (${before} -> ${after})`);
  record(viewport, "dream close restores document position", { before, after });
}

async function checkArchiveFromMenu(page, viewport) {
  await waitRoute(page, "/world");
  await page.locator(".side-panel-trigger").click();
  const panel = page.locator(".side-panel[data-open='true']");
  await panel.waitFor({ state: "visible" });
  await showMenuRow(page, '.side-panel-links a[href="/form-archive"]');
  await panel.locator("a[href='/form-archive']").first().click();
  await page.waitForURL(/\/form-archive/);
  const frame = page.locator("#form-archive-frame");
  await frame.waitFor({ state: "attached" });
  const frameHandle = await frame.elementHandle();
  assert.ok(frameHandle, "archive iframe missing");
  const frameBox = await frame.boundingBox();
  assert.ok(frameBox, "archive iframe is not visible");
  const framePage = await frameHandle.contentFrame();
  assert.ok(framePage, "archive iframe content unavailable");
  await framePage.locator("html").waitFor({ state: "attached", timeout: 30_000 });
  // The frame takes no touch while its archive is being set up (form-archive.tsx
  // keeps it inert until the archive answers), and the arrival then settles.
  await page.waitForFunction(
    () =>
      document.querySelector("#form-archive-frame:not([inert])") &&
      !document.documentElement.hasAttribute("data-route-scroll-settling"),
  );
  const rootState = await framePage.evaluate(() => ({
    scrollHeight: document.documentElement.scrollHeight,
    clientHeight: document.documentElement.clientHeight,
    overflow: getComputedStyle(document.documentElement).overflowY,
  }));
  assert.ok(rootState.scrollHeight > rootState.clientHeight, "archive root is not scrollable");
  const before = await framePage.evaluate(() => document.documentElement.scrollTop || document.body.scrollTop);
  if (!isWebKit) {
    const cdp = await page.context().newCDPSession(page);
    const x = frameBox.x + frameBox.width / 2;
    const y = frameBox.y + frameBox.height / 2;
    const touchPoint = (touchY) => ({ x, y: touchY, id: 1, radiusX: 1, radiusY: 1, force: 1 });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [touchPoint(y)] });
    for (let step = 1; step <= 20; step += 1) {
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [touchPoint(y - (220 * step) / 20)],
      });
      await page.waitForTimeout(20);
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  } else {
    await page.mouse.move(frameBox.x + frameBox.width / 2, frameBox.y + frameBox.height / 2);
    await page.mouse.wheel(0, 280);
  }
  await page.waitForTimeout(220);
  const after = await framePage.evaluate(() => document.documentElement.scrollTop || document.body.scrollTop);
  assert.ok(after > before + 8, `archive iframe did not scroll (${before} -> ${after})`);
  const staleLock = await page.evaluate(() => ({
    rootOverflow: getComputedStyle(document.documentElement).overflow,
    bodyOverflow: getComputedStyle(document.body).overflow,
    railLock: document.documentElement.dataset.railLock || null,
  }));
  assert.notEqual(staleLock.rootOverflow, "hidden", "archive route has stale root scroll lock");
  assert.notEqual(staleLock.bodyOverflow, "hidden", "archive route has stale body scroll lock");
  assert.equal(staleLock.railLock, null, "archive route has stale rail lock");
  record(viewport, "form archive iframe scroll and root lock", { before, after, rootState, staleLock });
}

try {
  for (const viewport of viewports) {
    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      hasTouch: !isWebKit,
      isMobile: !isWebKit,
    });
    const page = await context.newPage();
    try {
      await checkSidePanel(page, viewport);
      await checkDreamDialog(page, viewport);
      await checkDialogFlag(page, viewport);
      await checkArchiveFromMenu(page, viewport);
      console.log(`${engine} ${viewport.name} modal scroll checks passed`);
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}

console.log(JSON.stringify({ engine, webkitMode: isWebKit ? "wheel-only diagnostic" : "Chrome CDP touch", results }, null, 2));
