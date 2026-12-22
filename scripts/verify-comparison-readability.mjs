import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
// 2026-11-23: the menu is an orbital dial; a row is shown once its region is chosen.
import { showMenuRow } from "./verify-menu-region.mjs";

const engine = process.env.PW_ENGINE === "webkit" ? webkit : chromium;
const browser = await engine.launch(engine === chromium ? { channel: "chrome" } : {});
const base = process.env.BASE_URL || "http://localhost:8082";

async function ready(page) {
  await page.waitForFunction(
    () =>
      document.documentElement.dataset.scrollMotionReady === "true" &&
      !document.documentElement.hasAttribute("data-route-scroll-settling"),
  );
}

async function checkNotices(page, width) {
  await page.goto(base + "/world");
  await ready(page);
  await page.locator(".side-panel-trigger").click();
  await showMenuRow(page, ".side-panel-announcement-trigger");
  await page.locator(".side-panel-announcement-trigger").click();
  const dialog = page.locator("#site-announcement-dialog[open]");
  await dialog.waitFor();
  const cards = await dialog.locator(".site-announcement-list-copy").evaluateAll((nodes) =>
    nodes.map((node) => {
      const title = node.querySelector("b");
      const date = node.querySelector("time");
      const visual = node.parentElement
        .querySelector(".site-announcement-list-visual")
        .getBoundingClientRect();
      const copy = node.getBoundingClientRect();
      // The phone keeps the visual beside the copy; from 761px the notices are
      // a board of posters with the visual above it (chrome, 2026-10-21).
      return {
        clearOfImage: visual.right <= copy.left - 1 || visual.bottom <= copy.top - 1,
        titleClipped:
          title.scrollWidth > title.clientWidth + 1 || title.scrollHeight > title.clientHeight + 1,
        wraps: getComputedStyle(title).whiteSpace === "normal",
        titleFont: parseFloat(getComputedStyle(title).fontSize),
        dateFont: parseFloat(getComputedStyle(date).fontSize),
        dateVisible: date.getBoundingClientRect().height > 0,
      };
    }),
  );
  assert.ok(cards.length >= 3);
  for (const card of cards) {
    assert.ok(
      card.clearOfImage && card.wraps && !card.titleClipped && card.titleFont >= 16,
      JSON.stringify(card),
    );
    assert.ok(card.dateVisible && card.dateFont >= 11, JSON.stringify(card));
  }
  assert.ok(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth + 1));
  if (width >= 1180) {
    const pair = await dialog.locator(".site-announcement-list-item").evaluateAll((nodes) =>
      nodes.slice(0, 2).map((node) => ({
        top: node.getBoundingClientRect().top,
        height: node.getBoundingClientRect().height,
        textWidth: node.querySelector(".site-announcement-list-copy").clientWidth,
      })),
    );
    assert.ok(Math.abs(pair[0].top - pair[1].top) < 1);
    assert.ok(Math.abs(pair[0].height - pair[1].height) < 1, "two-column cards stay equal height");
    assert.ok(
      pair.every((card) => card.textWidth >= 220),
      "two-column titles retain reading room",
    );
  }
  await page.waitForTimeout(350);
  if (process.env.CAPTURE_DIR) {
    await page.screenshot({ path: `${process.env.CAPTURE_DIR}/notices-${width}.png` });
  }
  await dialog.locator(".site-announcement-close").click();
  await page.locator(".side-panel-close").click();
  assert.notEqual(
    await page.evaluate(() => getComputedStyle(document.documentElement).overflow),
    "hidden",
  );
  console.log(`PASS ${width}px notices: full titles, readable dates, close unlocks page`);
}

