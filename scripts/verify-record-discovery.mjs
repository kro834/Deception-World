import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium, webkit } from "playwright";

// Read-only against the server. Personal bookmark changes use an isolated
// browser context only; this never posts an image or edits a public title.
const base = process.env.BASE_URL || "http://127.0.0.1:8195";
const engine = process.env.QA_ENGINE === "webkit" ? "webkit" : "chromium";
const out = process.env.AUDIT_OUT || `output/playwright/record-discovery-${engine}`;
const selectedWidth = Number(process.env.QA_WIDTH) || 0;
await mkdir(out, { recursive: true });
const browser = await (engine === "webkit"
  ? webkit.launch()
  : chromium.launch({ channel: "chrome" }));
const report = [];
const diagnostics = [];
let activePage;
const watchPage = (page) => {
  page.on("pageerror", (error) =>
    diagnostics.push({
      kind: "pageerror",
      route: page.url(),
      at: new Date().toISOString(),
      message: error.message,
      stack: error.stack,
    }),
  );
  page.on("requestfailed", (request) =>
    diagnostics.push({
      kind: "requestfailed",
      route: page.url(),
      at: new Date().toISOString(),
      url: request.url(),
      errorText: request.failure()?.errorText,
    }),
  );
};
const prepareContext = (context) => {
  context.setDefaultTimeout(20_000);
  context.setDefaultNavigationTimeout(45_000);
};
const ready = (page) =>
  page.waitForFunction(() => {
    const root = document.documentElement;
    return (
      root.dataset.family &&
      !["data-loading", "data-route-cover", "data-route-scroll-settling"].some((key) =>
        root.hasAttribute(key),
      )
    );
  });
const settled = async (page) => {
  await ready(page);
  await page.evaluate(() =>
    Promise.race([document.fonts.ready, new Promise((resolve) => setTimeout(resolve, 5000))]),
  );
  // SSR already carries the family attribute. Wait for the shelf's existing
  // interactive readiness signal before exercising its hydrated draft state.
  if (await page.locator(".library-page").count()) {
    await page.locator(".library-card button:not([disabled])").first().waitFor();
    await page.waitForFunction(() => document.documentElement.dataset.worldPageVisible === "true");
  } else if (["/world", "/search"].includes(new URL(page.url()).pathname)) {
    // Search also SSR-renders working native links. Its family/font signals can
    // precede hydration, so wait for its existing interactive lifecycle before
    // testing client-side draft capture and return navigation.
    await page.waitForFunction(() => document.documentElement.dataset.worldPageVisible === "true");
  }
  // Hydration may start the hash landing after SSR's first readiness check.
  await ready(page);
};
const shot = async (page, name) => {
  await page.evaluate(async () => {
    await Promise.all(
      [...document.images]
        .filter((image) => {
          const rect = image.getBoundingClientRect();
          return image.complete && rect.height && rect.top < innerHeight && rect.bottom > 0;
        })
        .map((image) =>
          Promise.race([
            image.decode().catch(() => {}),
            new Promise((resolve) => setTimeout(resolve, 1500)),
          ]),
        ),
    );
  });
  await page.screenshot({ path: `${out}/${name}.png` });
};

// The link creates a new list entry. A later Forward reaches that *same*
// entry, even though its index is higher than the record's.
async function checkReadingHistory(page, kind, cardId) {
  const source = page.url();
  const key = await page.evaluate(() => history.state.__TSR_key);
  for (let visit = 0; visit < 2; visit++) {
    await page.goBack();
    await page.waitForURL("**/managers/zeus**");
    await settled(page);
    const link = page.locator(`.record-return-navigation[data-return-source="${kind}"] a`);
    await link.waitFor({ state: "visible" });
    assert.equal(new URL(await link.getAttribute("href"), page.url()).hash, `#${cardId}`);
    await page.goForward();
    await page.waitForURL(source);
    await settled(page);
    assert.equal(await page.evaluate(() => history.state.__TSR_key), key);
    await page.waitForFunction((id) => document.activeElement?.id === id, cardId);
  }
}

