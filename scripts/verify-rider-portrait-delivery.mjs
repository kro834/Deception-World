import assert from "node:assert/strict";
import { stat } from "node:fs/promises";
import { chromium, webkit } from "playwright";
import sharp from "sharp";
import {
  dossierImage,
  RIDER_PORTRAIT_IMAGES,
  riderPortraitImage,
} from "../src/lib/dossier-images.ts";
import { checkedUrl } from "./browser-guard.mjs";

const base = checkedUrl(process.env.BASE_URL ?? "http://127.0.0.1:18936");
const engine = process.env.BROWSER === "webkit" ? "webkit" : "chromium";
const browser = await (engine === "webkit"
  ? webkit.launch()
  : chromium.launch(
      process.env.PW_BROWSER_EXECUTABLE
        ? {
            executablePath: process.env.PW_BROWSER_EXECUTABLE,
            args: ["--disable-gpu", "--renderer-process-limit=2"],
          }
        : { channel: "chrome" },
    ));

const cases = {
  saga: ["/civilian-yuma-20260826.jpeg", "/saga-extreme-middle-20261006.jpeg"],
  realm: ["/civilian-bell-20260826.jpeg", "/rider-profile-realm.jpeg"],
  leddic: ["/civilian-leddic.jpeg", "/rider-profile-leddic.jpeg"],
  cipher: ["/civilian-cipher.jpeg", "/rider-cipher.jpeg"],
};
const publicFile = (path) => new URL(`../public${path}`, import.meta.url);
try {
  const profiles =
    process.env.PORTRAIT_COVER_ONLY === "1"
      ? []
      : [
          [390, 844, 2],
          [430, 932, 3],
          [1440, 900, 2],
        ];
  for (const [width, height, density] of profiles) {
    for (const [id, sources] of Object.entries(cases)) {
      const page = await browser.newPage({
        viewport: { width, height },
        deviceScaleFactor: density,
        ...(width < 500
          ? { hasTouch: true, ...(engine === "webkit" ? {} : { isMobile: true }) }
          : {}),
        serviceWorkers: "block",
        reducedMotion: "reduce",
      });
      const found = [];
      const errors = [];
      page.on("request", (request) => found.push(new URL(request.url()).pathname));
      page.on("pageerror", (error) => errors.push(error.message));
      await page.route("**/*", (route) =>
        new URL(route.request().url()).origin === new URL(base).origin &&
        ["GET", "HEAD"].includes(route.request().method())
          ? route.continue()
          : route.abort(),
      );
      try {
        await page.goto(new URL(`/riders/${id}`, base).href, { waitUntil: "domcontentloaded" });
        const options = [".manager-portrait-frame img", ".dossier-orbit-art"];
        const painted = [];
        for (const [index, selector] of options.entries()) {
          const art = page.locator(selector).first();
          await art.waitFor({ state: "attached" });
          await page.waitForFunction(
            (target) => document.querySelector(target)?.naturalWidth > 0,
            selector,
          );
          const image = await art.evaluate((node) => ({
            canonical: node.getAttribute("src"),
            effective: new URL(node.currentSrc).pathname,
            width: node.getBoundingClientRect().width,
            height: node.getBoundingClientRect().height,
            srcset: node.getAttribute("srcset"),
            sizes: node.getAttribute("sizes"),
          }));
          const source = sources[index];
          assert.equal(image.canonical, source);
          assert.deepEqual(
            { srcSet: image.srcset, sizes: image.sizes },
            riderPortraitImage(source),
          );
          const variants = RIDER_PORTRAIT_IMAGES[source].variants;
          const picked = variants.find(({ path }) => path === image.effective);
          assert.ok(picked, image.effective);
          const meta = await sharp(publicFile(image.effective).pathname).metadata();
          const required =
            Math.max(image.width, (image.height * meta.width) / meta.height) * density;
          assert.ok(picked.width >= required - 1, `${source}: ${picked.width}w < ${required}px`);
          const full = variants.at(-1);
          if (width === 390) {
            assert.notEqual(
              picked.path,
              full.path,
              `${id} sends its full portrait to a 390px phone`,
            );
            assert.ok(!found.includes(full.path), `${full.path} also fetched in initial view`);
          }
          const bytes = (await stat(publicFile(picked.path))).size;
          const fullBytes = (await stat(publicFile(full.path))).size;
          assert.ok(bytes <= fullBytes);
          painted.push({ candidate: picked.path, bytes, fullBytes });
        }
        const plainIdentity = page.locator(`#identity-records img[src="${sources[0]}"]`).first();
        const plainRecord = page
          .locator(`#form-records .form-pickup-visual img[src="${sources[1]}"]`)
          .first();
        assert.equal(await plainIdentity.getAttribute("srcset"), dossierImage(sources[0]).srcSet);
        assert.equal(await plainRecord.getAttribute("srcset"), dossierImage(sources[1]).srcSet);
        assert.deepEqual(errors, []);
        console.log(JSON.stringify({ engine, width, density, id, painted }));
      } finally {
        await page.close();
      }
    }
  }

  // An actual narrow PREV tap: the motion starts without waiting on the art.
  // Do not install a Playwright request route in this context: routing
  // disables the browser cache and makes identical image consumers re-fetch.
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    hasTouch: true,
    ...(engine === "webkit" ? {} : { isMobile: true }),
    serviceWorkers: "block",
  });
  try {
    const requests = [];
    page.on("request", (request) => requests.push(new URL(request.url()).pathname));
    await page.goto(new URL("/riders/lore", base).href, { waitUntil: "domcontentloaded" });
    const prev = page.locator('.manager-pagination a[href="/riders/realm"]').first();
    await prev.waitFor();
    await page.waitForFunction(() => {
      const link = document.querySelector('.manager-pagination a[href="/riders/realm"]');
      return link && Object.keys(link).some((key) => key.startsWith("__reactProps$"));
    });
    await page.evaluate(() => {
      const documentImages = document.documentElement;
      documentImages.dataset.testPortraitCover = "";
      const capture = () => {
        const image = document.querySelector(".load-gate .dwc-carry .is-file img");
        if (!image?.currentSrc) return;
        documentImages.dataset.testPortraitCover = JSON.stringify({
          source: new URL(image.currentSrc).pathname,
          srcset: image.getAttribute("srcset"),
          sizes: image.getAttribute("sizes"),
          fit: getComputedStyle(image).objectFit,
        });
      };
      const observer = new MutationObserver(capture);
      observer.observe(documentImages, { childList: true, subtree: true });
      document.addEventListener("load", capture, true);
    });
    const previousRequests = requests.length;
    await prev.tap();
    await page.waitForURL((url) => url.pathname === "/riders/realm");
    const source = cases.realm[0];
    const portrait = page.locator(
      `main[data-rider="realm"] .manager-portrait-frame img[src="${source}"]`,
    );
    await portrait.waitFor({ state: "attached" });
    await portrait.evaluate((image) => image.decode());
    const hero = await portrait.evaluate((image) => ({
      source: new URL(image.currentSrc).pathname,
      srcset: image.getAttribute("srcset"),
      sizes: image.getAttribute("sizes"),
    }));
    const paintedCover = await page.evaluate(() =>
      JSON.parse(document.documentElement.dataset.testPortraitCover || "null"),
    );
    assert.deepEqual(paintedCover, { ...hero, fit: "cover" });
    const variants = new Set(RIDER_PORTRAIT_IMAGES[source].variants.map(({ path }) => path));
    variants.add(source);
    assert.deepEqual(
      requests.slice(previousRequests).filter((request) => variants.has(request)),
      [hero.source],
      "the cold transition and destination use a single portrait request",
    );
    console.log(JSON.stringify({ engine, journey: "cold rider file flip", hero, paintedCover }));
  } finally {
    await page.close();
  }
} finally {
  await browser.close();
}
