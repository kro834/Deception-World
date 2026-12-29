// DREAM_PROFILES=compact,desktop DREAM_CASES=search,keyboard,chapter,chain,mixed,skip,chronicle,previous,keyboard-previous,results,case-six-reload PW_ENGINE=chromium|webkit
import assert from "node:assert/strict";
import { base, runReadingCases } from "./reading-history-browser.mjs";
import { checkedUrl } from "./browser-guard.mjs";

const path = "/dream-chapter";
const paragraph = "#dream-case-0-paragraph-1";
const next = '#dream-case-0 .dream-reader-pagination a[href="#dream-case-1"]';
const other = "#dream-case-2-paragraph-3";
const chronicleStart = "#dream-chronicle-event-125";
const caseSix = "#dream-case-6";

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
          open: node.matches(".dream-record-title-link")
            ? node.closest("#dream-record-explorer") !== null
            : node.closest("details").open,
          visible: bottom > top && top >= bar.bottom - 1 && top < innerHeight - 32,
          focused: document.activeElement === node,
          containsFocus: node.contains(document.activeElement),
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
  const visits = [];
  for (const [selector, visit, action = "Back", focus = false] of steps) {
    try {
      const returned = await revisit(page, selector, visit, action);
      visits.push(returned);
      if (focus) assert.ok(returned.focused, `${action} must focus ${selector}`);
    } catch (error) {
      failures.push({ action, selector, key: visit.key, url: page.url(), error: error.message });
    }
  }
  assert.deepEqual(failures, [], "Dream chapter history");
  return visits;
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

async function checkChronicleHistory(page, documentId, profile) {
  const previous = "#dream-chronicle-event-124";
  const first = await snapshot(page, chronicleStart, "direct chronicle link");
  assert.ok(first.visible && first.open);
  // Scrolling doesn't update the fragment: the reader is now one event
  // earlier than the URL. Opening CASE 0 also shifts the entire archive.
  const saved = await center(page, previous);
  assert.equal(saved.hash, chronicleStart);
  assert.ok(Math.abs(saved.y - first.y) > 100, "read away from the direct link");
  const hit = await searchRecord(page, documentId, "CASE 0 交わる", "#dream-case-0");
  const [, forward] = await checkVisits(page, [
    [previous, saved, "Back", true],
    ["#dream-case-0", hit, "Forward"],
    [previous, saved, "Back", true],
  ]);
  assert.ok(forward.containsFocus, "Forward returns keyboard reading to the search hit");
  if (profile !== "desktop") return;
  // Keep both titles in the same viewport. Only the reader's choice changes.
  await page.locator(previous).evaluate((item) =>
    item.scrollIntoView({ block: "start", behavior: "instant" }),
  );
  for (const selector of [previous, chronicleStart]) {
    const titlesFit = await page.evaluate((selectors) => {
      const nav = document.querySelector(".dream-chapter-nav").getBoundingClientRect().bottom;
      return selectors.every((selector) => {
        const box = document.querySelector(selector + " h3").getBoundingClientRect();
        return box.top >= nav && box.bottom <= innerHeight;
      });
    }, [previous, chronicleStart]);
    assert.ok(titlesFit, "both chronicle titles are visible before selection");
    await page.locator(selector + " h3").click();
    const picked = await snapshot(page, selector, "picked record");
    assert.ok(picked.focused && picked.visible);
    await searchRecord(page, documentId, "CASE 0 交わる", "#dream-case-0");
    assert.ok((await revisit(page, selector, picked)).focused, `restore the chosen ${selector}`);
  }
}

async function checkFilteredHistory(page, documentId) {
  const field = page.locator("#dream-record-query");
  const query = "ベルベットルーム";
  await field.fill(query);
  await page.locator(".dream-record-active-filters").getByText(query, { exact: false }).first().waitFor();
  const link = '.dream-record-title-link[href="#dream-chronicle-event-2"]';
  const saved = await center(page, link, true);
  assert.ok(saved.focused, "start on a filtered record link");
  await searchRecord(page, documentId, "CASE 0 交わる", "#dream-case-0");
  const restored = await revisit(page, link, saved);
  assert.equal(await field.inputValue(), query);
  assert.ok(restored.focused, "Back returns keyboard reading to this result");
}

