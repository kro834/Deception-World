// 言葉の覗き穴 (word portal), batch 1 (owner 2026-12-03: 「案３と案５を実装して」).
// The marked names are derived from the cast roster, the owner's text renders
// byte-identically, and the window's geometry keeps it on screen and reachable.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Fragment, jsx, jsxs } from "react/jsx-runtime";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import { phraseElement } from "../src/lib/phrase-children.js";
import { PROSE_CAP, splitPhraseUnits } from "../src/lib/phrase-units.js";
import { episodeScene } from "../src/components/world/episode-scenes.ts";
import {
  WORLD_CAST_ROSTER,
  WORLD_EPISODE_NOTES,
} from "../src/components/world/world-annex-data.ts";
import {
  WORD_PORTAL_DOSSIER,
  WORD_PORTAL_TERMS,
  wordPortalRouteHash,
} from "../src/lib/word-portal-terms.ts";
import { wordPortalNodes, wordPortalRecord } from "../src/lib/word-portal-text.ts";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

/** First whole-unit mention per episode, in paragraph order. */
const FIXTURE = {
  "01": "月城悠真 1|ベル・アレイン 1|ローア 2|レックス・ロワ 2|リームー 2|無神千桐 3|在原華火 3|紅城真守 3|ジェームズ・スミス 3",
  "02": "ローア 1|リームー 1",
  "03": "リームー 1|シュザ 1|夜明護尊 2|ローア 3|月城悠真 8",
  "04": "ローア 1|夜明護尊 2|シュザ 6|無神千桐 15",
  "05": "シュザ 1|月城悠真 10|ローア 10",
  "06": "月城悠真 3|ローア 12",
  "07": "リームー 10|月城悠真 12|シュザ 13|ローア 13",
  "08-1": "リームー 6|レックス・ロワ 6|ローア 10",
};

test("the marked names are the roster rows filed under a dossier, nothing else", () => {
  const expected = WORLD_CAST_ROSTER.filter(
    (entry) => entry.to && WORD_PORTAL_DOSSIER.test(entry.to),
  );
  assert.deepEqual(
    WORD_PORTAL_TERMS.map((term) => [term.key, term.name, term.to]),
    expected.map((entry) => [entry.id, entry.name, entry.to]),
  );
  assert.equal(WORD_PORTAL_TERMS.length, 13);
  for (const term of WORD_PORTAL_TERMS) {
    assert.match(term.to, /^\/(?:riders|managers|characters)\/[\w-]+$/, term.name);
    assert.doesNotMatch(term.to, /dream-chapter|#|ep\/07/, term.name);
  }
  // アザト has no dossier; no short name or alias is a term.
  assert.ok(!WORD_PORTAL_TERMS.some((term) => term.name === "アザト"));
  for (const short of [
    "悠真",
    "ベル",
    "千桐",
    "華火",
    "真守",
    "ジェームズ",
    "レックス",
    "シエル",
    "ゼウス",
  ]) {
    assert.ok(!WORD_PORTAL_TERMS.some((term) => term.name === short), short);
  }
});

test("each episode record marks the first whole-unit mention of each name", () => {
  assert.deepEqual(
    WORLD_EPISODE_NOTES.map((episode) => episode.no),
    Object.keys(FIXTURE),
    "every published episode has an independently pinned fixture",
  );
  let total = 0;
  for (const episode of WORLD_EPISODE_NOTES) {
    const marks = [];
    // Batch 2 adds places and terms to the same records (R1): the people's own
    // marks are unchanged.
    wordPortalRecord(episode.synopsis).forEach((parts, index) =>
      parts.marks.forEach(
        (term) => term?.kind === "person" && marks.push(`${term.name} ${index + 1}`),
      ),
    );
    assert.equal(marks.join("|"), FIXTURE[episode.no], `EP.${episode.no}`);
    total += marks.length;
  }
  assert.equal(total, 32);
  // Cached per record: the same paragraphs array gives the same parts.
  const first = WORLD_EPISODE_NOTES[0].synopsis;
  assert.equal(wordPortalRecord(first), wordPortalRecord(first));
});

const stubTerm = (term, unit, index) =>
  jsx(
    "a",
    { className: "wp-term", "data-wp-term": term.key, children: jsx("dw-u", { children: unit }) },
    index,
  );
const unwrap = (html) =>
  html.replace(/<a class="wp-term" data-wp-term="[^"]+">(<dw-u>[^<]*<\/dw-u>)<\/a>/g, "$1");
const plain = (html) => html.replace(/<[^>]+>/g, "");

test("the owner's words render byte-identically, units and all", () => {
  let checked = 0;
  for (const episode of WORLD_EPISODE_NOTES) {
    const record = wordPortalRecord(episode.synopsis);
    episode.synopsis.forEach((paragraph, index) => {
      for (const className of ["wa-prose", "ep-lead", undefined]) {
        const before = renderToStaticMarkup(
          phraseElement(jsx, "p", { className, children: paragraph }),
        );
        const after = renderToStaticMarkup(
          phraseElement(jsx, "p", {
            className,
            children: wordPortalNodes(record[index], stubTerm),
          }),
        );
        assert.equal(unwrap(after), before, `EP.${episode.no} ¶${index + 1}`);
        assert.equal(plain(after), plain(before));
        assert.equal(
          plain(after)
            .replace(/&amp;/g, "&")
            .replace(/&quot;/g, '"')
            .replace(/&#x27;/g, "'"),
          paragraph.replace(/&(?!amp;)/g, "&"),
        );
      }
      checked += 1;
    });
  }
  assert.ok(checked > 60, `${checked} paragraphs`);
});

test("only whole units are marked; a name inside a larger unit is left alone", () => {
  const ep05 = WORLD_EPISODE_NOTES.find((episode) => episode.no === "05");
  const units = ep05.synopsis.flatMap((paragraph) =>
    (splitPhraseUnits(paragraph, PROSE_CAP) ?? []).filter((_, i) => i % 2),
  );
  assert.ok(units.includes("『月城悠真』"), "EP.05 quotes the name inside brackets");
  for (const episode of WORLD_EPISODE_NOTES)
    for (const parts of wordPortalRecord(episode.synopsis))
      parts.marks.forEach((term, index) => term && assert.equal(parts.units[index], term.name));
});

test("the surfaces render through WordPortalText without moving a pin", () => {
  // Render the feature page's real story function to check the output of all
  // three branches with the published records, independent of the route shell.
  const path = "src/components/world/episode-page.tsx";
  const source = ts.createSourceFile(
    path,
    read(path),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const storyOpening = source.statements.find(
    (node) =>
      ts.isVariableStatement(node) &&
      node.declarationList.declarations.some(
        (item) => item.name.getText(source) === "STORY_OPENING",
      ),
  );
  const episodeStory = source.statements.find(
    (node) => ts.isFunctionDeclaration(node) && node.name?.text === "EpisodeStory",
  );
  assert.ok(storyOpening && episodeStory);
  const { outputText } = ts.transpileModule(
    `${storyOpening.getText(source)}\n${episodeStory.getText(source)}\nexports.EpisodeStory = EpisodeStory;`,
    { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } },
  );
  const exports = {};
  const renderWords = ({ parts }) => wordPortalNodes(parts, stubTerm);
  const from = { label: "場面表示の試験" };
  const renderedParts = [];
  runInNewContext(outputText, {
    exports,
    require(name) {
      assert.equal(name, "react/jsx-runtime");
      return { Fragment, jsx, jsxs };
    },
    Fragment,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
    episodeScene,
    wordPortalRecord,
    useRouterState: ({ select }) => select({ location: { hash: "", state: {} } }),
    useElementScrollRestoration: () => undefined,
    episodePagePath: (no) => `/world/ep/${no}`,
    EpisodeSceneIndex: () => null,
    EpisodeSceneReferences: ({ scene }) => jsx("span", { "data-linked-scene": scene.id }),
    UiVectorIcon: () => null,
    EARLY_EPISODE_SCENE_LINK_SCRIPT: "",
    WordPortalText(props) {
      assert.equal(props.from, from, "scene must preserve the portal's originating record");
      renderedParts.push(props.parts);
      return renderWords(props);
    },
  });

  let checkedFold = false;
  for (const episode of WORLD_EPISODE_NOTES) {
    renderedParts.length = 0;
    const parts = wordPortalRecord(episode.synopsis);
    const markup = renderToStaticMarkup(
      jsx(exports.EpisodeStory, {
        no: episode.no,
        paragraphs: episode.synopsis,
        from,
        initiallyOpen: false,
      }),
    );
    const paragraphs = [
      ...markup.matchAll(
        /<p(?: class="(ep-lead)")? id="(ep-scene-\d+)" tabindex="-1">([\s\S]*?)<\/p><span data-linked-scene="([^"]+)"><\/span>/g,
      ),
    ];
    assert.equal(paragraphs.length, episode.synopsis.length, `EP.${episode.no}`);
    assert.deepEqual(renderedParts, parts, `EP.${episode.no}: paragraph order`);
    for (const [index, [, lead, id, html, pin]] of paragraphs.entries()) {
      const label = `EP.${episode.no} ¶${index + 1}`;
      assert.equal(lead, index === 0 ? "ep-lead" : undefined, label);
      assert.equal(id, `ep-scene-${String(index + 1).padStart(2, "0")}`, label);
      assert.equal(pin, id, label);
      assert.equal(
        html,
        renderToStaticMarkup(jsx(Fragment, { children: renderWords({ parts: parts[index] }) })),
        label,
      );
    }
    if (paragraphs.length > 3) {
      const fold = markup.indexOf('<details class="ep-story-more">');
      assert.ok(
        paragraphs[2].index < fold && fold < paragraphs[3].index,
        `EP.${episode.no}: folded scenes`,
      );
      checkedFold = true;
    }
  }
  assert.ok(checkedFold, "at least one actual World episode exercises the fold");

  const annex = read("src/components/world/world-annex.tsx");
  assert.match(annex, /const portal = wordPortalRecord\(episode\.synopsis\);/);
  assert.match(annex, /<WordPortalText parts=\{portal\[index\]\} from=\{from\} \/>/);
  // The <p> keeps its attributes; only its child changed.
  assert.match(
    annex,
    /<p\s+key=\{paragraph\}\s+id=\{worldEpisodeEventId\(episode\.no, index\)\}\s+className="wa-prose"\s+tabIndex=\{-1\}\s+>\s+<WordPortalText/,
  );
  assert.doesNotMatch(read("src/components/world/world-home.tsx"), /WordPortal/);
});

