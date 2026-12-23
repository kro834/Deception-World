import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium, webkit } from "playwright";

const base = process.env.BASE_URL || "http://127.0.0.1:8082";
const engine = process.env.PW_ENGINE || "chromium";
const output = process.env.AUDIT_OUT || `/tmp/liquid-grid-${engine}`;
await mkdir(output, { recursive: true });
const browser = await (engine === "webkit" ? webkit : chromium).launch(
  engine === "webkit" ? {} : { channel: "chrome" },
);
const center = (box) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });

try {
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 1024, height: 768 },
  ]) {
    const page = await browser.newPage({ viewport, hasTouch: true, isMobile: true });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`${base}/world`, { waitUntil: "networkidle" });
    await page.waitForFunction(
      () => !document.documentElement.hasAttribute("data-route-scroll-settling"),
    );
    const rail = page.locator(".rider-tabs");
    await page
      .locator('.rider-tabs[data-liquid-initialized="true"]')
      .waitFor({ state: "attached" });
    const tabs = rail.locator('button[role="tab"]');
    const cdp = engine === "chromium" ? await page.context().newCDPSession(page) : null;
    const event = async (type, point) => {
      if (cdp)
        await cdp.send("Input.dispatchTouchEvent", { type, touchPoints: point ? [point] : [] });
      else if (type === "touchStart") {
        await page.mouse.move(point.x, point.y);
        await page.mouse.down();
      } else if (type === "touchMove") await page.mouse.move(point.x, point.y);
      else await page.mouse.up();
    };

    // The phone rail is a grid (four columns since 2026-12-23, two before);
    // landscape iPad intentionally keeps its existing one-column dossier
    // layout. Exercise both, with the paths read from the rows that are drawn.
    const grid = viewport.width < 768;
    const columns = await tabs.evaluateAll((nodes) => {
      const top = nodes[0].getBoundingClientRect().y;
      return nodes.filter((node) => Math.abs(node.getBoundingClientRect().y - top) < 2).length;
    });
    const paths = grid
      ? [
          ["right-then-down", [0, 1, columns + 1]],
          ["down-then-right", [0, columns, columns + 1]],
          ["diagonal", [0, columns + 1]],
          ["across-all-rows", [0, 7]],
        ]
      : [
          ["vertical-full-length", [0, 7]],
          ["vertical-backtrack", [0, 3, 1]],
        ];
    // Touch ownership of the rider grid (Chrome only: WebKit here drives a
    // mouse, which keeps the immediate press-and-drag). A vertical swipe that
    // starts on the grid scrolls the page; a quick tap selects; a hold then a
    // vertical drag selects and keeps the page still.
    if (cdp) {
      const place = async () => {
        await rail.evaluate((node) => {
          const headerBottom = document.querySelector(".topbar").getBoundingClientRect().bottom;
          const rail = node.getBoundingClientRect();
          const last = [...node.querySelectorAll('button[role="tab"]')].at(-1);
          const box = last.getBoundingClientRect();
          // The four-column grid is short: keep the full 260 px of travel
          // above its last tab, or the browser's own touch slop weighs double.
          const travel = 352 - headerBottom - (box.y + box.height / 2 - rail.top);
          window.scrollBy({
            top: rail.top - headerBottom - Math.max(24, travel),
            behavior: "instant",
          });
        });
        await page.waitForTimeout(250);
      };
      const lockNow = () =>
        page.evaluate(() => document.documentElement.hasAttribute("data-rail-lock"));
      await tabs.first().click();
      await place();
      const boxes = await tabs.evaluateAll((nodes) =>
        nodes.map((node) => node.getBoundingClientRect().toJSON()),
      );
      const start = center(boxes.at(-1));
      const distance = Math.min(260, start.y - 90);
      const before = await page.evaluate(() => scrollY);
      await event("touchStart", start);
      let locked = false;
      for (let step = 1; step <= 16; step++) {
        await event("touchMove", { x: start.x, y: start.y - (distance * step) / 16 });
        await page.waitForTimeout(16);
        locked ||= await lockNow();
      }
      // Measured under the finger, before the lift can add a fling.
      await page.waitForTimeout(50);
      const scrolled = (await page.evaluate(() => scrollY)) - before;
      await event("touchEnd");
      await page.waitForTimeout(250);
      assert.equal(locked, false, `${viewport.width}: a swipe on the grid locked the page`);
      assert.ok(
        scrolled >= distance * 0.9,
        `${viewport.width}: a swipe on the grid scrolled ${scrolled}px of ${distance}px`,
      );
      assert.equal(await tabs.first().getAttribute("aria-selected"), "true", "swipe selected");

      await place();
      const tapTarget = center(await tabs.nth(3).boundingBox());
      await event("touchStart", tapTarget);
      await page.waitForTimeout(90);
      assert.equal(await lockNow(), false, "a tap locked the page");
      await event("touchEnd");
      await page.waitForFunction(
        (id) =>
          document.querySelector("#rider-active-panel")?.getAttribute("aria-labelledby") === id,
        await tabs.nth(3).getAttribute("id"),
      );
      assert.equal(await lockNow(), false);

      await tabs.first().click();
      await place();
      const column = await tabs.evaluateAll((nodes) =>
        nodes.map((node) => node.getBoundingClientRect().toJSON()),
      );
      const from = center(column[0]);
      const toIndex = column.findLastIndex((box) => Math.abs(box.x - column[0].x) < 2);
      const to = center(column[toIndex]);
      const held = await page.evaluate(() => scrollY);
      await event("touchStart", from);
      await page.waitForTimeout(450);
      assert.equal(await lockNow(), true, "the hold did not engage");
      assert.equal(await rail.getAttribute("data-liquid-held"), "true");
      for (let step = 1; step <= 14; step++) {
        await event("touchMove", { x: from.x, y: from.y + ((to.y - from.y) * step) / 14 });
        await page.waitForTimeout(17);
      }
      assert.ok(
        Math.abs((await page.evaluate(() => scrollY)) - held) < 2,
        "a held vertical drag scrolled the page",
      );
      await event("touchEnd");
      await page.waitForFunction(
        (id) =>
          document.querySelector("#rider-active-panel")?.getAttribute("aria-labelledby") === id,
        await tabs.nth(toIndex).getAttribute("id"),
      );
      assert.equal(await lockNow(), false);
      console.log(
        `${engine} ${viewport.width} touch: swipe scrolled ${Math.round(scrolled)}/${Math.round(distance)}px, tap selected, held drag selected tab ${toIndex} without scrolling`,
      );
    }

    for (const [name, indices] of paths) {
      await tabs.first().click();
      for (let attempt = 0; attempt < 2; attempt++) {
        await rail.evaluate((node) => {
          const headerBottom = document.querySelector(".topbar").getBoundingClientRect().bottom;
          window.scrollBy({
            top: node.getBoundingClientRect().top - headerBottom - 24,
            behavior: "instant",
          });
        });
        await page.waitForTimeout(200);
      }
      const boxes = await tabs.evaluateAll((nodes) =>
        nodes.map((node) => {
          const { x, y, width, height } = node.getBoundingClientRect();
          return { x, y, width, height };
        }),
      );
      if (grid) {
        assert.ok(
          Math.abs(boxes[0].x - boxes[1].x) > 40,
          `${viewport.width}: two columns required`,
        );
      } else {
        assert.ok(
          boxes.every((box) => Math.abs(box.x - boxes[0].x) < 2),
          "iPad keeps one column",
        );
      }
      assert.ok(
        Math.abs(boxes[0].y - boxes[columns].y) > 40,
        `${viewport.width}: multiple rows required`,
      );
      const points = indices.map((index) => center(boxes[index]));
      assert.ok(
        points.every((point) => point.y > 80 && point.y < viewport.height - 8),
        "path stays visible",
      );
      const before = await page.evaluate(() => scrollY);
      await event("touchStart", points[0]);
      // Allow the hold to engage before the first move.
      await page.waitForTimeout(450);
      assert.equal(
        await rail.getAttribute("data-liquid-held"),
        "true",
        "hold engages the selection indicator",
      );
      assert.equal(
        await page.evaluate(() => document.documentElement.hasAttribute("data-rail-lock")),
        true,
      );
      for (let segment = 1; segment < points.length; segment++) {
        for (let step = 1; step <= 12; step++) {
          const from = points[segment - 1],
            to = points[segment];
          await event("touchMove", {
            x: from.x + ((to.x - from.x) * step) / 12,
            y: from.y + ((to.y - from.y) * step) / 12,
          });
          await page.waitForTimeout(17);
        }
        assert.equal(
          await rail.locator(
            "canvas, .lg-lens-target, .liquid-contact-glow, .liquid-contact-reflection, .liquid-lens-reflection",
          ).count(),
          0,
          "the moving selection has no optical layers",
        );
        const indicatorCenter = center(
          await rail.locator(":scope > .rail-indicator").boundingBox(),
        );
        const point = points[segment];
        await page.screenshot({
          path: `${output}/${viewport.width}-${name}-segment-${segment}.png`,
        });
        assert.ok(
          Math.abs(indicatorCenter.x - point.x) < 14 && Math.abs(indicatorCenter.y - point.y) < 14,
          `${viewport.width} ${name}: indicator stopped following both axes: ${JSON.stringify({ indicatorCenter, point })}`,
        );
      }
      assert.ok(
        Math.abs((await page.evaluate(() => scrollY)) - before) < 2,
        "page stays locked during drag",
      );
      await event("touchEnd");
      const destination = indices.at(-1);
      await page.waitForFunction(
        (id) =>
          document.querySelector("#rider-active-panel")?.getAttribute("aria-labelledby") === id,
        await tabs.nth(destination).getAttribute("id"),
      );
      assert.equal(await tabs.nth(destination).getAttribute("aria-selected"), "true");
      assert.equal(
        await page.evaluate(() => document.documentElement.hasAttribute("data-rail-lock")),
        false,
      );
      console.log(
        `${engine} ${viewport.width} ${name}: indicator movement, selected panel and scroll unlock passed`,
      );
    }
    assert.deepEqual(errors, []);
    await page.close();
  }
} finally {
  await browser.close();
}
