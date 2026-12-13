import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { chromium, webkit } from "playwright";
import sharp from "sharp";
import { DREAM_POSTERS } from "../src/components/dream-chapter/dream-chapter-data.ts";
import {
  DREAM_CONSOLE_SIZES,
  DREAM_PROGRAMME_PRINTS,
  posterImage,
} from "../src/lib/thumbnail-images.ts";

// Run against a fresh local preview after the poster assets have been built.
const base = process.env.BASE_URL || "http://localhost:8082";
const engine = process.env.PW_ENGINE === "webkit" ? "webkit" : "chromium";
const browserType = engine === "webkit" ? webkit : chromium;
const browser = await browserType.launch(
  engine === "webkit" ? {} : process.env.PW_CHROMIUM_EXECUTABLE
    ? { executablePath: process.env.PW_CHROMIUM_EXECUTABLE }
    : { channel: process.env.PW_BROWSER_CHANNEL || "chrome" },
);

const viewports = [
  { name: "iphone-375", width: 375, height: 812 },
  { name: "iphone-390", width: 390, height: 844 },
  { name: "ipad-1024", width: 1024, height: 768 },
  { name: "ipad-1194", width: 1194, height: 834 },
];

const tabs = (page) => page.locator('.dream-poster-thumbnails [role="tab"]');
const selectedTab = (page) =>
  page.locator('.dream-poster-thumbnails [role="tab"][aria-selected="true"]');
const currentImage = (page) => page.locator(".dream-poster-current > img");

