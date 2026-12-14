// Intent-bound navigation must not move the route runtime into the first view.
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";

const base = process.env.BASE_URL || "http://127.0.0.1:8301";
const origin = new URL(base).origin;
if (new URL(base).hostname !== "127.0.0.1") {
  throw new Error("Use a loopback preview: this verifier deliberately blocks external traffic.");
}
const engine = process.env.PW_ENGINE || "chromium";
const runtime = (url) =>
  /^\/assets\/load-gate-(?!context-|shell-)[\w-]+\.js$/.test(new URL(url).pathname);
const browser = await (engine === "webkit" ? webkit : chromium).launch({
  // Even a redirect or a subresource cannot send data to an external origin.
  proxy: { server: "http://127.0.0.1:9", bypass: "127.0.0.1" },
  ...(engine === "webkit" ? {} : { channel: process.env.PW_BROWSER_CHANNEL || "chrome" }),
});
const contextOptions = {
  viewport: { width: 390, height: 844 },
  reducedMotion: "reduce",
  serviceWorkers: "block",
};
const restrictRequests = (context) =>
  context.route("**/*", (route) =>
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort(),
  );

// Keep the locally served Japanese face in flight while the other faces
// settle. The same button a reader aims for must still be there on release.
async function checkFontSwap(width, height) {
  const context = await browser.newContext({ ...contextOptions, viewport: { width, height } });
  const gate = Promise.withResolvers();
  try {
    await restrictRequests(context);
    const page = await context.newPage();
    const coreFace = /\/fonts\/subsets\/noto-sans-jp\.0\.[\da-f]+\.woff2$/;
    await page.route(coreFace, async (route) => {
      await gate.promise;
      return new URL(route.request().url()).origin === origin ? route.continue() : route.abort();
    });
    await Promise.all([
      page.waitForRequest(coreFace),
      page.goto(base, { waitUntil: "domcontentloaded" }),
    ]);
    const links = page.locator(".command-deck-chapter-links > a");
    await links.first().waitFor();
    await page.waitForFunction(() =>
      [...document.fonts].every((face) => face.family.includes("Noto Sans JP") || face.status !== "loading"),
    );
    const positions = () => links.evaluateAll((buttons) => buttons.map((button) => {
      const { top, height } = button.getBoundingClientRect();
      return { href: button.getAttribute("href"), top, height };
    }));
    const before = await positions();
    assert.equal(before.length, 3);
    gate.resolve();
    await page.evaluate(() => document.fonts.ready);
    const after = await positions();
    assert.equal(after.length, before.length);
    for (const [index, link] of after.entries()) {
      assert.equal(link.href, before[index].href);
      assert.ok(link.height >= 44 && before[index].height >= 44);
      assert.ok(Math.abs(link.top - before[index].top) <= 1,
        `${engine} ${width} ${link.href} moved from ${before[index].top} to ${link.top}`);
    }
    console.log(`${engine}: ${width}px delayed Japanese font, chapter links stayed in place PASS`);
  } finally {
    gate.resolve();
    await context.close();
  }
}

try {
  for (const [width, height] of [[320, 740], [390, 844], [768, 1024]])
    await checkFontSwap(width, height);
  for (const blocked of [false, true]) {
    const context = await browser.newContext(contextOptions);
    await restrictRequests(context);
    const page = await context.newPage();
    const loads = [];
    try {
      if (blocked) {
        await page.route("**/assets/load-gate-*.js*", (route) =>
          runtime(route.request().url()) ? route.abort() : route.continue(),
        );
      }
      page.on("request", (request) => {
        if (runtime(request.url())) loads.push(request.url());
      });
      await page.goto(base, { waitUntil: "load" });
      const entry = page.getByRole("link", { name: "ディセプションワールドの世界に入る" });
      await entry.waitFor();
      // Two seconds catch both blocking preloads and the initial idle work.
      await page.waitForTimeout(2000);
      assert.deepEqual(loads, [], "first view does not fetch the transition runtime");
      await Promise.all([
        page.waitForURL("**/world", { timeout: 15000 }),
        // A straight activation, without a preceding hover or focus preload.
        entry.evaluate((anchor) => anchor.click()),
      ]);
      assert.ok(loads.length > 0, "navigation intent requests the runtime");
      const worldHeading = page.locator('h1[data-opening-handoff-focus-target]');
      await worldHeading.waitFor({ state: "visible" });
      await page.waitForFunction(() => (
        !document.documentElement.hasAttribute("data-loading")
        && !document.documentElement.hasAttribute("data-opening-handoff-active")
      ));
      console.log(`${engine}: ${blocked ? "blocked module → native World" : "cold activation → World"} PASS`);
    } finally {
      await context.close();
    }
  }
  const noScript = await browser.newContext({ ...contextOptions, javaScriptEnabled: false });
  try {
    await restrictRequests(noScript);
    const page = await noScript.newPage();
    await page.goto(base, { waitUntil: "load" });
    // A preloaded image that stays hidden until hydration does not count.
    const lead = page.locator(".command-deck-artwork-stage .artwork-stage__image--current:not([aria-hidden]) img");
    await lead.waitFor({ state: "visible" });
    assert.ok(await lead.evaluate((img) => img.complete && img.naturalWidth > 0 && img.currentSrc),
      "the initial responsive poster paints without the dashboard module");
    const nav = page.locator(".home-works-fallback:visible, .command-deck-scene-buttons:visible").first();
    for (const href of ["/world", "/dream-chapter", "/final-stage"]) {
      await nav.locator(`a[href="${href}"]`).first().waitFor();
    }
    await Promise.all([
      page.waitForURL("**/world", { waitUntil: "domcontentloaded" }),
      nav.locator('a[href="/world"]').first().click(),
    ]);
    await page.locator("h1[data-opening-handoff-focus-target]").waitFor();
    console.log(`${engine}: no-JavaScript links and World arrival PASS`);
  } finally {
    await noScript.close();
  }
} finally {
  await browser.close();
}
