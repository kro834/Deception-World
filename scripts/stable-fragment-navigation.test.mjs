import assert from "node:assert/strict";
import test from "node:test";
import {
  holdFragmentPath,
  mountChronicleReturn,
  mountStableFragmentNavigation,
  settleScreeningOpener,
} from "../src/lib/stable-fragment-navigation.js";

function setup() {
  const listeners = new Map();
  const timers = new Map();
  let serial = 0;
  const events = {
    addEventListener: (name, listener) => {
      if (!listeners.has(name)) listeners.set(name, new Set());
      listeners.get(name).add(listener);
    },
    removeEventListener: (name, listener) => {
      listeners.get(name)?.delete(listener);
      if (!listeners.get(name)?.size) listeners.delete(name);
    },
  };
  const environment = {
    ...events,
    CSS: { escape: (id) => id },
    setTimeout: (callback, delay) => {
      timers.set(++serial, { callback, delay });
      return serial;
    },
    clearTimeout: (id) => timers.delete(id),
  };
  const sections = [0, 1, 2].map((order) => ({
    order,
    style: {
      contentVisibility: order === 0 ? "auto" : "",
      removeProperty() {
        this.contentVisibility = "";
      },
    },
    contains: () => false,
    compareDocumentPosition(target) {
      return order < target.order ? 4 : 2;
    },
  }));
  let reads = 0;
  let revisits = 0;
  sections[1].scrollIntoView = (options) => {
    assert.deepEqual(options, { block: "start", behavior: "auto" });
    revisits++;
  };
  sections[1].getBoundingClientRect = () => {
    reads++;
    return {};
  };
  let click;
  const root = {
    ownerDocument: { getElementById: () => ({ hidden: true }) },
    querySelector: (selector) => (selector === "#cases" ? sections[1] : null),
    contains: () => true,
    querySelectorAll: () => sections,
    addEventListener: (_, callback) => {
      click = callback;
    },
    removeEventListener: () => {
      click = null;
    },
  };
  const cleanup = mountStableFragmentNavigation(root, environment);
  const event = (options = {}, href = "#cases") =>
    click({
      button: 0,
      target: { closest: () => ({ getAttribute: () => href }) },
      preventDefault: () => assert.fail("native hash, scrolling and history must be retained"),
      ...options,
    });
  return {
    root,
    cleanup,
    event,
    sections,
    listeners,
    timers,
    reads: () => reads,
    environment,
    revisits: () => revisits,
    emit(name, event) {
      for (const listener of [...(listeners.get(name) ?? [])]) listener(event);
    },
    flush(maxDelay = Infinity) {
      for (const [id, timer] of [...timers]) {
        if (timer.delay > maxDelay || !timers.has(id)) continue;
        timers.delete(id);
        timer.callback();
      }
    },
  };
}

function addAnimationFrames(h) {
  const frames = new Map();
  let serial = 0;
  h.environment.requestAnimationFrame = (callback) => {
    frames.set(++serial, callback);
    return serial;
  };
  h.environment.cancelAnimationFrame = (id) => frames.delete(id);
  return {
    frames,
    flush() {
      for (const [id, callback] of [...frames]) {
        if (!frames.has(id)) continue;
        frames.delete(id);
        callback();
      }
    },
  };
}

test("native fragment navigation measures only the path to its destination once", () => {
  const h = setup();
  h.event();
  assert.deepEqual(
    h.sections.map((s) => s.style.contentVisibility),
    ["visible", "visible", ""],
  );
  assert.equal(h.reads(), 1);
  for (let i = 0; i < 90; i++) h.emit("scroll");
  assert.equal(h.reads(), 1, "no layout read during scrolling");
  h.flush();
  assert.deepEqual(
    h.sections.map((s) => s.style.contentVisibility),
    ["auto", "", ""],
  );
  assert.equal(h.listeners.size, 0);
  assert.equal(h.timers.size, 0);
  h.cleanup();
});

