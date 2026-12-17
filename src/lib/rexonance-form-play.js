/* The change into MAX (its green fire and blast) or ULTRA (its burn) at the
   end of the scroll suit-up, on a clock of its own (owner, 2026-12-10:
   「マックス切り替え時のアニメーションがなくなったので直して。」, with MAX
   standing in flames at 100 %). Slaved to the scroll it was gone in the few
   frames a flick takes to cross it, and a reader who stopped inside it stood
   before a fire that never went out.

   The playhead rising past the kindle with the figure in view starts the
   change and it plays through to the form's exact art, whatever the scroll
   does above that: it is always seen, and it always ends. Swept past with a
   flick it does not play to nobody: the fire falls back and the change is
   owed, whole, to the reader who comes back to it, from below too; once the
   form has broken through it only finishes. Scrolled back, the scroll scrubs
   it back as before; once the scroll has rested for a moment it goes on to
   its end from where it was left. A reader who never saw the suit under the
   kindle (a reload, a return) finds the form standing.

   The lab's direct playhead owns its frames and uses none of this. */

/** Moments of the change, shared by both forms. */
export const FORM_PLAY = Object.freeze({
  /** Scrolled back into it, it waits this long at rest before it goes on
   * (ms). */
  hold: 260,
  /** A wobble of the finger is no scroll back: the scroll may return by this
   * much (px) before it takes the change with it. */
  slack: 28,
  /** The longest step one frame may take it on by (ms): a long task slows
   * it, and never skips its blast. */
  step: 100,
  /** A flash waits at least this long after the last one (ms); the glare it
   * belongs to comes back over this much. */
  flashes: 1000,
  dazzle: 400,
  /** The share of the figure (of what this screen can show of it) on screen
   * for the change to start, and under which it is no longer watched. It
   * leaves head first, under the page's header: past these its face is gone. */
  enter: 0.92,
  leave: 0.84,
  /** Swept past, the fire falls back over this much (ms, from its height). */
  rewind: 900,
});

/** Where a runway's change stands on the runway's own scale (`at`; 0: none),
 * for the layer over its scene: what that still shows of the standard suit
 * goes with the change, not with where the scroll rests. */
const turns = new WeakMap();
export function formTurn(runway) {
  let turn = turns.get(runway);
  if (!turn) turns.set(runway, (turn = { at: 0 }));
  return turn;
}

const UNSEEN = 0;
const READY = 1;
const PLAYING = 2;
const OUT = 3;

/** `kindle`: the runway progress it starts at; `end`: where the form's own
 * art stands on the scroll; `forms`: per form key, `span` (its window on the
 * runway, what a backward scroll scrubs), `ms` (its length), `kept` (from
 * here, in its own progress, the form has broken through: no way back but
 * the scroll's), `quiet` (nothing of it shows any more) and, where it has
 * one, `flash` (the moment of its flash). Allocation-free once made.
 */
