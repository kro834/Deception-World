import assert from "node:assert/strict";
import { getEventListeners } from "node:events";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { createMemoryHistory } from "@tanstack/history";
import ts from "typescript";
import * as data from "../src/components/gallery-tours/tour-data.ts";
import * as progress from "../src/components/gallery-tours/tour-progress.ts";

const require = createRequire(import.meta.url);
const source = readFileSync(
  new URL("../src/components/gallery-tours/tours-page.tsx", import.meta.url),
  "utf8",
);

function mount({ history = createMemoryHistory(), stopIndex = 0 } = {}) {
  const effects = [];
  const refs = [];
  const updates = [];
  const listeners = new Map();
  const frames = [];
  const storage = { getItem: () => null, setItem() {} };
  let blocked = false;
  const window = {
    requestAnimationFrame: (callback) => frames.push(callback),
    get localStorage() {
      if (blocked) throw new Error("Denied");
      return storage;
    },
    addEventListener: (name, handler) => listeners.set(name, handler),
    removeEventListener: (name, handler) => {
      if (listeners.get(name) === handler) listeners.delete(name);
    },
  };
  let state = 0;
  const exports = {};
  runInNewContext(
    ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
    }).outputText,
    {
      exports,
      window,
      document: Object.assign(new EventTarget(), { hidden: false }),
      AbortController,
      URLSearchParams,
      require(name) {
        if (name === "react")
          return {
            useState: (value) => {
              const index = state++;
              return [value, (next) => updates.push([index, next])];
            },
            useRef: (value) => {
              const ref = { current: value };
              refs.push(ref);
              return ref;
            },
            useEffect: (effect) => effects.push(effect),
            useCallback: (callback) => callback,
          };
        if (name === "./tour-data") return data;
        if (name === "./tour-progress") return progress;
        if (name === "@tanstack/react-router") return { useRouter: () => ({ history }) };
        if (name === "@/components/world/use-world-mode") return { useWorldMode() {} };
        if (name === "react/jsx-runtime") return require(name);
        return new Proxy({}, { get: (_, key) => key });
      },
    },
  );
  const tour = data.GALLERY_TOURS[0];
  const tree = exports.GalleryToursPage({
    tourId: tour.id,
    workId: tour.stops[stopIndex].artworkId,
    onSelect() {},
    onExit() {},
  });
  const effect = effects.find((item) => String(item).includes('addEventListener("storage"'));
  assert.ok(effect);
  return {
    effect,
    effects,
    frames,
    refs,
    updates,
    storage,
    listeners,
    tree,
    tour,
    block: (value) => {
      blocked = value;
    },
  };
}

test("Back waits for the next-tour button and a Tab during loading cancels that return only", () => {
  const [from, to] = data.GALLERY_TOURS;
  const last = from.stops.length - 1;
  const work = from.stops[last].artworkId;
  const history = createMemoryHistory({ initialEntries: [`/gallery-tours?tour=${from.id}&work=${work}`] });
  const view = mount({ history, stopIndex: last });
  const theatre = view.tree.props.children.find((node) => node.type === "main")
    .props.children.props.children[0];
  const unsubscribe = view.effects.find((effect) => String(effect).includes("history.subscribe"))();
  let focused = 0;
  theatre.props.onNextTour();
  history.push(`/gallery-tours?tour=${to.id}&work=${to.stops[0].artworkId}`);
  history.replace(`/gallery-tours?tour=${to.id}&work=${to.stops[1].artworkId}`);
  history.back();
  view.listeners.get("keydown")({ key: "Tab" });
  theatre.props.nextTourButtonRef.current = {
    isConnected: true,
    focus: () => focused++,
    scrollIntoView() {},
  };
  theatre.props.onArtworkReady(work);
  view.frames.splice(0).forEach((frame) => frame());
  assert.equal(focused, 0);
  history.forward();
  history.back();
  theatre.props.onArtworkReady(work);
  view.frames.splice(0).forEach((frame) => frame());
  assert.equal(focused, 1);
  unsubscribe();
});

test("storage recovery clears the unavailable message and cleanup removes the listener", () => {
  const view = mount();
  view.block(true);
  const cleanup = view.effect();
  assert.match(view.updates.at(-1)[1], /保存できません/);
  view.block(false);
  const saved = { [view.tour.id]: { workId: view.tour.stops[1].artworkId, updatedAt: 1 } };
  view.storage.getItem = () => JSON.stringify(saved);
  view.listeners.get("storage")({ key: progress.TOUR_PROGRESS_KEY, storageArea: view.storage });
  assert.deepEqual(view.updates.at(-2), [1, saved]);
  assert.deepEqual(view.updates.at(-1), [2, ""]);
  cleanup();
  assert.equal(view.listeners.has("storage"), false);
});

