import assert from "node:assert/strict";
import test from "node:test";
import { RexonanceScrollSwarm } from "../src/lib/rexonance-scroll-swarm.ts";
import { SurgeEngine, createSurgeFrame } from "../src/lib/rexonance-suit-surge.ts";
import { REXONANCE_SUIT_MARKS, REXONANCE_SUIT_PIECES } from "../src/lib/rexonance-suit.ts";

function captureAir() {
  const paths = [];
  let path;
  const context = {
    globalAlpha: 1,
    setTransform() {},
    clearRect() {
      paths.length = 0;
    },
    beginPath() {
      path = [];
    },
    moveTo(x, y) {
      assert.ok(Number.isFinite(x) && Number.isFinite(y));
      path.push([[x, y]]);
    },
    lineTo(x, y) {
      assert.ok(Number.isFinite(x) && Number.isFinite(y));
      path.at(-1).push([x, y]);
    },
    closePath() {},
    fill() {
      if (path.length) paths.push({ facets: path, alpha: this.globalAlpha });
    },
    stroke() {},
    drawImage() {},
  };
  const canvas = { width: 0, height: 0, getContext: () => context };
  context.canvas = canvas;
  return { paths, context, canvas };
}

function ambient(swarm = 240) {
  const frames = [captureAir(), captureAir()];
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "document");
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: { createElement: () => ({ getContext: () => null }) },
  });
  let engine;
  try {
    engine = new SurgeEngine(frames[0].canvas, frames[1].canvas, {
      swarm,
      shards: 0,
      dpr: 1,
      name: "phone",
    });
  } finally {
    if (descriptor) Object.defineProperty(globalThis, "document", descriptor);
    else delete globalThis.document;
  }
  engine.resize({ width: 390, height: 690, x: 20, y: 25, scale: 0.55 });
  const frame = createSurgeFrame();
  frame.swarm = 1;
  return { engine, frame, batches: () => frames.flatMap(({ paths }) => paths) };
}

const mass = (batches) =>
  batches.reduce(
    (sum, { alpha, facets }) =>
      sum +
      alpha *
        facets.reduce(
          (area, points) =>
            area +
            Math.abs(
              points.reduce((cross, [x, y], index) => {
                const [nextX, nextY] = points[(index + 1) % points.length];
                return cross + x * nextY - y * nextX;
              }, 0),
            ) /
              2,
          0,
        ),
    0,
  );

test("the cold swarms cross depth only while faint, even at phone scale", () => {
  const boot = REXONANCE_SUIT_PIECES.find(({ id }) => id === "boot-foot-l");
  const swarm = new RexonanceScrollSwarm("phone", [boot], Float32Array.of(0.2, 0.5));
  const back = captureAir();
  const front = captureAir();
  const sample = (q, share = 1) => {
    back.paths.length = front.paths.length = 0;
    swarm.draw(back.context, front.context, q, false, 0.55, share, 1.5, true);
    assert.ok(back.paths.length + front.paths.length <= 6);
    return [...swarm.screen];
  };
  const [coreX, coreY] = REXONANCE_SUIT_MARKS.core;
  for (const fps of [30, 60]) {
    let crossovers = 0;
    let last = sample(0.16);
    const step = 1 / (24 * fps);
    for (let index = 1; index <= 0.18 / step; index++) {
      const pose = sample(0.16 + index * step);
      for (let i = 2; i < pose.length; i += 3) {
        if (pose[i] > 0) {
          assert.ok((pose[i - 2] - coreX) ** 2 + (pose[i - 1] - coreY) ** 2 >= 38 ** 2);
        }
        if (last[i] * pose[i] >= 0) continue;
        crossovers++;
        const backingRadius = Math.max(Math.abs(last[i]), Math.abs(pose[i])) * 0.55 * 1.5;
        assert.ok(backingRadius < 0.28, `a depth transition darkens below 0.28px at ${fps} fps`);
      }
      last = pose;
    }
    assert.ok(crossovers > 100);
  }
  const at = (share) => {
    sample(0.2, share);
    return mass([...front.paths, ...back.paths]);
  };
  const high = at(1);
  const low = at(0.5);
  assert.ok(high > low * 1.5 && low > 0);
  const before = at(0.5 - 0.0001);
  const after = at(0.5 + 0.0001);
  assert.ok(after > before && after - before < high * 0.002);
  const first = sample(0.26);
  sample(0.69);
  assert.deepEqual(sample(0.26), first);
});

test("ambient dust hides the orbit wrap and follows overlapping armour pulls continuously", () => {
  const { engine, frame, batches } = ambient(1);
  // One tracked seed rising at .04 figure px/ms, at an angle where the
  // background-to-foreground motion and the body-width change are visible.
  engine.airSwarm = Float32Array.of(Math.PI / 4, 0, 20, 0.05, 50, 0, 1, 0.5);
  const draw = (now) => {
    frame.now = now;
    engine.draw(frame, true);
    return mass(batches());
  };
  assert.equal(draw(499), 0);
  assert.equal(draw(501), 0);
  assert.ok(draw(2500) > 0);
  const shoulderTime = 2500;
  engine.airSwarm[2] = 0.17 * 1040 + 0.04 * shoulderTime;
  draw(shoulderTime - 1);
  const [xBefore] = engine.pos;
  draw(shoulderTime + 1);
  assert.ok(Math.abs(engine.pos[0] - xBefore) < 1);

  frame.pull[0] = 0.5001;
  frame.pull[2] = 0.4999;
  draw(2700);
  const [x, y] = engine.pos;
  frame.pull[0] = 0.4999;
  frame.pull[2] = 0.5001;
  draw(2700);
  assert.ok(Math.hypot(engine.pos[0] - x, engine.pos[1] - y) < 0.2);
});

test("the low-frame-rate governor and the surface handoff fade instead of blanking the dust", () => {
  const { engine, frame, batches } = ambient();
  const sample = (now, continuousAir = true) => {
    frame.now = now;
    engine.draw(frame, continuousAir);
    assert.ok(batches().length <= 6);
    return mass(batches());
  };
  const opening = sample(16);
  assert.ok(opening > 0);
  let current = 16;
  for (let step = 1; step <= 25; step++) {
    current += 33;
    sample(current);
  }
  assert.ok(engine.swarmShare > 0.9 && engine.swarmShare < 1);
  for (let step = 1; step <= 55; step++) {
    current += 16;
    sample(current);
  }
  assert.equal(engine.swarmShare, 0.7);
  engine.quiet = true;
  current += 16;
  assert.ok(sample(current) > 0);
  for (let step = 1; step <= 55; step++) {
    current += 16;
    sample(current);
  }
  assert.equal(sample(current + 16), 0);

  const previous = ambient();
  previous.engine.quiet = true;
  previous.engine.draw(previous.frame);
  assert.equal(previous.batches().length, 0);
});
