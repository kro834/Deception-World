// Browser integration check. BASE_URL and OUT_DIR select the preview and artifact directory.
import { chromium, webkit } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { browserChannel } from "./harness/runtime.mjs";

const base = process.env.BASE_URL || "http://127.0.0.1:8808";
const dir = process.env.OUT_DIR || "/tmp/compact-menu-motion";

async function placeCompactLauncher(page, label) {
  const layout = await page.evaluateHandle(() => ({
    header: null, height: 0, frames: 0, placed: false, reanchored: false, stationary: 0, lastY: null,
  }));
  try {
    await page.waitForFunction(
      (sample) => {
        const root = document.documentElement;
        const { dataset } = root;
        const phone = dataset.phoneLandscapeMenu === "true";
        const moving = dataset.ipadMenuMotion || dataset.phoneLandscapeMotion;
        const locked = document.hidden || root.matches("[data-loading], [data-route-scroll-settling], [data-side-menu-open], [data-dialog-open]") ||
          getComputedStyle(document.body).position === "fixed";
        if (locked) {
          sample.frames = sample.stationary = 0;
          return false;
        }
        // Initial scroll restoration can win over a scripted setup jump.
        // The recorded flight below still uses a single scroll in each direction.
        if (scrollY < 150) {
          sample.stationary = 0;
          if (phone) {
            // The iPhone controller treats a scroll in a resize frame as a new
            // baseline. Let ResizeObserver and its queued measurement finish
            // before the jump, inside the same 20-second setup deadline.
            const header = document.querySelector("[data-phone-landscape-header]");
            const height = header?.offsetHeight;
            if (sample.header !== header || sample.height !== height) {
              sample.header = header;
              sample.height = height;
              sample.frames = 0;
            }
            if (
              !height ||
              height !== parseFloat(root.style.getPropertyValue("--phone-landscape-header-height"))
            ) {
              sample.frames = 0;
              return false;
            }
            if (++sample.frames < 4) return false;
            sample.frames = 0;
            sample.placed = true;
          }
          scrollTo({ top: 850, behavior: "instant" });
          return false;
        }
        if (moving || dataset.ipadMenuScrolled === "true" || dataset.phoneLandscapeHidden === "true") {
          sample.stationary = 0;
          return !moving;
        }
        // Only the unmeasured warm-up can be re-anchored. A late header
        // measurement may rebase the phone at the browser's adjusted scroll
        // offset (WebKit landed at 818 after a jump to 850). Wait for a
        // stationary offset, not the nominal target.
        // The timed flight and its reversal below still get one scroll each.
        if (phone && sample.placed && !sample.reanchored) {
          if (sample.lastY !== scrollY) {
            sample.lastY = scrollY;
            sample.stationary = 0;
          }
          if (++sample.stationary >= 4) {
            sample.reanchored = true;
            sample.placed = false;
            sample.frames = 0;
            scrollTo({ top: 0, behavior: "instant" });
          }
        } else sample.stationary = 0;
        return false;
      },
      layout,
      { polling: "raf", timeout: 20000 },
    );
    const adjusted = await layout.evaluate((sample) => sample.reanchored ? sample.lastY : null);
    if (adjusted !== null)
      console.log(`${label}: phone setup restored its top baseline from ${adjusted} before measurement`);
  } catch (error) {
    console.error(label, await layout.evaluate((sample) => ({
      y: scrollY,
      height: sample.height,
      reanchored: sample.reanchored,
      phoneHidden: document.documentElement.dataset.phoneLandscapeHidden,
      tabletScrolled: document.documentElement.dataset.ipadMenuScrolled,
    })).catch(() => null));
    throw error;
  } finally {
    await layout.dispose();
  }
}

/** What the first wait still lacked. Read only after it has run out, and never
 * for long: a page that does not answer is itself the finding. */
