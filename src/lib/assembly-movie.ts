/** The auto transformation movie (owner, 2026-10-23: 「自動変身ムービーも速度
 * 調整機能付きでつけて。レクソナンスにもこの機能は実装。」).
 *
 * `mountAssemblyMovie(control, runway)` wires the movie control
 * (rexonance-assembly-movie.tsx, beside the Rexonance and FAR FROM
 * runways) to its scroll suit-up. 再生 plays the suit-up from the runway's
 * start to its end over MOVIE_DURATION_MS at the chosen speed (0.5× … 2×);
 * 一時停止 holds it; 最初から starts it over; the scrubber seeks.
 *
 * The movie drives the page's scroll, never a second playhead: each frame
 * it scrolls the page (instantly, under the sticky frame) to the position
 * the suit-up's progress stands at, and the engine draws that progress as
 * it draws any scroll — the same frames, the same HUD, the same flags, the
 * selector's form, the Guide's status. So the picture and the page never
 * disagree: when the movie ends the reader is at the runway's end, as
 * after a scroll, and taking the wheel mid-movie continues from exactly
 * where the picture is, with nothing to catch up or snap back. (A playhead
 * decoupled from the scroll would leave the page behind the picture; the
 * first scroll after it would run the suit-up back to wherever the page
 * had stayed.)
 *
 * The reader's own input ends the movie's turn at once: a wheel, a touch,
 * a scroll key outside the control, or a scroll that lands anywhere but
 * where the movie put the page (a scrollbar drag). The control pauses and
 * the scroll is the reader's again; nothing fights.
 *
 * The control shows while the runway's frame is pinned (MOVIE_SHOW_AT of
 * what of it fits the window in view), or while the keyboard's focus is on it. It is live
 * as soon as this controller mounts (owner, 2026-10-23: 「自動変身再生が必ず
 * 読み込まれ、正常に動作する様にして。」): a 再生 pressed before the scene's
 * assets are ready is queued — the control reads 読み込み中 (aria-busy), the
 * engine is asked to prepare now (MOVIE_WAKE_EVENT), and the movie starts
 * by itself once the runway reads ready. A failed preparation is retried
 * through the engine's own retry (MOVIE_RETRY_EVENT, the guide's
 * 素材を再読み込み) with a backoff; when the retries run out the control
 * reads 再読み込み, and pressing it reloads the page: a chunk whose fetch
 * failed, or a chunk it imports, stays failed for this document (its
 * module map), and only a fresh one fetches it again; the router's scroll
 * restoration keeps the reading position. A scene that recovers by itself
 * meanwhile (the network back) reads 再生 again. Nothing fails silently.
 *
 * The still tiers (data-tier="still": the runway reads data-rzn-load
 * "static" — reduced motion, forced colours, economy, Save-Data, 2G — or
 * it has no pinned travel) hide the control: the runway is one still and
 * there is no sequence to play (stepping through stills would need
 * per-beat pictures the still tiers deliberately never download). The
 * sheets hide it by the same rules before this controller arrives. Nothing
 * here runs on the startup path: the component imports this chunk once the
 * page is idle, or sooner on the reader's approach.
 */

import { advanceFarFromPlayback, FAR_FROM_FORM_WINDOW } from "./far-from-form-playback.ts";
import { createOnlineReload } from "./reload-when-online.ts";
import {
  assemblyRestartAllowed,
  MOVIE_SCROLL_KEYS,
  MOVIE_TOUCH_SLOP,
  scrollsThePage,
  REXONANCE_RESTART_EVENT,
  watchRexonanceMovieNavigation,
  watchAssemblyRestart,
} from "./rexonance-assembly-replay.ts";

/** The movie's base length at 1× (ms): the suit-up's twelve beats at a pace
 * the eye can follow — the fire about 3 s, each armour group about 3 s,
 * the seal, the ignition and the chosen form's change about 3 s. */
export const MOVIE_DURATION_MS = 24000;
/** The scrubber's resolution (steps over the runway). */
export const MOVIE_SEEK_STEPS = 200;
/** How far (px) the page may stand from where the movie put it before the
 * difference reads as the viewer's own scroll. */
export const MOVIE_SCROLL_TOLERANCE = 2;
/** The clear space kept between the pill and a selector rail docked beside it. */
export const MOVIE_RAIL_GAP = 10;
/** What it clears: the form selector rails (tablists), and the links that
 * follow the runway (/far-from-saga's form buttons, /rexonance-saga's
 * #assembly-replay). */
export const MOVIE_RAIL_SELECTOR =
  '[role="tablist"], .ffs-assembly-controls > :is(a, button), .rxs-assembly-footer .rxs-assembly-controls > a';
/** The share of the frame in view before the control shows (of what of the
 * frame fits the window). */
export const MOVIE_SHOW_AT = 0.6;
/** The observer's thresholds: every twentieth, so the share is read near
 * MOVIE_SHOW_AT whatever the frame's height against the window's. */
export const MOVIE_SHOW_THRESHOLDS: readonly number[] = Object.freeze(
  Array.from({ length: 21 }, (_, k) => k / 20),
);
/** How long (ms) the opened sheet waits, untouched, before it closes. */
export const MOVIE_IDLE_COLLAPSE_MS = 4000;
/** The figure's picture: height over width (the canvas and the stills). */
export const MOVIE_FIGURE_ASPECT = 1040 / 693;
/** The play button's label by state. */
export const MOVIE_PLAY_LABELS = Object.freeze({
  play: "再生",
  pause: "一時停止",
  loading: "読み込み中",
  retry: "再読み込み",
});
/** The longest step (ms) one frame may advance the movie by: a hitch on a
 * slow device is caught up (the movie keeps its length), a long stall (a
 * frozen tab) is not jumped over. */
export const MOVIE_MAX_STEP_MS = 1000;
/** How long (ms) after a resize or a rotation a scroll the movie did not
 * make is still the layout settling, not the reader. */
export const MOVIE_RESIZE_GRACE_MS = 700;
export { MOVIE_SCROLL_KEYS, MOVIE_TOUCH_SLOP };
/** A queued 再生's retries of a failed preparation (ms before each): when
 * they run out the control reads 再読み込み. */
export const MOVIE_LOAD_RETRY_DELAYS: readonly number[] = Object.freeze([
  1000, 2500, 5000, 10000, 15000,
]);
/** While a 再生 waits, the engine is reminded this often (ms). */
export const MOVIE_WAKE_INTERVAL_MS = 4000;
/** The events the movie sends the runway's engine: prepare now (the reader
 * asked to play, or is about to), and retry a failed preparation. */
export const MOVIE_WAKE_EVENT = "rexonance:assembly-wake";
export const MOVIE_RETRY_EVENT = "rexonance:assembly-retry";
/** Before a play from the start, the runway is asked whether its suit
 * leaves on a sequence of its own (Rexonance's retract, 2026-11-11): a
 * cancelable event whose `detail.done(ok)` the page calls when that
 * sequence is over (ok: play now; false: the reader took the scroll). A
 * page that does not cancel it (every other page) plays at once, as ever;
 * a page that never answers is not waited for past the wait below. */
