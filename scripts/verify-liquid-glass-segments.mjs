// BASE_URL=http://127.0.0.1:8586 node scripts/verify-liquid-glass-segments.mjs
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { checkedUrl } from "./browser-guard.mjs";

const base = new URL(checkedUrl(process.env.BASE_URL ?? "http://127.0.0.1:8586"));
const engine = process.env.BROWSER === "webkit" ? webkit : chromium;
const executablePath = process.env.PW_BROWSER_EXECUTABLE;
const browser = await engine.launch(executablePath ? { executablePath } : {});

async function exercise(path, width, reducedMotion = "no-preference") {
  const touch = width === 390;
  const context = await browser.newContext({
    viewport: { width, height: touch ? 844 : 900 },
    hasTouch: touch,
    reducedMotion,
    serviceWorkers: "block",
  });
  // Only the local copy is under test, including during search.
  await context.route("**/*", (route) =>
    new URL(route.request().url()).origin === base.origin ? route.continue() : route.abort(),
  );
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  const menu = page.getByRole("dialog", { name: "サイトメニュー" });
  const quick = page.locator("dialog.quick-search");
  const act = (item) => (touch ? item.tap() : item.press("Space"));
  const css = (locator) =>
    locator.evaluate((node) => {
      const style = getComputedStyle(node);
      return {
        background: style.background,
        filter: style.backdropFilter || style.webkitBackdropFilter,
        animation: style.animationName,
      };
    });
  const closeSearch = async () => {
    await page.keyboard.press("Escape");
    await quick.waitFor({ state: "hidden" });
  };
  const openMenu = async () => {
    const trigger = page.getByRole("button", { name: "メニューを開く", exact: true });
    if (touch) await trigger.tap();
    else await trigger.press("Enter");
    await menu.waitFor();
  };
  const openSearch = async () => {
    await openMenu();
    await act(
      menu
        .getByRole("button", { name: "クイック検索", exact: true })
        .filter({ visible: true })
        .first(),
    );
    await quick.waitFor();
  };
  const openSettings = async () => {
    await openMenu();
    await menu.locator("#command-atlas-tab-system").click();
  };
  const closeMenu = async () => {
    await page.keyboard.press("Escape");
    await menu.waitFor({ state: "hidden" });
  };

  try {
    await page.goto(new URL(path, base).href, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => !document.documentElement.hasAttribute("data-loading"));
    const panel = quick.locator(".quick-search-panel");
    await openSearch();
    const ordinary = await css(panel);
    assert.notEqual(ordinary.animation, "lg-search-arrive");
    await closeSearch();

    await openSettings();
    const toggle = menu.getByRole("switch", { name: /ボタン：リキッドグラス/ });
    await act(toggle);
    const group = menu.locator(".side-panel-glass-segments");
    const clear = group.getByRole("button", { name: "クリア", exact: true });
    const tinted = group.getByRole("button", { name: "ティント", exact: true });
    await clear.waitFor();
    assert.equal(await clear.getAttribute("aria-pressed"), "true");
    const lens = () =>
      group.evaluate((n) => {
        const p = getComputedStyle(n, "::before");
        return {
          transform: p.transform,
          transitionMs:
            parseFloat(p.transitionDuration) * (p.transitionDuration.endsWith("ms") ? 1 : 1000),
          content: p.content,
        };
      });
    const initial = await lens();
    assert.equal(
      initial.content,
      '""',
      JSON.stringify(
        await group.evaluate((n) => ({
          effects: document.documentElement.dataset.worldEffects,
          liquid: document.documentElement.dataset.buttonStyle,
          pressed: n.querySelector('button[aria-pressed="true"]')?.textContent,
          contrast: matchMedia("(prefers-contrast: more)").matches,
          transparency: matchMedia("(prefers-reduced-transparency: reduce)").matches,
          forced: matchMedia("(forced-colors: active)").matches,
          sheets: [...document.querySelectorAll("link[data-liquid-glass-sheet]")].map((l) => ({
            path: new URL(l.href).pathname,
            loaded: Boolean(l.sheet),
          })),
        })),
      ),
    );
    // The site-wide reduced-motion rule leaves a 0.001 ms CSS duration.
    assert.equal(initial.transitionMs > 1, reducedMotion === "no-preference");
    for (const button of [clear, tinted]) assert.ok((await button.boundingBox()).height >= 44);
    await act(tinted);
    assert.equal(await clear.getAttribute("aria-pressed"), "false");
    assert.equal(await tinted.getAttribute("aria-pressed"), "true");
    await page.waitForFunction(() => {
      const n = document.querySelector(".side-panel-glass-segments");
      const m = new DOMMatrix(getComputedStyle(n, "::before").transform);
      return Math.abs(m.m41 - (n.clientWidth / 2 + 2)) < 1;
    });
    if (process.env.LG_SHOT_DIR && touch) {
      await group.screenshot({
        animations: "disabled",
        path: `${process.env.LG_SHOT_DIR}/${path.split("/")[1]}-${width}-selector.png`,
      });
    }
    await closeMenu();

    await openSearch();
    const tintedPanel = await css(panel);
    assert.match(tintedPanel.filter, /blur\(16px\)/);
    assert.equal(tintedPanel.animation === "lg-search-arrive", reducedMotion === "no-preference");
    const input = quick.getByRole("combobox");
    await input.fill("ゼウス");
    await quick.locator(".quick-search-option.is-record").first().waitFor();
    await input.press("ArrowDown");
    await quick.locator('[role="combobox"][aria-activedescendant]').waitFor();
    await input.press("Escape"); // clear search first; then close the dialog
    await closeSearch();

    await openSettings();
    await act(clear);
    await closeMenu();
    await openSearch();
    const clearPanel = await css(panel);
    assert.match(clearPanel.filter, /blur\(16px\)/);
    assert.notEqual(clearPanel.background, tintedPanel.background);
    if (process.env.LG_SHOT_DIR) {
      await panel.screenshot({
        animations: "disabled",
        path: `${process.env.LG_SHOT_DIR}/${path.split("/")[1]}-${width}-clear.png`,
      });
    }
    await closeSearch();

    await page.evaluate(() => {
      document.documentElement.dataset.worldEffects = "economy";
    });
    await openSettings();
    assert.equal((await lens()).content, "none");
    await closeMenu();
    await openSearch();
    const economy = await css(panel);
    assert.doesNotMatch(economy.filter ?? "", /blur\(16px\)/);
    assert.notEqual(economy.animation, "lg-search-arrive");
    await closeSearch();
    // The test fixture changed the performance setting only for the checks above.
    await page.evaluate(() => {
      delete document.documentElement.dataset.worldEffects;
    });
    if (engine === chromium) {
      await page.emulateMedia({ contrast: "more", forcedColors: "active" });
      await openSettings();
      assert.equal((await lens()).content, "none");
      await closeMenu();
      await openSearch();
      assert.equal((await css(panel)).filter, "none");
      await closeSearch();
      await page.emulateMedia({ contrast: "no-preference", forcedColors: "none" });
    }
    await openSettings();
    await act(toggle);
    await group.waitFor({ state: "detached" });
    await closeMenu();
    await openSearch();
    assert.deepEqual(await css(panel), ordinary);
    console.log(`PASS ${path} ${width}px / reduced-motion: ${reducedMotion}`);
  } finally {
    await context.close();
  }
}

try {
  await exercise("/world", 1280);
  await exercise("/dream-chapter", 390);
  await exercise("/world", 390, "reduce");
} finally {
  await browser.close();
}
