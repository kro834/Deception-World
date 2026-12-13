import assert from "node:assert/strict";
import { getEventListeners } from "node:events";
import test from "node:test";
import { watchSideMenuSwipeLifecycle } from "../src/lib/side-menu-swipe-lifecycle.js";

function fixture(options) {
  const win = new EventTarget();
  const doc = new EventTarget();
  win.innerWidth = 834;
  win.innerHeight = 900;
  doc.hidden = false;
  let held = true;
  let offset = 65;
  let cancellations = 0;
  const stop = watchSideMenuSwipeLifecycle(
    () => {
      held = false;
      offset = 0;
      cancellations++;
    },
    win,
    doc,
    options,
  );
  return { win, doc, stop, state: () => ({ held, offset, cancellations }) };
}

test("the open menu drops a gesture on a second finger and leaves the next touch alone", () => {
  const f = fixture({ cancelOnAdditionalTouch: true });
  const press = (pointerType, isPrimary) => {
    const event = Object.assign(new Event("pointerdown", { cancelable: true }), {
      pointerType,
      isPrimary,
    });
    f.win.dispatchEvent(event);
    assert.equal(event.defaultPrevented, false);
  };
  press("touch", true);
  press("pen", false);
  press("mouse", false);
  assert.deepEqual(f.state(), { held: true, offset: 65, cancellations: 0 });
  press("touch", false);
  assert.deepEqual(f.state(), { held: false, offset: 0, cancellations: 1 });
  press("touch", true);
  assert.equal(f.state().cancellations, 1);
  f.stop();
  assert.equal(getEventListeners(f.win, "pointerdown").length, 0);
});

test("the closed iPhone edge gesture needs no extra pointer listener", () => {
  const f = fixture();
  assert.equal(getEventListeners(f.win, "pointerdown").length, 0);
  f.stop();
});

test("a captured menu swipe is cancelled on rotation and split-width changes without pointercancel", () => {
  for (const width of [1194, 507, 390]) {
    const f = fixture();
    f.win.innerWidth = width;
    f.win.dispatchEvent(new Event("resize"));
    assert.deepEqual(f.state(), { held: false, offset: 0, cancellations: 1 });
    // A trailing resize from the same rotation must not cancel a new gesture.
    f.win.dispatchEvent(new Event("resize"));
    assert.equal(f.state().cancellations, 1);
    f.stop();
  }
});

test("toolbar-only height changes preserve the swipe but orientation signals cancel it", () => {
  const realignments = [];
  const f = fixture({ onViewportChange: () => realignments.push(f.state()) });
  f.win.innerHeight = 950;
  f.win.dispatchEvent(new Event("resize"));
  f.win.dispatchEvent(new Event("resize"));
  assert.deepEqual(f.state(), { held: true, offset: 65, cancellations: 0 });
  assert.deepEqual(realignments, [f.state()]);
  f.win.dispatchEvent(new Event("orientationchange"));
  assert.equal(f.state().offset, 0);
  assert.equal(realignments.length, 1);
  f.stop();
});

test("a change of both dimensions cancels before realignment and notifies once", () => {
  const realignments = [];
  const f = fixture({ onViewportChange: () => realignments.push(f.state()) });
  f.win.innerWidth = 390;
  f.win.innerHeight = 844;
  f.win.dispatchEvent(new Event("resize"));
  f.win.dispatchEvent(new Event("resize"));
  assert.deepEqual(realignments, [{ held: false, offset: 0, cancellations: 1 }]);
  f.stop();
  f.win.innerHeight = 690;
  f.win.dispatchEvent(new Event("resize"));
  assert.equal(realignments.length, 1);
});

test("leaving the app cancels a held swipe and teardown removes every listener", () => {
  for (const type of ["blur", "pagehide", "visibilitychange"]) {
    const f = fixture();
    if (type === "visibilitychange") {
      f.doc.dispatchEvent(new Event(type));
      assert.equal(f.state().cancellations, 0);
      f.doc.hidden = true;
      f.doc.dispatchEvent(new Event(type));
    } else f.win.dispatchEvent(new Event(type));
    assert.equal(f.state().cancellations, 1);
    f.stop();
    const stopped = f.state().cancellations;
    f.win.innerWidth = 390;
    for (const event of ["resize", "orientationchange", "blur", "pagehide"]) {
      f.win.dispatchEvent(new Event(event));
    }
    f.doc.dispatchEvent(new Event("visibilitychange"));
    assert.equal(f.state().cancellations, stopped);
  }
});
