// Browser check for the orbital side menu (軌道儀) and the exploded-view
// dossier (分解図), owner 2026-11-23: 「m1 d1で。」
//   BASE_URL=http://localhost:<port> PW_BROWSER_CHANNEL=chrome node scripts/verify-orbit-menu-dossier.mjs
import assert from "node:assert/strict";
import { isDeepStrictEqual } from "node:util";
import { chromium } from "playwright";

const base = process.env.BASE_URL || "http://127.0.0.1:8082";
const browser = await chromium.launch(
  process.env.PW_EXECUTABLE_PATH
    ? { executablePath: process.env.PW_EXECUTABLE_PATH }
    : { channel: process.env.PW_BROWSER_CHANNEL || "chrome" },
);
const results = [];
const check = (name, pass, detail = "") => {
  results.push({ name, pass });
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail ? ` (${detail})` : ""}`);
};
const settle = (page, ms = 1100) => page.waitForTimeout(ms);
const region = (page) =>
  page.evaluate(() => document.querySelector("#site-side-panel")?.dataset.orbitRegion);
const part = (page) => page.evaluate(() => document.querySelector(".dossier-orbit")?.dataset.part);
const overflow = (page) =>
  page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const running = (page, scope) =>
  page.evaluate(
    (selector) =>
      document
        .getAnimations()
        .filter(
          (animation) =>
            animation.playState === "running" && animation.effect?.target?.closest?.(selector),
        ).length,
    scope,
  );

async function openMenu(page) {
  await page.locator(".side-panel-trigger").first().click();
  await page.locator('#site-side-panel[data-open="true"]').waitFor();
  await settle(page, 1500);
}

async function checkWideDossierHit(width, height, id) {
  const page = await browser.newPage({
    viewport: { width, height },
    reducedMotion: "no-preference",
    serviceWorkers: "block",
  });
  try {
    const origin = new URL(base).origin;
    await page.route("**/*", (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin !== origin || !["GET", "HEAD"].includes(request.method()))
        return route.abort();
      if (url.pathname === "/api/auth/get-session") return route.fulfill({ json: null });
      return route.continue();
    });
    await page.goto(`${base}/riders/saga`, { waitUntil: "domcontentloaded" });
    const tab = page.locator(`#dossier-orbit-tab-${id}`);
    await tab.waitFor();
    await page.waitForFunction(() => {
      const ring = document.querySelector(".dossier-orbit-ring");
      return (
        !document.querySelector("html[data-loading], html[data-route-scroll-settling], .load-gate") &&
        !ring.getAnimations({ subtree: true }).some((animation) => animation.playState === "running")
      );
    });
    // Aim just inside the edge facing the hub. A locator click would chase
    // the new centre after hover and miss the button moving off the pointer.
    const point = await tab.evaluate((button) => {
      const box = button.getBoundingClientRect();
      const hub = button.parentElement.getBoundingClientRect();
      const x = box.left + box.width / 2;
      const y = box.top + box.height / 2;
      const radius = box.height / 2 - 6;
      return { x: Math.round(x), y: Math.round(y + Math.sign(hub.y - y) * radius) };
    });
    const hit = () =>
      tab.evaluate((button, { x, y }) => button.contains(document.elementFromPoint(x, y)), point);
    const atRest = await hit();
    await page.mouse.move(point.x, point.y);
    await settle(page, 310);
    const hovered = await hit();
    await page.mouse.down();
    await settle(page, 120);
    const pressed = await hit();
    await page.mouse.up();
    await settle(page, 250);
    const label = `${width}x${height} /riders/saga ${id}`;
    check(
      `${label}: the same inner point hits before and during the press`,
      atRest && hovered && pressed,
      [atRest, hovered, pressed].join(),
    );
    check(
      `${label}: a single click opens the part`,
      (await part(page)) === id &&
        (await tab.getAttribute("aria-selected")) === "true" &&
        new URL(page.url()).hash === `#${id}`,
    );
  } finally {
    await page.close();
  }
}

