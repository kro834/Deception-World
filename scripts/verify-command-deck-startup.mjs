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

try {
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
