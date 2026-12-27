import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, webkit } from "playwright";
// The release also runs this file without the shared preload.
import "./helpers/webkit-outside-script.mjs";
import { showMenuRow } from "./verify-menu-region.mjs";

const base = process.env.BASE_URL || "http://127.0.0.1:8082";
const engine = process.env.PW_ENGINE || "chromium";
const outputDir = process.env.OUTPUT_DIR || tmpdir();
await mkdir(outputDir, { recursive: true });
const started = Date.now();
const seconds = () => `${((Date.now() - started) / 1000).toFixed(1)}s`;

// A crashed page names no cause by itself. Keep the last steps and the
// browser's own last words, and print them only when a page is lost: the CI
// log shows the final 4000 characters of a failed check, so this stays short.
const steps = [];
const browserSaid = [];
const keep = (list, line, limit) => {
  list.push(`${seconds()} ${String(line).replace(/\s+/g, " ").slice(0, 150)}`);
  if (list.length > limit) list.shift();
};
const logger = {
  isEnabled: (name) => name === "api" || name === "browser",
  log: (name, _severity, message) => {
    if (name === "api") keep(steps, message, 6);
    else if (!/MESA|libEGL/.test(message)) keep(browserSaid, message, 5);
  },
};
function describeCrash(profile) {
  const report = [
    `Page crashed in ${profile} at ${seconds()}`,
    "Last steps:",
    ...steps,
    "Browser:",
    ...browserSaid,
  ];
  if (process.platform === "linux") {
    const run = (command, ...args) =>
      (spawnSync(command, args, { encoding: "utf8", timeout: 5000 }).stdout ?? "").split("\n");
    report.push(...run("free", "-m").slice(0, 2));
    report.push(...run("ps", "-eo", "rss,comm", "--sort=-rss").slice(0, 5));
    // The kernel's own line names the library a killed page process died in.
    if (process.env.CI) {
      const died = run("sudo", "-n", "dmesg").filter((line) => /segfault|trap |oom|killed/i.test(line));
      report.push("Kernel:", ...died.slice(-3).map((line) => line.slice(0, 220)));
      if (!died.length) report.push("no line about a killed process");
    }
  }
  console.error(report.join("\n"));
}

const browser = await (engine === "webkit" ? webkit : chromium).launch(
  engine === "webkit" ? { logger } : { channel: "chrome" },
);
const profiles = [
  { name: "desktop", viewport: { width: 1440, height: 900 } },
  { name: "laptop-breakpoint", viewport: { width: 901, height: 600 } },
  { name: "tablet-breakpoint", viewport: { width: 900, height: 600 }, hasTouch: true },
  { name: "fold-cover", viewport: { width: 280, height: 653 }, hasTouch: true },
  { name: "phone-390", viewport: { width: 390, height: 844 }, hasTouch: true },
  { name: "tablet-portrait", viewport: { width: 1024, height: 1366 }, hasTouch: true },
  { name: "reduced-motion", viewport: { width: 390, height: 844 }, reducedMotion: "reduce" },
  { name: "forced-colors", viewport: { width: 1280, height: 800 }, forcedColors: "active" },
];
const failures = [];

async function waitForPage(page) {
  await page.locator(".rxs-rexonance-page").waitFor();
  await page.waitForFunction(
    () =>
      document.querySelector(".rxs-stage-tabs")?.dataset.liquidInitialized === "true" &&
      (document.querySelector('main[data-motion-ready="true"]') ||
        matchMedia("(prefers-reduced-motion: reduce)").matches) &&
      !document.documentElement.hasAttribute("data-loading") &&
      !document.documentElement.hasAttribute("data-route-cover") &&
      !document.querySelector(".load-gate"),
  );
  await page.evaluate(() => document.fonts.ready);
  assert.ok(await waitForStableScroll(page), "initial restoration must settle");
}