async function checkSpecialComparison(page, route, width) {
  await page.goto(base + route);
  await ready(page);
  const select = page.locator(".rxs-comparison-selector select");
  // Owner-requested button UI replaces Extreme's select; keep Rexonance's native-select and result pins.
  const usesButtons = route === "/extreme-saga";
  const group = page.locator(".exs-opponent-options");
  const buttons = group.locator("button[aria-pressed]");
  let options;
  if (usesButtons) {
    await group.evaluate((node) => node.scrollIntoView({ block: "center", behavior: "instant" }));
    assert.equal(await group.getAttribute("role"), "group");
    assert.equal(await group.getAttribute("aria-labelledby"), "exs-opponent-label");
    const choices = await buttons.evaluateAll((nodes) =>
      nodes.map((node) => ({
        name: node.querySelector("span")?.textContent.trim(),
        code: node.querySelector("small")?.textContent.trim(),
        unclipped: [node, ...node.querySelectorAll("span, small")].every(
          (part) =>
            part.scrollWidth <= part.clientWidth + 1 && part.scrollHeight <= part.clientHeight + 1,
        ),
        pressed: node.getAttribute("aria-pressed"),
      })),
    );
    assert.ok(choices.length >= 2, "all comparison opponents remain available");
    assert.equal(choices.filter((choice) => choice.pressed === "true").length, 1);
    for (const choice of choices)
      assert.ok(choice.name && choice.code && choice.unclipped, JSON.stringify(choice));
    options = choices.map((_, index) => index);
  } else {
    await select.evaluate((node) => node.scrollIntoView({ block: "center", behavior: "instant" }));
    options = await select
      .locator("option")
      .evaluateAll((nodes) => nodes.map((node) => node.value));
    assert.ok(
      await select.evaluate((node) => {
        const style = getComputedStyle(node);
        const context = document.createElement("canvas").getContext("2d");
        context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
        const available =
          node.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - 24;
        return [...node.options].every(
          (option) => context.measureText(option.text).width <= available,
        );
      }),
      "native comparison options fit",
    );
  }
  for (const baseline of options) {
    if (usesButtons) {
      await buttons.nth(baseline).click();
      await page.waitForFunction((index) => {
        const choices = [
          ...document.querySelectorAll(".exs-opponent-options button[aria-pressed]"),
        ];
        return (
          choices[index]?.getAttribute("aria-pressed") === "true" &&
          choices.filter((choice) => choice.getAttribute("aria-pressed") === "true").length === 1
        );
      }, baseline);
    } else await select.selectOption(baseline);
    await page.waitForTimeout(550);
    // Rexonance's comparison is a table since 2026-12-23: a row's value and
    // its ratio, set beside each other in shared columns. Extreme keeps cards.
    const table = await page.locator(".rxc-versus").count();
    const rows = await page.locator(table ? ".rxc-versus tbody tr" : ".rxs-comparison-metrics article header").evaluateAll((nodes) =>
      nodes.map((node) => {
        const table = node.localName === "tr";
        const actual = (table ? node.querySelector(".rxc-now strong") : node.firstElementChild).getBoundingClientRect();
        const ratio = (table ? node.querySelector(".rxc-ratio b") : node.lastElementChild).getBoundingClientRect();
        const bounds = node.getBoundingClientRect();
        if (table) {
          // Rows below the fold are still coming up on the scroll: the column
          // is read from the layout, which their rise never touches.
          const column = (row) => {
            const value = row.querySelector(".rxc-ratio b");
            let x = 0;
            for (let at = value; at && at.localName !== "table"; at = at.offsetParent) x += at.offsetLeft;
            return x;
          };
          return {
            overlap:
              actual.left < ratio.right - 1 &&
              actual.right > ratio.left + 1 &&
              actual.top < ratio.bottom - 1 &&
              actual.bottom > ratio.top + 1,
            inside: ratio.left >= bounds.left - 1 && ratio.right <= bounds.right + 1,
            aligned: Math.abs(column(node) - column(nodes[0])) <= 1,
            stacked: true,
          };
        }
        return {
          overlap:
            actual.left < ratio.right - 1 &&
            actual.right > ratio.left + 1 &&
            actual.top < ratio.bottom - 1 &&
            actual.bottom > ratio.top + 1,
          inside: ratio.left >= bounds.left - 1 && ratio.right <= bounds.right + 1,
          aligned: Math.abs(ratio.right - bounds.right) <= 1,
          stacked: ratio.top >= actual.bottom,
        };
      }),
    );
    assert.equal(rows.length, 4);
    for (const row of rows) {
      assert.ok(!row.overlap && row.inside && row.aligned, JSON.stringify(row));
      if (width <= 360) assert.ok(row.stacked);
    }
  }
  console.log(`PASS ${width}px ${route}: all comparison options and result alignment`);
}

