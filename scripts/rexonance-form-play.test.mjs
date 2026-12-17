import assert from "node:assert/strict";
import test from "node:test";
import { FORM_PLAY, createFormPlay } from "../src/lib/rexonance-form-play.js";

const make = () =>
  createFormPlay({
    kindle: 0.9,
    end: 0.975,
    forms: {
      max: { span: [0.9, 0.973], ms: 1000, flash: 0.58 },
      ultra: { span: [0.9, 0.972], ms: 1000 },
    },
  });
const near = (value, expected, label) =>
  assert.ok(Math.abs(value - expected) < 1e-9, `${label ?? ""} ${value} ≈ ${expected}`);
/** Steps the play at rest for `ms`, `dt` a frame. */
const rest = (play, at, ms, { form = "max", seen = true, dt = 20, rate = 1 } = {}) => {
  for (let t = 0; t < ms; t += dt) play.step(form, at, dt, seen, true, rate);
  return play.progress;
};

test("a flick across the window still shows the whole change, and it ends by itself", () => {
  const play = make();
  play.step("max", 0.85, 16, true, true);
  // One frame later the scroll is at the runway's end: the change has only begun.
  assert.equal(play.step("max", 1, 16, true, true), 0);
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
    play.step(form, 0.88, 16, true, true);
    play.step(form, 0.945, 16, true, true);
    assert.equal(play.playing, true);
    assert.equal(rest(play, 0.945, 1000, { form }), 1);
    assert.equal(play.playing, false);
  }
});

test("come upon past the kindle, the form simply stands", () => {
  for (const at of [0.945, 1]) {
    const play = make();
    assert.equal(play.step("max", at, 16, true, true), 1);
    assert.equal(play.playing, false);
  }
  // A jump over it out of sight (a link to a later chapter) is no arrival.
  const jumped = make();
  jumped.step("max", 0, 16, false, true);
  assert.equal(jumped.step("max", 1, 16, false, true), 1);
  assert.equal(jumped.step("max", 1, 16, true, true), 1);
});

test("it waits for its art and its painter, and for a reader who looks away", () => {
  const play = make();
  play.step("max", 0.85, 16, true, false);
  for (let i = 0; i < 100; i += 1) assert.equal(play.step("max", 1, 16, true, false), 0);
  assert.equal(play.playing, false);
  play.step("max", 1, 16, true, true);
  near(rest(play, 1, 400), 0.4);
  // Scrolled off screen it holds; back on screen it goes on from there.
  near(rest(play, 1, 5000, { seen: false }), 0.4);
  assert.equal(play.playing, true);
  near(rest(play, 1, 200), 0.6);
});

test("scrolled back, the scroll scrubs it; at rest it goes on to its end", () => {
  const play = make();
  play.step("max", 0.85, 16, true, true);
  play.step("max", 1, 16, true, true);
  rest(play, 1, 1000);
  assert.equal(play.progress, 1);
  // From past the window: exactly the window's own reading, all the way.
  for (const at of [0.99, 0.973, 0.96, 0.94, 0.92, 0.905]) {
    const u = play.step("max", at, 16, true, true);
    near(u, Math.min(1, (at - 0.9) / 0.073), `at ${at}`);
  }
  assert.equal(play.step("max", 0.9, 16, true, true), 0);
  assert.equal(play.step("max", 0.7, 16, true, true), 0);
  // Rising again plays it again.
  assert.equal(play.step("max", 0.95, 16, true, true), 0);
  near(rest(play, 0.95, 400), 0.4);
  // Back a little mid-change: no jump, and it waits a moment before it goes on.
  const back = play.step("max", 0.9499, 16, true, true);
  assert.ok(back < 0.4 && back > 0.399);
  near(rest(play, 0.9499, FORM_PLAY.hold), back);
  assert.equal(rest(play, 0.9499, 1000), 1);
  // Out inside the window, a wobble of the finger does not bring the fire back.
  assert.ok(play.step("max", 0.9498, 16, true, true) > 0.99);
});

test("a pick inside the window changes into the form picked; past it the page plays the pick", () => {
  const play = make();
  play.step("standard", 0.85, 16, true, true);
  play.step("standard", 0.94, 16, true, true);
  assert.equal(play.step("max", 0.94, 16, true, true), 0);
  assert.equal(play.playing, true);
  rest(play, 0.94, 300);
  assert.equal(play.step("ultra", 0.94, 16, true, true), 0);
  assert.equal(rest(play, 0.94, 1000, { form: "ultra" }), 1);
  play.step("ultra", 1, 16, true, true);
  assert.equal(play.step("max", 1, 16, true, true), 1);
  assert.equal(play.playing, false);
});

test("the movie's speed is its speed", () => {
  for (const rate of [0.5, 1, 2]) {
    const play = make();
    play.step("max", 0.89, 16, true, true);
    play.step("max", 0.91, 16, true, true);
    near(rest(play, 0.91, 400, { rate }), 0.4 * rate, `×${rate}`);
  }
});

test("a long task slows it; its flash shines once a second at most, never in reverse", () => {
  const play = make();
  play.step("max", 0.89, 16, true, true);
  play.step("max", 1, 16, true, true);
  near(play.step("max", 1, 4000, true, true), FORM_PLAY.step / 1000);
  rest(play, 1, 500);
  assert.ok(play.progress >= 0.58);
  assert.equal(play.flash, true);
  // Scrubbed back over the blast and let go: it blows apart without the flash.
  play.step("max", 0.93, 16, true, true);
  assert.ok(play.progress < 0.58);
  assert.equal(play.flash, false);
  rest(play, 0.93, 400);
  assert.ok(play.progress > 0.58 || rest(play, 0.93, 200) > 0.58);
  assert.equal(play.flash, false);
  // Much later it may shine again.
  rest(play, 0.93, 2000);
  play.step("max", 0.8, 16, true, true);
  play.step("max", 0.95, 16, true, true);
  rest(play, 0.95, 700);
  assert.equal(play.flash, true);
});

test("before the scene can draw: the suit seen under the kindle is the change owed, until it is left behind", () => {
  const inside = make();
  inside.approach(0.4, true);
  inside.approach(0.95, true);
  assert.equal(inside.step("max", 0.95, 16, true, true), 0);
  assert.equal(inside.playing, true);
  // Flung to the runway's end meanwhile, it is still owed; left behind, not.
  const flung = make();
  flung.approach(0.4, true);
  flung.approach(1, true);
  assert.equal(flung.owes("max"), true);
  assert.equal(flung.owes("standard"), false, "only MAX and ULTRA change here");
  assert.equal(flung.step("max", 1, 16, true, true), 0);
  assert.equal(flung.playing, true);
  const past = make();
  past.approach(0.4, true);
  past.approach(1, false);
  past.approach(1, true);
  assert.equal(past.owes("max"), false);
  assert.equal(past.step("max", 1, 16, true, true), 1);
  const unseen = make();
  unseen.approach(0, false);
  assert.equal(unseen.step("max", 0.95, 16, true, true), 1);
});

test("the scene gone still, what came before is forgotten", () => {
  const play = make();
  play.step("max", 0.85, 16, true, true);
  play.step("max", 0.95, 16, true, true);
  play.reset();
  assert.equal(play.playing, false);
  assert.equal(play.step("max", 0.95, 16, true, true), 1);
});
