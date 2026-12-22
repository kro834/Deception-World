// DOCUMENT_PROFILES=compact,desktop DOCUMENT_CASES=chapter,paragraph,cases,index,inquiry,browser,term
import assert from "node:assert/strict";
import { base, runReadingCases } from "./reading-history-browser.mjs";

// Rebuilding a document may lay out a much shorter page before the reader mounts.
// Exercise both directions. A fresh link and an explicit reload still land at the hash.
const paths = {
  chapter: "/dream-chapter#dream-case-2",
  paragraph: "/dream-chapter#dream-case-2-paragraph-3",
  cases: "/dream-chapter#cases",
  index: "/dream-chapter#dream-chapter-index",
  inquiry: "/library#inquiry",
  browser: "/library#library-browser",
  term: "/world#wa-term-管理権限",
};
const search = new URL("/search", base).href;

async function measure(page, label, url) {
  await page.waitForURL(url, { waitUntil: "commit" });
  const point = await page.evaluate(async (reading) => {
    const deadline = performance.now() + 30_000;
    let previous;
    let since;
    do {
      const target = document.getElementById(decodeURIComponent(location.hash.slice(1)));
      const root = document.documentElement;
      const top = target?.getBoundingClientRect().top;
      const key = history.state?.__TSR_key;
      // A busy document can run two timer samples before the opening frame
      // advances. Measure the real paragraph after its disclosure animation
      // and after temporary section sizes have been released.
      const opening = target?.closest(".dream-story-case-body")?.getAnimations()
        .some((animation) => animation.pending || animation.playState !== "finished");
      const ready = key && target && target.closest("details")?.open !== false &&
        !opening && !target.closest("#cases")?.style.contentVisibility &&
        document.fonts.status === "loaded" && root.dataset.scrollMotionReady === "true" &&
        !root.matches("[data-loading], [data-route-cover], [data-route-scroll-settling]");
      if (!ready || !previous || previous.key !== key ||
          Math.abs(previous.top - top) >= 1 || previous.y !== scrollY) {
        previous = ready ? { top, key, y: scrollY } : null;
        since = performance.now();
      } else if (performance.now() - since >= (reading ? 1200 : 450)) {
        // Give a deliberate reading gesture time to update a Dream bookmark.
        return {
          top, key, y: scrollY, height: innerHeight, remaining: root.scrollHeight - innerHeight - scrollY,
          margin: Number.parseFloat(getComputedStyle(target).scrollMarginTop),
          origin: performance.timeOrigin, nav: performance.getEntriesByType("navigation")[0].type,
        };
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    } while (performance.now() < deadline);
    throw new Error("Reading position did not settle at " + location.href);
  }, label === "reading");
  console.log(JSON.stringify({ label, width: page.viewportSize().width, url, ...point }));
  return point;
}

async function check(page, _profile, scenario) {
  const forward = ["paragraph", "index", "browser"].includes(scenario);
  const url = new URL(paths[scenario], base).href;
  if (forward) await page.goto(search, { waitUntil: "domcontentloaded" });
  await page.goto(url, { waitUntil: "domcontentloaded" });
  const first = await measure(page, "direct", url);
  assert.ok(first.top >= 0 && first.top < first.height / 2, "direct anchor is visible");
  await page.mouse.move(150, Math.floor(first.height * 0.6));
  await page.mouse.wheel(0, first.remaining > 700 ? 667 : -667);
  const saved = await measure(page, "reading", url);
  assert.ok(Math.abs(saved.top - first.top) > 300, "read away from the anchor");
  if (forward) await page.goBack({ waitUntil: "commit" });
  else await page.goto(search, { waitUntil: "domcontentloaded" });
  await page.waitForURL(search);
  await page.locator("#record-query").waitFor();
  if (forward) await page.goForward({ waitUntil: "commit" });
  else await page.goBack({ waitUntil: "commit" });
  const restored = await measure(page, forward ? "Forward" : "Back", url);
  assert.equal(restored.key, saved.key);
  if (restored.origin === saved.origin) console.warn("BFCache hit. A rebuild remains unverified.", url);
  else assert.equal(restored.nav, "back_forward");
  assert.ok(Math.abs(restored.top - saved.top) <= 4, "restore the same reading position");
  assert.ok(Math.abs(restored.y - saved.y) <= 4, "restore the entry offset");
  await page.reload({ waitUntil: "domcontentloaded" });
  const reloaded = await measure(page, "reload", url);
  assert.equal(reloaded.nav, "reload");
  assert.ok(Math.abs(reloaded.top - first.top) <= 4,
    `reload realigns the anchor (direct ${first.top}, reload ${reloaded.top})`);
  // Two equally early alignments used to agree even when both landed
  // behind the fixed header. Verify each arrival against the real inset.
  if (scenario === "index" || scenario === "cases") {
    for (const { top, margin, nav } of [first, reloaded]) {
      assert.ok(Math.abs(top - margin) <= 4, `${nav}: ${scenario} at ${top}, expected inset ${margin}`);
    }
  }
}

await runReadingCases({ prefix: "DOCUMENT", cases: Object.keys(paths), check });
