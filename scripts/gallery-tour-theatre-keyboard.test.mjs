import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as data from "../src/components/gallery-tours/tour-data.ts";

const require = createRequire(import.meta.url);
const source = readFileSync(
  new URL("../src/components/gallery-tours/tour-theatre.tsx", import.meta.url),
  "utf8",
);

function mount(
  index,
  suspended = false,
  ready = false,
  playing = false,
  saveData = false,
  imageError = false,
) {
  const effects = [];
  const changes = [];
  const refs = [];
  const requests = [];
  const updates = [];
  const timers = [];
  const timerDelays = [];
  const clearedTimers = [];
  let stateIndex = 0;
  const tour = data.GALLERY_TOURS[0];
  const exports = {};
  runInNewContext(
    ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
    }).outputText,
    {
      exports,
      require(name) {
        if (name === "./tour-data") return data;
        if (name === "@/lib/release-pending-images.js") return require("../src/lib/release-pending-images.js");
        if (name === "@/lib/artwork-stage-gestures") return require("../src/lib/artwork-stage-gestures.ts");
        if (name === "react")
          return {
            useCallback: (callback) => callback,
            useEffect: (effect) => effects.push(effect),
            useRef(value) {
              const ref = { current: value };
              refs.push(ref);
              return ref;
            },
            useState(value) {
              const current = stateIndex++;
              return [
                current === 0 && ready
                  ? { id: tour.stops[index].artworkId, status: "ready" }
                  : current === 1
                    ? playing
                    : imageError && value === "loading"
                      ? "error"
                      : value,
                (next) => updates.push([current, next]),
              ];
            },
          };
        return require(name);
      },
      navigator: { connection: { saveData } },
      document: { visibilityState: "visible" },
      window: {
        setTimeout(callback, delay) {
          timers.push(callback);
          timerDelays.push(delay);
          return timers.length;
        },
        clearTimeout(id) { clearedTimers.push(id); },
      },
      Image: class {
        complete = false;
        removeAttribute(name) {
          assert.equal(name, "srcset");
        }
        set src(value) {
          requests.push(value);
        }
      },
    },
  );
  const tree = exports.GalleryTourTheatre({
    tour,
    index,
    suspended,
    onIndexChange: (next) => changes.push(next),
    onExit() {},
  });
  const nodes = [];
  function visit(node) {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) return node.forEach(visit);
    nodes.push(node);
    visit(node.props?.children);
  }
  visit(tree);
  const renderFrame = () => {
    const frame = nodes.find((node) => node.type?.name === "TourArtwork");
    const previous = nodes.length;
    visit(frame.type(frame.props));
    return nodes.slice(previous);
  };
  return {
    nodes, changes, refs, effects, requests, updates, timers, timerDelays,
    clearedTimers, tour, renderFrame,
  };
}

function key(key, extra = {}) {
  return {
    key,
    preventDefault() {
      this.prevented = true;
    },
    ...extra,
  };
}

test("filmstrip provides one Tab stop and arrows move selection and focus together", () => {
  const view = mount(2);
  const thumbs = view.nodes.filter((node) => node.props?.className === "gallery-tour-thumbnail");
  assert.deepEqual(
    thumbs.map((node) => node.props.tabIndex),
    thumbs.map((_, index) => (index === 2 ? 0 : -1)),
  );
  const focused = [];
  view.refs[0].current = {
    querySelectorAll: () => thumbs.map((_, index) => ({ focus: () => focused.push(index) })),
  };
  for (const [pressed, expected] of [
    ["ArrowLeft", 1],
    ["ArrowRight", 3],
    ["Home", 0],
    ["End", thumbs.length - 1],
  ]) {
    const event = key(pressed);
    thumbs[2].props.onKeyDown(event);
    assert.equal(event.prevented, true);
    assert.equal(view.changes.at(-1), expected);
    assert.equal(focused.at(-1), expected);
  }
  const modified = key("ArrowRight", { ctrlKey: true });
  thumbs[2].props.onKeyDown(modified);
  assert.equal(modified.prevented, undefined);
});

