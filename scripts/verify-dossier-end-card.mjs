// The end of a character file (DossierNav): the previous file, the index
// (一覧へ戻る) with the roster rail, then the next person's card, one row
// each, in the source's order, so what Tab reaches next is what sits next on
// the screen. Checks, at phone, tablet and desktop sizes, on a middle file, a
// first, a last and a list of one: no block overlaps another, every link is
// the element under its own centre (nothing covers it), the links' DOM order
// reads down the screen, and the next file's numeral stays above its name.
// Then, at 390px on a middle file, the return link and a roster tile are
// pressed and land where they say. Last, while a form card's words hold
// beside the art on a short split stage, its first line stays clear of the
// sticky chapter ruler.
//
//   BASE_URL=http://127.0.0.1:8713 PW_BROWSER_CHANNEL=chrome node scripts/verify-dossier-end-card.mjs
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";

const engine = process.env.PW_ENGINE === "webkit" ? webkit : chromium;
// macOS WebKit uses Option-Tab to include links in sequential keyboard navigation.
const linkTab = engine === webkit && process.platform === "darwin" ? "Alt+Tab" : "Tab";
const browser = await engine.launch(
  engine === chromium ? { channel: process.env.PW_BROWSER_CHANNEL || "chrome" } : {},
);
const base = process.env.BASE_URL || process.env.BASE || "http://localhost:8082";

async function settle(page) {
  await page.waitForFunction(
    () =>
      document.documentElement.dataset.scrollMotionReady === "true" &&
      !document.documentElement.hasAttribute("data-route-scroll-settling"),
  );
  await page.waitForTimeout(600);
}

/** Scrolls to the document offset `target(document)` returns, until it holds
 * (a load-time restore can still reset the scroll once). */
async function scrollToStable(page, target) {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const top = await page.evaluate(`(() => {
      const top = Math.round((${target})(document));
      scrollTo({ top, behavior: "instant" });
      return Math.min(top, document.documentElement.scrollHeight - innerHeight);
    })()`);
    await page.waitForTimeout(250);
    if (Math.abs((await page.evaluate(() => scrollY)) - top) < 3) return;
  }
  throw new Error("the scroll did not hold");
}

