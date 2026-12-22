import assert from "node:assert/strict";
import test from "node:test";
import { createWordPortalController } from "../src/lib/word-portal-controller.ts";

// A sentence in a deferred section can be readable before React ever owns
// its refs. Leaving during that interval will not run a ref cleanup.
test("unread server terms leave with the old route while mounted terms keep one listener", (t) => {
  const makeTerm = () =>
    Object.assign(new EventTarget(), { isConnected: true, closest: () => null });
  const unread = makeTerm();
  const shared = makeTerm();
  const next = makeTerm();
  const visits = [];
  let links = [unread, shared];
  let scans = 0;
  let frame = 0;
  const frames = new Map();
  const subscribers = new Set();
  const resolved = () => subscribers.forEach((listener) => listener("/world/ep/06"));
  const focus = (link) => link.dispatchEvent(new Event("focus"));
  const fixtures = {
    document: {
      documentElement: { dataset: {} },
      querySelectorAll(selector) {
        assert.equal(selector, "a.wp-term");
        scans++;
        return links;
      },
    },
    window: Object.assign(new EventTarget(), {
      clearTimeout,
      requestAnimationFrame(fn) {
        frames.set(frame, fn);
        return frame++;
      },
      cancelAnimationFrame(id) {
        frames.delete(id);
      },
    }),
  };
  for (const [key, value] of Object.entries(fixtures)) {
    const before = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, configurable: true });
    t.after(() => {
      if (before) Object.defineProperty(globalThis, key, before);
      else delete globalThis[key];
    });
  }
  const layer = { classList: { remove() {} }, dataset: {} };
  const controller = createWordPortalController({
    layer: { ...layer, querySelector: () => layer },
    onIntent: (link) => visits.push(link),
    onShow() {},
    subscribeResolved(listener) {
      subscribers.add(listener);
      return () => subscribers.delete(listener);
    },
  });
  controller.attach(shared);
  focus(unread);
  assert.equal(visits[0], unread, "a server-only term can still be used before hydration");
  resolved();
  resolved();
  assert.equal(frames.size, 1);
  unread.isConnected = false;
  links = [shared, next];
  for (const fn of frames.values()) fn();
  frames.clear();
  assert.equal(scans, 2);
  focus(unread);
  focus(shared);
  focus(next);
  assert.equal(visits.length, 3);
  assert.equal(visits[1], shared);
  assert.equal(visits[2], next);

  controller.detach(shared);
  focus(shared);
  assert.equal(visits.length, 3, "React ref cleanup still detaches immediately");
  resolved();
  assert.equal(frames.size, 1);
  controller.destroy();
  resolved();
  assert.equal(subscribers.size, 0);
  assert.equal(frames.size, 0, "a queued scan cannot reattach listeners after destruction");
  focus(next);
  assert.equal(visits.length, 3);
});
