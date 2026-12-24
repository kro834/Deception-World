// The scroll layer alone. A parked layer keeps its last frame and releases
// its animation clock. The movie and scrubber drive ordinary scroll events.
import assert from "node:assert/strict";
import test from "node:test";
import { CRESCENDO_FINALE_MS } from "../src/lib/rexonance-suit-crescendo.ts";
import { createLabLeave } from "../src/lib/transformation-lab-leave.ts";
import { mountSurge } from "./rexonance-scroll-surge-fixture.mjs";

function runway(t, options) {
  const stage = mountSurge(options);
  t.after(stage.dispose);
  return stage;
}

async function atRest(stage) {
  await stage.tick(12);
  const { steps, reads, draws } = stage.stats;
  await stage.tick(60);
  assert.equal(stage.stats.draws, draws);
  assert.equal(stage.stats.reads, reads, "no layout reads at rest");
  assert.equal(stage.stats.steps, steps, "no particle or completion clock at rest");
  assert.equal(stage.pending, 0);
}

for (const form of ["max", "ultra"]) {
  test(`${form} sleeps at both ends and follows scroll through the final pixel in both directions`, async (t) => {
    const stage = runway(t, { form, q: 0 });
    await atRest(stage);
    stage.q = 0.5;
    await stage.tick(2);
    assert.equal(stage.stats.progress, 0.5);
    const before = stage.stats.draws;
    await stage.tick(4);
    assert.equal(stage.stats.draws, before + 4, "a paused swarm keeps moving");
    stage.q = 1;
    await atRest(stage);
    for (const q of [0.975, 0.975 - 1 / 2500, 0.975, 0.975 + 1 / 2500, 1]) {
      stage.q = q;
      await stage.tick(16);
      assert.ok(Math.abs(stage.stats.progress - q) < 1e-8, `q=${q}`);
      assert.equal(stage.pending > 0, q < 0.975);
    }
    stage.q = 0;
    await atRest(stage);
  });
}

test("a late skin, loss of its context and a pending effect each get their frames", async (t) => {
  const ready = Promise.withResolvers();
  const stage = runway(t, { q: 1, skinReady: ready.promise });
  await atRest(stage);
  assert.equal(stage.host.dataset.rznSkin, undefined);
  ready.resolve();
  await stage.tick(4);
  assert.equal(stage.host.dataset.rznSkin, "");
  assert.equal(stage.pending, 0);
  stage.renderer.lost = true;
  stage.canvas.dispatchEvent(new Event("webglcontextlost"));
  await stage.tick();
  assert.equal(stage.host.dataset.rznSkin, undefined);
  stage.q = 0.89;
  await stage.tick(16);
  stage.q = 1;
  await stage.tick(32);
  assert.ok(stage.pending > 0, "the completion is still playing");
  const draws = stage.stats.draws;
  await stage.tick(Math.ceil(CRESCENDO_FINALE_MS * 60 / 1000));
  assert.ok(stage.stats.draws > draws, "the completion draws even at the end of the runway");
  await atRest(stage);
});

test("an interrupted replay answers immediately and a cancelled replay returns to rest", async (t) => {
  for (const form of ["standard", "ultra"]) {
    const stage = runway(t, { form, q: 1 });
    const answers = [];
    const replay = () => {
      const event = new CustomEvent("rexonance:assembly-leave", {
        cancelable: true,
        detail: { done: (ok) => answers.push(ok) },
      });
      stage.host.dispatchEvent(event);
      assert.ok(event.defaultPrevented);
    };
    await atRest(stage);
    replay();
    await stage.tick(2);
    assert.ok(stage.pending > 0);
    stage.q = 0.4;
    await stage.tick(2);
    assert.deepEqual(answers, [false], "the reader took the playhead");
    stage.q = 1;
    await atRest(stage);
    replay();
    await stage.tick(2);
    stage.host.dispatchEvent(new Event("rexonance:assembly-leave-cancel"));
    await atRest(stage);
    assert.deepEqual(answers, [false, false], "each interrupted leave answered exactly once");
  }
});

