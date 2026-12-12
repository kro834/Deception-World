import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium, webkit } from "playwright";

const base = process.env.BASE_URL || "http://127.0.0.1:8598";
const engineName = process.env.PW_ENGINE === "webkit" ? "webkit" : "chromium";
const engine = engineName === "webkit" ? webkit : chromium;
const browser = await engine.launch(engineName === "chromium" ? { channel: "chrome" } : {});
const output = new URL(`../output/playwright/dream-dossier-guide/${engineName}/`, import.meta.url);
await mkdir(output, { recursive: true });

async function ready(page) {
  await page.waitForFunction(
    () =>
      document.documentElement.dataset.scrollMotionReady === "true" &&
      !document.documentElement.hasAttribute("data-route-scroll-settling"),
  );
}

// The floating Zeus button: whether it is drawn, and where. While a dossier is
// open it must not be drawn, focusable or announced (display:none inside the
// dialog it portals into); on close it is back on the page where it was.
async function zeusState(page) {
  return page.evaluate(() => {
    const button = document.querySelector(".zeus-button");
    if (!button) return { shown: false, rect: null };
    const rect = button.getBoundingClientRect();
    return {
      shown:
        button.checkVisibility({ visibilityProperty: true }) && rect.width > 0 && rect.height > 0,
      inDialog: Boolean(button.closest("dialog")),
      rect: [rect.x, rect.y, rect.width, rect.height].map(Math.round),
    };
  });
}

/* After a dossier closes, Zeus remounts on the page (its portal follows the
   open dialog) and then settles its placement: a remount is drawn at the
   button's default spot until its next placement, which moves it home behind
   two hidden frames (zeus-button.tsx startFade). Reading in the middle of
   that hand-off saw a hidden or not-yet-placed button, on a tree with or
   without the Dream dialog history entry alike. So wait for the settled state
   -- on the page, drawn, no relocation pending, exactly where it was before
   the dossier opened -- and require it to hold for 300 ms. A button that never
   comes back, or comes back anywhere else, still fails here. */
async function zeusSettledAt(page, rect, label) {
  try {
    await page.waitForFunction(
      (expected) => {
        const button = document.querySelector(".zeus-button");
        const box = button?.getBoundingClientRect();
        const home =
          button &&
          !button.closest("dialog") &&
          !button.dataset.relocating &&
          button.checkVisibility({ visibilityProperty: true }) &&
          [box.x, box.y, box.width, box.height].map(Math.round).join() === expected.join();
        if (!home) {
          delete window.__zeusHomeSince;
          return false;
        }
        window.__zeusHomeSince ??= performance.now();
        return performance.now() - window.__zeusHomeSince >= 300;
      },
      rect,
      { polling: "raf", timeout: 3000 },
    );
  } catch {
    assert.fail(
      `${label}: the Zeus button is back where it was ${JSON.stringify({ expected: rect, actual: await zeusState(page) })}`,
    );
  }
  const state = await zeusState(page);
  assert.equal(state.shown, true, `${label}: the Zeus button is shown`);
  assert.equal(state.inDialog, false, `${label}: the Zeus button is back on the page`);
  assert.deepEqual(state.rect, rect, `${label}: back where it was, size unchanged`);
  return state;
}

async function openedGuide(page) {
  const dialog = page.locator("dialog[open]");
  await dialog.waitFor();
  await page.waitForFunction(() => {
    const select = document.querySelector("dialog[open] .dream-dossier-guide select");
    return select && !select.disabled && select.options.length > 1;
  });
  // Wait for native-dialog startup resets and late image dimensions to settle.
  await page.waitForTimeout(1250);
  return { dialog, guide: dialog.locator(".dream-dossier-guide") };
}

