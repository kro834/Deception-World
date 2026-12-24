import assert from "node:assert/strict";
import { getEventListeners } from "node:events";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { CHUNK_RETRY_TIMEOUT_MS } from "../src/lib/chunk-retry.js";

const source = readFileSync(
  new URL("../src/components/command-deck/home-side-menu.tsx", import.meta.url), "utf8",
);
const code = ts.transpileModule(source, {
  fileName: "home-side-menu.tsx",
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
}).outputText;

// Drive the dashboard hook and its real resource loaders. Only the network,
// idle queue and React's commit step are simulated.
function fixture({ idle = true, saveData = false, hidden = false } = {}) {
  const connection = Object.assign(new EventTarget(), { saveData, effectiveType: "4g" });
  const links = [], jobs = new Map(), due = new Map(), requests = [], inputs = [];
  let now = 0;
  const window = Object.assign(new EventTarget(), {
    setTimeout(fn, delay) { jobs.set(fn, delay); due.set(fn, now + delay); return fn; },
    clearTimeout(fn) { jobs.delete(fn); due.delete(fn); },
  });
  window.addEventListener("deception-world:side-menu-open-input", (e) => inputs.push(e.detail));
  if (idle) {
    window.requestIdleCallback = (fn, { timeout }) => window.setTimeout(fn, timeout);
    window.cancelIdleCallback = window.clearTimeout;
  }
  const document = Object.assign(new EventTarget(), {
    hidden, baseURI: "https://example.test/", querySelector: () => null,
    head: { querySelectorAll: () => [], append: (link) => links.push(link) },
    createElement: () => Object.assign(new EventTarget(), {
      setAttribute(name, value) { this[name] = value; },
      getAttribute(name) { return this[name]; },
      remove() { this.removed = true; },
    }),
  });
  class Element {
    closest(selector) { return selector.startsWith(":disabled") ? null : this; }
    contains(target) { return target === this; }
    isConnected = true;
    blur() {}
  }
  const slots = [], effects = [];
  let cursor, dirty, activate, onReady, status;
  const jsx = (_type, props) => {
    if (props.onReady) onReady = props.onReady;
    if (props.onActivate) activate = props.onActivate;
    if (props.role === "status") status = props;
    return {};
  };
  const effect = (run, deps) => {
    const id = cursor++;
    const old = slots[id];
    if (old && deps.every((value, i) => value === old.deps[i])) return;
    effects.push(() => { old?.stop?.(); slots[id] = { deps, stop: run() }; });
  };
  const exports = {};
  runInNewContext(code, {
    performance: { now: () => now },
    URL, location: new URL(document.baseURI), exports, window, document, navigator: { onLine: true, connection }, Element, AbortController, CustomEvent,
    require(name) {
      if (name === "react") return {
        useState(value) {
          const id = cursor++;
          if (!(id in slots)) slots[id] = value;
          return [slots[id], (next) => {
            if (typeof next === "function") next = next(slots[id]);
            if (slots[id] !== next) { slots[id] = next; dirty = true; }
          }];
        },
        useRef(value) { const id = cursor++; return (slots[id] ??= { current: value }); },
        useCallback: (fn) => fn, useEffect: effect, useLayoutEffect: effect, lazy: (fn) => fn,
      };
      if (name === "react/jsx-runtime") return { jsx, jsxs: jsx };
      if (name.includes("shared-navigation-context")) return { useLoadGate: () => ({}) };
      if (name.includes("quick-search-shortcut")) return { isQuickSearchShortcut: () => false };
      if (name.includes("chunk-retry")) return { CHUNK_RETRY_TIMEOUT_MS, loaderChunkUrl: () => null, importWithRetry() {
        const request = Promise.withResolvers();
        requests.push(request);
        return request.promise;
      } };
      if (name.endsWith(".css?url")) return { default: "/assets/home.css" };
      return {};
    },
  });
  const commit = () => {
    do {
      dirty = false;
      cursor = 0;
      status = undefined;
      exports.HomeSideMenu({ children: (trigger) => trigger });
      effects.splice(0).forEach((run) => run());
    } while (dirty);
  };
  const opener = new Element();
  commit();
  return {
    window, document, connection, jobs, links, requests, inputs, other: new Element(),
    status: () => status?.children,
    idle() { for (const fn of [...jobs.keys()]) { window.clearTimeout(fn); fn(); } commit(); },
    advance(ms) {
      now += ms;
      for (const [fn, deadline] of due) if (now >= deadline) { window.clearTimeout(fn); fn(); }
      commit();
    },
    press() { activate({ keyboard: true, opener }); commit(); },
    layerReady() {
      assert.equal(typeof onReady, "function");
      onReady();
      commit();
    },
    async flush() { await new Promise((resolve) => setImmediate(resolve)); commit(); },
  };
}

