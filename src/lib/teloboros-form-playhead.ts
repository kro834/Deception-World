const FREQUENCY = { 0: 8.3, 1: 5.7 };
const SETTLE = 0.004;

/** Retargeting keeps both the visible progress and its velocity. The armor
 * brakes and changes direction in place, including during repeated taps. */
export class TeloborosFormPlayhead {
  progress = 0;
  private velocity = 0;
  private target: 0 | 1 = 0;

  get settled() {
    return this.progress === this.target && this.velocity === 0;
  }

  snap(target: 0 | 1) {
    this.target = target;
    this.progress = target;
    this.velocity = 0;
  }

  follow(target: 0 | 1, elapsedMs: number) {
    this.target = target;
    if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) return this.progress;
    const dt = Math.min(elapsedMs, 48) / 1000;
    const frequency = FREQUENCY[target];
    // Closed-form critically damped motion for the current target. A delayed
    // frame advances only 48ms to keep the intermediate armor legible.
    const away = this.progress - target;
    const rate = this.velocity + frequency * away;
    const decay = Math.exp(-frequency * dt);
    const next = away + rate * dt;
    const gap = next * decay;
    this.velocity = (rate - frequency * next) * decay;
    if (Math.abs(gap) <= SETTLE && Math.abs(this.velocity / frequency) <= SETTLE) {
      this.snap(target);
    } else {
      this.progress = Math.min(1, Math.max(0, target + gap));
      if (this.progress === 0 || this.progress === 1) this.velocity = 0;
    }
    return this.progress;
  }
}
