// BASE_URL=http://127.0.0.1:8851 node scripts/verify-transformation-lab-comparison.mjs
import assert from "node:assert/strict";
import { webkit } from "playwright";
import { REXONANCE_PRISM_FIGURE } from "../src/lib/rexonance-prism-driver.js";
import { checkedUrl } from "./browser-guard.mjs";

const base = checkedUrl(process.env.BASE_URL || "http://127.0.0.1:8851");
const url = new URL("/transformation-lab", base);
// The Linux runner uses software rasterisation. Bound its worker pool
// as on the command deck, retaining WebGL and the native canvas sizes.
const browser = await webkit.launch(process.platform === "linux"
  ? { env: { ...process.env, LP_NUM_THREADS: "1" } }
  : {});
const progress = "0.62";
// CI runs the two halves as two checks (scripts/harness/selection.mjs), each
// within the same time limit. Without LAB_PART every case runs.
const part = process.env.LAB_PART;
assert.ok([undefined, "transport", "figure"].includes(part), `Unknown LAB_PART ${part}`);
const transport = part !== "figure";
const figure = part !== "transport";

async function drawn(page, count, at = progress) {
  await page.waitForFunction(
    ({ count, progress }) => {
      const engines = [...document.querySelectorAll(".lab-engine")];
      return engines.length === count && engines.every((e) => e.dataset.rznDrawnAt === progress);
    },
    { count, progress: at },
  );
}

async function checkPrismGrowth(pose) {
  // Use the actual transport and retain one element reference across all
  // seeks. A second painting replacing the first would fail this check.
  const frames = await pose.evaluate(async (print) => {
    const viewport = print.parentElement;
    const engine = print.closest(".lab-engine");
    const image = viewport.querySelector(".rx-prism-finish");
    const slider = document.querySelector(".lab-seek input");
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    const next = () => new Promise(requestAnimationFrame);
    const { width, height } = print;
    const reference = document.createElement("canvas");
    reference.width = width;
    reference.height = height;
    const art = reference.getContext("2d");
    art.imageSmoothingQuality = "high";
    art.drawImage(image, 0, 0, width, height);
    const expected = art.getImageData(0, 0, width, height).data;
    const ctx = print.getContext("2d");
    const observations = [];
    let first, final;
    for (const at of [0.42, 0.6, 0.89, 0.9, 1, 0.89, 0.42]) {
      set.call(slider, String(at));
      slider.dispatchEvent(new Event("input", { bubbles: true }));
      const deadline = performance.now() + 5000;
      while (engine.dataset.rznDrawnAt !== String(at)) {
        if (performance.now() > deadline)
          throw new Error("No lab frame at " + at + ": " + JSON.stringify({
            slider: slider.value, connected: slider.isConnected && engine.isConnected, hidden: document.hidden,
            engine: { ...engine.dataset }, print: [print.width, print.height, print.isConnected],
          }));
        await next();
      }
      await next();
      await next();
      if (!print.isConnected || print !== viewport.querySelector(".rx-prism-growth[data-ready]") ||
        getComputedStyle(print).visibility !== "visible" || getComputedStyle(print).opacity !== "1" ||
        print.width !== width || print.height !== height || getComputedStyle(image).visibility !== "hidden")
        throw new Error("The print was replaced or obscured at " + at);
      const covered = [...viewport.querySelectorAll(".rzn-canvas, .rzn-surge.is-skin, .rx-prism-driver")];
      if (covered.length !== 3 || covered.some((node) => Number(getComputedStyle(node).opacity) !== 0))
        throw new Error("An old armour layer is visible at " + at);
      const rgba = ctx.getImageData(0, 0, width, height).data;
      const pixels = new Uint32Array(rgba.buffer);
      const match = (cx, cy, radius) => {
        let hits = 0, count = 0;
        for (let y = Math.round((cy - radius) * height / 1475); y < (cy + radius) * height / 1475; y++) {
          for (let x = Math.round((cx - radius) * width / 1024); x < (cx + radius) * width / 1024; x++) {
            const o = 4 * (y * width + x);
            if (expected[o + 3] !== 255) continue;
            count++;
            if (rgba[o + 3] === 255 && Math.abs(expected[o] - rgba[o]) <= 2 &&
              Math.abs(expected[o + 1] - rgba[o + 1]) <= 2 && Math.abs(expected[o + 2] - rgba[o + 2]) <= 2) hits++;
          }
        }
        if (count < 64) throw new Error("Insufficient painted reference pixels");
        return hits / count;
      };
      if (at === 0.42) first ??= pixels;
      if (at >= 0.89) final ??= pixels;
      const previous = at === 0.42 ? first : at >= 0.89 ? final : null;
      observations.push({
        at, same: !previous || pixels.every((pixel, i) => pixel === previous[i]),
        driver: match(512, 579, 17),
        chest: match(512, 367, 38),
        shoulders: Math.min(match(345, 297, 27), match(679, 297, 27)),
        thighs: Math.min(match(422, 772, 27), match(602, 772, 27)),
        boots: Math.max(match(337, 1395, 27), match(686, 1395, 27)),
      });
    }
    return observations;
  });
  for (const frame of frames) {
    const details = JSON.stringify(frame);
    assert.ok(frame.same, "the seal or reverse seek changed a settled frame " + details);
    assert.ok(frame.driver >= 0.98 && frame.chest >= 0.98, "the original chest and driver must be fixed " + details);
    if (frame.at === 0.42)
      assert.ok(frame.boots < 0.02 && frame.thighs < 0.1, "the legs are still forming " + details);
    if (frame.at >= 0.6)
      assert.ok(frame.thighs >= 0.98 && frame.shoulders >= 0.98, "the new armour must be present " + details);
  }
  console.log("Passed registered armour, unchanged seal and exact reverse seek.", frames);
}

