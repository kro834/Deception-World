import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";

// One stylesheet that never answers must not keep a page blank. The head's own
// script asks for it again after 12 quiet seconds (src/lib/stylesheet-recovery.js),
// and shows the page without it if that brings nothing either.
const base = process.env.BASE_URL || "http://127.0.0.1:8082";
const sheet = /\/assets\/styles-inner-interface-[\w-]+\.css/;
const engines = process.env.PW_ENGINE ? [process.env.PW_ENGINE] : ["chrome", "webkit"];
const results = [];

async function verifyFirstError(browser, answers) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  const asked = [];
  try {
    await page.route(sheet, (route) => {
      asked.push(new URL(route.request().url()).search);
      if (asked.length === 1) return route.fulfill({ status: 503, contentType: "text/css", body: "" });
      if (answers === "again") return route.continue();
    });
    const retryRequested = page.waitForRequest(
      (request) => sheet.test(request.url()) && new URL(request.url()).search === "?retry=1",
      { timeout: 20_000 },
    );
    const [response] = await Promise.all([
      page.goto(new URL("/library", base).href, { waitUntil: "domcontentloaded" }),
      retryRequested,
    ]);
    assert.equal(response.status(), 200);
    await page.locator("#library-main h1").waitFor({ state: "visible" });
    await page.waitForFunction(
      () => Object.keys(document.querySelector(".side-panel-trigger") ?? {}).some((key) => key.startsWith("__reactProps")),
      null,
      { timeout: 15_000 },
    );
    // The inner-interface sheet supplies the recovery panel's position.
    if (answers === "again") {
      await page.waitForFunction(
        () => getComputedStyle(document.getElementById("startup-recovery")).position === "fixed",
      );
    } else {
      // Font fallbacks and other deferred features rely on the window load event.
      await page.waitForLoadState("load", { timeout: 30_000 });
    }
    const state = await page.evaluate((pattern) => {
      const original = [...document.querySelectorAll('link[rel="stylesheet"]')]
        .find((link) => new RegExp(pattern).test(link.href) && !new URL(link.href).search);
      const copy = original?.nextElementSibling;
      return {
        inPlace: copy?.matches("link") && new URL(copy.href).search === "?retry=1",
        retryRel: copy?.rel ?? null,
        panelPosition: getComputedStyle(document.getElementById("startup-recovery")).position,
      };
    }, sheet.source);
    assert.deepEqual(asked, ["", "?retry=1"]);
    assert.ok(state.inPlace, "the retry keeps the sheet's place in the cascade");
    assert.equal(state.retryRel, answers === "again" ? "stylesheet" : "preload");
    assert.equal(state.panelPosition, answers === "again" ? "fixed" : "static");
    return state;
  } finally {
    await page.close();
  }
}

for (const engine of engines) {
  const browser = await (engine === "webkit" ? webkit.launch() : chromium.launch({ channel: "chrome" }));
  try {
    for (const answers of ["again", "never"]) {
      const state = await verifyFirstError(browser, answers);
      results.push({ engine, first: 503, answers, ...state, pass: true });
    }
    for (const answers of engine === "webkit" ? ["again", "original"] : ["again", "never", "original"]) {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
      const asked = [];
      let original;
      let retryAnswered = false;
      if (answers === "original") {
        await page.route((url) => url.origin !== new URL(base).origin, (route) => route.abort());
        page.on("response", (response) => {
          if (sheet.test(response.url()) && new URL(response.url()).searchParams.get("retry") === "1")
            retryAnswered = true;
        });
      }
      await page.route(sheet, (route) => {
        asked.push(new URL(route.request().url()).search);
        // The request stays open: no answer, no failure.
        if (asked.length === 1) {
          original = route;
          return;
        }
        if (answers === "again") return route.continue();
        // In this branch answer only the original; keep the retry unanswered
        // even while testing whether the document's load event can finish.
        if (answers === "original") return original.continue();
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
      const readState = () => page.evaluate((pattern) => {
        const sheets = [...document.querySelectorAll('link[rel="stylesheet"], link[rel="preload"][as="style"]')]
          .filter((link) => new RegExp(pattern).test(link.href));
        const hasRetry = (link) => new URL(link.href).searchParams.get("retry") === "1";
        const held = sheets.find((link) => link.rel === "stylesheet" && !hasRetry(link));
        const copy = sheets.find(hasRetry);
        return {
          paint: Math.round(performance.getEntriesByName("first-contentful-paint")[0].startTime),
          held: held.media,
          original: Boolean(held.sheet),
          hasCopy: Boolean(copy),
          retryRel: copy?.rel ?? null,
          retrySheet: Boolean(copy?.sheet),
          inPlace: held.nextElementSibling === copy,
          copy: Boolean(copy?.sheet) && copy.media === "",
        };
      }, sheet.source);
      let state = await readState();
      if (answers === "original") {
        assert.equal(state.held, "");
        assert.ok(state.original, "the original stylesheet is active at first paint");
        // WebKit can paint with the original rules before delivering the
        // original link's load event that removes its still-pending retry.
        // At paint it must already be non-blocking; by actual document load
        // its cleanup must be complete. Never answer the retry to get there.
        if (state.hasCopy) {
          assert.equal(state.retryRel, "preload", "the pending retry at first paint is non-blocking");
          assert.equal(state.retrySheet, false, "the pending retry has not applied at first paint");
        }
        await page.waitForLoadState("load", { timeout: 15_000 });
        state = await readState();
        assert.equal(state.held, "");
        assert.ok(state.original, "the original stylesheet is still active at document load");
        assert.equal(state.hasCopy, false, "the pending copy can no longer delay the document");
        assert.deepEqual(asked, ["", "?retry=1"], "no third request before document load");
        assert.equal(retryAnswered, false, "document load must finish without answering the retry");
      } else {
        assert.equal(state.held, "not all");
        assert.ok(state.inPlace, "the replacement keeps the sheet's place in the cascade");
        assert.equal(state.copy, answers === "again");
      }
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
