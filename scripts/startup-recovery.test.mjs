import assert from "node:assert/strict";
import { getEventListeners } from "node:events";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { STARTUP_RECOVERY_SCRIPT } from "../src/lib/startup-recovery.js";

// Execute exactly the head script without React, a module loader or a network.
function start(navigation = "navigate", address = "/library", canReplace = true) {
  const added = [];
  const document = Object.assign(new EventTarget(), {
    body: { append(node) { added.push(node); node.parentNode = document.body; } },
    createElement: (tag) => ({
      tagName: tag.toUpperCase(),
      remove() { this.parentNode = null; },
    }),
    readyState: "loading",
    getElementById: (id) => (id === "startup-recovery" ? panel : null),
    querySelector: () => skip,
  });
  const control = (name) => ({
    closest: (selector) =>
      selector === "button" && ["[data-reload]", "[data-dismiss]"].includes(name)
        ? controls[name]
        : null,
    focus: () => (document.activeElement = controls[name]),
    removeAttribute(key) {
      delete this[key];
    },
  });
  const skip = control("skip");
  const reload = control("[data-reload]");
  const archive = { ...control("[data-archive]"), dataset: { archive: "/world" }, hidden: true };
  const hint = { hidden: true };
  const dismiss = control("[data-dismiss]");
  const controls = {
    skip,
    "[data-reload]": reload,
    "[data-archive]": archive,
    "[data-dismiss]": dismiss,
    "[data-offline]": hint,
  };
  const panel = Object.assign(new EventTarget(), {
    hidden: true,
    querySelector: (selector) => controls[selector],
    contains: (node) => [reload, archive, dismiss].includes(node),
  });
  const origin = "https://example.test";
  const location = new URL(address, origin);
  let reloads = 0;
  location.reload = () => reloads++;
  const state = { reader: "kept" };
  let timer;
  const window = Object.assign(new EventTarget(), {
    document,
    addEventListener(name, callback, options) {
      // Resource errors do not bubble, and a hydrating React document can
      // stop a button click before it reaches the panel itself.
      if (name === "error" || name === "click") assert.ok(options.capture, name);
      EventTarget.prototype.addEventListener.call(this, name, callback, options);
    },
    navigator: { onLine: true },
    performance: { getEntriesByType: (kind) => kind === "navigation" ? [{ type: navigation }] : [] },
    location,
    history: {
      state,
      replaceState(next, _unused, url) {
        assert.equal(next, state);
        if (!canReplace) throw new Error("History is unavailable");
        location.href = url;
      },
    },
    setTimeout(callback, delay) {
      assert.equal(delay, 12_000);
      timer = callback;
      return 1;
    },
    clearTimeout(id) {
      assert.equal(id, 1);
      timer = undefined;
    },
  });
  runInNewContext(STARTUP_RECOVERY_SCRIPT, { window, URL });
  // EventTarget.dispatchEvent would replace the resource that raised the error.
  const send = (node, type, target) => {
    const event = new Event(type);
    Object.defineProperty(event, "target", { value: target });
    for (const listener of getEventListeners(node, type)) listener(event);
    return event.cancelBubble;
  };
  const ready = "deception-world:startup-ready";
  return {
    panel,
    document,
    controls,
    reload,
    archive,
    dismiss,
    hint,
    skip,
    added,
    address: () => location.href,
    reloads: () => reloads,
    fail: (override = {}) =>
      send(window, "error", {
        tagName: "SCRIPT",
        type: "module",
        parentNode: document.body,
        src: origin + "/assets/index-abcd.js",
        ...override,
      }),
    timeout: () => timer?.(),
    ready: () => document.dispatchEvent(new Event(ready)),
    click: (node) => send(window, "click", node),
    restore(value, type) {
      window.navigator.onLine = value;
      const event = new Event(type);
      if (type === "pageshow") Object.defineProperty(event, "persisted", { value: true });
      (type === "visibilitychange" ? document : window).dispatchEvent(event);
    },
    online(value) {
      window.navigator.onLine = value;
      window.dispatchEvent(new Event(value ? "online" : "offline"));
    },
    assertStopped() {
      assert.equal(timer, undefined);
      assert.ok(panel.hidden);
      assert.ok(archive.hidden);
      assert.ok(hint.hidden);
      assert.equal(archive.href, undefined);
      for (const [target, events] of [
        [document, [ready, "DOMContentLoaded", "visibilitychange"]],
        [window, ["error", "click", "online", "offline", "pageshow", "focus"]],
      ])
        for (const name of events) assert.equal(getEventListeners(target, name).length, 0, name);
    },
  };
}

