// Cold entry, shareable works URL and the open rider wall use real navigation.
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";

// The eight riders stand open: nothing to unfold, one target each, side by side.
const RIDERS = {
  saga: "サーガ",
  realm: "レルム",
  lore: "ローア",
  vandal: "ヴァンダール",
  leddic: "レディック",
  argenome: "アルゲノム",
  "over-zeztz": "オーバーゼッツ",
  cipher: "サイファー",
};
async function checkRiders(page) {
  const wall = page.getByRole("navigation", { name: "ライダーショートカット" });
  await wall.scrollIntoViewIfNeeded();
  for (const [id, name] of Object.entries(RIDERS)) {
    const rider = wall.getByRole("link", { name, exact: true });
    assert.equal(await rider.getAttribute("href"), `/riders/${id}`);
    assert.ok(await rider.isVisible(), `${name} is visible without opening anything`);
  }
  assert.equal(
    await wall.getByRole("link", { name: "すべて見る", exact: true }).getAttribute("href"),
    "/riders",
  );
  const faults = await wall.evaluate((nav) => {
    const boxes = [...nav.querySelectorAll("a")].map((a) => {
      const x = a.offsetLeft, y = a.offsetTop;
      return { name: a.textContent, x, y, right: x + a.offsetWidth, bottom: y + a.offsetHeight };
    });
    const out = boxes
      .filter((b) => b.right - b.x < 44 || b.bottom - b.y < 44 || b.right > innerWidth + 1)
      .map((b) => `${b.name}: target`);
    boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => {
      if (Math.min(a.right, b.right) - Math.max(a.x, b.x) > 0 &&
          Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y) > 0) out.push(`${a.name} over ${b.name}`);
    }));
    return out;
  });
  assert.deepEqual(faults, [], "each rider has its own full-size place");
}

async function checkDirectory(page) {
  await checkRiders(page);
  const footer = page.locator(".command-deck-footer");
  const rows = await footer.locator("a").evaluateAll((links) => {
    const counts = new Map();
    for (const link of links) {
      const rect = link.getBoundingClientRect();
      if (rect.height < 44) throw new Error("資料リンクの高さが44px未満");
      const y = Math.round(rect.top);
      counts.set(y, (counts.get(y) || 0) + 1);
    }
    return [...counts.values()];
  });
  assert.deepEqual(rows, [2, 2], "four resource links form two complete rows on a phone");

  await page.setViewportSize({ width: 320, height: 568 });
  const header = await page.locator(".command-deck-header").evaluate((el) => ({
    height: el.offsetHeight,
    targets: [...el.querySelectorAll("nav a")].map((a) => [a.offsetWidth, a.offsetHeight]),
  }));
  assert.ok(header.height <= 72, `320px header wraps to ${header.height}px`);
  assert.ok(header.targets.every(([w, h]) => w >= 44 && h >= 44));

  await page.setViewportSize({ width: 1440, height: 900 });
  await checkRiders(page);
  await page.setViewportSize({ width: 390, height: 844 });
}

const base = process.env.BASE_URL || "http://127.0.0.1:8082";
for (const engine of (process.env.ENGINES || "chromium,webkit").split(",")) {
  const browser =
    engine === "webkit" ? await webkit.launch() : await chromium.launch({ channel: "chrome" });
  try {
    for (const javascript of [true, false]) {
      const context = await browser.newContext({
        viewport: { width: 390, height: 844 },
        javaScriptEnabled: javascript,
      });
      try {
        await context.route(
          /^https:\/\/(?:fonts\.(?:googleapis|gstatic)\.com|grok\.com)\//,
          (route) => route.abort(),
        );
        const page = await context.newPage();
        const errors = [];
        page.on("pageerror", (error) => errors.push(error.message));
        await page.goto(base, { waitUntil: "domcontentloaded" });
        if (javascript) {
          await page.locator('.command-deck[data-scene="world"]').waitFor();
        }
        await page.goto(new URL("/?opening=1", base).href, { waitUntil: "domcontentloaded" });
        const index = page.getByRole("link", { name: "作品を選ぶ", exact: true });
        assert.equal(await index.getAttribute("href"), "/?view=works");
        if (javascript) {
          // Activation during playback must never become a synthetic SKIP or ENTER.
          await page.locator(".cine-stage.is-playing").waitFor();
          await index.press("Enter");
        } else {
          await index.click();
        }
        await page.waitForURL("**/?view=works");
        if (javascript) {
          await page.locator('.command-deck-scene-buttons[role="tablist"]').waitFor();
          await checkDirectory(page);
          await page.reload({ waitUntil: "domcontentloaded" });
          await page.locator('.command-deck-scene-buttons[role="tablist"]').waitFor();
          const rider = page.locator('#command-deck-riders a[href="/riders/saga"]');
          await rider.press("Enter");
          await page.waitForURL("**/riders/saga");
          await page.locator("html:not([data-loading])").waitFor();
          await page.goBack();
          await page.waitForFunction(() =>
            document.activeElement?.matches('#command-deck-riders a[href="/riders/saga"]')
          );
          await page.goBack();
          await page.locator(".cine-stage").waitFor();
          await page.goForward();
          await page.locator(".command-deck").waitFor();
          assert.equal(await page.locator(".cine-stage").count(), 0);
        } else {
          for (const path of ["/world", "/dream-chapter", "/final-stage", "/riders/saga"]) {
            assert.ok(
              await page.locator(`a[href="${path}"]:visible`).count(),
              `no-script door ${path}`,
            );
          }
          await page.locator('a[href="/dream-chapter"]:visible').first().press("Enter");
          await page.waitForURL("**/dream-chapter");
        }
        assert.deepEqual(errors, []);
        console.log(
          engine,
          javascript
            ? "early keyboard entry, riders, reload and history passed"
            : "scriptless entry to Dream passed",
        );
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
}