async function checkControlLayout(page, mode) {
  const layout = await page.locator(".lab-controls").evaluate(async (deck) => {
    await document.fonts.ready;
    const bounds = (element) => {
      const { left, top, right, bottom, width, height } = element.getBoundingClientRect();
      return { left, top, right, bottom, width, height };
    };
    const rects = deck.querySelectorAll(
      ".lab-transport:first-child > button, .lab-transport-more .lab-chips > button, " +
      ".lab-zoom > button, .lab-seek input, .lab-transport-more > button",
    );
    const targets = [...rects].map((element) => ({
      ...bounds(element),
      label: element.textContent.trim() || element.getAttribute("aria-label"),
    }));
    const labels = [...deck.querySelectorAll("button:not(.lab-ring button), .lab-seek-milestone, .lab-seek output")]
      .filter((element) => element.getBoundingClientRect().width > 0)
      .map((element) => {
        const box = bounds(element);
        const text = document.createRange();
        text.selectNodeContents(element);
        const runs = [...text.getClientRects()].filter(({ width, height }) => width && height);
        const line = runs[0]?.top;
        return {
          label: element.textContent.trim(),
          fits: runs.length > 0 && runs.every((run) =>
            Math.abs(run.top - line) <= 2 &&
            run.left >= box.left - 1 && run.right <= box.right + 1 &&
            run.top >= box.top - 1 && run.bottom <= box.bottom + 1
          ),
        };
      });
    const overlaps = targets.flatMap((a, index) =>
      targets.slice(index + 1)
        .filter((b) =>
          Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
          Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1
        )
        .map((b) => [a.label, b.label]),
    );
    return {
      deck: bounds(deck),
      stage: bounds(deck.previousElementSibling),
      width: innerWidth,
      height: innerHeight,
      targets,
      labels,
      overlaps,
    };
  });
  const context = `${mode} at ${layout.width}×${layout.height}`;
  assert.equal(layout.targets.length, 15, context);
  for (const target of layout.targets) {
    assert.ok(
      target.width >= 44 && target.height >= 44 &&
      target.left >= layout.deck.left - 1 && target.right <= layout.deck.right + 1,
      `${context}: ${JSON.stringify(target)} must fit and retain a 44px target`,
    );
  }
  assert.deepEqual(layout.overlaps, [], `${context}: controls must not overlap`);
  assert.deepEqual(
    layout.labels.filter(({ fits }) => !fits),
    [],
    `${context}: each control label must fit on one line`,
  );
  if (mode === "solo" && layout.width >= 1100 && layout.height >= 700) {
    assert.ok(
      layout.stage.right <= layout.deck.left && Math.abs(layout.stage.top - layout.deck.top) <= 1,
      `${context}: the stage and the controls must align side by side`,
    );
  }
}

async function checkSoloControlLayout() {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  try {
    await page.goto(url + "?rider=rexonance&at=0.5");
    for (const [width, height] of [
      [1440, 900], [1194, 834], [1024, 768], [320, 568], [390, 844], [844, 390], [1440, 900],
    ]) {
      await page.setViewportSize({ width, height });
      await checkControlLayout(page, "solo");
    }
  } finally {
    await page.close();
  }
}

