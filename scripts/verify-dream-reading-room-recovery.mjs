// BASE_URL=http://127.0.0.1:8586 BROWSER=chrome|webkit node scripts/verify-dream-reading-room-recovery.mjs
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium, webkit } from "playwright";
import { localEnvironment, localUrl } from "./harness/runtime.mjs";
import { DREAM_FONTS_URL } from "../src/lib/site-fonts.ts";

const base = localUrl(process.env.BASE_URL || "http://127.0.0.1:8586");
const kind = process.env.BROWSER || "chrome";
assert.ok(["chrome", "chromium", "webkit"].includes(kind), `Unsupported BROWSER=${kind}`);
const engine = kind === "webkit" ? webkit : chromium;
const name = kind === "webkit" ? "webkit" : "chrome";
const output = resolve(process.env.OUTPUT_DIR || "output/playwright/dream-major-recovery", name);
const storageKey = "deception-world:dream-reader:v1";
const report = { base, browser: name, browserVersion: "", checks: [] };
await mkdir(output, { recursive: true });
const browser = await engine.launch({
  env: localEnvironment(),
  ...(kind === "webkit" ? {} : { channel: process.env.PW_BROWSER_CHANNEL || "chrome" }),
});
report.browserVersion = browser.version();

// Page-specific fault injection falls through to this last, read-only rule.
async function localContext(options) {
  const context = await browser.newContext({ ...options, serviceWorkers: "block" });
  await context.routeWebSocket("**/*", (socket) => socket.close());
  await context.route("**/*", (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== base || !["GET", "HEAD"].includes(request.method()) ||
        /^\/(?:api|_serverFn|__server)\b/.test(url.pathname)) return route.abort();
    return route.continue();
  });
  return context;
}

// Use the browser's bounded request wait. If the lazy CSS no longer matches
// this URL, fail at that action and always let the blocked request go.
async function holdReadingStyle(page) {
  const css = "**/*dream-reading-room*.css";
  const gate = Promise.withResolvers();
  page.once("close", gate.resolve);
  await page.route(css, async (route) => {
    await gate.promise;
    await route.fallback().catch(() => undefined);
  });
  return {
    releaseStyle: gate.resolve,
    async activate(action) {
      try {
        await Promise.all([page.waitForRequest(css, { timeout: 15000 }), action()]);
      } catch (error) {
        gate.resolve();
        throw error;
      }
    },
  };
}

async function ready(page) {
  await page.goto(new URL("/dream-chapter", base).href, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => {
    const trigger = document.querySelector(".dream-reading-entry button");
    return (
      trigger &&
      !trigger.disabled &&
      Object.keys(trigger).some((key) => key.startsWith("__reactProps"))
    );
  });
  await page.locator(".dream-reading-entry button").scrollIntoViewIfNeeded();
  await page.evaluate(() => document.fonts?.ready);
  // The comments and their picture index are the last block of the page and
  // join it after hydration (358 px, some 41000 px below the launcher, moving
  // nothing above them). The heights compared below start once they are there.
  await page
    .locator(".site-discussion > .discussion-picture-index")
    .waitFor({ state: "attached", timeout: 15000 });
  await settled(page);
}

async function settled(page) {
  await page.waitForFunction(
    () => {
      const key = [scrollY, document.documentElement.scrollHeight].join(":");
      const previous = window.__dreamRoomRecoveryGeometry;
      window.__dreamRoomRecoveryGeometry = {
        key,
        count: previous?.key === key ? previous.count + 1 : 0,
      };
      return window.__dreamRoomRecoveryGeometry.count >= 3;
    },
    undefined,
    { polling: 100 },
  );
}

async function openRoom(page) {
  await page.locator(".dream-reading-entry button").click();
  await waitForRoom(page);
}

async function waitForRoom(page) {
  await page.locator(".dream-reading-room[open]").waitFor({ state: "visible" });
  await page.waitForFunction(
    () => document.activeElement?.getAttribute("aria-label") === "読書室を閉じる",
  );
}

async function state(page) {
  return page.evaluate(() => ({
    url: location.pathname,
    scrollY,
    scrollHeight: document.documentElement.scrollHeight,
    viewportHeight: innerHeight,
    dialog: Boolean(document.querySelector(".dream-reading-room[open]")),
    dialogFlag: document.documentElement.dataset.dreamDialogOpen,
    rootOverflow: document.documentElement.style.overflow,
    bodyPosition: document.body.style.position,
    launcher: (() => {
      const node = document.querySelector(".dream-reading-entry button");
      if (!node) return null;
      const rect = node.getBoundingClientRect();
      return { top: rect.top, height: rect.height, disabled: node.disabled };
    })(),
  }));
}

