import assert from "node:assert/strict";
import { chromium } from "playwright";
import { browserChannel } from "./harness/runtime.mjs";

const base = process.env.BASE_URL || "http://127.0.0.1:8082";
const iframeMode = process.env.IFRAME === "true";
const browser = await chromium.launch({ channel: browserChannel() });

async function verifyPortraitDelivery(archive, width) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
  try {
    const origin = new URL(base).origin;
    await page.route("**/*", (route) =>
      new URL(route.request().url()).origin === origin ? route.continue() : route.abort(),
    );
    const thumbDirectory = `/archive-media/thumbs/${archive}-`;
    const requested = new Set();
    const delivered = new Set();
    page.on("request", (request) => {
      const path = new URL(request.url()).pathname;
      if (path.startsWith(thumbDirectory)) requested.add(path);
    });
    page.on("response", (response) => {
      const path = new URL(response.url()).pathname;
      if (path.startsWith(thumbDirectory) && response.ok()) delivered.add(path);
    });
    await page.goto(`${base}/${archive}-form-archive-embedded.html`, { waitUntil: "networkidle" });
    const root = page.locator('[id$="saga-forms-performance-v5"]').last();
    const chips = root.locator(".form-chip");
    const first = archive === "saga" ? "multi" : "stella";
    const distant = archive === "saga" ? "far-from" : "royal-nehan";
    const distantPath = `${thumbDirectory}${distant}.webp`;
    const openingCount = requested.size;
    assert.ok(openingCount < await chips.count(), `${archive} ${width}px: all portraits requested on entry`);
    assert.ok(!requested.has(distantPath), `${archive} ${width}px: offscreen portrait requested on entry`);

    const checkPortrait = async (id) => {
      const path = `${thumbDirectory}${id}.webp`;
      if (!delivered.has(path)) {
        await page.waitForResponse((response) => new URL(response.url()).pathname === path && response.ok());
      }
      const chip = chips.and(root.locator(`[data-form-id="${id}"]`));
      assert.ok((await chip.evaluate((node) => getComputedStyle(node).backgroundImage)).includes(path));
      return chip;
    };
    await root.locator(".hero-action.is-primary").click();
    await checkPortrait(first);
    await root.locator(`.form-chip[data-form-id="${distant}"]`).scrollIntoViewIfNeeded();
    const chip = await checkPortrait(distant);
    await chip.click();
    await chips.and(root.locator(`[data-form-id="${distant}"][aria-checked="true"]`)).waitFor({ state: "attached" });
    console.log(`PASS ${archive} ${width}px: ${openingCount} portraits on entry, distant portrait loads and selects`);
  } finally {
    await page.close();
  }
}

try {
  for (const width of [390, 1280]) {
    for (const archive of ["saga", "realm"]) {
      await verifyPortraitDelivery(archive, width);
      const page = await browser.newPage({
        viewport: { width, height: 900 },
        reducedMotion: "reduce",
      });
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      const prefix = archive === "saga" ? "" : "realm--";
      const detail = `${prefix}saga-detail-title-v5`;
      const comparison = `${prefix}saga-ratio-title-v5`;
      let archiveDocument = page;
      if (iframeMode) {
        await page.goto(`${base}/form-archive`);
        await page.locator('#archive-switcher[aria-busy="false"]').waitFor();
        if (archive === "realm") {
          await page.locator('button[data-archive="realm"]').click();
          await page.locator('#archive-switcher[aria-busy="false"]').waitFor();
        }
        const handle = await page.locator(`iframe[data-archive-kind="${archive}"]`).elementHandle();
        archiveDocument = await handle.contentFrame();
        assert.ok(archiveDocument);
      }
      await archiveDocument.goto(`${base}/${archive}-form-archive-embedded.html#${detail}`);
      const root = archiveDocument.locator('[id$="saga-forms-performance-v5"]').last();
      const location = async (id) => {
        await archiveDocument.waitForFunction(
          ({ selector, id }) => document.querySelector(selector)?.dataset.archiveLocation === id,
          {
            selector:
              archive === "saga"
                ? "#saga-forms-performance-v5"
                : "#realm--saga-forms-performance-v5",
            id,
          },
          { timeout: 2500 },
        );
        await page.waitForTimeout(1700);
        assert.equal(
          await root.getAttribute("data-archive-location"),
          id,
          "location stays correct after the intent hold expires",
        );
        assert.equal(
          await root.locator('.archive-nav a[aria-current="true"]').getAttribute("href"),
          `#${id}`,
        );
      };
      await location(detail);
      await root.locator(`.archive-nav a[href="#${comparison}"]`).click();
      await location(comparison);
      if (iframeMode) await archiveDocument.evaluate(() => history.back());
      else await page.goBack();
      await location(detail);
      if (iframeMode) await archiveDocument.evaluate(() => history.forward());
      else await page.goForward();
      await location(comparison);
      assert.deepEqual(errors, []);
      console.log(
        `PASS ${archive} ${width}px${iframeMode ? " iframe" : ""}: detail deep link, comparison navigation, history back/forward (settled)`,
      );

      if (width === 1280) {
        const forms = `${prefix}form-selector`;
        await root.locator(`.archive-nav a[href="#${forms}"]`).click();
        await location(forms);
        const originalUrl = archiveDocument.url();
        const detailLink = root.locator(`.archive-nav a[href="#${detail}"]`);
        const [detailTab] = await Promise.all([
          page.context().waitForEvent("page"),
          detailLink.click({ modifiers: ["ControlOrMeta"] }),
        ]);
        assert.equal(archiveDocument.url(), originalUrl);
        assert.equal(
          await root.locator('.archive-nav a[aria-current="true"]').getAttribute("href"),
          `#${forms}`,
          "opening the detail in a new tab must keep the original tab's current location",
        );
        await detailTab.waitForURL(new URL(`#${detail}`, originalUrl).href);
        await detailTab.close();
        console.log(`PASS ${archive} ${width}px: new-tab detail keeps the original location`);
      }
      await page.close();
    }
  }
} finally {
  await browser.close();
}
