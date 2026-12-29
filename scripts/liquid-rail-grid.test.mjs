import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";

function extractFunction(source, name) {
  const start = source.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `${name} should exist`);
  const bodyStart = source.indexOf("{", start);
  let depth = 0;
  for (let index = bodyStart; index < source.length; index += 1) {
    if (source[index] === "{") depth += 1;
    else if (source[index] === "}" && --depth === 0) return source.slice(start, index + 1);
  }
  throw new Error(`Could not extract ${name}`);
}

class FakeTarget {
  listeners = new Map();

  addEventListener(type, listener, options = {}) {
    const entries = this.listeners.get(type) ?? [];
    entries.push(listener);
    this.listeners.set(type, entries);
    const signal = typeof options === "object" ? options.signal : undefined;
    signal?.addEventListener("abort", () => this.removeEventListener(type, listener), {
      once: true,
    });
  }

  removeEventListener(type, listener) {
    this.listeners.set(
      type,
      (this.listeners.get(type) ?? []).filter((entry) => entry !== listener),
    );
  }

  dispatchEvent(event) {
    this.dispatch(event.type, event);
    return true;
  }

  dispatch(type, event = {}) {
    event.type = type;
    event.target ??= this;
    event.preventDefault ??= () => {};
    event.stopPropagation ??= () => {};
    for (const listener of [...(this.listeners.get(type) ?? [])]) listener.call(this, event);
  }
}

function makeStyle() {
  const properties = new Map();
  return {
    width: "",
    height: "",
    transform: "",
    translate: "",
    setProperty(name, value) {
      assert.doesNotMatch(name, /^--liquid-(?:lens|pointer)-/, "no optical updates on rail input");
      properties.set(name, String(value));
    },
    getPropertyValue(name) {
      return properties.get(name) ?? "";
    },
    removeProperty(name) {
      properties.delete(name);
    },
  };
}

function mountRail(boxes, { classes = ["liquid-swipe-tabs"], cover, rexonance = false, reduced = true } = {}) {
  const source = readFileSync(new URL("../src/lib/liquid/boot.js", import.meta.url), "utf8");
  const initRailSource = extractFunction(source, "initRail");
  const win = new FakeTarget();
  win.innerWidth = 1024;
  const doc = new FakeTarget();
  doc.hidden = false;
  doc.documentElement = { dataset: cover ? { routeCover: cover } : {} };
  const coverObservers = [];
  let measurements = 0;
  const tabs = boxes.map((box, index) => {
    const tab = new FakeTarget();
    const attributes = new Map([["aria-selected", String(index === 0)]]);
    Object.assign(tab, {
      closest: (selector) => (selector === 'button[role="tab"]' ? tab : null),
      getAttribute: (name) => attributes.get(name) ?? null,
      setAttribute: (name, value) => attributes.set(name, String(value)),
      removeAttribute: (name) => attributes.delete(name),
      getBoundingClientRect: () => box,
      classList: { toggle() {} },
      focus() {},
      style: makeStyle(),
      tabIndex: index === 0 ? 0 : -1,
    });
    return tab;
  });
  const width = Math.max(...boxes.map((box) => box.left + box.width));
  const height = Math.max(...boxes.map((box) => box.top + box.height));
  const lens = { style: makeStyle() };
  const root = new FakeTarget();
  Object.assign(root, {
    dataset: {},
    classList: { contains: (name) => classes.includes(name) },
    closest: (selector) => (rexonance && selector === ".rxs-rexonance-page" ? root : null),
    querySelector: (selector) => (selector === ":scope > .rail-indicator" ? lens : null),
    querySelectorAll: (selector) => (selector === ':scope > button[role="tab"]' ? tabs : []),
    getBoundingClientRect: () => { measurements += 1; return { left: 0, top: 0, width, height }; },
    offsetWidth: width,
    offsetHeight: height,
    clientWidth: width,
    clientHeight: height,
    contains: (node) => tabs.includes(node),
    setPointerCapture() {},
    releasePointerCapture() {},
  });
  // A tap is hit-tested against the geometry measured at pointerdown: a hit
  // test here would force style and layout after the page lock.
  doc.elementFromPoint = () => {
    throw new Error("elementFromPoint forces style and layout inside the tap handler");
  };

  let nextFrame = 1;
  const frames = new Map();
  const requestAnimationFrame = (callback) => {
    const id = nextFrame++;
    frames.set(id, callback);
    return id;
  };
  const flushFrames = (time = 16) => {
    const queued = [...frames.values()];
    frames.clear();
    queued.forEach((callback) => callback(time));
  };
  // Timers run only when a test advances the clock (the hold delays).
  let now = 0;
  let nextTimer = 1;
  const timers = new Map();
  const advance = (ms) => {
    now += ms;
    for (const [id, timer] of [...timers].sort((a, b) => a[1].at - b[1].at)) {
      if (timer.at > now) continue;
      timers.delete(id);
      timer.callback();
    }
  };
  let lockOwners = 0;
  const context = {
    AbortController,
    CustomEvent: class CustomEvent {
      constructor(type, options) {
        this.type = type;
        this.detail = options?.detail;
      }
    },
    Math,
    REDUCED_MOTION: "(prefers-reduced-motion: reduce)",
    MutationObserver: class MutationObserver {
      constructor(callback) { this.callback = callback; coverObservers.push(this); }
      observe() { this.active = true; }
      disconnect() { this.active = false; }
    },
    ResizeObserver: class ResizeObserver {
      observe() {}
      disconnect() {}
    },
    acquireViewportScrollLock() {
      lockOwners += 1;
      root.dataset.railLock = "true";
      let released = false;
      return () => {
        if (released) return;
        released = true;
        lockOwners -= 1;
        if (lockOwners === 0) delete root.dataset.railLock;
      };
    },
    cancelAnimationFrame: (id) => frames.delete(id),
    clamp: (value, min, max) => Math.min(max, Math.max(min, value)),
    clearTimeout: (id) => timers.delete(id),
    document: doc,
    mix: (from, to, amount) => from + (to - from) * amount,
    performance: { now: () => now },
    mq: () => ({ matches: reduced }),
    nearestTab(px, py, geos) {
      let best = 0;
      let bestDistance = Infinity;
      geos.forEach((geo, index) => {
        const dx = px - (geo.x + geo.width / 2);
        const dy = py - (geo.y + geo.height / 2);
        const distance = dx * dx + dy * dy;
        if (distance < bestDistance) {
          best = index;
          bestDistance = distance;
        }
      });
      return best;
    },
    requestAnimationFrame,
    setTimeout: (callback, ms) => {
      const id = nextTimer++;
      timers.set(id, { callback, at: now + ms });
      return id;
    },
    window: win,
  };
  runInNewContext(`${initRailSource}; this.initRail = initRail;`, context);
  const dispose = context.initRail(root);
  flushFrames();

  const pointer = (type, x, y, target = tabs[0], pointerType = "touch", pointerId = 7) =>
    root.dispatch(type, {
      isPrimary: true,
      pointerType,
      button: 0,
      pointerId,
      clientX: x,
      clientY: y,
      timeStamp: type === "pointerdown" ? 1 : 20,
      target,
    });

  // A touchmove as the browser would send it while it waits for the page:
  // returns whether the page kept it from panning.
  const touchmove = () => {
    let prevented = false;
    root.dispatch("touchmove", { cancelable: true, preventDefault: () => (prevented = true) });
    return prevented;
  };

  return {
    advance, dispose, flushFrames, lens, pointer, root, tabs, touchmove, win, doc,
    get measurements() { return measurements; },
    setCover(value) {
      if (value) doc.documentElement.dataset.routeCover = value;
      else delete doc.documentElement.dataset.routeCover;
      for (const observer of coverObservers) if (observer.active) observer.callback();
    },
  };
}