async function jump(page, guide, destination) {
  const hash = await page.evaluate(() => location.hash);
  const select = guide.getByRole("combobox", { name: "資料内の移動先" });
  await select.scrollIntoViewIfNeeded();
  await select.focus();
  const beforeChoice = await page.evaluate(() => ({
    dialogScroll: document.querySelector("dialog[open]").scrollTop,
    y: scrollY,
    x: scrollX,
    frozenTop: document.body.style.top,
  }));
  await select.selectOption(String(destination));
  assert.equal(
    await page.locator("dialog[open]").evaluate((node) => node.scrollTop),
    beforeChoice.dialogScroll,
    "choosing an option must wait for the explicit 移動 action",
  );
  assert.equal(await select.evaluate((node) => getComputedStyle(node).fontSize), "16px");
  await guide.getByRole("button", { name: "移動", exact: true }).click();
  const result = await page.evaluate(() => {
    const guide = document.querySelector("dialog[open] .dream-dossier-guide");
    const target = document.activeElement;
    const select = guide.querySelector("select");
    const guideBox = guide.getBoundingClientRect();
    const targetBox = target.getBoundingClientRect();
    const dialog = target.closest("dialog");
    return {
      tag: target.tagName,
      heading: target.textContent.trim(),
      label: select.selectedOptions[0].textContent.replace(/^\d+ \/ /, "").trim(),
      guide: {
        top: guideBox.top,
        bottom: guideBox.bottom,
        left: guideBox.left,
        right: guideBox.right,
      },
      target: { top: targetBox.top, bottom: targetBox.bottom },
      height: innerHeight,
      width: innerWidth,
      overflow: dialog.scrollWidth > dialog.clientWidth + 1,
      y: scrollY,
      x: scrollX,
      frozenTop: document.body.style.top,
    };
  });
  assert.ok(["H2", "H3"].includes(result.tag), JSON.stringify(result));
  if (destination !== 0) assert.equal(result.heading, result.label);
  assert.ok(result.target.top >= result.guide.bottom + 6, JSON.stringify(result));
  assert.ok(result.target.bottom < result.height, JSON.stringify(result));
  assert.ok(
    result.guide.left >= 0 && result.guide.right <= result.width + 1,
    JSON.stringify(result),
  );
  assert.equal(result.overflow, false, JSON.stringify(result));
  assert.equal(result.y, beforeChoice.y, "local jumps must not scroll the background document");
  assert.equal(result.x, beforeChoice.x);
  assert.equal(result.frozenTop, beforeChoice.frozenTop, "local jumps retain the departure offset");
  assert.equal(
    await page.evaluate(() => location.hash),
    hash,
    "local navigation must retain the page fragment",
  );
  return result;
}