export const MOVIE_LEAVE_EVENT = "rexonance:assembly-leave";
export const MOVIE_LEAVE_WAIT_MS = 3000;
/** The reader took the playhead while the suit was leaving (the scrubber, a
 * scroll): the runway is told, so its sequence ends there and then. */
export const MOVIE_LEAVE_CANCEL_EVENT = "rexonance:assembly-leave-cancel";

export type MovieState = "idle" | "loading" | "playing" | "paused" | "ended" | "error";

/** One controller per control: a second mount disposes the first. */
const mounted = new WeakMap<HTMLElement, () => void>();

type MovieEnvironment = Pick<
  Window,
  | "requestAnimationFrame"
  | "cancelAnimationFrame"
  | "addEventListener"
  | "removeEventListener"
  | "scrollTo"
  | "scrollY"
  | "innerHeight"
  | "getComputedStyle"
> & {
  setTimeout?: (callback: () => void, ms: number) => unknown;
  clearTimeout?: (id: never) => void;
  setInterval?: (callback: () => void, ms: number) => unknown;
  clearInterval?: (id: never) => void;
  document: Document;
  location?: Pick<Location, "reload">;
  navigator?: Pick<Navigator, "onLine">;
  matchMedia?: Window["matchMedia"];
  IntersectionObserver?: typeof IntersectionObserver;
  MutationObserver?: typeof MutationObserver;
};

const clamp01 = (value: number) => (value < 0 ? 0 : value > 1 ? 1 : value);