test("unrelated resources cannot signal startup failure, and a timely start retires the timer", () => {
  const app = start();
  for (const resource of [
    { tagName: "IMG" },
    { tagName: "LINK" },
    { parentNode: {} },
    { src: "https://other.test/module.js" },
    { type: "text/javascript" },
    { src: "" },
  ])
    app.fail(resource);
  assert.ok(app.panel.hidden);
  app.ready();
  app.fail();
  app.timeout();
  app.assertStopped();
});

test("a missing entry permits one reader-initiated reload and handles connection changes", () => {
  const app = start();
  app.fail();
  assert.equal(app.panel.hidden, false);
  assert.equal(app.hint.hidden, true);
  assert.equal(app.archive.hidden, false);
  assert.equal(app.archive.href, "/world");
  assert.equal(app.click(app.archive), false);
  assert.equal(app.click({ closest: () => ({}) }), false);
  app.reload.focus();
  app.online(false);
  assert.equal(app.document.activeElement, app.dismiss);
  assert.equal(app.hint.hidden, false);
  assert.equal(app.archive.hidden, true);
  assert.equal(app.reload.disabled, true);
  assert.equal(app.archive.href, undefined);
  app.click(app.reload);
  app.online(true);
  assert.equal(app.reloads(), 0);
  assert.equal(app.reload.disabled, false);
  app.click(app.reload);
  assert.equal(app.reloads(), 1);
  assert.equal(app.click(app.dismiss), true);
  assert.equal(app.document.activeElement, app.skip);
  app.fail();
  app.assertStopped();
});

test("a late successful start preserves reading focus and stops offering a reload", () => {
  const app = start();
  const reading = {};
  app.document.activeElement = reading;
  app.timeout();
  assert.equal(app.panel.hidden, false);
  app.ready();
  app.click(app.reload);
  assert.equal(app.reloads(), 0);
  assert.equal(app.document.activeElement, reading);
  app.assertStopped();
});

test("a partial HTML stream waits for complete controls unless startup finishes first", () => {
  for (const readyFirst of [false, true]) {
    const app = start();
    delete app.controls["[data-dismiss]"];
    app.timeout();
    assert.ok(app.panel.hidden);
    if (readyFirst) app.ready();
    app.controls["[data-dismiss]"] = app.dismiss;
    app.document.dispatchEvent(new Event("DOMContentLoaded"));
    assert.equal(app.panel.hidden, readyFirst);
    app.ready();
    app.assertStopped();
  }
});

for (const event of ["pageshow", "visibilitychange", "focus"]) {
  test(`startup recovery rechecks connectivity on ${event} without a network event`, () => {
    const app = start();
    app.fail();
    app.archive.focus();
    app.restore(false, event);
    assert.equal(app.document.activeElement, app.dismiss);
    assert.equal(app.reload.disabled, true);
    assert.equal(app.archive.href, undefined);
    assert.equal(app.hint.hidden, false);
    app.click(app.reload);
    app.restore(true, event);
    assert.equal(app.reload.disabled, false);
    assert.equal(app.archive.href, "/world");
    assert.equal(app.hint.hidden, true);
    assert.equal(app.document.activeElement, app.dismiss);
    assert.equal(app.reloads(), 0);
    app.click(app.reload);
    assert.equal(app.reloads(), 1);
    app.ready();
    app.assertStopped();
  });
}

const bundled = {
  async: true,
  src: "https://example.test/assets/index-f7_b5-x9.js",
  crossOrigin: "anonymous",
  nonce: "fixture",
  integrity: "sha384-fixture",
  referrerPolicy: "same-origin",
};

