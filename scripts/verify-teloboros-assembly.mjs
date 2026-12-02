// Run against a production preview to exercise both the streamed document and
// the hydrated, scroll-driven canvas. All samples come through public controls.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { chromium, webkit } from "playwright";
import sharp from "sharp";
import { checkedUrl } from "./browser-guard.mjs";

const url = new URL("/rexonance-saga-s-quasar", checkedUrl(process.env.BASE_URL || "http://127.0.0.1:4273")).href;
for (const [name, engine, width, height] of [["chrome", chromium, 320, 568], ["webkit", webkit, 390, 844]]) {
  const browser = await engine.launch(name === "chrome" ? { channel: "chrome" } : {});
  try {
    const profile = { viewport: { width, height }, hasTouch: true, isMobile: true };
    const page = await browser.newPage(profile);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    // The suit-up is liquid (owner, 2026-12-02): no particle cell sheet is fetched.
    const cells = [];
    page.on("request", request => { if (/astra18-cells/.test(request.url())) cells.push(request.url()); });
    await page.goto(url, { waitUntil: "commit" });
    const stage = page.locator("#assembly[data-enhanced=true]");
    await stage.waitFor({ state: "attached" });
    await stage.evaluate(section => {
      scrollTo({ top: scrollY + section.getBoundingClientRect().top + 260, behavior: "instant" });
    });
    await page.waitForSelector("#assembly[data-render=canvas]");
    const bar = await page.locator(".tb-nav-shell").boundingBox();
    const pin = await stage.locator(".tb-assembly__sticky").boundingBox();
    assert.ok(Math.abs(bar.y) <= 1 && Math.abs(pin.y - bar.height) <= 2, name + " sticky viewport");
    const phases = stage.locator("[data-assembly-phase]");
    assert.equal(await phases.count(), 5);
    for (const button of await phases.all()) {
      const box = await button.boundingBox();
      assert.ok(box && box.x >= 0 && box.x + box.width <= width + 1 && box.height >= 40, name + " visible controls");
    }
    const slider = stage.getByRole("slider");
    const figure = stage.locator(".tb-assembly__figure");
    async function visibleFrame() {
      // Sample the visible suit. The sibling zoom button and its keyboard
      // focus ring overlap the bottom of the figure on narrow screens, and
      // the site's floating emblem (its own animated glow) reaches over the
      // figure's right edge at 320 px: the sample stops short of it. The
      // canvas is compared exactly (frameAt); this is the composited screen,
      // where Chrome can sample the same canvas a level or two apart from
      // one capture to the next, so it is compared within two levels.
      const { x, y, width, height } = await figure.boundingBox();
      const clip = {
        x: Math.ceil(x + width * 0.2), y: Math.ceil(y + height * 0.15),
        width: Math.floor(width * 0.5), height: Math.floor(height * 0.4),
      };
      return sharp(await page.screenshot({ clip })).raw().toBuffer();
    }
    // The same view: every channel within 2 levels (a different pose or
    // camera moves channels by tens of levels).
    const sameView = (a, b) => {
      if (a.length !== b.length) return false;
      for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > 2) return false;
      return true;
    };
    async function frameAt(value) {
      await slider.evaluate((input, target) => {
        input.value = String(target);
        input.dispatchEvent(new Event("input", { bubbles: true }));
        return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      }, value);
      const pixels = await stage.locator("canvas").evaluate(canvas => canvas.toDataURL());
      return createHash("sha256").update(pixels).digest("hex");
    }
    const completed = [];
    for (const form of ["max", "ultra"]) {
      await stage.locator('[data-assembly-form="' + form + '"]').click();
      await page.waitForSelector('#assembly[data-form="' + form + '"][data-render=canvas]');
      const middle = await frameAt(490);
      const middleBounds = await figure.boundingBox();
      const end = await frameAt(1000);
      assert.deepEqual(await figure.boundingBox(), middleBounds, name + " captions keep the suit framed");
      assert.notEqual(middle, end, name + " distinct armor phases");
      assert.equal(await frameAt(490), middle, name + " reversible liquid (rewound from the end)");
      const earlier = await frameAt(300);
      assert.notEqual(earlier, middle, name + " the liquid has run between two phases");
      assert.equal(await frameAt(490), middle, name + " reversible liquid (advanced again)");
      const fullView = await visibleFrame();
      const magnifier = stage.getByRole("button", { name: "接合を拡大" });
      const rect = await magnifier.boundingBox();
      assert.ok(rect && rect.height >= 44 && rect.x >= 0 && rect.x + rect.width <= width);
      await magnifier.click();
      assert.equal(await slider.inputValue(), "490");
      assert.equal(await frameAt(490), middle, name + " same armor under the inspection camera");
      const closeup = await visibleFrame();
      assert.ok(!sameView(closeup, fullView), name + " magnified seating in the viewport");
      await frameAt(810);
      assert.ok(!sameView(await visibleFrame(), closeup), name + " inspection follows the forming part");
      assert.equal(await frameAt(490), middle, name + " same armor after the close-up visits another phase");
      assert.ok(sameView(await visibleFrame(), closeup), name + " reversible magnification");
      const full = stage.getByRole("button", { name: "全身に戻す" });
      await full.focus();
      await full.press("Enter");
      assert.equal(await slider.inputValue(), "490");
      assert.equal(await frameAt(490), middle, name + " exact full view restored");
      assert.ok(sameView(await visibleFrame(), fullView), name + " visible full framing restored");
      completed.push(end);
    }
    assert.notEqual(completed[0], completed[1], name + " distinct approved forms");
    assert.deepEqual(errors, []);
    assert.deepEqual(cells, [], name + " no nanite cell atlas");
    await page.close();

    const staticPage = await browser.newPage({ ...profile, javaScriptEnabled: false });
    // "load", not "domcontentloaded": without scripts the stylesheets can still be
    // arriving at DOMContentLoaded on a busy machine, and the heading was read
    // before layout (2 of ~30 runs failed under load, 16/16 passed alone, 12-03).
    await staticPage.goto(url, { waitUntil: "load" });
    assert.ok(await staticPage.getByRole("heading", { level: 1 }).isVisible(), name + " readable without scripts");
    assert.equal(await staticPage.locator("a.dw-skip-link").getAttribute("href"), "#" + await staticPage.getByRole("heading", { level: 1 }).getAttribute("id"));
    await staticPage.getByRole("navigation", { name: "レクソナンスサーガ\u3000エスクエーサーの章" }).getByRole("link", { name: "装着", exact: true }).click();
    const alternate = staticPage.locator(".tb-assembly__static details").last();
    const summary = alternate.locator("summary");
    // Land below the sticky chapter bar before sending a real pointer event.
    // This also avoids a smooth fragment jump racing a second automated scroll.
    await summary.evaluate(el => window.scrollBy({ top: el.getBoundingClientRect().top - 150, behavior: "instant" }));
    await staticPage.waitForFunction(() => {
      const el = document.querySelector(".tb-assembly__static details:last-child summary");
      const box = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
    });
    const target = await summary.boundingBox();
    assert.ok(target);
    await staticPage.mouse.click(target.x + target.width / 2, target.y + target.height / 2);
    assert.ok(await alternate.locator("img").isVisible(), name + " static alternate form");
    await staticPage.close();
    console.log(name + " passed: pinned controls, both forms, close-up return, liquid pixel reversal both ways, no cell atlas and static document");
  } finally {
    await browser.close();
  }
}