for (const idle of [true, false]) {
  test("home menu keeps the idle deadline and rechecks visibility and data saving, idle=" + idle, () => {
    const ui = fixture({ idle, hidden: true });
    assert.equal(ui.jobs.size, 0);
    ui.document.hidden = false;
    ui.document.dispatchEvent(new Event("visibilitychange"));
    assert.deepEqual([...ui.jobs.values()], [idle ? 4000 : 1500]);
    ui.connection.saveData = true;
    ui.idle();
    assert.equal(ui.links.length + ui.requests.length, 0);
    ui.connection.saveData = false;
    ui.connection.effectiveType = "slow-2g";
    ui.connection.dispatchEvent(new Event("change"));
    assert.equal(ui.jobs.size, 0);
    ui.connection.effectiveType = "4g";
    ui.connection.dispatchEvent(new Event("change"));
    ui.idle();
    assert.equal(ui.requests.length, 1);
    assert.equal(ui.links.length, 1);
    assert.equal(getEventListeners(ui.connection, "change").length, 0);
  });
}

for (const fault of ["sheet", "module"]) {
  test("a new press recovers only the failed home menu " + fault, async () => {
    const ui = fixture({ saveData: true });
    assert.equal(ui.jobs.size, 0);
    ui.press();
    if (fault === "sheet") ui.requests[0].resolve({ SideMenuLayer() {} });
    else ui.requests[0].reject(Error("failed import after retries"));
    ui.links[0].dispatchEvent(new Event(fault === "sheet" ? "error" : "load"));
    await ui.flush();
    assert.equal(ui.links.length + ui.requests.length, 2, "no automatic loop");
    assert.equal(ui.inputs.length, 0);
    ui.press();
    ui.press();
    if (fault === "sheet") {
      assert.equal(ui.links[0].removed, true);
      assert.match(ui.links[1].href, /^https:\/\/example\.test\/assets\/home\.css\?retry=/);
      ui.links[1].dispatchEvent(new Event("load"));
    } else ui.requests[1].resolve({ SideMenuLayer() {} });
    await ui.flush();
    assert.equal(ui.inputs.length, 0, "resource completion alone cannot consume the opener");
    ui.layerReady();
    ui.layerReady();
    assert.equal(ui.links.length + ui.requests.length, 3);
    assert.equal(ui.inputs.length, 1);
    assert.equal(getEventListeners(ui.window, "keydown").length, 0);
  });
}

for (const action of ["Escape", "Tab", "pagehide", "click", "focusin", "composition"]) {
  test("pending home menu respects " + action + " without discarding ready files", async () => {
    const ui = fixture();
    ui.press();
    const key = action === "composition" ? "Escape" : action;
    const type = ["Escape", "Tab"].includes(key) ? "keydown" : action;
    const event = Object.assign(new Event(type, { cancelable: true }), { key, isComposing: action === "composition" });
    Object.defineProperties(event, { isTrusted: { value: true }, button: { value: 0 } });
    if (type === "click" || type === "focusin")
      Object.defineProperty(event, "target", { value: ui.other });
    assert.ok(ui.window.dispatchEvent(event));
    ui.requests[0].resolve({ SideMenuLayer() {} });
    ui.links[0].dispatchEvent(new Event("load"));
    await ui.flush();
    ui.layerReady();
    assert.equal(ui.inputs.length, action === "composition" ? 1 : 0);
    if (action !== "composition") ui.press();
    assert.equal(ui.inputs.length, 1);
    assert.equal(ui.links.length + ui.requests.length, 2);
    assert.equal(getEventListeners(ui.window, "keydown").length, 0);
  });
}

test("an input between the download and the layer commit is queued, not replayed twice", async () => {
  const ui = fixture();
  ui.idle();
  ui.requests[0].resolve({ SideMenuLayer() {} });
  ui.links[0].dispatchEvent(new Event("load"));
  await ui.flush();
  ui.press();
  assert.equal(ui.inputs.length, 0);
  ui.layerReady();
  assert.equal(ui.inputs.length, 1);
  assert.equal(ui.inputs[0].keyboard, true);
  assert.equal(ui.links.length + ui.requests.length, 2);
});

test("only a fresh press can replace a stalled menu sheet, without a second module", async () => {
  const ui = fixture({ saveData: true });
  ui.press();
  ui.requests[0].resolve({ SideMenuLayer() {} });
  const old = ui.links[0];
  ui.advance(CHUNK_RETRY_TIMEOUT_MS - 1);
  ui.press();
  assert.equal(ui.links.length, 1, "a slow request still has its original budget");
  ui.advance(1);
  await ui.flush();
  assert.equal(ui.links.length, 1, "a timeout by itself does not consume more data");
  ui.press();
  ui.press();
  assert.equal(ui.links.length, 2, "rapid presses join the retry");
  assert.equal(ui.requests.length, 1);
  assert.equal(old.removed, true);
  assert.match(ui.links[1].href, /\?retry=/);
  for (const type of ["load", "error"]) {
    assert.equal(getEventListeners(old, type).length, 0);
    old.dispatchEvent(new Event(type));
  }
  await ui.flush();
  assert.equal(ui.inputs.length, 0);
  ui.links[1].dispatchEvent(new Event("load"));
  await ui.flush();
  ui.layerReady();
  assert.equal(ui.inputs.length, 1);
  assert.equal(getEventListeners(ui.links[1], "error").length, 0);
  assert.equal(getEventListeners(ui.window, "keydown").length, 0);
});

