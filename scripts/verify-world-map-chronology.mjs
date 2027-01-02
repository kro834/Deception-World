// BASE_URL=http://127.0.0.1:8586 BROWSER=chrome|webkit node scripts/verify-world-map-chronology.mjs
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { chromium, webkit } from "playwright";
import { localEnvironment, localUrl } from "./harness/runtime.mjs";

const base = new URL(localUrl(process.env.BASE_URL ?? "http://127.0.0.1:8586"));
const engine = process.env.BROWSER === "webkit" ? webkit : chromium;
const dimensions = (process.env.WM_VIEWPORTS ?? "320x640,390x844,740x390,768x1024,1194x834,1440x900")
  .split(",").map((size) => size.split("x").map(Number));
const output = process.env.AUDIT_OUT;
const eraId = "era-main-ep-08-1";
const era = `#${eraId}`;
const timelineUrl = new URL("/world-map?view=timeline", base);
const fragmentUrl = new URL(era, timelineUrl);
const browser = await engine.launch({
  env: localEnvironment(),
  ...(engine === chromium ? { channel: process.env.PW_BROWSER_CHANNEL ?? "chrome" } : {}),
});
if (output) await mkdir(output, { recursive: true });

async function ready(page) {
  await page.waitForFunction(() => {
    const input = document.querySelector(".wm-search input");
    return input && Object.keys(input).some((key) => key.startsWith("__reactProps"));
  });
  await page.evaluate(() => document.fonts.ready);
}

async function checkPresetHistory(page) {
  await page.goto(new URL("/world-map?q=EP06&kind=event", base).href, { waitUntil: "domcontentloaded" });
  await ready(page);
  const preset = page.locator(".wm-chrono-presets > button").last();
  const selected = () => page.locator("#wm-selected-record h2").textContent();
  for (const view of ["map", "list"]) {
    if (view === "list") await page.locator('.wm-display-mode button[value="list"]').press("Enter");
    const workspace = page.locator(`.wm-workspace[data-view="${view}"]`);
    await workspace.waitFor();
    const origin = page.url();
    const record = await selected();
    const back = async () => {
      await page.goBack();
      await page.waitForURL(origin);
      await workspace.waitFor();
      assert.ok(await preset.evaluate((el) => document.activeElement === el), `Back to ${view} preset`);
      assert.equal(await page.locator(era).count(), 0);
      assert.equal(await selected(), record);
      assert.equal(await page.locator(".wm-search input").inputValue(), "EP06");
      assert.equal(await page.locator('.wm-filters button[value="event"]').getAttribute("aria-pressed"), "true");
    };
    await preset.press("Enter");
    await page.waitForFunction((id) => document.activeElement?.id === id, eraId);
    await snapshot(page);
    const destination = page.url();
    await back();
    await page.goForward();
    await page.waitForURL(destination);
    await page.locator(era).waitFor();
    assert.equal(await page.evaluate(() => document.activeElement?.id), eraId, `Forward from ${view}`);
    await back();
  }
}

async function snapshot(page, target = era) {
  // Wait for layout and scroll restoration to stop moving across successive paints.
  return page.evaluate(async (target) => {
    const top = (selector) => document.querySelector(selector).getBoundingClientRect().top;
    const bottom = (selector) => document.querySelector(selector).getBoundingClientRect().bottom;
    let previous = "";
    let stable = 0;
    for (let attempt = 0; attempt < 90; attempt += 1) {
      await new Promise(requestAnimationFrame);
      const state = [
        scrollY,
        document.querySelector(".wm-timeline").scrollTop,
        top(target),
        bottom(`${target} > h3`),
        bottom(".wm-tools"),
        top(`${target} a.is-episode-direct`),
      ];
      const key = state.join(",");
      stable = key === previous && !document.documentElement.dataset.routeScrollSettling
        ? stable + 1
        : 0;
      if (stable >= 5) return state;
      previous = key;
    }
    throw new Error("chronology scroll metrics failed to settle");
  }, target);
}

function checkArrival([scroll, innerScroll, eraTop, headingBottom, toolsBottom], height) {
  assert.ok(scroll > 0 && toolsBottom <= 0, "the toolbar scrolls out with the page");
  assert.equal(innerScroll, 0, "the chronology does not independently scroll");
  assert.ok(eraTop >= 0 && eraTop < 96 && headingBottom <= height, "the complete era heading lands onscreen");
}