async function checkEnd(page, label) {
  await scrollToStable(
    page,
    "(d) => d.querySelector('.manager-pagination').getBoundingClientRect().top + scrollY - 140",
  );
  const result = await page.evaluate(async () => {
    const problems = [];
    const nav = document.querySelector(".manager-pagination");
    const blocks = [
      nav.querySelector(":scope > a:first-child"),
      nav.querySelector(":scope > .manager-pagination-index"),
      nav.querySelector(":scope > a:last-child:not(:first-child)"),
    ].filter(Boolean);
    const rects = blocks.map((block) => block.getBoundingClientRect());
    for (let i = 1; i < rects.length; i += 1) {
      if (rects[i].top < rects[i - 1].bottom - 1) {
        problems.push(
          `block ${i} starts at ${rects[i].top} above block ${i - 1}'s end ${rects[i - 1].bottom}`,
        );
      }
    }
    const links = [...nav.querySelectorAll("a[href]")];
    const tops = links.map((link) => link.getBoundingClientRect().top + scrollY);
    // Owner (2026-11-22: 円環型の構成), 2026-11-23: on six and eight files the
    // roster is a ring (styles-ring-dossier.css). Its links read clockwise
    // from the top in the list's order, so within the ring "what sits next"
    // is the next file round the ring, not the next one down the screen.
    const roster = nav.querySelector(".dossier-roster");
    const ring =
      roster && getComputedStyle(roster.querySelector("li")).position === "absolute" ? roster : null;
    const onRing = (link) => Boolean(ring && ring.contains(link));
    for (let i = 1; i < links.length; i += 1) {
      if (onRing(links[i]) && onRing(links[i - 1])) continue;
      // 2026-11-23: on the split stage the index's links stand in the left
      // column and the roster in the right one (the world-map link joined the
      // index after this check was written). Side by side reads across.
      const here = links[i].getBoundingClientRect();
      const before = links[i - 1].getBoundingClientRect();
      if (here.left >= before.right - 1) continue;
      if (tops[i] < tops[i - 1] - 4) {
        problems.push(
          `${links[i].getAttribute("aria-label")} (${Math.round(tops[i])}) sits above ${links[i - 1].getAttribute("aria-label")} (${Math.round(tops[i - 1])})`,
        );
      }
    }
    if (ring) {
      const box = ring.getBoundingClientRect();
      const angles = links.filter(onRing).map((link) => {
        const tile = link.getBoundingClientRect();
        const x = tile.left + tile.width / 2 - (box.left + box.width / 2);
        const y = tile.top + tile.height / 2 - (box.top + box.height / 2);
        // 0 at the top, growing clockwise; the top tile may sit a hair left of it.
        const angle = ((Math.atan2(x, -y) * 180) / Math.PI + 360) % 360;
        return angle > 355 ? angle - 360 : angle;
      });
      for (let i = 1; i < angles.length; i += 1) {
        if (angles[i] <= angles[i - 1]) {
          problems.push(`ring tile ${i} (${Math.round(angles[i])}°) is not clockwise of tile ${i - 1} (${Math.round(angles[i - 1])}°)`);
        }
      }
    }
    for (const link of links) {
      link.scrollIntoView({ block: "center", behavior: "instant" });
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const box = link.getBoundingClientRect();
      const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
      if (!hit || !(hit === link || link.contains(hit))) {
        problems.push(
          `${link.getAttribute("aria-label")} is covered by ${hit?.closest("a")?.getAttribute("aria-label") ?? hit?.className ?? "nothing"}`,
        );
      }
    }
    const next = blocks.find((block) => block.matches("a:last-child:not(:first-child)"));
    const numeral = next?.querySelector(".dossier-nav-numeral");
    if (numeral && getComputedStyle(numeral).display !== "none") {
      const numeralBox = numeral.getBoundingClientRect();
      const name = next.querySelector(":scope > b").getBoundingClientRect();
      // Owner (2026-10-23): 不要なセカンダリラベルを削除（レイアウトで説明）
      // No NEXT FILE caption: the numeral and its rule stand over the name.
      const nameTop = name.top - parseFloat(getComputedStyle(next).rowGap);
      if (numeralBox.bottom > nameTop + 1) {
        problems.push(`numeral ends at ${numeralBox.bottom}, under the name at ${nameTop}`);
      }
    }
    const previous = blocks.find((block) => block.matches("a:first-child"));
    for (const [direction, card] of [
      ["previous", previous],
      ["next", next],
    ]) {
      const name = card?.querySelector(":scope > b");
      const arrow = card?.querySelector(":scope > span:last-child");
      if (name && arrow) {
        const nameBox = name.getBoundingClientRect();
        const arrowBox = arrow.getBoundingClientRect();
        const overlapsArrow =
          nameBox.left < arrowBox.right - 1 &&
          arrowBox.left < nameBox.right - 1 &&
          nameBox.top < arrowBox.bottom - 1 &&
          arrowBox.top < nameBox.bottom - 1;
        if (overlapsArrow) {
          problems.push(`${direction} file name reaches into the arrow's space`);
        }
        if (name.scrollWidth > name.clientWidth + 1) {
          problems.push(`${direction} file name is clipped`);
        }
      }
      const portrait = card?.querySelector(":scope > .dossier-nav-portrait img");
      if (portrait) {
        try {
          await portrait.decode();
        } catch {
          problems.push(`${direction} file portrait did not load`);
        }
        const image = portrait.getBoundingClientRect();
        if (
          image.width < 1 ||
          image.height < 1 ||
          portrait.naturalWidth < 1 ||
          Number(getComputedStyle(portrait).opacity) < 0.85
        ) {
          problems.push(`${direction} file portrait is too faint or has no visible area`);
        }
        if (direction === "previous" && /\d+w(?:,|$)/.test(portrait.srcset)) {
          if (portrait.sizes !== `${Math.round(image.width)}px`) {
            problems.push("previous portrait requests a different width from its thumbnail");
          }
        }
      }
    }
    if (document.documentElement.scrollWidth > innerWidth + 1) problems.push("horizontal scroll");
    return problems;
  });
  assert.deepEqual(result, [], label);
}

