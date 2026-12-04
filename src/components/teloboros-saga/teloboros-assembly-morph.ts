import type { AssemblyForm } from "./teloboros-assembly-engine.ts";
import type { createTeloborosArmorMorph } from "../../lib/teloboros-armor-morph.ts";

const DURATION = { max: 980, ultra: 1500 };
const READY_LIMIT = 1200;
type Callbacks = { start: () => void; finish: () => void };

/** Lives only with the assembly scene and only allocates canvases on demand. */
export function createAssemblyMorph(stage: HTMLElement, sources: Record<AssemblyForm, string>) {
  const doc = stage.ownerDocument;
  const view = doc.defaultView ?? window;
  type Art = Awaited<ReturnType<typeof load>>;
  let loading: Promise<Art> | null = null;
  let renderer: ReturnType<typeof createTeloborosArmorMorph> = null;
  let canvas: HTMLCanvasElement | null = null;
  let context: CanvasRenderingContext2D | null = null;
  let serial = 0;
  let frame = 0;
  let timeout = 0;
  let amount = 0;
  let current: Callbacks | null = null;

  async function image(src: string) {
    const art = doc.createElement("img");
    art.decoding = "async";
    art.src = src;
    await art.decode();
    return art;
  }

  async function load() {
    const [module, max, ultra] = await Promise.all([
      import("../../lib/teloboros-armor-morph.ts"), image(sources.max), image(sources.ultra),
    ]);
    return { create: module.createTeloborosArmorMorph, max, ultra };
  }

  const warm = () => {
    loading ??= load().catch((error: unknown) => {
      loading = null;
      throw error;
    });
    return loading;
  };

  const clear = () => {
    if (frame) view.cancelAnimationFrame(frame);
    if (timeout) view.clearTimeout(timeout);
    frame = timeout = 0;
  };

  const removeCanvas = () => {
    canvas?.remove();
    if (canvas) canvas.width = canvas.height = 0;
    canvas = context = null;
    renderer?.dispose();
    renderer = null;
    delete stage.dataset.armorMorph;
  };

  const cancel = () => {
    serial++;
    clear();
    current = null;
    removeCanvas();
  };

  const settle = () => {
    if (!current && !canvas) return;
    const callbacks = current;
    cancel();
    callbacks?.finish();
  };

  const switchTo = (from: AssemblyForm, to: AssemblyForm, callbacks: Callbacks) => {
    if (!canvas) amount = from === "ultra" ? 1 : 0;
    const request = ++serial;
    clear();
    current = callbacks;
    const target = to === "ultra" ? 1 : 0;
    if (amount === target) { settle(); return; }
    timeout = view.setTimeout(settle, READY_LIMIT);
    void warm().then(({ create, max, ultra }) => {
      if (request !== serial) return;
      clear();
      if (!canvas) {
        canvas = doc.createElement("canvas");
        canvas.className = "tb-assembly__morph";
        canvas.setAttribute("aria-hidden", "true");
        context = canvas.getContext("2d");
        renderer = create(doc);
        if (!context || !renderer) { settle(); return; }
        stage.append(canvas);
      }
      const initial = amount;
      const duration = DURATION[to] * Math.abs(target - initial);
      let start: number | null = null;
      const paint = (now: number) => {
        if (request !== serial || !canvas || !context || !renderer) return;
        start ??= now;
        const t = Math.min(1, (now - start) / duration);
        amount = initial + (target - initial) * t;
        const w = Math.min(stage.clientWidth, stage.clientHeight * 2 / 3);
        const h = w * 1.5;
        if (w < 1) { settle(); return; }
        const dpr = Math.min(1.5, view.devicePixelRatio || 1);
        const width = Math.round(w * dpr);
        const height = Math.round(h * dpr);
        if (width !== canvas.width || height !== canvas.height) {
          canvas.width = width;
          canvas.height = height;
        }
        context.clearRect(0, 0, width, height);
        renderer.draw(context, max, ultra, width, height, amount);
        stage.dataset.armorMorph = to;
        if (t < 1) frame = view.requestAnimationFrame(paint);
        else {
          // Let the exact finished artwork replace the canvas on its own paint.
          current = null;
          callbacks.finish();
          frame = view.requestAnimationFrame(() => {
            if (request !== serial) return;
            frame = view.requestAnimationFrame(() => {
              if (request !== serial) return;
              frame = 0;
              removeCanvas();
            });
          });
        }
      };
      callbacks.start();
      frame = view.requestAnimationFrame(paint);
    }, () => { if (request === serial) settle(); });
  };

  return {
    warm: () => { void warm().catch(() => undefined); },
    switchTo,
    settle,
    dispose: () => { cancel(); loading = null; },
  };
}
