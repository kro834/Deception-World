import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium, webkit } from "playwright";

const base = process.env.BASE_URL || "http://127.0.0.1:8289";
const engine = process.env.PW_ENGINE || "chromium";
assert.ok(["chromium", "webkit"].includes(engine));
const out = process.env.OUTPUT_DIR || `output/playwright/astra-search-${engine}`;
await mkdir(out, { recursive: true });
const browser = await (engine === "webkit"
  ? webkit.launch()
  : chromium.launch({ channel: "chrome" }));
const report = [];

async function ready(page, path) {
  await page.goto(new URL(path, base).href);
  await page.waitForFunction(() => document.documentElement.dataset.worldPageVisible === "true");
  await page.waitForFunction(
    () =>
      !["data-loading", "data-route-cover", "data-route-scroll-settling"].some((key) =>
        document.documentElement.hasAttribute(key),
      ),
  );
  await page.evaluate(() => document.fonts.ready);
  if (page.viewportSize()?.width === 320 && path.startsWith("/search")) {
    await checkNarrowHeading(page);
  }
  if ([768, 834].includes(page.viewportSize()?.width) && path === "/search") {
    const intro = await page.locator(".search-intro").evaluate((node) => {
      const title = node.querySelector("h1");
      const lede = node.querySelector(".search-lede");
      const rect = (element) => element.getBoundingClientRect();
      return {
        width: rect(lede).width,
        titleLines: rect(title).height / parseFloat(getComputedStyle(title).lineHeight),
        textLines: rect(lede).height / parseFloat(getComputedStyle(lede).lineHeight),
      };
    });
    assert.ok(intro.width >= 260 && intro.titleLines < 1.1 && intro.textLines <= 3.1,
      `tablet search intro is squeezed: ${JSON.stringify(intro)}`);
  }
}

async function checkNarrowHeading(page) {
  const metrics = await page.locator("#search-title").evaluate((title) => {
    const brand = document.querySelector(".search-brand");
    const door = document.querySelector(".search-library-door");
    const subtitle = door.querySelector("span > span");
    // The brand's first line is a bare text node, separate from the section label.
    function lines(node) {
      const range = document.createRange();
      range.selectNodeContents(node);
      return new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => r.top)).size;
    }
    const heading = title.getBoundingClientRect();
    const link = door.getBoundingClientRect();
    return {
      title: title.textContent,
      titleLines: lines(title),
      wordmarkLines: lines(brand.firstChild),
      sectionLines: lines(brand.querySelector("span")),
      subtitleLines: lines(subtitle),
      fits: [title, brand, door].every((el) => el.scrollWidth <= el.clientWidth)
        && (heading.right <= link.left || heading.bottom <= link.top)
        && link.right <= innerWidth,
    };
  });
  assert.equal(metrics.title, "記録の先へ。");
  assert.equal(metrics.titleLines, 1, "the full heading fits on one line at 320px");
  assert.equal(metrics.wordmarkLines, 1, "the wordmark stays together above the section name");
  assert.equal(metrics.sectionLines, 1, "the section name remains visible");
  assert.ok(metrics.subtitleLines > 0, "the library link keeps its description");
  assert.ok(metrics.fits, "the heading and library link fit without clipping or overlap");
}

async function overflow(page) {
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
    0,
    "the viewport has no horizontal overflow",
  );
}