async function checkNotFoundRecovery() {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    reducedMotion: "reduce",
  });
  prepareContext(context);
  await context.addInitScript(() => {
    document.addEventListener("deception-world:startup-ready", () => {
      document.documentElement.dataset.qaReady = "true";
    });
  });
  const page = await context.newPage();
  activePage = page;
  watchPage(page);
  const open404 = async () => {
    const response = await page.goto(new URL("/missing-record-discovery", base).href);
    assert.equal(response.status(), 404);
    await page.locator("html[data-qa-ready]").waitFor({ state: "attached" });
  };
  const tabTo = async (href) => {
    const link = page.locator(`.recovery-tiles > a[href="${href}"]`);
    await link.waitFor();
    for (let stop = 0; stop < 10; stop++) {
      if (await link.evaluate((node) => document.activeElement === node)) return link;
      await page.keyboard.press(engine === "webkit" ? "Alt+Tab" : "Tab");
    }
    assert.fail(`Tab did not reach ${href} on the 404`);
  };
  await open404();
  await tabTo("/search");
  await page.keyboard.press("Enter");
  await page.waitForURL("**/search");
  await page.waitForFunction(() => document.activeElement?.id === "search-title");

  // A visit in another tab changes local history while a reader is on the 404.
  const fixtureUrl = new URL("/record-discovery-history-fixture", base).href;
  await context.route(fixtureUrl, (route) => route.fulfill({ contentType: "text/html", body: "" }));
  const peer = await context.newPage();
  await peer.goto(fixtureUrl);
  const visit = (id) =>
    peer.evaluate((id) => {
      localStorage.setItem(
        "dw-library-v1",
        JSON.stringify({ version: 1, bookmarks: [], recent: [{ id, at: Date.now() }] }),
      );
    }, id);
  await visit("dream-case-2");
  await open404();
  const chapter = "/dream-chapter#dream-case-2";
  const link = await tabTo(chapter);
  const name = await link.getAttribute("aria-label");
  await page.evaluate(() => {
    window.addEventListener("storage", (event) => {
      if (event.key === "dw-library-v1") document.documentElement.dataset.qaHistoryChanged = "true";
    });
  });
  await visit("dream-case-3");
  await page.locator("html[data-qa-history-changed]").waitFor({ state: "attached" });
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const middle = page.locator(".recovery-tiles > a").nth(1);
  assert.ok(await middle.evaluate((node) => document.activeElement === node));
  assert.equal(await middle.getAttribute("href"), chapter, "focused link keeps its destination");
  assert.equal(await middle.getAttribute("aria-label"), name, "focused link keeps its name");
  await page.keyboard.press("Enter");
  await page.waitForURL(`**${chapter}`);
  await page.waitForFunction(() => document.activeElement?.id === "dream-case-2");
  report.push({ engine, notFoundDestinationAndFocus: true });
  await context.close();
  console.log(`PASS ${engine}/1440: 404 keyboard focus and stable recovery destination`);
}

