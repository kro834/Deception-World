import assert from "node:assert/strict";
import test from "node:test";
import { watchPosterSwipe } from "../src/lib/poster-swipe.ts";

function fixture(width = 390) {
  const viewport = Object.assign(new EventTarget(), { offsetLeft: 0, width, scale: 1 });
  const view = Object.assign(new EventTarget(), {
    innerWidth: width,
    scrollX: 0,
    scrollY: 500,
    visualViewport: viewport,
  });
  const doc = Object.assign(new EventTarget(), { defaultView: view, hidden: false });
  const styles = new Map();
  const attributes = new Map();
  const stage = Object.assign(new EventTarget(), {
    ownerDocument: doc,
    isConnected: true,
    closest: () => null,
    style: {
      setProperty: (property, value) => styles.set(property, value),
      removeProperty: (property) => styles.delete(property),
    },
    hasAttribute: (name) => attributes.has(name),
    setAttribute: (name, value) => attributes.set(name, value),
    removeAttribute: (name) => attributes.delete(name),
  });
  let enabled = true;
  const steps = [];
  const dispose = watchPosterSwipe(stage, {
    onSwipe: (step) => steps.push(step),
    canSwipe: () => enabled,
  });
  const point = (x, y, id) => ({ clientX: x, clientY: y, identifier: id });
  const touch = (
    type,
    x,
    y,
    timeStamp,
    { id = 1, remaining, cancelable = true, presetPrevented = false, dispatchTo = stage } = {},
  ) => {
    const release = type === "end" || type === "cancel";
    const event = new Event(`touch${type}`, { cancelable });
    Object.defineProperties(event, {
      touches: { value: remaining ?? (release ? [] : [point(x, y, id)]) },
      changedTouches: { value: [point(x, y, id)] },
      timeStamp: { value: timeStamp },
    });
    if (presetPrevented) event.preventDefault();
    dispatchTo.dispatchEvent(event);
    return event;
  };
  const pointer = (type, x, y, timeStamp, props = {}) => {
    const event = new Event("pointer" + type, { cancelable: true });
    Object.assign(event, {
      pointerType: "touch",
      pointerId: 8,
      isPrimary: true,
      button: 0,
      buttons: type === "up" ? 0 : 1,
      clientX: x,
      clientY: y,
      ...props,
    });
    Object.defineProperty(event, "timeStamp", { value: timeStamp });
    (type === "down" ? stage : view).dispatchEvent(event);
  };
  const click = (timeStamp, { detail = 1, pointerType, sourceCapabilities } = {}) => {
    const event = new Event("click", { cancelable: true });
    Object.defineProperties(event, {
      detail: { value: detail },
      pointerType: { value: pointerType },
      sourceCapabilities: { value: sourceCapabilities },
      timeStamp: { value: timeStamp },
    });
    stage.dispatchEvent(event);
    return event;
  };
  return {
    view,
    doc,
    viewport,
    stage,
    touch,
    click,
    point,
    pointer,
    steps,
    dispose,
    draggable: () => attributes.has("data-poster-drag"),
    offset: () => styles.get("--poster-drag-x"),
    enable: () => {
      enabled = true;
    },
    disable: () => {
      enabled = false;
    },
  };
}

test("a horizontal drag follows the finger with resistance and commits one direction on release", () => {
  const f = fixture();
  assert.equal(f.touch("start", 240, 300, 0).defaultPrevented, false);
  f.touch("move", 233, 301, 20);
  assert.equal(f.draggable(), false);

  assert.equal(f.touch("move", 220, 303, 50).defaultPrevented, false);
  assert.equal(f.draggable(), true);
  assert.equal(f.offset(), "-4.4px");
  f.touch("move", 100, 306, 200);
  assert.equal(f.offset(), "-18px");
  assert.deepEqual(f.steps, []);

  assert.equal(f.touch("end", 100, 306, 900).defaultPrevented, true);
  assert.equal(f.draggable(), false);
  assert.equal(f.offset(), undefined);
  assert.deepEqual(f.steps, [1]);
  f.touch("end", 100, 306, 910);
  assert.deepEqual(f.steps, [1]);

  f.touch("start", 100, 300, 1000);
  f.touch("move", 240, 306, 1200);
  assert.equal(f.offset(), "18px");
  f.touch("end", 240, 306, 1300);
  assert.deepEqual(f.steps, [1, -1]);
  f.dispose();
});

