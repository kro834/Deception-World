// BASE_URL=http://127.0.0.1:8851 node scripts/verify-transformation-lab-comparison.mjs
import assert from "node:assert/strict";
import { webkit } from "playwright";
import { checkedUrl } from "./browser-guard.mjs";

const base = checkedUrl(process.env.BASE_URL || "http://127.0.0.1:8851");
const url = new URL("/transformation-lab", base);
const browser = await webkit.launch();
const progress = "0.62";

async function drawn(page, count, at = progress) {
  await page.waitForFunction(
    ({ count, progress }) => {
      const engines = [...document.querySelectorAll(".lab-engine")];
      return engines.length === count && engines.every((e) => e.dataset.rznDrawnAt === progress);
    },
    { count, progress: at },
  );
}


async function checkSlowFormLink() {
  const page = await browser.newPage({
    viewport: { width: 320, height: 740 },
    isMobile: true,
    hasTouch: true,
  });
  const engine = /\/(?:src\/lib\/meta-unitas-rx-engine\.ts|assets\/meta-unitas-rx-engine-[\w-]+\.js)(?:\?|$)/;
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const retry = page.getByRole("button", { name: "再読み込み", exact: true });
  const slider = page.getByRole("slider");
  const stage = page.locator(".lab-engine[data-form=ultra][data-zoom=head]");
  const targetProgress = "0.945";
  await page.route(engine, async (route) => {
    await gate;
    await route.continue();
  });
  try {
    const intercepted = page.waitForRequest(engine);
    await page.goto(url + "?rider=meta-unitas&form=ultra&zoom=head&at=" + targetProgress, {
      waitUntil: "domcontentloaded",
    });
    await intercepted;
    await stage.waitFor();
    await retry.waitFor({ timeout: 12000 });
    assert.equal(await slider.inputValue(), targetProgress, "the slow asset keeps the requested beat");
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);

    release();
    await drawn(page, 1, targetProgress);
    await retry.waitFor({ state: "detached" });
    assert.equal(await slider.inputValue(), targetProgress, "the late response does not start playback");

    await page.getByRole("link", { name: /設定資料へ/ }).tap();
    await page.waitForURL("**/meta-unitas-saga#armor");
    await page.goBack({ waitUntil: "domcontentloaded" });
    await stage.waitFor();
    assert.equal(await slider.inputValue(), targetProgress);
    assert.equal(new URL(page.url()).searchParams.get("at"), targetProgress);
    console.log("Passed slow-load recovery and dossier Back with the exact form and beat.");
  } finally {
    release();
    await page.close();
  }
}

