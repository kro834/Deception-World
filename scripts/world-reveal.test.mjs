import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { runInNewContext } from "node:vm";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as jsxRuntime from "react/jsx-runtime";
import ts from "typescript";
import { Fragment, jsx, jsxs } from "../src/lib/phrase-jsx-runtime.js";
import * as phraseUnits from "../src/lib/phrase-units.js";
import { menuGated, withoutMenuGate } from "./helpers/menu-gate.mjs";

const read = async (path) =>
  (await readFile(new URL(`../${path}`, import.meta.url), "utf8")).replaceAll("\r\n", "\n");
const stripComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, "");
const readCss = async () => stripComments(await read("src/styles-world-reveal.css"));

// The reveal's own gate: everything Mirage switches off except rail locks,
// under which the reveal holds still (see the body clip rule). An open dialog
// is html[data-dialog-open] (src/lib/dialog-open-flag.js), not :has().
// Owner 2026-12-17 (O5): the menu's part of the full gate sits on the styled
// element (:not([inert], [inert] *)), no longer on <html>; menuGated() pins it.
const GATE =
  'html:not([data-world-effects="economy"]):not([data-loading]):not([data-dialog-open]) .site-shell.film-edition.mirage-edition';
const flat = (text) =>
  text.replace(/\s+/g, " ").replace(/\(\s+/g, "(").replace(/\s+\)/g, ")").trim();

// Every style rule with the at-rule preludes it sits in, and every keyframe
// block with its stops. The sheet has no nested style rules.
function parse(css) {
  const rules = [];
  const keyframes = {};
  const stack = [];
  let prelude = "";
  let index = 0;
  while (index < css.length) {
    const character = css[index];
    if (character === "{") {
      const head = flat(prelude);
      prelude = "";
      const keyframe = stack.at(-1)?.match(/^@keyframes\s+([\w-]+)/);
      if (head.startsWith("@")) {
        stack.push(head);
        index += 1;
        continue;
      }
      const end = css.indexOf("}", index);
      const body = css.slice(index + 1, end);
      if (keyframe) (keyframes[keyframe[1]] ??= []).push({ stop: head, body });
      else rules.push({ selector: head, body, context: [...stack] });
      index = end + 1;
      continue;
    }
    if (character === "}") {
      stack.pop();
      prelude = "";
    } else if (character === ";") prelude = "";
    else prelude += character;
    index += 1;
  }
  return { rules, keyframes };
}

const splitSelectors = (group) => {
  const parts = [];
  let depth = 0;
  let current = "";
  for (const character of group) {
    if (character === "(") depth += 1;
    if (character === ")") depth -= 1;
    if (character === "," && depth === 0) {
      parts.push(current.trim());
      current = "";
    } else current += character;
  }
  return [...parts, current.trim()];
};

