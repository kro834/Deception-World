import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { checkedUrl } from "./browser-guard.mjs";

export const base = checkedUrl(process.env.BASE_URL || "http://127.0.0.1:8082");
export const engine = process.env.PW_ENGINE || "chromium";

// New context per case: no shared history entries, fold state or reader preferences.
export async function runReadingCases({ prefix, cases, check, failures = [], wide = "desktop" }) {
  const profiles = {
    compact: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
    [wide]: { viewport: { width: 1440, height: 900 } },
  };
  const selected = (suffix, options) => {
    const value = process.env[`${prefix}_${suffix}`];
    const names = value ? value.split(",") : options;
    for (const name of names) assert.ok(options.includes(name), `Unknown ${prefix}_${suffix}: ${name}`);
    return names;
  };
  const views = selected("PROFILES", Object.keys(profiles));
  const scenarios = selected("CASES", cases);
  const origin = new URL(base).origin;
  assert.ok(["chromium", "webkit"].includes(engine), `Unknown engine: ${engine}`);
  const browser = await (engine === "webkit" ? webkit : chromium).launch(
    process.env.PW_EXECUTABLE_PATH
      ? { executablePath: process.env.PW_EXECUTABLE_PATH }
      : { channel: engine === "chromium" ? process.env.PW_BROWSER_CHANNEL : undefined },
  );
  try {
    for (const profile of views) {
      for (const scenario of scenarios) {
        const page = await browser.newPage(profiles[profile]);
        page.on("pageerror", (error) => failures.push({ profile, scenario, error: error.message }));
        try {
          if (process.env.PW_OFFLINE_EXTERNALS === "1") {
            await page.route((url) => url.origin !== origin, (route) => route.abort());
          }
          await check(page, profile, scenario);
        } catch (error) {
          failures.push({ profile, scenario, url: page.url(), error: error.message });
        } finally {
          await page.close();
        }
      }
    }
  } finally {
    await browser.close();
  }
  assert.deepEqual(failures, [], `${prefix} reading history`);
}
