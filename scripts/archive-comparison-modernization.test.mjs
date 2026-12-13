import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const comparisonCss = readFileSync(
  new URL("../public/archive-comparison-modern.css", import.meta.url),
  "utf8",
);
const comparisonJs = readFileSync(
  new URL("../public/archive-comparison-modern.js", import.meta.url),
  "utf8",
).replaceAll("\r\n", "\n");
const archives = [
  { file: "saga-form-archive-standalone.html", dir: "archives" },
  { file: "realm-form-archive-standalone.html", dir: "archives" },
  { file: "saga-form-archive-embedded.html", dir: "public" },
  { file: "realm-form-archive-embedded.html", dir: "public" },
];

test("Saga and Realm archives load one shared modern comparison layer", () => {
  for (const archive of archives) {
    const html = readFileSync(
      new URL(`../${archive.dir}/${archive.file}`, import.meta.url),
      "utf8",
    );
    // The spec rows now preserve A/B reading order at every viewport size.
    // Refresh the badge layout and the analyzer together in both documents.
    assert.match(html, /archive-comparison-modern\.css\?v=20261211-badges/);
    assert.ok(html.includes("/archive-comparison-modern.js?v=20261211-readings"), "shared analyzer URL stays stable");
  }
});

test("the comparison keeps two readable iPhone columns with stronger type", () => {
  assert.match(
    comparisonCss,
    /\[id\$="saga-form-compare-ios"\] \.compare-layout \{[\s\S]*?grid-template-columns: repeat\(2, minmax\(0, 1fr\)\) !important/,
  );
  assert.match(
    comparisonCss,
    /\.compare-form-card \.detail-head h3 \{[\s\S]*?font-size: clamp\(1\.08rem,[\s\S]*?font-weight: 900 !important/,
  );
  assert.match(comparisonCss, /@media \(max-width: 390px\)/);
  assert.match(comparisonCss, /font-size: max\(12\.5px, 0\.78rem\) !important/);
  assert.match(comparisonCss, /font-variant-numeric: tabular-nums lining-nums/);
});

function mediaBlock(css, query) {
  const start = css.indexOf(`@media (${query}) {`);
  assert.notEqual(start, -1, `${query} block exists`);
  let depth = 0;
  for (let index = css.indexOf("{", start); index < css.length; index += 1) {
    if (css[index] === "{") depth += 1;
    if (css[index] === "}" && (depth -= 1) === 0) return css.slice(start, index + 1);
  }
  throw new Error(`${query} block is not closed`);
}

test("under 390px the compare cards keep their spec values and Realm headings whole", () => {
  // archive-command.css sets every .spec-value to 18px with this selector; the
  // card rule adds .compare-form-card so it outranks that rule on a phone.
  const commandCss = readFileSync(new URL("../public/archive-command.css", import.meta.url), "utf8");
  const commandSpec =
    "html[data-embedded-archive][data-archive-kind] :is(#saga-forms-performance-v5, #edition-panel-realm #realm--saga-forms-performance-v5)[id]";
  assert.ok(commandCss.includes(`${commandSpec} .spec-value`));
  const cardSpec = /html\[data-embedded-archive\]\[data-archive-kind\]\s+:is\(#saga-forms-performance-v5, #edition-panel-realm #realm--saga-forms-performance-v5\)\[id\]\s+\.compare-form-card\s+\.spec-value \{\s*font-size: (\d+)px !important;/;
  const under390 = mediaBlock(comparisonCss, "max-width: 389px");
  assert.equal(under390.match(cardSpec)?.[1], "15");
  const under360 = mediaBlock(comparisonCss, "max-width: 359px");
  assert.equal(under360.match(cardSpec)?.[1], "14");
  assert.match(under360, /\.compare-form-card\s+\.spec-item \{\s*padding-inline: 9px !important;/);
  assert.match(under360, /\[id\$="saga-form-compare-ios"\] \.compare-side \{\s*padding: 0\.22rem !important;/);
  assert.match(under360, /\[id\$="saga-form-compare-ios"\] \.compare-form-card \{\s*padding: 0\.26rem !important;/);
  assert.match(
    under360,
    /#edition-panel-realm #realm--saga-form-compare-ios \.compare-form-card \.ability-panel h4:not\(\.realm-ability-heading\) \{\s*font-size: 1\.0625rem;/,
  );
  assert.match(
    under360,
    /#edition-panel-realm #realm--saga-form-compare-ios \.compare-form-card \.ability-layout > div \{\s*padding-inline: 0\.5rem;/,
  );
});

test("catalog metrics identify the leading side and respect lower running times", () => {
  assert.match(comparisonJs, /const HIGHER_IS_BETTER/);
  assert.match(comparisonJs, /const LOWER_IS_BETTER = \/\^走力\$\//);
  assert.match(comparisonJs, /\["ジャンプ・100m", \[1, -1\]\]/);
  assert.match(comparisonJs, /dataset\.compareResult = result/);
  assert.match(comparisonJs, /badgeText = \{ lead: "優位", trail: "相手優位", tie: "同値" \}/);
  assert.match(comparisonJs, /root\.dataset\.catalogLeads = `\$\{leadsA\}:\$\{leadsB\}`/);
  assert.match(comparisonCss, /\.spec-item\[data-compare-result="lead"\]/);
  assert.match(comparisonCss, /\.compare-advantage-summary/);
});

function metricComparison(label, left, right) {
  const helpers = comparisonJs.slice(
    comparisonJs.indexOf("  const HIGHER_IS_BETTER"),
    comparisonJs.indexOf("  const activeCard"),
  );
  const context = vm.createContext({});
  vm.runInContext(
    `${helpers}\nthis.compare = (label, a, b) => compareVectors(metricVector(label, a), metricVector(label, b));`,
    context,
  );
  return context.compare(label, left, right);
}

test("mode-dependent and ranged catalog values never turn their first endpoint into a winner", () => {
  assert.equal(
    metricComparison("演算", "3,000TOPS / 200Core ⇄ 60,000TOPS / 300Core", "50,000TOPS / 100Core"),
    null,
  );
  assert.equal(
    metricComparison(
      "マルチ比 P / K / 速 / 演",
      "9.22× / 7.34× / 20.0× / 20.0–400×",
      "8.24× / 5.05× / 1.90× / 333×",
    ),
    null,
  );
});

test("compute floors retain their units and only rank when they prove a strict lead", () => {
  const integral = "50,000TOPS / 100Core（URANUS）";
  const metaUnitas = "50000〜YOPS／∞Core『KHAOS DeuX』";
  const illusionculum = "50000YOPS／∞Core『KHAOS DeuX』";
  assert.equal(metricComparison("演算", integral, metaUnitas), -1);
  assert.equal(metricComparison("演算", metaUnitas, integral), 1);
  assert.equal(metricComparison("演算", illusionculum, metaUnitas), null);
  assert.equal(metricComparison("演算", metaUnitas, "60000〜YOPS／∞Core"), null);
  assert.equal(metricComparison("演算", metaUnitas, "60000YOPS"), null);
  assert.equal(metricComparison("演算2", "50,000TOPS〜 / 200Core", "9,000TOPS"), 1);
  assert.equal(metricComparison("演算", "50,000 / 100Core", integral), null);
  assert.equal(metricComparison("演算", "50,000〜60,000YOPS", illusionculum), null);
});

test("composite comparisons preserve every declared value, including both kick legs", () => {
  assert.equal(
    metricComparison("パンチ・キック", "110t / 右脚260.0t / 左脚360.0t（est.）", "205.6t / 308.9t"),
    null,
  );
  assert.equal(metricComparison("パンチ・キック", "332.2t / 480.5t", "205.6t / 308.9t"), 1);
  assert.equal(metricComparison("ジャンプ・100m", "125.6m / 0.6秒", "42.0m / 8秒"), 1);
  assert.equal(metricComparison("走力", "0.06s/100m", "0.6s/100m"), 1);
  assert.equal(metricComparison("演算", "20,000YOPS / 200Core", "88,888TOPS / 110Core"), 1);
});

test("shared comparison headings include fractional layout and border height", () => {
  const headingSizing = comparisonJs.match(
    / {2}const headA = cardA\.querySelector\("\.detail-head"\);[\s\S]*?(?= {2}const leadA =)/,
  )?.[0];
  assert.ok(headingSizing);
  class Element {
    constructor(scrollHeight, height) {
      this.scrollHeight = scrollHeight;
      this.height = height;
    }
    getBoundingClientRect() {
      return { height: this.height };
    }
  }
  const heights = [];
  const card = (heading) => ({
    querySelector: () => heading,
    style: {
      setProperty(name, value) {
        assert.equal(name, "--compare-head-height");
        heights.push(value);
      },
    },
  });
  vm.runInNewContext(headingSizing, {
    HTMLElement: Element,
    cardA: card(new Element(126, 127.4375)),
    cardB: card(new Element(125, 126)),
  });
  assert.deepEqual(heights, ["128px", "128px"]);
});

test("catalog metric results expose and refresh screen-reader text in the row DOM", () => {
  const helperSource = comparisonJs.match(
    / {2}const clearResults = \(root\) => \{[\s\S]*?\n {2}\};\n\n {2}const decorate = \(row, result, label\) => \{[\s\S]*?\n {2}\};/,
  )?.[0];
  assert.ok(helperSource, "comparison accessibility helpers should remain available");

  const children = [];
  const item = {
    dataset: {},
    attributes: new Map([["aria-label", "既存の行名"]]),
    appendChild(child) {
      children.push(child);
    },
    removeAttribute(name) {
      this.attributes.delete(name);
    },
  };
  const createElement = () => ({
    className: "",
    textContent: "",
    attributes: new Map(),
    setAttribute(name, value) {
      this.attributes.set(name, value);
    },
    remove() {
      this.removed = true;
    },
  });
  const root = {
    querySelectorAll(selector) {
      if (selector === ".spec-item[data-compare-result]") return [item];
      if (selector === ".spec-compare-badge")
        return children.filter((child) => child.className === "spec-compare-badge");
      if (selector === ".compare-result-a11y")
        return children.filter((child) => child.className.includes("compare-result-a11y"));
      return [];
    },
  };
  const context = vm.createContext({ document: { createElement } });
  vm.runInContext(
    `${helperSource}\nthis.clearResults = clearResults; this.decorate = decorate;`,
    context,
  );

  context.decorate({ item, value: "50t" }, "lead", "パンチ力");
  const note = children.find((child) => child.className.includes("compare-result-a11y"));
  assert.equal(note?.textContent, "パンチ力: この形態が比較優位。値 50t");
  assert.equal(note?.attributes.size, 0, "the readable note must not be aria-hidden");
  assert.equal(
    item.attributes.get("aria-label"),
    "既存の行名",
    "existing row semantics stay intact",
  );

  context.clearResults(root);
  assert.equal(note?.removed, true);
  assert.equal(
    item.attributes.get("aria-label"),
    "既存の行名",
    "clearing only removes owned result nodes",
  );
});

test("mobile comparison labels keep an eleven pixel readable minimum", () => {
  assert.match(
    comparisonCss,
    /\.compare-side legend \{[\s\S]*?font-size: max\(11px, 0\.6875rem\) !important/,
  );
  assert.match(
    comparisonCss,
    /\.compare-form-card \.viz-badge \{[\s\S]*?font-size: max\(11px, 0\.6875rem\) !important/,
  );
  assert.match(
    comparisonCss,
    /\.compare-form-card \.spec-item \.text-muted \{[\s\S]*?font-size: max\(11px, 0\.6875rem\) !important/,
  );
  assert.match(comparisonCss, /\.spec-compare-badge \{[\s\S]*?font-size: 11px/);
  assert.match(comparisonCss, /\.compare-advantage-summary span \{[\s\S]*?font-size: 11px/);
  assert.match(comparisonCss, /\.compare-advantage-summary small \{[\s\S]*?font-size: 11px/);
});

test("matching catalog fields stay in the same horizontal row", () => {
  assert.match(
    comparisonCss,
    /\.compare-form-card \.viz-grid \{[\s\S]*?grid-template-columns: minmax\(0, 1fr\) !important/,
  );
  assert.match(comparisonCss, /min-height: var\(--compare-row-height, 5\.15rem\) !important/);
  assert.match(comparisonJs, /const alignSpecRows = \(cardA, cardB\) =>/);
  assert.match(comparisonJs, /createPlaceholder\(label\)/);
  assert.match(comparisonJs, /rowA\.style\.order = order/);
  assert.match(
    comparisonJs,
    /rowB\.style\.setProperty\("--compare-row-height", `\$\{height\}px`\)/,
  );
  assert.match(
    comparisonJs,
    /artwork\.style\.setProperty\("height", `\$\{artworkHeight\}px`, "important"\)/,
  );
  assert.match(comparisonJs, /root\.dataset\.catalogRowsAligned = String\(alignedRows\)/);
  assert.match(comparisonCss, /min-height: var\(--compare-row-height, 5\.05rem\) !important/);
  assert.match(comparisonCss, /min-height: var\(--compare-row-height, 5rem\) !important/);
  assert.match(
    comparisonJs,
    /clearResults\(root\);[\s\S]*?querySelectorAll\("\.compare-spec-placeholder"\)[\s\S]*?const rowsA = rowsByLabel\(cardA\)/,
  );
  assert.match(
    comparisonJs,
    /rowsA\.forEach\([\s\S]*?decorate\([\s\S]*?const alignedRows = alignSpecRows\(cardA, cardB\);/,
  );
  assert.equal(comparisonJs.match(/alignSpecRows\(cardA, cardB\)/g)?.length, 1);
  assert.match(
    comparisonCss,
    /\.compare-form-card \.detail-lead \{[\s\S]*?min-height: var\(--compare-lead-height, auto\) !important/,
  );
  assert.match(comparisonJs, /card\.style\.removeProperty\("--compare-lead-height"\)/);
  assert.match(
    comparisonJs,
    /const leadA = cardA\.querySelector\("\.detail-lead"\)[\s\S]*?Math\.max\([\s\S]*?leadA\.scrollHeight[\s\S]*?leadB\.scrollHeight[\s\S]*?cardA\.style\.setProperty\("--compare-lead-height", `\$\{height\}px`\)[\s\S]*?cardB\.style\.setProperty\("--compare-lead-height", `\$\{height\}px`\)/,
  );
});