test("stage Home and End navigate without intercepting nested retry controls", () => {
  const view = mount(2);
  const stage = view.nodes.find((node) => node.props?.id === "gallery-tour-stage");
  const target = {};
  for (const [pressed, expected] of [
    ["Home", 0],
    ["End", view.tour.stops.length - 1],
  ]) {
    stage.props.onKeyDown(key(pressed, { target, currentTarget: target }));
    assert.equal(view.changes.at(-1), expected);
  }
  const nested = key("Home", { target: {}, currentTarget: target });
  stage.props.onKeyDown(nested);
  assert.equal(nested.prevented, undefined);
});

test("repeated boundary keys retain focus and stop playback without navigating past the tour", () => {
  for (const [index, pressed] of [
    [0, "ArrowLeft"],
    [data.GALLERY_TOURS[0].stops.length - 1, "ArrowRight"],
  ]) {
    const view = mount(index, false, true, true);
    const thumbs = view.nodes.filter((node) => node.props?.className === "gallery-tour-thumbnail");
    const focused = [];
    view.refs[0].current = {
      querySelectorAll: () => thumbs.map((_, item) => ({ focus: () => focused.push(item) })),
    };
    const event = key(pressed, { repeat: true });
    thumbs[index].props.onKeyDown(event);
    assert.equal(event.prevented, true);
    assert.deepEqual(view.changes, []);
    assert.deepEqual(focused, [index]);
    assert.ok(view.updates.some(([state, next]) => state === 1 && next === false));
  }
});

test("manual thumbnail movement stops playback even before the URL selection commits", () => {
  const view = mount(2, false, true, true);
  const thumb = view.nodes.find(
    (node) => node.props?.className === "gallery-tour-thumbnail" && node.props.tabIndex === 0,
  );
  thumb.props.onKeyDown(key("ArrowRight", { repeat: true }));
  assert.deepEqual(view.changes, [3]);
  assert.ok(view.updates.some(([state, next]) => state === 1 && next === false));
});

test("a return to the displayed thumbnail supersedes a pending selection before route commit", () => {
  for (const input of ["keys", "click"]) {
    const view = mount(0, false, true);
    const thumbs = view.nodes.filter((node) => node.props?.className === "gallery-tour-thumbnail");
    const focused = [];
    view.refs[0].current = {
      querySelectorAll: () => thumbs.map((_, index) => ({ focus: () => focused.push(index) })),
    };
    if (input === "keys") {
      thumbs[0].props.onKeyDown(key("ArrowRight"));
      thumbs[1].props.onKeyDown(key("ArrowLeft"));
      assert.deepEqual(focused, [1, 0]);
    } else {
      thumbs[1].props.onClick();
      thumbs[0].props.onClick();
    }
    thumbs[0].props.onClick();
    assert.deepEqual(view.changes, [1, 0], input);
  }
});

test("stage steps follow the latest request while the previous frame is still displayed", () => {
  const view = mount(0, false, true);
  const stage = view.nodes.find((node) => node.props?.id === "gallery-tour-stage");
  const target = {};
  for (const press of ["ArrowRight", "ArrowRight", "ArrowLeft", "Home", "ArrowLeft"])
    stage.props.onKeyDown(key(press, { target, currentTarget: target }));
  assert.deepEqual(view.changes, [1, 2, 1, 0]);
});

test("repeated transport steps are bounded and supersede a pending auto-advance", () => {
  const view = mount(2, false, true, true);
  view.effects.find((effect) => String(effect).includes("window.setTimeout"))();
  const [previous, next] = view.nodes.find((node) =>
    node.props?.className === "gallery-tour-transport",
  ).props.children.filter((node) => node.type === "button");
  previous.props.onClick();
  previous.props.onClick();
  previous.props.onClick();
  view.timers[0]();
  assert.deepEqual(view.changes, [1, 0]);
  next.props.onClick();
  next.props.onClick();
  assert.deepEqual(view.changes, [1, 0, 1, 2]);
});

