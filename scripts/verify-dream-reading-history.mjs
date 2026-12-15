// DREAM_PROFILES=compact,desktop DREAM_CASES=search,keyboard,chapter,chain,mixed,skip PW_ENGINE=chromium|webkit
import assert from "node:assert/strict";
import { base, runReadingCases } from "./reading-history-browser.mjs";
import { checkedUrl } from "./browser-guard.mjs";

const path = "/dream-chapter";
const paragraph = "#dream-case-0-paragraph-1";
const next = '#dream-case-0 .dream-reader-pagination a[href="#dream-case-1"]';
const other = "#dream-case-2-paragraph-3";

async function snapshot(page, selector, label) {
  const point = await page.locator(selector).evaluate(async (node) => {
    const deadline = performance.now() + 10_000;
    let first;
    let since;
    do {
      const root = document.documentElement;
      const { top, bottom } = node.getBoundingClientRect();
      const key = history.state?.__TSR_key;
      if (!first || first.key !== key || first.y !== scrollY || Math.abs(first.top - top) >= 1 ||
          document.fonts.status !== "loaded" || root.matches("[data-loading], [data-route-scroll-settling]")) {
        first = { top, y: scrollY, key };
        since = performance.now();
      } else if (performance.now() - since >= 300) {
        const bar = document.querySelector(".dream-chapter-nav").getBoundingClientRect();
        return {
          top, y: scrollY, key, hash: location.hash, documentId: node.ownerDocument.__dreamHistoryId,
          margin: parseFloat(getComputedStyle(node).scrollMarginTop),
          open: node.closest("details").open,
          visible: bottom > top && top >= bar.bottom - 1 && top < innerHeight - 32,
          focused: document.activeElement === node,
        };
      }
      await new Promise((done) => setTimeout(done, 100));
    } while (performance.now() < deadline);
    throw new Error(`Unstable reading position at ${location.href}`);
  });
  console.log(JSON.stringify({ width: page.viewportSize().width, label, selector, ...point }));
  return point;
}

async function searchRecord(page, documentId, query, selector) {
  await page.keyboard.press("Control+k");
  const dialog = page.locator("dialog.quick-search[open]");
  await dialog.getByRole("combobox").fill(query);
  await dialog.locator(`a.is-record[href="${path}${selector}"]`).click();
  await dialog.waitFor({ state: "hidden" });
  await page.waitForURL(`**${path}${selector}`);
  const hit = await snapshot(page, selector, "search");
  assert.equal(hit.documentId, documentId, `${selector} stays in the mounted document`);
  assert.ok(hit.key && hit.open && hit.visible, `open the matching record ${selector}`);
  assert.ok(Math.abs(hit.top - hit.margin) <= 4, `align ${selector} below the header`);
  return hit;
}

async function search(page, documentId) {
  const hit = await searchRecord(page, documentId, "ロストナイトメア ベルベットルーム", paragraph);
  assert.ok(hit.focused, "focus the matching paragraph");
  return hit;
}

async function center(page, selector, focus = false) {
  await page.locator(selector).evaluate((node) =>
    node.scrollIntoView({ block: "center", behavior: "instant" }),
  );
  if (focus) await page.locator(selector).focus();
  const saved = await snapshot(page, selector, "departure");
  assert.ok(saved.open && saved.visible);
  return saved;
}

async function revisit(page, selector, saved, action = "Back") {
  if (action === "Forward") await page.goForward({ waitUntil: "commit" });
  else if (action === "GO(-2)") await page.evaluate(() => history.go(-2));
  else await page.goBack({ waitUntil: "commit" });
  await page.waitForURL(`**${path}${saved.hash}`);
  const returned = await snapshot(page, selector, action);
  assert.equal(returned.key, saved.key, `${action} to ${saved.hash} restores its entry`);
  assert.equal(returned.documentId, saved.documentId, `${action} to ${saved.hash} keeps the document`);
  // Opening an earlier chapter changes the page height above this paragraph.
  assert.ok(returned.open && returned.visible && Math.abs(returned.top - saved.top) <= 4,
    `${action} to ${selector} at ${saved.top}px, received ${returned.top}px`);
  return returned;
}

// Record the Forward result even if one of the preceding positions was wrong.
async function checkVisits(page, steps) {
  const failures = [];
  for (const [selector, visit, action = "Back", focus = false] of steps) {
    try {
      const returned = await revisit(page, selector, visit, action);
      if (focus) assert.ok(returned.focused, `${action} must focus ${selector}`);
    } catch (error) {
      failures.push({ action, selector, key: visit.key, url: page.url(), error: error.message });
    }
  }
  assert.deepEqual(failures, [], "Dream chapter history");
}