test("even a very slow menu sheet still opens once if no one asks to restart it", async () => {
  const ui = fixture();
  ui.idle();
  ui.press();
  ui.advance(CHUNK_RETRY_TIMEOUT_MS * 2);
  ui.requests[0].resolve({ SideMenuLayer() {} });
  ui.links[0].dispatchEvent(new Event("load"));
  await ui.flush();
  ui.layerReady();
  assert.equal(ui.links.length, 1);
  assert.equal(ui.inputs.length, 1);
});

test("an explicit slow open gives one delayed status until ready, even after a second press", async () => {
  const ui = fixture({ saveData: true });
  ui.press();
  ui.advance(299);
  assert.ok(!ui.status(), "instant opens must not flash a message");
  ui.press();
  ui.advance(1);
  assert.match(ui.status() ?? "", /メニューを読み込んでいます/);
  assert.equal(ui.requests.length + ui.links.length, 2);
  ui.requests[0].resolve({ SideMenuLayer() {} });
  ui.links[0].dispatchEvent(new Event("load"));
  await ui.flush();
  assert.match(ui.status() ?? "", /読み込んでいます/, "still waiting for the layer to be ready");
  ui.layerReady();
  assert.equal(ui.status(), "", "keep the live region mounted but empty after opening");
  assert.equal(ui.inputs.length, 1);
});

for (const fault of ["sheet", "module"]) {
  test("explicit " + fault + " failure gives a retry hint, not an automatic retry", async () => {
    const ui = fixture({ saveData: true });
    ui.press();
    if (fault === "sheet") ui.requests[0].resolve({ SideMenuLayer() {} });
    else ui.requests[0].reject(Error("failed import after retries"));
    ui.links[0].dispatchEvent(new Event(fault === "sheet" ? "error" : "load"));
    await ui.flush();
    assert.match(ui.status() ?? "", /もう一度/);
    ui.advance(CHUNK_RETRY_TIMEOUT_MS * 2);
    assert.equal(ui.links.length + ui.requests.length, 2);
    ui.press();
    assert.equal(ui.status(), "", "a fresh retry clears the old failure immediately");
    if (fault === "sheet") ui.links[1].dispatchEvent(new Event("load"));
    else ui.requests[1].resolve({ SideMenuLayer() {} });
    await ui.flush();
    ui.layerReady();
    assert.equal(ui.status(), "");
    assert.equal(ui.inputs.length, 1);
  });
}

test("preload and a fast explicit open stay silent; ready open has no feedback timer", async () => {
  const ui = fixture();
  ui.idle();
  ui.advance(1000);
  assert.equal(ui.status(), "", "empty live region predates any announcements");
  ui.requests[0].resolve({ SideMenuLayer() {} });
  ui.links[0].dispatchEvent(new Event("error"));
  await ui.flush();
  assert.equal(ui.status(), "", "background failure is silent");
  ui.press();
  ui.links[1].dispatchEvent(new Event("load"));
  await ui.flush();
  ui.layerReady();
  ui.press();
  ui.advance(1000);
  assert.equal(ui.status(), "");
  assert.equal(ui.jobs.size, 0);
});

test("dismissing a delayed open suppresses a later error and never opens the menu", async () => {
  const ui = fixture({ saveData: true });
  ui.press();
  ui.advance(300);
  assert.match(ui.status() ?? "", /読み込んでいます/);
  ui.window.dispatchEvent(new Event("pagehide"));
  await ui.flush();
  ui.links[0].dispatchEvent(new Event("error"));
  await ui.flush();
  assert.equal(ui.status(), "");
  assert.equal(ui.inputs.length, 0);
  assert.equal(ui.jobs.size, 0);
});

test("the failure hint is dismissed when the reader leaves the trigger", async () => {
  const ui = fixture({ saveData: true });
  ui.press();
  ui.links[0].dispatchEvent(new Event("error"));
  await ui.flush();
  assert.match(ui.status() ?? "", /もう一度/);
  const event = new Event("focusin");
  Object.defineProperty(event, "target", { value: ui.other });
  ui.window.dispatchEvent(event);
  await ui.flush();
  assert.equal(ui.status(), "");
  assert.equal(ui.inputs.length, 0);
});