// The links are part of the long, single-scroller view. Keep the desktop
// chronology, the era titles and the existing source links independent.
async function checkEraIndex(page, desktop) {
  const links = await page.locator(".wm-timeline-era").evaluateAll((cards) =>
    cards.map((card) => {
      const link = card.querySelector(".wm-timeline-up");
      if (!link) return null;
      const { width, height } = link.getBoundingClientRect();
      return { width, height, href: link.getAttribute("href"), fits: link.scrollWidth <= link.clientWidth };
    }),
  );
  assert.equal(links[0], null, "the index itself precedes the first card");
  for (const box of links.slice(1)) {
    assert.equal(box?.href, "#wm-timeline-title");
    if (desktop) assert.equal(box.width + box.height, 0);
    else assert.ok(box.width >= 44 && box.height >= 44 && box.fits, JSON.stringify(box));
  }
}

async function revisitEraIndex(page, keyboard) {
  const link = page.locator(era + " .wm-timeline-up");
  const before = await snapshot(page);
  const selected = () => page.locator("#wm-selected-record h2").textContent();
  const record = await selected();
  assert(await link.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
  }), "the return link is not covered");
  const contents = new URL("#wm-timeline-title", timelineUrl);
  await Promise.all([
    page.waitForURL(contents.href),
    keyboard ? link.press("Enter") : link.tap(),
  ]);
  await page.waitForFunction(() => {
    const index = document.getElementById("wm-timeline-title");
    const box = index?.getBoundingClientRect();
    const first = document.querySelector(".wm-timeline-nav a")?.getBoundingClientRect();
    return box && box.top >= -1 && box.bottom <= innerHeight && first && first.bottom <= innerHeight;
  });
  await snapshot(page);
  assert.equal(await selected(), record);
  if (keyboard)
    assert.equal(await page.evaluate(() => document.activeElement?.id), "wm-timeline-title");
  await page.goBack();
  await page.waitForURL(fragmentUrl.href);
  await ready(page);
  const back = await snapshot(page);
  assert.equal(await selected(), record);
  assert.ok(Math.abs(back[0] - before[0]) <= 2, "Back recovers the same episode position");
  assert.ok(Math.abs(back[2] - before[2]) <= 2, "Back recovers the same heading");
  assert.equal(back[1], 0);
}

// Exercise real font metrics at small widths. Doubling heading size here
// isolates line wrapping from changes to the viewport or browser zoom.
async function checkHeadingFit(page) {
  const readings = await page.locator('.wm-timeline-era[data-accent="continuation"] > h3')
    .evaluateAll((titles) => titles.flatMap((title) => {
      const original = title.getAttribute("style");
      const base = parseFloat(getComputedStyle(title).fontSize);
      try {
        return [1, 1.5, 2].map((scale) => {
          title.style.setProperty("font-size", base * scale + "px", "important");
          const css = getComputedStyle(title);
          const font = parseFloat(css.fontSize);
          const rect = title.getBoundingClientRect();
          const range = document.createRange();
          const walker = document.createTreeWalker(title, NodeFilter.SHOW_TEXT);
          const lines = [];
          let outside = title.scrollWidth > title.clientWidth;
          for (let node; (node = walker.nextNode());) {
            for (let i = 0; i < node.length; i++) {
              const letter = node.data[i];
              if (letter === "\u200b") continue;
              range.setStart(node, i);
              range.setEnd(node, i + 1);
              const glyph = range.getBoundingClientRect();
              if (!glyph.width || !glyph.height) continue;
              if (glyph.left < rect.left - 1 || glyph.right > rect.right + 1) outside = true;
              // Fallback Japanese and Latin faces can have different ascents.
              if (!lines.length || Math.abs(lines.at(-1).top - glyph.top) > font * 0.5)
                lines.push({ top: glyph.top, text: "" });
              lines.at(-1).text += letter;
            }
          }
          return {
            title: title.parentElement.id, scale, font, base, outside,
            lines: lines.map((line) => line.text.trim()),
          };
        });
      } finally {
        if (original === null) title.removeAttribute("style");
        else title.setAttribute("style", original);
      }
    }));
  assert.equal(readings.length, 9); // EP6, EP7, EP8-1 at all three text sizes.
  for (const sample of readings) {
    const note = JSON.stringify(sample);
    assert.ok(Math.abs(sample.font - sample.scale * sample.base) < 0.1, note);
    assert.equal(sample.outside, false, note);
    assert.ok(sample.lines.length > 0, note);
    for (const line of sample.lines) {
      assert.doesNotMatch(line, /^[・：』、。]|『$/u, note);
      assert.ok(line.replace(/[『』：・\s]/gu, "").length >= 2, note);
    }
    if (sample.title === "era-main-ep-07" || sample.title === eraId)
      assert.ok(sample.lines.some((line) => line.includes("地下要塞")), note);
  }
}

