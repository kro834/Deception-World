// A wheel notch turns one region, but only the browser may consume zoom or
// horizontal gestures. Keep residual pixels for this one opening of the dial.
const TURN_PX = 8;
const LOCK_MS = 160;

/** @param {() => boolean} dragging
 *  @param {(step: number) => void} turn
 *  @param {() => number} now
 *  @returns {(event: WheelEvent) => void} */
export function makeOrbitWheelHandler(dragging, turn, now = () => performance.now()) {
  let pending = 0;
  let lastSample = -Infinity;
  let lockedUntil = -Infinity;
  return (event) => {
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
    if (dragging() || time < lockedUntil) {
      pending = 0;
      return;
    }
    if (time - lastSample > LOCK_MS || Math.sign(pending) !== Math.sign(dy)) pending = 0;
    lastSample = time;
    // Line/page modes describe a larger unit than the pixel threshold.
    pending += mode === 2 ? Math.sign(dy) * TURN_PX : mode === 1 ? dy * 16 : dy;
    if (Math.abs(pending) < TURN_PX) return;
    const step = Math.sign(pending);
    pending = 0;
    lockedUntil = time + LOCK_MS;
    turn(step);
  };
}
