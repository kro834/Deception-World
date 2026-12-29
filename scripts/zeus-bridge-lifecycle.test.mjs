import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";

const source = readFileSync(new URL("../public/archive-zeus-bridge.js", import.meta.url), "utf8");

function mountBridge(comparisonControls = {}) {
  let serial = 0,
    layoutReads = 0,
    walks = 0;
  const timers = new Map(),
    reports = [],
    visibilityChecks = [];
  const rect = { left: 18, top: 120, right: 180, bottom: 144, width: 162, height: 24 };
  const visible = {
    parentElement: null,
    checkVisibility(options) {
      visibilityChecks.push(options);
      return true;
    },
    getBoundingClientRect() {
      layoutReads++;
      return rect;
    },
  };
  const skipped = {
    parentElement: null,
    // The native API returns true for skipped content-visibility:auto
    // content unless callers explicitly request the additional check.
    checkVisibility(options) {
      visibilityChecks.push(options);
      return options?.contentVisibilityAuto !== true;
    },
    getBoundingClientRect() {
      throw new Error("A content-visibility:auto skipped record was laid out");
    },
  };
  const closed = {
    parentElement: null,
    checkVisibility(options) {
      visibilityChecks.push(options);
      return false;
    },
    getBoundingClientRect() {
      throw new Error("A closed record was laid out");
    },
  };
  const doc = new EventTarget(),
    win = new EventTarget();
  Object.assign(doc, {
    hidden: false,
    readyState: "complete",
    scrollingElement: { scrollTop: 0, scrollHeight: 2000 },
    querySelectorAll(selector) {
      if (selector.startsWith("h1,")) return [closed, skipped, visible];
      if (selector.startsWith(".mobile-dock")) {
        const controlSelectors = selector.split(",").map((part) => part.trim());
        const controls = Object.entries(comparisonControls)
          .filter(([name]) => controlSelectors.includes(name))
          .map(([, [left, top, right, bottom]]) => ({
            getBoundingClientRect: () => ({
              left,
              top,
              right,
              bottom,
              width: right - left,
              height: bottom - top,
            }),
          }));
        return [closed, skipped, ...controls];
      }
      return [];
    },
    createRange: () => ({ selectNodeContents() {}, getClientRects: () => [rect] }),
    createTreeWalker() {
      walks++;
      let seen = false;
      return {
        nextNode: () =>
          seen ? null : ((seen = true), { nodeValue: "SAGA", parentElement: visible }),
      };
    },
  });
  Object.assign(win, {
    parent: { postMessage: (report) => reports.push(report) },
    innerWidth: 390,
    innerHeight: 844,
    getComputedStyle: () => ({ visibility: "visible", opacity: "1", fontSize: "16px" }),
    setTimeout(fn) {
      timers.set(++serial, fn);
      return serial;
    },
    clearTimeout: (id) => timers.delete(id),
  });
  runInNewContext(source, { window: win, document: doc, NodeFilter: { SHOW_TEXT: 4 } });
  return {
    win,
    doc,
    timers,
    reports,
    visibilityChecks,
    reads: () => layoutReads,
    walks: () => walks,
    flush() {
      for (const [id, fn] of [...timers]) {
        timers.delete(id);
        fn();
      }
    },
  };
}

test("the archive bridge never lays out closed or content-visibility-skipped records", () => {
  const ui = mountBridge();
  ui.flush();
  assert.equal(ui.reports.length, 1);
  assert.equal(ui.walks(), 1, "only the visible title's text is measured");
  assert.deepEqual(Array.from(ui.reports[0].words[0]), [18, 120, 180, 144]);
  assert.equal(ui.reports[0].controls.length, 0);
});

test("the bridge requests contentVisibilityAuto before title, text and control geometry", () => {
  const ui = mountBridge();
  ui.flush();
  assert.equal(ui.visibilityChecks.length, 6);
  assert.ok(
    ui.visibilityChecks.every((options) => options?.contentVisibilityAuto === true),
    "native checkVisibility defaults this option to false",
  );
});

test("comparison inputs send their full hit areas to the floating shortcut", () => {
  const controls = {
    ".compare-native-select": [204, 128, 374, 172],
    ".compare-range": [204, 184, 374, 234],
    ".compare-swap": [18, 66, 372, 110],
  };
  const ui = mountBridge(controls);
  ui.flush();
  assert.deepEqual(
    Array.from(ui.reports[0].controls, (bounds) => Array.from(bounds)),
    Object.values(controls),
  );
});

test("a burst of archive scrolls still reports once after settling", () => {
  const ui = mountBridge();
  ui.flush();
  const reads = ui.reads();
  for (let i = 0; i < 100; i++) ui.win.dispatchEvent(new Event("scroll"));
  assert.equal(ui.timers.size, 1);
  assert.equal(ui.reads(), reads, "scroll events perform no synchronous geometry reads");
  ui.flush();
  assert.equal(ui.reports.length, 2);
  assert.equal(
    ui.reports[1].reason,
    "scroll",
    "a scroll still releases a manually dropped position",
  );
});

test("the suspended bridge avoids geometry work, then refreshes on foreground return", () => {
  const ui = mountBridge();
  ui.doc.hidden = true;
  ui.flush();
  assert.equal(ui.reads(), 0);
  assert.equal(ui.reports.length, 0);
  ui.doc.hidden = false;
  ui.doc.dispatchEvent(new Event("visibilitychange"));
  ui.flush();
  assert.equal(ui.reports.length, 1);
  assert.equal(ui.reports[0].reason, "change");
});

test("a BFCache pageshow sends a fresh placement report without waiting for another tap", () => {
  const ui = mountBridge();
  ui.flush();
  ui.win.dispatchEvent(new Event("pageshow"));
  ui.flush();
  assert.equal(ui.reports.length, 2);
  assert.equal(ui.reports[1].reason, "load");
});

test("the active form's artwork is a zoom control even when the image failed", () => {
  // The 320px Realm view puts the top-left tap inside Ciel's old fallback.
  // The empty art button has no text from which the bridge can infer its size.
  const rect = [24, 369.3, 296, 709.3];
  const ui = mountBridge({ ".form-detail.is-active .art-trigger": rect });
  ui.flush();
  assert.deepEqual(Array.from(ui.reports[0].controls, (bounds) => Array.from(bounds)), [rect]);
  rect[1] = -360;
  rect[3] = -20;
  ui.win.dispatchEvent(new Event("scroll"));
  ui.flush();
  assert.equal(ui.reports.at(-1).controls.length, 0, "the art releases the space after scrolling away");
});

test("a scroll from the cover to the form keeps Ciel off the next press and its label", () => {
  const cover = [0, 98, 320, 418];
  const toolbar = [23, 756, 297, 848];
  const artwork = [24, 883, 296, 1223];
  const ui = mountBridge({
    ".cover-gallery img": cover,
    ".detail-toolbar": toolbar,
    ".form-detail.is-active .art-trigger": artwork,
  });
  const reported = () => Array.from(ui.reports.at(-1).controls, (bounds) => Array.from(bounds));
  ui.flush();
  assert.deepEqual(reported(), [cover, toolbar]);
  for (const rect of [cover, toolbar, artwork]) {
    rect[1] -= 514;
    rect[3] -= 514;
  }
  ui.win.dispatchEvent(new Event("scroll"));
  ui.flush();
  assert.deepEqual(reported(), [toolbar, artwork]);
});
