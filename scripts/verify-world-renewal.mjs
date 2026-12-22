// BASE_URL=http://127.0.0.1:8195 node scripts/verify-world-renewal.mjs
// Browser smoke test for deterministic frames, graph layout, navigation and settings.
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
const base = process.env.BASE_URL || "http://127.0.0.1:8194";

async function verifyCompactMap(page) {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto(base + "/world-map?node=person:yuma");
  const svg = page.locator('.wm-canvas[data-compact="true"] svg');
  await svg.waitFor();
  // Browser and assistive shortcuts do not navigate the graph.
  const selected = svg.locator('.wm-node[aria-pressed="true"]');
  await selected.focus();
  await page.keyboard.press("Control+End");
  assert.ok(await selected.evaluate((node) => document.activeElement === node));
  await page.keyboard.press("Shift+ArrowRight");
  assert.ok(await selected.evaluate((node) => document.activeElement === node));
  await page.keyboard.press("End");
  assert.ok(await svg.locator(".wm-node").last().evaluate((node) => document.activeElement === node));
  const total = await page.locator(".wm-detail li").count();
  const next = page.getByRole("button", { name: "次の接続", exact: true });
  assert.ok(total > 7, "the selected record exercises multiple graph pages");
  // The dial holds seven records (2026-12-17). Its last turn is full too, so it
  // can repeat some: each page must show exactly the records its status names.
  const seen = new Set();
  const order = [];
  for (let start = 0; seen.size < total; start = Math.min(start + 7, total - 7)) {
    await page
      .getByRole("status", { name: "" })
      .filter({ hasText: `接続 ${start + 1}–${start + 7} / ${total}` })
      .waitFor();
    const points = await svg.locator(".wm-node:not(.is-selected)").evaluateAll((nodes) =>
      nodes.map((node) => {
        const text = node.querySelector("text");
        const bounds = text.getBoundingClientRect(),
          plot = node.ownerSVGElement.getBoundingClientRect();
        return {
          id: node.dataset.nodeId,
          title: node.getAttribute("aria-label").split("、")[0],
          label: text.textContent,
          lines: Array.from(text.children, (span) => span.textContent),
          font: parseFloat(getComputedStyle(text).fontSize) * text.getScreenCTM().a,
          fits:
            bounds.left >= plot.left - 1 &&
            bounds.right <= plot.right + 1 &&
            bounds.top >= plot.top - 1 &&
            bounds.bottom <= plot.bottom + 1,
        };
      }),
    );
    assert.equal(points.length, 7);
    for (const [index, point] of points.entries()) {
      assert.equal(point.label, point.title, `complete form or record name: ${point.title}`);
      if (point.title.includes("エクスプリームサーガ"))
        assert.ok(
          point.lines.some((line) => line.includes("サーガ")),
          point.lines.join(" / "),
        );
      assert.ok(point.fits && point.font >= 12, `readable at 320px: ${point.title}`);
      if (start + index < order.length) assert.equal(point.id, order[start + index]);
      else {
        assert.ok(!seen.has(point.id), point.id);
        order.push(point.id);
      }
      seen.add(point.id);
    }
    if (seen.size < total) await next.click();
  }
  assert.equal(seen.size, total);
  assert.ok(await next.isDisabled());
  await page.getByRole("button", { name: "接続一覧", exact: true }).click();
  const entry = page.locator(".wm-index-grid button").last();
  await entry.click();
  await page.waitForFunction(() => document.activeElement?.id === "wm-selected-record");
  await page.getByRole("button", { name: "資料一覧へ戻る" }).click();
  assert.ok(await entry.evaluate((element) => document.activeElement === element));
}

