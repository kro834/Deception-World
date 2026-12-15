import assert from "node:assert/strict";
import test from "node:test";
import {
  startDeskStage,
  startLamplightOverlay,
} from "../src/lib/dream-gpu/dream-gpu-engine.js";

for (const [name, start] of [
  ["overlay", startLamplightOverlay],
  ["programme desk", (canvas, options) => startDeskStage(canvas, {}, options)],
]) {
  test(`a retired ${name} releases its pending device without touching the replacement's canvas`, async (t) => {
    const deviceRequest = Promise.withResolvers();
    const started = Promise.withResolvers();
    const destroy = t.mock.fn();
    const gpu = {
      requestAdapter: async () => ({
        requestDevice() {
          started.resolve();
          return deviceRequest.promise;
        },
      }),
    };
    const original = Object.getOwnPropertyDescriptor(globalThis, "navigator");
    Object.defineProperty(globalThis, "navigator", { configurable: true, value: { gpu } });
    t.after(() => {
      if (original) Object.defineProperty(globalThis, "navigator", original);
      else delete globalThis.navigator;
    });

    const controller = new AbortController();
    const canvas = {
      getContext: t.mock.fn(() => assert.fail("the retired renderer touched the canvas")),
    };
    const onFail = t.mock.fn();
    const boot = start(canvas, { signal: controller.signal, onFail, onLost: onFail });
    await started.promise;
    controller.abort();
    deviceRequest.resolve({ queue: { drawElementImageToTexture() {} }, destroy });
    await boot;
    assert.equal(canvas.getContext.mock.callCount(), 0);
    assert.equal(destroy.mock.callCount(), 1);
    assert.equal(onFail.mock.callCount(), 0);
  });
}
