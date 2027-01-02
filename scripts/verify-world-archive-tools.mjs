import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, webkit } from "playwright";
import { WORLD_EPISODE_INDEX } from "../src/components/world/world-record-context.ts";
import { verifyWorldTextZoom } from "./world-text-zoom.mjs";

// Functional production-build checks, not performance measurements or a claim
// of physical iOS coverage. Keep the existing rail/return verifiers alongside it.
const engine = process.env.PW_ENGINE === "webkit" ? webkit : chromium;
const name = engine === webkit ? "webkit" : "chromium";
// macOS WebKit's default link traversal is Option+Tab, also used by the
// Dream reader and dossier checks. Shift reverses that same native traversal.
const linkTab = engine === webkit && process.platform === "darwin" ? "Alt+Tab" : "Tab";
const base = process.env.BASE_URL || "http://127.0.0.1:8271";
const output = process.env.AUDIT_OUT || join(tmpdir(), `world-archive-tools-${name}`);
const scenarios = [
  { width: 320, height: 780 },
  { width: 390, height: 844 },
  { width: 834, height: 1112 },
  { width: 900, height: 900 },
  { width: 1024, height: 768 },
  { width: 1440, height: 900 },
  { width: 390, height: 844, mode: "reduced" },
  { width: 390, height: 844, mode: "economy" },
].filter(
  ({ width }) => !process.env.PW_WIDTHS || process.env.PW_WIDTHS.split(",").includes(String(width)),
);
assert.ok(scenarios.length, "No World archive profiles matched PW_WIDTHS");
await mkdir(output, { recursive: true });
const browser = await engine.launch(
  engine === chromium ? { channel: process.env.PW_BROWSER_CHANNEL || "chrome" } : {},
);
const people = ["dante", "luna", "terra", "yoake-mamori"];

async function routeReady(page) {
  await page.waitForFunction(
    () =>
      document.documentElement.dataset.scrollMotionReady === "true" &&
      !document.documentElement.hasAttribute("data-loading") &&
      !document.documentElement.hasAttribute("data-route-scroll-settling"),
  );
}

async function ready(page) {
  await routeReady(page);
  await page.waitForTimeout(200);
}

async function show(locator) {
  await locator.evaluate((node) => node.scrollIntoView({ block: "center", behavior: "instant" }));
}

