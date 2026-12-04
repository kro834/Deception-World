// Local production-preview only: BASE_URL=http://127.0.0.1:8082 node scripts/verify-skip-link-fallback.mjs
import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = new URL(process.env.BASE_URL || "http://127.0.0.1:8082");
assert.equal(base.hostname, "127.0.0.1", "skip link verification requires a loopback build");
const targets = [
  ["/download", "export-heading"],
  ["/form-archive", "form-archive-main"],
  ["/login", "main-content"],
  ["/search", "search-title"],
  ["/staff-registration", "staff-registration-title"],
  ["/dream-chapter", "dream-title"],
  ["/rexonance-saga", "rxs-title"],
  ["/extreme-saga", "exs-title"],
  ["/far-from-saga", "ffs-title"],
  ["/illusionculum-saga", "ics-title"],
  ["/meta-unitas-saga", "mus-title"],
  ["/final-stage", "fst-title"],
  ["/gallery", "gallery-title"],
  ["/library", "library-main"],
  ["/transformation-lab", "lab-title"],
  ["/world", "top"],
  ["/world-map", "world-map-title"],
  ...Array.from({ length: 6 }, (_, i) => [`/world/ep/0${i + 1}`, "episode-title"]),
];
for (const [path, id] of targets) {
  const response = await fetch(new URL(path, base));
  assert.ok(response.ok, path);
  const html = await response.text();
  assert.ok(html.includes(`class="dw-skip-link" href="#${id}"`), path);
  const tag = html.match(new RegExp(`<(?:main|h1|section)\\b[^>]*\\bid="${id}"[^>]*>`))?.[0];
  assert.ok(tag?.includes('tabindex="-1"') && tag.includes("data-skip-native-target"), path);
}

const browser = await chromium.launch(
  process.env.CHROMIUM_EXECUTABLE
    ? { executablePath: process.env.CHROMIUM_EXECUTABLE }
    : { channel: process.env.PW_BROWSER_CHANNEL || "chrome" },
);
try {
  const page = await browser.newPage({ reducedMotion: "reduce" });
  let gate;
  let release;
  await page.route("**/*", async (route) => {
    const request = route.request();
    if (new URL(request.url()).origin !== base.origin || !["GET", "HEAD"].includes(request.method()))
      return route.abort();
    if (gate && request.resourceType() === "script") await gate;
    return route.continue();
  });
  const skip = page.locator(".dw-skip-link");
  const title = page.locator("#world-map-title");
  const offsetFromHeader = () => title.evaluate((element) =>
    element.getBoundingClientRect().top - document.querySelector(".wm-header").getBoundingClientRect().bottom
  );
  const hasHydrated = () =>
    Object.keys(document.querySelector(".dw-skip-link")).some((key) => key.startsWith("__reactProps$"));
  const layout = () => title.evaluate((element) => {
    const bounds = element.getBoundingClientRect();
    const styles = getComputedStyle(element);
    return {
      focused: document.activeElement === element && element.matches(":focus-visible"),
      outline: styles.outlineStyle === "solid" && parseFloat(styles.outlineWidth) >= 2,
      marker: element.dataset.skipMark,
      visible: bounds.top >= 64 && bounds.bottom <= innerHeight,
    };
  });
  const deep = "/world-map?view=list#wm-selected-record";
  for (const [width, height] of [[390, 844], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    for (const path of ["/world-map", deep]) {
      gate = new Promise((resolve) => { release = resolve; });
      await page.goto(new URL(path, base).href, { waitUntil: "commit" });
      await title.waitFor();
      assert.equal(await page.evaluate(hasHydrated), false);
      if (path === deep) {
        await page.waitForFunction(() => scrollY > 200);
        await skip.focus();
      } else {
        await page.keyboard.press("Tab");
        assert.ok(await skip.evaluate((element) => document.activeElement === element));
      }
      await page.keyboard.press("Enter");
      // A Playwright navigation wait also waits for page load, which is held here.
      await page.waitForFunction(() => location.hash === "#world-map-title");
      assert.deepEqual(await layout(), { focused: true, outline: true, marker: undefined, visible: true });
      const position = await offsetFromHeader();
      release();
      gate = undefined;
      await page.waitForFunction(hasHydrated);
      // Responsive chrome can change height on attach; preserve focus and
      // the heading's visible offset relative to that chrome, not absolute y.
      await page.waitForTimeout(500);
      assert.deepEqual(await layout(), { focused: true, outline: true, marker: undefined, visible: true });
      assert.ok(Math.abs((await offsetFromHeader()) - position) <= 2);
    }

    await page.goto(new URL(deep, base).href, { waitUntil: "commit" });
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForFunction(hasHydrated);
    await page.waitForFunction(() => scrollY > 200);
    await page.waitForTimeout(250);
    await skip.focus();
    const historyBefore = await page.evaluate(() => history.length);
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => document.activeElement?.id === "world-map-title" && scrollY < 100);
    assert.equal(new URL(page.url()).hash, "#wm-selected-record");
    assert.equal(await page.evaluate(() => history.length), historyBefore);
    assert.deepEqual(await layout(), { focused: true, outline: true, marker: "true", visible: true });
    console.log(`${width}px: normal/deep native skip, visible focus, hydrated hash and marker passed`);
  }
  console.log(`${targets.length} SSR skip targets verified`);
} finally {
  await browser.close();
}
