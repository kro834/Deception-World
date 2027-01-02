// Run against a locally built preview: BASE_URL=http://127.0.0.1:4343 node scripts/verify-menu-roster-redesign.mjs
// Browser viewport emulation does not replace a physical device check.
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { localUrl } from "./harness/runtime.mjs";
import { DREAM_CAST_ROSTER } from "../src/components/dream-chapter/dream-chapter-data.ts";

const expectedDreamDeaths = DREAM_CAST_ROSTER.filter((entry) => entry.death).map((entry) => ({
  name: entry.name,
  death: entry.death,
  quote: entry.line,
}));
for (const name of ["星熊勇儀", "Dyna・Mite", "博麗芽依"]) {
  assert.ok(expectedDreamDeaths.some((entry) => entry.name === name), `Missing death record for ${name}`);
}

const base = localUrl(process.env.BASE_URL || "http://127.0.0.1:8082");
const engines = (process.env.MENU_ENGINES || "chrome,webkit").split(",");
for (const engine of engines) {
  assert.ok(engine === "chrome" || engine === "webkit", `Unsupported browser: ${engine}`);
  const browser = await (engine === "webkit" ? webkit : chromium).launch(
    engine === "chrome" ? { channel: process.env.PW_BROWSER_CHANNEL || "chrome" } : {},
  );
  try {
    for (const [width, height] of [
      [320, 740],
      [390, 844],
      [1440, 900],
    ]) {
      const page = await browser.newPage({ viewport: { width, height }, reducedMotion: "reduce" });
      try {
        await page.goto(`${base}/world`, { waitUntil: "domcontentloaded" });
        await page.waitForFunction(
          () =>
            !document.querySelector(".load-gate") &&
            !document.documentElement.hasAttribute("data-loading"),
        );
        await page.locator(".side-panel-trigger").first().waitFor({ state: "visible" });
        await page.locator(".side-panel-trigger").first().click();
        await page.locator('#site-side-panel[data-open="true"]').waitFor();
        await page.locator("#command-atlas-tab-special").click();
        await page
          .locator("#command-atlas-special .side-panel-links > a img")
          .last()
          .waitFor({ state: "attached" });
        await page
          .locator("#command-atlas-special .side-panel-links > a img")
          .evaluateAll((images) => Promise.all(images.map((image) => image.decode())));
        await page.waitForFunction(() =>
          [...document.querySelectorAll("#command-atlas-special .side-panel-links > a")].every(
            (el) => el.getAnimations().length === 0,
          ),
        );
        const menu = await page
          .locator("#command-atlas-special .side-panel-links")
          .evaluate((list) => ({
            after: getComputedStyle(document.querySelector(".command-atlas-index"), "::after")
              .content,
            links: [...list.querySelectorAll(":scope > a")].map((el) => {
              const r = el.getBoundingClientRect(),
                img = el.querySelector("img"),
                label = el.querySelector("span");
              return {
                text: el.innerText.trim(),
                x: r.x,
                y: r.y,
                width: r.width,
                height: r.height,
                labelWidth: label?.getBoundingClientRect().width,
                imageLoaded: !!img && img.complete && img.naturalWidth > 0,
                clipped: el.scrollWidth > el.clientWidth + 1,
              };
            }),
          }));
        assert.equal(menu.links.length, 6, `${engine} ${width}: six works`);
        for (const row of menu.links) {
          assert.ok(
            row.imageLoaded && !row.clipped && row.labelWidth > 65 && row.height < 135,
            `${engine} ${width}: work row is readable: ${JSON.stringify(row)}`,
          );
        }
        for (let i = 1; i < menu.links.length; i++) {
          const prev = menu.links[i - 1],
            row = menu.links[i];
          assert.ok(row.y >= prev.y - 2, `${engine} ${width}: work order`);
        }
        if (width < 600) assert.equal(menu.after, "none", `${engine} ${width}: stray dial dot`);
        await page.keyboard.press("Escape");
        assert.equal(await page.locator("#site-side-panel").getAttribute("data-open"), "false");
        await page.locator("#cast-roster").scrollIntoViewIfNeeded();
        const cards = page.locator('#cast-roster .wa-person[data-deceased="true"]');
        await cards.first().waitFor({ timeout: 30000 });
        assert.equal(await cards.count(), 5);
        for (let i = 0; i < 5; i++) {
          const card = cards.nth(i);
          await card.scrollIntoViewIfNeeded();
          for (const open of [false, true]) {
            if (open) {
              // A press schedules the phrase fit about 180 ms later
              // (phrase-fit.js). That pass can re-wrap the card opened before
              // this one and move this card's switch from under the pointer
              // between the press and its release: the click then lands on
              // the card and nothing opens (WebKit, 2026-12-04: アザト's
              // PROFILE stayed closed about once in seven runs). A reader
              // presses a card at rest, so wait until this one is.
              await card.evaluate(
                (el) =>
                  new Promise((resolve) => {
                    let last = "";
                    let same = 0;
                    const tick = () => {
                      const box = el.querySelector("summary").getBoundingClientRect();
                      const now = `${box.left.toFixed(1)},${box.top.toFixed(1)}`;
                      same = now === last ? same + 1 : 0;
                      last = now;
                      if (same >= 15) resolve();
                      else requestAnimationFrame(tick);
                    };
                    requestAnimationFrame(tick);
                  }),
              );
              await card.locator("summary").click();
            }
            const bounds = await card.evaluate((el) => {
              const note = el.querySelector(".wa-person-death").getBoundingClientRect();
              const summary = el.querySelector("summary").getBoundingClientRect();
              return {
                name: el.querySelector("h3").textContent,
                noteBottom: note.bottom,
                summaryTop: summary.top,
                open: el.querySelector("details").open,
                filter: getComputedStyle(el.querySelector(".wa-portrait")).filter,
              };
            });
            assert.ok(
              bounds.noteBottom <= bounds.summaryTop + 1 && bounds.open === open,
              `${engine} ${width}: death text and PROFILE overlap: ${JSON.stringify(bounds)}`,
            );
            assert.match(
              bounds.filter,
              /grayscale\(1\)/,
              `${bounds.name}: portrait should be grey`,
            );
          }
        }
        const living = await page
          .locator("#cast-roster .wa-person:not([data-deceased]) .wa-portrait")
          .first()
          .evaluate((el) => getComputedStyle(el).filter);
        assert.doesNotMatch(living, /grayscale\(1\)/, "living portrait remains in colour");
        await page.goto(`${base}/dream-chapter`, { waitUntil: "domcontentloaded" });
        await page.locator("#cast-roster > .dream-section-fold > summary").press("Enter");
        const dreams = page.locator('#cast-roster [data-deceased="true"]');
        await dreams.first().waitFor({ timeout: 30000 });
        assert.equal(await dreams.count(), expectedDreamDeaths.length);
        const renderedDreamDeaths = await dreams.evaluateAll((cards) =>
          cards.map((el) => ({
            name: el.querySelector("h3")?.textContent.trim(),
            death: el.querySelector(".dream-roster-death")?.textContent.trim(),
            quote: el
              .querySelector(".dream-annex-quote blockquote p")
              ?.textContent.trim()
              .replace(/^「|」$/g, ""),
          })),
        );
        assert.deepEqual(
          renderedDreamDeaths,
          expectedDreamDeaths,
          `${engine} ${width}: Dream deaths match the canon roster`,
        );
        for (let i = 0; i < expectedDreamDeaths.length; i++) {
          const card = dreams.nth(i);
          await card.scrollIntoViewIfNeeded();
          const bounds = await card.evaluate((el) => {
            const name = el.querySelector("h3").getBoundingClientRect(),
              death = el.querySelector(".dream-roster-death").getBoundingClientRect(),
              quote = el.querySelector(".dream-annex-quote").getBoundingClientRect();
            const separate = (a, b) =>
              a.right <= b.left + 1 ||
              b.right <= a.left + 1 ||
              a.bottom <= b.top + 1 ||
              b.bottom <= a.top + 1;
            const heading = el.querySelector("h3"),
              record = el.querySelector(".dream-roster-death"),
              citation = el.querySelector(".dream-annex-quote");
            return {
              name: heading.textContent,
              nameDeathSeparate: separate(name, death),
              deathQuoteSeparate: separate(death, quote),
              ordered:
                Boolean(
                  heading.compareDocumentPosition(record) & Node.DOCUMENT_POSITION_FOLLOWING,
                ) &&
                Boolean(
                  record.compareDocumentPosition(citation) & Node.DOCUMENT_POSITION_FOLLOWING,
                ),
            };
          });
          assert.ok(
            bounds.nameDeathSeparate && bounds.deathQuoteSeparate && bounds.ordered,
            `${engine} ${width}: Dream card order or overlap: ${JSON.stringify(bounds)}`,
          );
        }
        assert.ok(
          await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
          `${engine} ${width}: overflow`,
        );
        console.log(`PASS ${engine} ${width}: menu and both rosters`);
      } finally {
        await page.close();
      }
    }
  } finally {
    await browser.close();
  }
}
