import assert from "node:assert/strict";
import { chromium, webkit, devices } from "playwright";
import { mkdir } from "node:fs/promises";

// Chromium CDP touch input is browser-generated; WebKit is layout/interaction
// emulation. Neither substitutes for a physical iPhone Safari test.
const base = process.env.BASE_URL || "http://127.0.0.1:4578";
const artifacts = process.env.ARTIFACT_DIR || "/tmp/iphone-edge-menu-qa";
await mkdir(artifacts, { recursive: true });
const results = [];
// The World menu's ORBIT_REGIONS are always present. The rider subgroups
// and conditionally available rows are not additional tabs.
const regions = ["find", "sections", "special", "stories", "riders", "information", "system"];
async function check(name, fn) {
  try {
    const details = await fn();
    results.push({ name, status: "pass", ...details });
    console.error("PASS", name);
  } catch (error) {
    results.push({ name, status: "fail", error: error.message });
    console.error("FAIL", name, error.message.split("\n")[0]);
  }
}
async function ready(page) {
  // On WebKit the first frame of a new context can still be backgrounded.
  // A server-rendered trigger exists before the visible page is interactive.
  await page.bringToFront();
  await page.goto(new URL("/world", base).href, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(
    () =>
      document.documentElement.dataset.worldPageVisible === "true" &&
      !document.documentElement.hasAttribute("data-route-scroll-settling") &&
      !document.querySelector(".load-gate") &&
      !document.documentElement.hasAttribute("data-loading"),
    null,
    { timeout: 30000 },
  );
  await page.waitForTimeout(1200);
}
async function open(page) {
  await page.locator(".side-panel-trigger:visible").first().click();
  await page.waitForFunction(
    () => {
      const panel = document.querySelector("#site-side-panel");
      if (panel?.dataset.open !== "true") return false;
      const box = panel.getBoundingClientRect();
      return box.width > 0 && box.left >= -1 && box.right <= innerWidth + 1 &&
        !panel.getAnimations().some((a) => a.playState === "running" &&
          ["transform", "translate"].includes(a.transitionProperty));
    },
  );
  await page.waitForTimeout(1100);
}
async function closed(page) {
  await page.waitForFunction(
    () => document.querySelector("#site-side-panel")?.dataset.open === "false",
    null,
    { timeout: 3000 },
  );
}
async function touch(client, x1, y1, x2, y2) {
  await client.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: x1, y: y1 }],
  });
  for (let i = 1; i <= 12; i++) {
    await client.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: x1 + ((x2 - x1) * i) / 12, y: y1 + ((y2 - y1) * i) / 12 }],
    });
    await new Promise((resolve) => setTimeout(resolve, 18));
  }
  await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}