// Sample the live stage between taps. The two endpoints alone cannot detect
// a moving transform-origin that throws the previous pose across the screen.
async function checkCloseUps(page) {
  const group = page.getByRole("group", { name: "拡大する部位" });
  const canvas = page.locator(".lab-engine .rzn-canvas");
  // This engine survives rotation. Its progress can already be correct
  // while the backing store still belongs to the preceding iPad viewport.
  await page.waitForFunction(() => {
    const image = document.querySelector(".lab-engine .rzn-canvas");
    const density = Math.min(devicePixelRatio, 2);
    return image.clientWidth > 0 && image.clientHeight > 0 &&
      image.width === Math.round(image.clientWidth * density) &&
      image.height === Math.round(image.clientHeight * density);
  }, null, { timeout: 5000 });
  const initial = await canvas.evaluate((node) => [node.width, node.height]);
  for (const [name, zoom] of [["頭部", "head"], ["脚部", "legs"], ["リアクター", "reactor"], ["全身", "full"]]) {
    const button = group.getByRole("button", { name, exact: true });
    await button.evaluate((target) => {
      const view = document.querySelector(".lab-viewport");
      const frame = view.parentElement;
      const read = () => {
        const outer = frame.getBoundingClientRect();
        const inner = view.getBoundingClientRect();
        return [(inner.top - outer.top) / outer.height, inner.height / outer.height];
      };
      const frames = [read()];
      window.__labCamera = { frames, done: false };
      target.addEventListener("click", () => {
        const sample = () => {
          frames.push(read());
          if (frames.length < 4 || view.getAnimations().some((a) => a.playState === "running"))
            requestAnimationFrame(sample);
          else window.__labCamera.done = true;
        };
        requestAnimationFrame(sample);
      }, { once: true, capture: true });
    });
    await button.tap();
    await page.waitForFunction(() => window.__labCamera.done, null, { timeout: 5000 });
    const { frames } = await page.evaluate(() => window.__labCamera);
    const end = frames.at(-1);
    for (const [axis, start] of frames[0].entries()) {
      const low = Math.min(start, end[axis]) - 0.01;
      const high = Math.max(start, end[axis]) + 0.01;
      assert.ok(frames.every((frame) => frame[axis] >= low && frame[axis] <= high),
        `${name} moved outside the path between the two views`);
    }
    assert.equal(await button.getAttribute("aria-pressed"), "true");
    assert.equal(await page.locator(".lab-engine").getAttribute("data-zoom"), zoom);
    await drawn(page, 1);
    const size = await canvas.evaluate((node) => [node.width, node.height]);
    if (zoom === "full") assert.deepEqual(size, initial);
    else {
      assert.ok(size[0] > initial[0] && size[1] > initial[1], "a close-up resolves more source pixels");
      assert.ok(size[0] * size[1] <= 2_600_000 * 1.01, "the stage stays inside its pixel budget");
    }
  }
}


async function checkBeatTargets() {
  const page = await browser.newPage({
    viewport: { width: 844, height: 390 },
    hasTouch: true,
    isMobile: true,
  });
  try {
    await page.goto(url + "?rider=rexonance&at=0.5");
    await drawn(page, 1, "0.5");
    // Landing on the dial starts its entrance. Sample the actual button boxes
    // before a click can auto-wait for the animation to finish.
    const sample = await page.locator(".lab-ring").evaluate(async (dial) => {
      const buttons = [...dial.querySelectorAll("button")];
      const bounds = () => buttons.map((button) => button.getBoundingClientRect());
      dial.scrollIntoView({ block: "center", behavior: "instant" });
      const start = performance.now();
      const initial = bounds();
      let smallest = Infinity;
      let movement = 0;
      let frames = 0;
      do {
        await new Promise(requestAnimationFrame);
        for (const [index, box] of bounds().entries()) {
          smallest = Math.min(smallest, box.width, box.height);
          const first = initial[index];
          movement = Math.max(movement, Math.abs(box.x - first.x), Math.abs(box.y - first.y));
        }
        frames++;
      } while (performance.now() - start < 650 || frames < 3);
      return { smallest, movement, frames };
    });
    assert.ok(sample.smallest >= 44 && sample.movement <= 1, JSON.stringify(sample));
    await page.getByRole("button", { name: "完成", exact: true }).tap();
    assert.equal(await page.getByRole("slider", { name: "変身の進行" }).inputValue(), "1");
    console.log("Passed landscape phase targets throughout dial entry.", sample);
  } finally {
    await page.close();
  }
}

async function checkNaturalLoop() {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  try {
    await page.goto(url + "?rider=rexonance&at=0.985&speed=1&loop=1");
    await drawn(page, 1, "0.985");
    const stage = page.locator(".lab-engine");
    await stage.evaluate((engine) => {
      engine.addEventListener("rexonance:assembly-leave", (event) => {
        const committed = engine.closest(".transformation-lab").style.getPropertyValue("--lab-progress");
        queueMicrotask(() => {
          engine.dataset.testLoopExit = JSON.stringify({ committed, accepted: event.defaultPrevented });
        });
      }, { once: true });
    });
    await page.getByRole("button", { name: "再生", exact: true }).click();
    const acknowledgement = page.locator(".lab-engine[data-test-loop-exit]");
    await acknowledgement.waitFor();
    assert.deepEqual(JSON.parse(await acknowledgement.getAttribute("data-test-loop-exit")), {
      committed: "1",
      accepted: true,
    }, "the real stage must accept the loop exit over the committed final pose");
    await page.waitForFunction(() => {
      const at = Number(document.querySelector(".lab-engine").dataset.rznDrawnAt);
      return at > 0.01 && at < 0.25 && document.querySelector(".lab-transport button").textContent === "一時停止";
    }, null, { timeout: 5000 });
    console.log("Passed automatic loop wrap with the real Rexonance exit over the committed final frame.");
  } finally {
    await page.close();
  }
}

