// BASE_URL=http://127.0.0.1:8586 BROWSER=chrome|webkit node scripts/verify-dream-quote-navigation.mjs
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { checkedUrl } from "./browser-guard.mjs";
const base = checkedUrl(process.env.BASE_URL ?? "http://127.0.0.1:8586");
const browser =
  process.env.BROWSER === "webkit"
    ? await webkit.launch()
    : await chromium.launch({ channel: process.env.PW_BROWSER_CHANNEL || "chrome" });
try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    reducedMotion: "reduce",
  });
  await page.goto(new URL("/dream-chapter", base).href, { waitUntil: "domcontentloaded" });
  // Use rendered text nodes (the site's phrase typography wraps them at runtime).
  // Select across two nodes so restoring just the paragraph's first Text cannot pass.
  async function saveExcerpt(paragraph) {
    await paragraph.locator("dw-u").first().waitFor({ state: "attached" });
    const excerpt = await paragraph.evaluate((el) => {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      const a = walker.nextNode(),
        b = walker.nextNode();
      if (!a?.textContent || !b?.textContent) throw new Error("expected split source text");
      const range = document.createRange();
      range.setStart(a, Math.max(0, a.length - 3));
      range.setEnd(b, Math.min(4, b.length));
      const s = window.getSelection();
      s.removeAllRanges();
      s.addRange(range);
      return s.toString();
    });
    await page.getByRole("button", { name: "選択した一節を保存" }).click();
    await page.getByRole("link", { name: "引用と思索を開く" }).click();
    await page.locator(".dream-reading-room[open]").waitFor({ state: "hidden" });
    return excerpt;
  }
  const roomEntry = page.locator(".dream-reading-entry button");
  await roomEntry.click();
  await page.getByRole("button", { name: "シエルの人物原画を開く" }).click();
  const personSource = page.locator("#dream-room-ciel-overview-1");
  const person = await saveExcerpt(personSource);
  const quoteButton = (text) =>
    page
      .locator(".dream-research-ledger .dream-research-quote-card")
      .filter({ has: page.getByText(text, { exact: true }) })
      .getByRole("button", { name: "出典の引用箇所へ戻る" });
  const sourceButton = quoteButton(person);
  await sourceButton.focus();
  await page.keyboard.press("Enter");
  await page.waitForFunction(
    (text) =>
      document.activeElement?.id === "dream-room-ciel-overview-1" &&
      getSelection().toString() === text,
    person,
    { timeout: 6500 },
  );
  await page.getByRole("button", { name: "読書室を閉じる", exact: true }).click();
  assert.equal(
    await sourceButton.evaluate((e) => document.activeElement === e),
    true,
    "restore exact quote opener",
  );
  // Both contexts use the same selection logic, including a closed CASE details.
  const story = page.locator("#dream-case-0");
  if ((await story.getAttribute("open")) === null) await story.locator(":scope > summary").click();
  const chapter = await saveExcerpt(page.locator("#dream-case-0-paragraph-1"));
  if ((await story.getAttribute("open")) !== null) await story.locator(":scope > summary").click();
  await quoteButton(chapter).click();
  await page.waitForFunction(
    (text) =>
      document.activeElement?.id === "dream-case-0-paragraph-1" &&
      getSelection().toString() === text,
    chapter,
    { timeout: 6500 },
  );
  assert.notEqual(await story.getAttribute("open"), null, "return unfolded source CASE");
  console.log(
    JSON.stringify({
      ok: true,
      browser: browser.version(),
      chapter,
      person,
      restoredExactOpener: true,
    }),
  );
} finally {
  await browser.close();
}