test("a page restored before a reset notification never recreates the deleted position", () => {
  for (const mode of ["first", "unchanged", "reset", "late-reset", "newer"]) {
    const view = mount();
    const { tour, storage, listeners } = view;
    const theatre = view.tree.props.children.find((node) => node.type === "main")
      .props.children.props.children[0];
    const old = tour.stops[1].artworkId;
    const current = tour.stops[0].artworkId;
    const other = data.GALLERY_TOURS[1];
    let raw = null, writes = 0;
    storage.getItem = () => raw;
    storage.setItem = (_, value) => { writes++; raw = value; };
    progress.saveTourProgress(storage, other.id, other.stops[0].artworkId, 1);
    if (mode !== "first") progress.saveTourProgress(storage, tour.id, old, 1);
    const cleanup = view.effect();
    view.block(true);
    theatre.props.onArtworkReady(current);
    view.block(false);
    const before = raw;
    if (mode.includes("reset")) progress.clearTourProgress(storage, tour.id);
    if (mode === "newer") progress.saveTourProgress(storage, tour.id, old, Date.now() + 1000);
    writes = 0;
    listeners.get("pageshow")({ persisted: true });
    if (mode === "late-reset")
      listeners.get("storage")({
        key: progress.TOUR_PROGRESS_KEY, storageArea: storage, oldValue: before, newValue: raw,
      });
    const saved = progress.readTourProgress(storage);
    assert.equal(saved[other.id]?.workId, other.stops[0].artworkId);
    assert.equal(saved[tour.id]?.workId, mode.includes("reset") ? undefined : mode === "newer" ? old : current, mode);
    assert.equal(writes, Number(mode === "first" || mode === "unchanged"), mode);
    cleanup();
  }
});

test("storage sync ignores other keys and storage areas and contains throwing getters", () => {
  const view = mount();
  view.effect();
  const sync = view.listeners.get("storage");
  const count = view.updates.length;
  sync({ key: progress.TOUR_PROGRESS_KEY, storageArea: {} });
  view.block(true);
  sync({
    key: "another-key",
    get storageArea() {
      return assert.fail("unrelated event");
    },
  });
  assert.equal(view.updates.length, count);
  assert.doesNotThrow(() => sync({ key: null, storageArea: view.storage }));
  assert.match(view.updates.at(-1)[1], /保存できません/);
  assert.doesNotThrow(() =>
    sync({
      key: progress.TOUR_PROGRESS_KEY,
      get storageArea() {
        throw new Error("Denied");
      },
    }),
  );
});

test("late artwork notification cannot overwrite a different active position", () => {
  const view = mount();
  const nodes = [];
  const visit = (node) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) return node.forEach(visit);
    nodes.push(node);
    visit(node.props?.children);
  };
  visit(view.tree);
  assert.equal(nodes.find((node) => node.type === "main")?.props.id, "main");
  const theatre = nodes.find((node) => node.type === "GalleryTourTheatre");
  const position = view.refs.find((ref) => ref.current?.tourId === view.tour.id);
  position.current = { tourId: view.tour.id, workId: view.tour.stops[1].artworkId };
  theatre.props.onArtworkReady(view.tour.stops[0].artworkId);
  assert.equal(view.updates.length, 0);
  position.current = { tourId: data.GALLERY_TOURS[1].id, workId: view.tour.stops[0].artworkId };
  theatre.props.onArtworkReady(view.tour.stops[0].artworkId);
  assert.equal(view.updates.length, 0);
});

test("the last saved artwork remains resumable and offers a separate restart action", () => {
  const entranceSource = readFileSync(
    new URL("../src/components/gallery-tours/tour-entrance.tsx", import.meta.url),
    "utf8",
  );
  const exports = {};
  runInNewContext(
    ts.transpileModule(entranceSource, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
    }).outputText,
    {
      exports,
      require: (name) => {
        if (name === "./tour-data") return data;
        if (name === "./quote-exhibition") return { QuoteExhibition: () => null };
        return require(name);
      },
    },
  );
  const tour = data.GALLERY_TOURS[0];
  const last = tour.stops.at(-1).artworkId;
  const starts = [];
  const tree = exports.GalleryTourEntrance({
    progress: { [tour.id]: { workId: last, updatedAt: 1 } },
    onStart: (...args) => starts.push(args),
    onReset() {},
  });
  const nodes = [];
  const visit = (node) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) return node.forEach(visit);
    nodes.push(node);
    visit(node.props?.children);
  };
  visit(tree);
  const resume = nodes.find(
    (node) => node.props?.["aria-label"] === `最後の作品をもう一度：${tour.title}`,
  );
  const restart = nodes.find(
    (node) => node.props?.["aria-label"] === `${tour.title}を最初から巡る`,
  );
  assert.ok(resume);
  assert.ok(restart);
  resume.props.onClick();
  restart.props.onClick();
  assert.deepEqual(starts, [[tour.id, last], [tour.id]]);
});

