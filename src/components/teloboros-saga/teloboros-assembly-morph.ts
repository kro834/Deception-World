import type { AssemblyForm } from "./teloboros-assembly-engine.ts";
import type { createTeloborosArmorMorph } from "../../lib/teloboros-armor-morph.ts";
import { TeloborosFormPlayhead } from "../../lib/teloboros-form-playhead.ts";

const READY_LIMIT = 1200;
type Callbacks = { start: (fresh: boolean) => void; finish: () => void };

/** Lives only with the assembly scene and only allocates canvases on demand. */
export function createAssemblyMorph(stage: HTMLElement, sources: Record<AssemblyForm, string>) {
  const doc = stage.ownerDocument;
  const view = doc.defaultView ?? window;
  type Art = Awaited<ReturnType<typeof load>>;
  let loading: Promise<Art> | null = null;
  let art: Art | null = null;
  let renderer: ReturnType<typeof createTeloborosArmorMorph> = null;
  let canvas: HTMLCanvasElement | null = null;
  let context: CanvasRenderingContext2D | null = null;
  let serial = 0;
  let frame = 0;
  let timeout = 0;
  const playhead = new TeloborosFormPlayhead();
  let lastPaint = 0;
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
    loading ??= load().then(
      (assets) => {
        if (loading) art = assets;
        return assets;
      },
      (error: unknown) => { loading = null; throw error; },
    );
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
    lastPaint = 0;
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
    if (!canvas) playhead.snap(from === "ultra" ? 1 : 0);
    const request = ++serial;
    clear();
    current = callbacks;
    const target = to === "ultra" ? 1 : 0;
    if (playhead.follow(target, 0) === target && playhead.settled) { settle(); return; }
    const start = ({ create, max, ultra }: Art) => {
      if (request !== serial) return;
      clear();
      const fresh = !canvas;
      if (!canvas) {
        canvas = doc.createElement("canvas");
        canvas.className = "tb-assembly__morph";
        canvas.setAttribute("aria-hidden", "true");
        context = canvas.getContext("2d");
        renderer = create(doc);
        if (!context || !renderer) { settle(); return; }
        stage.append(canvas);
      }
      const paint = (now: number) => {
        if (request !== serial || !canvas || !context || !renderer) return;
        const amount = playhead.follow(target, lastPaint ? now - lastPaint : 0);
        lastPaint = now;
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
        if (!playhead.settled) frame = view.requestAnimationFrame(paint);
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
      callbacks.start(fresh);
      frame = view.requestAnimationFrame(paint);
    };
    if (art) start(art);
    else {
      timeout = view.setTimeout(settle, READY_LIMIT);
      void warm().then(start, () => { if (request === serial) settle(); });
    }
  };

  return {
    get active() { return current !== null || canvas !== null; },
    warm: () => { void warm().catch(() => undefined); },
    switchTo,
    settle,
    dispose: () => { cancel(); loading = null; art = null; },
  };
}
