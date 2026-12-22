import assert from "node:assert/strict";
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";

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
  const makeContext = ({ viewport }) => {
    contexts.add(viewport.width);
    let location, settled;
    let open = 0;
    let steps = 0, observed = 0, limit = 0;
    const page = {
      async close() {
        assert.equal(steps, Math.min(limit, 30), "visit the bottom or all thirty scroll positions");
        assert.equal(observed, steps, "observe even the final scroll");
        open--;
      },
      on() {},
      async goto(href) {
        const { pathname, search } = new URL(href);
        const route = pathname + search;
        steps = observed = 0;
        limit = viewport.width === 320 ? 40 : 7;
        seen.add(route);
        const expected = landings.get(route) ?? route;
        const override = change?.route === route ? change : {};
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
        if (ms === 65) observed++;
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
    return { newPage: async () => {
      assert.equal(open++, 0, "each visit releases its page before the next route");
      return page;
    }, newCDPSession: async () => ({ send: async () => ({}) }),
    async close() { assert.equal(open, 0); } };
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
  for (const route of [...landings.keys(), "/no-such-record"]) assert.ok(seen.has(route), route);
  for (const [index, fault] of [
    { route: "/gallery", document: "/world" },
    { route: "/library", page: "/gallery" },
    { route: "/managers", page: "/world#manager-archive-other" },
    { route: "/riders", page: "/world" },
    { route: "/?opening=1", page: "/" },
    { route: "/login", document: "/login?returnTo=%2Fgallery" },
    { route: "/teloboros-saga", document: "/teloboros-saga" },
    { route: "/search", page: "https://elsewhere.invalid/search" },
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
