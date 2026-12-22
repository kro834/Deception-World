import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";
import sharp from "sharp";
import * as driverData from "../src/components/ex-saga-driver/ex-saga-driver-data.ts";
import { getMenuPageContext } from "../src/lib/menu-page-context.ts";
import { SITE_PAGE_ENTRIES } from "../src/lib/site-page-registry.ts";
import { discussionPageTarget } from "../src/lib/discussion/registry.ts";

const {
  EX_SAGA_COMPATIBLE_CORES,
  EX_SAGA_CONTEXT_RETENTION,
  EX_SAGA_DRIVER_RELEASE,
  EX_SAGA_DRIVER_STATES,
  EX_SAGA_DRIVER_STATE_ORDER,
  EX_SAGA_EFFORT_TIERS,
  EX_SAGA_EVALUATIONS,
  EX_SAGA_RESEARCH_QUOTES,
  EX_SAGA_SYSTEM_CARD,
} = driverData;

const root = resolve(import.meta.dirname, "..");
const read = (path) => readFileSync(resolve(root, path), "utf8");

test("EX-SD11 data defines the three canonical hardware states, effort tiers, and self-resonance trace", () => {
  assert.deepEqual(EX_SAGA_DRIVER_STATE_ORDER, ["base", "dual-ex", "rexonance"]);
  assert.equal(EX_SAGA_DRIVER_RELEASE.modelId, "EX-SD11");
  assert.equal(EX_SAGA_DRIVER_STATES.base.tabTitle, "素の展開状態");
  assert.equal(EX_SAGA_DRIVER_STATES["dual-ex"].tabTitle, "デュアルエクスコア装填時");
  assert.equal(
    EX_SAGA_DRIVER_STATES.rexonance.tabTitle,
    "デュアルエクスコア＆レクソナンスコア装填時",
  );
  assert.match(EX_SAGA_DRIVER_STATES.rexonance.summary, /《自己共鳴》/);
  assert.match(EX_SAGA_DRIVER_STATES.rexonance.systemCall, /Ultra DEUS/);
  assert.match(EX_SAGA_DRIVER_STATES.rexonance.systemCall, /REXONANCE DEUS/);
  assert.equal(EX_SAGA_EVALUATIONS.length, 4);
  assert.deepEqual(
    EX_SAGA_EFFORT_TIERS.map((tier) => tier.level),
    ["low", "medium", "high", "xhigh", "max"],
  );
  assert.ok(EX_SAGA_RESEARCH_QUOTES.length >= 2);
  assert.match(EX_SAGA_CONTEXT_RETENTION.title, /Cross-Window Fixed-Point Notes/);
  assert.equal(EX_SAGA_COMPATIBLE_CORES.length, 8);
  assert.equal(EX_SAGA_SYSTEM_CARD.containmentHighlight.legacyValue, "48.0%");
  assert.equal(EX_SAGA_SYSTEM_CARD.containmentHighlight.flagshipValue, "0.0%");
  assert.ok(EX_SAGA_SYSTEM_CARD.preparednessRows.length >= 4);
});

test("CORE-02 reports Supreme Ultra's 50-second design limit, not the driver audit threshold", () => {
  const core = EX_SAGA_COMPATIBLE_CORES.find(({ code }) => code === "CORE-02");
  assert.equal(core?.href, "/extreme-saga");
  assert.match(core.summary, /ウルトラの設計上の制限は50秒/);
  assert.doesNotMatch(core.summary, /60秒|六十秒/);
});

