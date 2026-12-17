// REXONANCE ULTRA's suit-up (owner, 2026-12-09): 「レクソナンスウルトラのナノマシン
// 装着を、この様なものではなく、普通のレクソナンスサーガを基準にナノマシンを途中から
// 増量し、燃える様なエフェクトと共に完了します。」 The standard suit-up, more
// nanites from partway, and a burn that completes it as ULTRA
// (src/lib/rexonance-ultra-burn.js), in the scroll and in the selected entry.
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import {
  FLAME_TONGUES,
  ULTRA_BURN,
  createRexonanceUltraBurn,
  paintFlameTongues,
  ultraBurnAt,
  ultraBurnBand,
  ultraBurnBlaze,
  ultraBurnEmbers,
  ultraBurnHeat,
  ultraBurnReach,
  ultraBurnReveal,
  ultraBurnRim,
  ultraCombustion,
  ultraFlameColour,
} from "../src/lib/rexonance-ultra-burn.js";
import {
  ULTRA_ENTRY,
  ULTRA_ENTRY_MORE,
  createRexonanceDirectAssembly,
} from "../src/lib/rexonance-direct-assembly.js";
import {
  ASSEMBLY_BEATS,
  FORM_PLAY_MS,
  ULTRA_SCROLL_AURA,
  ULTRA_SCROLL_BURN,
} from "../src/lib/rexonance-resonance.js";
import { RAMP_CLEAN, RAMP_SOOTY } from "../src/lib/rexonance-fire/fire-tuning.js";
import { REXONANCE_MOVIE_CLIPS } from "../src/lib/rexonance-movie-clips.ts";
import {
  ULTRA_INRUSH,
  createRexonanceUltraInrush,
  ultraInrushCount,
  ultraInrushCurrent,
  ultraInrushRoom,
  ultraInrushGain,
  ultraInrushHud,
} from "../src/lib/rexonance-ultra-inrush.js";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const SIZE = { width: 60, height: 120 };
const CORE = [30, 30];

/** A document whose canvases record every call (target, method, args, and
 * the context's alpha and composite at the time), and count what is made. */
