import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";

const compile = (path) =>
  ts.transpileModule(readFileSync(new URL(`../${path}`, import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;

const timing = {};
runInNewContext(compile("src/components/cinematic/opening-timing.ts"), { exports: timing });
const burnCode = compile("src/components/cinematic/opening-burn.ts");

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function runtime({ globals, ShaderPass = class {} } = {}) {
  const requests = [];
  const closed = [];
  const engine = {};
  runInNewContext(burnCode, {
    ...globals,
    exports: engine,
    require(name) {
      if (name === "@/lib/rendering-profile") return { hasConstrainedResources: () => false };
      if (name === "./opening-timing") return timing;
      if (name === "./opening-gl") {
        return {
          ShaderPass,
          loadGlImage(source) {
            const pending = deferred();
            requests.push({ source, ...pending });
            return pending.promise;
          },
          closeGlImage(image) {
            if (image) closed.push(image);
          },
          shouldDegrade: () => false,
        };
      }
      return {};
    },
  });
  return { engine, requests, closed };
}

const image = (source) => ({ source, width: 100, height: 80 });
const settlePair = (ui, start, first, final) => {
  ui.requests[start].resolve(first);
  ui.requests[start + 1].resolve(final);
};

test("successful preparation is shared, cached, and released once", async () => {
  const ui = runtime();
  const pending = ui.engine.prepareOpeningBurn("ice.webp", "prism.webp", 1024);
  assert.equal(ui.engine.prepareOpeningBurn("ice.webp", "prism.webp", 1024), pending);
  assert.deepEqual(ui.requests.map(({ source }) => source), ["ice.webp", "prism.webp"]);

  const first = image("ice");
  const final = image("prism");
  settlePair(ui, 0, first, final);
  const assets = await pending;
  assert.equal(assets.first, first);
  assert.equal(assets.final, final);
  assert.equal(ui.engine.prepareOpeningBurn("ice.webp", "prism.webp", 1024), pending);
  assert.deepEqual(ui.closed, []);

  ui.engine.releaseOpeningBurn();
  assert.deepEqual(ui.closed, [first, final]);
});

for (const successIndex of [0, 1]) {
  test(`a fulfilled image is closed when its partner rejects (success request ${successIndex + 1})`, async () => {
    const ui = runtime();
    const pending = ui.engine.prepareOpeningBurn("ice.webp", "prism.webp", 1024);
    const successful = image(`success-${successIndex}`);
    const failure = new Error(`decode-${successIndex}`);
    ui.requests[successIndex].resolve(successful);
    ui.requests[1 - successIndex].reject(failure);

    await assert.rejects(pending, (error) => error === failure);
    assert.deepEqual(ui.closed, [successful]);

    const retry = ui.engine.prepareOpeningBurn("ice.webp", "prism.webp", 1024);
    assert.notEqual(retry, pending);
    assert.equal(ui.requests.length, 4);
    const retriedFirst = image("retry-ice");
    const retriedFinal = image("retry-prism");
    settlePair(ui, 2, retriedFirst, retriedFinal);
    const retriedAssets = await retry;
    assert.equal(retriedAssets.first, retriedFirst);
    assert.equal(retriedAssets.final, retriedFinal);
    assert.deepEqual(ui.closed, [successful]);
  });
}

test("release during pending decode prevents adoption and closes late successes", async () => {
  const ui = runtime();
  const abandoned = ui.engine.prepareOpeningBurn("ice.webp", "prism.webp", 1024);
  ui.engine.releaseOpeningBurn();

  const active = ui.engine.prepareOpeningBurn("ice.webp", "prism.webp", 1024);
  assert.notEqual(active, abandoned);
  assert.equal(ui.engine.prepareOpeningBurn("ice.webp", "prism.webp", 1024), active);
  assert.equal(ui.requests.length, 4);

  const abandonedFirst = image("abandoned-ice");
  const abandonedFinal = image("abandoned-prism");
  const activeFirst = image("active-ice");
  const activeFinal = image("active-prism");
  settlePair(ui, 0, abandonedFirst, abandonedFinal);
  settlePair(ui, 2, activeFirst, activeFinal);
  const abandonedAssets = await abandoned;
  const activeAssets = await active;
  assert.equal(abandonedAssets.first, abandonedFirst);
  assert.equal(abandonedAssets.final, abandonedFinal);
  assert.equal(activeAssets.first, activeFirst);
  assert.equal(activeAssets.final, activeFinal);
  assert.deepEqual(ui.closed, [abandonedFirst, abandonedFinal]);

  ui.engine.releaseOpeningBurn();
  assert.deepEqual(ui.closed, [abandonedFirst, abandonedFinal, activeFirst, activeFinal]);
});

test("the current opening's identical logo layers share one owned bitmap", async () => {
  const ui = runtime();
  const pending = ui.engine.prepareOpeningBurn("saga.webp", "saga.webp", 1024);
  assert.equal(ui.requests.length, 1);
  const logo = image("saga");
  ui.requests[0].resolve(logo);
  const assets = await pending;
  assert.equal(assets.first, assets.final);
  ui.engine.releaseOpeningBurn();
  assert.deepEqual(ui.closed, [logo]);
});

test("resizing the burn repaints its last frame only when the drawing buffer changes", async () => {
  let resize;
  let width = 320;
  const draws = [];
  const canvas = Object.assign(new EventTarget(), { setAttribute() {}, remove() {} });
  const ui = runtime({
    globals: {
      window: { matchMedia: () => ({ matches: false }), clearTimeout() {} },
      document: Object.assign(new EventTarget(), { createElement: () => canvas }),
      navigator: {},
      performance: { now: () => 0 },
      ResizeObserver: class {
        constructor(callback) {
          resize = callback;
        }
        observe() {}
        disconnect() {}
      },
    },
    ShaderPass: class {
      async compile() {}
      resize(width, height) {
        this.size = { width, height, scale: 1, rung: 0 };
        return this.size;
      }
      set(name, value) {
        if (name === "uTime") this.time = value;
      }
      draw() {
        draws.push({ width: this.size.width, time: this.time });
      }
      dispose() {}
    },
  });
  const prepared = ui.engine.prepareOpeningBurn("logo.webp", "logo.webp", 640);
  ui.requests[0].resolve(image("logo"));
  await prepared;
  assert.ok(ui.engine.primeOpeningBurn());
  await Promise.resolve();

  const box = { getBoundingClientRect: () => ({ left: 0, top: 0, bottom: 180, width, height: 180 }) };
  const run = ui.engine.runOpeningBurn({
    lockup: { dataset: {} },
    host: { ...box, append() {} },
    logoBox: box,
    audit: true,
  });
  assert.equal(run.tier, "webgl");
  run.seek(1.25);
  width = 480;
  resize();
  resize();
  assert.deepEqual(draws, [
    { width: 320, time: 0 },
    { width: 320, time: 1.25 },
    { width: 480, time: 1.25 },
  ]);
  run.dispose();
});
