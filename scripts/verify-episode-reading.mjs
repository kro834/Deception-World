import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { verifyReadingScale } from "./world-reading-scale.mjs";
import { localUrl } from "./harness/runtime.mjs";
import { expect } from "playwright/test";
import { episodeSceneExcerpt } from "../src/components/world/episode-scenes.ts";
import { verifyWorldTextZoom } from "./world-text-zoom.mjs";

const base = localUrl(process.env.BASE_URL ?? "http://127.0.0.1:4473");

async function waitForEpisode(page, episode) {
  await page.waitForURL((url) => url.pathname === `/world/ep/${episode}`);
  await page
    .locator(".ep-hero-no")
    .filter({ hasText: `EP.${episode}` })
    .waitFor();
  await page.waitForFunction(
    () =>
      document.documentElement.dataset.scrollMotionReady === "true" &&
      !document.documentElement.hasAttribute("data-loading") &&
      !document.documentElement.hasAttribute("data-route-scroll-settling"),
  );
}

async function openEpisodeMenu(page) {
  const readChapters = (links) => links.map((link) => [link.href, link.textContent.trim()]);
  const toc = page.getByRole("navigation", { name: "このエピソードの目次" });
  const contents = await toc.getByRole("link").evaluateAll(readChapters);
  // Both sets of links share a catalogue. Check the actual rendered chapters too.
  const chapters = await page.locator(".ep-section[id]:not([data-discussion-page])").evaluateAll((nodes) =>
    nodes.map((section) => [
      new URL(`#${section.id}`, location.href).href,
      section.querySelector("h2").textContent.trim(),
    ]),
  );
  assert.deepEqual(contents, chapters, "Episode contents must match the rendered chapters");
  const number = await page.locator(".ep-hero-no").textContent();
  const title = await page.locator(".ep-hero-title").textContent();
  const cover = await page.locator(".ep-hero-art img").getAttribute("srcset");
  await page.getByRole("button", { name: "メニューを開く", exact: true }).click();
  await page.getByRole("tab", { name: "ページ内", exact: true }).click();
  const sections = page.locator("[data-side-menu-sections]");
  assert.deepEqual(
    await sections.locator(".side-panel-links > a").evaluateAll(readChapters),
    contents,
    "Episode menu chapters must follow this episode's own contents",
  );
  assert.equal(await sections.locator("figcaption").textContent(), `${number}「${title}」`);
  const badge = sections.locator("figure img");
  await badge.evaluate((image) => image.decode());
  assert.equal(await badge.getAttribute("src"), cover.split(" ")[0]);
  return sections;
}

async function verifyPhoneEpisodeBadge(browser) {
  // The tall portrait cover uses a coarse pointer layout, unlike a narrow desktop.
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    reducedMotion: "reduce",
  });
  try {
    await page.goto(new URL("/world/ep/01", base).href);
    await waitForEpisode(page, "01");
    const sections = await openEpisodeMenu(page);
    const caption = sections.locator(".command-atlas-scene > figcaption");
    await caption.waitFor();
    const layout = await caption.evaluate(async (caption) => {
      await document.fonts.ready;
      const card = caption.closest("figure").getBoundingClientRect();
      const box = caption.getBoundingClientRect();
      const walker = document.createTreeWalker(caption, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      const lines = [];
      const overflow = [];
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        for (let i = 0; i < node.length; i++) {
          const char = node.data[i];
          if (/\s/u.test(char)) continue;
          range.setStart(node, i);
          range.setEnd(node, i + 1);
          const rect = range.getBoundingClientRect();
          if (
            !rect.width || !rect.height ||
            rect.left < Math.max(0, card.left, box.left) - 1 ||
            rect.right > Math.min(innerWidth, card.right, box.right) + 1 ||
            rect.top < Math.max(0, card.top, box.top) - 1 ||
            rect.bottom > Math.min(innerHeight, card.bottom, box.bottom) + 1
          ) {
            overflow.push(char);
          }
          // Japanese punctuation and Latin letters can have different font metrics.
          const center = (rect.top + rect.bottom) / 2;
          const line = lines.find(
            (row) => Math.abs(row.center - center) < Math.min(row.height, rect.height) / 2,
          );
          if (line) line.text += char;
          else lines.push({ center, height: rect.height, text: char });
        }
      }
      return {
        phone: matchMedia("(pointer: coarse) and (orientation: portrait)").matches,
        lines: lines.map((row) => row.text),
        overflow,
      };
    });
    assert.ok(layout.phone && layout.lines.length, "Expected the EP.01 phone cover and title");
    assert.deepEqual(layout.overflow, [], `EP.01 badge overflow: ${JSON.stringify(layout)}`);
    assert.ok(
      !layout.lines.some((line) => /^[「」]+$/u.test(line)),
      `EP.01 orphaned quotes: ${JSON.stringify(layout)}`,
    );
  } finally {
    await page.close();
  }
}

