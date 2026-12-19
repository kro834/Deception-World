import assert from "node:assert/strict";
import { stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium, devices, webkit } from "playwright";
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
        : { channel: process.env.PW_BROWSER_CHANNEL || "chrome" },
    ));

const cases = {
  saga: ["/civilian-yuma-20260826.jpeg", "/saga-extreme-middle-20261006.jpeg"],
  realm: ["/civilian-bell-20260826.jpeg", "/rider-profile-realm.jpeg"],
  lore: ["/civilian-lore.jpeg"],
  leddic: ["/civilian-leddic.jpeg", "/rider-profile-leddic.jpeg"],
  argenome: ["/civilian-argenome.jpeg"],
  "over-zeztz": ["/character-james-20260829.jpg"],
  cipher: ["/civilian-cipher.jpeg", "/rider-cipher.jpeg"],
};
const publicFile = (path) => new URL(`../public${path}`, import.meta.url);
try {
  const profiles =
    process.env.PORTRAIT_COVER_ONLY === "1"
      ? []
      : [
          [320, 568, 2],
          [390, 844, 2],
          [430, 932, 3],
          [900, 600, 2],
          [900, 600, 3],
          [1099, 810, 2],
          [1099, 810, 3],
          [1100, 744, 2],
          [1100, 744, 3],
          [1440, 900, 2],
          [1440, 900, 3],
          [1920, 1080, 3],
        ];
  for (const [width, height, density] of profiles) {
    for (const [id, sources] of Object.entries(cases)) {
      // Check the breakpoint matrix with one 360/720/full, one 640/full
      // and one 360/720 file. Keep all routes on phone and 1440px @2.
      if (
        width >= 900 &&
        !(width === 1440 && density === 2) &&
        !["lore", "cipher", "over-zeztz"].includes(id)
      )
        continue;
      const ipad = id === "over-zeztz" && width >= 900 && width <= 1100;
      const page = await browser.newPage({
        viewport: { width, height },
        deviceScaleFactor: density,
        ...(ipad ? { userAgent: devices["iPad Pro 11"].userAgent, hasTouch: true } : {}),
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
        for (const [index, source] of sources.entries()) {
          const selector = options[index];
          // The streamed image can already be decoded in React's hidden
          // staging container. Measure the unique frame the reader can see.
          const art = page.locator(`${selector}:visible`);
          await art.waitFor({ state: "visible" });
          await art.evaluate((node) => node.decode());
          const image = await art.evaluate((node) => ({
            canonical: node.getAttribute("src"),
            naturalWidth: node.naturalWidth,
            effective: new URL(node.currentSrc).pathname,
            width: node.getBoundingClientRect().width,
            height: node.getBoundingClientRect().height,
            fit: getComputedStyle(node).objectFit,
            srcset: node.getAttribute("srcset"),
            sizes: node.getAttribute("sizes"),
          }));
          assert.equal(image.canonical, source);
          assert.ok(image.naturalWidth > 0, `${id} decoded ${source}`);
          assert.deepEqual(
            { srcSet: image.srcset, sizes: image.sizes },
            riderPortraitImage(source),
          );
          const variants = RIDER_PORTRAIT_IMAGES[source].variants;
          const picked = variants.find(({ path }) => path === image.effective);
          assert.ok(picked, image.effective);
          const meta = await sharp(fileURLToPath(publicFile(image.effective))).metadata();
          assert.ok(image.width > 0 && image.height > 0, `${id} has a painted frame`);
          if (ipad) assert.equal(image.fit, "contain");
          const fit = ipad && image.fit === "contain" ? Math.min : Math.max;
          const required = fit(image.width, (image.height * meta.width) / meta.height) * density;
          const full = variants.at(-1);
          // The original four pairs must keep meeting their uncapped pixel
          // budget. Wider 3x cases can exceed every supplied rendition.
          const beyondDelivery = density === 3 && width >= 1440 && required > full.width;
          if (beyondDelivery) assert.equal(picked.path, full.path);
          const target = beyondDelivery ? full.width : required;
          assert.ok(picked.width >= target - 1, `${source}: ${picked.width}w < ${target}px`);
          const compactSplit =
            index === 0 && width >= 900 && (width <= 1100 || (width === 1440 && density === 2));
          if (width === 320 || (id !== "over-zeztz" && (width === 390 || compactSplit))) {
            assert.notEqual(
              picked.path,
              full.path,
              `${id} sends its full portrait at ${width}px @${density}x`,
            );
          }
          const candidates = new Set([source, ...variants.map(({ path }) => path)]);
          assert.deepEqual(
            [...new Set(found.filter((path) => candidates.has(path)))],
            [picked.path],
            `${id} requests just the displayed candidate`,
          );
          const bytes = (await stat(publicFile(picked.path))).size;
          const fullBytes = (await stat(publicFile(full.path))).size;
          assert.ok(bytes <= fullBytes);
          const transfers = await art.evaluate((node) =>
            performance
              .getEntriesByName(node.currentSrc, "resource")
              .map(({ encodedBodySize, transferSize }) => ({ encodedBodySize, transferSize })),
          );
          painted.push({
            candidate: picked.path,
            pixels: picked.width,
            required,
            maxPixels: full.width,
            beyondDelivery,
            cssWidth: image.width,
            cssHeight: image.height,
            fit: image.fit,
            bytes,
            fullBytes,
            transfers,
          });
        }
        const plainIdentity = page.locator(`#identity-records img[src="${sources[0]}"]`).first();
        const identitySrc =
          id === "over-zeztz" ? "/character-james-20260829.webp" : dossierImage(sources[0]).srcSet;
        assert.equal(await plainIdentity.getAttribute("srcset"), identitySrc);
        if (sources[1]) {
          const plainRecord = page
            .locator(`#form-records .form-pickup-visual img[src="${sources[1]}"]`)
            .first();
          assert.equal(await plainRecord.getAttribute("srcset"), dossierImage(sources[1]).srcSet);
        }
        assert.deepEqual(errors, []);
        console.log(JSON.stringify({ engine, width, density, id, painted }));
      } finally {
        await page.close();
      }
    }
  }

  // PREV and a roster tap. From Lore, James has no adjacent portrait
  // already cached and his 320px hero can use the smaller candidate.
  await checkFlip("realm", 390);
  await checkFlip("over-zeztz", 320);
} finally {
  await browser.close();
}

async function checkFlip(id, width) {
  // Do not install a Playwright request route in this context: routing
  // disables the browser cache and makes identical image consumers re-fetch.
  const page = await browser.newPage({
    viewport: { width, height: 844 },
    deviceScaleFactor: 2,
    hasTouch: true,
    ...(engine === "webkit" ? {} : { isMobile: true }),
    serviceWorkers: "block",
  });
  try {
    const requests = [];
    page.on("request", (request) => requests.push(new URL(request.url()).pathname));
    await page.goto(new URL("/riders/lore", base).href, { waitUntil: "domcontentloaded" });
    const selector = `.manager-pagination a[href="/riders/${id}"]`;
    const target = page.locator(selector).first();
    await target.waitFor();
    await page.waitForFunction((selector) => {
      const link = document.querySelector(selector);
      return link && Object.keys(link).some((key) => key.startsWith("__reactProps$"));
    }, selector);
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
    await target.tap();
    await page.waitForURL((url) => url.pathname === `/riders/${id}`);
    const source = cases[id][0];
    const portrait = page.locator(
      `main[data-rider="${id}"] .manager-portrait-frame img[src="${source}"]`,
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
    if (id === "over-zeztz") assert.equal(hero.source, "/character-james-20260829-360.webp");
    const variants = new Set(RIDER_PORTRAIT_IMAGES[source].variants.map(({ path }) => path));
    variants.add(source);
    assert.deepEqual(
      requests.slice(previousRequests).filter((request) => variants.has(request)),
      [hero.source],
      "the cold transition and destination use a single portrait request",
    );
    console.log(
      JSON.stringify({ engine, journey: "cold rider file flip", id, width, hero, paintedCover }),
    );
  } finally {
    await page.close();
  }
}