async function checkArchive(page, kind, width) {
  await page.goto(`${base}/${kind}-form-archive-embedded.html`);
  const root = page.locator('[id$="saga-form-compare-ios"].saga-compare-section');
  await page.waitForFunction(
    () =>
      document.querySelector('[id$="saga-form-compare-ios"].saga-compare-section')?.dataset
        .catalogComparison === "ready",
  );
  await root.evaluate((node) => node.scrollIntoView({ block: "start", behavior: "instant" }));
  const a = root.locator(".compare-side-a .compare-native-select");
  const b = root.locator(".compare-side-b .compare-native-select");
  const values = await a.locator("option").evaluateAll((nodes) => nodes.map((node) => node.value));
  for (const pair of [
    [values[0], values[1]],
    [values[1], values[1]],
    [values.at(-1), values[0]],
  ]) {
    await a.selectOption(pair[0]);
    await b.selectOption(pair[1]);
    await page.waitForTimeout(350);
    const notes = root.locator(".compare-result-a11y");
    const noteCount = await notes.count();
    if (pair[0] === pair[1]) assert.ok(noteCount > 0, "same rated form exposes equal results");
    const rows = root.locator(".spec-item[data-compare-result]");
    assert.equal(noteCount, await rows.count(), "one accessible result per decorated row");
    if (noteCount > 0) {
      assert.ok((await rows.first().ariaSnapshot()).match(/(比較優位|比較相手が優位|同値)/));
      assert.ok(
        await notes.first().evaluate((node) => {
          const style = getComputedStyle(node);
          return (
            style.position === "absolute" &&
            parseFloat(style.width) <= 1 &&
            style.display !== "none" &&
            node.getAttribute("aria-hidden") !== "true"
          );
        }),
      );
    }
    const data = await root.locator(".compare-side").evaluateAll((sides) =>
      sides.map((side) => {
        const selected = side.querySelector(".compare-native-select").value;
        const card = [...side.querySelectorAll(".compare-form-card")].find(
          (node) => node.dataset.formId === selected,
        );
        return {
          rows: [...card.querySelectorAll(".spec-item")]
            .map((row) => ({
              order: row.style.order,
              top: row.getBoundingClientRect().top,
              height: row.getBoundingClientRect().height,
            }))
            .sort((a, b) => Number(a.order) - Number(b.order)),
          smallFonts: [
            ...side.querySelectorAll(
              "legend, legend b, .compare-advantage-summary span, .compare-advantage-summary small",
            ),
            ...card.querySelectorAll(".viz-badge, .text-muted, .spec-compare-badge"),
          ]
            .filter((node) => node.getBoundingClientRect().height > 0)
            .map((node) => parseFloat(getComputedStyle(node).fontSize)),
        };
      }),
    );
    assert.equal(data[0].rows.length, data[1].rows.length);
    data[0].rows.forEach((row, i) => {
      assert.ok(Math.abs(row.top - data[1].rows[i].top) < 2, "comparison row top stays aligned");
      assert.ok(
        Math.abs(row.height - data[1].rows[i].height) < 2,
        "comparison row height stays aligned",
      );
    });
    if (width <= 700)
      assert.ok(data.every((side) => side.smallFonts.every((font) => font >= 10.99)));
  }
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  console.log(`PASS ${width}px ${kind}: labels, accessible results refresh, matched row heights`);
}

// Each area's check reports on its own, so one failing surface (the notices,
// a special site, an archive) does not hide the others at the same width;
// the run still fails if any of them did.
const failures = [];
async function check(label, run) {
  try {
    await run();
  } catch (error) {
    failures.push(`${label}: ${error.message}`);
    console.log(`FAIL ${label}: ${error.message}`);
  }
}

try {
  for (const width of [320, 390, 1024, 1280]) {
    const page = await browser.newPage({
      viewport: { width, height: width > 700 ? 768 : 844 },
      hasTouch: true,
    });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await check(`${width}px notices`, () => checkNotices(page, width));
    for (const route of ["/rexonance-saga", "/extreme-saga"])
      await check(`${width}px ${route}`, () => checkSpecialComparison(page, route, width));
    for (const kind of ["saga", "realm"])
      await check(`${width}px ${kind}`, () => checkArchive(page, kind, width));
    await check(`${width}px page errors`, () => assert.deepEqual(errors, []));
    await page.close();
  }
} finally {
  await browser.close();
}
assert.deepEqual(failures, [], `${failures.length} comparison readability check(s) failed`);
