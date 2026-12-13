import assert from "node:assert/strict";
import test from "node:test";
import { isDeepStrictEqual } from "node:util";
import { REXONANCE_SKIN_FIELD, SKIN_CELL_SHARE, skinBudget } from "../src/lib/rexonance-suit-skin.ts";
import { ULTRA_INRUSH, ultraInrushRoom } from "../src/lib/rexonance-ultra-inrush.js";
import { mountSurge } from "./rexonance-scroll-surge-fixture.mjs";

const phone = {
  innerWidth: 390,
  innerHeight: 700,
  navigator: { hardwareConcurrency: 4 },
  matchMedia: (query) => ({ matches: query.includes("pointer: coarse") }),
};

// Inject each device budget on the live clock. The economy page itself
// stays still (checked below), even on a device that supports WebGL.
for (const [quality, count, level, ratio] of [["high", 1100, 0, 2], ["lightweight", 260, 3, 1]]) {
  test(`ULTRA at the ${quality} phone budget keeps the same currents without WebGL`, async () => {
    const budget = skinBudget({ ...phone, renderQuality: quality });
    const options = { direct: true, q: 0.32, budget, level, ratio, scale: 0.5 };
    const point = 1 / (options.scale * ratio);
    const target = count * SKIN_CELL_SHARE[level] * ultraInrushRoom(point);
    const gl = mountSurge(options);
    const classic = mountSurge({ ...options, webgl: false });
    try {
      await Promise.all([gl.tick(2), classic.tick(2)]);
      assert.deepEqual(gl.stats.counts, [count]);
      assert.deepEqual(classic.stats.counts, [], "no extra work before the increase");
      for (const q of [0.38, 0.42, 0.55, 0.7, 0.8, 0.91, 0.975, 1, 0.52, 0.25]) {
        gl.q = classic.q = q;
        await Promise.all([gl.tick(), classic.tick()]);
        const active = q > 0.38 && q < 0.8;
        assert.equal(gl.stats.sprites.length > 0, active, `GL at ${q}`);
        assert.equal(classic.stats.inrush?.live ?? 0, gl.stats.inrush.live);
        if (q === 0.55) {
          assert.ok(gl.stats.inrush.live > target * 0.8, "the currents remain visible");
          assert.ok(gl.stats.inrush.live <= Math.ceil(target) + ULTRA_INRUSH.currents.length,
            "at most one extra point per current");
        }
        assert.equal(classic.stats.sprites.length, gl.stats.sprites.length, `classic at ${q}`);
        assert.ok(isDeepStrictEqual(gl.stats.sprites, classic.stats.sprites), `sprite geometry, tone and alpha at ${q}`);
        assert.equal(classic.front.globalCompositeOperation, "source-over");
        assert.equal(classic.host.dataset.rznSkin, undefined);
        assert.equal(classic.host.dataset.rznCovered, undefined);
      }
      assert.deepEqual(gl.stats.counts, [count]);
      assert.deepEqual(classic.stats.counts, [count], "reverse seeks reuse the same seeds");
    } finally {
      gl.dispose();
      classic.dispose();
    }
  });
}

test("ULTRA keeps a single 2D inrush across context loss and stops repainting the finished art", async () => {
  const gl = mountSurge();
  const lost = mountSurge();
  try {
    await Promise.all([gl.tick(2), lost.tick(2)]);
    assert.equal(lost.host.dataset.rznCovered, "");
    lost.renderer.lost = true;
    lost.canvas.dispatchEvent(new Event("webglcontextlost"));
    assert.equal(lost.canvas.style.visibility, "hidden", "a lost surface can cover the fallback with a broken image");
    await Promise.all([gl.tick(), lost.tick()]);
    assert.equal(lost.host.dataset.rznSkin, undefined);
    assert.equal(lost.host.dataset.rznCovered, undefined);
    assert.ok(gl.stats.sprites.length > 0);
    assert.equal(lost.stats.sprites.length, gl.stats.sprites.length);
    assert.ok(isDeepStrictEqual(lost.stats.sprites, gl.stats.sprites));
    assert.deepEqual(lost.stats.counts, [1100]);
    lost.q = 1;
    await lost.tick(30);
    assert.equal(lost.canvas.style.visibility, "hidden");
    assert.equal(lost.stats.inrush.live, 0, "the last live count is cleared on a seek to the end");
    const settled = lost.stats.draws;
    await lost.tick(60);
    assert.equal(lost.stats.draws - settled, 0, "stale skin and inrush counts do not keep the surge busy");
    lost.q = 0.5;
    await lost.tick();
    assert.equal(lost.canvas.style.visibility, "hidden", "seeking cannot raise a lost context");
    assert.ok(lost.stats.sprites.length > 0);
    assert.deepEqual(lost.stats.counts, [1100]);
  } finally {
    gl.dispose();
    lost.dispose();
  }
  assert.equal(lost.stats.inrush.live, 0, "unmount releases a running inrush");
});

test("a classic stage allocates the increase only for ULTRA and clears it on a form change", async () => {
  const stage = mountSurge({ form: "standard", webgl: false });
  try {
    await stage.tick(2);
    for (const form of ["standard", "max", "excelsior", "ultra", "max", "ultra", "standard"]) {
      stage.host.dataset.form = form;
      await stage.tick();
      assert.equal(stage.stats.sprites.length > 0, form === "ultra", form);
      if (form === "excelsior") assert.deepEqual(stage.stats.counts, []);
    }
    assert.deepEqual(stage.stats.counts, [1100]);
    stage.host.dataset.form = "ultra";
    stage.document.hidden = true;
    await stage.tick();
    assert.equal(stage.stats.sprites.length, 0);
    stage.document.hidden = false;
    stage.document.dispatchEvent(new Event("visibilitychange"));
    await stage.tick();
    assert.ok(stage.stats.sprites.length > 0);
    assert.deepEqual(stage.stats.counts, [1100]);
  } finally {
    stage.dispose();
  }
});

test("an unavailable field or cancelled preparation never retries or invents particle targets", async () => {
  const failed = mountSurge({ webgl: false, fail: (url) => url === REXONANCE_SKIN_FIELD });
  await failed.tick(12);
  assert.equal(failed.images[REXONANCE_SKIN_FIELD], 1);
  assert.deepEqual(failed.stats.counts, []);
  assert.equal(failed.host.dataset.rznCovered, undefined);
  failed.dispose();
  const cancelled = mountSurge({ webgl: false });
  const pending = cancelled.tick();
  cancelled.dispose();
  await pending;
  assert.deepEqual(cancelled.stats.counts, []);
});

test("the economy page never prepares a skin or an inrush", async () => {
  const stage = mountSurge({ webgl: false });
  stage.document.documentElement.dataset.worldEffects = "economy";
  await stage.tick(2);
  assert.equal(stage.stats.draws, 0);
  assert.deepEqual(stage.images, {});
  assert.deepEqual(stage.stats.counts, []);
  stage.dispose();
});
