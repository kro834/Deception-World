import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium, webkit } from "playwright";
import { GALLERY_ARTWORKS } from "../src/components/gallery/gallery-data.ts";

const base = process.env.BASE_URL ?? "http://127.0.0.1:4413";
const output = process.env.OUTPUT_DIR ?? "output/playwright/gallery-viewer-polish";
const work = GALLERY_ARTWORKS[0];
const navigationWork = GALLERY_ARTWORKS[19];
const nextNavigationWork = GALLERY_ARTWORKS[20];
const results = [];
// WebKit can stop drawing a page for seconds while its pictures arrive. The
// artwork is ready meanwhile, but a wait that looks once per frame never
// learns of it. Look by the clock; the conditions are the same.
const byClock = { polling: 100 };
await mkdir(output, { recursive: true });

// At 320px the selected file is 480w, but both the fallback src and the
// requested zoom are 900w. Hold the 900w response to inspect the handoff.
async function checkResponsiveZoom(browser, engine) {
  const page = await browser.newPage({
    viewport: { width: 320, height: 740 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true,
  });
  const sample = GALLERY_ARTWORKS.find((entry) => entry.id === "g03");
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  let zooming = false;
  try {
    await page.route("**/*", async (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== new URL(base).origin) return route.abort();
      if (zooming && url.pathname === sample.medium) await gate;
      await route.continue();
    });
    await page.goto(`${base}/gallery?work=${sample.id}`, { waitUntil: "domcontentloaded" });
    const fit = page.locator('.gallery-viewer[open] .gallery-image-full[data-ready="true"]');
    await fit.waitFor();
    const original = await fit.elementHandle();
    const selected = await original.evaluate((image) => image.currentSrc);
    assert.notEqual(new URL(selected).pathname, sample.medium);
    zooming = true;
    const requested = page.waitForRequest((r) => new URL(r.url()).pathname === sample.medium);
    await page.getByRole("button", { name: "2倍で鑑賞", exact: true }).tap();
    await requested;
    const kept = await original.evaluate(async (image, previous) => {
      for (let i = 0; i < 6; i++) {
        await new Promise(requestAnimationFrame);
        const box = image.getBoundingClientRect();
        const viewport = image.closest(".gallery-image-viewport")?.getBoundingClientRect();
        if (!image.isConnected || !image.complete || !image.naturalWidth ||
            image.currentSrc !== previous || getComputedStyle(image).opacity !== "1" ||
            !viewport || box.width < viewport.width * 1.9 ||
            Math.abs(box.top + box.height / 2 - viewport.top - viewport.height / 2) > 2)
          return false;
      }
      return true;
    }, selected);
    assert.equal(kept, true, "every pending zoom frame keeps the fitted artwork centered");
    const message = await page.locator(".gallery-image-status").boundingBox();
    const windowBox = await page.locator(".gallery-image-viewport").boundingBox();
    assert.ok(message && windowBox && message.x >= windowBox.x &&
      message.x + message.width <= windowBox.x + windowBox.width &&
      message.y >= windowBox.y && message.y + message.height <= windowBox.y + windowBox.height,
      "the pending zoom message must not pan off the edge");
    release();
    await fit.waitFor();
    assert.equal(await fit.evaluate((img) => new URL(img.currentSrc).pathname), sample.medium);
    assert.equal(await original.evaluate((img) => img.isConnected), false);
    await original.dispose();
    console.log(`${engine} 320px: responsive preview stayed visible through zoom`);
  } finally {
    release();
    await page.close();
  }
}