async function verifyEmptyRecovery(page) {
  const origin = new URL(base).origin;
  await page.route((url) => url.origin !== origin, (route) => route.abort());
  const missing = await page.goto(new URL("/search/missing-record", base).href);
  assert.equal(missing.status(), 404);
  await page.locator('.recovery-tiles a[href="/search"]').press("Enter");
  await page.waitForURL((url) => url.pathname === "/search");
  await page.waitForFunction(() =>
    Object.keys(document.querySelector("#record-query") ?? {}).some((key) =>
      key.startsWith("__reactProps$"),
    ),
  );

  const field = page.locator("#record-query");
  await page.locator('.search-ring button[data-category-id="riders"]').click();
  await page.waitForURL((url) => url.searchParams.get("category") === "riders");
  for (const [query, candidate, category, destination] of [
    ["vandel", "VANDAL", "riders", "/riders/vandal"],
    ["ぜうず", "ゼウス", null, "/managers/zeus"],
  ]) {
    await field.fill(query);
    await page.waitForURL((url) => url.searchParams.get("q") === query);
    const correction = page.locator(".search-empty").getByRole("button", {
      name: candidate,
      exact: true,
    });
    await correction.press("Enter");
    await page.waitForURL((url) =>
      url.pathname === "/search" && url.searchParams.get("q") === candidate,
    );
    assert.equal(new URL(page.url()).searchParams.get("category"), category);
    await page.locator(`.search-result-card[href^="${destination}"]`).first().waitFor();
    assert.equal(await field.inputValue(), candidate);
    assert.equal(await field.evaluate((node) => node === document.activeElement), true);
  }
}

