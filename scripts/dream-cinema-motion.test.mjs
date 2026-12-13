import assert from "node:assert/strict";
import { getEventListeners } from "node:events";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { Script } from "node:vm";
import { Children } from "react";
import ts from "typescript";

const require = createRequire(import.meta.url);
const key = "deception-world:dream-cinema-motion:v1";
function compile(file) {
  const source = readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
      target: ts.ScriptTarget.ES2022,
    },
  });
  return new Script(outputText, { filename: file });
}
const policy = compile("lib/dream-motion.ts");
const cinema = compile("components/dream-chapter/dream-cinema-effects.tsx");
const tier = compile("lib/dream-gpu/dream-gpu-tier.ts");

function findSwitch(node) {
  if (!node?.props) return;
  if (node.type === "button" && String(node.props.children).includes("夢境の動き")) return node;
  return Children.toArray(node.props.children).map(findSwitch).find(Boolean);
}

// Run the actual switch, effects, and GPU gate. No layout or GPU work runs here.
function visit(values = new Map()) {
  const window = new EventTarget();
  const media = new EventTarget();
  const unrestricted = new EventTarget();
  const network = new EventTarget();
  const observers = new Map();
  const notify = (prop) => {
    const attr = "data-" + prop.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase());
    for (const [callback, keys] of observers) if (keys.includes(attr)) callback();
  };
  const dataset = new Proxy(
    {},
    {
      set(target, prop, value) {
        target[prop] = value;
        notify(prop);
        return true;
      },
      deleteProperty(target, prop) {
        delete target[prop];
        notify(prop);
        return true;
      },
    },
  );
  const writes = [];
  const document = Object.assign(new EventTarget(), { documentElement: { dataset } });
  window.localStorage = {
    getItem: (name) => values.get(name) ?? null,
    setItem(name, value) {
      writes.push([name, value]);
      values.set(name, value);
    },
  };
  media.matches = false;
  Object.defineProperty(unrestricted, "matches", { get: () => !media.matches });
  window.matchMedia = (query) => (query.includes("no-preference") ? unrestricted : media);
  let idle;
  window.setTimeout = (callback) => {
    idle = callback;
  };
  window.clearTimeout = () => {
    idle = undefined;
  };
  let cursor = 0;
  const slots = [];
  const effects = [];
  const cleanup = [];
  function useState(initial) {
    const id = cursor++;
    if (!(id in slots)) slots[id] = initial;
    return [
      slots[id],
      (next) => {
        slots[id] = typeof next === "function" ? next(slots[id]) : next;
      },
    ];
  }
  function useEffect(callback, deps) {
    const id = cursor++;
    if (slots[id] && deps.every((value, i) => Object.is(slots[id][i], value))) return;
    slots[id] = deps;
    effects.push(() => {
      cleanup[id]?.();
      cleanup[id] = callback();
    });
  }
  const modules = { react: { useState, useEffect, useRef: (current) => useState({ current })[0] } };
  function load(script) {
    const exports = {};
    script.runInNewContext({
      exports,
      window,
      document,
      navigator: { connection: network, gpu: { requestAdapter: async () => ({}) } },
      MutationObserver: class {
        constructor(callback) {
          this.callback = callback;
        }
        observe(_root, options) {
          observers.set(this.callback, options.attributeFilter);
        }
        disconnect() {
          observers.delete(this.callback);
        }
      },
      require: (name) => modules[name] ?? require(name),
    });
    return exports;
  }
  modules["@/lib/dream-motion"] = load(policy);
  const { DreamCinemaEffects } = load(cinema);
  const { useDreamGpuTier } = load(tier);
  function MotionPreview() {
    cursor = 0;
    const tree = DreamCinemaEffects();
    const currentTier = useDreamGpuTier();
    effects.splice(0).forEach((run) => run());
    return { button: findSwitch(tree).props, motion: tree.props["data-motion"], currentTier };
  }
  return {
    writes,
    window,
    network,
    dataset,
    toggle: () => MotionPreview().button.onClick(),
    dispose() {
      cleanup.forEach((stop) => stop?.());
      assert.equal(observers.size, 0);
      for (const event of ["storage", "pageshow"])
        assert.equal(getEventListeners(window, event).length, 0);
      for (const source of [media, unrestricted, network])
        assert.equal(getEventListeners(source, "change").length, 0);
    },
    setReduced(reduced) {
      media.matches = reduced;
      media.dispatchEvent(new Event("change"));
      unrestricted.dispatchEvent(new Event("change"));
    },
    async check(pressed, active = pressed, gpuActive = active) {
      // The first effects restore storage, then the second render applies its flag.
      MotionPreview();
      MotionPreview();
      idle?.();
      idle = undefined;
      await new Promise((resolve) => setImmediate(resolve));
      const { button, motion, currentTier } = MotionPreview();
      assert.equal(button["aria-pressed"], pressed, "visitor's choice");
      assert.equal(motion, active ? "on" : "off", "cinema motion");
      assert.equal(currentTier, gpuActive ? "B" : "C", "GPU motion");
    },
  };
}