test("an immediate transport reversal at either end returns to that end", () => {
  const last = data.GALLERY_TOURS[0].stops.length - 1;
  for (const start of [0, last]) {
    const view = mount(start, false, true);
    const [previous, next] = view.nodes.find((node) =>
      node.props?.className === "gallery-tour-transport",
    ).props.children.filter((node) => node.type === "button");
    const [away, back] = start === 0 ? [next, previous] : [previous, next];
    back.props.onClick();
    assert.deepEqual(view.changes, []);
    away.props.onClick();
    back.props.onClick();
    assert.deepEqual(view.changes, [start === 0 ? 1 : last - 1, start]);
  }
});

test("manual viewing leaves adjacent full images unrequested until a work is selected", () => {
  const view = mount(2, false, true);
  const prefetch = view.effects.find((effect) => String(effect).includes("new Image"));
  assert.ok(prefetch);
  prefetch();
  assert.deepEqual(view.requests, []);

  const thumbnails = view.nodes.filter(
    (node) => node.props?.className === "gallery-tour-thumbnail",
  );
  assert.deepEqual(
    thumbnails.map((node) => node.props.children[0].props.src),
    view.tour.stops.map((stop) => data.getTourArtwork(stop.artworkId).preview),
  );
});

test("autoplay warms only the adjacent artwork when the theatre can advance", () => {
  for (const [suspended, ready, saveData, expected] of [
    [false, true, false, 1],
    [true, true, false, 0],
    [false, false, false, 0],
    [false, true, true, 0],
  ]) {
    const view = mount(2, suspended, ready, true, saveData);
    const prefetch = view.effects.find((effect) => String(effect).includes("new Image"));
    assert.ok(prefetch);
    const stop = prefetch();
    assert.equal(view.requests.length, expected);
    if (expected) {
      assert.equal(view.requests[0], data.getTourArtwork(view.tour.stops[3].artworkId).full);
      stop();
      assert.deepEqual(view.requests, [data.getTourArtwork(view.tour.stops[3].artworkId).full, ""]);
    } else {
      assert.equal(stop, undefined);
    }
  }
});

test("opening a menu stops playback and closing it does not restart a stopped tour", () => {
  const open = mount(2, true, true, true);
  open.effects.find((effect) => String(effect).includes("window.setTimeout"))();
  assert.equal(open.timers.length, 0);
  open.effects.find((effect) => String(effect).includes("!suspended || !playing"))();
  assert.ok(open.updates.some(([state, next]) => state === 1 && next === false));
  const closed = mount(2, false, true, false);
  closed.effects.find((effect) => String(effect).includes("window.setTimeout"))();
  assert.equal(closed.timers.length, 0);
});

test("automatic playback advances one stop and finishes the last artwork without looping", () => {
  const middle = mount(2, false, true, true);
  middle.effects.find((effect) => String(effect).includes("window.setTimeout"))();
  middle.timers[0]();
  assert.deepEqual(middle.changes, [3]);
  const last = mount(middle.tour.stops.length - 1, false, true, true);
  last.effects.find((effect) => String(effect).includes("window.setTimeout"))();
  last.timers[0]();
  assert.deepEqual(last.changes, []);
  assert.ok(last.updates.some(([state, next]) => state === 1 && next === false));
  assert.ok(last.updates.some(([state, next]) => state === 3 && next === true));
});

test("going past the last artwork keeps the completed tour and its notice", () => {
  const view = mount(data.GALLERY_TOURS[0].stops.length - 1, false, true, false);
  const stage = view.nodes.find((node) => node.props?.id === "gallery-tour-stage");
  const target = {};
  stage.props.onKeyDown(key("ArrowRight", { target, currentTarget: target }));
  assert.deepEqual(view.changes, []);
  assert.ok(!view.updates.some(([state]) => state === 3 || state === 5));
});

