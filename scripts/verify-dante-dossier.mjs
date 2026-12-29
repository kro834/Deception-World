import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, webkit } from "playwright";

const outputDir = process.env.OUTPUT_DIR || tmpdir();
await mkdir(outputDir, { recursive: true });
const engineName = process.env.PW_ENGINE || "chromium";
const engine = engineName === "webkit" ? webkit : chromium;
const browser = await engine.launch(engine === chromium ? { channel: "chrome" } : {});
const base = process.env.BASE_URL || "http://localhost:8082";
const ready = (page) =>
  page.waitForFunction(
    () =>
      document.documentElement.dataset.scrollMotionReady === "true" &&
      !document.documentElement.hasAttribute("data-route-scroll-settling"),
  );
const show = (locator) =>
  locator.evaluate((node) => node.scrollIntoView({ block: "center", behavior: "instant" }));

async function verifyCharacterProfileSemantics() {
  const portraits = [
    ["dante", "ダンテ。上下とも黒い服で、片手を腰に当てて立っている。"],
    ["luna", "ルナ・アレイン。長い銀髪で、黒いマントをまとっている。"],
    ["terra", "テラ・アレイン。金髪で、肩に金色の房飾りが付いた上着を着ている。"],
    [
      "yoake-mamori",
      "夜明護尊。黒い長髪で、白いシャツに黒い上着を羽織っている。周囲に青い球体が浮かぶ。",
    ],
  ];
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    reducedMotion: "reduce",
  });
  page.setDefaultTimeout(15000);
  try {
    for (const [id, description] of portraits) {
      await page.goto(`${base}/characters/${id}`);
      await ready(page);
      const main = page.locator("main.manager-page");
      const portrait = main.locator("#dossier-profile .manager-portrait-frame img");
      assert.equal(
        await portrait.and(main.getByRole("img", { name: description, exact: true })).count(),
        1,
        `${id}: the profile portrait has its appearance as its accessible name`,
      );
      const title = main.getByRole("heading", { level: 1 });
      assert.equal(await title.count(), 1, `${id}: the profile has one level 1 heading`);
      assert.equal(await title.getAttribute("id"), "main");

      await main.getByRole("tab", { name: "人物資料", exact: true }).click();
      const chapter = main.locator("#character-section-01");
      const chapterTitle = chapter.getByRole("heading", { level: 2 });
      await chapterTitle.waitFor({ state: "visible" });
      assert.equal(await chapterTitle.getAttribute("id"), "character-section-title-01");
      assert.equal(await chapter.getAttribute("aria-labelledby"), "character-section-title-01");
      assert.equal(await title.count(), 1, `${id}: the file title stays exposed on the chapter tab`);
      assert.equal(await title.getAttribute("id"), "main");
      console.log(`${engineName} 390: ${id} portrait and heading levels passed`);
    }
  } finally {
    await page.close();
  }
}

async function verifyQuoteClearance() {
  const page = await browser.newPage({
    viewport: { width: 320, height: 720 },
    hasTouch: true,
    reducedMotion: "reduce",
  });
  const preferred = { x: 0.75, y: 0.5 };
  try {
    await page.addInitScript((position) => {
      localStorage.setItem("deception-world:zeus-button-position", JSON.stringify(position));
    }, preferred);
    await page.goto(`${base}/characters/dante`);
    await ready(page);
    await page.locator(".zeus-button").waitFor({ state: "visible" });
    await page.evaluate(() => document.fonts.ready);
    const scrollTarget = await page.evaluate((position) => {
      const button = document.querySelector(".zeus-button");
      const x = innerWidth * position.x;
      const y = innerHeight * position.y;
      const range = document.createRange();
      for (const quote of document.querySelectorAll("#dossier-profile .manager-quotes q")) {
        range.selectNodeContents(quote);
        for (const line of range.getClientRects()) {
          if (line.width === 0 || line.left >= x || line.right <= x - button.offsetWidth / 2) continue;
          const top = Math.round(scrollY + line.top + line.height / 2 - y);
          if (top > 20) return top;
        }
      }
      return null;
    }, preferred);
    assert.ok(scrollTarget !== null, "a real quote must reach the preferred button position");
    await page.evaluate((top) => window.scrollTo({ top, behavior: "instant" }), scrollTarget);
    await page.waitForFunction((position) => {
      const button = document.querySelector(".zeus-button");
      if (!button || button.dataset.scrolling || button.dataset.relocating) return false;
      const actual = button.getBoundingClientRect();
      const x = innerWidth * position.x;
      const y = innerHeight * position.y;
      const preferredBox = {
        left: x - actual.width / 2,
        right: x + actual.width / 2,
        top: y - actual.height / 2,
        bottom: y + actual.height / 2,
      };
      const overlaps = (box, line) =>
        line.width > 0 && line.height > 0 &&
        box.left < line.right && box.right > line.left &&
        box.top < line.bottom && box.bottom > line.top;
      const range = document.createRange();
      const lines = Array.from(
        document.querySelectorAll("#dossier-profile .manager-quotes q"),
        (quote) => {
          range.selectNodeContents(quote);
          return Array.from(range.getClientRects());
        },
      ).flat();
      return (
        actual.width > 0 &&
        lines.some((line) => overlaps(preferredBox, line)) &&
        lines.every((line) => !overlaps(actual, line))
      );
    }, preferred, { timeout: 5000, polling: 50 });
    assert.deepEqual(
      await page.evaluate(() => JSON.parse(localStorage.getItem("deception-world:zeus-button-position"))),
      preferred,
      "moving away from a quote must preserve the user's saved position",
    );
    console.log(`${engineName} 320: the floating button clears quote text`);
  } finally {
    await page.close();
  }
}