test("responsive heading phrases and appendix labels preserve the original copy exactly", () => {
  assert.equal(
    EX_SAGA_DRIVER_RELEASE.title.join(""),
    "Ex-Saga Driver: A disciplined architecture for terminal phase control",
  );
  assert.equal(
    EX_SAGA_DRIVER_RELEASE.jpTitle.join(""),
    "エクスサーガドライバー —『終焉』を境界証明へ変える第11世代起動基盤",
  );
  assert.equal(
    EX_SAGA_SYSTEM_CARD.title.join(""),
    "System Card — Preparedness『Critical』認定と対象外侵食ゼロの証明",
  );
  assert.deepEqual(
    EX_SAGA_EVALUATIONS.map((evaluation) => evaluation.title.join("")),
    [
      "高密度位相干渉下における境界証明・対象分離完遂率",
      "未知の位相法則空間に対する《可能態》探索・収束精度",
      "位相窓 1,000 回飽和後の十九年間・人間的記憶索引保持率",
      "極限『終焉』干渉試行における指定対象外への余波漏出率",
    ],
  );
  assert.deepEqual(
    EX_SAGA_SYSTEM_CARD.appendixRows.map((row) => row.evaluation + row.evaluationGloss),
    [
      "Phase-Boundary 1.0（境界証明・対象分離完遂率）",
      "KHAOS-Branch Tier 4（未知位相法則への初回収束率）",
      "Fixed-Point Recall（1,000窓飽和後の十九年記憶保持率）",
      "Out-of-Target Leakage（極限干渉時の対象外漏出率）",
      "100m Tactical Deliberation（実測戦術収束時間）",
    ],
  );
});

test("/ex-saga-driver is wired into side menu, page registry, and discussion registry", () => {
  const chrome = read("src/components/world/world-chrome.tsx");
  const findSection = chrome.slice(
    chrome.indexOf("<p>FIND A RECORD</p>"),
    chrome.indexOf("<LibraryCurrentButton"),
  );
  assert.match(findSection, /to="\/ex-saga-driver"/);
  assert.ok(SITE_PAGE_ENTRIES.some((entry) => entry.path === "/ex-saga-driver"));
  assert.equal(discussionPageTarget("/ex-saga-driver"), "page:ex-saga-driver");

  const menuCtx = getMenuPageContext("/ex-saga-driver");
  assert.ok(menuCtx, "menu page context exists for /ex-saga-driver");
  const pageSource = read("src/components/ex-saga-driver/ex-saga-driver.tsx");
  for (const [id] of menuCtx.sections) {
    assert.ok(pageSource.includes(`id="${id}"`), `section #${id} exists in component`);
  }
});

function driverFixture() {
  const source = read("src/components/ex-saga-driver/ex-saga-driver.tsx");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
    },
  });
  const exports = {};
  const state = [];
  let slot = 0;
  const tabs = [];
  const panels = [];
  const images = [];
  const plates = [];
  const tools = [];
  const comparisons = [];
  let stage;
  let recovery;
  const jsx = (type, props) => {
    if (props.className === "exd-stage") stage = props;
    if (type === "img") images.push(props);
    if (props["data-exd-plate"]) plates.push(props);
    if (props.className === "exd-tool-btn") tools.push(props);
    if (props.className === "exd-mini-pill") comparisons.push(props);
    if (props.role === "tab") tabs.push(props);
    if (props.role === "tabpanel") panels.push(props);
    return { type, props };
  };
  runInNewContext(outputText, {
    exports,
    require(name) {
      if (name === "./ex-saga-driver-data") return driverData;
      if (name === "@/components/world/use-world-mode") return { useWorldMode() {} };
      if (name === "@/lib/image-recovery")
        return {
          imageRetrySource: (src, attempt) => `${src}?retry=${attempt}`,
          useImageRecovery(ref, selector) {
            recovery = { ref, selector };
          },
        };
      if (name === "react/jsx-runtime") return { jsx, jsxs: jsx };
      if (name === "react")
        return {
          useId: () => "driver",
          useRef: (current) => ({ current }),
          useEffect() {},
          useState(initial) {
            const index = slot++;
            state[index] ??= initial;
            return [state[index], (next) => {
              state[index] = typeof next === "function" ? next(state[index]) : next;
            }];
          },
        };
      return {};
    },
  });
  const render = () => {
    slot = 0;
    tabs.length = 0;
    panels.length = 0;
    images.length = plates.length = tools.length = comparisons.length = 0;
    stage = recovery = undefined;
    exports.ExSagaDriverPage();
    assert.equal(tabs.length, EX_SAGA_DRIVER_STATE_ORDER.length + EX_SAGA_EVALUATIONS.length);
    assert.equal(panels.length, 2);
    assert.equal(new Set(panels.map((panel) => panel.id)).size, 2);
    for (const tab of tabs) {
      const panel = panels.find((item) => item.id === tab["aria-controls"]);
      assert.ok(panel, `${tab.id} controls missing panel ${tab["aria-controls"]}`);
      assert.equal(panel["aria-labelledby"] === tab.id, tab["aria-selected"]);
    }
    return { stage, recovery, images, plates, tools, comparisons };
  };
  return { render, tabs };
}

