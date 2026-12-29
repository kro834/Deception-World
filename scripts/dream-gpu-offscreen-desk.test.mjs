import assert from "node:assert/strict";
import { getEventListeners } from "node:events";
import test from "node:test";
import { startDeskStage, startLamplightOverlay } from "../src/lib/dream-gpu/dream-gpu-engine.js";

// Run the actual render callbacks; only the browser IO, paint and GPU surfaces are doubles.
for (const [hasIO, fault] of [
  [true, null],
  [false, null],
  [true, "initial paint"],
  [true, "resume"],
  [true, "resize"],
  [true, "paint retry"],
  [true, "paint timeout"],
]) {
  const timeout = fault === "paint timeout";
  test(
    fault
      ? `programme desk releases its resources after ${fault} fails`
      : "programme-desk geometry, " + (hasIO ? "near / far / near" : "observer unavailable"),
    async (t) => {
      let stopDesk;
      let stopOverlay;
      const dispose = () => {
        stopDesk?.();
        stopDesk = null;
        stopOverlay?.();
        stopOverlay = null;
      };
      t.after(dispose);
      const setGlobal = (key, value) => {
        const original = Object.getOwnPropertyDescriptor(globalThis, key);
        Object.defineProperty(globalThis, key, { configurable: true, value });
        t.after(() =>
          original ? Object.defineProperty(globalThis, key, original) : delete globalThis[key],
        );
      };
      const noop = () => {};
      const frames = new Map();
      let serial = 0;
      setGlobal("requestAnimationFrame", (fn) => {
        frames.set(++serial, fn);
        return serial;
      });
      setGlobal("cancelAnimationFrame", (id) => frames.delete(id));
      const intervals = new Map();
      setGlobal("setInterval", (fn, delay) => {
        intervals.set(++serial, { fn, delay });
        return serial;
      });
      setGlobal("clearInterval", (id) => intervals.delete(id));
      const tick = (at) => {
        const pending = [...frames.values()];
        frames.clear();
        for (const fn of pending) fn(at);
      };
      const observations = [];
      class Observer {
        constructor(callback, options = {}) {
          Object.assign(this, { callback, options, targets: new Set() });
          observations.push(this);
        }
        observe(el, options = this.options) {
          this.options = options;
          this.targets.add(el);
        }
        unobserve(el) {
          this.targets.delete(el);
        }
        disconnect() {
          this.targets.clear();
        }
      }
      setGlobal("IntersectionObserver", hasIO ? Observer : undefined);
      setGlobal("MutationObserver", Observer);
      setGlobal("ResizeObserver", Observer);
      const pass = { setPipeline: noop, setBindGroup: noop, draw: noop, end: noop };
      const texture = (width, height) => ({ width, height, createView: noop, destroy: noop });
      const destroyBuffer = t.mock.fn();
      const destroyTexture = t.mock.fn();
      let submits = 0;
      let captures = 0;
      const destroy = t.mock.fn();
      const device = {
        queue: {
          writeBuffer: noop,
          submit() {
            submits++;
          },
          drawElementImageToTexture() {
            captures++;
          },
        },
        createShaderModule: noop,
        createSampler: noop,
        createBindGroup: noop,
        createBuffer: () => ({ destroy: destroyBuffer }),
        createTexture: ({ size }) => ({ ...texture(...size), destroy: destroyTexture }),
        createRenderPipeline: () => ({ getBindGroupLayout: noop }),
        createCommandEncoder: () => ({ beginRenderPass: () => pass, finish: noop }),
        destroy,
      };
      const gpuInit = Promise.withResolvers();
      if (hasIO) gpuInit.resolve(device);
      setGlobal("navigator", {
        gpu: {
          requestAdapter: async () => ({ requestDevice: () => gpuInit.promise }),
          getPreferredCanvasFormat: () => "rgba8unorm",
        },
      });
      setGlobal("GPUBufferUsage", { UNIFORM: 1, COPY_DST: 2 });
      setGlobal("GPUTextureUsage", {
        TEXTURE_BINDING: 1,
        COPY_DST: 2,
        COPY_SRC: 4,
        RENDER_ATTACHMENT: 8,
      });
      const reducedMotion = Object.assign(new EventTarget(), { matches: false });
      setGlobal("matchMedia", (query) =>
        query === "(prefers-reduced-motion: reduce)" ? reducedMotion : { matches: false },
      );
      setGlobal("innerWidth", 1280);
      setGlobal("innerHeight", 800);
      setGlobal("scrollY", 0);
      setGlobal("devicePixelRatio", 1);
      setGlobal("addEventListener", noop);
      setGlobal("removeEventListener", noop);
      let top = 2600;
      let deskBounds = 0;
      let updates = 0;
      let paintRequests = 0;
      let paintError;
      const unconfigure = t.mock.fn();
      const bounds = () => ({ top, bottom: top + 300, left: 0, width: 700, height: 300 });
      const canvas = Object.assign(new EventTarget(), {
        isConnected: true,
        clientWidth: 700,
        clientHeight: 300,
        getContext: () => ({
          configure: noop,
          unconfigure,
          getCurrentTexture: () => texture(700, 300),
        }),
        getBoundingClientRect: bounds,
        updateElementGeometry() {
          updates++;
        },
        requestPaint() {
          paintRequests++;
          if (paintError) throw paintError;
        },
      });
      const desk = {
        isConnected: true,
        offsetWidth: 700,
        offsetHeight: 300,
        getBoundingClientRect: bounds,
        closest: () => canvas,
        querySelectorAll: () => [],
      };
      const root = { dataset: {} };
      let deskQueries = 0;
      const doc = Object.assign(new EventTarget(), {
        body: {},
        hidden: false,
        documentElement: root,
        querySelector(selector) {
          if (selector !== ".dream-programme-desk") return null;
          deskQueries++;
          return desk;
        },
      });
      const change = (attribute, key, value) => {
        if (value == null) delete root.dataset[key];
        else root.dataset[key] = value;
        for (const observer of observations) {
          if (observer.targets.has(root) && observer.options.attributeFilter?.includes(attribute))
            observer.callback([{ type: "attributes", target: root, attributeName: attribute }]);
        }
      };
      setGlobal("document", doc);
      if (fault) {
        const error = new Error(timeout ? "no paint" : "requestPaint failed");
        const failures = [];
        const owner = new AbortController();
        if (fault === "initial paint") paintError = error;
        if (fault === "resume") change("data-dream-reading-open", "dreamReadingOpen", "true");
        let thrown;
        try {
          stopDesk = await startDeskStage(canvas, desk, {
            signal: owner.signal,
            onFail: (failure) => failures.push(failure),
          });
          if (!timeout) paintError = error;
          if (fault === "resume") change("data-dream-reading-open", "dreamReadingOpen");
          if (fault === "resize") {
            canvas.dispatchEvent(new Event("paint"));
            const size = observations.find(
              (observer) => observer.targets.has(canvas) && !observer.options.rootMargin,
            );
            size.callback();
          }
          if (fault === "paint retry" || timeout) tick(1000);
          if (timeout) tick(4000);
        } catch (failure) {
          thrown = failure;
        }

        assert.deepEqual(
          {
            frames: frames.size,
            intervals: intervals.size,
            observers: observations.filter((observer) => observer.targets.size).length,
            visibilityListeners: getEventListeners(doc, "visibilitychange").length,
            motionListeners: getEventListeners(reducedMotion, "change").length,
            paintListeners: getEventListeners(canvas, "paint").length,
            abortListeners: getEventListeners(owner.signal, "abort").length,
            unconfigured: unconfigure.mock.callCount(),
            buffersDestroyed: destroyBuffer.mock.callCount(),
            texturesDestroyed: destroyTexture.mock.callCount(),
            destroyed: destroy.mock.callCount(),
            notified: failures,
            thrown,
          },
          {
            frames: 0,
            intervals: 0,
            observers: 0,
            visibilityListeners: 0,
            motionListeners: 0,
            paintListeners: 0,
            abortListeners: 0,
            unconfigured: 1,
            buffersDestroyed: 4,
            texturesDestroyed: fault === "resize" ? 5 : 0,
            destroyed: 1,
            notified: [error],
            thrown: undefined,
          },
        );
        const requestsAtFailure = paintRequests;
        owner.abort();
        stopDesk?.();
        canvas.dispatchEvent(new Event("paint"));
        doc.dispatchEvent(new Event("visibilitychange"));
        tick(2000);
        assert.equal(paintRequests, requestsAtFailure);
        assert.deepEqual(failures, [error]);
        assert.equal(destroy.mock.callCount(), 1);

        paintError = undefined;
        stopDesk = await startDeskStage(canvas, desk, { onFail: (failure) => failures.push(failure) });
        canvas.dispatchEvent(new Event("paint"));
        top = 100;
        tick(2016);
        assert.equal(submits, 1, "a replacement desk can draw on the same canvas");
        stopDesk();
        assert.equal(destroy.mock.callCount(), 2);
        assert.deepEqual(failures, [error]);
        return;
      }
      const initOverlay = startLamplightOverlay(canvas, {
        getDeskRect() {
          deskBounds++;
          return bounds();
        },
      });
      const failures = [];
      const deskOwner = new AbortController();
      const initDesk = startDeskStage(canvas, desk, {
        signal: deskOwner.signal,
        onFail: (error) => failures.push(error),
      });
      if (!hasIO) {
        change("data-dream-reading-open", "dreamReadingOpen", "true");
        doc.hidden = true;
        gpuInit.resolve(device);
      }
      [stopOverlay, stopDesk] = await Promise.all([initOverlay, initDesk]);
      if (!hasIO) {
        assert.equal(intervals.size, 0, "mounting in a hidden tab does not start polling");
        assert.equal(frames.size, 0, "GPU initialization behind the reading room waits to draw");
        canvas.dispatchEvent(new Event("paint"));
        assert.deepEqual([submits, captures, paintRequests], [0, 0, 0]);
        doc.hidden = false;
        doc.dispatchEvent(new Event("visibilitychange"));
        change("data-dream-reading-open", "dreamReadingOpen");
      }
      assert.equal(intervals.size, 1, "the two renderers share one foreground desk poll");
      const proximity = observations.find((io) => io.options.rootMargin === "160px 0px");
      if (hasIO) assert.ok(proximity?.targets.has(canvas), "observe the real Tier A canvas box");
      const report = (isIntersecting) => proximity?.callback([{ target: canvas, isIntersecting }]);
      report(false);
      tick(1000);
      assert.ok(
        updates > 0 && paintRequests >= 2,
        "offscreen creation still requests the initial paint",
      );
      canvas.dispatchEvent(new Event("paint"));
      const before = [deskBounds, updates, submits];
      for (let i = 1; i <= 60; i++) tick(1000 + 16 * i);
      assert.deepEqual(
        [deskBounds - before[0], updates - before[1], submits - before[2]],
        [hasIO ? 0 : 60, hasIO ? 0 : 60, 60],
        "offscreen: no layout with IO, but the full-screen light draws every frame",
      );
      canvas.dispatchEvent(new Event("paint"));
      assert.equal(captures, 2, "paint invalidations can update the texture even offscreen");
      top = 100;
      report(true);
      const returned = [deskBounds, updates, submits];
      tick(2000);
      assert.deepEqual(
        [deskBounds - returned[0], updates - returned[1], submits - returned[2]],
        [1, 1, 2],
        "both passes use live geometry immediately on re-entry",
      );
      change("data-dialog-open", "dialogOpen", "");
      tick(2016);
      assert.equal(submits - returned[2], 4, "a generic dialog may leave lamplight visible");
      change("data-dialog-open", "dialogOpen");
      change("data-dream-reading-open", "dreamReadingOpen", "true");
      const queuedBehindRoom = frames.size;
      const covered = [deskBounds, updates, submits, captures, paintRequests];
      for (let i = 1; i <= 60; i++) tick(2016 + 16 * i);
      canvas.dispatchEvent(new Event("paint"));
      assert.deepEqual(
        [deskBounds, updates, submits, captures, paintRequests].map((count, i) => count - covered[i]),
        [0, 0, 0, 0, 0],
        "the opaque reading room stops desk layout, GPU submits and captures",
      );
      assert.equal(queuedBehindRoom, 0, "opening the reading room cancels each queued frame");
      assert.equal(frames.size, 0, "no frame is queued behind the opaque reading room");

      doc.hidden = true;
      doc.dispatchEvent(new Event("visibilitychange"));
      assert.equal(intervals.size, 0, "hiding the tab with the room open clears the desk poll");
      change("data-dream-reading-open", "dreamReadingOpen");
      assert.equal(frames.size, 0, "closing the room in a hidden tab cannot wake the renderers");
      change("data-world-effects", "worldEffects", "economy");
      const beforeReturn = deskQueries;
      doc.hidden = false;
      doc.dispatchEvent(new Event("visibilitychange"));
      assert.equal(deskQueries, beforeReturn + 1, "the foreground return checks the desk immediately");
      assert.equal(intervals.size, 1, "the foreground return restarts the shared desk poll");
      assert.equal(frames.size, 0, "tab return in economy mode leaves both renderers stopped");
      reducedMotion.matches = true;
      reducedMotion.dispatchEvent(new Event("change"));
      change("data-world-effects", "worldEffects");
      assert.equal(frames.size, 0, "clearing economy keeps the reduced-motion gate");
      reducedMotion.matches = false;
      reducedMotion.dispatchEvent(new Event("change"));
      assert.equal(frames.size, 2, "returning to regular motion queues one frame per canvas");
      doc.dispatchEvent(new Event("visibilitychange"));
      assert.equal(frames.size, 2, "duplicate visibility notifications cannot fork either loop");
      assert.equal(intervals.size, 1, "duplicate visibility notifications cannot fork the poll");
      assert.ok(paintRequests > covered[4], "resume requests a fresh HTML-in-canvas capture");
      canvas.dispatchEvent(new Event("paint"));
      tick(3040);
      assert.deepEqual(
        [deskBounds, updates, submits, captures],
        [covered[0] + 1, covered[1] + 1, covered[2] + 2, covered[3] + 1],
      );
      assert.deepEqual(failures, []);
      change("data-dream-reading-open", "dreamReadingOpen", "true");
      deskOwner.abort();
      assert.equal(destroy.mock.callCount(), 1);
      assert.equal(intervals.size, 1, "the overlay still owns the shared desk poll");
      dispose();
      change("data-dream-reading-open", "dreamReadingOpen");
      assert.equal(destroy.mock.callCount(), 2, "aborting and disposing cannot destroy twice");
      assert.equal(frames.size, 0);
      doc.dispatchEvent(new Event("visibilitychange"));
      assert.equal(intervals.size, 0, "retiring both renderers stops polling across visibility changes");
      assert.ok(!proximity?.targets.size);
      assert.equal(getEventListeners(doc, "visibilitychange").length, 0);
      assert.equal(getEventListeners(reducedMotion, "change").length, 0);
      assert.ok(observations.every((observer) => !observer.targets.size));
    },
  );
}