function readiness(page) {
  let timer;
  return Promise.race([
    page.evaluate(async () => {
      const root = document.documentElement;
      const drawn = await new Promise((resolve) => {
        requestAnimationFrame(() => resolve(true));
        setTimeout(() => resolve(false), 500);
      });
      return JSON.stringify({
        button: !!document.querySelector('button[aria-label*="メニューを開く"]'),
        ipadMenu: root.dataset.ipadMenu,
        phoneMenu: root.dataset.phoneLandscapeMenu,
        ipadExit: root.style.getPropertyValue("--ipad-header-exit-distance"),
        phoneChrome: root.style.getPropertyValue("--phone-landscape-chrome-height"),
        loading: root.hasAttribute("data-loading"),
        settling: root.hasAttribute("data-route-scroll-settling"),
        body: getComputedStyle(document.body).position,
        document: document.readyState,
        hidden: document.hidden,
        frameIn500ms: drawn,
        ms: Math.round(performance.now()),
      });
    }),
    new Promise((resolve) => {
      timer = setTimeout(resolve, 3000, "no answer in 3 s");
    }),
  ])
    .catch((error) => error.message.split("\n")[0])
    .finally(() => clearTimeout(timer));
}

await mkdir(dir, { recursive: true });
const results = [];
for (const [name, engine] of [
  [browserChannel(), chromium],
  ["webkit", webkit],
]) {
  const browser = await engine.launch({
    headless: true,
    ...(engine === chromium ? { channel: name } : {}),
  });
  try {
    for (const [device, orientation, width, height] of [
      ["ipad", "portrait", 834, 1194],
      ["ipad", "landscape", 1194, 834],
      ["phone", "landscape", 844, 390],
    ]) {
      const label = `${name} ${device} ${orientation}`;
      const context = await browser.newContext({
        viewport: { width, height },
        hasTouch: true,
        isMobile: device === "phone",
        userAgent: `Mozilla/5.0 (${device === "phone" ? "iPhone" : "iPad"}; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1`,
      });
      const page = await context.newPage();
      try {
        await page.goto(`${base}/world`, { waitUntil: "domcontentloaded" });
        await page.waitForFunction(
          () => {
            const root = document.documentElement;
            return (
              !!document.querySelector('button[aria-label*="メニューを開く"]') &&
              (root.dataset.ipadMenu === "compact" || root.dataset.phoneLandscapeMenu === "true") &&
              (parseFloat(root.style.getPropertyValue("--ipad-header-exit-distance")) > 0 ||
                parseFloat(root.style.getPropertyValue("--phone-landscape-chrome-height")) > 0) &&
              !root.hasAttribute("data-loading") &&
              !root.hasAttribute("data-route-scroll-settling") &&
              getComputedStyle(document.body).position !== "fixed"
            );
          },
          null,
          { timeout: 20000 },
        ).catch(async (error) => {
          console.error(`${label}: /world was not ready`, await readiness(page));
          throw error;
        });
        await page.evaluate(() => {
          document.documentElement.style.scrollBehavior = "auto";
        });
        await placeCompactLauncher(page, label);
        const trigger = page.locator('button[aria-label*="メニューを開く"]').first();
        const settled = await trigger.boundingBox();
        assert.ok(settled.width >= 60 && settled.height >= 60, `${label}: hit target too small`);
        assert.ok(
          settled.x >= 0 &&
            settled.y >= 0 &&
            settled.x + settled.width <= width &&
            settled.y + settled.height <= height,
          `${label}: compact launcher is outside the viewport`,
        );
        assert.ok(
          await trigger.evaluate((button) => {
            const { x, y, width, height } = button.getBoundingClientRect();
            return button.contains(document.elementFromPoint(x + width / 2, y + height / 2));
          }),
          `${label}: compact launcher does not receive hits`,
        );
        await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
        // An iPad header remeasurement cancels a spring by design. Finish
        // setup with the same measured button for consecutive paint frames,
        // before the one outward scroll and its measured mid-flight reversal.
        const origin = await page.evaluateHandle(() => ({ key: "", count: 0 }));
        await page.waitForFunction((sample) => {
          const root = document.documentElement;
          const { dataset } = root;
          const returned = (
            scrollY === 0 &&
            dataset.ipadMenuScrolled !== "true" &&
            dataset.phoneLandscapeHidden !== "true" &&
            !dataset.ipadMenuMotion &&
            !dataset.phoneLandscapeMotion
          );
          if (dataset.ipadMenu !== "compact") return returned;
          const header = document.querySelector(".topbar");
          const button = header?.querySelector(".side-panel-trigger");
          if (!returned || !button || document.fonts.status !== "loaded" ||
              header.offsetHeight !== parseFloat(root.style.getPropertyValue("--ipad-header-height"))) {
            sample.count = 0;
            return false;
          }
          const { x, y, width, height } = button.getBoundingClientRect();
          const key = [x, y, width, height, header.offsetHeight].join("/");
          sample.count = sample.key === key ? sample.count + 1 : 1;
          sample.key = key;
          return sample.count >= 4;
        }, origin, { polling: "raf", timeout: 20000 });
        await origin.dispose();
        const before = await trigger.boundingBox();
        const frames = await page.evaluate(
          () =>
            new Promise((resolve) => {
              const root = document.documentElement;
              const samples = [];
              let originY;
              let reversing = false;
              let expanded = false;
              const start = performance.now();
              function sample(now) {
                const shell = document.querySelector(
                  'button[aria-label*="メニューを開く"] .side-panel-trigger-convergence',
                );
                const motion = root.dataset.ipadMenuMotion || root.dataset.phoneLandscapeMotion;
                const rect = shell?.getBoundingClientRect().toJSON();
                samples.push({ time: now - start, scrollY, motion, rect });
                // Reverse an observed, still-moving flight. A timer started by
                // scrollTo can turn around before a busy browser paints a frame.
                if (motion === "converge" && rect) {
                  originY ??= rect.y;
                  if (!reversing && Math.abs(rect.y - originY) > 8) {
                    reversing = true;
                    scrollTo({ top: 0, behavior: "instant" });
                  }
                }
                if (motion === "expand") expanded = true;
                if ((expanded && !motion && scrollY === 0) || now - start >= 4000) resolve(samples);
                else requestAnimationFrame(sample);
              }
              requestAnimationFrame(sample);
              scrollTo({ top: 850, behavior: "instant" });
            }),
        );
        await writeFile(
          `${dir}/${name}-${device}-${orientation}-flight.json`,
          JSON.stringify({ before, frames }, null, 2),
        );
        const launch = frames.find((frame) => frame.motion === "converge" && frame.rect);
        assert.ok(launch, `${label}: no outward flight observed`);
        assert.ok(
          Math.abs(launch.rect.x - before.x) < 2 && Math.abs(launch.rect.y - before.y) < 2,
          `${label}: flight origin differs from button`,
        );
        assert.ok(
          frames.some((frame) => frame.motion === "expand"),
          `${label}: reversal not observed (${frames.length} frames, ` +
            `${frames.filter((frame) => frame.motion === "converge").length} outward, ` +
            `last scrollY=${frames.at(-1).scrollY})`,
        );
        const lastFrame = frames.at(-1);
        assert.ok(lastFrame.scrollY === 0 && !lastFrame.motion, `${label}: return did not settle`);
        const after = await trigger.boundingBox();
        assert.ok(
          Math.abs(after.x - before.x) < 2 && Math.abs(after.y - before.y) < 2,
          `${label}: did not return`,
        );
        if (device === "phone") {
          await placeCompactLauncher(page, label);
          await page.setViewportSize({ width: height, height: width });
          await page.waitForFunction(
            () => !document.documentElement.hasAttribute("data-phone-landscape-menu"),
            null,
            { timeout: 10000 },
          );
          assert.equal(
            await page.evaluate(() =>
              document.documentElement.hasAttribute("data-phone-landscape-menu"),
            ),
            false,
            `${name}: portrait cleanup`,
          );
        }
        results.push({ name, device, orientation, before, after, settled, frames });
      } finally {
        await context.close();
      }
    }
    for (const mode of ["forced", "reduced", "economy"]) {
      const context = await browser.newContext({
        viewport: { width: 844, height: 390 },
        hasTouch: true,
        isMobile: true,
        userAgent:
          "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
      });
      const page = await context.newPage();
      try {
        const standaloneSheets = [];
        page.on("request", (request) => {
          const path = new URL(request.url()).pathname;
          if (/\/styles-phone-landscape-menu(?:-[\w-]+)?\.css$/.test(path)) standaloneSheets.push(path);
        });
        if (mode === "forced") await page.emulateMedia({ forcedColors: "active" });
        if (mode === "reduced") await page.emulateMedia({ reducedMotion: "reduce" });
        await page.goto(`${base}/dream-chapter`, { waitUntil: "domcontentloaded" });
        await page.waitForFunction(() => {
          const root = document.documentElement;
          return (
            root.dataset.phoneLandscapeMenu === "true" &&
            !root.hasAttribute("data-loading") &&
            !root.hasAttribute("data-route-scroll-settling") &&
            document.body.style.position !== "fixed" &&
            document.querySelector("[data-phone-landscape-nav]")
          );
        });
        // The Dream header can still remeasure as its entry assets settle.
        await page.waitForTimeout(3000);
        if (mode === "economy")
          await page.evaluate(() =>
            document.documentElement.setAttribute("data-world-effects", "economy"),
          );
        const trace = await page.evaluate(async (mode) => {
          const root = document.documentElement;
          const header = document.querySelector("[data-phone-landscape-header]");
          const nav = document.querySelector("[data-phone-landscape-nav]");
          const trigger = header.querySelector("[data-phone-landscape-trigger]");
          const active = {
            forced: matchMedia("(forced-colors: active)").matches,
            reduced: matchMedia("(prefers-reduced-motion: reduce)").matches,
            economy: root.dataset.worldEffects === "economy",
          }[mode];
          // A progress line can finish its transition before the settled check.
          // Limit the trace to the two bars and their pseudo-elements.
          const transitions = [];
          const record = (event) => {
            if (event.target !== event.currentTarget) return;
            const bar = event.target === header ? "header" : "nav";
            transitions.push(`${bar}${event.pseudoElement} ${event.propertyName}`);
          };
          const steps = [];
          for (const bar of [header, nav]) bar.addEventListener("transitionrun", record);
          for (const top of [800, 0]) {
            scrollTo({ top, behavior: "instant" });
            await new Promise((resolve) => setTimeout(resolve, 300));
            const { x, y, width, height } = trigger.getBoundingClientRect();
            steps.push({
              hidden: root.dataset.phoneLandscapeHidden,
              motion: root.dataset.phoneLandscapeMotion,
              header: getComputedStyle(header).transition,
              nav: getComputedStyle(nav).transition,
              width, height,
              hit: trigger.contains(document.elementFromPoint(x + width / 2, y + height / 2)),
            });
          }
          for (const bar of [header, nav]) bar.removeEventListener("transitionrun", record);
          const sheets = document.querySelectorAll('style[data-href~="dw-phone-landscape-menu"]').length;
          return { active, transitions, steps, sheets };
        }, mode);
        const label = `${name} ${mode}`;
        await writeFile(`${dir}/${name}-${mode}.json`, JSON.stringify({ ...trace, standaloneSheets }, null, 2));
        assert.equal(trace.active, true, `${label}: requested mode did not activate`);
        const [state, returned] = trace.steps;
        assert.equal(state.hidden, "true", `${label}: did not scroll`);
        assert.equal(returned.hidden, "false", `${label}: did not return`);
        for (const step of trace.steps) {
          assert.equal(step.motion, undefined, `${label}: motion still active`);
          assert.equal(step.header, "none", `${label}: header transition remains`);
          assert.equal(step.nav, "none", `${label}: nav transition remains`);
          assert.ok(step.hit, `${label}: launcher does not receive hits`);
          const size = step.hidden === "true" ? 60 : 44;
          assert.ok(step.width >= size && step.height >= size, `${label}: launcher too small`);
        }
        assert.deepEqual(trace.transitions, [], `${label}: bar moved during scroll or return`);
        assert.deepEqual(standaloneSheets, [], `${label}: layout still depends on a separate request`);
        assert.equal(trace.sheets, 1, `${label}: expected one shared landscape style`);
        results.push({ name, mode, ...state, returned, transitions: trace.transitions });
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
}
await writeFile(`${dir}/results.json`, JSON.stringify(results, null, 2));
console.log(
  `Compact menu browser verification passed: ${results.length} cases; ${dir}/results.json`,
);