test("a cold Dream reader return cannot release the path before its first paint", () => {
  for (const end of ["paint", "pagehide", "wheel", "timeout", "unmount"]) {
    const h = setup();
    const animation = addAnimationFrames(h);
    const target = h.sections[1];
    target.closest = (selector) => (selector === "#cases" ? target : null);
    const release = holdFragmentPath(h.root, target, h.environment);
    h.emit("scroll");
    h.flush(240); // A blocked main thread can let this timer run before the first frame.
    assert.equal(h.sections[0].style.contentVisibility, "visible", end);
    animation.flush();
    h.flush(240);
    assert.equal(h.sections[0].style.contentVisibility, "visible", end);
    if (end === "paint") {
      animation.flush();
      h.flush(240);
    } else if (end === "timeout") h.flush(3000);
    else if (end === "unmount") release();
    else h.emit(end);
    assert.equal(h.sections[0].style.contentVisibility, "auto", end);
    assert.equal(h.reads(), 1, end);
    assert.equal(animation.frames.size, 0, end);
    assert.equal(h.timers.size, 0, end);
    assert.equal(h.listeners.size, 0, end);
    h.cleanup();
  }
});

test("revisiting the current fragment works without changing history", () => {
  const h = setup();
  h.environment.location = { hash: "#cases" };
  let prevented = 0;
  h.event({ preventDefault: () => prevented++ });
  assert.equal(h.revisits(), 1);
  assert.equal(prevented, 1, "do not let WebKit's default action cancel the revisit");
  h.environment.location.hash = "#characters";
  h.event();
  assert.equal(h.revisits(), 1, "new fragments keep the browser's default navigation");
  h.cleanup();
});

test("a current-fragment revisit waits one frame while holding the materialized path", () => {
  const h = setup();
  const animation = addAnimationFrames(h);
  h.environment.location = { hash: "#cases" };
  let prevented = 0;
  h.event({ preventDefault: () => prevented++ });
  assert.equal(prevented, 1);
  assert.equal(h.revisits(), 0);
  assert.equal(animation.frames.size, 1);
  assert.deepEqual(
    h.sections.map((s) => s.style.contentVisibility),
    ["visible", "visible", ""],
  );
  animation.flush();
  assert.equal(h.revisits(), 1);
  assert.equal(h.environment.location.hash, "#cases", "the revisit does not change history");
  assert.equal(animation.frames.size, 0);
  h.flush();
  assert.deepEqual(
    h.sections.map((s) => s.style.contentVisibility),
    ["auto", "", ""],
  );
  assert.equal(h.listeners.size, 0);
  assert.equal(h.timers.size, 0);
  h.cleanup();
});

test("moving focus from the current chapter's link to its summary is not a window blur", () => {
  const h = setup();
  const animation = addAnimationFrames(h);
  h.environment.location = { hash: "#cases" };
  h.event({ preventDefault() {} });
  // The reader focuses the summary on the first frame. The link's native
  // blur travels through the capture phase before the revisit can scroll.
  h.emit("blur", { type: "blur", target: { tagName: "A" } });
  animation.flush();
  assert.equal(h.revisits(), 1);
  h.cleanup();
  assert.equal(h.listeners.size, 0);
});

test("unmount cancels a pending revisit and releases every temporary hold", () => {
  const h = setup();
  const animation = addAnimationFrames(h);
  h.environment.location = { hash: "#cases" };
  h.event({ preventDefault() {} });
  h.cleanup();
  assert.equal(animation.frames.size, 0);
  animation.flush();
  assert.equal(h.revisits(), 0);
  assert.deepEqual(
    h.sections.map((s) => s.style.contentVisibility),
    ["auto", "", ""],
  );
  assert.equal(h.listeners.size, 0);
  assert.equal(h.timers.size, 0);
});

test("a newer valid navigation replaces a pending revisit without replacing native navigation", () => {
  const h = setup();
  const animation = addAnimationFrames(h);
  h.environment.location = { hash: "#cases" };
  h.event({ preventDefault() {} });
  h.environment.location.hash = "#characters";
  h.event();
  assert.equal(animation.frames.size, 0);
  animation.flush();
  assert.equal(h.revisits(), 0, "the old revisit must not override the newer native jump");
  assert.deepEqual(
    h.sections.map((s) => s.style.contentVisibility),
    ["visible", "visible", ""],
  );
  h.flush();
  assert.deepEqual(
    h.sections.map((s) => s.style.contentVisibility),
    ["auto", "", ""],
  );
  assert.equal(h.listeners.size, 0);
  assert.equal(h.timers.size, 0);
  h.cleanup();
});