const files = [
  "/riders/realm",
  "/riders/argenome",
  "/riders/saga",
  "/riders/cipher",
  "/characters/dante",
];
try {
  for (const viewport of [
    { width: 320, height: 740 },
    { width: 390, height: 844 },
    { width: 834, height: 1194 },
    { width: 1280, height: 609 },
    { width: 1440, height: 900 },
  ]) {
    const page = await browser.newPage({ viewport, hasTouch: viewport.width < 768 });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    for (const path of files) {
      await page.goto(`${base}${path}`);
      await settle(page);
      await checkEnd(page, `${viewport.width}x${viewport.height} ${path}`);
    }
    if (viewport.width === 390) {
      // A middle file (a previous and a next file): the index and the rail
      // are reachable and land where they say.
      await page.goto(`${base}/riders/realm`);
      await settle(page);
      // Keyboard order matches the visible return/map controls before the
      // roster.
      const previous = page.locator(".manager-pagination > a:first-child");
      await previous.focus();
      await page.keyboard.press(linkTab);
      assert.equal(
        await page.evaluate(() =>
          document.activeElement?.matches(".dossier-index-return:not(.is-world-map)"),
        ),
        true,
      );
      await page.keyboard.press(linkTab);
      assert.equal(
        await page.evaluate(() =>
          document.activeElement?.matches(".dossier-index-return.is-world-map"),
        ),
        true,
      );
      // 2026-11-23: the index holds two return links since the world-map
      // link joined it; this step presses the way back to the list.
      const back = page.locator(".manager-pagination .dossier-index-return:not(.is-world-map)");
      await back.evaluate((node) => node.scrollIntoView({ block: "center", behavior: "instant" }));
      await back.click();
      await page.waitForURL("**/world#riders-return");
      await page.goto(`${base}/riders/realm`);
      await settle(page);
      const tile = page.locator('.dossier-roster a[aria-label="ヴァンダールの資料へ"]');
      await tile.evaluate((node) => node.scrollIntoView({ block: "center", behavior: "instant" }));
      await tile.click();
      await page.waitForURL("**/riders/vandal");
    }
    assert.deepEqual(errors, []);
    console.log(`PASS ${viewport.width}x${viewport.height}: end of file order, reach and numeral`);
    await page.close();
  }

  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 1366, height: 768 },
    { width: 1024, height: 768 },
  ]) {
    const page = await browser.newPage({ viewport });
    for (const path of ["/riders/saga", "/riders/cipher"]) {
      await page.goto(`${base}${path}`);
      await settle(page);
      // 2026-11-23: the file is an exploded view; the form records are in
      // the layout once 変身記録 is chosen.
      await page.locator('.dossier-reader a[href="#form-records"]').click();
      await settle(page);
      const cards = await page.locator(".form-pickup-card").count();
      for (let i = 0; i < cards; i += 1) {
        await scrollToStable(
          page,
          `(d) => d.querySelectorAll('.form-pickup-card')[${i}].getBoundingClientRect().top + scrollY + 40`,
        );
        const { kicker, ruler, bottom } = await page.evaluate((index) => {
          const copy = document.querySelectorAll(".form-pickup-copy")[index];
          const shown = [...copy.children].filter(
            (child) => getComputedStyle(child).display !== "none",
          );
          return {
            kicker: copy.firstElementChild.getBoundingClientRect().top,
            ruler: document.querySelector(".dossier-reader").getBoundingClientRect().bottom,
            bottom: shown.at(-1).getBoundingClientRect().bottom,
          };
        }, i);
        const label = `${viewport.width}x${viewport.height} ${path} card ${i}`;
        assert.ok(kicker >= ruler + 8, `${label}: kicker ${kicker} under the ruler ${ruler}`);
        assert.ok(bottom <= viewport.height, `${label}: words end at ${bottom}, past the stage`);
      }
    }
    console.log(
      `PASS ${viewport.width}x${viewport.height}: held words clear the ruler and fit the stage`,
    );
    await page.close();
  }
} finally {
  await browser.close();
}