async function checkReplayDirection() {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  try {
    await page.goto(url + "?rider=rexonance&at=1&speed=0.25");
    await drawn(page, 1, "1");
    // The driver's own scrolling is not under test. A press animates the
    // button it has just pressed, so the next click on it starts with "not
    // stable"; from the second retry the driver scrolls the button to another
    // edge with scrollIntoView() and clicks without waiting again. The page
    // scrolls smoothly (it is taller than this viewport), so the button was
    // still moving between pointer down and up, and the click landed on the
    // controls' box instead: a pause or a beat that was never pressed.
    await page.addStyleTag({ content: "html { scroll-behavior: auto !important; }" });
    // Control only when the stage answers. The real transport, its playback
    // frames, the scrubber and the URL still run through the mounted lab.
    const stage = page.locator(".lab-engine");
    await stage.evaluate((engine) => {
      engine.dataset.testAcceptedLeaves = "0";
      engine.addEventListener("rexonance:assembly-leave", (event) => {
        event.preventDefault();
        event.stopImmediatePropagation();
        engine.dataset.testAcceptedLeaves = String(Number(engine.dataset.testAcceptedLeaves) + 1);
        engine.addEventListener("test:finish-lab-leave", (answer) => event.detail.done(answer.detail), { once: true });
      }, { capture: true });
    });
    const finishLeave = (ok = true) => stage.evaluate((engine, accepted) => {
      engine.dispatchEvent(new CustomEvent("test:finish-lab-leave", { detail: accepted }));
    }, ok);
    const transport = page.locator(".lab-transport").first();
    const play = transport.locator("button").first();
    const reverse = transport.getByRole("button", { name: "逆再生", exact: true });
    const slider = page.getByRole("slider");
    const seek = page.getByRole("group", { name: "変身の段階" });

    await play.click();
    assert.equal(await slider.inputValue(), "1", "the accepted leave holds the completed frame");
    await reverse.click();
    await finishLeave();
    await page.waitForFunction(() => Number(document.querySelector(".lab-seek input").value) < 1);
    assert.ok(Number(await slider.inputValue()) > 0.9, "reverse moves from the finished suit, even after a late exit");
    assert.equal(await play.textContent(), "一時停止");
    await play.click();
    const paused = Number(await slider.inputValue());
    await page.waitForFunction((at) => {
      const query = new URL(location.href).searchParams;
      // The native slider snaps to 0.001, while a link preserves the full playhead.
      return query.get("direction") === "reverse" && Math.abs(Number(query.get("at")) - at) <= 0.0005;
    }, paused);

    await reverse.click();
    assert.equal(await reverse.getAttribute("aria-pressed"), "false", "return to forward before replay");
    await seek.getByRole("button", { name: "完成", exact: true }).click();
    await drawn(page, 1, "1");
    assert.equal(await slider.inputValue(), "1");
    const previousLeaves = Number(await stage.getAttribute("data-test-accepted-leaves"));
    await play.click();
    // Observe one acceptance and its React commit, both before the 3 s
    // unanswered-stage timeout. A missed or repeated click must still fail.
    await page.waitForFunction((count) => {
      const engine = document.querySelector(".lab-engine");
      return Number(engine?.dataset.testAcceptedLeaves) === count + 1 &&
        document.querySelector(".lab-transport button")?.textContent === "一時停止";
    }, previousLeaves, { timeout: 1500 });
    assert.equal(Number(await stage.getAttribute("data-test-accepted-leaves")), previousLeaves + 1);
    assert.equal(await slider.inputValue(), "1", "request holds the completed suit");
    assert.equal(await play.textContent(), "一時停止", "a requested replay can be stopped before the stage answers");
    await play.click();
    await finishLeave();
    assert.equal(await play.textContent(), "再生");
    assert.equal(await slider.inputValue(), "1", "pause keeps the held frame after a late exit");

    await play.click();
    const rewind = transport.getByRole("button", { name: "最初へ", exact: true });
    await rewind.click();
    await rewind.click();
    assert.equal(await slider.inputValue(), "1", "repeated rewind uses the exit already in progress");
    await finishLeave();
    await page.waitForFunction(() => document.querySelector(".lab-seek input").value === "0");
    assert.equal(await play.textContent(), "再生", "rewind replaces the queued playback");
    await seek.getByRole("button", { name: "完成", exact: true }).click();
    await play.click();
    await seek.getByRole("button", { name: "頭部", exact: true }).click();
    await finishLeave();
    assert.equal(await slider.inputValue(), "0.82", "a selected beat supersedes the pending replay");
    assert.equal(await play.textContent(), "再生");

    await seek.getByRole("button", { name: "完成", exact: true }).click();
    await play.click();
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", { value: true, configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await finishLeave();
    await page.evaluate(() => {
      delete document.hidden;
      document.dispatchEvent(new Event("visibilitychange"));
    });
    assert.equal(await slider.inputValue(), "1", "the hidden tab saves the held frame");
    assert.equal(await play.textContent(), "再生", "reporting visible again cannot restart a dismissed replay");
    assert.equal(new URL(page.url()).searchParams.get("at"), "1");

    await play.click();
    assert.equal(await play.textContent(), "一時停止");
    await finishLeave(false);
    // The stage's answer is not a React event: its state commits in a later
    // task. Observe that commit, well inside the 3 s unanswered-stage timeout
    // (a control still pending would then show 一時停止 for good).
    await page.waitForFunction(() => {
      return document.querySelector(".lab-transport button")?.textContent === "再生";
    }, null, { timeout: 1500 }).catch(() => {});
    assert.equal(await slider.inputValue(), "1", "an aborted stage keeps the completed frame");
    assert.equal(await play.textContent(), "再生", "a stage can dismiss a replay without leaving the control pending");

    const loop = transport.getByRole("button", { name: "ループ", exact: true });
    await slider.fill("0.998");
    await loop.click();
    const playToLoopExit = async () => {
      const previous = await stage.getAttribute("data-test-accepted-leaves");
      await play.click();
      await page.waitForFunction((count) => {
        return document.querySelector(".lab-engine")?.dataset.testAcceptedLeaves !== count;
      }, previous);
    };
    await playToLoopExit();
    await play.click();
    await finishLeave();
    await page.waitForFunction(() => document.querySelector(".lab-seek input").value === "0");
    assert.equal(await play.textContent(), "再生", "pausing lets the loop's current exit finish without resuming");

    await slider.fill("0.998");
    await playToLoopExit();
    await loop.click();
    await finishLeave();
    assert.equal(await slider.inputValue(), "1", "disabling the loop cancels its pending wrap");
    assert.equal(await play.textContent(), "再生");
    console.log("Passed direction, pause, rewind, seek, tab hiding, and loop cancellation during suit exit.");
  } finally {
    await page.close();
  }
}

