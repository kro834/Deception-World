import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { CAST_SIDE_STORAGE_KEY } from "../src/lib/cast-side.ts";
import { checkedUrl } from "./browser-guard.mjs";
import { browserChannel } from "./harness/runtime.mjs";
import { showMenuRow } from "./verify-menu-region.mjs";

const base = checkedUrl(process.env.BASE_URL || "http://127.0.0.1:8082");
const engine = process.env.PW_ENGINE === "webkit" ? webkit : chromium;
const channel = engine === webkit ? "webkit" : browserChannel();
const browser = await engine.launch(engine === chromium ? { channel } : {});
const annexModule =
  /\/(?:assets\/world-annex-[\w-]+\.js|src\/components\/world\/world-annex\.tsx)(?:\?|$)/;

async function ready(page) {
  await page.waitForFunction(
    () =>
      document.documentElement.dataset.worldPageVisible === "true" &&
      !document.documentElement.hasAttribute("data-loading") &&
      !document.documentElement.hasAttribute("data-route-scroll-settling"),
  );
}

async function checkAnnexReload() {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    reducedMotion: "reduce",
  });
  try {
    await page.route(annexModule, (request) => request.abort("failed"));
    await page.goto(new URL("/world#quotes", base).href, { waitUntil: "commit" });
    const next = page.getByRole("button", { name: "次の名台詞へ" });
    await next.press("Enter");
    const reload = page.getByRole("button", { name: "再読み込み", exact: true });
    await reload.waitFor({ state: "visible", timeout: 30000 });
    assert.equal(await page.locator(".wa-profile").count(), 14, "the complete SSR roster survives");
    assert.equal(
      await page.evaluate(() => Boolean(window.__dwWorldAnnexControls)),
      false,
      "permanent failure disposes the early listener and any queued activations",
    );
    await next.press("Enter");
    await page.unroute(annexModule);
    await reload.click();
    await ready(page);
    await next.press("Enter");
    await page.waitForFunction(() =>
      /^02\s*\//.test(document.querySelector(".wa-quote-controls output")?.textContent),
    );
    console.log(`World annex failed load and reload: passed (${channel})`);
  } finally {
    await page.close();
  }
}

// The ciel button's choice applies after hydration, while the annex is still
// server HTML waiting for its module. Its chapters must stay in the page.
async function checkCielSwitch() {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    reducedMotion: "reduce",
  });
  try {
    await context.addInitScript((origin) => {
      if (window !== window.top || location.origin !== origin) return;
      localStorage.setItem("deception-world:zeus-button-enabled", "false");
    }, new URL(base).origin);
    const page = await context.newPage();
    // Never answered: the chapters stay server HTML for the whole check.
    await page.route(annexModule, () => {});
    await page.goto(new URL("/world", base).href, { waitUntil: "commit" });
    await ready(page);
    const chapters = () =>
      page.evaluate(() => ({
        headingsOnly: document.querySelectorAll("[data-annex-pending]").length,
        people: document.querySelectorAll(".wa-profile").length,
      }));
    const whole = { headingsOnly: 0, people: 14 };
    assert.equal(await page.locator(".ciel-button").count(), 0);
    await page.locator(".side-panel-trigger").click();
    await page.locator('.side-panel[data-open="true"]').waitFor();
    const switchRow = ".side-panel-zeus-toggle:not(.side-panel-glass-toggle, .colour-range-toggle)";
    await showMenuRow(page, switchRow);
    const toggle = page.locator(switchRow);
    assert.equal(await toggle.getAttribute("aria-pressed"), "false", "the saved OFF applies");
    assert.deepEqual(await chapters(), whole, "a saved OFF keeps the server-rendered chapters");
    await toggle.click();
    await page.locator(".ciel-button").waitFor({ state: "attached" });
    assert.equal(await toggle.getAttribute("aria-pressed"), "true");
    assert.deepEqual(await chapters(), whole, "so does the switch in the menu");
    console.log(`World annex and the ciel switch: passed (${channel})`);
  } finally {
    await context.close();
  }
}

