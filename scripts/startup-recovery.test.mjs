import assert from "node:assert/strict";
import { getEventListeners } from "node:events";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { STARTUP_RECOVERY_SCRIPT } from "../src/lib/startup-recovery.js";

// Execute exactly the head script without React, a module loader or a network.
function start() {
  const document = Object.assign(new EventTarget(), {
    body: {},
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
  let reloads = 0;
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
    location: { origin, reload: () => reloads++ },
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
        [document, [ready, "DOMContentLoaded"]],
        [window, ["error", "click", "online", "offline"]],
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
