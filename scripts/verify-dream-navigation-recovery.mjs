// BASE_URL=http://127.0.0.1:4263 PW_ENGINE=chromium|webkit node scripts/verify-dream-navigation-recovery.mjs
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { checkedUrl } from "./browser-guard.mjs";

const base = checkedUrl(process.env.BASE_URL || "http://127.0.0.1:4263");
const engine = process.env.PW_ENGINE === "webkit" ? webkit : chromium;
const browser = await engine.launch(
  engine === chromium ? { channel: process.env.PW_BROWSER_CHANNEL || "chrome" } : undefined,
);
const results = [];
const failures = [];

async function scenario(name, run) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    await run(page);
    assert.deepEqual(errors, [], "navigation produces no page errors");
    results.push({ scenario: name, passed: true });
  } catch (error) {
    failures.push(`${name}: ${error.message}`);
    results.push({ scenario: name, passed: false, error: error.message });
  } finally {
    await context.close();
  }
}

async function ready(page, hash) {
  await page.goto(new URL(`/dream-chapter${hash}`, base).href, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => {
    const button = document.querySelector(".dream-reading-entry button");
    return (
      button &&
      !button.disabled &&
      Object.keys(button).some((key) => key.startsWith("__reactProps"))
    );
  });
}

try {
  await scenario("deck-to-poster-gallery", async (page) => {
    await page.goto(new URL("/", base).href, { waitUntil: "domcontentloaded" });
    await page.locator(".command-deck-scene-buttons[role=tablist]").waitFor();
    await page.locator("#command-deck-tab-world").press("ArrowRight");
    await page
      .locator(
        '.command-deck[data-scene="dream"] .command-deck-chapter-links a[href="/dream-chapter#posters"]',
      )
      .press("Enter");
    await page.waitForURL("**/dream-chapter#posters");
    // Interacting with the gallery first would scroll it into view and mask a
    // missed landing. Check the real arrival, including its keyboard position.
    await page.waitForFunction(() => {
      const nav = document.querySelector(".dream-chapter-nav");
      const section = document.getElementById("posters");
      if (!nav || !section || document.documentElement.dataset.routeScrollSettling) return false;
      const top = section.getBoundingClientRect().top;
      return (
        top >= nav.getBoundingClientRect().bottom - 1 &&
        top < innerHeight &&
        nav.querySelector('[href="#posters"][aria-current="location"]') &&
        document.activeElement === section
      );
    });
    await page.keyboard.press("Tab");
    assert.ok(
      await page.evaluate(() => document.activeElement?.closest("#posters") !== null),
      "Tab must continue inside the poster gallery",
    );
  });

  for (const id of ["dream-character-keiya", "dream-dolminence-lord-knight"]) {
    await scenario(`same-fragment-revisit-${id}`, async (page) => {
      await ready(page, `#${id}`);
      const dialog = page.locator(".dream-dossier-dialog[open]");
      await dialog.waitFor({ state: "visible" });
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "detached" });
      const historyLength = await page.evaluate(() => history.length);
      // Use the cast credits link. Chapter companion links to the same record
      // are only actionable after opening their chapter and companion panel.
      await page.locator(`.dream-footer .dream-credits a[href="#${id}"]`).click();
      await dialog.waitFor({ state: "visible", timeout: 3000 });
      assert.equal(new URL(page.url()).hash, `#${id}`);
      assert.equal(
        await page.evaluate(() => history.length),
        historyLength,
        "revisiting the current fragment must not add history",
      );
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "detached" });
      await page.waitForFunction((target) => document.activeElement?.id === target, id);
    });
  }

  for (const room of ["reading", "screening"]) {
    for (const direction of ["back", "forward"]) {
      await scenario(`${room}-pending-history-${direction}`, async (page) => {
        await ready(page, "#posters");
        await page.locator('.dream-chapter-nav a[href="#cases"]').click();
        await page.waitForURL("**/dream-chapter#cases");
        if (direction === "forward") {
          await page.goBack();
          await page.waitForURL("**/dream-chapter#posters");
        }
        const trigger = page.locator(
          room === "reading" ? ".dream-reading-entry button" : ".dream-screening-trigger",
        );
        const dialog = page.locator(
          room === "reading" ? ".dream-reading-room[open]" : ".dream-screening-dialog[open]",
        );
        let release;
        let caught;
        const intercepted = new Promise((resolve) => {
          caught = resolve;
        });
        const gate = new Promise((resolve) => {
          release = resolve;
        });
        const pattern = `**/*dream-${room}-room*.css`;
        await page.route(pattern, async (route) => {
          caught();
          await gate;
          await route.continue().catch(() => undefined);
        });
        try {
          await trigger.click();
          let interceptTimer;
          try {
            await Promise.race([
              intercepted,
              new Promise((_, reject) => {
                interceptTimer = setTimeout(
                  () =>
                    reject(
                      new Error(
                        `No ${room} stylesheet request matched ${pattern} within 10 seconds`,
                      ),
                    ),
                  10000,
                );
              }),
            ]);
          } finally {
            clearTimeout(interceptTimer);
          }
          assert.equal(await dialog.count(), 0, "room waits for its stylesheet");
          if (direction === "back") await page.goBack();
          else await page.goForward();
          const destination = direction === "back" ? "#posters" : "#cases";
          await page.waitForURL(`**/dream-chapter${destination}`);
          release();
          await page.waitForFunction((kind) => {
            const link = document.querySelector(`link[data-dream-${kind}-style]`);
            return Boolean(link?.sheet);
          }, room);
          await page.evaluate(
            () =>
              new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
          );
          assert.equal(
            await dialog.count(),
            0,
            "completing an abandoned load must not open a dialog at the history destination",
          );
          assert.equal(
            await trigger.isEnabled(),
            true,
            "history cancellation permits another visit",
          );
          const unlocked = await page.evaluate(() => ({
            flag: document.documentElement.dataset.dreamDialogOpen,
            position: document.body.style.position,
            overflow: document.documentElement.style.overflow,
          }));
          assert.notEqual(unlocked.flag, "true");
          assert.notEqual(unlocked.position, "fixed");
          assert.notEqual(unlocked.overflow, "hidden");
          // The already downloaded module and stylesheet must still be usable.
          await trigger.click();
          await dialog.waitFor({ state: "visible" });
          await page.keyboard.press("Escape");
          await dialog.waitFor({ state: "detached" });
          await page.waitForFunction(
            (selector) => document.activeElement === document.querySelector(selector),
            room === "reading" ? ".dream-reading-entry button" : ".dream-screening-trigger",
          );
        } finally {
          release();
          await page.unroute(pattern);
        }
      });
    }
  }
  await scenario("screening-back-then-forward", async (page) => {
    await ready(page, "#chronicle");
    await page.evaluate(() => document.fonts.ready);
    // Let the initial fragment settle before a pointer press can interrupt
    // the arrival. Back should then restore the same visible section.
    const atChronicle = () => {
      const top = document.getElementById("chronicle").getBoundingClientRect().top;
      return (
        !document.documentElement.hasAttribute("data-route-scroll-settling") &&
        top >= 0 &&
        top < innerHeight &&
        document.body.style.position !== "fixed"
      );
    };
    await page.waitForFunction(atChronicle);
    await page.locator('.dream-chapter-nav a[href="#posters"]').click();
    await page.waitForURL("**/dream-chapter#posters");
    const trigger = page.locator(".dream-screening-trigger:enabled");
    await trigger.waitFor();
    await trigger.evaluate((node) => node.scrollIntoView({ block: "center", behavior: "instant" }));
    await trigger.click();
    await page.locator(".dream-screening-zoom:enabled").click();
    await page.locator(".dream-screening-picture.is-zoomed").waitFor();
    const departure = await page.evaluate(() => -parseFloat(document.body.style.top));
    assert.ok(departure > 0, "opened away from the top of the page");
    // The first Back consumes the room's own entry, not the poster visit.
    await page.goBack();
    await page.locator(".dream-screening-dialog").waitFor({ state: "detached" });
    assert.equal(new URL(page.url()).hash, "#posters");
    await page.waitForFunction((y) => Math.abs(scrollY - y) <= 1, departure, { timeout: 5000 });
    const unlocked = await page.evaluate(() => ({
      flag: document.documentElement.dataset.dreamDialogOpen,
      position: document.body.style.position,
      overflow: document.documentElement.style.overflow,
      entry: history.state?.dreamDialogEntry,
    }));
    assert.equal(unlocked.flag, undefined);
    assert.notEqual(unlocked.position, "fixed");
    assert.notEqual(unlocked.overflow, "hidden");
    assert.equal(unlocked.entry, undefined);
    await page.goBack();
    await page.waitForURL("**/dream-chapter#chronicle");
    await page.waitForFunction(atChronicle);
    await page.goForward();
    await page.waitForURL("**/dream-chapter#posters");
    await page.waitForFunction((y) => Math.abs(scrollY - y) <= 1, departure, { timeout: 5000 });
    assert.equal(await page.locator(".dream-screening-dialog").count(), 0);
  });

  await scenario("screening-reload-while-zoomed", async (page) => {
    // No fragment can restore this position for us. The browser must save
    // the actual page offset even while the dialog keeps the body fixed.
    await ready(page, "");
    await page.evaluate(() => document.fonts.ready);
    const trigger = page.locator(".dream-screening-trigger:enabled");
    await trigger.evaluate((node) => {
      const rect = node.getBoundingClientRect();
      window.scrollBy({ top: rect.top + rect.height / 2 - innerHeight / 2, behavior: "instant" });
    });
    await trigger.click();
    await page.locator(".dream-screening-zoom:enabled").click();
    await page.locator(".dream-screening-picture.is-zoomed").waitFor();
    const departure = await page.evaluate(() => -parseFloat(document.body.style.top));
    assert.ok(departure > 0);
    await page.reload();
    await trigger.waitFor();
    await page.waitForFunction(
      (y) =>
        document.body.style.position !== "fixed" &&
        !document.documentElement.hasAttribute("data-route-scroll-settling") &&
        Math.abs(scrollY - y) <= 2,
      departure,
      { timeout: 8000 },
    );
    assert.equal(await page.locator(".dream-screening-dialog").count(), 0);
  });

  await scenario("screening-rotate-and-close", async (page) => {
    await ready(page, "#posters");
    const trigger = page.locator(".dream-screening-trigger:enabled");
    const rootHeight = () =>
      page.evaluate(() => {
        const style = document.documentElement.style;
        return [style.minHeight, style.getPropertyPriority("min-height")];
      });
    const originalHeight = await rootHeight();
    await trigger.click();
    await page.locator(".dream-screening-zoom:enabled").click();
    await page.locator(".dream-screening-picture.is-zoomed").waitFor();
    await page.setViewportSize({ width: 844, height: 390 });
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => document.activeElement?.matches(".dream-screening-trigger"));
    assert.deepEqual(await rootHeight(), originalHeight, "the page's original height is restored");
    assert.ok(
      await trigger.evaluate((node) => {
        const rect = node.getBoundingClientRect();
        const nav = document.querySelector(".dream-chapter-nav").getBoundingClientRect();
        return (
          rect.top >= nav.bottom &&
          rect.bottom <= innerHeight &&
          node.contains(
            document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2),
          )
        );
      }),
      "rotation leaves the focused screening pass clear of the fixed navigation",
    );
  });
  console.log(
    JSON.stringify({ base, engine: engine === webkit ? "webkit" : "chromium", results }, null, 2),
  );
  assert.deepEqual(failures, [], "Dream navigation recovery failures");
} finally {
  await browser.close();
}