async function verifyStage(page, stage) {
  const rail = page.locator(".rxs-stage-tabs");
  await page.waitForFunction(
    (expected) => document.querySelector(".rxs-stage-tabs")?.dataset.stage === expected,
    stage,
  );
  const selected = rail.locator('[aria-selected="true"]');
  assert.equal(await selected.count(), 1);
  assert.equal(await selected.getAttribute("id"), `rxs-stage-tab-${stage}`);
  assert.equal(await selected.getAttribute("tabindex"), "0");
  // Every other form's tab is out of the tab order (four forms since EXCELSIOR).
  assert.equal(
    await rail.locator('button[tabindex="-1"]').count(),
    (await rail.locator('button[role="tab"]').count()) - 1,
  );
  assert.equal(
    await selected.evaluate((button) => document.activeElement === button),
    true,
    `${stage}: keyboard selection must retain focus on the selected tab`,
  );
  assert.equal(
    await page.locator("#rxs-stage-panel").getAttribute("aria-labelledby"),
    `rxs-stage-tab-${stage}`,
  );
  // The spring is frame-driven. Poll its actual geometry within the
  // deadline independently of the browser's animation frame delivery.
  try {
    await page.waitForFunction(
      () => {
        const rail = document.querySelector(".rxs-stage-tabs");
        const selected = rail?.querySelector('[aria-selected="true"]')?.getBoundingClientRect();
        const marker = rail?.querySelector(".rail-indicator");
        // An in-flight transition can briefly cross the target on a direction change.
        if (marker?.getAnimations().some(a => a.playState === "running" &&
            ["translate", "transform", "width", "height"].includes(a.transitionProperty))) return false;
        const lens = marker?.getBoundingClientRect();
        return (
          selected &&
          lens &&
          ["left", "top", "width", "height"].every(
            (edge) => Math.abs(selected[edge] - lens[edge]) <= 1.5,
          )
        );
      },
      null,
      { polling: 50, timeout: 3000 },
    );
  } catch (error) {
    const metrics = await rail.evaluate((root) => {
      const selected = root.querySelector('[aria-selected="true"]');
      const lens = root.querySelector(".rail-indicator");
      const lensStyle = getComputedStyle(lens);
      const transforms = [];
      for (let node = selected; node && node !== document.body; node = node.parentElement) {
        const { transform, translate, scale } = getComputedStyle(node);
        transforms.push([node.className, transform, translate, scale]);
      }
      return {
        viewport: [innerWidth, innerHeight],
        fonts: document.fonts.status,
        selected: selected.getBoundingClientRect().toJSON(),
        lens: lens.getBoundingClientRect().toJSON(),
        lensStyle: lens.getAttribute("style"),
        lensComputed: {
          transform: lensStyle.transform,
          translate: lensStyle.translate,
          transition: lensStyle.transitionProperty,
        },
        transforms,
      };
    });
    throw new Error(`${stage}: lens did not reach the selected tab (${JSON.stringify(metrics)})`, {
      cause: error,
    });
  }
  const lens = await rail.evaluate((root) => {
    const selectedBox = root.querySelector('[aria-selected="true"]').getBoundingClientRect();
    const lensBox = root.querySelector(".rail-indicator").getBoundingClientRect();
    return {
      left: Math.abs(selectedBox.left - lensBox.left),
      top: Math.abs(selectedBox.top - lensBox.top),
      width: Math.abs(selectedBox.width - lensBox.width),
      height: Math.abs(selectedBox.height - lensBox.height),
    };
  });
  for (const [edge, delta] of Object.entries(lens)) {
    assert.ok(delta <= 1.5, `${stage}: lens ${edge} must match selected tab (${delta}px)`);
  }
  // The static selection lens may settle before the form's one-shot copy
  // entrance. Measure its final layout, not the changing transform mid-flight.
  await page.waitForFunction(
    () =>
      document
        .querySelector("#rxs-stage-panel")
        .getAnimations({ subtree: true })
        .every(
          (animation) =>
            animation.playState !== "running" ||
            !Number.isFinite(animation.effect?.getComputedTiming().endTime),
        ),
    null,
    // The browser can throttle rAF during keyboard focus scrolling. Keep
    // the same deadline and inspect all finite animations on a timer.
    { polling: 50, timeout: 5000 },
  );
}

async function verifyStageCopy(page) {
  return page.locator(".rxs-stage-panel").evaluate((panel) => {
    const column = panel.querySelector(":scope > div");
    const elements = [...column.querySelectorAll("small, h3, p, li")];
    const failures = [];
    for (const element of elements) {
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!node.textContent.trim()) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        for (const box of range.getClientRects()) {
          if (!box.width || !box.height) continue;
          if (box.left < -1.5 || box.right > innerWidth + 1.5) {
            failures.push({ text: node.textContent, left: box.left, right: box.right, innerWidth });
          }
        }
      }
    }
    return failures;
  });
}