test("Dream motion persists only deliberate choices across visits and releases its route flag", async () => {
  const values = new Map();
  const first = visit(values);
  await first.check(true);
  assert.deepEqual(first.writes, []);
  first.toggle();
  await first.check(false);
  assert.deepEqual(first.writes, [[key, "off"]]);
  first.dispose();
  assert.equal(first.dataset.dreamMotion, undefined);
  const second = visit(values);
  await second.check(false);
  assert.deepEqual(second.writes, []);
  second.toggle();
  await second.check(true);
  assert.deepEqual(second.writes, [[key, "on"]]);
  second.dispose();
});

test("other tabs, clear and back/forward restores update the switch without writing back", async () => {
  const values = new Map([[key, "malformed"]]);
  const page = visit(values);
  await page.check(true);
  values.set(key, "off");
  const notify = (name) =>
    page.window.dispatchEvent(
      Object.assign(new Event("storage"), { key: name, storageArea: page.window.localStorage }),
    );
  notify("unrelated");
  await page.check(true);
  notify(key);
  await page.check(false);
  values.clear();
  notify(null);
  await page.check(true);
  values.set(key, "off");
  page.window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
  await page.check(false);
  assert.deepEqual(page.writes, []);
  page.dispose();
});

test("device limits pause cinema and GPU motion independently of the manual switch", async () => {
  const page = visit();
  await page.check(true);
  for (const [property, value] of [
    ["worldEffects", "static"],
    ["worldEffects", "saver"],
    ["worldEffects", "economy"],
    ["motionEnabled", "false"],
  ]) {
    page.dataset[property] = value;
    await page.check(true, false);
    delete page.dataset[property];
    await page.check(true);
  }
  page.setReduced(true);
  await page.check(true, false);
  assert.deepEqual(page.writes, []);
  page.toggle();
  page.setReduced(false);
  await page.check(false);
  assert.deepEqual(page.writes, [[key, "off"]]);
  page.dispose();
});

test("Save-Data limits the cinema effects without downgrading the chosen renderer", async () => {
  const page = visit();
  page.network.saveData = true;
  await page.check(true, false, true);
  assert.deepEqual(page.writes, []);
  page.toggle();
  await page.check(false);
  page.network.saveData = false;
  page.network.dispatchEvent(new Event("change"));
  await page.check(false);
  page.toggle();
  await page.check(true);
  page.network.saveData = true;
  page.network.dispatchEvent(new Event("change"));
  await page.check(true, false, true);
  assert.deepEqual(page.writes, [
    [key, "off"],
    [key, "on"],
  ]);
  page.dispose();
});

test("blocked storage and failed writes leave the control usable through a cached return", async () => {
  for (const failure of ["access", "write"]) {
    const page = visit();
    const fail = () => {
      throw new Error("storage unavailable");
    };
    if (failure === "access") Object.defineProperty(page.window, "localStorage", { get: fail });
    else page.window.localStorage.setItem = fail;
    await page.check(true);
    page.toggle();
    await page.check(false);
    // Session storage has no authority over an unsaved local preference.
    page.window.dispatchEvent(Object.assign(new Event("storage"), { key: null, storageArea: {} }));
    await page.check(false);
    page.window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
    await page.check(false);
    page.toggle();
    await page.check(true);
    page.dispose();
  }
});