try {
  const { verifyCharacterDossierTextZoom } = await import("./character-dossier-text-zoom.mjs");
  await verifyCharacterDossierTextZoom(browser, base);
  await verifyCharacterProfileSemantics();
  await verifyQuoteClearance();
  for (const viewport of [
    { width: 320, height: 740 },
    { width: 390, height: 844 },
    { width: 1024, height: 768 },
    { width: 1280, height: 960 },
    { width: 1440, height: 900 },
  ]) {
    const page = await browser.newPage({ viewport, hasTouch: true });
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`${base}/characters/dante`);
    await ready(page);
    assert.match(await page.title(), /ダンテ/);
    assert.equal(await page.locator("h1 .manager-display-name").textContent(), "ダンテ／ヴァルグ");
    await page.getByRole("tab", { name: "人物資料", exact: true }).click();
    assert.equal(await page.locator('[aria-label="ヴァルグの人物録"] > div').count(), 11);
    const collapsedIndex = page.locator(".dossier-chapter-index:not([open]) > summary");
    if (await collapsedIndex.count()) await collapsedIndex.click();
    const contents = page.getByRole("navigation", { name: "人物資料の章" });
    for (const name of ["原圧", "界外実体", "重勢", "不退", "深紅冠", "重相復元", "存在捕食", "認知追跡"]) {
      await contents.getByRole("link", { name: new RegExp(name) }).click();
      const heading = page.getByRole("heading", { name, exact: true });
      await heading.waitFor({ state: "visible" });
      assert.equal(await heading.count(), 1);
    }
    assert.equal(await page.locator(".manager-copy-section").count(), 20);
    assert.equal(await page.locator('#character-section-17 .character-chapter-next').getAttribute("href"), "#character-section-18");
    for (const [current, next] of [["18", "19"], ["19", "20"]]) {
      assert.equal(await page.locator(`#character-section-${current} .character-chapter-next`).getAttribute("href"), `#character-section-${next}`);
    }
    await contents.getByRole("link", { name: /満腹のヴァルグ/ }).click();
    const sated = page.locator("#character-section-18 .varg-portrait img");
    await sated.scrollIntoViewIfNeeded();
    await sated.evaluate((image) => image.decode());
    assert.ok(await sated.evaluate((image) => image.naturalWidth > 0 && image.currentSrc.includes("character-varg-sated-20261205")));
    assert.ok(await sated.evaluate((image) => {
      const rect = image.getBoundingClientRect();
      return rect.width > 0 && rect.width <= 640.5 && Math.abs(rect.width / rect.height - 1086 / 1448) < 0.01;
    }), "sated portrait must retain its aspect ratio within the 640px limit");
    assert.equal(await page.locator('#character-section-18 .varg-portrait a[href="/character-varg-sated-20261205-original.webp"]').count(), 1);
    await contents.getByRole("link", { name: /第二の犬・ヴァルグ/ }).click();
    const varg = page.locator("#character-section-04 .varg-portrait img");
    await show(varg);
    await varg.evaluate((img) => img.decode());
    // Width-descriptor srcsets report density-corrected naturalWidth, not file pixels.
    assert.ok(await varg.evaluate((img) => img.naturalWidth > 0 && img.currentSrc.includes("character-varg-20261021")));
    assert.equal(await varg.evaluate((img) => getComputedStyle(img).objectFit), "contain");
    await page.screenshot({ path: join(outputDir, `varg-${engineName}-${viewport.width}.png`) });
    await page.waitForFunction(
      () => getComputedStyle(document.querySelector(".dante-entry-glitch")).opacity === "0",
    );
    assert.equal(
      await page
        .locator(".dante-entry-glitch")
        .evaluate((node) => getComputedStyle(node).pointerEvents),
      "none",
    );
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      "page horizontal overflow",
    );
    await page.screenshot({
      path: join(outputDir, `dante-${engineName}-${viewport.width}.png`),
    });
    const portrait = page.locator(".manager-portrait-frame img");
    assert.ok(await portrait.evaluate((image) => image.complete && image.naturalWidth > 0));
    const forms = page.locator('#character-section-20 a[href="#form-records"]');
    await show(forms);
    await forms.click();
    for (const [index, name] of ["ポラリス", "エニグマ"].entries()) {
      const open = page.getByRole("button", {
        name: new RegExp(`仮面ライダールーラー・${name}モードをピックアップ`),
      });
      await show(open);
      await open.locator(".ios-slide-open-thumb").tap();
      const dialog = page.locator("dialog[open]");
      await dialog.waitFor({ state: "visible" });
      assert.match(await dialog.textContent(), index ? /0.016秒／100m/ : /0.008秒／100m/);
      await dialog.locator(".form-pickup-layout img").evaluate((image) => image.decode());
      await page.screenshot({
        path: join(outputDir, `dante-${engineName}-${viewport.width}-${index}.png`),
      });
      // Zeus is a viewport-fixed portal inside the top-layer dialog; measure
      // the content panel rather than including that floating control.
      const dimensions = await dialog.locator(".form-pickup-panel").evaluate((node) => ({
        width: node.clientWidth,
        scroll: node.scrollWidth,
      }));
      assert.ok(
        dimensions.scroll <= dimensions.width + 1,
        `dialog horizontal overflow: ${JSON.stringify(dimensions)}`,
      );
      await dialog.getByRole("button", { name: "閉じる", exact: true }).click();
      await dialog.waitFor({ state: "hidden" });
    }
    for (const selector of [".manager-back", '.dossier-index-return[href="/world#manager-archive-dogs"]']) {
      const back = page.locator(selector);
      await show(back);
      await back.click();
      await page.waitForURL("**/world#manager-archive-dogs");
      await ready(page);
      await page.waitForFunction(
        () => document.querySelector("#manager-tab-3")?.getAttribute("aria-selected") === "true",
      );
      assert.deepEqual(await page.locator('.manager-archive-tabs button b').allTextContents(), ["六詠", "管理外", "その他", "犬"]);
      await page.locator('#manager-tab-2').click();
      await page.locator('#manager-panel-2').waitFor();
      assert.equal(await page.locator('#manager-panel-2 a[href="/characters/terra"]').count(), 1);
      assert.equal(await page.locator('#manager-panel-2 a[href="/characters/dante"]').count(), 0);
      await page.locator('#manager-tab-3').click();
      await page.locator('#manager-panel-3').waitFor();
      const entry = page.getByRole("link", { name: "第二の犬 ダンテ／ヴァルグの人物資料を開く", exact: true });
      await show(entry);
      await entry.locator("img").evaluate((img) => img.decode());
      assert.ok(await entry.locator("img").evaluate((img) => img.currentSrc.includes("character-varg-20261021")));
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "four-tab archive horizontal overflow");
      await page.screenshot({
        path: join(outputDir, `dogs-fourth-${engineName}-${viewport.width}.png`),
      });
      await entry.click();
      await page.waitForURL("**/characters/dante#character-section-04");
      await ready(page);
    }
    await page.emulateMedia({ reducedMotion: "reduce" });
    assert.equal(
      await page.locator(".dante-entry-glitch").evaluate((node) => getComputedStyle(node).display),
      "none",
    );
    assert.deepEqual(errors, []);
    console.log(
      `${engineName} ${viewport.width}: portrait, modes, navigation, overflow, reduced motion passed`,
    );
    await page.close();
  }
} finally {
  await browser.close();
}
