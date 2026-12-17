import assert from "node:assert/strict";
import test from "node:test";
import { FORM_PLAY, createFormPlay } from "../src/lib/rexonance-form-play.js";

const make = () =>
  createFormPlay({
    kindle: 0.9,
    end: 0.975,
    forms: {
      max: { span: [0.9, 0.973], ms: 1000, flash: 0.58, kept: 0.58, quiet: 0.96 },
      ultra: { span: [0.9, 0.972], ms: 1000, kept: 0.63, quiet: 0.97 },
    },
  });
const near = (value, expected, label) =>
  assert.ok(Math.abs(value - expected) < 1e-9, `${label ?? ""} ${value} ≈ ${expected}`);
/** Steps the play at rest for `ms`, `dt` a frame. */
const rest = (play, at, ms, { form = "max", view = 1, dt = 20, rate = 1 } = {}) => {
  for (let t = 0; t < ms; t += dt) play.step(form, at, dt, view, true, rate);
  return play.progress;
};

test("a flick across the window still shows the whole change, and it ends by itself", () => {
  const play = make();
  play.step("max", 0.85, 16, 1, true);
  // One frame later the scroll is at the runway's end: the change has only begun.
  assert.equal(play.step("max", 1, 16, 1, true), 0);
  assert.equal(play.playing, true);
  near(rest(play, 1, 500), 0.5);
  assert.equal(rest(play, 1, 500), 1);
  assert.equal(play.playing, false);
  // Out, it stays out.
  assert.equal(rest(play, 1, 5000), 1);
});

test("a rest inside the window ends in the form too, for MAX and for ULTRA", () => {
  for (const form of ["max", "ultra"]) {
    const play = make();
    play.step(form, 0.88, 16, 1, true);
    play.step(form, 0.945, 16, 1, true);
    assert.equal(play.playing, true);
    assert.equal(rest(play, 0.945, 1000, { form }), 1);
    assert.equal(play.playing, false);
  }
});

test("come upon past the kindle, the form simply stands", () => {
  for (const at of [0.945, 1]) {
    const play = make();
    assert.equal(play.step("max", at, 16, 1, true), 1);
    assert.equal(play.playing, false);
  }
  // Nothing of the runway seen before: out of sight, then come upon.
  const unseen = make();
  unseen.step("max", 0, 16, 0, true);
  assert.equal(unseen.step("max", 1, 16, 0, true), 1);
  assert.equal(unseen.step("max", 1, 16, 1, true), 1);
});

test("it waits for its art and its painter", () => {
  const play = make();
  play.step("max", 0.85, 16, 1, false);
  for (let i = 0; i < 100; i += 1) assert.equal(play.step("max", 1, 16, 1, false), 0);
  assert.equal(play.playing, false);
  assert.equal(play.open, true);
  play.step("max", 1, 16, 1, true);
  near(rest(play, 1, 400), 0.4);
});

test("swept past, it does not play to nobody: the fire falls back and the whole change is owed", () => {
  const play = make();
  play.step("max", 0.85, 16, 1, true);
  play.step("max", 0.95, 16, 1, true);
  near(rest(play, 1, 200), 0.2);
  // Partly off: it goes on while most of the figure is there…
  near(rest(play, 1, 100, { view: FORM_PLAY.leave }), 0.3);
  // …and falls back once it is not, to nothing, and stays there.
  const falling = play.step("max", 1, 20, FORM_PLAY.leave - 0.01, true);
  assert.ok(falling < 0.3 && falling > 0.25, "without a cut");
  assert.equal(rest(play, 1, FORM_PLAY.rewind, { view: 0.5 }), 0);
  assert.equal(play.playing, false);
  assert.equal(play.open, true);
  assert.equal(play.finished, false);
  assert.equal(rest(play, 1, 60000, { view: 0.5 }), 0);
  // Coming back, from below: not for a part of it, then the whole change.
  assert.equal(play.step("max", 1, 16, FORM_PLAY.enter - 0.01, true), 0);
  assert.equal(play.playing, false);
  play.step("max", 1, 16, FORM_PLAY.enter, true);
  assert.equal(play.playing, true);
  assert.equal(rest(play, 1, 1000), 1);
});

test("flung past without a frame of it in view, it is owed; out of sight its fire is gone at once", () => {
  const play = make();
  play.step("max", 0.6, 16, 1, true);
  assert.equal(play.step("max", 1, 16, 0, true), 0);
  assert.equal(play.open, true);
  play.step("max", 1, 16, 1, true);
  near(rest(play, 1, 300), 0.3);
  assert.equal(play.step("max", 1, 16, 0, true), 0);
  assert.equal(play.open, true);
});

