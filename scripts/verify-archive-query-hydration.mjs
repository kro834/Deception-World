import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { checkedUrl } from "./browser-guard.mjs";

const base = new URL(checkedUrl(process.env.BASE_URL ?? "http://127.0.0.1:9472"));
const paths = [
  ["/library", "#library-search"],
  ["/search", "#record-query"],
];
const requestedEngine = process.env.BROWSER;
const engines = requestedEngine ? [requestedEngine] : ["webkit", "chromium"];
const hasReactProps = (field) =>
  field.evaluate((input) => Object.keys(input).some((key) => key.startsWith("__reactProps$")));
const waitForHydration = (page, selector) =>
  page.waitForFunction(
    (target) =>
      Object.keys(document.querySelector(target) ?? {}).some((key) =>
        key.startsWith("__reactProps$"),
      ),
    selector,
  );
const waitForQuery = (page, value) =>
  page.waitForFunction((q) => new URL(location.href).searchParams.get("q") === q, value);
const url = (pathname, query = null) => {
  const destination = new URL(pathname, base);
  if (query !== null) destination.searchParams.set("q", query);
  return destination.href;
};

async function withSsrInput(browser, pathname, selector, initialQuery, check) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    reducedMotion: "reduce",
  });
  const gate = Promise.withResolvers();
  let scripts = 0;
  try {
    await context.addInitScript(() => {
      localStorage.setItem("dw-search-recent-v1", JSON.stringify(["以前の検索"]));
    });
    await context.route("**/*", async (route) => {
      const request = route.request();
      if (new URL(request.url()).origin !== base.origin) return route.abort();
      if (request.resourceType() === "script") {
        scripts++;
        await gate.promise;
      }
      return route.continue();
    });
    const page = await context.newPage();
    await page.goto(url(pathname, initialQuery), { waitUntil: "commit" });
    const field = page.locator(selector);
    await field.waitFor();
    assert.equal(await field.inputValue(), initialQuery ?? "", "SSR field shows the URL query");
    assert.equal(await hasReactProps(field), false, "edit must happen before hydration");
    await check(page, field, async () => {
      assert.ok(scripts > 0, "application scripts were intercepted");
      gate.resolve();
      await waitForHydration(page, selector);
    });
  } finally {
    gate.resolve();
    await context.close();
  }
}

for (const engine of engines) {
  assert.ok(["webkit", "chromium"].includes(engine));
  const browser = await (engine === "webkit"
    ? webkit.launch()
    : chromium.launch({ channel: "chrome" }));
  try {
    for (const [pathname, selector] of paths) {
      await withSsrInput(browser, pathname, selector, null, async (page, field, hydrate) => {
        await field.fill("シエル");
        assert.equal(await field.inputValue(), "シエル");
        assert.equal(await hasReactProps(field), false);
        await hydrate();
        assert.equal(await field.inputValue(), "シエル", "hydration erased pre-React typing");
        await waitForQuery(page, "シエル");
      });

      await withSsrInput(browser, pathname, selector, "ゼウス", async (page, field, hydrate) => {
        await field.fill("");
        await hydrate();
        assert.equal(
          await field.inputValue(),
          "",
          "the original URL query overrode a native clear",
        );
        await waitForQuery(page, null);
      });

      await withSsrInput(browser, pathname, selector, "ゼウス", async (page, field, hydrate) => {
        await field.fill("シエル");
        await field.press("Enter");
        await page.waitForURL(
          (destination) =>
            destination.pathname === pathname && destination.searchParams.get("q") === "シエル",
          { waitUntil: "commit" },
        );
        assert.equal(await field.evaluate((input) => input.defaultValue), "シエル");
        assert.equal(await hasReactProps(field), false);
        await hydrate();
        assert.equal(
          await field.inputValue(),
          "シエル",
          "the native form submission did not survive",
        );
        const other = pathname === "/library" ? "/search" : "/library";
        await page.goto(url(other));
        await page.goBack();
        await waitForQuery(page, "シエル");
        await waitForHydration(page, selector);
        assert.equal(await field.inputValue(), "シエル", "Back lost the committed field value");

        await field.dispatchEvent("compositionstart");
        await field.fill("リームー");
        const intercepted = await field.evaluate((input) => {
          const event = new KeyboardEvent("keydown", {
            key: "Enter",
            isComposing: true,
            bubbles: true,
            cancelable: true,
          });
          return !input.dispatchEvent(event);
        });
        assert.ok(intercepted, "the IME confirmation reached normal submit");
        assert.equal(await field.inputValue(), "リームー");
        assert.equal(new URL(page.url()).searchParams.get("q"), "シエル");
        await field.dispatchEvent("compositionend", { data: "リームー" });
        await waitForQuery(page, "リームー");
        await field.press("Escape");
        await waitForQuery(page, null);
        assert.equal(await field.inputValue(), "");
      });
      console.log(`${engine} ${pathname}: native draft, clear, early submit, Back and IME passed`);
    }
  } finally {
    await browser.close();
  }
}
