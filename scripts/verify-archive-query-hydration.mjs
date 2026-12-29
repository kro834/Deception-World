import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { checkedUrl } from "./browser-guard.mjs";
import { browserWords, recordBack } from "./helpers/back-record.mjs";

const base = new URL(checkedUrl(process.env.BASE_URL ?? "http://127.0.0.1:9472"));
const paths = [
  ["/library", "#library-search", "#library-browse-results > [role=status]"],
  ["/search", "#record-query", "#record-results-heading"],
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

async function verifyImeSubmit(page, field, resultsSelector) {
  const button = page.locator("form").filter({ has: field }).locator('button[type="submit"]');
  await field.dispatchEvent("compositionstart");
  await field.fill("シエル");
  const time = Date.now();
  await page.clock.install({ time });
  await page.clock.pauseAt(time + 5000);
  // Test both actions inside the same compositionend guard window.
  await field.dispatchEvent("compositionend", { data: "シエル" });
  await field.press("Enter");
  assert.equal(
    await field.evaluate((input) => input === document.activeElement),
    true,
    "IME confirmation keeps focus in the field",
  );
  assert.equal(new URL(page.url()).searchParams.get("q"), null, "IME confirmation does not submit");
  await button.click();
  await page.clock.resume();
  await waitForQuery(page, "シエル");
  await page.waitForFunction(
    (target) => document.querySelector(target) === document.activeElement,
    resultsSelector,
    { timeout: 5000 },
  );
}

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

const routeChunk = (pathname) => {
  const name = pathname.slice(1);
  return new RegExp(
    `/(?:assets/${name}-route-page-[\\w-]+\\.js|src/components/${name}/${name}-route-page\\.tsx)(?:\\?|$)`,
  );
};
const routerReloaded = (page) =>
  page.evaluate(() =>
    Object.keys(sessionStorage).some((key) => key.startsWith("tanstack_router_reload:")),
  );

async function verifyBackDuringViewLoad(browser, pathname, selector) {
  const context = await browser.newContext({ serviceWorkers: "block" });
  const gate = Promise.withResolvers();
  const destination = pathname === "/library" ? "/search" : "/library";
  const chunk = routeChunk(destination);
  try {
    await context.route(
      (location) => location.origin !== base.origin,
      (route) => route.abort(),
    );
    const page = await context.newPage();
    await page.goto(url(pathname, "シエル"));
    await waitForHydration(page, selector);
    let destinationDocuments = 0;
    page.on("request", (request) => {
      if (request.isNavigationRequest() && new URL(request.url()).pathname === destination)
        destinationDocuments++;
    });
    await context.route(chunk, async (route) => {
      await gate.promise;
      // WebKit can already have cancelled the routed resource when Back commits.
      await route.continue().catch(() => {});
    });
    const moduleRequested = page.waitForRequest((request) => chunk.test(request.url()));
    await page.goto(url(destination), { waitUntil: "commit" });
    await moduleRequested;
    assert.equal(new URL(page.url()).pathname, destination);
    await recordBack(page, url(pathname, "シエル"), async (returned) => {
      returned(await page.goBack({ waitUntil: "commit" }));
      await page.waitForURL(
        (location) => location.pathname === pathname && location.searchParams.get("q") === "シエル",
        { waitUntil: "commit" },
      );
    });
    gate.resolve();
    await waitForHydration(page, selector);
    assert.equal(await page.locator(selector).inputValue(), "シエル");
    assert.equal(destinationDocuments, 1, "the departing document reloaded over Safari Back");
    assert.equal(await routerReloaded(page), false);
  } finally {
    gate.resolve();
    await context.close();
  }
}

async function verifyMissingViewRecovery(browser, pathname, selector) {
  const context = await browser.newContext({ serviceWorkers: "block" });
  const chunk = routeChunk(pathname);
  try {
    await context.route(
      (location) => location.origin !== base.origin,
      (route) => route.abort(),
    );
    const page = await context.newPage();
    let documents = 0;
    let missing = 0;
    page.on("request", (request) => {
      if (request.isNavigationRequest() && new URL(request.url()).pathname === pathname)
        documents++;
    });
    await context.route(chunk, (route) => {
      if (documents > 1) return route.continue();
      missing++;
      return route.fulfill({ status: 404, body: "stale archive view" });
    });
    const recovered = page.waitForResponse(
      (response) => documents > 1 && chunk.test(response.url()) && response.ok(),
    );
    await page.goto(url(pathname, "シエル"), { waitUntil: "commit" });
    await recovered;
    await waitForHydration(page, selector);
    assert.equal(await page.locator(selector).inputValue(), "シエル");
    assert.ok(missing >= 2, "the active document retried its missing view");
    assert.equal(documents, 2, "an actual missing view must reload once");
    assert.equal(await routerReloaded(page), true);
  } finally {
    await context.close();
  }
}

for (const engine of engines) {
  assert.ok(["webkit", "chromium"].includes(engine));
  const browser = await (engine === "webkit"
    ? webkit.launch({ logger: browserWords })
    : chromium.launch({ channel: "chrome" }));
  try {
    for (const [pathname, selector, resultsSelector] of paths) {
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
        await page.context().unrouteAll({ behavior: "wait" });
        await page.goto(url(other));
        await recordBack(page, url(pathname, "シエル"), async (returned) => {
          returned(await page.goBack());
          await waitForQuery(page, "シエル");
        });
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
        await verifyImeSubmit(page, field, resultsSelector);
      });
      await verifyBackDuringViewLoad(browser, pathname, selector);
      await verifyMissingViewRecovery(browser, pathname, selector);
      console.log(
        `${engine} ${pathname}: native draft, early submit, Back during load, IME confirmation, immediate search button and 404 recovery passed`,
      );
    }
  } finally {
    await browser.close();
  }
}