const browser = await chromium.launch({ channel: process.env.PW_BROWSER_CHANNEL || "chrome" });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  for (const rider of ["rexonance", "far-from", "illusionculum", "meta-unitas"]) {
    await page.goto(`${base}/transformation-lab?rider=${rider}&at=0.7`);
    await page.waitForFunction(
      () => document.querySelector(".lab-engine")?.dataset.rznDrawnAt === "0.7",
      null,
      { timeout: 60000 },
    );
    // The visitor sees the stage, not .rzn-canvas: with WebGL the skin owns the
    // armour and .rzn-canvas stays opacity 0 after its first draw. Compare the
    // stage's centre (where the figure stands) as the browser paints it.
    const stage = page.locator(".lab-engine");
    const frame = async () => {
      await stage.scrollIntoViewIfNeeded();
      const box = await stage.boundingBox();
      const png = await page.screenshot({
        clip: {
          x: box.x + box.width * 0.3,
          y: box.y + box.height * 0.05,
          width: box.width * 0.4,
          height: box.height * 0.85,
        },
        animations: "disabled",
      });
      return png.toString("base64");
    };
    await page.waitForTimeout(700);
    const original = await frame();
    await page.getByRole("slider", { name: "変身の進行" }).fill("0.3");
    await page.waitForFunction(
      () => document.querySelector(".lab-engine")?.dataset.rznDrawnAt === "0.3",
    );
    await page.getByRole("slider", { name: "変身の進行" }).fill("0.7");
    await page.waitForFunction(
      () => document.querySelector(".lab-engine")?.dataset.rznDrawnAt === "0.7",
    );
    await page.waitForTimeout(700);
    assert.ok((await frame()) === original, `${rider}: frame differs after reversing`);
  }
  await page.goto(`${base}/world-map`);
  await page.waitForTimeout(1500);
  const drawnOverlaps = (svg) => {
    // Measure what is drawn: the invisible .wm-node-hit circle (44px tap target, 11-30) is left out.
    const drawnRect = (node) => {
      const rects = [...node.children]
        .filter((child) => !child.classList.contains("wm-node-hit"))
        .map((child) => child.getBoundingClientRect())
        .filter((r) => r.width || r.height);
      if (!rects.length) return node.getBoundingClientRect();
      return {
        left: Math.min(...rects.map((r) => r.left)),
        right: Math.max(...rects.map((r) => r.right)),
        top: Math.min(...rects.map((r) => r.top)),
        bottom: Math.max(...rects.map((r) => r.bottom)),
      };
    };
    const nodes = [...svg.querySelectorAll(".wm-node")].map((node) => ({
      name: node.getAttribute("aria-label"),
      rect: drawnRect(node),
    }));
    const result = [];
    for (let i = 0; i < nodes.length; i++)
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i].rect,
          b = nodes[j].rect;
        if (a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top)
          result.push([nodes[i].name, nodes[j].name]);
      }
    return result;
  };
  const overlaps = await page.locator(".wm-canvas svg").evaluate(drawnOverlaps);
  assert.deepEqual(overlaps, [], "default graph labels overlap");
  // A row is its own record's from end to end, even where the curved orbit
  // brings another row's disc closer (2026-12-17).
  const row = page.locator('.wm-node[data-node-id="form:saga:multi"]');
  await row.locator("rect").evaluate((rect) => rect.scrollIntoView({ block: "center", behavior: "instant" }));
  const far = await row.locator("rect").evaluate((rect) => {
    const box = rect.getBoundingClientRect();
    return { x: box.left + 3, y: box.bottom - 1.5 };
  });
  await page.mouse.click(far.x, far.y);
  await page.waitForFunction(() => document.querySelector(".wm-node.is-selected")?.dataset.nodeId !== "person:yuma");
  assert.equal(await page.locator(".wm-node.is-selected").getAttribute("data-node-id"), "form:saga:multi");
  const centred = (id) =>
    page.waitForFunction((want) => document.querySelector(".wm-node.is-selected")?.dataset.nodeId === want, id);
  const moving = () =>
    page.locator(".wm-canvas svg").evaluate((svg) =>
      svg.getAnimations({ subtree: true }).map((a) => a.transitionProperty ?? "flight"));
  await page.goBack();
  await centred("person:yuma");
  // The press feedback must not ease a record's place under its own flight.
  assert.ok(!(await moving()).includes("transform"), "a pressed record slides under its flight");
  // Let the press and the hover settle, then fly there and back without them.
  await page.mouse.move(2, 2);
  await page.waitForTimeout(1500);
  await page.goForward();
  await centred("form:saga:multi");
  await page.goBack();
  // The flight back is still under way here: a new size must land it.
  await centred("person:yuma");
  assert.ok((await moving()).includes("flight"), "the graph flies back");
  await page.setViewportSize({ width: 1014, height: 768 });
  const edgeLabels = page.locator(".wm-canvas[data-compact=false] svg");
  await page.waitForFunction(() => {
    const label = document.querySelector(".wm-canvas[data-compact=false] .wm-node:not(.is-selected) text");
    const matrix = label?.getScreenCTM();
    if (!matrix) return false;
    // Wait for the label placement to use the new SVG dimensions.
    return Math.abs(parseFloat(getComputedStyle(label).fontSize) * matrix.a - 12.25) < 0.1;
  });
  const clipped = await edgeLabels.evaluate((svg) => {
    const bounds = svg.getBoundingClientRect();
    return Array.from(svg.querySelectorAll(".wm-node text")).flatMap((label) => {
      const text = label.getBoundingClientRect();
      return text.left < bounds.left - 1 || text.right > bounds.right + 1 ||
        text.top < bounds.top - 1 || text.bottom > bounds.bottom + 1
        ? [label.closest(".wm-node")?.getAttribute("aria-label")]
        : [];
    });
  });
  assert.deepEqual(clipped, [], "world-map labels must not clip at the narrow desktop breakpoint");
  assert.deepEqual(await edgeLabels.evaluate(drawnOverlaps), [], "narrow desktop record names stay distinct");
  await page.setViewportSize({ width: 667, height: 375 });
  const sideways = page.locator('.wm-canvas[data-compact="true"] svg');
  await sideways.waitFor();
  assert.deepEqual(await sideways.evaluate(drawnOverlaps), [], "landscape phone labels stay distinct");
  assert.ok(await sideways.evaluate((svg) => {
    const bounds = svg.getBoundingClientRect();
    return [...svg.querySelectorAll(".wm-node text")].every((label) => {
      const box = label.getBoundingClientRect();
      return box.top >= bounds.top - 1 && box.bottom <= bounds.bottom + 1;
    });
  }), "landscape phone labels fit above the bottom edge");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${base}/world-map?source=${encodeURIComponent("/managers/zeus")}`);
  await page.waitForTimeout(1500);
  assert.equal(await page.locator("aside.wm-detail h2").innerText(), "ゼウス");
  await page.getByRole("button", { name: "人物 ベル・アレイン" }).click();
  await page.waitForTimeout(300);
  assert.equal(await page.locator("aside.wm-detail h2").innerText(), "ベル・アレイン");
  await page.reload();
  await page.waitForTimeout(500);
  assert.equal(await page.locator("aside.wm-detail h2").innerText(), "ベル・アレイン");
  await page.getByRole("button", { name: "メニューを開く" }).click();
  const menu = page.getByRole("dialog", { name: "サイトメニュー" });
  await menu
    .getByRole("link", { name: /世界関係図/ })
    .first()
    .waitFor();
  assert.ok(await menu.getByRole("link", { name: /世界関係図/ }).count());
  // A map record opens the menu on ページ内. The two cross-site destinations
  // are in 資料. Check their visible links there, including the destinations.
  await menu.getByRole("tab", { name: "資料", exact: true }).click();
  for (const [name, path] of [
    ["世界関係図", "/world-map"],
    ["変身・フォーム研究室", "/transformation-lab"],
  ]) {
    const destination = menu.getByRole("link", { name, exact: true });
    await destination.waitFor({ state: "visible" });
    assert.equal(new URL(await destination.getAttribute("href"), base).pathname, path);
  }
  assert.ok(await menu.getByRole("link", { name: /変身・フォーム研究室/ }).count());
  // The menu is the orbit dial (11-23): each region shows only its own group, and the
  // quality control lives in the 設定 region. A visitor turns the dial to it.
  await menu.getByRole("tab", { name: "設定", exact: true }).click();
  await menu.getByRole("button", { name: "軽量", exact: true }).click();
  await page.waitForTimeout(1500);
  assert.equal(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem("deception-world:render-quality:v1") || "{}").quality,
    ),
    "lightweight",
  );
  assert.equal(await page.evaluate(() => document.documentElement.dataset.worldEffects), "economy");
  // Modified shortcuts leave the selection alone, plain End moves it.
  const labKeys = await browser.newPage({ viewport: { width: 320, height: 700 }, reducedMotion: "reduce" });
  await labKeys.goto(new URL("/transformation-lab", base).href);
  await labKeys.locator("details").first().evaluate((node) => { node.open = true; });
  const chipRail = labKeys.locator(".lab-chips").first();
  const chosen = chipRail.locator('button[aria-pressed="true"]');
  const initial = await chosen.innerText();
  await chosen.focus();
  await labKeys.keyboard.press("Control+End");
  assert.equal(await chipRail.locator('button[aria-pressed="true"]').innerText(), initial);
  await labKeys.keyboard.press("Shift+ArrowRight");
  assert.equal(await chipRail.locator('button[aria-pressed="true"]').innerText(), initial);
  await labKeys.keyboard.press("End");
  assert.equal(await chipRail.locator('button[aria-pressed="true"]').innerText(),
    await chipRail.locator("button").last().innerText());
  await labKeys.close();

  const reduced = await browser.newPage({
    reducedMotion: "reduce",
    viewport: { width: 390, height: 844 },
  });
  await reduced.goto(`${base}/transformation-lab?rider=far-from&form=ultra`);
  await reduced.locator(".lab-static").waitFor({ timeout: 30000 });
  assert.ok(
    await reduced
      .locator(".lab-static")
      .evaluate((image) => image.complete && image.naturalWidth > 0),
  );
  await reduced.close();
  await verifyCompactMap(page);
  assert.deepEqual(errors, [], "browser page errors");
  console.log(
    "Chrome: 4 deterministic frames, graph, source navigation, menu, quality and reduced motion passed",
  );
} finally {
  await browser.close();
}
const webkitBrowser = await webkit.launch();
try {
  const page = await webkitBrowser.newPage({
    viewport: { width: 768, height: 1024 },
    isMobile: true,
    hasTouch: true,
  });
  await verifyCompactMap(page);
  for (const route of ["/world-map", "/transformation-lab"]) {
    await page.goto(base + route);
    await page.waitForTimeout(1000);
    for (const [width, height] of [
      [768, 1024],
      [1024, 768],
      [768, 1024],
    ]) {
      await page.setViewportSize({ width, height });
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth),
        width,
        `${route}: horizontal overflow at ${width}`,
      );
    }
  }
  await page.setViewportSize({ width: 844, height: 390 });
  for (const route of ["/world-map", "/transformation-lab"]) {
    await page.goto(base + route);
    await page.waitForTimeout(1500);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 844);
    await page.getByRole("button", { name: "メニューを開く" }).click();
    await page.getByRole("button", { name: "メニューを閉じる" }).click();
    if (route === "/world-map") {
      await page.getByRole("button", { name: "拡大", exact: true }).click();
      assert.ok(await page.getByRole("status").filter({ hasText: "115%" }).count());
    } else {
      const slider = page.getByRole("slider", { name: "変身の進行" });
      await slider.fill("0.5");
      assert.equal(await slider.inputValue(), "0.5");
      await page.getByRole("button", { name: "完成", exact: true }).click();
      assert.equal(await slider.inputValue(), "1");
    }
  }
  console.log("WebKit: iPad portrait, landscape and return passed");
} finally {
  await webkitBrowser.close();
}