test("cancelling from a completion answer cannot end the next Rexonance fade", async (t) => {
  for (const form of ["max", "ultra"]) {
    const stage = runway(t, { form, q: 1 });
    const answers = [];
    const replay = (done) => {
      const event = new CustomEvent("rexonance:assembly-leave", { cancelable: true, detail: { done } });
      stage.host.dispatchEvent(event);
      assert.ok(event.defaultPrevented);
    };
    await atRest(stage);
    replay((ok) => {
      answers.push(ok);
      // The movie found a new chapter while validating the successful fade.
      stage.host.dispatchEvent(new Event("rexonance:assembly-leave-cancel"));
    });
    await stage.tick(42);
    assert.deepEqual(answers, [true], "the first fade answered");
    replay((ok) => answers.push(ok));
    await stage.tick(36);
    assert.deepEqual(answers, [true], "an older hold cannot shorten the second fade");
    await stage.tick(6);
    assert.deepEqual(answers, [true, true], "the second fade reaches its own end");
  }
});

test("hiding a page cancels a pending replay before the movie can restart the scroll", async (t) => {
  for (const form of ["max", "ultra", "standard"]) {
    const stage = runway(t, { form, q: 1 });
    await atRest(stage);
    const answers = [];
    const replay = () => {
      const event = new CustomEvent("rexonance:assembly-leave", {
        cancelable: true,
        detail: {
          done(ok) {
            answers.push(ok);
            if (ok) stage.q = 0;
          },
        },
      });
      stage.host.dispatchEvent(event);
      assert.ok(event.defaultPrevented);
    };
    replay();
    await stage.tick(2);
    // The movie loads after the layer. Its own cancellation is too late if
    // the layer already answered yes while handling the visibility change.
    stage.document.hidden = true;
    stage.document.dispatchEvent(new Event("visibilitychange"));
    assert.deepEqual(answers, [false], form);
    assert.equal(stage.q, 1);
    stage.document.hidden = false;
    stage.document.dispatchEvent(new Event("visibilitychange"));
    await stage.tick(190);
    assert.equal(stage.q, 1);
    assert.deepEqual(answers, [false], "no delayed replay on return");
    replay();
    await stage.tick(110);
    assert.deepEqual(answers, [false, true], "a new press still works");
    assert.equal(stage.q, 0);
  }
});

test("hidden lab and still-image leaves cancel, a visible page leaving the viewport can continue", async (t) => {
  for (const direct of [true, false]) {
    const stage = runway(t, { direct, q: 1 });
    await stage.tick(4);
    if (!direct) stage.setReduced(true);
    const leave = createLabLeave(stage.window);
    let moves = 0;
    const ask = () => leave.ask(stage.host, () => moves++);
    assert.ok(ask());
    stage.document.hidden = true;
    stage.document.dispatchEvent(new Event("visibilitychange"));
    assert.equal(leave.pending, false);
    stage.document.hidden = false;
    stage.document.dispatchEvent(new Event("visibilitychange"));
    await stage.tick(190);
    assert.equal(moves, 0);
    assert.ok(ask());
    if (direct) stage.setVisible(false);
    await stage.tick(60);
    assert.equal(moves, 1);
    assert.equal(leave.pending, false);
  }
});

test("a parked page follows restoration, layout, visibility, motion and engine state", async (t) => {
  const stage = runway(t, { q: 1 });
  await atRest(stage);
  stage.place(0.5);
  stage.window.dispatchEvent(new Event("pageshow"));
  await stage.tick();
  assert.equal(stage.stats.progress, 0.5);
  stage.q = 0;
  await atRest(stage);
  stage.place(1);
  stage.resize();
  await stage.tick(2);
  assert.equal(stage.stats.progress, 1);
  for (const visible of [
    (on) => stage.setVisible(on),
    (on) => stage.setReduced(!on),
    (on) => { stage.host.dataset.rznState = on ? "live" : "loading"; },
    (on) => {
      stage.document.hidden = !on;
      stage.document.dispatchEvent(new Event("visibilitychange"));
    },
  ]) {
    visible(false);
    stage.q = 0.5;
    await stage.tick(2);
    assert.equal(stage.pending, 0);
    assert.equal(stage.host.dataset.rznSkin, undefined);
    visible(true);
    await stage.tick(2);
    assert.equal(stage.stats.progress, 0.5);
    assert.equal(stage.host.dataset.rznSkin, "");
    stage.q = 1;
    await atRest(stage);
  }
});