try {
  const recovery = await browser.newPage({
    viewport: { width: 390, height: 844 },
    reducedMotion: "reduce",
    serviceWorkers: "block",
  });
  await verifyEmptyRecovery(recovery);
  await recovery.close();
  report.push({ emptyRecovery: true });
  console.log(`PASS ${engine}: the 404 search link and spelling corrections recover usable results`);

  // Applying a filter before the typing debounce still leaves a complete history entry.
  const filterHistory = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    reducedMotion: "reduce",
    serviceWorkers: "block",
  });
  await ready(filterHistory, "/library");
  const fullTextSearch = filterHistory.getByRole("link", { name: "全文検索", exact: true });
  await fullTextSearch.click();
  await filterHistory.waitForURL((url) => url.pathname === "/search");
  const queryField = filterHistory.locator("#record-query");
  const peopleFilter = filterHistory.locator('.search-ring button[data-category-id="people"]');
  const selectedPeople = peopleFilter.and(filterHistory.locator('[aria-pressed="true"]'));
  await queryField.waitFor();
  const historyLength = await filterHistory.evaluate(() => history.length);
  const pausedAt = Date.now() + 5000;
  await filterHistory.clock.install({ time: pausedAt - 1000 });
  await filterHistory.clock.pauseAt(pausedAt);
  await queryField.fill("ゼウス");
  await peopleFilter.click();
  await filterHistory.waitForURL((url) => url.searchParams.get("category") === "people");
  await selectedPeople.waitFor();
  const queryAfterFilter = new URL(filterHistory.url()).searchParams.get("q");
  await filterHistory.goBack({ waitUntil: "commit" });
  await filterHistory.waitForURL((url) => url.pathname === "/library");
  await fullTextSearch.waitFor();
  await filterHistory.clock.resume();
  await filterHistory.goForward({ waitUntil: "commit" });
  await filterHistory.waitForURL((url) => url.pathname === "/search");
  await selectedPeople.waitFor();
  assert.equal(await queryField.inputValue(), "ゼウス", "Forward restores the filtered search field");
  assert.equal(new URL(filterHistory.url()).searchParams.get("q"), "ゼウス");
  assert.equal(queryAfterFilter, "ゼウス", "the classification commits the current search term");
  assert.equal(await filterHistory.evaluate(() => history.length), historyLength);
  await filterHistory.close();
  report.push({ filterHistory: true });

  // A slow first load must not let Enter follow the link behind the dialog.
  const cold = await browser.newPage({ reducedMotion: "reduce" });
  await ready(cold, "/library");
  const chunk = /\/quick-search-dialog[.-][^/]*$/;
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  await cold.route(chunk, async (route) => {
    await held;
    await route.continue();
  });
  try {
    await cold.locator('a[href="/world"]').first().focus();
    const requested = cold.waitForRequest(chunk);
    await cold.keyboard.press("/");
    await requested;
    await cold.keyboard.type("zeus");
    await cold.keyboard.press("Enter");
    assert.equal(new URL(cold.url()).pathname, "/library");
  } finally {
    release();
  }
  await cold.waitForURL((url) => url.pathname === "/search" && url.searchParams.get("q") === "zeus");
  assert.equal(await cold.locator("#record-query").inputValue(), "zeus");
  await cold.close();
  report.push({ coldSubmit: true });

  for (const width of [320, 390, 768, 834, 1440]) {
    const page = await browser.newPage({
      viewport: { width, height: 900 },
      reducedMotion: "reduce",
    });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await ready(page, "/search");
    await page.locator(".search-observatory").waitFor();
    // 2026-11-23 (ring system): the kinds are an orbit (.search-ring), no longer .search-categories.
    const categories = page.locator(".search-ring button");
    assert.equal(await categories.count(), 8);
    assert.equal(
      await categories.evaluateAll((buttons) =>
        buttons.every((button) => {
          const box = button.getBoundingClientRect();
          return box.left >= 0 && box.right <= innerWidth && box.height >= 44;
        }),
      ),
      true,
      "all eight browse classifications fit the page and remain tappable",
    );
    await overflow(page);
    await page.screenshot({ path: `${out}/${width}-browse.png` });

    // Jumping changes the reading position and focus, never the search state.
    const jumps = page.locator(".search-section-nav a");
    assert.ok((await jumps.count()) > 1);
    const destination = await jumps.last().getAttribute("href");
    assert.ok(destination.startsWith("#"), "section controls retain a native fragment href");
    const beforeJump = page.url();
    await jumps.last().click();
    assert.equal(page.url(), beforeJump);
    assert.equal(await page.evaluate(() => document.activeElement?.id), destination.slice(1));
    const focused = await page.evaluate(() => document.activeElement.getBoundingClientRect().top);
    assert.ok(
      focused >= 0 && focused < 250,
      "the selected category heading is visible below the chrome",
    );

    // The category count is the same set exposed by the full classification.
    const riderCount = Number(await categories.nth(2).locator("span").textContent());
    await categories.nth(2).click();
    await page.waitForFunction(
      () => new URL(location.href).searchParams.get("category") === "riders",
    );
    assert.equal(await page.locator(".search-group").count(), 1);
    assert.equal(Number(await page.locator(".search-group-head > b").textContent()), riderCount);

    await ready(page, "/search?q=ゼウス");
    const input = page.locator("#record-query");
    await input.waitFor();
    assert.equal(
      await categories.count(),
      4,
      "an entered query exposes only categories with matches, plus all",
    );
    assert.equal(
      await categories.evaluateAll((buttons) =>
        buttons.every((button) => Number(button.querySelector("span").textContent) > 0),
      ),
      true,
    );
    await page.keyboard.press("Control+k");
    assert.equal(await input.evaluate((node) => node === document.activeElement), true);
    assert.equal(
      await page.locator("dialog.quick-search[open]").count(),
      0,
      "/search keeps its local keyboard shortcut",
    );
    const cards = page.locator(".search-result-card");
    assert.ok((await cards.count()) > 1);
    assert.ok((await cards.first().getAttribute("href")).startsWith("/"));
    const cardMetrics = await cards.evaluateAll((nodes) =>
      nodes.map((node) => ({
        width: node.getBoundingClientRect().width,
        artWidth: node.querySelector(".dxl-art").getBoundingClientRect().width,
        bodyWidth: node.querySelector(".search-result-body").getBoundingClientRect().width,
        titleSize: Number.parseFloat(
          getComputedStyle(node.querySelector(".search-result-title")).fontSize,
        ),
      })),
    );
    assert.ok(
      cardMetrics.every(
        (card) => card.artWidth >= 70 && card.bodyWidth > 150 && card.titleSize >= 16,
      ),
    );
    assert.ok(
      Math.max(...cardMetrics.map((card) => card.width)) -
        Math.min(...cardMetrics.map((card) => card.width)) <
        2,
      "the final result does not grow larger than earlier results",
    );
    const firstResultTop = await cards.first().evaluate((node) => node.getBoundingClientRect().top);
    assert.ok(
      firstResultTop < 720,
      "searched results begin above the fold on phones, tablets and desktop",
    );
    await overflow(page);
    await page.screenshot({ path: `${out}/${width}-find.png` });
    await cards.first().scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${out}/${width}-records.png` });

    await input.fill("zzzzzzzzzzzzzzzz");
    await page.locator(".search-empty").waitFor();
    await overflow(page);
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollHeight < innerHeight * 6),
      "a single empty classification does not expand the page",
    );
    await page
      .locator(".search-empty")
      .getByRole("button", { name: "検索語を消す", exact: true })
      .click();
    assert.equal(await input.inputValue(), "");
    await page.locator(".search-section-nav").waitFor();

    await ready(page, "/search?q=ゼウス&category=riders");
    const selectedEmptyCategory = page.locator('.search-ring button[aria-pressed="true"]');
    assert.match(await selectedEmptyCategory.textContent(), /ライダー/);
    assert.equal(
      Number(await selectedEmptyCategory.locator("span").textContent()),
      0,
      "an empty selected category remains visible and recoverable",
    );
    await page
      .locator(".search-empty")
      .getByRole("button", { name: /すべての分類で探す/ })
      .click();
    await page.locator(".search-result-card").first().waitFor();

    await ready(page, "/library");
    const libraryMenu = await page.locator(".library-topbar .side-panel-trigger").boundingBox();
    assert.ok(
      libraryMenu.x >= 0 && libraryMenu.x + libraryMenu.width <= width + 1,
      "the library menu fits in the viewport beside the brand",
    );
    await overflow(page);
    await page.keyboard.press("Control+k");
    const dialog = page.locator("dialog.quick-search[open]");
    await dialog.waitFor();
    const quickInput = dialog.getByRole("combobox");
    await page.screenshot({ path: `${out}/${width}-quick-browse.png` });
    await quickInput.fill("ゼウス");
    await dialog.locator(".quick-search-option.is-record").first().waitFor();
    const quickRecords = dialog.locator(".quick-search-option.is-record");
    assert.equal(await dialog.locator(".quick-search-art").count(), await quickRecords.count());
    assert.ok(
      (await dialog.locator(".quick-search-option-place").allTextContents()).some((label) =>
        label.includes("六詠資料"),
      ),
      "quick results identify their destination",
    );
    await quickInput.press("ArrowDown");
    const activeId = await quickInput.getAttribute("aria-activedescendant");
    assert.ok(activeId);
    assert.equal(await page.locator(`[id="${activeId}"]`).getAttribute("aria-selected"), "true");
    assert.equal(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth), true);
    await page.screenshot({ path: `${out}/${width}-quick-find.png` });
    await quickInput.press("Escape");
    assert.equal(await quickInput.inputValue(), "");
    // A result in the last sentence of a chapter used to leave the matching
    // word outside the two visible lines, even though a mark existed in DOM.
    await quickInput.fill("CASE 05 クリティカルクルセイド");
    const excerpt = dialog.locator('[data-record-id="dream-case-5"] .quick-search-option-snippet');
    const mark = excerpt.locator("mark").filter({ hasText: "クリティカルクルセイド" });
    await mark.waitFor();
    assert.ok(await mark.evaluate((element) => {
      const box = element.parentElement.getBoundingClientRect();
      const rects = [...element.getClientRects()].filter((rect) => rect.width && rect.height);
      return rects.length > 0 && rects.every((rect) =>
        rect.top >= box.top - 2 && rect.bottom <= box.bottom + 2 &&
        rect.left >= box.left - 2 && rect.right <= box.right + 2,
      );
    }), "the full matching phrase fits in the quick preview");
    await quickInput.press("Escape");
    assert.equal(await quickInput.inputValue(), "");
    await quickInput.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    assert.deepEqual(errors, []);
    report.push({ width, firstResultTop, cardMetrics, errors });
    console.log(
      `PASS ${engine}/${width}: browse, jump focus, category counts, query, no-hit, quick search`,
    );
    await page.close();
  }
  // A direct URL and reduced motion both bypass the opening scale that used to
  // leave the reader four paragraphs above a deep, cross-route search hit.
  const reader = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    reducedMotion: "no-preference",
  });
  await ready(reader, "/search?q=" + encodeURIComponent("クリティカルクルセイド"));
  const passage = "dream-case-5-paragraph-46";
  await reader.locator(`.search-result-card[href="/dream-chapter#${passage}"]`).tap();
  await reader.waitForURL(`**/dream-chapter#${passage}`);
  await reader.waitForFunction((id) => {
    const root = document.documentElement;
    const target = document.getElementById(id);
    return target?.closest("details")?.open &&
      !root.matches("[data-loading],[data-route-cover],[data-route-scroll-settling]") &&
      !target.closest(".dream-story-case-body").getAnimations().some((a) => a.playState === "running");
  }, passage);
  await reader.evaluate(() => document.fonts.ready);
  const at = await reader.locator("#" + passage).evaluate((node) => ({
    top: node.getBoundingClientRect().top,
    expected: parseFloat(getComputedStyle(node).scrollMarginTop),
    bar: document.querySelector(".dream-chapter-nav").getBoundingClientRect().bottom,
  }));
  assert.ok(at.top >= at.bar && Math.abs(at.top - at.expected) <= 6, JSON.stringify(at));
  const wayBack = reader.locator(".record-return-navigation");
  await wayBack.waitFor();
  const controls = await reader.locator(
    ".record-return-navigation :is(a, button), .dream-site-header .side-panel-trigger, .dream-back-link",
  ).evaluateAll((items) => items.map((item) => {
    const box = item.getBoundingClientRect();
    return {
      name: item.getAttribute("aria-label") || item.innerText,
      hit: item.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)),
      size: Math.min(box.width, box.height),
      below: box.bottom <= document.querySelector(".dream-chapter-nav").getBoundingClientRect().top + 1,
    };
  }));
  assert.ok(controls.length >= 3 && controls.every((c) => c.hit && c.size >= 44 && c.below),
    JSON.stringify(controls));
  await wayBack.locator("a").tap();
  await reader.waitForURL((url) => url.pathname === "/search" &&
    url.searchParams.get("q") === "クリティカルクルセイド");
  await reader.locator(`.search-result-card[href="/dream-chapter#${passage}"]`).waitFor();
  console.log(`PASS ${engine}: deep Dream result lands clear of the bar (${at.top}px)`);
  await reader.close();

  const blankBrowse = await browser.newPage({ reducedMotion: "reduce" });
  await blankBrowse.addInitScript(() => {
    if (localStorage.getItem("dw-search-recent-v1") === null) {
      localStorage.setItem("dw-search-recent-v1", JSON.stringify(["既存の検索"]));
    }
  });
  await ready(blankBrowse, "/search?category=world&shown=48");
  const blankField = blankBrowse.locator("#record-query");
  await blankField.fill(" 　");
  await blankField.press("Enter");
  await blankBrowse.waitForFunction(() => document.activeElement?.id === "record-results-heading");
  assert.deepEqual(
    await blankBrowse.evaluate(() => JSON.parse(localStorage.getItem("dw-search-recent-v1"))),
    ["既存の検索"],
    "submitting only spaces leaves recent searches intact",
  );
  await blankBrowse.locator('.search-result-card[href="/world#world-column-01"]').click();
  await blankBrowse.waitForURL("**/world#world-column-01");
  await blankBrowse.goBack({ waitUntil: "commit" });
  await blankBrowse.waitForURL((url) => url.pathname === "/search");
  const browseParams = new URL(blankBrowse.url()).searchParams;
  assert.equal(browseParams.has("q"), false, "Back lands on the index with no search term");
  assert.equal(browseParams.get("category"), "world");
  assert.equal(browseParams.get("shown"), "48");
  await blankBrowse.locator(".search-result-card").nth(47).waitFor({ state: "attached" });
  await blankBrowse.close();
  console.log(`PASS ${engine}: blank search and Back preserve the expanded index and recent searches`);

  const landscape = await browser.newPage({
    viewport: { width: 667, height: 375 },
    reducedMotion: "reduce",
  });
  await ready(landscape, "/search?q=zzzzzzzzzzzzzzzz");
  await landscape
    .locator(".search-empty")
    .getByRole("button", { name: "検索語を消す", exact: true })
    .click();
  await landscape.waitForFunction(() => {
    const field = document.getElementById("record-query");
    const bar = document.querySelector(".search-topbar");
    if (!field || !bar || field !== document.activeElement || field.value !== "") return false;
    const box = field.getBoundingClientRect();
    return box.top >= bar.getBoundingClientRect().bottom - 1 && box.bottom <= innerHeight;
  });
  await overflow(landscape);
  await landscape.screenshot({ path: `${out}/667-landscape-after-clear.png` });
  await landscape.close();
  console.log(`PASS ${engine}/667×375: clearing an empty search returns to the visible field`);

  // A tap near the right edge of 世界・用語 used to activate the floating
  // button while it waited for the page entrance to settle. Use a physical
  // coordinate so Playwright cannot retry until the obstruction has moved.
  const touch = await browser.newPage({
    viewport: { width: 844, height: 390 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 3,
    reducedMotion: "no-preference",
  });
  await ready(touch, "/search");
  await touch.locator(".zeus-button").waitFor();
  const query = touch.locator("#record-query");
  await query.evaluate((field) => field.scrollIntoView({ block: "center", behavior: "instant" }));
  await query.tap();
  await query.fill("zeus");
  const world = touch.locator('.search-ring.is-compact [data-category-id="world"]');
  await world.waitFor();
  await touch.waitForTimeout(550);
  const point = await world.evaluate((button) => {
    const rect = button.getBoundingClientRect();
    const x = Math.round(rect.right - 8);
    const y = Math.round(rect.bottom - 9);
    return { x, y, reachable: button.contains(document.elementFromPoint(x, y)) };
  });
  assert.ok(point.reachable, "the world filter accepts a tap near its outside edge");
  await touch.touchscreen.tap(point.x, point.y);
  await touch.waitForURL((url) =>
    url.pathname === "/search" && url.searchParams.get("q") === "zeus" &&
    url.searchParams.get("category") === "world",
  );
  assert.equal(await world.getAttribute("aria-pressed"), "true");
  await overflow(touch);
  await touch.close();
  report.push({ width: 844, height: 390, worldFilter: point });
  console.log(`PASS ${engine}/844×390: a single tap filters the compact ring`);

  for (const mode of engine === "chromium" ? ["economy", "forced-colors"] : ["economy"]) {
    const page = await browser.newPage({
      viewport: { width: 320, height: 568 },
      reducedMotion: "reduce",
      ...(mode === "forced-colors" ? { forcedColors: "active" } : {}),
    });
    await ready(page, `/search?q=${encodeURIComponent("長".repeat(120))}`);
    if (mode === "economy")
      await page.evaluate(() =>
        document.documentElement.setAttribute("data-world-effects", "economy"),
      );
    await page.locator(".search-empty").waitFor();
    await overflow(page);
    assert.equal(
      await page
        .locator("#record-query")
        .evaluate((node) => Number.parseFloat(getComputedStyle(node).fontSize)),
      16,
    );
    await page.screenshot({ path: `${out}/320-${mode}-long-query.png` });
    await ready(page, "/library");
    if (mode === "economy")
      await page.evaluate(() =>
        document.documentElement.setAttribute("data-world-effects", "economy"),
      );
    await page.keyboard.press("Control+k");
    const dialog = page.locator("dialog.quick-search[open]");
    await dialog.waitFor();
    await dialog.getByRole("combobox").fill("ゼウス");
    await dialog.locator(".quick-search-option.is-record").first().waitFor();
    assert.equal(
      await dialog.locator(".quick-search-panel").evaluate((node) => {
        const box = node.getBoundingClientRect();
        return box.top >= 0 && box.bottom <= innerHeight && node.scrollWidth <= node.clientWidth;
      }),
      true,
      "the compact dialog fits a short phone in fallback rendering modes",
    );
    await page.screenshot({ path: `${out}/320-${mode}-quick.png` });
    report.push({ mode, width: 320, height: 568 });
    console.log(`PASS ${engine}/${mode}: long query, short viewport, readable input, dialog fit`);
    await page.close();
  }
} finally {
  await browser.close();
}
await writeFile(`${out}/report.json`, JSON.stringify({ base, engine, report }, null, 2) + "\n");