test("once the form has broken through, it only finishes, watched or not", () => {
  for (const [form, kept] of [["max", 0.58], ["ultra", 0.63]]) {
    const play = make();
    play.step(form, 0.85, 16, 1, true);
    play.step(form, 1, 16, 1, true);
    rest(play, 1, kept * 1000 + 20, { form });
    assert.equal(rest(play, 1, 1000, { form, view: 0.3 }), 1);
    const gone = make();
    gone.step(form, 0.85, 16, 1, true);
    gone.step(form, 1, 16, 1, true);
    rest(gone, 1, kept * 1000 + 20, { form });
    assert.equal(gone.step(form, 1, 16, 0, true), 1, "out of sight, at once");
  }
});

test("held, it stands where it is and goes on when let go; held before it starts, it waits", () => {
  const play = make();
  play.step("max", 0.89, 16, 1, true);
  play.step("max", 0.92, 16, 1, true);
  near(rest(play, 0.92, 300), 0.3);
  near(rest(play, 0.92, 20000, { rate: 0 }), 0.3);
  assert.equal(play.playing, true);
  near(rest(play, 0.92, 300), 0.6);
  const early = make();
  early.step("max", 0.89, 16, 1, true);
  assert.equal(rest(early, 0.901, 5000, { rate: 0 }), 0);
  assert.equal(early.open, true);
  early.step("max", 0.901, 16, 1, true);
  near(rest(early, 0.901, 200), 0.2);
});

test("it reads finished once nothing of it shows, a wobble of the finger included", () => {
  const play = make();
  play.step("max", 0.85, 16, 1, true);
  assert.equal(play.finished, false);
  play.step("max", 0.945, 16, 1, true);
  rest(play, 0.945, 900);
  assert.equal(play.finished, false);
  rest(play, 0.945, 200);
  assert.equal(play.finished, true);
  play.step("max", 0.9445, 16, 1, true);
  assert.equal(play.finished, true);
  play.step("max", 0.93, 16, 1, true);
  assert.equal(play.finished, false);
});

test("scrolled back, the scroll scrubs it; at rest it goes on to its end", () => {
  const play = make();
  play.step("max", 0.85, 16, 1, true);
  play.step("max", 1, 16, 1, true);
  rest(play, 1, 1000);
  assert.equal(play.progress, 1);
  // From past the window: exactly the window's own reading, all the way.
  for (const at of [0.99, 0.973, 0.96, 0.94, 0.92, 0.905]) {
    const u = play.step("max", at, 16, 1, true);
    near(u, Math.min(1, (at - 0.9) / 0.073), `at ${at}`);
  }
  assert.equal(play.step("max", 0.9, 16, 1, true), 0);
  assert.equal(play.step("max", 0.7, 16, 1, true), 0);
  // Rising again plays it again.
  assert.equal(play.step("max", 0.95, 16, 1, true), 0);
  near(rest(play, 0.95, 400), 0.4);
  // Back a little mid-change: no jump, and it waits a moment before it goes on.
  const back = play.step("max", 0.9499, 16, 1, true);
  assert.ok(back < 0.4 && back > 0.399);
  near(rest(play, 0.9499, FORM_PLAY.hold), back);
  assert.equal(rest(play, 0.9499, 1000), 1);
  // Out inside the window, a wobble of the finger does not bring the fire back.
  assert.ok(play.step("max", 0.9498, 16, 1, true) > 0.99);
});

test("a pick inside the window changes into the form picked; past it the page plays the pick", () => {
  const play = make();
  play.step("standard", 0.85, 16, 1, true);
  play.step("standard", 0.94, 16, 1, true);
  assert.equal(play.step("max", 0.94, 16, 1, true), 0);
  assert.equal(play.playing, true);
  rest(play, 0.94, 300);
  assert.equal(play.step("ultra", 0.94, 16, 1, true), 0);
  assert.equal(rest(play, 0.94, 1000, { form: "ultra" }), 1);
  play.step("ultra", 1, 16, 1, true);
  assert.equal(play.step("max", 1, 16, 1, true), 1);
  assert.equal(play.playing, false);
});

