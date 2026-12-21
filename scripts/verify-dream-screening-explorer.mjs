import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium, webkit } from "playwright";
import { checkedUrl } from "./browser-guard.mjs";
import { DREAM_POSTERS } from "../src/components/dream-chapter/dream-chapter-data.ts";
import { DREAM_PROGRAMME_PRINTS } from "../src/lib/thumbnail-images.ts";

const base = checkedUrl(process.env.BASE_URL || "http://127.0.0.1:8574");
const engine = process.env.PW_ENGINE === "webkit" ? webkit : chromium;
const engineName = process.env.PW_ENGINE === "webkit" ? "webkit" : "chromium";
const reducedMotion = process.env.PW_MOTION === "full" ? "no-preference" : "reduce";
const browser = await engine.launch(
  engine === chromium ? { channel: process.env.PW_BROWSER_CHANNEL || "chrome" } : undefined,
);
const output = process.env.AUDIT_OUT || `/tmp/dream-screening-explorer-${engineName}`;
const availableViewports = [
  { name: "320x640", width: 320, height: 640, hasTouch: true },
  { name: "390x844", width: 390, height: 844, hasTouch: true },
  { name: "1024x768-landscape", width: 1024, height: 768, hasTouch: false },
  { name: "1440x900", width: 1440, height: 900, hasTouch: false },
];
const requestedViewports = process.env.PW_VIEWPORTS?.split(",").map((name) => name.trim());
const viewports = requestedViewports?.length
  ? availableViewports.filter((viewport) => requestedViewports.includes(viewport.name))
  : availableViewports;

await mkdir(output, { recursive: true });

async function countResults(page) {
  await page.waitForFunction(() =>
    Boolean(document.querySelector(".dream-record-count")?.textContent?.match(/^\d+件の記録/)),
  );
  const text = (await page.locator(".dream-record-count").textContent())?.trim() ?? "";
  const match = text.match(/^(\d+)件の記録/);
  assert.ok(match, `Unexpected record count text: ${text}`);
  return Number(match[1]);
}

async function activate(locator, viewport) {
  if (viewport.hasTouch) await locator.tap();
  else await locator.click();
}

async function waitForHydration(page, selector) {
  await page.locator(selector).first().waitFor({ state: "visible" });
  await page.waitForFunction((target) => {
    const element = document.querySelector(target);
    return element && Object.keys(element).some((key) => key.startsWith("__reactProps"));
  }, selector);
}

async function setFilter(page, index, value) {
  await page.locator(".dream-record-filters select").nth(index).selectOption(value);
  await page.waitForFunction(() => {
    const count = document.querySelector(".dream-record-count")?.textContent;
    return Boolean(count?.match(/^\d+件の記録/));
  });
}

async function noHorizontalOverflow(page, label) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert.ok(overflow <= 1, `${label}: horizontal overflow ${overflow}px`);
}

