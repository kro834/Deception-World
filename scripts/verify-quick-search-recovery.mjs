import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { checkedUrl } from "./browser-guard.mjs";

const base = checkedUrl(process.env.BASE_URL || "http://127.0.0.1:8082");
async function verify(engine) {
  const browser = await (engine === "webkit"
    ? webkit.launch()
    : chromium.launch({ channel: "chrome" }));
  const shellChunk = /\/assets\/quick-search-dialog-[^/]+\.js(?:\?.*)?$/;
  const archiveChunk = /\/assets\/search-data-[^/]+\.js(?:\?.*)?$/;

  async function run(name, check, options = {}) {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      reducedMotion: "reduce",
      serviceWorkers: "block",
      ...options,
    });
    try {
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto(new URL("/library", base).href, { waitUntil: "domcontentloaded" });
      await page.waitForFunction(
        () =>
          document.documentElement.dataset.worldPageVisible === "true" &&
          !document.documentElement.hasAttribute("data-loading"),
      );
      await check(page);
      assert.deepEqual(errors, [], "uncaught browser exceptions");
      console.log(JSON.stringify({ engine, check: name, passed: true }));
    } finally {
      await context.close();
    }
  }

  try {
    await run("a real key starts one shared archive request while the dialog is loading", async (page) => {
      const gate = Promise.withResolvers();
      let requests = 0;
      page.on("request", (request) => {
        if (archiveChunk.test(request.url())) requests++;
      });
      await page.route(shellChunk, async (route) => {
        await gate.promise;
        await route.continue();
      });
      try {
        const shell = page.waitForRequest(shellChunk);
        await page.keyboard.press("Control+k");
        await shell;
        assert.equal(requests, 0);
        const archive = page.waitForRequest(archiveChunk, { timeout: 5000 });
        await page.keyboard.type("zeus");
        await archive;
        assert.equal(await page.locator("dialog.quick-search[open]").count(), 0);
      } finally {
        gate.resolve();
      }
      await page.locator('dialog.quick-search[open] a.is-record[href*="/managers/zeus"]').waitFor();
      assert.equal(await page.getByRole("combobox").inputValue(), "zeus");
      assert.equal(requests, 1, "the rendered dialog must share the buffered key's request");
    });

    for (const action of ["submit", "edit", "cancel"]) {
      await run("slow catalogue / " + action, async (page) => {
        let release;
        const gate = new Promise((resolve) => {
          release = resolve;
        });
        let requests = 0;
        await page.route(archiveChunk, async (route) => {
          requests++;
          await gate;
          await route.continue();
        });
        try {
          await page.keyboard.press("Control+k");
          const input = page.getByRole("combobox", { name: "資料を検索" });
          await input.waitFor();
          assert.equal(requests, 0, "empty palette must not request archive");
          const requested = page.waitForRequest(archiveChunk);
          await input.fill("zeus");
          await requested;
          await page.getByText("資料を読み込んでいます…", { exact: true }).waitFor();
          assert.equal(await page.getByText("一致する資料が見つかりませんでした。").count(), 0);
          await input.press("Enter");
          if (action === "edit") await input.fill("サーガ");
          if (action === "cancel") {
            await input.press("Escape");
            await input.press("Escape");
            await input.waitFor({ state: "hidden" });
          }
        } finally {
          release();
        }
        if (action === "submit") {
          await page.waitForURL(
            (url) => url.pathname === "/search" && url.searchParams.get("q") === "zeus",
          );
          assert.equal(await page.locator("#record-query").inputValue(), "zeus");
        } else if (action === "edit") {
          await page.locator("dialog.quick-search a.is-record").first().waitFor();
          assert.equal(await page.getByRole("combobox").inputValue(), "サーガ");
          assert.equal(new URL(page.url()).pathname, "/library");
        } else {
          // Reopening and using the newly arrived index also detects stale submissions.
          await page.keyboard.press("Control+k");
          await page.getByRole("combobox").fill("サーガ");
          await page.locator("dialog.quick-search a.is-record").first().waitFor();
          assert.equal(new URL(page.url()).pathname, "/library");
        }
      });
    }

    for (const width of [320, 390]) {
      await run(
        `results keep the first tap when the phone footer moves at ${width}px`,
        async (page) => {
          await page.locator(".zeus-button").first().waitFor();
          await page.keyboard.press("Control+k");
          const input = page.getByRole("combobox", { name: "資料を検索" });
          await input.waitFor();
          const handle = await page.waitForFunction(() => {
            const orb = document.querySelector("dialog.quick-search[open] > .zeus-button");
            const footer = document.querySelector("dialog[open] .quick-search-foot");
            if (!orb || !footer) return false;
            const box = orb.getBoundingClientRect();
            const band = footer.getBoundingClientRect();
            const x = Math.round(box.left + box.width / 2);
            const y = Math.round(box.top + box.height / 2);
            return y >= band.top && y <= band.bottom && orb.contains(document.elementFromPoint(x, y))
              ? { x, y, radius: Math.min(box.width, box.height) / 4 }
              : false;
          });
          const oldDock = await handle.jsonValue();
          const path = "/world#world-column-04";
          const href = new URL(path, base).href;
          await page.evaluate(({ x, y, radius, path }) => {
            const dialog = document.querySelector("dialog.quick-search[open]");
            const list = dialog.querySelector(".quick-search-list");
            const observer = new ResizeObserver(() => {
              const link = list.querySelector(`a.is-record[href="${path}"]`);
              if (!link) return;
              const row = link.getBoundingClientRect();
              const clip = list.getBoundingClientRect();
              const left = Math.max(x - radius, row.left, clip.left);
              const right = Math.min(x + radius, row.right, clip.right);
              const top = Math.max(y - radius, row.top, clip.top);
              const bottom = Math.min(y + radius, row.bottom, clip.bottom);
              if (right - left < 12 || bottom - top < 12) return;

              // The first layout exposing this link must already be tappable.
              // Use its current intersection with the old dock, away from the
              // moving edges of the glass entrance and the scroller's clip.
              const point = { x: Math.round((left + right) / 2), y: Math.round((top + bottom) / 2) };
              const hit = document.elementFromPoint(point.x, point.y);
              window.quickSearchFirstResultHit = {
                ...point,
                href: hit?.closest("a")?.href,
                hit: hit?.tagName + "." + (hit?.getAttribute("class") ?? ""),
              };
              observer.disconnect();
            });
            observer.observe(dialog);
            observer.observe(list);
          }, { ...oldDock, path });
          await input.fill("zeus");
          const next = await page.waitForFunction(() => window.quickSearchFirstResultHit);
          const point = await next.jsonValue();
          assert.equal(
            point.href,
            href,
            `the first exposed result at (${point.x}, ${point.y}) is hit by ${point.hit}`,
          );
          await page.touchscreen.tap(point.x, point.y);
          await page.waitForURL(href, { waitUntil: "domcontentloaded" });
        },
        { viewport: { width, height: 844 }, isMobile: true, reducedMotion: "no-preference" },
      );
    }

    await run("an unavailable catalogue dependency recovers in the same document", async (page) => {
      const dependency = /\/assets\/dante-data-[^/]+\.js(?:\?.*)?$/;
      await page.route(dependency, (route) =>
        route.fulfill({ status: 503, contentType: "text/javascript", body: "" }),
      );
      await page.keyboard.press("Control+k");
      const input = page.getByRole("combobox", { name: "資料を検索" });
      await input.fill("ゼウス");
      const retry = page.getByRole("button", { name: "再試行", exact: true });
      await retry.waitFor();
      // Leave this module broken throughout: the same public record must still open.
      await retry.click();
      await page.locator('dialog.quick-search a.is-record[href*="/managers/zeus"]').first().waitFor();
      assert.equal(await input.inputValue(), "ゼウス");
      assert.equal(new URL(page.url()).pathname, "/library");
      assert.equal(await retry.isVisible(), false);
    });

    await run("retry survives a network sign-in page without losing the query", async (page) => {
      await page.route(/\/assets\/dante-data-[^/]+\.js(?:\?.*)?$/, (route) =>
        route.fulfill({ status: 503, contentType: "text/javascript", body: "" }),
      );
      await page.keyboard.press("Control+k");
      const input = page.getByRole("combobox", { name: "資料を検索" });
      await input.fill("ゼウス");
      const retry = page.getByRole("button", { name: "再試行", exact: true });
      await retry.waitFor();

      const recovery = "**/_serverFn/**";
      await page.route(recovery, (route) => route.fulfill({
        status: 200, contentType: "text/html", body: "<!doctype html><title>Wi-Fi sign-in</title>",
      }), { times: 1 });
      await Promise.all([page.waitForResponse(recovery), retry.click()]);
      await retry.waitFor({ timeout: 5000 });
      assert.equal(await input.inputValue(), "ゼウス");

      await retry.click();
      await page.locator('dialog.quick-search a.is-record[href*="/managers/zeus"]').first().waitFor();
      assert.equal(new URL(page.url()).pathname, "/library");
    });

    await run("archive retry retains the input", async (page) => {
      let offline = true;
      await page.route(archiveChunk, (route) => (offline ? route.abort() : route.continue()));
      await page.keyboard.press("Control+k");
      const input = page.getByRole("combobox", { name: "資料を検索" });
      await input.fill("ゼウス");
      const retry = page.getByRole("button", { name: "再試行", exact: true });
      await retry.waitFor();
      assert.equal(await input.inputValue(), "ゼウス");
      assert.equal(await page.getByText("一致する資料が見つかりませんでした。").count(), 0);
      offline = false;
      await retry.click();
      await page.locator("dialog.quick-search a.is-record").first().waitFor();
      assert.equal(await input.evaluate((el) => el === document.activeElement), true);
    });

    await run("shell failure supports a native search and return", async (page) => {
      let release;
      const gate = new Promise((resolve) => {
        release = resolve;
      });
      let blocked = true;
      await page.route(shellChunk, async (route) => {
        if (!blocked) return route.continue();
        await gate;
        await route.abort();
      });
      const requested = page.waitForRequest(shellChunk);
      await page.keyboard.press("Control+k");
      try {
        await requested;
        await page.keyboard.type("zeus");
      } finally {
        release();
      }
      const form = page.locator('dialog[open] form[action="/search"]');
      await form.waitFor();
      assert.equal(await form.getByRole("searchbox").inputValue(), "zeus");
      blocked = false;
      await form.getByRole("button", { name: "全文検索を開く" }).click();
      await page.waitForURL(
        (url) => url.pathname === "/search" && url.searchParams.get("q") === "zeus",
      );
      assert.equal(await page.locator("#record-query").inputValue(), "zeus");
      await page.goBack({ waitUntil: "domcontentloaded" });
      assert.equal(new URL(page.url()).pathname, "/library", "Back restores the source document");
      await page.locator(".library-topbar .side-panel-trigger").waitFor();
    });
  } finally {
    await browser.close();
  }
}

for (const engine of process.env.PW_ENGINE ? [process.env.PW_ENGINE] : ["chromium", "webkit"]) {
  assert.ok(["chromium", "webkit"].includes(engine));
  await verify(engine);
}
