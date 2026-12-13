// The actual mountScrollSurge with a controllable play. The skin has its own
// tests. Here the scene is visible unless the form burst itself covers it.
import assert from "node:assert/strict";
import test from "node:test";
import { REXONANCE_FORM_FIGURES as forms } from "../src/lib/rexonance-forms.ts";
import { REXONANCE_SUIT_FIGURE as standard } from "../src/lib/rexonance-suit.ts";
import { mountSurge } from "./rexonance-scroll-surge-fixture.mjs";

function runway(t, options, offline = () => false) {
  const plays = [];
  const stage = {
    warmFormBurst() {},
    playFormBurst({ from, to, kind }) {
      const play = {
        from: from.src,
        to: to.src,
        kind,
        done: false,
        swapped: false,
        cancelled: 0,
        cancel() {
          this.cancelled++;
        },
      };
      plays.push(play);
      return play;
    },
  };
  const formBurst = {
    stage: null,
    loads: 0,
    async load() {
      this.loads++;
      this.stage = offline() ? null : stage;
      return this.stage;
    },
  };
  const run = mountSurge({ budget: null, formBurst, ...options });
  t.after(run.dispose);
  const data = run.host.dataset;
  const uncovered = () => {
    assert.ok(!("rznCovered" in data), "the scene can draw again");
    assert.ok(!("rznBurst" in data), "the form layer is gone");
  };
  return { run, data, plays, formBurst, uncovered };
}

test("native MAX and ULTRA warm no burst in the build or the burn, even after a selection", async (t) => {
  for (const form of ["max", "ultra"]) {
    const { run, data, plays, formBurst, uncovered } = runway(t, { form, q: 0.5 });
    await run.tick(60);
    run.q = 0.95;
    await run.tick(3);
    data.form = form === "max" ? "ultra" : "max";
    await run.tick(60);
    assert.equal(formBurst.loads, 0);
    assert.equal(run.images[forms.max], undefined);
    assert.equal(run.images[forms.ultra], undefined);
    uncovered();
    run.q = 1;
    await run.tick(20);
    assert.equal(formBurst.loads, 1);
    assert.equal(
      run.images[standard],
      1,
      "reuse the standard art already readied for the crescendo",
    );
    assert.equal(plays.length, 0, "the native burn never replays as a burst");
    uncovered();
  }
});

test("a late stage cannot warm a renderer over an earlier part of the suit-up", async (t) => {
  let warms = 0;
  const pending = Promise.withResolvers();
  const run = mountSurge({
    q: 1,
    budget: null,
    formBurst: { stage: null, load: () => pending.promise },
  });
  t.after(run.dispose);
  await run.tick();
  run.q = 0.5;
  await run.tick();
  pending.resolve({
    warmFormBurst() {
      warms++;
    },
  });
  await run.tick();
  assert.equal(warms, 0);
  run.q = 1;
  await run.tick(2);
  assert.equal(warms, 1, "the loaded stage is warmed when needed again");
});

test("the lab warms after .4 and a failed request retries only on a new pick or visit", async (t) => {
  for (const direct of [false, true]) {
    let offline = true;
    const { run, data, formBurst, plays } = runway(
      t,
      {
        q: 0.4,
        direct,
        fail: (url) => offline && url === forms.max,
      },
      () => offline,
    );
    await run.tick(2);
    assert.equal(formBurst.loads, 0);
    run.q = direct ? 0.401 : 1;
    await run.tick(60);
    assert.equal(formBurst.loads, 1);
    assert.equal(run.images[forms.max], 1);
    assert.equal(run.images[forms.ultra], 1);
    offline = false;
    if (direct) data.form = "standard";
    else {
      run.q = 0.5;
      await run.tick();
      run.q = 1;
    }
    await run.tick(60);
    assert.equal(formBurst.loads, 2);
    assert.equal(run.images[forms.max], 2);
    assert.equal(run.images[forms.ultra], 1, "ready images are reused");
    run.q = 1;
    await run.tick();
    data.form = "max";
    await run.tick();
    assert.equal(plays.length, 1);
    assert.equal(plays[0].to, forms.max);
  }
});

