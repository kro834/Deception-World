/* The wrist turn (手首で裏返す, owner 2026-12-03): a quick roll of the phone
   about its long axis that reverses (turn the wrist over and back) turns the
   cast over, like the free edge does. Kept conservative: walking, a slow
   tilt, a single swing or a swing that is mostly about another axis never
   fires. The listener is armed only by the visitor's first use of a free
   edge (the user gesture iOS needs for its permission call), and runs only
   while a turning group is on screen and the page is visible. A refusal or
   a missing sensor shows nothing; the edges keep working. */

export const WRIST_MOTION_STORAGE_KEY = "deception-world:cast-side-motion:v1";

export type WristDetectorOptions = {
  /** Roll speed a swing must reach (°/s). */
  threshold?: number;
  /** The reverse swing must start within this many ms of the first. */
  window?: number;
  /** After a turn, ignore everything for this long (ms). */
  cooldown?: number;
  /** A swing's largest other-axis rate must stay under this share of its roll. */
  crossRatio?: number;
  /** Consecutive samples over the threshold that make a swing. */
  minSamples?: number;
  /** The angle a swing must turn through over the threshold (°). */
  minSweep?: number;
  /** How long a swing must last over the threshold (ms). */
  minDuration?: number;
  /** A third swing starting this soon after the reverse one ends makes the
      motion periodic (an arm swinging while walking), and nothing fires. The
      turn fires once this much quiet has followed the reverse swing (ms). */
  settle?: number;
};

export type WristDetector = {
  /** One devicemotion sample: time (ms), rotationRate (°/s), screen angle. */
  push(
    time: number,
    alpha: number | null,
    beta: number | null,
    gamma: number | null,
    angle: number,
  ): boolean;
  reset(): void;
};

/** Pure and allocation-free per sample (a few numbers of state).
    A wrist turn is two swings of the roll, one each way: each must turn
    through minSweep degrees for minDuration ms over the threshold (a bump or
    a tremor does not), the first must not itself reverse an earlier swing,
    and no third swing may follow (walking swings the arm back and forth). */
export function createWristDetector(options: WristDetectorOptions = {}): WristDetector {
  const threshold = options.threshold ?? 220;
  const span = options.window ?? 500;
  const cooldown = options.cooldown ?? 1000;
  const crossRatio = options.crossRatio ?? 0.6;
  const minSamples = options.minSamples ?? 2;
  const minSweep = options.minSweep ?? 30;
  const minDuration = options.minDuration ?? 60;
  const settle = options.settle ?? 300;

  let lastTime = Number.NaN;
  let runSign = 0;
  let runCount = 0;
  let runPeak = 0;
  let runCross = 0;
  let runStart = 0;
  let runSweep = 0;
  let runSpan = 0;
  // The last swing that qualified, and whether it reversed the one before.
  let swingSign = 0;
  let swingStart = Number.NEGATIVE_INFINITY;
  let swingChained = false;
  // A pair waiting for its quiet: the reverse swing's sign, and until when.
  let pendingSign = 0;
  let pendingUntil = 0;
  let quietUntil = Number.NEGATIVE_INFINITY;

  const clearRun = () => {
    runSign = 0;
    runCount = 0;
    runPeak = 0;
    runCross = 0;
    runSweep = 0;
    runSpan = 0;
  };
  const reset = () => {
    clearRun();
    lastTime = Number.NaN;
    swingSign = 0;
    swingStart = Number.NEGATIVE_INFINITY;
    swingChained = false;
    pendingSign = 0;
  };
  const qualifies = () =>
    runCount >= minSamples &&
    runCross < crossRatio * runPeak &&
    runSweep >= minSweep &&
    runSpan >= minDuration;
  // A run that has ended (at `time`): a swing if it qualifies.
  const closeRun = (time: number) => {
    if (runSign !== 0 && qualifies()) {
      const reverses = swingSign === -runSign && runStart - swingStart <= span;
      if (pendingSign === -runSign && runStart <= pendingUntil) {
        // A third swing: periodic motion, not a turn.
        pendingSign = 0;
      } else if (reverses && !swingChained && pendingSign === 0) {
        pendingSign = runSign;
        pendingUntil = time + settle;
      }
      swingSign = runSign;
      swingStart = runStart;
      swingChained = reverses;
    }
    clearRun();
  };

  return {
    reset,
    push(time, alpha, beta, gamma, angle) {
      // The time this sample stands for (a gap after a pause counts as one
      // ordinary sample, never as a long sweep).
      const step = Number.isNaN(lastTime) ? 16 : Math.min(Math.max(time - lastTime, 0), 40);
      lastTime = time;
      if (time < quietUntil) return false;
      const landscape = Math.abs(Math.round(angle)) % 180 === 90;
      const roll = (landscape ? beta : gamma) ?? 0;
      const other = Math.abs((landscape ? gamma : beta) ?? 0);
      const spin = Math.abs(alpha ?? 0);
      const cross = other > spin ? other : spin;
      const size = Math.abs(roll);
      const sign = size >= threshold ? (roll > 0 ? 1 : -1) : 0;
      if (sign !== runSign) {
        if (runSign !== 0) closeRun(time);
        if (sign !== 0) {
          runSign = sign;
          runStart = time;
        }
      }
      if (sign !== 0) {
        runCount += 1;
        runSweep += (size * step) / 1000;
        runSpan += step;
        if (size > runPeak) runPeak = size;
        if (cross > runCross) runCross = cross;
      }
      // The pair fires once its quiet has passed with no third swing begun.
      if (
        pendingSign !== 0 &&
        time >= pendingUntil &&
        !(runSign === -pendingSign && runStart <= pendingUntil)
      ) {
        reset();
        quietUntil = time + cooldown;
        return true;
      }
      return false;
    },
  };
}