async function waitForReadingSection(page, id) {
  // Menu navigation deliberately focuses with preventScroll. Check the landing separately.
  await page.waitForFunction((id) => {
    const topbar = document.querySelector(".manager-topbar");
    const section = document.getElementById(id);
    const heading = section?.querySelector("h2");
    if (!topbar || !heading || section !== document.activeElement) return false;
    const bounds = heading.getBoundingClientRect();
    return (
      section.getBoundingClientRect().top >= topbar.getBoundingClientRect().bottom &&
      bounds.height > 0 && bounds.bottom <= innerHeight
    );
  }, id);
}

async function verifyEpisodeReading(page) {
  await page.goto(new URL("/world/ep/03", base).href);
  await waitForEpisode(page, "03");
  const cover = page.locator(".ep-hero-art img");
  await cover.evaluate((image) => image.decode());
  const coverSource = await cover.evaluate((image) => new URL(image.currentSrc).pathname);
  assert.match(coverSource, /episode-03-deception-world-delivery(?:-\d+)?\.webp$/);
  if (page.viewportSize().width === 320) {
    assert.equal(coverSource, "/episode-03-deception-world-delivery-600.webp");
  }

  const synopsis = page.locator(".ep-story-more");
  const toggle = synopsis.locator(":scope > summary");
  await toggle.click();
  assert.equal(await synopsis.evaluate((node) => node.open), true);
  await toggle.click();
  assert.equal(await synopsis.evaluate((node) => node.open), false);
  await toggle.press("Enter");
  assert.equal(await synopsis.evaluate((node) => node.open), true);
  // Expanding the story must not send keyboard focus past the newly opened scenes.
  const control = await toggle.boundingBox();
  const continuation = await synopsis.locator(".ep-prose > p").first().boundingBox();
  const bar = await page.locator(".manager-topbar").boundingBox();
  assert.ok(await toggle.evaluate((node) => node === document.activeElement));
  assert.ok(control && continuation && control.y + control.height <= continuation.y);
  assert.ok(
    bar && control.y >= bar.y + bar.height && control.y + control.height <= page.viewportSize().height,
  );

  const toc = page.getByRole("navigation", { name: "このエピソードの目次" });
  const sections = await openEpisodeMenu(page);
  await sections.getByRole("link", { name: /解説/ }).press("Enter");
  await page.waitForURL(new URL("/world/ep/03#ep-guide", base).href);
  await waitForReadingSection(page, "ep-guide");
  assert.equal(await synopsis.evaluate((node) => node.open), true);
  await toc.getByRole("link", { name: "画像集" }).press("Enter");
  await page.waitForURL((url) => url.hash === "#ep-gallery");
  await waitForReadingSection(page, "ep-gallery");
  assert.equal(await synopsis.evaluate((node) => node.open), true);

  const galleryTabs = page.locator("#ep-gallery").getByRole("tab");
  await galleryTabs.first().press("End");
  await page.waitForFunction(() =>
    document
      .querySelector("#ep-gallery [role=tab]:last-child")
      ?.matches('[aria-selected="true"]:focus'),
  );
  await toc.getByRole("link", { name: "次回予告" }).press("Enter");
  await page.waitForURL((url) => url.hash === "#ep-next");
  assert.equal(await galleryTabs.last().getAttribute("aria-selected"), "true");

  const teaser = page.locator("#ep-next");
  const previewTabs = teaser.getByRole("tab");
  assert.equal(await previewTabs.count(), 7);
  // Advancing with the stage arrow must also reveal the selected thumbnail,
  // rather than leaving the active tab outside a narrow viewport.
  const nextImage = teaser.getByRole("button", { name: "次の画像" });
  for (let i = 1; i < await previewTabs.count(); i++) await nextImage.click();
  await page.waitForFunction(() => {
    const strip = document.querySelector("#ep-next [role=tablist]");
    const selected = strip?.querySelector('[role=tab]:last-child[aria-selected="true"]');
    if (!selected) return false;
    const frame = strip.getBoundingClientRect();
    const thumb = selected.getBoundingClientRect();
    return thumb.left >= frame.left - 1 && thumb.right <= frame.right + 1;
  });
  await previewTabs.last().click();
  assert.equal(await previewTabs.last().getAttribute("aria-selected"), "true");
  await teaser.getByRole("link", { name: "EP.04を見る" }).click();
  await waitForEpisode(page, "04");

  assert.equal(await synopsis.evaluate((node) => node.open), false);
  assert.equal(await previewTabs.count(), 2);
  assert.equal(await previewTabs.first().getAttribute("aria-selected"), "true");
  const previewImage = teaser.getByRole("tabpanel").locator("img");
  assert.equal(await previewImage.getAttribute("src"), "/episode-05-arrival.webp");

  // Reusing the same route component must update both the badge and links.
  await openEpisodeMenu(page);
  await page.getByRole("tab", { name: "物語", exact: true }).click();
  await page.locator('#command-atlas-stories a[href="/world#top"]').waitFor();
  await page.keyboard.press("Escape");
  await page.locator('#site-side-panel[data-open="true"]').waitFor({ state: "hidden" });
  await page.goBack();
  await waitForEpisode(page, "03");
  assert.equal(new URL(page.url()).hash, "#ep-next");
  assert.equal(await previewTabs.count(), 7);
  assert.equal(await synopsis.evaluate((node) => node.open), true);
  assert.equal(await galleryTabs.last().getAttribute("aria-selected"), "true");
  assert.equal(await previewTabs.last().getAttribute("aria-selected"), "true");
  // A newly opened copy of exactly the same URL remains a fresh visit.
  await page.goto(new URL("/world/ep/03#ep-next", base).href, { waitUntil: "commit" });
  await page.reload({ waitUntil: "domcontentloaded" });
  await waitForEpisode(page, "03");
  assert.equal(await synopsis.evaluate((node) => node.open), false);
  assert.equal(await previewTabs.first().getAttribute("aria-selected"), "true");
  await verifySceneReading(page, synopsis);
}