async function checkChapterSkip(page, hash) {
  const label = `${page.viewportSize().width} ${new URL(page.url()).pathname}${hash}`;
  const entry = () =>
    page.evaluate(() => ({
      url: location.href,
      length: history.length,
      key: history.state?.__TSR_key,
      index: history.state?.__TSR_index,
    }));
  const main = page.locator("main");
  const heading = main.getByRole("heading", { level: 1 }).and(page.locator("h1#main"));
  const checkReading = async (stage) => {
    const panels = await main.getByRole("tabpanel").evaluateAll((nodes) => nodes.map((n) => n.id));
    check(
      `${label}: ${stage} skip, the h1 and only the 人物資料 panel are exposed`,
      (await heading.isVisible()) && isDeepStrictEqual(panels, ["dossier-index"]),
      panels.join(),
    );
    if (page.viewportSize().width === 390) {
      // The orbit docks on phones. Check the bar's current link even when
      // scrolling takes the bar out of the viewport on short screens.
      const current = await main
        .locator('.dossier-reader-links > a[aria-current="location"]')
        .and(main.getByRole("link"))
        .filter({ visible: true })
        .evaluateAll((links) => links.map((link) => link.id));
      check(
        `${label}: ${stage} skip, the reading bar marks only 人物資料 as current`,
        isDeepStrictEqual(current, ["dossier-reader-link-dossier-index"]),
        current.join(),
      );
    }
  };
  const prose = page.locator(`#dossier-index ${hash} .manager-copy-body > p`);
  await prose.first().waitFor({ state: "visible" });
  const text = await prose.allTextContents();
  const before = await entry();
  check(
    `${label}: the chapter is open before skipping`,
    new URL(before.url).hash === hash &&
      (await part(page)) === "dossier-index" &&
      text.length > 0 &&
      text.every((paragraph) => paragraph.trim()),
  );

  await checkReading("before");
  await page.getByRole("link", { name: "本文へスキップ", exact: true }).press("Enter");
  // The orbit follows fragment clicks on the next frame. Checking immediately
  // would miss it reopening the profile after the skip has focused the heading.
  await settle(page);
  await checkReading("after");
  check(
    `${label}: skip focuses the dossier heading`,
    await heading.and(page.locator(":focus")).isVisible(),
  );
  check(
    `${label}: skip preserves the chapter URL and history entry`,
    isDeepStrictEqual(await entry(), before),
  );
  const selected = page.locator('#dossier-orbit-tab-dossier-index[aria-selected="true"]');
  const visibleText = await prose.filter({ visible: true }).allTextContents();
  check(
    `${label}: skip keeps the selected part and its chapter text`,
    (await part(page)) === "dossier-index" &&
      (await selected.count()) === 1 &&
      isDeepStrictEqual(visibleText, text),
  );
}

