import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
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
