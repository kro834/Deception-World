/** S-Quasar's scroll suit-up (#assembly): the section's controller (scroll,
 * seek, play, phases, close-up, forms, the still tiers) over Rexonance's
 * suit-up engine (src/lib/teloboros-rx-engine.ts). Every visible point is a
 * function of progress, never accumulated frame state. */
import { keepRetriedImport } from "../../lib/chunk-retry.js";
import { PLAYHEAD, ScrollPlayhead } from "../../lib/scroll-playhead.js";
import { startUltraStars, ultraStarsAllowed } from "./teloboros-ultra.ts";
import { createAssemblyMorph } from "./teloboros-assembly-morph.ts";
import type { TeloborosSurgeLayer } from "./teloboros-suit-surge.ts";

// The page's short name (2026-12-03), the owner's full-width space kept.
const RIDER_NAME = "レクソナンスサーガ　エスクエーサー";

export const ASSEMBLY_DURATION_MS = 11500;
export const ASSEMBLY_PHASES = [
  // Each detail is a clause of the owner's record, byte-exact (owner,
  // 2026-12-02); teloboros-assembly.test.mjs checks it against the text.
  // 2026-12-03: the record no longer has the リアクター and アイ entries, so
  // 装甲形成 and 頭部閉鎖 quote the ASTRA-18 Ultra entry instead.
  { at: 0, from: 0, to: 0.16, label: "コア接続", detail: "『デュアルエクスコア』を装填して変身する" },
  { at: 0.2, from: 0.16, to: 0.4, label: "装甲形成", detail: "第18世代・超高速戦用可変ナノマシン装甲" },
  { at: 0.5, from: 0.4, to: 0.66, label: "四肢締結", detail: "一つの閉じた円環回路として直結している" },
  { at: 0.76, from: 0.66, to: 0.86, label: "頭部閉鎖", detail: "深紅と紫の結晶、全身を引き締める黄金の縁取り" },
  { at: 1, from: 0.86, to: 1, label: "全系同期", detail: "全身装甲の形成、ビット展開、『P18』の同期を一瞬で完了" },
] as const;

export const ASSEMBLY_FORMS = {
  max: {
    label: "マックス",
    src: "/teloboros-saga/armor.webp?v=20261205",
  },
  ultra: {
    label: "ウルトラ",
    src: "/teloboros-saga/ultra-armor.webp",
  },
} as const;
export type AssemblyForm = keyof typeof ASSEMBLY_FORMS;
export type AssemblyState = {
  progress: number;
  mode: "scroll" | "manual" | "play";
  reduced: boolean;
};
export type AssemblyAction =
  | { type: "scroll" | "seek" | "link"; progress: number }
  | { type: "play" | "pause" | "resume" }
  | { type: "tick"; elapsed: number }
  | { type: "reduced"; value: boolean };

