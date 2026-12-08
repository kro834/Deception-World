// BASE_URL=http://127.0.0.1:8082 node scripts/verify-liquid-glass-recovery.mjs
// Faults live solely in a disposable browser context; no server state changes.
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { checkedUrl } from "./browser-guard.mjs";

const base = new URL(checkedUrl(process.env.BASE_URL ?? "http://127.0.0.1:8082"));
const browser =
  process.env.BROWSER === "webkit"
    ? await webkit.launch()
    : await chromium.launch({
        ...(process.env.PW_BROWSER_EXECUTABLE
          ? { executablePath: process.env.PW_BROWSER_EXECUTABLE }
          : { channel: process.env.PW_BROWSER_CHANNEL ?? "chrome" }),
        args:
          process.env.PW_SOFTWARE_RENDER === "1"
            ? ["--disable-gpu", "--renderer-process-limit=2"]
            : [],
      });

async function exercise(width, scenario) {
  const mobile = width === 390;
  const context = await browser.newContext({
    viewport: { width, height: mobile ? 844 : 800 },
    hasTouch: mobile,
    reducedMotion: "reduce",
    serviceWorkers: "block",
  });
  const page = await context.newPage();
  const act = (locator) => (mobile ? locator.tap() : locator.press("Space"));
  const toggle = page.getByRole("switch", { name: /ボタン：リキッドグラス/ });
  const saved = ["saved", "saved-all", "saved-timeout", "saved-healthy"].includes(scenario);
  let mode = ["cancel", "cancel-retry", "timeout", "saved-timeout"].includes(scenario)
    ? "hold"
    : "fail";
  let requests = 0;
  let unblock;
  const gate = new Promise((resolve) => {
    unblock = resolve;
  });
  if (scenario === "saved-healthy") mode = "healthy";
  if (saved)
    await page.addInitScript(() => {
      if (window !== top) return;
      localStorage.setItem("dw-button-style", "liquid");
      new MutationObserver(() => {
        if (document.documentElement?.dataset.buttonStyleLoad === "error") {
          performance.mark("optional-glass-failed");
        }
      }).observe(document, {
        subtree: true,
        attributes: true,
        attributeFilter: ["data-button-style-load"],
      });
    });
  await context.route("**/*", async (route) => {
    const r = route.request();
    const url = new URL(r.url());
    if (url.origin !== base.origin || !["GET", "HEAD"].includes(r.method())) return route.abort();
    if (/\/styles-liquid-glass[^/]*\.css$/.test(url.pathname)) {
      requests++;
      if (
        ["all", "saved-all"].includes(scenario) ||
        url.pathname.includes("styles-liquid-glass-controls-")
      ) {
        if (mode === "fail") return route.abort();
        if (mode === "hold") await gate;
      }
    }
    return route.continue().catch(() => {});
  });
  const status = async (expected) => {
    await page.waitForFunction((needed) => {
      const r = document.documentElement;
      return (r.dataset.buttonStyleLoad || r.dataset.buttonStyle || "default") === needed;
    }, expected);
    await toggle
      .locator("small")
      .filter({
        hasText:
          expected === "error" ? "再試行" : expected === "pending" ? "取消" : "ガラス風の質感",
      })
      .waitFor();
    assert.equal(await toggle.getAttribute("aria-checked"), String(expected === "liquid"));
    const [applied, count] = await page.evaluate(() => [
      document.documentElement.dataset.buttonStyle,
      [...document.querySelectorAll("link[data-liquid-glass-sheet]")].filter((l) => l.sheet).length,
    ]);
    if (expected === "liquid") {
      assert.equal(count, 3);
      assert.equal(applied, "liquid");
    } else assert.notEqual(applied, "liquid");
  };
  try {
    await page.goto(new URL("/world", base).href, { waitUntil: "domcontentloaded" });
    if (scenario === "saved-timeout") {
      // The optional response remains stalled while the fallback document paints.
      await page.waitForFunction(
        () => document.documentElement.dataset.buttonStyleLoad === "error",
      );
      if (process.env.BROWSER !== "webkit") {
        await page.waitForFunction(
          () => performance.getEntriesByName("first-contentful-paint").length,
        );
        const marks = await page.evaluate(() => [
          performance.getEntriesByName("first-contentful-paint")[0].startTime,
          performance.getEntriesByName("optional-glass-failed")[0].startTime,
        ]);
        assert.ok(
          marks[0] < marks[1],
          "ordinary content must paint before optional CSS times out: " + marks,
        );
        console.log(width, "FCP, CSS timeout (ms)", marks.map(Math.round));
      }
      unblock();
    }
    await page.waitForFunction(() => !document.documentElement.hasAttribute("data-loading"));
    const opener = page.getByRole("button", { name: "メニューを開く", exact: true });
    if (mobile) await opener.tap();
    else await opener.press("Enter");
    await page
      .getByRole("dialog", { name: "サイトメニュー" })
      .locator("#command-atlas-tab-system")
      .click();
    if (scenario === "saved-healthy") {
      await status("liquid");
      await act(toggle);
      await status("default");
      console.log(width, scenario, "PASS");
      return;
    }
    if (!saved) {
      await status("default");
      assert.equal(requests, 0, "no optional requests without opt-in");
      await act(toggle);
    }
    if (scenario === "cancel" || scenario === "cancel-retry") {
      await status("pending");
      if (scenario === "cancel-retry") await page.waitForTimeout(100);
      await act(toggle);
      await status("default");
      assert.equal(await page.evaluate(() => localStorage.getItem("dw-button-style")), null);
      if (scenario === "cancel-retry") {
        // Cross the old request's 4s deadline, not the new request's.
        await page.waitForTimeout(2100);
        await act(toggle);
        await status("pending");
        await page.waitForTimeout(2000);
        await status("pending");
      }
      unblock();
    } else {
      await status("error");
      assert.equal(await page.evaluate(() => localStorage.getItem("dw-button-style")), "liquid");
      unblock();
    }
    mode = "healthy";
    if (scenario !== "cancel-retry") await act(toggle);
    await status("liquid");
    await act(toggle);
    await status("default");
    console.log(width, scenario, "PASS");
  } finally {
    unblock();
    await context.close();
  }
}

try {
  for (const width of [390, 1280])
    for (const scenario of [
      "all",
      "partial",
      "saved",
      "saved-all",
      "saved-healthy",
      "cancel",
      "cancel-retry",
      "timeout",
      "saved-timeout",
    ])
      if (!process.env.GLASS_CASES || process.env.GLASS_CASES.split(",").includes(scenario))
        await exercise(width, scenario);
} finally {
  await browser.close();
}
