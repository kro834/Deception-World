import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { checkedUrl } from "./browser-guard.mjs";

/*
 * Owner decision, 2026-12-12. Asked 「人物資料や読書室を開いたまま「戻る」を
 * すると、ページごと前のページに戻ってしまいます。資料だけ閉じるように変えますか?」,
 * the owner answered 「1はやって」. Until then this check pinned the earlier,
 * intended behaviour (Back with a dossier open closed it AND left for the
 * previous entry; Forward with one open went on to the next entry). Now every
 * full-screen Dream dialog (dossier, classified file, reading room, screening
 * room) takes one history entry of its own:
 *   - Back (or the iOS edge swipe, verified here only as history.back()) closes
 *     just the dialog; the reader stays on /dream-chapter at the same offset.
 *   - A second Back leaves the page as before.
 *   - Closing by × or Escape leaves no stray entry: the next Back leaves.
 *   - Switching files inside the dossier keeps that single entry.
 *   - A reload with the dialog open does not cost the reader an extra Back.
 * Opening a dialog now discards the Forward entries, as any new entry does.
 */

const base = checkedUrl(process.env.BASE_URL || "http://127.0.0.1:8082");
const engine = process.env.PW_ENGINE === "webkit" ? webkit : chromium;
const launch = async () => {
  if (engine !== chromium) return engine.launch();
  try {
    return await engine.launch(
      process.env.PW_BROWSER_CHANNEL ? { channel: process.env.PW_BROWSER_CHANNEL } : undefined,
    );
  } catch {
    return engine.launch({ channel: "chrome" });
  }
};
const browser = await launch();
const results = [];

const DIALOGS = {
  dossier: {
    open: (page) => page.locator("#characters article button").first(),
    dialog: ".dream-dossier-dialog",
    close: ".dream-dossier-close",
  },
  classified: {
    open: (page) => page.locator("#dolminence article button").first(),
    dialog: ".dream-dossier-dialog",
    close: ".dream-dossier-close",
  },
  reading: {
    open: (page) => page.locator(".dream-reading-entry > button"),
    dialog: ".dream-reading-room",
    close: '.dream-reading-room button[aria-label="読書室を閉じる"]',
  },
  screening: {
    open: (page) => page.locator(".dream-screening-trigger"),
    dialog: ".dream-screening-dialog",
    close: ".dream-screening-close",
  },
};

const PRIOR = new URL("/robots.txt", base).href;

async function hydrated(page) {
  await page.waitForFunction(() => {
    const trigger = document.querySelector(".side-panel-trigger");
    return trigger && Object.keys(trigger).some((key) => key.startsWith("__reactProps"));
  });
}

/** A fresh tab history: a prior page, then the Dream page scrolled to the opener. */
async function arrive(page, kind) {
  await page.goto(PRIOR, { waitUntil: "domcontentloaded" });
  await page.goto(new URL("/dream-chapter", base).href, { waitUntil: "domcontentloaded" });
  await hydrated(page);
  const opener = DIALOGS[kind].open(page);
  await opener.scrollIntoViewIfNeeded();
  await opener.waitFor({ state: "visible" });
  await page.waitForFunction(
    (selector) => !document.querySelector(selector)?.matches(":disabled"),
    kind === "reading"
      ? ".dream-reading-entry > button"
      : kind === "screening"
        ? ".dream-screening-trigger"
        : "body",
  );
  // Let reveal/settling work finish so the offset we compare is the reader's.
  await page.waitForTimeout(400);
  return opener;
}

async function openDialog(page, kind, opener) {
  const before = await page.evaluate(() => ({
    y: Math.round(window.scrollY),
    length: history.length,
  }));
  await opener.click();
  await page.locator(`${DIALOGS[kind].dialog}[open]`).waitFor({ state: "visible" });
  const during = await page.evaluate(() => ({
    length: history.length,
    entry: typeof history.state?.dreamDialogEntry === "string",
    frozen: -parseFloat(document.body.style.top || "0"),
  }));
  // The offset the reader opened at is the one the frozen page holds.
  before.frozen = Math.round(during.frozen);
  assert.equal(during.length, before.length + 1, `${kind}: opening adds one entry`);
  assert.equal(during.entry, true, `${kind}: the new entry is the dialog's own`);
  return before;
}

async function closedState(page, kind) {
  await page.waitForFunction(
    (selector) => !document.querySelector(`${selector}[open]`),
    DIALOGS[kind].dialog,
  );
  // Let the router render the traversal and drop its restoration hold.
  await page.waitForFunction(
    () => !document.documentElement.hasAttribute("data-dream-dialog-history"),
  );
  await page.waitForTimeout(150);
  return page.evaluate(() => ({
    url: location.pathname + location.hash,
    y: Math.round(window.scrollY),
    flag: document.documentElement.hasAttribute("data-dream-dialog-open"),
    overflow: getComputedStyle(document.documentElement).overflowY,
    position: document.body.style.position,
    entry: typeof history.state?.dreamDialogEntry === "string",
  }));
}

