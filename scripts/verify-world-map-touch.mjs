// BASE_URL=http://127.0.0.1:8586 PW_BROWSER_EXECUTABLE=/path/to/chromium node scripts/verify-world-map-touch.mjs
//
// The map under a real finger. Chromium's own touch input is used, because it
// captures the pointer to the touched element first, which a mouse and
// synthetic PointerEvents do not.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { checkedUrl } from "./browser-guard.mjs";

const base = checkedUrl(process.env.BASE_URL ?? "http://127.0.0.1:8586");
const browser = await chromium.launch(
  process.env.PW_BROWSER_EXECUTABLE
    ? { executablePath: process.env.PW_BROWSER_EXECUTABLE }
    : { channel: process.env.PW_BROWSER_CHANNEL ?? "chrome" },
);
const failures = [];
const check = (ok, message) => {
  console.log(`${ok ? "ok" : "FAIL"} ${message}`);
  if (!ok) failures.push(message);
};

async function open(width, height, isMobile = true) {
  const context = await browser.newContext({
    viewport: { width, height },
    hasTouch: true,
    isMobile,
    serviceWorkers: "block",
  });
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  page.on("pageerror", (error) => failures.push(`${width}x${height}: ${error.message}`));
  await page.goto(new URL("/world-map", base).href, { waitUntil: "load" });
  await page.waitForFunction(() => {
    const input = document.querySelector(".wm-search input");
    return input && Object.keys(input).some((key) => key.startsWith("__reactProps$"));
  });
  const input = await context.newCDPSession(page);
  const send = (type, points) =>
    input.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: points.map(([x, y]) => ({ x, y, id: 0, radiusX: 4, radiusY: 4, force: 0.5 })),
    });
  const rest = async () => {
    await page.waitForTimeout(120);
    await page.waitForFunction(() => {
      const svg = document.querySelector(".wm-canvas svg");
      return (
        !svg.hasAttribute("data-turning") &&
        !svg.getAnimations({ subtree: true }).some((animation) => animation.playState === "running")
      );
    });
  };
  const show = () =>
    page
      .locator(".wm-canvas svg")
      .evaluate((svg) => svg.scrollIntoView({ block: "center", behavior: "instant" }));
  const swipe = async ([x, y], dx, dy, { steps = 12, whileHeld, end = "touchEnd" } = {}) => {
    await send("touchStart", [[x, y]]);
    for (let step = 1; step <= steps; step += 1) {
      await page.waitForTimeout(16);
      await send("touchMove", [[x + (dx * step) / steps, y + (dy * step) / steps]]);
    }
    if (whileHeld) await whileHeld();
    // Standing still first: a flick would carry the dial further.
    await page.waitForTimeout(150);
    await send(end, []);
  };
  const tap = async (x, y) => {
    await send("touchStart", [[x, y]]);
    await page.waitForTimeout(30);
    await send("touchEnd", []);
  };
  await page.evaluate(() => document.fonts.ready);
  await show();
  await rest();
  return { page, rest, show, swipe, tap, close: () => context.close() };
}

const centre = (page) => page.locator(".wm-node.is-selected").getAttribute("data-node-id");
const chosen = (page, id) =>
  page.waitForFunction(
    (want) => document.querySelector(".wm-node.is-selected")?.dataset.nodeId === want,
    id,
  );