test("the dossiers' code reaches the portal only by dynamic import", () => {
  const files = [
    "src/components/world/world-annex.tsx",
    "src/components/world/episode-page.tsx",
    "src/routes/__root.tsx",
    ...readdirSync(new URL("../src/components/portal/", import.meta.url)).map(
      (name) => `src/components/portal/${name}`,
    ),
    ...readdirSync(new URL("../src/lib/", import.meta.url))
      .filter((name) => name.startsWith("word-portal"))
      .map((name) => `src/lib/${name}`),
  ];
  for (const file of files) {
    const source = read(file);
    assert.doesNotMatch(
      source,
      /^import[^;]*from\s+"[^"]*(?:rider-page|manager-stub|search-data)[^"]*";/m,
      file,
    );
  }
  const root = read("src/routes/__root.tsx");
  assert.match(root, /import \{ WordPortalGate \} from "@\/components\/portal\/word-portal-gate";/);
  assert.match(root, /<QuickSearchHost \/>\n\s+<WordPortalGate \/>/);
  // The sheet is never a root head link (startup-styles-budget).
  assert.doesNotMatch(root, /styles-word-portal/);
  const sheet = read("src/styles-word-portal.css");
  assert.doesNotMatch(sheet, /backdrop-filter|:has\(|animation-timeline|scroll-timeline/);
});

test("a partner's window holds the call back: the records tell it later than the name", () => {
  // 千桐's call names レディック, told of him in EP.04; his name is marked from
  // EP.01 on. The dossier keeps the call; the window waits for the owner.
  const heads = read("src/components/portal/word-portal-heads.ts");
  assert.doesNotMatch(heads, /partner\.call/);
  assert.match(heads, /tag: partner\.tag,[\s\S]{0,400}?\n\s+quotes: \[\],/);
});

test("in the corner the way back dims over the zeus button's words, by the zeus button's amount", async () => {
  const { WORD_PORTAL_PROSE_SELECTOR } = await import("../src/lib/word-portal-return.ts");
  const zeus = read("src/components/zeus-button.tsx");
  const ring = read("src/lib/word-portal-return.ts");
  assert.equal(
    WORD_PORTAL_PROSE_SELECTOR,
    /const ZEUS_PROSE_SELECTOR =\s*"([^"]+)";/.exec(zeus)?.[1],
    "the words that count",
  );
  const skipped = /prose\.closest\("([^"]+)"\)/.exec(zeus)?.[1];
  assert.ok(skipped && ring.includes(`prose.closest("${skipped}")`), "the words that do not");
  const dim = (sheet, control) =>
    new RegExp(`\\.${control}\\[data-over-text="true"\\][^{]*\\{\\s*opacity: ([\\d.]+);`).exec(
      sheet,
    )?.[1];
  const amount = dim(read("src/styles-chrome-elevation.css"), "zeus-button");
  assert.ok(amount, "the zeus button's rule");
  assert.equal(dim(read("src/styles-word-portal.css"), "wp-return"), amount);
  // Set only in the corner, and read at rest: no frame loop in the reader.
  const host = read("src/components/portal/word-portal-host.tsx");
  assert.match(host, /data-over-text=\{overWords && seat === null \? "true" : undefined\}/);
  const reader = host.slice(
    host.indexOf("const el = shown && seat === null"),
    host.indexOf("if (!shown || seat === undefined)"),
  );
  assert.ok(reader.includes("wordPortalOverWords(el)"));
  assert.doesNotMatch(reader, /requestAnimationFrame|setInterval/);
  // A tab switch inside the record (a /world register's rail) brings words
  // under it with no scroll: read once they land, as for the orbit's part.
  assert.match(
    reader,
    /const tabbed = new MutationObserver\(folded\);\s*if \(main\)\s*tabbed\.observe\(main, \{ subtree: true, attributes: true, attributeFilter: \["aria-selected"\] \}\);/,
  );
  assert.match(reader, /tabbed\.disconnect\(\);/);
});