test("a short quick flick counts while a short slow drag and tap do not", () => {
  const f = fixture();
  f.touch("start", 200, 300, 0);
  assert.equal(f.touch("end", 202, 300, 70).defaultPrevented, false);
  assert.equal(f.click(80).defaultPrevented, false);
  f.touch("start", 200, 300, 100);
  f.touch("end", 236, 303, 340);
  f.touch("start", 200, 300, 400);
  f.touch("end", 236, 303, 565);
  f.touch("start", 200, 300, 600);
  f.touch("end", 226, 302, 660);
  assert.deepEqual(f.steps, []);

  f.touch("start", 200, 300, 800);
  assert.equal(f.touch("end", 236, 303, 900).defaultPrevented, true);
  assert.deepEqual(f.steps, [-1]);
  f.dispose();
});

test("vertical, diagonal, and reversed strokes cannot turn into a swipe before release", () => {
  const f = fixture();
  for (const [initial, next, release] of [
    [
      [222, 280],
      [296, 280],
      [306, 298],
    ],
    [
      [235, 315],
      [296, 315],
      [306, 300],
    ],
    [
      [240, 300],
      [260, 390],
      [306, 300],
    ],
    [
      [236, 302],
      [230, 306],
      [145, 304],
    ],
  ]) {
    f.touch("start", 220, 300, 0);
    f.touch("move", ...initial, 50);
    f.touch("move", ...next, 100);
    f.touch("end", ...release, 150);
    assert.equal(f.draggable(), false);
    assert.deepEqual(f.steps, []);
  }
  f.dispose();
});

test("320px screens and offset viewports reserve the browser edges", () => {
  for (const [viewWidth, viewportWidth, offsetLeft] of [
    [320, 320, 0],
    [844, 800, 20],
  ]) {
    const f = fixture(viewWidth);
    f.viewport.width = viewportWidth;
    f.viewport.offsetLeft = offsetLeft;
    const rightGuard = offsetLeft + viewportWidth - 32;
    for (const x of [offsetLeft, offsetLeft + 31, rightGuard, offsetLeft + viewportWidth]) {
      const end = x < viewWidth / 2 ? x + 70 : x - 70;
      f.touch("start", x, 300, 0);
      assert.equal(f.touch("end", end, 300, 100).defaultPrevented, false);
    }
    assert.deepEqual(f.steps, []);
    f.touch("start", offsetLeft + 32, 300, 0);
    f.touch("end", offsetLeft + 110, 300, 100);
    f.touch("start", rightGuard - 1, 300, 200);
    f.touch("end", rightGuard - 70, 300, 300);
    assert.deepEqual(f.steps, [-1, 1]);
    f.dispose();
  }
});

test("additional contacts and interruptions clear tracking without accepting a swipe", () => {
  for (const [name, interrupt] of Object.entries({
    extraFingerOutside: (f) =>
      f.touch("start", 20, 310, 60, {
        dispatchTo: f.view,
        remaining: [f.point(160, 300, 1), f.point(20, 310, 2)],
      }),
    extraFingerOnStage: (f) =>
      f.touch("start", 20, 310, 60, {
        remaining: [f.point(160, 300, 1), f.point(20, 310, 2)],
      }),
    wrongFinger: (f) => f.touch("move", 160, 300, 60, { id: 2 }),
    cancel: (f) => f.touch("cancel", 160, 300, 60),
    contextMenu: (f) => f.stage.dispatchEvent(new Event("contextmenu")),
    blur: (f) => f.view.dispatchEvent(new Event("blur")),
    pageHide: (f) => f.view.dispatchEvent(new Event("pagehide")),
    history: (f) => f.view.dispatchEvent(new Event("popstate")),
    pageScroll: (f) => f.view.dispatchEvent(new Event("scroll")),
    layoutResize: (f) => f.view.dispatchEvent(new Event("resize")),
    viewportResize: (f) => f.viewport.dispatchEvent(new Event("resize")),
    hidden: (f) => f.doc.dispatchEvent(new Event("visibilitychange")),
    disabledDuringMove: (f) => {
      f.disable();
      f.touch("move", 150, 300, 60);
    },
    disposed: (f) => f.dispose(),
  })) {
    const f = fixture();
    f.touch("start", 180, 300, 0);
    f.touch("move", 160, 300, 50);
    assert.equal(f.draggable(), true, name);
    interrupt(f);
    assert.equal(f.draggable(), false, name);
    assert.equal(f.offset(), undefined, name);
    f.touch("end", 90, 305, 110);
    assert.deepEqual(f.steps, [], name);
    f.dispose();
  }
});

