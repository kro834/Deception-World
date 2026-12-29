// BASE_URL=http://127.0.0.1:18160 node scripts/verify-dossier-reveal-observers.mjs
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { browserChannel, localUrl } from "./harness/runtime.mjs";

const base = localUrl(process.env.BASE_URL || "http://127.0.0.1:18160");
const executablePath = process.env.PW_BROWSER_EXECUTABLE;
const browser = await chromium.launch(
  executablePath ? { executablePath } : { channel: browserChannel() },
);

try {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    reducedMotion: "no-preference",
    serviceWorkers: "block",
  });
  await context.route("**/*", (route) => {
    const request = route.request();
    return new URL(request.url()).origin === base && ["GET", "HEAD"].includes(request.method())
      ? route.continue()
      : route.abort();
  });
  await context.routeWebSocket("**/*", (socket) => socket.close());
  await context.addInitScript(() => {
    // Observe native registrations without changing delivery or timing policy.
    const NativeObserver = window.IntersectionObserver;
    const subscriptions = new Set();
    window.IntersectionObserver = class extends NativeObserver {
      observed = new Map();
      observe(target) {
        super.observe(target);
        const group = this.group(target);
        if (group) {
          this.observed.set(target, group);
          subscriptions.add(this.observed);
        }
      }
      unobserve(target) {
        super.unobserve(target);
        this.observed.delete(target);
        if (!this.observed.size) subscriptions.delete(this.observed);
      }
      disconnect() {
        super.disconnect();
        subscriptions.delete(this.observed);
        this.observed.clear();
      }
      group(target) {
        if (this.root || this.thresholds.join() !== "0") return null;
        if (
          this.rootMargin === "0px 0px -8% 0px" &&
          target.matches(".manager-copy-section.dg-reveal")
        )
          return "chapters";
        if (this.rootMargin === "0px 0px -6% 0px" && target.matches(".dossier-roster.ring-enter"))
          return "roster";
        return null;
      }
    };
    window.dossierRevealRegistrations = () => {
      const counts = {
        chapters: { connected: 0, detached: 0 },
        roster: { connected: 0, detached: 0 },
      };
      for (const targets of subscriptions)
        for (const [target, group] of targets)
          counts[group][target.isConnected ? "connected" : "detached"] += 1;
      return counts;
    };
  });

  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const ready = () =>
    page.waitForFunction(() => {
      const root = document.documentElement;
      return (
        root.matches("[data-dg-ready][data-ring-ready]") &&
        !root.matches("[data-loading], [data-route-cover], [data-side-menu-open]") &&
        document.querySelector(".dossier-orbit[data-part]")
      );
    });
  const snapshot = (phase) =>
    page.evaluate(async (phase) => {
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      return {
        phase,
        path: location.pathname,
        width: innerWidth,
        height: innerHeight,
        dpr: devicePixelRatio,
        rendering: document.documentElement.getAttribute("data-world-effects"),
        reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
        registrations: window.dossierRevealRegistrations(),
      };
    }, phase);

  await page.goto(`${base}/riders/saga`, { waitUntil: "domcontentloaded" });
  await ready();
  const timeOrigin = await page.evaluate(() => performance.timeOrigin);
  const initial = await snapshot("portrait");
  assert.ok(initial.registrations.chapters.connected > 0, "the chapter observer is active");
  assert.equal(initial.registrations.roster.connected, 1, "the offscreen roster is observed");

  const reader = page.locator(".dossier-reader-links");
  await reader.getByRole("link", { name: "人物資料", exact: true }).press("Enter");
  await page.locator('.dossier-orbit[data-part="dossier-index"]').waitFor({ state: "attached" });
  await page.locator("#character-section-01[data-dg-seen]").waitFor({ state: "visible" });
  assert.equal(
    await reader.getByRole("link", { name: "人物資料", exact: true }).getAttribute("aria-current"),
    "location",
  );

  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForFunction(() => innerWidth === 844 && innerHeight === 390);
  const rotated = await snapshot("landscape");
  const visits = [];
  for (const id of ["realm", "saga", "realm", "saga", "realm", "saga"]) {
    await page.locator(".side-panel-trigger").first().press("Enter");
    const panel = page.locator('#site-side-panel[data-open="true"]');
    await panel.waitFor();
    const riders = panel.locator("#command-atlas-tab-riders");
    await riders.press("Enter");
    await panel.locator(".side-panel-riders a[href]:focus").waitFor({ state: "attached" });
    await panel.locator(`.side-panel-riders a[href="/riders/${id}"]`).press("Enter");
    await page.waitForURL((url) => url.pathname === `/riders/${id}`);
    await ready();
    assert.equal(
      await page.evaluate(() => performance.timeOrigin),
      timeOrigin,
      "same-document visit",
    );
    visits.push(await snapshot(`visit ${visits.length + 1}`));
  }

  await page.locator(".dossier-roster").scrollIntoViewIfNeeded();
  await page.locator(".dossier-roster[data-ring-in]").waitFor({ state: "attached" });
  console.log(JSON.stringify({ browser: browser.version(), initial, rotated, visits }));
  for (const { phase, registrations } of visits) {
    assert.deepEqual(
      [registrations.chapters.detached, registrations.roster.detached],
      [0, 0],
      `${phase}: leaving a dossier releases its unseen chapters and roster`,
    );
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