const cell = (left, top) => ({ left, top, width: 50, height: 50 });

for (const rail of ["rider-tabs", "world-column-tabs"]) {
  test(`tapping a tab in ${rail} keeps its resting marker aligned after the press`, () => {
    const ui = mountRail([cell(0, 0), cell(160, 0)], { classes: ["liquid-swipe-tabs", rail] });
    try {
      const tab = ui.tabs[1];
      Object.assign(tab, {
        offsetParent: ui.root, offsetTop: 12, offsetLeft: 160, offsetWidth: 143, offsetHeight: 74,
        getBoundingClientRect: () => ({ left: 161, top: 12.55, width: 141.33, height: 72.89 }),
      });
      ui.pointer("pointerdown", 185, 26, tab);
      ui.pointer("pointerup", 185, 26, tab);
      ui.flushFrames();
      assert.equal(tab.getAttribute("aria-selected"), "true");
      assert.match(ui.lens.style.transform, /translate3d\(160\.00px,12\.00px,0\)/);
      assert.equal(ui.lens.style.height, "74.00px");
      assert.equal(ui.lens.style.width, "143.00px");
    } finally {
      ui.dispose();
    }
  });
}

test("a two-dimensional rail follows a bent drag across both axes", () => {
  const ui = mountRail([cell(0, 0), cell(50, 0), cell(0, 50), cell(50, 50)]);
  try {
    ui.pointer("pointerdown", 25, 25);
    ui.pointer("pointermove", 80, 20);
    ui.flushFrames();
    assert.match(ui.lens.style.transform, /translate3d\(49\.00px,1\.00px,0\)/);

    ui.pointer("pointermove", 80, 80);
    ui.flushFrames();
    assert.match(ui.lens.style.transform, /translate3d\(49\.00px,49\.00px,0\)/);

    ui.pointer("pointerup", 80, 80);
    ui.flushFrames();
    assert.equal(ui.tabs[3].getAttribute("aria-selected"), "true");
    assert.equal(ui.root.dataset.railLock, undefined);
  } finally {
    ui.dispose();
  }
});

test("a one-row rail remains horizontally constrained", () => {
  const ui = mountRail([cell(0, 0), cell(50, 0), cell(100, 0)]);
  try {
    ui.pointer("pointerdown", 25, 25);
    ui.pointer("pointermove", 125, 90);
    ui.flushFrames();
    assert.match(ui.lens.style.transform, /translate3d\(99\.00px,1\.00px,0\)/);
    ui.pointer("pointerup", 125, 90);
    assert.equal(ui.tabs[2].getAttribute("aria-selected"), "true");
  } finally {
    ui.dispose();
  }
});

