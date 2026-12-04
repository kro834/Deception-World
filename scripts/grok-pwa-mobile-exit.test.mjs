import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { renderInstallPageHtml } from "./grok-pwa-shared.mjs";

const template = readFileSync(new URL("./install-page.html", import.meta.url), "utf8");

test("mobile and desktop install-help layouts link to the clean app destination", () => {
  for (const [tutorialUrl, appUrl] of [
    ["/?install=1&platform=ios", "/"],
    ["/world?install=1&platform=ios&source=guide", "/world?source=guide"],
  ]) {
    const html = renderInstallPageHtml(template, { url: tutorialUrl });
    const mobile = html.match(/<main class="content">([\s\S]*?)<\/main>/)?.[1];
    const desktop = html.match(/<main class="content content-desktop">([\s\S]*?)<\/main>/)?.[1];
    assert.ok(mobile && desktop);
    assert.equal(mobile.match(/class="install-open-mobile" href="([^"]+)"/)?.[1], appUrl);
    assert.equal(desktop.match(/class="desktop-open" href="([^"]+)"/)?.[1], appUrl);
  }
});

test("only iPhone and iPad receive the iOS install steps", () => {
  const detection = template.match(/<script>([\s\S]*?)<\/script>/)?.[1];
  assert.ok(detection);
  for (const [userAgent, maxTouchPoints, width, height, className] of [
    ["Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) Version/18.6", 5, 390, 844, "device-phone ios-below-27"],
    ["Mozilla/5.0 (iPhone; CPU iPhone OS 27_0 like Mac OS X) Version/27.0", 5, 390, 844, "device-phone ios-27-plus"],
    ["Mozilla/5.0 (iPad; CPU OS 18_6 like Mac OS X) Version/18.6", 5, 820, 1180, "device-tablet ios-below-27"],
    ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) Version/18.6 Safari/605.1.15", 5, 820, 1180, "device-tablet ios-below-27"],
    ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) Version/18.6 Safari/605.1.15", 0, 1440, 900, "device-desktop"],
    ["Mozilla/5.0 (Linux; Android 15; Pixel 8) Chrome/138.0.0.0 Mobile Safari/537.36", 5, 390, 844, "device-desktop"],
    ["Mozilla/5.0 (Linux; Android 15; Pixel Tablet) Chrome/138.0.0.0 Safari/537.36", 5, 820, 1180, "device-desktop"],
    ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/138.0.0.0", 10, 820, 1180, "device-desktop"],
  ]) {
    const documentElement = { className: "device-desktop", dataset: {} };
    runInNewContext(detection, {
      navigator: { userAgent, maxTouchPoints },
      screen: { width, height },
      document: { documentElement },
    });
    assert.equal(documentElement.className, className, userAgent);
  }
});

test("both install exits retain the reader's current section and clean query", () => {
  const inlineScripts = [...template.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  const exitScript = inlineScripts.at(-1)?.[1];
  assert.ok(exitScript);
  const links = [
    new URL("https://example.test/world/ep/03?source=guide"),
    new URL("https://example.test/world/ep/03?source=guide"),
  ];
  const window = {
    location: { hash: "#ep-story" },
    addEventListener(event, callback) {
      assert.equal(event, "hashchange");
      this.update = callback;
    },
  };
  runInNewContext(exitScript, {
    document: {
      querySelectorAll(selector) {
        assert.equal(selector, ".install-open-mobile, .desktop-open");
        return links;
      },
    },
    window,
  });
  for (const link of links) {
    assert.equal(link.pathname + link.search + link.hash, "/world/ep/03?source=guide#ep-story");
  }
  window.location.hash = "";
  window.update();
  for (const link of links) {
    assert.equal(link.pathname + link.search + link.hash, "/world/ep/03?source=guide");
  }
});