try {
  await checkWideDossierHit(1920, 1080, "form-records");
  await checkWideDossierHit(3840, 2160, "identity-records");

  // A streamed dossier must remain a readable document without the orbit.
  {
    const page = await browser.newPage({
      javaScriptEnabled: false,
      viewport: { width: 320, height: 820 },
    });
    try {
      await page.goto(`${base}/characters/dante#character-section-04`, {
        waitUntil: "domcontentloaded",
      });
      const chapter = page.locator("#character-section-04");
      const text = page.locator("#dossier-index .manager-copy-body > p");
      check(
        "320: script-free dossier keeps its heading, chapters and native anchors",
        (await page.getByRole("heading", { level: 1 }).isVisible()) &&
          (await chapter.getByRole("heading", { level: 2 }).isVisible()) &&
          (await chapter.locator(".manager-copy-body > p").first().isVisible()) &&
          (await text.filter({ visible: true }).count()) === (await text.count()) &&
          (await page.locator(".dossier-orbit").isHidden()) &&
          (await page.locator(".dossier-reader-links a[aria-current]").count()) === 0,
      );
    } finally {
      await page.close();
    }
  }

  // ---- The dial: mouse drag, wheel, keyboard, and what is in the layout ----
  {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.goto(`${base}/riders/saga`, { waitUntil: "networkidle" });
    await settle(page, 1500);
    await openMenu(page);
    check("the menu opens on the reader's own region", (await region(page)) === "riders");
    const dial = await page.locator("#site-side-panel .command-atlas-index").boundingBox();
    const cx = dial.x + dial.width / 2;
    const cy = dial.y + dial.height / 2;
    const r = dial.width / 2;
    const before = await region(page);
    await page.mouse.move(cx + r * 0.7, cy + r * 0.7);
    await page.mouse.down();
    for (let angle = 45; angle >= -10; angle -= 5) {
      await page.mouse.move(
        cx + r * Math.cos((angle * Math.PI) / 180),
        cy + r * Math.sin((angle * Math.PI) / 180),
      );
    }
    await page.mouse.up();
    await settle(page);
    const dragged = await region(page);
    check(
      "a drag turns the dial to the next detent",
      dragged !== before,
      `${before} -> ${dragged}`,
    );
    check("the menu stays open after a drag on the dial", Boolean(await region(page)));
    await page.mouse.move(cx, cy - r * 0.55);
    await page.mouse.wheel(0, 120);
    await settle(page);
    const wheeled = await region(page);
    check("the wheel turns the dial", wheeled !== dragged, `-> ${wheeled}`);
    await page.locator('#site-side-panel [role="tab"][aria-selected="true"]').focus();
    await page.keyboard.press("Home");
    await settle(page);
    check("Home goes to the first region", (await region(page)) === "find");
    await page.keyboard.press("End");
    await settle(page);
    check("End goes to the last region", (await region(page)) === "system");
    await page.keyboard.press("ArrowRight");
    await settle(page);
    check("ArrowRight wraps round the ring", (await region(page)) === "find");
    check(
      "focus follows the selected planet",
      await page.evaluate(() => document.activeElement?.getAttribute("aria-selected") === "true"),
    );
    const tabs = await page.evaluate(() =>
      [...document.querySelectorAll('#site-side-panel [role="tab"]')].map((tab) => tab.tabIndex),
    );
    check(
      "the dial is one tab stop (roving tabindex)",
      tabs.filter((value) => value === 0).length === 1 && tabs.length === 7,
      tabs.join(),
    );
    // Every region shows only its own groups, and every row is readable.
    for (const [id, groups] of [
      ["find", ["find"]],
      ["sections", ["sections"]],
      ["special", ["special"]],
      ["stories", ["stories"]],
      ["riders", ["riders", "rikuei", "related", "unmanaged"]],
      ["information", ["information"]],
      ["system", ["system"]],
    ]) {
      await page.evaluate((key) => document.getElementById(`command-atlas-tab-${key}`).click(), id);
      await settle(page, 900);
      const shown = await page.evaluate(() =>
        [...document.querySelectorAll("#site-side-panel > .side-panel-group")]
          .filter((group) => group.getClientRects().length > 0)
          .map((group) => group.dataset.atlasGroup),
      );
      check(`region ${id} shows its groups only`, shown.join() === groups.join(), shown.join());
    }
    check("no sideways overflow with the menu open (desktop)", (await overflow(page)) <= 0);
    await page.keyboard.press("Escape");
    await page.locator('#site-side-panel[data-open="false"]').waitFor({ state: "attached" });
    check("Escape closes the menu", true);
    await page.close();
  }

  // ---- Phones: the dial under the thumb, touch sizes, no overflow ----
  for (const [width, height] of [
    [390, 844],
    [320, 640],
  ]) {
    const context = await browser.newContext({
      viewport: { width, height },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();
    await page.goto(`${base}/riders/saga`, { waitUntil: "networkidle" });
    await settle(page, 1500);
    await openMenu(page);
    const sizes = await page.evaluate(() =>
      [...document.querySelectorAll('#site-side-panel [role="tab"]')].map((tab) => {
        const box = tab.getBoundingClientRect();
        return Math.round(Math.min(box.width, box.height));
      }),
    );
    check(`${width}: every planet is a 44px target`, Math.min(...sizes) >= 44, sizes.join());
    const rows = await page.evaluate(() =>
      [
        ...document.querySelectorAll(
          "#site-side-panel .side-panel-links > a, #site-side-panel .side-panel-links > button",
        ),
      ]
        .filter((row) => row.getClientRects().length > 0)
        .map((row) => Math.round(row.getBoundingClientRect().height)),
    );
    check(`${width}: every row in view is a 44px target`, Math.min(...rows) >= 44, rows.join());
    const selected = await page
      .locator('#site-side-panel [role="tab"][aria-selected="true"]')
      .boundingBox();
    check(
      `${width}: the focused planet sits in the thumb's half of the screen`,
      selected.y > height * 0.45,
      String(Math.round(selected.y)),
    );
    // 2026-11-23: the far planets are found without a caption. Each one
    // keeps part of itself on screen (it peeks in at the dial's rim).
    const peeks = await page.evaluate(() =>
      [...document.querySelectorAll('#site-side-panel [role="tab"]')].map((tab) => {
        const box = tab.getBoundingClientRect();
        const w = Math.min(box.right, innerWidth) - Math.max(box.left, 0);
        const h = Math.min(box.bottom, innerHeight) - Math.max(box.top, 0);
        return w > 4 && h > 4;
      }),
    );
    check(`${width}: every planet peeks in on screen`, peeks.every(Boolean), peeks.join());
    for (const id of ["find", "riders", "system"]) {
      await page.evaluate((key) => document.getElementById(`command-atlas-tab-${key}`).click(), id);
      await settle(page, 900);
      const wide = await page.evaluate(
        () =>
          Math.max(
            document.documentElement.scrollWidth,
            document.querySelector("#site-side-panel").scrollWidth,
          ) - window.innerWidth,
      );
      check(`${width}: region ${id} has no sideways overflow`, wide <= 0, String(wide));
    }
    await context.close();
  }

  // Narrow desktop orbit: portraits, names and badges must not collide.
  {
    const page = await browser.newPage({
      viewport: { width: 1024, height: 768 },
      reducedMotion: "reduce",
    });
    await page.goto(`${base}/managers/shuza#dossier-profile`, { waitUntil: "networkidle" });
    await openMenu(page);
    const rows = await page.evaluate(() =>
      [
        ...document.querySelectorAll(
          '#site-side-panel[data-orbit-region="riders"] .side-panel-links > a',
        ),
      ]
        .filter((row) => row.getClientRects().length > 0)
        .map((row) => {
          const name = row.querySelector(":scope > span");
          const badge = row.querySelector(":scope > i");
          const portrait = row.querySelector(":scope > img");
          if (!name || !badge || !portrait) return null;
          const range = document.createRange();
          range.selectNodeContents(name);
          const box = row.getBoundingClientRect();
          const badgeBox = badge.getBoundingClientRect();
          const nameBoxes = [...range.getClientRects()];
          const overlaps = nameBoxes.some(
            (part) =>
              part.width > 0 &&
              part.right > badgeBox.left + 1 &&
              part.left < badgeBox.right - 1 &&
              part.bottom > badgeBox.top + 1 &&
              part.top < badgeBox.bottom - 1,
          );
          const clipped = nameBoxes.some(
            (part) => part.left < box.left - 1 || part.right > box.right + 1,
          );
          return {
            label: row.textContent.trim(),
            overlaps,
            clipped,
            height: box.height,
            portrait: portrait.getBoundingClientRect().width,
          };
        })
        .filter(Boolean),
    );
    check(
      "1024: portrait rows keep names and badges separate",
      rows.length > 0 &&
        rows.every((row) => !row.overlaps && !row.clipped && row.height >= 44 && row.portrait > 0),
      JSON.stringify(
        rows.filter((row) => row.overlaps || row.clipped || row.height < 44 || row.portrait <= 0),
      ),
    );
    check(
      "1024: unmanaged row is present",
      rows.some((row) => row.label.includes("ダンテ／ヴァルグ") && row.label.includes("第二の犬")),
    );
    await page.close();
  }

  // ---- The dossier: parts, anchors, keyboard ----
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ]) {
    const phone = width < 600;
    const context = await browser.newContext({
      viewport: { width, height },
      hasTouch: phone,
      isMobile: phone,
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`${base}/riders/saga#character-section-02`, { waitUntil: "networkidle" });
    await settle(page, 1500);
    check(`${width}: a deep link opens its part`, (await part(page)) === "dossier-index");
    const top = await page.evaluate(() =>
      Math.round(document.getElementById("character-section-02").getBoundingClientRect().top),
    );
    check(`${width}: the deep link's target is on screen`, top > 0 && top < height * 0.6, `${top}`);

    // A skip should only move focus. The orbit follows other links one frame later.
    const historyLength = await page.evaluate(() => history.length);
    await page.locator(".dw-skip-link").press("Enter");
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
    check(
      `${width}: skip focuses the name without closing the linked chapter`,
      (await page.locator("h1#main:focus").isVisible()) &&
        (await part(page)) === "dossier-index" &&
        (await page.locator("#character-section-02").isVisible()) &&
        new URL(page.url()).hash === "#character-section-02" &&
        (await page.evaluate(() => history.length)) === historyLength,
    );

    await page.goto(`${base}/riders/saga`, { waitUntil: "networkidle" });
    await settle(page, 1500);
    check(`${width}: a file opens on 人物紹介`, (await part(page)) === "dossier-profile");
    const hidden = await page.evaluate(() =>
      ["identity-records", "dossier-index", "form-records"].every(
        (id) => document.getElementById(id).getClientRects().length === 0,
      ),
    );
    check(`${width}: the other parts are out of the layout`, hidden);
    if (!phone) {
      await page.focus("#dossier-orbit-tab-dossier-profile");
      await page.keyboard.press("ArrowRight");
      await settle(page, 900);
      check("arrow keys move the orbit", (await part(page)) === "identity-records");
      check("arrow keys make the selected part shareable", new URL(page.url()).hash === "#identity-records");
      await page.keyboard.press("End");
      await settle(page, 900);
      check("End goes to the last part", (await part(page)) === "form-records");
      check(
        "End keeps the controls and first form in view",
        await page.evaluate(() => {
          const active = document.activeElement;
          const bounds = active.getBoundingClientRect();
          const form = document.getElementById("form-records").getBoundingClientRect();
          return active.id === "dossier-reader-link-form-records" &&
            bounds.top >= 0 && bounds.bottom <= innerHeight &&
            form.top < innerHeight / 2 && form.bottom > bounds.bottom;
        }),
      );
      await page.keyboard.press("Home");
      await settle(page, 900);
      check("Home goes to the first part", (await part(page)) === "dossier-profile");
      await page.goBack();
      await page.waitForFunction(
        () => document.querySelector(".dossier-orbit")?.getAttribute("data-part") === "form-records",
      );
      check("Back restores the keyboard-selected part", new URL(page.url()).hash === "#form-records");
      await page.goForward();
      await page.waitForFunction(
        () => document.querySelector(".dossier-orbit")?.getAttribute("data-part") === "dossier-profile",
      );
      check("Forward reopens the profile", new URL(page.url()).hash === "#dossier-profile");
      // 2026-11-23 (review): 人物紹介 keeps its facts in the reading column,
      // so the first screen is never blank there (the callouts are gone).
      const facts = await page.evaluate(() => {
        const figure = document.querySelector(".manager-portrait-frame").getBoundingClientRect();
        return [...document.querySelectorAll(".manager-facts > div")].map(
          (fact) => fact.getBoundingClientRect().left >= figure.right,
        );
      });
      check("the facts stand in the reading column", facts.length > 0 && facts.every(Boolean));
    } else {
      await page.locator("#dossier-orbit-tab-dossier-profile").press("End");
      await settle(page);
      check(`${width}: End updates the fragment`, new URL(page.url()).hash === "#form-records");
      check(
        `${width}: the compact reading bar takes focus when the orbit docks`,
        await page.evaluate(
          () => document.activeElement?.id === "dossier-reader-link-form-records",
        ),
      );
      await page.locator('.dossier-reader-links a[href="#dossier-profile"]').click();
      await settle(page);
      await page.evaluate(() => document.getElementById("dossier-orbit-tab-dossier-index").click());
      await settle(page);
      const reading = await page.evaluate(() =>
        Math.round(document.getElementById("dossier-index").getBoundingClientRect().top),
      );
      check(
        "phone: the reading starts in the first half screen",
        reading < height * 0.45,
        `${reading}`,
      );
      await page.locator('.dossier-reader-links a[href="#dossier-profile"]').click();
      await settle(page);
      check("phone: the reading bar returns to 人物紹介", (await part(page)) === "dossier-profile");
    }
    await page.evaluate(() => document.getElementById("dossier-orbit-tab-dossier-index").click());
    await settle(page, 900);
    await page.locator('.dossier-contents a[href="#character-section-03"]').click();
    await settle(page, 1200);
    const chapter = await page.evaluate(() =>
      Math.round(document.getElementById("character-section-03").getBoundingClientRect().top),
    );
    check(
      `${width}: a chapter anchor lands inside its part`,
      chapter >= 0 && chapter < height * 0.6,
    );
    await checkChapterSkip(page, "#character-section-03");
    await openMenu(page);
    await page.evaluate(() => document.getElementById("command-atlas-tab-sections").click());
    await settle(page, 700);
    await page.locator('#command-atlas-sections a[href$="#form-records"]').click();
    await settle(page, 1800);
    check(
      `${width}: the menu's page section opens its part`,
      (await part(page)) === "form-records",
    );
    check(`${width}: the dossier has no sideways overflow`, (await overflow(page)) <= 0);
    await page.goto(`${base}/characters/dante#character-section-04`, { waitUntil: "networkidle" });
    await checkChapterSkip(page, "#character-section-04");
    check(`${width}: no runtime errors`, errors.length === 0, errors.join(" | "));
    await context.close();
  }

  // ---- Split stage: every part opens with content in the first screen ----
  // 2026-11-23 (review): no blank first screen in the reading column.
  for (const [width, height] of [
    [1440, 900],
    [1194, 834],
    [1024, 768],
  ]) {
    const page = await browser.newPage({ viewport: { width, height } });
    for (const path of ["/riders/leddic", "/managers/lejas", "/characters/dante"]) {
      await page.goto(`${base}${path}`, { waitUntil: "networkidle" });
      await settle(page, 1500);
      const ids = await page.$$eval('.dossier-orbit [role="tab"]', (els) => els.map((el) => el.id));
      for (const id of ids) {
        await page.evaluate((tab) => document.getElementById(tab).click(), id);
        await settle(page, 1400);
        // The lowest piece of text or art in the reading column (right of
        // the stage; cropped art may start under it) that is on the first screen.
        const reach = await page.evaluate(() => {
          const stage = document.querySelector(".dossier-orbit-stage").getBoundingClientRect();
          let low = 0;
          for (const el of document.querySelectorAll(
            "main :is(p, h1, h2, h3, dd, dt, li, a, img, q, blockquote, span)",
          )) {
            const box = el.getBoundingClientRect();
            if (box.width < 4 || box.height < 4 || box.right <= stage.right + 40) continue;
            if (box.top >= innerHeight || box.bottom <= 0) continue;
            if (getComputedStyle(el).visibility === "hidden") continue;
            low = Math.max(low, Math.min(box.bottom, innerHeight));
          }
          return Math.round((low / innerHeight) * 100);
        });
        check(
          `${width} ${path} ${id.replace("dossier-orbit-tab-", "")}: the first screen is filled`,
          reach >= 60,
          `${reach}%`,
        );
      }
    }
    await page.close();
  }

  // ---- Every family of file keeps its parts ----
  {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    for (const [path, count] of [
      ["/riders/leddic", 4],
      ["/managers/zeus", 2],
      ["/managers/lejas", 3],
      ["/characters/terra", 3],
      ["/characters/dante", 3],
      ["/characters/yoake-mamori", 2],
    ]) {
      await page.goto(`${base}${path}`, { waitUntil: "networkidle" });
      await settle(page, 1200);
      const tabs = await page.locator('.dossier-orbit [role="tab"]').count();
      check(`${path}: ${count} parts on the orbit`, tabs === count, String(tabs));
      const orbit = page.locator(".dossier-orbit");
      const name = await orbit.getAttribute("aria-label");
      check(
        `${path}: the tablist exposes the dossier's accessible name`,
        !!name?.trim() && (await orbit.getByRole("tablist", { name, exact: true }).count()) === 1,
      );
      check(`${path}: no sideways overflow`, (await overflow(page)) <= 0);
      if (path === "/characters/yoake-mamori") {
        const name = page.getByRole("heading", {
          level: 1,
          name: "夜明護尊 よあけまもりのみこと",
          exact: true,
        });
        check(
          "The dossier heading gives the name before the reading on screen and in the accessibility tree",
          (await name.count()) === 1 &&
            (await name.evaluate((heading) => {
              const first = heading.querySelector(":scope > .manager-display-name");
              const reading = first?.nextElementSibling;
              return reading?.matches("small") &&
                first.getBoundingClientRect().bottom <= reading.getBoundingClientRect().top;
            })),
        );
      }
      // 2026-11-23: the tabs pattern. Every tab names a panel that exists.
      const panels = await page.evaluate(() =>
        [...document.querySelectorAll('.dossier-orbit [role="tab"]')].map((tab) => {
          const panel = document.getElementById(tab.getAttribute("aria-controls") ?? "");
          return (
            panel?.getAttribute("role") === "tabpanel" &&
            panel.getAttribute("aria-labelledby") === tab.id
          );
        }),
      );
      check(`${path}: every tab controls its tabpanel`, panels.every(Boolean), panels.join());
      if (path === "/characters/yoake-mamori") {
        const rows = page.locator("#dossier-profile .manager-facts > div");
        const order = await rows.evaluateAll((facts) =>
          facts
            .map((fact, index) => {
              const { top, left, width, height } = fact.getBoundingClientRect();
              return { top, left, number: width > 0 && height > 0 ? index + 1 : 0 };
            })
            .sort((a, b) => a.top - b.top || a.left - b.left)
            .map((fact) => fact.number),
        );
        check(
          `${path}: all 13 profile facts read in visual order`,
          order.length === 13 && order.every((number, index) => number === index + 1),
          order.join(),
        );
      }
      // The shared section chain: a part closed mid-scroll leaves nothing
      // held or invisible behind when it opens again.
      const ids = await page.$$eval('.dossier-orbit [role="tab"]', (els) => els.map((el) => el.id));
      for (const id of [...ids.slice(1), ...ids]) {
        await page.evaluate((tab) => document.getElementById(tab).click(), id);
        await settle(page, 500);
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight / 2));
        await settle(page, 260);
      }
      await settle(page, 1200);
      const stuck = await page.evaluate(
        () =>
          [...document.querySelectorAll("main [data-ring-link]")].filter((el) => {
            const box = el.getBoundingClientRect();
            return box.height > 0 && box.bottom > 0 && box.top < innerHeight * 0.6;
          }).length,
      );
      check(`${path}: no chain part is left held on screen`, stuck === 0, String(stuck));
    }
    await page.close();
  }

  // ---- Phone menu: opening it never turns the dial on its own ----
  // 2026-11-28: the owner removed the first-open nudge (「サイドメニュー開いたら丸が勝手に一つ動くのを直して」).
  {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();
    await page.goto(`${base}/riders/saga`, { waitUntil: "networkidle" });
    await settle(page, 1500);
    const turns = async () => {
      await page.locator(".side-panel-trigger").first().click();
      await page.locator('#site-side-panel[data-open="true"]').waitFor();
      const seen = new Set();
      for (let i = 0; i < 24; i += 1) {
        // 2026-12-17 (D3): the angle is the dial's own, not the panel's.
        seen.add(
          await page.evaluate(() =>
            document
              .querySelector("#site-side-panel .command-atlas-index")
              ?.style.getPropertyValue("--orbit-turn"),
          ),
        );
        await page.waitForTimeout(60);
      }
      await page.keyboard.press("Escape");
      await settle(page, 900);
      // The dial carries its angle from the first frame: an empty read would
      // pass this check without looking at the dial at all.
      if (![...seen].some((value) => value && Number.isInteger(Number(value)))) return -1;
      return [...seen].filter((value) => value && !Number.isInteger(Number(value))).length;
    };
    check("phone: the first open leaves the dial still", (await turns()) === 0);
    check("phone: a second open leaves the dial still", (await turns()) === 0);
    await context.close();
  }

  // ---- A finger on the ring of a tablet's wide stage ----
  // 2026-12-24: the pressed button ran 30px towards the centre, from under the
  // finger, and the release opened nothing.
  {
    const context = await browser.newContext({
      viewport: { width: 1180, height: 820 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();
    const finger = await context.newCDPSession(page);
    await page.goto(`${base}/riders/saga`, { waitUntil: "networkidle" });
    await settle(page, 1500);
    for (const name of ["dossier-index", "identity-records", "form-records", "dossier-profile"]) {
      await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
      await settle(page);
      const box = await page.locator(`#dossier-orbit-tab-${name}`).boundingBox();
      const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      await finger.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
      await settle(page, 200);
      await finger.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await settle(page, 600);
      const open = await part(page);
      check(`1180 /riders/saga: a finger on the ring opens ${name}`, open === name, open);
    }
    await context.close();
  }

  // ---- S-Quasar's chapters in the menu (2026-12-04: 形態段階 joined the list) ----
  for (const [width, height, touch] of [
    [1440, 900, false],
    [390, 844, true],
    [320, 700, true],
  ]) {
    const context = await browser.newContext({
      viewport: { width, height },
      hasTouch: touch,
      isMobile: touch,
    });
    const page = await context.newPage();
    await page.goto(`${base}/rexonance-saga-s-quasar`, { waitUntil: "networkidle" });
    await settle(page, 1500);
    await openMenu(page);
    await page.evaluate(() => document.getElementById("command-atlas-tab-sections").click());
    await settle(page, 700);
    const rows = await page.evaluate(() =>
      [...document.querySelectorAll('#command-atlas-sections a[href*="rexonance-saga-s-quasar#"]')].map(
        (link) => {
          const box = link.getBoundingClientRect();
          return [link.textContent.trim(), link.getAttribute("href").split("#")[1], Math.round(box.height)];
        },
      ),
    );
    check(
      `${width}: S-Quasar lists its seven chapters, 形態段階 between 装着 and 性能比較`,
      JSON.stringify(rows.map(([label, hash]) => [label, hash])) ===
        JSON.stringify([
          ["トップ", "top"],
          ["概要", "overview"],
          ["装着", "assembly"],
          ["形態段階", "forms"],
          ["性能比較", "performance"],
          ["必殺技", "finishers"],
          ["設定資料", "record"],
        ]),
      JSON.stringify(rows),
    );
    check(`${width}: every S-Quasar chapter row is a 44px target`, rows.every(([, , height]) => height >= 44), rows.map((row) => row[2]).join());
    await page.locator('#command-atlas-sections a[href$="#forms"]').click();
    await page.waitForURL(/#forms$/);
    await settle(page, 1200);
    const landed = await page.evaluate(() => {
      const heading = document.querySelector("#forms h2").getBoundingClientRect();
      const bar = document.querySelector(".tb-nav-shell").getBoundingClientRect();
      return heading.top >= bar.bottom - 1 && heading.top < innerHeight;
    });
    check(`${width}: the menu's 形態段階 lands on its heading below the bar`, landed);
    check(`${width}: S-Quasar menu: no sideways overflow`, (await overflow(page)) <= 0);
    await context.close();
  }

  // The focused floating control must survive an automatic hand-off. A
  // direct focus() check after the move misses the one-frame blur to body.
  for (const slug of ["opus", "rex-loi"]) {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      reducedMotion: "reduce",
    });
    try {
      await page.goto(`${base}/managers/${slug}`, { waitUntil: "domcontentloaded" });
      await page.locator('main #dossier-index[role="tabpanel"]').waitFor({ state: "attached" });
      const ciel = page.locator(".ciel-button");
      await ciel.waitFor();
      await page.locator("#dossier-orbit-tab-dossier-profile").press("ArrowRight");
      await settle(page);
      check(
        `${slug}: arrow navigation keeps focus on the compact reading bar`,
        await page.locator("#dossier-reader-link-dossier-index:focus-visible").isVisible(),
      );
      // Use actual traversal rather than programmatically focusing Ciel after a click.
      for (let i = 0; i < 20 && !(await ciel.evaluate((el) => el === document.activeElement)); i++) {
        await page.keyboard.press("Shift+Tab");
      }
      await settle(page);
      const focused = () =>
        ciel.evaluate((el) => {
          const rect = el.getBoundingClientRect();
          const style = getComputedStyle(el);
          return (
            el === document.activeElement &&
            el.matches(":focus-visible") &&
            style.visibility === "visible" &&
            Number(style.opacity) > 0.99 &&
            rect.left >= -1 &&
            rect.right <= innerWidth + 1 &&
            rect.width >= el.offsetWidth - 1
          );
        });
      check(`${slug}: keyboard focus restores the whole Ciel control`, await focused());
      await ciel.evaluate((el) => {
        el.addEventListener("blur", () => el.setAttribute("data-test-blurred", "true"), {
          once: true,
        });
      });
      for (const key of ["PageDown", "PageDown", "End", "Home"]) {
        await page.keyboard.press(key);
        await settle(page);
        check(
          `${slug}: Ciel retains keyboard focus through ${key}`,
          (await focused()) && (await ciel.getAttribute("data-test-blurred")) === null,
        );
      }
    } finally {
      await page.close();
    }
  }

  // ---- Reduced motion: no motion ----
  {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      reducedMotion: "reduce",
    });
    const page = await context.newPage();
    await page.goto(`${base}/riders/saga`, { waitUntil: "networkidle" });
    await settle(page);
    await page.evaluate(() => document.getElementById("dossier-orbit-tab-dossier-index").click());
    await page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
    );
    check(
      "reduced motion: nothing runs in the dossier",
      (await running(page, ".dossier-orbit, #dossier-index, #dossier-profile")) === 0,
    );
    await page.locator(".side-panel-trigger").first().click();
    await settle(page, 600);
    await page.evaluate(() => document.getElementById("command-atlas-tab-system").click());
    await page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
    );
    check(
      "reduced motion: nothing runs in the menu",
      (await running(page, "#site-side-panel")) === 0,
    );
    await context.close();
  }
} finally {
  await browser.close();
}

const failed = results.filter((row) => !row.pass);
assert.equal(
  failed.length,
  0,
  `${failed.length} checks failed: ${failed.map((row) => row.name).join("; ")}`,
);
console.log(`${results.length}/${results.length} orbit menu and dossier checks passed`);