async function verifyEpisodeHeadings(page, index) {
  const entries = await index.getByRole("link").evaluateAll((links) =>
    links.map((link) => ({
      hash: link.hash,
      title: link.querySelector(".wr-record-number + span").textContent.trim(),
    })),
  );
  assert.equal(entries.length, 8, "all eight episodes in the index");
  assert.equal(entries.at(-1).hash, "#wa-episode-08-1", "the latest episode is 08-1");
  const notes = page.locator("#episode-notes");
  assert.equal(await notes.getByRole("heading", { level: 2 }).count(), 1, "episode notes heading");
  const headings = notes.getByRole("heading", { level: 3 });
  assert.deepEqual(
    await headings.evaluateAll((nodes) =>
      nodes.map((node) => ({
        hash: `#${node.closest(".wa-episode")?.querySelector(".wa-episode-body")?.id}`,
        title: node.querySelector(":scope > strong").textContent.trim(),
      })),
    ),
    entries,
    "episode headings follow the index in reading order",
  );
  // The stage and any extra label must stay outside the accessible heading name.
  for (const { hash, title } of entries) {
    assert.match(hash, /^#wa-episode-\d{2}(?:-\d+)?$/);
    const name = `EPISODE ${hash.slice("#wa-episode-".length)} ${title}`;
    const card = notes.locator(".wa-episode").filter({ has: page.locator(hash) });
    const heading = card.getByRole("heading", { level: 3, name, exact: true });
    const stage = card.locator(".wa-episode-head > small");
    assert.equal(await heading.count(), 1, `${hash} has one heading named by number and title`);
    assert.equal(await card.locator("summary").getAttribute("aria-labelledby"), await heading.getAttribute("id"));
    assert.equal(await card.locator("summary").getAttribute("aria-describedby"), await stage.getAttribute("id"));
  }
}

function episodeDisclosure(page, href) {
  return page.locator(".wa-episode-disclosure").filter({ has: page.locator(href) });
}

async function setEpisodeOpen(page, href, open) {
  const details = episodeDisclosure(page, href);
  if ((await details.getAttribute("open") !== null) === open) return;
  await details.locator("summary").press(open ? "Enter" : "Space");
  await page.locator(href).waitFor({ state: open ? "visible" : "hidden" });
}

async function verifyCharacterReadingOrder(page, person) {
  const main = page.locator("main.manager-page");
  // Long files keep their chapter links inside a closed native disclosure.
  const chapters = await main
    .locator("#dossier-index .dossier-contents a")
    .evaluateAll((links) => links.map((link) => link.hash));
  assert.ok(chapters.length > 0, `${person} has a chapter index`);
  const articles = main.locator("#dossier-index .manager-copy-section");
  const title = main.getByRole("heading", { level: 1, name: /\S/ });
  const headings = articles.getByRole("heading", { level: 2, name: /\S/ });
  const openings = articles
    .locator(".manager-copy-body > p:first-of-type")
    .and(page.getByRole("paragraph"));
  // The union returns the exposed elements in DOM order, including chapters
  // below the fold. A plate or a fact table may precede the first paragraph.
  const order = await title
    .or(headings)
    .or(openings)
    .evaluateAll((nodes) =>
      nodes.map((node) =>
        node.localName === "h1" ? "h1" : `#${node.closest("article")?.id} ${node.localName}`,
      ),
    );
  assert.deepEqual(
    order,
    ["h1", ...chapters.flatMap((hash) => [`${hash} h2`, `${hash} p`])],
    `${person} name, chapter headings and prose follow the chapter index`,
  );
}

async function withinViewport(page, locator, label) {
  try {
    await page.waitForFunction(
      (id) => {
        const node = document.getElementById(id);
        // A dossier's reveal can place the chapter on screen a frame or two
        // before the text becomes visible. Both conditions must hold together.
        if (!node || getComputedStyle(node).visibility !== "visible") return false;
        const rect = node.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0 && rect.top >= 0 && rect.top < innerHeight;
      },
      await locator.getAttribute("id"),
    );
  } catch (error) {
    console.error(
      JSON.stringify({
        label,
        url: page.url(),
        target: await locator.evaluate((node) => ({
          rect: node.getBoundingClientRect().toJSON(),
          scrollY,
          root: { ...document.documentElement.dataset },
        })),
      }),
    );
    await page.screenshot({ path: `${output}/failure-${label.replace(/[^a-z0-9]+/gi, "-")}.png` });
    throw error;
  }
  assert.equal(await locator.isVisible(), true, label);
}

async function geometry(page, selector) {
  const result = await page.locator(selector).evaluateAll((nodes) =>
    nodes.map((node) => {
      const r = node.getBoundingClientRect();
      const style = getComputedStyle(node);
      return {
        width: r.width,
        height: r.height,
        layoutHeight: node.offsetHeight,
        x: r.x,
        right: r.right,
        color: style.color,
      };
    }),
  );
  for (const rect of result) {
    // The site's existing press/scroll choreography can momentarily scale a
    // 48 CSS-pixel control by fractions. Check its real layout minimum and
    // retain the 44px visible-hit floor rather than rounding that scale up.
    assert.ok(
      rect.layoutHeight >= 48 && rect.height >= 44,
      `${selector}: short target ${JSON.stringify(rect)}`,
    );
    assert.ok(rect.x >= -1 && rect.right <= page.viewportSize().width + 1, `${selector}: overflow`);
  }
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
    true,
  );
}

