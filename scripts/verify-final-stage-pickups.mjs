import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { browserChannel, localUrl } from "./harness/runtime.mjs";

const base = localUrl(process.env.BASE_URL || "http://127.0.0.1:8082");
const engine = process.env.PW_ENGINE === "webkit" ? webkit : chromium;
const browser = await engine.launch(engine === chromium ? { channel: browserChannel() } : {});
const width = Number(process.env.PW_VIEWPORT_WIDTH || 390);
const failures = [];
try {
  const page = await browser.newPage({
    viewport: { width, height: 844 },
    hasTouch: width < 700,
    reducedMotion: "no-preference",
  });
  page.on("pageerror", (error) => failures.push(error.message));
  await page.goto(new URL("/final-stage#riders", base).href, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => {
    const button = document.querySelector("#riders .fst-pickup-plus");
    return button && Object.keys(button).some((key) => key.startsWith("__reactProps"));
  });
  // The server renders Sweet War first. Check the archive's own landing
  // before scrolling to either control can hide a missed fragment jump.
  await page.waitForFunction(() => {
    const heading = document.querySelector("#riders > .rxs-section-heading");
    const nav = document.querySelector(".fst-page .rxs-local-nav");
    if (!heading || !nav) return false;
    const rect = heading.getBoundingClientRect();
    return rect.height > 0 && rect.bottom > nav.getBoundingClientRect().bottom && rect.top < innerHeight;
  });
  assert.equal(new URL(page.url()).hash, "#riders", "keep the rider chapter bookmark");

  for (const id of ["far-from-saga", "realm-royal"]) {
    const trigger = page.locator(`#${id} .fst-pickup-plus`);
    const dialog = page.locator(`#${id}-pickup`);
    await trigger.scrollIntoViewIfNeeded();
    for (const key of ["Escape", "Tab", "Shift+Tab"]) {
      await trigger.press("Enter");
      assert.equal(await trigger.getAttribute("data-completing"), "true", `${id} is opening`);
      await page.keyboard.press(key);
      await page.waitForTimeout(380); // Past the slide's 260 ms handover.
      const state = await trigger.evaluate((button) => ({
        focused: document.activeElement === button,
        completing: button.dataset.completing,
        opened: !!document.querySelector(".fst-pickup-dialog[open]"),
      }));
      if (state.opened || state.completing !== "false" || state.focused !== (key === "Escape"))
        failures.push(`${id} ${key} ${JSON.stringify(state)}`);
      if (state.opened) await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "hidden" });
    }

    await trigger.press("Enter");
    await dialog.waitFor();
    await page.waitForFunction(() => document.activeElement?.matches(".fst-pickup-dialog[open]"));
    await page.keyboard.press("PageDown");
    const positions = await dialog.evaluate((record) => {
      // Reproduce a pending native close when the same panel is already open again.
      const panel = record.querySelector(".fst-pickup-panel");
      const before = panel.scrollTop;
      record.dispatchEvent(new Event("close"));
      return [before, panel.scrollTop];
    });
    if (positions[0] < 100 || positions[0] !== positions[1])
      failures.push(`${id} stale close ${positions.join(" -> ")}`);
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    assert.equal(await trigger.evaluate((button) => document.activeElement === button), true);
    console.log(`${engine.name()} ${width}px ${id} PageDown ${positions.join(" -> ")}`);
  }
  assert.deepEqual(failures, []);
  console.log("PASS Final Stage pickup cancellation, retry, reading position and close");
} finally {
  await browser.close();
}
