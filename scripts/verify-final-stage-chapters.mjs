// Built-preview interaction check: BASE_URL=http://127.0.0.1:8082 node scripts/verify-final-stage-chapters.mjs
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { checkedUrl } from "./browser-guard.mjs";

const base = checkedUrl(process.env.BASE_URL || "http://127.0.0.1:8082");
const browser = await chromium.launch(process.env.PW_BROWSER_CHANNEL
  ? { channel: process.env.PW_BROWSER_CHANNEL } : {});
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await page.addInitScript(() => {
    window.introFrames = [];
    new MutationObserver(() => {
      const stage = document.querySelector(".sw-stage");
      if (!stage || window.introFrames.at(-1) === stage.dataset.swIntro) return;
      window.introFrames.push(stage.dataset.swIntro);
    }).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-sw-intro"] });
  });
  await page.goto(new URL("/final-stage", base).href, { waitUntil: "networkidle" });
  const title = page.getByRole("heading", { level: 1, name: "10th 仮面ライダーサーガ スイートウォー", exact: true });
  await title.waitFor();
  assert.match(await page.title(), /スイートウォー/);
  await title.locator("img").evaluate((img) => img.decode());
  assert.equal(await page.locator(".sw-status").innerText(), "公開準備中");
  assert.equal(await page.locator(".fst-page").count(), 0);
  const settled = async () => {
    await page.locator('.sw-stage[data-sw-intro="done"]').waitFor({ timeout: 9000 });
    assert.equal(await title.locator("img").evaluate((img) => getComputedStyle(img).opacity), "1");
    const sizes = await page.locator(".sw-stage canvas").evaluateAll((nodes) =>
      nodes.map((node) => [node.width, node.height]));
    assert.deepEqual(sizes, [[0, 0], [0, 0]], "release the temporary surfaces");
    return page.evaluate(() => window.introFrames);
  };
  const sequence = await settled();
  assert.deepEqual(sequence.slice(-3), ["strike", "afterglow", "done"]);
  const replay = title.getByRole("button", { name: "ロゴの登場演出をもう一度再生", exact: true });
  const startURL = page.url();
  const beforeReplay = await page.evaluate(() => [history.length, scrollY]);
  const original = await title.locator("img").elementHandle();
  await replay.tap();
  await page.locator('.sw-stage[data-sw-intro="strike"]').waitFor();
  // An interruption must cancel the first animation without releasing the
  // replacement's canvas or leaving a second loop alive.
  await replay.tap();
  await page.waitForFunction(() => window.introFrames.filter((phase) => phase === "strike").length >= 3);
  assert.deepEqual((await settled()).slice(-3), ["strike", "afterglow", "done"]);
  assert.equal(page.url(), startURL);
  assert.deepEqual(await page.evaluate(() => [history.length, scrollY]), beforeReplay);
  assert.ok(await original.evaluate((image) => image.isConnected), "the original print is reused");
  await replay.focus();
  await page.keyboard.press("Enter");
  await page.locator('.sw-stage[data-sw-intro="strike"]').waitFor();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await settled();
  assert.ok(await replay.isDisabled());
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await replay.click();
  await page.locator('.sw-stage[data-sw-intro="strike"]').waitFor();
  await page.evaluate(() => { document.documentElement.dataset.worldEffects = "economy"; });
  await settled();
  assert.ok(await replay.isDisabled());
  console.log("Sweet War: touch, restart, keyboard, interruption and economy passed");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  const reduced = await settled();
  assert.ok(!reduced.includes("strike") && !reduced.includes("afterglow"));
  await page.emulateMedia({ reducedMotion: "no-preference" });
  console.log("Sweet War: the entrance finishes on the original image; reduced motion stays still");
  await page.goto(new URL("/final-stage#archive", base).href, { waitUntil: "networkidle" });
  const toggle = page.getByRole("button", { name: "章を選ぶ" });
  const nav = page.locator("#fst-chapters");
  await nav.waitFor({ state: "attached" });
  await page.waitForFunction(() => document.title === "ファイナルステージ｜Deception World");
  await toggle.tap();
  await page.waitForFunction(() => document.querySelector('#fst-chapters') && getComputedStyle(document.querySelector('#fst-chapters')).display !== 'none');
  assert.equal(await toggle.getAttribute("aria-expanded"), "true");
  assert.equal(await nav.locator("a:visible").count(), 3);
  assert.equal(await toggle.evaluate((element) => document.activeElement === element), true);
  await nav.locator("a").first().focus();
  await page.keyboard.press("Escape");
  assert.equal(await toggle.getAttribute("aria-expanded"), "false");
  assert.equal(await toggle.evaluate((element) => document.activeElement === element), true);
  await toggle.press("Enter");
  await page.waitForFunction(() => document.activeElement === document.querySelector("#fst-chapters a[href]"));
  await page.keyboard.press("Tab");
  assert.equal(await nav.getByRole("link", { name: "人物" }).evaluate((el) => document.activeElement === el), true);
  assert.equal(await toggle.getAttribute("aria-expanded"), "true");
  await page.keyboard.press("Escape");
  assert.equal(await toggle.getAttribute("aria-expanded"), "false");
  assert.equal(await toggle.evaluate((element) => document.activeElement === element), true);
  await toggle.tap();
  await nav.getByRole("link", { name: "人物" }).tap();
  assert.equal(new URL(page.url()).hash, "#characters");
  assert.equal(await toggle.getAttribute("aria-expanded"), "false");
  console.log("Final Stage chapter toggle: open, focus, Escape and chapter selection passed");

  // A rider's slide control rests in the strip under the still, clear of the picture and of the comment
  // button on it. A later sheet's padding once took the strip away and put the control back on the art.
  for (const width of [390, 820, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    // Layout boxes: the still is drawn a little larger while it settles.
    const cards = await page.locator("#riders .fst-pickup-visual").evaluateAll((frames) =>
      frames.map((frame) => {
        const picture = frame.querySelector("img");
        const control = frame.querySelector(".fst-pickup-plus");
        const pictureFoot = picture.offsetTop + picture.offsetHeight;
        return {
          gap: control.offsetTop - pictureFoot,
          foot: frame.clientHeight - control.offsetTop - control.offsetHeight,
          scrimPastPicture: frame.clientHeight - parseFloat(getComputedStyle(frame, "::after").bottom) - pictureFoot,
        };
      }),
    );
    assert.equal(cards.length, 2);
    for (const { gap, foot, scrimPastPicture } of cards) {
      assert.ok(gap >= 12 && foot >= 12, `${width}px: control ${gap}px below the picture, ${foot}px above the foot`);
      assert.ok(Math.abs(scrimPastPicture) < 2, `${width}px: the scrim ends ${scrimPastPicture}px from the picture's foot`);
    }
  }
  console.log("Final Stage rider cards: the slide control rests under the picture at 390, 820 and 1440");
} finally {
  await browser.close();
}
