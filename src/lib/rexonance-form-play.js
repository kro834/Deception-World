/* The change into MAX (its green fire and blast) or ULTRA (its burn) at the
   end of the scroll suit-up, on a clock of its own (owner, 2026-12-10:
   「マックス切り替え時のアニメーションがなくなったので直して。」, with MAX
   standing in flames at 100 %). Slaved to the scroll it was gone in the few
   frames a flick takes to cross it, and a reader who stopped inside it stood
   before a fire that never went out.

   The playhead rising past the kindle starts the change and it plays through
   to the form's exact art, whatever the scroll does above that: it is always
   seen, and it always ends. Scrolled back, the scroll scrubs it back as
   before; once the scroll has rested for a moment it goes on to its end from
   where it was left. Come upon from anywhere else (a reload, a return, from
   below), the form simply stands.

   The lab's direct playhead owns its frames and uses none of this. */

/** Moments of the change, shared by both forms. */
export const FORM_PLAY = Object.freeze({
  /** Scrolled back into it, it waits this long at rest before it goes on
   * (ms). */
  hold: 260,
  /** The longest step one frame may take it on by (ms): a long task slows
   * it, and never skips its blast. */
  step: 100,
  /** A flash waits at least this long after the last one (ms). */
  flashes: 1000,
});

const UNSEEN = 0;
const READY = 1;
const PLAYING = 2;
const OUT = 3;

/** `kindle`: the runway progress it starts at; `end`: where the form's own
 * art stands on the scroll; `forms`: per form key, `span` (its window on the
 * runway, what a backward scroll scrubs), `ms` (its length) and, where it
 * has one, `flash` (the moment of its flash, in its own progress).
 * Allocation-free once made. */
export function createFormPlay({ kindle, end, forms }) {
  let state = UNSEEN;
  let key = null;
  let u = 0;
  let last = 0;
  let hold = 0;
  let sinceFlash = Infinity;
  let flash = true;
  const go = (next, at) => {
    state = next;
    u = at;
    return u;
  };
  return {
    /** The change's own progress, 0 → 1 (1: out, or never to be played). */
    get progress() {
      return u;
    },
    /** It is under way: it needs the next frame, at rest too. */
    get playing() {
      return state === PLAYING;
    },
    /** Its flash may show (one a second at most, never scrubbed back). */
    get flash() {
      return flash;
    },
    /** One frame: `form` the selected form, `at` the runway's progress, `dt`
     * the frame's time (ms), `seen` whether the figure is on screen, `ready`
     * whether the form's art and its painter are, `rate` its speed (the
     * movie's). Answers its progress. */
    step(form, at, dt, seen, ready, rate = 1) {
      const picked = key !== null && key !== form;
      const moved = at - last;
      key = form;
      last = at;
      sinceFlash += dt;
      const plan = forms[form];
      if (!plan) return go(UNSEEN, 0);
      if (!(at > kindle)) {
        // Under it the standard suit stands; a reader who sees that is owed
        // the change.
        if (state !== READY) state = seen ? READY : UNSEEN;
        return go(state, 0);
      }
      // Another form picked over the suit that is still changing: its own
      // change. (Past the window the page plays the pick itself.)
      if (picked) state = seen && at < end ? READY : UNSEEN;
      if (state === UNSEEN) return go(OUT, 1);
      if (state === READY) {
        if (!seen) return go(OUT, 1);
        hold = 0;
        return go(ready ? PLAYING : READY, 0);
      }
      if (moved < 0) {
        // Scrubbed back by the share of the window's way back to the kindle
        // the scroll has taken: from past the window exactly as the window
        // itself reads; from inside it, where the change may be further on
        // than the scroll, without a jump. Nothing of it is left at the kindle.
        const [from, to] = plan.span;
        const share = (Math.min(at, to) - from) / (Math.min(at - moved, to) - from);
        if (share < 1) {
          flash = false;
          hold = FORM_PLAY.hold;
          go(PLAYING, u * Math.max(0, share));
        }
        return u;
      }
      if (state === OUT) return u;
      if (moved > 0) hold = 0;
      if (hold > 0) {
        hold -= dt;
        return u;
      }
      // Out of sight it waits for the reader.
      if (!seen) return u;
      const before = u;
      u = Math.min(1, u + (Math.min(dt, FORM_PLAY.step) * rate) / plan.ms);
      if (before < plan.flash && u >= plan.flash) {
        flash = sinceFlash >= FORM_PLAY.flashes;
        if (flash) sinceFlash = 0;
      }
      if (u >= 1) state = OUT;
      return u;
    },
    /** Before the scene can draw (its assets still on the way): a reader who
     * sees the suit under the kindle is owed the change, however far the
     * scroll has run when it can; one who has left it behind is not. */
    approach(at, seen) {
      if (!seen) state = UNSEEN;
      else if (at <= kindle) state = READY;
    },
    /** The change into `form` is owed: the finished form is not to be shown
     * ahead of it. */
    owes(form) {
      return state === READY && Boolean(forms[form]);
    },
    /** What came before is not known any more (the scene went still). */
    reset() {
      key = null;
      last = hold = 0;
      go(UNSEEN, 0);
    },
  };
}