test("the lab can move its direct clock even without a window scroll", async (t) => {
  const stage = runway(t, { direct: true, q: 1 });
  await stage.tick(4);
  stage.place(0.45);
  await stage.tick();
  assert.equal(stage.stats.progress, 0.45);
  assert.equal(stage.stats.reads, 0);
});

test("the standard print follows the lab playhead and keeps the fire in front and behind", async (t) => {
  const draws = [];
  let disposals = 0;
  const prism = {
    createPrismGrowth(canvas, art, base, field, options) {
      assert.ok(art.complete && base.complete && field.complete);
      assert.equal(options.nativeResolution, true);
      return {
        draw(q, entry) {
          assert.equal(entry, false);
          draws.push(q);
        },
        dispose() { disposals++; },
      };
    },
  };
  const stage = runway(t, { form: "standard", direct: true, q: 0, prism });
  assert.equal(stage.surface.dataset.ready, undefined, "no replacement before the first draw");
  await stage.tick(5);
  assert.equal(stage.surface.dataset.ready, "");
  assert.deepEqual(draws, [0]);
  for (const value of [0.075, 0.42, 0.6, 0.89, 0.9, 1, 0.89, 0.42]) {
    stage.q = value;
    await stage.tick(2);
    assert.equal(draws.at(-1), value);
    assert.equal(stage.surface.dataset.ready, "");
  }
  assert.deepEqual(draws, [0, 0.075, 0.42, 0.6, 0.89, 0.9, 1, 0.89, 0.42]);
  assert.deepEqual(stage.stats.fire.slice(0, 2).map((call) => call.side), ["back", "front"]);
  assert.ok(stage.stats.fire.every((call) => Math.abs(call.clock - 0.075 * 12) < 0.0001));
  stage.host.dataset.form = "ultra";
  assert.equal(disposals, 1);
  assert.equal(stage.surface.dataset.ready, undefined);
  stage.q = 0.5;
  await stage.tick(2);
  assert.equal(draws.at(-1), 0.42, "the print never draws over a second form");
  stage.host.dataset.form = "standard";
  await stage.tick(4);
  assert.equal(draws.at(-1), 0.5);
  stage.setReduced(true);
  assert.equal(stage.surface.dataset.ready, undefined);
  assert.equal(disposals, 2);
});

test("the scene is raised in the very frame the print hands it the figure, wherever the layer's own playhead is", async (t) => {
  const prism = { createPrismGrowth: () => ({ draw() {}, dispose() {} }) };
  const stage = runway(t, { form: "max", q: 0.5, prism, printed: (form) => form !== "excelsior" });
  const scene = stage.host.querySelector().querySelector("canvas.rzn-canvas");
  await stage.tick(12);
  assert.equal(stage.surface.dataset.ready, "");
  assert.equal(scene.style.opacity, "0.000", "the print alone shows the assembly");
  // The scene's playhead is past the kindle first: its flag hides the print.
  stage.q = 0.86;
  await stage.tick(2);
  stage.host.dataset.rznPrismBurn = "";
  assert.equal(scene.style.opacity, "", "never a frame without a figure");
  await stage.tick(3);
  assert.equal(scene.style.opacity, "", "nor while this layer is still under it");
  delete stage.host.dataset.rznPrismBurn;
  await stage.tick(2);
  assert.equal(scene.style.opacity, "0.000", "scrolled back, the print has it again");
});