test("release rechecks scroll, scale, active surface, touch identity, and availability", () => {
  for (const [name, interrupt] of Object.entries({
    scrolled: (f) => {
      f.view.scrollY += 10;
    },
    zoomed: (f) => {
      f.viewport.scale = 1.2;
    },
    inert: (f) => {
      f.stage.closest = () => f.stage;
    },
    detached: (f) => {
      f.stage.isConnected = false;
    },
    disabled: (f) => f.disable(),
  })) {
    const f = fixture();
    f.touch("start", 180, 300, 0);
    interrupt(f);
    f.touch("end", 100, 305, 100);
    assert.deepEqual(f.steps, [], name);
    f.dispose();
  }
  const f = fixture();
  for (const options of [
    { id: 2 },
    { remaining: [f.point(130, 310, 2)] },
    { presetPrevented: true },
  ]) {
    f.touch("start", 180, 300, 0);
    f.touch("end", 100, 305, 100, options);
  }
  f.touch("start", 180, 300, 0, { presetPrevented: true });
  f.touch("end", 100, 305, 100);
  assert.deepEqual(f.steps, []);
  f.dispose();
});

test("touch compatibility clicks cannot repeat an action after a drag, and ordinary activation survives", () => {
  const f = fixture();
  let activations = 0;
  f.stage.addEventListener("click", () => activations++);
  f.touch("start", 150, 300, 0);
  f.touch("move", 180, 301, 40);
  assert.equal(f.touch("end", 210, 302, 100, { cancelable: false }).defaultPrevented, false);
  assert.deepEqual(f.steps, [-1]);
  assert.equal(f.click(101, { detail: 0 }).defaultPrevented, false);
  // iPad Safari 27.2: even a 41px flick can end with a compatibility click
  // reporting "mouse" without a separate mouse pointerdown.
  assert.equal(f.click(105, { pointerType: "mouse" }).defaultPrevented, true);
  assert.equal(f.click(110, { pointerType: "touch" }).defaultPrevented, true);
  assert.equal(f.click(112).defaultPrevented, true);
  assert.equal(activations, 1);
  f.pointer("down", 110, 300, 115, { pointerType: "mouse" });
  f.pointer("up", 110, 300, 116, { pointerType: "mouse" });
  assert.equal(f.click(117, { pointerType: "mouse" }).defaultPrevented, false);
  assert.equal(
    f.click(118, { sourceCapabilities: { firesTouchEvents: false } }).defaultPrevented,
    false,
  );
  assert.equal(activations, 3);
  f.touch("start", 210, 302, 120);
  f.touch("end", 211, 302, 180);
  assert.equal(f.click(190, { pointerType: "touch" }).defaultPrevented, false);
  assert.equal(activations, 4);

  f.touch("start", 150, 300, 200);
  f.touch("move", 152, 345, 250);
  f.touch("end", 152, 360, 260);
  assert.equal(f.click(265).defaultPrevented, true);
  assert.equal(activations, 4);
  assert.equal(f.click(811).defaultPrevented, false);
  assert.equal(activations, 5);
  f.dispose();
});

test("touch, pen and trackpad presses share a single horizontal decision without relying on media queries", () => {
  for (const pointerType of ["touch", "pen", "mouse"]) {
    const f = fixture();
    f.pointer("down", 224, 120, 1, { pointerType });
    f.pointer("move", 160, 121, 65, { pointerType });
    assert.equal(f.draggable(), true);
    f.pointer("up", 130, 121, 96, { pointerType });
    assert.deepEqual(f.steps, [1]);
    assert.equal(f.click(99, { pointerType }).defaultPrevented, true);
    f.pointer("down", 130, 121, 100, { pointerType });
    f.pointer("up", 130, 121, 129, { pointerType });
    assert.equal(f.click(134, { pointerType }).defaultPrevented, false);
    f.pointer("down", 130, 121, 200, { pointerType });
    f.pointer("move", 180, 121, 230, { pointerType });
    f.pointer("cancel", 195, 121, 255, { pointerType });
    f.pointer("up", 220, 121, 288, { pointerType });
    assert.equal(f.draggable(), false);
    assert.deepEqual(f.steps, [1]);
    f.dispose();
  }
});

