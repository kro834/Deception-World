import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { checkedUrl } from "./browser-guard.mjs";

const base = checkedUrl(process.env.BASE_URL || "http://127.0.0.1:8082");
const engine = process.env.PW_ENGINE === "webkit" ? webkit : chromium;
const browser = await engine.launch(engine === chromium ? { channel: "chrome" } : {});
const widths = process.env.PW_VIEWPORT_WIDTH ? [Number(process.env.PW_VIEWPORT_WIDTH)] : [390, 1280];

const records = [
  {
    hash: "identity-records",
    trigger: ".rider-nightmare-pickup-button",
    panel: ".rider-nightmare-dialog-panel",
  },
  {
    hash: "form-records",
    trigger: "#form-record-1 .form-pickup-plus",
    panel: ".form-pickup-panel",
  },
  {
    hash: "form-records",
    trigger: "#form-record-2 .form-pickup-plus",
    panel: ".form-pickup-panel",
    cover: "#form-record-2",
  },
];

try {
  for (const width of widths) {
    const page = await browser.newPage({
      viewport: { width, height: 844 },
      hasTouch: width < 700,
      reducedMotion: "no-preference",
    });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`${base}/riders/saga`, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => document.documentElement.dataset.scrollMotionReady === "true");
    let activePart;
    for (const record of records) {
      if (activePart !== record.hash) {
        await page.locator(`.dossier-reader a[href="#${record.hash}"]`).click();
        activePart = record.hash;
      }
      const opener = page.locator(record.trigger);
      await opener.waitFor();
      if (record.cover) {
        const gate = page.locator(record.cover);
        for (const key of ["Tab", "Shift+Tab"]) {
          await opener.press("Enter");
          await page.locator(`${record.cover}[aria-busy="true"]`).waitFor();
          await page.keyboard.press(key);
          assert.equal(await gate.getAttribute("aria-busy"), "false");
          assert.equal(await opener.evaluate((node) => node === document.activeElement), false);
          await page.waitForTimeout(1500);
          assert.equal(await page.locator("dialog[open]").count(), 0);
        }
      }
      await opener.press("Enter");
      const dialog = page.locator("dialog[open]");
      await dialog.waitFor();
      await page.waitForFunction(() => document.activeElement?.matches("dialog[open]"));
      const panel = dialog.locator(record.panel);
      const top = () => panel.evaluate((node) => node.scrollTop);
      assert.equal(await top(), 0);
      await page.keyboard.press("PageDown");
      assert.ok((await top()) > 100, `${record.trigger}: PageDown must move the reading panel`);
      await page.keyboard.press("End");
      assert.ok(
        await panel.evaluate((node) => node.scrollHeight - node.clientHeight - node.scrollTop < 2),
      );
      await page.keyboard.press("Home");
      assert.equal(await top(), 0);
      await page.keyboard.press("Space");
      assert.ok((await top()) > 100, `${record.trigger}: Space from the dialog scrolls the panel`);
      await page.keyboard.press("Shift+Space");
      assert.equal(await top(), 0);
      await page.keyboard.press("Tab");
      assert.equal(
        await dialog.getByRole("button", { name: "閉じる", exact: true }).evaluate(
          (node) => node === document.activeElement,
        ),
        true,
      );
      // Do not intercept Space activation when focus is on a close button.
      await page.keyboard.press("Space");
      await dialog.waitFor({ state: "hidden" });
      assert.equal(await opener.evaluate((node) => node === document.activeElement), true);
      await opener.press("Enter");
      await dialog.waitFor();
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "hidden" });
      assert.equal(await opener.evaluate((node) => node === document.activeElement), true);

      const thumb = opener.locator(".ios-slide-open-thumb");
      if (width < 700) await thumb.tap();
      else await thumb.click();
      await dialog.waitFor();
      assert.equal(await top(), 0);
      const close = dialog.getByRole("button", { name: "閉じる", exact: true });
      if (width < 700) await close.tap();
      else await close.click();
      await dialog.waitFor({ state: "hidden" });
      assert.equal(await opener.getAttribute("data-keyboard-focus"), "false");
    }
    assert.deepEqual(errors, []);
    console.log(`PASS ${width}px: dossier scroll keys, cover cancellation, and focus return`);
    await page.close();
  }
} finally {
  await browser.close();
}