async function verifySceneReading(page, synopsis) {
  // Native summaries can expose different roles. Check their computed names directly.
  const more = synopsis.locator(":scope > summary");
  await expect(more).toHaveAccessibleName("続きを読む");
  const index = page.locator(".ep-scene-index");
  await index.locator(":scope > summary").press("Enter");
  const scene = synopsis.locator("p#ep-scene-09");
  const excerpt = episodeSceneExcerpt(await scene.textContent());
  assert.ok(excerpt);
  const link = index.getByRole("link", {
    name: new RegExp(
      "^場面\\s*09[\\s、。:：・—-]*" + excerpt.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "$",
    ),
  });
  await expect(link).toHaveAttribute("href", "#ep-scene-09");
  await expect(link.locator(".ep-scene-number")).toHaveText("09");
  await expect(synopsis).toHaveJSProperty("open", false);
  await link.press("Enter");
  await page.waitForURL((url) => url.hash === "#ep-scene-09");
  await expect(synopsis).toHaveJSProperty("open", true);
  await expect(scene).toBeFocused();
  await expect(scene).toBeInViewport();
  await page.waitForFunction(() => {
    const top = document.getElementById("ep-scene-09").getBoundingClientRect().top;
    return (
      top >= document.querySelector(".manager-topbar").getBoundingClientRect().bottom - 1 &&
      top < innerHeight
    );
  });
  await expect(more).toHaveAccessibleName("閉じる");

  const references = synopsis.locator('[data-episode-scene-references="ep-scene-09"]');
  const summary = references.locator(":scope > summary");
  const name = /^この場面の資料\s*[（(]\s*場面\s*9\s*[）)]$/;
  await expect(references).toHaveJSProperty("open", false);
  await expect(summary).toHaveAccessibleName(name);
  await summary.press("Enter");
  await expect(references).toHaveJSProperty("open", true);
  await expect(summary).toHaveAccessibleName(name);
  await verifyWorldTextZoom(page, ["#ep-story .ep-prose > p", ".ep-scene-number + span"]);
}