const browsers = [
  ["chromium", chromium, { ...devices["iPhone 13"], defaultBrowserType: undefined }],
  ["webkit", webkit, { ...devices["iPhone 13"] }],
];
for (const [engine, type, device] of browsers) {
  if (process.env.QA_ENGINE && process.env.QA_ENGINE !== engine) continue;
  let browser;
  try {
    browser = await type.launch(
      engine === "chromium"
        ? { channel: process.env.PW_BROWSER_CHANNEL || "chrome", headless: true }
        : { headless: true },
    );
  } catch (e) {
    results.push({ name: engine + " launch", status: "fail", error: e.message });
    continue;
  }
  for (const viewport of [
    { name: "320", width: 320, height: 700 },
    { name: "390", width: 390, height: 844 },
    { name: "landscape", width: 844, height: 390 },
    { name: "short-landscape", width: 568, height: 320 },
    { name: "compact-landscape", width: 480, height: 320 },
    { name: "ipad", width: 1024, height: 768 },
    { name: "desktop", width: 1440, height: 900 },
  ]) {
    if (process.env.QA_VIEWPORTS && !process.env.QA_VIEWPORTS.split(",").includes(viewport.name))
      continue;
    const mobile = ["320", "390", "landscape", "short-landscape", "compact-landscape"].includes(viewport.name);
    const context = await browser.newContext(
      mobile
        ? { ...device, viewport: { width: viewport.width, height: viewport.height } }
        : {
            viewport: { width: viewport.width, height: viewport.height },
            hasTouch: viewport.name === "ipad",
          },
    );
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.setDefaultTimeout(10000);
    const prefix = `${engine}/${viewport.name}`;
    try {
      await ready(page);
      await check(prefix + " trigger, focus and layout", async () => {
        await open(page);
        await page.waitForFunction(() =>
          document.querySelector("#site-side-panel")?.contains(document.activeElement),
        );
        const state = await page.evaluate(() => ({
          overflow: document.documentElement.scrollWidth - innerWidth,
          locked: document.documentElement.dataset.sideMenuOpen,
          panel: document.querySelector("#site-side-panel").getBoundingClientRect().toJSON(),
          vw: innerWidth,
        }));
        assert.ok(state.overflow <= 1, JSON.stringify(state));
        assert.equal(state.locked, "true");
        assert.ok(
          state.panel.left >= -1 && state.panel.right <= state.vw + 1,
          JSON.stringify(state),
        );
        await page.screenshot({ path: `${artifacts}/${engine}-${viewport.name}-open.png` });
      });
      await check(prefix + " heading and first item geometry", async () => {
        const geometry = await page.evaluate(() => {
          const rect = (selector) =>
            document.querySelector(selector)?.getBoundingClientRect().toJSON();
          return {
            heading: rect(".command-atlas-heading"),
            scene: rect("#command-atlas-sections .command-atlas-scene"),
            close: rect(".side-panel-close"),
            title: rect("#command-atlas-sections figcaption"),
          };
        });
        const { heading, scene, close, title } = geometry;
        assert.ok(heading && scene && close && title, JSON.stringify(geometry));
        if (viewport.name === "320" || viewport.name === "390")
          assert.ok(scene.top - heading.bottom < 100, JSON.stringify(geometry));
        if (viewport.name === "landscape" || viewport.name === "short-landscape") {
          const overlapX = Math.min(close.right, title.right) - Math.max(close.left, title.left);
          const overlapY = Math.min(close.bottom, title.bottom) - Math.max(close.top, title.top);
          assert.ok(overlapX <= 0 || overlapY <= 0, JSON.stringify(geometry));
          assert.ok(
            title.right <= viewport.width + 1 && title.left >= -1,
            JSON.stringify(geometry),
          );
        }
      });
      await check(prefix + " every menu region exposes its destinations", async () => {
        const tabs = await page.locator(".command-atlas-index [role=tab]").all();
        const targets = await Promise.all(tabs.map((tab) => tab.getAttribute("aria-controls")));
        assert.equal(new Set(targets).size, tabs.length, "Menu tabs must control distinct regions");
        for (const region of regions) {
          assert.ok(targets.includes("command-atlas-" + region), "Missing menu tab: " + region);
        }
        const visibleLinks = {};
        for (const [index, tab] of tabs.entries()) {
          const id = targets[index];
          assert.match(id, /^command-atlas-[\w-]+$/);
          await tab.click();
          await page.waitForTimeout(viewport.name === "320" ? 1100 : 350);
          assert.equal(await tab.getAttribute("aria-selected"), "true", id);
          if (viewport.name === "320" || viewport.name === "390") {
            // Even between detents, the expanded disc must clear both
            // corners of the centred search key, not just its nearest edge.
            const clearance = await page.evaluate(() => {
              const dial = document.querySelector(".command-atlas-index").getBoundingClientRect();
              const key = document.querySelector(".side-panel-search-dock .side-panel-quick-search").getBoundingClientRect();
              const button = document.querySelector(".command-atlas-index [aria-selected=true]");
              const disc = button.offsetWidth * parseFloat(getComputedStyle(button).getPropertyValue("--orbit-selection-scale"));
              const dx = Math.abs(dial.x + dial.width / 2 - key.x - key.width / 2);
              const dy = Math.abs(dial.y + dial.height / 2 - key.y - key.height / 2);
              return dial.width / 2 - Math.hypot(dx + (key.width + disc) / 2, dy + (key.height + disc) / 2);
            });
            assert.ok(clearance >= 0, "search key intrudes into the dial by " + -clearance + "px");
          }
          if (viewport.name === "320") {
            // WebKit can report "finished" while the previous transform is still
            // attached. Measure once it retires; never poll for non-overlap.
            await page.waitForFunction(() =>
              [...document.querySelectorAll(".command-atlas-index [role=tab]")].every((button) =>
                !button.getAnimations().some((a) => a.transitionProperty === "transform"),
              ),
            );
            const overlaps = await page.evaluate(() => {
              const items = [
                ...document.querySelectorAll(".command-atlas-index [role=tab]"),
                document.querySelector(".side-panel-search-dock .side-panel-quick-search"),
              ];
              return items.flatMap((a, i) =>
                items.slice(i + 1).flatMap((b) => {
                  const x = a.getBoundingClientRect(),
                    y = b.getBoundingClientRect();
                  return Math.min(x.right, y.right) - Math.max(x.left, y.left) > 0.1 &&
                    Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top) > 0.1
                    ? [[a.textContent.trim(), b.textContent.trim()]]
                    : [];
                }),
              );
            });
            assert.deepEqual(
              overlaps,
              [],
              `overlapping target rectangles: ${JSON.stringify(overlaps)}`,
            );
          }
          if (
            viewport.name === "390" &&
            ["command-atlas-sections", "command-atlas-find"].includes(id)
          )
            await page.screenshot({ path: `${artifacts}/${engine}-390-${id}.png` });
          if (
            viewport.name === "390" &&
            ["command-atlas-sections", "command-atlas-find"].includes(id)
          ) {
            const sizes = await page.locator("#" + id).evaluate((group) => {
              const container = group.querySelector(".side-panel-links").getBoundingClientRect();
              const selector =
                group.id === "command-atlas-sections"
                  ? ".side-panel-links > a"
                  : ".command-atlas-record";
              return {
                container: container.toJSON(),
                items: [...group.querySelectorAll(selector)]
                  .filter((el) => el.getClientRects().length)
                  .map((el) => ({
                    box: el.getBoundingClientRect().toJSON(),
                    image: el.querySelector("img")?.getBoundingClientRect().toJSON(),
                    label: el.querySelector("span")?.getBoundingClientRect().toJSON(),
                  })),
              };
            });
            const expected = id === "command-atlas-sections" ? 5 : 4;
            assert.equal(sizes.items.length, expected, JSON.stringify(sizes));
            if (id === "command-atlas-sections") {
              for (const { box } of sizes.items)
                assert.ok(box.width >= sizes.container.width * 0.9, JSON.stringify(sizes));
            } else {
              const boxes = sizes.items.map((item) => item.box);
              assert.ok(
                Math.abs(boxes[0].top - boxes[1].top) < 3 &&
                  Math.abs(boxes[2].top - boxes[3].top) < 3 &&
                  boxes[2].top > boxes[0].bottom &&
                  boxes[0].right <= boxes[1].left + 1,
                JSON.stringify(sizes),
              );
              for (const { box, image, label } of sizes.items) {
                assert.ok(
                  image &&
                    label &&
                    image.width >= box.width * 0.8 &&
                    label.top >= image.bottom - 2 &&
                    label.bottom <= box.bottom + 1,
                  JSON.stringify(sizes),
                );
              }
            }
          }
          const region = page.locator("#" + id);
          assert.ok((await region.locator("a,button,input").count()) > 0, id);
          if (id === "command-atlas-information") {
            const cover = region.locator('a[href="/gallery"] img');
            await cover.scrollIntoViewIfNeeded();
            const loaded = await cover.evaluate(async (image) => {
              await image.decode();
              return image.naturalWidth > 0 && image.naturalHeight > 0;
            });
            assert.ok(loaded, "the gallery cover must decode");
          }
          if (id === "command-atlas-system") {
            // Images are requested only when this directory opens. Keep the
            // opening title clear of the Japanese label, including on touch.
            const art = region.locator(".atlas-route-art");
            await art.last().scrollIntoViewIfNeeded();
            const assets = await art.evaluateAll(async (images) => {
              await Promise.all(images.map((image) => image.decode()));
              return images.map((image) => {
                const link = image.closest("a");
                const label = link.querySelector("span").getBoundingClientRect();
                const box = image.getBoundingClientRect();
                return {
                  loaded: image.naturalWidth > 0 && image.naturalHeight > 0,
                  fits: link.scrollWidth <= link.clientWidth + 1 && box.width > 0,
                  separate: !image.classList.contains("atlas-opening-art") || label.right <= box.left + 1,
                };
              });
            });
            assert.equal(assets.length, 2);
            assert.ok(assets.every((a) => a.loaded && a.fits && a.separate), JSON.stringify(assets));
            const settings = await region.locator(".side-panel-quality").evaluate((row) => {
              const legend = row.querySelector("legend").getBoundingClientRect();
              const track = row.querySelector(".side-panel-segments").getBoundingClientRect();
              return { right: legend.right, left: track.left, gap: Math.abs(legend.y + legend.height / 2 - track.y - track.height / 2) };
            });
            assert.ok(settings.right < settings.left && settings.gap <= 2, JSON.stringify(settings));
          }
          if (id === "command-atlas-sections" && ["short-landscape", "compact-landscape"].includes(viewport.name)) {
            const story = region.getByRole("link", { name: "ストーリー", exact: true });
            const lines = await story.locator("span").first().evaluate((label) => {
              const range = document.createRange();
              range.selectNodeContents(label);
              return new Set([...range.getClientRects()].filter(r => r.width).map(r => Math.round(r.top))).size;
            });
            assert.equal(lines, 1, "the prolonged sound mark belongs beside the story title");
            const list = await region.boundingBox();
            const dial = await page.locator(".command-atlas-index").boundingBox();
            assert.ok(dial.x + dial.width <= list.x, "the short landscape dial must stay beside the chapters");
          }
          const links = region.locator("a[href]:visible");
          visibleLinks[id] = await links.count();
          assert.ok(visibleLinks[id] > 0, "No visible destination in " + id);
          const last = links.last();
          await last.scrollIntoViewIfNeeded();
          await last.click({ trial: true });
        }
        return { visibleLinks };
      });
      if (viewport.name === "short-landscape")
        await check(prefix + " search and selected label fit", async () => {
          await page.locator("#command-atlas-tab-sections").click();
          await page.waitForTimeout(1100);
          const geometry = await page.evaluate(() => {
            const search = document.querySelector(
              ".side-panel-search-dock .side-panel-quick-search",
            );
            const label = search.querySelector("span");
            const selected = document.querySelector("#command-atlas-tab-sections > span");
            const range = document.createRange();
            range.selectNodeContents(selected);
            return {
              button: search.getBoundingClientRect().toJSON(),
              label: label.getBoundingClientRect().toJSON(),
              textHeight: range.getBoundingClientRect().height,
              fontSize: parseFloat(getComputedStyle(selected).fontSize),
            };
          });
          assert.ok(
            geometry.label.left >= geometry.button.left - 1 &&
              geometry.label.right <= geometry.button.right + 1,
            JSON.stringify(geometry),
          );
          assert.ok(geometry.textHeight <= geometry.fontSize * 1.6, JSON.stringify(geometry));
        });
      await check(prefix + " central search is independently clickable", async () => {
        const search = page.locator(".side-panel-search-dock .side-panel-quick-search");
        await search.click({ trial: true });
      });
      await check(prefix + " Escape closes and releases lock", async () => {
        await page.keyboard.press("Escape");
        await closed(page);
        await page.waitForTimeout(300);
        assert.notEqual(
          await page.evaluate(() => document.documentElement.dataset.sideMenuOpen),
          "true",
        );
      });
      if (engine === "webkit" && mobile) {
        await check(prefix + " synthetic TouchEvent edge swipe opens", async () => {
          await page.evaluate(
            async ({ width, height }) => {
              const target = document.elementFromPoint(width - 2, height / 2);
              const send = (type, x) => {
                const touch = document.createTouch(window, target, 1, x, height / 2, x, height / 2);
                const changed = document.createTouchList(touch);
                const active = type === "touchend" ? document.createTouchList() : changed;
                target.dispatchEvent(
                  new TouchEvent(type, {
                    bubbles: true,
                    cancelable: true,
                    touches: active,
                    targetTouches: active,
                    changedTouches: changed,
                  }),
                );
              };
              send("touchstart", width - 2);
              send("touchmove", width - 30);
              send("touchmove", width - 100);
              send("touchend", width - 180);
            },
            { width: viewport.width, height: viewport.height },
          );
          await page.waitForFunction(
            () => document.querySelector("#site-side-panel")?.dataset.open === "true",
            null,
            { timeout: 3000 },
          );
          await page.keyboard.press("Escape");
          await closed(page);
        });
      }
      if (engine === "chromium" && mobile) {
        const client = await context.newCDPSession(page);
        await check(prefix + " edge swipe opens", async () => {
          await touch(
            client,
            viewport.width - 2,
            Math.round(viewport.height * 0.5),
            viewport.width - 200,
            Math.round(viewport.height * 0.5),
          );
          await page.waitForFunction(
            () => document.querySelector("#site-side-panel")?.dataset.open === "true",
            null,
            { timeout: 3000 },
          );
        });
        await check(prefix + " swipe closes", async () => {
          if ((await page.locator("#site-side-panel").getAttribute("data-open")) !== "true")
            await open(page);
          // data-open changes before the panel slides into view. Measuring
          // mid-slide can put the start outside the screen or send a short
          // stroke that never crosses the 72px close threshold.
          await page.waitForFunction(
            () => {
              const panel = document.getElementById("site-side-panel");
              const box = panel?.getBoundingClientRect();
              return (
                panel?.dataset.open === "true" &&
                box.width > 0 &&
                box.left >= -1 &&
                box.right <= innerWidth + 1
              );
            },
            null,
            { timeout: 3000 },
          );
          // C1 (2026-12-17): a press in the first 350ms the menu is on
          // screen is a double tap's second tap and starts no swipe. A
          // reader's closing swipe comes after it has seen the menu.
          await page.waitForTimeout(400);
          const panel = page.locator("#site-side-panel");
          const box = await panel.boundingBox();
          const landscape = viewport.name.includes("landscape");
          const start = landscape ? viewport.width * 0.55 : box.x + Math.min(box.width - 10, 80);
          const end = landscape ? viewport.width - 4 : Math.min(viewport.width - 4, box.x + 260);
          const y = viewport.height * (landscape ? 0.9 : 0.68);
          assert.ok(end - start > 72, "send a full closing swipe");
          assert.ok(
            await panel.evaluate(
              (node, [x, y]) => node.contains(document.elementFromPoint(x, y)),
              [start, y],
            ),
            "the swipe starts on the open menu",
          );
          await touch(client, start, y, end, y);
          await closed(page);
        });
        await check(prefix + " horizontal tabs remain actionable", async () => {
          await page.goto(new URL("/world", base).href, { waitUntil: "domcontentloaded" });
          const rail = page.locator(".manager-archive-tabs");
          await rail.scrollIntoViewIfNeeded();
          const tabs = rail.locator("button[role=tab]");
          const railBox = await rail.boundingBox();
          assert.ok(railBox);
          await touch(
            client,
            railBox.x + railBox.width * 0.8,
            railBox.y + railBox.height / 2,
            railBox.x + railBox.width * 0.25,
            railBox.y + railBox.height / 2,
          );
          assert.equal(await page.locator("#site-side-panel").getAttribute("data-open"), "false");
          await tabs.nth(1).click();
          await page.waitForFunction(
            () =>
              document
                .querySelectorAll(".manager-archive-tabs button[role=tab]")[1]
                ?.getAttribute("aria-selected") === "true",
          );
          assert.equal(await page.locator("#site-side-panel").getAttribute("data-open"), "false");
        });
        await check(prefix + " browser Back closes menu and releases lock", async () => {
          await page.goto(new URL("/world#story", base).href, { waitUntil: "domcontentloaded" });
          await page.evaluate(() => history.pushState({}, "", "#riders"));
          await open(page);
          await page.goBack();
          await closed(page);
          await page.waitForTimeout(200);
          assert.notEqual(
            await page.evaluate(() => document.documentElement.dataset.sideMenuOpen),
            "true",
          );
        });
        await check(prefix + " vertical edge gesture does not open", async () => {
          await touch(
            client,
            viewport.width - 3,
            viewport.height * 0.35,
            viewport.width - 5,
            viewport.height * 0.7,
          );
          await closed(page);
        });
      }
    } catch (e) {
      results.push({ name: prefix + " setup", status: "fail", error: e.message });
    }
    await context.close();
    await check(prefix + " no uncaught page errors", () => assert.deepEqual(errors, []));
  }
  await browser.close();
}
console.log(JSON.stringify(results, null, 2));
if (results.some((result) => result.status === "fail")) process.exitCode = 1;