test("a pending revisit checks that its fragment is still current before scrolling", () => {
  const h = setup();
  const animation = addAnimationFrames(h);
  h.environment.location = { hash: "#cases" };
  h.event({ preventDefault() {} });
  h.environment.location.hash = "#characters";
  animation.flush();
  assert.equal(h.revisits(), 0);
  assert.equal(animation.frames.size, 0);
  h.cleanup();
  assert.equal(h.listeners.size, 0);
  assert.equal(h.timers.size, 0);
});

test("overlapping click and search arrivals restore the original styles in either release order", () => {
  for (const reverse of [false, true]) {
    const h = setup();
    const releases = [
      holdFragmentPath(h.root, h.sections[1], h.environment),
      holdFragmentPath(h.root, h.sections[1], h.environment),
    ];
    if (reverse) releases.reverse();
    releases[0]();
    releases[0]();
    assert.deepEqual(
      h.sections.map((s) => s.style.contentVisibility),
      ["visible", "visible", ""],
    );
    releases[1]();
    assert.deepEqual(
      h.sections.map((s) => s.style.contentVisibility),
      ["auto", "", ""],
    );
    assert.equal(h.timers.size, 0);
    h.cleanup();
  }
});

test("unmounting a native path leaves the search path held until its own release", () => {
  const h = setup();
  h.event();
  const releaseSearch = holdFragmentPath(h.root, h.sections[1], h.environment);
  h.cleanup();
  assert.deepEqual(
    h.sections.map((s) => s.style.contentVisibility),
    ["visible", "visible", ""],
  );
  releaseSearch();
  h.flush();
  assert.deepEqual(
    h.sections.map((s) => s.style.contentVisibility),
    ["auto", "", ""],
  );
  assert.equal(h.timers.size, 0);
});

test("modified, cancelled, unknown and malformed fragment clicks leave layout alone", () => {
  const h = setup();
  for (const options of [
    { ctrlKey: true },
    { metaKey: true },
    { altKey: true },
    { shiftKey: true },
    { defaultPrevented: true },
    { button: 1 },
  ])
    h.event(options);
  h.event({}, "#missing");
  h.event({}, "#%E0");
  assert.equal(h.reads(), 0);
  assert.equal(h.timers.size, 0);
  h.cleanup();
});

test("a current-fragment revisit yields its pending scroll to the next input or history entry", () => {
  for (const name of ["wheel", "pointerdown", "keydown", "popstate", "pagehide", "blur"]) {
    const h = setup();
    const animation = addAnimationFrames(h);
    h.environment.location = { hash: "#cases" };
    h.event({ preventDefault() {} });
    h.emit(name, { type: name, target: h.environment });
    animation.flush();
    assert.equal(h.revisits(), 0, name);
    if (name === "pointerdown") {
      // Keep WebKit's tap target in place until the compatibility click.
      assert.equal(h.sections[1].style.contentVisibility, "visible");
      h.emit("pointerup");
      h.emit("click");
    }
    h.flush();
    assert.equal(h.listeners.size, 0, name);
    assert.equal(h.timers.size, 0, name);
    h.cleanup();
  }
});

test("wheel, repeated fragment clicks and unmount release all temporary styles", () => {
  for (const interrupt of ["wheel", "unmount"]) {
    const h = setup();
    h.event();
    h.event();
    assert.equal(h.timers.size, 2, "a second click replaces the first session");
    if (interrupt === "unmount") h.cleanup();
    else h.emit(interrupt);
    assert.deepEqual(
      h.sections.map((s) => s.style.contentVisibility),
      ["auto", "", ""],
    );
    assert.equal(h.timers.size, 0);
    assert.equal(h.listeners.size, 0);
    h.cleanup();
  }
});