try {
  if (scenarios.some(({ width }) => width === 320)) {
    const page = await browser.newPage({
      javaScriptEnabled: false,
      viewport: { width: 320, height: 780 },
    });
    try {
      await page.goto(`${base}/world#episode-notes`, { waitUntil: "domcontentloaded" });
      const notes = page.locator("#episode-notes");
      const headings = await notes.getByRole("heading", { level: 3 }).count();
      // Either the server has placed the chapter inline or the streamed
      // heading must lead to the eight native episode links.
      if (headings === 0) {
        const records = notes.getByRole("link", { name: "判明済みエピソード", exact: true });
        assert.ok(await records.isVisible());
        await records.press("Enter");
        await page.waitForURL((url) => url.hash === "#records");
        const episodes = page.locator("#records a.episode-page-link");
        assert.equal(await episodes.filter({ visible: true }).count(), 8);
        await episodes.and(page.locator('[href="/world/ep/05"]')).press("Enter");
        await page.waitForURL((url) => url.pathname === "/world/ep/05");
        assert.ok(await page.locator("#ep-scene-01").isVisible());
      } else {
        assert.equal(headings, 8);
        const latest = "#wa-episode-08-1";
        await setEpisodeOpen(page, latest, true);
        assert.ok(await page.locator("#wa-event-08-1-01").isVisible());
        await setEpisodeOpen(page, latest, false);
        await notes.locator(`.wr-record-index a[href="${latest}"]`).press("Enter");
        await page.waitForURL(`**${latest}`);
        await withinViewport(page, page.locator(latest), "native no-JavaScript episode landing");
        await setEpisodeOpen(page, latest, false);
        await page.goto(`${base}/world#wa-event-08-1-11`, { waitUntil: "domcontentloaded" });
        await withinViewport(page, page.locator("#wa-event-08-1-11"), "native no-JavaScript event landing");
        await page.locator(`${latest} .wa-episode-index-return`).press("Enter");
        await page.waitForURL("**/world#episode-notes");
        await withinViewport(page, notes, "native no-JavaScript return to the episode index");
        assert.equal(await episodeDisclosure(page, latest).getAttribute("open"), "");
      }
    } finally {
      await page.close();
    }
  }

  for (const scenario of scenarios) {
    const label = `${scenario.width}-${scenario.mode || "normal"}`;
    const context = await browser.newContext({
      viewport: { width: scenario.width, height: scenario.height },
      hasTouch: scenario.width <= 1024,
      reducedMotion: scenario.mode === "reduced" ? "reduce" : "no-preference",
    });
    await context.addInitScript(
      ({ economy, origin }) => {
        Object.defineProperty(Navigator.prototype, "hardwareConcurrency", {
          get: () => (economy ? 2 : 8),
          configurable: true,
        });
        Object.defineProperty(Navigator.prototype, "deviceMemory", {
          get: () => (economy ? 2 : 8),
          configurable: true,
        });
        // 2026-11-28 (stale since 2026-10-31, 6934a2e7): economy is the reader's
        // saved 軽量 choice only, no longer guessed from cores and memory.
        if (economy && window === window.top && location.origin === origin)
          localStorage.setItem(
            "deception-world:render-quality:v1",
            JSON.stringify({ quality: "lightweight", revision: 1 }),
          );
      },
      { economy: scenario.mode === "economy", origin: new URL(base).origin },
    );
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`${base}/world#cast-roster`);
    await ready(page);
    if (scenario.mode === "economy")
      assert.equal(await page.locator("html").getAttribute("data-world-effects"), "economy");
    const filters = page.getByRole("group", { name: "人物資料の絞り込み" });
    const filter = (name) => filters.getByRole("button", { name, exact: true });
    const rows = page.locator("#cast-roster .wa-roster > li");
    assert.equal(await rows.count(), 14);
    const profile = page.locator("#wa-person-yuma").locator("..").locator("details");
    await show(profile.locator("summary"));
    await profile.locator("summary").click();
    for (const [category, count] of [
      ["ライダーの資料", 7],
      ["六詠の資料", 3],
      ["関連人物の資料", 3],
      ["プロフィールのみ", 1],
      ["すべて", 14],
    ]) {
      await show(filter(category));
      await filter(category).click();
      assert.equal(await rows.filter({ visible: true }).count(), count, `${label} ${category}`);
      assert.equal(await filter(category).getAttribute("aria-pressed"), "true");
    }
    assert.equal(await profile.getAttribute("open"), "", "PROFILE stays expanded across filters");
    await geometry(page, ".wa-directory-controls button");
    await show(filters);
    await page.screenshot({ path: `${output}/${label}-directory.png` });

    if (scenario.width === 320) {
      const riderFilter = filter("ライダーの資料");
      const chigiri = page.getByRole("link", { name: "無神千桐の個別資料を開く", exact: true });
      const hanabi = page.getByRole("link", { name: "在原華火の個別資料を開く", exact: true });
      const chigiriProfile = page.locator('[aria-labelledby="wa-person-chigiri"] .wa-profile');
      const chigiriHref = "/riders/leddic?from=cast-roster#partner-record";
      await riderFilter.click();
      assert.equal(await hanabi.getAttribute("href"), "/riders/leddic?from=cast-roster");
      assert.equal(await chigiri.getAttribute("href"), chigiriHref);
      await chigiriProfile.locator("summary").click();
      await chigiri.press("Enter");
      await page.waitForURL(new URL(chigiriHref, base).href);
      await ready(page);
      await withinViewport(page, page.locator("#partner-record"), "千桐の個別資料");
      assert.match(await page.locator("#partner-record h2").innerText(), /無神\s*千桐/);
      await page.goBack({ waitUntil: "commit" });
      await page.waitForURL("**/world#cast-roster");
      await ready(page);
      await page.waitForFunction((href) => {
        const link = document.activeElement;
        if (link?.getAttribute("href") !== href) return false;
        const { top, bottom } = link.getBoundingClientRect();
        return bottom > 0 && top < innerHeight;
      }, chigiriHref);
      assert.equal(await riderFilter.getAttribute("aria-pressed"), "true");
      assert.equal(await chigiriProfile.getAttribute("open"), "");
    }

    // Native fragments and the real same-document router/search path both
    // need to reveal an excluded person, without unmounting the cast wall.
    await filter("プロフィールのみ").click();
    await page.evaluate(() => {
      location.hash = "wa-person-yuma";
    });
    await withinViewport(page, page.locator("#wa-person-yuma"), "native hidden-person landing");
    console.log(`PASS ${name} ${label}: directory and native hidden-person landing`);
    for (let attempt = 0; attempt < 2; attempt += 1) {
      await show(filter("ライダーの資料"));
      await filter("ライダーの資料").click();
      await page.keyboard.press("Control+k");
      await page.getByRole("combobox", { name: "資料を検索" }).fill("アザト");
      await page.locator('dialog.quick-search [role="option"][href$="#wa-person-azato"]').click();
      await page.waitForURL("**#wa-person-azato");
      await ready(page);
      await withinViewport(
        page,
        page.locator("#wa-person-azato"),
        "router hidden-person landing, including a repeated identical destination",
      );
      console.log(`PASS ${name} ${label}: router search ${attempt + 1}`);
    }

    // Records keep native fragments, usable link geometry and actual targets.
    const episodeIndex = page.getByRole("navigation", { name: "エピソードの索引" });
    await show(filter("プロフィールのみ"));
    await filter("プロフィールのみ").click();
    await show(episodeIndex);
    await verifyEpisodeHeadings(page, episodeIndex);
    await geometry(page, ".wr-record-index a");
    await geometry(page, ".wa-episode-disclosure > summary");
    assert.equal(await page.locator(".wa-episode-disclosure[open]").count(), 0, "the index starts compact");
    if (scenario.width === 320) {
      // At this reading position the sixth chevron used to sit below Ciel.
      const cue = page.locator("#wa-episode-disclosure-06 .wa-episode-chevron");
      await page.locator(".zeus-button").waitFor({ state: "visible" });
      await cue.evaluate((node) => {
        const box = node.getBoundingClientRect();
        const ring = document.querySelector(".zeus-button").getBoundingClientRect();
        window.scrollBy({ top: box.top + box.height / 2 - ring.top - ring.height / 2, behavior: "instant" });
      });
      await page.waitForTimeout(1500);
      assert.ok(await cue.evaluate((node) => {
        const box = node.getBoundingClientRect();
        const target = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
        return target?.closest("summary") === node.closest("summary");
      }), "the visible episode chevron takes a tap at rest");
      await show(episodeIndex);
    }
    const anchors = WORLD_EPISODE_INDEX.map(({ href }) => href);
    assert.deepEqual(
      await episodeIndex.getByRole("link").evaluateAll((links) =>
        links.map((a) => a.getAttribute("href")),
      ),
      anchors,
    );
    for (const href of anchors) {
      assert.ok(
        await page.locator(`${href} .wr-record-context a`).count(),
        `${href} has no related record links`,
      );
    }
    await episodeIndex.locator('a[href="#wa-episode-03"]').click();
    await withinViewport(page, page.locator("#wa-episode-03"), "episode landing");
    assert.equal(
      await filter("プロフィールのみ").getAttribute("aria-pressed"),
      "true",
      "unrelated fragments retain the filter without moving the upstream layout",
    );
    const links = page.locator(".wr-record-context a");
    for (const href of await links.evaluateAll((nodes) =>
      nodes.map((node) => node.getAttribute("href")),
    )) {
      assert.equal(
        await page.locator(`[id=${JSON.stringify(decodeURIComponent(href.slice(1)))}]`).count(),
        1,
        href,
      );
    }
    for (const href of anchors) await setEpisodeOpen(page, href, true);
    await geometry(page, ".wr-record-context a");
    await geometry(page, ".wa-episode-index-return");
    for (const href of anchors) if (href !== "#wa-episode-03") await setEpisodeOpen(page, href, false);
    await show(page.locator("#wa-episode-03 .wr-record-context"));
    await page.screenshot({ path: `${output}/${label}-episode-context.png` });
    const term = page.locator('#wa-episode-03 .wr-record-context a[href="#wa-term-夢への扉"]');
    await show(term);
    await term.focus();
    await page.keyboard.press("Enter");
    await withinViewport(page, page.locator('[id="wa-term-夢への扉"]'), "related term landing");

    if (scenario.width === 320) {
      await page.goto(`${base}/world#episode-notes`);
      await ready(page);
      const longStage = page.locator("#wa-episode-stage-05");
      assert.equal(await longStage.evaluate((node) => node.getBoundingClientRect().width), 1);
      await episodeIndex.locator('a[href="#wa-episode-05"]').press("Enter");
      await page.waitForURL("**#wa-episode-05");
      // A native smooth jump can still be passing underneath the bar when
      // the URL has changed and the stage first enters the viewport.
      await page.locator("#wa-episode-05").waitFor({ state: "visible" });
      await routeReady(page);
      await withinViewport(page, longStage, "long stage below the header after a chapter jump");
      const stagePosition = await longStage.evaluate(async (node) => {
        let previous = NaN;
        let settled = 0;
        for (let frame = 0; frame < 120 && settled < 4; frame++) {
          await new Promise(requestAnimationFrame);
          const y = node.getBoundingClientRect().top;
          settled = Math.abs(y - previous) < 0.1 ? settled + 1 : 0;
          previous = y;
        }
        if (settled < 4) throw new Error("EP.05 stage did not settle");
        const { top, width } = node.getBoundingClientRect();
        const summary = node.closest("summary").getBoundingClientRect();
        const bar = document.querySelector(".topbar").getBoundingClientRect();
        return { width, top, row: summary.width, header: bar.bottom };
      });
      assert.ok(
        stagePosition.width >= stagePosition.row * 0.8 && stagePosition.top >= stagePosition.header,
        JSON.stringify(stagePosition),
      );
      await page.goBack({ waitUntil: "commit" });
      await page.waitForURL("**#episode-notes");
      await setEpisodeOpen(page, "#wa-episode-05", false);
      const latestHref = anchors.at(-1);
      const latestDisclosure = episodeDisclosure(page, latestHref);
      await latestDisclosure.locator("summary strong").click();
      await page.locator(latestHref).waitFor();
      await latestDisclosure.locator("summary .wa-episode-art img").click();
      await page.locator(latestHref).waitFor({ state: "hidden" });
      for (const href of anchors) await setEpisodeOpen(page, href, true);
      await verifyWorldTextZoom(page, [
        "#story .story-heading > h2",
        '#story .story-copy > p[data-text-reveal="copy"]',
        "#story .story-lead-sequel > span",
        "#episode-notes .wa-episode-head > h3 > strong",
        "#episode-notes .wa-episode-head > small",
        "#episode-notes .wa-episode-synopsis > p",
      ]);
      for (const href of anchors) await setEpisodeOpen(page, href, false);
      const latest = episodeIndex.locator(`a[href="${latestHref}"]`);
      await show(latest);
      await latest.press("Enter");
      await page.waitForURL(`**${latestHref}`);
      await withinViewport(page, page.locator(latestHref), "latest episode landing");
      await show(page.locator(`${latestHref} .wa-episode-synopsis p`).last());
      await page.goBack({ waitUntil: "commit" });
      await page.waitForURL("**#episode-notes");
      await page.waitForFunction((href) => {
        const link = document.activeElement;
        if (!link?.matches(`.wr-record-index a[href="${href}"]`)) return false;
        const rect = link.getBoundingClientRect();
        return rect.bottom > 0 && rect.top < innerHeight;
      }, latestHref);
      await page.keyboard.press(`Shift+${linkTab}`);
      assert.equal(
        await page.evaluate(() => document.activeElement?.getAttribute("href")),
        anchors.at(-2),
      );
      await page.keyboard.press(linkTab);
      assert.equal(
        await page.evaluate(() => document.activeElement?.getAttribute("href")),
        latestHref,
      );
      await page.goForward({ waitUntil: "commit" });
      await page.waitForURL(`**${latestHref}`);
      // Forward may restore the reader deep inside the episode. Check history's
      // own scroll and Tab position before show() can move either one for us.
      await page.waitForFunction((href) => {
        if (document.activeElement?.closest(".wr-record-index")) return false;
        const episode = document.getElementById(href.slice(1));
        const rect = episode?.getBoundingClientRect();
        return rect && rect.bottom > 0 && rect.top < innerHeight;
      }, latestHref);
      const episodeTerm = page.locator('#wa-episode-06 .wr-record-context a[href="#wa-term-反管理権限"]');
      await setEpisodeOpen(page, "#wa-episode-06", true);
      await show(episodeTerm);
      await episodeTerm.press("Enter");
      await page.waitForURL(new URL("/world#wa-term-反管理権限", base).href);
      await withinViewport(page, page.locator('[id="wa-term-反管理権限"]'), "EP.06 term landing");
      await page.goBack({ waitUntil: "commit" });
      await page.waitForURL(`**${latestHref}`);
      assert.ok(await episodeTerm.isVisible(), "return retains the manually opened episode");

      const eventHref = `${base}/world#wa-event-08-1-11`;
      await page.goto(eventHref);
      await ready(page);
      await page.reload();
      await ready(page);
      const returnSelector = `${latestHref} .wa-episode-index-return`;
      const returnLink = page.getByRole("link", { name: "エピソードの索引へ", exact: true }).and(page.locator(returnSelector));
      const episodeNotes = page.locator("#episode-notes");
      await show(returnLink);
      const linkTop = await returnLink.evaluate((node) => node.getBoundingClientRect().top);
      await returnLink.press("Enter");
      await page.waitForURL("**/world#episode-notes");
      await withinViewport(page, episodeNotes, "return from the end of the episode to its index");
      assert.equal(await latestDisclosure.getAttribute("open"), "", "the index link keeps the episode open");
      await page.goBack({ waitUntil: "commit" });
      await page.waitForURL(eventHref);
      await page.waitForFunction(({ selector, top }) => {
        const box = document.querySelector(selector)?.getBoundingClientRect();
        return box && box.bottom > 0 && box.top < innerHeight && Math.abs(box.top - top) <= 24;
      }, { selector: returnSelector, top: linkTop });
      await page.goForward({ waitUntil: "commit" });
      await page.waitForURL("**/world#episode-notes");
      await withinViewport(page, episodeNotes, "Forward returns to the index");
      await show(returnLink);
      const entries = await page.evaluate(() => history.length);
      await returnLink.click();
      await withinViewport(page, episodeNotes, "the same fragment jumps back to the index again");
      assert.equal(await page.evaluate(() => history.length), entries);
      assert.equal(await latestDisclosure.getAttribute("open"), "", "repeat preserves the open episode");
    }

    const eventMap = new URL("/world-map", base);
    eventMap.searchParams.set("node", "event:05:3");
    eventMap.searchParams.set("view", "list");
    eventMap.searchParams.set("kind", "event");
    eventMap.searchParams.set("q", "古いソファー シエル");
    await page.goto(eventMap.href);
    assert.match(await page.locator(".wm-event-excerpt").innerText(), /マキャベルゴアナイトメアが近づき/);
    // The server-rendered map can be present inside a hidden route before the
    // world runtime reveals it; reading its text does not establish readiness.
    await routeReady(page);
    const mapFilters = page.locator(".wm-filters button");
    assert.equal(await mapFilters.count(), 6, "all map kind filters are present");
    await geometry(page, ".wm-filters button");
    const allKinds = page.locator('.wm-filters button[data-kind="all"]');
    const eventKind = page.locator('.wm-filters button[data-kind="event"]');
    await allKinds.click();
    assert.equal(await allKinds.getAttribute("aria-pressed"), "true");
    await eventKind.click();
    assert.equal(await eventKind.getAttribute("aria-pressed"), "true");
    const eventSource = page.locator('a.wm-source[href="/world#wa-event-05-04"]');
    await eventSource.press("Enter");
    await page.waitForURL("**/world#wa-event-05-04");
    await ready(page);
    const eventExcerpt = page.locator("#wa-event-05-04");
    await withinViewport(page, eventExcerpt, "World map event excerpt");
    assert.match(await eventExcerpt.innerText(), /マキャベルゴアナイトメアが近づき/);
    await page.goBack();
    await page.waitForURL((url) => url.searchParams.get("node") === "event:05:3");
    await eventSource.waitFor();

    for (const person of people) {
      await page.goto(`${base}/characters/${person}?from=cast-roster#dossier-index`);
      await ready(page);
      await verifyCharacterReadingOrder(page, person);
      await verifyWorldTextZoom(
        page,
        [
          "#dossier-profile .manager-display-name",
          "#dossier-index .manager-copy-body > p",
          "#dossier-index .manager-copy-heading > h2",
        ],
        "#dossier-profile .manager-display-name, #dossier-profile .manager-display-name .jp-atom",
      );
      await geometry(page, ".character-chapter-tools a, .character-related-records a");
      const next = page.locator(".character-chapter-next").first();
      const destination = await next.getAttribute("href");
      await show(next);
      await next.focus();
      const focus = await next.evaluate((node) => ({
        color: getComputedStyle(node).color,
        outline: getComputedStyle(node).outlineColor,
      }));
      assert.notEqual(
        focus.outline,
        "rgb(23, 37, 47)",
        "chapter focus must contrast with the dark reading stage",
      );
      await page.keyboard.press("Enter");
      await withinViewport(
        page,
        page.locator(`[id=${JSON.stringify(destination.slice(1))}]`),
        "chapter continuation",
      );
      await show(page.locator(".character-chapter-tools").first());
      await page.screenshot({ path: `${output}/${label}-${person}-reading.png` });
      for (const href of await page
        .locator(".character-chapter-tools a, .character-related-records a")
        .evaluateAll((nodes) =>
          nodes.map((node) => node.getAttribute("href")).filter((href) => href.startsWith("#")),
        )) {
        assert.equal(await page.locator(`[id=${JSON.stringify(href.slice(1))}]`).count(), 1, href);
      }
      const back = page.locator(".manager-back");
      assert.ok(
        (await back.getAttribute("href")).endsWith("/world#cast-roster"),
        "cast origin return is retained",
      );
      if (person === "luna") {
        await show(back);
        await back.click();
        await page.waitForURL("**/world#cast-roster");
        await ready(page);
        // The chapter deliberately subtracts its 129.6px top padding from
        // scroll-margin on desktop. Its outer box can start above the screen
        // while the actual opener/title is correctly below the fixed header.
        await withinViewport(page, page.locator("#cast-roster-title"), "dossier cast return");
        await page.goBack();
        await page.waitForURL("**/characters/luna?from=cast-roster#character-section-02");
        await ready(page);
      }
    }
    assert.deepEqual(errors, [], `${label}: page errors`);
    console.log(
      `PASS ${name} ${label}: filters, open profile, native + router hidden target, records, eight episode headings, four character reading orders, keyboard, cast return and history`,
    );
    await context.close();
  }
} finally {
  await browser.close();
}