async function verifySceneHistory(page, number) {
  const hash = `#ep-scene-${number}`;
  const entry = new URL(`/world/ep/03${hash}`, base).href;
  await page.goto(entry);
  await waitForEpisode(page, "03");
  const scene = page.locator(hash);
  const fold = page.locator(".ep-story-more");
  await expect(scene).toBeInViewport();
  if (number === "09") {
    // Only the URL distinguishes this closed story from a default visit.
    await expect(fold).toHaveJSProperty("open", true);
    await fold.locator(":scope > summary").click();
  }
  await expect(fold).toHaveJSProperty("open", false);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const next = page.locator("#ep-next").getByRole("link", { name: "EP.04を見る" });
  await next.evaluate((link) => link.scrollIntoView({ block: "center", behavior: "instant" }));
  const position = () => next.evaluate(link => ({
    key: history.state.__TSR_key, y: scrollY, top: link.getBoundingClientRect().top,
  }));
  const before = await position();
  assert.ok(before.key);
  for (let visit = 0; visit < 2; visit += 1) {
    // Keep the measured position even if WebKit retries the click. Playwright
    // can otherwise align the link to the bottom before following it.
    if (visit === 0) await next.click({ scroll: "none" });
    else await page.goForward({ waitUntil: "commit" });
    await waitForEpisode(page, "04");
    await page.goBack({ waitUntil: "commit" });
    await page.waitForURL(entry);
    await waitForEpisode(page, "03");
    // The scene effect checks alignment in the next frame. Let it finish
    // before measuring, without scrolling or focusing the teaser ourselves.
    await page.evaluate(() => new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await expect(next).toBeInViewport();
    await expect(scene).not.toBeInViewport();
    await expect(fold).toHaveJSProperty("open", false);
    const after = await position();
    assert.equal(after.key, before.key);
    assert.ok(Math.abs(after.y - before.y) <= 4 && Math.abs(after.top - before.top) <= 4,
      JSON.stringify({ hash, visit, before, after }));
  }
  if (number === "09") {
    // Selecting the same fragment is a new request to read the scene.
    await page.locator(".ep-scene-index > summary").press("Enter");
    await page.locator(`.ep-scene-index a[href="${hash}"]`).press("Enter");
    await expect(fold).toHaveJSProperty("open", true);
    await expect(scene).toBeFocused();
    await expect(scene).toBeInViewport();
  }
}

async function verifyStaticEpisode(browser) {
  const page = await browser.newPage({
    javaScriptEnabled: false,
    viewport: { width: 320, height: 820 },
  });
  try {
    await page.goto(new URL("/world/ep/05#ep-scene-04", base).href, {
      waitUntil: "domcontentloaded",
    });
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.locator("#ep-scene-01")).toBeVisible();
    // Native fragment navigation can open a disclosure automatically.
    const fold = page.locator(".ep-story-more");
    if (!(await fold.evaluate((node) => node.open)))
      await fold.locator("summary").first().press("Enter");
    await expect(page.locator("#ep-scene-04")).toBeVisible();
    const prose = page.locator("#ep-story .ep-prose > p");
    await expect(prose.filter({ visible: true })).toHaveCount(await prose.count());
  } finally {
    await page.close();
  }
}