test("a tap holds the path through timer expiry and releases only after bubbling click", () => {
  const h = setup();
  h.event();
  h.emit("click");
  assert.deepEqual(
    h.sections.map((s) => s.style.contentVisibility),
    ["visible", "visible", ""],
    "the same click that creates a hold must not end it",
  );
  h.emit("pointerdown");
  h.emit("scroll");
  h.flush(240);
  h.flush(3000);
  assert.deepEqual(
    h.sections.map((s) => s.style.contentVisibility),
    ["visible", "visible", ""],
  );
  h.emit("pointerup");
  assert.deepEqual(
    h.sections.map((s) => s.style.contentVisibility),
    ["visible", "visible", ""],
  );
  h.emit("click");
  assert.deepEqual(
    h.sections.map((s) => s.style.contentVisibility),
    ["auto", "", ""],
  );
  assert.equal(h.listeners.size, 0);
  assert.equal(h.timers.size, 0);
  h.cleanup();
});

test("pointercancel releases the path, including during a long press", () => {
  const h = setup();
  h.event();
  h.emit("pointerdown");
  h.flush(3000);
  h.emit("pointercancel");
  assert.deepEqual(
    h.sections.map((s) => s.style.contentVisibility),
    ["auto", "", ""],
  );
  assert.equal(h.listeners.size, 0);
  assert.equal(h.timers.size, 0);
  h.cleanup();
});

test("blur and pagehide release a pointer whose up or cancel never arrived", () => {
  for (const end of ["blur", "pagehide"]) {
    const h = setup();
    h.event();
    h.emit("pointerdown");
    h.flush(3000);
    assert.deepEqual(
      h.sections.map((s) => s.style.contentVisibility),
      ["visible", "visible", ""],
    );
    h.emit(end);
    assert.deepEqual(
      h.sections.map((s) => s.style.contentVisibility),
      ["auto", "", ""],
    );
    assert.equal(h.listeners.size, 0);
    assert.equal(h.timers.size, 0);
    h.cleanup();
  }
});

test("a drag without a click releases after a bounded post-pointerup fallback", () => {
  const h = setup();
  h.event();
  h.emit("pointerdown");
  h.emit("pointerup");
  h.flush(240);
  assert.deepEqual(
    h.sections.map((s) => s.style.contentVisibility),
    ["visible", "visible", ""],
  );
  h.flush(600);
  assert.deepEqual(
    h.sections.map((s) => s.style.contentVisibility),
    ["auto", "", ""],
  );
  assert.equal(h.listeners.size, 0);
  assert.equal(h.timers.size, 0);
  h.cleanup();
});

test("unmount releases immediately during a press and preserves another owner's hold", () => {
  const h = setup();
  h.event();
  const releaseOther = holdFragmentPath(h.root, h.sections[1], h.environment);
  h.emit("pointerdown");
  h.cleanup();
  assert.deepEqual(
    h.sections.map((s) => s.style.contentVisibility),
    ["visible", "visible", ""],
  );
  releaseOther();
  assert.deepEqual(
    h.sections.map((s) => s.style.contentVisibility),
    ["auto", "", ""],
  );
  assert.equal(h.listeners.size, 0);
  assert.equal(h.timers.size, 0);
});

test("only an exact chronicle landing returns to its heading after a width change", () => {
  const listeners = new Map();
  const router = {
    subscribe(type, listener) {
      listeners.set(type, listener);
      return () => listeners.delete(type);
    },
  };
  const env = {
    innerWidth: 390,
    scrollY: 22401,
    getComputedStyle: () => ({ scrollMarginTop: "120px" }),
  };
  let top = 120;
  let scrolls = 0;
  let focuses = 0;
  const section = {
    getBoundingClientRect: () => ({ top }),
    scrollIntoView(options) {
      assert.deepEqual(options, { block: "start", behavior: "instant" });
      top = 120;
      scrolls++;
    },
    hasAttribute: () => false,
    addEventListener() {},
    removeEventListener() {},
    removeAttribute() {},
    focus(options) {
      assert.equal(options.preventScroll, true);
      focuses++;
    },
  };
  const body = {};
  const root = {
    ownerDocument: { activeElement: body, body },
    querySelector: (selector) => (selector === "#chronicle" ? section : null),
  };
  const cleanup = mountChronicleReturn(root, router, env);
  const location = (key, hash = "chronicle") => ({ hash, state: { __TSR_key: key } });
  const leave = (key) => listeners.get("onBeforeNavigate")({ fromLocation: location(key) });
  const arrive = (key, hash) => listeners.get("onRendered")({ toLocation: location(key, hash) });
  leave("landing");
  leave("adjusted");
  leave("same-width");
  arrive("same-width");
  top = -1380;
  leave("reading");
  env.innerWidth = 844;
  arrive("reading");
  arrive("other");
  arrive("landing", "posters");
  env.scrollY += 2;
  arrive("adjusted");
  assert.equal(scrolls, 0);
  env.scrollY = 22401;
  top = -2710;
  arrive("landing");
  arrive("landing");
  assert.equal(scrolls, 1);
  assert.equal(focuses, 1);
  cleanup();
  assert.equal(listeners.size, 0);
});

