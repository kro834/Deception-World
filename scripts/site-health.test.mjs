import assert from "node:assert/strict";
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { runInNewContext } from "node:vm";

const landings = new Map([
  ["/?opening=1", "/?opening=true"],
  ["/characters", "/world#manager-archive-other"],
  ["/managers", "/world#manager-archive"],
  ["/riders", "/world#riders-return"],
  ["/teloboros-saga", "/rexonance-saga-s-quasar"],
  ["/login", "/login?returnTo=%2Fworld"],
]);

test("site health checks both the document and the settled page, including alias fragments", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "dw-health-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const script = "verify-site-health.mjs";
  copyFileSync(new URL(script, import.meta.url), join(root, script));
  // Self-reference resolves the verifier's Playwright import to this stub.
  writeFileSync(join(root, "package.json"), '{"name":"playwright","exports":"./stub.mjs"}');
  const stub = join(root, "stub.mjs");
  writeFileSync(stub, "export const chromium = {};");
  const { chromium } = await import(pathToFileURL(stub).href);
  t.mock.method(console, "log", () => {});
  let change;
  const seen = new Set();
  const contexts = new Set();
  const makeContext = (options) => {
    const { viewport } = options;
    assert.deepEqual(options, {
      viewport: { width: viewport.width, height: 900 },
      hasTouch: true,
      reducedMotion: "reduce",
    });
    contexts.add(viewport.width);
    let location, settled;
    let override;
    const listeners = new Map();
    const observationWindows = [];
    let opened = false;
    let visiting = false;
    let historyReset = true;
    let init;
    let origin;
    let steps = 0, observed = 0, limit = 0;
    const page = {
      async close() {
        assert.equal(visiting, false, "retire the last document before closing the tab");
      },
      async addInitScript(fn, baseOrigin) {
        init = fn;
        origin = baseOrigin;
      },
      on(event, listener) {
        assert.equal(listeners.has(event), false, "do not accumulate listeners between routes");
        listeners.set(event, listener);
      },
      async goto(href) {
        if (href === "about:blank") {
          assert.equal(visiting, true);
          assert.equal(steps, Math.min(limit, 30), "visit the bottom or all thirty scroll positions");
          assert.equal(observed, steps, "observe even the final scroll");
          assert.deepEqual(observationWindows, [900, ...Array(steps).fill(65), 300]);
          visiting = false;
          return null;
        }
        assert.equal(visiting, false, "retire the previous document before the next visit");
        assert.equal(historyReset, true, "the next document starts with clean tab history");
        const { pathname, search, origin: pageOrigin } = new URL(href);
        const window = {};
        window.top = window;
        const sessionStorage = new Map([["from-previous-visit", "1"]]);
        runInNewContext(`(${init.toString()})(origin)`, {
          window, location: { origin: pageOrigin }, sessionStorage, origin,
        });
        assert.equal(sessionStorage.size, 0, "clear tab storage before app scripts run");
        visiting = true;
        historyReset = false;
        const route = pathname + search;
        steps = observed = 0;
        observationWindows.length = 0;
        limit = viewport.width === 320 ? 40 : 7;
        seen.add(route);
        const expected = landings.get(route) ?? route;
        override = change?.route === route ? change : {};
        const document = new URL(override.document ?? expected, href);
        document.hash = ""; // HTTP responses do not include fragments.
        location = new URL(expected, href);
        settled = new URL(override.page ?? expected, href);
        if (route === "/transformation-lab") settled.search = "?rider=saga&form=standard";
        if (route === "/form-archive") settled.search = "?form=standard";
        return {
          url: () => document.href,
          status: () => override.status ?? (route === "/no-such-record" ? 404 : 200),
        };
      },
      url: () => location.href,
      async waitForTimeout(ms) {
        observationWindows.push(ms);
        if (ms === 65) observed++;
        if (ms === 300 && override.pageError) {
          listeners.get("pageerror")(new Error(override.pageError));
        }
        if (ms === 300 && override.httpError) {
          listeners.get("response")({
            status: () => 500,
            url: () => new URL(override.httpError, location).href,
            request: () => ({ resourceType: () => "script" }),
          });
        }
        location = settled;
      },
      async evaluate(fn) {
        if (String(fn).includes("scrollBy")) {
          assert.doesNotMatch(String(fn), /setTimeout/, "no timer in the page under test");
          assert.equal(observed, steps);
          return ++steps === limit;
        }
        return {
          overflow: 0,
          duplicateIds: [],
          brokenImages: [],
          emptyButtons: [],
          missingAnchors: [],
        };
      },
    };
    return {
      async newPage() {
        assert.equal(opened, false, "keep one tab for this viewport");
        opened = true;
        return page;
      },
      async newCDPSession() {
        return {
          async send(command) {
            if (command === "Page.resetNavigationHistory") {
              assert.equal(visiting, false, "reset history with the previous document retired");
              historyReset = true;
            }
            return {};
          },
        };
      },
      async close() { assert.equal(visiting, false); },
    };
  };
  let launches = 0;
  let closes = 0;
  chromium.launch = async () => {
    launches++;
    let active = false;
    return {
      newContext(options) {
        assert.equal(active, false, "a browser must not mix viewport runs");
        active = true;
        return makeContext(options);
      },
      async close() { closes++; },
    };
  };
  const url = pathToFileURL(join(root, script));
  await import(url.href);
  assert.equal(launches, 3);
  assert.equal(closes, launches);
  assert.deepEqual([...contexts], [320, 768, 1440]);
  for (const route of [...landings.keys(), "/world/ep/02", "/no-such-record"]) {
    assert.ok(seen.has(route), route);
  }
  for (const [index, fault] of [
    { route: "/gallery", document: "/world" },
    { route: "/library", page: "/gallery" },
    { route: "/managers", page: "/world#manager-archive-other" },
    { route: "/riders", page: "/world" },
    { route: "/?opening=1", page: "/" },
    { route: "/login", document: "/login?returnTo=%2Fgallery" },
    { route: "/teloboros-saga", document: "/teloboros-saga" },
    { route: "/search", page: "https://elsewhere.invalid/search" },
    { route: "/search", pageError: "script did not start" },
    { route: "/search", httpError: "/assets/missing-script.js" },
    { route: "/no-such-record", page: "/world" },
    { route: "/no-such-record", status: 200 },
  ].entries()) {
    change = fault;
    url.searchParams.set("fault", index);
    await assert.rejects(
      import(url.href),
      (error) => error.code === "ERR_ASSERTION" && error.message.includes(fault.route),
      JSON.stringify(fault),
    );
    assert.equal(closes, launches, "all browsers are released after a failed assertion");
  }
});
