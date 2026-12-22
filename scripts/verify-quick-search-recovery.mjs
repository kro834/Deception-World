import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { checkedUrl } from "./browser-guard.mjs";
import { runBrowserEngines } from "./helpers/browser-engines.mjs";

const base = checkedUrl(process.env.BASE_URL || "http://127.0.0.1:8082");
async function verify(engine) {
  // macOS WebKit uses Option+Tab for native buttons and links. Keep Tab
  // and Shift+Tab unchanged on the Linux CI runners and in Chromium.
  const browser = await (engine === "webkit"
    ? webkit.launch()
    : chromium.launch({ channel: process.env.PW_BROWSER_CHANNEL ?? "chrome" }));
  // macOS WebKit includes buttons and links in native traversal with Option.
  const nextControl = engine === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab";
  const previousControl = `Shift+${nextControl}`;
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

  async function openKeyboardSearch(page) {
    await page.getByRole("button", { name: "メニューを開く" }).tap();
    await page.locator(".side-panel-quick-search:visible").first().tap();
    const dialog = page.locator("dialog.quick-search[open]");
    const input = dialog.getByRole("combobox", { name: "資料を検索" });
    await input.fill("zeus");
    await dialog.locator("#qs-all").waitFor();
    // A desktop runner cannot summon the iOS keyboard. Only its visible
    // rectangle is synthetic. Use the shipped CSS, real keys and hit testing.
    async function keyboard(height, offsetTop) {
      await page.evaluate(({ height, offsetTop }) => {
        const v = window.visualViewport;
        Object.defineProperties(v, {
          height: { configurable: true, value: height },
          offsetTop: { configurable: true, value: offsetTop },
        });
        v.dispatchEvent(new Event("resize"));
      }, { height, offsetTop });
      await page.waitForFunction(() => {
        const dialog = document.querySelector("dialog.quick-search[open]");
        const element = dialog?.querySelector(".quick-search-panel");
        if (!dialog || !element) return false;
        const v = window.visualViewport;
        // A 150px layout already fits inside a 170px viewport before the
        // resize handler runs. Require the requested geometry to commit,
        // including the single-scroller change, before sending input.
        const keyboard = innerHeight - v.height >= 88;
        if (keyboard !== dialog.hasAttribute("data-keyboard-viewport")) return false;
        if (keyboard && (dialog.style.getPropertyValue("--qs-visible-height") !== v.height + "px" ||
            dialog.style.getPropertyValue("--qs-visible-top") !== v.offsetTop + "px")) return false;
        if (dialog.hasAttribute("data-short-viewport") !== (element.clientHeight < (keyboard ? 324 : 360)))
          return false;
        const panel = element.getBoundingClientRect();
        return panel.top >= v.offsetTop && panel.bottom <= v.offsetTop + v.height;
      }, null, { timeout: 5000 });
    }
    async function reachable(...selectors) {
      await page.waitForFunction((selectors) => {
        const panel = document.querySelector("dialog.quick-search[open] .quick-search-panel");
        if (!panel) return false;
        const frame = panel.getBoundingClientRect();
        return selectors.every((selector) => {
          const el = panel.querySelector(selector);
          if (!el) return false;
          const r = el.getBoundingClientRect();
          return r.top >= frame.top && r.bottom <= frame.bottom &&
            el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
        });
      }, selectors, { timeout: 5000 });
    }
    return { dialog, input, keyboard, reachable };
  }

  try {
    await run("a recent search in another tab keeps the selected record and Enter destination", async (page) => {
      const other = await page.context().newPage();
      await other.goto(new URL("/favicon.svg", base).href);
      await page.bringToFront();
      const { dialog, input } = await openKeyboardSearch(page);
      await input.press("ArrowDown");
      const selected = dialog.locator("#qs-manager-zeus[aria-selected=true]");
      await selected.waitFor();
      const destination = new URL(await selected.getAttribute("href"), base);
      await page.evaluate(() => {
        window.addEventListener("storage", function changed(event) {
          if (!event.isTrusted || event.key !== "dw-search-recent-v1") return;
          window.removeEventListener("storage", changed);
          requestAnimationFrame(() => requestAnimationFrame(() => {
            window.recentSearchChanged = true;
          }));
        });
      });
      await other.evaluate(() => localStorage.setItem("dw-search-recent-v1", JSON.stringify(["六詠"])));
      await page.waitForFunction(() => window.recentSearchChanged === true);
      assert.equal(await input.getAttribute("aria-activedescendant"), "qs-manager-zeus");
      await page.keyboard.press("Enter");
      await page.waitForURL((url) => url.pathname === destination.pathname);
    });

    await run(
      "removing the focused history control in another tab returns to a visible search field",
      async (page) => {
        const other = await page.context().newPage();
        await other.goto(new URL("/favicon.svg", base).href);
        await page.bringToFront();
        const changeHistory = (terms) => other.evaluate((terms) => {
          if (terms.length) localStorage.setItem("dw-search-recent-v1", JSON.stringify(terms));
          else localStorage.removeItem("dw-search-recent-v1");
        }, terms);
        const terms = Array.from({ length: 8 }, (_, i) => `仮面ライダー ディセプション ${i}`);
        await changeHistory(terms);
        const { input, dialog, keyboard, reachable } = await openKeyboardSearch(page);
        await input.press("Escape");
        await keyboard(200, 24);
        const clear = dialog.getByRole("button", { name: "検索履歴を消す" });
        await clear.focus();
        await reachable(".quick-search-foot button");
        await changeHistory([]);
        await clear.waitFor({ state: "detached" });
        assert.ok(await input.evaluate((el) => document.activeElement === el));
        await reachable("input");
        // With an empty query the two final shortcuts share a grid row.
        const panel = dialog.locator(".quick-search-panel");
        for (const [id, height] of [["qs-link-dream-chapter", 150], ["qs-link-world", 170]]) {
          await keyboard(height, 0);
          await page.keyboard.press("ArrowUp");
          await reachable("input:focus", `#${id}[aria-selected=true]`);
          await panel.evaluate((el) => { el.scrollTop = el.scrollHeight; });
          await reachable(`#${id}[aria-selected=true]`, ".quick-search-full");
          assert.ok(await panel.evaluate((el) =>
            Math.abs(el.scrollHeight - el.clientHeight - el.scrollTop) <= 1,
          ), id + " keeps the user's scroll at the footer");
          assert.equal(await input.getAttribute("aria-activedescendant"), id);
        }
        await keyboard(200, 0);
        await panel.evaluate((el) => { el.scrollTop = el.scrollHeight; });
        await reachable("input:focus", "#qs-link-world[aria-selected=true]", ".quick-search-full");
        // A smaller keyboard viewport cannot pin the field beside a tile.
        await keyboard(125, 0);
        await reachable("#qs-link-world[aria-selected=true]");
        await changeHistory(terms.slice(0, 1));
        await reachable("input:focus:not([aria-activedescendant])");
        await keyboard(390, 0);
        await dialog.locator(".quick-search-full").click();
        await page.waitForURL((url) => url.pathname === "/search");
        await changeHistory(terms);
        const last = page.locator(".search-recent-remove").nth(7);
        await last.focus();
        await changeHistory(terms.slice(0, 7));
        await last.waitFor({ state: "detached" });
        await page.waitForFunction(() => {
          const input = document.querySelector("#record-query");
          if (!input || document.activeElement !== input) return false;
          const r = input.getBoundingClientRect();
          return r.top >= 0 && r.bottom <= innerHeight &&
            [r.top + 4, r.bottom - 4].every((y) =>
              document.elementFromPoint(r.left + r.width / 2, y) === input);
        });
        const submit = page.locator(".search-submit");
        await submit.focus();
        await changeHistory([]);
        await page.locator(".search-recent").waitFor({ state: "detached" });
        assert.ok(await submit.evaluate((el) => document.activeElement === el));
      },
      { viewport: { width: 844, height: 390 }, isMobile: true },
    );

    await run(
      "the landscape keyboard leaves the active option and controls reachable",
      async (page) => {
        const { dialog, input, keyboard, reachable } = await openKeyboardSearch(page);
        await keyboard(200, 24);
        await reachable("input:focus");
        await page.keyboard.press("ArrowUp");
        await reachable("#qs-all[aria-selected=true]");
        await page.keyboard.press(nextControl);
        await reachable(".quick-search-clear:focus");
        await page.keyboard.press(nextControl);
        await reachable(".quick-search-full:focus");
        await page.keyboard.press(previousControl);
        await page.keyboard.press(previousControl);
        // Check in a single frame: the caret and its selected link must both be reachable.
        await reachable('input:focus[aria-activedescendant="qs-all"]', "#qs-all[aria-selected=true]");
        // A swipe to the bottom must not tuck the last link under the focused field.
        const panel = dialog.locator(".quick-search-panel");
        await panel.evaluate((el) => { el.scrollTop = el.scrollHeight; });
        await reachable("input:focus", "#qs-all[aria-selected=true]", ".quick-search-full");
        assert.ok(await panel.evaluate((el) =>
          Math.abs(el.scrollHeight - el.clientHeight - el.scrollTop) <= 1 &&
          el.querySelector("#qs-all").getBoundingClientRect().top >=
            el.querySelector(".quick-search-field").getBoundingClientRect().bottom + 4,
        ), "the last option clears the focused field at the scroll limit");
        await keyboard(150, 0);
        await reachable('input:focus[aria-activedescendant="qs-all"]', "#qs-all[aria-selected=true]");
        // At this height only two of the three controls fit. Let a manual
        // scroll expose the final option and footer without retiring the selection.
        await panel.evaluate((el) => { el.scrollTop = el.scrollHeight; });
        await reachable("#qs-all[aria-selected=true]", ".quick-search-full");
        assert.equal(await input.getAttribute("aria-activedescendant"), "qs-all");
        assert.ok(await panel.evaluate((el) =>
          Math.abs(el.scrollHeight - el.clientHeight - el.scrollTop) <= 1 &&
          el.querySelector("input:focus") !== null,
        ), "a swipe leaves the panel at its limit and the query focused");
        await page.keyboard.press("ArrowDown");
        await reachable("#qs-manager-zeus[aria-selected=true]");
        await page.keyboard.press("ArrowUp");
        await reachable("input:focus");
        assert.equal(await input.getAttribute("aria-activedescendant"), null);
        await page.keyboard.press("ArrowUp");
        await reachable("#qs-all[aria-selected=true]");
        await dialog.locator(".quick-search-close").tap();
        await dialog.waitFor({ state: "hidden" });
        await page.keyboard.press("Control+k");
        await reachable("input:focus");
        assert.equal(await input.getAttribute("aria-activedescendant"), null);
        assert.equal(await dialog.locator(".quick-search-panel").evaluate((el) => el.scrollTop), 0);
      },
      { viewport: { width: 844, height: 390 }, isMobile: true },
    );

    await run(
      "returning with Shift+Tab keeps the search caret above a landscape keyboard",
      async (page) => {
        const { input, keyboard, reachable } = await openKeyboardSearch(page);
        await keyboard(200, 24);
        for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowDown");
        await reachable("#qs-all[aria-selected=true]");
        for (const key of [nextControl, nextControl, previousControl, previousControl])
          await page.keyboard.press(key);
        await reachable('input:focus[aria-activedescendant="qs-all"]', "#qs-all[aria-selected=true]");
        assert.equal(await input.inputValue(), "zeus");
      },
      { viewport: { width: 844, height: 390 }, isMobile: true },
    );

    await run(
      "the floating button leaves clear and close available above a short keyboard",
      async (page) => {
        const { dialog, input, keyboard, reachable } = await openKeyboardSearch(page);
        await dialog.locator(".zeus-button").waitFor();
        await keyboard(150, 0);
        await reachable(".quick-search-close");
        await reachable(".quick-search-clear");
        await dialog.locator(".quick-search-clear").tap();
        assert.equal(await input.inputValue(), "");
        await reachable("input:focus");
        await dialog.locator(".quick-search-close").tap();
        await dialog.waitFor({ state: "hidden" });
      },
      { viewport: { width: 320, height: 740 }, isMobile: true },
    );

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

    for (const action of ["submit", "edit", "tab", "cancel"]) {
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
          if (action === "tab") {
            await page.keyboard.press(nextControl);
            assert.equal(await page.locator(".quick-search-clear").evaluate((el) => el === document.activeElement), true,
              "Tab must leave the field for the clear button while the archive is loading");
          }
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
        } else if (action === "edit" || action === "tab") {
          const input = page.getByRole("combobox", { name: "資料を検索" });
          const dialog = page.locator("dialog.quick-search[open]");
          await dialog.locator("a.is-record").first().waitFor();
          assert.equal(await input.inputValue(), action === "edit" ? "サーガ" : "zeus");
          assert.equal(new URL(page.url()).pathname, "/library");
          if (action === "tab") {
            await page.evaluate(() => new Promise((done) => {
              requestAnimationFrame(() => requestAnimationFrame(done));
            }));
            assert.equal(await dialog.isVisible(), true, "late results must not close the dialog");
            assert.equal(await dialog.locator(".quick-search-clear").evaluate((el) => el === document.activeElement), true,
              "late results must not steal focus");
            await page.keyboard.press(previousControl);
            assert.equal(await input.evaluate((el) => el === document.activeElement), true);
            await page.keyboard.press("Enter");
            await page.waitForURL(
              (url) => url.pathname === "/search" && url.searchParams.get("q") === "zeus",
            );
          }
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

    await run("a failed search shell clears before Escape releases the dialog", async (page) => {
      await page.route(shellChunk, (route) => route.abort());
      const overflow = () => page.evaluate(() => [
        document.documentElement.style.overflow,
        document.body.style.overflow,
      ]);
      const before = await overflow();
      const trigger = page.locator(".library-topbar .side-panel-trigger");
      await trigger.focus();
      await page.keyboard.press("Control+k");
      const form = page.locator('dialog[open] form[action="/search"]');
      const field = form.getByRole("searchbox");
      await field.fill("zeus");
      await page.keyboard.down("Escape");
      try {
        await page.keyboard.down("Escape");
        assert.equal(await field.inputValue(), "");
        assert.deepEqual(await overflow(), ["hidden", "hidden"]);
      } finally {
        await page.keyboard.up("Escape");
      }
      await page.keyboard.press("Escape");
      await form.waitFor({ state: "hidden" });
      assert.deepEqual(await overflow(), before);
      assert.ok(await trigger.evaluate((el) => document.activeElement === el));
    });

    await run("shell failure supports a native search and return", async (page) => {
      const overflow = () => page.evaluate(() => [
        document.documentElement.style.overflow,
        document.body.style.overflow,
      ]);
      const before = await overflow();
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
      assert.deepEqual(await overflow(), ["hidden", "hidden"]);
      blocked = false;
      await form.getByRole("button", { name: "全文検索を開く" }).click();
      await page.waitForURL(
        (url) => url.pathname === "/search" && url.searchParams.get("q") === "zeus",
      );
      assert.equal(await page.locator("#record-query").inputValue(), "zeus");
      await page.goBack({ waitUntil: "domcontentloaded" });
      assert.equal(new URL(page.url()).pathname, "/library", "Back restores the source document");
      await page.locator(".library-topbar .side-panel-trigger").waitFor();
      await form.waitFor({ state: "hidden" });
      assert.deepEqual(await overflow(), before);
    });
  } finally {
    await browser.close();
  }
}

const engines = process.env.PW_ENGINE ? [process.env.PW_ENGINE] : ["chromium", "webkit"];
for (const engine of engines) assert.ok(["chromium", "webkit"].includes(engine));
await runBrowserEngines(engines, verify);