async function checkFailedComparisonArt() {
  const page = await browser.newPage({
    viewport: { width: 320, height: 740 }, isMobile: true, hasTouch: true,
  });
  const art = "/meta-unitas-rx-suit-20261023/ultra.webp";
  let failed = false;
  await page.route((asset) => asset.pathname === art, async (route) => {
    // Automatic recovery also requests this URL. Keep failing it until
    // the reader has actually activated the button, even during tap setup.
    if (await page.evaluate(() => window.labRetryPressed === true)) return route.continue();
    failed = true;
    return route.abort("failed");
  });
  try {
    await page.goto(url + "?rider=illusionculum&compare=meta-unitas&compareForm=ultra&side=b&zoom=head&at=0.945");
    const panel = page.locator('.lab-side-b .lab-stage[data-rider="meta-unitas"]');
    const retry = panel.getByRole("button", { name: "再読み込み", exact: true });
    await panel.locator('[data-rzn-form-load="error"][data-rzn-load="ready"]').waitFor();
    assert.ok(failed, "the selected form request failed");
    await panel.getByText(/変身素材を読み込めませんでした/).waitFor({ timeout: 2000 });
    const clearance = await panel.evaluate((root) => {
      const label = root.querySelector("h2").getBoundingClientRect();
      const message = root.querySelector(".lab-stage-status").getBoundingClientRect();
      const button = root.querySelector(".lab-stage-status button").getBoundingClientRect();
      return { gap: label.top - message.bottom, width: button.width, height: button.height };
    });
    assert.ok(clearance.gap >= 0 && clearance.width >= 44 && clearance.height >= 44,
      "readable caption and retry control: " + JSON.stringify(clearance));
    const restored = page.waitForResponse((response) =>
      response.ok() && new URL(response.url()).pathname === art,
    );
    await panel.evaluate((root) => {
      root.addEventListener("click", (event) => {
        if (event.isTrusted && event.target.closest(".lab-stage-status button"))
          window.labRetryPressed = true;
      }, true);
    });
    await retry.tap();
    assert.ok(await page.evaluate(() => window.labRetryPressed === true));
    await restored;
    await panel.locator('[data-form="ultra"][data-zoom="head"][data-rzn-drawn-at="0.945"]').waitFor();
    await retry.waitFor({ state: "detached" });
    assert.equal(await page.getByRole("slider").inputValue(), "0.945");
    console.log("Passed form failure, legible recovery and retry at the saved beat.");
  } finally {
    await page.close();
  }
}

async function checkSlowFormLink() {
  const page = await browser.newPage({
    viewport: { width: 320, height: 740 },
    isMobile: true,
    hasTouch: true,
  });
  const engine = /\/(?:src\/lib\/meta-unitas-rx-engine\.ts|assets\/meta-unitas-rx-engine-[\w-]+\.js)(?:\?|$)/;
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const retry = page.getByRole("button", { name: "再読み込み", exact: true });
  const slider = page.getByRole("slider");
  const stage = page.locator(".lab-engine[data-form=ultra][data-zoom=head]");
  const targetProgress = "0.945";
  await page.route(engine, async (route) => {
    await gate;
    await route.continue();
  });
  try {
    const intercepted = page.waitForRequest(engine);
    await page.goto(url + "?rider=meta-unitas&form=ultra&zoom=head&at=" + targetProgress, {
      waitUntil: "domcontentloaded",
    });
    await intercepted;
    await stage.waitFor();
    await retry.waitFor({ timeout: 12000 });
    assert.equal(await slider.inputValue(), targetProgress, "the slow asset keeps the requested beat");
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);

    release();
    await drawn(page, 1, targetProgress);
    await retry.waitFor({ state: "detached" });
    assert.equal(await slider.inputValue(), targetProgress, "the late response does not start playback");

    await page.getByRole("link", { name: /設定資料へ/ }).tap();
    await page.waitForURL("**/meta-unitas-saga#armor");
    await page.goBack({ waitUntil: "domcontentloaded" });
    await stage.waitFor();
    assert.equal(await slider.inputValue(), targetProgress);
    assert.equal(new URL(page.url()).searchParams.get("at"), targetProgress);
    console.log("Passed slow-load recovery and dossier Back with the exact form and beat.");
  } finally {
    release();
    await page.close();
  }
}

