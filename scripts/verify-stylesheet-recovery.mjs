import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";

// One stylesheet that never answers must not keep a page blank. The head's own
// script asks for it again after 12 quiet seconds (src/lib/stylesheet-recovery.js),
// and shows the page without it if that brings nothing either.
const base = process.env.BASE_URL || "http://127.0.0.1:8082";
const sheet = /\/assets\/styles-inner-interface-[\w-]+\.css/;
const engines = process.env.PW_ENGINE ? [process.env.PW_ENGINE] : ["chrome", "webkit"];
const results = [];

for (const engine of engines) {
  const browser = await (engine === "webkit" ? webkit.launch() : chromium.launch({ channel: "chrome" }));
  try {
    for (const answers of engine === "webkit" ? ["again"] : ["again", "never"]) {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
      const asked = [];
      await page.route(sheet, (route) => {
        asked.push(new URL(route.request().url()).search);
        // The request stays open: no answer, no failure.
        if (asked.length > 1 && answers === "again") return route.continue();
      });
      await page.goto(new URL("/library", base).href, { waitUntil: "commit" });
      await page.waitForFunction(
        () => performance.getEntriesByName("first-contentful-paint").length > 0,
        null,
        // 12 s after the last sheet, 15 s more without an answer; a slow
        // runner's own sheets push both back.
        { timeout: 60_000, polling: 100 },
      );
      assert.deepEqual(asked, ["", "?retry=1"], "asked for twice, never more");
      const state = await page.evaluate((pattern) => {
        const sheets = [...document.querySelectorAll('link[rel="stylesheet"]')];
        const [held, copy] = sheets.filter((link) => new RegExp(pattern).test(link.href));
        return {
          paint: Math.round(performance.getEntriesByName("first-contentful-paint")[0].startTime),
          held: held.media,
          inPlace: held.nextElementSibling === copy,
          copy: Boolean(copy.sheet) && copy.media === "",
        };
      }, sheet.source);
      assert.equal(state.held, "not all");
      assert.ok(state.inPlace, "the replacement keeps the sheet's place in the cascade");
      assert.equal(state.copy, answers === "again");
      // The first paint can come while the parser is still below the bar.
      await page.waitForFunction(
        () => document.querySelector("#library-main h1")?.checkVisibility(),
        null,
        { timeout: 5_000, polling: 50 },
      );
      // The app still starts behind it.
      await page.waitForFunction(
        () => Object.keys(document.querySelector(".side-panel-trigger") ?? {}).some((key) => key.startsWith("__reactProps")),
        null,
        { timeout: 15_000 },
      );
      results.push({ engine, answers, ...state, pass: true });
      await page.close();
    }
  } finally {
    await browser.close();
  }
}
console.log(JSON.stringify({ results }, null, 2));
