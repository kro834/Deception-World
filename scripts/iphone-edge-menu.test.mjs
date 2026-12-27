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
  // WebKit can report "finished" before it releases the last sampled transform.
  // The next frame retires it; an actual layout collision must still fail.
  let phase = "running";
  const dial = {
    querySelectorAll: () =>
      ids.map((_, i) => ({
        getAnimations: () =>
          phase && i === 1
            ? [{ transitionProperty: "transform", playState: phase }]
            : [{ transitionProperty: "box-shadow", playState: "running" }],
      })),
  };
  const locator = (selector, owner) => ({
    first() {
      return this;
    },
    last() {
      return this;
    },
    async click() {},
    async scrollIntoViewIfNeeded() {},
    async evaluateAll(read) {
      assert.equal(selector, ".atlas-route-art");
      return read([false, true].map((logo) => ({
        decode: async () => {},
        naturalWidth: scenario === "missing-art" ? 0 : 640,
        naturalHeight: 320,
        classList: { contains: () => logo },
        closest: () => ({
          scrollWidth: 320,
          clientWidth: 320,
          querySelector: () => ({ getBoundingClientRect: () => ({ right: 128 }) }),
        }),
        getBoundingClientRect: () => ({ left: scenario === "label-overlap" ? 100 : 164, width: 156 }),
      })));
    },
    async evaluate(read) {
      if (selector === 'a[href="/gallery"] img') {
        return read({ decode: async () => {}, naturalWidth: scenario === "missing-cover" ? 0 : 900, naturalHeight: 600 });
      }
      assert.equal(selector, ".side-panel-quality");
      return read({ querySelector: (part) => ({
        getBoundingClientRect: () => ({
          left: 112, right: 94, y: part === "legend" && scenario === "legend-overlap" ? 0 : 22, height: 16,
        }),
      }) });
    },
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
    async waitForFunction(predicate) {
      if (!String(predicate).includes(".command-atlas-index [role=tab]")) return;
      const { runInNewContext } = await import("node:vm");
      const ready = runInNewContext("(" + predicate + ")", { document: dial });
      for (phase of ["running", "finished", scenario === "dial-stuck" ? "finished" : null]) {
        if (ready()) return;
      }
      throw new Error("dial did not settle");
    },
    async waitForTimeout() {},
    async screenshot() {},
    keyboard: { async press() {} },
    async evaluate(fn) {
      if (String(fn).includes("overflow:"))
        return { overflow: 0, locked: "true", panel: { left: 0, right: 1440 }, vw: 1440 };
      if (String(fn).includes("heading:"))
        return { heading: { bottom: 50 }, scene: { top: 60 }, close: {}, title: {} };
      if (String(fn).includes("--orbit-selection-scale")) return 1;
      if (String(fn).includes(".command-atlas-index [role=tab]"))
        return phase || scenario === "dial-overlap" ? [["資料", "ページ内"]] : [];
      return "false";
    },
  };
}

test("the menu verifier checks resting targets, complete regions, visible links and page errors", async (t) => {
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
    import assert from "node:assert/strict";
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
  for (const scenario of [
    "ok",
    "no-tabs",
    "missing-find",
    "duplicate",
    "missing-art",
    "missing-cover",
    "label-overlap",
    "legend-overlap",
    "hidden",
    "exception",
    "dial-settles",
    "dial-overlap",
    "dial-stuck",
  ]) {
    rows = undefined;
    process.env = {
      SCENARIO: scenario,
      ARTIFACT_DIR: root,
      QA_ENGINE: "webkit",
      QA_VIEWPORTS: scenario.startsWith("dial-") ? "320" : "desktop",
    };
    process.exitCode = 0;
    url.searchParams.set("scenario", scenario);
    await import(url.href);
    const pass = scenario === "ok" || scenario === "dial-settles";
    const failures = rows.filter((row) => row.status === "fail");
    assert.equal(process.exitCode, pass ? 0 : 1, scenario + ": " + JSON.stringify(failures));
    if (pass) {
      const destinations = rows.find((row) => row.name.includes("every menu region"));
      assert.equal(Object.keys(destinations.visibleLinks).length, 7);
      assert.equal(destinations.visibleLinks["command-atlas-find"], 1);
      assert.ok(rows.some((row) => row.name.includes("page errors") && row.status === "pass"));
    } else {
      assert.equal(failures.length, 1, scenario);
      if (scenario === "dial-stuck") assert.match(failures[0].error, /dial did not settle/);
      if (scenario === "dial-overlap")
        assert.match(failures[0].error, /overlapping target rectangles/);
      if (scenario === "exception") assert.match(failures[0].error, /uncaught in menu/);
      else assert.match(failures[0].name, /every menu region/);
    }
  }
});