test("a pick over the finished suit plays once and hands back cleanly, including on reverse", async (t) => {
  for (const direct of [false, true]) {
    const { run, data, plays, uncovered } = runway(t, { form: "standard", q: 1, direct });
    await run.tick(3);
    for (const [from, form, to, kind] of [
      [standard, "max", forms.max, "max"],
      [forms.max, "ultra", forms.ultra, "ultra"],
      [forms.ultra, "standard", standard, "release"],
    ]) {
      data.form = form;
      await run.tick(2);
      const play = plays.at(-1);
      assert.deepEqual([play.from, play.to, play.kind], [from, to, kind]);
      assert.equal(data.rznBurst, kind);
      assert.ok("rznCovered" in data);
      play.done = play.swapped = true;
      await run.tick();
      assert.ok(!("rznCovered" in data), "the scene is raised first");
      assert.equal(play.cancelled, 0);
      await run.tick(3);
      assert.equal(play.cancelled, 1);
      uncovered();
    }
    data.form = "ultra";
    await run.tick();
    assert.equal(plays.length, 4);
    assert.ok("rznCovered" in data);
    run.q = 0.95;
    await run.tick(20);
    uncovered();
    assert.equal(plays.at(-1).cancelled, 1);
    data.form = "max";
    await run.tick(20);
    uncovered();
    run.q = 1;
    await run.tick(20);
    assert.equal(plays.length, 4);
  }
});

test("a missing final painting leaves the standard suit on screen for the next pick", async (t) => {
  for (const [form, next] of [["max", "standard"], ["ultra", "max"]]) {
    const { run, data, plays, uncovered } = runway(t, { form, q: 0.5 });
    await run.tick(2);
    // The burst has its own copy of the image. The scene is still on
    // standard when its request times out, or while the retry is pending.
    data.rznPhase = "evolve";
    run.q = 1;
    await run.tick(4);
    assert.equal(run.images[forms[form]], 1);
    data.form = next;
    // The engine can redraw the new pick before the surge's next frame.
    data.rznPhase = "complete";
    await run.tick();
    if (next === "standard") {
      assert.equal(plays.length, 0, "nothing to release");
      uncovered();
    } else {
      assert.equal(plays.length, 1);
      assert.equal(plays[0].from, standard);
      assert.equal(plays[0].to, forms[next]);
    }
  }
});

test("a rapid retarget starts from the form on screen before or after the swap", async (t) => {
  for (const swapped of [false, true]) {
    const { run, data, plays } = runway(t, { form: "standard", direct: true, q: 1 });
    await run.tick(2);
    data.form = "max";
    await run.tick();
    plays[0].swapped = swapped;
    data.form = "ultra";
    await run.tick();
    assert.equal(plays[0].cancelled, 1);
    assert.equal(plays[1].from, swapped ? forms.max : standard);
    assert.equal(plays[1].to, forms.ultra);
  }
});

test("a lab seek and pick reaching the end together still belong to the native burn", async (t) => {
  for (const form of ["standard", "max"]) {
    const { run, data, plays, uncovered } = runway(t, { q: 0.95, direct: true });
    await run.tick(2);
    run.q = 1;
    data.form = form;
    await run.tick(2);
    assert.equal(plays.length, 0);
    uncovered();
    data.form = "ultra";
    await run.tick();
    assert.equal(plays[0].from, form === "standard" ? standard : forms.max);
  }
});

test("the assembly picker's replay leave suppresses a competing manual play", async (t) => {
  const { run, data, plays, uncovered } = runway(t, { q: 1 });
  await run.tick(3);
  data.form = "max";
  const leave = new CustomEvent("rexonance:assembly-leave", {
    cancelable: true,
    detail: { done() {} },
  });
  run.host.dispatchEvent(leave);
  assert.ok(leave.defaultPrevented);
  await run.tick(4);
  uncovered();
  run.host.dispatchEvent(new Event("rexonance:assembly-leave-cancel"));
  await run.tick(4);
  assert.equal(plays.length, 0);
  uncovered();
});