test("Extreme's controlled rollback resyncs the lens and permits the same keyboard retry", () => {
  const component = readFileSync(
    new URL("../src/components/extreme-saga/extreme-saga.tsx", import.meta.url),
    "utf8",
  );
  assert.match(
    component,
    /useLayoutEffect\(\(\) => \{\s*stageTabsRef\.current\?\.dispatchEvent\(new Event\("liquidrelayout"\)\);\s*\}, \[stage\]\)/,
    "notify after React commits the rolled-back ARIA state, not inside onError",
  );
  const ui = mountRail([cell(0, 0), cell(50, 0)]);
  const selections = [];
  ui.root.addEventListener("railselect", (event) => selections.push(event.detail.index));
  try {
    ui.root.dispatch("keydown", { target: ui.tabs[0], key: "ArrowRight" });
    assert.deepEqual(selections, [1]);
    // Image failure restores Middle in React without changing rail geometry.
    ui.tabs[0].setAttribute("aria-selected", "true");
    ui.tabs[0].tabIndex = 0;
    ui.tabs[1].setAttribute("aria-selected", "false");
    ui.tabs[1].tabIndex = -1;
    ui.root.dispatch("liquidrelayout");
    ui.flushFrames();
    assert.equal(ui.lens.style.transform, "translate3d(0.00px,0.00px,0)");
    assert.deepEqual(selections, [1], "a rollback itself must not request another form");
    ui.root.dispatch("keydown", { target: ui.tabs[0], key: "ArrowRight" });
    assert.deepEqual(selections, [1, 1], "the same form is a new request after rollback");
    assert.equal(ui.tabs[1].getAttribute("aria-selected"), "true");
  } finally {
    ui.dispose();
  }
});

test("a controlled rollback during a drag permits the same selection on release", () => {
  const ui = mountRail([cell(0, 0), cell(50, 0)]);
  const selections = [];
  ui.root.addEventListener("railselect", (event) => selections.push(event.detail.index));
  try {
    ui.root.dispatch("keydown", { target: ui.tabs[0], key: "ArrowRight" });
    ui.pointer("pointerdown", 75, 25, ui.tabs[1]);
    ui.pointer("pointermove", 60, 25, ui.tabs[1]);
    ui.flushFrames();
    const heldTransform = ui.lens.style.transform;
    ui.tabs[0].setAttribute("aria-selected", "true");
    ui.tabs[1].setAttribute("aria-selected", "false");
    ui.root.dispatch("liquidrelayout");
    ui.flushFrames();
    assert.equal(ui.lens.style.transform, heldTransform, "relayout must not steal the dragged lens");
    assert.deepEqual(selections, [1], "rollback and drag preview must not commit a form");
    assert.equal(ui.tabs[0].tabIndex, 0, "roving focus follows the committed rollback");
    ui.pointer("pointerup", 60, 25, ui.tabs[1]);
    ui.flushFrames();
    assert.deepEqual(selections, [1, 1]);
    assert.equal(ui.tabs[1].getAttribute("aria-selected"), "true");
    assert.equal(ui.lens.style.transform, "translate3d(50.00px,0.00px,0)");
    assert.equal(ui.root.dataset.railLock, undefined);
  } finally {
    ui.dispose();
  }
});

test("a second touch outside a rail aborts the drag and restores the selected tab", () => {
  const ui = mountRail([cell(0, 0), cell(50, 0), cell(100, 0)]);
  const selections = [];
  ui.root.addEventListener("railselect", (event) => selections.push(event.detail.index));
  try {
    ui.pointer("pointerdown", 75, 25, ui.tabs[1]);
    ui.pointer("pointermove", 125, 25);
    ui.flushFrames();
    assert.equal(ui.root.dataset.railLock, "true");
    assert.equal(ui.tabs[2].getAttribute("data-liquid-contact"), "true");

    ui.win.dispatch("pointerdown", { pointerId: 8, pointerType: "touch", isPrimary: false });
    assert.equal(ui.root.dataset.railLock, undefined);
    assert.equal(ui.root.dataset.liquidPressed, "false");
    assert.equal(ui.root.dataset.liquidDragging, "false");
    assert.equal(ui.root.dataset.liquidHeld, "false");
    assert.equal(ui.tabs[2].getAttribute("data-liquid-contact"), null);
    assert.equal(ui.lens.style.transform, "translate3d(0.00px,0.00px,0)");

    ui.pointer("pointerup", 125, 25);
    ui.tabs[1].dispatch("click", { detail: 1 });
    assert.deepEqual(selections, []);
    assert.equal(ui.tabs[0].tabIndex, 0);

    ui.pointer("pointerdown", 75, 25, ui.tabs[1]);
    ui.pointer("pointerup", 75, 25, ui.tabs[1]);
    assert.deepEqual(selections, [1]);
    assert.equal(ui.tabs[1].tabIndex, 0);
    assert.equal(ui.root.dataset.railLock, undefined);
  } finally {
    ui.dispose();
  }
});