async function checkCastReturn(width, height) {
  const reducedMotion = width === 320 ? "reduce" : "no-preference";
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion });
  try {
    if (width === 320) {
      await context.addInitScript(({ origin, key }) => {
        if (window === window.top && location.origin === origin) {
          localStorage.setItem(key, "rider");
        }
      }, { origin: new URL(base).origin, key: CAST_SIDE_STORAGE_KEY });
    }
    if (width === 1024) {
      await context.addInitScript((origin) => {
        // Only seed the app. Embedded media can have an opaque origin.
        if (window !== window.top || location.origin !== origin) return;
        localStorage.setItem(
          "deception-world:render-quality:v1",
          JSON.stringify({ quality: "lightweight", revision: 1 }),
        );
      }, new URL(base).origin);
    }
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    // An old person's hash can stay in the URL after a manual facet change.
    const hash = width === 320 ? "wa-person-yuma" : "cast-roster";
    await page.goto(new URL(`/world#${hash}`, base).href);
    await ready(page);
    if (width === 320)
      assert.equal(await page.locator("html").getAttribute("data-side"), "rider");
    if (width === 1024)
      assert.equal(await page.locator("html").getAttribute("data-world-effects"), "economy");
    const filters = page.locator(".wa-directory-controls");
    const rows = page.locator(".wa-roster > li");
    const show = (node) =>
      node.evaluate((element) => element.scrollIntoView({ block: "center", behavior: "instant" }));
    const another = page.locator("#wa-person-yuma").locator("..").locator("details");
    await show(another.locator("summary"));
    await another.locator("summary").click();
    await show(filters);
    await filters.locator("[data-facet=managers]").click();
    await page.waitForFunction(
      () =>
        document.querySelector("[data-facet=managers]")?.getAttribute("aria-pressed") === "true",
    );
    assert.equal(await rows.filter({ visible: true }).count(), 3);
    const card = page.locator(".wa-roster > li:not([hidden])").last();
    const details = card.locator("details");
    const opener = card.locator(".wa-open");
    const dossier = new URL(await opener.getAttribute("href"), base);
    await show(details.locator("summary"));
    await details.locator("summary").click();
    // Native toggle and scroll anchoring can complete on the next two frames.
    await page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
    );
    await show(opener);
    const keyboard = width !== 1024;
    if (keyboard) await opener.focus();
    await opener.evaluate((node) => {
      node.addEventListener(
        "click",
        () => {
          window.castDepartureY = node.getBoundingClientRect().y;
        },
        { capture: true, once: true },
      );
    });
    if (keyboard) await opener.press("Enter");
    else await opener.click();
    await page.waitForURL(dossier.href);
    await page.locator('#dossier-profile[tabindex="-1"]').waitFor({ state: "attached" });
    assert.equal(
      await page.locator(".dossier-orbit").getAttribute("data-part"),
      "dossier-profile",
      "a cast roster portrait opens the person's profile",
    );
    const sourceY = await page.evaluate(() => window.castDepartureY);
    assert.ok(Number.isFinite(sourceY), "the original document handled the activation");
    for (let visit = 0; visit < (keyboard ? 2 : 1); visit++) {
      await page.waitForFunction(() => !document.documentElement.hasAttribute("data-loading"));
      await page.goBack();
      await page.waitForURL(`**/world#${hash}`);
      await ready(page);
      assert.equal(
        await filters.locator("[data-facet=managers]").getAttribute("aria-pressed"),
        "true",
      );
      assert.equal(await rows.filter({ visible: true }).count(), 3);
      assert.equal(await details.getAttribute("open"), "");
      assert.equal(await another.getAttribute("open"), "", "also restore the filtered-out profile");
      try {
        await page.waitForFunction(
          ({ href, keyboard, sourceY }) => {
            const link = [...document.querySelectorAll(".wa-open")].find((a) => a.href === href);
            if (!link || (document.activeElement === link) !== keyboard) return false;
            const rect = link.getBoundingClientRect();
            const expected = Math.max(0, Math.min(innerHeight - rect.height, sourceY));
            return Math.abs(rect.top - expected) <= 4;
          },
          { href: dossier.href, keyboard, sourceY },
          { timeout: 6000 },
        );
      } catch (error) {
        const returned = await page.evaluate((href) => {
          const link = [...document.querySelectorAll(".wa-open")].find((a) => a.href === href);
          const rect = link?.getBoundingClientRect();
          return {
            found: !!link,
            focused: document.activeElement === link,
            top: rect?.top,
            height: rect?.height,
          };
        }, dossier.href).catch(() => null);
        console.error(
          "FAIL World cast return",
          JSON.stringify({ width, visit: visit + 1, keyboard, sourceY, returned }),
        );
        throw error;
      }
      await page.goForward();
      await page.waitForURL(dossier.href);
    }

    const list = page.locator('.manager-back[href$="/world#cast-roster"]');
    await show(list);
    await list.click();
    await page.waitForURL("**/world#cast-roster");
    await ready(page);
    assert.equal(await filters.locator("[data-facet=all]").getAttribute("aria-pressed"), "true");
    assert.equal(await rows.filter({ visible: true }).count(), 14);
    assert.equal(await page.locator(".wa-profile[open]").count(), 0);
    assert.deepEqual(errors, []);
    console.log(
      `World cast history and fresh index: passed (${channel} ${width}px ${keyboard ? "keyboard" : "pointer"})`,
    );
  } finally {
    await context.close();
  }
}