async function verifyEnlargedStory(page) {
  await page.goto(new URL("/world/ep/05#ep-story", base).href);
  await waitForEpisode(page, "05");
  await page.locator(".ep-story-more > summary").press("Enter");
  const paragraphs = page.locator("#ep-story .ep-prose > p");
  await paragraphs.last().waitFor({ state: "visible" });
  const blocks = await page.locator("#ep-story .ep-prose").all();
  const readingOrder = () => Promise.all(blocks.map((block) => block.ariaSnapshot()));
  const original = await readingOrder();
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
  });
  await page.waitForFunction(() => {
    const lead = document.querySelector(".ep-lead");
    const scenes = document.querySelectorAll("#ep-story .ep-prose > p");
    return (
      parseFloat(getComputedStyle(lead).fontSize) > 30 &&
      [...scenes].every((node) => node.scrollWidth <= node.clientWidth + 1)
    );
  });
  await page.evaluate(() => document.fonts.ready);
  assert.deepEqual(await readingOrder(), original, "zoom preserves the prose and inline links");
  // The outer shell clips overflow, so check the lines and column individually.
  const overflow = await paragraphs.evaluateAll((nodes) => {
    const column = document.querySelector(".ep-story-layout").getBoundingClientRect();
    return nodes
      .filter((node) => {
        const box = node.getBoundingClientRect();
        return box.left < column.left - 1 || box.right > column.right + 1;
      })
      .map((node) => node.id);
  });
  assert.deepEqual(overflow, [], "200% text fits each scene, including the continuation");
}

async function verifyEpisodeGalleryKeyboard(page, nextControlKey) {
  await page.goto(new URL("/world/ep/06#ep-gallery", base).href);
  await waitForEpisode(page, "06");

  const gallery = page.locator("#ep-gallery");
  const panel = gallery.getByRole("tabpanel");
  const tabs = gallery.getByRole("tab");
  await tabs.first().press("End");
  await page.waitForFunction(() =>
    document.querySelector("#ep-gallery [role=tab]:last-child")
      ?.matches('[aria-selected="true"]:focus'),
  );
  await page.keyboard.press(nextControlKey);
  assert.equal(
    await panel.getByRole("button", { name: "空を背にのコメントを開く" })
      .evaluate((button) => button === document.activeElement),
    true,
  );
  const strip = await gallery.getByRole("tablist").boundingBox();
  const stage = await panel.boundingBox();
  assert.ok(stage.y + stage.height <= strip.y);
}

async function verifyTeaserPrints(browser) {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 3,
    reducedMotion: "reduce",
    serviceWorkers: "block",
  });
  const portrait = "/rider-ruler-enigma.webp";
  const print = "/episodes/previews/rider-ruler-enigma-288.webp";
  const brokenPrint = "/episodes/previews/rider-ruler-polaris-288.webp";
  const large = Promise.withResolvers();
  const fallback = Promise.withResolvers();
  let fullRequests = 0;
  try {
    await page.route("**/rider-ruler-*.webp*", async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === portrait) {
        fullRequests++;
        await large.promise;
      } else if (url.pathname === brokenPrint) {
        await fallback.promise;
        return route.abort("failed");
      }
      await route.continue();
    });
    await page.goto(new URL("/world/ep/03#ep-next", base).href, { waitUntil: "domcontentloaded" });
    await waitForEpisode(page, "03");
    const next = page.locator("#ep-next");
    const tabs = next.getByRole("tab");
    const panel = next.getByRole("tabpanel");
    await expect(tabs).toHaveCount(7);
    await tabs.nth(2).scrollIntoViewIfNeeded();
    const thumb = tabs.nth(2).locator("img");
    await expect(thumb).toHaveAttribute("src", print);
    await thumb.evaluate((node) => node.decode());
    assert.equal(fullRequests, 0, "a teaser tab must not fetch the full portrait");
    fallback.resolve();
    await expect(tabs.nth(3).locator("img")).toHaveAttribute("src", "/rider-ruler-polaris.webp");
    await tabs.nth(3).locator("img").evaluate((node) => node.decode());
    await tabs.nth(2).tap();
    const art = panel.locator("img");
    await expect(art).toHaveAttribute("src", portrait);
    await expect(panel).toHaveAttribute("data-preview", "");
    const checkFit = () => panel.evaluate((node) => {
      const preview = getComputedStyle(node, "::before");
      const full = getComputedStyle(node.querySelector("img"));
      return {
        image: preview.backgroundImage,
        position: preview.backgroundPosition === full.objectPosition,
        size: preview.backgroundSize === full.objectFit,
      };
    });
    for (const [width, height] of [[390, 844], [844, 390]]) {
      await page.setViewportSize({ width, height });
      const visible = await checkFit();
      assert.ok(visible.image.includes(print) && visible.position && visible.size, JSON.stringify(visible));
    }
    large.resolve();
    // The portrait is lazy, and the rotation may have carried it off the screen: there the
    // browser may leave it unasked for. On the screen it has to arrive by itself; off it, once
    // the reader comes to it.
    const arrived = () =>
      expect(art).toHaveJSProperty("complete", true).then(() => true, () => false);
    if (!(await arrived())) {
      const state = await art.evaluate((node) => {
        const { top, bottom } = node.getBoundingClientRect();
        return { top, bottom, height: innerHeight, y: scrollY, shown: bottom > 0 && top < innerHeight };
      });
      const report = `${JSON.stringify(state)}, ${fullRequests} request(s)`;
      console.log(`EP.03: the full portrait waits after the rotation: ${report}`);
      assert.equal(state.shown, false, `the portrait on the screen did not arrive: ${report}`);
      await art.evaluate((node) => node.scrollIntoView({ block: "center", behavior: "instant" }));
      assert.ok(await arrived(), `the portrait did not arrive once it was reached: ${report}`);
    }
    await art.evaluate((node) => node.decode());
    await expect(panel).not.toHaveAttribute("data-preview", "");
    assert.equal(fullRequests, 1);
    assert.equal(await art.evaluate((node) => new URL(node.currentSrc).pathname), portrait);
  } finally {
    large.resolve();
    fallback.resolve();
    await page.close();
  }
}

