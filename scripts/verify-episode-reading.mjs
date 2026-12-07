import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";

const base = process.env.BASE_URL ?? "http://127.0.0.1:4473";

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
  await synopsis.locator(":scope > summary").click();
  assert.equal(await synopsis.evaluate((node) => node.open), true);

  const toc = page.getByRole("navigation", { name: "このエピソードの目次" });
  await toc.getByRole("link", { name: "画像集" }).press("Enter");
  await page.waitForURL((url) => url.hash === "#ep-gallery");
  await page.waitForFunction(() => {
    const topbar = document.querySelector(".manager-topbar");
    const section = document.getElementById("ep-gallery");
    return (
      section === document.activeElement &&
      section.getBoundingClientRect().top >= topbar.getBoundingClientRect().bottom &&
      section.querySelector("h2").getBoundingClientRect().bottom <= innerHeight
    );
  });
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

for (const [engine, options, widths] of [
  [chromium, { channel: process.env.PW_BROWSER_CHANNEL ?? "chrome" }, [320, 1440]],
  [webkit, {}, [320, 820]],
]) {
  const browser = await engine.launch(options);
  // Exercise the same button-focus order using the macOS WebKit key mode.
  const nextControlKey = engine === webkit && process.platform === "darwin" ? "Alt+Tab" : "Tab";
  try {
    for (const width of widths) {
      const page = await browser.newPage({
        viewport: { width, height: 820 },
        reducedMotion: "reduce",
      });
      try {
        await verifyEpisodeReading(page);
        await verifyEpisodeGalleryKeyboard(page, nextControlKey);
        console.log(`${engine.name()} ${width}px: contents, keyboard, teaser, synopsis, Back`);
      } finally {
        await page.close();
      }
    }
  } finally {
    await browser.close();
  }
}