try {
  // Denied reader storage must not prevent opening or using the room. The save
  // path should report that persistence is unavailable instead of throwing.
  {
    const context = await localContext({
      viewport: { width: 390, height: 844 },
      reducedMotion: "reduce",
    });
    await context.addInitScript((key) => {
      const originalGet = Storage.prototype.getItem;
      const originalSet = Storage.prototype.setItem;
      Storage.prototype.getItem = function (name) {
        if (name === key) throw new DOMException("Storage access denied", "SecurityError");
        return originalGet.call(this, name);
      };
      Storage.prototype.setItem = function (name, value) {
        if (name === key) throw new DOMException("Storage access denied", "SecurityError");
        return originalSet.call(this, name, value);
      };
    }, storageKey);
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await ready(page);
    await openRoom(page);
    await page.getByRole("button", { name: "しおりを保存", exact: true }).click();
    await page
      .getByRole("status")
      .filter({ hasText: "このブラウザーでは保存できません" })
      .waitFor({ state: "visible" });
    assert.equal(
      await page.locator(".dream-reading-room[open]").count(),
      1,
      "room stays open after denied save",
    );
    assert.deepEqual(errors, [], "denied storage causes no uncaught page error");
    await page.screenshot({ path: `${output}/01-storage-denied.png` });
    report.checks.push({ scenario: "denied-storage-room-remains-usable", passed: true });
    await context.close();
  }

  // A first dynamic stylesheet failure should be surfaced with a retry path;
  // the second request must load the same lazy room successfully.
  {
    const context = await localContext({
      viewport: { width: 390, height: 844 },
      reducedMotion: "reduce",
    });
    const page = await context.newPage();
    const errors = [];
    let styleRequests = 0;
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("**/*.css", async (route) => {
      if (!/dream-reading-room/i.test(route.request().url())) return route.fallback();
      styleRequests += 1;
      if (styleRequests === 1) return route.abort();
      return route.fallback();
    });
    await ready(page);
    await page.locator(".dream-reading-entry button").click();
    await page
      .getByRole("button", { name: "読書室を再読み込み", exact: true })
      .waitFor({ state: "visible", timeout: 15000 });
    assert.equal(
      await page.locator(".dream-reading-room[open]").count(),
      0,
      "failed lazy load does not open an unstyled room",
    );
    assert.equal(styleRequests, 1, "first dynamic room stylesheet request was intercepted");
    await page.screenshot({ path: `${output}/02-style-load-failed.png` });
    await page.getByRole("button", { name: "読書室を再読み込み", exact: true }).click();
    await page.locator(".dream-reading-room[open]").waitFor({ state: "visible", timeout: 15000 });
    assert.ok(styleRequests >= 2, "retry requested the stylesheet again");
    assert.deepEqual(errors, [], "stylesheet retry causes no uncaught page error");
    await page.screenshot({ path: `${output}/03-style-retry-open.png` });
    report.checks.push({ scenario: "room-stylesheet-failure-retry", passed: true, styleRequests });
    await context.close();
  }

  // Keep the stylesheet request pending while the user leaves the route. The
  // page should remain unlocked and geometrically stable, and resolving the
  // stale import must not mount a dialog after the launcher is gone.
  {
    const context = await localContext({
      viewport: { width: 390, height: 844 },
      reducedMotion: "reduce",
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const { activate, releaseStyle } = await holdReadingStyle(page);
    await ready(page);
    const before = await state(page);
    await activate(() => page.locator(".dream-reading-entry button").click());
    await page
      .getByRole("button", { name: "読書室を準備中", exact: false })
      .waitFor({ state: "visible" });
    await settled(page);
    const pending = await state(page);
    assert.equal(pending.dialog, false, "dialog waits for its stylesheet");
    assert.equal(pending.dialogFlag, undefined, "pending load does not acquire modal flag");
    assert.notEqual(pending.rootOverflow, "hidden", "pending load does not lock page scrolling");
    assert.notEqual(pending.bodyPosition, "fixed", "pending load does not freeze body");
    assert.ok(
      Math.abs(pending.scrollY - before.scrollY) <= 8,
      "pending load preserves page scroll position",
    );
    assert.equal(pending.scrollHeight, before.scrollHeight, "pending load preserves page height");
    assert.equal(
      pending.launcher.height,
      before.launcher.height,
      "pending load preserves launcher height",
    );
    assert.ok(
      Math.abs(pending.launcher.top + pending.scrollY - (before.launcher.top + before.scrollY)) <=
        1,
      "pending load preserves launcher document position",
    );
    assert.equal(
      pending.launcher.disabled,
      true,
      "launcher announces pending state and blocks duplicate imports",
    );
    await page.screenshot({ path: `${output}/04-style-pending.png` });

    const worldLink = page.locator(".dream-site-header a.dream-back-link");
    await worldLink.click();
    await page.waitForURL((url) => url.pathname === "/world", { timeout: 15000 });
    releaseStyle();
    await page.waitForTimeout(500);
    const abandoned = await state(page);
    assert.equal(abandoned.dialog, false, "resolving abandoned import does not open stale room");
    assert.equal(await page.locator(".dream-reading-room").count(), 0);
    assert.notEqual(abandoned.dialogFlag, "true", "abandoned route releases modal flag");
    assert.deepEqual(errors, [], "route abandonment causes no uncaught page error");
    await page.screenshot({ path: `${output}/05-after-route-abandonment.png` });
    report.checks.push({
      scenario: "pending-stylesheet-layout-and-route-abandonment",
      passed: true,
    });
    await context.close();
  }

  for (const nextAction of ["escape", "case-6", "scroll-away"]) {
    const context = await localContext({
      viewport: { width: 390, height: 844 },
      reducedMotion: "reduce",
    });
    try {
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      const { activate, releaseStyle } = await holdReadingStyle(page);
      try {
        await ready(page);
        const trigger = page.locator(".dream-reading-entry button");
        if (nextAction === "scroll-away") {
          await trigger.evaluate((node) => node.scrollIntoView({ block: "center", behavior: "instant" }));
          await settled(page);
        }
        await trigger.focus();
        await activate(() => page.keyboard.press("Enter"));
        assert.ok(await trigger.isDisabled(), "the room is still loading");
        let readingPlace;
        if (nextAction === "escape") {
          await page.keyboard.press("Escape");
          await page.waitForFunction(() => {
            const button = document.querySelector(".dream-reading-entry button");
            return button === document.activeElement && !button.disabled;
          });
        } else if (nextAction === "scroll-away") {
          const start = await page.evaluate(() => scrollY);
          await page.mouse.wheel(0, 24);
          await page.waitForFunction((y) => scrollY > y, start);
          assert.ok(await trigger.isDisabled(), "a small adjustment keeps the request");
          await page.mouse.wheel(0, 1100);
          await page.waitForFunction(() =>
            document.querySelector(".dream-reading-entry button").getBoundingClientRect().bottom <= 0);
          await settled(page);
          readingPlace = await page.evaluate(() => ({ y: scrollY, length: history.length }));
          assert.ok(await trigger.isEnabled(), "leaving the launcher cancels the pending room");
        } else {
          await page.locator('#dream-chapter-index a[href="#dream-case-6"]').press("Enter");
          await page.waitForURL("**#dream-case-6");
          await page.waitForFunction(() => {
            const target = document.querySelector("#dream-case-6 > summary");
            return target?.parentElement?.open && document.activeElement === target;
          });
          assert.ok(await trigger.isEnabled(), "the chapter choice cancels the pending room");
        }
        releaseStyle();
        await page.waitForFunction(() => document.querySelector("link[data-dream-reading-style]")?.sheet);
        await settled(page);
        assert.equal(await page.locator(".dream-reading-room").count(), 0);
        if (readingPlace) {
          assert.deepEqual(
            await page.evaluate(() => ({ y: scrollY, length: history.length })),
            readingPlace,
            "late CSS preserves the new reading position and adds no visit",
          );
        }
        if (nextAction === "case-6")
          assert.equal(new URL(page.url()).hash, "#dream-case-6");
        await openRoom(page);
        assert.deepEqual(errors, [], "cancellation and subsequent entry cause no uncaught error");
        report.checks.push({ scenario: `pending-stylesheet-${nextAction}`, passed: true });
      } finally {
        releaseStyle();
      }
    } finally {
      await context.close();
    }
  }

  {
    const context = await localContext({
      viewport: { width: 390, height: 844 },
      reducedMotion: "reduce",
      hasTouch: true,
    });
    try {
      const page = await context.newPage();
      const errors = [];
      const chunks = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.route(/dream-reading-room-[^/]+\.js(?:\?|$)/, async (route) => {
        chunks.push(route.request().url());
        if (chunks.length === 1) await route.abort();
        else await route.fallback();
      });
      await ready(page);
      assert.deepEqual(chunks, [], "reading JS waits for an explicit entry");
      await openRoom(page);
      assert.equal(chunks.length, 2, "a failed room chunk is fetched again");
      assert.notEqual(chunks[0], chunks[1], "the second import has a fresh URL");
      const trigger = page.locator(".dream-reading-entry button");
      for (const pointer of [page.mouse.click.bind(page.mouse), page.touchscreen.tap.bind(page.touchscreen)]) {
        await page.keyboard.press("Escape");
        await page.locator(".dream-reading-room").waitFor({ state: "detached" });
        const box = await trigger.boundingBox();
        assert.ok(box && box.y >= 0 && box.y + box.height <= 844, "the opener returns to the viewport");
        // Use the restored viewport. Locator clicks can scroll this long page
        // and lay out a previously skipped section during the press.
        await pointer(box.x + box.width / 2, box.y + box.height / 2);
        await waitForRoom(page);
        assert.equal(chunks.length, 2, "immediate reopening keeps the recovered module");
      }
      await page.keyboard.press("Escape");
      await page.locator(".dream-reading-room").waitFor({ state: "detached" });
      await page.waitForFunction(() => typeof history.state?.dreamDialogEntry !== "string");
      await openRoom(page);
      assert.equal(chunks.length, 2, "reopening keeps the recovered module");

      await page.evaluate(() => {
        const back = history.back;
        history.back = function () {
          history.back = back;
          window.dreamDialogBackRequestedAt = performance.now();
          window.releaseDreamDialogBackForTest = () => back.call(history);
        };
      });
      await page.keyboard.press("Escape");
      await page.locator(".dream-reading-room").waitFor({ state: "detached" });
      await page.waitForFunction(() => typeof window.releaseDreamDialogBackForTest === "function");
      try {
        await trigger.press("Enter");
        assert.ok(await trigger.isDisabled(), "reopening is queued while the old entry closes");
        assert.equal(await page.locator(".dream-reading-room").count(), 0);
        await page.waitForFunction(() =>
          performance.now() - window.dreamDialogBackRequestedAt >= 1100 &&
          !document.documentElement.hasAttribute("data-dream-dialog-history"),
        );
        assert.ok(await trigger.isDisabled(), "re-entry still waits after scroll protection expires");
        assert.equal(await page.locator(".dream-reading-room").count(), 0);
      } finally {
        await page.evaluate(() => window.releaseDreamDialogBackForTest());
      }
      await waitForRoom(page);
      assert.equal(chunks.length, 2, "the request survives the closing entry's Back");
      assert.deepEqual(errors, [], "a room chunk retry causes no uncaught page error");
      report.checks.push({ scenario: "room-chunk-retry", passed: true });
    } finally {
      await context.close();
    }
  }

  // Native showModal must keep keyboard focus within the room when tabbing in
  // either direction, including after the focus reaches the last control.
  {
    const context = await localContext({
      viewport: { width: 390, height: 844 },
      reducedMotion: "reduce",
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await ready(page);
    await openRoom(page);
    const dialog = page.locator(".dream-reading-room[open]");
    const closeButton = dialog.getByRole("button", { name: "読書室を閉じる", exact: true });
    const saveButton = dialog.getByRole("button", { name: "しおりを保存", exact: true });
    assert.equal(
      await closeButton.evaluate((node) => node === document.activeElement),
      true,
      "open focuses the first control",
    );
    await page.keyboard.press("Shift+Tab");
    assert.equal(
      await saveButton.evaluate((node) => node === document.activeElement),
      true,
      "Shift+Tab wraps from first to last control",
    );
    await page.keyboard.press("Tab");
    assert.equal(
      await closeButton.evaluate((node) => node === document.activeElement),
      true,
      "Tab wraps from last to first control",
    );
    const focusSequence = [];
    for (let i = 0; i < 16; i += 1) {
      await page.keyboard.press("Tab");
      const focusState = await dialog.evaluate((node) => ({
        open: node.open,
        contained: node.contains(document.activeElement),
        active: document.activeElement
          ? `${document.activeElement.nodeName.toLowerCase()}${document.activeElement.id ? `#${document.activeElement.id}` : ""}${document.activeElement.className ? `.${String(document.activeElement.className).trim().replace(/\s+/g, ".")}` : ""}`
          : "none",
      }));
      focusSequence.push(focusState.active);
      if (!focusState.contained)
        await page.screenshot({ path: `${output}/06-keyboard-focus-escaped.png` });
      assert.equal(
        focusState.contained,
        true,
        `Tab ${i + 1} remains in modal: ${JSON.stringify({ ...focusState, focusSequence })}`,
      );
    }
    for (let i = 0; i < 8; i += 1) {
      await page.keyboard.press("Shift+Tab");
      assert.equal(
        await dialog.evaluate((node) => node.contains(document.activeElement)),
        true,
        `Shift+Tab ${i + 1} remains in modal`,
      );
    }
    assert.deepEqual(errors, [], "keyboard focus cycling causes no uncaught page error");
    await page.screenshot({ path: `${output}/06-keyboard-focus-contained.png` });
    report.checks.push({
      scenario: "keyboard-focus-contained-by-native-modal",
      passed: true,
      wrapsBothDirections: true,
    });
    await context.close();
  }

  // A deferred external stylesheet may still hold up newer local sheets in
  // WebKit. Exercise both rooms with an unanswered font, then its late arrival.
  {
    const context = await localContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
    const page = await context.newPage();
    const gate = Promise.withResolvers();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.addInitScript((key) => {
      localStorage.setItem(key, JSON.stringify({
        version: 1, size: "standard", spacing: "standard", bookmark: { caseNo: "5", paragraph: 7 },
      }));
    }, storageKey);
    await page.route((url) => url.href === DREAM_FONTS_URL, async (route) => {
      await gate.promise;
      await route.fulfill({ contentType: "text/css", body: ":root{--dream-test-font:ready}" }).catch(() => {});
    });
    try {
      await Promise.all([
        page.waitForRequest((request) => request.url() === DREAM_FONTS_URL, { timeout: 15000 }),
        ready(page),
      ]);
      await openRoom(page);
      const visible = () => page.locator(".dream-reading-scroll").evaluate((node) => {
        const area = node.getBoundingClientRect();
        const mark = node.querySelector('[data-room-paragraph="7"]').getBoundingClientRect();
        return node.clientHeight > 0 && node.clientHeight < innerHeight &&
          mark.top < Math.min(innerHeight, area.bottom) && mark.bottom > Math.max(0, area.top);
      });
      assert.equal(await visible(), true, "the saved paragraph is visible while the font is pending");
      await page.keyboard.press("Escape");
      await page.waitForFunction(() => !history.state?.dreamDialogEntry && !document.querySelector("dialog[open]"));
      await page.locator(".dream-screening-trigger").click();
      const screen = page.locator(".dream-screening-dialog[open]");
      await screen.locator(".dream-screening-zoom:enabled").waitFor();
      assert.equal(await screen.locator(".zeus-button:visible").count(), 0);
      assert.equal(await screen.locator(".dream-screening-picture").evaluate((node) =>
        node.clientHeight > 0 && node.clientHeight < innerHeight), true);
      await page.keyboard.press("Escape");
      await page.waitForFunction(() => !history.state?.dreamDialogEntry && !document.querySelector("dialog[open]"));
      await openRoom(page);
      gate.resolve();
      await page.waitForFunction(() =>
        getComputedStyle(document.documentElement).getPropertyValue("--dream-test-font").trim() === "ready");
      assert.equal(await visible(), true, "the supplemental sheet does not displace the bookmark");
      assert.deepEqual(errors, []);
      report.checks.push({ scenario: "both-rooms-before-supplemental-fonts", passed: true });
    } finally {
      gate.resolve();
      await context.close();
    }
  }

  console.log(JSON.stringify(report, null, 2));
} catch (error) {
  report.error = error.stack || String(error);
  report.ok = false;
  throw error;
} finally {
  await writeFile(`${output}/report.json`, `${JSON.stringify(report, null, 2)}\n`);
  await browser.close();
}