export const clampProgress = (n: number) => (Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0);
const smooth = (a: number, b: number, n: number) => {
  const t = clampProgress((n - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export function reduceAssembly(state: AssemblyState, action: AssemblyAction): AssemblyState {
  switch (action.type) {
    case "scroll":
      return state.mode === "scroll" && !state.reduced
        ? { ...state, progress: clampProgress(action.progress) }
        : state;
    case "seek":
      return { ...state, mode: "manual", progress: clampProgress(action.progress) };
    case "link":
      return state.reduced ? state : { ...state, mode: "scroll", progress: clampProgress(action.progress) };
    case "play":
      return state.reduced ? state : { ...state, mode: "play", progress: state.progress >= 0.999 ? 0 : state.progress };
    case "resume":
      return state.reduced ? state : { ...state, mode: "play" };
    case "pause":
      return { ...state, mode: "manual" };
    case "tick": {
      if (state.mode !== "play" || state.reduced) return state;
      // A hidden tab or a long frame must not jump over a whole formation phase.
      const elapsed = Number.isFinite(action.elapsed) ? Math.max(0, Math.min(64, action.elapsed)) : 0;
      const progress = clampProgress(state.progress + elapsed / ASSEMBLY_DURATION_MS);
      return { ...state, progress, mode: progress === 1 ? "manual" : "play" };
    }
    case "reduced":
      return { progress: 1, mode: "manual", reduced: action.value };
  }
}

export function assemblyScrollProgress(top: number, height: number, viewport: number, inset = 0) {
  const available = Math.max(1, viewport - inset);
  return height > available ? clampProgress((inset - top) / (height - available)) : 1;
}
export function assemblyPhase(progress: number) {
  const p = clampProgress(progress);
  // On the engine's beats: the core's seed, the skin over the body, the
  // limbs whole, the helmet and the seal, complete (ASSEMBLY_COMPLETE).
  return p >= ASSEMBLY_COMPLETE ? 4 : p >= 0.66 ? 3 : p >= 0.4 ? 2 : p >= 0.16 ? 1 : 0;
}

// The engine's beats (src/lib/rexonance-resonance.js ASSEMBLY_BEATS): the scan
// and the core's seed to 0.16, the skin over chest, waist, arms and legs to
// 0.62, the tail, ribbons, bits and the helmet to 0.82, the seal and the light
// to 0.915, complete at 0.93; the chain's ウルトラ takes over by 0.975.
export const ASSEMBLY_COMPLETE = 0.93;
const ULTRA_UPGRADE_BEGIN = 0.874;
const ULTRA_UPGRADE_END = 0.975;

/** Keep the suit-up's first nine seconds intact. The final seal leads into
 * a visible, roughly one-second upgrade on the same reversible timeline. */
export function assemblyEngineProgress(progress: number, form: AssemblyForm) {
  const p = clampProgress(progress);
  if (form !== "ultra" || p <= 0.82 || p >= ULTRA_UPGRADE_END) return p;
  if (p < ULTRA_UPGRADE_BEGIN) return 0.82 + (p - 0.82) * (0.915 - 0.82) / (ULTRA_UPGRADE_BEGIN - 0.82);
  return 0.915 + (p - ULTRA_UPGRADE_BEGIN) * (0.975 - 0.915) / (ULTRA_UPGRADE_END - ULTRA_UPGRADE_BEGIN);
}

// A rejected engine URL can stay rejected for the document's lifetime.
// Reuse the recovered module across visits, never the old scene or pose.
const loadEngine = keepRetriedImport(() => import("../../lib/teloboros-rx-engine.ts"));

type Renderer = {
  prepare(): void;
  retryImport(online?: boolean): void;
  draw(progress: number, reduced: boolean, detail: boolean): void;
  resize(): void;
  invalidate(): void;
  resetStill(): void;
  retryStill(): void;
  release(): void;
  leave(end: (completed: boolean) => void): boolean;
  cancelLeave(): void;
};

function cameraOffset(viewport: number, size: number, point: number, ratio: number, origin: number) {
  const offset = size <= viewport ? (viewport - size) / 2
    : Math.max(viewport - size, Math.min(0, viewport / 2 - point * size));
  return ratio ? Math.round((origin + offset) * ratio) / ratio - origin : offset;
}

/** Whether full motion is allowed here (the site's terms): the still tiers
 * (reduced motion, forced colours, explicit economy) keep the finished art. */
export function assemblyMotionAllowed(environment: typeof globalThis = window) {
  return ultraStarsAllowed(environment);
}

/** The close-up's zoom: the part currently seating, by progress (the engine's
 * beats), so returning to any frame restores its view. */
const CLOSE_UP = 2.4;
const FOCUS: readonly (readonly [number, number, number])[] = [
  [0, 0.5, 0.42], [0.16, 0.5, 0.27], [0.28, 0.5, 0.42], [0.4, 0.27, 0.45],
  [0.52, 0.37, 0.75], [0.62, 0.5, 0.5], [0.7, 0.5, 0.14], [0.82, 0.5, 0.15],
  [0.93, 0.5, 0.27], [1, 0.5, 0.27],
];

/** The renderer: Rexonance's suit-up engine with S-Quasar's suit
 * (src/lib/teloboros-rx-engine.ts) on the section's exact playhead. Its chunk
 * is fetched once motion is allowed; until its canvas is drawn the section
 * shows the engine's own stand-ins (the undersuit, the driver worn). */
function makeEngineRenderer(
  root: HTMLElement,
  figure: HTMLElement,
  obscured: () => boolean,
  acceptsPose: (progress: number) => boolean,
  onChange: (ready: boolean, failed: boolean) => void,
): Renderer | null {
  const host = root.querySelector<HTMLElement>(".tb-assembly__engine");
  const stage = root.querySelector<HTMLElement>(".tb-assembly__stage");
  if (!host || !stage) return null;
  const status = root.querySelector<HTMLElement>("[data-assembly-status]");
  let shown = 0;
  let painted = NaN;
  let dispose: (() => void) | null = null;
  // S-Quasar's surge and crescendo (teloboros-suit-surge.ts, its own copy of
  // Rexonance's): two canvases about the engine's, drawn at the same
  // playhead with every frame asked of the engine.
  let surge: TeloborosSurgeLayer | null = null;
  let released = false;
  let cssWidth = 1;
  let cssHeight = 1;
  let ready = false;
  let failed = false;
  let holdStill = false;
  let retryRequired = false;
  const sync = () => {
    // Max is the base suit. Only Ultra needs the separately fetched sheet,
    // and its previous paint must not start the clock while a retry is pending.
    const formLoad = host.dataset.form === "ultra" ? host.dataset.rznFormLoad : undefined;
    const nextFailed = host.dataset.rznLoad === "error" || formLoad === "error";
    const nextReady = !nextFailed && formLoad !== "loading" &&
      host.dataset.rznLoad === "ready" && host.dataset.rznState === "live" &&
      host.dataset.rznDrawnAt !== undefined && !host.dataset.rznArming &&
      (!holdStill || host.dataset.form !== "ultra" || acceptsPose(Number(host.dataset.rznDrawnAt)));
    // The still may already be visible after a timeout. Only a rejected
    // import can offer a manual retry, even though both states are "error".
    if (status && (nextFailed || failed)) {
      const message = retryRequired ? "装着演出を読み込めません。\n形態を選んで再試行"
        : formLoad === "error" && host.dataset.rznLoad === "ready"
        ? "装着演出を読み込めません。\n「ウルトラ」で再試行" : "";
      if (status.textContent !== message) status.textContent = message;
    }
    if (ready === nextReady && failed === nextFailed) return;
    // The still can finish decoding after a retry has already begun.
    if (nextFailed) holdStill = true;
    if (nextFailed || (nextReady && holdStill)) painted = NaN;
    ready = nextReady;
    failed = nextFailed;
    onChange(ready, failed);
  };
  const invalidate = () => {
    painted = NaN;
    onChange(ready, failed);
  };
  const observer = new MutationObserver(sync);
  observer.observe(host, {
    attributes: true,
    attributeFilter: ["data-form", "data-rzn-form-load", "data-rzn-load", "data-rzn-state", "data-rzn-drawn-at", "data-rzn-arming"],
  });
  // The engine's chunk is fetched once the page is idle and never while the
  // route cover is up (the entry's own engine is preparing under it).
  let idle = 0;
  let loading = false;
  let reconnected = false;
  // A chunk that never answers leaves the owner's art, not the stand-ins.
  let stalled = 0;
  const start = () => {
    idle = 0;
    if (released || loading || dispose) return;
    if (obscured()) return;
    loading = true;
    reconnected = false;
    stalled = window.setTimeout(() => {
      if (!released && !dispose) host.dataset.rznLoad = "error";
    }, 15000);
    // Only a rejection gets one fresh URL. A slow request may still arrive
    // after the still takes over, and must not start a duplicate download.
    void loadEngine({
      attempts: 2,
      base: import.meta.url,
      timeoutMs: 0,
      isCancelled: () => released || obscured(),
    }).then(
      (engine) => {
        window.clearTimeout(stalled);
        if (released) return;
        if (obscured()) {
          loading = false;
          return;
        }
        dispose = engine.mountTeloborosRxEngine(host, () => shown);
        sync();
        void import("./teloboros-suit-surge.ts").then(
          (layer) => {
            if (released) return;
            surge = layer.mountTeloborosSurge(host, {
              msAt: (progress) => progress * ASSEMBLY_DURATION_MS,
              chargeMs: 720,
              pace: "scroll",
              buildArt: true,
              // Ultra draws its own shell and stars. The late arrival of
              // a Max layer must not repaint a paused Ultra frame.
              onChange: () => { if (host.dataset.form !== "ultra") invalidate(); },
              // The armour grows as S-Quasar's skin (the page's scene only).
              skin: true,
              // …and the fire's fragments return as flocks.
              flocks: true,
            });
            invalidate();
          },
          // (Without the layer the engine's own suit-up plays.)
          () => undefined,
        );
      },
    ).catch(() => {
      window.clearTimeout(stalled);
      loading = false;
      if (released) return;
      retryRequired = !obscured() && !reconnected;
      host.dataset.rznLoad = "error";
      sync();
      // The final offline rejection can arrive just after the online event.
      if (reconnected) schedule();
    });
  };
  const schedule = () => {
    if (released || loading || dispose || idle || retryRequired || obscured()) return;
    idle =
      typeof window.requestIdleCallback === "function"
        ? window.requestIdleCallback(start, { timeout: 2500 })
        : window.setTimeout(start, 400);
  };
  schedule();
  // The stage is transformed by the camera; the figure supplies the real
  // unzoomed dimensions, including fractional CSS pixels.
  const resize = (box = figure.getBoundingClientRect()) => {
    cssWidth = Math.max(1, box.width);
    cssHeight = Math.max(1, box.height);
    painted = NaN;
    surge?.resize();
  };
  // The owner's picture for the end (it is lazy and decoded off the main
  // thread: shown the frame it is asked for, it paints two or three frames
  // late). `decoded`: the source that is ready to paint.
  const still = root.querySelector<HTMLImageElement>(".tb-assembly__still");
  let decoded = "";
  let decoding = "";
  let rejected = "";
  let stillRevision = 0;
  const stillDecoded = () => {
    // (Where a picture cannot be asked to decode, it is shown as before.)
    if (!still || typeof still.decode !== "function") return true;
    const source = still.src;
    if (decoded === source) return true;
    if (decoding !== source) {
      const revision = stillRevision;
      decoding = source;
      still.loading = "eager";
      if (rejected === source) {
        rejected = "";
        if (!still.naturalWidth) still.src = still.getAttribute("src") ?? source;
      }
      const done = (ready: boolean) => {
        if (released || revision !== stillRevision || still.src !== source) return;
        if (ready) decoded = source;
        else rejected = source;
        if (ready && (painted >= 0.999 || holdStill)) invalidate();
      };
      // Keep the engine visible if the high-resolution drawing fails. A
      // stale decode from a previous choice must never hide the live suit.
      void still.decode().then(() => done(true), () => done(false));
    }
    return false;
  };
  const draw = (progress: number, _reduced: boolean, detail: boolean) => {
    const p = clampProgress(progress);
    const animationProgress = assemblyEngineProgress(p, root.dataset.form === "ultra" ? "ultra" : "max");
    if (detail) {
      const ratio = root.dataset.mode === "manual" ? window.devicePixelRatio || 1 : 0;
      const box = ratio ? figure.getBoundingClientRect() : null;
      // Seeking changes the caption before this paint. Its grid row can
      // already have resized while ResizeObserver is still pending.
      if (box && (Math.max(1, box.width) !== cssWidth || Math.max(1, box.height) !== cssHeight)) {
        resize(box);
      }
      // The figure's rect in the stage (object-fit: contain, 2 : 3).
      const h = Math.min(cssHeight, cssWidth * 1.5);
      const w = h / 1.5;
      const left = (cssWidth - w) / 2;
      const top = (cssHeight - h) / 2;
      let index = 1;
      while (index < FOCUS.length - 1 && p > FOCUS[index][0]) index++;
      const [from, x0, y0] = FOCUS[index - 1], [to, x1, y1] = FOCUS[index];
      const t = smooth(from, to, p);
      // Snap the artwork's viewport position in a held pose, including
      // the figure's own fractional position. Motion keeps subpixel travel.
      const x = cameraOffset(cssWidth, w * CLOSE_UP, x0 + (x1 - x0) * t, ratio, box?.left ?? 0) - left * CLOSE_UP;
      const y = cameraOffset(cssHeight, h * CLOSE_UP, y0 + (y1 - y0) * t, ratio, box?.top ?? 0) - top * CLOSE_UP;
      if (ratio) stage.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${CLOSE_UP})`;
      else stage.style.transform = `translate(${x}px, ${y}px) scale(${CLOSE_UP})`;
    } else if (stage.style.transform) {
      stage.style.transform = "";
    }
    // A seek can land after a paint notification but before this frame.
    // Check again before lowering the full-size picture.
    if (holdStill && !failed) {
      sync();
      if (ready) holdStill = false;
    }
    if (painted === p) return;
    painted = p;
    shown = animationProgress;
    // The art-exact end: at rest at 100 % the owner's own picture is shown —
    // once it is decoded. Until then the engine's own last frame stands
    // (the hand-over never shows an empty stage); its decode is asked for
    // ahead, as the seal closes.
    // While retrying keep the separate full-size art until the engine
    // paints this pose. A change of form clears it through resetStill.
    if (holdStill && stillDecoded()) root.dataset.end = "fallback";
    else if (p >= 0.86 && stillDecoded() && p >= 0.999) root.dataset.end = "true";
    else delete root.dataset.end;
    if (failed) return;
    host.dispatchEvent(new Event("rexonance:assembly-frame"));
    surge?.draw(animationProgress);
  };
  resize();
  return {
    prepare: schedule,
    retryImport(online = false) {
      if (online && loading && !dispose) reconnected = true;
      if (!retryRequired) return;
      retryRequired = false;
      sync();
      schedule();
    },
    draw,
    resize,
    invalidate: () => { painted = NaN; },
    resetStill: () => {
      holdStill = false;
      stillRevision++;
      decoded = decoding = rejected = "";
      delete root.dataset.end;
    },
    retryStill: () => {
      // A failed decode stays latched through normal frames. Only another
      // press on the same suit permits a new request on a visible frame.
      if (!rejected || !decoding || still?.src !== rejected) return;
      decoding = "";
      invalidate();
    },
    // The suit leaves (the layer's retract), where the layer can play it.
    leave: (end) => {
      const begun = surge?.leave((completed) => {
        // (Whatever the leave left on the canvases: the playhead's frame again.)
        painted = NaN;
        end(completed);
      });
      return Boolean(begun);
    },
    cancelLeave: () => surge?.cancelLeave(),
    release() {
      released = true;
      window.clearTimeout(stalled);
      observer.disconnect();
      if (idle) {
        // (The id is the idle callback's where there is one, else a timer's:
        // never clear an unrelated timer that shares its number.)
        if (typeof window.requestIdleCallback === "function") window.cancelIdleCallback(idle);
        else window.clearTimeout(idle);
        idle = 0;
      }
      surge?.dispose();
      surge = null;
      dispose?.();
      dispose = null;
      if (status) status.textContent = "";
      stage.style.transform = "";
      delete root.dataset.end;
    },
  };
}

export type AssemblyCheckpoint = { form: AssemblyForm; progress: number };

export function mountTeloborosAssembly(root: HTMLElement, options: { form: AssemblyForm; onFormChange: (form: AssemblyForm) => void; checkpoint?: AssemblyCheckpoint }) {
  const still = root.querySelector<HTMLImageElement>(".tb-assembly__still");
  const host = root.querySelector<HTMLElement>(".tb-assembly__engine");
  const stage = root.querySelector<HTMLElement>(".tb-assembly__stage");
  const figure = root.querySelector<HTMLElement>(".tb-assembly__figure");
  const visual = root.querySelector<HTMLElement>(".tb-assembly__visual");
  const range = root.querySelector<HTMLInputElement>('input[type="range"]');
  const play = root.querySelector<HTMLButtonElement>("[data-assembly-play]");
  const zoom = root.querySelector<HTMLButtonElement>("[data-assembly-zoom]");
  const link = root.querySelector<HTMLButtonElement>("[data-assembly-link]");
  const output = root.querySelector<HTMLOutputElement>("output");
  const description = root.querySelector<HTMLElement>("[data-assembly-description]");
  const phases = [...root.querySelectorAll<HTMLButtonElement>("[data-assembly-phase]")];
  const forms = [...root.querySelectorAll<HTMLButtonElement>("[data-assembly-form]")];
  const nav = root.closest(".tb-page")?.querySelector<HTMLElement>(".tb-nav-shell");
  if (!still || !host || !stage || !figure || !range || !play || !link) return { dispose: () => {}, setForm: (_form: AssemblyForm) => {}, checkpoint: () => undefined };
  const morph = createAssemblyMorph(stage, { max: ASSEMBLY_FORMS.max.src, ultra: ASSEMBLY_FORMS.ultra.src });
  const media = window.matchMedia("(prefers-reduced-motion: reduce)");
  const forced = window.matchMedia("(forced-colors: active)");
  // Smooth as Rexonance (owner, 2026-12-02): the scroll is drawn through the
  // same playhead, a critically damped spring chasing the scroll's progress
  // (src/lib/scroll-playhead.js); every frame is the engine's exact moment at
  // that progress (directProgress), so scrubbing back undoes it exactly.
  const coarse = window.matchMedia("(pointer: coarse)");
  const head = new ScrollPlayhead();
  let headStamp = 0;
  const still0 = !assemblyMotionAllowed();
  const restored = !still0 && options.checkpoint?.form === options.form ? options.checkpoint : undefined;
  let state: AssemblyState = {
    progress: restored ? clampProgress(restored.progress) : 1,
    mode: restored || still0 ? "manual" : "scroll",
    reduced: still0,
  };
  let excerpt: (typeof ASSEMBLY_PHASES)[number] | undefined;
  let excerptStarted = false;
  let renderer: Renderer | null = null;
  let canvasReady = false;
  let engineFailed = false;
  let detail = false;
  let frame = 0;
  let last = 0;
  let visible = false;
  let pageHidden = false;
  let leaving = false;
  const obscured = () => pageHidden || document.hidden || Boolean(root.ownerDocument.documentElement.dataset.routeCover);
  let dirty = true;
  let disposed = false;
  let selected: AssemblyForm = options.form;
  let displayed: AssemblyForm = options.form;
  let needsResize = true;
  let topInset = 0;
  const cleanup: (() => void)[] = [];
  const listen = (target: EventTarget, type: string, handler: EventListener) => {
    target.addEventListener(type, handler, { passive: true });
    cleanup.push(() => target.removeEventListener(type, handler));
  };
  const scrollProgress = () => {
    const box = root.getBoundingClientRect();
    return assemblyScrollProgress(box.top, box.height, window.innerHeight, topInset);
  };
  const measureInset = () => {
    const position = nav ? window.getComputedStyle(nav).position : "";
    topInset = nav && (position === "sticky" || position === "fixed") ? nav.getBoundingClientRect().height : 0;
    root.style.setProperty("--assembly-top", `${topInset}px`);
  };
  // Only the track moves every frame. Keep its inherited style on the input
  // and leave the stage, labels and phase buttons alone between their beats.
  let uiProgress = -1;
  let uiPhase = -1;
  let uiPercent = -1;
  const updateUi = () => {
    if (uiProgress !== state.progress) {
      uiProgress = state.progress;
      range.style.setProperty("--assembly-progress", String(uiProgress));
      const position = String(Math.round(uiProgress * 1000));
      if (range.value !== position) range.value = position;
      const phase = assemblyPhase(uiProgress);
      const percent = Math.round(uiProgress * 100);
      if (percent !== uiPercent || phase !== uiPhase)
        range.setAttribute("aria-valuetext", `${percent}%、${ASSEMBLY_PHASES[phase].label}`);
      if (percent !== uiPercent) {
        uiPercent = percent;
        if (output) {
          const text = String(percent).padStart(3, "0");
          const node = output.firstChild;
          if (node?.nodeType === 3 && !node.nextSibling) node.nodeValue = text;
          else output.textContent = text;
        }
      }
      if (phase !== uiPhase) {
        uiPhase = phase;
        root.dataset.phase = String(phase);
        if (description) description.textContent = ASSEMBLY_PHASES[phase].detail;
        for (const [i, button] of phases.entries()) {
          const active = String(i === phase);
          if (button.dataset.active !== active) button.dataset.active = active;
          if (button.getAttribute("aria-pressed") !== active) button.setAttribute("aria-pressed", active);
        }
      }
    }
    if (root.dataset.mode !== state.mode) {
      root.dataset.mode = state.mode;
      play.setAttribute("aria-pressed", String(state.mode === "play"));
    }
    if (root.dataset.reduced !== String(state.reduced)) root.dataset.reduced = String(state.reduced);
    const playLabel = state.mode === "play" ? "一時停止" : excerpt
      ? (excerptStarted ? "再開" : "工程を再生")
      : state.progress >= 0.999 ? "もう一度再生" : "再生";
    if (play.textContent !== playLabel) play.textContent = playLabel;
    const label = excerpt ? excerpt.label + "の" + playLabel : null;
    if (play.getAttribute("aria-label") !== label) {
      if (label) play.setAttribute("aria-label", label);
      else play.removeAttribute("aria-label");
    }
    const disabled = !renderer || state.reduced || engineFailed;
    if (play.disabled !== disabled) play.disabled = disabled;
    if (zoom && zoom.disabled !== !renderer) zoom.disabled = !renderer;
    const hideLink = state.mode === "scroll" || state.reduced;
    if (link.hidden !== hideLink) link.hidden = hideLink;
  };
  const stop = () => {
    if (frame) window.cancelAnimationFrame(frame);
    frame = 0;
    last = 0;
    headStamp = 0;
  };
  const schedule = () => {
    if (!disposed && !frame && visible && !obscured()) frame = window.requestAnimationFrame(tick);
  };
  const dispatch = (action: AssemblyAction) => {
    if (action.type === "seek" || action.type === "link" || action.type === "reduced") {
      excerpt = undefined;
      excerptStarted = false;
    }
    if (leaving) renderer?.cancelLeave();
    state = reduceAssembly(state, action);
    if (morph.active && (state.progress < 0.975 || state.reduced)) morph.settle();
    dirty = true;
    updateUi();
    schedule();
  };
  function tick(now: number) {
    frame = 0;
    if (disposed || !visible || obscured()) { last = 0; return; }
    if (needsResize) { measureInset(); renderer?.resize(); needsResize = false; dirty = true; }
    if (state.mode === "scroll") {
      const dt = headStamp && now > headStamp ? now - headStamp : 1000 / 60;
      headStamp = now;
      const target = scrollProgress();
      const shown = state.reduced ? head.snap(target) : head.follow(target, dt, coarse.matches ? PLAYHEAD.omegaTouch : PLAYHEAD.omega);
      const next = reduceAssembly(state, { type: "scroll", progress: shown });
      dirty ||= next.progress !== state.progress;
      state = next;
      if (morph.active && state.progress < 0.975) morph.settle();
    } else if (state.mode === "play" && canvasReady) {
      state = reduceAssembly(state, { type: "tick", elapsed: last ? now - last : 0 });
      if (excerpt && state.progress >= excerpt.to) {
        state = reduceAssembly(state, { type: "seek", progress: excerpt.to });
        excerptStarted = false;
      }
      dirty = true;
    }
    last = now;
    if (dirty) {
      updateUi();
      renderer?.draw(state.progress, state.reduced, detail);
      if (!leaving) delete root.dataset.leaving;
      dirty = false;
    }
    if (state.mode === "play" && canvasReady) schedule();
    else last = 0;
    // The playhead still easing onto the scroll: the next frame follows on.
    if (state.mode === "scroll" && !head.settled) schedule();
    else headStamp = 0;
  }
  const engineForm = (form: AssemblyForm) => (form === "max" ? "standard" : form);
  let stars: ReturnType<typeof startUltraStars> | null = null;
  const cancelStars = () => {
    stars?.stop();
    stars = null;
  };
  const applyForm = (form: AssemblyForm) => {
    displayed = form;
    root.dataset.form = form;
    host.dataset.form = engineForm(form);
    if (still.getAttribute("src") !== ASSEMBLY_FORMS[form].src) {
      renderer?.resetStill();
      still.removeAttribute("srcset");
      still.src = ASSEMBLY_FORMS[form].src;
    }
    still.alt = RIDER_NAME + "・" + ASSEMBLY_FORMS[form].label + "の全身装甲";
    renderer?.invalidate();
    dirty = true;
    schedule();
  };
  const figureVisible = () => {
    const box = figure.getBoundingClientRect();
    return box.bottom > topInset && box.top < window.innerHeight;
  };
  // The manual switch morphs the completed suit, including in the close-up.
  // Earlier in the suit-up, the scroll renderer shows the chosen form at its beat.
  const showForm = (form: AssemblyForm, animate = false) => {
    if (leaving) {
      renderer?.cancelLeave();
      animate = false;
    }
    if (excerpt && selected !== form) {
      excerpt = undefined;
      excerptStarted = false;
      if (state.mode === "play") dispatch({ type: "pause" });
    }
    selected = form;
    for (const button of forms) button.setAttribute("aria-pressed", String(button.dataset.assemblyForm === form));
    if (
      animate &&
      !obscured() &&
      figureVisible() &&
      state.progress >= 0.975 &&
      assemblyMotionAllowed()
    ) {
      if (morph.active) stars?.retire();
      morph.switchTo(displayed, form, {
        start: (fresh) => {
          if (detail || !fresh) return;
          stars = startUltraStars({
            kind: form === "ultra" ? "gather" : "disperse",
            figure,
            fit: "contain",
            positionY: 0.5,
            natural: { width: 1024, height: 1536 },
            target: ASSEMBLY_FORMS.ultra.src,
            core: [0.507, 0.243],
            within: visual ?? figure,
            swap: () => undefined,
          });
        },
        finish: () => {
          cancelStars();
          if (selected === form) applyForm(form);
        },
      });
      return;
    }
    cancelStars();
    morph.settle();
    applyForm(form);
  };
  const resetZoom = () => {
    detail = false;
    if (zoom) zoom.textContent = "接合を拡大";
    delete root.dataset.view;
  };
  const mountRenderer = () => {
    if (renderer || disposed) return;
    // While following a scroll the engine may legitimately be a frame
    // behind. A held pose can wait for the exact frame that was requested.
    const acceptsPose = (at: number) =>
      state.mode === "scroll" || at === assemblyEngineProgress(state.progress, displayed);
    renderer = makeEngineRenderer(root, figure, obscured, acceptsPose, (ready, failed) => {
      if (disposed) return;
      if (!ready) last = 0;
      canvasReady = ready;
      engineFailed = failed;
      if (failed && detail) resetZoom();
      if (failed && state.mode === "play") state = reduceAssembly(state, { type: "pause" });
      if (ready) root.dataset.render = "canvas";
      else delete root.dataset.render;
      dirty = true;
      updateUi();
      schedule();
    });
    needsResize = true;
  };
  const dropRenderer = () => {
    renderer?.release();
    renderer = null;
    canvasReady = engineFailed = false;
    resetZoom();
    delete root.dataset.render;
  };
  root.dataset.enhanced = "true";
  for (const button of [...phases, ...forms]) button.disabled = false;
  range.disabled = false;
  listen(range, "input", () => dispatch({ type: "seek", progress: Number(range.value) / 1000 }));
  // 「もう一度再生」 over the finished suit: the suit leaves first (the layer's
  // retract, about 1.6 s on its own clock: the one exception to the scene's
  // closed form), then the play starts from the bare body. Where it cannot
  // play (no skin, ウルトラ's art, the still tiers) the play starts at once.
  const endLeaving = (completed: boolean) => {
    leaving = false;
    if (disposed) return;
    if (completed) {
      last = 0;
      dispatch({ type: "play" });
    } else {
      delete root.dataset.leaving;
      dirty = true;
      schedule();
    }
  };
  listen(play, "click", () => {
    if (leaving) return;
    morph.settle();
    last = 0;
    if (excerpt && state.mode !== "play") {
      if (state.reduced || engineFailed || !renderer || obscured()) return;
      if (!excerptStarted) state = reduceAssembly(state, { type: "seek", progress: excerpt.from });
      excerptStarted = true;
      // The excerpt owns both endpoints, even inside the full replay threshold.
      dispatch({ type: "resume" });
      return;
    }
    if (state.mode !== "play" && state.progress >= 0.999 && !state.reduced && renderer?.leave(endLeaving)) {
      leaving = true;
      root.dataset.leaving = "";
      return;
    }
    dispatch({ type: state.mode === "play" ? "pause" : "play" });
  });
  if (zoom) listen(zoom, "click", () => {
    if (!renderer) return;
    detail = !detail;
    root.dataset.view = detail ? "detail" : "full";
    zoom.textContent = detail ? "全身に戻す" : "接合を拡大";
    renderer.invalidate();
    dirty = true;
    schedule();
  });
  listen(link, "click", () => { head.reset(); dispatch({ type: "link", progress: scrollProgress() }); });
  phases.forEach((button, i) => listen(button, "click", () => {
    const phase = ASSEMBLY_PHASES[i];
    dispatch({ type: "seek", progress: phase.at });
    if (!state.reduced) {
      excerpt = phase;
      updateUi();
    }
  }));
  forms.forEach((button) => listen(button, "click", () => {
    const form = button.dataset.assemblyForm as AssemblyForm;
    renderer?.retryImport();
    if (form === selected && form === "ultra") {
      renderer?.retryStill();
      if (engineFailed && host.dataset.rznFormLoad === "error")
        host.dispatchEvent(new Event("rexonance:assembly-form-retry"));
      return;
    }
    if (form in ASSEMBLY_FORMS && form !== selected) {
      // The section's own Ultra control plays its assembly from the undersuit.
      // A choice elsewhere only changes the selected form via setForm.
      if (form === "ultra" && !engineFailed && figureVisible() && assemblyMotionAllowed()) {
        showForm(form);
        last = 0;
        dispatch({ type: "seek", progress: 0 });
        dispatch({ type: "play" });
      } else {
        showForm(form, true);
      }
      options.onFormChange(form);
    }
  }));
  forms.forEach((button) => {
    const warm = () => { if (assemblyMotionAllowed()) morph.warm(); };
    listen(button, "pointerenter", warm);
    listen(button, "focus", warm);
  });
  const syncVisibility = () => {
    if (!visible || obscured()) {
      renderer?.cancelLeave();
      morph.settle();
      stop();
    } else { renderer?.prepare(); dirty = true; schedule(); }
  };
  const visibility = () => {
    const box = root.getBoundingClientRect();
    visible = box.bottom > topInset && box.top < window.innerHeight;
    syncVisibility();
  };
  const observer = typeof IntersectionObserver === "function" ? new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    syncVisibility();
  }) : null;
  observer?.observe(root);
  const warmObserver = typeof IntersectionObserver === "function" ? new IntersectionObserver(([entry], active) => {
    if (!entry.isIntersecting || !assemblyMotionAllowed()) return;
    morph.warm();
    active.disconnect();
  }, { rootMargin: "160px 0px" }) : null;
  warmObserver?.observe(figure);
  listen(window, "scroll", () => {
    if (!observer) visibility();
    if (morph.active && !figureVisible()) morph.settle();
    if (state.mode === "scroll") {
      if (leaving && scrollProgress() < 0.999) renderer?.cancelLeave();
      dirty = true;
      schedule();
    }
  });
  listen(window, "resize", () => { needsResize = true; head.reset(); visibility(); });
  listen(document, "visibilitychange", visibility);
  listen(window, "online", () => renderer?.retryImport(true));
  listen(window, "pageshow", () => { pageHidden = false; needsResize = true; visibility(); });
  listen(window, "pagehide", () => {
    pageHidden = true;
    if (state.mode === "play") dispatch({ type: "pause" });
    syncVisibility();
  });
  // The still tiers follow the preference live: the engine goes, the
  // finished art stays (and comes back with full motion).
  const preference = () => {
    const still1 = !assemblyMotionAllowed();
    if (still1) dropRenderer();
    else mountRenderer();
    last = 0;
    dispatch({ type: "reduced", value: still1 });
  };
  listen(media, "change", preference);
  listen(forced, "change", preference);
  const html = new MutationObserver(() => {
    if (!assemblyMotionAllowed() !== state.reduced) preference();
    syncVisibility();
  });
  html.observe(document.documentElement, { attributes: true, attributeFilter: ["data-world-effects", "data-site-motion-disabled", "data-route-cover"] });
  const resizeObserver = typeof ResizeObserver === "function" ? new ResizeObserver(() => {
    needsResize = true;
    dirty = true;
    schedule();
  }) : null;
  resizeObserver?.observe(root);
  // A caption can resize the figure's grid row without resizing the runway.
  resizeObserver?.observe(figure);
  if (nav) resizeObserver?.observe(nav);
  measureInset();
  showForm(options.form);
  if (!state.reduced) mountRenderer();
  visibility();
  updateUi();
  const dispose = () => {
    disposed = true;
    morph.dispose();
    cancelStars();
    stop();
    observer?.disconnect();
    warmObserver?.disconnect();
    resizeObserver?.disconnect();
    html.disconnect();
    cleanup.forEach((fn) => fn());
    dropRenderer();
    delete root.dataset.leaving;
    delete root.dataset.enhanced;
  };
  return {
    dispose,
    checkpoint(): AssemblyCheckpoint | undefined {
      if (state.reduced || state.mode === "scroll") return undefined;
      return { form: selected, progress: state.progress };
    },
    setForm(form: AssemblyForm) {
      if (!disposed && form !== selected) showForm(form, true);
    },
  };
}