for (const event of ["pointercancel", "lostpointercapture"]) {
  test(`an old touch's ${event} leaves a new trackpad press active`, () => {
    const ui = mountRail([cell(0, 0), cell(50, 0)]);
    const selections = [];
    ui.root.addEventListener("railselect", (event) => selections.push(event.detail.index));
    try {
      ui.pointer("pointerdown", 25, 25);
      ui.win.dispatch("pointerdown", {
        pointerId: 8, pointerType: "mouse", button: 0, isPrimary: true,
      });
      ui.pointer("pointerdown", 75, 25, ui.tabs[1], "mouse", 8);
      assert.equal(ui.root.dataset.railLock, "true");

      const target = event === "pointercancel" ? ui.win : ui.root;
      target.dispatch(event, { pointerId: 7 });
      assert.equal(ui.root.dataset.railLock, "true");
      assert.equal(ui.tabs[1].getAttribute("data-liquid-contact"), "true");

      ui.pointer("pointerup", 75, 25, ui.tabs[1], "mouse", 8);
      assert.deepEqual(selections, [1]);
      assert.equal(ui.root.dataset.railLock, undefined);
    } finally {
      ui.dispose();
    }
  });
}

for (const cancelEvent of ["pointercancel", "blur"]) {
  test(`a controlled rollback during a drag restores the lens on ${cancelEvent}`, () => {
    const ui = mountRail([cell(0, 0), cell(50, 0)]);
    const selections = [];
    ui.root.addEventListener("railselect", (event) => selections.push(event.detail.index));
    try {
      ui.root.dispatch("keydown", { target: ui.tabs[0], key: "ArrowRight" });
      ui.pointer("pointerdown", 75, 25, ui.tabs[1]);
      ui.pointer("pointermove", 60, 25, ui.tabs[1]);
      ui.flushFrames();
      ui.tabs[0].setAttribute("aria-selected", "true");
      ui.tabs[1].setAttribute("aria-selected", "false");
      ui.root.dispatch("liquidrelayout");
    ui.flushFrames();
      ui.win.dispatch(cancelEvent, { pointerId: 7 });
      ui.flushFrames();
      assert.deepEqual(selections, [1], "cancel must not emit another selection");
      assert.equal(ui.tabs[0].getAttribute("aria-selected"), "true");
      assert.equal(ui.lens.style.transform, "translate3d(0.00px,0.00px,0)");
      assert.equal(ui.root.dataset.railLock, undefined);
    } finally {
      ui.dispose();
    }
  });
}

test("a controlled rollback while a rider touch is armed relayouts without engaging it", () => {
  const ui = mountRail([cell(0, 0), cell(50, 0)], { classes: ["rider-tabs", "liquid-swipe-tabs"] });
  const selections = [];
  ui.root.addEventListener("railselect", (event) => selections.push(event.detail.index));
  try {
    ui.root.dispatch("keydown", { target: ui.tabs[0], key: "ArrowRight" });
    ui.pointer("pointerdown", 75, 25, ui.tabs[1]);
    assert.equal(ui.root.dataset.liquidArmed, "true");
    ui.tabs[0].setAttribute("aria-selected", "true");
    ui.tabs[1].setAttribute("aria-selected", "false");
    ui.root.dispatch("liquidrelayout");
    ui.flushFrames();
    assert.equal(ui.lens.style.transform, "translate3d(0.00px,0.00px,0)");
    assert.equal(ui.root.dataset.liquidArmed, "true", "rollback must not engage or cancel the touch");
    assert.equal(ui.root.dataset.railLock, undefined);
    ui.win.dispatch("pointercancel", { pointerId: 7 });
    ui.advance(1000);
    assert.deepEqual(selections, [1]);
    assert.equal(ui.lens.style.transform, "translate3d(0.00px,0.00px,0)");
    assert.equal(ui.root.dataset.railLock, undefined);
  } finally {
    ui.dispose();
  }
});

test("selection compares committed ARIA even before a controlled relayout arrives", () => {
  const ui = mountRail([cell(0, 0), cell(50, 0)]);
  const selections = [];
  ui.root.addEventListener("railselect", (event) => selections.push(event.detail.index));
  try {
    ui.tabs[1].dispatch("click", { detail: 0 });
    ui.tabs[0].setAttribute("aria-selected", "true");
    ui.tabs[1].setAttribute("aria-selected", "false");
    ui.tabs[1].dispatch("click", { detail: 0 });
    assert.deepEqual(selections, [1, 1]);
    assert.equal(ui.tabs[1].tabIndex, 0);
    assert.equal(ui.lens.style.transform, "translate3d(50.00px,0.00px,0)");
  } finally {
    ui.dispose();
  }
});

