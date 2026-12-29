import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import { EARLY_PRESS_SCRIPT } from "../src/lib/early-press.js";

/* A page whose buttons are only markup until `hydrate` runs. The script is the
   string the head carries, run as the browser runs it. */
function page({ path = "/riders/saga" } = {}) {
  const listeners = new Map();
  const target = () => ({
    addEventListener(type, listener) {
      if (!listeners.has(this)) listeners.set(this, new Map());
      const list = listeners.get(this).get(type) ?? [];
      listeners.get(this).set(type, [...list, listener]);
    },
    removeEventListener(type, listener) {
      const list = listeners.get(this)?.get(type) ?? [];
      listeners.get(this)?.set(
        type,
        list.filter((entry) => entry !== listener),
      );
    },
  });
  const fire = (on, event) => {
    for (const listener of [...(listeners.get(on)?.get(event.type) ?? [])]) listener(event);
  };
  let now = 0;
  let timers = [];
  const main = { tagName: "MAIN" };
  const window = {
    ...target(),
    location: { href: `https://example.test${path}` },
    performance: { now: () => now },
    setTimeout(run, delay = 0) {
      const id = timers.length + 1;
      timers.push({ id, run, at: now + delay });
      return id;
    },
    clearTimeout(id) {
      timers = timers.map((timer) => (timer.id === id ? { ...timer, run: null } : timer));
    },
    MouseEvent: class {
      constructor(type, init) {
        Object.assign(this, { type, isTrusted: false }, init);
      }
    },
  };
  window.document = { ...target(), hidden: false, querySelector: () => main };
  const pressed = [];
  const button = (over = {}) => ({
    isConnected: true,
    disabled: false,
    form: null,
    inside: [],
    closest(selector) {
      if (selector === "button") return this;
      return this.inside.some((name) => selector.includes(name)) ? this : null;
    },
    dispatchEvent(event) {
      pressed.push({ button: this, event });
    },
    ...over,
  });
  runInNewContext(EARLY_PRESS_SCRIPT, { window });
  return {
    window,
    pressed,
    button,
    own(...elements) {
      for (const element of elements) element.__reactProps$test = {};
    },
    start() {
      fire(window.document, { type: "deception-world:startup-ready" });
    },
    hydrate(...elements) {
      this.own(main, ...elements);
      this.start();
    },
    press(on, over = {}) {
      const event = {
        type: "click",
        target: on,
        isTrusted: true,
        button: 0,
        detail: 1,
        clientX: 12,
        clientY: 34,
        defaultPrevented: false,
        ...over,
      };
      fire(window, event);
      return event;
    },
    fire: (event) => fire(window, { type: event }),
    setHidden(hidden) {
      window.document.hidden = hidden;
      fire(window.document, { type: "visibilitychange" });
    },
    pass(ms) {
      for (const end = now + ms; now < end; ) {
        now += 10;
        for (const timer of timers.filter(({ run, at }) => run && at <= now)) {
          const { run } = timers.find(({ id }) => id === timer.id);
          timers = timers.map((item) => (item.id === timer.id ? { ...item, run: null } : item));
          run?.();
        }
      }
    },
    waiting: () => timers.filter(({ run }) => run).length,
    listening: () => [...listeners.values()].flatMap((types) => [...types.values()].flat()).length,
  };
}

test("a press before React is there is made again, once, on the same button", () => {
  const p = page();
  const tab = p.button();
  p.press(tab, { detail: 0 });
  p.pass(3000);
  assert.deepEqual(p.pressed, [], "nothing while the app is loading");
  p.hydrate(tab);
  p.pass(200);
  assert.equal(p.pressed.length, 1);
  assert.equal(p.pressed[0].button, tab);
  const { type, bubbles, cancelable, detail, clientX, clientY } = p.pressed[0].event;
  assert.deepEqual(
    { type, bubbles, cancelable, detail, clientX, clientY },
    { type: "click", bubbles: true, cancelable: true, detail: 0, clientX: 12, clientY: 34 },
    "a keyboard press stays one (detail 0)",
  );
  p.pass(5000);
  assert.equal(p.pressed.length, 1);
  assert.equal(p.waiting(), 0);
});