test("Safari's pointer and touch streams never draw twice, even if a click follows", () => {
  for (const cancel of [false, true]) {
    const f = fixture();
    f.pointer("down", 150, 211, 0);
    f.touch("start", 150, 211, 2);
    f.pointer("move", 180, 210, 28);
    f.touch("move", 180, 210, 30);
    f.pointer(cancel ? "cancel" : "up", 191, 210, 49);
    const release = f.touch("end", 191, 210, 50, { cancelable: !cancel });
    assert.equal(release.defaultPrevented, !cancel);
    assert.deepEqual(f.steps, cancel ? [] : [-1]);
    assert.equal(f.click(53, { pointerType: "mouse" }).defaultPrevented, true);
    assert.equal(f.draggable(), false);
    f.dispose();
  }
});

test("a separate input, native scroll, zoom or interrupted direct touch never commits a pending turn", () => {
  for (const reason of [
    "mouse",
    "pen",
    "orientationchange",
    "hashchange",
    "wheel",
    "dialog",
    "multitouch",
  ]) {
    const f = fixture();
    f.pointer("down", 150, 211, 0);
    f.pointer("move", 190, 211, 40);
    if (reason === "mouse" || reason === "pen") {
      const down = Object.assign(new Event("pointerdown"), {
        pointerType: reason,
        isPrimary: true,
      });
      f.view.dispatchEvent(down);
    } else if (reason === "wheel") {
      f.view.scrollY += 2;
    } else if (reason === "dialog") {
      f.doc.querySelector = () => ({ open: true });
    } else if (reason === "multitouch") {
      f.view.dispatchEvent(
        Object.assign(new Event("pointerdown"), { isPrimary: false, pointerType: "touch" }),
      );
    } else {
      f.view.dispatchEvent(new Event(reason));
    }
    f.pointer("up", 230, 211, 100);
    assert.deepEqual(f.steps, [], reason);
    f.dispose();
  }
});

test("macOS WebKit can omit the pressed bit; a reported loss of that bit still cancels", () => {
  const f = fixture();
  for (const buttons of [0, 1]) {
    f.pointer("down", 220, 248, 100, { pointerType: "mouse", buttons });
    f.pointer("move", 170, 248, 145, { pointerType: "mouse", buttons: 0 });
    f.pointer("up", 120, 248, 200, { pointerType: "mouse" });
    assert.deepEqual(f.steps, [1]);
  }
  f.dispose();
});

test("a press begun during a draw cannot fire when the draw finishes under the finger", () => {
  for (const type of ["mouse", "touch"]) {
    const f = fixture(1512);
    f.disable();
    f.pointer("down", 670, 600, 10, { pointerType: type });
    if (type === "touch") f.touch("start", 670, 600, 11);
    if (type === "touch") f.touch("move", 675, 582, 80);
    else f.pointer("move", 675, 582, 80, { pointerType: type });
    f.enable();
    f.pointer("up", 675, 582, 140, { pointerType: type });
    if (type === "touch") f.touch("end", 675, 582, 141);
    assert.equal(f.click(144, { pointerType: "mouse" }).defaultPrevented, true, type);
    assert.deepEqual(f.steps, []);
    f.pointer("down", 670, 600, 156, { pointerType: "mouse" });
    f.pointer("up", 670, 600, 184, { pointerType: "mouse" });
    assert.equal(f.click(185, { pointerType: "mouse" }).defaultPrevented, false);
    f.dispose();
  }
});

test("native edge and zoom gestures may still click in Safari, while a genuine tap must pass", () => {
  for (const [x, scale, dx] of [
    [24, 1, 41],
    [296, 1, -41],
    [158, 1.4, 41],
  ]) {
    const f = fixture(320);
    f.viewport.scale = scale;
    for (const withMove of [true, false]) {
      f.pointer("down", x, 300, 0);
      f.touch("start", x, 300, 1);
      if (withMove) f.touch("move", x + dx / 2, 301, 20);
      assert.equal(f.draggable(), false);
      f.pointer("up", x + dx, 302, 49);
      const release = f.touch("end", x + dx, 302, 50);
      assert.equal(release.defaultPrevented, false, "leave the native gesture alone");
      assert.equal(f.click(53, { pointerType: "mouse" }).defaultPrevented, true);
      assert.deepEqual(f.steps, []);
      f.touch("start", x, 300, 75);
      f.touch("end", x + 1, 302, 117);
      assert.equal(f.click(120, { pointerType: "mouse" }).defaultPrevented, false);
    }
    f.dispose();
  }
});