async function waitForStableScroll(page, targetId = null) {
  let lastScroll = null;
  let stableFrames = 0;
  for (let attempt = 0; attempt < 30 && stableFrames < 3; attempt += 1) {
    await page.waitForTimeout(120);
    const { scroll, atTarget } = await page.evaluate((id) => {
      if (!id) return { scroll: scrollY, atTarget: true };
      const nav = document.querySelector(".rxs-local-nav").getBoundingClientRect();
      const target = document.getElementById(id)?.getBoundingClientRect();
      const gap = target ? target.top - nav.bottom : NaN;
      return { scroll: scrollY, atTarget: location.hash === `#${id}` && gap >= 20 && gap <= 28 };
    }, targetId);
    stableFrames =
      atTarget && lastScroll !== null && Math.abs(scroll - lastScroll) < 0.5
        ? stableFrames + 1
        : 0;
    lastScroll = scroll;
  }
  return stableFrames >= 3;
}

async function verifyAnchor(page, id) {
  // Keyboard focus can still be scrolling after a rotated form selection.
  // Isolate the following anchor action from that earlier native animation.
  assert.ok(await waitForStableScroll(page), `${id}: preceding focus scroll must settle`);
  // In WebKit the previous hash can still own the document after several
  // unchanged scroll samples. Separate the two gestures without retrying
  // a click or relaxing the landing bounds or the post-click deadline.
  if (engine === "webkit") {
    await page.waitForFunction(
      () => !document.documentElement.hasAttribute("data-route-scroll-settling"),
      null, { timeout: 3600 },
    );
  }
  // A stale #p14 alone cannot tell a missed press from a lost navigation.
  // Observe this one real activation without retrying it or changing history.
  if (engine === "webkit" && id === "stages") {
    await page.evaluate(() => {
      const controller = new AbortController();
      const events = [];
      const log = (event) => {
        const link = event.target.closest?.("a");
        const entry = {
          type: event.type,
          target: link?.hash ?? event.target.nodeName,
          outside: !link && event.target instanceof Element ? event.target.className : undefined,
          point: event.clientX === undefined ? undefined : [event.clientX, event.clientY],
          hash: location.hash,
          button: event.button,
          modified: event.altKey || event.ctrlKey || event.metaKey || event.shiftKey,
        };
        events.push(entry);
        if (event.type === "click") {
          setTimeout(() => {
            entry.prevented = event.defaultPrevented;
            entry.after = location.hash;
          }, 0);
        }
      };
      for (const type of [
        "pointerdown", "mousedown", "pointerup", "mouseup", "pointercancel", "click", "popstate", "hashchange",
      ])
        window.addEventListener(type, log, { capture: true, passive: true, signal: controller.signal });
      window.__readStagePress = () => {
        controller.abort();
        delete window.__readStagePress;
        return events;
      };
    });
  }
  const desktopLink = page.locator(`.rxs-local-nav nav a[href="#${id}"]`);
  const inBar = await desktopLink.isVisible();
  if (inBar) {
    // WebKit can receive down on the enclosing div and up on the link when
    // move/down/up are sent together. Move first and make one native press.
    if (engine === "webkit" && id === "stages") {
      await desktopLink.hover();
      await desktopLink.click({ delay: 40 });
    } else await desktopLink.click();
  } else {
    // At narrow widths readers use the actual drawer. Assigning location.hash
    // bypasses its scroll-lock release and the router's navigation handling.
    await page.locator(".rxs-menu-trigger").click();
    // 2026-11-23: the menu is an orbital dial; turn it to the row's region first.
    await showMenuRow(page, `a[href="/rexonance-saga#${id}"]`);
    await page.locator(`#site-side-panel a[href="/rexonance-saga#${id}"]`).click();
    await page.waitForFunction(() => !document.documentElement.hasAttribute("data-side-menu-open"));
  }
  // WebKit can report an unchanged scroll position before starting the
  // next fragment jump. Require the requested URL and target while sampling.
  const settled = await waitForStableScroll(page, id);
  const position = await page.evaluate((target) => {
    const nav = document.querySelector(".rxs-local-nav").getBoundingClientRect();
    const section = document.getElementById(target).getBoundingClientRect();
    return {
      sectionTop: section.top,
      navBottom: nav.bottom,
      reserve: Number.parseFloat(
        getComputedStyle(document.querySelector("main.rxs-page")).getPropertyValue(
          "--rxs-local-nav-reserve",
        ),
      ),
      rootPadding: Number.parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop),
      margin: Number.parseFloat(getComputedStyle(document.getElementById(target)).scrollMarginTop),
      hash: location.hash,
      sectionHeight: section.height,
      documentHeight: document.documentElement.scrollHeight,
      scrollY,
      active: document.activeElement?.tagName,
      press: window.__readStagePress?.(),
    };
  }, id);
  assert.ok(
    settled &&
      position.hash === `#${id}` &&
      position.sectionTop >= position.navBottom + 20 &&
      position.sectionTop <= position.navBottom + 28,
    `${id}: section should land below fixed nav (${JSON.stringify(position)})`,
  );
  assert.equal(position.rootPadding, 0, "Rexonance targets must not double the World nav offset");
  assert.ok(Math.abs(position.reserve - position.navBottom) <= 1.5);
  if (inBar && engine === "webkit" && id === "stages") {
    const press = position.press.filter(({ type }) =>
      ["pointerdown", "pointerup", "pointercancel", "click"].includes(type),
    );
    assert.deepEqual(
      press.map(({ type, target }) => [type, target]),
      [["pointerdown", "#stages"], ["pointerup", "#stages"], ["click", "#stages"]],
      `the same chapter must receive one complete press: ${JSON.stringify(position.press)}`,
    );
  }
}