test("the way back steps through history only over the entries the router numbered", () => {
  // A link inside the archive's frame adds a history entry the router does
  // not number; a step back would be spent on it (follow-up 2026-12-04).
  const host = read("src/components/portal/word-portal-host.tsx");
  assert.match(
    host,
    /arriving\.arrivalIndex = wordPortalHistoryIndex\(\);\s*arriving\.arrivalLength = window\.history\.length;/,
  );
  const take = host.slice(
    host.indexOf("const takeReturn"),
    host.indexOf("// The shown head arrived"),
  );
  assert.match(
    take,
    /record\.arrivalLength === null \|\|[\s\S]*?window\.history\.length - record\.arrivalLength === index - record\.arrivalIndex\)/,
  );
  assert.match(
    take,
    /if \(\s*counted &&[\s\S]*?router\.history\.go\(record\.sourceIndex - index\);/,
  );
  // Otherwise the record's own way back; no timer, no page named.
  assert.match(
    take,
    /void goRef\.current\(\{\s*to: record\.sourcePath,\s*hash: record\.anchor \?\? undefined,/,
  );
  assert.doesNotMatch(take, /setTimeout|requestAnimationFrame|form-archive/);
  assert.match(read("src/lib/word-portal-return.ts"), /arrivalIndex: null,\s*arrivalLength: null,/);
});

test("on the form archive the corner ring dims over the frame and keeps off what the frame reports", async () => {
  const {
    WORD_PORTAL_ARCHIVE_FRAME,
    WORD_PORTAL_FRAME_AVOID,
    WORD_PORTAL_FRAME_AVOID_REQUEST,
    wordPortalFrameReport,
    wordPortalLowestClear,
  } = await import("../src/lib/word-portal-return.ts");
  const zeus = read("src/components/zeus-button.tsx");
  const bridge = read("public/archive-zeus-bridge.js");
  const ring = read("src/lib/word-portal-return.ts");
  // The zeus button's message, read the way it reads it (that module is the
  // button's own chunk, so the reader is not imported from it).
  assert.equal(WORD_PORTAL_FRAME_AVOID, /const FRAME_AVOID_MESSAGE = "([^"]+)";/.exec(zeus)?.[1]);
  assert.match(
    ring,
    new RegExp(`const FRAME_AVOID_MAX = ${/const FRAME_AVOID_MAX = (\d+);/.exec(zeus)?.[1]};`),
  );
  assert.ok(
    bridge.includes(`event.data?.type === "${WORD_PORTAL_FRAME_AVOID_REQUEST}"`),
    "the frame answers when asked",
  );
  assert.equal(WORD_PORTAL_ARCHIVE_FRAME, "main.form-archive-page > iframe");
  assert.match(
    read("src/routes/form-archive.tsx"),
    /<main\n\s+className="form-archive-page[\s\S]*?<iframe\n/,
  );
  // Over the frame the ring counts as over words.
  assert.match(ring, /if \(element\.matches\(WORD_PORTAL_ARCHIVE_FRAME\)\) return true;/);
  // Reports are validated: another message is none; bad boxes are dropped.
  assert.equal(wordPortalFrameReport({ type: "other", words: [[0, 0, 1, 1]] }), null);
  assert.equal(wordPortalFrameReport(null), null);
  assert.deepEqual(
    wordPortalFrameReport({
      type: WORD_PORTAL_FRAME_AVOID,
      words: [
        [1, 2, 3, 4],
        [1, 2, 3],
        [1, 2, Infinity, 4],
        ["1", 2, 3, 4],
      ],
      controls: [[5, 6, 7, 8]],
    }),
    [
      { left: 1, top: 2, right: 3, bottom: 4 },
      { left: 5, top: 6, right: 7, bottom: 8 },
    ],
  );
  // The lowest clear spot above the corner, along its edge, never above the floor.
  const box = (left, top, right, bottom) => ({ left, top, right, bottom });
  // A 56 px ring at x 12, y 740 (375×812), the toolbar's foot at 64 (+8).
  const at = (avoid) => wordPortalLowestClear(12, 740, 56, 56, 72, avoid);
  assert.equal(at([]), 740, "a clear corner keeps the corner");
  assert.equal(at([box(200, 700, 300, 800)]), 740, "a box off its edge does not move it");
  assert.equal(
    at([box(46, 768, 100, 784)]),
    768 - 8 - 56,
    "a label under it: just above, 8 px clear",
  );
  assert.equal(
    at([box(46, 768, 100, 784), box(27, 640, 300, 730)]),
    640 - 8 - 56,
    "and above the next box when the first spot meets it",
  );
  assert.equal(at([box(0, 60, 375, 800)]), null, "no clear spot: none (the corner)");
  assert.equal(at([box(46, 768, 100, 784), box(0, 60, 375, 700)]), null, "never above the floor");
  // The host reads it at rest: no frame loop, and nothing left behind.
  const host = read("src/components/portal/word-portal-host.tsx");
  const reader = host.slice(
    host.indexOf("let asked = false;"),
    host.indexOf("// In the corner the ring can rest over the record's words"),
  );
  assert.match(reader, /event\.source !== frame\.contentWindow/);
  assert.match(reader, /window\.removeEventListener\("message", onReport\);/);
  assert.match(reader, /window\.removeEventListener\("resize", ask\);/);
  assert.doesNotMatch(reader, /requestAnimationFrame|setInterval/);
  // One more request once the archive's dock has slid in (fix A, 12-04): a
  // single one-shot timer, replaced by the next report and cleared with the
  // ring, set only after a report that moved the ring or the words, never by
  // the answer to the ring's own request (no loop).
  assert.equal(reader.match(/window\.setTimeout\(/g)?.length, 1);
  assert.match(reader, /const answer = asked;\s*asked = false;\s*window\.clearTimeout\(settle\);/);
  assert.match(reader, /if \(changed && !answer\)\s*settle = window\.setTimeout\(/);
  assert.match(reader, /return \(\) => \{\s*window\.clearTimeout\(settle\);/);
  assert.match(reader, /const ask = \(\) => \{\s*asked = true;/);
  // Its delay is the dock's own entrance (320 ms in both archives) and a margin.
  assert.match(host, /const FRAME_DOCK_SETTLED_MS = 320 \+ 80;/);
  for (const [kind, script] of [
    ["saga", "public/saga-form-archive-embedded.html"],
    ["realm", "public/realm-archive-motion.js"],
  ]) {
    const html = read(`public/${kind}-form-archive-embedded.html`);
    assert.match(
      html,
      /\.mobile-dock \{[^}]*transition: opacity 240ms ease, transform 320ms var\(--ease-out\)/,
      kind,
    );
    assert.match(read(script), /root\.classList\.toggle\('dock-ready', !visible\)/, kind);
  }
  // It moves by transform only (the corner's own place is kept).
  assert.match(host, /\? \{ translate: `0 \$\{-lift\}px` \}/);
});

import {
  choosePlace,
  clipSize,
  commitSize,
  deskStart,
  frameAt,
  isReady,
  innerScale,
  KEY_L,
  L0,
  LMAX,
  newFrame,
  outerRadius,
  PLATE_AIR,
  PLATE_GROW,
  plateCount,
  plateFit,
  plateFits,
  plateRoom,
  pull,
  targetSize,
  TEXT_INSET,
  touchRange,
  VINSET,
} from "../src/lib/word-portal-geometry.ts";

const VIEWPORTS = [
  [320, 568],
  [375, 667],
  [390, 844],
  [844, 390],
  [768, 1024],
  [1024, 768],
  [1180, 820],
  [1440, 900],
];
const termsAt = (W, H) => {
  const out = [];
  for (const y of [70, 90, H * 0.3, H * 0.5, H * 0.62, H - 120, H - 50])
    for (const [x, w] of [
      [16, 64],
      [W / 2 - 50, 100],
      [W - 16 - 120, 120],
    ])
      out.push({ left: x, top: y - 11, width: w, height: 22 });
  return out;
};
const CHIP_W_PAD = 26;
const CHIP_H = 32;
const inside = (f, W, H, label) => {
  assert.ok(
    f.cy - f.d / 2 >= 11.5 && f.cy + f.d / 2 <= H - 11.5,
    `${label}: window y ${f.cy - f.d / 2}..${f.cy + f.d / 2} of ${H}`,
  );
  assert.ok(
    f.cx - f.d / 2 >= 0 && f.cx + f.d / 2 <= W,
    `${label}: window x ${f.cx - f.d / 2}..${f.cx + f.d / 2} of ${W}`,
  );
};
const clear = (f, chipW, label) => {
  // The lifted name sits on the window's near edge, never inside the hole.
  assert.ok(
    Math.hypot(f.chipX - f.cx, f.chipY - f.cy) >= f.d / 2 - 1,
    `${label}: the window covers the name`,
  );
};

test("touch: every viewport and every place reaches the commit size inside the screen", () => {
  for (const [W, H] of VIEWPORTS) {
    const { commit, dMax } = touchRange(W, H);
    assert.ok(dMax > commit, `${W}x${H}: reach ${dMax} > commit ${commit}`);
    assert.ok(clipSize("touch", W, H) >= dMax * 1.21, "clip holds the overshoot");
    for (const term of termsAt(W, H)) {
      const chipW = term.width + CHIP_W_PAD;
      const place = choosePlace(term, W, H, "touch");
      const label = `${W}x${H} ${place} @${Math.round(term.left)},${Math.round(term.top)}`;
      const px = term.left + term.width / 2;
      const py = term.top + term.height / 2;
      // Open: the press itself, bloom settled.
      const open = frameAt(
        newFrame(),
        place,
        targetSize("touch", place, L0, 0, term, W, H),
        L0,
        1,
        1,
        term,
        chipW,
        CHIP_H,
        W,
        H,
      );
      inside(open, W, H, `${label} open`);
      clear(open, chipW, `${label} open`);
      // Some in-screen finger position reaches the commit size.
      let reached = null;
      for (let step = 0; step <= 400 && !reached; step += 4) {
        const [fx, fy] =
          place === "up"
            ? [px, py - step]
            : place === "down"
              ? [px, py + step]
              : place === "right"
                ? [px + step, py]
                : [px - step, py];
        if (fx < 0 || fx > W || fy < 0 || fy > H) break;
        const L = pull(place, px, py, fx, fy);
        const target = targetSize("touch", place, L, 0, term, W, H);
        if (isReady(target, "touch", W, H))
          reached = frameAt(newFrame(), place, target, L, 1, 1, term, chipW, CHIP_H, W, H);
      }
      assert.ok(reached, `${label}: commit ${Math.round(commit)} never reached`);
      inside(reached, W, H, `${label} commit`);
      clear(reached, chipW, `${label} commit`);
      assert.ok(
        reached.chipX - chipW / 2 >= 0 && reached.chipX + chipW / 2 <= W,
        `${label}: name off screen`,
      );
    }
  }
});

test("phones open above or below the line; a name near the top opens below", () => {
  for (const [W, H] of [
    [320, 568],
    [375, 667],
    [390, 844],
  ]) {
    for (const term of termsAt(W, H))
      assert.ok(
        ["up", "down"].includes(choosePlace(term, W, H, "touch")),
        "never beside on a phone",
      );
    assert.equal(choosePlace({ left: 40, top: 79, width: 80, height: 22 }, W, H, "touch"), "down");
    assert.equal(
      choosePlace({ left: 40, top: H - 80, width: 80, height: 22 }, W, H, "touch"),
      "up",
    );
  }
  // Phones held upright: two thirds of the width.
  assert.equal(Math.round(commitSize(390, 844)), 260);
  assert.equal(Math.round(commitSize(375, 667)), 250);
  assert.equal(Math.round(commitSize(320, 568)), 213);
});

test("desktop and keyboard: the window opens beside the line, clear of the name, and the wheel reaches commit", () => {
  for (const [W, H] of [
    [1024, 768],
    [1180, 820],
    [1440, 900],
  ]) {
    for (const term of termsAt(W, H)) {
      const chipW = term.width + CHIP_W_PAD;
      const place = choosePlace(term, W, H, "desk");
      const label = `${W}x${H} ${place} @${Math.round(term.left)},${Math.round(term.top)}`;
      const open = frameAt(newFrame(), place, deskStart(W, H), 0, 1, 1, term, chipW, CHIP_H, W, H);
      inside(open, W, H, `${label} open`);
      clear(open, chipW, `${label} open`);
      const commit = frameAt(
        newFrame(),
        place,
        targetSize("desk", place, 0, 1e4, term, W, H),
        0,
        1,
        1,
        term,
        chipW,
        CHIP_H,
        W,
        H,
      );
      assert.ok(isReady(commit.target, "desk", W, H), label);
      inside(commit, W, H, `${label} commit`);
    }
  }
  // The keyboard below 900 px wide: a fixed pull above or below the line.
  for (const [W, H] of [
    [320, 568],
    [390, 844],
    [768, 1024],
  ]) {
    for (const term of termsAt(W, H)) {
      const place = choosePlace(term, W, H, "key");
      const f = frameAt(
        newFrame(),
        place,
        targetSize("key", place, KEY_L, 0, term, W, H),
        KEY_L,
        1,
        1,
        term,
        term.width + CHIP_W_PAD,
        CHIP_H,
        W,
        H,
      );
      inside(f, W, H, `${W}x${H} key`);
      clear(f, term.width + CHIP_W_PAD, `${W}x${H} key`);
    }
  }
});

test("phones: the glass rim stays on screen, and under the top bar where the room allows", () => {
  // REVIEW-behaviour 4 and 5: past the commit size the rim ran off both sides and
  // over the header; the keyboard's window opened with its rim off the top.
  const BAR = 68;
  for (const [W, H] of [
    [320, 568],
    [320, 640],
    [375, 667],
    [390, 844],
  ]) {
    const { commit, dMax } = touchRange(W, H);
    assert.ok(outerRadius(dMax) * 2 <= W - 2 * 6 + 0.5, `${W}x${H}: the widest rim fits the width`);
    assert.ok(dMax > commit, `${W}x${H}: the window still grows a little past commit`);
    for (const term of termsAt(W, H)) {
      if (term.top < BAR) continue;
      const chipW = term.width + CHIP_W_PAD;
      const rimOf = (place, L, mode = "touch") => {
        const target = targetSize(mode, place, L, 0, term, W, H, BAR);
        const f = frameAt(newFrame(), place, target, L, 1, 1, term, chipW, CHIP_H, W, H, term, BAR);
        const ro = outerRadius(f.d);
        return { f, top: f.cy - ro, bottom: f.cy + ro, left: f.cx - ro, right: f.cx + ro };
      };
      const place = choosePlace(term, W, H, "touch", term, BAR);
      const label = `${W}x${H} ${place} @${Math.round(term.left)},${Math.round(term.top)}`;
      let L = L0;
      while (L < LMAX && !isReady(targetSize("touch", place, L, 0, term, W, H, BAR), "touch", W, H))
        L += 1;
      for (const [moment, rim] of [
        ["commit", rimOf(place, L)],
        ["full pull", rimOf(place, LMAX)],
      ]) {
        assert.ok(rim.left >= 5.5 && rim.right <= W - 5.5, `${label} ${moment}: rim x ${rim.left}..${rim.right}`);
        assert.ok(rim.top >= 0 && rim.bottom <= H, `${label} ${moment}: rim y ${rim.top}..${rim.bottom}`);
        if (W === 390) assert.ok(rim.top >= BAR - 0.5, `${label} ${moment}: rim over the bar (${rim.top})`);
        clear(rim.f, chipW, `${label} ${moment}`);
      }
      assert.ok(
        isReady(targetSize("touch", place, L, 0, term, W, H, BAR), "touch", W, H),
        `${label}: commit ${commit} not reached`,
      );
      const key = choosePlace(term, W, H, "key", term, BAR);
      assert.ok(["up", "down"].includes(key), `${label}: key window beside the line`);
      const rim = rimOf(key, KEY_L, "key");
      assert.ok(rim.top >= 0 && rim.bottom <= H, `${label} key: rim y ${rim.top}..${rim.bottom}`);
      if (H >= 640) assert.ok(rim.top >= BAR - 0.5, `${label} key: rim over the bar (${rim.top})`);
    }
  }
});

test("the window frames the record's card with room around it, as the approved pictures do", () => {
  // REVIEW-behaviour 2: the portrait filled the phone's hole like an avatar.
  for (const d of [170, 213, 232, 260]) {
    const card = 210 * innerScale("touch", d);
    assert.ok(card / d >= 0.78 && card / d <= 0.82, `touch ${d}: card ${card.toFixed(0)} of ${d}`);
  }
  assert.equal(innerScale("touch", 400), 1);
  assert.ok(innerScale("desk", 418) * 210 <= 418 * 0.5, "desktop: the card about half the hole");
  assert.ok(VINSET > 0);
});

// A plate head as styles-word-portal.css lays it out on a phone (head px about
// the focus at 224): the plate 124..190, 168 wide, 16 px corners; 天守閣's and
// 碧栄's sentences as Chrome set them on the batch 2 build (line boxes: max x²,
// top, bottom; notes/in-portal-b2/look/probes/fit-table-before.json).
const PLATE_CARD = { top: 124 - 224, bottom: 190 - 224, half: 84, radius: 16 };
const PLATE_LINES = [
  Float64Array.of(99.5 ** 2, -24, -3, 68.6 ** 2, -1.5, 19.5),
  Float64Array.of(
    ...[91.8 ** 2, 21, 42, 76.1 ** 2, 43.5, 64.5, 68.9 ** 2, 66, 87],
    ...[38.3 ** 2, 88.5, 109.5, 68.4 ** 2, 126, 147],
  ),
];
const PLATE_LINES_HEKIEI = [
  Float64Array.of(91.8 ** 2, -24, -3, 61.2 ** 2, -24, -3, 45.9 ** 2, -1.5, 19.5),
  Float64Array.of(
    99.4 ** 2,
    21,
    42,
    91.4 ** 2,
    43.5,
    64.5,
    76.2 ** 2,
    66,
    87,
    30.6 ** 2,
    88.5,
    109.5,
  ),
];
/** The counts a finger's window shows as it widens, rests on the threshold and narrows. */
function plateSweep(fit, W, H) {
  const commit = commitSize(W, H, "touch");
  let shown = 0;
  const widen = [];
  for (let size = 170; size <= commit; size += 0.5) {
    shown = plateCount(fit, "touch", shown, size, commit, 0.8);
    widen.push([size, shown]);
  }
  const grewAt = widen.find(([, n]) => n > 0)?.[0];
  const jitter = [];
  if (grewAt !== undefined)
    for (let i = 0; i < 40; i += 1) {
      shown = plateCount(fit, "touch", shown, grewAt + (i % 2 ? -1 : 1) * 2.5, commit, 0.8);
      jitter.push(shown);
    }
  const narrow = [];
  for (let size = commit; size >= 170; size -= 0.5) {
    shown = plateCount(fit, "touch", shown, size, commit, 0.8);
    narrow.push([size, shown]);
  }
  return { commit, grewAt, widen, jitter, narrow };
}

test("a plate window: the plate alone is the centre until a sentence shows (item 5)", () => {
  const fit = plateFit(PLATE_CARD, PLATE_LINES);
  // The plate's middle (157) on the focus (224) while no sentence shows.
  assert.equal(fit.shift[0], 67);
  assert.equal((PLATE_CARD.top + PLATE_CARD.bottom) / 2 + fit.shift[0], 0);
  // The held window (170 px) shows no sentence: 15 px type would be under 12 px.
  assert.equal(plateFits(fit, "touch", 170, 0.8), 0);
  for (const [W, H] of [
    [390, 844],
    [320, 640],
    [375, 667],
  ]) {
    const sweep = plateSweep(fit, W, H);
    // Widening only ever adds; the first sentence shows by the commit size.
    for (let i = 1; i < sweep.widen.length; i += 1)
      assert.ok(sweep.widen[i][1] >= sweep.widen[i - 1][1], `${W}: the count fell while widening`);
    assert.ok(sweep.widen.at(-1)[1] >= 1, `${W}: no sentence at the commit size`);
    // A finger resting on the threshold (±2.5 px) never moves the block.
    assert.equal(new Set(sweep.jitter).size, 1, `${W}: the count shuttles at the threshold`);
    // Narrowing only ever takes away, and only past where it grew, by the margin
    // (at the commit size, where the margin meets the commit, by what is left).
    for (let i = 1; i < sweep.narrow.length; i += 1)
      assert.ok(
        sweep.narrow[i][1] <= sweep.narrow[i - 1][1],
        `${W}: the count rose while narrowing`,
      );
    const dropAt = sweep.narrow.find(([, n]) => n === 0)[0];
    const band = Math.min(PLATE_GROW, sweep.commit - 0.5 - 210);
    assert.ok(
      dropAt <= sweep.grewAt - band + 0.5,
      `${W}: grew at ${sweep.grewAt}, fell at ${dropAt}`,
    );
  }
});

test("a plate window: the plate and the sentences that show are one block, centred (item 6)", () => {
  for (const lines of [PLATE_LINES, PLATE_LINES_HEKIEI]) {
    const fit = plateFit(PLATE_CARD, lines);
    for (let n = 0; n <= lines.length; n += 1) {
      // From the plate's top to the last shown line's bottom, about the focus.
      let bottom = PLATE_CARD.bottom;
      for (let k = 0; k < n; k += 1)
        for (let i = 2; i < lines[k].length; i += 3) bottom = Math.max(bottom, lines[k][i]);
      assert.ok(Math.abs(PLATE_CARD.top + bottom + 2 * fit.shift[n]) < 1e-9, `${n}: not centred`);
    }
    // The plate alone is the plate's middle on the focus (item 5 kept).
    assert.equal(fit.shift[0], 67);
  }
  // A phone's commit size and its full pull show what they did before the
  // block was centred, never fewer: 天守閣 1 of 2, 碧栄 2 of 2 (its plate's
  // corners kept 2 px inside the hole; at the text's 6 px it would lose one).
  for (const [W, H] of [
    [390, 844],
    [320, 640],
    [375, 667],
  ]) {
    for (const size of [commitSize(W, H, "touch"), touchRange(W, H).dMax]) {
      assert.equal(
        plateFits(plateFit(PLATE_CARD, PLATE_LINES), "touch", size, 0.8),
        1,
        `${W} 天守閣 ${size}`,
      );
      assert.equal(
        plateFits(plateFit(PLATE_CARD, PLATE_LINES_HEKIEI), "touch", size, 0.8),
        2,
        `${W} 碧栄 ${size}`,
      );
    }
    // 碧栄 joins both sentences at once and never shuttles at the threshold.
    const sweep = plateSweep(plateFit(PLATE_CARD, PLATE_LINES_HEKIEI), W, H);
    assert.equal(new Set(sweep.jitter).size, 1, `${W} 碧栄: the count shuttles at the threshold`);
    for (let i = 1; i < sweep.widen.length; i += 1)
      assert.ok(sweep.widen[i][1] >= sweep.widen[i - 1][1], `${W} 碧栄: fell while widening`);
  }
  // The plate is guarded too: a block whose plate would leave by the top
  // does not show, however much room its text has.
  const tall = [Float64Array.of(10 ** 2, -24, 160)];
  assert.equal(plateFits(plateFit(PLATE_CARD, tall), "touch", 276, 0.8), 0);
});

test("a plate window: a block whose plate would touch the rim sits lower, by just enough", () => {
  // The plate's farthest point (a corner's arc) and the text's, with the block at `shift`.
  const plateAt = (shift) =>
    Math.hypot(
      PLATE_CARD.half - PLATE_CARD.radius,
      Math.max(
        Math.abs(PLATE_CARD.top + PLATE_CARD.radius + shift),
        Math.abs(PLATE_CARD.bottom - PLATE_CARD.radius + shift),
      ),
    ) + PLATE_CARD.radius;
  const lineFar = (lines, shift) => {
    let far = 0;
    for (let i = 0; i < lines.length; i += 3)
      far = Math.max(
        far,
        Math.sqrt(lines[i] + Math.max((lines[i + 1] + shift) ** 2, (lines[i + 2] + shift) ** 2)),
      );
    return far;
  };
  for (const [W, H] of [
    [390, 844],
    [320, 640],
    [375, 667],
  ]) {
    const { commit, dMax } = touchRange(W, H);
    const room = plateRoom("touch", commit);
    const centred = plateFit(PLATE_CARD, PLATE_LINES_HEKIEI);
    const fit = plateFit(PLATE_CARD, PLATE_LINES_HEKIEI, room, 0.8);
    // What a window holds is counted on the centred block, as before.
    assert.deepEqual(fit.text, centred.text, `${W}: the text's need changed`);
    assert.deepEqual(fit.plate, centred.plate, `${W}: the plate's need changed`);
    // The plate alone, and 碧栄 with one sentence, have air: still centred.
    assert.equal(fit.shift[0], centred.shift[0]);
    assert.equal(fit.shift[1], centred.shift[1]);
    // 碧栄 whole: centred, its plate's corners are 3.4 px from the rim.
    assert.ok(room - plateAt(centred.shift[2]) < 4, `${W}: the centred plate has air already`);
    const lower = fit.shift[2] - centred.shift[2];
    assert.ok(lower > 0 && lower <= 2 * PLATE_AIR, `${W}: lowered ${lower}`);
    const plateGap = room - plateAt(fit.shift[2]);
    assert.ok(
      plateGap >= PLATE_AIR && plateGap < PLATE_AIR + 0.5,
      `${W}: the plate's air is ${plateGap.toFixed(2)}`,
    );
    const textGap =
      room - Math.max(...PLATE_LINES_HEKIEI.map((lines) => lineFar(lines, fit.shift[2])));
    assert.ok(textGap >= plateGap, `${W}: the text is nearer the rim than the plate`);
    // Wherever a count holds, from the first sentence to the full pull, every
    // counted sentence lies whole inside the hole where the block is drawn.
    for (let size = 170; size <= dMax; size += 0.5) {
      const n = plateFits(fit, "touch", size, 0.8);
      assert.equal(n, plateFits(centred, "touch", size, 0.8), `${W} ${size}: the count changed`);
      const hole = (size / 2 - TEXT_INSET) / innerScale("touch", size);
      for (let k = 0; k < n; k += 1)
        assert.ok(
          lineFar(PLATE_LINES_HEKIEI[k], fit.shift[n]) <= hole,
          `${W} ${size}: sentence ${k + 1} of ${n} passes the text's margin`,
        );
    }
    // A block with air (天守閣) is the centred one, to the number.
    assert.deepEqual(
      plateFit(PLATE_CARD, PLATE_LINES, room, 0.8),
      plateFit(PLATE_CARD, PLATE_LINES),
      `${W}: 天守閣 moved`,
    );
  }
  // A desktop's window is far wider than any block: nothing is lowered there.
  assert.deepEqual(
    plateFit(PLATE_CARD, PLATE_LINES_HEKIEI, plateRoom("desk", 418), 0.8),
    plateFit(PLATE_CARD, PLATE_LINES_HEKIEI),
  );
});

// ---------------------------------------------------------------- batch 2
// Places, glossary terms (and forms) as destinations; the records' rules
// (PLAN-B2 §2, §4, §5.4, §7.1). The per-kind fixtures equal
// notes/in-portal/term-map-b2.md; the builder's fixture is the authority.
import {
  WORLD_GLOSSARY as B2_GLOSSARY,
  WORLD_LOCATIONS as B2_LOCATIONS,
} from "../src/components/world/world-annex-data.ts";
import {
  WORD_PORTAL_ALL,
  WORD_PORTAL_GLOSSARY,
  WORD_PORTAL_PLACES,
  WORD_PORTAL_TERM_BY_KEY,
  wordPortalHref,
} from "../src/lib/word-portal-terms.ts";
import { wordPortalCap, WORD_PORTAL_FIRST_EPISODE } from "../src/lib/word-portal-text.ts";

/** Places and terms on the synopsis surfaces (both /world and /world/ep/NN). */
const B2_FIXTURE = {
  place: {
    "01": "碧栄 1",
    "02": "コンビニ 1",
    "03": "コンビニ 1|神聖なる間 1|天守閣 2|碧栄 4",
    "04": "碧栄 1|天守閣 6",
    "05": "天守閣 1",
    "06": "",
    "07": "悠真の夢 5|碧栄 6|天守閣 13",
    "08-1": "碧栄 1",
  },
  term: {
    "01": "",
    "02": "レジェンズルーレット 2",
    "03": "管理権限 3|マキャベルゴアナイトメア 3|脚本 7",
    "04": "ネクストピース 1|反管理権限 4|管理権限 8|ナイトメア 9",
    "05": "ナイトメア 2|マキャベルゴアナイトメア 4|反管理権限 5|管理権限 11",
    "06": "反管理権限 6",
    "07": "マキャベルゴアナイトメア 5|管理権限 10",
    "08-1": "脚本 10",
  },
};
/** A record's marks of one kind in reading order: "name ¶n". */
const kindMarks = (record, kind) => {
  const out = [];
  record.forEach((parts, index) =>
    parts.marks.forEach((term) => term?.kind === kind && out.push(`${term.name} ${index + 1}`)),
  );
  return out;
};

test("b2 (a2): places and glossary terms are /world's own entries, at their anchors", () => {
  assert.deepEqual(
    WORD_PORTAL_PLACES.map((term) => [term.kind, term.key, term.name, term.to, term.hash]),
    B2_LOCATIONS.map((place) => [
      "place",
      `place:${place.name}`,
      place.name,
      "/world",
      `wa-location-${place.name}`,
    ]),
  );
  assert.deepEqual(
    WORD_PORTAL_GLOSSARY.map((term) => [term.kind, term.key, term.name, term.to, term.hash]),
    B2_GLOSSARY.map((entry) => [
      "term",
      `term:${entry.term}`,
      entry.term,
      "/world",
      `wa-term-${entry.term}`,
    ]),
  );
  // The anchors are the ones the page renders and the record context links.
  const annex = read("src/components/world/world-annex.tsx");
  assert.match(annex, /id=\{`wa-location-\$\{place\.name\}`\}/);
  assert.match(annex, /id=\{`wa-term-\$\{entry\.term\}`\}/);
});

test("b2 (b2): the synopsis records mark places and terms as the term map says", () => {
  for (const episode of WORLD_EPISODE_NOTES) {
    const record = wordPortalRecord(episode.synopsis);
    for (const kind of ["place", "term"])
      assert.equal(
        kindMarks(record, kind).join("|"),
        B2_FIXTURE[kind][episode.no],
        `EP.${episode.no} ${kind}`,
      );
  }
  const count = (kind) =>
    WORLD_EPISODE_NOTES.reduce(
      (sum, episode) => sum + kindMarks(wordPortalRecord(episode.synopsis), kind).length,
      0,
    );
  assert.equal(count("person"), 32);
  assert.equal(count("place"), 13);
  assert.equal(count("term"), 16);
});

test("b2 (f): no paragraph carries more than one mark per 42 characters", () => {
  for (const episode of WORLD_EPISODE_NOTES)
    for (const parts of wordPortalRecord(episode.synopsis)) {
      const marks = parts.marks.filter(Boolean).length;
      assert.ok(
        marks <= wordPortalCap(parts.text),
        `EP.${episode.no} ${parts.text.slice(0, 12)}: ${marks} marks`,
      );
    }
  assert.equal(wordPortalCap("あ".repeat(41)), 1);
  assert.equal(wordPortalCap("あ".repeat(169)), 4);
  // EP.01 ¶2 (159 characters) already holds three people: 脚本 waits, and
  // EP.01 has no later mention of it.
  const ep01 = wordPortalRecord(WORLD_EPISODE_NOTES[0].synopsis);
  assert.ok(!ep01.some((parts) => parts.marks.some((term) => term?.name === "脚本")));
});

test("b2 (g1): the spoiler gate holds where the pages call it", () => {
  assert.equal(WORD_PORTAL_FIRST_EPISODE.get("term:ネクストピース"), "04");
  const ep03 = WORLD_EPISODE_NOTES.find((episode) => episode.no === "03");
  const ep04 = WORLD_EPISODE_NOTES.find((episode) => episode.no === "04");
  // R6: ¶9 does hold ネクストピース as a whole unit, so the gate is what removes it.
  const units = splitPhraseUnits(ep03.synopsis[8], PROSE_CAP).filter((_, i) => i % 2);
  assert.ok(units.includes("ネクストピース"), "EP.03 ¶9 cuts ネクストピース whole");
  // Called exactly as the call sites call it: the note's own array, no options.
  const keys = (record) => record.flatMap((parts) => parts.marks.filter(Boolean).map((t) => t.key));
  assert.ok(!keys(wordPortalRecord(ep03.synopsis)).includes("term:ネクストピース"));
  assert.equal(kindMarks(wordPortalRecord(ep04.synopsis), "term")[0], "ネクストピース 1");
});

test("b2 (g2): the call sites pass each note's own synopsis array", () => {
  const annex = read("src/components/world/world-annex.tsx");
  assert.match(
    annex,
    /WORLD_EPISODE_NOTES\.map\(\(episode\)[\s\S]*?const portal = wordPortalRecord\(episode\.synopsis\);/,
  );
  const page = read("src/components/world/episode-page.tsx");
  assert.match(page, /paragraphs=\{page\.synopsis\}/);
  assert.match(page, /const portal = wordPortalRecord\(paragraphs\);/);
  // Node cannot import episode-pages-data.ts (@/ imports): its line is pinned as text.
  assert.match(read("src/components/world/episode-pages-data.ts"), /synopsis: note\?\.synopsis \?\? \[\],/);
});

test("b2 (g3): any other array marks people only (fails closed)", () => {
  const ep03 = WORLD_EPISODE_NOTES.find((episode) => episode.no === "03");
  const copy = wordPortalRecord([...ep03.synopsis]);
  const kinds = new Set(copy.flatMap((parts) => parts.marks.filter(Boolean).map((t) => t.kind)));
  assert.deepEqual([...kinds], ["person"]);
});

test("b2 (h): one table per name; keys are plain", () => {
  const names = WORD_PORTAL_ALL.map((term) => term.name);
  assert.equal(new Set(names).size, names.length, "a name in two tables");
  for (const term of WORD_PORTAL_ALL) {
    assert.doesNotMatch(term.key, /["\\]/, term.key);
    assert.equal(WORD_PORTAL_TERM_BY_KEY.get(term.key), term);
  }
  for (const term of WORD_PORTAL_TERMS) {
    assert.equal(term.kind, "person");
    assert.ok(WORLD_CAST_ROSTER.some((entry) => entry.id === term.key));
  }
});

test("b2 (j): the href is written from the term and never read back", () => {
  const files = [
    ...readdirSync(new URL("../src/components/portal/", import.meta.url)).map(
      (name) => `src/components/portal/${name}`,
    ),
    ...readdirSync(new URL("../src/lib/", import.meta.url))
      .filter((name) => name.startsWith("word-portal"))
      .map((name) => `src/lib/${name}`),
  ];
  for (const file of files) {
    const source = read(file);
    assert.doesNotMatch(source, /getAttribute\("href"\)/, file);
    assert.doesNotMatch(source, /\.split\("#"\)/, file);
  }
  for (const term of WORD_PORTAL_ALL) {
    const url = new URL(wordPortalHref(term), "https://example.test");
    assert.equal(decodeURIComponent(url.pathname), term.to, term.key);
    assert.deepEqual(Object.fromEntries(url.searchParams), term.search ?? {}, term.key);
    // The part the window goes to: a place's, a term's or a form's own
    // anchor; a 六詠 file's person part, from the address (as goDirect and
    // the host go; review 2026-12-04, finding 3).
    const hash = term.hash ?? wordPortalRouteHash(term.to);
    assert.equal(decodeURIComponent(url.hash), hash ? `#${hash}` : "", term.key);
  }
  assert.equal(
    wordPortalHref(WORD_PORTAL_ALL.find((term) => term.key === "rex")),
    "/managers/rex-loi#dossier-profile",
  );
  // The eager text chunk reads the part from the terms, not from the heads.
  const text = read("src/components/portal/word-portal-text.tsx");
  assert.doesNotMatch(text, /from "\.\/word-portal-heads"/);
  assert.match(
    read("src/components/portal/word-portal-heads.ts"),
    /import \{ wordPortalRouteHash,/,
  );
});

test("b2 (k): the discussion UI and visitors' words are never a surface", () => {
  const walk = (dir) =>
    readdirSync(new URL(`../${dir}/`, import.meta.url), { withFileTypes: true }).flatMap((entry) =>
      entry.isDirectory() ? walk(`${dir}/${entry.name}`) : [`${dir}/${entry.name}`],
    );
  // (k1) nothing of the discussion, the gallery or the archive's comments knows the portal.
  const discussion = [
    ...walk("src/components/discussion"),
    ...walk("src/lib/discussion"),
    ...walk("src/components/gallery"),
    "public/archive-discussion.js",
    "public/archive-discussion.css",
  ];
  for (const file of discussion)
    assert.doesNotMatch(
      read(file),
      /word-portal|WordPortal|data-wp-|\bwp-(?:term|layer|return|head)\b/,
      file,
    );
  // (k2) marks are rendered only by the named hosts, from owner data.
  const hosts = new Set([
    "src/components/world/world-annex.tsx",
    "src/components/world/episode-page.tsx",
    "src/components/world/manager-stub.tsx",
    "src/components/world/yoake-mamori-page.tsx",
    "src/components/world/dante-page.tsx",
  ]);
  for (const file of walk("src")) {
    if (!/\.tsx?$/.test(file) || file.startsWith("src/components/portal/")) continue;
    const source = read(file);
    if (!source.includes("<WordPortalText")) continue;
    assert.ok(hosts.has(file), `${file} renders WordPortalText`);
    for (const [, parts] of source.matchAll(/<WordPortalText\s+parts=\{([\s\S]*?)\}\s+from=/g))
      assert.match(
        parts,
        /^(?:portal\[.+\]|wordPortalRecord\(next\.synopsis\)\[0\]|wordPortalPart\(.+\)|wordPortalDossierPart\(.+\))$/,
        `${file}: parts={${parts}}`,
      );
  }
  // (k3) the sheet reaches only the portal's own elements (R2): the leftmost
  // compound of every selector, after an optional html… prefix, is a .wp- class.
  const sheet = read("src/styles-word-portal.css").replace(/\/\*[\s\S]*?\*\//g, "");
  const selectors = [];
  for (const [, prelude] of sheet.matchAll(/([^{}]+)\{/g)) {
    const text = prelude.trim();
    if (!text || text.startsWith("@") || /^(?:from|to|\d+%)/.test(text)) continue;
    selectors.push(...text.split(/,(?![^()]*\))/).map((one) => one.trim()));
  }
  assert.ok(selectors.length > 50, `${selectors.length} selectors`);
  for (const selector of selectors) {
    const rest = selector.replace(/^html(?:\[[^\]]*\]|:not\([^)]*\))*\s+/, "");
    const first = rest.split(/\s+|\s*>\s*|\s*\+\s*|\s*~\s*/)[0];
    const entries = /^:is\(/.test(first)
      ? first.slice(4, -1).split(",").map((entry) => entry.trim())
      : [first];
    for (const entry of entries)
      assert.match(entry, /^\.wp-/, `selector "${selector}" reaches past the portal`);
  }
});

// ---------------------------------------------------------------- batch 2: forms (B2)
import { readFileSync as readB2 } from "node:fs";
import { WORD_PORTAL_FORMS } from "../src/lib/word-portal-terms.ts";
import {
  WORD_PORTAL_FORMS_EXCLUDED,
  WORD_PORTAL_FORMS_UNREACHABLE,
} from "../src/lib/word-portal-forms.generated.ts";
import { buildWordPortalForms } from "./build-word-portal-forms.mjs";

test("b2 forms: the generated table is current", () => {
  assert.equal(
    readB2(new URL("../src/lib/word-portal-forms.generated.ts", import.meta.url), "utf8"),
    buildWordPortalForms(),
    "run node scripts/build-word-portal-forms.mjs",
  );
});

test("b2 forms: one destination only; the others wait for the owner (W6)", () => {
  assert.deepEqual(
    WORD_PORTAL_FORMS_EXCLUDED.map((form) => form.name).sort(),
    [
      "イリュージョンクルムサーガ",
      "エクスプリームサーガ",
      "ファーフロムサーガ",
      "メタ・ウニタスサーガ",
      "レクソナンスサーガ",
      "レルムレジェンズ",
      "レルムロイヤル",
    ].sort(),
  );
  // A spaced name is never one phrase unit.
  for (const name of WORD_PORTAL_FORMS_UNREACHABLE) assert.match(name, /\s/, name);
  const names = WORD_PORTAL_FORMS.map((form) => form.name);
  for (const name of ["ヴィンクルムサーガ", "ディルクルムサーガ"]) assert.ok(names.includes(name), name);
  for (const form of WORD_PORTAL_FORMS) {
    assert.equal(form.kind, "form");
    assert.equal(form.to, "/form-archive");
    assert.equal(form.hash, "archive-switcher");
    assert.match(form.key, /^form:(?:saga|realm)-[\w-]+$/);
    // The catalogue's own rule (search-data.ts): realm forms name their archive.
    const [archive, id] = form.key.slice(5).split(/-(.+)/);
    assert.deepEqual(form.search, archive === "realm" ? { archive: "realm", form: id } : { form: id });
    assert.equal(form.thumb?.src, `/archive-media/thumbs/${archive}-${id}.webp`, form.name);
  }
  const vinculum = WORD_PORTAL_FORMS.find((form) => form.name === "ヴィンクルムサーガ");
  assert.equal(wordPortalHref(vinculum), "/form-archive?form=vinculum#archive-switcher");
});

test("b2 forms: ヴィンクルムサーガ at EP.03 ¶2; forms never move another mark", () => {
  const forms = WORLD_EPISODE_NOTES.map((episode) =>
    kindMarks(wordPortalRecord(episode.synopsis), "form").join("|"),
  );
  assert.deepEqual(forms, ["", "", "ヴィンクルムサーガ 2", "", "", "", "ヴィンクルムサーガ 40", ""]);
  // ラストヴィンクルムサーガ (EP.04, EP.05) is the archive's ラストヴィンクルム, never this form.
  for (const episode of WORLD_EPISODE_NOTES.filter((e) => e.no === "04" || e.no === "05"))
    assert.ok(!kindMarks(wordPortalRecord(episode.synopsis), "form").length);
});

// ---------------------------------------------------------------- batch 2: /world registers (B3)
import { WORLD_BRIEF as B3_BRIEF } from "../src/components/world/world-annex-data.ts";
import { wordPortalPart, wordPortalRegisterText } from "../src/lib/word-portal-records.ts";

/** term-map-b2.md: 用語集 5, 世界と組織 3, 舞台 5, 人物一覧 12 (one of them a form). */
const B3_FIXTURE = {
  glossary: "管理権限:ローア|管理外の存在:リームー|反管理権限:悠真の夢|朱雅管:シュザ|夢への扉:天守閣",
  brief: "rikuei:ローア|code:ジェームズ・スミス|code:碧栄",
  locations: "レルムズフランス本部:レジェンズルーレット|コンビニ:ローア|神聖なる間:リームー|天守閣:シュザ|悠真の夢:マキャベルゴアナイトメア",
};

test("b3: each /world register is one record, marked as the term map says", () => {
  const glossary = B2_GLOSSARY.flatMap((entry) =>
    entry.body.flatMap((paragraph) =>
      wordPortalPart("glossary", paragraph).marks.filter(Boolean).map((t) => `${entry.term}:${t.name}`),
    ),
  );
  assert.equal(glossary.join("|"), B3_FIXTURE.glossary);
  const brief = B3_BRIEF.flatMap((entry) =>
    entry.body.flatMap((paragraph) =>
      wordPortalPart("brief", paragraph).marks.filter(Boolean).map((t) => `${entry.id}:${t.name}`),
    ),
  );
  assert.equal(brief.join("|"), B3_FIXTURE.brief);
  const locations = B2_LOCATIONS.flatMap((place) =>
    wordPortalPart("locations", place.text).marks.filter(Boolean).map((t) => `${place.name}:${t.name}`),
  );
  assert.equal(locations.join("|"), B3_FIXTURE.locations);
  // Same block: no term is marked in 用語集, no place in 舞台.
  assert.ok(!glossary.some((mark) => WORD_PORTAL_GLOSSARY.some((t) => mark.endsWith(`:${t.name}`))));
  assert.ok(!locations.some((mark) => WORD_PORTAL_PLACES.some((t) => mark.endsWith(`:${t.name}`))));
});

/** The roster: one person, one record (death record, then the profile's own texts). */
const B3_CAST = {
  yuma: "碧栄",
  bell: "レジェンズルーレット",
  roa: "脚本|管理権限",
  shuza: "天守閣",
  terra: "リームー|レジェンズルーレット|ローア",
  yoake: "シュザ|天守閣",
  azato: "ヴィンクルムサーガ|ローア",
};

test("b3: each person of the roster is one record (self: never the entry's own dossier)", () => {
  const kinds = { person: 0, place: 0, term: 0, form: 0 };
  for (const entry of WORLD_CAST_ROSTER) {
    const paragraphs = wordPortalRegisterText("cast", entry.id);
    assert.equal(new Set(paragraphs).size, paragraphs.length, `${entry.id}: a paragraph twice`);
    const marks = paragraphs.flatMap((paragraph) =>
      wordPortalPart("cast", paragraph, entry.id).marks.filter(Boolean),
    );
    assert.equal(marks.map((t) => t.name).join("|"), B3_CAST[entry.id] ?? "", entry.id);
    for (const term of marks) {
      kinds[term.kind] += 1;
      assert.notEqual(term.to, entry.to, `${entry.id}: marks its own dossier`);
    }
  }
  assert.deepEqual(kinds, { person: 4, place: 3, term: 4, form: 1 });
  // 在原華火's profile names 無神千桐, filed under the same dossier: not marked.
  const hanabi = wordPortalRegisterText("cast", "hanabi");
  assert.ok(hanabi.some((paragraph) => paragraph.includes("無神千桐")));
});

test("b3: the registers' paragraphs are unique and render byte-identically", () => {
  const registers = [
    ["glossary", undefined, "wa-prose"],
    ["brief", undefined, "wa-prose"],
    ["locations", undefined, undefined],
    ...WORLD_CAST_ROSTER.map((entry) => ["cast", entry.id, "wa-prose"]),
  ];
  let checked = 0;
  for (const [register, owner, className] of registers) {
    const paragraphs = wordPortalRegisterText(register, owner);
    assert.equal(new Set(paragraphs).size, paragraphs.length, `${register}: a paragraph twice`);
    for (const paragraph of paragraphs) {
      const before = renderToStaticMarkup(phraseElement(jsx, "p", { className, children: paragraph }));
      const after = renderToStaticMarkup(
        phraseElement(jsx, "p", {
          className,
          children: wordPortalNodes(wordPortalPart(register, paragraph, owner), stubTerm),
        }),
      );
      assert.equal(unwrap(after), before, `${register} ${paragraph.slice(0, 12)}`);
      checked += 1;
    }
  }
  assert.ok(checked > 40, `${checked} paragraphs`);
  // Only children were swapped in world-annex.tsx (§6.1): no new arrow or comparison.
  const annex = read("src/components/world/world-annex.tsx");
  for (const call of [
    'wordPortalPart("glossary", paragraph)',
    'wordPortalPart("brief", paragraph)',
    'wordPortalPart("locations", place.text)',
    'wordPortalPart("cast", entry.death.incident, entry.id)',
    'wordPortalPart("cast", entry.death.later, entry.id)',
    'wordPortalPart("cast", item.text, entry.id)',
  ])
    assert.ok(annex.includes(call), call);
  assert.match(annex, /<p className="wa-roster-timeline" id="wa-roster-timeline">生死の記録は本編EP6終了時点。<\/p>/);
});

// ---------------------------------------------------------------- batch 2: teasers (B4)
test("b4: each teaser prints the next record's ¶1 with that record's ¶1 marks", () => {
  const TEASERS = {
    "01": "ローア|コンビニ|リームー",
    "02": "コンビニ|リームー|神聖なる間|シュザ",
    "03": "ローア|ネクストピース|碧栄",
    "04": "シュザ|天守閣",
    "05": "",
    "06": "",
    "07": "碧栄",
  };
  const kinds = { person: 0, place: 0, term: 0, form: 0 };
  WORLD_EPISODE_NOTES.slice(0, -1).forEach((episode, index) => {
    const next = WORLD_EPISODE_NOTES[index + 1];
    const parts = wordPortalRecord(next.synopsis)[0];
    const marks = parts.marks.filter(Boolean);
    assert.equal(marks.map((t) => t.name).join("|"), TEASERS[episode.no], `/world/ep/${episode.no}`);
    for (const term of marks) kinds[term.kind] += 1;
    const before = renderToStaticMarkup(
      phraseElement(jsx, "p", { className: "ep-next-teaser", children: next.synopsis[0] }),
    );
    const after = renderToStaticMarkup(
      phraseElement(jsx, "p", { className: "ep-next-teaser", children: wordPortalNodes(parts, stubTerm) }),
    );
    assert.equal(unwrap(after), before, `teaser of /world/ep/${episode.no}`);
  });
  assert.deepEqual(kinds, { person: 6, place: 6, term: 1, form: 0 });
  // The teaser is the next note's own array, so the next episode's gate holds.
  assert.match(
    read("src/components/world/episode-page.tsx"),
    /<p className="ep-next-teaser">\s*<WordPortalText\s+parts=\{wordPortalRecord\(next\.synopsis\)\[0\]\}\s+from=\{wordPortalEpisodeFrom\(page\.no\)\}\s*\/>\s*<\/p>/,
  );
});

// ---------------------------------------------------------------- batch 2: dossiers (B6)
import { wordPortalDossierPart } from "../src/lib/word-portal-records.ts";

/** A dossier module's own data in node: TSX transpiled, every import read as nothing. */
function dossierData(path) {
  const nothing = new Proxy(function () {}, {
    get: (_, key) => (key === Symbol.toPrimitive ? () => "" : nothing),
    apply: () => nothing,
    construct: () => nothing,
  });
  const exports = {};
  runInNewContext(
    ts.transpileModule(read(path), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
    }).outputText,
    { exports, require: () => nothing },
  );
  return exports;
}

test("b6: each dossier page is one record (never its own person), as the term map says", () => {
  const stub = dossierData("src/components/world/manager-stub.tsx");
  const pages = [
    ["/managers/rex-loi", stub.REX_LOI.sections, "ローア|管理権限|反管理権限"],
    ["/managers/shuza", stub.SHUZA.sections, "管理権限|《主座》|《欲糸》"],
    ["/managers/reemu", stub.REEMU.sections, "ディルクルムサーガ"],
    ["/managers/opus", stub.OPUS.sections, "シュザ"],
    // R4: wrapped, no mark.
    ["/managers/zeus", stub.ZEUS.sections, ""],
    [
      "/characters/yoake-mamori",
      dossierData("src/components/world/yoake-mamori-data.ts").YOAKE_MAMORI_SECTIONS,
      "シュザ",
    ],
    ["/characters/dante", dossierData("src/components/world/dante-data.ts").DANTE_SECTIONS, "管理権限|シュザ"],
  ];
  const kinds = { person: 0, place: 0, term: 0, form: 0 };
  for (const [path, sections, expected] of pages) {
    assert.ok(Array.isArray(sections) && sections.length, `${path}: sections`);
    const paragraphs = sections.flatMap((section) => section.body);
    assert.equal(new Set(paragraphs).size, paragraphs.length, `${path}: a paragraph twice`);
    const marks = paragraphs.flatMap((paragraph) =>
      wordPortalDossierPart(sections, path, paragraph).marks.filter(Boolean),
    );
    // Reading order of the marks (kinds are given in priority, so sort by place).
    const ordered = paragraphs.flatMap((paragraph) => {
      const parts = wordPortalDossierPart(sections, path, paragraph);
      return parts.marks.map((term) => term?.name).filter(Boolean);
    });
    assert.equal(ordered.join("|"), expected, path);
    for (const term of marks) {
      kinds[term.kind] += 1;
      assert.notEqual(term.to, path, `${path} marks its own person`);
    }
    for (const paragraph of paragraphs) {
      const before = renderToStaticMarkup(phraseElement(jsx, "p", { children: paragraph }));
      const after = renderToStaticMarkup(
        phraseElement(jsx, "p", {
          children: wordPortalNodes(wordPortalDossierPart(sections, path, paragraph), stubTerm),
        }),
      );
      assert.equal(unwrap(after), before, `${path} ${paragraph.slice(0, 12)}`);
    }
  }
  assert.deepEqual(kinds, { person: 4, place: 0, term: 6, form: 1 });
});

test("b6: the dossiers render through WordPortalText with their own top bar's label", () => {
  const stub = read("src/components/world/manager-stub.tsx");
  assert.match(stub, /fileLabel=\{`\$\{profile\.name\}の資料`\}/);
  assert.match(
    stub,
    /parts=\{wordPortalDossierPart\(profile\.sections, `\/managers\/\$\{profile\.id\}`, p\)\}\s+from=\{wordPortalDossierFrom\(`\/managers\/\$\{profile\.id\}`, `\$\{profile\.name\}の資料`\)\}/,
  );
  const yoake = read("src/components/world/yoake-mamori-page.tsx");
  assert.match(yoake, /fileLabel="夜明護尊の資料"/);
  assert.match(yoake, /wordPortalDossierFrom\("\/characters\/yoake-mamori", "夜明護尊の資料"\)/);
  const dante = read("src/components/world/dante-page.tsx");
  assert.match(dante, /fileLabel="ダンテ／ヴァルグの資料"/);
  assert.match(dante, /wordPortalDossierFrom\("\/characters\/dante", "ダンテ／ヴァルグの資料"\)/);
  // /riders/* (one shared renderer, read by idea 5's generator) is not a host.
  assert.doesNotMatch(read("src/components/world/rider-page.tsx"), /WordPortal/);
});

test("the archive's corner ring holds its place, and a move is a glide, not an entrance", async () => {
  // Behaviour review 2026-12-04, finding 1: it re-placed on every report and
  // replayed its entrance each time.
  const { wordPortalClearAt } = await import("../src/lib/word-portal-return.ts");
  const box = (left, top, right, bottom) => ({ left, top, right, bottom });
  // A 56 px ring at x 12, y 700: a box 3 px below its foot leaves it be; 1 px does not.
  assert.equal(wordPortalClearAt(12, 700, 56, 56, [box(20, 759, 90, 780)], 2), true);
  assert.equal(wordPortalClearAt(12, 700, 56, 56, [box(20, 757, 90, 780)], 2), false);
  assert.equal(wordPortalClearAt(12, 700, 56, 56, [box(80, 700, 200, 756)], 2), true);
  const ring = read("src/lib/word-portal-return.ts");
  assert.match(ring, /const HOLD_GAP = 2;/);
  assert.match(
    ring,
    /const held = top - current;\s*if \(held >= floor && wordPortalClearAt\(left, held, width, height, avoid, HOLD_GAP\)\)\s*return current;/,
  );
  const host = read("src/components/portal/word-portal-host.tsx");
  assert.match(host, /wordPortalArchiveLift\(el, frame, reported, lifted\.current\)/);
  // The dock's second request follows a change of the reported boxes, not a move.
  assert.match(host, /const changed = boxes !== lastBoxes;/);
  // The entrance is never replayed from script.
  assert.doesNotMatch(host, /ring-pop-in|getAnimations\(\)[\s\S]{0,80}\.play\(\)/);
  // The glide: translate only, in the full-motion block, the zeus button's glide.
  const sheet = read("src/styles-word-portal.css");
  const motion =
    /@media \(prefers-reduced-motion: no-preference\) \{\s*html:not\(\[data-world-effects="economy"\]\) \.wp-return \{([^}]*)\}/.exec(
      sheet,
    )?.[1];
  assert.ok(motion?.includes("translate 0.22s cubic-bezier(0.16, 1, 0.32, 1)"), "the ring's glide");
  assert.match(
    read("src/styles-chrome-elevation.css"),
    /\.zeus-button\[data-relocating="true"\] \{\s*transition: translate 0\.22s cubic-bezier\(0\.16, 1, 0\.32, 1\);/,
  );
  assert.equal(
    sheet.match(/\.wp-return[^{]*\{[^}]*translate [\d.]+s/g)?.length,
    1,
    "no glide outside that block",
  );
});

test("the archive's toolbar seat does not count the ring pinned in it", async () => {
  // Code review 2026-12-04, finding 1 (review-code/seat-flip.mjs): each re-measure
  // found the pinned ring as "the next control" and sent it to the corner.
  const { wordPortalSeat } = await import("../src/lib/word-portal-return.ts");
  const rect = (left, top, width, height) => ({
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
  });
  const saved = { window: globalThis.window, document: globalThis.document };
  try {
    for (const [W, size] of [
      [390, 44],
      [412, 56],
    ]) {
      const bar = { getClientRects: () => [1], getBoundingClientRect: () => rect(0, 0, W, 64) };
      const switcher = { getBoundingClientRect: () => rect(12, 10, 220, 44) };
      const menu = {
        closest: () => null,
        getBoundingClientRect: () => rect(232 + 57 + (W - 390), 10, 44, 44),
      };
      bar.querySelector = (sel) => (sel === ".form-archive-switcher" ? switcher : null);
      let ring = null;
      globalThis.window = { innerWidth: W, innerHeight: 844 };
      globalThis.document = {
        querySelector: (sel) =>
          sel === "main > .dossier-orbit"
            ? null
            : sel.includes("form-archive-toolbar")
              ? bar
              : null,
        querySelectorAll: (sel) =>
          sel === "button, a[href]" ? [menu, ...(ring ? [ring] : [])] : [],
      };
      const seats = [];
      for (let measure = 0; measure < 4; measure += 1) {
        const seat = wordPortalSeat();
        seats.push(seat ? (seat.size ?? 56) : null);
        // React renders the ring where the seat says: pinned in the bar, or the corner.
        ring = {
          closest: (sel) => (sel === ".wp-return" ? ring : null),
          getBoundingClientRect: () =>
            seat
              ? rect(seat.left, seat.top, seat.size ?? 56, seat.size ?? 56)
              : rect(12, 772, 56, 56),
        };
      }
      assert.deepEqual(seats, [size, size, size, size], `${W}: ${seats.join(", ")}`);
    }
  } finally {
    globalThis.window = saved.window;
    globalThis.document = saved.document;
  }
});

test("a keyboard go lands focus on the entry it went to", () => {
  // Behaviour review 2026-12-04, finding 2: across pages focus stayed on
  // /world's heading (off screen), and on the archive's body.
  const ring = read("src/lib/word-portal-return.ts");
  const focus = ring.slice(
    ring.indexOf("export function focusWordPortalArrival"),
    ring.indexOf("// ---- where the ring sits on the record ----"),
  );
  assert.match(
    focus,
    /if \(!entry \|\| entry\.closest\("\[inert\]"\) \|\| !entry\.getClientRects\(\)\.length\) return;/,
  );
  assert.match(focus, /entry\.tabIndex = -1;/);
  assert.match(focus, /entry\.focus\(\{ preventScroll: true \}\);/);
  assert.match(focus, /performance\.now\(\) - started > 4000\) return stop\(\);/);
  assert.match(focus, /document\.addEventListener\("keydown", stop, true\);/);
  const host = read("src/components/portal/word-portal-host.tsx");
  // Keyboard goes only, to a term's own entry; pointer and touch goes are unchanged.
  assert.match(host, /arrivalFocus\.current = keyboard && term\.hash \? term\.hash : null;/);
  assert.match(
    host,
    /if \(entry\) \{\s*stopFocus\.current\?\.\(\);\s*stopFocus\.current = focusWordPortalArrival\(entry\);/,
  );
  assert.match(
    host,
    /stopAlign\.current\?\.\(\);\s*stopFocus\.current\?\.\(\);\s*\};\s*\}, \[router\]\);/,
  );
});

test("a roster card's marked name stays above the card's press area", () => {
  // Final review 2026-12-04, S3: on a wide desktop the card's 4:5 press area
  // for its file (z-index 3) reaches past the portrait onto the text, and
  // 天守閣 on シュザ's card took no hover or press.
  const strip = (css) => css.replace(/\/\*[\s\S]*?\*\//g, "");
  const areas = strip(read("src/styles-world-annex.css")).match(
    /\.wa-person \.wa-open::after\s*\{[^}]*\}/g,
  );
  assert.ok(areas?.length, "the card's press area");
  const over = Math.max(...areas.map((rule) => Number(rule.match(/z-index:\s*(\d+)/)?.[1] ?? 0)));
  assert.ok(over > 0, "the press area is layered");
  const sheet = strip(read("src/styles-word-portal.css"));
  const name = sheet.match(/\n\.wp-term:where\(\.wa-person \*\)\s*\{\s*z-index:\s*(\d+);\s*\}/);
  assert.ok(name, "the roster rule");
  assert.ok(Number(name[1]) > over, `the name (${name[1]}) is above the press area (${over})`);
  // Positioned, or the z-index would do nothing; and under the window's layer.
  assert.match(sheet, /\n\.wp-term\s*\{[^}]*position:\s*relative;/);
  assert.ok(Number(name[1]) < 2147480000);
});
