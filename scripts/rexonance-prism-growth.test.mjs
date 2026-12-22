import assert from "node:assert/strict";
import test from "node:test";
import { createPrismGrowth } from "../src/lib/rexonance-prism-growth.ts";

function imageData(width, height) {
  return { width, height, data: new Uint8ClampedArray(width * height * 4) };
}

function fixture(box, options) {
  const art = { naturalWidth: 24, naturalHeight: 35, pixels: imageData(24, 35) };
  const base = { naturalWidth: 12, naturalHeight: 22 };
  const field = { naturalWidth: 6, naturalHeight: 6, pixels: imageData(6, 6) };
  const marks = { driver: [1, 2], scrollFirst: [2, 2], entryFirst: [3, 2] };
  for (const [i, name] of Object.keys(marks).entries()) {
    const [x, y] = marks[name];
    const bytes = [[0, 0, 1, 255], [1, 255, 3, 255], [255, 1, 4, 255]];
    field.pixels.data.set(bytes[i], (y * field.naturalWidth + x) * 4);
  }
  let reads = 0;
  let uploads = 0;
  let mask;
  let observed;
  const contexts = [];
  const document = {
    defaultView: box ? {
      get devicePixelRatio() { return box.dpr; },
      ResizeObserver: class {
        constructor(refresh) { observed = refresh; }
        observe() {}
        disconnect() { observed = undefined; }
      },
      addEventListener() {},
      removeEventListener() {},
    } : null,
    createElement() {
      const stack = [];
      const context = {
        draws: [],
        globalAlpha: 1,
        globalCompositeOperation: "source-over",
        drawImage(image, ...rect) {
          this.image = image;
          this.draws.push({ image, rect, operation: this.globalCompositeOperation, alpha: this.globalAlpha });
        },
        clearRect() { this.draws.length = 0; },
        createImageData: imageData,
        getImageData() {
          reads += 1;
          return this.image.pixels;
        },
        putImageData(image) {
          if (image.width !== field.naturalWidth * 3) return;
          uploads += 1;
          mask = image;
        },
        createRadialGradient() { return { addColorStop() {} }; }, stroke() {},
        fillRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, fill() {},
        save() { stack.push([this.globalAlpha, this.globalCompositeOperation]); },
        scale() {},
        restore() { [this.globalAlpha, this.globalCompositeOperation] = stack.pop(); },
      };
      contexts.push(context);
      return { ownerDocument: document, width: 0, height: 0, getContext: () => context };
    },
  };
  const canvas = Object.assign(document.createElement("canvas"), {
    closest: () => box?.lab,
    clientWidth: box?.width,
    clientHeight: box?.height,
  });
  const growth = createPrismGrowth(canvas, art, base, field, options);
  function alpha(mark) {
    const [x, y] = marks[mark];
    return [0, 1, 2].map((plane) => mask.data[(y * mask.width + x + plane * field.naturalWidth) * 4 + 3]);
  }
  return { art, canvas, growth, alpha, draws: contexts[0].draws, counts: () => ({ reads, uploads }),
    refresh: () => observed?.() };
}

test("the same painted driver is ready at the start and stays full strength across both clocks", () => {
  const f = fixture();
  f.growth.draw(0, false);
  assert.equal(f.draws[0].alpha, 0.24);
  assert.deepEqual(f.alpha("driver"), [255, 0, 255]);
  f.growth.draw(0, true);
  assert.equal(f.draws.length, 2);
  assert.deepEqual(f.alpha("driver"), [255, 0, 255]);
  f.growth.draw(200, true);
  assert.equal(f.draws[0].alpha, 1);
  assert.ok(f.draws[0].rect[3] < f.canvas.height);
  assert.deepEqual(f.alpha("driver"), [255, 0, 255]);
});