test("the Rexonance form lens uses one 2D position through keyboard and drag", () => {
  const ui = mountRail([cell(0, 0), cell(50, 0), cell(100, 0)], {
    classes: ["liquid-swipe-tabs", "form-slider"],
    rexonance: true,
  });
  try {
    ui.root.dispatch("keydown", { target: ui.tabs[0], key: "ArrowRight" });
    ui.root.dispatch("keydown", { target: ui.tabs[1], key: "End" });
    ui.root.dispatch("liquidrelayout");
    ui.flushFrames();
    assert.equal(ui.tabs[2].getAttribute("aria-selected"), "true");
    assert.equal(ui.lens.style.translate, "100.00px 0.00px");
    assert.equal(ui.lens.style.transform, "", "the old transform cannot own the lens");

    ui.pointer("pointerdown", 125, 25, ui.tabs[2]);
    ui.pointer("pointermove", 25, 25, ui.tabs[0]);
    ui.flushFrames();
    assert.notEqual(ui.lens.style.translate, "100.00px 0.00px", "the 2D lens previews the drag");
    assert.equal(ui.lens.style.transform, "", "drag does not restore the previous path");
    ui.pointer("pointerup", 25, 25, ui.tabs[0]);
    ui.flushFrames();
    assert.equal(ui.tabs[0].getAttribute("aria-selected"), "true");
    assert.equal(ui.lens.style.translate, "0.00px 0.00px");
  } finally {
    ui.dispose();
  }
});

test("pointer, keyboard and drag commit once without waiting for a controlled render", () => {
  const ui = mountRail([cell(0, 0), cell(50, 0), cell(100, 0)]);
  const selections = [];
  ui.root.addEventListener("railselect", (event) => selections.push(event.detail.index));
  try {
    // No React render or liquidrelayout occurs between these inputs.
    ui.pointer("pointerdown", 75, 25, ui.tabs[1]);
    ui.pointer("pointerup", 75, 25, ui.tabs[1]);
    ui.tabs[1].dispatch("click", { detail: 1 });
    ui.tabs[1].dispatch("click", { detail: 0 });
    assert.deepEqual(selections, [1], "pointerup plus click is one selection");
    ui.root.dispatch("keydown", { target: ui.tabs[1], key: "End" });
    ui.root.dispatch("keydown", { target: ui.tabs[2], key: "End" });
    assert.deepEqual(selections, [1, 2], "repeated keyboard selection does not duplicate");
    ui.pointer("pointerdown", 125, 25, ui.tabs[2]);
    ui.pointer("pointermove", 25, 25, ui.tabs[0]);
    ui.flushFrames();
    assert.deepEqual(selections, [1, 2], "drag only previews until release");
    assert.equal(ui.tabs[2].getAttribute("aria-selected"), "true");
    ui.root.dispatch("liquidrelayout");
    ui.flushFrames();
    ui.pointer("pointerup", 25, 25, ui.tabs[0]);
    ui.flushFrames();
    ui.tabs[0].dispatch("click", { detail: 1 });
    ui.tabs[0].dispatch("click", { detail: 0 });
    assert.deepEqual(selections, [1, 2, 0], "release and synthetic click commit once");
    assert.equal(ui.tabs[0].tabIndex, 0);
    assert.equal(ui.lens.style.transform, "translate3d(0.00px,0.00px,0)");
    assert.equal(ui.root.dataset.railLock, undefined);
  } finally {
    ui.dispose();
  }
});

test("a one-column rail remains vertically constrained", () => {
  const ui = mountRail([cell(0, 0), cell(0, 50), cell(0, 100)]);
  try {
    ui.pointer("pointerdown", 25, 25);
    ui.pointer("pointermove", 90, 125);
    ui.flushFrames();
    assert.match(ui.lens.style.transform, /translate3d\(1\.00px,99\.00px,0\)/);
    ui.pointer("pointerup", 90, 125);
    assert.equal(ui.tabs[2].getAttribute("aria-selected"), "true");
  } finally {
    ui.dispose();
  }
});

test("cancelling a grid drag releases the immediate page lock", () => {
  const ui = mountRail([cell(0, 0), cell(50, 0), cell(0, 50), cell(50, 50)]);
  try {
    ui.pointer("pointerdown", 25, 25);
    assert.equal(ui.root.dataset.railLock, "true");
    ui.pointer("pointermove", 80, 80);
    ui.flushFrames();
    ui.win.dispatch("pointercancel", { pointerId: 7 });
    assert.equal(ui.root.dataset.railLock, undefined);
    assert.equal(ui.root.dataset.liquidDragging, "false");
  } finally {
    ui.dispose();
  }
});

test("a sloppy tap counts when the finger lifts over the same tab", () => {
  const ui = mountRail([cell(0, 0), cell(50, 0), cell(0, 50), cell(50, 50)]);
  try {
    // No pointermove arrives before the lift (a fast tap), 21px from contact.
    ui.pointer("pointerdown", 75, 25, ui.tabs[1]);
    assert.equal(ui.root.dataset.railLock, "true");
    ui.pointer("pointerup", 90, 40, ui.tabs[1]);
    assert.equal(ui.tabs[1].getAttribute("aria-selected"), "true");
    assert.equal(ui.root.dataset.railLock, undefined);
  } finally {
    ui.dispose();
  }
});

test("a sloppy tap that lifts over another tab is cancelled", () => {
  const ui = mountRail([cell(0, 0), cell(50, 0), cell(0, 50), cell(50, 50)]);
  try {
    ui.pointer("pointerdown", 75, 25, ui.tabs[1]);
    ui.pointer("pointerup", 75, 80, ui.tabs[1]);
    assert.equal(ui.tabs[0].getAttribute("aria-selected"), "true");
    assert.equal(ui.tabs[1].getAttribute("aria-selected"), "false");
    assert.equal(ui.tabs[3].getAttribute("aria-selected"), "false");
    assert.equal(ui.root.dataset.railLock, undefined);
    assert.equal(ui.root.dataset.liquidPressed, "false");
  } finally {
    ui.dispose();
  }
});