function assertOnPage(state, before, label) {
  assert.equal(state.url, "/dream-chapter", `${label}: stays on the Dream page`);
  assert.ok(
    Math.abs(state.y - before.frozen) <= 2,
    `${label}: offset ${state.y} == ${before.frozen}`,
  );
  assert.equal(state.flag, false, `${label}: open flag cleared`);
  assert.notEqual(state.overflow, "hidden", `${label}: scroll lock released`);
  assert.notEqual(state.position, "fixed", `${label}: frozen body released`);
  assert.equal(state.entry, false, `${label}: no dialog entry left current`);
}

async function backLeaves(page, label) {
  await page.evaluate(() => history.back());
  await page.waitForURL(PRIOR, { timeout: 10_000 });
  results.at(-1)[`${label}`] = "left page";
}

try {
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 1024, height: 768 },
  ]) {
    const page = await browser.newPage({ viewport, hasTouch: viewport.width < 700 });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));

    for (const kind of Object.keys(DIALOGS)) {
      // 1. Back closes only the dialog; the second Back leaves.
      let opener = await arrive(page, kind);
      let before = await openDialog(page, kind, opener);
      await page.evaluate(() => history.back());
      assertOnPage(await closedState(page, kind), before, `${kind} Back`);
      assert.equal(
        await page.evaluate(() => history.length),
        before.length + 1,
        `${kind}: the closed entry stays only as Forward history`,
      );
      results.push({
        width: viewport.width,
        dialog: kind,
        back: `closed, offset ${before.frozen} kept`,
      });
      await backLeaves(page, "secondBack");

      // 2. × leaves no stray entry: the next Back leaves the page.
      opener = await arrive(page, kind);
      before = await openDialog(page, kind, opener);
      await page.locator(DIALOGS[kind].close).click();
      const afterClose = await closedState(page, kind);
      assert.equal(afterClose.url, "/dream-chapter", `${kind} ×: stays on page`);
      assert.equal(afterClose.entry, false, `${kind} ×: stepped back over its entry`);
      assert.equal(afterClose.flag, false);
      assert.notEqual(afterClose.overflow, "hidden");
      assert.notEqual(afterClose.position, "fixed");
      if (kind !== "reading") {
        // The reading room puts its opener back where it was on screen,
        // which may differ from the raw offset after its own layout work.
        assert.ok(Math.abs(afterClose.y - before.frozen) <= 2, `${kind} ×: offset kept`);
      }
      results.at(-1).closeButton = "closed";
      await backLeaves(page, "backAfterClose");

      // 3. Escape likewise.
      opener = await arrive(page, kind);
      before = await openDialog(page, kind, opener);
      await page.keyboard.press("Escape");
      const afterEscape = await closedState(page, kind);
      assert.equal(afterEscape.entry, false, `${kind} Esc: stepped back over its entry`);
      results.at(-1).escape = "closed";
      await backLeaves(page, "backAfterEscape");
    }

    // 4. Switching files inside the dossier keeps one entry.
    {
      const opener = await arrive(page, "dossier");
      const before = await openDialog(page, "dossier", opener);
      await page.locator('.dream-dossier-switcher button[data-kind="cast"]').nth(2).click();
      await page.locator('.dream-dossier-switcher button[data-kind="agent"]').first().click();
      await page.locator(".dream-dolminence-dialog[open]").waitFor({ state: "visible" });
      assert.equal(await page.evaluate(() => history.length), before.length + 1);
      await page.evaluate(() => history.back());
      assertOnPage(await closedState(page, "dossier"), before, "switched dossier Back");
      results.push({ width: viewport.width, dialog: "dossier→other files", back: "closed" });
      await backLeaves(page, "secondBack");
    }

    // 5. Back, then Forward onto the closed entry, then Back leaves.
    {
      const opener = await arrive(page, "dossier");
      const before = await openDialog(page, "dossier", opener);
      await page.evaluate(() => history.back());
      await closedState(page, "dossier");
      await page.evaluate(() => history.forward());
      await page.waitForTimeout(600);
      const state = await closedState(page, "dossier");
      assertOnPage(state, before, "Forward onto a closed entry");
      results.push({ width: viewport.width, dialog: "dossier", forwardAfterBack: "stays closed" });
      await backLeaves(page, "thenBack");
    }

    // 6. Reload with the dossier open: one Back still leaves the page.
    {
      const opener = await arrive(page, "dossier");
      await openDialog(page, "dossier", opener);
      await page.reload({ waitUntil: "domcontentloaded" });
      await hydrated(page);
      await page.waitForFunction(() => typeof history.state?.dreamDialogEntry !== "string");
      await page.waitForTimeout(400);
      assert.equal(await page.locator(".dream-dossier-dialog[open]").count(), 0);
      results.push({ width: viewport.width, dialog: "dossier", reloadOpen: "page, closed" });
      await backLeaves(page, "backAfterReload");
    }

    // 7. A deep link that opens a dossier: Back closes it and keeps the link.
    {
      await page.goto(PRIOR, { waitUntil: "domcontentloaded" });
      await page.goto(new URL("/dream-chapter#dream-character-keiya", base).href, {
        waitUntil: "domcontentloaded",
      });
      await hydrated(page);
      await page.locator(".dream-dossier-dialog[open]").waitFor({ state: "visible" });
      await page.waitForTimeout(400);
      await page.evaluate(() => history.back());
      const state = await closedState(page, "dossier");
      assert.equal(state.url, "/dream-chapter#dream-character-keiya");
      assert.equal(state.flag, false);
      assert.notEqual(state.position, "fixed");
      results.push({ width: viewport.width, dialog: "dossier deep link", back: "closed" });
      await backLeaves(page, "secondBack");
    }

    // 8. In-page history before the dialog: Back closes, then returns to #posters.
    {
      await page.goto(new URL("/dream-chapter#posters", base).href, {
        waitUntil: "domcontentloaded",
      });
      await hydrated(page);
      await page.locator('.dream-chapter-nav a[href="#characters"]').click();
      await page.waitForURL("**/dream-chapter#characters");
      await page.waitForTimeout(400);
      const opener = page.locator("#characters article button").first();
      const before = await openDialog(page, "dossier", opener);
      await page.evaluate(() => history.back());
      const state = await closedState(page, "dossier");
      assert.equal(state.url, "/dream-chapter#characters");
      assert.ok(
        Math.abs(state.y - before.frozen) <= 2,
        `in-page: offset ${state.y} == ${before.frozen}`,
      );
      await page.evaluate(() => history.back());
      await page.waitForURL("**/dream-chapter#posters");
      results.push({
        width: viewport.width,
        dialog: "dossier after #characters",
        back: "closed",
        secondBack: "#posters",
      });
    }

    // 9. A link inside the dossier (a chronicle event on this page, or the
    // main archive's file): coming Back passes over the dialog's entry.
    {
      const opener = await arrive(page, "dossier");
      const before = await openDialog(page, "dossier", opener);
      const event = page.locator(".dream-dossier-chronicle-grid a").first();
      if (await event.count()) {
        await event.click();
        await page.waitForURL(/#dream-chronicle-event-/);
        await page.locator(".dream-dossier-dialog[open]").waitFor({ state: "detached" });
        await page.evaluate(() => history.back());
        await page.waitForFunction(
          () => location.hash === "" && typeof history.state?.dreamDialogEntry !== "string",
        );
        await page.waitForTimeout(300);
        assert.equal(await page.locator(".dream-dossier-dialog[open]").count(), 0);
        results.push({
          width: viewport.width,
          dialog: "dossier → chronicle link",
          back: `page (y ${before.y})`,
        });
        await backLeaves(page, "secondBack");
      } else {
        results.push({
          width: viewport.width,
          dialog: "dossier → chronicle link",
          back: "skipped: no link",
        });
      }
    }
    {
      await page.goto(PRIOR, { waitUntil: "domcontentloaded" });
      await page.goto(new URL("/dream-chapter#dream-character-keiya", base).href, {
        waitUntil: "domcontentloaded",
      });
      await hydrated(page);
      await page.locator(".dream-dossier-dialog[open]").waitFor({ state: "visible" });
      await page.locator(".dream-dossier-world-link").click();
      await page.waitForURL("**/characters/yoake-mamori", { timeout: 20_000 });
      await page.evaluate(() => history.back());
      await page.waitForURL("**/dream-chapter#dream-character-keiya", { timeout: 20_000 });
      await hydrated(page);
      await page.waitForTimeout(800);
      // The address names the file, so the page reopens it (as before).
      const reopened = await page.locator(".dream-dossier-dialog[open]").count();
      if (reopened) {
        await page.evaluate(() => history.back());
        const state = await closedState(page, "dossier");
        assert.equal(state.url, "/dream-chapter#dream-character-keiya");
      }
      results.push({
        width: viewport.width,
        dialog: "dossier → main archive link",
        backReturns: reopened ? "file reopened; Back closed it" : "page",
      });
      await backLeaves(page, "thenBack");
    }

    assert.deepEqual(errors, [], "Dream dialog history produces no page errors");
    await page.close();
  }
  console.log(JSON.stringify(results, null, 2));
} finally {
  await browser.close();
}
