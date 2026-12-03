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

/** Pure and allocation-free per sample (a few numbers of state). */
export function createWristDetector(options: WristDetectorOptions = {}): WristDetector {
  const threshold = options.threshold ?? 220;
  const span = options.window ?? 500;
  const cooldown = options.cooldown ?? 1000;
  const crossRatio = options.crossRatio ?? 0.6;
  const minSamples = options.minSamples ?? 2;

  let runSign = 0;
  let runCount = 0;
  let runPeak = 0;
  let runCross = 0;
  let runStart = 0;
  let swingSign = 0;
  let swingStart = Number.NEGATIVE_INFINITY;
  let quietUntil = Number.NEGATIVE_INFINITY;

  const clearRun = () => {
    runSign = 0;
    runCount = 0;
    runPeak = 0;
    runCross = 0;
  };
  const reset = () => {
    clearRun();
    swingSign = 0;
    swingStart = Number.NEGATIVE_INFINITY;
  };
  const qualifies = () => runCount >= minSamples && runCross < crossRatio * runPeak;
  // A run that has ended: remember it as the first swing of a possible turn.
  const closeRun = () => {
    if (runSign !== 0 && qualifies()) {
      swingSign = runSign;
      swingStart = runStart;
    }
    clearRun();
  };

  return {
    reset,
    push(time, alpha, beta, gamma, angle) {
      if (time < quietUntil) return false;
      const landscape = Math.abs(Math.round(angle)) % 180 === 90;
      const roll = (landscape ? beta : gamma) ?? 0;
      const other = Math.abs((landscape ? gamma : beta) ?? 0);
      const spin = Math.abs(alpha ?? 0);
      const cross = other > spin ? other : spin;
      const size = Math.abs(roll);
      const sign = size >= threshold ? (roll > 0 ? 1 : -1) : 0;
      if (sign !== runSign) {
        if (runSign !== 0) closeRun();
        if (sign !== 0) {
          runSign = sign;
          runStart = time;
        }
      }
      if (sign === 0) return false;
      runCount += 1;
      if (size > runPeak) runPeak = size;
      if (cross > runCross) runCross = cross;
      // The reverse swing fires as soon as it qualifies.
      if (swingSign === -runSign && runStart - swingStart <= span && qualifies()) {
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