async function verifyStillRecovery(browser) {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    reducedMotion: "reduce",
  });
  const attempts = new Map([
    ["/episodes/06/still-01.webp", []],
    ["/episodes/06/still-03-thumb.webp", []],
  ]);
  const { promise: held, resolve: release } = Promise.withResolvers();
  try {
    await page.route("**/episodes/06/**", async (route) => {
      const url = new URL(route.request().url());
      const log = attempts.get(url.pathname);
      if (log) {
        log.push(url.search);
        if (!url.search) return route.abort("failed");
      }
      if (url.pathname === "/episodes/06/still-04.webp") await held;
      await route.continue();
    });
    await page.goto(new URL("/world/ep/06#ep-gallery", base).href);
    await waitForEpisode(page, "06");
    const gallery = page.locator("#ep-gallery");
    const panel = gallery.getByRole("tabpanel");
    const tabs = gallery.getByRole("tab");
    await panel.scrollIntoViewIfNeeded();
    await page.waitForFunction(() => {
      const images = Array.from(document.querySelectorAll("#ep-gallery img"));
      return images.length === 7 && images.every((image) => image.complete && image.naturalWidth);
    });
    for (const [path, requests] of attempts)
      assert.deepEqual(requests, ["", "?retry=1"], path);
    await tabs.nth(3).tap();
    await expect(panel).toHaveAttribute("data-preview", "");
    assert.match(
      await panel.evaluate((node) => getComputedStyle(node, "::before").backgroundImage),
      /still-04-thumb\.webp/,
    );
    await tabs.last().tap();
    await expect(tabs.last()).toHaveAttribute("aria-selected", "true");
    release();
    // WebKit may still be activating the lazy source after the tab changes.
    // Decode only the finished request, then verify the displayed image too.
    const picture = panel.locator("img");
    await expect(picture).toHaveAttribute("src", /still-06\.webp$/);
    await expect(picture).toHaveJSProperty("complete", true);
    await picture.evaluate((image) => image.decode());
    await expect(panel).not.toHaveAttribute("data-preview", "");
    await expect(picture).toHaveCSS("opacity", "1");

    // Turn the phone while the work is in view. No scroll or focus command
    // after the turn: those would mask a lost position or an obscured target.
    await panel.evaluate((node) => node.scrollIntoView({ behavior: "instant", block: "center" }));
    await expect(panel).toBeInViewport({ ratio: 0.95 });
    await page.setViewportSize({ width: 568, height: 320 });
    await page.waitForFunction(() => {
      const frame = document.querySelector("#ep-gallery .ep-glimpse-stage").getBoundingClientRect();
      const top = document.querySelector(".manager-topbar").getBoundingClientRect().bottom;
      const tab = document.querySelector("#ep-gallery [aria-selected=true]");
      const b = tab.getBoundingClientRect();
      return frame.top >= top - 1 && frame.bottom <= innerHeight + 1 &&
        tab.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2));
    });
    await expect(tabs.last()).toHaveAttribute("aria-selected", "true");
  } finally {
    release();
    await page.close();
  }
}