try {
  if (!selectedWidth || selectedWidth === 1440) await checkNotFoundRecovery();
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 1024, height: 1366 },
  ].filter((viewport) => !selectedWidth || viewport.width === selectedWidth)) {
    const context = await browser.newContext({ viewport, hasTouch: true });
    prepareContext(context);
    const page = await context.newPage();
    activePage = page;
    watchPage(page);
    console.log(`CHECK ${engine}/${viewport.width}: library journey`);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`${base}/library?kind=person&guide=keepers#library-browser`);
    await settled(page);
    const input = page.locator("#library-search");
    await input.fill("ゼウス");
    const card = page
      .locator(".library-card")
      .filter({ has: page.locator('a[href^="/managers/zeus"]') });
    await card.waitFor();
    const cardId = await card.getAttribute("id");
    await card.locator("h3 a").click();
    await page.waitForURL("**/managers/zeus**");
    await settled(page);
    await page.goBack();
    await settled(page);
    assert.equal(await input.inputValue(), "ゼウス", "Back keeps the just-typed library query");
    assert.equal(new URL(page.url()).searchParams.get("kind"), "person");
    assert.equal(new URL(page.url()).searchParams.get("guide"), "keepers");
    await page.reload();
    await settled(page);
    assert.equal(await input.inputValue(), "ゼウス", "reload preserves the filtered shelf");
    assert.equal(await page.locator(".library-card").count(), 1);
    await card.locator("h3 a").click();
    await page.waitForURL("**/managers/zeus**");
    await settled(page);
    await page.locator(".record-return-navigation a").click();
    await page.waitForURL("**/library?**");
    await settled(page);
    await page.waitForFunction((id) => document.activeElement?.id === id, cardId);
    await page.waitForTimeout(650);
    assert.equal(
      await page.evaluate(() => document.activeElement?.id),
      cardId,
      "late effects retain return focus",
    );
    await shot(page, `${viewport.width}-library-return`);
    if (viewport.width === 390) await checkReadingHistory(page, "library", cardId);

    // Store and filter actual bookmarks in this isolated context, never a server.
    console.log(`CHECK ${engine}/${viewport.width}: saved shelf`);
    await page.goto(`${base}/library?kind=person#library-browser`);
    await settled(page);
    const firstCards = page.locator(".library-card");
    const savedIds = [];
    for (const index of [0, 1]) {
      const item = firstCards.nth(index);
      savedIds.push(await item.getAttribute("data-library-entry"));
      await item.getByRole("button", { name: /しおりを保存/ }).tap();
    }
    await page
      .getByRole("group", { name: "探す資料の範囲" })
      .getByRole("button", { name: /しおりのみ/ })
      .tap();
    await page.waitForURL("**scope=saved**");
    assert.equal(await page.locator(".library-card").count(), 2);
    // Repeat using a mouse after real touch: WebKit must not move the target
    // between pointerdown and click in either input mode.
    await page
      .getByRole("group", { name: "探す資料の範囲" })
      .getByRole("button", { name: /^すべての資料/ })
      .click();
    await page.waitForURL((url) => !url.searchParams.has("scope"));
    await page
      .getByRole("group", { name: "探す資料の範囲" })
      .getByRole("button", { name: /しおりのみ/ })
      .click();
    await page.waitForURL("**scope=saved**");
    assert.equal(await page.locator(".library-card").count(), 2);
    await page
      .locator(".library-card")
      .first()
      .getByRole("button", { name: /しおりを解除/ })
      .tap();
    await page.waitForFunction(() => document.querySelectorAll(".library-card").length === 1);
    assert.ok(
      await page.locator(".library-card").evaluate((node) => node.contains(document.activeElement)),
      "removing a saved card keeps keyboard focus on its neighbour",
    );
    await page.reload();
    await settled(page);
    assert.equal(new URL(page.url()).searchParams.get("scope"), "saved");
    await page.locator(".library-card").waitFor();
    assert.equal(await page.locator(".library-card").count(), 1);
    await shot(page, `${viewport.width}-saved-shelf`);

    console.log(`CHECK ${engine}/${viewport.width}: search journey`);
    await page.goto(`${base}/search?category=people`);
    await settled(page);
    const categories = page.getByRole("group", { name: "資料の分類" }).getByRole("button");
    // macOS WebKit's default Tab skips buttons; Option+Tab includes all controls.
    const nextControl = engine === "webkit" ? "Alt+Tab" : "Tab";
    await categories.last().focus();
    await page.keyboard.press(nextControl);
    const clearCategory = page.getByRole("button", { name: "人物の絞り込みを解除", exact: true });
    assert.equal(
      await clearCategory.evaluate((node) => node === document.activeElement),
      true,
      "Tab from category controls reaches the named active-category clear button",
    );
    const clearBounds = await clearCategory.boundingBox();
    assert.ok(clearBounds && clearBounds.width >= 44 && clearBounds.height >= 44);
    await page.keyboard.press(nextControl);
    // 11-25 (e908d862): the 関係図で探す link sits between the filters and the results, so
    // the result link is the next stop after it.
    if (await page.evaluate(() => document.activeElement?.matches(".search-map-link")))
      await page.keyboard.press(nextControl);
    assert.ok(
      await page.evaluate(() =>
        document.activeElement?.matches(".search-result-card, .search-more-option"),
      ),
      "Tab from the active-category clear button reaches a result link",
    );
    const searchInput = page.locator("#record-query");
    await searchInput.fill("ゼウス");
    const result = page.locator('.search-result-card[href^="/managers/zeus"]').first();
    await result.waitFor();
    const resultId = await result.getAttribute("id");
    await result.click();
    await page.waitForURL("**/managers/zeus**");
    await settled(page);
    await page.locator(".record-return-navigation a").click();
    await page.waitForURL("**/search?**");
    await settled(page);
    assert.equal(await searchInput.inputValue(), "ゼウス");
    assert.equal(new URL(page.url()).searchParams.get("category"), "people");
    await page.waitForFunction((id) => document.activeElement?.id === id, resultId);
    await shot(page, `${viewport.width}-search-return`);
    if (viewport.width === 390) await checkReadingHistory(page, "search", resultId);

    // TanStack protects JSON-looking string queries with quotes in the URL.
    // The arrival observer must parse those exactly as the router does.
    if (viewport.width === 390) {
      for (const rawQuery of ["%222%22", "2"]) {
        await page.goto(`${base}/library?q=${rawQuery}&kind=chapter#library-browser`);
        await settled(page);
        assert.equal(await input.inputValue(), "2");
        const numeric = page.locator(".library-card").first();
        const numericId = await numeric.getAttribute("id");
        await numeric.locator("h3 a").click();
        await page.waitForURL("**/dream-chapter**");
        await settled(page);
        if (rawQuery === "2") await page.goBack();
        else await page.locator(".record-return-navigation a").click();
        await page.waitForURL("**/library?**");
        await settled(page);
        await page.waitForFunction((id) => document.activeElement?.id === id, numericId);
        assert.equal(await input.inputValue(), "2", "JSON-looking query roundtrip");
      }
      await page.goto(`${base}/search?q=${encodeURIComponent("ゼウス")}&category=people`);
      await settled(page);
    }

    // Opening by pointer, then closing by keyboard is a mixed-input path.
    const trigger = page.getByRole("button", { name: "メニューを開く", exact: true });
    const triggerBounds = await trigger.boundingBox();
    assert.ok(
      triggerBounds &&
        triggerBounds.y >= 0 &&
        triggerBounds.y + triggerBounds.height <= viewport.height,
      "the sticky menu opener is already visible without scrolling",
    );
    const point = {
      x: triggerBounds.x + triggerBounds.width / 2,
      y: triggerBounds.y + triggerBounds.height / 2,
    };
    assert.ok(
      await trigger.evaluate(
        (node, point) => node.contains(document.elementFromPoint(point.x, point.y)),
        point,
      ),
      "the visible opener receives the pointer",
    );
    const before = await page.evaluate(() => scrollY);
    // WebKit's locator scrollIntoViewIfNeeded moves an already-visible sticky
    // opener by 83px before pointerdown. Use its measured visible position,
    // matching a real mouse press, rather than attributing that move to menu close.
    await page.mouse.click(point.x, point.y);
    await page.locator('.side-panel[data-open="true"]').waitFor();
    await page.waitForFunction(() =>
      document.querySelector('.side-panel[data-open="true"]')?.contains(document.activeElement),
    );
    const openedOffset = await page.evaluate(() => scrollY);
    // macOS WebKit uses Option-Tab to include native buttons in its tab order.
    await page.keyboard.press(engine === "webkit" ? "Alt+Tab" : "Tab");
    assert.equal(
      await page.evaluate(() => document.activeElement?.classList.contains("side-panel-close")),
      true,
    );
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => !document.documentElement.hasAttribute("data-side-menu-open"));
    await page.waitForFunction(
      () => document.activeElement?.getAttribute("aria-label") === "メニューを開く",
    );
    const closedOffset = await page.evaluate(() => scrollY);
    assert.ok(
      Math.abs(closedOffset - before) < 2,
      `closing the menu keeps the page position (${before} → ${openedOffset} → ${closedOffset})`,
    );
    await page.goto(`${base}/library`);
    await settled(page);
    await page.keyboard.press("Control+k");
    const quickDialog = page.locator("dialog.quick-search[open]");
    await quickDialog.waitFor();
    const quickInput = quickDialog.getByRole("combobox");
    await quickInput.fill("ゼウス");
    await quickDialog.getByRole("button", { name: "検索語を消す", exact: true }).focus();
    await page.keyboard.press("Escape");
    assert.equal(await quickInput.inputValue(), "");
    assert.equal(await quickDialog.count(), 1, "Escape from clear keeps the dialog open");
    assert.equal(
      await quickInput.evaluate((node) => node === document.activeElement),
      true,
      "Escape restores input focus before the clear button disappears",
    );
    await page.keyboard.type("Dream");
    assert.equal(
      await quickInput.inputValue(),
      "Dream",
      "typing continues after Escape from clear",
    );
    await quickDialog.getByRole("button", { name: /閉じる/ }).click();
    await page.goto(`${base}/search`);
    await settled(page);
    const submittedQuery = page.locator("#record-query");
    await submittedQuery.fill("月城悠真");
    await page.locator(".search-submit").click();
    await page.locator(".search-brand").click();
    await page.waitForURL("**/world");
    await settled(page);
    // Pass the search debounce boundary after arriving on another route.
    await page.waitForTimeout(350);
    assert.equal(
      new URL(page.url()).pathname,
      "/world",
      "a submitted query cannot reopen search after leaving",
    );
    await page.keyboard.press("Control+k");
    await page.locator("dialog.quick-search[open]").waitFor();
    await page
      .locator("dialog.quick-search[open]")
      .getByRole("button", { name: /閉じる/ })
      .click();
    assert.deepEqual(errors, [], "no browser JS error in the complete reading journey");
    report.push({
      engine,
      viewport,
      libraryBackAndReload: true,
      explicitCardReturn: true,
      savedFacet: true,
      savedFacetTouchAndMouse: true,
      keyboardResults: true,
      mixedInputMenu: true,
      savedIds,
      errors,
    });
    await context.close();
    console.log(
      `PASS ${engine}/${viewport.width}: library/search round trips, saved facet, keyboard, menu`,
    );
  }

  for (const viewport of [
    { width: 320, height: 640 },
    { width: 568, height: 320 },
    { width: 1440, height: 900 },
  ].filter((viewport) => !selectedWidth || viewport.width === selectedWidth)) {
    const context = await browser.newContext({ viewport });
    prepareContext(context);
    const page = await context.newPage();
    activePage = page;
    watchPage(page);
    for (const path of [
      "/library?q=ゼウス&kind=person#library-browser",
      "/search?q=ゼウス",
      "/download",
      "/missing-record-discovery",
    ]) {
      console.log(`CHECK ${engine}/${viewport.width}: ${path}`);
      const response = await page.goto(new URL(path, base).href);
      await settled(page);
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
        `${viewport.width} ${path}: no horizontal overflow`,
      );
      if (path.startsWith("/missing")) {
        assert.equal(response.status(), 404);
        assert.equal(await page.locator(".recovery-tiles a").count(), 3);
        assert.equal(
          await page.locator(".app-not-found > a").count(),
          0,
          "no duplicate 404 actions",
        );
      }
      await shot(page, `${viewport.width}-${path.split(/[?#]/)[0].slice(1)}`);
    }
    await page.goto(`${base}/world#records`);
    await settled(page);
    await page.getByRole("button", { name: "メニューを開く", exact: true }).click();
    await page.waitForFunction(() => {
      const panel = document.querySelector('.side-panel[data-open="true"]');
      if (!panel) return false;
      const rect = panel.getBoundingClientRect();
      return rect.left >= -1 && rect.right <= innerWidth + 1;
    });
    // Opening chooses the reader's region. Re-clicking its selected tab here
    // would invoke the keyboard jump and could change the position
    // we are checking, particularly while the entrance is still moving.
    await page.locator('#command-atlas-tab-sections[aria-selected="true"]').waitFor();
    const row = page.locator('.side-panel-links > [aria-current="location"]').first();
    await row.waitFor();
    // Measure the settled menu, as a reader sees it. The panel bloom and the
    // rows' spring rise (ring-orbit-row-rise, with overshoot) are still
    // running when the row first has a box; at 568x320 the rising row sits
    // ~6 px past the panel's bottom for those frames, then settles ~30 px
    // inside it. Wait for every finite animation on the row, inside it and
    // on its ancestors; the geometry check below is unchanged.
    await row.evaluate(async (node) => {
      const pending = [];
      const collect = (animations) => {
        for (const animation of animations) {
          if (animation.effect?.getComputedTiming().endTime === Infinity) continue;
          pending.push(animation.finished.catch(() => {}));
        }
      };
      collect(node.getAnimations({ subtree: true }));
      for (let parent = node.parentElement; parent; parent = parent.parentElement) {
        collect(parent.getAnimations());
      }
      await Promise.all(pending);
    });
    assert.ok(
      await row.evaluate((node) => {
        const rect = node.getBoundingClientRect();
        const panel = node.closest(".side-panel").getBoundingClientRect();
        const head = node
          .closest(".side-panel")
          .querySelector(".side-panel-head")
          .getBoundingClientRect();
        return rect.top >= head.bottom - 2 && rect.bottom <= panel.bottom + 1;
      }),
      "current chapter is visible even in short landscape",
    );
    assert.ok(
      await row.evaluate((node) => {
        const rect = node.getBoundingClientRect();
        const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
        return hit && node.contains(hit);
      }),
      "the current chapter can be reached where it is displayed",
    );
    await shot(page, `${viewport.width}-world-current-menu`);
    if (viewport.width === 568) {
      // A real Enter immediately after reopening must focus the current row at
      // its settled position, clear of the header; later user scrolling must
      // not be undone by a delayed placement.
      await page.keyboard.press("Escape");
      await page.locator('#site-side-panel[data-open="false"]').waitFor({ state: "hidden" });
      await page.getByRole("button", { name: "メニューを開く", exact: true }).click();
      const tab = page.locator('#command-atlas-tab-sections[aria-selected="true"]');
      await tab.waitFor();
      await tab.focus();
      await page.keyboard.press("Enter");
      const first = page.locator('#command-atlas-sections .side-panel-links > a').first();
      const checkKeyboardRow = async (target, label) => {
        await target.evaluate(async (node) => {
          const pending = node.getAnimations({ subtree: true });
          for (let parent = node.parentElement; parent; parent = parent.parentElement)
            pending.push(...parent.getAnimations());
          await Promise.all(pending.filter((animation) => animation.effect?.getComputedTiming().endTime !== Infinity)
            .map((animation) => animation.finished.catch(() => {})));
        });
        const keyboardState = await target.evaluate((node) => {
          const panel = node.closest(".side-panel");
          const rect = node.getBoundingClientRect();
          const headEdge = panel.getBoundingClientRect().top + (parseFloat(getComputedStyle(panel).scrollPaddingTop) || 0);
          const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
          return { focused: document.activeElement === node, top: rect.top, bottom: rect.bottom,
            headEdge, panelBottom: panel.getBoundingClientRect().bottom, hit: Boolean(hit && node.contains(hit)) };
        });
        console.log(`CHECK ${engine}/${viewport.width}: keyboard ${label}`, keyboardState);
        assert.ok(keyboardState.focused && keyboardState.top >= keyboardState.headEdge - 2 &&
          keyboardState.bottom <= keyboardState.panelBottom + 1 && keyboardState.hit,
        `Enter focuses a visible, reachable ${label}: ${JSON.stringify(keyboardState)}`);
      };

      await checkKeyboardRow(row, "current chapter on re-entry");
      assert.ok(await row.evaluate((node) => node !== node.parentElement.firstElementChild),
        "the fixture must distinguish the active chapter from the first one");
      // Enter from a different group must still select its first link.
      await tab.press("ArrowRight");
      const inactiveSections = page.locator('#command-atlas-tab-sections[aria-selected="false"]');
      await inactiveSections.waitFor();
      await inactiveSections.press("Enter");
      await tab.waitFor();
      await checkKeyboardRow(first, "first chapter on group change");
      await shot(page, `${viewport.width}-world-keyboard-menu`);
      const panel = page.locator("#site-side-panel");
      const beforeMove = await panel.evaluate((node) => ({
        top: node.scrollTop,
        maximum: node.scrollHeight - node.clientHeight,
      }));
      assert.ok(beforeMove.maximum > beforeMove.top + 1, "the menu has room to scroll");
      await page.mouse.move(viewport.width - 20, viewport.height - 20);
      await page.mouse.wheel(0, 200);
      await page.waitForFunction((previous) => document.querySelector("#site-side-panel").scrollTop > previous + 1, beforeMove.top);
      const moved = await panel.evaluate((node) => node.scrollTop);
      await page.waitForTimeout(1000);
      assert.equal(await panel.evaluate((node) => node.scrollTop), moved, "later scrolling is not reset");
      await row.focus({ preventScroll: true });
      const focusedPosition = await panel.evaluate((node) => node.scrollTop);
      await page.waitForTimeout(1000);
      assert.equal(await panel.evaluate((node) => node.scrollTop), focusedPosition, "later focus is not reset");
      assert.ok(await row.evaluate((node) => document.activeElement === node), "later focus is retained");
    }
    report.push({ engine, viewport, utilityLayouts: true, currentMenuRow: true });
    await context.close();
    console.log(`PASS ${engine}/${viewport.width}: layouts, 404/download, current-location menu`);
  }
  await writeFile(
    `${out}/report.json`,
    JSON.stringify({ base, engine, checks: report }, null, 2) + "\n",
  );
} catch (error) {
  if (activePage && !activePage.isClosed()) {
    console.error(
      "Failure state:",
      await activePage.evaluate(() => ({
        url: location.href,
        active: document.activeElement?.outerHTML.slice(0, 500),
        scope: Array.from(document.querySelectorAll(".library-scope-row button")).map((node) => ({
          text: node.textContent,
          pressed: node.getAttribute("aria-pressed"),
        })),
        errors: document.querySelector(".library-browse-error")?.textContent,
        attributes: Array.from(document.documentElement.attributes, (item) => [
          item.name,
          item.value,
        ]),
      })),
    );
    await activePage.screenshot({ path: `${out}/failure.png` }).catch(() => {});
  }
  throw error;
} finally {
  await writeFile(
    `${out}/diagnostics.json`,
    JSON.stringify({ base, engine, diagnostics }, null, 2) + "\n",
  );
  await browser.close();
}
