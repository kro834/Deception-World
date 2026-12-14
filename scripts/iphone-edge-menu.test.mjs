import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";

// Exercise the verifier's reporting and exit status without loading a browser.
// The real mobile geometry and touch cases stay in the browser run.
function fakePage() {
  const scenario = process.env.SCENARIO;
  const ids = ["find", "sections", "special", "stories", "riders", "information", "system"];
  let onError;
  const locator = (selector, owner) => ({
    first() {
      return this;
    },
    last() {
      return this;
    },
    async click() {},
    async scrollIntoViewIfNeeded() {},
    async all() {
      if (scenario === "no-tabs") return [];
      const groups = scenario === "missing-find" ? ids.slice(1) : ids;
      return groups.map((id) => ({
        async click() {},
        async getAttribute(attr) {
          if (attr === "aria-selected") return "true";
          const target = scenario === "duplicate" && id === "find" ? "sections" : id;
          return "command-atlas-" + target;
        },
      }));
    },
    locator(child) {
      return locator(child, selector);
    },
    async count() {
      if (
        scenario === "hidden" &&
        owner === "#command-atlas-special" &&
        selector === "a[href]:visible"
      )
        return 0;
      return 1;
    },
  });
  return {
    locator,
    on(type, handler) {
      if (type === "pageerror") onError = handler;
    },
    async bringToFront() {},
    async goto() {
      if (scenario === "exception") onError?.(new Error("uncaught in menu"));
    },
    setDefaultTimeout() {},
    async waitForFunction() {},
    async waitForTimeout() {},
    async screenshot() {},
    keyboard: { async press() {} },
    async evaluate(fn) {
      if (String(fn).includes("overflow:"))
        return { overflow: 0, locked: "true", panel: { left: 0, right: 1440 }, vw: 1440 };
      if (String(fn).includes("heading:")) return { heading: {}, scene: {}, close: {}, title: {} };
      return "false";
    },
  };
}

test("the menu verifier rejects incomplete regions, hidden links and uncaught page errors", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "dw-menu-test-"));
  const { env, exitCode } = process;
  t.after(() => {
    process.env = env;
    process.exitCode = exitCode;
    rmSync(root, { recursive: true, force: true });
  });
  const script = "verify-iphone-edge-menu.mjs";
  copyFileSync(new URL(script, import.meta.url), join(root, script));
  const pkg = join(root, "node_modules/playwright");
  mkdirSync(pkg, { recursive: true });
  writeFileSync(join(pkg, "package.json"), '{"type":"module","exports":"./index.js"}');
  writeFileSync(
    join(pkg, "index.js"),
    `
    ${fakePage}
    export const devices = {}, chromium = {};
    export const webkit = {
      async launch() {
        return {
          async newContext() { return { newPage: fakePage, async close() {} }; },
          async close() {},
        };
      }
    };
  `,
  );
  let rows;
  t.mock.method(console, "log", (json) => {
    rows = JSON.parse(json);
  });
  t.mock.method(console, "error", () => {});
  const url = pathToFileURL(join(root, script));
  for (const scenario of ["ok", "no-tabs", "missing-find", "duplicate", "hidden", "exception"]) {
    rows = undefined;
    process.env = {
      SCENARIO: scenario,
      ARTIFACT_DIR: root,
      QA_ENGINE: "webkit",
      QA_VIEWPORTS: "desktop",
    };
    process.exitCode = 0;
    url.searchParams.set("scenario", scenario);
    await import(url.href);
    assert.equal(process.exitCode, scenario === "ok" ? 0 : 1, scenario);
    const failures = rows.filter((row) => row.status === "fail");
    if (scenario === "ok") {
      const destinations = rows.find((row) => row.name.includes("every menu region"));
      assert.equal(Object.keys(destinations.visibleLinks).length, 7);
      assert.equal(destinations.visibleLinks["command-atlas-find"], 1);
      assert.ok(rows.some((row) => row.name.includes("page errors") && row.status === "pass"));
    } else {
      assert.equal(failures.length, 1, scenario);
      if (scenario === "exception") assert.match(failures[0].error, /uncaught in menu/);
      else assert.match(failures[0].name, /every menu region/);
    }
  }
});
