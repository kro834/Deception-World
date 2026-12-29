// A wheel notch turns one region, but only the browser may consume zoom or
// horizontal gestures. Keep residual pixels for this one opening of the dial.
const TURN_PX = 8;
const LOCK_MS = 160;
// A trackpad (or any wheel that reports a smooth stream of pixels) turns one
// region per gesture (2026-12-17, C2): the swipe and the momentum after it are
// one stream, which ends once it has been quiet this long. A reversal ends it
// at once. A notched mouse wheel keeps its own cadence: one region a notch.
const QUIET_MS = 250;
// Engines that report a notch in pixels still mark it as whole notches of 120.
const NOTCH = 120;

/** A line or page step, or a pixel delta that comes from whole wheel notches.
 *  @param {WheelEvent} event @param {number} mode */
function isNotch(event, mode) {
  if (mode !== 0) return true;
  const notch = /** @type {{ wheelDeltaY?: unknown }} */ (event).wheelDeltaY;
  return typeof notch === "number" && notch !== 0 && notch % NOTCH === 0;
}

/** @param {() => boolean} dragging
 *  @param {(step: number) => void} turn
 *  @param {() => number} now */
export function makeOrbitWheelHandler(dragging, turn, now = () => performance.now()) {
  let pending = 0;
  let lastSample = -Infinity;
  let lockedUntil = -Infinity;
  // A smooth stream spends its direction on a turn or an explicit selection.
  let notched = false;
  let lastEvent = -Infinity;
  let lastDirection = 0;
  let spent = 0;
  /** @param {WheelEvent} event */
  function onWheel(event) {
    // Read deltaMode first: on some browsers doing so affects delta units.
    const mode = event.deltaMode;
    const dy = event.deltaY;
    if (
      event.defaultPrevented ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      event.shiftKey ||
      !dy ||
      Math.abs(event.deltaX) > Math.abs(dy)
    ) {
      pending = 0;
      return;
    }
    event.preventDefault();
    const time = now();
    // A new stream takes its kind from its first event, so a smooth stream
    // that happens to report one whole notch stays one gesture.
    if (time - lastEvent > QUIET_MS) {
      notched = isNotch(event, mode);
      spent = 0;
    }
    lastEvent = time;
    const direction = Math.sign(dy);
    lastDirection = direction;
    if (!notched && spent) {
      // Keep consuming this direction without turning again.
      if (direction === spent) {
        pending = 0;
        return;
      }
      spent = 0;
    }
    if (dragging() || time < lockedUntil) {
      pending = 0;
      return;
    }
    if (time - lastSample > LOCK_MS || Math.sign(pending) !== direction) pending = 0;
    lastSample = time;
    // Line/page modes describe a larger unit than the pixel threshold.
    pending += mode === 2 ? direction * TURN_PX : mode === 1 ? dy * 16 : dy;
    if (Math.abs(pending) < TURN_PX) return;
    const step = Math.sign(pending);
    pending = 0;
    lockedUntil = time + LOCK_MS;
    spent = step;
    turn(step);
  }
  return {
    onWheel,
    cancelMomentum() {
      pending = 0;
      spent = lastDirection;
    },
  };
}