async function checkRepeatedColumn() {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    reducedMotion: "reduce",
  });
  try {
    await page.goto(new URL("/world#world-column-03", base).href);
    await ready(page);
    const panel = page.locator("#world-column-panel");
    assert.equal(await panel.getAttribute("aria-labelledby"), "column-tab-2");
    await page.locator("#column-tab-0").click();
    assert.equal(await panel.getAttribute("aria-labelledby"), "column-tab-0");
    await page.keyboard.press("Control+k");
    await page.getByRole("combobox", { name: "資料を検索" }).fill("レジェンズ");
    await page.locator('dialog.quick-search [role="option"][href$="#world-column-03"]').click();
    await page.waitForFunction(
      () =>
        document.querySelector("#world-column-panel")?.getAttribute("aria-labelledby") ===
        "column-tab-2",
    );
    assert.equal(await page.locator("#column-tab-2").getAttribute("aria-selected"), "true");
    assert.equal(new URL(page.url()).hash, "#world-column-03");
    console.log(`World repeated column search: passed (${channel})`);
  } finally {
    await page.close();
  }
}

try {
  for (const scenario of ["cast", "quotes", "leave"]) {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      reducedMotion: "reduce",
    });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    let release;
    const gate = new Promise((resolve) => {
      release = resolve;
    });
    let requested = false;
    try {
      await page.route(annexModule, async (route) => {
        requested = true;
        await gate;
        await route.continue();
      });
      const chapter = scenario === "quotes" ? "quotes" : "cast-roster";
      const url = new URL(`/world#${chapter}`, base);
      await page.goto(url.href, { waitUntil: "commit" });
      await page.waitForFunction(
        () =>
          document.documentElement.dataset.worldPageVisible === "true" &&
          !document.documentElement.hasAttribute("data-loading"),
      );
      const managers = page.locator(".wa-directory-controls [data-facet=managers]");
      const next = page.getByRole("button", { name: "次の名台詞へ" });
      const control = scenario === "quotes" ? next : managers;
      await control.waitFor({ state: "visible" });
      assert.ok(requested, "the real, deferred annex request is being held");
      if (scenario === "cast") {
        await page.locator(".wa-directory-controls [data-facet=riders]").click();
      }
      if (scenario === "quotes") await control.press("Enter");
      else await control.click();
      if (scenario === "leave") {
        await page.locator('.topbar nav a[href="#story"]').click();
        await page.waitForURL("**/world#story");
      }
      release();
      if (scenario === "cast") {
        await page.waitForFunction(
          () =>
            document.querySelector("[data-facet=managers]")?.getAttribute("aria-pressed") ===
            "true",
        );
        assert.equal(await page.locator(".wa-roster > li:not([hidden])").count(), 3);
      } else if (scenario === "quotes") {
        const output = page.locator(".wa-quote-controls output");
        await page.waitForFunction(() =>
          /^02\s*\//.test(document.querySelector(".wa-quote-controls output")?.textContent),
        );
        await next.press("Enter");
        await page.waitForFunction(() =>
          /^03\s*\//.test(document.querySelector(".wa-quote-controls output")?.textContent),
        );
        assert.match(await output.textContent(), /^03\s*\//);
      } else {
        await page.waitForFunction(() => !window.__dwWorldAnnexControls);
        assert.equal(
          await page
            .locator(".wa-directory-controls [data-facet=all]")
            .getAttribute("aria-pressed"),
          "true",
        );
        assert.equal(await page.locator(".wa-roster > li:not([hidden])").count(), 14);
        assert.equal(new URL(page.url()).hash, "#story");
      }
      assert.deepEqual(errors, []);
      console.log(`World annex early input ${scenario}: passed (${channel})`);
    } finally {
      release();
      await page.close();
    }
  }
  await checkAnnexReload();
  await checkCielSwitch();
  const widths = process.env.PW_WIDTHS?.split(",").map(Number);
  for (const [width, height] of [
    [320, 780],
    [390, 844],
    [1024, 768],
    [1440, 900],
  ]) {
    if (!widths || widths.includes(width)) await checkCastReturn(width, height);
  }
  await checkRepeatedColumn();
} finally {
  await browser.close();
}