test("a late poster landing yields to new input, focus and a different entry", async () => {
  for (const mode of ["forward", "close", "wheel", "keydown", "pointerdown", "touchstart", "focusin", "pagehide", "replaced", "lost"]) {
    const environment = new EventTarget();
    const doc = { body: {}, activeElement: null };
    let frame;
    let top = 400;
    let sameEntry = true;
    const trigger = {
      ownerDocument: doc, isConnected: true,
      getBoundingClientRect: () => ({ top, height: 44 }),
      focus(options) {
        assert.equal(options.preventScroll, true);
        doc.activeElement = trigger;
      },
    };
    doc.activeElement = trigger;
    environment.scrollBy = (options) => {
      assert.equal(options.behavior, "instant");
      top -= options.top;
    };
    environment.requestAnimationFrame = (fn) => { frame = fn; };
    const pending = Promise.withResolvers();
    settleScreeningOpener(trigger, () => sameEntry, mode === "forward" ? undefined : pending.promise, environment);
    await Promise.resolve();
    if (mode !== "forward" && mode !== "close") environment.dispatchEvent(new Event(mode));
    pending.resolve(mode !== "lost");
    await Promise.resolve();
    top = 740;
    doc.activeElement = doc.body;
    if (mode === "replaced") sameEntry = false;
    frame?.();
    const returned = mode === "forward" || mode === "close";
    assert.equal(top, returned ? 400 : 740, mode);
    assert.equal(doc.activeElement === trigger, returned, mode);
  }
});

test("WebKit's early poster jump cannot replace the chronicle landing on a screening return", () => {
  for (const mode of ["landing", "reading", "new-scroll", "no-room", "other-entry", "other-focus"]) {
    const listeners = new Map();
    const router = {
      subscribe(type, fn) {
        listeners.set(type, fn);
        return () => listeners.delete(type);
      },
    };
    const env = {
      innerWidth: 390, innerHeight: 844, scrollY: 23158,
      location: { hash: "#chronicle" }, history: { state: { __TSR_key: "a" } },
      getComputedStyle: () => ({ scrollMarginTop: "120px" }),
    };
    const body = {};
    let open = false;
    let scrolls = 0;
    const section = {
      getBoundingClientRect: () => ({ top: 23278 - env.scrollY }),
      scrollIntoView(options) {
        assert.deepEqual(options, { block: "start", behavior: "instant" });
        env.scrollY = 23158;
        scrolls++;
      },
      hasAttribute: () => true,
    };
    const root = {
      ownerDocument: { body, activeElement: body, querySelector: () => open },
      querySelector: (s) => s === "#chronicle" ? section : null,
      addEventListener: (type, fn) => listeners.set(type, fn),
      removeEventListener: (type, fn) => { if (listeners.get(type) === fn) listeners.delete(type); },
    };
    const dispose = mountChronicleReturn(root, router, env);
    const a = { hash: "chronicle", state: { __TSR_key: "a" } };
    const b = { hash: "posters", state: { __TSR_key: "b" } };
    const copy = { hash: "posters", state: { __TSR_key: "dialog", dreamDialogEntry: "room" } };
    const leave = (fromLocation, toLocation) => listeners.get("onBeforeNavigate")({ fromLocation, toLocation });
    const arrive = (toLocation) => listeners.get("onRendered")({ toLocation });
    if (mode === "reading") env.scrollY += 600;
    listeners.get("click")?.({
      button: 0, target: { closest: (s) => s === 'a[href="#posters"]' ? {} : null },
    });
    // The native anchor has already scrolled when the router starts recording.
    env.scrollY = 1528;
    leave(a, b);
    arrive(b);
    if (mode !== "no-room") {
      leave(b, copy);
      arrive(copy);
      open = true;
      leave(copy, b);
      open = false;
      arrive(b);
    }
    leave(b, a);
    if (mode === "new-scroll") env.scrollY += 150;
    if (mode === "other-focus") root.ownerDocument.activeElement = {};
    arrive(mode === "other-entry" ? { ...a, state: { __TSR_key: "c" } } : a);
    assert.equal(scrolls, mode === "landing" ? 1 : 0, mode);
    dispose();
    assert.equal(listeners.size, 0);
  }
});