try {
  if (transport) {
    await checkSoloControlLayout();
    await checkBeatTargets();
    await checkNaturalLoop();
    await checkReplayDirection();
    await checkSlowFormLink();
    await checkFailedComparisonArt();
    const page = await browser.newPage({
      viewport: { width: 768, height: 1024 },
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 2,
    });
    await page.goto(
      url + "?rider=illusionculum&form=ultraMore&compare=meta-unitas&side=b&at=" + progress,
    );
    await drawn(page, 2);
    const [a, b] = await page
      .locator(".rzn-canvas")
      .evaluateAll((canvases) =>
        canvases.map((c) => [
          c.offsetWidth,
          c.offsetHeight,
          c.getBoundingClientRect().top,
          c.width,
          c.height,
        ]),
      );
    assert.deepEqual(a, b, "a wrapped form name must not displace its frame");
    assert.ok(a[3] >= a[0] && a[4] >= a[1], "live backing stores must fill the optical frames");
    const selected = await page.locator(".lab-side-b .rzn-canvas").elementHandle();
    for (const [width, height] of [
      [320, 568],
      [390, 844],
      [667, 375],
      [844, 390],
      [1024, 768],
      [1194, 834],
      [1440, 900],
    ]) {
      await page.setViewportSize({ width, height });
      await drawn(page, width <= 680 ? 1 : 2);
      await checkControlLayout(page, "comparison");
      assert.ok(
        await selected.evaluate(
          (c) =>
            c === document.querySelector(".lab-side-b .rzn-canvas") && c.width > 0 && c.height > 0,
        ),
        "resize discarded the selected engine",
      );
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      if (width === 390) await checkCloseUps(page);
      if (width === 320) {
        const buttons = await page
          .locator(".lab-transport")
          .first()
          .locator("button")
          .evaluateAll((items) => items.map((b) => b.getBoundingClientRect().toJSON()));
        assert.ok(buttons.every((b) => b.top === buttons[0].top && b.width >= 44 && b.height >= 44));

        const setup = page.locator(".lab-setup");
        const disclosure = setup.locator("summary");
        await disclosure.tap();
        const groups = await setup.locator(".lab-chips").evaluateAll((rails) =>
          rails.map((rail) => {
            const frame = rail.getBoundingClientRect();
            return {
              selected: rail.querySelectorAll('button[aria-pressed="true"]').length,
              fits: rail.scrollWidth <= rail.clientWidth,
              buttons: [...rail.querySelectorAll("button")].map((button) => {
                const { left, right, width, height } = button.getBoundingClientRect();
                return (
                  width >= 44 &&
                  height >= 44 &&
                  left >= frame.left - 1 &&
                  right <= frame.right + 1 &&
                  button.scrollWidth <= button.clientWidth + 1
                );
              }),
            };
          }),
        );
        assert.equal(groups.length, 4, "both riders and forms are available in the setup");
        assert.ok(
          groups.every(({ selected, fits, buttons }) => selected === 1 && fits && buttons.every(Boolean)),
          "each setup choice fits the phone with its label and a full touch target",
        );
        await disclosure.tap();
      }
      if (height <= 390) {
        // The frames stay pinned beside the controls here, so their own top says
        // nothing about the scroll: line up the workbench both of them start in.
        await page.locator(".lab-workbench").evaluate((e) => {
          window.scrollBy({ top: e.getBoundingClientRect().top - 4, behavior: "instant" });
        });
        const visible = await page
          .locator(".lab-engine, .lab-seek input, .lab-transport:first-child button")
          .evaluateAll((items) =>
            items.every((item) => {
              const r = item.getBoundingClientRect();
              return r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth;
            }),
          );
        assert.ok(
          visible,
          `the comparison frames and transport must fit together at ${width}×${height}`,
        );
        const sliderReceivesPointer = await page.getByRole("slider").evaluate((slider) => {
          const r = slider.getBoundingClientRect();
          return [0.1, 0.5, 0.9].every(
            (position) =>
              document.elementFromPoint(r.left + r.width * position, r.top + r.height / 2) === slider,
          );
        });
        assert.ok(sliderReceivesPointer, `the seek track must remain operable at ${width}×${height}`);
        const zoomFits = await page
          .getByRole("button", { name: "リアクター", exact: true })
          .evaluate((button) => {
            const label = document.createRange();
            const text = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
            const rects = [];
            // Count the text fragments, since a phrase wrapper can return the
            // same box as its text when measuring the whole button.
            for (let node = text.nextNode(); node; node = text.nextNode()) {
              label.selectNodeContents(node);
              rects.push(...label.getClientRects());
            }
            const [first] = rects;
            const bounds = button.getBoundingClientRect();
            return (
              !!first &&
              rects.every(
                (rect) =>
                  Math.abs(rect.top - first.top) < 1 &&
                  rect.left >= bounds.left &&
                  rect.right <= bounds.right,
              )
            );
          });
        assert.ok(zoomFits, `the zoom label must fit on one line at ${width}×${height}`);
      }
    }
    await page.close();
    console.log(
      "Passed aligned comparison, mounted canvas continuity, phone transport and landscape seek.",
    );
  }

  if (figure) {
    for (const viewport of [
      { width: 1440, height: 900 },
      { width: 720, height: 1300 },
    ]) {
      const scale = await browser.newPage({ viewport, reducedMotion: "no-preference" });
      try {
        await scale.goto(url + "?rider=rexonance&compare=far-from&at=1");
        await drawn(scale, 2, "1");
        const figures = await scale.locator(".lab-engine .rzn-canvas").evaluateAll((canvases) =>
          canvases.map((canvas) => {
            const { width, height } = canvas;
            const { data } = canvas.getContext("2d").getImageData(0, 0, width, height);
            let top = height;
            let bottom = 0;
            for (let y = 0; y < height; y += 1) {
              for (let x = 0; x < width; x += 1) {
                if (data[(y * width + x) * 4 + 3] <= 128) continue;
                top = Math.min(top, y);
                bottom = y + 1;
                break;
              }
            }
            const cssScale = canvas.clientHeight / height;
            return { height: (bottom - top) * cssScale, sole: bottom * cssScale };
          }),
        );
        const [rexonance, farFrom] = figures;
        // Inspect the same canvas that grew the armour, including its alpha.
        // Its decoded painting remains available as a pixel-exact reference.
        const rex = scale.locator('.lab-stage[data-rider="rexonance"]');
        const pose = rex.locator("canvas.rx-prism-growth[data-ready]");
        await pose.waitFor({ state: "visible" });
        const source = rex.locator(".rx-prism-finish[data-ready]");
        assert.equal(await source.getAttribute("src"), REXONANCE_PRISM_FIGURE);
        assert.equal(await source.isVisible(), false, "the finished image never covers the print");
        const samplePose = () => pose.evaluate((print) => {
          const box = print.getBoundingClientRect();
          const parent = print.parentElement;
          const image = parent.querySelector(".rx-prism-finish");
          const assembly = parent.querySelector(".rzn-canvas").getBoundingClientRect();
          const canvas = document.createElement("canvas");
          const natural = print.width === image.naturalWidth && print.height === image.naturalHeight;
          const fit = Math.min(print.clientWidth, print.clientHeight * image.naturalWidth / image.naturalHeight);
          const scaledWidth = Math.min(image.naturalWidth, Math.ceil(fit * Math.max(2, devicePixelRatio)));
          canvas.width = print.width;
          canvas.height = print.height;
          const context = canvas.getContext("2d");
          context.imageSmoothingQuality = "high";
          context.drawImage(image, 0, 0, canvas.width, canvas.height);
          const rgba = context.getImageData(0, 0, canvas.width, canvas.height).data;
          const shown = print.getContext("2d").getImageData(0, 0, print.width, print.height).data;
          let top = canvas.height, bottom = 0;
          let mismatches = 0;
          for (let i = 0; i < shown.length; i += 4) {
            if (rgba[i + 3] !== shown[i + 3] || (rgba[i + 3] === 255 &&
              (rgba[i] !== shown[i] || rgba[i + 1] !== shown[i + 1] || rgba[i + 2] !== shown[i + 2])))
              mismatches++;
            if (shown[i + 3] <= 128) continue;
            const row = Math.floor(i / (4 * print.width));
            top = Math.min(top, row);
            bottom = row + 1;
          }
          const k = Math.min(box.width / print.width, box.height / print.height);
          return {
            opacity: getComputedStyle(print).opacity,
            matches: !mismatches,
            natural,
            deviceFit: print.width === scaledWidth &&
              print.height === Math.round(scaledWidth * image.naturalHeight / image.naturalWidth),
            covered: [...parent.querySelectorAll(".rzn-canvas, .rzn-surge.is-skin, .rx-prism-driver")]
              .map((node) => getComputedStyle(node).opacity),
            height: k * (bottom - top),
            sole: box.bottom - assembly.top - k * (canvas.height - bottom),
          };
        });
        const finished = await samplePose();
        assert.ok(finished.deviceFit, "the full-body view is resampled at the actual display resolution");
        assert.equal(finished.opacity, "1");
        assert.ok(finished.matches, "the settled print retains the painting's full alpha and opaque RGB");
        assert.deepEqual(finished.covered, ["0", "0", "0"], "finished art replaces every underlying body and buckle");
        assert.equal(await scale.locator('.lab-stage[data-rider="far-from"] :is(.rx-prism-finish, .rx-prism-growth)').count(), 0);
        assert.ok(rexonance.height > 0 && farFrom.height > 0, "both suits must be painted");
        for (const key of ["height", "sole"]) {
          assert.ok(Math.abs(finished[key] - farFrom[key]) <= 2,
            `painted ${key} at ${viewport.width}×${viewport.height}: ${JSON.stringify({ finished, farFrom })}`);
          assert.ok(
            Math.abs(rexonance[key] - farFrom[key]) <= 2,
            `full-body ${key} must match at ${viewport.width}×${viewport.height}: ${JSON.stringify(figures)}`,
          );
        }
        // Still require full-size pixel equality on the same canvas for
        // inspection and check the same seeks in each optical mode.
        const camera = scale.getByRole("group", { name: "拡大する部位" });
        await camera.getByRole("button", { name: "頭部", exact: true }).click();
        await scale.waitForFunction(() => document.querySelector(".rx-prism-growth")?.width === 1024);
        const closeUp = await samplePose();
        assert.ok(closeUp.natural && closeUp.matches, "the enlarged print keeps every native alpha and opaque RGB value");
        await checkPrismGrowth(pose);
        await camera.getByRole("button", { name: "全身", exact: true }).click();
        await checkPrismGrowth(pose);
      } finally {
        await scale.close();
      }
    }
    console.log("Passed full-body height and sole alignment at both aspect ratios.");

    // No animated engines are running here. Overlap the independent static
    // settling windows in separate contexts.
    async function checkStill(width, mode, rider = "rexonance") {
      const still = await browser.newPage({
        viewport: { width, height: width === 320 ? 740 : 844 },
        reducedMotion: mode === "reduce" ? "reduce" : "no-preference",
      });
      try {
        if (mode === "economy") {
          await still.addInitScript(() => localStorage.setItem("deception-world:render-quality:v1", "lightweight"));
        }
        await still.goto(url + `?rider=${rider}&at=1`);
        const stage = still.locator(`.lab-stage[data-rider="${rider}"][data-fallback]`);
        if (rider === "rexonance") {
          await stage.locator(".rx-prism-finish[data-ready]").waitFor({ state: "visible" });
          assert.equal(await stage.locator(".rx-prism-growth[data-ready]").count(), 0);
        } else {
          const artwork = stage.locator("img.lab-static").first();
          await artwork.waitFor({ state: "visible" });
          await artwork.evaluate((image) => image.decode());
        }
        await still.locator(".zeus-button").first().waitFor({ state: "visible" });
        // Check the settled position, after the stage has switched to its
        // static layout and the floating control has chosen its final side.
        await still.waitForTimeout(2500);
        const layout = await stage.evaluate((root) => {
          const engine = root.querySelector(".lab-engine");
          const frame = engine.getBoundingClientRect();
          const title = root.querySelector("h2").getBoundingClientRect();
          const note = root.querySelector(".lab-stage-status").getBoundingClientRect();
          const zeus = document.querySelector(".zeus-button").getBoundingClientRect();
          const transport = document.querySelector(".lab-controls > .lab-transport").getBoundingClientRect();
          const separate = (rect) => zeus.right <= rect.left || zeus.left >= rect.right ||
            zeus.top >= rect.bottom || zeus.bottom <= rect.top;
          return {
            static: engine.dataset.rznLoad === "static",
            clear: title.bottom <= frame.top && note.height > 0 && note.top >= frame.bottom,
            unobstructed: separate(note) && separate(transport),
            fits: note.left >= 0 && note.right <= innerWidth && document.documentElement.scrollWidth <= innerWidth,
          };
        });
        assert.deepEqual(
          layout,
          { static: true, clear: true, unobstructed: true, fits: true },
          `${rider}, ${width}px, ${mode}`,
        );
      } finally {
        await still.close();
      }
    }
    for (const mode of ["reduce", "economy"]) {
      const checks = [checkStill(320, mode), checkStill(390, mode)];
      if (mode === "economy") checks.push(checkStill(390, mode, "far-from"));
      await Promise.all(checks);
      console.log("Passed full-body clearance at 320 and 390:", mode);
    }
    console.log("Passed full-body clearance under reduced motion and economy.");
  }

  if (transport) {
    const pending = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true });
    let release;
    const gate = new Promise((resolve) => {
      release = resolve;
    });
    try {
      const secondaryImages = /\/[^?]*meta-unitas[^?]*\.(?:webp|avif|png)(?:\?|$)/;
      await pending.route(secondaryImages, async (route) => {
        await gate;
        await route.continue();
      });
      await pending.goto(url + "?rider=illusionculum&compare=meta-unitas&at=" + progress);
      await drawn(pending, 1);
      const play = pending.locator(".lab-transport button").first();
      await play.click();
      const loading = pending.waitForRequest(secondaryImages);
      await pending.setViewportSize({ width: 1024, height: 768 });
      await loading;
      await pending.locator(".lab-side-b .lab-stage-status").waitFor();
      // Headless WebKit keeps its pages visible. Exercise the same document
      // lifecycle signal while the new panel is held at an actual image request.
      await pending.evaluate(() => {
        Object.defineProperty(document, "hidden", { value: true, configurable: true });
        document.dispatchEvent(new Event("visibilitychange"));
      });
      await pending.waitForFunction(
        () => document.querySelector(".lab-transport button").textContent === "再生",
      );
      const pausedAt = await pending.getByRole("slider").inputValue();
      await pending.evaluate(() => {
        delete document.hidden;
        document.dispatchEvent(new Event("visibilitychange"));
      });
      release();
      await pending.waitForFunction(() => !document.querySelector(".lab-transport button").disabled);
      assert.equal(await pending.getByRole("slider").inputValue(), pausedAt);
      assert.equal(await play.textContent(), "再生");
      console.log("Passed pause and exact playhead retention while a second engine loads.");
    } finally {
      release();
    }
  }
} finally {
  await browser.close();
}
