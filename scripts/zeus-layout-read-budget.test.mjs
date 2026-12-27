import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const source = read("src/components/zeus-button.tsx");
const compile = (text) =>
  ts.transpileModule(text, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
const duplicateCheck =
  "if (walked.has(element) || element.parentElement?.closest(selector)) continue;";
const boxCheck = "if (!meetsAny(element.getBoundingClientRect(), zones)) continue;";

// Execute the actual text pass and candidate-selection callback. The reference
// differs only in the former read ordering, not a parallel placement policy.
function runtime(reference = false) {
  let text = source;
  if (reference) {
    const earlier = text.indexOf(duplicateCheck);
    const later = text.indexOf(boxCheck, earlier);
    assert.ok(earlier > 0 && later > earlier, "duplicate rejection precedes the box read");
    text = text.slice(0, earlier) + boxCheck + text.slice(earlier + duplicateCheck.length);
    const second = text.indexOf(boxCheck, earlier + boxCheck.length);
    assert.ok(second > earlier, "the existing layout read is present after duplicate rejection");
    text = text.slice(0, second) + duplicateCheck + text.slice(second + boxCheck.length);
    assert.ok(text.includes(".filter(drawn)"), "undrawn controls are filtered before measurement");
    text = text.replace(".filter(drawn)", "");
  }
  const start = text.indexOf("const avoidCriticalControls = useCallback(");
  const end = text.indexOf("const setVisualCenter = useCallback", start);
  assert.ok(start > 0 && end > start);
  const declarations = text.slice(
    text.indexOf("const ZEUS_AVOID_SELECTOR"),
    text.indexOf("// The stylesheet has no glide"),
  );
  const geometry = {};
  runInNewContext(compile(read("src/lib/zeus-drag.ts")), { exports: geometry });
  const exports = {};
  const fixture = { document: null, window: null };
  class Element {
    constructor(id, rect, { drawn = true, style = {}, selectors = [] } = {}) {
      Object.assign(this, {
        id,
        rect,
        style,
        selectors: new Set(selectors),
        children: [],
        nodes: [],
        parentElement: null,
        reads: 0,
        checks: [],
      });
      this.checkVisibility = (options) => {
        this.checks.push(options);
        return drawn;
      };
    }
    getBoundingClientRect() {
      this.reads++;
      return this.rect;
    }
    closest(selector) {
      return this.selectors.has(selector) ? this : (this.parentElement?.closest(selector) ?? null);
    }
    contains(element) {
      return this.children.some((child) => child === element || child.contains(element));
    }
    append(child) {
      child.parentElement = this;
      this.children.push(child);
      return child;
    }
    word(value, rect = this.rect) {
      this.nodes.push({ nodeValue: value, parentElement: this, rect });
      return this;
    }
  }
  class Button extends Element {}
  const context = {
    exports,
    createContext: () => ({}),
    useCallback: (fn) => fn,
    clampZeusCenter: geometry.clampZeusCenter,
    Element,
    HTMLElement: Element,
    HTMLButtonElement: Button,
    NodeFilter: { SHOW_TEXT: 4 },
    get document() {
      return fixture.document;
    },
    get window() {
      return fixture.window;
    },
  };
  runInNewContext(
    compile(`${declarations}
    exports.words = ZEUS_AVOID_TEXT_SELECTOR;
    exports.display = ZEUS_DISPLAY_TEXT_SELECTOR;
    exports.end = ZEUS_END_TEXT_SELECTOR;
    exports.controls = ZEUS_AVOID_SELECTOR;
    exports.pageText = ZEUS_AVOID_PAGE_TEXT_SELECTOR;
    exports.filtered = (root) => {
      const classes = pageAvoidanceClasses(root);
      return [narrowAvoidance(controlsForPage, classes), narrowAvoidance(textForPage, classes)];
    };
    exports.readText = readAvoidText;
    exports.choose = (context) => {
      const { buttonRef, getViewport, restingSize, readBounds, stepAway, droppedHere } = context;
      // Owner (2026-11-20): the placement reads the button through untuckedRect
      // (a phone scroll's edge tuck must not count as its spot). At rest that is
      // the same single getBoundingClientRect read as before.
      const untuckedRect = (button) => button.getBoundingClientRect();
      ${text.slice(start, end)}
      return avoidCriticalControls(context.preferred);
    };`),
    context,
  );
  return { exports, fixture, Element, Button };
}

const rect = (left, top, width = 80, height = 24) => ({
  left,
  top,
  right: left + width,
  bottom: top + height,
  width,
  height,
});
const plain = (value) => JSON.parse(JSON.stringify(value));

function scene(reference, { pageEnd = false, dialog = false, unsupported = false } = {}) {
  const api = runtime(reference);
  const { exports: policy, fixture, Element, Button } = api;
  const button = new Button("zeus", rect(282, 645, 60, 60));
  const elements = [];
  const item = (id, box, selectors, options = {}) => {
    const element = new Element(id, box, { ...options, selectors });
    if (unsupported) element.checkVisibility = undefined;
    elements.push(element);
    return element;
  };
  const title = item("title", rect(284, 650), [policy.words]).word("TITLE");
  const nested = title.append(
    item("nested-heading", rect(284, 676), [policy.words]).word("NESTED"),
  );
  const both = item("bold-heading", rect(282, 570), [policy.words, policy.display], {
    style: { fontSize: "32px" },
  }).word("BOTH");
  const small = item("small-bold", rect(282, 550), [policy.display]).word("small");
  item("hidden-title", rect(282, 540), [policy.words], { style: { visibility: "hidden" } }).word(
    "hidden",
  );
  item("transparent-title", rect(282, 530), [policy.words], { style: { opacity: "0" } }).word(
    "transparent",
  );
  item("outside", rect(-500, -500), [policy.words]).word("outside");
  const outsideParent = item("outside-parent", rect(-500, -500), [policy.words]);
  const excludedChild = outsideParent.append(
    item("outside-parent-heading", rect(284, 676), [policy.words]).word("excluded"),
  );
  const closedText = item("closed-text", rect(0, 0, 0, 0), [policy.words], { drawn: false }).word(
    "closed",
  );
  const pending = item("auto-before-paint", rect(282, 485), [policy.words]).word("AUTO");
  if (!unsupported)
    pending.checkVisibility = (options) => {
      pending.checks.push(options);
      return options?.contentVisibilityAuto !== true;
    };
  const paragraph = item("paragraph", rect(282, 395), [policy.end]).word("END");
  paragraph.append(item("nested-span", rect(282, 421), [policy.end]).word("SPAN"));
  const hiddenChild = title.append(
    item("closed-child", rect(0, 0, 0, 0), [], { drawn: false }).word("hidden child"),
  );
  const clipped = title.append(
    item("screen-reader", rect(284, 650, 1, 1), []).word("screen reader"),
  );
  const controls = [
    new Button("visible-control", rect(282, 646, 70, 45)),
    new Button("closed-control", rect(0, 0, 0, 0), { drawn: false }),
    new Button("disabled-control", rect(282, 575, 70, 45)),
    new Button("offscreen-control", rect(-500, -500, 70, 45)),
  ];
  controls[2].disabled = true;
  if (unsupported)
    controls.forEach((control) => {
      control.checkVisibility = undefined;
    });
  const all = [...elements, ...controls];
  const query = (selector) =>
    selector === policy.controls
      ? controls
      : elements.filter((element) => element.selectors.has(selector));
  const dialogRoot = { querySelectorAll: query };
  button.closest = (selector) => (dialog && selector === "dialog" ? dialogRoot : null);
  const document = {
    documentElement: {},
    scrollingElement: { scrollTop: pageEnd ? 1156 : 0, scrollHeight: 2000 },
    querySelectorAll: (selector) => {
      assert.equal(dialog, false, "a dialog placement never scans covered document text/controls");
      return query(selector);
    },
    elementFromPoint: () => null,
    createRange() {
      let node;
      return {
        selectNodeContents(next) {
          node = next;
        },
        getClientRects: () => [node.rect],
      };
    },
    createTreeWalker(element) {
      const nodes = (current) => [...current.nodes, ...current.children.flatMap(nodes)];
      const list = nodes(element);
      let index = 0;
      return { nextNode: () => list[index++] ?? null };
    },
  };
  fixture.document = document;
  fixture.window = {
    innerHeight: 844,
    getComputedStyle: (element) => ({
      visibility: "visible",
      opacity: "1",
      pointerEvents: "auto",
      fontSize: "16px",
      position: "static",
      ...element.style,
    }),
  };
  const zones = [rect(265, 360, 120, 400)];
  const words = plain(policy.readText(button, zones, pageEnd));
  const viewport = { width: 390, height: 844, offsetLeft: 0, offsetTop: 0 };
  const preferred = { x: 312, y: 675 };
  const chosen = plain(
    policy.choose({
      buttonRef: { current: button },
      getViewport: () => viewport,
      restingSize: () => ({ width: 60, height: 60 }),
      readBounds: () => ({ minX: 42, maxX: 348, minY: 42, maxY: 802 }),
      stepAway: { current: null },
      droppedHere: { current: false },
      preferred,
    }),
  );
  const expectedWords = [title.rect, nested.rect, both.rect, pending.rect];
  if (pageEnd || dialog) expectedWords.push(paragraph.rect, paragraph.children[0].rect);
  return {
    words,
    expectedWords,
    chosen,
    preferred,
    all,
    nested,
    excludedChild,
    both,
    small,
    closedText,
    pending,
    hiddenChild,
    clipped,
    controls,
  };
}

for (const pageEnd of [false, true]) {
  for (const dialog of [false, true]) {
    test(`identical glyphs and position with fewer reads (end=${pageEnd}, dialog=${dialog})`, () => {
      const previous = scene(true, { pageEnd, dialog });
      const current = scene(false, { pageEnd, dialog });
      assert.deepEqual(current.words, previous.words);
      assert.deepEqual(
        current.words,
        current.expectedWords,
        "the selected glyph boxes also match an independent explicit expectation",
      );
      assert.deepEqual(current.chosen, previous.chosen);
      assert.deepEqual(
        current.chosen,
        { x: 312, y: 763 },
        "same-side steps retain their exact candidate order",
      );
      assert.equal(
        current.controls[0].reads,
        1,
        "candidate selection measures the visible control",
      );
      assert.ok(current.words.length >= 4, "the actual glyph pass remains active");
      assert.notDeepEqual(
        current.chosen,
        current.preferred,
        "the visible control/words still cause a dodge",
      );
      assert.equal(
        current.nested.reads,
        previous.nested.reads - 2,
        "nested heading's two redundant element-box reads are removed, not its glyphs",
      );
      assert.equal(
        current.both.reads,
        previous.both.reads - 2,
        "a heading also matching display text is measured once per pass",
      );
      assert.equal(
        current.excludedChild.reads,
        0,
        "a matching ancestor still excludes its descendant even when the ancestor lies outside all candidates",
      );
      assert.equal(current.controls[1].reads, 0, "undrawn control never needs geometry");
      assert.equal(previous.controls[1].reads, 1);
      assert.equal(current.controls[2].reads, 0, "disabled filter still precedes all geometry");
      const oldReads = previous.all.reduce((count, element) => count + element.reads, 0);
      const newReads = current.all.reduce((count, element) => count + element.reads, 0);
      assert.equal(
        oldReads - newReads,
        pageEnd || dialog ? 9 : 7,
        "each redundant box read is removed in both glyph passes, plus the undrawn control",
      );
      for (const element of current.all)
        assert.ok(
          element.checks.every((options) => options === undefined),
          "checkVisibility remains option-free for pre-paint auto content",
        );
      assert.ok(
        current.words.some((box) => box.top === current.pending.rect.top),
        "visible auto content counts even before its first paint",
      );
    });
  }
}

test("the no-checkVisibility fallback retains all previous glyphs and control behavior", () => {
  const previous = scene(true, { pageEnd: true, unsupported: true });
  const current = scene(false, { pageEnd: true, unsupported: true });
  assert.deepEqual(current.words, previous.words);
  assert.deepEqual(current.chosen, previous.chosen);
  assert.equal(
    current.controls[1].reads,
    1,
    "unsupported browsers retain the old box-based exclusion",
  );
});

test("non-drawn child text and 1px screen-reader text remain excluded", () => {
  const current = scene(false, { pageEnd: true });
  assert.equal(current.closedText.reads, 0);
  assert.equal(current.hiddenChild.reads, 0);
  assert.equal(
    current.clipped.reads,
    2,
    "holder is checked in each of the text and placement passes",
  );
  assert.ok(!current.words.some((box) => box.width === 1));
});

test("dialog body text counts before page end without scanning the covered page", () => {
  const sheet = scene(false, { dialog: true, pageEnd: false });
  const page = scene(false, { dialog: false, pageEnd: false });
  assert.ok(
    sheet.words.some((box) => box.top === 395),
    "the paragraph's actual glyphs count",
  );
  assert.ok(
    sheet.words.some((box) => box.top === 421),
    "its nested inline copy counts once",
  );
  assert.equal(sheet.words.filter((box) => box.top === 421).length, 1);
  assert.equal(
    page.words.some((box) => box.top === 395),
    false,
    "ordinary page prose is unchanged",
  );
});

test("a crowded landscape search uses the gap below the input before covering 検索結果", () => {
  const { exports: policy, fixture, Element, Button } = runtime();
  // Rounded /search geometry at 844×390 after typing "zeus". The map and
  // categories fill the right edge, and the left steps land on the title.
  const row = new Element("row", rect(53, 177, 434, 66), {
    selectors: ['.search-page[data-search-mode="find"] .search-input-row'],
  });
  const controls = [
    row,
    new Button("world", rect(678, 198, 109, 44)),
    new Button("people", rect(714, 148, 73, 44)),
    new Element("map", rect(680, 321, 132, 44)),
  ];
  const bar = new Element("bar", rect(0, 0, 844, 76));
  const button = new Button("ciel", rect(12, 290, 60, 60));
  const title = new Element("heading", rect(32, 326, 90, 32)).word("検索結果");
  const words = [title];
  fixture.document = {
    documentElement: {},
    scrollingElement: { scrollTop: 57, scrollHeight: 1542 },
    elementFromPoint: () => bar,
    querySelectorAll: (s) => (s === policy.controls ? controls : s === policy.words ? words : []),
    createTreeWalker(element) {
      const nodes = [...element.nodes];
      return { nextNode: () => nodes.shift() };
    },
    createRange() {
      let node;
      return {
        selectNodeContents(next) {
          node = next;
        },
        getClientRects: () => [node.rect],
      };
    },
  };
  fixture.window = {
    innerHeight: 390,
    getComputedStyle: (el) => ({ position: el === bar ? "fixed" : "relative" }),
  };
  const home = Object.freeze({ x: 802, y: 320 });
  const fallback = { x: 42, y: 320 };
  function place({ preferred = home, dropped = false, minX = 42, scale = 1 } = {}) {
    fixture.window.visualViewport = { scale };
    return plain(
      policy.choose({
        buttonRef: { current: button },
        getViewport: () => ({ width: 844, height: 390, offsetLeft: 0, offsetTop: 0 }),
        restingSize: () => ({ width: 60, height: 60 }),
        readBounds: () => ({ minX, maxX: 802, minY: 42, maxY: 348 }),
        stepAway: { current: null },
        droppedHere: { current: dropped },
        preferred,
      }),
    );
  }
  assert.deepEqual(place(), { x: 42, y: 285 });
  assert.equal(row.reads, 1, "reuse the measured row");
  assert.deepEqual(place({ minX: 77 }), { x: 77, y: 285 }, "honour the safe area");
  assert.deepEqual(place({ scale: 1.5 }), fallback, "leave pinch zoom alone");
  assert.deepEqual(place({ preferred: fallback, dropped: true }), fallback, "respect a drop");
  const custom = Object.freeze({ x: 520, y: 320 });
  assert.deepEqual(place({ preferred: custom }), custom, "keep a clear saved position");
  row.rect = rect(53, 174, 434, 66);
  assert.deepEqual(place(), { x: 42, y: 282 }, "follow the row as it moves");
  words.push(new Element("label", rect(14, 264, 40, 12)).word("分類"));
  assert.deepEqual(place(), fallback, "never use the extra step over text");
  words.pop();
  row.selectors.clear();
  assert.deepEqual(place(), fallback, "other pages keep their original fallback");
});

test("when the keyboard leaves no free step, search keeps the clear and close targets usable", () => {
  const { exports: policy, fixture, Element, Button } = runtime();
  // 320px wide, 150px visible. The 44px clear button is centred at (270,95).
  const field = new Element("field", rect(25, 65, 270, 60), { selectors: [".quick-search-field"] });
  const close = new Button("close", rect(220, 15, 75, 44));
  const button = new Button("ciel", rect(248, 78, 60, 60));
  const input = field.append(new Element("input", rect(64, 69, 176, 52)));
  const clear = field.append(new Button("clear", rect(248, 73, 44, 44)));
  const words = [];
  const dialog = {
    dataset: { keyboardViewport: "true" },
    querySelectorAll: (selector) => {
      if (selector === policy.words) return words;
      if (!selector.startsWith(policy.controls)) return [];
      return selector.includes(".quick-search-clear") && selector.includes(".quick-search-field input")
        ? [close, field, input, clear]
        : [close, field];
    },
  };
  fixture.document = {
    documentElement: {},
    scrollingElement: { scrollTop: 0, scrollHeight: 2000 },
    createTreeWalker(element) {
      const nodes = [...element.nodes];
      return { nextNode: () => nodes.shift() };
    },
    createRange() {
      let node;
      return {
        selectNodeContents(next) { node = next; },
        getClientRects: () => [node.rect],
      };
    },
  };
  fixture.window = {
    innerHeight: 740,
    getComputedStyle: () => ({ visibility: "visible", pointerEvents: "auto" }),
  };
  function place({
    height = 150, top = 0, search = true, dropped = false, x = 278, y = height - 42,
    width = 320, left = 0, scale = 1, origin = 65, shift = 0,
  } = {}) {
    fixture.window.visualViewport = { scale };
    button.closest = (s) => (s === "dialog" || (search && s === "dialog.quick-search") ? dialog : null);
    field.rect = rect(25, top + origin, 270, 60);
    input.rect = rect(64, top + origin + 4, 176, 52);
    clear.rect = rect(248, top + origin + 8, 44, 44);
    close.rect = rect(220, top + 15 + shift, 75, 44);
    const preferred = Object.freeze({ x, y: top + y });
    return plain(policy.choose({
      buttonRef: { current: button },
      getViewport: () => ({ width, height, offsetLeft: left, offsetTop: top }),
      restingSize: () => ({ width: 60, height: 60 }),
      readBounds: () => ({ minX: left + 42, maxX: left + width - 42, minY: top + 42, maxY: top + height - 42 }),
      stepAway: { current: null },
      droppedHere: { current: dropped },
      preferred,
    }));
  }
  for (const top of [0, 24]) {
    for (const height of [150, 130]) {
      const spot = place({ height, top });
      assert.ok(spot.x + 30 < 248, "clear remains fully exposed");
      assert.ok(spot.x + 30 < close.rect.left, "close remains fully exposed");
      assert.ok(spot.y + 30 < top + 95, "field centre remains clear");
      assert.deepEqual(spot, { x: 42, y: top + 42 }, "within the existing safe insets");
    }
  }
  assert.deepEqual(place({ dropped: true }), { x: 42, y: 42 }, "drops still yield to controls");
  assert.deepEqual(place({ height: 240, x: 120, dropped: true }), { x: 120, y: 198 }, "clear drop stays put");
  assert.deepEqual(place({ height: 240 }), { x: 278, y: 198 }, "ordinary placement stays put");
  assert.deepEqual(place({ search: false }), { x: 278, y: 108 }, "other dialogs retain their fallback");
  assert.equal(field.reads, 8, "the rescue reuses the existing field rectangle");
  assert.deepEqual(place({ height: 200, top: 24 }), { x: 278, y: 182 }, "3px of real clearance is enough");
  assert.deepEqual(place({ height: 197, x: 112, dropped: true }), { x: 112, y: 155 }, "keep an exact-fit drop");
  assert.deepEqual(place({ height: 200, x: 160, y: 100 }), { x: 160, y: 158 }, "use the next clear step before the corner");
  words.push(new Element("heading", rect(130, 146, 60, 24)).word("資料"));
  assert.deepEqual(place({ height: 200, x: 160, y: 100 }), { x: 42, y: 42 }, "skip a step over the heading");
  words.pop();
  assert.deepEqual(place({ height: 168 }), { x: 42, y: 42 }, "keep the leading text clear of a lower rescue");
  assert.deepEqual(place({ height: 150, origin: 20, shift: -45 }), { x: 42, y: 108 }, "scrolling the header out leaves the bottom safer");
  assert.deepEqual(place({ height: 196 }), { x: 42, y: 42 }, "avoid placing over the results heading");
  assert.deepEqual(
    place({ height: 168, origin: 45, shift: -20 }),
    { x: 42, y: 126 },
    "a partly scrolled input keeps its first character clear",
  );
  // A stale keyboard flag can remain until the next animation frame during pinch zoom.
  const zoom = { width: 100, height: 231, left: 220, scale: 3.2, origin: 96, shift: 13 };
  assert.deepEqual(place(zoom), { x: 278, y: 189 }, "pinching to the right must never put the rescue over close");
  delete dialog.dataset.keyboardViewport;
  assert.deepEqual(place({ height: 200 }), { x: 278, y: 158 }, "a full-size dialog keeps the original placement");
  dialog.dataset.shortViewport = "";
  assert.deepEqual(place({ height: 150, origin: 69 }), { x: 42, y: 42 }, "a resized layout also keeps clear exposed");
  assert.deepEqual(place(zoom), { x: 278, y: 189 }, "a short dialog still leaves pinch zoom to the browser");
});

test("Ciel keeps each complete control and text rule when narrowing the current page", () => {
  const { exports: policy, fixture } = runtime();
  const tree = ts.createSourceFile("zeus-button.tsx", source, ts.ScriptTarget.Latest, true);
  const list = (name) => {
    const stmt = tree.statements.filter(ts.isVariableStatement).flatMap((s) => s.declarationList.declarations)
      .find((decl) => decl.name.getText(tree) === name);
    const values = stmt.initializer.expression.expression.elements;
    assert.ok(values.every(ts.isStringLiteral), "a new selector must be covered by this equivalence check");
    return values.map((node) => node.text);
  };
  const groups = [list("ZEUS_AVOID_SELECTOR"), list("ZEUS_AVOID_PAGE_TEXT_SELECTOR")];
  assert.ok(groups[0].includes(".search-section-nav"), "result category links stay tappable");
  assert.ok(groups[1].includes(".ep-hero-specs :is(dt, dd)"), "episode facts must stay clear");
  assert.ok(groups[1].includes(".ep-prose > p"), "the button must clear the lead and later scenes");
  assert.ok(
    groups[1].includes(".ffs-p16-metric > :is(.ffs-p16-values, p)"),
    "the P16 values and change above the benchmark stay clear",
  );
  assert.ok(groups[1].includes(".ffs-p16-table > p"), "the P16 note above the source stays clear");
  assert.ok(groups[1].includes(".ffs-p16-source > p"), "the P16 source below the table stays clear");
  let classes = [];
  let reads = 0;
  const doc = fixture.document = {
    compatMode: "CSS1Compat",
    querySelectorAll(selector) {
      assert.equal(selector, "[class]");
      reads += 1;
      return classes.map((value) => ({ getAttribute: (name) => name === "class" ? value : null }));
    },
  };
  const both = [policy.controls, policy.pageText];
  const all = groups.flatMap((rules) => rules.flatMap((rule) => rule.match(/^\.([\w-]+)/)?.[1] ?? []));
  classes = [all.join("\t"), "", null];
  assert.deepEqual([...policy.filtered(doc)], both, "grouping never cuts internal :is() commas");
  assert.equal(reads, 1, "share one inventory per placement");
  const expected = (present) => groups.map((rules) =>
    rules.filter((rule) => {
      const key = /^\.([\w-]+)(?=\s|$)/.exec(rule)?.[1];
      return !key || present.includes(key);
    }).join(","),
  );
  for (const present of [[], ["wm-node", "wm-detail"], ["ep-hero-specs"], ...Array.from(new Set(all), (name) => [name])]) {
    classes = present.map((name) => "irrelevant\n" + name + "  common");
    assert.deepEqual([...policy.filtered(doc)], expected(present), present.join(","));
  }
  // A dialog may match a selector through the page behind it. Use the full
  // list; the existing lookup itself stays scoped to that dialog.
  assert.deepEqual([...policy.filtered({ querySelectorAll: assert.fail })], both);
  doc.compatMode = "BackCompat";
  assert.deepEqual([...policy.filtered(doc)], both);
});
