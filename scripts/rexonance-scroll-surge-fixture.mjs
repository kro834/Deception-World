// Drive the real scroll layer, image requests, skin preparation and inrush
// on a controllable clock. No browser, WebGL, network or wall-clock timing.
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as suit from "../src/lib/rexonance-suit.ts";
import * as forms from "../src/lib/rexonance-forms.ts";
import * as leave from "../src/lib/rexonance-suit-leave.ts";
import * as skin from "../src/lib/rexonance-suit-skin.ts";
import * as choreography from "../src/lib/rexonance-scroll-choreography.ts";
import * as ignition from "../src/lib/rexonance-ignition.js";
import * as fieldClock from "../src/lib/rexonance-field/field-clock.js";
import * as formPlay from "../src/lib/rexonance-form-play.js";
import * as prismDriver from "../src/lib/rexonance-prism-driver.js";
import { prismPoint } from "../src/lib/rexonance-prism.ts";
import * as crescendo from "../src/lib/rexonance-suit-crescendo.ts";
import * as rush from "../src/lib/rexonance-ultra-inrush.js";
import { formBurstKind } from "../src/lib/rexonance-form-burst-loader.ts";
import { releasePendingImage } from "../src/lib/release-pending-images.js";

const source = new URL("../src/components/rexonance-saga/rexonance-suit-surge.tsx", import.meta.url);
const compiled = ts.transpileModule(readFileSync(source, "utf8"), {
  compilerOptions: {
    jsx: ts.JsxEmit.ReactJSX,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.CommonJS,
  },
}).outputText;
const noop = () => {};
class Observer {
  constructor(callback) { this.callback = callback; }
  observe() {}
  disconnect() {}
}
export function mountSurge({
  form = "ultra", q = 0.5, direct = false, webgl = true, fail = () => false,
  formBurst = { stage: null, load: async () => null }, clasps = null, announced = false,
  budget = skin.skinBudget(), scale = 0.5, ratio = 2, level = 0, skinReady, prism,
  printed = (form) => form === "standard",
} = {}) {
  const stats = { draws: 0, reads: 0, steps: 0, counts: [], sprites: [] };
  const images = {};
  class Image {
    naturalWidth = 24;
    naturalHeight = 44;
    complete = false;
    async decode() {}
    removeAttribute() {}
    set src(url) {
      this.url = url;
      if (!url) return;
      images[url] = (images[url] ?? 0) + 1;
      queueMicrotask(() => {
        this.complete = true;
        if (fail(url)) this.onerror?.();
        else this.onload?.();
      });
    }
    get src() { return this.url; }
  }
  // A small field and a transparent driver. The real sampler supplies the
  // landing sites. The particle sheet paints its own sprites.
  const createElement = () => {
    let image;
    const ctx = {
      drawImage(source) { image = source; },
      getImageData() {
        const data = new Uint8ClampedArray(24 * 44 * 4);
        if (image?.src === skin.REXONANCE_SKIN_FIELD)
          for (let i = 2; i < data.length; i += 4) data[i] = i < 24 * 5 * 4 ? 255 : 128;
        return { data };
      },
      clearRect: noop, fillRect: noop, createRadialGradient: () => ({ addColorStop: noop }),
    };
    return { getContext: () => ctx };
  };
  const scene = {
    style: {}, clientWidth: 390, clientHeight: 700,
    getBoundingClientRect: () => ({ top: 0, bottom: 700, height: 700 }),
    animate: () => ({ cancel: noop, finished: new Promise(noop) }),
  };
  const canvas = Object.assign(new EventTarget(), { style: {} });
  const surface = Object.assign(new EventTarget(), { dataset: {}, style: {} });
  const art = Object.assign(new Image(), { complete: true });
  const box = {
    offsetHeight: 700, clientWidth: 390, clientHeight: 700,
    classList: { contains: (name) => name === "lab-viewport" && direct },
    getBoundingClientRect: scene.getBoundingClientRect,
    querySelector(name) {
      if (name.includes("rx-prism-growth")) return prism && printed(dataset.form) ? surface : null;
      if (name.includes("rx-prism-finish")) return prism ? art : null;
      return name.includes("is-skin") ? { querySelector: () => canvas } : scene;
    },
    querySelectorAll: () => [scene],
  };
  let mutation = noop, intersection = noop, resize = noop;
  class MutationObserver extends Observer {
    observe(_element, { attributeFilter }) {
      mutation = (name) => { if (attributeFilter.includes(name)) this.callback([]); };
    }
    disconnect() { mutation = noop; }
  }
  class IntersectionObserver extends Observer {
    observe() {
      intersection = (visible) => this.callback([{ isIntersecting: visible }]);
      intersection(true);
    }
    disconnect() { intersection = noop; }
  }
  class ResizeObserver extends Observer {
    observe() { resize = this.callback; }
    disconnect() { resize = noop; }
  }
  const dataset = new Proxy({ form, rznState: "live", ...(announced && { rznAnnounced: "" }) }, {
    set(target, key, value) {
      target[key] = value;
      if (key === "form") mutation("data-form");
      if (key === "rznState") mutation("data-rzn-state");
      if (key === "rznPrismBurn") mutation("data-rzn-prism-burn");
      return true;
    },
  });
  const host = Object.assign(new EventTarget(), {
    dataset, offsetHeight: 3200, querySelector: () => box,
    getBoundingClientRect: () => { stats.reads++; return { top: -q * 2500 }; },
  });
  const paths = {
    beginPath: noop, moveTo: noop, lineTo: noop, stroke: noop, ellipse: noop, rotate: noop, transform: noop,
    fill: noop, bezierCurveTo: noop, quadraticCurveTo: noop, translate: noop, scale: noop,
    save() { (this.stack ??= []).push([this.globalAlpha, this.globalCompositeOperation]); },
    restore() { [this.globalAlpha, this.globalCompositeOperation] = this.stack.pop(); },
  };
  const back = { ...paths };
  const front = {
    ...paths,
    globalCompositeOperation: "source-over",
    drawImage(_sheet, ...args) { stats.sprites.push(...args, this.globalAlpha); },
  };
  const renderer = { lost: false, clear: noop, resize: noop, render: noop, dispose: noop };
  class SurgeEngine {
    view = { scale, x: 0, y: 0 };
    swarmShare = 1;
    eased = true;
    resize() {}
    anchors() { return []; }
    clear() {}
    busy() { return false; }
    dispose() {}
    draw() { stats.draws++; }
    layers() {
      return { scale, ratio, back, front, reachX: 500, reachUp: 650, reachDown: 950 };
    }
  }
  class SkinCells {
    live = 0;
    draw(_back, _front, _field, _clock, time) { this.live = time > 0.1 && time < 0.9 ? 1 : 0; }
    clear() { this.live = 0; }
  }
  const modules = {
    "rexonance-suit": suit, "rexonance-forms": forms, "rexonance-suit-leave": leave,
    "rexonance-ignition.js": ignition, "field-clock.js": fieldClock,
    "rexonance-form-play.js": formPlay,
    "rexonance-prism-driver.js": prismDriver, "rexonance-prism-growth": prism,
    "rexonance-prism": { prismPoint },
    "rexonance-suit-warmup": { rexonanceSuitPicture: () => null },
    "rexonance-flame.js": {
      drawNaniteFlame: noop,
      drawBodyFlame(_ctx, _size, _flame, clock, _scale, side, phase) {
        (stats.fire ??= []).push({ side, phase, clock });
      },
    },
    "rexonance-form-burst-loader": { formBurstKind, formBurst },
    "release-pending-images": { releasePendingImage },
    "rendering-profile.js": { usesTouchBudget: () => false },
    "rexonance-henshin": { henshinOf: noop },
    "rexonance-clasp-atlas": { prepareRexonanceClasps: () => ({ current: clasps }) },
    "rexonance-suit-surge": {
      SurgeEngine, surgeTier: () => ({ name: "desktop" }), surgePieces: () => [], SURGE_GROUPS: [],
      scrollWindows: () => new Float32Array(), scrollPieceWindows: () => new Float32Array(),
      figureIn: noop, createSurgeFrame: () => ({}),
      scrollSurgeFrame(frame, progress) {
        stats.steps++;
        stats.progress = progress;
        frame.swarm = progress > 0.07 ? 1 : 0;
        frame.implode = progress >= 0.885 ? 1 : 0;
      },
    },
    "rexonance-suit-skin": {
      ...skin, SkinCells, SkinRenderer: { create: () => webgl ? renderer : null },
      skinBudget: () => budget, buildSkinCellSheet: noop, drawSkinDroplets: noop,
      skinFrame: (frame, timeline, time) => Object.assign(skin.skinFrame(frame, timeline, time), { flow: 0 }),
    },
    "rexonance-ultra-inrush.js": {
      ...rush,
      createRexonanceUltraInrush(doc, sites, core, count) {
        stats.counts.push(count);
        stats.inrush = rush.createRexonanceUltraInrush(doc, sites, core, count);
        return stats.inrush;
      },
    },
    "rexonance-suit-crescendo": {
      ...crescendo,
      crescendoTier: () => ({ edge: false }),
      CrescendoEngine: class { governor = { level }; wantsArt = true; draw() {} dispose() {} },
    },
    "rexonance-scroll-swarm": { RexonanceScrollSwarm: class { bindSkin() {} draw() {} } },
    "rexonance-scroll-choreography": choreography,
  };
  const exports = {};
  const frames = new Map();
  const timers = new Map();
  let id = 0, now = 0;
  const motion = Object.assign(new EventTarget(), { matches: false });
  const matchMedia = (query) => query.includes("reduced-motion") ? motion : { matches: false };
  const window = Object.assign(new EventTarget(), {
    matchMedia, innerHeight: 700,
    setTimeout(callback, ms) {
      if (!ms) return queueMicrotask(callback);
      timers.set(++id, { callback, due: now + ms });
      return id;
    },
    clearTimeout: (key) => timers.delete(key),
  });
  const document = Object.assign(new EventTarget(), { documentElement: { dataset: {} }, createElement });
  runInNewContext(compiled, {
    exports, Image, Event, document, matchMedia, window, performance: { now: () => now },
    console: { error(_message, error) { throw error; } },
    require(name) {
      const key = name.split("/").at(-1);
      if (skinReady && key === "rexonance-suit-skin") return skinReady.then(() => modules[key]);
      return modules[key] ?? {};
    },
    requestAnimationFrame(callback) { frames.set(++id, callback); return id; },
    cancelAnimationFrame: (key) => frames.delete(key),
    getComputedStyle: () => ({ top: "0", getPropertyValue: () => "" }),
    IntersectionObserver, ResizeObserver, MutationObserver,
  });
  const dispose = exports.mountScrollSurge(host, direct ? { progress: () => q } : {});
  return {
    host, images, renderer, stats, front, document, window, canvas, surface, dispose,
    setVisible(visible) { intersection(visible); },
    setReduced(reduced) { motion.matches = reduced; motion.dispatchEvent(new Event("change")); },
    resize() { resize(); },
    place(value) { q = value; },
    get pending() { return frames.size; },
    get q() { return q; },
    set q(value) {
      q = value;
      if (direct) host.dispatchEvent(new Event("rexonance:assembly-frame"));
      else window.dispatchEvent(new Event("scroll"));
    },
    async tick(count = 1) {
      for (let i = 0; i < count; i++) {
        stats.sprites.length = 0;
        now += 1000 / 60;
        for (const [key, timer] of timers) {
          if (timer.due <= now) {
            timers.delete(key);
            timer.callback();
          }
        }
        const due = [...frames.values()];
        frames.clear();
        for (const frame of due) frame(now);
        await new Promise((resolve) => setImmediate(resolve));
      }
    },
  };
}