try {
  for (const viewport of [
    { width: 320, height: 844 },
    { width: 390, height: 844 },
    { width: 667, height: 375 },
    { width: 1440, height: 900 },
  ]) {
    const page = await browser.newPage({ viewport, reducedMotion: "reduce" });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    if (process.env.PW_OFFLINE_EXTERNALS === "1") {
      await page.route(/^https:\/\/fonts\.(?:googleapis|gstatic)\.com\//, (route) => route.abort());
      await page.route(
        /^https:\/\/grok\.com\/grok-app-builder\/extensions\.js(?:\?.*)?$/,
        (route) => route.abort(),
      );
    }
    await page.goto(`${base}/dream-chapter`);
    await ready(page);
    await page.waitForSelector(".zeus-button");
    const trigger = page.locator("#dream-character-ciel");
    await trigger.evaluate((node) => node.scrollIntoView({ behavior: "instant", block: "center" }));
    await page.waitForTimeout(150);
    const departure = await page.evaluate(() => ({ y: scrollY, hash: location.hash }));
    // The button steps clear of the words under it as the page scrolls; let it
    // settle at the departure offset, which the dossier restores on close.
    await page.waitForTimeout(2200);
    const zeusBefore = await zeusState(page);
    assert.equal(zeusBefore.shown, true, "the Zeus button is on the page before a dossier opens");
    await trigger.focus();
    await page.keyboard.press("Enter");
    let { dialog, guide } = await openedGuide(page);
    // 2026-12-12 (owner): the button leaves while the dossier is open: not drawn,
    // not reachable by Tab, not hit by a tap where it was.
    const zeusOpen = await zeusState(page);
    assert.equal(
      zeusOpen.shown,
      false,
      `Zeus hidden in the open dossier ${JSON.stringify(zeusOpen)}`,
    );
    for (let step = 0; step < 30; step += 1) {
      await page.keyboard.press("Tab");
      assert.equal(
        await page.evaluate(() => document.activeElement?.classList.contains("zeus-button")),
        false,
        "Tab never lands on the hidden Zeus button",
      );
    }
    const sections = await dialog.locator(".dream-dossier-sections > section > header h3").count();
    assert.equal(
      await guide.locator("option").count(),
      sections + 1,
      "includes every supplement and related-record section",
    );
    const last = await jump(page, guide, sections);
    await page.screenshot({
      path: new URL(`${viewport.width}x${viewport.height}-last.png`, output).pathname,
    });
    await jump(page, guide, 0);
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "detached" });
    await zeusSettledAt(page, zeusBefore.rect, "after Esc");
    const returned = await page.evaluate(() => ({
      y: scrollY,
      hash: location.hash,
      focused: document.activeElement.id,
      locked: document.body.style.position,
    }));
    assert.ok(Math.abs(returned.y - departure.y) <= 2, JSON.stringify({ departure, returned }));
    assert.equal(returned.hash, departure.hash);
    assert.equal(returned.focused, "dream-character-ciel");
    assert.notEqual(returned.locked, "fixed");

    // The same return after the other ways out: ×, the backdrop (where the
    // sheet leaves one) and Back, which since 2026-12-12 closes only the file.
    const closes = { escape: "passed" };
    for (const way of ["close button", "backdrop", "Back"]) {
      await trigger.click();
      const reopened = page.locator(".dream-dossier-dialog[open]");
      await reopened.waitFor();
      await page.waitForTimeout(300);
      assert.equal((await zeusState(page)).shown, false, `Zeus hidden in the dossier (${way})`);
      if (way === "close button") await reopened.locator(".dream-dossier-close").click();
      else if (way === "Back") await page.evaluate(() => history.back());
      else {
        const point = await page.evaluate(() => {
          const dialog = document.querySelector(".dream-dossier-dialog[open]");
          for (const [x, y] of [
            [4, innerHeight / 2],
            [innerWidth - 4, innerHeight / 2],
            [innerWidth / 2, 4],
            [innerWidth / 2, innerHeight - 4],
          ])
            if (document.elementFromPoint(x, y) === dialog) return { x, y };
          return null;
        });
        if (!point) {
          closes[way] = "skipped: the sheet covers the screen";
          await page.keyboard.press("Escape");
        } else await page.mouse.click(point.x, point.y);
      }
      await reopened.waitFor({ state: "detached" });
      await zeusSettledAt(page, zeusBefore.rect, `after ${way}`);
      const back = await page.evaluate(() => ({ y: scrollY, hash: location.hash }));
      assert.ok(
        Math.abs(back.y - departure.y) <= 2,
        `${way}: ${JSON.stringify({ departure, back })}`,
      );
      assert.equal(back.hash, departure.hash, `${way} keeps the reader on the page`);
      closes[way] ??= "passed";
    }
    console.log(JSON.stringify({ viewport, zeusReturn: closes }));

    // A direct record fragment and an in-dialog switch exercise the two dossier families.
    await page.goto(`${base}/dream-chapter#dream-character-ciel`);
    ({ dialog, guide } = await openedGuide(page));
    await jump(page, guide, (await guide.locator("option").count()) - 1);
    // Owner (2026-10-23): 不要なセカンダリラベルを削除（レイアウトで説明） — the switcher's
    // buttons are the files' names (no CAST 0N / AGENT 0N codes).
    await dialog.getByRole("button", { name: "東風谷 慶弥", exact: true }).click();
    ({ dialog, guide } = await openedGuide(page));
    assert.equal(
      await guide.locator("select").inputValue(),
      "0",
      "switching resets the previous file's destination",
    );
    await jump(page, guide, (await guide.locator("option").count()) - 1);
    await dialog.getByRole("button", { name: "ロードケイオス", exact: true }).click();
    ({ dialog, guide } = await openedGuide(page));
    assert.equal(await guide.locator("select").inputValue(), "0");
    await jump(page, guide, (await guide.locator("option").count()) - 1);
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "detached" });
    assert.notEqual(await page.evaluate(() => document.body.style.position), "fixed");

    if (viewport.width === 1440) {
      for (const hash of [
        "dream-character-kaisaku",
        "dream-dolminence-lord-knight",
        "dream-dolminence-dread",
        "dream-dolminence-lupin",
      ]) {
        await page.goto(`${base}/dream-chapter#${hash}`);
        ({ dialog, guide } = await openedGuide(page));
        await jump(page, guide, (await guide.locator("option").count()) - 1);
        await page.keyboard.press("Escape");
        await dialog.waitFor({ state: "detached" });
      }
    }
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ engine: engineName, viewport, last, status: "PASS" }));
    await page.close();
  }
} finally {
  await browser.close();
}
