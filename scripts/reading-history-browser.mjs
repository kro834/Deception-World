import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { checkedUrl } from "./browser-guard.mjs";

export const base = checkedUrl(process.env.BASE_URL || "http://127.0.0.1:8082");
export const engine = process.env.PW_ENGINE || "chromium";

// Who moved the page before a departure and after the last Back/Forward. A
// failed case is walked again with this on, and printed as FAIL lines, which
// ci-browser-checks.mjs keeps. The verdict always comes from the plain run:
// measuring lays the page out, and could hide what it is looking for.
function recordScrolls() {
  const log = [];
  let writer = "";
  const height = () => document.querySelector("main")?.offsetHeight ?? 0;
  // Only what changed since the last line: a block that is taller for a moment
  // on the way back is what scroll anchoring would follow.
  let known = {};
  const blocks = () => {
    const now = { fonts: document.fonts.status };
    for (const node of document.querySelectorAll("main > *, main > section[id] > *"))
      now[(node.id || String(node.className).split(" ")[0] || node.tagName).slice(0, 24)] ??= node.offsetHeight;
    const changed = Object.keys(now).filter((name) => now[name] !== known[name]);
    const text = changed.map((name) => `${name}:${known[name] ?? "-"}>${now[name]}`).join(",");
    known = now;
    return text.slice(0, 260);
  };
  const note = (kind, detail = "") => {
    const anchoring = document.documentElement?.style.overflowAnchor === "none" ? "off" : "on";
    log.push(`${Math.round(performance.now())} ${kind} y=${scrollY} h=${height()} a=${anchoring} ${detail} ${blocks()}`.trim());
    if (log.length > 90) log.splice(40, 1);
  };
  const caller = () => (new Error().stack ?? "").split("\n").slice(3, 6)
    .map((line) => line.trim().replace(/^at /, "").replace(/https?:\/\/[^/]+\/(assets\/)?/, "")).join(" < ");
  // The page as it stood when its offset was put back, so that a scroll nobody
  // asked for can name the part above it that changed height.
  let stood;
  const measure = () => new Map([...document.querySelectorAll("main *")]
    .filter((node) => node instanceof HTMLElement).map((node) => [node, node.offsetHeight]));
  const changes = () => {
    if (!stood) return "";
    const now = measure();
    const differs = (node) => stood.has(node) && stood.get(node) !== now.get(node);
    const text = [...now.keys()]
      .filter((node) => differs(node) && ![...node.children].some(differs))
      .map((node) => `${node.tagName.toLowerCase()}#${node.id}.${String(node.className).slice(0, 30)}` +
        `@${Math.round(node.getBoundingClientRect().top + scrollY)}:${stood.get(node)}>${now.get(node)}`);
    stood = now;
    return `CHANGED ${text.slice(0, 10).join(" ; ").slice(0, 560)}`;
  };
  const wrap = (target, name) => {
    const original = target[name];
    target[name] = function (...args) {
      const from = scrollY;
      const result = original.apply(this, args);
      if (this === window || scrollY !== from) {
        writer = name;
        if (stood === null && scrollY > 0) stood = measure();
        note(name, `from=${from} ${JSON.stringify(args[0] ?? null)?.slice(0, 60)} ${caller()}`);
      }
      return result;
    };
  };
  for (const name of ["scrollTo", "scrollBy", "scroll"]) wrap(window, name);
  wrap(Element.prototype, "scrollIntoView");
  // The departure counts too: a page that moved between the reading and the
  // saved offset comes back to the wrong place in good faith.
  for (const type of ["keydown", "click"])
    addEventListener(type, (event) => note(type, String(event.target?.className ?? "").slice(0, 40)), true);
  for (const name of ["pushState", "replaceState"]) {
    const original = history[name];
    history[name] = function (...args) {
      note(name, String(args[2] ?? ""));
      return original.apply(this, args);
    };
  }
  addEventListener("popstate", () => { log.splice(0, Math.max(0, log.length - 30)); stood = null; note("popstate"); }, true);
  addEventListener("scroll", (event) => {
    if (event.target !== document) return;
    note("scroll", writer ? `after ${writer}` : `NO WRITER ${changes()}`);
    writer = "";
  }, { capture: true, passive: true });
  try {
    new PerformanceObserver((list) => {
      for (const { sources = [], startTime } of list.getEntries())
        note("shift", `@${Math.round(startTime)} ` + sources.slice(0, 3).map(({ node, previousRect: a, currentRect: b }) =>
          `${node?.id || node?.className || node?.nodeName}:${a.top}/${a.height}>${b.top}/${b.height}`).join(" ").slice(0, 200));
    }).observe({ type: "layout-shift" });
  } catch {
    // WebKit has no layout-shift entries.
  }
  window.__scrollLog = log;
}

async function printScrolls(page, label) {
  const log = await page.evaluate(() => window.__scrollLog ?? []).catch(() => []);
  for (const line of log) console.log(`FAIL trace ${label} | ${line}`);
}

// New context per case: no shared history entries, fold state or reader preferences.
export async function runReadingCases({ prefix, cases, check, failures = [], wide = "desktop" }) {
  const profiles = {
    compact: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
    [wide]: { viewport: { width: 1440, height: 900 } },
  };
  const selected = (suffix, options) => {
    const value = process.env[`${prefix}_${suffix}`];
    const names = value ? value.split(",") : options;
    for (const name of names) assert.ok(options.includes(name), `Unknown ${prefix}_${suffix}: ${name}`);
    return names;
  };
  const views = selected("PROFILES", Object.keys(profiles));
  const scenarios = selected("CASES", cases);
  const origin = new URL(base).origin;
  assert.ok(["chromium", "webkit"].includes(engine), `Unknown engine: ${engine}`);
  const browser = await (engine === "webkit" ? webkit : chromium).launch(
    process.env.PW_EXECUTABLE_PATH
      ? { executablePath: process.env.PW_EXECUTABLE_PATH }
      : { channel: engine === "chromium" ? process.env.PW_BROWSER_CHANNEL : undefined },
  );
  try {
    for (const profile of views) {
      for (const scenario of scenarios) {
        const before = failures.length;
        const walk = async (found, prepare) => {
          const page = await browser.newPage(profiles[profile]);
          page.on("pageerror", (error) => found.push({ profile, scenario, error: error.message }));
          try {
            await prepare?.(page);
            if (process.env.PW_OFFLINE_EXTERNALS === "1") {
              await page.route((url) => url.origin !== origin, (route) => route.abort());
            }
            await check(page, profile, scenario);
          } catch (error) {
            found.push({ profile, scenario, url: page.url(), error: error.message });
          } finally {
            if (prepare) await printScrolls(page, `${profile}/${scenario}`);
            await page.close();
          }
        };
        await walk(failures);
        if (failures.length > before || process.env.PW_SCROLL_LOG === "1") {
          // The check files its findings in the shared list: a second walk adds none.
          const verdict = failures.slice();
          await walk([], (page) => page.addInitScript(recordScrolls));
          failures.splice(0, failures.length, ...verdict);
        }
      }
    }
  } finally {
    await browser.close();
  }
  assert.deepEqual(failures, [], `${prefix} reading history`);
}
