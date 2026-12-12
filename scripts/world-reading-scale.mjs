import assert from "node:assert/strict";

const routes = [
  {
    path: "/world#story",
    prose: '#story .story-copy > p[data-text-reveal="copy"]',
    extras: "#story .story-heading h2, #story .story-lead-sequel",
    link: '.world-story-navigation .ws-contents a[href="#story"]',
  },
  {
    path: "/world/ep/05#ep-story",
    prose: "#ep-story .ep-prose > p",
    extras: ".ep-story-more > summary",
  },
  ...["/characters/yoake-mamori", "/riders/saga"].map((path, i) => ({
    path: path + "#dossier-index",
    prose: "#dossier-index .manager-copy-body > p",
    extras: "#dossier-index .manager-copy-heading h2, .dossier-contents-copy b",
    link: `.dossier-contents a[href="#character-section-${i ? "03" : "05"}"]`,
  })),
];

async function settle(page) {
  await page.evaluate(async () => {
    // Flush layout before waiting for fonts, then allow ResizeObserver and the
    // reading fitter to measure, write and lay out again without a resize.
    document.body.getBoundingClientRect();
    await document.fonts.ready;
    for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
  });
}

async function activate(page, selector, keyboard) {
  const control = page.locator(selector);
  await control.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
  await settle(page);
  await control.click({ trial: true, timeout: 4000 });
  if (keyboard) await control.press("Enter");
  else await control.click();
}

async function interact(page, route, keyboard) {
  if (!route.link) {
    const toggle = ".ep-story-more > summary";
    if (await page.locator(".ep-story-more[open]").count()) await activate(page, toggle, false);
    assert.equal(await page.locator(".ep-story-more[open]").count(), 0);
    await activate(page, toggle, keyboard);
    await page.locator(".ep-story-more[open] .ep-prose > p").first().waitFor();
    if (keyboard)
      assert.ok(await page.locator(toggle).evaluate((el) => el === document.activeElement));
    return;
  }
  const summary = "details.dossier-chapter-index > summary";
  if (await page.locator(summary).count()) {
    if (await page.locator("details.dossier-chapter-index[open]").count())
      await activate(page, summary, false);
    await activate(page, summary, keyboard);
  }
  const hash = await page.locator(route.link).getAttribute("href");
  await activate(page, route.link, keyboard);
  await page.waitForFunction(
    (id) => {
      const target = document.querySelector(id);
      const top = target.getBoundingClientRect().top;
      return location.hash === id && top >= -1 && top < innerHeight * 0.6;
    },
    hash,
    { timeout: 5000 },
  );
  if (keyboard && hash.startsWith("#character-section-")) {
    await page.locator(hash + ":focus").waitFor({ timeout: 4000 });
  }
}

