import assert from "node:assert/strict";
import test from "node:test";
import { createRexonanceMaxBlast } from "../src/lib/rexonance-max-blast.js";
import { createRexonanceMaxFireGL } from "../src/lib/rexonance-max-fire-gl.js";
import { buildMaxFireField } from "../src/lib/rexonance-max-fire-shader.js";

const WIDTH = 100;
const HEIGHT = 180;
const BODY = new Uint8Array([0, 1, 1, 1]);
const ARRIVAL = new Float32Array([0.2, 0.3, 0.21, 0.22]);
const CORE = [50, 60];

test("heat rises from the registered armour, carrying its ignition time into the air", () => {
  const body = new Uint8Array(25);
  const at = new Float32Array(25).fill(0.3);
  body[12] = 1;
  at[12] = 0.2;
  const { data, width } = buildMaxFireField(body, at, 5, 5);
  const cell = (dx, dy) => {
    const start = 4 * (3 * width + 3 + dx + dy * width);
    return Array.from(data.subarray(start, start + 4));
  };
  assert.deepEqual(cell(0, 0), [0, 102, 102, 255]);
  assert.deepEqual(cell(0, -1), [51, 102, 153, 0]);
  assert.deepEqual(cell(0, 1), [255, 0, 153, 0]);
  assert.deepEqual(cell(-1, 0), cell(1, 0));
  assert.ok(cell(-1, 0)[0] > cell(0, -1)[0], "lifting costs less than spreading");
});

function recordingDocument({ noGPU = false, failGL2 = false } = {}) {
  const canvases = [];
  class Canvas {
    constructor() {
      canvases.push(this);
      this.calls = [];
    }
    getContext(version, attributes) {
      this.version = version;
      this.attributes = attributes;
      if (noGPU) return {};
      const record =
        (name) =>
        (...args) =>
          this.calls.push([name, ...args]);
      const gl = {
        FRAGMENT_SHADER: 35632,
        TRIANGLES: 4,
        NO_ERROR: 0,
        isContextLost: () => Boolean(this.lost),
        getShaderParameter: () => true,
        getProgramParameter: () => !(failGL2 && version === "webgl2"),
        getAttribLocation: () => 0,
        getUniformLocation: (_program, name) => name,
        getError: () => this.error || 0,
        getExtension: () => ({ loseContext: record("loseContext") }),
      };
      return new Proxy(gl, {
        get(target, name) {
          if (name in target) return target[name];
          if (name.startsWith("create")) return () => ({});
          if (name === name.toUpperCase()) return 1;
          return record(name);
        },
      });
    }
    addEventListener(_name, handleLoss) {
      this.handleLoss = handleLoss;
    }
    removeEventListener() {
      this.handleLoss = null;
    }
  }
  const doc = { defaultView: { HTMLCanvasElement: Canvas }, createElement: () => new Canvas() };
  return { doc, canvases };
}

test("unavailable WebGL leaves MAX free to use its CPU renderer", () => {
  const fake = { createElement: () => assert.fail("a fake DOM needs no WebGL canvas") };
  assert.equal(createRexonanceMaxFireGL(fake, WIDTH, HEIGHT, false), null);
  const { doc, canvases } = recordingDocument({ noGPU: true });
  assert.equal(createRexonanceMaxFireGL(doc, WIDTH, HEIGHT, false), null);
  assert.deepEqual(
    canvases.map((canvas) => canvas.version),
    ["webgl2", "webgl"],
  );
  assert.ok(canvases.every((canvas) => canvas.width === 0 && canvas.height === 0));
});

