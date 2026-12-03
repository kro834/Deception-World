// 言葉の覗き穴 (word portal), batch 1 (owner 2026-12-03: 「案３と案５を実装して」).
// The marked names are derived from the cast roster, the owner's text renders
// byte-identically, and the window's geometry keeps it on screen and reachable.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { jsx } from "react/jsx-runtime";
import { renderToStaticMarkup } from "react-dom/server";
import { phraseElement } from "../src/lib/phrase-children.js";
import { PROSE_CAP, splitPhraseUnits } from "../src/lib/phrase-units.js";
import {
  WORLD_CAST_ROSTER,
  WORLD_EPISODE_NOTES,
} from "../src/components/world/world-annex-data.ts";
import { WORD_PORTAL_DOSSIER, WORD_PORTAL_TERMS } from "../src/lib/word-portal-terms.ts";
import { wordPortalNodes, wordPortalRecord } from "../src/lib/word-portal-text.ts";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

/** The 24 marks of batch 1 (PLAN.md §5): name ¶n, first mention per record. */
const FIXTURE = {
  "01": "月城悠真 1|ベル・アレイン 1|ローア 2|レックス・ロワ 2|リームー 2|無神千桐 3|在原華火 3|紅城真守 3|ジェームズ・スミス 3",
  "02": "ローア 1|リームー 1",
  "03": "リームー 1|シュザ 1|夜明護尊 2|ローア 3|月城悠真 8",
  "04": "ローア 1|夜明護尊 2|シュザ 6|無神千桐 15",
  "05": "シュザ 1|月城悠真 10|ローア 10",
  "06": "ローア 4",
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
    "batch 1 covers EP.01-06 only (EP.07 is sealed and has no synopsis)",
  );
  let total = 0;
  for (const episode of WORLD_EPISODE_NOTES) {
    const marks = [];
    wordPortalRecord(episode.synopsis).forEach((parts, index) =>
      parts.marks.forEach((term) => term && marks.push(`${term.name} ${index + 1}`)),
    );
    assert.equal(marks.join("|"), FIXTURE[episode.no], `EP.${episode.no}`);
    total += marks.length;
  }
  assert.equal(total, 24);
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
  html.replace(/<a class="wp-term" data-wp-term="[\w-]+">(<dw-u>[^<]*<\/dw-u>)<\/a>/g, "$1");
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
  const page = read("src/components/world/episode-page.tsx");
  assert.match(page, /<p className="ep-lead">\{lead\}<\/p>/);
  assert.match(page, /const lead = <WordPortalText parts=\{portal\[0\]\} from=\{from\} \/>;/);
  assert.match(page, /<WordPortalText parts=\{portal\[1 \+ index\]\} from=\{from\} \/>/);
  assert.match(
    page,
    /<WordPortalText parts=\{portal\[STORY_OPENING \+ index\]\} from=\{from\} \/>/,
  );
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
  assert.match(heads, /tag: partner\.tag,\n(?:\s+\/\/[^\n]*\n)+\s+quotes: \[\],/);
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
  pull,
  targetSize,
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