try {
  // A drag turns the dial wherever the finger starts, and chooses nothing.
  for (const [width, height] of [[320, 640], [390, 844], [667, 375]]) {
    const { page, rest, swipe, close } = await open(width, height);
    const status = page.locator(".wm-neighbor-pages [role=status]");
    const first = async () => Number(/接続 (\d+)/.exec(await status.innerText())[1]);
    const back = page.getByRole("button", { name: "前の接続", exact: true });
    for (const [name, selector] of [
      ["a disc", ".wm-node:not(.is-selected) .wm-node-disc"],
      ["a name", ".wm-node:not(.is-selected) .wm-node-label"],
      ["the centre", ".wm-node.is-selected .wm-node-disc"],
    ]) {
      const from = await page.evaluate((part) => {
        // The first one in view, away from the edges the drag runs towards.
        for (const node of document.querySelectorAll(part)) {
          const box = node.getBoundingClientRect();
          const x = box.left + box.width / 2;
          const y = box.top + box.height / 2;
          if (x > 130 && document.elementFromPoint(x, y)?.closest(".wm-node")?.contains(node))
            return [x, y];
        }
      }, selector);
      assert.ok(from, `${name} is in view at ${width}x${height}`);
      const before = await first();
      await swipe(from, -116, 0);
      await rest();
      const after = await first();
      check(after === before + 2, `${width}x${height}: a drag from ${name} turns the dial (${before} -> ${after})`);
      check((await centre(page)) === "person:yuma", `${width}x${height}: a drag from ${name} chooses nothing`);
      if (after > 1) await back.click();
      await rest();
    }
    if (width === 390) {
      // While held, the dial mounts *all* neighbours. The keyboard can only
      // move among the same records that a tap could choose at this position.
      const hub = page.locator(".wm-node.is-selected");
      const box = await hub.locator(".wm-node-disc").boundingBox();
      const before = await first();
      await swipe([box.x + box.width / 2, box.y + box.height / 2], -116, 0, { steps: 1, whileHeld: async () => {
        const turning = page.locator(".wm-canvas svg[data-turning]");
        await turning.waitFor();
        await hub.focus();
        const visible = await turning.locator(".wm-node").evaluateAll((nodes) =>
          nodes.filter((node) => node.getAttribute("visibility") !== "hidden" &&
            Number(node.getAttribute("opacity") ?? 1) >= 0.5).map((node) => node.dataset.nodeId),
        );
        assert.ok(visible.length > 2 && visible.length < await turning.locator(".wm-node").count());
        for (const [key, index] of [["End", -1], ["ArrowLeft", -2], ["Home", 0], ["ArrowRight", 1]]) {
          await page.keyboard.press(key);
          const focused = await page.evaluate(() => document.activeElement?.dataset.nodeId);
          check(focused === visible.at(index), `${key} follows a visible record on the turning dial`);
        }
      } });
      await rest();
      check(await first() === before + 2, "one coalesced drag still moves two records");
      check((await centre(page)) === "person:yuma", "keyboard movement during a drag chooses nothing");

      // End pressed during a button-initiated turn must survive the removal
      // of the old page, not just focus the last outgoing item for one frame.
      const next = page.getByRole("button", { name: "次の接続", exact: true });
      await next.click();
      await hub.focus();
      await page.keyboard.press("End");
      await rest();
      check(await page.locator(".wm-node").last().evaluate(node => node === document.activeElement),
        "End during a page turn keeps focus on the destination's last connection");
    }
    await close();
  }

  // A tap while the dial turns never picks a record that has left it.
  {
    const { page, rest, show, tap, close } = await open(390, 844);
    const wrong = [];
    for (let delay = 60; delay <= 300; delay += 40) {
      const box = await page.locator(".wm-node").nth(1).locator(".wm-node-disc").boundingBox();
      await page.evaluate(() => {
        window.wmShown = undefined;
        document.querySelector(".wm-canvas svg").addEventListener(
          "click",
          () => {
            window.wmShown = [...document.querySelectorAll(".wm-node")]
              .filter((node) => node.getAttribute("visibility") !== "hidden")
              .map((node) => node.dataset.nodeId);
          },
          { capture: true, once: true },
        );
        document.querySelector('[aria-label="次の接続"]').click();
      });
      await page.waitForTimeout(delay);
      await tap(box.x + box.width / 2 - 13, box.y + box.height / 2);
      await page.waitForTimeout(300);
      await rest();
      const id = await centre(page);
      const shown = await page.evaluate(() => window.wmShown);
      if (shown && !shown.includes(id)) wrong.push(`${delay}ms: ${id}`);
      await page.goto(new URL("/world-map", base).href, { waitUntil: "load" });
      await page.waitForTimeout(600);
      await show();
      await rest();
    }
    check(!wrong.length, `taps on a turning dial pick only what is on it ${wrong.join(", ")}`);
    await close();
  }

  // On an iPad the graph has all records at once, one to a row. A finger that
  // lands off a disc's middle still opens the row it is on.
  for (const [width, height] of [[1014, 768], [1180, 820]]) {
    const { page, rest, show, swipe, tap, close } = await open(width, height);
    const rows = await page.evaluate(() =>
      [...document.querySelectorAll(".wm-node:not(.is-selected) rect.wm-node-hit")].map(
        (rect) => rect.getBoundingClientRect().height,
      ),
    );
    check(Math.min(...rows) >= 27, `${width}x${height}: ${rows.length} rows, ${Math.min(...rows).toFixed(1)}px or taller`);
    const wrong = [];
    for (const id of ["form:saga:rock", "form:saga:diluculum", "form:saga:rexonance", "event:07:3"])
      for (const off of [-12, 12]) {
        await show();
        const at = await page.locator(`.wm-node[data-node-id="${id}"] .wm-node-disc`).boundingBox();
        assert.ok(at, `${id} is on the graph`);
        await tap(at.x + at.width / 2, at.y + at.height / 2 + off);
        const answered = await page
          .waitForFunction(
            () => document.querySelector(".wm-node.is-selected")?.dataset.nodeId !== "person:yuma",
            null,
            { timeout: 8000 },
          )
          .catch(() => null);
        if (!answered) {
          wrong.push(`${id} ${off}px -> nothing`);
          continue;
        }
        await rest();
        if ((await centre(page)) !== id) wrong.push(`${id} ${off}px -> ${await centre(page)}`);
        await page.goBack();
        await chosen(page, "person:yuma");
        await rest();
      }
    check(!wrong.length, `${width}x${height}: taps 12px off the middle open the record aimed at ${wrong.join(", ")}`);
    await show();
    const y = await page.evaluate(() => scrollY);
    await swipe([width * 0.3, height * 0.7], 0, -160);
    await page.waitForTimeout(300);
    check((await page.evaluate(() => scrollY)) > y + 60, `${width}x${height}: a finger scrolls the page past the graph`);
    await close();
  }
  // The wide graph must pan even when the finger lands on a record.
  {
    const { page, rest, show, swipe, tap, close } = await open(1512, 993, false);
    const zoomIn = page.getByRole("button", { name: "拡大", exact: true });
    await zoomIn.click();
    await page.locator('.wm-canvas svg[data-page-scroll="false"]').waitFor();
    await show();
    const plot = page.locator(".wm-canvas svg > g[transform]");
    const transform = () => plot.getAttribute("transform");
    const id = "form:saga:vinculum";
    const disc = page.locator(`.wm-node[data-node-id="${id}"] .wm-node-disc`);
    const point = () => disc.evaluate((target) => {
      const box = target.getBoundingClientRect();
      const x = box.left + box.width / 2;
      const y = box.top + box.height / 2;
      return document.elementFromPoint(x, y)?.closest(".wm-node") === target.closest(".wm-node")
        ? [x, y]
        : null;
    });
    const from = await point();
    assert.ok(from, "the record is hittable at desktop size");
    const original = await transform();
    const scrollBefore = await page.evaluate(() => scrollY);
    await swipe(from, -80, 35);
    await rest();
    const panned = await transform();
    check(panned !== original, "1512x993: a drag from a record pans the zoomed graph");
    check((await centre(page)) === "person:yuma", "1512x993: a pan does not choose its starting record");
    check((await page.evaluate(() => scrollY)) === scrollBefore, "1512x993: a zoomed graph pans without scrolling the page");

    const after = await point();
    assert.ok(after, "the record remains hittable after the pan");
    await swipe(after, 70, 0, { end: "touchCancel" });
    await rest();
    check((await transform()) === panned, "1512x993: cancellation restores the previously committed view");
    check((await centre(page)) === "person:yuma", "1512x993: cancellation does not choose a record");

    await tap(...after);
    await chosen(page, id);
    check((await centre(page)) === id, "1512x993: a tap on the record still chooses it");
    await close();
  }
} finally {
  await browser.close();
}
assert.deepEqual(failures, []);
console.log("world map touch: all checks passed");