async function installScreeningInputTrace(page) {
  await page.evaluate(() => {
    window.__screeningInputTrace = [];
    window.__screeningNodeIds = new WeakMap();
    window.__screeningNextNodeId = 1;
    window.__screeningPointerDownNodes = new Map();
    const types = ["pointerdown", "pointerup", "touchstart", "touchend", "click"];
    const describe = (node) => {
      if (!(node instanceof Element)) return node?.nodeName ?? String(node);
      return `${node.tagName.toLowerCase()}${node.id ? `#${node.id}` : ""}${
        typeof node.className === "string" && node.className.trim()
          ? `.${node.className.trim().replace(/\s+/g, ".")}`
          : ""
      }`;
    };
    for (const type of types) {
      for (const phase of [true, false]) {
        document.addEventListener(
          type,
          (event) => {
            const point = event.changedTouches?.[0] ?? event;
            const x = Number.isFinite(point.clientX) ? point.clientX : null;
            const y = Number.isFinite(point.clientY) ? point.clientY : null;
            const trigger = document.querySelector(".dream-screening-trigger");
            const triggerRect = trigger?.getBoundingClientRect();
            const stage = document.querySelector(".dream-poster-stage");
            const nodes = [
              ["trigger", trigger],
              ["figure", document.querySelector("#dream-poster-panel")],
              ["caption", document.querySelector("#dream-poster-panel > figcaption")],
              ["section", document.querySelector("#posters")],
            ].map(([name, element]) => {
              if (!element) return { name, present: false };
              if (!window.__screeningNodeIds.has(element)) {
                window.__screeningNodeIds.set(element, window.__screeningNextNodeId++);
              }
              const rect = element.getBoundingClientRect();
              const style = getComputedStyle(element);
              return {
                name,
                nodeId: window.__screeningNodeIds.get(element),
                sameAsPointerdown: window.__screeningPointerDownNodes.has(name)
                  ? window.__screeningPointerDownNodes.get(name) === element
                  : null,
                connected: element.isConnected,
                rect: {
                  top: Math.round(rect.top * 10) / 10,
                  right: Math.round(rect.right * 10) / 10,
                  bottom: Math.round(rect.bottom * 10) / 10,
                  left: Math.round(rect.left * 10) / 10,
                },
                clientHeight: element.clientHeight,
                scrollHeight: element.scrollHeight,
                overflow: style.overflow,
                visibility: style.visibility,
                contentVisibility: style.contentVisibility,
                transform: style.transform,
                scale: style.scale,
                html: element.outerHTML.slice(0, 180),
              };
            });
            const entry = {
              type,
              phase: phase ? "capture" : "bubble",
              target: describe(event.target),
              path: event.composedPath().slice(0, 8).map(describe),
              point: x === null || y === null ? null : { x, y },
              elementFromPoint:
                x === null || y === null ? null : describe(document.elementFromPoint(x, y)),
              triggerRect: triggerRect
                ? {
                    top: Math.round(triggerRect.top * 10) / 10,
                    right: Math.round(triggerRect.right * 10) / 10,
                    bottom: Math.round(triggerRect.bottom * 10) / 10,
                    left: Math.round(triggerRect.left * 10) / 10,
                  }
                : null,
              scrollY: Math.round(window.scrollY),
              stage: stage
                ? {
                    transform: getComputedStyle(stage).transform,
                    visibility: getComputedStyle(stage).visibility,
                  }
                : null,
              bodyPosition: getComputedStyle(document.body).position,
              currentPoster: document
                .querySelector("#dream-poster-panel")
                ?.getAttribute("aria-labelledby"),
              selectedPosterTab: document.querySelector(
                ".dream-poster-thumbnails [aria-selected='true']",
              )?.id,
              nodes,
              defaultPrevented: event.defaultPrevented,
              time: Math.round(performance.now()),
            };
            if (type === "pointerdown" && phase) {
              for (const [name, element] of [
                ["trigger", trigger],
                ["figure", document.querySelector("#dream-poster-panel")],
                ["caption", document.querySelector("#dream-poster-panel > figcaption")],
                ["section", document.querySelector("#posters")],
              ]) {
                if (element) window.__screeningPointerDownNodes.set(name, element);
              }
            }
            window.__screeningInputTrace.push(entry);
            queueMicrotask(() => {
              entry.defaultPreventedAfterDispatch = event.defaultPrevented;
            });
          },
          phase,
        );
      }
    }
  });
}

// Hold only the detached console decode, after the room's own copy has loaded.
// A reader can scroll on before the smaller console rendition is ready.
async function checkScreeningReturn(page, viewport, waitForPoster) {
  await page.keyboard.press("ArrowLeft");
  await waitForPoster(15);
  const source = DREAM_POSTERS[14].src;
  const paths = [source, ...DREAM_PROGRAMME_PRINTS[source].variants.map(({ path }) => path)];
  const gate = await page.evaluateHandle((paths) => {
    const decode = HTMLImageElement.prototype.decode;
    const gate = { held: false };
    const wait = new Promise((resolve) => {
      gate.release = () => {
        HTMLImageElement.prototype.decode = decode;
        resolve();
      };
    });
    HTMLImageElement.prototype.decode = async function () {
      await decode.call(this);
      if (!this.isConnected && paths.includes(new URL(this.currentSrc || this.src).pathname)) {
        gate.held = true;
        await wait;
      }
    };
    return gate;
  }, paths);
  const stage = page.locator(".dream-poster-stage");
  try {
    await activate(page.locator(".dream-screening-close"), viewport);
    await page.waitForFunction((gate) => gate.held, gate, { timeout: 5000 });
    const outside = await stage.evaluate(async (node) => {
      window.scrollBy({ top: node.getBoundingClientRect().bottom + 200, behavior: "instant" });
      // Wait for the same visibility boundary as the console, then let React apply the change.
      const entry = await new Promise((resolve) => {
        const observer = new IntersectionObserver(
          ([entry]) => {
            observer.disconnect();
            resolve(entry);
          },
          { rootMargin: "80px 0px" },
        );
        observer.observe(node);
      });
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      return !entry.isIntersecting && node.getBoundingClientRect().bottom < -100;
    });
    assert.ok(outside, "Poster console is outside its visibility margin");
    assert.equal(
      await page
        .locator('#dream-poster-panel[aria-busy="true"][aria-labelledby="dream-poster-tab-0"]')
        .count(),
      1,
      "The first poster stays on display while the return selection is pending offscreen",
    );
  } finally {
    await gate.evaluate((gate) => gate.release());
    await gate.dispose();
  }
  await page.locator("#dream-poster-panel[aria-busy=false]").waitFor({
    state: "attached",
    timeout: 6000,
  });
  await stage.evaluate((node) => node.scrollIntoView({ block: "center", behavior: "instant" }));
  assert.equal(
    await page.locator(".dream-poster-thumbnails [aria-selected=true]").getAttribute("id"),
    "dream-poster-tab-14",
    "Scrolling into the story during decode preserves the poster confirmed in the room",
  );
}

async function testScreeningRoom(context, viewport) {
  const page = await context.newPage();
  const failures = [];
  const cssDelayMs = Number(process.env.SCREENING_CSS_DELAY_MS || 1200);
  const allowTouchClickFallback = process.env.SCREENING_TAP_ALLOW_CLICK_FALLBACK === "1";
  let markCssRequest;
  const cssRequestSeen = new Promise((resolve) => {
    markCssRequest = resolve;
  });
  let openingRequested = false;
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/*dream-screening-room*.css*", async (route) => {
    if (!openingRequested) {
      await route.continue();
      return;
    }
    markCssRequest(route.request().url());
    await new Promise((resolve) => setTimeout(resolve, cssDelayMs));
    await route.continue();
  });
  await page.goto(new URL("/dream-chapter#chronicle", base).href, {
    waitUntil: "domcontentloaded",
  });
  const postersLink = page.locator(".dream-chapter-nav a[href='#posters']");
  await waitForHydration(page, ".dream-chapter-nav a[href='#posters']");
  await activate(postersLink, viewport);
  await page.waitForURL("**/dream-chapter#posters", { waitUntil: "domcontentloaded" });

  const trigger = page.locator(".dream-screening-trigger");
  await waitForHydration(page, ".dream-screening-trigger");
  await trigger.scrollIntoViewIfNeeded();
  // Both route bundles and the Japanese fonts affect the geometry above this
  // trigger. Wait for them before measuring any change when the screening CSS loads.
  await page.waitForFunction(() => {
    const styles = Array.from(
      document.querySelectorAll('link[rel="stylesheet"][href*="/styles-dream-route"]'),
    );
    return (
      styles.length === 2 &&
      styles.every((link) => link.sheet) &&
      document.fonts.status === "loaded"
    );
  });
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  // The hash can commit before its last scroll alignment. Establish the
  // baseline only after #posters has released the route, before the tap.
  await page.waitForFunction(() => location.hash === "#posters" &&
    !document.documentElement.hasAttribute("data-route-scroll-settling"));
  await trigger.scrollIntoViewIfNeeded();
  await page.waitForFunction(() => {
    const rect = document.querySelector(".dream-screening-trigger").getBoundingClientRect();
    return rect.top >= 0 && rect.bottom <= innerHeight;
  });
  await installScreeningInputTrace(page);
  const departure = await page.evaluate(() => window.scrollY);
  openingRequested = true;
  // The poster was aligned above. Playwright otherwise cycles through
  // end/center/start on actionability retries, moving a 44px button by
  // 298px at 320×640 before it even sends pointerdown. Keep real input
  // and hit testing, but don't let automation scroll during the measurement.
  if (viewport.hasTouch) await trigger.tap({ scroll: "none" });
  else await trigger.click({ scroll: "none" });
  const pressedAt = await page.evaluate(() =>
    window.__screeningInputTrace.find((entry) => entry.type === "pointerdown")?.scrollY,
  );
  assert.equal(pressedAt, departure, `${viewport.name}: activation moved before pointerdown`);
  let cssUrl = await Promise.race([
    cssRequestSeen,
    new Promise((resolve) => setTimeout(() => resolve(null), viewport.hasTouch ? 2000 : 10000)),
  ]);
  if (!cssUrl && viewport.hasTouch) {
    console.log(
      `${viewport.name} touch input trace: ${JSON.stringify(
        await page.evaluate(() => window.__screeningInputTrace),
      )}`,
    );
    failures.push(`${viewport.name}: hydrated trigger did not activate by tap`);
    if (allowTouchClickFallback) {
      await trigger.click();
      cssUrl = await Promise.race([
        cssRequestSeen,
        new Promise((resolve) => setTimeout(() => resolve(null), 10000)),
      ]);
      if (cssUrl)
        console.log(`${viewport.name}: hydrated trigger activated by click fallback after tap`);
    }
  }
  if (!cssUrl) {
    const state = await page.evaluate(() => ({
      busy: document.querySelector(".dream-screening-trigger")?.getAttribute("aria-busy"),
      label: document.querySelector(".dream-screening-trigger")?.textContent?.trim(),
    }));
    assert.fail(
      "Opening the room did not request its lazy stylesheet; trigger=" +
        JSON.stringify(state) +
        ", pageErrors=" +
        errors.join(" | "),
    );
  }
  await page.waitForFunction(
    () => document.querySelector(".dream-screening-trigger")?.getAttribute("aria-busy") === "true",
  );
  const duringCssDelay = await page.evaluate(() => ({
    y: window.scrollY,
    bodyTop: document.body.style.top,
    triggerText: document.querySelector(".dream-screening-trigger")?.textContent?.trim(),
  }));
  console.log(
    `${viewport.name} screening cold CSS: ${JSON.stringify({ cssUrl, departure, ...duringCssDelay })}`,
  );
  assert.equal(
    duringCssDelay.y,
    departure,
    `${viewport.name}: delayed screening CSS must not move the page`,
  );
  assert.match(duringCssDelay.triggerText ?? "", /映写室を準備中/);
  const dialog = page.locator(".dream-screening-dialog[open]");
  await dialog.waitFor({ state: "visible" });
  const scrollWhenOpen = await page.evaluate(() => ({
    y: window.scrollY,
    bodyTop: document.body.style.top,
    bodyPosition: document.body.style.position,
  }));
  console.log(
    `${viewport.name} screening open scroll: ${JSON.stringify({ departure, ...scrollWhenOpen })}`,
  );
  // Normal-motion WebKit can round the fragment's final composited position
  // by one CSS pixel when temporary materialization ends; larger jumps fail.
  const scrollTolerance = reducedMotion === "no-preference" ? 1 : 0;
  assert.ok(
    Math.abs(-Number.parseFloat(scrollWhenOpen.bodyTop) - departure) <= scrollTolerance,
    `${viewport.name}: initial modal lock preserves the pre-open scroll offset`,
  );
  await page.waitForFunction(() => {
    const image = document.querySelector(".dream-screening-picture > img");
    return Boolean(image?.complete && image.naturalWidth > 0);
  });
  const fit = await page.locator(".dream-screening-picture > img").evaluate((image) => {
    const bounds = image.getBoundingClientRect();
    const frame = image.parentElement.getBoundingClientRect();
    return {
      contained:
        bounds.top >= frame.top - 1 &&
        bounds.left >= frame.left - 1 &&
        bounds.bottom <= frame.bottom + 1 &&
        bounds.right <= frame.right + 1,
      objectFit: getComputedStyle(image).objectFit,
      width: bounds.width,
      height: bounds.height,
    };
  });
  assert.equal(
    fit.contained,
    true,
    `${viewport.name}: fitted art stays completely inside its frame`,
  );
  assert.equal(
    fit.objectFit,
    "contain",
    `${viewport.name}: fitted art retains its whole composition`,
  );
  await page.screenshot({ path: `${output}/${viewport.name}-screening-fit.png` });
  await page.waitForFunction(() =>
    document.activeElement?.classList.contains("dream-screening-close"),
  );
  assert.equal(await page.locator(".dream-screening-filmstrip > button").count(), 15);
  assert.equal(
    await page.locator(".dream-screening-filmstrip > button[aria-current='true']").count(),
    1,
  );
  assert.equal(await page.locator(".dream-screening-zoom").isEnabled(), true);
  await noHorizontalOverflow(page, `${viewport.name} screening room`);

  // Exercise thumbnail selection, forward wrap at the final poster, and reverse wrap at the first.
  const waitForPoster = (number) =>
    page.waitForFunction((number) => {
      const selected = document.querySelector(".dream-screening-filmstrip [aria-current=true]");
      const image = document.querySelector(".dream-screening-picture > img");
      const count = document.querySelector(".dream-screening-count")?.textContent?.trim();
      return (
        selected?.dataset.posterIndex === String(number - 1) &&
        count === `${String(number).padStart(2, "0")} / 15` &&
        image?.complete &&
        image.naturalWidth > 0
      );
    }, number);
  await activate(
    page.locator('.dream-screening-filmstrip > button[data-poster-index="0"]'),
    viewport,
  );
  await waitForPoster(1);
  await activate(page.locator(".dream-screening-arrow[aria-label='次のポスター']"), viewport);
  await waitForPoster(2);
  await activate(
    page.locator('.dream-screening-filmstrip > button[data-poster-index="14"]'),
    viewport,
  );
  await waitForPoster(15);
  await activate(page.locator(".dream-screening-arrow[aria-label='次のポスター']"), viewport);
  await waitForPoster(1);
  await activate(page.locator(".dream-screening-arrow[aria-label='前のポスター']"), viewport);
  await waitForPoster(15);
  await activate(
    page.locator('.dream-screening-filmstrip > button[data-poster-index="0"]'),
    viewport,
  );
  await waitForPoster(1);

  const image = page.locator(".dream-screening-picture > img");
  const zoom = page.locator(".dream-screening-zoom");
  await activate(zoom, viewport);
  assert.equal(await zoom.getAttribute("aria-pressed"), "true");
  assert.equal(
    await page.locator(".dream-screening-picture").getAttribute("class"),
    "dream-screening-picture is-zoomed",
  );
  const zoomMetrics = await image.evaluate((element) => ({
    width: element.clientWidth,
    naturalWidth: element.naturalWidth,
    height: element.clientHeight,
    naturalHeight: element.naturalHeight,
  }));
  assert.ok(
    Math.abs(zoomMetrics.width - zoomMetrics.naturalWidth) <= 1,
    "100% zoom uses the decoded image width",
  );
  assert.ok(
    Math.abs(zoomMetrics.height - zoomMetrics.naturalHeight) <= 1,
    "100% zoom uses the decoded image height",
  );
  await page.screenshot({ path: `${output}/${viewport.name}-screening-zoom.png` });
  await activate(zoom, viewport);
  assert.equal(await zoom.getAttribute("aria-pressed"), "false");

  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector(".dream-screening-dialog"));
  await page.waitForFunction(() => document.activeElement?.matches(".dream-screening-trigger"));
  const scrollAfterEscape = await page.evaluate(() => ({
    y: window.scrollY,
    bodyPosition: document.body.style.position,
    bodyTop: document.body.style.top,
    documentTop: document.documentElement.scrollTop,
    triggerTop: document.querySelector(".dream-screening-trigger")?.getBoundingClientRect().top,
  }));
  console.log(
    `${viewport.name} screening scroll: ${JSON.stringify({ departure, ...scrollAfterEscape })}`,
  );
  if (Math.abs(scrollAfterEscape.y - departure) > scrollTolerance) {
    failures.push(
      `Escape scroll restoration: expected ${departure}px, found ${scrollAfterEscape.y}px (trigger top ${scrollAfterEscape.triggerTop}px)`,
    );
  }
  assert.equal(
    await page.evaluate(() => document.documentElement.dataset.dreamDialogOpen),
    undefined,
  );

  // Browser Back dismisses the top-layer room and releases the viewport lock.
  // Owner, 2026-12-12 (「1はやって」): Back closes only the room and stays on
  // #posters where it was opened; the next Back returns to #chronicle (before,
  // one Back did both).
  await activate(trigger, viewport);
  await page.locator(".dream-screening-dialog[open]").waitFor({ state: "visible" });
  await page.goBack({ waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => !document.querySelector(".dream-screening-dialog"));
  assert.equal(
    await page.evaluate(() => location.hash),
    "#posters",
    "Back closes only the screening room",
  );
  const unlocked = await page.evaluate(() => ({
    flag: document.documentElement.dataset.dreamDialogOpen,
    rootOverflow: getComputedStyle(document.documentElement).overflowY,
    bodyOverflow: getComputedStyle(document.body).overflowY,
    bodyPosition: document.body.style.position,
  }));
  assert.equal(unlocked.flag, undefined, "Back clears the screening lock flag");
  assert.notEqual(unlocked.rootOverflow, "hidden", "Back releases the root scroll lock");
  assert.notEqual(unlocked.bodyOverflow, "hidden", "Back releases the body scroll lock");
  assert.notEqual(unlocked.bodyPosition, "fixed", "Back releases the frozen body position");
  await noHorizontalOverflow(page, `${viewport.name} after Back`);
  await page.goBack({ waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => location.hash === "#chronicle");
  assert.deepEqual(errors, [], `${viewport.name} screening room has no page errors`);
  await page.screenshot({ path: `${output}/${viewport.name}-screening-room.png` });
  if (viewport.name === "390x844" && reducedMotion === "reduce") {
    await activate(postersLink, viewport);
    await page.waitForURL("**/dream-chapter#posters", { waitUntil: "domcontentloaded" });
    await activate(trigger, viewport);
    await waitForPoster(1);
    await checkScreeningReturn(page, viewport, waitForPoster);
    assert.deepEqual(errors, [], "Returning from the screening room has no page errors");
  }
  await page.close();
  return failures;
}

async function testRecordExplorer(context, viewport) {
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(new URL("/dream-chapter#chronicle", base).href, {
    waitUntil: "domcontentloaded",
  });
  const explorer = page.locator(".dream-record-explorer");
  // The streamed, hidden SSR boundary can overlap the mounted route. Inspect
  // the single explorer only once its filters have real event handlers.
  await waitForHydration(page, ".dream-record-filters select");
  await explorer.waitFor({ state: "visible" });
  assert.equal(await explorer.count(), 1, "One Chronicle explorer after hydration");
  await page.waitForFunction(() =>
    Boolean(document.querySelector(".dream-record-count")?.textContent?.match(/^\d+件の記録/)),
  );
  await noHorizontalOverflow(page, `${viewport.name} record explorer`);

  const allCount = await countResults(page);
  assert.ok(allCount > 8, "The full Chronicle result set exercises pagination");
  const more = page.locator(".dream-record-more");
  await activate(more, viewport);
  await page.waitForFunction(() =>
    document.querySelector(".dream-record-count")?.textContent?.includes("16件を表示"),
  );

  const selects = page.locator(".dream-record-filters select");
  const caseSelect = selects.nth(0);
  const personSelect = selects.nth(1);
  const placeSelect = selects.nth(2);
  const keiyaOption = personSelect.locator("option").filter({ hasText: /^東風谷慶弥$/ });
  assert.equal(await keiyaOption.count(), 1, "Chronicle's canonical unspaced Keiya filter exists");
  await setFilter(page, 1, "東風谷慶弥");
  assert.ok((await countResults(page)) > 0);

  // Anchor a valid CASE/place pair from a displayed Chronicle record, then check all three predicates.
  const firstCard = page.locator(".dream-record-card").first();
  const firstMeta = await firstCard.locator(".dream-record-meta span").allInnerTexts();
  const caseCaption = firstMeta[0].trim();
  const matchingCase = /^CASE\s+(\S+)/.exec(caseCaption)?.[1];
  assert.ok(matchingCase, "The record caption starts with the selectable CASE number");
  const matchingPlace = firstMeta[1].trim();
  await setFilter(page, 0, matchingCase);
  await setFilter(page, 2, matchingPlace);
  const matchingCount = await countResults(page);
  assert.ok(
    matchingCount > 0,
    "The combined CASE, person, and place filters retain a matching record",
  );
  const visibleCards = page.locator(".dream-record-card");
  const visibleCount = await visibleCards.count();
  assert.ok(visibleCount > 0 && visibleCount <= 8);
  for (let index = 0; index < visibleCount; index += 1) {
    const card = visibleCards.nth(index);
    assert.equal(
      (await card.locator(".dream-record-meta span").nth(0).textContent())?.trim(),
      caseCaption,
    );
    assert.equal(
      (await card.locator(".dream-record-meta span").nth(1).textContent())?.trim(),
      matchingPlace,
    );
    assert.match((await card.locator(".dream-record-cast").textContent()) ?? "", /東風谷慶弥/);
  }
  const personLink = visibleCards.first().locator("nav a[href='#dream-character-keiya']");
  assert.equal(
    await personLink.count(),
    1,
    "The event card links to Keiya's canonical character record",
  );

  // Find a valid zero-result combination through the page's own controls; keep it bounded to one CASE.
  const candidatePlaces = await placeSelect
    .locator("option")
    .evaluateAll((options) => options.map((option) => option.value).filter(Boolean));
  let foundEmpty = false;
  for (const candidate of candidatePlaces) {
    if (candidate === matchingPlace) continue;
    await setFilter(page, 2, candidate);
    if ((await countResults(page)) === 0) {
      foundEmpty = true;
      break;
    }
  }
  if (!foundEmpty) {
    const candidateCases = await caseSelect
      .locator("option")
      .evaluateAll((options) => options.map((option) => option.value).filter(Boolean));
    for (const candidate of candidateCases) {
      if (candidate === matchingCase) continue;
      await setFilter(page, 0, candidate);
      if ((await countResults(page)) === 0) {
        foundEmpty = true;
        break;
      }
    }
  }
  assert.ok(foundEmpty, "A three-filter zero-result state is reachable");
  await page.locator(".dream-record-empty").waitFor({ state: "visible" });
  await activate(page.locator(".dream-record-empty button"), viewport);
  await page.waitForFunction(
    () =>
      document.querySelectorAll(".dream-record-filters select").length === 3 &&
      [...document.querySelectorAll(".dream-record-filters select")].every(
        (select) => select.value === "",
      ),
  );
  assert.equal(await countResults(page), allCount, "Reset restores the complete result count");

  // Return to the exact event and verify the parent CASE opens and the event itself receives the landing.
  await setFilter(page, 1, "東風谷慶弥");
  const eventLink = page
    .locator(".dream-record-card nav a")
    .filter({ hasText: "出来事を読む" })
    .first();
  const href = await eventLink.getAttribute("href");
  assert.match(href ?? "", /^#dream-chronicle-event-\d+$/);
  await activate(eventLink, viewport);
  await page.waitForFunction((hash) => location.hash === hash, href);
  const targetId = href.slice(1);
  await page.waitForFunction((id) => {
    const target = document.getElementById(id);
    return target?.closest("details")?.open && document.activeElement === target;
  }, targetId);
  // Focus is intentionally transferred before native smooth scrolling finishes.
  // In WebKit it precedes arrival by ~200ms; measuring on focus alone samples
  // an intermediate frame thousands of pixels from the destination. Preserve
  // normal motion and wait for a stable, in-viewport landing, never force a jump.
  await page.evaluate(async (id) => {
    const deadline = performance.now() + 5000;
    let previousTop = null;
    let previousY = null;
    let settled = 0;
    while (performance.now() < deadline) {
      await new Promise(requestAnimationFrame);
      const target = document.getElementById(id);
      const top = target?.getBoundingClientRect().top;
      const inView = typeof top === "number" && top >= 0 && top < innerHeight;
      const still =
        previousTop !== null &&
        Math.abs(top - previousTop) < 1 &&
        previousY !== null &&
        Math.abs(scrollY - previousY) < 1;
      settled = inView && still ? settled + 1 : 0;
      if (settled >= 6) return;
      previousTop = top ?? null;
      previousY = scrollY;
    }
    throw new Error(`The event ${id} did not settle in the viewport`);
  }, targetId);
  const landing = await page.evaluate((id) => {
    const target = document.getElementById(id);
    const parent = target?.closest("details");
    const rect = target?.getBoundingClientRect();
    return {
      present: Boolean(target),
      parentOpen: Boolean(parent?.open),
      focused: document.activeElement === target,
      top: rect?.top ?? -1,
      bottom: rect?.bottom ?? -1,
    };
  }, targetId);
  assert.equal(landing.present, true, "The selected event target exists");
  assert.equal(landing.parentOpen, true, "The target's parent CASE is open");
  assert.equal(landing.focused, true, "Navigation focuses the exact event");
  assert.ok(
    landing.top >= 0 && landing.top < viewport.height,
    "The exact event is in the viewport",
  );
  await noHorizontalOverflow(page, `${viewport.name} event landing`);
  assert.deepEqual(errors, [], `${viewport.name} record explorer has no page errors`);
  await page.screenshot({ path: `${output}/${viewport.name}-event-landing.png` });
  await page.close();
}

const failures = [];
try {
  for (const viewport of viewports) {
    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      reducedMotion,
      hasTouch: viewport.hasTouch,
    });
    try {
      try {
        failures.push(...(await testScreeningRoom(context, viewport)));
        console.log(`${viewport.name}: screening room flow completed (${reducedMotion})`);
      } catch (error) {
        failures.push(`${viewport.name} screening room: ${error.message}`);
        const page = context.pages().find((candidate) => !candidate.isClosed());
        if (page) {
          await page
            .screenshot({ path: `${output}/${viewport.name}-screening-failure.png` })
            .catch(() => {});
        }
      }
      try {
        await testRecordExplorer(context, viewport);
        console.log(`${viewport.name}: Chronicle explorer passed (${reducedMotion})`);
      } catch (error) {
        failures.push(`${viewport.name} Chronicle explorer: ${error.message}`);
        const page = context.pages().find((candidate) => !candidate.isClosed());
        if (page) {
          await page
            .screenshot({ path: `${output}/${viewport.name}-explorer-failure.png` })
            .catch(() => {});
        }
      }
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}

if (failures.length) {
  console.error(`Browser regressions found:\n- ${failures.join("\n- ")}`);
  process.exitCode = 1;
} else {
  console.log("All Dream screening room and Chronicle explorer checks passed.");
}