try {
  for (const profile of profiles.filter(
    (item) => !process.env.PW_PROFILE || item.name === process.env.PW_PROFILE,
  )) {
    const context = await browser.newContext(profile);
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const began = seconds();
    // A key press sent to a crashed page never answers. Report at once and
    // close the context: whatever is waiting then rejects, and the check fails.
    page.on("crash", () => {
      describeCrash(profile.name);
      context.close().catch(() => {});
    });
    try {
      await page.bringToFront();
      await page.goto(`${base}/rexonance-saga`, { waitUntil: "networkidle" });
      await waitForPage(page);
      const tabs = page.locator(".rxs-stage-tabs button");
      await tabs.first().scrollIntoViewIfNeeded();
      await tabs.first().focus();
      const copyStarts = [];
      for (const [key, stage] of [
        ["ArrowRight", "max"],
        // EXCELSIOR (owner, 2026-10-11) is the last form now.
        ["End", "ultra"],
        ["ArrowRight", "standard"],
        ["ArrowLeft", "ultra"],
        ["Home", "standard"],
      ]) {
        await page.keyboard.press(key);
        await verifyStage(page, stage);
        assert.deepEqual(await verifyStageCopy(page), [], `${stage}: text must fit the viewport`);
        const panel = page.locator(".rxs-stage-panel");
        assert.equal(
          await panel.locator(":scope > div > h3").count(),
          1,
          `${stage}: form copy must have one leading heading`,
        );
        assert.equal(
          await panel.locator(":scope > figure").count(),
          1,
          `${stage}: form artwork must exist`,
        );
        copyStarts.push(
          await panel.evaluate(
            (panel) =>
              panel.querySelector(":scope > div > h3").getBoundingClientRect().top -
              panel.querySelector("figure").getBoundingClientRect().top,
          ),
        );
      }
      if (profile.viewport.width >= 901) {
        assert.ok(
          Math.max(...copyStarts) - Math.min(...copyStarts) <= 1.5,
          `Desktop form changes must retain the copy start (${copyStarts.join(", ")})`,
        );
      }

      const comparison = page.getByLabel("比較する相手：レクソナンスの比較対象", { exact: true });
      await comparison.focus();
      // macOS headless native select menus do not consume synthetic keyboard
      // selection (even a standalone HTML select behaves that way). Exercise
      // DOM selection and keyboard modality separately, as the picker QA does.
      await comparison.selectOption("vinculum");
      await page.keyboard.press("Escape");
      await page.waitForTimeout(150);
      assert.equal(await comparison.inputValue(), "vinculum");
      assert.equal(
        await page.locator(".rxc-versus").getAttribute("data-baseline"),
        "vinculum",
      );
      assert.equal(
        await comparison.evaluate((control) => document.activeElement === control),
        true,
      );

      const slider = page.getByLabel("P14の比較基準", { exact: true });
      await slider.focus();
      await page.keyboard.press("End");
      assert.equal(await slider.inputValue(), "2");
      assert.equal(await page.locator(".rxc-ratios").getAttribute("data-baseline"), "p2");
      assert.equal(await slider.evaluate((control) => document.activeElement === control), true);
      await page.keyboard.press("Home");
      assert.equal(await slider.inputValue(), "1");
      assert.equal(await page.locator(".rxc-ratios").getAttribute("data-baseline"), "p1");
      assert.ok(await waitForStableScroll(page), "slider focus scroll must settle before Tab");

      // Focus the controls with actual Tab navigation from the slider and
      // confirm that browser scrolling leaves them clear of the fixed bar.
      // The assembly guide puts its form picker before the chapter link.
      // Follow both controls in reading order, including their focus scroll.
      // macOS WebKit's default Tab traversal skips anchors (also on main).
      // Option-Tab includes them; retain the exact next-link/visibility checks
      // below rather than replacing real keyboard navigation with focus().
      const forwardTab = engine === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab";
      for (const control of [
        page.getByRole("combobox", { name: "装着する形態", exact: true }),
        page.locator('#assembly .rxs-assembly-controls a[href="#stages"]'),
      ]) {
        await page.keyboard.press(forwardTab);
        assert.ok(await waitForStableScroll(page), "Tab focus scroll must settle");
        const position = await control.evaluate((element) => {
          const bounds = element.getBoundingClientRect();
          return {
            focused: element === document.activeElement,
            top: bounds.top,
            bottom: bounds.bottom,
            navBottom: document.querySelector(".rxs-local-nav").getBoundingClientRect().bottom,
            viewportBottom: innerHeight,
          };
        });
        assert.ok(position.focused, `Tab must focus ${control}`);
        assert.ok(
          position.top >= position.navBottom && position.bottom <= position.viewportBottom,
          `Tab focus must clear the fixed bar (${JSON.stringify(position)})`,
        );
      }

      for (const id of ["performance", "p14", "stages", "system"]) {
        await verifyAnchor(page, id);
      }

      const landscape = { width: profile.viewport.height, height: profile.viewport.width };
      let touchSession = null;
      let overflowBeforeHold = null;
      if (engine === "chromium" && profile.hasTouch) {
        // A programmatic scroll to the rail isn't a reader's input. The
        // preceding #system restoration can still move it out from under
        // a synthetic touch, even after several frames at the same scrollY.
        await page.waitForFunction(
          () => !document.documentElement.hasAttribute("data-route-scroll-settling"),
        );
        await tabs.first().scrollIntoViewIfNeeded();
        overflowBeforeHold = await page.evaluate(() => ({
          root: document.documentElement.style.overflow,
          body: document.body.style.overflow,
        }));
        touchSession = await context.newCDPSession(page);
        const { x, y, hit } = await tabs.first().evaluate((tab) => {
          const box = tab.getBoundingClientRect();
          const x = box.left + box.width / 2;
          const y = box.top + box.height / 2;
          return { x, y, hit: tab.contains(document.elementFromPoint(x, y)) };
        });
        assert.ok(hit, "the rotation gesture starts on the first stage tab");
        await touchSession.send("Input.dispatchTouchEvent", {
          type: "touchStart",
          touchPoints: [{ x, y }],
        });
        await page.waitForFunction(() => document.documentElement.dataset.railLock === "true");
      }
      await page.setViewportSize(landscape);
      if (touchSession) {
        await touchSession.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        await page.waitForFunction(() => !document.documentElement.hasAttribute("data-rail-lock"));
        assert.deepEqual(
          await page.evaluate(() => ({
            root: document.documentElement.style.overflow,
            body: document.body.style.overflow,
          })),
          overflowBeforeHold,
          "Rotation during a held tab must release its document scroll lock",
        );
      }
      await page.waitForTimeout(450);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await tabs.nth(2).focus();
      await page.keyboard.press("End");
      await verifyStage(page, "ultra");
      assert.deepEqual(
        await verifyStageCopy(page),
        [],
        "rotated stage: no horizontal text clipping",
      );
      await verifyAnchor(page, "stages");
      assert.deepEqual(errors, []);
      console.log(
        `PASS ${engine}/${profile.name}: keyboard, lens, selectors, anchors, orientation`,
        `(${began}-${seconds()})`,
      );
    } catch (error) {
      failures.push({ profile: profile.name, message: error.message });
      console.error(`FAIL ${engine}/${profile.name}: ${error.message}`);
      await page.screenshot({
        path: join(outputDir, `rexonance-operability-${engine}-${profile.name}.png`),
      });
    } finally {
      await context.close();
    }
  }
  assert.deepEqual(failures, [], JSON.stringify(failures, null, 2));
} finally {
  await browser.close();
}