function recordingDocument(readPixels = (w, h) => new Uint8ClampedArray(w * h * 4).fill(255)) {
  const calls = [];
  const images = [];
  const made = { canvases: 0, imageData: 0, gradients: 0, reads: 0 };
  const createElement = () => {
    made.canvases += 1;
    const canvas = { width: 0, height: 0 };
    const state = { globalAlpha: 1, globalCompositeOperation: "source-over" };
    const gradient = () => ((made.gradients += 1), { addColorStop() {} });
    const ctx = new Proxy(state, {
      get(target, key) {
        if (key in target) return target[key];
        if (key === "canvas") return canvas;
        if (key === "createImageData")
          return (w, h) => {
            made.imageData += 1;
            const image = { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
            images.push(image);
            return image;
          };
        if (key === "getImageData")
          return (x, y, w, h) => ((made.reads += 1), { data: readPixels(w, h) });
        if (key === "createRadialGradient" || key === "createLinearGradient") return gradient;
        return (...args) =>
          calls.push({
            target: canvas,
            method: key,
            args,
            alpha: target.globalAlpha,
            mode: target.globalCompositeOperation,
          });
      },
      set(target, key, value) {
        target[key] = value;
        return true;
      },
    });
    canvas.getContext = () => ctx;
    return canvas;
  };
  return { document: { createElement }, calls, made, images };
}

test("the burn's beats: the front leaves the reactor, ULTRA follows it, the fire is out before the end", () => {
  const B = ULTRA_BURN;
  assert.ok(B.front[0] > 0 && B.front[0] < B.front[1]);
  // The front has reached the farthest armour, ULTRA is whole there and its
  // fire is out, all before the quiet; nothing burns at u = 1.
  assert.ok(B.front[1] + B.lag + B.reveal < B.quiet && B.front[1] + B.rimFade < B.quiet);
  assert.ok(B.quiet < 1);
  // A cell catches before ULTRA shows on it, and burns on full a while.
  assert.ok(B.lag > 0 && B.rimLead > 0 && B.hold > B.lag + B.reveal * 0.5 && B.hold < B.rimFade);
  assert.ok(B.rate[0] > 0 && B.rate[0] < B.rate[1] && B.sites.coarse < B.sites.fine);
  assert.ok(B.clean[0] >= 0 && B.clean[0] < B.clean[1] && B.clean[1] < B.front[1]);
  // The heat round the figure rises with the fire and is gone by the quiet.
  assert.equal(ultraBurnHeat(0), 0);
  assert.ok(ultraBurnHeat(0.3) > 0.99);
  assert.equal(ultraBurnHeat(B.quiet), 0);
  // Fire climbs: the same distance above the reactor is reached before below.
  assert.ok(ultraBurnReach(30, 0, CORE) < ultraBurnReach(30, 60, CORE));
  const reach = ultraBurnReach(0, 120, CORE);
  assert.ok(ultraBurnAt(30, 30, CORE, reach) <= B.front[0] + 1e-9, "it kindles at the reactor");
  for (const [x, y] of [[0, 0], [60, 120], [0, 120], [10, 90]]) {
    const at = ultraBurnAt(x, y, CORE, reach);
    assert.ok(at >= B.front[0] && at <= B.front[1], `${x},${y}: ${at}`);
  }
  // Monotone in u, both ways (a scroll scrubs it).
  for (const at of [0.03, 0.3, 0.6]) {
    let reveal = 0;
    for (let u = 0; u <= 1; u += 0.01) {
      const r = ultraBurnReveal(u, at);
      assert.ok(r >= reveal - 1e-12);
      reveal = r;
      const rim = ultraBurnRim(u, at);
      assert.ok(rim >= 0 && rim <= 1);
    }
    assert.ok(ultraBurnReveal(at + B.lag, at) < 1e-9);
    assert.ok(ultraBurnReveal(at + B.lag + B.reveal, at) > 1 - 1e-9);
    assert.ok(ultraBurnRim(at - B.rimLead, at) < 1e-9, "the fire catches just ahead of the front");
    for (let u = at; u <= at + B.hold; u += 0.01) assert.ok(ultraBurnRim(u, at) > 0.99, "burns on full");
    assert.ok(ultraBurnRim(at + B.rimFade, at) < 1e-9, "and is out behind it");
    // The ignition line runs with the front only.
    assert.ok(ultraBurnBand(at - B.rimLead, at) < 1e-9);
    assert.ok(ultraBurnBand(at + 0.05, at) < 1e-9);
  }
});

test("the burn's colour: Rexonance's own fire, sooty forest green to complete combustion", () => {
  assert.equal(ultraCombustion(0), 0);
  assert.equal(ultraCombustion(ULTRA_BURN.clean[1]), 1);
  const rgb = (css) => css.match(/rgb\((\d+) (\d+) (\d+)/).slice(1).map(Number);
  const at = (ramp) => ramp[ramp.length - 1].slice(1).map((v) => Math.round(255 * v));
  // The inner cone of each ramp, exactly (the shared palettes, no new fire).
  assert.deepEqual(rgb(ultraFlameColour(1, 0)), at(RAMP_SOOTY));
  assert.deepEqual(rgb(ultraFlameColour(1, 1)), at(RAMP_CLEAN));
  const [r, g, b] = rgb(ultraFlameColour(0.6, 0));
  assert.ok(g > r && g > b, "it kindles green");
  const [cr, cg, cb] = rgb(ultraFlameColour(0.6, 1));
  assert.ok(cb >= cg && cb > cr, "and burns clean cyan-blue");
  const [fr, , fb] = rgb(ultraFlameColour(0, 1));
  assert.ok(fr > 80 && fb > fr, "with its violet fringe (ULTRA's own)");
  // Never gold (Far From's).
  for (let t = 0; t <= 1; t += 0.1)
    for (const c of [0, 0.5, 1]) {
      const [x, y, z] = rgb(ultraFlameColour(t, c));
      assert.ok(!(x > 200 && y > 120 && z < 100), `${t},${c}`);
    }
});

test("the burn replaces the standard suit with ULTRA behind its front and allocates nothing per frame", () => {
  const { document, calls, made, images } = recordingDocument();
  const burn = createRexonanceUltraBurn(document, SIZE, CORE, true);
  const standard = { art: "standard" };
  const ultra = { art: "ultra" };
  const main = { calls: [] };
  const sink = new Proxy(
    { globalAlpha: 1, globalCompositeOperation: "source-over" },
    {
      get: (t, key) =>
        key in t ? t[key] : (...args) => main.calls.push({ method: key, args, alpha: t.globalAlpha, mode: t.globalCompositeOperation }),
      set: (t, key, value) => ((t[key] = value), true),
    },
  );
  // Nothing before it starts.
  burn.draw(sink, 0, standard, ultra, 0);
  assert.equal(main.calls.length, 0);
  // The first frame registers the two suits (once).
  burn.draw(sink, 0.2, standard, ultra, 0.1);
  const after = { ...made };
  const maskCanvas = calls.find((c) => c.method === "putImageData" && c.args[0] === images[0]).target;
  let progress = 0.2;
  const masks = [];
  const keep = (u) => {
    calls.length = 0;
    main.calls.length = 0;
    burn.draw(sink, u, standard, ultra, u * 3);
    // Both cut and reveal use the same mask, uploaded once per new pose
    // until the whole suit is laid in as it is.
    const uploads = calls.filter((c) => c.method === "putImageData" && c.args[0] === images[0]);
    const uses = calls.filter((c) => c.method === "drawImage" && c.args[0] === maskCanvas && c.mode === "destination-in");
    const whole = main.calls.some((c) => c.method === "drawImage" && c.args[0] === ultra && c.mode === "source-over");
    masks.push(Array.from(images[0].data.filter((_, i) => i % 4 === 3)));
    assert.equal(uploads.length, whole || u === progress ? 0 : 1, `mask uploads at ${u}`);
    assert.equal(uses.length, whole ? 0 : 2, `the front is drawn at ${u}`);
    progress = u;
    return main.calls;
  };
  let previous = null;
  for (const u of [0.1, 0.15, 0.3, 0.45, 0.6, 0.75, 0.9, 0.99]) {
    const drawn = keep(u);
    const mask = masks.at(-1);
    if (previous) assert.ok(mask.every((a, i) => a >= previous[i]), `the front never retreats at ${u}`);
    previous = mask;
    // The old armour is cut where the front has passed; ULTRA is laid in.
    assert.ok(drawn.some((c) => c.method === "drawImage" && c.mode === "destination-out"));
    assert.ok(drawn.some((c) => c.method === "drawImage" && c.mode === "source-over"));
  }
  assert.ok(masks[0].some((a) => a < 255), "the burn starts at the reactor");
  assert.ok(masks.at(-1).every((a) => a === 255), "ULTRA is whole at the end");
  // Scrubbing back gives the same frame.
  keep(0.3);
  assert.deepEqual(masks.at(-1), masks[2]);
  // Flames burn mid-way (drawn as light, over the art) and are out by the quiet.
  const flames = (u) =>
    keep(u).filter((c) => c.method === "drawImage" && (c.mode === "lighter" || c.mode === "screen")).length;
  assert.ok(flames(0.3) > 20);
  assert.equal(flames(ULTRA_BURN.quiet + 0.01), 0, "no fire is left at the end");
  // The heat glows behind the figure, never as a tint over it.
  const glows = keep(0.3).filter((c) => c.method === "drawImage" && c.mode === "destination-over");
  assert.equal(glows.length, 1);
  assert.ok(!keep(0.3).some((c) => c.method === "fillRect" || c.method === "fill"), "no flat fill over the art");
  // The flames move on the wall clock at rest (the same u, another moment).
  const pose = (clock) => {
    main.calls.length = 0;
    burn.draw(sink, 0.3, standard, ultra, clock);
    return JSON.stringify(main.calls.filter((c) => c.mode === "screen").map((c) => c.args.slice(1)));
  };
  assert.notEqual(pose(1), pose(1.2));
  assert.equal(pose(1.2), pose(1.2));
  // No per-frame allocation: nothing made after the first frame.
  assert.deepEqual(made, after);
  // The same two suits again register nothing.
  const reads = made.reads;
  burn.draw(sink, 0.5, standard, ultra, 1);
  assert.equal(made.reads, reads);
  burn.dispose();
});

test("the front follows the scroll exactly while flames and embers keep moving on the clock", () => {
  for (const coarse of [true, false]) {
    const { document, calls, made, images } = recordingDocument();
    const burn = createRexonanceUltraBurn(document, SIZE, CORE, coarse);
    const standard = {};
    const ultra = {};
    const main = document.createElement("canvas");
    burn.prepare(standard, ultra);
    const ready = { ...made };
    const draw = (u, clock, uploads) => {
      calls.length = 0;
      burn.draw(main.getContext("2d"), u, standard, ultra, clock);
      const put = calls.filter((c) => c.method === "putImageData");
      assert.deepEqual(put.map((c) => images.indexOf(c.args[0])), uploads, `uploads at ${u}, ${clock}`);
      return calls.filter((c) => c.method === "drawImage");
    };
    const first = draw(0.3, 1, [0, 1]);
    const mask = images[0].data.slice();
    const line = images[1].data.filter((_, i) => i % 4 === 3);
    assert.ok(line.some(Boolean));
    assert.deepEqual(draw(0.3, 1, []), first);
    const held = draw(0.3, 1.2, []);
    const sprites = (frame, mode) =>
      frame.filter((c) => c.target === main && c.args.length === 9 && c.mode === mode);
    for (const mode of ["screen", "lighter"]) {
      assert.ok(sprites(first, mode).length > 20);
      assert.notDeepEqual(sprites(held, mode), sprites(first, mode), mode);
    }
    draw(0.3 + Number.EPSILON, 1.2, [0, 1]); // no progress quantisation
    draw(0.55, 1.2, [0]); // the line is out, the mask still moves
    assert.notDeepEqual(images[0].data, mask);
    const whole = draw(0.75, 1.2, []);
    assert.ok(whole.some((c) => c.target === main && c.args[0] === ultra));
    assert.ok(images[0].data.every((v) => v === 255));
    const settled = draw(0.9, 1.2, []);
    assert.ok(sprites(settled, "lighter").length > 20, "the last embers still rise");
    assert.notDeepEqual(sprites(draw(0.9, 1.4, []), "lighter"), sprites(settled, "lighter"));
    assert.deepEqual(draw(0.3, 1, [0, 1]), first, "scrub back through the whole suit");
    assert.deepEqual(images[0].data, mask);
    assert.deepEqual(images[1].data.filter((_, i) => i % 4 === 3), line);
    assert.deepEqual(made, ready);
    burn.dispose();
  }
});

test("changing either suit at held progress replaces the registered front, including an empty silhouette", () => {
  let empty = false;
  const { document, calls, made, images } = recordingDocument((w, h) =>
    new Uint8ClampedArray(w * h * 4).fill(empty ? 0 : 255),
  );
  const main = document.createElement("canvas");
  const burn = createRexonanceUltraBurn(document, SIZE, CORE, true);
  const standard = {};
  const ultra = {};
  const next = {};
  const draw = (from, to) => {
    calls.length = 0;
    burn.draw(main.getContext("2d"), 0.3, from, to, 1);
    return calls.filter((c) => c.method === "putImageData").map((c) => images.indexOf(c.args[0]));
  };
  assert.deepEqual(draw(standard, ultra), [0, 1]);
  const mask = images[0].data.slice();
  const line = calls.find((c) => c.method === "putImageData" && c.args[0] === images[1]).target;
  burn.prepare(standard, ultra);
  assert.deepEqual(draw(standard, ultra), []);
  assert.equal(made.reads, 1);
  empty = true;
  burn.prepare(standard, next);
  assert.deepEqual(draw(standard, next), [0]);
  assert.equal(made.reads, 2);
  assert.notDeepEqual(images[0].data, mask);
  assert.ok(!calls.some((c) => c.method === "drawImage" && c.args[0] === line));
  empty = false;
  assert.deepEqual(draw({}, next), [0, 1]);
  assert.equal(made.reads, 3);
  assert.deepEqual(images[0].data, mask);
  assert.ok(calls.some((c) => c.target === main && c.method === "drawImage" && c.args[0] === line));
  burn.dispose();
});

test("the burn can be readied ahead: its first frame then reads nothing back", () => {
  const { document, made } = recordingDocument();
  const burn = createRexonanceUltraBurn(document, SIZE, CORE, false);
  const standard = {};
  const ultra = {};
  burn.prepare(standard, ultra);
  const ready = { ...made };
  assert.equal(ready.reads, 1);
  const sink = new Proxy(
    { globalAlpha: 1, globalCompositeOperation: "source-over" },
    { get: (t, key) => (key in t ? t[key] : () => {}), set: (t, key, value) => ((t[key] = value), true) },
  );
  burn.draw(sink, 0.3, standard, ultra, 1);
  assert.deepEqual(made, ready);
  burn.dispose();
});

test("the fine tier burns with more tongues than the coarse one, within a fixed budget", () => {
  const count = (coarse) => {
    const { document } = recordingDocument();
    const burn = createRexonanceUltraBurn(document, SIZE, CORE, coarse);
    let n = 0;
    const sink = new Proxy(
      { globalAlpha: 1, globalCompositeOperation: "source-over" },
      {
        get: (t, key) =>
          key in t
            ? t[key]
            : () =>
                key === "drawImage" &&
                (t.globalCompositeOperation === "lighter" || t.globalCompositeOperation === "screen") &&
                t.globalAlpha > 0 &&
                (n += 1),
        set: (t, key, value) => ((t[key] = value), true),
      },
    );
    let most = 0;
    for (let u = 0.02; u < 1; u += 0.02) {
      n = 0;
      burn.draw(sink, u, {}, {}, u * 3);
      most = Math.max(most, n);
    }
    burn.dispose();
    return most;
  };
  const fine = count(false);
  const coarse = count(true);
  assert.ok(coarse < fine, `${coarse} < ${fine}`);
  // Each site is at most four sprites (its root, two licks and an ember),
  // with the reactor's kindle and the ignition line beside them.
  assert.ok(fine <= 4 * ULTRA_BURN.sites.fine + 2 && coarse <= 4 * ULTRA_BURN.sites.coarse + 2);
});

test("the burn swells to a blaze, gutters, and its last embers are out before the quiet", () => {
  const B = ULTRA_BURN;
  // The whole suit stands in fire together: every cell has caught before
  // the first (the reactor's) begins to die.
  assert.ok(B.front[1] + 0.02 < B.front[0] + B.hold, "a moment when the whole suit burns");
  assert.ok(B.blaze[0] < B.blaze[1] && B.blaze[1] < B.blaze[2] && B.blaze[2] < B.quiet);
  assert.ok(B.blaze[1] >= B.front[1] && B.blaze[1] <= B.front[0] + B.hold, "it peaks while all of it burns");
  assert.equal(ultraBurnBlaze(0), 0);
  assert.equal(ultraBurnBlaze(B.blaze[1]), 1);
  assert.equal(ultraBurnBlaze(B.blaze[2]), 0);
  assert.ok(B.swell > 0 && B.swell <= 0.5, "taller, never a jump");
  // The embers are born with the flames and outlive them: every site sheds
  // them until the whole fire is out (no still gap before ULTRA's art), and
  // the last are out just before the quiet, so nothing pops away there.
  const lastAt = B.front[1] + 0.011;
  assert.ok(lastAt + B.rimFade <= B.quiet - 0.02 - B.embers, "the last flames are out before the embers fade");
  for (const at of [B.front[0], 0.17, lastAt]) {
    assert.ok(ultraBurnEmbers(at - B.rimLead, at) < 1e-9);
    assert.ok(ultraBurnEmbers(at + B.rimFade, at) > 0.99, "still glowing as the flames go out");
    assert.ok(ultraBurnEmbers(B.quiet - 0.02 - B.embers, at) > 0.99, "until the whole fire is out");
    assert.ok(ultraBurnEmbers(B.quiet - 0.02, at) < 1e-9);
    for (let u = 0; u <= 1; u += 0.01) assert.ok(ultraBurnEmbers(u, at) >= ultraBurnRim(u, at) - 1e-9);
  }
});

test("the old armour is cut only where ULTRA does not cover it: the figure never thins", () => {
  const { document, calls } = recordingDocument();
  const burn = createRexonanceUltraBurn(document, SIZE, CORE, true);
  const standard = { art: "standard" };
  const ultra = { art: "ultra" };
  burn.prepare(standard, ultra);
  // The leftover: the standard suit with ULTRA's own pixels cut out of it.
  const leftover = calls.find((c) => c.method === "drawImage" && c.args[0] === standard)?.target;
  assert.ok(leftover);
  const made = calls.filter((c) => c.target === leftover && c.method === "drawImage");
  assert.deepEqual(
    made.slice(0, 2).map((c) => [c.args[0], c.mode]),
    [
      [standard, "source-over"],
      [ultra, "destination-out"],
    ],
  );
  const main = { calls: [] };
  const sink = new Proxy(
    { globalAlpha: 1, globalCompositeOperation: "source-over" },
    {
      get: (t, key) =>
        key in t ? t[key] : (...args) => main.calls.push({ method: key, args, alpha: t.globalAlpha, mode: t.globalCompositeOperation }),
      set: (t, key, value) => ((t[key] = value), true),
    },
  );
  const B = ULTRA_BURN;
  // ULTRA is whole before the cut eases to the whole old armour, and that
  // is done while the fire still burns.
  assert.ok(B.front[1] + 0.011 + B.lag + B.reveal < B.settle[0] && B.settle[0] < B.settle[1]);
  assert.ok(B.settle[1] < B.front[1] + B.rimFade && B.settle[1] < B.quiet);
  const cut = (u) => {
    calls.length = 0;
    main.calls.length = 0;
    burn.draw(sink, u, standard, ultra, 1);
    return main.calls.filter((c) => c.method === "drawImage" && c.mode === "destination-out");
  };
  for (const u of [0.1, 0.2, 0.3, 0.45, B.settle[0]]) {
    // Never the standard suit itself: that would thin the figure where the
    // two suits overlap (alpha 1 − m + m² mid-way).
    assert.ok(!cut(u).some((c) => c.args[0] === standard), `${u}`);
    assert.ok(!calls.some((c) => c.args[0] === standard && c.method === "drawImage"), `${u}`);
  }
  // From the settle's end, the frame is cut as at the hand-over: the whole
  // old armour out, ULTRA in, as they are.
  for (const u of [B.settle[1], 0.95, 0.99]) {
    const made = cut(u);
    assert.equal(made.length, 1, `${u}`);
    assert.equal(made[0].args[0], standard);
    assert.equal(made[0].alpha, 1);
  }
  burn.dispose();
});

test("ULTRA's layered tongues leave MAX's painter exactly as it was", () => {
  const tones = 3;
  const w = FLAME_TONGUES.shapes * FLAME_TONGUES.width * tones;
  const h = FLAME_TONGUES.height;
  const paint = (...layered) => {
    const image = { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
    paintFlameTongues(image, tones, (tone, t) => [t, 0.5 * t + 0.2 * tone, 1 - t], ...layered);
    let x = 2166136261;
    for (const v of image.data) x = Math.imul(x ^ v, 16777619) >>> 0;
    return x.toString(16);
  };
  assert.deepEqual(FLAME_TONGUES, { shapes: 6, width: 40, height: 128 });
  // (The checksum of 5f229e20's painter: MAX's tongues, byte for byte.)
  assert.equal(paint(), "4980a48c");
  assert.equal(paint(false), "4980a48c");
  assert.notEqual(paint(true), "4980a48c");
  // (MAX no longer paints tongues: since 2026-12-11 it burns as one fire
  // over the whole figure, owner: 「点々としています。全体で燃える様に」.)
  assert.doesNotMatch(read("src/lib/rexonance-max-blast.js"), /paintFlameTongues|FLAME_TONGUES/);
});

test("the scroll burns inside the form beat and is out before the exact ULTRA art", () => {
  // It kindles with the standard suit's light (after the seal: the armour
  // stands whole) and is out before ULTRA's exact art.
  assert.ok(ULTRA_SCROLL_BURN[0] >= ASSEMBLY_BEATS.light[0] && ULTRA_SCROLL_BURN[0] >= ASSEMBLY_BEATS.seal[1]);
  assert.ok(ULTRA_SCROLL_BURN[1] < ASSEMBLY_BEATS.form[1]);
  // Long enough to be seen at a reading scroll: over a twentieth of the run.
  assert.ok(ULTRA_SCROLL_BURN[1] - ULTRA_SCROLL_BURN[0] >= 0.05);
  const scene = read("src/lib/rexonance-resonance.js");
  assert.match(scene, /createRexonanceUltraBurn\(document, config\.size, config\.core, coarse\.matches\)/);
  // (MAX's exact art lands the same way: rexonance-max-blast.test.mjs.)
  assert.match(scene, /const finalArt = ultraArt \?\? maxArt;/);
  // (`turn`: where the change stands, on the page's own clock for it.)
  assert.match(scene, /finalArt && turn >= B\.form\[1\]/);
  assert.match(scene, /ultraArt && turn > ULTRA_SCROLL_BURN\[0\] && images\.figure/);
  assert.match(scene, /ultra: \{\s*span: ULTRA_SCROLL_BURN,\s*ms: FORM_PLAY_MS\.ultra,\s*kept: ULTRA_BURN\.front\[1\] \+ ULTRA_BURN\.lag \+ ULTRA_BURN\.reveal,\s*quiet: ULTRA_BURN\.quiet,/);
  assert.ok(FORM_PLAY_MS.ultra >= 2500 && FORM_PLAY_MS.ultra <= 4500);
  assert.doesNotMatch(scene, /rexonance-ultra-assembly/);
  // ULTRA's completion light blooms in with the fire, whole by its end (the
  // other forms' completion light is untouched).
  assert.ok(ULTRA_SCROLL_AURA[0] > ULTRA_SCROLL_BURN[0] && ULTRA_SCROLL_AURA[1] <= ASSEMBLY_BEATS.form[1]);
  assert.match(scene, /ultraArt \? Math\.round\(50 \* smooth\(span\(turn, ULTRA_SCROLL_AURA\)\)\) : 0/);
  assert.match(scene, /setProperty\?\.\("--rzn-ultra-kindle"/);
  const css = read("src/styles-rexonance-zenith.css");
  const rules = css.match(/[^{}]*\{[^{}]*--rzn-ultra-kindle[^{}]*\}/g) ?? [];
  assert.equal(rules.length, 2);
  for (const rule of rules) assert.match(rule, /\.rzn-suitup\[data-form="ultra"\]\[data-rzn-state\]:not\(\[data-rzn-form-complete\]\)/);
});

test("the rejected ULTRA assembly is gone, and nothing imports it", () => {
  assert.equal(existsSync(new URL("../src/lib/rexonance-ultra-assembly.js", import.meta.url)), false);
  assert.equal(existsSync(new URL("../scripts/rexonance-ultra-assembly.test.mjs", import.meta.url)), false);
  const walk = (dir) =>
    readdirSync(new URL(`../${dir}/`, import.meta.url), { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? walk(`${dir}/${e.name}`) : /\.(js|ts|tsx|mjs)$/.test(e.name) ? [`${dir}/${e.name}`] : [],
    );
  for (const path of walk("src"))
    assert.doesNotMatch(read(path), /rexonance-ultra-assembly/, path);
});

test("the selected entry: the standard suit-up, more nanites from partway, the burn, then ULTRA's art", () => {
  const E = ULTRA_ENTRY;
  assert.ok(E.build[0] < E.surge[0] && E.surge[0] < E.build[1], "the increase starts during the build");
  assert.ok(E.surge[1] <= E.burn[1] && E.build[1] <= E.burn[0]);
  assert.ok(E.burn[1] < 0.86, "out before the art-exact frame");
  assert.ok(ULTRA_ENTRY_MORE.coarse < ULTRA_ENTRY_MORE.fine && ULTRA_ENTRY_MORE.fine <= 1);

  const run = (form, standard, coarse = false) => {
    const { document, calls } = recordingDocument();
    const direct = createRexonanceDirectAssembly(document, SIZE, CORE, 12, coarse);
    const drawn = [];
    const sink = new Proxy(
      { globalAlpha: 1, globalCompositeOperation: "source-over", fillStyle: "" },
      {
        get: (t, key) =>
          key in t
            ? t[key]
            : key === "createRadialGradient" || key === "createLinearGradient"
              ? () => ({ addColorStop() {} })
              : (...args) => drawn.push({ method: key, args, mode: t.globalCompositeOperation, fill: t.fillStyle }),
        set: (t, key, value) => ((t[key] = value), true),
      },
    );
    const under = { art: "under" };
    const target = { art: form };
    const frames = {};
    for (const p of [0.3, 0.4, 0.55, 0.7, 0.9]) {
      drawn.length = calls.length = 0;
      direct.draw(sink, p, form, under, null, target, standard);
      frames[p] = [...drawn, ...calls];
    }
    direct.dispose();
    return { frames, target };
  };
  const standard = { art: "standard" };
  const staged = run("ultra", standard);
  const uses = (frame, art) => frame.some((c) => c.method === "drawImage" && c.args[0] === art);
  // The standard suit builds (ULTRA's art is not yet drawn)…
  assert.ok(uses(staged.frames[0.3], standard));
  assert.ok(
    !staged.frames[0.3].some((c) => !c.target && c.method === "drawImage" && c.args[0] === staged.target),
    "ULTRA is not on screen yet",
  );
  // …with ULTRA's extra nanites in its violet and cyan…
  const extra = (frame) => frame.filter((c) => c.fill === "#c9a2ff" || c.fill === "#9ef0ff").length;
  assert.ok(extra(staged.frames[0.4]) > 0);
  // …and the inrush swarm pouring in (its points, drawn as light).
  const swarm = (frame) => frame.filter((c) => !c.target && c.method === "drawImage" && c.mode === "lighter" && c.args.length === 9 && c.args[3] === 16).length;
  assert.ok(swarm(staged.frames[0.4]) > 200, `inrush ${swarm(staged.frames[0.4])}`);
  // …then burns into ULTRA (the fire is drawn as light).
  // (On the caller's canvas: the entries without a target.)
  const onCaller = (frame) => frame.filter((c) => !c.target);
  assert.ok(onCaller(staged.frames[0.7]).some((c) => c.method === "drawImage" && c.mode === "destination-out"));
  assert.ok(onCaller(staged.frames[0.7]).some((c) => c.method === "drawImage" && c.mode === "screen"));
  // Fewer extra nanites on a coarse device.
  const coarse = run("ultra", standard, true);
  assert.ok(extra(coarse.frames[0.4]) < extra(staged.frames[0.4]));
  assert.ok(swarm(coarse.frames[0.4]) < swarm(staged.frames[0.4]));
  // EXCELSIOR never sees the standard suit, the extra nanites or the burn
  // (MAX sees the standard suit and its own blast, never ULTRA's nanites or
  // burn: rexonance-max-blast.test.mjs).
  for (const form of ["excelsior"]) {
    const other = run(form, standard);
    for (const p of [0.3, 0.4, 0.55, 0.7]) {
      assert.ok(!uses(other.frames[p], standard), `${form} ${p}`);
      assert.equal(extra(other.frames[p]), 0);
      assert.equal(swarm(other.frames[p]), 0);
      assert.ok(!onCaller(other.frames[p]).some((c) => c.mode === "destination-out"));
    }
  }
  // Without the standard art (still decoding), ULTRA keeps its own reveal.
  const alone = run("ultra", null);
  assert.ok(!uses(alone.frames[0.3], standard));
  assert.equal(extra(alone.frames[0.4]), 0);
  assert.equal(swarm(alone.frames[0.4]), 0);
  // The entry hands the standard suit to ULTRA only.
  const art = read("src/lib/rexonance-entry-art.ts");
  assert.match(art, /stage === "ultra"/);
  assert.match(read("src/components/rexonance-saga/rexonance-selected-entry.tsx"), /target, standard, headroom\)/);
});

test("the scroll's ULTRA plays the standard surge, and its own burn instead of the form burst", () => {
  assert.match(
    read("src/components/rexonance-saga/rexonance-saga.tsx"),
    /useScrollSurge\(runwayRef, stage === "standard" \|\| stage === "ultra" \|\| stage === "max"\);/,
  );
  const surge = read("src/components/rexonance-saga/rexonance-suit-surge.tsx");
  assert.match(surge, /form === "ultra" && !leaving \? grown\.lib\.skinUltraGain\(q\) : 0/);
  assert.match(surge, /rising && !burst && formOn === "standard" && \(form === "ultra" \|\| form === "max"\)/);
  assert.match(surge, /lib\.SKIN_ULTRA_MORE\.salt/);
});

test("ULTRA's movie clips name the new beats in plain Japanese", () => {
  const ultra = REXONANCE_MOVIE_CLIPS.ultra;
  assert.deepEqual(
    ultra.map((clip) => clip.label),
    ["装甲の装着", "ナノマシンの増量", "炎に包まれてウルトラへ"],
  );
  for (const clip of ultra) assert.ok(clip.from < clip.to && clip.from >= 0 && clip.to <= 1);
  const burn = ultra.at(-1);
  assert.ok(burn.from <= ULTRA_SCROLL_BURN[0] && burn.to >= ULTRA_SCROLL_BURN[1]);
});

test("ULTRA's inrush: from partway, a swarm that visibly thickens and lands on the body", () => {
  // Its beats: in the armour's growth, tapering off well before the seal.
  const B = ULTRA_INRUSH.scroll;
  assert.ok(B.in[0] >= 0.35 && B.in[0] < B.in[1] && B.in[1] < B.out[0] && B.out[1] <= ASSEMBLY_BEATS.seal[0] - 0.05);
  assert.ok(B.out[0] <= 0.7, "it tapers after about .65");
  assert.equal(ultraInrushGain(B.in[0]), 0);
  assert.equal(ultraInrushGain(B.in[1]), 1);
  assert.equal(ultraInrushGain((B.in[1] + B.out[0]) / 2), 1);
  assert.equal(ultraInrushGain(B.out[1]), 0);
  const E = ULTRA_INRUSH.entry;
  assert.ok(E.out[1] <= ULTRA_ENTRY.burn[0] + 0.05 && E.in[0] < ULTRA_ENTRY.surge[1]);
  // The currents come from above and beside the figure, never from under it.
  for (const [angle, swirl] of ULTRA_INRUSH.currents) {
    assert.ok(Math.sin(angle) <= 0.15, `current ${angle}`);
    assert.ok(Math.abs(swirl) > 0.2 && Math.abs(swirl) < 0.6);
  }
  assert.ok(new Set(ULTRA_INRUSH.currents.map(([, swirl]) => Math.sign(swirl))).size === 2);
  // Tiers: the full renderer most; a lightweight touch screen fewer; a
  // low-memory phone fewest.
  assert.equal(ultraInrushCount({ large: 44 }), ULTRA_INRUSH.count.full);
  assert.equal(ultraInrushCount({ large: 25 }), ULTRA_INRUSH.count.light);
  assert.equal(ultraInrushCount({ large: 14 }), ULTRA_INRUSH.count.low);
  assert.ok(ULTRA_INRUSH.count.full > ULTRA_INRUSH.count.light && ULTRA_INRUSH.count.light > ULTRA_INRUSH.count.low);
  // A canvas at a desktop's (or a high-density phone's) resolution has room
  // for the whole swarm; a coarse one for fewer, never under half of it.
  assert.equal(ultraInrushRoom(1), 1);
  assert.equal(ultraInrushRoom(ULTRA_INRUSH.room), 1);
  assert.ok(ultraInrushRoom(2.5) < 0.7 && ultraInrushRoom(40) === 0.45);

  const { document, made } = recordingDocument();
  const landings = new Float32Array([20, 40, 30, 80, 40, 100, 25, 60]);
  const swarm = createRexonanceUltraInrush(document, landings, CORE, 400);
  const after = { ...made };
  const drawn = [];
  const sink = new Proxy(
    { globalAlpha: 1, globalCompositeOperation: "source-over" },
    {
      get: (t, key) => (key in t ? t[key] : (...args) => drawn.push({ method: key, args, alpha: t.globalAlpha, mode: t.globalCompositeOperation })),
      set: (t, key, value) => ((t[key] = value), true),
    },
  );
  // The motes (the reactor's bloom, two wide glows at the core, aside).
  const bloom = (c) => c.args[7] >= ULTRA_INRUSH.bloom * 0.4;
  const at = (gain, clock) => {
    drawn.length = 0;
    swarm.draw(sink, gain, clock, 1, [-100, -100, 160, 220]);
    return drawn.filter((c) => c.method === "drawImage" && !bloom(c));
  };
  assert.equal(at(0, 1).length, 0);
  // The number grows with the gain (the swarm thickens, not brightens).
  const few = (at(0.25, 3), swarm.live);
  const many = (at(1, 3), swarm.live);
  assert.ok(few > 40 && many > few * 3, `${few} → ${many}`);
  // Each point is drawn with its wake: up to two fainter points behind it.
  const sprites = at(1, 3).length;
  assert.ok(sprites > many * 2 && sprites <= many * 3, `${sprites} for ${many}`);
  // Each in flight draws a fine streak of its path behind it: the currents'
  // flow (a few strokes a frame, not one per point).
  at(1, 3);
  assert.equal(drawn.filter((c) => c.method === "quadraticCurveTo").length, many);
  const strokes = drawn.filter((c) => c.method === "stroke");
  assert.ok(strokes.length <= 3 && strokes.length > 0);
  for (const c of strokes) assert.ok(c.mode === "lighter" && c.alpha > 0 && c.alpha < 0.4);
  // The governor sheds them.
  swarm.draw(sink, 1, 3, 1, [-100, -100, 160, 220], 0.5);
  assert.ok(swarm.live < many * 0.6, `shed ${swarm.live} of ${many}`);
  // Points at the nanites' grain, drawn as light, from the sprite sheet.
  for (const c of at(1, 5)) {
    assert.equal(c.mode, "lighter");
    assert.ok(c.args[7] <= 5 * 1.8 * 1.8 + 1e-6 && c.args[7] > 0, `size ${c.args[7]}`);
  }
  // A point's wake trails it, fainter (head, then its wake, in order).
  const frame = at(1, 5);
  let trailing = 0;
  for (let k = 0; k + 2 < frame.length; k += 1)
    if (frame[k + 1].alpha < frame[k].alpha && frame[k + 2].alpha < frame[k + 1].alpha && frame[k + 1].args[7] < frame[k].args[7])
      trailing += 1;
  assert.ok(trailing > 50, `wakes ${trailing}`);
  // Never from under the figure (the HUD's place): no point below the feet.
  const feet = Math.max(...landings.filter((_, k) => k % 2));
  for (const c of at(1, 9)) assert.ok(c.args[6] + c.args[8] / 2 <= feet + 2, `below ${c.args[6]}`);
  // The reactor blooms while it throws them out (at the core, only then).
  const blooms = drawn.filter(bloom);
  assert.equal(blooms.length, 2);
  for (const c of blooms) {
    assert.ok(Math.abs(c.args[5] + c.args[7] / 2 - CORE[0]) < 1e-3 && Math.abs(c.args[6] + c.args[8] / 2 - CORE[1]) < 1e-3);
  }
  // Closed form of the clock: the same moment draws the same frame.
  assert.deepEqual(at(1, 7.25), at(1, 7.25));
  // Each lands on the body: near its end, a point is at one of the landings.
  let near = 0;
  for (const c of at(1, 11)) {
    const x = c.args[5] + c.args[7] / 2;
    const y = c.args[6] + c.args[8] / 2;
    for (let k = 0; k < landings.length; k += 2)
      if (Math.hypot(x - landings[k], y - landings[k + 1]) < 6) near += 1;
  }
  assert.ok(near > 20, `landing ${near}`);
  // Nothing made per frame.
  assert.deepEqual(made, after);
  swarm.dispose();
});

test("ULTRA's inrush builds a current at a time, in packets, and the governor thins every current alike", () => {
  const I = ULTRA_INRUSH;
  const K = I.currents.length;
  // Every current joins, once each, overhead first; the last is whole at full gain.
  assert.deepEqual([...I.order].sort((a, b) => a - b), I.currents.map((_, k) => k));
  assert.ok(Math.sin(I.currents[I.order[0]][0]) < -0.9, "the first pours in from overhead");
  assert.equal(ultraInrushCurrent(0, 0), 0);
  assert.equal(ultraInrushCurrent(1, K - 1), 1);
  for (let r = 1; r < K; r += 1) {
    // Each joins after the one before it: a visible build, not one ramp.
    assert.equal(ultraInrushCurrent((r - 1) * I.stagger.step + 1e-9, r), 0);
    for (let g = 0; g <= 1; g += 0.05) assert.ok(ultraInrushCurrent(g, r) <= ultraInrushCurrent(g, r - 1));
  }
  const joined = (gain) => I.order.filter((_, r) => ultraInrushCurrent(gain, r) > 0).length;
  assert.ok(joined(0.12) <= 2 && joined(0.4) >= 4 && joined(0.7) === K);
  // Packets: a few in flight per current, whole packets into the reactor.
  assert.ok(I.packets >= 3 && I.packets <= 8 && I.stream > 0 && I.stream < 1);
  assert.ok(Math.round(I.packets * I.reactor) >= 1);
  // The governor's share thins each current alike (none is dropped whole).
  const { document } = recordingDocument();
  const landings = new Float32Array(Array.from({ length: 80 }, (_, k) => (k % 2 ? 40 + k : 20 + (k % 7) * 3)));
  const swarm = createRexonanceUltraInrush(document, landings, CORE, 700);
  const sink = new Proxy(
    { globalAlpha: 1, globalCompositeOperation: "source-over" },
    { get: (t, key) => (key in t ? t[key] : () => {}), set: (t, key, value) => ((t[key] = value), true) },
  );
  let full = 0;
  let half = 0;
  for (let clock = 0.5; clock < 6; clock += 0.37) {
    swarm.draw(sink, 1, clock, 1, [-100, -100, 160, 220], 1);
    full += swarm.live;
    swarm.draw(sink, 1, clock, 1, [-100, -100, 160, 220], 0.5);
    half += swarm.live;
  }
  assert.ok(half > full * 0.4 && half < full * 0.6, `${half} of ${full}`);
  swarm.dispose();
});

test("ULTRA's inrush lands over the whole figure, the torso and legs as much as the head", () => {
  // A figure's landings, evenly over it (x 150–420, y 100–1000).
  const points = [];
  for (let y = 100; y < 1000; y += 7) for (let x = 150; x < 420; x += 7) points.push(x, y);
  const { document } = recordingDocument();
  const swarm = createRexonanceUltraInrush(document, new Float32Array(points), [284, 275], 1100);
  // Where the points arrive (their heads in the last tenth of a flight,
  // read as the sprites drawn at full size near a landing: every sprite of
  // a point's grain, by height).
  const thirds = [0, 0, 0];
  const sink = new Proxy(
    { globalAlpha: 1, globalCompositeOperation: "source-over" },
    {
      get: (t, key) =>
        key in t
          ? t[key]
          : key === "drawImage"
            ? (...args) => {
                if (args[7] >= ULTRA_INRUSH.bloom * 0.4) return;
                const x = args[5] + args[7] / 2;
                const y = args[6] + args[8] / 2;
                // (The reactor's own neighbourhood aside: its bloom is its own.)
                if (Math.hypot(x - 284, y - 275) < 90) return;
                if (y >= 100 && y < 1000) thirds[Math.min(2, Math.floor((y - 100) / 300))] += t.globalAlpha;
              }
            : () => {},
      set: (t, key, value) => ((t[key] = value), true),
    },
  );
  for (let clock = 1; clock < 7; clock += 0.2) swarm.draw(sink, 1, clock, 1, [-150, -50, 720, 1040], 1);
  const total = thirds[0] + thirds[1] + thirds[2];
  // The head and shoulders do not take it all: the torso and the legs are
  // each lit by a fair share of the swarm.
  assert.ok(thirds[1] / total > 0.22 && thirds[2] / total > 0.22, thirds.map((v) => (v / total).toFixed(2)).join(" "));
  assert.ok(thirds[0] / total < 0.5);
  swarm.dispose();
});

test("ULTRA's HUD counts the nanites that join: its total doubles the standard's", () => {
  const total = 2454;
  assert.deepEqual(ultraInrushHud(0.3, total), [0, 0]);
  assert.deepEqual(ultraInrushHud(ULTRA_INRUSH.scroll.in[0], total), [0, 0]);
  const [landed, joined] = ultraInrushHud(0.6, total);
  assert.ok(joined > 0 && landed > 0 && landed < joined && joined <= total);
  assert.deepEqual(ultraInrushHud(ULTRA_INRUSH.scroll.out[1], total), [total, total]);
  assert.deepEqual(ultraInrushHud(1, total), [total, total]);
  for (let q = 0, last = [0, 0]; q <= 1; q += 0.01) {
    const now = ultraInrushHud(q, total);
    assert.ok(now[0] >= last[0] && now[1] >= last[1] && now[0] <= now[1]);
    last = now;
  }
  const scene = read("src/lib/rexonance-resonance.js");
  assert.match(scene, /if \(counter && ultraSelected\(\)\) \{[\s\S]*?ultraInrushHud\(progress, plan\.tiles\.length\)/);
  const surge = read("src/components/rexonance-saga/rexonance-suit-surge.tsx");
  assert.match(surge, /const rushGain = form === "ultra" && !leaving \? ultraInrushGain\(q\) : 0;/);
});