test("the reveal sheet loads on /world after the artwork layer and before Mirage", async () => {
  const route = await read("src/routes/world.tsx");
  assert.match(route, /import worldRevealCssUrl from "@\/styles-world-reveal\.css\?url";/);
  const links = route.slice(route.search(/stylesheetLinks:\s*\[/));
  const order = [
    "href: otherArtworkCssUrl",
    "href: worldRevealCssUrl",
    "href: worldMirageCssUrl",
  ].map((needle) => links.indexOf(needle));
  assert.ok(
    order.every((position) => position > 0),
    String(order),
  );
  assert.deepEqual(
    [...order].sort((a, b) => a - b),
    order,
  );
  for (const path of ["src/lib/world-head.ts", "src/routes/__root.tsx"]) {
    assert.doesNotMatch(await read(path), /styles-world-reveal/, path);
  }
});

test("reveal motion is scroll-linked, gated and bound to named timelines", async () => {
  const css = await readCss();
  const { rules } = parse(css);
  assert.doesNotMatch(css, /\[data-reveal/);
  let animated = 0;
  for (const { selector, body, context } of rules) {
    // Anonymous timelines would bind to the nearest clipping panel. Timing
    // comes from the ranges alone: the only duration is `auto` (fill the
    // range), which the production minifier would otherwise write as 0s.
    assert.doesNotMatch(
      body,
      /view\(|scroll\(|infinite|animation-iteration-count|animation-duration:(?!\s*auto;)|animation-delay/,
      selector,
    );
    const moves =
      /(?:^|;)\s*animation(?:-name)?:(?!\s*none\s*(?:;|$))/.test(body) ||
      /animation-timeline|animation-range|view-timeline/.test(body);
    if (!moves) continue;
    animated += 1;
    assert.ok(
      context.some((prelude) => prelude.startsWith("@supports (animation-timeline: view())")),
      `${selector} is not behind the timeline @supports`,
    );
    assert.ok(
      context.includes("@media (prefers-reduced-motion: no-preference)"),
      `${selector} ignores reduced motion`,
    );
    const timeline = body.match(/animation-timeline:\s*([^;]+)/)?.[1].trim();
    for (const part of splitSelectors(selector)) {
      assert.ok(part.startsWith(GATE) && menuGated(part), `${part} lacks the reveal gate`);
      assert.match(withoutMenuGate(part), /\[data-text-reveal(?:="copy")?\](?: \.tr-c)?$/, part);
    }
    if (timeline) assert.equal(timeline, "--tr", selector);
  }
  // One view timeline per block and one character rule: the finale headline
  // is typed on its own position like the other headings (the pinned stage's
  // contain range started too late on phones and left it blank mid-screen).
  assert.equal(animated, 2, "view timelines, characters");
  // Short landscape screens: a nav jump lands a heading at 83-86% of the
  // viewport, so headings there are lit sooner (variables only).
  const SHORT = "@media (orientation: landscape) and (max-height: 520px)";
  const shortHeadings = rules.filter(({ context }) => context.includes(SHORT));
  assert.equal(shortHeadings.length, 1);
  assert.ok(
    shortHeadings[0].selector.startsWith(GATE) && menuGated(shortHeadings[0].selector),
    shortHeadings[0].selector,
  );
  assert.match(withoutMenuGate(shortHeadings[0].selector), /\[data-text-reveal="heading"\]$/);
  const shortVars = Object.fromEntries(
    [...shortHeadings[0].body.matchAll(/(--tr-(?:from|span|fade)):\s*([\d.]+)svh;/g)].map(
      ([, name, value]) => [name, Number(value)],
    ),
  );
  assert.deepEqual(Object.keys(shortVars).sort(), ["--tr-fade", "--tr-from", "--tr-span"]);
  assert.equal(
    flat(shortHeadings[0].body)
      .replace(/--tr-(?:from|span|fade): [\d.]+svh;/g, "")
      .trim(),
    "",
  );
  const shortLine = shortVars["--tr-from"] + shortVars["--tr-span"] + shortVars["--tr-fade"];
  assert.ok(shortLine <= 12, `short landscape headings lit by ${shortLine}svh`);
  assert.doesNotMatch(css, /--mr-finale/);
  assert.doesNotMatch(css, /finale-section[^{]*\{[^}]*view-timeline/);
  assert.match(css, /view-timeline: --tr block;/);
  // Paused regions (styles-world/21.css) must not freeze scroll-linked ink.
  const playing = rules.filter(({ body }) => /animation-play-state/.test(body));
  assert.equal(playing.length, 1);
  for (const { body } of playing) {
    assert.match(body, /animation-play-state: running !important;/);
  }
});

test("the reveal finishes at 26svh: headings and copy are whole with their top at 74%", async () => {
  const { rules } = parse(await readCss());
  const readVars = (rule) =>
    Object.fromEntries(
      [...rule.body.matchAll(/(--tr-(?:from|span|fade)):\s*([\d.]+)svh;/g)].map(
        ([, name, value]) => [name, Number(value)],
      ),
    );
  const base = rules.find(
    ({ body, context }) =>
      /view-timeline: --tr block;/.test(body) &&
      !context.some((prelude) => prelude.includes("orientation: landscape")),
  );
  assert.ok(base, "the view-timeline rule");
  const heading = readVars(base);
  const copyRule = rules.find(({ selector }) => withoutMenuGate(selector).endsWith('[data-text-reveal="copy"]'));
  assert.ok(copyRule, "the copy rule");
  // Copy inherits --tr-from from the base rule.
  const copy = { ...heading, ...readVars(copyRule) };
  for (const [name, vars] of [
    ["heading", heading],
    ["copy", copy],
  ]) {
    assert.equal(vars["--tr-from"] + vars["--tr-span"] + vars["--tr-fade"], 26, name);
  }
  const design = await read("DESIGN.md");
  assert.match(design, /fully typed when their top reaches 74% of the viewport/);
});

test("rail locks clip <body> on /world so the reveal holds still under them", async () => {
  const css = await readCss();
  const { rules } = parse(css);
  // Overflow clipping only: the wrap rule below is overflow-wrap.
  const clip = rules.filter(({ body }) => /overflow(?!-wrap)/.test(body));
  assert.equal(clip.length, 2);
  // Typed blocks never run past their box (Safari's pretty wrapping of the
  // split spans did on iPhones): greedy wrapping where auto-phrase is missing,
  // and a last-resort break everywhere.
  assert.match(css, /\.site-shell \[data-text-reveal\] \{\s*overflow-wrap: anywhere;/);
  assert.match(
    css,
    /@supports not \(word-break: auto-phrase\) \{\s*\.site-shell \[data-text-reveal\] \{\s*text-wrap-style: auto;/,
  );
  const lockClip = clip.find(({ selector }) => selector.includes("[data-rail-lock]"));
  assert.equal(
    lockClip.selector,
    'html[data-mode="world"][data-rail-lock]:not([data-loading]):not([data-side-menu-open]):not([data-dialog-open]) body:has(.site-shell.film-edition.mirage-edition)',
  );
  assert.equal(flat(lockClip.body), "overflow: clip !important;");
  assert.deepEqual(lockClip.context, []);
  // The finale stage clips without being a scroll container, so the finale
  // headline's view timeline binds to the document (hidden fallback first).
  const stage = clip.find(({ selector }) => withoutMenuGate(selector).endsWith(".finale-sticky"));
  assert.equal(flat(stage.body), "overflow: hidden; overflow: clip;");
  assert.deepEqual(stage.context, []);
  // Other panels are left alone.
  assert.doesNotMatch(css, /\.(?:threat-panel|world-column|rider-detail)\b/);
  // The lock itself is untouched: body is still hidden inline.
  const lock = await read("src/lib/viewport-scroll-lock.js");
  assert.match(lock, /body\.style\.overflow = "hidden";/);
});

test("only colour and the cursor cell are animated, per inline character, and full-contrast modes opt out", async () => {
  const css = await readCss();
  const { rules, keyframes } = parse(css);
  // One animation per character carries the ink and the cursor (2026-10-01:
  // 307 characters at two animations each cost more per scroll frame than
  // the 460 the page was tuned at; one each costs less).
  assert.deepEqual(Object.keys(keyframes).sort(), ["tr-ink"]);
  const properties = (name) =>
    [
      ...new Set(
        keyframes[name].flatMap(({ body }) => [...body.matchAll(/([\w-]+)\s*:/g)].map((m) => m[1])),
      ),
    ].sort();
  // background-image, not background-color: Chromium 142+ (Samsung Internet
  // 30, current Chrome) repaints the page under a background-color animation
  // every scroll frame; the stepped image repaints only the cell it enters.
  assert.deepEqual(properties("tr-ink"), ["background-image", "color"]);
  // Typing: a character is a clear cell until its turn (the rule's base
  // colour; no backwards fill, so the animation is not in effect before its
  // range), a clear cell under the ice cursor from the first offset of its
  // own range (`from`, held by steps(1, end)), then at once its own colour
  // (`inherit`, the parent's; no sheet colours .tr-c itself) with no cursor
  // (`to`, held by the forwards fill). The before phase and the first offset
  // of the range are both progress 0 and must differ (no cursor, cursor):
  // a backwards fill with a lead-in stop left no cursor at all on a range
  // boundary, where a wheel scroll rests; a per-keyframe steps(1, start)
  // stuck to whichever phase Chromium sampled first (2026-10-02). This is
  // what the two-animation version (tr-ink both + tr-caret none) showed.
  assert.deepEqual(
    keyframes["tr-ink"].map(({ stop }) => stop),
    ["from", "to"],
  );
  const [caret, lit] = keyframes["tr-ink"].map(({ body }) => flat(body));
  assert.match(
    caret,
    /^color: transparent; background-image: linear-gradient\((color-mix\(in oklab, var\(--mr-ice, #7ae8ff\) 82%, transparent\)), \1\);$/,
  );
  // The riders heading's letters keep an image of their own; no other does.
  assert.equal(lit, "color: inherit; background-image: var(--tr-typed, none);");
  for (const { body } of rules.filter(({ body }) => /animation:\s*tr-ink/.test(body))) {
    assert.match(body, /color: transparent;\s*background-image: none;\s*animation: tr-ink steps\(1, end\) forwards;/);
    assert.doesNotMatch(body, /tr-caret/);
    assert.match(body, /var\(--tr-d, 0\)/);
  }
  for (const { selector, body } of rules) {
    if (!/\.tr-c(?![\w-])/.test(selector)) continue;
    assert.doesNotMatch(
      body,
      /(?:^|;)\s*(?:display|position|transform|translate|scale|rotate|filter|opacity|text-shadow|will-change)\s*:/,
      selector,
    );
  }
  const optOut = rules.find(({ context }) =>
    context.includes(
      "@media (prefers-contrast: more), (forced-colors: active), (prefers-reduced-transparency: reduce)",
    ),
  );
  assert.ok(optOut);
  // The base colour is transparent under the animation rule, so the opt-out
  // restores the inherited colour with the animation.
  assert.equal(
    flat(optOut.body),
    "animation: none; color: inherit; background-image: var(--tr-typed, none);",
  );
  // The same selectors as the animation rules, later, so they outrank them.
  const animatedSelectors = rules
    .filter(({ body }) => /animation:\s*tr-ink/.test(body))
    .flatMap(({ selector }) => splitSelectors(selector));
  assert.deepEqual(splitSelectors(optOut.selector), animatedSelectors);
  // No other sheet styles the character spans.
  for (const path of ["src/styles-world-mirage.css", "src/styles-motion-edition.css"]) {
    assert.doesNotMatch(await read(path), /\.tr-c\b|data-text-reveal/, path);
  }
});

test("the production CSS keeps each character's range, so the cursor shows", async () => {
  // lightningcss (Vite's CSS minifier) expands the `animation` shorthand into
  // longhands when longhands follow it, and writes `animation-duration: 0s`.
  // Every character then flipped at a zero-length step at the start of its
  // range, and the cursor (fill none) was never drawn in production builds.
  const source = await readCss();
  const { rules } = parse(source);
  const typing = rules.filter(({ body }) => /animation:\s*tr-ink/.test(body));
  assert.ok(typing.length > 0);
  for (const { body } of typing) {
    assert.match(body, /animation: tr-ink steps\(1, end\) forwards;\s*animation-duration: auto;/);
  }
  const { transform } = await import("lightningcss");
  const { code } = transform({
    filename: "styles-world-reveal.css",
    code: Buffer.from(await read("src/styles-world-reveal.css")),
    minify: true,
  });
  const minified = code
    .toString()
    .split("}")
    // Owner 2026-12-17 (O5): the character spans carry the menu gate.
    .filter((part) => /\.tr-c:not\(\[inert\],\[inert\] \*\)\{/.test(part) && /tr-ink/.test(part));
  assert.equal(minified.length, typing.length, "minified typing rules");
  for (const rule of minified) {
    const durations = [...rule.matchAll(/animation-duration:([^;]+)/g)].map((match) => match[1]);
    assert.equal(durations.at(-1), "auto", rule);
  }
});

test("Mirage hands the revealed blocks over instead of stacking a second entrance", async () => {
  const mirage = stripComments(await read("src/styles-world-mirage.css"));
  assert.doesNotMatch(
    mirage,
    /:is\(\.story-heading h2, \.section-title h2, \.records-heading h2\)/,
  );
  assert.doesNotMatch(mirage, /:is\(\.story-copy > p, \.section-title > p\)/);
  // Owner 2026-12-17 (O5): with their menu gate on the elements.
  assert.match(
    mirage,
    /:is\(\.story-copy > \.story-lead-sequel, \.section-title > \.eyebrow\):not\(\[inert\], \[inert\] \*\) \{\s*animation: mr-rise-soft/,
  );
  // The archive title is not revealed, so it keeps its wipe.
  assert.match(mirage, /\.threat-copy\s+h3:not\(\[inert\], \[inert\] \*\) \{\s*animation: mr-wipe/);
  assert.match(mirage, /@keyframes mr-wipe \{/);
});

test("World marks the revealed blocks and keeps every word in its JSX", async () => {
  const source = await read("src/components/world/world-home.tsx");
  assert.match(source, /import \{ RevealText \} from "\.\/reveal-text";/);
  assert.match(source, /import \{ revealLabel \} from "\.\/reveal-label";/);
  assert.doesNotMatch(source, /\bdata-reveal\b/);
  // Headings are module-scope constants: RevealText is memoised, so a
  // WorldHome commit hands it the same element and React skips it.
  const titles = {
    STORY_TITLE: ["救うべき世界は、", "<em>現実</em>にある。"],
    RIDERS_TITLE: ["八人の戦いが交わる。"],
    RECORDS_TITLE: ["戦いの記録を", "辿る。"],
    FINALE_TITLE: ["サーガは、", "まだ終わらない。"],
  };
  const componentStart = source.indexOf("export function WorldHome()");
  for (const [name, words] of Object.entries(titles)) {
    const declaration = source.search(new RegExp(`^const ${name} = `, "m"));
    assert.ok(declaration > 0 && declaration < componentStart, name);
    const value = source.slice(declaration, source.indexOf(";\n", declaration));
    for (const word of words) assert.ok(value.includes(word), `${name}: ${word}`);
    assert.ok(
      source.includes(`data-text-reveal="heading" aria-label={revealLabel(${name})}>\n`),
      name,
    );
    assert.ok(source.includes(`<RevealText>{${name}}</RevealText>`), name);
  }
  const headings = source.match(/data-text-reveal="heading"/g) ?? [];
  assert.equal(headings.length, 4, "story, riders, records and finale headings");
  const copies = source.match(/<p data-text-reveal="copy">\s*<RevealText copy>/g) ?? [];
  assert.equal(copies.length, 4, "source-grounded story copy ×3 and riders copy");
  assert.equal((source.match(/data-text-reveal="copy"/g) ?? []).length, 4);
  for (const literal of [
    // Source-grounded introduction expanded from the owner's 2026-10-06 attachment.
    "荒廃した碧栄で追われる月城悠真の前に、死んだはずのベル・アレインが現れるが、悠真はその手を取れず逃走を続ける。",
    "しかし、共闘してもフリートを攻略できない。",
    "次に一行を狙ったのは六詠第三位のシュザだった。",
    "天守閣で追い詰められた彼らに残された逃げ道は、悠真自身の夢へと続いていた。",
    "主人公、帰還者、二人の管理人、刑事、怪盗、英国支部のエージェント、潜入情報官。",
  ]) {
    assert.ok(source.includes(literal), literal);
  }
  const storyCopy = source.slice(
    source.indexOf('<div className="story-copy">'),
    source.indexOf('<div className="threat-panel"'),
  );
  const introLength = [...storyCopy.matchAll(/<RevealText copy>\s*([\s\S]*?)<\/RevealText>/g)]
    .reduce((length, [, paragraph]) => length + [...paragraph.trim()].length, 0);
  assert.ok(introLength >= 300 && introLength <= 320, `compact introduction: ${introLength}`);
  // Left whole: the blocks a rail changes, the sequel lead (its spans are
  // blocks), the hero, the h1 and the episode titles.
  assert.match(source, /<p className="rider-description">\{rider\.desc\}<\/p>/);
  assert.match(source, /<p>\{item\.body\}<\/p>/);
  assert.match(source, /<h3>\s*\{managerTab === 0 \? \(\s*<>\s*SIX SIGNALS/);
  for (const pattern of [
    /<p className="story-lead story-lead-sequel"[^>]*data-text-reveal/,
    /className="hero-lead"[^>]*data-text-reveal/,
    /<h1\b[^>]*data-text-reveal/,
    /<h4\b[^>]*data-text-reveal/,
    /id="episode-archive-title"[^>]*data-text-reveal/,
    /<RisingWorld[^>]*data-text-reveal|<RevealText[^>]*>\s*<RisingWorld/,
  ]) {
    assert.doesNotMatch(source, pattern);
  }
  assert.match(source, /<p className="story-lead story-lead-sequel">\s*<span>/);
});

test("RevealText is memoised, hydration-stable and readable by screen readers", async () => {
  const strip = (text) => text.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
  const source = strip(await read("src/components/world/reveal-text.tsx"));
  const label = strip(await read("src/components/world/reveal-label.ts"));
  assert.match(source, /export const RevealText = memo\(function RevealText\(/);
  assert.match(label, /export function revealLabel\(/);
  assert.match(source, /import \{ BLANK, revealLabel, splittable \} from "\.\/reveal-label";/);
  // Code points, not ICU: server and browser always split alike.
  assert.doesNotMatch(source, /Segmenter/);
  assert.match(source, /Array\.from\(String\(child\), \(part, key\) =>/);
  assert.match(source, /className="tr-c"/);
  assert.match(source, /"--tr-p": \(index\+\+ \/ Math\.max\(1, total - 1\)\)\.toFixed\(3\)/);
  assert.match(source, /"--tr-d": \(1 \/ Math\.max\(1, total - 1\)\)\.toFixed\(3\)/);
  // Inline host elements are split through; aria-hidden ones are passed on.
  assert.match(label, /new Set\(\["em", "strong", "b", "i", "span", "small", "dw-t", "dw-u"\]\)/);
  assert.match(label, /!\(node as Parent\)\.props\["aria-hidden"\]/);
  const heading = source.slice(source.indexOf("if (!copy)"));
  const headingReturn = heading.slice(0, heading.indexOf(";"));
  assert.doesNotMatch(headingReturn, /aria-hidden|visually-hidden/);
  const copy = heading.slice(heading.indexOf(";"));
  assert.match(copy, /<span className="visually-hidden">\{revealLabel\(children\)\}<\/span>/);
  assert.match(copy, /<span aria-hidden="true">\{split\(children\)\}<\/span>/);
  // No per-character layout: spans stay inline and unstyled.
  assert.doesNotMatch(source + label, /display|inline-block|transform|opacity/);
});

test("the reveal is documented with the Mirage edition", async () => {
  const design = await read("DESIGN.md");
  const mirage = design.indexOf("## Mirage edition (World)");
  const reveal = design.indexOf("### Scroll-lit type", mirage);
  assert.ok(mirage > 0 && reveal > mirage);
  const next = design.indexOf("\n## ", reveal);
  const section = design.slice(reveal, next < 0 ? undefined : next);
  for (const phrase of ["styles-world-reveal.css", "reveal-text.tsx", "verify-world-reveal.mjs"]) {
    assert.ok(section.includes(phrase), phrase);
  }
});

test("STORY types as one terminal: the second paragraph waits for the first caret", async () => {
  const { rules } = parse(await readCss());
  const readVars = (rule) =>
    Object.fromEntries(
      [...rule.body.matchAll(/(--tr-(?:from|span|fade)):\s*([\d.]+)svh;/g)].map(
        ([, name, value]) => [name, Number(value)],
      ),
    );
  const copy = readVars(
    rules.find(({ selector }) => withoutMenuGate(selector).endsWith('[data-text-reveal="copy"]')),
  );
  const second = rules.filter(({ selector }) =>
    withoutMenuGate(selector).endsWith('.story-copy > p[data-text-reveal="copy"] + p[data-text-reveal="copy"]'),
  );
  // Phones, 561-1099px and wider: one rule each, behind the same gate.
  assert.equal(second.length, 3);
  for (const rule of second) {
    assert.ok(rule.selector.startsWith(GATE) && menuGated(rule.selector), rule.selector);
    assert.ok(rule.context.includes("@media (prefers-reduced-motion: no-preference)"));
    const vars = { ...copy, ...readVars(rule) };
    // Still whole with its top at 74%.
    assert.equal(vars["--tr-from"] + vars["--tr-span"] + vars["--tr-fade"], 26, rule.selector);
    // It starts once the first paragraph is typed: its span stays under the
    // shortest measured top-to-top distance of its band (11.5, 6.6 and
    // 8.3svh), so the first caret is gone before the second appears.
    const band = rule.context.find((prelude) => prelude.includes("width")) ?? "phones";
    const floor = band.includes("1099px") ? 6.6 : band.includes("1100px") ? 8.3 : 11.5;
    assert.ok(vars["--tr-span"] * 1.05 < floor, `${band}: span ${vars["--tr-span"]}svh`);
    // Variables only: the characters' own rule does the animating.
    assert.equal(
      flat(rule.body)
        .replace(/--tr-(?:from|span): [\d.]+svh;/g, "")
        .trim(),
      "",
    );
  }
});

test("the riders heading's silver is on its letters, so an untyped letter stays clear", async () => {
  // Painted on the heading (2026-11-28), the silver showed the whole sentence
  // before a letter was typed, and the cursor ran over finished text.
  const { rules } = parse(stripComments(await read("src/styles-ring-world.css")));
  const title = rules.filter(({ selector }) => /#riders > \.section-title h2/.test(selector));
  const of = (end) => title.find(({ selector }) => selector.endsWith(end));
  assert.match(of(" h2").body, /(?:^|;|\s)color: #edf6ff;/);
  for (const { selector, body } of title.filter((rule) => !rule.selector.endsWith(".tr-c")))
    assert.doesNotMatch(body, /(?:^|[;\s])(?:background[\w-]*:|color:\s*transparent)/, selector);
  const silver = flat(of(" h2[data-text-reveal]").body);
  assert.match(
    silver,
    /--tr-typed: linear-gradient\(transparent, transparent\), linear-gradient\(180deg, #ffffff 0%, #edf6ff 42%, #b8d0e8 80%, #e6f2ff 100%\);/,
  );
  assert.match(silver, /-webkit-text-fill-color: transparent;/);
  // The first layer is the cursor's cell, the second the letter.
  assert.equal(
    flat(of(" .tr-c").body),
    "-webkit-background-clip: border-box, text; background-clip: border-box, text;",
  );
  // Without the reveal (reduced motion, economy, an open dialog) the letters stand in silver.
  const still = parse(await readCss()).rules.find(
    ({ selector, context }) =>
      selector === ".site-shell [data-text-reveal] .tr-c" && context.length === 0,
  );
  assert.equal(flat(still.body), "background-image: var(--tr-typed, none);");
});

test("a name the phrase pass wrapped is still read out and typed with its heading", async () => {
  // The site's JSX hands a heading its names inside <dw-t>/<dw-u>
  // (src/lib/phrase-children.js): 「サーガは、」 was left out of both.
  const load = async (path, modules) => {
    const exports = {};
    const { outputText } = ts.transpileModule(await read(path), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
    });
    runInNewContext(outputText, { exports, require: (id) => modules[id] });
    return exports;
  };
  const label = await load("src/components/world/reveal-label.ts", { react: React });
  const { RevealText } = await load("src/components/world/reveal-text.tsx", {
    react: React,
    "react/jsx-runtime": jsxRuntime,
    "@/lib/phrase-units.js": phraseUnits,
    "./reveal-label": label,
  });
  const title = jsxs(Fragment, { children: ["サーガは、", jsx("br", {}), "まだ終わらない。"] });
  const phrased = renderToStaticMarkup(title);
  assert.match(phrased, /<dw-t><dw-u>サーガ<\/dw-u>は、<\/dw-t>/, "the phrase pass wraps the name");
  assert.equal(label.revealLabel(title), "サーガは、 まだ終わらない。");
  const html = renderToStaticMarkup(jsxRuntime.jsx(RevealText, { children: title }));
  const letters = [...html.matchAll(/<span class="tr-c" style="--tr-p:([\d.]+);[^"]*">(.)<\/span>/gu)];
  assert.equal(letters.map(([, , letter]) => letter).join(""), "サーガは、まだ終わらない。");
  const places = letters.map(([, place]) => Number(place));
  assert.deepEqual([places[0], places.at(-1)], [0, 1]);
  assert.deepEqual(places, places.toSorted((a, b) => a - b));
  assert.equal(html.replace(/<[^>]+>/g, ""), "サーガは、まだ終わらない。");
});