// The rider grid (.rider-tabs) is long-press-to-select on touch: a vertical
// swipe that starts on it scrolls the page natively, and nothing is locked,
// measured or drawn until a hold engages.
const riderGrid = () =>
  mountRail([cell(0, 0), cell(50, 0), cell(0, 50), cell(50, 50)], {
    classes: ["rider-tabs", "liquid-swipe-tabs"],
  });

test("a swipe that starts on the rider grid leaves the page free to scroll", () => {
  const ui = riderGrid();
  try {
    ui.pointer("pointerdown", 25, 25);
    assert.equal(ui.root.dataset.railLock, undefined);
    assert.equal(ui.root.dataset.liquidPressed, undefined, "no press state before the hold");
    assert.equal(ui.touchmove(), false, "the browser may pan the page");
    ui.pointer("pointermove", 26, 60);
    ui.advance(1000);
    assert.equal(ui.root.dataset.railLock, undefined, "a swipe never engages the hold");
    assert.equal(ui.root.dataset.liquidHeld, undefined);
    // The browser took the finger for the page scroll.
    ui.win.dispatch("pointercancel", { pointerId: 7 });
    assert.equal(ui.touchmove(), false);
    assert.equal(ui.tabs[0].getAttribute("aria-selected"), "true");
    assert.equal(ui.tabs[2].getAttribute("aria-selected"), "false");
  } finally {
    ui.dispose();
  }
});

test("a quick tap on the rider grid selects the tab without locking the page", () => {
  const ui = riderGrid();
  try {
    ui.pointer("pointerdown", 75, 75, ui.tabs[3]);
    ui.advance(120);
    assert.equal(ui.root.dataset.railLock, undefined);
    ui.pointer("pointerup", 78, 77, ui.tabs[3]);
    assert.equal(ui.tabs[3].getAttribute("aria-selected"), "true");
    assert.equal(ui.root.dataset.railLock, undefined);
    ui.advance(1000);
    assert.equal(ui.root.dataset.railLock, undefined, "no hold fires after the tap");
  } finally {
    ui.dispose();
  }
});

test("a sideways swipe before the hold selects nothing", () => {
  const ui = riderGrid();
  try {
    ui.pointer("pointerdown", 25, 25);
    ui.pointer("pointermove", 80, 26);
    ui.pointer("pointerup", 80, 26, ui.tabs[1]);
    ui.advance(1000);
    assert.equal(ui.tabs[0].getAttribute("aria-selected"), "true");
    assert.equal(ui.tabs[1].getAttribute("aria-selected"), "false");
    assert.equal(ui.root.dataset.railLock, undefined);
  } finally {
    ui.dispose();
  }
});

test("a 220ms long press on the rider grid takes the finger and drags across tabs", () => {
  const ui = riderGrid();
  try {
    ui.pointer("pointerdown", 25, 25);
    ui.pointer("pointermove", 29, 28); // a resting finger drifts a little
    ui.advance(219);
    assert.equal(ui.root.dataset.railLock, undefined);
    ui.advance(1);
    assert.equal(ui.root.dataset.railLock, "true", "the hold locks the page");
    assert.equal(ui.root.dataset.liquidPressed, "true");
    assert.equal(ui.root.dataset.liquidHeld, "true", "the held lens shows");
    assert.match(ui.lens.style.transform, /translate3d\(0\.00px,0\.00px,0\)/);
    assert.equal(ui.touchmove(), true, "the page stays still under a held drag");

    ui.pointer("pointermove", 80, 20);
    ui.flushFrames();
    assert.match(ui.lens.style.transform, /translate3d\(49\.00px,1\.00px,0\)/);
    ui.pointer("pointermove", 80, 80);
    ui.flushFrames();
    assert.match(ui.lens.style.transform, /translate3d\(49\.00px,49\.00px,0\)/);
    assert.equal(ui.touchmove(), true);

    ui.pointer("pointerup", 80, 80);
    ui.flushFrames();
    assert.equal(ui.tabs[3].getAttribute("aria-selected"), "true");
    assert.equal(ui.root.dataset.railLock, undefined);
    assert.equal(ui.root.dataset.liquidHeld, "false");
    assert.equal(ui.touchmove(), false);
  } finally {
    ui.dispose();
  }
});

test("a long press released in place selects the pressed tab", () => {
  const ui = riderGrid();
  try {
    ui.pointer("pointerdown", 75, 75, ui.tabs[3]);
    ui.advance(500);
    assert.equal(ui.root.dataset.railLock, "true");
    ui.pointer("pointerup", 76, 75, ui.tabs[3]);
    assert.equal(ui.tabs[3].getAttribute("aria-selected"), "true");
    assert.equal(ui.root.dataset.railLock, undefined);
  } finally {
    ui.dispose();
  }
});