async function checkPreviousChapter(page, profile, keyboard) {
  const link = '#dream-case-6 .dream-reader-pagination a[href="#dream-case-5"]';
  const heading = keyboard ? "#dream-case-5 > summary" : "#dream-case-5";
  const idle = await center(page, link, keyboard);
  let start = idle;
  if (keyboard) {
    assert.ok(start.focused);
    await page.keyboard.press("Enter");
  } else if (profile === "compact") await page.locator(link).tap();
  else {
    // The button lifts on hover. Compare both the hovered and resting
    // positions with their own departures, keeping the same 4px limit.
    await page.locator(link).hover();
    start = await snapshot(page, link, "hovered departure");
    await page.locator(link).click();
  }
  await page.waitForURL(`**${path}#dream-case-5`);
  const title = await snapshot(page, heading, "previous chapter");
  assert.ok(title.visible && title.open && (!keyboard || title.focused));
  await checkVisits(page, [[link, start, "Back", keyboard], [heading, title, "Forward", keyboard]]);
  // A later Forward needs to resume the reader, not replay the original jump.
  const passage = "#dream-case-5-paragraph-11";
  if (profile !== "compact") await page.mouse.move(4, 4);
  const reading = await center(page, passage);
  await checkVisits(page, [[link, idle, "Back", keyboard], [passage, reading, "Forward", keyboard]]);
}

async function checkCaseSixReload(page, documentId) {
  const first = await snapshot(page, caseSix, "direct CASE 6 link");
  assert.ok(first.open && first.visible);
  const passage = "#dream-case-6-paragraph-8";
  await page.locator(passage).evaluate((node) => {
    const { top, bottom } = node.getBoundingClientRect();
    const inset = document.querySelector(".dream-chapter-nav").getBoundingClientRect().bottom;
    window.scrollBy({ top: (top + bottom - inset - innerHeight) / 2, behavior: "instant" });
  });
  const saved = await snapshot(page, passage, "departure");
  assert.ok(saved.open && saved.visible && saved.y - first.y > 300, "read away from the CASE 6 heading");
  await search(page, documentId);
  const back = await revisit(page, passage, saved);

  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.documentElement.dataset.scrollMotionReady === "true");
  const reloaded = await snapshot(page, caseSix, "explicit Reload");
  assert.equal(await page.evaluate(() => performance.getEntriesByType("navigation")[0].type), "reload");
  assert.notEqual(reloaded.documentId, documentId);
  assert.ok(reloaded.open && reloaded.visible && Math.abs(reloaded.top - first.top) <= 4);
  assert.ok(back.focused, "Back must move focus from the offscreen search hit to the returned passage");
}

async function checkDreamReadingHistory(page, profile, scenario) {
  const mixed = scenario === "mixed" || scenario === "skip";
  const chapter = mixed || scenario === "chapter" || scenario === "chain";
  const previous = scenario === "previous" || scenario === "keyboard-previous";
  const initial = {
    chronicle: chronicleStart,
    previous: caseSix,
    "keyboard-previous": caseSix,
    results: "#dream-record-explorer",
    "case-six-reload": caseSix,
  };
  const hash = initial[scenario] ?? (chapter ? "#dream-case-2" : "");
  const start = new URL(path + hash, checkedUrl(base)).href;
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
  if (scenario === "case-six-reload") return checkCaseSixReload(page, documentId);
  if (scenario === "chronicle") return checkChronicleHistory(page, documentId, profile);
  if (scenario === "results") return checkFilteredHistory(page, documentId);
  if (previous) {
    await snapshot(page, "#dream-case-6", "direct chapter link");
    return checkPreviousChapter(page, profile, scenario === "keyboard-previous");
  }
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
  cases: ["search", "keyboard", "chapter", "chain", "mixed", "skip", "chronicle", "previous", "keyboard-previous", "results", "case-six-reload"],
  check: checkDreamReadingHistory,
});
