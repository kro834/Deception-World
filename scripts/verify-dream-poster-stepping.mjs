// BASE_URL=http://127.0.0.1:8586 BROWSER=chrome|webkit node scripts/verify-dream-poster-stepping.mjs
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { checkedUrl } from "./browser-guard.mjs";
import { DREAM_POSTERS } from "../src/components/dream-chapter/dream-chapter-data.ts";
import { DREAM_PROGRAMME_PRINTS, posterImage } from "../src/lib/thumbnail-images.ts";
const origin = checkedUrl(process.env.BASE_URL ?? "http://127.0.0.1:8586");
const source = DREAM_POSTERS[1].src;
const candidates = [
  source,
  posterImage(source).src,
  ...DREAM_PROGRAMME_PRINTS[source].variants.map((x) => x.path),
].filter(Boolean);
const browser =
  process.env.BROWSER === "webkit"
    ? await webkit.launch()
    : await chromium.launch({ channel: process.env.PW_BROWSER_CHANNEL || "chrome" });
try {
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    reducedMotion: "reduce",
  });
  await p.addInitScript((paths) => {
    const original = HTMLImageElement.prototype.decode;
    HTMLImageElement.prototype.decode = async function () {
      await original.call(this);
      const gate = window.__dreamStepGate;
      if (
        gate &&
        !this.isConnected &&
        [this.src, this.currentSrc].some((src) => src && paths.includes(new URL(src).pathname))
      ) {
        gate.hits++;
        await gate.promise;
      }
    };
  }, candidates);
  const gate = () =>
    p.evaluate(() => {
      let done;
      const promise = new Promise((resolve) => {
        done = resolve;
      });
      window.__dreamStepGate = { promise, done, hits: 0 };
    });
  const held = () =>
    p.waitForFunction(() => window.__dreamStepGate?.hits > 0, undefined, { timeout: 6000 });
  const release = () =>
    p.evaluate(() => {
      window.__dreamStepGate.done();
      window.__dreamStepGate = null;
    });
  await p.goto(new URL("/dream-chapter", origin).href, { waitUntil: "domcontentloaded" });
  await p.waitForFunction(() => document.querySelector(".dream-screening-trigger:not(:disabled)"));
  const outerNext = p.getByRole("button", { name: "次のポスターを表示", exact: true }),
    outerPrev = p.getByRole("button", { name: "前のポスターを表示", exact: true });
  const outerTab = (i) => p.locator(`#dream-poster-tab-${i}`);
  const selectedTab = (i) =>
    p.waitForFunction(
      (i) =>
        document.querySelector(`#dream-poster-tab-${i}`)?.getAttribute("aria-selected") ===
          "true" && document.querySelector(".dream-poster-current img")?.naturalWidth > 0,
      i,
      { timeout: 6000 },
    );
  await gate();
  await outerNext.click();
  await held();
  assert.equal(
    await outerTab(0).getAttribute("aria-selected"),
    "true",
    "retain decoded old poster",
  );
  await outerNext.click();
  await selectedTab(2);
  await release();
  await outerTab(0).click();
  await selectedTab(0);
  await gate();
  await outerNext.click();
  await held();
  await outerPrev.click();
  await release();
  await p.waitForFunction(() => document.querySelector(".dream-poster-load-status")?.hidden);
  assert.equal(
    await outerTab(0).getAttribute("aria-selected"),
    "true",
    "Next then Previous cancels a pending advance",
  );
  await p.locator(".dream-screening-trigger").click();
  await p.locator(".dream-screening-picture img").waitFor();
  const roomIndex = () =>
    p.locator("[data-poster-index][aria-current='true']").getAttribute("data-poster-index");
  const selectedRoom = (i) =>
    p.waitForFunction(
      (i) =>
        document.querySelector(`[data-poster-index="${i}"][aria-current=true]`) &&
        document.querySelector(".dream-screening-picture img")?.naturalWidth > 0,
      i,
      { timeout: 6000 },
    );
  await gate();
  await p.keyboard.press("ArrowRight");
  await held();
  assert.equal(await roomIndex(), "0");
  await p.keyboard.press("ArrowRight");
  await selectedRoom(2);
  await release();
  await p.locator("[data-poster-index='0']").click();
  await selectedRoom(0);
  await gate();
  await p.getByRole("button", { name: "次のポスター", exact: true }).click();
  await held();
  await p.getByRole("button", { name: "前のポスター", exact: true }).click();
  await release();
  await p.waitForFunction(
    () => !document.querySelector(".dream-screening-status")?.textContent.includes("読み込み中"),
  );
  assert.equal(await roomIndex(), "0", "screening buttons reverse pending advance");
  await p.locator(".dream-screening-close").click();
  await selectedTab(0);
  console.log(
    JSON.stringify({
      ok: true,
      browser: browser.version(),
      checks: [
        "outer-two-next",
        "outer-next-previous",
        "room-keyboard-two-next",
        "room-buttons-next-previous",
        "exit-keeps-shown-image",
      ],
    }),
  );
} finally {
  await browser.close();
}