async function checkTitleChain(page, documentId, saved) {
  // CASE 0 opens above both prior entries. Back must restore the CASE 4
  // heading and then the original paragraph, even though both moved down.
  const middle = await searchRecord(page, documentId, "CASE 4 来たる", "#dream-case-4");
  const last = await searchRecord(page, documentId, "CASE 0 交わる", "#dream-case-0");
  assert.equal(new Set([saved.key, middle.key, last.key]).size, 3, "three distinct visits");
  await checkVisits(page, [["#dream-case-4", middle], [other, saved]]);
}

async function checkMixedHistory(page, documentId, skip) {
  const opener = '#dream-case-2 .dream-reader-pagination a[href="#dream-case-3"]';
  const heading = "#dream-case-3 > summary";
  const start = await center(page, opener, true);
  assert.ok(start.focused);
  await page.keyboard.press("Enter");
  await page.waitForURL(`**${path}#dream-case-3`);
  const middle = await snapshot(page, heading, "next chapter");
  assert.equal(middle.documentId, documentId);
  assert.ok(middle.open && middle.visible && middle.focused);
  const hit = await searchRecord(page, documentId, "CASE 0 交わる", "#dream-case-0");
  assert.equal(new Set([start.key, middle.key, hit.key]).size, 3);
  const steps = [];
  if (!skip) steps.push([heading, middle]);
  steps.push([opener, start, skip ? "GO(-2)" : "Back", true], [heading, middle, "Forward", true]);
  await checkVisits(page, steps);
}

async function checkDreamReadingHistory(page, _profile, scenario) {
  const mixed = scenario === "mixed" || scenario === "skip";
  const chapter = mixed || scenario === "chapter" || scenario === "chain";
  const start = new URL(path + (chapter ? "#dream-case-2" : ""), checkedUrl(base)).href;
  await page.goto(start, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => history.state?.__TSR_key &&
    document.documentElement.dataset.scrollMotionReady === "true" &&
    !document.documentElement.matches("[data-loading], [data-route-scroll-settling]") &&
    document.querySelector(".dream-reading-entry button:enabled"));
  // WebKit can round the same time origin to adjacent milliseconds. A marker
  // on this Document survives fragment navigation but cannot survive a reload.
  const documentId = await page.evaluate(() => {
    const id = crypto.randomUUID();
    Object.defineProperty(document, "__dreamHistoryId", { value: id });
    return id;
  });
  assert.equal(await page.locator("#dream-case-0[open]").count(), 0);
  if (chapter) {
    await page.locator("#dream-case-2[open]").waitFor();
    if (mixed) return checkMixedHistory(page, documentId, scenario === "skip");
    const saved = await center(page, other);
    if (scenario === "chain") return checkTitleChain(page, documentId, saved);
    await search(page, documentId);
    assert.equal(await page.locator("#dream-case-2[open]").count(), 1);
    await revisit(page, other, saved);
    return;
  }
  const hit = await search(page, documentId);
  if (scenario === "keyboard") {
    const saved = await center(page, next);
    await page.locator(next).press("Enter");
    await page.waitForURL(`**${path}#dream-case-1`);
    const opened = await snapshot(page, "#dream-case-1 > summary", "next chapter");
    assert.ok(opened.open && opened.visible && opened.focused);
    assert.ok((await revisit(page, next, saved)).focused, "Back focuses the next-chapter link");
    return;
  }
  await page.goBack({ waitUntil: "commit" });
  await page.waitForURL(start);
  assert.ok((await snapshot(page, paragraph, "Back to start")).y <= 1);
  await page.goForward({ waitUntil: "commit" });
  await page.waitForURL(`**${path}${paragraph}`);
  const forward = await snapshot(page, paragraph, "Forward");
  assert.equal(forward.key, hit.key);
  assert.ok(forward.open && forward.visible && Math.abs(forward.top - hit.top) <= 4);
  await page.locator("#dream-case-0 > summary").click();
  await page.locator("#dream-case-0:not([open])").waitFor();
  const length = await page.evaluate(() => history.length);
  const repeated = await search(page, documentId);
  assert.equal(repeated.key, hit.key, "same paragraph keeps its entry");
  assert.equal(await page.evaluate(() => history.length), length);
}

await runReadingCases({
  prefix: "DREAM",
  cases: ["search", "keyboard", "chapter", "chain", "mixed", "skip"],
  check: checkDreamReadingHistory,
});