async function openPosterArchive(page) {
  await page.goto(new URL("/dream-chapter", base).href, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(
    () =>
      document.documentElement.dataset.dreamChapter === "true" &&
      !document.documentElement.hasAttribute("data-route-scroll-settling") &&
      document.querySelectorAll('.dream-poster-thumbnails [role="tab"]').length === 15 &&
      document.querySelector(".dream-screening-trigger:not(:disabled)"),
  );
  await page
    .locator(".dream-poster-stage")
    .evaluate((node) => node.scrollIntoView({ block: "center", behavior: "instant" }));
  await currentImage(page).waitFor({ state: "visible" });
}

async function safeClick(page, locator) {
  await locator.evaluate((node) =>
    node.scrollIntoView({ block: "center", inline: "center", behavior: "instant" }),
  );
  await page.waitForTimeout(200);
  const point = await locator.evaluate((node) => {
    const rect = node.getBoundingClientRect();
    const candidates = [
      [0.5, 0.5],
      [0.25, 0.5],
      [0.75, 0.5],
      [0.5, 0.25],
      [0.5, 0.75],
    ];
    for (const [horizontal, vertical] of candidates) {
      const x = rect.left + rect.width * horizontal;
      const y = rect.top + rect.height * vertical;
      const hit = document.elementFromPoint(x, y);
      if (hit && node.contains(hit)) return { x, y };
    }
    return null;
  });
  assert.ok(point, "poster control must have a genuinely unobstructed hit target");
  await page.mouse.click(point.x, point.y);
}

async function assertArtwork(image, index, label, zoomed = false) {
  const poster = DREAM_POSTERS[index];
  const stem = `/dream-chapter-poster-${String(index + 1).padStart(2, "0")}`;
  assert.equal(poster.src, `${stem}.jpeg`, label);
  const { source, variants } = DREAM_PROGRAMME_PRINTS[poster.src];
  assert.equal(source, poster.src, label);
  const full = variants.at(-1);
  assert.equal(full.path, `${stem}-delivery.webp`, label);
  const result = await image.evaluate(async (node, checkOrientation) => {
    await node.decode();
    const src = node.currentSrc;
    // naturalWidth on a width-descriptor srcset is density-corrected.
    // Decode this exact URL alone to read the file's physical dimensions.
    const file = new Image();
    file.src = src;
    await file.decode();
    const style = getComputedStyle(node);
    const matrix = style.transform === "none" ? new DOMMatrix() : new DOMMatrix(style.transform);
    let sample;
    if (checkOrientation) {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 16;
      const ctx = canvas.getContext("2d");
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(node, 0, 0, 16, 16);
      sample = Array.from(ctx.getImageData(0, 0, 16, 16).data);
    }
    return {
      decoded: node.complete && node.naturalWidth > 0 && node.currentSrc === src,
      src,
      fallback: node.getAttribute("src"),
      srcSet: node.srcset,
      sizes: node.sizes,
      physical: [file.naturalWidth, file.naturalHeight],
      box: [node.clientWidth, node.clientHeight],
      alt: node.alt,
      fit: style.objectFit,
      position: style.objectPosition,
      upright:
        matrix.a > Math.abs(matrix.b) &&
        matrix.d > Math.abs(matrix.c) &&
        (!style.rotate || ["none", "0deg"].includes(style.rotate)) &&
        !style.scale?.includes("-"),
      sample,
    };
  }, index === 8);
  assert.ok(result.decoded, `${label}: selected poster decoded`);
  assert.equal(result.alt, poster.alt, label);
  assert.equal(result.fit, "contain", label);
  assert.equal(result.position, zoomed || index >= 8 ? "50% 50%" : poster.position, label);
  assert.ok(result.upright, `${label}: no CSS rotation or reflection`);
  assert.equal(result.fallback, full.path, label);
  if (zoomed) {
    assert.equal(result.srcSet, full.path, label);
    assert.equal(result.sizes, "", label);
    assert.deepEqual(result.box, [poster.width, poster.height], `${label}: 100% zoom`);
    assert.deepEqual(result.physical, [poster.width, poster.height], label);
  } else {
    const expected = variants.map(({ path, width }) => `${path} ${width}w`).join(", ");
    assert.equal(result.srcSet, expected, label);
    assert.equal(result.sizes, posterImage(poster.src, DREAM_CONSOLE_SIZES).sizes, label);
  }
  const candidate = (zoomed ? [full] : variants).find(
    ({ path }) => new URL(path, base).href === result.src,
  );
  assert.ok(candidate, `${label}: unexpected print ${result.src}`);
  const [width, height] = result.physical;
  assert.equal(width, candidate.width, `${label}: physical candidate width`);
  assert.ok(
    Math.abs(height - (width * poster.height) / poster.width) < 1,
    `${label}: uncropped proportions`,
  );
  if (index === 8) {
    // The figure in attachment 1 is intentionally upside down. Compare the
    // decoded pixels to the supplied master, including both ends of the print.
    const master = await sharp(fileURLToPath(new URL(`../public${source}`, import.meta.url)))
      .resize(16, 16, { fit: "fill" }).ensureAlpha().raw().toBuffer();
    const error = (rotate) => master.reduce((sum, value, i) => {
      const pixel = Math.floor(i / 4);
      const offset = rotate ? 4 * (master.length / 4 - 1 - pixel) + (i % 4) : i;
      return sum + Math.abs(value - result.sample[offset]);
    }, 0);
    assert.ok(error(false) < error(true), `${label}: preserve poster 09's supplied orientation`);
  }
}

async function assertSelectedImage(page, expectedIndex, label) {
  await page.waitForFunction(
    (index) =>
      document.querySelector('.dream-poster-thumbnails [role="tab"][aria-selected="true"]')?.id ===
        `dream-poster-tab-${index}` &&
      document.querySelector(".dream-poster-current")?.getAttribute("aria-busy") === "false" &&
      document.querySelector(".dream-poster-load-status")?.hidden,
    expectedIndex,
  );
  const selected = selectedTab(page);
  const id = `dream-poster-tab-${expectedIndex}`;
  assert.equal(await selected.count(), 1, `${label}: exactly one poster tab is selected`);
  assert.equal(await selected.getAttribute("id"), id);
  assert.equal(
    await selected.getAttribute("aria-label"),
    `${expectedIndex + 1}番: ${DREAM_POSTERS[expectedIndex].alt}`,
  );
  assert.equal(await page.locator(".dream-poster-current").getAttribute("aria-labelledby"), id);
  await assertArtwork(currentImage(page), expectedIndex, label);
}

async function assertScreeningZoom(page, index, label) {
  await safeClick(page, page.locator(".dream-screening-trigger"));
  const room = page.locator(".dream-screening-dialog[open]");
  const image = room.locator(".dream-screening-picture > img");
  await image.waitFor({ state: "visible" });
  const selected = room.locator('.dream-screening-filmstrip [aria-current="true"]');
  assert.equal(await selected.count(), 1, label);
  assert.equal(await selected.getAttribute("data-poster-index"), String(index), label);
  const zoom = room.locator(".dream-screening-zoom");
  await safeClick(page, zoom);
  assert.equal(await zoom.getAttribute("aria-pressed"), "true", label);
  await assertArtwork(image, index, `${label}: screening room`, true);
  await page.keyboard.press("Escape");
  await room.waitFor({ state: "detached" });
  await assertSelectedImage(page, index, `${label}: back from zoom`);
}

async function assertPosterGeometry(page, viewport, expectContain = true) {
  const geometry = await page.locator(".dream-poster-current").evaluate((figure) => {
    const image = figure.querySelector("img");
    const caption = figure.querySelector("figcaption");
    if (!image || !caption) throw new Error("poster image or caption is missing");
    const frame = figure.getBoundingClientRect();
    const captionRect = caption.getBoundingClientRect();
    return {
      objectFit: getComputedStyle(image).objectFit,
      overflow: getComputedStyle(figure).overflow,
      captionInside:
        captionRect.left >= frame.left - 1 &&
        captionRect.right <= frame.right + 1 &&
        captionRect.top >= frame.top - 1 &&
        captionRect.bottom <= frame.bottom + 1,
    };
  });
  if (expectContain)
    assert.equal(geometry.objectFit, "contain", `${viewport.name}: full poster uses contain`);
  assert.equal(geometry.overflow, "hidden", `${viewport.name}: poster figure clips its contents`);
  assert.equal(geometry.captionInside, true, `${viewport.name}: caption stays inside the figure`);
}

async function assertReachableTargets(page, viewport) {
  const allTabs = tabs(page);
  for (let index = 0; index < 15; index += 1) {
    const tab = allTabs.nth(index);
    await tab.evaluate((node) =>
      node.scrollIntoView({ block: "nearest", inline: "center", behavior: "instant" }),
    );
    const metrics = await tab.evaluate((node) => {
      const tabRect = node.getBoundingClientRect();
      const stripRect = node.parentElement?.getBoundingClientRect();
      if (!stripRect) throw new Error("thumbnail strip is missing");
      return {
        width: tabRect.width,
        height: tabRect.height,
        visible:
          tabRect.left >= stripRect.left - 1 &&
          tabRect.right <= stripRect.right + 1 &&
          tabRect.top >= stripRect.top - 1 &&
          tabRect.bottom <= stripRect.bottom + 1,
      };
    });
    assert.ok(
      metrics.width >= 44 && metrics.height >= 44,
      `${viewport.name}: tab ${index + 1} is at least 44px`,
    );
    if (viewport.width >= 1024) {
      assert.equal(
        metrics.visible,
        true,
        `${viewport.name}: tab ${index + 1} is reachable in the thumbnail strip`,
      );
    }
  }
}

async function assertKeyboardNavigation(page, viewport) {
  const first = tabs(page).first();
  await first.focus();
  await page.keyboard.press("End");
  await assertSelectedImage(page, 14, `${viewport.name}: End`);
  assert.equal(await selectedTab(page).evaluate((node) => document.activeElement === node), true);

  await page.keyboard.press("ArrowRight");
  await assertSelectedImage(page, 0, `${viewport.name}: ArrowRight wraps from 15 to 1`);
  await page.keyboard.press("End");
  await page.keyboard.press("Home");
  await assertSelectedImage(page, 0, `${viewport.name}: Home`);

  // Focus in the poster stage pauses autoplay; this short stability check catches an immediate race.
  const focusedId = await selectedTab(page).getAttribute("id");
  await page.waitForTimeout(1_300);
  assert.equal(
    await selectedTab(page).getAttribute("id"),
    focusedId,
    `${viewport.name}: focused tab remains selected`,
  );
}

async function assertControls(page, viewport) {
  const lock = page.locator(".dream-poster-lock");
  const reset = page.locator(".dream-poster-reset");
  const shuffle = page.locator(".dream-poster-shuffle");

  // Keyboard selection intentionally locks autoplay in the existing component.
  if ((await lock.getAttribute("aria-pressed")) === "true") await safeClick(page, lock);
  await safeClick(page, lock);
  assert.equal(await lock.getAttribute("aria-pressed"), "true", `${viewport.name}: lock engages`);
  await safeClick(page, lock);
  assert.equal(await lock.getAttribute("aria-pressed"), "false", `${viewport.name}: lock releases`);

  await safeClick(page, shuffle);
  await page.waitForFunction(
    () => document.querySelector(".dream-poster-shuffle")?.getAttribute("aria-busy") === "true",
    undefined,
    { timeout: 2_000 },
  );
  await page.waitForFunction(
    () => document.querySelector(".dream-poster-shuffle")?.getAttribute("aria-busy") === "false",
    undefined,
    { timeout: 4_000 },
  );
  const selectedId = await selectedTab(page).getAttribute("id");
  const selectedIndex = Number(selectedId?.replace("dream-poster-tab-", ""));
  assert.ok(
    Number.isInteger(selectedIndex) && selectedIndex >= 0 && selectedIndex < 15,
    `${viewport.name}: shuffle settles on an in-range poster`,
  );
  await assertSelectedImage(page, selectedIndex, `${viewport.name}: shuffled poster`);

  await safeClick(page, reset);
  await assertSelectedImage(page, 0, `${viewport.name}: reset returns to poster 1`);
}

async function assertPageScrolls(page, viewport) {
  const scroll = await page.evaluate(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
    const before = scrollY;
    window.scrollBy({ top: 240, behavior: "instant" });
    return {
      before,
      after: scrollY,
      rootOverflow: getComputedStyle(document.documentElement).overflowY,
      bodyOverflow: getComputedStyle(document.body).overflowY,
    };
  });
  assert.ok(scroll.after > scroll.before, `${viewport.name}: document scrolling remains unlocked`);
  assert.notEqual(scroll.rootOverflow, "hidden", `${viewport.name}: root is not scroll-locked`);
  assert.notEqual(scroll.bodyOverflow, "hidden", `${viewport.name}: body is not scroll-locked`);
}

try {
  for (const viewport of viewports) {
    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      hasTouch: true,
      isMobile: engine === "chromium" && viewport.width < 600,
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));

    await openPosterArchive(page);
    assert.equal(await tabs(page).count(), 15, `${viewport.name}: all 15 poster tabs render`);
    await assertPosterGeometry(page, viewport, false);
    await assertReachableTargets(page, viewport);

    for (let index = 0; index < 15; index += 1) {
      await safeClick(page, tabs(page).nth(index));
      await assertSelectedImage(
        page,
        index,
        `${viewport.name}: tab ${String(index + 1).padStart(2, "0")}`,
      );
      await assertPosterGeometry(page, viewport);
      if ([8, 9, 13].includes(index))
        await assertScreeningZoom(page, index, `${viewport.name}: poster ${index + 1}`);
    }

    await assertKeyboardNavigation(page, viewport);
    await assertControls(page, viewport);
    await assertPageScrolls(page, viewport);
    assert.deepEqual(errors, [], `${viewport.name}: page errors`);
    console.log(`${engine} ${viewport.name}: 15-poster archive passed`);
    await context.close();
  }
} finally {
  await browser.close();
}