export function mountAssemblyMovie(
  control: HTMLElement | null,
  runway: HTMLElement | null,
  environment: MovieEnvironment = window,
): () => void {
  if (!control || !runway) return () => {};
  // (function declarations below do not keep the guard's narrowing)
  const host: HTMLElement = control;
  const strip: HTMLElement = runway;
  const { document } = environment;
  const frame = runway.querySelector<HTMLElement>(".rzn-frame");
  const play = control.querySelector<HTMLButtonElement>(".rzn-movie-play");
  // The pill (phones, tablets, short windows): 再生／一時停止 with the
  // progress ring, and the speed, whose tap opens the sheet.
  const mini = control.querySelector<HTMLButtonElement>(".rzn-movie-mini");
  const pill = mini?.parentElement ?? null;
  const toggle = control.querySelector<HTMLButtonElement>(".rzn-movie-toggle");
  const speedNow = control.querySelector<HTMLElement>(".rzn-movie-speed-now");
  const restart = control.querySelector<HTMLButtonElement>(".rzn-movie-restart");
  const radios = [...control.querySelectorAll<HTMLButtonElement>('[role="radio"]')];
  const clip = control.querySelector<HTMLSelectElement>(".rzn-movie-clip");
  const seek = control.querySelector<HTMLInputElement>(".rzn-movie-seek input");
  if (!frame || !play) return () => {};
  // A second mount on the same control (a remount before the first one's
  // cleanup) takes over: never two controllers on one control.
  mounted.get(control)?.();
  const later = (callback: () => void, ms: number): unknown =>
    (environment.setTimeout ?? globalThis.setTimeout)(callback, ms);
  const cancelLater = (id: unknown) => {
    if (id) (environment.clearTimeout ?? globalThis.clearTimeout)(id as never);
  };
  const every = (callback: () => void, ms: number): unknown =>
    (environment.setInterval ?? globalThis.setInterval)(callback, ms);
  const cancelEvery = (id: unknown) => {
    if (id) (environment.clearInterval ?? globalThis.clearInterval)(id as never);
  };
  const now = () => Date.now();

  let disposed = false;
  let state: MovieState = "idle";
  let speed = 1;
  // The movie's clock, in the runway's progress (0–1).
  let progress = 0;
  let clipEnd = 1;
  let clipForm: string | undefined;
  let lastStamp = 0;
  let rafId = 0;
  // Where the movie last put the page, and the frame before (a scroll event
  // for a frame's scroll arrives with the next frame).
  let expectedY = NaN;
  let previousY = NaN;
  let scrubbing = false;
  let shown = false;
  // Scroll events that landed away from where the movie put the page: two
  // in a row are the reader's (a scrollbar drag); one alone may be a stray
  // (a smooth scroll ending, a layout settling).
  let strays = 0;
  // Where the runway stood in the window at the last scroll event.
  let viewTop = Number.NaN;
  // Scrolls landing before this time are the layout settling (a resize).
  let graceUntil = 0;
  // A 再生 waiting for the scene: where it starts ("here": wherever the page
  // stands when the scene is ready), its retries, its reminder.
  let queued: number | "here" | null = null;
  let queuedRestart: ReturnType<typeof watchAssemblyRestart> | null = null;
  let waitingForOnline = false;
  let retries = 0;
  let retryTimer: unknown = 0;
  let wakeTimer: unknown = 0;
  // Paused by a hidden page (or the page leaving): resumed when it is back.
  let resumeOnShow = false;
  let touchStart: { x: number; y: number } | null = null;
  let pinTop = 0;
  let travel = 0;
  let top = 0;
  let turnFrame = 0;
  const cancelTurn = () => {
    if (turnFrame) environment.cancelAnimationFrame(turnFrame);
    turnFrame = 0;
  };

  const labelOf = (value: MovieState) =>
    value === "playing"
      ? MOVIE_PLAY_LABELS.pause
      : value === "loading"
        ? MOVIE_PLAY_LABELS.loading
        : value === "error"
          ? MOVIE_PLAY_LABELS.retry
          : MOVIE_PLAY_LABELS.play;
  const setState = (next: MovieState) => {
    if (state === next) return;
    state = next;
    control.dataset.state = next;
    const label = labelOf(next);
    if (play.textContent !== label) play.textContent = label;
    if (mini && mini.getAttribute("aria-label") !== label) mini.setAttribute("aria-label", label);
    if (next === "loading") control.setAttribute("aria-busy", "true");
    else control.removeAttribute("aria-busy");
  };
  control.dataset.state = state;

  /* ---------------- the runway's geometry ---------------- */
  const measure = () => {
    pinTop = Number.parseFloat(environment.getComputedStyle(frame).top) || 0;
    travel = runway.offsetHeight - frame.offsetHeight;
    top = runway.getBoundingClientRect().top + environment.scrollY - pinTop;
  };
  /** The room beside the figure, from its box (the frame's --rzn-fig-*: the
   * picture's height is the smaller of fig-h of the frame and fig-w of its
   * width, standing on fig-x with its foot fig-b above the frame's), for the
   * sheet's width and the rail's place: custom properties on the control. */
  const place = () => {
    const style = control.style;
    if (!style) return;
    const styles = environment.getComputedStyle(frame);
    const read = (name: string) => Number.parseFloat(styles.getPropertyValue?.(name) ?? "");
    const h = read("--rzn-fig-h");
    const w = read("--rzn-fig-w");
    const x = read("--rzn-fig-x");
    const b = read("--rzn-fig-b");
    const width = frame.offsetWidth || document.documentElement?.clientWidth || 0;
    const height = frame.offsetHeight;
    if (![h, w, x, b].every(Number.isFinite) || width <= 0 || height <= 0) return;
    const figureHeight = Math.min(height * h, width * w * MOVIE_FIGURE_ASPECT);
    const figureWidth = figureHeight / MOVIE_FIGURE_ASPECT;
    const left = width * x - figureWidth / 2;
    const frameLeft = frame.getBoundingClientRect?.().left ?? 0;
    const viewportWidth = document.documentElement?.clientWidth || width;
    const pin = Number.parseFloat(styles.top) || 0;
    const set = (name: string, value: number) =>
      style.setProperty(name, `${Math.max(0, Math.round(value))}px`);
    set("--mc-left-room", frameLeft + left);
    set("--mc-right-room", viewportWidth - (frameLeft + left + figureWidth));
    set("--mc-fig-top", pin + height * (1 - b) - figureHeight);
    // Where the HUD's call ends (the stacked tiers' rail starts below it).
    const call = runway.querySelector<HTMLElement>(".rzn-call");
    if (call) set("--mc-call-bottom", call.getBoundingClientRect().bottom);
  };
  /** Controls docked at the foot of the window where the pill stands (the
   * form selector rail, the links under it): the pill rises to the lowest
   * place clear of them (--mc-lift), so every tab and link stays whole and
   * tappable. Its resting place is read back from where it stands less the
   * lift it already has. */
  let lift = 0;
  const clearRails = () => {
    const rails = document.querySelectorAll?.(MOVIE_RAIL_SELECTOR);
    // The pill stands in the small tiers; the wide, tall windows dock the
    // sheet itself at the same foot.
    let pillBox = pill?.getBoundingClientRect?.();
    let pilled = true;
    if (pillBox && pillBox.width <= 0) {
      pilled = false;
      pillBox = pill?.nextElementSibling?.getBoundingClientRect?.();
    }
    if (!rails || !pillBox || pillBox.width <= 0 || !control.style) return;
    const gap = MOVIE_RAIL_GAP;
    const baseBottom = pillBox.bottom + lift;
    const baseTop = pillBox.top + lift;
    // Either side's corner (the pill steps left when lifted: both are tested,
    // so the side it stands on never decides whether it lifts).
    const width = document.documentElement?.clientWidth || 0;
    const spans = [[pillBox.left, pillBox.right]];
    if (pilled && width > 0) spans.push([width - pillBox.right, width - pillBox.left]);
    const boxes: { top: number; bottom: number }[] = [];
    for (const rail of rails) {
      if (control.contains?.(rail)) continue;
      const box = rail.getBoundingClientRect();
      if (box.width <= 0 || box.height <= 0) continue;
      if (!spans.some(([left, right]) => box.left < right + gap && box.right > left - gap)) continue;
      boxes.push(box);
    }
    // The lowest lift (at least none) that clears them all: the pill's top
    // and bottom each against the controls' edges.
    const clear = (up: number) =>
      boxes.every((box) => baseBottom - up + gap <= box.top || baseTop - up - gap >= box.bottom);
    let next = 0;
    if (!clear(0)) {
      const candidates = boxes
        .flatMap((box) => [baseBottom - box.top + gap, baseTop - box.bottom - gap])
        .filter((up) => up > 0)
        .sort((a, b) => a - b);
      next = candidates.find(clear) ?? candidates.at(-1) ?? 0;
    }
    next = Math.round(next);
    if (next === lift) return;
    lift = next;
    control.style.setProperty("--mc-lift", `${next}px`);
    // Lifted, the pill leaves the right corner (the floating menu button
    // stands above it there) for the left, as in the landscape tiers.
    if (next > 0) control.dataset.lifted = "true";
    else delete control.dataset.lifted;
  };
  const rexonance = runway.id === "assembly-runway";
  const readProgress = () => {
    if (travel <= 0) return 1;
    const distance = pinTop - runway.getBoundingClientRect().top;
    // A fractional pin can put the final frame just short of its CSS pixel.
    if (rexonance && distance >= travel - 1) return 1;
    return clamp01(distance / travel);
  };
  const maxScroll = () =>
    Math.max(0, (document.documentElement?.scrollHeight ?? 0) - environment.innerHeight);
  /** Puts the page where progress `q` stands on the runway. */
  const scrollTo = (q: number) => {
    const y = Math.min(top + travel * q, maxScroll());
    previousY = expectedY;
    expectedY = y;
    environment.scrollTo({ top: y, behavior: "instant" as ScrollBehavior });
  };

  /* ---------------- the scrubber ---------------- */
  const syncSeek = (q: number) => {
    // The pill's progress ring (a share of 100).
    control.style?.setProperty("--rzn-movie-p", String(Math.round(q * 1000) / 10));
    if (!seek || scrubbing) return;
    const value = String(Math.round(q * MOVIE_SEEK_STEPS));
    if (seek.value !== value) seek.value = value;
    const text = `${Math.round(q * 100)}%`;
    if (seek.getAttribute("aria-valuetext") !== text) seek.setAttribute("aria-valuetext", text);
  };

  // After a finished movie, scrolling back is a seek too. The next 再生
  // resumes from this position, while 最初から keeps its explicit restart.
  const syncStoppedSeek = () => {
    if (travel <= 0) measure();
    const at = readProgress();
    if (rexonance && state === "ended" && at < 1) setState("paused");
    syncSeek(at);
  };

  /* ---------------- the clock ---------------- */
  const farFrom = runway.id === "far-from-assembly-runway";
  let preciseFrame = false;
  const syncFilmFrame = (at: number | null) => {
    if ((!farFrom && !rexonance) || (at === null && !preciseFrame)) return;
    preciseFrame = at !== null;
    runway.dispatchEvent(new CustomEvent("rexonance:assembly-film-frame", { detail: at }));
  };
  const stop = () => {
    syncFilmFrame(null);
    if (rafId) environment.cancelAnimationFrame(rafId);
    rafId = 0;
    lastStamp = 0;
  };
  // Rexonance's change into MAX or ULTRA runs on a clock of its own past the
  // scroll's end: the movie plays, and can be paused, until it is out.
  const changing = () => rexonance && "rznChanging" in runway.dataset;
  const pause = () => {
    if (state !== "playing") return;
    stop();
    setState(progress >= 1 && !changing() ? "ended" : "paused");
  };
  const tick = (stamp: number) => {
    rafId = 0;
    if (disposed || scrubbing || state !== "playing") return;
    if (lastStamp) {
      // A hitch is caught up (the movie keeps its length on a slow device);
      // a stall is not jumped over.
      const dt = Math.min(MOVIE_MAX_STEP_MS, Math.max(0, stamp - lastStamp));
      progress = farFrom
        ? advanceFarFromPlayback(progress, dt * speed, MOVIE_DURATION_MS, runway.dataset.form ?? "standard")
        : clamp01(progress + (dt * speed) / MOVIE_DURATION_MS);
    }
    progress = Math.min(progress, clipEnd);
    lastStamp = stamp;
    // The runway is measured each frame: the page above it may settle
    // (images, fonts, content-visibility, scroll anchoring) or the window
    // change, and the movie's scroll follows the runway, never a stale
    // offset.
    measure();
    scrollTo(progress);
    // Pixel-rounded scrolling can give a whole Ultra segment only 20–30
    // distinct positions. The engine can paint the movie's exact fraction.
    const [a, b] = FAR_FROM_FORM_WINDOW;
    // Carry the same fraction as the scroll command. On a short phone
    // runway a half-speed nanite flight spans several paints per CSS pixel.
    const showFraction = rexonance
      ? runway.dataset.form === "standard" && progress < 0.9
      : runway.dataset.form !== "standard" && progress >= a && progress < b;
    syncFilmFrame(showFraction ? progress : null);
    syncSeek(progress);
    if (progress >= clipEnd && changing()) {
      rafId = environment.requestAnimationFrame(tick);
      return;
    }
    if (progress >= clipEnd) {
      stop();
      setState(progress >= 1 ? "ended" : "paused");
      clipEnd = 1;
      return;
    }
    rafId = environment.requestAnimationFrame(tick);
  };
  const loadOf = () => runway.dataset.rznLoad || "waiting";
  const ready = () => loadOf() === "ready";
  /** No sequence to play: the still tiers, or a runway with no travel. */
  const still = () => loadOf() === "static" || runway.offsetHeight - frame.offsetHeight <= 0;
  const start = (from: number) => {
    if (!ready()) return;
    clearQueue();
    measure();
    progress = clamp01(from);
    scrollTo(progress);
    syncSeek(progress);
    setState("playing");
    strays = 0;
    resumeOnShow = false;
    stop();
    rafId = environment.requestAnimationFrame(tick);
  };
  /** Where 再生 starts from the page as it stands: at the end, the start. */
  const here = () => {
    measure();
    const at = readProgress();
    return at >= 1 && !changing() ? 0 : at;
  };

  /* ---------------- a 再生 waiting for the scene ---------------- */
  /** An event to the engine; `keep`: the movie's own backoff, which keeps
   * the engine's slow requests going (the reader's press starts them over). */
  const send = (type: string, keep = false) => {
    if (typeof runway.dispatchEvent !== "function") return;
    if (keep && typeof CustomEvent === "function")
      runway.dispatchEvent(new CustomEvent(type, { detail: { keep: true } }));
    else if (typeof Event === "function") runway.dispatchEvent(new Event(type));
  };
  function stopWaiting() {
    if (waitingForOnline) {
      environment.removeEventListener("online", resumeRestart);
      waitingForOnline = false;
    }
    cancelLater(retryTimer);
    retryTimer = 0;
    cancelEvery(wakeTimer);
    wakeTimer = 0;
  }
  function clearQueue() {
    queued = null;
    queuedRestart?.stop();
    queuedRestart = null;
    stopWaiting();
  }
  function resumeRestart() {
    if (!queuedRestart || queued === null) return;
    if (!queuedRestart.allowed()) {
      cancelQueue();
      return;
    }
    request(queued, true);
  }
  /** The engine's preparation failed while a 再生 waits: retried after a
   * backoff; when the retries run out the control reads 再読み込み. */
  const retryLater = () => {
    if (retryTimer || queued === null || state === "error") return;
    if (retries >= MOVIE_LOAD_RETRY_DELAYS.length) {
      if (queuedRestart) {
        // The latest form can still play when the engine or network recovers.
        // Keep the intent, but stop the retry loop until then.
        stopWaiting();
        environment.addEventListener("online", resumeRestart);
        waitingForOnline = true;
      } else clearQueue();
      setState("error");
      return;
    }
    const delay = MOVIE_LOAD_RETRY_DELAYS[retries];
    retries += 1;
    retryTimer = later(() => {
      retryTimer = 0;
      if (disposed || queued === null) return;
      if (loadOf() === "error") send(MOVIE_RETRY_EVENT, true);
      else send(MOVIE_WAKE_EVENT);
    }, delay);
  };
  /** The page's own leave before a play from the start (MOVIE_LEAVE_EVENT):
   * true if the page took it, and `then` runs when it is over. */
  let leaving = 0;
  let leaveCount = 0;
  let leaveTimer: unknown = 0;
  let afterLeave: (() => void) | null = null;
  let leaveRestart: ReturnType<typeof watchAssemblyRestart> | null = null;
  const clearLeave = () => {
    leaving = 0;
    afterLeave = null;
    leaveRestart?.stop();
    leaveRestart = null;
    cancelLater(leaveTimer);
    leaveTimer = 0;
  };
  /** A play waiting for the page's own leave is dropped (the reader took
   * the playhead), and the page told to end its sequence. */
  const dropLeave = () => {
    if (!leaving) return;
    clearLeave();
    send(MOVIE_LEAVE_CANCEL_EVENT);
  };
  const followLeave = (then: () => void) => {
    afterLeave = then;
    if (control.dataset.site !== "rexonance") return;
    cancelQueue();
    // A fresh replay can keep the fade in progress, but belongs to the
    // form and chapter selected by that latest request.
    leaveRestart?.stop();
    leaveRestart = watchAssemblyRestart(control.dataset.site, runway, environment, dropLeave);
  };
  const leave = (then: () => void) => {
    if (leaving) {
      followLeave(then);
      return true;
    }
    if (typeof CustomEvent !== "function" || typeof runway.dispatchEvent !== "function")
      return false;
    const token = (leaveCount += 1);
    const done = (ok = true) => {
      if (leaving !== token) return;
      // A route hash can change via pushState without a hashchange event.
      if (ok && leaveRestart && !leaveRestart.allowed()) {
        dropLeave();
        return;
      }
      const playAfterLeave = afterLeave;
      clearLeave();
      if (ok && !disposed) playAfterLeave?.();
    };
    const event = new CustomEvent(MOVIE_LEAVE_EVENT, { cancelable: true, detail: { done } });
    runway.dispatchEvent(event);
    if (!event.defaultPrevented) return false;
    leaving = token;
    followLeave(then);
    leaveTimer = later(() => done(true), MOVIE_LEAVE_WAIT_MS);
    return true;
  };
  // A replay or a new excerpt can retry a missing painting. Restoring
  // a hidden tab resumes playback without spending more retries.
  const retryMissingForm = () => {
    if (control.dataset.site === "rexonance" && runway.dataset.rznFormLoad === "error")
      send("rexonance:assembly-form-retry");
  };
  /** 再生 (or 最初から) asked for: played now if the scene is ready, else
   * queued until it is, the engine asked to prepare now. */
  const request = (from: number | "here", autoplay = false) => {
    if (disposed || still() || (autoplay && !assemblyRestartAllowed(runway, environment))) return;
    if (ready()) {
      retryMissingForm();
      const at = from === "here" ? here() : from;
      const startFromBeginning = () => {
        if (autoplay && !assemblyRestartAllowed(runway, environment)) return;
        if (ready()) start(0);
        else request(0, autoplay);
      };
      if (at <= 0 && state !== "playing" && leave(startFromBeginning)) return;
      if (leaveRestart) dropLeave();
      start(at);
      return;
    }
    if (leaveRestart) dropLeave();
    // A fresh request gets the whole backoff. Keep in-flight engine work when
    // the picker changes again while the same scene is loading.
    if (state !== "loading") {
      stopWaiting();
      retries = 0;
    }
    if (state === "playing") stop();
    queued = from;
    queuedRestart?.stop();
    queuedRestart = autoplay
      ? watchAssemblyRestart(control.dataset.site, runway, environment, cancelQueue)
      : null;
    setState("loading");
    send(MOVIE_WAKE_EVENT);
    if (loadOf() === "error") send(MOVIE_RETRY_EVENT, autoplay);
    if (queued !== null && !wakeTimer)
      wakeTimer = every(() => {
        if (disposed || queued === null) return;
        if (loadOf() === "error") retryLater();
        else send(MOVIE_WAKE_EVENT);
      }, MOVIE_WAKE_INTERVAL_MS);
  };
  /** The reader took the scroll, or the frame unpinned: a waiting 再生 is
   * dropped. */
  function cancelQueue() {
    if (queued === null && state !== "loading") return;
    clearQueue();
    if (state === "loading") setState("idle");
  }
  /** 再読み込み (the retries ran out): a fresh document, at the same place.
   * Offline, a reload would only put the browser's error page in this one's
   * place: it waits for the network (reload-when-online.ts). */
  const onlineReload = createOnlineReload(environment);
  const reloadPage = onlineReload.request;
  const onPlay = () => {
    // A choice made in the sheet closes it (the pill's own 再生 has none open).
    collapse(true);
    if (state === "playing") {
      resumeOnShow = false;
      pause();
      return;
    }
    // Already waiting for the scene: it starts by itself.
    if (state === "loading") return;
    if (state === "error") {
      clearQueue();
      reloadPage();
      return;
    }
    // At the end, 再生 plays again from the start.
    request(state === "ended" ? 0 : "here");
  };
  const onRestart = (event: Event) => {
    onlineReload.cancel();
    if (still() || !assemblyRestartAllowed(runway, environment)) return;
    event.preventDefault();
    // Returning to the form picker can unpin the frame before the observer
    // runs. Apply that earlier visibility change before starting the new form.
    if (control.dataset.site === "rexonance" && showObserver) {
      syncShown(showObserver.takeRecords?.() ?? []);
      // A scene still loading will not scroll back to the pin immediately.
      // Focus may already have moved it out before the next observer sample.
      if (shown && !ready()) {
        const box = frame.getBoundingClientRect();
        const seen = Math.min(box.bottom, environment.innerHeight) - Math.max(0, box.top);
        if (!enoughVisible(box.height, seen, environment.innerHeight)) setShown(false);
      }
    }
    clipEnd = 1;
    collapse(true);
    request(0, true);
  };

  /* ---------------- the sheet's opening (pill layouts) ---------------- */
  // Where the sheet would stand over the figure (phones, tablets, short
  // windows) the control is a pill; its speed button opens the sheet, and the
  // sheet closes after a choice, a few seconds untouched, a scroll or a touch
  // outside, Escape, or focus leaving. Wide screens show the sheet docked
  // beside the figure and never use any of this (the pill is not drawn).
  let open = false;
  let idleTimer: ReturnType<typeof setTimeout> | 0 = 0;
  // A keyboard user's open sheet waits for them (no idle timer takes the
  // focused control away).
  let keyboardDriven = false;
  const clearIdle = () => {
    if (idleTimer) globalThis.clearTimeout(idleTimer);
    idleTimer = 0;
  };
  function setOpen(next: boolean) {
    if (open === next) return;
    open = next;
    toggle?.setAttribute("aria-expanded", next ? "true" : "false");
    if (next) {
      host.dataset.open = "true";
      viewTop = strip.getBoundingClientRect().top;
      place();
      bump();
    } else {
      delete host.dataset.open;
      clearIdle();
    }
  }
  function collapse(restoreFocus = false) {
    if (!open) return;
    setOpen(false);
    // The sheet takes its controls with it: focus returns to the toggle.
    if (restoreFocus && toggle && host.contains(document.activeElement ?? null))
      toggle.focus({ preventScroll: true });
  }
  /** Any use of the open sheet restarts its idle wait. */
  function bump() {
    clearIdle();
    if (!open) return;
    idleTimer = globalThis.setTimeout(() => {
      idleTimer = 0;
      if (!open || disposed) return;
      if (scrubbing || (clip && document.activeElement === clip) || (keyboardDriven && host.contains(document.activeElement ?? null))) {
        bump();
        return;
      }
      collapse(true);
    }, MOVIE_IDLE_COLLAPSE_MS);
  }
  const onToggle = () => setOpen(!open);
  const onControlPointer = () => {
    keyboardDriven = false;
    bump();
  };
  const onControlKey = (event: KeyboardEvent) => {
    keyboardDriven = true;
    bump();
    if (event.key === "Escape" && open) {
      event.stopPropagation?.();
      collapse(true);
    }
  };
  const onControlFocusOut = (event: FocusEvent) => {
    const next = event.relatedTarget as Node | null;
    if (open && !(next && control.contains(next))) collapse(false);
  };
  const onOutsidePointer = (event: Event) => {
    if (control.contains(event.target as Node | null)) return;
    cancelTurn();
    if (open) collapse(false);
  };

  /* ---------------- the speed ---------------- */
  const speedOf = (radio: HTMLElement) => Number(radio.dataset.speed) || 1;
  const choose = (index: number, focus = false) => {
    const radio = radios[index];
    if (!radio) return;
    speed = speedOf(radio);
    radios.forEach((element, k) => {
      const checked = k === index;
      element.setAttribute("aria-checked", checked ? "true" : "false");
      element.tabIndex = checked ? 0 : -1;
    });
    // The pill shows the speed chosen.
    const shown = `${speed}×`;
    if (speedNow && speedNow.textContent !== shown) speedNow.textContent = shown;
    toggle?.setAttribute("aria-label", clip ? `工程と速度 ${shown}` : `速度 ${shown} と操作`);
    if (focus) radio.focus();
  };
  const onRadioClick = (event: Event) => {
    const index = radios.indexOf(event.currentTarget as HTMLButtonElement);
    if (index < 0) return;
    choose(index);
    collapse(true);
  };
  const onRadioKey = (event: KeyboardEvent) => {
    const index = radios.indexOf(event.currentTarget as HTMLButtonElement);
    if (index < 0) return;
    const last = radios.length - 1;
    let next = -1;
    if (event.key === "ArrowRight" || event.key === "ArrowDown")
      next = index === last ? 0 : index + 1;
    else if (event.key === "ArrowLeft" || event.key === "ArrowUp")
      next = index === 0 ? last : index - 1;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = last;
    if (next < 0) return;
    event.preventDefault();
    choose(next, true);
  };

  /* ---------------- the seek ---------------- */
  // A closed native select commits on every arrow press. Keep its position
  // and focus for the next arrow, then re-arm the same clip for replay when
  // the reader leaves the field or opens the picker.
  let steppingClip = false;
  const resetClip = () => {
    steppingClip = false;
    if (clip) clip.value = "";
  };
  const onClipKey = (event: KeyboardEvent) => {
    steppingClip = false;
    if (event.type !== "keydown" || event.defaultPrevented || event.ctrlKey || event.metaKey) return;
    const arrow = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.key);
    if ((event.altKey && arrow) || ["Enter", " ", "F4"].includes(event.key)) resetClip();
    else if (!event.altKey && !event.shiftKey)
      steppingClip = arrow || ["Home", "End", "PageUp", "PageDown"].includes(event.key);
  };
  const onClip = () => {
    const option = clip?.selectedOptions[0];
    if (!clip || !option) return;
    const from = Number(option.dataset.from);
    const to = Number(option.dataset.to);
    if (!steppingClip) clip.value = "";
    if (!(from >= 0 && from < to && to <= 1) || !ready() || !assemblyRestartAllowed(strip, environment)) return;
    retryMissingForm();
    dropLeave();
    clipForm = runway.dataset.form;
    clipEnd = to;
    if (!steppingClip) collapse(true);
    start(from);
  };
  const onSeekInput = () => {
    cancelTurn();
    clipEnd = 1;
    if (!seek) return;
    const q = clamp01(Number(seek.value) / MOVIE_SEEK_STEPS);
    // (The scrubber during the suit's leave: the leave is the reader's to end.)
    dropLeave();
    measure();
    progress = q;
    if (queued !== null) queued = q;
    scrollTo(q);
    control.style?.setProperty("--rzn-movie-p", String(Math.round(q * 1000) / 10));
    seek.setAttribute("aria-valuetext", `${Math.round(q * 100)}%`);
    if (state === "ended" && q < 1) setState("paused");
    else if (state === "paused" && q >= 1) setState("ended");
  };
  const onSeekDown = (event: PointerEvent) => {
    if (event.button > 0 || event.isPrimary === false) return;
    scrubbing = true;
    // Retain the playing state, but give the reader the clock itself. A
    // stationary finger can inspect one assembly frame for as long as needed.
    if (state === "playing") stop();
    if (typeof event.pointerId === "number") seek?.setPointerCapture?.(event.pointerId);
  };
  const onSeekUp = (event: PointerEvent) => {
    // A second finger can leave or be canceled before the scrubber's pointer.
    if (!scrubbing || event.isPrimary === false) return;
    scrubbing = false;
    if (state === "playing" && !rafId) {
      lastStamp = 0;
      rafId = environment.requestAnimationFrame(tick);
    }
  };

  /* ---------------- the reader's own input ---------------- */
  const outside = (event: Event) => !control.contains(event.target as Node | null);
  /** The reader's own scroll: the movie's turn is over. */
  const yieldToReader = () => {
    cancelTurn();
    clipEnd = 1;
    // (A play waiting for the page's own leave is dropped with it.)
    dropLeave();
    resumeOnShow = false;
    cancelQueue();
    pause();
  };
  const onSeekCancel = (event: PointerEvent) => {
    // When the horizontal seek allows a native vertical pan, the browser
    // can cancel the pointer to take over the page. Keep it from fighting
    // a restarted movie frame while the reader is still scrolling.
    if (
      scrubbing &&
      seek &&
      event.isPrimary !== false &&
      (event.pointerType === "touch" || event.pointerType === "pen") &&
      environment.getComputedStyle(seek).touchAction?.includes("pan-y")
    ) {
      scrubbing = false;
      collapse(false);
      yieldToReader();
      return;
    }
    onSeekUp(event);
  };
  const onWheel = () => {
    collapse(false);
    yieldToReader();
  };
  const point = (event: Event) => {
    const touch = (event as TouchEvent).touches?.[0];
    return touch ? { x: touch.clientX, y: touch.clientY } : null;
  };
  // A touch outside the control closes the sheet; it pauses the movie once
  // it moves (a drag scrolls the page; a tap does not).
  const onTouch = (event: Event) => {
    if (!outside(event)) {
      touchStart = null;
      return;
    }
    collapse(false);
    touchStart = point(event) ?? { x: Number.NaN, y: Number.NaN };
  };
  const onTouchMove = (event: Event) => {
    if (!touchStart || !outside(event)) return;
    const at = point(event);
    const moved =
      !at ||
      !Number.isFinite(touchStart.x) ||
      Math.hypot(at.x - touchStart.x, at.y - touchStart.y) > MOVIE_TOUCH_SLOP;
    if (!moved) return;
    touchStart = null;
    yieldToReader();
  };
  const onTouchEnd = () => {
    touchStart = null;
  };
  const onKey = (event: KeyboardEvent) => {
    const retracting = leaving && control.dataset.site === "rexonance" && !event.defaultPrevented;
    if (
      (turnFrame || state === "playing" || state === "loading" || queuedRestart || leaveRestart || retracting) &&
      outside(event) &&
      scrollsThePage(event)
    )
      yieldToReader();
  };
  const onScroll = () => {
    if (!shown && state !== "playing") return;
    if (shown) clearRails();
    const y = environment.scrollY;
    // A scroll the browser makes to keep the content in place (scroll
    // anchoring, as the page above settles) leaves the runway where it
    // stood in the window; the reader's own moves it.
    const at = runway.getBoundingClientRect().top;
    const moved = !(Math.abs(at - viewTop) <= MOVIE_SCROLL_TOLERANCE);
    viewTop = at;
    const ours =
      Math.abs(y - expectedY) <= MOVIE_SCROLL_TOLERANCE ||
      Math.abs(y - previousY) <= MOVIE_SCROLL_TOLERANCE ||
      now() < graceUntil ||
      !moved;
    // A scroll that is the reader's own closes the open sheet (the movie's
    // own scrolling, the seek's and the layout's do not).
    if (!ours && open) collapse(false);
    if (state === "playing") {
      if (ours) strays = 0;
      else if ((strays += 1) >= 2) {
        clipEnd = 1;
        pause();
        if (shown) syncSeek(readProgress());
      }
      return;
    }
    if (shown) syncStoppedSeek();
  };
  const onResize = () => {
    // The layout settles over the next frames (the runway's height follows
    // the window): its scrolls are not the reader's.
    graceUntil = now() + MOVIE_RESIZE_GRACE_MS;
    strays = 0;
    let realign = false;
    if (state === "playing") {
      const oldTop = top;
      const oldTravel = travel;
      measure();
      realign = rexonance && (top !== oldTop || travel !== oldTravel);
    } else travel = 0;
    syncLoad();
    // Rexonance leaves a playing movie in charge of its position on a turn.
    // A pause or a held scrubber can cancel the next tick. Keep the pose now,
    // unless the new layout or load state has already stopped the movie.
    if (realign && state === "playing") {
      cancelTurn();
      scrollTo(progress);
      // The nav height is published in a resize frame. On WebKit our
      // callback may run first. Allow a single follow-up for that write,
      // only when the movie clock isn't already updating its own pin.
      const landed = environment.scrollY;
      const pin = pinTop;
      const runwayTop = top + pinTop;
      let checked = false;
      const settleTurn = () => {
        turnFrame = 0;
        if (disposed || document.hidden || !ready()) return;
        if (state !== "paused" && !(state === "playing" && scrubbing)) return;
        measure();
        // WebKit can anchor the page by exactly the shift of the runway.
        // A different scroll belongs to the reader, even during resize grace.
        const moved = environment.scrollY - landed;
        if (travel <= 0 || (moved !== 0 && moved !== top + pinTop - runwayTop)) return;
        if (pinTop === pin) {
          if (checked) return;
          const nav = runway.closest?.(".rxs-page")?.querySelector(".rxs-local-nav");
          if (nav && Math.ceil(nav.getBoundingClientRect().height) !== pin) {
            checked = true;
            turnFrame = environment.requestAnimationFrame(settleTurn);
          }
          return;
        }
        scrollTo(progress);
        syncSeek(progress);
      };
      turnFrame = environment.requestAnimationFrame(settleTurn);
    }
    if (shown) {
      // A height-only change can move the end without a scroll event.
      if (rexonance && state !== "playing" && !scrubbing && control.dataset.tier === "motion")
        syncStoppedSeek();
      place();
      clearRails();
    }
  };
  /** A hidden page (another tab, the page leaving) holds the movie; it
   * resumes where it was when the page is back. */
  const hold = () => {
    if (state !== "playing") return;
    pause();
    // The scroll can be complete while a Rexonance form is still changing.
    resumeOnShow = progress < 1 || changing();
  };
  const resume = () => {
    if (!resumeOnShow || disposed) return;
    resumeOnShow = false;
    if (state !== "paused" || !shown) return;
    // The scene may have gone while the page was hidden (a phone's engine
    // is released there and prepared again on return): the movie waits for
    // it and continues from where it was, as mid-movie (syncLoad).
    if (ready()) start(progress);
    else request(progress);
  };
  const onVisibility = () => {
    if (document.hidden) {
      cancelTurn();
      scrubbing = false;
      if (queuedRestart || (clipEnd < 1 && queued !== null)) cancelQueue();
      dropLeave();
      hold();
    } else resume();
  };
  const onPageHide = () => {
    cancelTurn();
    scrubbing = false;
    dropLeave();
    hold();
    cancelQueue();
    collapse(false);
  };
  const onPageShow = (event: Event) => {
    // Back from the back/forward cache: the page's state is read again.
    if ((event as PageTransitionEvent).persisted) {
      travel = 0;
      graceUntil = now() + MOVIE_RESIZE_GRACE_MS;
      syncLoad();
      if (shown) onScroll();
    }
    resume();
  };

  /* ---------------- the runway's state ---------------- */
  const syncLoad = () => {
    if (disposed) return;
    const load = loadOf();
    if (clipEnd < 1 && clipForm !== runway.dataset.form) {
      clipEnd = 1;
      resumeOnShow = false;
      cancelQueue();
      pause();
    }
    if (control.dataset.load !== load) control.dataset.load = load;
    const tier = still() ? "still" : "motion";
    if (control.dataset.tier !== tier) control.dataset.tier = tier;
    // Live as soon as this controller is here: a 再生 before the scene is
    // ready waits for it (読み込み中), never a dead button.
    const enabled = tier === "motion";
    // The engine can recover independently before a delayed online event.
    if (load === "ready" || !enabled) onlineReload.cancel();
    if (queuedRestart && !queuedRestart.allowed()) cancelQueue();
    if (leaveRestart && !leaveRestart.allowed()) dropLeave();
    play.disabled = !enabled;
    if (mini) mini.disabled = !enabled;
    // The toggle needs only this controller.
    if (toggle) toggle.disabled = false;
    if (restart) restart.disabled = !enabled;
    for (const radio of radios) radio.disabled = !enabled;
    if (seek) seek.disabled = !enabled;
    if (clip) clip.disabled = !enabled || !ready();
    if (!enabled) {
      clipEnd = 1;
      // No sequence to play (reduced motion, economy… turned on mid-visit).
      dropLeave();
      cancelQueue();
      pause();
      if (state === "error") setState("idle");
      return;
    }
    if (load === "ready") {
      retries = 0;
      if (queued !== null) {
        const from = queued;
        start(from === "here" ? here() : from);
      }
      // Recovered by itself (the network back): 再生 again, not 再読み込み.
      else if (state === "error") setState("idle");
      return;
    }
    // The scene went away mid-movie (the engine prepares it again): the
    // movie waits for it and continues from where it was.
    if (state === "playing") {
      stop();
      queued = progress;
      setState("loading");
      send(MOVIE_WAKE_EVENT);
    }
    if (load === "error" && queued !== null) retryLater();
  };
  const loadObserver =
    typeof environment.MutationObserver === "function"
      ? new environment.MutationObserver(syncLoad)
      : null;
  loadObserver?.observe(runway, {
    attributes: true,
    attributeFilter: ["data-rzn-load", "data-form"],
  });
  const setShown = (next: boolean) => {
    if (disposed) return;
    shown = next;
    if (next) {
      control.dataset.shown = "true";
      travel = 0;
      place();
      onScroll();
      // In view: the scene is asked to prepare now (the engine does once the
      // runway is near; this covers a reader who jumped straight here).
      if (!ready() && !still()) send(MOVIE_WAKE_EVENT);
    } else {
      delete control.dataset.shown;
      clipEnd = 1;
      scrubbing = false;
      collapse(false);
      // The frame unpinned: the movie's turn is over (再生 then plays from
      // wherever the page stands).
      resumeOnShow = false;
      cancelQueue();
      if (state === "playing") pause();
      setState("idle");
    }
  };
  /** Whether the frame is in view: MOVIE_SHOW_AT of what of it fits the
   * window (a frame taller than a short landscape window is pinned while
   * only part of it can show). An entry crossing a threshold on its way out
   * still intersects: the share decides, never isIntersecting alone. */
  const enoughVisible = (height: number, seen: number, viewport: number) => {
    const room = Math.min(height, viewport);
    return room <= 0 || seen / room >= MOVIE_SHOW_AT - 0.001;
  };
  const inView = (entry: IntersectionObserverEntry) => {
    if (!entry.isIntersecting) return false;
    const box = entry.boundingClientRect;
    const seen = entry.intersectionRect?.height;
    if (!box || typeof seen !== "number") return true;
    return enoughVisible(box.height, seen, entry.rootBounds?.height ?? box.height);
  };
  const syncShown = (entries: IntersectionObserverEntry[]) => {
    for (const entry of entries) {
      const next = inView(entry);
      if (next !== shown) setShown(next);
    }
  };
  const showObserver =
    typeof environment.IntersectionObserver === "function"
      ? new environment.IntersectionObserver(syncShown, { threshold: [...MOVIE_SHOW_THRESHOLDS] })
      : null;
  showObserver?.observe(frame);
  if (!showObserver) setShown(true);

  /* ---------------- listeners ---------------- */
  const initial = radios.findIndex((radio) => radio.getAttribute("aria-checked") === "true");
  choose(initial < 0 ? radios.findIndex((radio) => speedOf(radio) === 1) : initial);
  syncLoad();
  const stopNavigation = watchRexonanceMovieNavigation(control, environment, yieldToReader);
  play.addEventListener("click", onPlay);
  mini?.addEventListener("click", onPlay);
  toggle?.addEventListener("click", onToggle);
  control.addEventListener("pointerdown", onControlPointer);
  control.addEventListener("keydown", onControlKey);
  control.addEventListener("input", bump);
  control.addEventListener("focusout", onControlFocusOut);
  environment.addEventListener("pointerdown", onOutsidePointer, { passive: true });
  restart?.addEventListener("click", onRestart);
  runway.addEventListener(REXONANCE_RESTART_EVENT, onRestart);
  for (const radio of radios) {
    radio.addEventListener("click", onRadioClick);
    radio.addEventListener("keydown", onRadioKey);
  }
  clip?.addEventListener("change", onClip);
  clip?.addEventListener("keydown", onClipKey);
  clip?.addEventListener("keyup", onClipKey);
  clip?.addEventListener("blur", resetClip);
  clip?.addEventListener("pointerdown", resetClip);
  seek?.addEventListener("input", onSeekInput);
  seek?.addEventListener("pointerdown", onSeekDown);
  seek?.addEventListener("pointerup", onSeekUp);
  seek?.addEventListener("pointercancel", onSeekCancel);
  seek?.addEventListener("lostpointercapture", onSeekUp);
  environment.addEventListener("scroll", onScroll, { passive: true });
  environment.addEventListener("resize", onResize, { passive: true });
  environment.addEventListener("wheel", onWheel, { passive: true });
  environment.addEventListener("touchstart", onTouch, { passive: true });
  environment.addEventListener("touchmove", onTouchMove, { passive: true });
  environment.addEventListener("touchend", onTouchEnd, { passive: true });
  environment.addEventListener("touchcancel", onTouchEnd, { passive: true });
  environment.addEventListener("orientationchange", onResize, { passive: true });
  environment.addEventListener("keydown", onKey);
  environment.addEventListener("pagehide", onPageHide);
  environment.addEventListener("pageshow", onPageShow);
  document.addEventListener("visibilitychange", onVisibility);
  // The reader's intent (a pointer or focus on the control): the scene is
  // asked to prepare before 再生 is pressed.
  const onIntent = () => {
    if (!ready() && !still()) send(MOVIE_WAKE_EVENT);
  };
  control.addEventListener("pointerenter", onIntent);
  control.addEventListener("focusin", onIntent);

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    cancelTurn();
    if (mounted.get(control) === dispose) mounted.delete(control);
    stop();
    clearQueue();
    // A play waiting for the suit to leave goes with the controller.
    dropLeave();
    loadObserver?.disconnect();
    showObserver?.disconnect();
    clearIdle();
    stopNavigation();
    play.removeEventListener("click", onPlay);
    mini?.removeEventListener("click", onPlay);
    toggle?.removeEventListener("click", onToggle);
    control.removeEventListener("pointerdown", onControlPointer);
    control.removeEventListener("keydown", onControlKey);
    control.removeEventListener("input", bump);
    control.removeEventListener("focusout", onControlFocusOut);
    environment.removeEventListener("pointerdown", onOutsidePointer);
    restart?.removeEventListener("click", onRestart);
    runway.removeEventListener(REXONANCE_RESTART_EVENT, onRestart);
    for (const radio of radios) {
      radio.removeEventListener("click", onRadioClick);
      radio.removeEventListener("keydown", onRadioKey);
    }
    clip?.removeEventListener("change", onClip);
    clip?.removeEventListener("keydown", onClipKey);
    clip?.removeEventListener("keyup", onClipKey);
    clip?.removeEventListener("blur", resetClip);
    clip?.removeEventListener("pointerdown", resetClip);
    resetClip();
    if (clip) clip.disabled = true;
    seek?.removeEventListener("input", onSeekInput);
    seek?.removeEventListener("pointerdown", onSeekDown);
    seek?.removeEventListener("pointerup", onSeekUp);
    seek?.removeEventListener("pointercancel", onSeekCancel);
    seek?.removeEventListener("lostpointercapture", onSeekUp);
    environment.removeEventListener("scroll", onScroll);
    environment.removeEventListener("resize", onResize);
    environment.removeEventListener("wheel", onWheel);
    environment.removeEventListener("touchstart", onTouch);
    environment.removeEventListener("touchmove", onTouchMove);
    environment.removeEventListener("touchend", onTouchEnd);
    environment.removeEventListener("touchcancel", onTouchEnd);
    environment.removeEventListener("orientationchange", onResize);
    environment.removeEventListener("keydown", onKey);
    onlineReload.cancel();
    environment.removeEventListener("pagehide", onPageHide);
    environment.removeEventListener("pageshow", onPageShow);
    document.removeEventListener("visibilitychange", onVisibility);
    control.removeEventListener("pointerenter", onIntent);
    control.removeEventListener("focusin", onIntent);
    delete control.dataset.shown;
    delete control.dataset.load;
    delete control.dataset.tier;
    delete control.dataset.open;
    control.removeAttribute("aria-busy");
    toggle?.setAttribute("aria-expanded", "false");
    // Back to the markup as rendered: nothing is left live without its
    // controller (a disposed controller's buttons would do nothing).
    state = "idle";
    control.dataset.state = "idle";
    play.textContent = MOVIE_PLAY_LABELS.play;
    mini?.setAttribute("aria-label", MOVIE_PLAY_LABELS.play);
    for (const button of [play, mini, toggle, restart, ...radios]) if (button) button.disabled = true;
    if (seek) seek.disabled = true;
  };
  mounted.set(control, dispose);
  return dispose;
}
