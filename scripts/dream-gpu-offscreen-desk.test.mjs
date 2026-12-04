import assert from "node:assert/strict";
import test from "node:test";
import { startDeskStage, startLamplightOverlay } from "../src/lib/dream-gpu/dream-gpu-engine.js";

// Run the actual render callbacks; only the browser IO, paint and GPU surfaces are doubles.
for (const hasIO of [true, false]) {
  test(
    "programme-desk geometry, " + (hasIO ? "near / far / near" : "observer unavailable"),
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
        observe(el) {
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
      let submits = 0;
      let captures = 0;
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
        createBuffer: () => ({ destroy: noop }),
        createTexture: ({ size }) => texture(...size),
        createRenderPipeline: () => ({ getBindGroupLayout: noop }),
        createCommandEncoder: () => ({ beginRenderPass: () => pass, finish: noop }),
        destroy: noop,
      };
      setGlobal("navigator", {
        gpu: {
          requestAdapter: async () => ({ requestDevice: async () => device }),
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
      setGlobal("matchMedia", () => ({ matches: false }));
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
      const bounds = () => ({ top, bottom: top + 300, left: 0, width: 700, height: 300 });
      const canvas = Object.assign(new EventTarget(), {
        isConnected: true,
        clientWidth: 700,
        clientHeight: 300,
        getContext: () => ({
          configure: noop,
          unconfigure: noop,
          getCurrentTexture: () => texture(700, 300),
        }),
        getBoundingClientRect: bounds,
        updateElementGeometry() {
          updates++;
        },
        requestPaint() {
          paintRequests++;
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
      setGlobal(
        "document",
        Object.assign(new EventTarget(), {
          body: {},
          hidden: false,
          documentElement: { dataset: {} },
          querySelector: (s) => (s === ".dream-programme-desk" ? desk : null),
        }),
      );
      stopOverlay = await startLamplightOverlay(canvas, {
        getDeskRect() {
          deskBounds++;
          return bounds();
        },
      });
      const failures = [];
      stopDesk = await startDeskStage(canvas, desk, { onFail: (error) => failures.push(error) });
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
      assert.deepEqual(failures, []);
      dispose();
      assert.equal(frames.size, 0);
      assert.ok(!proximity?.targets.size);
    },
  );
}
