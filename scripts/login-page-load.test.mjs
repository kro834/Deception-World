import assert from "node:assert/strict";
import test from "node:test";
import { importWithRetry } from "../src/lib/chunk-retry.js";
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

for (const input of ["keydown", "pointerdown"]) {
  test(`a cancelled departure followed by ${input} during retry backoff needs no second input`, async () => {
    const page = new EventTarget(); // No Navigation API to emit navigateerror.
    let retry;
    let loads = 0;
    const operation = loadWhileDocumentActive(page, (isLeaving) =>
      importWithRetry(async () => {
        if (++loads === 1) throw new Error("interrupted import");
        return "ready";
      }, {
        attempts: 2,
        timeoutMs: 0,
        setTimer: (callback) => { retry = callback; },
        isCancelled: isLeaving,
      }),
    );
    page.dispatchEvent(new Event("beforeunload", { cancelable: true }));
    await Promise.resolve();
    assert.equal(typeof retry, "function");
    page.dispatchEvent(new Event(input));
    assert.equal(loads, 1, "keep the original backoff");
    retry();
    assert.equal(loads, 2, "the next import should see the current document as active");
    assert.equal(await operation, "ready");
  });
}

test("a fresh departure still suspends a retry after the reader resumed the page", async () => {
  const { page, operation, attempts, assertReleased } = setup(false);
  page.dispatchEvent(new Event("beforeunload", { cancelable: true }));
  page.dispatchEvent(new Event("pointerdown"));
  page.dispatchEvent(new Event("beforeunload", { cancelable: true }));
  attempts[0].reject(new Error("leaving again"));
  await Promise.resolve();
  assert.equal(attempts.length, 1);
  const restored = new Event("pageshow");
  Object.defineProperty(restored, "persisted", { value: true });
  page.dispatchEvent(restored);
  await Promise.resolve();
  assert.equal(attempts.length, 2);
  attempts[1].resolve("ready");
  assert.equal(await operation, "ready");
  assertReleased();
});

// lazyRouteComponent keys its one automatic reload by the thrown message.
// The failed URL still needs a unique retry *inside* the current document.
const chromeFailure = (url) => `Failed to fetch dynamically imported module: ${url}`;
const firefoxFailure = (url) => `error loading dynamically imported module: ${url}`;
const webkitFailure = () => "Importing a module script failed.";

async function failedPage(format, online, source = "https://example.test/assets/library-page-Svz3dA35.js") {
  const page = Object.assign(new EventTarget(), { navigator: { onLine: online } });
  let retried;
  let reason;
  const attemptErrors = [];
  await assert.rejects(loadWhileDocumentActive(page, (isLeaving) => importWithRetry(
    async () => { throw new TypeError(format(source)); },
    {
      attempts: 2,
      timeoutMs: 0,
      base: "https://example.test/assets/",
      isCancelled: isLeaving,
      importUrl: async (url) => {
        retried = url;
        throw new TypeError(format(url));
      },
      setTimer: (fn) => queueMicrotask(fn),
      onError: (error) => attemptErrors.push(error),
    },
  )), (error) => {
    reason = error;
    return true;
  });
  assert.equal(attemptErrors.length, 2, "one in-document retry before the route error");
  if (format !== webkitFailure) {
    assert.equal(retried.split("?")[0], source);
    assert.match(retried, /\?retry=1-[a-z0-9]+$/);
    assert.equal(attemptErrors[1].message, format(retried), "preserve the URL on the original error");
  }
  return { reason, source, original: attemptErrors[1] };
}

for (const format of [chromeFailure, firefoxFailure, webkitFailure]) {
  test(`a stable missing-module message limits the router reload across documents: ${format.name}`, async () => {
    const { reason, source, original } = await failedPage(format, true);
    assert.equal(reason.message, format(source));
    if (format === webkitFailure) assert.equal(reason, original);
    else {
      assert.equal(reason.cause, original);
      const next = source.replace("Svz3dA35", "newDeploy");
      const other = await failedPage(format, true, next);
      assert.equal(other.reason.message, format(next), "a different deployment must get its own chance");
    }
  });

  test(`an offline document keeps its recovery controls instead of arming auto reload: ${format.name}`, async () => {
    const { reason, original } = await failedPage(format, false);
    assert.doesNotMatch(reason.message, /^(?:Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed)/);
    assert.equal(reason.cause, original);
  });
}

test("other errors and query parameters still reach the route unchanged", async () => {
  for (const message of [
    "A render failed at library.js?retry=1-abc",
    chromeFailure("https://example.test/assets/login.js?version=2"),
    chromeFailure("https://example.test/assets/login.js?retry=manual"),
  ]) {
    const problem = new Error(message);
    await assert.rejects(loadWhileDocumentActive(new EventTarget(), () => Promise.reject(problem)), (actual) => actual === problem);
  }
});