test("a pen on the rider grid keeps the immediate press-and-drag", () => {
  const ui = riderGrid();
  try {
    ui.pointer("pointerdown", 25, 25, ui.tabs[0], "pen");
    assert.equal(ui.root.dataset.railLock, "true");
    assert.equal(ui.touchmove(), true);
    ui.pointer("pointermove", 80, 80, ui.tabs[0], "pen");
    ui.flushFrames();
    ui.pointer("pointerup", 80, 80, ui.tabs[0], "pen");
    assert.equal(ui.tabs[3].getAttribute("aria-selected"), "true");
    assert.equal(ui.root.dataset.railLock, undefined);
  } finally {
    ui.dispose();
  }
});

test("other rails keep owning a touch from contact", () => {
  const ui = mountRail([cell(0, 0), cell(50, 0), cell(100, 0)]);
  try {
    ui.pointer("pointerdown", 25, 25);
    assert.equal(ui.root.dataset.railLock, "true");
    assert.equal(ui.touchmove(), false, "no listener: touch-action: none owns their touches");
    ui.pointer("pointerup", 25, 25);
  } finally {
    ui.dispose();
  }
});

test("a held rider lens follows the first small move without recentering an edge press", () => {
  const ui = riderGrid();
  try {
    ui.pointer("pointerdown", 47, 45);
    ui.advance(350);
    ui.pointer("pointermove", 50, 48);
    ui.flushFrames();
    assert.equal(ui.root.dataset.liquidDragging, "true");
    assert.match(ui.lens.style.transform, /translate3d\(3\.00px,3\.00px,0\)/);
    ui.pointer("pointermove", 95, 95);
    ui.flushFrames();
    assert.equal(ui.tabs[0].getAttribute("aria-selected"), "true", "preview does not commit");
    assert.equal(ui.tabs[3].getAttribute("data-liquid-contact"), "true");
    ui.pointer("pointerup", 95, 95);
    assert.equal(ui.tabs[3].getAttribute("aria-selected"), "true");
  } finally {
    ui.dispose();
  }
});

test("a scrolling touch cannot select a rider through its subsequent compatibility click", () => {
  const ui = riderGrid();
  try {
    ui.pointer("pointerdown", 75, 25, ui.tabs[1]);
    ui.pointer("pointermove", 75, 70, ui.tabs[1]);
    ui.pointer("pointerup", 75, 70, ui.tabs[1]);
    ui.tabs[1].dispatch("click", { detail: 1 });
    assert.equal(ui.tabs[0].getAttribute("aria-selected"), "true");
    assert.equal(ui.root.dataset.liquidArmed, undefined);
    assert.equal(ui.tabs[1].getAttribute("data-liquid-arming"), null);
    ui.tabs[1].dispatch("click", { detail: 0 });
    assert.equal(
      ui.tabs[1].getAttribute("aria-selected"),
      "true",
      "assistive activation remains available",
    );
  } finally {
    ui.dispose();
  }
});

test("rider preview commits once on release, and an old move cannot enter the next touch", () => {
  const ui = riderGrid();
  let commits = 0;
  ui.root.addEventListener("railselect", () => commits++);
  try {
    ui.pointer("pointerdown", 25, 25);
    ui.advance(350);
    ui.pointer("pointermove", 75, 75);
    ui.pointer("pointerup", 75, 75);
    ui.tabs[0].dispatch("click", { detail: 1 });
    assert.equal(commits, 1);
    assert.equal(ui.tabs[3].getAttribute("aria-selected"), "true");
    ui.pointer("pointerdown", 25, 25);
    assert.doesNotThrow(ui.flushFrames);
    assert.equal(ui.root.dataset.railLock, undefined, "the new finger is still pending");
    ui.pointer("pointerup", 25, 25);
    assert.equal(commits, 2);
  } finally {
    ui.dispose();
  }
});

for (const [name, interrupt] of Object.entries({
  Escape: (ui) => ui.win.dispatch("keydown", { key: "Escape" }),
  "a trackpad click": (ui) => ui.win.dispatch("pointerdown", {
    pointerType: "mouse", pointerId: 1, button: 0, isPrimary: true,
  }),
  "another touch": (ui) => ui.win.dispatch("pointerdown", { pointerType: "touch", pointerId: 9 }),
  "lost capture": (ui) => ui.root.dispatch("lostpointercapture", { pointerId: 7 }),
  blur: (ui) => ui.win.dispatch("blur"),
  hidden: (ui) => {
    ui.doc.hidden = true;
    ui.doc.dispatch("visibilitychange");
  },
  disposal: (ui) => ui.dispose(),
})) {
  test(`a rider hold cancelled by ${name} leaves no selection or scroll lock`, () => {
    const ui = riderGrid();
    try {
      ui.pointer("pointerdown", 75, 75, ui.tabs[3]);
      ui.advance(350);
      assert.equal(ui.root.dataset.railLock, "true");
      interrupt(ui);
      assert.equal(ui.root.dataset.railLock, undefined);
      assert.equal(ui.root.dataset.liquidHeld, "false");
      assert.equal(ui.touchmove(), false);
      ui.tabs[3].dispatch("click", { detail: 1 });
      assert.equal(ui.tabs[0].getAttribute("aria-selected"), "true");
    } finally {
      ui.dispose();
    }
  });
}


