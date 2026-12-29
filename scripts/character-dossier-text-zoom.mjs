import assert from "node:assert/strict";

const cases = [
  [320, 844, "dante"],
  [320, 844, "luna"],
  [320, 844, "terra"],
  [320, 844, "yoake-mamori"],
  [390, 844, "dante"],
  [667, 375, "yoake-mamori"],
  [1024, 844, "yoake-mamori"],
];

export async function verifyCharacterDossierTextZoom(browser, base) {
  const origin = new URL(base).origin;
  const failures = [];
  for (const [width, height, slug] of cases) {
    const page = await browser.newPage({
      viewport: { width, height },
      hasTouch: width < 768,
      reducedMotion: "reduce",
      serviceWorkers: "block",
    });
    const label = `${width}×${height} /characters/${slug}`;
    try {
      await page.route("**/*", (route) => {
        const request = route.request();
        const url = new URL(request.url());
        if (url.origin !== origin || !["GET", "HEAD"].includes(request.method())) {
          return route.abort();
        }
        if (request.resourceType() === "media") return route.abort();
        if (url.pathname.startsWith("/api/auth/")) return route.fulfill({ json: null });
        return route.continue();
      });
      const response = await page.goto(`${origin}/characters/${slug}`, { waitUntil: "commit" });
      assert.equal(response?.status(), 200, label);
      await page.locator('.dossier-reader a[href="#dossier-profile"][aria-current]').waitFor();
      await page.waitForFunction(
        () => !document.documentElement.hasAttribute("data-route-scroll-settling"),
      );

      const samples = await page.evaluate(async () => {
        await document.fonts.ready;
        const main = document.querySelector("main.manager-page");
        const items = [
          ...main.querySelectorAll(
            ".dossier-reader-links a, #dossier-profile :is(.manager-display-name, h1 small, .manager-quotes q, .manager-facts dd)",
          ),
        ];
        const fontSize = (element) => parseFloat(getComputedStyle(element).fontSize);
        const normalSizes = items.map(fontSize);
        const fonts = [...document.querySelectorAll("body *")]
          .filter((element) => element instanceof HTMLElement)
          .map((element) => [element, fontSize(element)]);

        function inspect(scale) {
          const range = document.createRange();
          const problems = [];
          for (const [index, element] of items.entries()) {
            const text = element.textContent.trim().slice(0, 20);
            const box = element.getBoundingClientRect();
            const identity = element.closest(".dossier-identity")?.getBoundingClientRect();
            const left = Math.max(0, box.left, identity?.left ?? 0);
            const right = Math.min(
              document.documentElement.clientWidth,
              box.right,
              identity?.right ?? Infinity,
            );
            const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
            let visibleRuns = 0;
            let spill = 0;
            for (let node = walker.nextNode(); node; node = walker.nextNode()) {
              for (const word of node.data.matchAll(/\S+/gu)) {
                range.setStart(node, word.index);
                range.setEnd(node, word.index + word[0].length);
                for (const line of range.getClientRects()) {
                  if (!line.width || !line.height) continue;
                  visibleRuns++;
                  spill = Math.max(spill, left - line.left, line.right - right);
                }
              }
            }
            if (!visibleRuns) problems.push(`${text}: no laid-out text`);
            if (spill > 1.5) problems.push(`${text}: ${spill.toFixed(1)}px outside its text area`);
            if (Math.abs(fontSize(element) - scale * normalSizes[index]) > 0.25) {
              problems.push(`${text}: unexpected font size at ${scale * 100}%`);
            }
            if (element.matches(".dossier-reader-links a") && box.height < 44) {
              problems.push(`${text}: target shorter than 44px`);
            }
          }
          if (document.documentElement.scrollWidth > innerWidth + 1) {
            problems.push("the document scrolls horizontally");
          }
          return problems;
        }

        const normal = inspect(1);
        // Capture every computed size first so em-based descendants also scale exactly once.
        for (const [element, size] of fonts) {
          element.style.setProperty("font-size", `${size * 2}px`, "important");
        }
        await document.fonts.ready;
        return { normal, enlarged: inspect(2) };
      });
      for (const [scale, problems] of Object.entries(samples)) {
        if (problems.length) failures.push({ label, scale, problems });
      }

      await page.locator('.dossier-reader a[href="#dossier-index"]').click();
      await page.waitForURL((url) => url.hash === "#dossier-index");
      await page
        .locator('.dossier-orbit[data-part="dossier-index"]')
        .waitFor({ state: "attached" });
      const index = page.locator(".dossier-chapter-index:not([open]) > summary");
      if (await index.count()) await index.click();
      await page
        .getByRole("navigation", { name: "人物資料の章" })
        .getByRole("link")
        .first()
        .waitFor();
      console.log(
        `${label}: 100% ${samples.normal.length}, 200% ${samples.enlarged.length} layout issues; chapter index reachable`,
      );
    } finally {
      await page.close();
    }
  }
  assert.deepEqual(failures, [], "character dossier text should fit at 100% and 200%");
}
