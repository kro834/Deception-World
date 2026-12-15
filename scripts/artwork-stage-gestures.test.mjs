import assert from "node:assert/strict";
import test from "node:test";
import { watchArtworkStage } from "../src/lib/artwork-stage-gestures.ts";

function fixture() {
  const layout = { clientWidth: 390, clientHeight: 844, matches: () => false };
  const view = Object.assign(new EventTarget(), {
    scrollY: 500,
    visualViewport: { scale: 1 },
    scrollBy({ top }) {
      this.scrollY += top;
    },
  });
  const doc = Object.assign(new EventTarget(), {
    defaultView: view,
    documentElement: layout,
    hidden: false,
    querySelector: (selector) =>
      selector.startsWith(".manager-") ? { getBoundingClientRect: () => ({ bottom: 76 }) } : null,
  });
  const stage = Object.assign(new EventTarget(), {
    isConnected: true,
    ownerDocument: doc,
    closest: () => null,
    getBoundingClientRect: () => ({ top: 511, bottom: 801, height: 290 }),
  });
  const steps = [];
  const dispose = watchArtworkStage(stage, (step) => steps.push(step));
  const touch = (type, x, y, id = 1, count = 1) => {
    const point = { clientX: x, clientY: y, identifier: id };
    const event = new Event("touch" + type, { cancelable: true });
    Object.assign(event, {
      touches: type === "end" ? [] : Array(count).fill(point),
      changedTouches: [point],
    });
    stage.dispatchEvent(event);
    assert.equal(event.defaultPrevented, false, "native page gestures are never consumed");
  };
  return { view, doc, stage, layout, steps, touch, dispose };
}

test("one horizontal swipe selects one picture and a disposed stage releases input", () => {
  const { touch, steps, dispose } = fixture();
  touch("start", 280, 340);
  touch("move", 220, 345);
  touch("end", 90, 345);
  touch("end", 90, 345);
  touch("start", 90, 345);
  touch("end", 280, 340);
  assert.deepEqual(steps, [1, -1]);
  touch("start", 280, 340);
  dispose();
  touch("end", 90, 345);
  touch("start", 90, 345);
  touch("end", 280, 340);
  assert.deepEqual(steps, [1, -1]);
});

test("don't steal page, zoom, menu, native edge or nested control gestures", () => {
  for (const [name, interrupt] of Object.entries({
    pinch: ({ touch }) => touch("move", 180, 340, 1, 2),
    outsideSecondTouch: ({ view }) =>
      view.dispatchEvent(Object.assign(new Event("touchstart"), { touches: [{}, {}] })),
    blur: ({ view }) => view.dispatchEvent(new Event("blur")),
    pagehide: ({ view }) => view.dispatchEvent(new Event("pagehide")),
    tabChange: ({ doc }) => doc.dispatchEvent(new Event("visibilitychange")),
    zoom: ({ view }) => (view.visualViewport.scale = 1.5),
    cancel: ({ touch }) => touch("cancel", 150, 340),
    context: ({ stage }) => stage.dispatchEvent(new Event("contextmenu")),
    scroll: ({ view }) => (view.scrollY += 4),
    vertical: ({ touch }) => touch("move", 278, 390),
    hidden: ({ doc }) => (doc.hidden = true),
    suspended: ({ layout }) => (layout.matches = () => true),
    detached: ({ stage }) => (stage.isConnected = false),
    secondFinger: ({ touch }) => touch("start", 200, 340, 2, 2),
  })) {
    const f = fixture();
    f.touch("start", 280, 340);
    interrupt(f);
    f.touch("end", 90, 345);
    assert.deepEqual(f.steps, [], name);
    f.dispose();
  }
  const { touch, steps, dispose, stage } = fixture();
  touch("start", 30, 300);
  touch("end", 200, 300);
  touch("start", 360, 300);
  touch("end", 120, 300);
  touch("start", 280, 340, 1);
  touch("end", 90, 340, 2);
  stage.closest = (selector) => (selector.includes("button") ? stage : null);
  touch("start", 280, 340);
  touch("end", 90, 340);
  assert.deepEqual(steps, []);
  dispose();
});

test("a layout width change follows only a visible picture and uses the new CSS viewport", (t) => {
  const old = globalThis.IntersectionObserver;
  t.after(() => {
    if (old === undefined) delete globalThis.IntersectionObserver;
    else globalThis.IntersectionObserver = old;
  });
  let report,
    disconnected = false;
  globalThis.IntersectionObserver = class {
    constructor(callback) {
      report = (ratio) => callback([{ intersectionRatio: ratio }]);
    }
    observe() {}
    disconnect() {
      disconnected = true;
    }
  };
  const { layout, view, dispose } = fixture();
  function resize(width, height) {
    layout.clientWidth = width;
    layout.clientHeight = height;
    view.dispatchEvent(new Event("resize"));
  }
  report(1);
  resize(390, 700);
  assert.equal(view.scrollY, 500, "browser toolbar height alone must not move the page");
  report(0.1);
  resize(410, 700);
  assert.equal(view.scrollY, 500, "the reader has left the picture");
  report(1);
  view.innerHeight = 1133;
  // WebKit may report the zero intersection of the *new* layout before resize.
  layout.clientWidth = 844;
  layout.clientHeight = 390;
  report(0);
  resize(844, 390);
  assert.equal(view.scrollY, 500 + 511 - 88);
  report(1);
  dispose();
  assert.equal(disconnected, true);
  resize(390, 844);
  assert.equal(view.scrollY, 500 + 511 - 88);
});