const retiredTouch = { pointerId: 7, pointerType: "touch" };
for (const [name, endTouch] of Object.entries({
  "pointer cancellation": (ui) => {
    ui.win.dispatch("pointercancel", { ...retiredTouch });
    ui.root.dispatch("pointercancel", { ...retiredTouch });
  },
  "capture loss": (ui) => {
    ui.root.dispatch("lostpointercapture", { ...retiredTouch });
    ui.pointer("pointerup", 75, 25, ui.tabs[1]);
    ui.tabs[1].dispatch("click", { detail: 1, ...retiredTouch });
  },
  "direct tap": (ui) => {
    ui.pointer("pointerup", 75, 25, ui.tabs[1]);
    ui.tabs[1].dispatch("click", { detail: 1, ...retiredTouch });
  },
  "compatibility click": (ui) => {
    ui.pointer("pointerup", 75, 25, ui.tabs[1]);
    ui.tabs[1].dispatch("click", { detail: 1 });
  },
})) {
  test(`a trackpad press survives the previous rider touch's ${name}`, () => {
    const ui = riderGrid();
    const selections = [];
    ui.root.addEventListener("railselect", (event) => selections.push(event.detail.index));
    try {
      ui.pointer("pointerdown", 75, 25, ui.tabs[1]);
      if (name === "capture loss") ui.advance(350);
      ui.win.dispatch("pointerdown", { pointerType: "mouse", pointerId: 1, button: 0, isPrimary: true });
      ui.pointer("pointerdown", 75, 75, ui.tabs[3], "mouse", 1);
      assert.equal(ui.root.dataset.railLock, "true");

      endTouch(ui);
      assert.equal(ui.root.dataset.railLock, "true", "the trackpad still owns the scroll lock");
      assert.deepEqual(selections, [], "the superseded touch must not select");
      ui.pointer("pointerup", 75, 75, ui.tabs[3], "mouse", 1);
      assert.deepEqual(selections, [3]);
      assert.equal(ui.root.dataset.railLock, undefined);

      ui.pointer("pointerdown", 75, 25, ui.tabs[1]);
      ui.pointer("pointerup", 75, 25, ui.tabs[1]);
      assert.deepEqual(selections, [3, 1], "a fresh touch still selects once");
    } finally {
      ui.dispose();
    }
  });
}

test("arrival relayout bursts do not measure under the cover and settle once after release", () => {
  const ui = mountRail([cell(0, 0), cell(50, 0)], { cover: "covering" });
  try {
    for (let i = 0; i < 8; i++) ui.root.dispatch("liquidrelayout");
    ui.flushFrames();
    assert.equal(ui.measurements, 0, "the arriving document is not forced to layout");
    ui.setCover("revealing"); ui.flushFrames();
    assert.equal(ui.measurements, 0, "reveal retains the cover's layout budget");
    ui.setCover(null);
    ui.root.dispatch("liquidrelayout"); ui.root.dispatch("liquidrelayout");
    assert.equal(ui.measurements, 0, "event dispatch stays free of synchronous geometry reads");
    ui.flushFrames();
    assert.equal(ui.measurements, 1);
    assert.equal(ui.lens.style.transform, "translate3d(0.00px,0.00px,0)");
  } finally { ui.dispose(); }
});

test("disposing a covered rail cancels its deferred geometry work", () => {
  const ui = mountRail([cell(0, 0)], { cover: "covering" });
  ui.root.dispatch("liquidrelayout"); ui.dispose(); ui.setCover(null); ui.flushFrames();
  assert.equal(ui.measurements, 0);
});

test("the moving Rexonance lens finishes on the latest tab even after a delayed frame", () => {
  const ui = mountRail([cell(0, 0), cell(50, 0), cell(100, 0)], {
    classes: ["liquid-swipe-tabs", "form-slider"], rexonance: true, reduced: false,
  });
  try {
    ui.root.dispatch("keydown", { target: ui.tabs[0], key: "ArrowRight" });
    ui.advance(40);
    ui.flushFrames(40);
    assert.equal(ui.lens.style.translate, "25.00px 0.00px");
    ui.root.dispatch("keydown", { target: ui.tabs[1], key: "End" });
    ui.flushFrames(200);
    assert.equal(ui.lens.style.translate, "100.00px 0.00px");
    ui.root.dispatch("keydown", { target: ui.tabs[2], key: "Home" });
  } finally {
    ui.dispose();
  }
  ui.flushFrames(400);
  assert.equal(ui.lens.style.translate, "100.00px 0.00px");
});

test("a suspended frame clock cannot leave the keyboard selection on the previous form", () => {
  const ui = mountRail([cell(0, 0), cell(50, 0), cell(100, 0)], {
    classes: ["liquid-swipe-tabs", "form-slider"], rexonance: true, reduced: false,
  });
  try {
    ui.root.dispatch("keydown", { target: ui.tabs[0], key: "ArrowRight" });
    ui.advance(50);
    ui.root.dispatch("keydown", { target: ui.tabs[1], key: "End" });
    ui.advance(30);
    assert.equal(ui.lens.style.translate, "0.00px 0.00px");
    ui.advance(50);
    assert.equal(ui.lens.style.translate, "100.00px 0.00px");
  } finally {
    ui.dispose();
  }
});
