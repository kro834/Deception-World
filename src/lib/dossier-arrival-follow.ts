/* A character file's arrival is clock-timed (styles-dossier-cinema.css: the
   plate, the name, the facts' rows, each on a delay after the hand-over).
   A reader who scrolls inside its first seconds meets what lies below the
   first screen before its turn: the delay's backwards fill holds it
   invisible while it is already under their thumb, and it rises on the clock
   a beat after the scroll passed it. Three seconds later, the same scroll
   shows finished content. So the scroll settles what the opening did not
   show: every finite document-timeline `dm-` animation whose target lay
   below the first screen (or showed no more than a sliver of itself above
   its edge) when the scroll began jumps to its end state. It is off screen
   when that happens, or only just on it, so nothing the opening showed
   changes; what it did show keeps its choreography. Scroll- and view-timeline
   animations are the scroll's own and are never touched, nor are the ring
   chain's lifts (another family), the cover's, or anything outside the page.
   Once per throttle step, for the arrival's first seconds only; reduced
   motion has no such animations. */

const ARRIVAL = /^dm-/;
const PAGE = "main.manager-page";
const WINDOW_MS = 5000;
const STEP_MS = 100;
// A row's first pixels above the fold (a 10px sliver on a 915px screen) are no
// part of the opening: with its own rise and its parent's (up to 16px) the
// edge moves by more than the first scroll step.
const SLIVER = 48;

export function settleArrivalsOnScroll(view: Window = window) {
  const doc = view.document;
  const started = view.performance.now();
  let last = -STEP_MS;
  let stopped = false;

  const stop = () => {
    if (stopped) return;
    stopped = true;
    view.removeEventListener("scroll", settle);
  };

  function settle() {
    const now = view.performance.now();
    if (now - started > WINDOW_MS) return stop();
    if (now - last < STEP_MS) return;
    last = now;
    const fold = view.innerHeight;
    for (const animation of doc.getAnimations()) {
      if (animation.timeline !== doc.timeline || animation.playState === "finished") continue;
      if (!ARRIVAL.test((animation as Animation & { animationName?: string }).animationName ?? ""))
        continue;
      const effect = animation.effect as KeyframeEffect | null;
      const target = effect?.target;
      if (!target || effect.pseudoElement || !target.closest(PAGE)) continue;
      if (effect.getComputedTiming().iterations === Infinity) continue;
      // Where it lay when the scroll began: the first event already carries a
      // step of its own.
      if (target.getBoundingClientRect().top + view.scrollY < fold - SLIVER) continue;
      try {
        animation.finish();
      } catch {
        /* Not finishable (an unusual playback rate): it plays on its clock. */
      }
    }
  }

  view.addEventListener("scroll", settle, { passive: true });
  // A reader who scrolled the server-rendered page before this ran.
  if (view.scrollY > 0) settle();
  return stop;
}