type PermissionRequest = () => Promise<string>;

let armed = false;
let asked = false;
let wanted = false;
let listening = false;
let pageHooks = false;
let onWristTurn: (() => void) | null = null;
const detector = createWristDetector();

function screenAngle() {
  const orientation = typeof screen !== "undefined" ? screen.orientation : undefined;
  if (orientation && typeof orientation.angle === "number") return orientation.angle;
  // iOS before 16.4 has no screen.orientation.
  const legacy = (window as Window & { orientation?: number }).orientation;
  return typeof legacy === "number" ? legacy : 0;
}

function onMotion(event: DeviceMotionEvent) {
  const rate = event.rotationRate;
  if (!rate) return;
  if (detector.push(event.timeStamp, rate.alpha, rate.beta, rate.gamma, screenAngle())) {
    onWristTurn?.();
  }
}

function sync() {
  const should = armed && wanted && document.visibilityState === "visible";
  if (should && !listening) {
    detector.reset();
    window.addEventListener("devicemotion", onMotion);
    listening = true;
  } else if (!should && listening) {
    window.removeEventListener("devicemotion", onMotion);
    listening = false;
  }
}

function hookPage() {
  if (pageHooks) return;
  pageHooks = true;
  document.addEventListener("visibilitychange", sync);
  window.addEventListener("pagehide", () => {
    wanted = false;
    sync();
  });
  window.addEventListener("pageshow", () => sync());
}

/** Called synchronously inside an edge activation (the user gesture). Asks
    iOS once; a refusal is remembered and never asked again. */
export function armWristTurn(onTurn: () => void) {
  onWristTurn = onTurn;
  if (armed || asked || typeof window === "undefined") return;
  asked = true;
  if (typeof DeviceMotionEvent === "undefined") return;
  try {
    if (window.localStorage.getItem(WRIST_MOTION_STORAGE_KEY) === "denied") return;
  } catch {
    // no storage: ask once for this page
  }
  const request = (DeviceMotionEvent as unknown as { requestPermission?: PermissionRequest })
    .requestPermission;
  const grant = () => {
    armed = true;
    hookPage();
    sync();
  };
  if (typeof request === "function") {
    let answer: Promise<string>;
    try {
      answer = request.call(DeviceMotionEvent);
    } catch {
      // Not allowed from this event: a later tap may ask.
      asked = false;
      return;
    }
    Promise.resolve(answer).then(
      (state) => {
        if (state === "granted") {
          grant();
          return;
        }
        try {
          window.localStorage.setItem(WRIST_MOTION_STORAGE_KEY, "denied");
        } catch {
          // nothing to remember it in
        }
      },
      () => {
        // Rejected (not refused): a later tap may ask again.
        asked = false;
      },
    );
    return;
  }
  grant();
}

/** The engine reports whether a turning group is on screen. */
export function setWristWatch(active: boolean) {
  wanted = active;
  if (armed) sync();
}

/** For tests and the verify script. */
export function wristState() {
  return { armed, asked, wanted, listening };
}