async function checkLabels(page) {
  const cards = await page.locator(".wm-timeline-era").evaluateAll((elements) =>
    elements.map((element) => ({
      order: element.querySelector(".wm-timeline-order")?.textContent,
      period: element.querySelector(".wm-timeline-period")?.textContent,
      kicker: element.querySelector(".wm-timeline-kicker")?.textContent,
      titles: [...element.querySelectorAll(":scope > h3")].map((title) =>
        title.textContent.replace(/\u200b/g, ""),
      ),
    })),
  );
  assert.deepEqual(cards.map(({ order }) => order), [
    "ERA 01", "ERA 02", "ERA 03", "ERA 04", "ERA 05", "ERA 06", "ERA 07", "ERA 08", "ERA 09",
  ]);
  assert.deepEqual(cards.slice(0, 4).map(({ period, kicker }) => [period, kicker]), [
    ["神話・創世期", "MYTHOS / GENESIS OF ISAKU"],
    ["旧大戦・創設史", "OLD WAR / SOL ALAIN & ANTI-AUTHORITY"],
    ["本編1年前", "1 YEAR PRIOR / RESIST DESPAIR."],
    ["空白期間（本編開始前）", "INTERLUDE / AZATO INCIDENT & VINCULUM"],
  ]);
  assert.ok(cards.slice(4).every(({ period, kicker }) => !period && !kicker));
  assert.deepEqual(cards.map(({ titles }) => titles), [
    ["神話・『イサク』創世＆五頭の犬"],
    ["大戦・ソル"],
    ["ドリームチャプター Case 0〜6『Resist Despair.』"],
    ["空白期間：アザト事変＆ヴィンクルム覚醒"],
    ["本編EP1〜EP4：六詠介入・レルムズ動乱・天守閣決戦"],
    ["EP5『来訪』全戦線"],
    ["続章 EP6『REXONANCE』：ストーンヘンジ・赤い血の海"],
    ["続章 EP7『RAGNAROK』：赤い血の海・死者の研究室・南極の地下要塞・光の間・潮見坂"],
    ["最新 EP8-1『呪詛 Serenade』：南極の地下要塞・光の間・夢の研究室"],
  ]);
  // Inline layout boxes must not add spaces inside names for assistive technology.
  for (const { titles: [name] } of cards.slice(-3)) {
    const heading = page.getByRole("heading", { level: 3, name, exact: true });
    assert.equal(await heading.count(), 1, name);
  }
}