test("when WebGL2 fails to link, WebGL1 uploads the field at registration and draws one triangle", () => {
  const { doc, canvases } = recordingDocument({ failGL2: true });
  const fire = createRexonanceMaxFireGL(doc, WIDTH, HEIGHT, true);
  const [failed, canvas] = canvases;
  assert.deepEqual([failed.version, canvas.version], ["webgl2", "webgl"]);
  assert.deepEqual([failed.width, failed.height], [0, 0]);
  assert.deepEqual([canvas.width, canvas.height], [320, 471]);
  assert.equal(canvas.attributes.premultipliedAlpha, true);
  assert.equal(fire.available(), false);
  const calls = (method) => canvas.calls.filter(([name]) => name === method);
  assert.deepEqual(
    calls("texImage2D").map((call) => call.slice(4, 6)),
    [[256, 256]],
  );
  assert.equal(fire.register(BODY, ARRIVAL, 2, 2, CORE, 170), true);
  assert.equal(fire.available(), true);
  assert.equal(calls("texImage2D").length, 2);
  assert.deepEqual(calls("uniform4f")[0], ["uniform4f", "shape", 0.5, 1 / 3, 170 / 180, 1.8]);
  assert.equal(calls("drawArrays").length, 1, "the first draw is checked at registration");
  canvas.calls.length = 0;

  const composition = [];
  const ctx = {
    save: () => composition.push("save"),
    restore: () => composition.push("restore"),
    beginPath() {},
    rect: (...rect) => composition.push(rect),
    clip: () => composition.push("clip"),
    drawImage(source, ...rect) {
      assert.equal(source, canvas);
      assert.equal(this.globalCompositeOperation, "source-over");
      assert.equal(this.globalAlpha, 1);
      composition.push(rect.map((value) => Math.round(value * 10) / 10));
    },
  };
  const bounds = [-6, -8, 104, 178];
  assert.equal(fire.draw(ctx, 0.52, 102, 0.95, 0.2, 0.1, bounds), true);
  assert.deepEqual(composition, [
    "save",
    [-6, -8, 110, 186],
    "clip",
    [-18.5, -17.1, 137, 201.6],
    "restore",
  ]);
  assert.deepEqual(calls("drawArrays"), [["drawArrays", 4, 0, 3]]);
  assert.deepEqual(calls("uniform1f").at(-1), ["uniform1f", "clock", 2]);
  assert.equal(fire.draw(ctx, 0.65, 103, 1, 0, 0.5, bounds), true);
  assert.equal(calls("texImage2D").length, 0, "draws only update uniforms");
  assert.equal(fire.register(BODY, ARRIVAL, 2, 2, CORE, 169), true);
  assert.equal(calls("texImage2D").length, 1, "a new registration replaces only the field");
  assert.equal(canvases.length, 2, "registration reuses the context");
  fire.dispose();
  assert.equal(calls("deleteTexture").length, 2);
  assert.equal(calls("deleteProgram").length, 1);
  assert.equal(calls("deleteBuffer").length, 1);
  assert.equal(calls("loseContext").length, 1);
  assert.deepEqual([canvas.width, canvas.height, canvas.handleLoss], [0, 0, null]);
});

test("a driver returning a GL error at registration cannot replace CPU fire", () => {
  const { doc, canvases } = recordingDocument();
  const fire = createRexonanceMaxFireGL(doc, WIDTH, HEIGHT, false);
  canvases[0].error = 0x0502;
  assert.equal(fire.register(BODY, ARRIVAL, 2, 2, CORE, 170), false);
  assert.equal(fire.available(), false);
  fire.dispose();
});

test("only sustained slow drawing reduces resolution, without uploading textures again", () => {
  const { doc, canvases } = recordingDocument();
  let now = 0;
  doc.defaultView.performance = { now: () => now };
  const fire = createRexonanceMaxFireGL(doc, WIDTH, HEIGHT, false);
  const [canvas] = canvases;
  fire.register(BODY, ARRIVAL, 2, 2, CORE, 170);
  const ctx = { save() {}, restore() {}, drawImage() {} };
  const frame = (ms) => {
    now += ms;
    assert.equal(fire.draw(ctx, 0.44, now / 1000, 1, 0, 0, null), true);
  };
  for (let i = 0; i < 12; i++) frame(16);
  frame(500);
  assert.equal(canvas.width, 512);
  for (let i = 0; i < 20; i++) frame(50);
  assert.equal(canvas.width, 288);
  assert.equal(canvas.calls.filter(([name]) => name === "texImage2D").length, 2);
  fire.dispose();
});