test("the arrival bytes select each clock, the steel settles locally, and rewinding recreates an identical mask", () => {
  const { growth, alpha, counts } = fixture();
  growth.draw(0.247, false);
  const early = alpha("scrollFirst");
  assert.ok(early[0] > 0 && early[0] < 255);
  assert.ok(early[1] > 0 && early[1] < 255);
  assert.equal(early[2], 0);
  assert.deepEqual(alpha("entryFirst"), [0, 0, 0]);
  growth.draw(0.4, false);
  assert.deepEqual(alpha("scrollFirst"), [255, 0, 255]);
  growth.draw(490, true);
  assert.deepEqual(alpha("scrollFirst"), [0, 0, 0]);
  assert.ok(alpha("entryFirst")[1] > 0);
  growth.draw(0.247, false);
  assert.deepEqual(alpha("scrollFirst"), early);
  const before = counts();
  growth.draw(0.247, false);
  assert.deepEqual(counts(), before);
  assert.equal(before.reads, 2);
});

test("all active masks finish at the painted artwork ahead of the final display and buffers can be released", () => {
  const f = fixture();
  f.growth.draw(0.836, false);
  assert.deepEqual(f.alpha("entryFirst"), [255, 0, 255]);
  f.growth.draw(1971, true);
  assert.deepEqual(f.alpha("scrollFirst"), [255, 0, 255]);
  for (const [q, entry] of [[0.89, false], [1980, true]]) {
    f.growth.draw(q, entry);
    assert.deepEqual(f.draws, [{ image: f.art, rect: [0, 0], operation: "source-over", alpha: 1 }]);
  }
  const before = f.counts();
  f.growth.dispose();
  f.growth.draw(0, false);
  assert.equal(f.canvas.width, 0);
  assert.equal(f.canvas.height, 0);
  assert.deepEqual(f.counts(), before);
});

test("a stopped frame follows device-pixel changes while a zoomable lab keeps its native raster", () => {
  const box = { width: 10, height: 40, dpr: 1 };
  const live = fixture(box);
  assert.equal(live.canvas.width, 10);
  assert.equal(live.canvas.height, 15);
  live.growth.draw(1, false);
  const presented = live.draws[0].image;
  assert.notEqual(presented, live.art);
  box.dpr = 2;
  live.refresh();
  assert.equal(live.canvas.width, 20);
  assert.equal(live.draws[0].image, presented);
  assert.equal(presented.width, 20);
  assert.deepEqual(live.counts(), { reads: 2, uploads: 0 });
  live.canvas.clientHeight = 10;
  live.refresh();
  assert.equal(live.canvas.width, 14);
  live.growth.dispose();
  live.refresh();
  assert.equal(live.canvas.width, 0);

  const lab = fixture(box, { nativeResolution: true });
  lab.growth.draw(1, false);
  assert.equal(lab.canvas.width, lab.art.naturalWidth);
  assert.equal(lab.draws[0].image, lab.art);
});

test("switching camera samples the same paused painting at display and native resolution", () => {
  const lab = Object.assign(new EventTarget(), { dataset: { zoom: "full" } });
  const f = fixture({ width: 8, height: 14, dpr: 1, lab }, { nativeResolution: true });
  f.growth.draw(1, false);
  assert.equal(f.canvas.width, 16);
  const sample = f.draws[0].image;
  assert.notEqual(sample, f.art);
  assert.equal(sample.width, 16);
  lab.dataset.zoom = "head";
  lab.dispatchEvent(new Event("rexonance:assembly-optics"));
  assert.equal(f.canvas.width, 24);
  assert.equal(f.draws[0].image, f.art);
  lab.dataset.zoom = "full";
  lab.dispatchEvent(new Event("rexonance:assembly-optics"));
  assert.equal(f.canvas.width, 16);
  assert.equal(f.draws[0].image, sample);
  f.growth.dispose();
  lab.dataset.zoom = "head";
  lab.dispatchEvent(new Event("rexonance:assembly-optics"));
  assert.equal(f.canvas.width, 0);
});