try {
  await checkSlowFormLink();
  const page = await browser.newPage({
    viewport: { width: 768, height: 1024 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
  });
  await page.goto(
    url + "?rider=illusionculum&form=ultraMore&compare=meta-unitas&side=b&at=" + progress,
  );
  await drawn(page, 2);
  const [a, b] = await page
    .locator(".rzn-canvas")
    .evaluateAll((canvases) =>
      canvases.map((c) => [
        c.offsetWidth,
        c.offsetHeight,
        c.getBoundingClientRect().top,
        c.width,
        c.height,
      ]),
    );
  assert.deepEqual(a, b, "a wrapped form name must not displace its frame");
  assert.ok(a[3] >= a[0] && a[4] >= a[1], "live backing stores must fill the optical frames");
  const selected = await page.locator(".lab-side-b .rzn-canvas").elementHandle();
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [667, 375],
    [844, 390],
    [1024, 768],
  ]) {
    await page.setViewportSize({ width, height });
    await drawn(page, width <= 680 ? 1 : 2);
    assert.ok(
      await selected.evaluate(
        (c) =>
          c === document.querySelector(".lab-side-b .rzn-canvas") && c.width > 0 && c.height > 0,
      ),
      "resize discarded the selected engine",
    );
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    if (width === 320) {
      const buttons = await page
        .locator(".lab-transport")
        .first()
        .locator("button")
        .evaluateAll((items) => items.map((b) => b.getBoundingClientRect().toJSON()));
      assert.ok(buttons.every((b) => b.top === buttons[0].top && b.width >= 44 && b.height >= 44));
    }
    if (height <= 390) {
      await page.locator(".lab-stages").evaluate((e) => {
        window.scrollBy({ top: e.getBoundingClientRect().top - 4, behavior: "instant" });
      });
      const visible = await page
        .locator(".lab-engine, .lab-seek input, .lab-transport:first-child button")
        .evaluateAll((items) =>
          items.every((item) => {
            const r = item.getBoundingClientRect();
            return r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth;
          }),
        );
      assert.ok(
        visible,
        `the comparison frames and transport must fit together at ${width}×${height}`,
      );
      const sliderReceivesPointer = await page.getByRole("slider").evaluate((slider) => {
        const r = slider.getBoundingClientRect();
        return [0.1, 0.5, 0.9].every(
          (position) =>
            document.elementFromPoint(r.left + r.width * position, r.top + r.height / 2) === slider,
        );
      });
      assert.ok(sliderReceivesPointer, `the seek track must remain operable at ${width}×${height}`);
      const zoomFits = await page
        .getByRole("button", { name: "リアクター", exact: true })
        .evaluate((button) => {
          const label = document.createRange();
          const text = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
          const rects = [];
          // Count the text fragments, since a phrase wrapper can return the
          // same box as its text when measuring the whole button.
          for (let node = text.nextNode(); node; node = text.nextNode()) {
            label.selectNodeContents(node);
            rects.push(...label.getClientRects());
          }
          const [first] = rects;
          const bounds = button.getBoundingClientRect();
          return (
            !!first &&
            rects.every(
              (rect) =>
                Math.abs(rect.top - first.top) < 1 &&
                rect.left >= bounds.left &&
                rect.right <= bounds.right,
            )
          );
        });
      assert.ok(zoomFits, `the zoom label must fit on one line at ${width}×${height}`);
    }
  }
  await page.close();
  console.log(
    "Passed aligned comparison, mounted canvas continuity, phone transport and landscape seek.",
  );

  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 720, height: 1300 },
  ]) {
    const scale = await browser.newPage({ viewport, reducedMotion: "no-preference" });
    try {
      await scale.goto(url + "?rider=rexonance&compare=far-from&at=1");
      await drawn(scale, 2, "1");
      const figures = await scale.locator(".lab-engine .rzn-canvas").evaluateAll((canvases) =>
        canvases.map((canvas) => {
          const { width, height } = canvas;
          const { data } = canvas.getContext("2d").getImageData(0, 0, width, height);
          let top = height;
          let bottom = 0;
          for (let y = 0; y < height; y += 1) {
            for (let x = 0; x < width; x += 1) {
              if (data[(y * width + x) * 4 + 3] <= 128) continue;
              top = Math.min(top, y);
              bottom = y + 1;
              break;
            }
          }
          const cssScale = canvas.clientHeight / height;
          return { height: (bottom - top) * cssScale, sole: bottom * cssScale };
        }),
      );
      const [rexonance, farFrom] = figures;
      assert.ok(rexonance.height > 0 && farFrom.height > 0, "both suits must be painted");
      for (const key of ["height", "sole"]) {
        assert.ok(
          Math.abs(rexonance[key] - farFrom[key]) <= 2,
          `full-body ${key} must match at ${viewport.width}×${viewport.height}: ${JSON.stringify(figures)}`,
        );
      }
    } finally {
      await scale.close();
    }
  }
  console.log("Passed full-body height and sole alignment at both aspect ratios.");

  const pending = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true });
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  try {
    const secondaryImages = /\/[^?]*meta-unitas[^?]*\.(?:webp|avif|png)(?:\?|$)/;
    await pending.route(secondaryImages, async (route) => {
      await gate;
      await route.continue();
    });
    await pending.goto(url + "?rider=illusionculum&compare=meta-unitas&at=" + progress);
    await drawn(pending, 1);
    const play = pending.locator(".lab-transport button").first();
    await play.click();
    const loading = pending.waitForRequest(secondaryImages);
    await pending.setViewportSize({ width: 1024, height: 768 });
    await loading;
    await pending.locator(".lab-side-b .lab-stage-status").waitFor();
    // Headless WebKit keeps its pages visible. Exercise the same document
    // lifecycle signal while the new panel is held at an actual image request.
    await pending.evaluate(() => {
      Object.defineProperty(document, "hidden", { value: true, configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await pending.waitForFunction(
      () => document.querySelector(".lab-transport button").textContent === "再生",
    );
    const pausedAt = await pending.getByRole("slider").inputValue();
    await pending.evaluate(() => {
      delete document.hidden;
      document.dispatchEvent(new Event("visibilitychange"));
    });
    release();
    await pending.waitForFunction(() => !document.querySelector(".lab-transport button").disabled);
    assert.equal(await pending.getByRole("slider").inputValue(), pausedAt);
    assert.equal(await play.textContent(), "再生");
    console.log("Passed pause and exact playhead retention while a second engine loads.");
  } finally {
    release();
  }
} finally {
  await browser.close();
}