test("a wobble of the finger takes nothing back; a real scroll back does, to nothing at the kindle", () => {
  const loose = 0.012;
  for (const [at, wobble] of [[0.92, 0.0026], [0.945, 0.0088], [0.97, 0.0088]]) {
    const play = make();
    play.step("max", 0.89, 16, 1, true, 1, loose);
    play.step("max", at, 16, 1, true, 1, loose);
    for (let i = 0; i < 50; i += 1) play.step("max", at - (i % 2 ? 0 : wobble), 20, 1, true, 1, loose);
    near(play.progress, 1, `wobbling by ${wobble} at ${at} it still plays to its end`);
    assert.equal(play.glare, 1);
  }
  const back = make();
  back.step("max", 0.89, 16, 1, true, 1, loose);
  back.step("max", 1, 16, 1, true, 1, loose);
  for (let i = 0; i < 60; i += 1) back.step("max", 1, 20, 1, true, 1, loose);
  let last = back.progress;
  for (let at = 1; at > 0.9; at -= 0.0005) {
    const u = back.step("max", at, 16, 1, true, 1, loose);
    assert.ok(u <= last && last - u < 0.02, `one way and without a jump at ${at}`);
    last = u;
  }
  assert.ok(last < 0.02, "nothing is left to cut at the kindle");
});

test("the movie's speed is its speed", () => {
  for (const rate of [0.5, 1, 2]) {
    const play = make();
    play.step("max", 0.89, 16, 1, true);
    play.step("max", 0.91, 16, 1, true);
    near(rest(play, 0.91, 400, { rate }), 0.4 * rate, `×${rate}`);
  }
});

test("a long task slows it; its glare shines once a second at most, never in reverse", () => {
  const play = make();
  play.step("max", 0.89, 16, 1, true);
  play.step("max", 1, 16, 1, true);
  near(play.step("max", 1, 4000, 1, true), FORM_PLAY.step / 1000);
  rest(play, 1, 500);
  assert.ok(play.progress >= 0.58);
  assert.equal(play.glare, 1, "the first blast in full");
  // Scrubbed back over the blast and let go: the white heat before it and the
  // blast itself stay dim for the rest of that second.
  play.step("max", 0.93, 16, 1, true);
  assert.ok(play.progress < 0.58);
  assert.equal(play.glare, 0, "at once");
  let most = 0;
  while (play.progress < 0.7) {
    play.step("max", 0.93, 20, 1, true);
    most = Math.max(most, play.glare);
  }
  assert.equal(most, 0);
  // Much later it may shine again, the heat before it first.
  rest(play, 0.93, 2000);
  play.step("max", 0.8, 16, 1, true);
  play.step("max", 0.95, 16, 1, true);
  rest(play, 0.95, 500);
  assert.equal(play.glare, 1);
  rest(play, 0.95, 200);
  assert.equal(play.glare, 1);
});

test("a wobble of the finger long before the blast takes nothing from it", () => {
  const play = make();
  play.step("max", 0.89, 16, 1, true);
  play.step("max", 0.95, 16, 1, true);
  rest(play, 0.95, 200);
  play.step("max", 0.9498, 16, 1, true);
  rest(play, 0.9498, 1000);
  assert.ok(play.progress > 0.58);
  assert.equal(play.glare, 1);
});

test("before the scene can draw: the suit seen under the kindle is the change owed", () => {
  const inside = make();
  inside.approach(0.4, true);
  inside.approach(0.95, true);
  assert.equal(inside.step("max", 0.95, 16, 1, true), 0);
  assert.equal(inside.playing, true);
  // Flung to the runway's end meanwhile, it is still owed.
  const flung = make();
  flung.approach(0.4, true);
  flung.approach(1, true);
  assert.equal(flung.owes("max"), true);
  assert.equal(flung.owes("standard"), false, "only MAX and ULTRA change here");
  assert.equal(flung.step("max", 1, 16, 1, true), 0);
  assert.equal(flung.playing, true);
  const past = make();
  past.approach(0.4, true);
  // Left behind, it is owed to the reader who comes back.
  past.approach(1, false);
  assert.equal(past.owes("max"), true);
  const unseen = make();
  unseen.approach(0, false);
  assert.equal(unseen.step("max", 0.95, 16, 1, true), 1);
});

test("the scene gone still, what came before is forgotten", () => {
  const play = make();
  play.step("max", 0.85, 16, 1, true);
  play.step("max", 0.95, 16, 1, true);
  play.reset();
  assert.equal(play.playing, false);
  assert.equal(play.step("max", 0.95, 16, 1, true), 1);
});