test("image failure stops playback and a successful retry does not restart it", () => {
  const view = mount(2, false, true, true);
  const frame = view.nodes.find((node) => node.type?.name === "TourArtwork");
  frame.props.onStatus("error");
  assert.ok(view.updates.some(([state, next]) => state === 1 && next === false));
  view.updates.length = 0;
  frame.props.onStatus("loading");
  frame.props.onStatus("ready");
  assert.equal(view.updates.filter(([state]) => state === 1).length, 0);
  assert.equal(view.updates.at(-1)[1].status, "ready");
});

function pendingOriginal() {
  const view = mount(2, false, false, true);
  const mountEffect = view.effects.length;
  const original = view.renderFrame().find(
    (node) => node.props?.className === "gallery-tour-full-image",
  );
  const image = { complete: false, naturalWidth: 0 };
  original.props.ref.current = image;
  const cleanup = view.effects[mountEffect]();
  return { view, image, original, cleanup };
}

test("an unanswered original offers a manual retry and late success leaves the tour paused", () => {
  const { view, image, original } = pendingOriginal();
  assert.equal(view.updates.find(([state]) => state === 0)?.[1].status, "loading");
  assert.deepEqual(view.timerDelays, [30_000]);
  view.timers[0]();
  assert.equal(view.updates.filter(([state]) => state === 0).at(-1)[1].status, "error");
  assert.ok(view.updates.some(([state, next]) => state === 1 && next === false));
  assert.deepEqual(view.requests, []);

  view.updates.length = 0;
  image.complete = true;
  image.naturalWidth = 1086;
  original.props.onLoad({ currentTarget: image });
  assert.equal(view.updates.find(([state]) => state === 0)?.[1].status, "ready");
  assert.ok(!view.updates.some(([state]) => state === 1));
});

test("painting a new work or closing the tour clears the previous original's recovery timer", () => {
  for (const replacement of [{ complete: false, naturalWidth: 0 }, null]) {
    const { view, image, original, cleanup } = pendingOriginal();
    original.props.ref.current = replacement;
    cleanup();
    assert.ok(view.clearedTimers.includes(1));

    view.updates.length = 0;
    view.timers[0]();
    original.props.onError({ currentTarget: image });
    original.props.onLoad({ currentTarget: image });
    assert.deepEqual(view.updates, []);
  }
});

test("late recovery keeps keyboard users at the work only if focus was in the outgoing controls", () => {
  for (const focused of [true, false]) {
    const view = mount(2, false, false, false, false, true);
    const nodes = view.renderFrame();
    const image = nodes.find((node) => node.props?.className === "gallery-tour-full-image");
    const fallback = nodes.find((node) => node.props?.role === "alert");
    const retryButton = {};
    let moved = 0;
    fallback.props.ref.current = {
      ownerDocument: { activeElement: focused ? retryButton : {} },
      contains: (active) => active === retryButton,
      closest(selector) {
        assert.equal(selector, "#gallery-tour-stage");
        return {
          focus(options) {
            assert.equal(options.preventScroll, true);
            moved++;
          },
        };
      },
    };
    const original = {};
    image.props.ref.current = original;
    image.props.onLoad({ currentTarget: original });
    assert.equal(moved, focused ? 1 : 0);
  }
});

test("removing the tour retry button leaves keyboard focus on this artwork without scrolling", () => {
  for (const focused of [true, false]) {
    const view = mount(0, false, false, false, false, true);
    const retry = view.renderFrame().find((node) => node.props?.children === "再読み込み");
    let moved = 0;
    const button = {
      ownerDocument: {},
      closest(selector) {
        assert.equal(selector, "#gallery-tour-stage");
        return {
          focus(options) {
            assert.equal(options.preventScroll, true);
            moved++;
          },
        };
      },
    };
    button.ownerDocument.activeElement = focused ? button : {};
    retry.props.onClick({ currentTarget: button });
    assert.equal(moved, focused ? 1 : 0);
  }
});