test("the lab's light layer rests with its playhead and draws again for whatever can change it", async (t) => {
  const prism = { createPrismGrowth: () => ({ draw() {}, dispose() {} }) };
  const drawn = async (stage, frames) => {
    const { draws } = stage.stats;
    await stage.tick(frames);
    return stage.stats.draws - draws;
  };
  const lab = runway(t, { form: "standard", direct: true, q: 0, prism });
  await lab.tick(6);
  for (const q of [0.42, 0.6, 0.42]) {
    lab.q = q;
    assert.ok((await drawn(lab, 1)) === 1, `a seek to ${q} is drawn in its own frame`);
    await lab.tick(6);
    assert.equal(await drawn(lab, 60), 0, `nothing is drawn while ${q} stands`);
  }
  // Under the threshold of a move, but not the same picture.
  lab.place(0.42 + 0.00004);
  assert.ok((await drawn(lab, 8)) >= 1);
  assert.equal(await drawn(lab, 30), 0);
  lab.resize();
  assert.ok((await drawn(lab, 8)) >= 1, "a new size clears the canvases");
  assert.equal(await drawn(lab, 30), 0);
  lab.setVisible(false);
  await lab.tick(2);
  lab.setVisible(true);
  assert.ok((await drawn(lab, 8)) >= 1, "back on the screen");
  assert.equal(await drawn(lab, 30), 0);
  lab.host.dataset.form = "ultra";
  lab.q = 0.55;
  await lab.tick(4);
  assert.equal(await drawn(lab, 30), 30, "ULTRA's currents keep running");

  const page = runway(t, { form: "standard", q: 0.42, prism });
  await page.tick(60);
  assert.equal(await drawn(page, 30), 30, "the page's flame has a clock of its own");
});

test("the lab's light layer asks for no frame while it stands, and each change wakes it in its own frame", async (t) => {
  const prism = { createPrismGrowth: () => ({ draw() {}, dispose() {} }) };
  const lab = runway(t, { form: "standard", direct: true, q: 0, prism, clasps: {}, announced: true });
  await atRest(lab);
  for (const q of [0.42, 0.6, 1, 0.42, 0, 0.42]) {
    const { draws } = lab.stats;
    lab.q = q;
    await lab.tick();
    assert.ok(lab.stats.draws > draws, `a seek to ${q} is drawn in its own frame`);
    assert.equal(lab.stats.progress, q);
    lab.q = q; // the same moment again: asked, answered, back to rest
    await lab.tick(q === 1 ? 240 : 0);
    await atRest(lab);
  }
  for (const change of [
    () => lab.resize(),
    () => { lab.setVisible(false); lab.setVisible(true); },
    () => { lab.host.dataset.form = "max"; },
    () => { lab.host.dataset.form = "standard"; },
    () => { lab.renderer.lost = true; lab.canvas.dispatchEvent(new Event("webglcontextlost")); },
  ]) {
    const { draws } = lab.stats;
    change();
    await lab.tick(2);
    assert.ok(lab.stats.draws > draws, String(change));
    await lab.tick(12);
  }
  lab.dispose();
  lab.q = 0.6;
  assert.equal(lab.pending, 0, "gone: its playhead wakes nothing");
});

test("a delayed arrival map waits for a fresh assembly instead of changing the body at ignition", async (t) => {
  const pending = Promise.withResolvers();
  const draws = [];
  const stage = runway(t, { form: "standard", q: 0, direct: true, prism: pending.promise });
  await stage.tick(3);
  stage.q = 0.42;
  await stage.tick();
  pending.resolve({
    createPrismGrowth: () => ({ draw(q) { draws.push(q); }, dispose() {} }),
  });
  for (const value of [0.6, 0.89, 0.9, 1]) {
    stage.q = value;
    await stage.tick(3);
    assert.equal(stage.surface.dataset.ready, undefined);
    assert.equal(stage.surface.dataset.fallback, "");
  }
  assert.deepEqual(draws, []);
  stage.q = 0;
  await stage.tick();
  assert.deepEqual(draws, [0]);
  assert.equal(stage.surface.dataset.ready, "");
  assert.equal(stage.surface.dataset.fallback, undefined);
});

test("a lost print releases its canvas and restores the existing layers on the same playhead", async (t) => {
  let disposed = false;
  const stage = runway(t, {
    form: "standard", q: 0.42, direct: true,
    prism: { createPrismGrowth: () => ({ draw() {}, dispose() { disposed = true; } }) },
  });
  await stage.tick(6);
  assert.equal(stage.surface.dataset.ready, "");
  stage.surface.dispatchEvent(new Event("contextlost"));
  await stage.tick(2);
  assert.ok(disposed);
  assert.equal(stage.surface.dataset.ready, undefined);
  assert.equal(stage.surface.dataset.fallback, "");
  assert.equal(stage.stats.progress, 0.42);
  stage.q = 1;
  await stage.tick(2);
  assert.equal(stage.host.dataset.rznCovered, undefined);
});