test("only the last press counts", () => {
  const p = page();
  const [first, second] = [p.button(), p.button()];
  p.press(first);
  p.pass(400);
  p.press(second);
  p.pass(20);
  p.hydrate(first, second);
  p.pass(400);
  assert.deepEqual(
    p.pressed.map((item) => item.button),
    [second],
  );
});

test("the reader who moved on is left alone", () => {
  const ends = {
    "a wheel": (p) => p.fire("wheel"),
    "a swipe": (p) => p.fire("touchmove"),
    "a key": (p) => p.fire("keydown"),
    "Back": (p) => p.fire("popstate"),
    "leaving": (p) => p.fire("pagehide"),
    "a press elsewhere": (p) => p.press({ closest: () => null }),
    "another URL": (p) => (p.window.location.href += "#form-records"),
    "a hidden page": (p) => (p.window.document.hidden = true),
    "15 seconds": (p) => p.pass(15_100),
    "a replaced button": (p, tab) => (tab.isConnected = false),
    "a button that came back disabled": (p, tab) => (tab.disabled = true),
    "a cover over the page": (p, tab) => tab.inside.push("[inert]"),
  };
  for (const [name, end] of Object.entries(ends)) {
    const p = page();
    const tab = p.button();
    p.press(tab);
    p.pass(300);
    end(p, tab);
    p.hydrate(tab);
    p.pass(500);
    assert.deepEqual(p.pressed, [], name);
    assert.equal(p.waiting(), 0, name);
  }
});

test("leaving and returning between readiness checks drops the early press", () => {
  for (const beforeHide of [0, 300]) {
    const p = page();
    const tab = p.button();
    p.press(tab);
    p.pass(beforeHide);
    p.setHidden(true);
    p.setHidden(false);
    p.hydrate(tab);
    p.pass(500);
    assert.equal(p.pressed.length, 0, `press held for ${beforeHide} ms before hiding`);
    assert.equal(p.waiting(), 0);
  }
});

test("presses that are answered without it are not repeated", () => {
  const cases = {
    "a form's button": (p) => p.press(p.button({ form: {} })),
    "the recovery notice": (p) => p.press(p.button({ inside: ["#startup-recovery"] })),
    "a busy control": (p) => p.press(p.button({ inside: ['[aria-disabled="true"]'] })),
    "a modified click": (p) => p.press(p.button(), { metaKey: true }),
    "another mouse button": (p) => p.press(p.button(), { button: 2 }),
    "a script's click": (p) => p.press(p.button(), { isTrusted: false }),
    // The menu button and the World's annex keep their own presses.
    "a press another script keeps": (p) => {
      const event = p.press(p.button());
      event.defaultPrevented = true;
    },
    // React hydrates the pressed part by itself while the event is dispatched.
    "a press React answered": (p) => {
      const tab = p.button();
      p.press(tab);
      p.own(tab);
    },
  };
  for (const [name, run] of Object.entries(cases)) {
    const p = page();
    run(p);
    p.pass(200);
    p.hydrate();
    p.pass(500);
    assert.deepEqual(p.pressed, [], name);
    assert.equal(p.waiting(), 0, name);
  }
});

test("a part that loads after the rest still answers, then the script leaves", () => {
  const p = page({ path: "/" });
  const late = p.button();
  p.start();
  p.press(late);
  p.pass(900);
  assert.deepEqual(p.pressed, []);
  p.own(late);
  p.pass(200);
  assert.equal(p.pressed.length, 1);
  p.hydrate();
  p.press(late);
  p.pass(200);
  assert.equal(p.pressed.length, 1);
  assert.equal(p.listening(), 0, "nothing listens once the page is React's");
});

test("the script is in the server's head, after the menu's own", () => {
  const root = readFileSync(new URL("../src/routes/__root.tsx", import.meta.url), "utf8");
  const [, head] = /import\.meta\.env\.SSR\s*\? \[([\s\S]*?)\n\s*\]/.exec(root);
  const at = (script) => head.indexOf(`{ children: ${script} }`);
  assert.ok(at("SIDE_MENU_EARLY_INPUT_SCRIPT") >= 0);
  assert.ok(at("EARLY_PRESS_SCRIPT") > at("SIDE_MENU_EARLY_INPUT_SCRIPT"));
  assert.doesNotMatch(EARLY_PRESS_SCRIPT, /<\/script/i);
});
