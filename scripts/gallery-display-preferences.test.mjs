import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import {
  DEFAULT_GALLERY_DISPLAY,
  GALLERY_DISPLAY_KEY,
  normalizeGalleryDisplayPreferences,
  parseGalleryDisplayPreferences,
  readGalleryDisplayPreferences,
  resetGalleryDisplayPreferences,
  updateGalleryDisplayPreferences,
} from "../src/components/gallery/gallery-display-preferences.ts";

function storage() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
}

// Exercise the hooks with isolated browser state and deterministic notification order.
const gallery = new URL("../src/components/gallery/", import.meta.url);
const require = createRequire(gallery);
function compile(name) {
  return ts.transpileModule(readFileSync(new URL(name, gallery), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
}
const watcher = compile("gallery-preference-storage.ts");
const display = compile("use-gallery-display-preferences.ts");

function mountDisplay(block = "") {
  const mine = storage();
  const writes = [];
  const local = {
    getItem(key) {
      if (block === "read") throw new Error("blocked");
      return mine.getItem(key);
    },
    setItem(key, value) {
      if (block === "write") throw new Error("quota");
      writes.push(key);
      mine.setItem(key, value);
    },
    removeItem(key) {
      if (block === "write") throw new Error("blocked");
      writes.push(key);
      mine.removeItem(key);
    },
  };
  const listeners = new Map();
  const window = {
    get localStorage() {
      if (block === "getter") throw new Error("blocked");
      return local;
    },
    addEventListener: (name, fn) => listeners.set(name, fn),
    removeEventListener: (name, fn) => listeners.get(name) === fn && listeners.delete(name),
  };
  const state = [];
  let effect;
  const react = {
    useState(initial) {
      const index = state.push(initial) - 1;
      return [initial, (next) => (state[index] = next)];
    },
    useEffect: (fn) => (effect = fn),
    useRef: (current) => ({ current }),
    useCallback: (fn) => fn,
  };
  const observer = {};
  runInNewContext(watcher, { exports: observer, window });
  const exports = {};
  runInNewContext(display, {
    exports,
    window,
    require(name) {
      if (name === "react") return react;
      if (name === "./gallery-preference-storage") return observer;
      return require(name + ".ts");
    },
  });
  const api = exports.useGalleryDisplayPreferences();
  const cleanup = effect();
  assert.deepEqual(writes, []);
  return {
    ...api,
    mine,
    writes,
    get visible() {
      return { ...state[0] };
    },
    get status() {
      return state[1];
    },
    get error() {
      return state[2];
    },
    block: (next) => (block = next),
    notify: (props = {}) =>
      listeners.get("storage")({ key: GALLERY_DISPLAY_KEY, storageArea: local, ...props }),
    show: (persisted) => listeners.get("pageshow")({ persisted }),
    cleanup() {
      cleanup();
      assert.equal(listeners.size, 0);
    },
  };
}

test("display preferences persist for one browser without modifying artwork preferences", () => {
  const mine = storage();
  const other = storage();
  mine.setItem("deception-world.gallery-feature.v1", "g81");
  mine.setItem("deception-world.gallery-favorites.v1", '["g01"]');
  const result = updateGalleryDisplayPreferences(mine, DEFAULT_GALLERY_DISPLAY, {
    density: "spacious",
    background: "light",
  });
  assert.equal(result.saved, true);
  assert.deepEqual(readGalleryDisplayPreferences(mine), result.preferences);
  assert.deepEqual(readGalleryDisplayPreferences(other), DEFAULT_GALLERY_DISPLAY);
  resetGalleryDisplayPreferences(mine);
  assert.equal(mine.getItem(GALLERY_DISPLAY_KEY), null);
  assert.equal(mine.getItem("deception-world.gallery-feature.v1"), "g81");
  assert.equal(mine.getItem("deception-world.gallery-favorites.v1"), '["g01"]');
});

test("invalid data, deleted keys and unknown values recover to supported defaults", () => {
  for (const value of [null, "", "{broken", "null", "[]", '"compact"', "false", "19"]) {
    assert.deepEqual(parseGalleryDisplayPreferences(value), DEFAULT_GALLERY_DISPLAY);
  }
  assert.deepEqual(
    parseGalleryDisplayPreferences('{"density":"future","background":"light","unknown":true}'),
    { density: "standard", background: "light" },
  );
  assert.deepEqual(normalizeGalleryDisplayPreferences({ density: "compact", background: 4 }), {
    density: "compact",
    background: "ink",
  });
});

test("partial changes retain the other visible preference and do not mutate current state", () => {
  const current = Object.freeze({ density: "compact", background: "warm" });
  const result = updateGalleryDisplayPreferences(storage(), current, { background: "light" });
  assert.deepEqual(result.preferences, { density: "compact", background: "light" });
  assert.deepEqual(current, { density: "compact", background: "warm" });
  assert.deepEqual(DEFAULT_GALLERY_DISPLAY, { density: "standard", background: "ink" });
});

test("quota and unavailable storage keep the requested display but never claim it was saved", () => {
  const broken = {
    setItem() {
      throw new Error("quota");
    },
  };
  for (const target of [broken, undefined]) {
    const result = updateGalleryDisplayPreferences(target, DEFAULT_GALLERY_DISPLAY, {
      density: "compact",
      background: "warm",
    });
    assert.deepEqual(result, {
      preferences: { density: "compact", background: "warm" },
      saved: false,
    });
  }
});

test("failed reset still resets this view without claiming persisted settings were removed", () => {
  const broken = {
    removeItem() {
      throw new Error("blocked");
    },
  };
  for (const target of [broken, undefined]) {
    assert.deepEqual(resetGalleryDisplayPreferences(target), {
      preferences: DEFAULT_GALLERY_DISPLAY,
      saved: false,
    });
  }
});

test("blocked reads surface to the caller instead of masquerading as an empty preference", () => {
  assert.throws(() =>
    readGalleryDisplayPreferences({
      getItem() {
        throw new Error("blocked");
      },
    }),
  );
});

test("external replacements and deletions replace stale local choices with safe values", () => {
  const mine = storage();
  for (const [raw, expected] of [
    ['{"density":"spacious","background":"warm"}', { density: "spacious", background: "warm" }],
    ['{"density":"compact","background":"unsupported"}', { density: "compact", background: "ink" }],
    ["not-json", { density: "standard", background: "ink" }],
    [null, { density: "standard", background: "ink" }],
  ]) {
    if (raw === null) mine.removeItem(GALLERY_DISPLAY_KEY);
    else mine.setItem(GALLERY_DISPLAY_KEY, raw);
    assert.deepEqual(parseGalleryDisplayPreferences(raw), expected);
    assert.deepEqual(readGalleryDisplayPreferences(mine), expected);
  }
});

test("display changes merge against the latest value even before a delayed event or reset", () => {
  const view = mountDisplay();
  assert.deepEqual(view.visible, DEFAULT_GALLERY_DISPLAY);
  const prior = '{"background":"light"}';
  view.mine.setItem(GALLERY_DISPLAY_KEY, prior);
  view.update({ density: "compact" });
  view.notify({ newValue: prior });
  assert.deepEqual(view.visible, { density: "compact", background: "light" });
  assert.deepEqual(readGalleryDisplayPreferences(view.mine), view.visible);
  view.mine.removeItem(GALLERY_DISPLAY_KEY);
  view.update({ background: "warm" });
  view.notify({ key: null, newValue: null });
  assert.deepEqual(view.visible, { density: "standard", background: "warm" });
  assert.deepEqual(readGalleryDisplayPreferences(view.mine), view.visible);
  assert.deepEqual(view.writes, [GALLERY_DISPLAY_KEY, GALLERY_DISPLAY_KEY]);
  view.cleanup();
});

test("recovered storage and persisted pageshow reload only relevant display choices", () => {
  const view = mountDisplay("getter");
  assert.match(view.error, /読み込めません/);
  view.block("");
  view.mine.setItem(GALLERY_DISPLAY_KEY, '{"density":"compact","background":3}');
  view.notify({ storageArea: {} });
  view.notify({ key: "unrelated" });
  view.show(false);
  assert.deepEqual(view.visible, DEFAULT_GALLERY_DISPLAY);
  assert.match(view.error, /読み込めません/);
  view.notify();
  assert.deepEqual(view.visible, { density: "compact", background: "ink" });
  assert.equal(view.error, "");
  view.mine.setItem(GALLERY_DISPLAY_KEY, "{broken");
  view.show(true);
  assert.deepEqual(view.visible, DEFAULT_GALLERY_DISPLAY);
  assert.deepEqual(view.writes, []);
  view.cleanup();
});

test("blocked display reads and failed resets preserve explicit choices until the next edit", () => {
  const view = mountDisplay("read");
  view.mine.setItem(GALLERY_DISPLAY_KEY, '{"background":"light"}');
  view.update({ density: "compact" });
  assert.deepEqual(view.writes, []);
  assert.match(view.error, /保存できません/);
  view.block("");
  view.show(true);
  assert.deepEqual(view.visible, { density: "compact", background: "light" });
  assert.equal(view.status, "");
  assert.match(view.error, /保存できません/);
  view.update({ background: "warm" });
  assert.deepEqual(readGalleryDisplayPreferences(view.mine), {
    density: "compact",
    background: "warm",
  });
  assert.equal(view.error, "");
  view.block("write");
  view.reset();
  view.mine.setItem(GALLERY_DISPLAY_KEY, '{"density":"spacious","background":"light"}');
  view.notify();
  assert.deepEqual(view.visible, DEFAULT_GALLERY_DISPLAY);
  assert.match(view.error, /削除できません/);
  view.block("");
  view.update({ density: "compact" });
  assert.deepEqual(readGalleryDisplayPreferences(view.mine), {
    density: "compact",
    background: "ink",
  });
  assert.equal(view.error, "");
  view.cleanup();
});

test("matching display fields stop masking later changes while other edits remain pending", () => {
  const view = mountDisplay("write");
  view.update({ density: "compact" });
  view.update({ background: "warm" });
  view.block("");
  view.mine.setItem(GALLERY_DISPLAY_KEY, '{"density":"compact","background":"light"}');
  view.notify();
  assert.deepEqual(view.visible, { density: "compact", background: "warm" });
  assert.match(view.error, /保存できません/);
  view.mine.setItem(GALLERY_DISPLAY_KEY, '{"density":"spacious","background":"warm"}');
  view.show(true);
  assert.deepEqual(view.visible, { density: "spacious", background: "warm" });
  assert.equal(view.error, "");
  assert.deepEqual(view.writes, []);
  view.update({ background: "light" });
  assert.deepEqual(readGalleryDisplayPreferences(view.mine), {
    density: "spacious",
    background: "light",
  });
  view.cleanup();
});

test("a second edit already saved by another tab is not replayed after quota recovery", () => {
  const view = mountDisplay("write");
  view.update({ density: "compact" });
  view.mine.setItem(GALLERY_DISPLAY_KEY, '{"density":"compact","background":"warm"}');
  view.update({ background: "warm" });
  assert.equal(view.error, "");
  assert.equal(view.status, "");
  assert.deepEqual(view.visible, { density: "compact", background: "warm" });
  view.mine.setItem(GALLERY_DISPLAY_KEY, '{"density":"spacious","background":"light"}');
  view.block("");
  view.update({ density: "standard" });
  assert.deepEqual(readGalleryDisplayPreferences(view.mine), {
    density: "standard",
    background: "light",
  });
  assert.deepEqual(view.writes, [GALLERY_DISPLAY_KEY]);
  view.cleanup();
});

test("undoing a local display edit retries the write even when the old value matches", () => {
  const view = mountDisplay("write");
  view.mine.setItem(GALLERY_DISPLAY_KEY, JSON.stringify(DEFAULT_GALLERY_DISPLAY));
  view.update({ density: "compact" });
  view.update({ density: "standard" });
  assert.match(view.error, /保存できません/);
  assert.deepEqual(view.visible, DEFAULT_GALLERY_DISPLAY);
  assert.equal(view.status, "");
  view.mine.setItem(GALLERY_DISPLAY_KEY, '{"density":"spacious","background":"ink"}');
  view.block("");
  view.update({ background: "light" });
  assert.deepEqual(readGalleryDisplayPreferences(view.mine), {
    density: "spacious",
    background: "light",
  });
  view.cleanup();
});

test("a first-visit undo releases just the display field returned to its default", () => {
  const view = mountDisplay("write");
  view.update({ density: "compact" });
  view.update({ background: "warm" });
  view.update({ background: "ink" });
  assert.match(view.error, /保存できません/);
  assert.equal(view.mine.getItem(GALLERY_DISPLAY_KEY), null);
  view.mine.setItem(GALLERY_DISPLAY_KEY, '{"density":"standard","background":"light"}');
  view.notify();
  assert.deepEqual(view.visible, { density: "compact", background: "light" });
  view.block("");
  view.update({ density: "spacious" });
  assert.deepEqual(readGalleryDisplayPreferences(view.mine), view.visible);
  assert.equal(view.visible.background, "light");
  view.cleanup();
});

test("an unreadable undo or a passive missing key cannot confirm default display fields", () => {
  for (const source of ["empty", "blocked", "passive"]) {
    const view = mountDisplay("write");
    view.update({ density: "compact" });
    if (source === "empty") view.mine.setItem(GALLERY_DISPLAY_KEY, "");
    if (source === "blocked") view.block("read");
    if (source === "passive") view.mine.setItem(GALLERY_DISPLAY_KEY, '{"density":"compact"}');
    view.update({ density: "standard" });
    view.mine.removeItem(GALLERY_DISPLAY_KEY);
    view.block("");
    view.show(true);
    assert.match(view.error, /保存できません/, source);
    view.mine.setItem(GALLERY_DISPLAY_KEY, '{"density":"spacious"}');
    view.notify();
    assert.equal(view.visible.density, "standard", source);
    view.cleanup();
  }
});

test("fallback values cannot confirm an edit or a failed display key removal", () => {
  const view = mountDisplay("write");
  view.mine.setItem(GALLERY_DISPLAY_KEY, '{"density":"compact","background":"light"}');
  view.notify();
  view.update({ density: "standard" });
  view.mine.setItem(GALLERY_DISPLAY_KEY, '{"density":"bad","background":"warm"}');
  view.notify();
  assert.deepEqual(view.visible, { density: "standard", background: "warm" });
  assert.match(view.error, /保存できません/);
  view.reset();
  for (const value of ["{broken", JSON.stringify(DEFAULT_GALLERY_DISPLAY)]) {
    view.mine.setItem(GALLERY_DISPLAY_KEY, value);
    view.notify();
    assert.match(view.error, /削除できません/);
  }
  view.mine.removeItem(GALLERY_DISPLAY_KEY);
  view.block("read");
  view.show(true);
  assert.match(view.error, /削除できません/);
  view.block("");
  view.notify();
  assert.equal(view.error, "");
  assert.deepEqual(view.writes, []);
  view.cleanup();
});