function mountShare(clipboard) {
  const values = [];
  const refs = [];
  const effects = [];
  const document = new EventTarget();
  let state = 0;
  let refIndex = 0;
  const exports = {};
  runInNewContext(
    ts.transpileModule(`${source}\nexport { TourShareLink };`, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
    }).outputText,
    {
      exports,
      URL,
      document,
      AbortController,
      window: { location: { origin: "https://example.test" } },
      navigator: { clipboard },
      require(name) {
        if (name === "react")
          return {
            useState: (initial) => {
              const index = state++;
              if (!(index in values)) values[index] = initial;
              return [values[index], (next) => (values[index] = next)];
            },
            useRef: (value) => (refs[refIndex++] ??= { current: value }),
            useEffect: (effect) => effects.push(effect),
          };
        if (name === "react/jsx-runtime") return require(name);
        return {};
      },
    },
  );
  function render() {
    state = 0;
    refIndex = 0;
    effects.length = 0;
    const tree = exports.TourShareLink({ tourId: "starlight", workId: "g05" });
    return {
      button: tree.props.children.find((node) => node.type === "button"),
      input: tree.props.children.find((node) => node?.type === "input"),
    };
  }
  render();
  const unmount = effects[0]();
  return { document, render, unmount, showFallback: () => effects[1]() };
}

const tourLink = "https://example.test/gallery-tours?tour=starlight&work=g05";
test("manual sharing stays natively editable and each failed retry resets the canonical URL", () => {
  const view = mountShare(undefined);
  view.render().button.props.onClick();
  const { input, button } = view.render();
  assert.equal(input.props.type, "url");
  assert.equal(input.props.readOnly, undefined);
  assert.equal(input.props.value, undefined);
  assert.equal(input.props.defaultValue, tourLink);
  assert.equal(input.key, "1");
  const events = [];
  input.props.ref.current = {
    focus: () => events.push("focus"),
    select: () => events.push("select"),
  };
  view.showFallback();
  assert.deepEqual(events, ["focus", "select"]);
  let selected = false;
  input.props.onFocus({ currentTarget: { select: () => (selected = true) } });
  assert.equal(selected, true);

  // A synchronous clipboard failure is batched by React, so clearing the field alone
  // need not unmount it. A new key must restore the canonical URL after manual edits.
  button.props.onClick();
  const retry = view.render();
  assert.equal(retry.input.props.defaultValue, tourLink);
  assert.equal(retry.input.key, "2");
  assert.equal(retry.button.props["aria-disabled"], undefined);
  view.unmount();
});

test("a late clipboard failure offers a link without taking focus from newer input", async () => {
  for (const event of ["pointerdown", "keydown", "focusin", "wheel", "visibilitychange", null]) {
    const copy = Promise.withResolvers();
    const view = mountShare({ writeText: () => copy.promise });
    view.render().button.props.onClick();
    if (event) view.document.dispatchEvent(new Event(event));
    copy.reject(new Error("denied"));
    await new Promise((resolve) => setImmediate(resolve));
    const { input } = view.render();
    assert.equal(input.props.defaultValue, tourLink);
    const calls = [];
    input.props.ref.current = {
      focus: () => calls.push("focus"),
      select: () => calls.push("select"),
    };
    view.showFallback();
    assert.deepEqual(calls, event ? [] : ["focus", "select"], event);
    assert.equal(getEventListeners(view.document, "focusin").length, 0);
    view.unmount();
  }
});

test("successful copy and leaving a pending copy both release input listeners", async () => {
  for (const leave of [false, true]) {
    const copy = Promise.withResolvers();
    const view = mountShare({ writeText: () => copy.promise });
    view.render().button.props.onClick();
    if (leave) view.unmount();
    else {
      copy.resolve();
      await new Promise((resolve) => setImmediate(resolve));
    }
    for (const type of ["pointerdown", "keydown", "focusin", "wheel", "visibilitychange"]) {
      assert.equal(getEventListeners(view.document, type).length, 0, type);
    }
    if (leave) {
      copy.reject(new Error("denied after leaving"));
      await new Promise((resolve) => setImmediate(resolve));
      assert.equal(view.render().input, undefined);
    } else view.unmount();
  }
});
