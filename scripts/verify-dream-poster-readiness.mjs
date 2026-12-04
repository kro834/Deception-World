import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { DREAM_POSTERS } from "../src/components/dream-chapter/dream-chapter-data.ts";
import { DREAM_PROGRAMME_PRINTS } from "../src/lib/thumbnail-images.ts";

// The same artwork can now be served by a Gallery reprint. Drive network
// faults by actual candidates and selection claims by the visible tab, not a
// filename convention. These two posters aren't used as static Act stills.
const firstTarget = 2;
const newerTarget = 5;
const tabId = (index) => `dream-poster-tab-${index}`;
const posterForPath = new Map(DREAM_POSTERS.flatMap(({ src }, index) =>
  [src, ...DREAM_PROGRAMME_PRINTS[src].variants.map(({ path }) => path)]
    .map((path) => [path, index]),
));

const base = process.env.BASE_URL || "http://127.0.0.1:8082";
const engine = process.env.PW_ENGINE || "chromium";
// A fresh process also isolates decoded-image caches and per-tab GPU memory
// across the seven network-fault cases, not just their HTTP contexts.
for (const scenario of ["selection", "latest-selection", "failed-selection", "shuffle", "reduced-shuffle", "cancel-shuffle", "autoplay"]) {
  const browser = await (engine === "webkit" ? webkit : chromium).launch(
    engine === "webkit" ? {} : process.env.PW_CHROMIUM_EXECUTABLE
      ? { executablePath: process.env.PW_CHROMIUM_EXECUTABLE }
      : { channel: "chrome" },
  );
  try {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      reducedMotion: scenario === "reduced-shuffle" ? "reduce" : "no-preference",
    });
    const errors = [];
    let failedOnce = false;
    const delayed = new Set();
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("**/*", async (route) => {
      const poster = posterForPath.get(new URL(route.request().url()).pathname);
      if (poster !== undefined && poster !== 0) {
        delayed.add(poster);
        const delay = scenario === "autoplay" ? 6200
          : scenario === "latest-selection" && poster === newerTarget ? 400 : 2000;
        await new Promise((resolve) => setTimeout(resolve, delay));
        if (scenario === "failed-selection" && poster === firstTarget && !failedOnce) {
          failedOnce = true;
          await route.abort().catch(() => undefined);
          return;
        }
      }
      await route.continue().catch(() => undefined);
    });
    await page.goto(new URL("/dream-chapter", base).href, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => document.documentElement.dataset.dreamChapter === "true");
    await page.locator(".dream-poster-controls").evaluate((element) =>
      element.scrollIntoView({ block: "center", behavior: "instant" }),
    );
    if (scenario !== "autoplay") await page.locator(".dream-poster-lock").click();
    await page.waitForFunction(() => {
      const image = document.querySelector(".dream-poster-current img");
      return image?.complete && image.naturalWidth > 0;
    });
    await page.evaluate(() => {
      window.posterReadiness = { frames: 0, missing: 0, visibleTabs: [] };
      window.samplePosters = true;
      const sample = () => {
        const image = document.querySelector(".dream-poster-current img");
        const record = window.posterReadiness;
        record.frames++;
        if (!image?.complete || !image.naturalWidth) record.missing++;
        const visibleTab = image?.closest("figure")?.getAttribute("aria-labelledby");
        if (visibleTab !== record.visibleTabs.at(-1)) record.visibleTabs.push(visibleTab);
        if (window.samplePosters) requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    });
    if (scenario.includes("shuffle")) {
      await page.locator(".dream-poster-shuffle").focus();
      await page.keyboard.press("Enter");
      if (scenario === "cancel-shuffle") await page.locator(".dream-poster-reset").click();
    } else if (scenario !== "autoplay") {
      await page.locator(`#${tabId(firstTarget)}`).click();
      if (scenario === "latest-selection") {
        await page.locator(`#${tabId(newerTarget)}`).click();
      }
    }
    await page.waitForTimeout(scenario === "autoplay" ? 8500 : 3500);
    const result = await page.evaluate(() => {
      window.samplePosters = false;
      return {
        ...window.posterReadiness,
        selected: document.querySelector('.dream-poster-thumbnails [aria-selected="true"]')?.id,
        busy: document.querySelector(".dream-poster-shuffle")?.getAttribute("aria-busy"),
      };
    });
    console.log(engine, scenario, result);
    assert.ok(result.frames > 20);
    assert.equal(result.missing, 0, `${scenario}: an undecoded poster replaced the visible image`);
    assert.equal(result.busy, "false");
    if (scenario === "selection" || scenario === "failed-selection" || scenario === "latest-selection") {
      assert.ok(delayed.has(firstTarget), "the selected poster actually encountered the network delay");
    }
    if (scenario === "selection") assert.equal(result.selected, tabId(firstTarget));
    if (scenario === "latest-selection") {
      assert.ok(delayed.has(newerTarget));
      assert.equal(result.selected, tabId(newerTarget));
      assert.ok(!result.visibleTabs.includes(tabId(firstTarget)), "superseded selection appeared late");
    }
    if (scenario === "failed-selection" || scenario === "cancel-shuffle") {
      assert.equal(result.selected, "dream-poster-tab-0");
    }
    if (scenario === "shuffle" || scenario === "reduced-shuffle") {
      assert.notEqual(result.selected, "dream-poster-tab-0", "shuffle did not select a loaded result");
    }
    if (scenario === "autoplay") {
      assert.ok(delayed.has(1), "autoplay was tested against a delayed next poster");
      assert.equal(result.selected, tabId(1));
    }
    if (scenario === "failed-selection") {
      assert.ok(failedOnce, "the first request actually failed");
      await page.locator(`#${tabId(firstTarget)}`).click();
      await page.waitForFunction((id) =>
        document.getElementById(id)?.getAttribute("aria-selected") === "true", tabId(firstTarget),
      );
      assert.equal(await page.locator(".dream-poster-current img").evaluate((image) =>
        image.complete && image.naturalWidth > 0), true);
      console.log(engine, "failed image retried successfully");
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}
