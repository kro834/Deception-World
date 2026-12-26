// The failing step of verify-side-menu-input alone, again and again: loop.mjs <seconds>
import { chromium } from "playwright";
import { prepare, record, saveTrace, startTrace, watched } from "./watch.mjs";
const base = process.env.BASE_URL, end = Date.now() + process.argv[2] * 1000;
const trigger = '.side-panel-trigger[data-ring-scroll][aria-controls="site-side-panel"]', panel = '#site-side-panel[data-open="true"]';
const shut = (p) => p.waitForFunction(() => document.querySelector("#site-side-panel").inert && !document.documentElement.hasAttribute("data-side-menu-open"));
let rounds = 0, browsers = 0;
while (Date.now() < end) {
  const b = await chromium.launch({ channel: "chrome" }); browsers++; let trace = await startTrace(b);
  try {
    for (let visit = 0; visit < 4 && Date.now() < end; visit++) {
      const p = await b.newPage({ viewport: { width: 1280, height: 800 }, hasTouch: true, reducedMotion: "reduce", serviceWorkers: "block" }); p.setDefaultTimeout(5000);
      await p.route("**/*", (r) => new URL(r.request().url()).origin === base ? r.continue() : r.abort());
      await p.goto(base + "/world", { waitUntil: "domcontentloaded", timeout: 30000 });
      await p.waitForFunction((s) => document.querySelector(s) && !document.querySelector("html[data-loading], .load-gate"), trigger, { timeout: 30000 });
      await prepare(p);
      for (let round = 0; round < 5 && Date.now() < end; round++) {
        await p.setViewportSize({ width: 1280, height: 650 });
        await p.locator(trigger).focus(); await p.keyboard.press("Enter"); await p.locator(`${panel} .side-panel-close:focus`).waitFor();
        if (round % 2 === 0) {
          await p.locator("#command-atlas-tab-information").tap(); await p.locator(".side-panel-announcement-trigger").tap(); await p.locator("#site-announcement-dialog[open]").waitFor();
          await p.keyboard.press("Escape"); await p.locator("#site-announcement-dialog[open]").waitFor({ state: "detached" });
        }
        await p.keyboard.press("Escape"); await shut(p);
        await p.setViewportSize({ width: 390, height: 844 });
        const fine = await watched(p, `visit ${visit} round ${round}`, async () => {
          if (process.env.STALL_FORCE === "1" && visit === 0 && round === 1) await p.evaluate(() => { setTimeout(() => { const e = performance.now() + 7000; while (performance.now() < e); }, 5); });
          await p.locator(trigger).tap();
        });
        rounds++;
        if (!fine && trace) { record({ kind: "trace", file: await saveTrace(trace) }); trace = null; }
        await p.locator(`${panel}:focus`).waitFor(); await p.keyboard.press("Escape"); await shut(p);
      }
      await p.close();
    }
  } catch (error) {
    record({ kind: "broken", message: String(error.message).slice(0, 700) });
    if (trace) { const file = await Promise.race([saveTrace(trace), new Promise((r) => setTimeout(r, 30000, "no trace in 30 s"))]).catch((e) => e.message); record({ kind: "trace", file }); }
  } finally { await Promise.race([b.close(), new Promise((r) => setTimeout(r, 10000))]); }
}
record({ kind: "end", rounds, browsers }); process.exit(0);