export function createFormPlay({ kindle, end, forms }) {
  let state = UNSEEN;
  let key = null;
  let u = 0;
  let last = 0;
  // The scroll as the change feels it, its wobble taken out.
  let felt = 0;
  let slack = 0;
  let hold = 0;
  let watched = false;
  let sinceFlash = Infinity;
  let flash = true;
  let glare = 1;
  const go = (next, at) => {
    state = next;
    u = at;
    return u;
  };
  const advance = (form, at, dt, view, ready, rate) => {
    const picked = key !== null && key !== form;
    const moved = at - last;
    // (The slack runs out towards the kindle: a scroll back ends there, with
    // nothing of the change left to cut.)
    const before = felt;
    felt = Math.max(at, Math.min(felt, at + Math.min(slack, Math.max(0, at - kindle) / 2)));
    key = form;
    last = at;
    sinceFlash += dt;
    watched = view >= (watched ? FORM_PLAY.leave : FORM_PLAY.enter);
    const plan = forms[form];
    if (!plan) return go(UNSEEN, 0);
    if (!(at > kindle)) {
      // Under it the standard suit stands; a reader who sees that is owed
      // the change, and one who was owed it still is.
      return go(view > 0 || state === READY || state === PLAYING ? READY : UNSEEN, 0);
    }
    // Another form picked over the suit that is still changing: its own
    // change. (Past the window the page plays the pick itself.)
    if (picked) state = view > 0 && at < end ? READY : UNSEEN;
    if (state === UNSEEN) return go(OUT, 1);
    if (state === READY) {
      hold = 0;
      return go(watched && ready && rate > 0 ? PLAYING : READY, 0);
    }
    if (felt < before) {
      // Scrubbed back by the share of the window's way back to the kindle
      // the scroll has taken: from past the window exactly as the window
      // itself reads; from inside it, where the change may be further on
      // than the scroll, without a jump. Nothing of it is left at the kindle.
      const [from, to] = plan.span;
      const share = (Math.min(felt, to) - from) / (Math.min(before, to) - from);
      if (share < 1) {
        flash = false;
        hold = FORM_PLAY.hold;
        go(PLAYING, u * Math.max(0, share));
      }
      return u;
    }
    if (state === OUT) return u;
    if (!watched && u < plan.kept) {
      // Swept past: the fire falls back, out of sight at once, and the
      // change is owed again from its beginning.
      const next = view > 0 ? u - Math.min(dt, FORM_PLAY.step) / FORM_PLAY.rewind : 0;
      return next > 0 ? go(PLAYING, next) : go(READY, 0);
    }
    if (!(view > 0)) return go(OUT, 1);
    if (moved > 0) hold = 0;
    if (hold > 0) {
      hold -= dt;
      return u;
    }
    const was = u;
    u = Math.min(1, u + (Math.min(dt, FORM_PLAY.step) * rate) / plan.ms);
    if (was < plan.flash && u >= plan.flash) {
      flash = sinceFlash >= FORM_PLAY.flashes;
      if (flash) sinceFlash = 0;
    }
    if (u >= 1) state = OUT;
    return u;
  };
  return {
    /** The change's own progress, 0 → 1 (1: out, or never to be played). */
    get progress() {
      return u;
    },
    /** It is under way, its fire lit. */
    get playing() {
      return state === PLAYING;
    },
    /** It is under way or owed: a frame may start it or take it on. */
    get open() {
      return state === READY || state === PLAYING;
    },
    /** Nothing of it is to be seen any more: the form stands. */
    get finished() {
      return state === OUT || (state === PLAYING && u >= forms[key].quiet);
    },
    /** How much of its flash, and of the white heat round it, may show: at
     * most one glare a second, and none scrubbed back (0 to 1). */
    get glare() {
      return glare;
    },
    /** One frame: `form` the selected form, `at` the runway's progress, `dt`
     * the frame's time (ms), `view` the share of the figure on screen (0 to
     * 1, of what this screen can show), `ready` whether the form's art and
     * its painter are, `rate` its speed (0: held), `loose` how far the scroll
     * may wobble back (on the runway's scale). Answers its progress. */
    step(form, at, dt, view, ready, rate = 1, loose = 0) {
      slack = loose;
      advance(form, at, dt, view, ready, rate);
      const moment = forms[form]?.flash;
      const shines = moment === undefined || (u < moment ? sinceFlash >= FORM_PLAY.flashes : flash);
      glare = shines ? Math.min(1, glare + dt / FORM_PLAY.dazzle) : 0;
      return u;
    },
    /** Before the scene can draw (its assets still on the way): a reader who
     * sees the suit under the kindle is owed the change, however far the
     * scroll has run when it can. */
    approach(at, seen) {
      if (seen && at <= kindle) state = READY;
    },
    /** The change into `form` is owed: the finished form is not to be shown
     * ahead of it. */
    owes(form) {
      return state === READY && Boolean(forms[form]);
    },
    /** What came before is not known any more (the scene went still). */
    reset() {
      key = null;
      last = felt = hold = 0;
      watched = false;
      go(UNSEEN, 0);
    },
  };
}