test("a lost context returns false and clears the fine backing surface on disposal", () => {
  const { doc, canvases } = recordingDocument();
  const fire = createRexonanceMaxFireGL(doc, WIDTH, HEIGHT, false);
  const [canvas] = canvases;
  assert.deepEqual([canvas.width, canvas.height], [512, 753]);
  assert.equal(fire.register(BODY, ARRIVAL, 2, 2, CORE, 170), true);
  canvas.calls.length = 0;
  canvas.handleLoss({ preventDefault() {} });
  canvas.lost = true;
  assert.equal(fire.available(), false);
  assert.equal(fire.draw({}, 0.65, 1, 1, 0, 0.2, null), false);
  assert.ok(!canvas.calls.some(([name]) => name === "drawArrays"));
  fire.dispose();
  assert.deepEqual([canvas.width, canvas.height, canvas.handleLoss], [0, 0, null]);
});

test("MAX keeps a held pose on the GPU and recovers its fire on the first lost frame", () => {
  const { doc, canvases } = recordingDocument();
  const uploads = [];
  const drawn = [];
  const context = (canvas) =>
    new Proxy(
      {
        createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
        getImageData: (_x, _y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4).fill(255) }),
        createRadialGradient: () => ({ addColorStop() {} }),
        createLinearGradient: () => ({ addColorStop() {} }),
        putImageData: (pixels) => uploads.push({ canvas, pixels }),
        drawImage: (source) => {
          if (!canvas) drawn.push(source);
        },
      },
      { get: (target, key) => target[key] ?? (() => {}) },
    );
  const make = doc.createElement;
  doc.createElement = () => {
    const canvas = make();
    const get = canvas.getContext.bind(canvas);
    canvas.getContext = (type, attrs) => (type === "2d" ? context(canvas) : get(type, attrs));
    return canvas;
  };
  const blast = createRexonanceMaxBlast(doc, { width: WIDTH, height: HEIGHT }, CORE, true);
  const standard = {};
  const max = {};
  const ctx = context(null);
  const frame = (u, clock) => {
    uploads.length = drawn.length = 0;
    blast.draw(ctx, u, standard, max, clock);
  };
  frame(0.6, 1);
  const gpu = canvases.find((canvas) => canvas.version === "webgl2");
  assert.ok(gpu && drawn.includes(gpu));
  assert.equal(uploads.length, 3, "only char, glow and reveal");
  frame(0.7, 2);
  assert.ok(drawn.includes(gpu));
  assert.equal(uploads.length, 0, "the reveal is complete");
  frame(0.6, 3);
  assert.equal(uploads.length, 0, "same partial reveal reuses its masks after completion");
  assert.ok(drawn.includes(gpu));
  frame(0.59, 3.25);
  assert.equal(uploads.length, 3, "a different partial reveal updates all three masks");
  frame(0.6, 3.5);
  assert.equal(uploads.length, 3, "scrubbing restores all masks");
  frame(0.6, 4);
  assert.ok(drawn.includes(gpu));
  assert.equal(uploads.length, 0);
  gpu.handleLoss();
  gpu.lost = true;
  frame(0.6, 4);
  assert.equal(gpu.width, 0);
  assert.equal(uploads.length, 1, "only the CPU heat field needs an upload");
  const [{ canvas, pixels }] = uploads;
  assert.ok(pixels.data.some((value, i) => i % 4 === 3 && value > 0));
  assert.ok(drawn.includes(canvas));
  frame(0.6, 4);
  assert.equal(uploads.length, 0, "the fallback reuses the same frame");
  assert.ok(drawn.includes(canvas));
  blast.dispose();
});
