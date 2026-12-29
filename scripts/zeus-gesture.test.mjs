import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";
import { isAndroidRenderer } from "../src/lib/rendering-profile.js";

const compile = (path) =>
  ts.transpileModule(readFileSync(new URL(`../${path}`, import.meta.url), "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
      // Match tsconfig so the placement loop can iterate candidates.entries().
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
const component = compile("src/components/zeus-button.tsx") + "\nexports.TestButton = ZeusButton; exports.defaultPosition = DEFAULT_POSITION;";
const geometryCode = compile("src/lib/zeus-drag.ts");
const resizeCode = compile("src/lib/viewport-resize.ts");

function mount({
  scale = 1,
  android = true,
  innerWidth = 390,
  innerHeight = 844,
  position = { x: 0.8, y: 0.8 },
  matchMedia,
  visualViewport = null,
  secret = false,
  navigating = false,
} = {}) {
  const effects = [],
    timers = new Map(),
    frames = new Map(),
    saved = [],
    timerDelays = [],
    observers = [],
    secretTaps = [];
  let serial = 0,
    navigated = 0,
    layoutReads = 0,
    guardCalls = 0,
    secretResets = 0;
  class Element extends EventTarget {
    attributes = new Map();
    dataset = {};
    style = {
      left: "0px",
      top: "0px",
      removeProperty(name) {
        delete this[name];
      },
    };
    capture = null;
    offsetWidth = 60;
    offsetHeight = 60;
    offsetLeft = 0;
    offsetTop = 0;
    offsetParent = null;
    setAttribute(name, value) {
      this.attributes.set(name, value);
      this[name] = value;
    }
    getAttribute(name) {
      return this.attributes.get(name) ?? null;
    }
    closest() {
      return null;
    }
    contains() {
      return false;
    }
    setPointerCapture(id) {
      this.capture = id;
    }
    hasPointerCapture(id) {
      return this.capture === id;
    }
    releasePointerCapture() {
      this.capture = null;
    }
    getBoundingClientRect() {
      layoutReads++;
      const [tx = 0, ty = 0] = (this.style.translate ?? "0 0").split(" ").map(parseFloat);
      const x = (parseFloat(this.style.left) + tx) * scale;
      const y = (parseFloat(this.style.top) + ty) * scale;
      const size = this.offsetWidth * scale * (this.dataset.dragging === "true" ? 1.075 : 1);
      return {
        x: x - size / 2,
        y: y - size / 2,
        left: x - size / 2,
        top: y - size / 2,
        right: x + size / 2,
        bottom: y + size / 2,
        width: size,
        height: size,
      };
    }
  }
  class MutationObserver {
    targets = new Map();
    constructor(callback) {
      this.callback = callback;
      observers.push(this);
    }
    observe(target, options) {
      this.targets.set(target, options);
    }
    disconnect() {
      this.targets.clear();
    }
  }
  const button = new Element();
  if (scale !== 1)
    button.offsetParent = Object.assign(new Element(), {
      offsetWidth: 1000,
      offsetHeight: 1000,
      getBoundingClientRect: () => ({ width: 1000 * scale, height: 1000 * scale }),
    });
  const win = new EventTarget(),
    doc = new EventTarget();
  Object.assign(win, {
    matchMedia,
    innerWidth,
    innerHeight,
    visualViewport: visualViewport
      ? Object.assign(new EventTarget(), {
          width: 390,
          height: 844,
          offsetLeft: 0,
          offsetTop: 0,
          scale: 1,
          ...visualViewport,
        })
      : null,
    setTimeout(fn, delay) {
      timerDelays.push(delay);
      timers.set(++serial, fn);
      return serial;
    },
    clearTimeout: (id) => timers.delete(id),
    requestAnimationFrame(fn) {
      frames.set(++serial, fn);
      return serial;
    },
    cancelAnimationFrame: (id) => frames.delete(id),
    getComputedStyle: () => ({ getPropertyValue: () => "0" }),
  });
  Object.assign(doc, {
    documentElement: new Element(),
    hidden: false,
    querySelectorAll: () => [],
    createRange: () => ({}),
    scrollingElement: { scrollTop: 0, scrollHeight: 2000 },
  });
  const geometry = {},
    resize = {};
  runInNewContext(geometryCode, { exports: geometry });
  runInNewContext(resizeCode, { exports: resize, window: win });
  const exports = {};
  runInNewContext(component, {
    exports,
    window: win,
    document: doc,
    navigator: { userAgent: android ? "Android" : "Desktop", hardwareConcurrency: 8 },
    Element,
    HTMLElement: Element,
    HTMLButtonElement: Element,
    MutationObserver,
    require(name) {
      if (name === "react")
        return {
          createContext: () => ({}),
          useRef: (current) => ({ current }),
          useCallback: (fn) => fn,
          useEffect: (fn) => effects.push(fn),
        };
      if (name === "react/jsx-runtime")
        return {
          jsx: (type, props) => ({ type, props }),
          jsxs: (type, props) => ({ type, props }),
        };
      if (name === "@/lib/zeus-drag") return geometry;
      if (name === "@/lib/viewport-resize") return resize;
      if (name === "@/lib/rendering-profile.js") return { isAndroidRenderer };
      if (name === "@/lib/tap-through-guard") return { guardTapThrough: () => guardCalls++ };
      return {};
    },
  });
  const element = exports.TestButton({
    position: position ?? exports.defaultPosition,
    sideMenuOpen: false,
    navigating,
    returnImage: false,
    onPositionChange: (position) => saved.push({ ...position }),
    onNavigate: async () => {
      navigated++;
    },
    ...(secret
      ? {
          onSecretTap: (origin) => secretTaps.push({ ...origin }),
          onSecretReset: () => secretResets++,
          secretArmed: true,
        }
      : {}),
  });
  element.props.ref.current = button;
  const cleanups = effects.map((fn) => fn());
  const flush = (queue) => {
    for (const [id, fn] of [...queue]) {
      queue.delete(id);
      fn();
    }
  };
  flush(frames);
  const center = () => {
    const r = button.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  };
  const origin = center();
  const event = (x = origin.x, y = origin.y) => ({
    pointerId: 1,
    pointerType: "touch",
    isPrimary: true,
    button: 0,
    clientX: x,
    clientY: y,
    currentTarget: button,
    preventDefault() {},
  });
  return {
    win,
    doc,
    button,
    saved,
    origin,
    event,
    handlers: element.props,
    hold: () => {
      element.props.onPointerDown(event());
      flush(timers);
    },
    flushFrames: () => flush(frames),
    frames,
    timers,
    timerDelays,
    center,
    reads: () => layoutReads,
    navigated: () => navigated,
    guardCalls: () => guardCalls,
    secretTaps,
    secretResets: () => secretResets,
    observers,
    mutateRoot: (name, value) => {
      doc.documentElement.setAttribute(name, value);
      // Deliver the mutation explicitly, as a microtask checkpoint, so tests
      // can distinguish immediate reconciliation from deferred scroll work.
      for (const observer of observers) {
        const options = observer.targets.get(doc.documentElement);
        if (options?.attributes && options.attributeFilter?.includes(name)) {
          observer.callback([
            { type: "attributes", target: doc.documentElement, attributeName: name },
          ]);
        }
      }
    },
    unmount: () => cleanups.forEach((fn) => fn?.()),
  };
}

test("compact-menu geometry changes reconcile without a scroll timer and disconnect on unmount", () => {
  const ui = mount({ android: false });
  const initialReads = ui.reads();
  ui.mutateRoot("data-viewport-chrome", "gallery");
  ui.mutateRoot("data-ipad-menu", "compact");
  assert.equal(ui.reads(), initialReads, "the default/full header needs no new collision pass");
  ui.mutateRoot("data-ipad-menu-scrolled", "true");
  assert.ok(ui.reads() > initialReads, "the actual placement effect reacts immediately");
  assert.equal(ui.timers.size, 0);
  assert.equal(ui.frames.size, 0);
  assert.equal(ui.saved.length, 0, "a safety relocation must not overwrite the saved position");
  const settledReads = ui.reads();
  ui.mutateRoot("data-ipad-menu-scrolled", "true");
  assert.equal(ui.reads(), settledReads, "identical effective footprints do not repeat work");
  assert.equal(ui.observers.length, 2, "compact-menu and rail locks have independent observers");
  ui.unmount();
  assert.ok(ui.observers.every((observer) => observer.targets.size === 0));
  ui.mutateRoot("data-viewport-chrome", "dream");
  assert.equal(ui.reads(), settledReads, "unmounted observers cannot reposition the button");
});

test("the default World button clears the poster in the first frame of a diameter change", () => {
  for (const saved of [false, true]) {
    const compact = Object.assign(new EventTarget(), { matches: true });
    const ui = mount({
      android: false, innerWidth: 956, innerHeight: 440,
      position: saved ? { x: .8, y: .8 } : null,
      matchMedia: (query) => query.includes("orientation: landscape") && query.includes("500px")
        ? compact : { matches: query.includes("orientation: landscape") },
    });
    // The last measured 956px row ended at 474px, followed by a 10px gap
    // and the radius of the original 60px button.
    if (!saved) ui.button.style.left = "514px";
    ui.doc.getElementById = (id) => id === "poster-stage" ? {} : null;
    const control = { getBoundingClientRect: () => ({ right: 404.78, top: 284, bottom: 390 }) };
    const lead = { getBoundingClientRect: () => ({ right: 404.78, top: 402, bottom: 480 }) };
    ui.doc.querySelector = (s) => s === ".world-stage-controls" ? control :
      s === ".world-stage-lead" ? lead : null;
    ui.win.innerWidth = 844;
    ui.win.innerHeight = 510;
    ui.button.offsetWidth = ui.button.offsetHeight = 72;
    compact.matches = false;
    if (!saved) assert.equal(ui.button.getBoundingClientRect().right, 550);
    // The first resize normally queues scroll-settle, which can be deferred by
    // a body resize. The new CSS size must not depend on either timer firing.
    ui.win.dispatchEvent(new Event("resize"));
    const before = ui.center();
    compact.dispatchEvent(new Event("change"));
    ui.flushFrames();
    if (saved) assert.deepEqual(ui.center(), before);
    else {
      const b = ui.button.getBoundingClientRect();
      assert.ok(b.left >= 414.78 && b.right <= 496.8, JSON.stringify(b));
    }
    assert.deepEqual(ui.saved, []);
    ui.unmount();
    compact.dispatchEvent(new Event("change"));
    assert.equal(ui.frames.size, 0);
  }
});

test("the landscape iPhone launcher is clear before scroll settling can reveal Zeus", () => {
  const ui = mount({
    android: false,
    innerWidth: 844,
    innerHeight: 390,
    position: { x: 0.95, y: 0.82 },
  });
  const box = { left: 772, top: 314, right: 832, bottom: 374, width: 60, height: 60 };
  const launcher = { getBoundingClientRect: () => box, closest: () => null };
  ui.doc.querySelectorAll = (selector) =>
    selector.split(",").includes(".side-panel-trigger") ? [launcher] : [];
  const before = ui.button.getBoundingClientRect();
  assert.ok(before.left < 802 && before.right > 802 && before.top < 344 && before.bottom > 344);
  ui.mutateRoot("data-phone-landscape-menu", "true");
  ui.win.dispatchEvent(new Event("scroll"));
  ui.mutateRoot("data-phone-landscape-hidden", "true");
  const after = ui.button.getBoundingClientRect();
  assert.ok(
    after.bottom <= box.top || after.right <= box.left || after.left >= box.right,
    "the complete 60px launcher must be available without a timer or another scroll",
  );
  const reads = ui.reads();
  ui.mutateRoot("data-phone-landscape-hidden", "true");
  assert.equal(ui.reads(), reads, "ordinary scrolling must not repeat the collision scan");
  assert.deepEqual(ui.saved, []);
  ui.unmount();
});

test("one pointer tap navigates once; a swipe or displaced release never navigates", () => {
  const tap = mount();
  tap.handlers.onPointerDown(tap.event());
  tap.handlers.onPointerUp(tap.event());
  tap.handlers.onClick({ detail: 1, preventDefault() {} });
  assert.equal(tap.navigated(), 1);
  assert.equal(tap.guardCalls(), 1);
  const swipe = mount();
  swipe.handlers.onPointerDown(swipe.event());
  swipe.handlers.onPointerMove(swipe.event(swipe.origin.x, swipe.origin.y - 30));
  swipe.handlers.onPointerUp(swipe.event());
  assert.equal(swipe.navigated(), 0);
  assert.equal(swipe.timers.size, 0);
  const outside = mount();
  outside.handlers.onPointerDown(outside.event());
  outside.handlers.onPointerUp(outside.event(outside.origin.x + 20, outside.origin.y));
  assert.equal(outside.navigated(), 0);
});

test("scroll before the long press cancels navigation; scrolling settles once per platform", () => {
  for (const android of [true, false]) {
    const ui = mount({ android });
    ui.handlers.onPointerDown(ui.event());
    ui.win.dispatchEvent(new Event("scroll"));
    ui.handlers.onPointerUp(ui.event());
    assert.equal(ui.navigated(), 0);
    for (let i = 0; i < 12; i++) ui.win.dispatchEvent(new Event("scroll"));
    // Phone reading adds one idle-reveal timer; collision work still settles once.
    assert.equal(ui.timers.size, 2);
    assert.equal(ui.timerDelays.at(-1), android ? 140 : 72);
    ui.unmount();
  }
});

test("keyboard activation remains available and Android's native hold menu is suppressed", () => {
  const ui = mount();
  ui.handlers.onClick({ detail: 0, preventDefault() {} });
  assert.equal(ui.navigated(), 1);
  let prevented = false;
  ui.handlers.onContextMenu({
    preventDefault: () => {
      prevented = true;
    },
  });
  assert.equal(prevented, true);
});

for (const scale of [1, 0.75, 1.2]) {
  test(`held movement is coalesced with zero per-frame layout reads at containing-block scale ${scale}`, () => {
    const ui = mount({ scale });
    ui.hold();
    const reads = ui.reads();
    for (let i = 0; i < 20; i++) ui.handlers.onPointerMove(ui.event(170 + i, 400 + i));
    assert.equal(ui.frames.size, 1);
    ui.flushFrames();
    assert.equal(ui.reads(), reads);
    assert.ok(Math.abs(ui.center().x - 189) < 0.01);
    // Release before the next animation frame still commits the newest sample.
    ui.handlers.onPointerMove(ui.event(194, 421));
    ui.handlers.onPointerUp(ui.event(195, 422));
    assert.equal(ui.frames.size, 0);
    assert.equal(ui.saved.length, 1);
    assert.ok(Math.abs(ui.saved[0].x - 0.5) < 0.001);
    assert.ok(Math.abs(ui.saved[0].y - 0.5) < 0.001);
    assert.ok(Math.abs(ui.center().x - 195) < 0.01);
    assert.equal(ui.button.style.translate, undefined);
    assert.equal(ui.navigated(), 0);
  });
}

for (const scale of [1, 0.75, 1.2]) {
  test(`a small viewport-height change during a held drag keeps the finger and saved position at scale ${scale}`, () => {
    const ui = mount({ scale });
    ui.hold();
    ui.handlers.onPointerMove(ui.event(195, 422));
    ui.flushFrames();
    assert.ok(Math.abs(ui.center().y - 422) < 0.01);

    ui.win.innerHeight = 784;
    ui.win.dispatchEvent(new Event("resize"));
    assert.equal(
      ui.button.dataset.dragging,
      "true",
      "a toolbar-sized change must not cancel the drag",
    );
    const touchMove = Object.assign(new Event("touchmove", { cancelable: true }), {
      touches: [{}],
    });
    ui.win.dispatchEvent(touchMove);
    assert.equal(touchMove.defaultPrevented, true, "the held-drag touch guard stays armed");

    ui.handlers.onPointerUp(ui.event(195, 422));
    assert.equal(ui.saved.length, 1);
    assert.deepEqual(
      {
        savedY: Number(ui.saved[0].y.toFixed(6)),
        centerY: Number(ui.center().y.toFixed(3)),
      },
      { savedY: Number((422 / 784).toFixed(6)), centerY: 422 },
      "release remains under the final pointer and is saved in the resized viewport",
    );
  });
}

for (const scale of [1, 0.75, 1.2]) {
  test(`a small visualViewport offset change during a held drag keeps the finger and saved position at scale ${scale}`, () => {
    const ui = mount({ scale, innerHeight: 900, visualViewport: { height: 844 } });
    ui.hold();
    ui.handlers.onPointerMove(ui.event(195, 422));
    ui.flushFrames();
    assert.ok(Math.abs(ui.center().y - 422) < 0.01);

    ui.win.visualViewport.offsetTop = 14;
    ui.win.visualViewport.dispatchEvent(new Event("scroll"));
    assert.equal(
      ui.button.dataset.dragging,
      "true",
      "a visual viewport pan must preserve the drag",
    );
    const touchMove = Object.assign(new Event("touchmove", { cancelable: true }), {
      touches: [{}],
    });
    ui.win.dispatchEvent(touchMove);
    assert.equal(touchMove.defaultPrevented, true, "the held-drag touch guard stays armed");

    ui.handlers.onPointerUp(ui.event(195, 422));
    assert.equal(ui.saved.length, 1);
    assert.deepEqual(
      {
        savedY: Number(ui.saved[0].y.toFixed(6)),
        centerY: Number(ui.center().y.toFixed(3)),
      },
      { savedY: Number(((422 - 14) / 844).toFixed(6)), centerY: 422 },
      "release remains under the final pointer and is saved in the current visual viewport",
    );
  });
}

for (const reason of ["pointercancel", "blur", "pagehide", "visibilitychange", "Escape"]) {
  test(`${reason} restores the held origin, clears work and allows the next tap`, () => {
    const ui = mount();
    ui.hold();
    ui.handlers.onPointerMove(ui.event(195, 422));
    ui.flushFrames();
    ui.handlers.onPointerMove(ui.event(210, 430));
    if (reason === "pointercancel") ui.handlers.onPointerCancel(ui.event(210, 430));
    else if (reason === "Escape") ui.handlers.onKeyDown({ key: reason, preventDefault() {} });
    else if (reason === "visibilitychange") {
      ui.doc.hidden = true;
      ui.doc.dispatchEvent(new Event(reason));
    } else ui.win.dispatchEvent(new Event(reason));
    assert.equal(ui.frames.size, 0);
    assert.equal(ui.saved.length, 0);
    assert.equal(ui.button.dataset.dragging, "false");
    assert.equal(ui.button.style.translate, undefined);
    assert.ok(Math.abs(ui.center().x - ui.origin.x) < 0.01);
    ui.handlers.onPointerDown(ui.event());
    ui.handlers.onPointerUp(ui.event());
    assert.equal(ui.navigated(), 1);
  });
}

test("a second touch hands control back to pinch zoom without swallowing that touch", () => {
  const ui = mount();
  ui.hold();
  const pinch = Object.assign(new Event("touchmove", { cancelable: true }), { touches: [{}, {}] });
  ui.win.dispatchEvent(pinch);
  assert.equal(pinch.defaultPrevented, false);
  assert.equal(ui.button.dataset.dragging, "false");
  const scroll = Object.assign(new Event("touchmove", { cancelable: true }), { touches: [{}] });
  ui.win.dispatchEvent(scroll);
  assert.equal(scroll.defaultPrevented, false, "global touch guard was removed");
});

test("rotation cancels stale geometry, and unmount removes queued drawing and the touch guard", () => {
  const ui = mount();
  ui.hold();
  ui.handlers.onPointerMove(ui.event(195, 422));
  ui.win.innerWidth = 844;
  ui.win.innerHeight = 390;
  ui.win.dispatchEvent(new Event("resize"));
  assert.equal(ui.button.dataset.dragging, "false");
  assert.equal(ui.saved.length, 0);
  ui.flushFrames();
  const r = ui.button.getBoundingClientRect();
  assert.ok(r.left >= 12 && r.right <= 832 && r.top >= 12 && r.bottom <= 378);
  ui.hold();
  ui.handlers.onPointerMove(ui.event(200, 200));
  ui.unmount();
  assert.equal(ui.frames.size, 0);
  assert.equal(ui.timers.size, 0);
  const scroll = Object.assign(new Event("touchmove", { cancelable: true }), { touches: [{}] });
  ui.win.dispatchEvent(scroll);
  assert.equal(scroll.defaultPrevented, false);
});

// 2026-09-29: a hold let go before the drag takes over used to navigate as a
// tap. Past TAP_MAX_MS it is an abandoned move; the hold also shows a cue
// from HOLD_CUE_MS so the wait reads as progress.
test("a hold let go before the drag is not a tap; a quick tap still navigates", () => {
  const quick = mount();
  quick.handlers.onPointerDown({ ...quick.event(), timeStamp: 1000 });
  quick.handlers.onPointerUp({ ...quick.event(), timeStamp: 1150 });
  assert.equal(quick.navigated(), 1);
  const slow = mount();
  slow.handlers.onPointerDown({ ...slow.event(), timeStamp: 1000 });
  assert.ok(slow.timerDelays.includes(160), "hold cue is scheduled");
  slow.handlers.onPointerUp({ ...slow.event(), timeStamp: 1400 });
  assert.equal(slow.navigated(), 0);
  assert.equal(slow.timers.size, 0);
  assert.equal(slow.button.dataset.holding, undefined);
  assert.equal(slow.saved.length, 0);
});

// 2026-09-29 review: a mouse drags on its first move, so a slow click (a
// trackpad press) is still a click, and a touch tap up to TAP_MAX_MS counts.
test("a slow mouse click and a slow touch tap still navigate", () => {
  const mouse = mount({ android: false });
  const click = (timeStamp) => ({ ...mouse.event(), pointerType: "mouse", timeStamp });
  mouse.handlers.onPointerDown(click(1000));
  mouse.handlers.onPointerUp(click(1350));
  assert.equal(mouse.navigated(), 1);
  const touch = mount();
  touch.handlers.onPointerDown({ ...touch.event(), timeStamp: 1000 });
  touch.handlers.onPointerUp({ ...touch.event(), timeStamp: 1360 });
  assert.equal(touch.navigated(), 1);
});

test("the hold cue hands over to the drag and is cleared by a swipe", () => {
  const ui = mount();
  ui.hold();
  assert.equal(ui.button.dataset.dragging, "true");
  assert.equal(ui.button.dataset.holding, undefined);
  const swipe = mount();
  swipe.handlers.onPointerDown(swipe.event());
  swipe.button.dataset.holding = "true";
  swipe.handlers.onPointerMove(swipe.event(swipe.origin.x, swipe.origin.y - 30));
  assert.equal(swipe.button.dataset.holding, undefined);
  assert.equal(swipe.timers.size, 0);
});

test("a mouse drag moves the button at once and never navigates", () => {
  const ui = mount();
  const mouse = (x, y) => ({ ...ui.event(x, y), pointerType: "mouse" });
  ui.handlers.onPointerDown(mouse(ui.origin.x, ui.origin.y));
  ui.handlers.onPointerMove(mouse(ui.origin.x - 40, ui.origin.y - 40));
  assert.equal(ui.button.dataset.dragging, "true");
  ui.handlers.onPointerMove(mouse(195, 422));
  ui.handlers.onPointerUp(mouse(195, 422));
  assert.equal(ui.navigated(), 0);
  assert.equal(ui.saved.length, 1);
  assert.equal(ui.button.style.translate, undefined);
});

test("a press during a relocation glide starts from the settled spot", () => {
  const ui = mount();
  ui.button.dataset.relocating = "true";
  ui.button.style.translate = "0px 40px";
  ui.handlers.onPointerDown(ui.event());
  assert.equal(ui.button.dataset.relocating, undefined);
  assert.equal(ui.button.style.translate, undefined);
  ui.handlers.onPointerUp(ui.event());
  assert.equal(ui.navigated(), 1);
});

test("opening a disclosure re-places the button once the page settles", () => {
  const ui = mount();
  ui.doc.dispatchEvent(new Event("toggle"));
  assert.equal(ui.timers.size, 1);
  assert.equal(ui.timerDelays.at(-1), 220);
  ui.unmount();
  assert.equal(ui.timers.size, 0);
});

const secretDown = (ui, overrides = {}) => {
  const event = { ...ui.event(), timeStamp: 100, ...overrides };
  ui.handlers.onPointerDownCapture(event);
  ui.handlers.onPointerDown(event);
  return event;
};
const secretUp = (ui, down, overrides = {}) => {
  const event = { ...down, timeStamp: down.timeStamp + 80, ...overrides };
  ui.handlers.onPointerUpCapture(event);
  ui.handlers.onPointerUp(event);
  return event;
};

test("a secondary pen context press does not arm or activate Ciel", () => {
  const ui = mount({ secret: true });
  const pendingTimers = ui.timers.size;
  const down = secretDown(ui, { pointerType: "pen", button: 2 });
  const menu = new Event("contextmenu", { cancelable: true });
  ui.handlers.onContextMenu(menu);
  const armedHold = ui.timers.size > pendingTimers;
  secretUp(ui, down);

  assert.deepEqual(
    {
      menuSuppressed: menu.defaultPrevented,
      armedHold,
      returns: ui.navigated(),
      taps: ui.secretTaps.length,
    },
    { menuSuppressed: true, armedHold: false, returns: 0, taps: 0 },
  );
});

test("a secondary pen context press leaves the current Ciel touch drag active", () => {
  const ui = mount();
  ui.hold();
  const pen = { pointerId: 2, pointerType: "pen", isPrimary: true, button: 2 };
  ui.win.dispatchEvent(Object.assign(new Event("pointerdown"), pen));
  const down = secretDown(ui, pen);
  const menu = new Event("contextmenu", { cancelable: true });
  ui.handlers.onContextMenu(menu);
  secretUp(ui, down);

  assert.equal(menu.defaultPrevented, true);
  assert.equal(ui.button.dataset.dragging, "true");
  assert.equal(ui.navigated(), 0);
  ui.handlers.onPointerUp(ui.event(ui.origin.x - 20, ui.origin.y - 20));
  assert.equal(ui.button.dataset.dragging, "false");
  assert.equal(ui.saved.length, 1);
});

test("the secret sees one valid pointer tap before ordinary navigation and never its compatibility click", () => {
  const ui = mount({ secret: true });
  const down = secretDown(ui);
  secretUp(ui, down);
  ui.handlers.onClick({ detail: 1, currentTarget: ui.button, preventDefault() {} });
  assert.equal(ui.secretTaps.length, 1);
  assert.equal(ui.navigated(), 1);
  assert.equal(ui.secretResets(), 0);
  const origin = ui.secretTaps[0];
  assert.ok(origin.x >= 0 && origin.x <= 1 && origin.y >= 0 && origin.y <= 1);
});

test("valid captured taps can count during navigation without starting a duplicate route", () => {
  const ui = mount({ secret: true, navigating: true });
  const down = secretDown(ui);
  secretUp(ui, down);
  assert.equal(ui.secretTaps.length, 1);
  assert.equal(ui.navigated(), 0);
});

for (const invalid of [
  "non-primary",
  "right-mouse",
  "moved",
  "long-hold",
  "cancel",
  "second-touch",
]) {
  test(`the secret discards ${invalid} instead of inheriting a valid-looking pointerup`, () => {
    const ui = mount({ secret: true });
    const down = secretDown(
      ui,
      invalid === "non-primary"
        ? { isPrimary: false }
        : invalid === "right-mouse"
          ? { pointerType: "mouse", button: 2 }
          : {},
    );
    if (invalid === "moved") {
      const move = { ...down, clientX: down.clientX + 30, timeStamp: 130 };
      ui.handlers.onPointerMoveCapture(move);
      ui.handlers.onPointerMove(move);
    }
    if (invalid === "cancel") {
      ui.handlers.onPointerCancelCapture(down);
      ui.handlers.onPointerCancel(down);
    }
    if (invalid === "second-touch")
      ui.handlers.onPointerDownCapture({ ...down, pointerId: 2, isPrimary: false });
    secretUp(ui, down, invalid === "long-hold" ? { timeStamp: 481 } : {});
    assert.equal(ui.secretTaps.length, 0);
    assert.ok(ui.secretResets() >= 1);
  });
}

for (const reason of ["scroll", "blur", "pagehide", "visibilitychange", "Escape", "lost-capture"]) {
  test(`the secret's pending press is abandoned on ${reason}`, () => {
    const ui = mount({ secret: true });
    const down = secretDown(ui);
    if (reason === "Escape") ui.handlers.onKeyDown({ key: "Escape", preventDefault() {} });
    else if (reason === "lost-capture") ui.handlers.onLostPointerCapture(down);
    else if (reason === "visibilitychange") {
      ui.doc.hidden = true;
      ui.doc.dispatchEvent(new Event(reason));
      ui.doc.hidden = false;
    } else ui.win.dispatchEvent(new Event(reason));
    secretUp(ui, down);
    assert.equal(ui.secretTaps.length, 0, "a cancelled gesture cannot count toward ten");
    assert.ok(ui.secretResets() >= 1);
  });
}

test("keyboard activation counts once while held Enter/Space autorepeat is suppressed", () => {
  const ui = mount({ secret: true });
  ui.handlers.onClick({ detail: 0, currentTarget: ui.button, preventDefault() {} });
  assert.equal(ui.secretTaps.length, 1);
  assert.equal(ui.navigated(), 1);
  for (const key of ["Enter", " "]) {
    let prevented = 0;
    ui.handlers.onKeyDown({
      key,
      repeat: true,
      preventDefault() {
        prevented++;
      },
    });
    assert.equal(prevented, 1);
  }
});