test("a reader can recover a stale public shell while keeping its history entry and fragment", () => {
  const address = "https://example.test/world#poster-stage";
  const app = start("navigate", address);
  app.fail(bundled);
  assert.equal(app.address(), address);
  assert.equal(app.reloads(), 0);
  app.click(app.reload);
  assert.equal(app.reloads(), 1);
  assert.match(
    app.address(),
    /^https:\/\/example\.test\/world\?__dw_startup_reload=[a-z0-9]+#poster-stage$/,
  );
  const fresh = start("reload", app.address());
  assert.equal(fresh.address(), address);
  assert.equal(fresh.reloads(), 0);
});

test("normal reloads retain reader queries and work when history is unavailable", () => {
  for (const [path, fail, canReplace] of [
    ["/library", bundled, true],
    ["/world?inquiry=world&__dw_startup_reload=manual#poster-stage", bundled, true],
    ["/world", bundled, false],
    ["/world", { ...bundled, src: "https://example.test/assets/optional-f7_b5-x9.js" }, true],
    ["/world", null, true],
  ]) {
    const app = start("navigate", path, canReplace);
    if (fail) app.fail(fail);
    else app.timeout();
    app.click(app.reload);
    assert.equal(app.reloads(), 1);
    assert.equal(app.address(), `https://example.test${path}`);
  }
});

test("a failed module reused across a reload has one fresh, constrained URL and no extra navigation", () => {
  const app = start("reload");
  app.fail(bundled);
  assert.equal(app.added.length, 1);
  assert.equal(app.reloads(), 0);
  const entry = app.added[0];
  const url = new URL(entry.src);
  assert.equal(url.origin + url.pathname, bundled.src);
  assert.ok(url.searchParams.has("startup-retry"));
  assert.equal(entry.type, "module");
  for (const key of ["async", "crossOrigin", "nonce", "integrity", "referrerPolicy"])
    assert.equal(entry[key], bundled[key], key);
  assert.ok(app.panel.hidden);
  app.fail(entry);
  assert.equal(app.added.length, 1);
  assert.equal(app.reloads(), 0);
  assert.equal(app.panel.hidden, false);
  entry.onerror?.();
  assert.equal(entry.parentNode, null);
  app.click(app.dismiss);
  app.assertStopped();
});

test("a successful entry retry leaves the original controls dormant", () => {
  const app = start("reload");
  app.fail(bundled);
  assert.equal(app.added.length, 1);
  app.added[0].onload();
  assert.equal(app.added[0].parentNode, null);
  app.ready();
  app.assertStopped();
  app.fail(bundled);
  assert.equal(app.added.length, 1);
});

test("normal entry, offline, unrelated modules and untrusted URLs cannot inject a retry", () => {
  for (const [type, source, offline] of [
    ["navigate", bundled],
    ["back_forward", bundled],
    ["reload", bundled, true],
    ["reload", { ...bundled, async: false }],
    ["reload", { ...bundled, src: bundled.src + "?manual=yes" }],
    ["reload", { ...bundled, src: bundled.src + "#fragment" }],
    ["reload", { ...bundled, src: "https://somewhere.test/assets/index-f7_b5-x9.js" }],
    ["reload", { ...bundled, src: "https://example.test/assets/optional-f7_b5-x9.js" }],
    ["reload", { ...bundled, src: "https://example.test/other/index-f7_b5-x9.js" }],
  ]) {
    const app = start(type);
    if (offline) app.online(false);
    app.fail(source);
    assert.equal(app.added.length, 0, type + " " + source.src);
    assert.equal(app.reloads(), 0);
    app.ready();
    app.assertStopped();
  }
});

test("a departure from before the app started is noted for it", () => {
  const listeners = [];
  const view = {
    location: { search: "" },
    document: { addEventListener() {}, removeEventListener() {} },
    addEventListener: (name, run) => listeners.push([name, run]),
    removeEventListener() {}, setTimeout: () => 1, clearTimeout() {},
  };
  runInNewContext(STARTUP_RECOVERY_SCRIPT, { window: view, URL });
  assert.equal(view.departing, undefined);
  listeners.find(([name]) => name === "beforeunload")[1]();
  assert.equal(view.departing, true);
});