try {
  console.log(JSON.stringify({ browser: browser.version(), base: base.href }));
  for (const [width, height] of dimensions) {
    const desktop = width >= 1280;
    const context = await browser.newContext({
      viewport: { width, height },
      hasTouch: !desktop,
      isMobile: !desktop,
      reducedMotion: "reduce",
      serviceWorkers: "block",
    });
    await context.routeWebSocket("**/*", (socket) => socket.close());
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await context.route("**/*", (route) => {
      const request = route.request();
      const url = new URL(request.url());
      return url.origin === base.origin && !/^\/(?:api|_serverFn|__server)\b/.test(url.pathname) &&
        ["GET", "HEAD"].includes(request.method()) ? route.continue() : route.abort();
    });
    try {
      await page.goto(fragmentUrl.href, { waitUntil: "domcontentloaded" });
      await ready(page);
      const cold = await snapshot(page);
      const tools = await page.locator(".wm-chrono-presets > button").evaluateAll((buttons) =>
        buttons.map((button) => {
          const { width, height, top } = button.getBoundingClientRect();
          return { width, height, top };
        }),
      );
      const hasOverflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
      if (output) await page.screenshot({ path: join(output, `map-${width}x${height}-anchor.png`) });
      console.log(JSON.stringify({ width, height, cold, tools, hasOverflow }));
      if (desktop)
        assert.ok(cold[1] > 0 && cold[2] >= 0 && cold[3] <= height, "desktop preserves its split view");
      else checkArrival(cold, height);
      await checkLabels(page);
      if (width <= 390) await checkHeadingFit(page);
      await checkEraIndex(page, desktop);
      assert.equal(hasOverflow, false);
      assert.equal(tools.length, 9);
      assert.ok(tools.every((button) => button.width >= 44 && button.height >= 44));
      if (width <= 650) assert.equal(tools[6].top, tools[7].top);
      if (width >= 651 && !desktop) {
        const detail = await page.locator("#wm-selected-record h2").boundingBox();
        assert.ok(detail && detail.y >= 0 && detail.y + detail.height <= height);
      }
      if (width === 390 || width === 1194) await revisitEraIndex(page, width === 1194);
      if (width === 1194) {
        const record = page.locator(`${era} .wm-timeline-node`).first();
        await record.press("Enter");
        await page.waitForFunction(() => document.activeElement?.id === "wm-selected-record");
        await page.locator("#wm-selected-record .wm-index-return").press("Enter");
        assert.ok(await record.evaluate((button) => document.activeElement === button));
        await page.locator(".wm-header .side-panel-trigger").press("Enter");
        await page.waitForFunction(() =>
          document.documentElement.hasAttribute("data-side-menu-open") &&
          getComputedStyle(document.body).overflowY === "hidden",
        );
        await page.locator(".side-panel-close").press("Escape");
        await page.waitForFunction(() =>
          !document.documentElement.hasAttribute("data-side-menu-open") &&
          getComputedStyle(document.body).overflowY === "visible",
        );
      }

      if (output && (width === 320 || width === 1440)) {
        for (const fragment of ["era-main-ep-06", "era-main-ep-07", "era-myth-isaku"]) {
          await page.goto(new URL(`#${fragment}`, timelineUrl).href, { waitUntil: "domcontentloaded" });
          await ready(page);
          await page.locator(`#${fragment} > h3`).scrollIntoViewIfNeeded();
          await page.screenshot({ path: join(output, `map-${width}x${height}-${fragment}.png`) });
        }
      }
      if (width === 1440) await checkPresetHistory(page);
      assert.deepEqual(errors, [], `no uncaught error on the ${width}×${height} chronology`);
      if (width !== 390) continue;
      const link = page.locator(`${era} a.is-episode-direct`);
      await link.scrollIntoViewIfNeeded();
      const before = await snapshot(page);
      await Promise.all([page.waitForURL("**/world/ep/08-1"), link.click()]);
      await page.goBack();
      await page.waitForURL(fragmentUrl.href);
      await ready(page);
      const back = await snapshot(page);
      if (output) await page.screenshot({ path: join(output, "map-390-back.png") });
      console.log(JSON.stringify({ width, before, back }));
      assert.ok(Math.abs(before[0] - back[0]) <= 8, "Back restores the document reading position");
      assert.ok(Math.abs(before[5] - back[5]) <= 8, "Back restores the same source link to view");
      assert.equal(back[1], 0, "Back keeps a single chronology scroller");

      const filtered = new URL(timelineUrl);
      filtered.searchParams.set("q", "RAGNAROK");
      filtered.searchParams.set("kind", "event");
      await page.goto(filtered.href, { waitUntil: "domcontentloaded" });
      await ready(page);
      const preset = page.locator(".wm-chrono-presets > button").last();
      await preset.press("Enter");
      await page.waitForFunction((id) => document.activeElement?.id === id, eraId);
      const jump = await snapshot(page);
      checkArrival(jump, height);
      await page.goBack();
      await page.waitForURL(filtered.href);
      assert.equal(await page.locator(".wm-search input").inputValue(), "RAGNAROK");
      assert.equal(await page.locator('.wm-filters button[value="event"]').getAttribute("aria-pressed"), "true");
      await checkPresetHistory(page);
      assert.deepEqual(errors, [], "fragment arrival and Back produce no uncaught errors");
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}