// An in-app link to a page that is the first to use a component's own sheet (the marked names', the menu's
// cinema row). React held the whole page for that sheet behind the outlet's empty fallback: the old page
// went and the screen stayed bare for 300 ms or more. The page being left stays until the next one is whole.
async function verifyArrivalIsNeverBare(browser) {
  for (const [from, to] of [
    ["/library", "/world/ep/01"],
    ["/download", "/library"],
  ]) {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    try {
      await page.goto(new URL(from, base).href, { waitUntil: "load" });
      const link = page.locator(`main a[href^="${to}"]`).first();
      await page.waitForFunction(
        (node) => Object.keys(node).some((key) => key.startsWith("__reactProps")),
        await link.elementHandle(),
      );
      const bare = await link.evaluate(async (node, path) => {
        node.scrollIntoView({ behavior: "instant", block: "center" });
        await new Promise((resolve) => setTimeout(resolve, 400));
        let last = performance.now();
        let time = 0;
        node.click();
        const arrived = () =>
          location.pathname === path && document.querySelector("main:has(h1)")?.getBoundingClientRect().height > 600;
        const leaving = document.querySelector("main");
        const end = last + 15000;
        while (performance.now() < end) {
          await new Promise((resolve) => requestAnimationFrame(resolve));
          const now = performance.now();
          const shown = [...document.querySelectorAll("main")].some((main) => main.getBoundingClientRect().height > 40);
          if (!shown && !document.querySelector(".load-gate, .archive-dive-space")) time += now - last;
          last = now;
          if (!leaving.isConnected && arrived()) return Math.round(time);
        }
        return "never arrived";
      }, to);
      assert.equal(bare, 0, `${from} -> ${to}: ms with neither page on the screen`);
    } finally {
      await page.close();
    }
  }
}

// Keep both engines and the original navigation suite by default.
const chromiumOptions = process.env.PW_CHROMIUM_EXECUTABLE
  ? { executablePath: process.env.PW_CHROMIUM_EXECUTABLE }
  : { channel: process.env.PW_BROWSER_CHANNEL ?? "chrome" };
for (const [engine, options, widths] of [
  [chromium, chromiumOptions, [320, 1440]],
  [webkit, {}, [320, 820]],
]) {
  if (engine === webkit && process.argv.includes("--chromium-only")) continue;
  const browser = await engine.launch(options);
  // Exercise the same button-focus order using the macOS WebKit key mode.
  const nextControlKey = engine === webkit && process.platform === "darwin" ? "Alt+Tab" : "Tab";
  try {
    await verifyReadingScale(browser, base, waitForEpisode);
    if (process.argv.includes("--scale-only")) continue;
    await verifyStillRecovery(browser);
    await verifyTeaserPrints(browser);
    console.log(`${engine.name()} EP.03: small teaser tabs, recovery, full portrait and rotation`);
    console.log(`${engine.name()} EP.06: still and thumbnail recovery, slow switch and phone rotation`);
    await verifyPhoneEpisodeBadge(browser);
    console.log(`${engine.name()} EP.01: portrait menu title and quotes fit the badge`);
    await verifyStaticEpisode(browser);
    console.log(`${engine.name()} 320px: episode text without scripts`);
    await verifyArrivalIsNeverBare(browser);
    console.log(`${engine.name()} 390px: the page being left stays until the next one is whole`);
    for (const width of widths) {
      const page = await browser.newPage({
        viewport: { width, height: 820 },
        reducedMotion: "reduce",
      });
      try {
        await verifyEpisodeReading(page);
        await verifyEpisodeGalleryKeyboard(page, nextControlKey);
        if (width === 320) {
          await verifySceneHistory(page, "01");
          // Visit EP.05 between EP.03 checks so both fragments load fresh.
          await verifyEnlargedStory(page);
          await verifySceneHistory(page, "09");
        }
        console.log(`${engine.name()} ${width}px: contents, keyboard, teaser, synopsis, scene index, Back`);
      } finally {
        await page.close();
      }
    }
  } finally {
    await browser.close();
  }
}
