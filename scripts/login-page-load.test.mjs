import assert from "node:assert/strict";
import test from "node:test";
import { loadWhileDocumentActive } from "../src/lib/load-while-document-active.ts";

function setup(withNavigation = true) {
  const registrations = [];
  class PageEvents extends EventTarget {
    addEventListener(type, listener, options) {
      if (options?.signal) registrations.push([type, options.signal]);
      super.addEventListener(type, listener, options);
    }
  }
  const page = new PageEvents();
  if (withNavigation) page.navigation = new PageEvents();
  const attempts = [];
  const operation = loadWhileDocumentActive(page, (isLeaving) => new Promise((resolve, reject) => {
    attempts.push({ isLeaving, resolve, reject });
  }));
  const assertReleased = () => {
    assert.equal(new Set(registrations.map(([, signal]) => signal)).size, 1);
    assert.equal(new Set(registrations.map(([type]) => type)).size, registrations.length);
    assert.ok(registrations.every(([, signal]) => signal.aborted));
  };
  return { page, operation, attempts, assertReleased };
}

test("a later beforeunload listener's cancellation leaves the login page active", async () => {
  const { page, operation, attempts, assertReleased } = setup();
  const activeError = new Error("active route unavailable");
  page.addEventListener("beforeunload", (event) => event.preventDefault());
  page.dispatchEvent(new Event("beforeunload", { cancelable: true }));
  assert.equal(attempts[0].isLeaving(), false);
  attempts[0].reject(activeError);
  await assert.rejects(operation, (error) => error === activeError);
  assertReleased();
});

test("a legacy beforeunload confirmation does not suspend the active page", async () => {
  const { page, operation, attempts, assertReleased } = setup();
  const departure = new Event("beforeunload", { cancelable: true });
  Object.defineProperty(departure, "returnValue", { value: "", writable: true });
  page.addEventListener("beforeunload", (event) => { event.returnValue = "confirm"; });
  page.dispatchEvent(departure);
  assert.equal(attempts[0].isLeaving(), false);
  attempts[0].resolve("ready");
  assert.equal(await operation, "ready");
  assertReleased();
});

for (const recovery of ["pageshow", "navigateerror", "keydown", "pointerdown"]) {
  test(`a suspended login resumes on ${recovery} without accumulating listeners`, async () => {
    const { page, operation, attempts, assertReleased } = setup(recovery === "navigateerror");
    for (let index = 0; index < 2; index++) {
      page.dispatchEvent(new Event("beforeunload", { cancelable: true }));
      assert.equal(attempts[index].isLeaving(), true);
      attempts[index].reject(new Error("departed document"));
      await Promise.resolve();
      const event = new Event(recovery);
      if (recovery === "pageshow") Object.defineProperty(event, "persisted", { value: true });
      (recovery === "navigateerror" ? page.navigation : page).dispatchEvent(event);
      await Promise.resolve();
      assert.equal(attempts.length, index + 2);
      assert.equal(attempts.at(-1).isLeaving(), false);
    }
    attempts.at(-1).resolve("ready");
    assert.equal(await operation, "ready");
    assertReleased();
  });
}