for (const engine of ["chromium", "webkit"]) {
  const browser = await (engine === "webkit"
    ? webkit.launch()
    : chromium.launch({ channel: "chrome" }));
  try {
    await checkResponsiveZoom(browser, engine);
    for (const width of [320, 834]) {
      const context = await browser.newContext({
        viewport: { width, height: 844 },
        hasTouch: true,
      });
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto(`${base}/gallery`, { waitUntil: "networkidle" });
      await page.locator(".gallery-search input").fill("020-022");
      await page.waitForFunction(
        () => document.querySelectorAll(".gallery-work-open").length === 3,
        null,
        byClock,
      );
      const opener = page.locator(
        `[data-gallery-artwork="${navigationWork.id}"] .gallery-work-open`,
      );
      await opener.scrollIntoViewIfNeeded();
      await opener.focus();
      const readingPosition = await page.evaluate(() => scrollY);
      await page.keyboard.press("Enter");
      const dialog = page.locator(".gallery-viewer[open]");
      const image = dialog.locator(".gallery-image-full");
      const viewport = dialog.locator(".gallery-image-viewport");
      await page.waitForFunction(
        () => document.querySelector('.gallery-image-full[data-ready="true"]'),
        null,
        byClock,
      );
      // A closed disclosure can expose rectangles for descendants the browser
      // refuses to focus. Check actual sequential keyboard navigation both ways.
      const toolsSummary = dialog.locator(".gallery-viewer-tools:not([open]) > summary");
      await toolsSummary.focus();
      await page.keyboard.press("Tab");
      assert.ok(
        await dialog
          .locator(".gallery-image-toolbar button")
          .evaluate((node) => node === document.activeElement),
        "closed artwork settings trapped forward Tab",
      );
      await page.keyboard.press("Shift+Tab");
      assert.ok(
        await toolsSummary.evaluate((node) => node === document.activeElement),
        "closed artwork settings trapped reverse Tab",
      );
      // Wait for the dialog entrance to settle before measuring touch targets.
      // That wait counts frames, and a pointer's move gets a stopped page drawn.
      await page.mouse.move(0, 0);
      await page.mouse.move(1, 1);
      await page.getByRole("button", { name: "2倍で鑑賞", exact: true }).click({ trial: true });
      // 2026-11-28: the fitted viewer shows the artwork's display-size source
      // (work.medium) and only fetches the full one when zoomed (2026-11-07,
      // d5bc48b2 "Select gallery artwork by display size"), so the fitted src
      // is no longer work.full.
      assert.equal(
        await image.getAttribute("src"),
        navigationWork.medium,
        "fitted artwork source changed",
      );
      assert.equal(await image.evaluate((node) => getComputedStyle(node).objectFit), "contain");
      assert.ok(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth + 1));
      const zoom = await dialog.locator(".gallery-image-toolbar button").boundingBox();
      const comment = await dialog.locator(".discussion-trigger--viewer").boundingBox();
      const mat = await viewport.boundingBox();
      await page.screenshot({ path: `${output}/${engine}-${width}-fit.png` });
      for (const [name, box] of Object.entries({ zoom, comment })) {
        assert.ok(
          box && box.width >= 44 && box.height >= 44 &&
            box.x >= 0 && box.x + box.width <= page.viewportSize().width &&
            box.y >= 0 && box.y + box.height <= mat.y + 0.5,
          `${name} must fit above the artwork at ${width}px: ${JSON.stringify({ box, mat })}`,
        );
      }
      assert.ok(comment.x + comment.width <= zoom.x, "comment overlaps the zoom control");
      await page.getByRole("button", { name: "2倍で鑑賞", exact: true }).click();
      assert.ok(await viewport.evaluate((node) => document.activeElement === node));
      const title = await dialog.locator("h2").innerText();
      const before = await viewport.evaluate((node) => node.scrollLeft);
      await page.keyboard.press("ArrowRight");
      assert.ok(await viewport.evaluate((node) => node.scrollLeft > 0));
      assert.ok((await viewport.evaluate((node) => node.scrollLeft)) > before, "arrow did not pan");
      assert.equal(await dialog.locator("h2").innerText(), title, "zoom arrow navigated away");
      assert.match(
        await viewport.evaluate((node) => getComputedStyle(node).touchAction),
        /pinch-zoom|manipulation/,
      );
      const artworkPoint = () =>
        viewport.evaluate(
          (node, artwork) => {
            const scale = Math.min(
              node.scrollWidth / artwork.width,
              node.scrollHeight / artwork.height,
            );
            const imageWidth = artwork.width * scale;
            const imageHeight = artwork.height * scale;
            return {
              x:
                (node.scrollLeft + node.clientWidth / 2 - (node.scrollWidth - imageWidth) / 2) /
                imageWidth,
              y:
                (node.scrollTop + node.clientHeight / 2 - (node.scrollHeight - imageHeight) / 2) /
                imageHeight,
            };
          },
          { width: navigationWork.width, height: navigationWork.height },
        );
      const beforeResize = await artworkPoint();
      await page.setViewportSize({ width: 844, height: width });
      await page.waitForTimeout(120);
      const afterResize = await artworkPoint();
      assert.ok(
        Math.abs(beforeResize.x - afterResize.x) < 0.02 &&
          Math.abs(beforeResize.y - afterResize.y) < 0.02,
        `rotation lost the viewed artwork point: ${JSON.stringify({ beforeResize, afterResize })}`,
      );
      await page.setViewportSize({ width, height: 844 });
      await page.getByRole("button", { name: "全体を表示", exact: true }).click();
      assert.ok(
        await dialog
          .locator(".gallery-image-toolbar button")
          .evaluate((node) => node === document.activeElement),
      );
      // Returning from zoom focuses an image control that is remounted for the
      // next artwork. Both arrows must keep working across that unmount.
      const frozenPosition = await page.evaluate(() => ({
        scroll: scrollY,
        bodyTop: document.body.style.top,
      }));
      for (const [key, expected] of [
        ["ArrowRight", nextNavigationWork],
        ["ArrowLeft", navigationWork],
      ]) {
        await page.keyboard.press(key);
        assert.equal(await image.getAttribute("src"), expected.medium); // 2026-11-28: fitted view = medium source (d5bc48b2)
        assert.ok(
          await dialog.evaluate((node) => node === document.activeElement),
          `focus left the persistent dialog after ${key}`,
        );
        const transitionWidth = await dialog.evaluate((node) => {
          const stage = node.querySelector(".gallery-viewer-stage");
          const transition = stage.getAnimations()[0];
          // Sample the leading edge before the slide returns to its resting bounds.
          if (transition) {
            transition.pause();
            transition.currentTime = 0;
          }
          const overflow = node.scrollWidth - node.clientWidth;
          transition?.play();
          return { overflow, animated: Boolean(transition) };
        });
        assert.equal(transitionWidth.animated, true, "artwork transition did not start");
        assert.ok(transitionWidth.overflow <= 1, "artwork slide widened the dialog");
      }
      // Navigation from stable header/footer buttons must retain those controls.
      for (const control of [
        dialog.locator(".gallery-viewer-footer button").last(),
        page.getByRole("button", { name: "閉じる", exact: true }),
      ]) {
        await control.focus();
        for (const [key, expected] of [
          ["ArrowRight", nextNavigationWork],
          ["ArrowLeft", navigationWork],
        ]) {
          await page.keyboard.press(key);
          assert.equal(await image.getAttribute("src"), expected.medium); // 2026-11-28: fitted view = medium source (d5bc48b2)
          assert.ok(await control.evaluate((node) => node === document.activeElement));
        }
      }
      assert.deepEqual(
        await page.evaluate(() => ({ scroll: scrollY, bodyTop: document.body.style.top })),
        frozenPosition,
      );
      await page.screenshot({ path: `${output}/${engine}-${width}-viewer.png` });
      await page.getByRole("button", { name: "閉じる", exact: true }).click();
      await page.waitForFunction(
        () => !document.body.hasAttribute("data-gallery-viewer-lock"),
        null,
        byClock,
      );
      assert.ok(await opener.evaluate((node) => node === document.activeElement));
      assert.ok(Math.abs((await page.evaluate(() => scrollY)) - readingPosition) <= 2);
      assert.deepEqual(errors, []);
      await context.close();

      for (const fallback of [false, true]) {
        const recovery = await browser.newContext({ viewport: { width, height: 844 } });
        const recoveryPage = await recovery.newPage();
        let succeed = false;
        let release;
        let gate;
        // 2026-11-28: the viewer now requests display-size candidates from the work's
        // srcSet / fullSrcSet as well as work.medium and work.full (2026-11-07, d5bc48b2),
        // Fail every size from the first request. At 834px WebKit can reuse the
        // grid's 480w image in the viewer without a second network request.
        const ladder = new Set(
          [work.full, work.medium, work.srcSet, work.fullSrcSet]
            .flatMap((entry) => entry.split(","))
            .map((entry) => entry.trim().split(" ")[0]),
        );
        let blocked = 0;
        await recoveryPage.route("**/gallery/**", async (route) => {
          const url = new URL(route.request().url());
          if (!ladder.has(url.pathname)) return route.continue();
          if (url.searchParams.has("retry") && gate) await gate;
          if (succeed) return route.continue();
          // The primary src and standard fallback use the same medium URL.
          // Give only the separately mounted fallback a successful response.
          if (
            fallback &&
            url.pathname === work.medium &&
            (await recoveryPage.locator(`.gallery-image-preview[src="${work.medium}"]`).count())
          )
            return route.continue();
          blocked++;
          return route.abort();
        });
        await recoveryPage.goto(`${base}/gallery`, { waitUntil: "networkidle" });
        await recoveryPage
          .locator(`[data-gallery-artwork="${work.id}"] .gallery-work-open`)
          .click();
        const retry = recoveryPage.getByRole("button", {
          name: fallback ? "高画質を再読み込み" : "再読み込み",
          exact: true,
        });
        await retry.waitFor();
        assert.ok(blocked > 0, "the recovery fixture must actually interrupt delivery");
        if (!fallback) {
          // A second failure must return focus to the newly rendered retry control.
          gate = new Promise((resolve) => {
            release = resolve;
          });
          await retry.click();
          assert.ok(
            await recoveryPage
              .locator(".gallery-image-viewport")
              .evaluate((node) => node === document.activeElement),
          );
          // Focus starts on a programmatically focusable image. Walk the
          // neighbouring controls before returning focus to await the retry.
          const heldViewport = recoveryPage.locator(".gallery-image-viewport");
          for (const [key, selector] of [
            ["Tab", '.gallery-viewer-stage button[aria-label$="のコメントを開く"]'],
            ["Shift+Tab", ".gallery-viewer-tools > summary"],
          ]) {
            await recoveryPage.keyboard.press(key);
            assert.ok(await recoveryPage.locator(selector).first().evaluate(
              (node) => node === document.activeElement,
            ), `${key} continues from the retry viewport`);
            await heldViewport.focus();
          }
          release();
          await retry.waitFor();
          assert.ok(await retry.evaluate((node) => node === document.activeElement));
        }
        gate = new Promise((resolve) => {
          release = resolve;
        });
        succeed = true;
        await retry.click();
        assert.ok(
          await recoveryPage
            .locator(".gallery-image-viewport")
            .evaluate((node) => node === document.activeElement),
        );
        if (fallback) {
          const retained = recoveryPage.locator('.gallery-image-preview[data-ready="true"]');
          assert.ok(await retained.isVisible(), "the standard image disappears during the retry");
          assert.ok(await retained.evaluate((image) => image.naturalWidth > 0));
          // Waiting does not grant permission to steal focus from a new action.
          await recoveryPage.keyboard.press("Tab");
          await recoveryPage.evaluate(() => {
            window.galleryRetryFocusTarget = document.activeElement;
          });
        }
        release();
        await recoveryPage.waitForFunction(
          () => document.querySelector('.gallery-image-full[data-ready="true"]'),
          null,
          byClock,
        );
        assert.equal(
          await recoveryPage.locator(".gallery-image-viewport img").count(),
          1,
          "recovery leaves more than one artwork image",
        );
        if (fallback) {
          assert.ok(
            await recoveryPage.evaluate(
              () => document.activeElement === window.galleryRetryFocusTarget,
            ),
          );
        } else {
          assert.ok(
            await recoveryPage
              .getByRole("button", { name: "2倍で鑑賞", exact: true })
              .evaluate((node) => node === document.activeElement),
          );
        }
        await recovery.close();
      }
      results.push({
        engine,
        width,
        passed: true,
        checks: [
          "fit",
          "zoom-pan",
          "unzoom-right-left-focus",
          "header-footer-navigation-focus",
          "resize",
          "pinch-contract",
          "close-focus",
          "retry-error-focus",
          "retry-success-focus",
          "retry-tab-priority",
        ],
      });
      console.log(`${engine} ${width}px: viewer and retry focus passed`);
    }
  } finally {
    await browser.close();
  }
}
await writeFile(`${output}/results.json`, `${JSON.stringify(results, null, 2)}\n`);
