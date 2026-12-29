import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { createRealmArchiveMotion } from "./build-realm-archive-motion.mjs";

const master = readFileSync(
  new URL("../archives/saga-form-archive-standalone.html", import.meta.url),
  "utf8",
);
const keydownListener = master.match(
  / {2}document\.addEventListener\('keydown', event => \{[\s\S]*?\n {2}\}\);/,
)?.[0];
const lightboxKeydown = master.match(
  / {2}lightbox\.addEventListener\('keydown', event => \{[\s\S]*?\n {2}\}\);/,
)?.[0];
assert.ok(keydownListener, "archive keyboard listener exists");

test("the generated Realm controller keeps the same modal keyboard guard", () => {
  assert.ok(createRealmArchiveMotion(master).includes(keydownListener));
});

function keyboardHarness({ lightboxOpen = false, sheetIsOpen = false, deferTimers = false } = {}) {
  const calls = [];
  const timers = [];
  let listener;
  const context = vm.createContext({
    document: {
      addEventListener(_name, callback) {
        listener = callback;
      },
      activeElement: null,
    },
    lightbox: { hasAttribute: () => lightboxOpen },
    sheetOpen: sheetIsOpen,
    closeSelectorSheet: () => {
      calls.push("close-sheet");
      context.sheetOpen = false;
    },
    openSelectorSheet: () => {
      calls.push("open-sheet");
      context.sheetOpen = true;
    },
    selector: { querySelectorAll: () => [] },
    searchInput: { focus: () => calls.push("focus-search") },
    reducedMotion: { matches: true },
    window: {
      matchMedia: () => ({ matches: true }),
      setTimeout: (callback) => (deferTimers ? timers.push(callback) : callback()),
    },
    HTMLInputElement: class {},
    HTMLTextAreaElement: class {},
    HTMLSelectElement: class {},
  });
  vm.runInContext(keydownListener, context);
  return {
    calls,
    runTimers: () => timers.splice(0).forEach((callback) => callback()),
    press(key, properties = {}) {
      let prevented = false;
      listener({
        key,
        ...properties,
        target: {},
        preventDefault: () => {
          prevented = true;
        },
      });
      return prevented;
    },
  };
}

test("an enlarged archive image owns search, Tab, and Escape keys", () => {
  for (const sheetIsOpen of [false, true]) {
    const harness = keyboardHarness({ lightboxOpen: true, sheetIsOpen });
    for (const key of ["/", "Tab", "Escape"]) {
      assert.equal(harness.press(key), false, `${key} stays with the visible modal`);
    }
    assert.deepEqual(harness.calls, []);
  }
});

test("the image lightbox wraps focus around its current Tab stops", () => {
  assert.ok(lightboxKeydown, "the lightbox handles Tab at its boundaries");
  assert.ok(createRealmArchiveMotion(master).includes(lightboxKeydown));

  const document = { activeElement: null };
  const button = (hidden) => ({
    hidden,
    tabIndex: 0,
    focus() {
      document.activeElement = this;
    },
  });
  const close = button(false);
  const retry = button(true);
  let onKeyDown;
  vm.runInNewContext(lightboxKeydown, {
    document,
    lightbox: {
      addEventListener(_name, handler) {
        onKeyDown = handler;
      },
      querySelectorAll: () => [close, retry],
    },
  });
  const press = (properties = {}) => {
    const event = {
      key: "Tab",
      defaultPrevented: false,
      preventDefault() {
        this.defaultPrevented = true;
      },
      ...properties,
    };
    onKeyDown(event);
    return event.defaultPrevented;
  };

  close.focus();
  assert.equal(press(), true, "Tab stays on Close while it is the only control");
  assert.equal(press({ shiftKey: true }), true, "Shift+Tab stays on Close too");
  assert.equal(document.activeElement, close);

  retry.hidden = false;
  assert.equal(press(), false, "native Tab can reach the visible retry");
  assert.equal(press({ shiftKey: true }), true, "Shift+Tab wraps from Close to Retry");
  assert.equal(document.activeElement, retry);
  assert.equal(press({ shiftKey: true }), false, "native Shift+Tab can return to Close");
  assert.equal(press(), true, "Tab wraps from Retry to Close");
  assert.equal(document.activeElement, close);

  retry.hidden = true;
  assert.equal(press({ shiftKey: true }), true, "a recovered image removes Retry from the cycle");
  assert.equal(document.activeElement, close);
  assert.equal(press({ isComposing: true }), false);
  assert.equal(press({ keyCode: 229 }), false);
});

test("search and selector Escape keep working when no image modal is open", () => {
  const search = keyboardHarness();
  assert.equal(search.press("/"), true);
  assert.deepEqual(search.calls, ["open-sheet", "focus-search"]);

  const sheet = keyboardHarness({ sheetIsOpen: true });
  assert.equal(sheet.press("Escape"), true);
  assert.deepEqual(sheet.calls, ["close-sheet"]);
});

test("IME confirmation and cancellation stay with the composing input", () => {
  for (const properties of [{ isComposing: true }, { keyCode: 229 }]) {
    const harness = keyboardHarness({ sheetIsOpen: true });
    for (const key of ["/", "Enter", "Escape"]) {
      assert.equal(harness.press(key, properties), false);
    }
    assert.deepEqual(harness.calls, []);
  }
});

test("closing keyboard search cancels its pending mobile focus", () => {
  const harness = keyboardHarness({ deferTimers: true });
  harness.press("/");
  harness.press("Escape");
  harness.runTimers();
  assert.deepEqual(harness.calls, ["open-sheet", "close-sheet"]);
});