test("each EX-SD11 tab controls its group's live panel before and after selection", () => {
  const { render, tabs } = driverFixture();
  render();
  const targets = tabs.map((tab) => tab["aria-controls"]);
  for (const index of targets.keys()) {
    tabs[index].onClick();
    render();
    assert.equal(tabs[index]["aria-selected"], true);
    assert.deepEqual(tabs.map((tab) => tab["aria-controls"]), targets);
  }
});

test("each driver preview belongs to its current original and keeps the optical axis", async () => {
  const css = read("src/components/ex-saga-driver/ex-saga-driver-previews.generated.css");
  const plates = [...css.matchAll(/Original SHA-256 ([a-f\d]{64}) \*\/\n\.exd-stage \[data-exd-plate="([\w-]+)"\] \{ background-image: url\("data:image\/webp;base64,([^"]+)"/g)];
  assert.deepEqual(plates.map((entry) => entry[2]), EX_SAGA_DRIVER_STATE_ORDER);
  for (const [, hash, id, encoded] of plates) {
    const bytes = readFileSync(resolve(root, "public" + EX_SAGA_DRIVER_STATES[id].imageSrc));
    assert.equal(createHash("sha256").update(bytes).digest("hex"), hash, id);
    const original = await sharp(bytes).metadata();
    const preview = await sharp(Buffer.from(encoded, "base64")).metadata();
    assert.equal(preview.width, 288);
    assert.equal(preview.height, Math.round(preview.width * original.height / original.width));
    assert.equal(preview.format, "webp");
  }
});

test("only an inspected state requests its full plate while every state has its own preview", () => {
  const { render, tabs } = driverFixture();
  const requested = new Set(["rexonance"]);
  for (const index of [2, 0, 2, 1, 0]) {
    render();
    tabs[index].onClick();
    const { images, plates } = render();
    const selected = EX_SAGA_DRIVER_STATE_ORDER[index];
    requested.add(selected);
    assert.deepEqual(plates.map((p) => p["data-exd-plate"]), EX_SAGA_DRIVER_STATE_ORDER);
    assert.deepEqual(plates.filter((p) => p["data-visible"]).map((p) => p["data-exd-plate"]), [selected]);
    assert.deepEqual(images.map((img) => img.src).sort(),
      [...requested].map((id) => EX_SAGA_DRIVER_STATES[id].imageSrc).sort());
    const current = images.find((img) => img["data-visible"]);
    assert.equal(current.src, EX_SAGA_DRIVER_STATES[selected].imageSrc);
    assert.equal(current.alt, EX_SAGA_DRIVER_STATES[selected].imageAlt);
    assert.ok(images.every((img) => img["data-visible"] || (img.alt === "" && img["aria-hidden"])));
  }
});

test("a delayed or failed plate stays on its preview until the original or its retry is ready", () => {
  const { render } = driverFixture();
  const current = render().images.find((img) => img["data-visible"]);
  const flags = new Set();
  const image = {
    complete: false, naturalWidth: 0,
    toggleAttribute(name, set) { if (set) flags.add(name); else flags.delete(name); },
  };
  current.ref(image);
  assert.ok(flags.has("data-exd-pending"));
  image.complete = true;
  current.onError({ currentTarget: image });
  assert.ok(flags.has("data-exd-pending"));
  image.src = current.src + "?retry=1";
  image.naturalWidth = 1672;
  current.onLoad({ currentTarget: image });
  assert.ok(!flags.has("data-exd-pending"));
  current.ref(null);
});

test("selecting a plate again after both requests failed restores only that original", () => {
  const { render, tabs } = driverFixture();
  const src = EX_SAGA_DRIVER_STATES.rexonance.imageSrc;
  const writes = [];
  const image = {
    complete: true, naturalWidth: 0, src: `${src}?retry=1`,
    getAttribute(name) { return this[name]; },
    setAttribute(name, value) { this[name] = value; writes.push(value); },
  };
  const { stage } = render();
  stage.ref.current = {
    querySelector: (selector) => selector.includes('data-exd-plate="rexonance"') ? image : null,
  };
  tabs[0].onClick();
  assert.deepEqual(writes, [], "hidden failures should wait for selection");
  tabs[2].onClick();
  assert.deepEqual(writes, [src]);
  tabs[2].onClick();
  assert.equal(writes.length, 1, "a regular failure still has its own automatic retry");
  image.src = `${src}?retry=1`;
  image.complete = false;
  tabs[2].onClick();
  image.complete = true;
  image.naturalWidth = 1672;
  tabs[2].onClick();
  assert.equal(writes.length, 1, "do not restart a pending or successful retry");
  image.naturalWidth = 0;
  render().tools[1].onClick();
  const comparison = render();
  comparison.stage.ref.current = {
    querySelector: (selector) => selector.includes(".is-right") ? image : null,
  };
  comparison.comparisons[5].onClick();
  assert.deepEqual(writes, [src, src]);
});

test("EX-SD11 recovers the selected inspection plate and both live comparison images", () => {
  const { render, tabs } = driverFixture();
  const inspect = () => {
    const { stage, recovery, images, tools } = render();
    assert.ok(stage.ref && stage.ref === recovery?.ref, "watch only the hardware stage");
    const visible = images.filter((image) => image["data-visible"]);
    assert.equal(visible.length, 1);
    assert.equal(recovery.selector, `.exd-stage-img[src="${visible[0].src}"]`);
    return tools;
  };
  inspect();
  for (const index of [0, 1, 2, 0]) {
    tabs[index].onClick();
    inspect();
  }
  inspect()[1].onClick();
  for (const choice of [1, 3, 2, 4, 0, 5]) {
    render().comparisons[choice].onClick();
    const { stage, recovery, images, plates } = render();
    assert.equal(recovery.ref, stage.ref);
    assert.equal(recovery.selector, ".exd-split-img");
    assert.equal(plates.length, 2);
    for (const plate of plates)
      assert.equal(plate.children.props.src, EX_SAGA_DRIVER_STATES[plate["data-exd-plate"]].imageSrc);
    assert.equal(images.length, 2);
    const side = choice < 3 ? "is-left" : "is-right";
    const selected = images.find((image) => image.className === `exd-split-img ${side}`);
    assert.equal(selected.src, EX_SAGA_DRIVER_STATES[EX_SAGA_DRIVER_STATE_ORDER[choice % 3]].imageSrc);
  }
  render().tools[0].onClick();
  inspect();
});

test("styles-ex-saga-driver.css honors luxury monograph typography, motion, and performance budgets", () => {
  const css = read("src/styles-ex-saga-driver.css");
  assert.doesNotMatch(css, /\binfinite\b/);
  assert.doesNotMatch(css, /\bbackdrop-filter\b/);
  assert.doesNotMatch(css, /filter:\s*blur/i);
  assert.doesNotMatch(css, /\bwill-change\b/);
  assert.match(css, /--exd-font-serif:/);
  assert.match(css, /@media\s*\(forced-colors:\s*active\)/);
  for (const [, px] of css.matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/g)) {
    assert.ok(Number(px) >= 12, `font-size ${px}px >= 12px`);
  }
});