test("screening history transfers focus only between its visible keyed destinations", () => {
  for (const scenario of ["round-trip", "dialog-back", "other-key", "offscreen", "user-focus", "no-room"]) {
    const listeners = new Map();
    const router = {
      subscribe(event, fn) {
        listeners.set(event, fn);
        return () => listeners.delete(event);
      },
    };
    const body = {};
    let room = scenario !== "no-room";
    const doc = { body, activeElement: body, querySelector: () => room };
    let blur;
    const section = {
      contains: (el) => el === section,
      getBoundingClientRect: () => ({ top: 120 }),
      hasAttribute: () => Boolean(blur),
      addEventListener(type, fn) {
        blur = fn;
      },
      removeEventListener(type, fn) {
        assert.equal(fn, blur);
        blur = undefined;
      },
      removeAttribute() {},
      focus(options) {
        assert.equal(options.preventScroll, true);
        doc.activeElement = section;
      },
    };
    const trigger = {
      getBoundingClientRect: () => ({
        top: scenario === "offscreen" ? 60 : 226,
        bottom: 270,
        height: 44,
      }),
      focus(options) {
        assert.equal(options.preventScroll, true);
        blur?.();
        doc.activeElement = trigger;
      },
    };
    const nextButton = {};
    const elements = {
      "#chronicle": section,
      "#posters": { contains: (el) => el === nextButton },
      ".dream-screening-trigger:enabled": trigger,
      ".dream-chapter-nav": { getBoundingClientRect: () => ({ bottom: 106 }) },
    };
    const root = { ownerDocument: doc, querySelector: (selector) => elements[selector] };
    const env = {
      innerWidth: 844,
      innerHeight: 390,
      scrollY: 19571,
      getComputedStyle: () => ({ scrollMarginTop: "120px" }),
    };
    const dispose = mountChronicleReturn(root, router, env);
    const a = { hash: "chronicle", state: { __TSR_key: "a" } };
    const b = { hash: "posters", state: { __TSR_key: "b" } };
    const leave = (fromLocation, toLocation) =>
      listeners.get("onBeforeNavigate")({ fromLocation, toLocation });
    const arrive = (toLocation) => listeners.get("onRendered")({ toLocation });
    leave(a, b);
    arrive(b);
    if (scenario === "dialog-back") {
      const copy = { hash: "posters", state: { __TSR_key: "copy", dreamDialogEntry: "room" } };
      leave(b, copy);
      arrive(copy);
      leave(copy, b);
      room = false;
      doc.activeElement = trigger;
      arrive(b);
      assert.equal(doc.activeElement, trigger);
    }
    if (scenario === "round-trip") doc.activeElement = { name: "close" };
    leave(b, a);
    room = false;
    if (scenario === "round-trip") doc.activeElement = trigger;
    arrive(a);
    assert.equal(doc.activeElement, scenario === "no-room" ? body : section);
    const target = scenario === "other-key" ? { ...b, state: { __TSR_key: "c" } } : b;
    leave(a, target);
    if (scenario === "user-focus") doc.activeElement = nextButton;
    const before = doc.activeElement;
    arrive(target);
    assert.equal(doc.activeElement, ["round-trip", "dialog-back"].includes(scenario) ? trigger : before);
    if (scenario === "round-trip") {
      doc.activeElement = nextButton;
      leave(b, a);
      arrive(a);
      assert.equal(doc.activeElement, section);
    }
    dispose();
    assert.equal(blur, undefined);
    assert.equal(listeners.size, 0);
  }
});