function inspect({ prose, extras }) {
  const problems = [];
  const paragraphs = [...document.querySelectorAll(prose)];
  const columns = [...paragraphs];
  for (const selector of extras.split(", ")) {
    const matches = document.querySelectorAll(selector);
    if (!matches.length) problems.push("missing " + selector);
    columns.push(...matches);
  }
  const viewport = document.documentElement.clientWidth;
  const slack = 1.5;
  const wrapped = [];
  let names = 0;

  if (document.documentElement.scrollWidth > viewport + 1) problems.push("page overflow");
  for (const block of columns) {
    const box = block.getBoundingClientRect();
    const label = block.textContent.trim().slice(0, 22);
    const fail = (why) => problems.push(`${label}: ${why}`);
    if (!box.width || !box.height) fail("missing text");
    if (block.scrollWidth > block.clientWidth + 1) fail("local overflow");
    // An outer overflow:clip can hide text even when the page width is correct.
    let left = Math.max(0, box.left),
      right = Math.min(viewport, box.right);
    // Inline links can extend the hit area beyond the last line. Only a
    // clipping ancestor actually cuts off the glyphs in the vertical axis.
    let top = -Infinity,
      bottom = Infinity;
    for (let el = block; el && el !== document.body; el = el.parentElement) {
      const css = getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      if (css.overflowX !== "visible") {
        left = Math.max(left, rect.left);
        right = Math.min(right, rect.right);
      }
      if (["clip", "hidden"].includes(css.overflowY)) {
        top = Math.max(top, rect.top);
        bottom = Math.min(bottom, rect.bottom);
      }
    }
    const style = getComputedStyle(block);
    const room = block.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    const units = new Map();
    let fragments = 0;
    for (let text = walker.nextNode(); text; text = walker.nextNode()) {
      // RevealText paints the aria-hidden copy, not the screen-reader copy.
      if (!text.data.trim() || text.parentElement.closest(".visually-hidden, svg")) continue;
      range.selectNodeContents(text);
      const unit = text.parentElement.closest("dw-u");
      for (const r of range.getClientRects()) {
        if (!r.width || !r.height) continue;
        fragments++;
        if (
          r.left < left - slack ||
          r.right > right + slack ||
          r.top < top - slack ||
          r.bottom > bottom + slack
        )
          fail(
            `clipped ${text.data.slice(0, 10)} (${[r.left - left, right - r.right, Number.isFinite(top) ? r.top - top : 0, Number.isFinite(bottom) ? bottom - r.bottom : 0].map(Math.round)})`,
          );
        if (unit) {
          if (!units.has(unit)) units.set(unit, []);
          units.get(unit).push(r);
        }
      }
    }
    if (!fragments) fail("no rendered fragments");
    for (const [unit, rects] of units) {
      names++;
      if (rects.every((r) => Math.abs(r.top - rects[0].top) < rects[0].height / 2)) continue;
      wrapped.push(unit.textContent);
      const width = rects.reduce((sum, r) => sum + r.width, 0);
      // Allow emergency breaks only if the name (plus adjacent kinsoku
      // punctuation) cannot fit a whole line.
      const em = parseFloat(getComputedStyle(unit).fontSize);
      if (width + 2 * em < room - slack || !unit.matches("[data-dw-fit],[data-reading-wrap]"))
        fail(`split name ${unit.textContent}`);
    }
  }
  const fonts = columns.map((el) => parseFloat(getComputedStyle(el).fontSize));
  return { paragraphs: paragraphs.length, names, wrapped, problems, fonts };
}

export async function verifyReadingScale(browser, base, waitForEpisode) {
  const failures = [];
  for (const width of [320, 768, 1440]) {
    for (const route of routes) {
      const page = await browser.newPage({
        viewport: { width, height: 820 },
        reducedMotion: "reduce",
      });
      const label = `${browser.browserType().name()} ${width}px ${route.path}`;
      let key = label;
      page.setDefaultTimeout(20000);
      page.on("pageerror", (error) => failures.push(`${key}: ${error.message}`));
      try {
        await page.goto(new URL(route.path, base).href, { waitUntil: "domcontentloaded" });
        if (!route.link) await waitForEpisode(page, "05");
        const prose = page.locator(route.prose);
        await prose.first().waitFor();
        await page.waitForFunction(() => !document.documentElement.hasAttribute("data-loading"));
        let baseline, order;
        for (const percent of [100, 150, 200, 100]) {
          key = `${label} ${percent}%`;
          await page.evaluate((value) => {
            document.documentElement.style.fontSize = value === 100 ? "" : value + "%";
          }, percent);
          await settle(page);
          await interact(page, route, percent === 150);
          await settle(page);
          const result = await page.evaluate(inspect, route);
          const snapshot = await Promise.all((await prose.all()).map((p) => p.ariaSnapshot()));
          baseline ??= result;
          order ??= snapshot;
          console.log(key, JSON.stringify({ ...result, fonts: [...new Set(result.fonts)] }));
          if (result.problems.length)
            failures.push(`${key}: ${result.problems.slice(0, 3).join(", ")}`);
          assert.ok(result.names > 0 && result.paragraphs > 0, key);
          assert.equal(result.fonts.length, baseline.fonts.length, key + " reading blocks");
          for (const [i, size] of baseline.fonts.entries()) {
            const expected = (size * percent) / 100;
            if (Math.abs(result.fonts[i] - expected) >= 0.5) {
              failures.push(key + " expected " + expected + "px, got " + result.fonts[i] + "px");
              break;
            }
          }
          assert.equal(result.names, baseline.names, key + " protected names");
          if (percent === 100)
            assert.deepEqual(result.wrapped, baseline.wrapped, key + " wrapping after reset");
          assert.deepEqual(snapshot, order, key + " reading order");
        }
      } catch (error) {
        failures.push(key + " " + error.stack.slice(0, 550));
      } finally {
        await page.close();
      }
    }
  }
  assert.deepEqual(failures, [], "World text resizing");
}
