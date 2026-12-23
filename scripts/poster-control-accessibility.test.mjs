import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const home = readFileSync(
  new URL("../src/components/world/world-home.tsx", import.meta.url),
  "utf8",
);

test("poster autoplay and speculative loading pause while controls have focus", () => {
  assert.match(
    home,
    /const \[posterControlsFocused, setPosterControlsFocused\] = useState\(false\)/,
  );
  const autoplay = home.slice(
    home.indexOf("    if (locked || ambientPaused || motionReduced"),
    home.indexOf("  useEffect(() => {\n    if (!ambientPaused)"),
  );
  assert.match(
    autoplay,
    /if \(posterControlsFocused \|\| posterResetting \|\| posterFailure !== null\) return/,
  );
  assert.match(autoplay, /const canAdvance = \(\) =>[\s\S]*?!posterControlsFocusedRef\.current/);
  assert.match(autoplay, /if \(canAdvance\(\)\) warm = loadPoster/);
  assert.match(
    autoplay,
    /if \(!canAdvance\(\)\) return;\s*const shown = ready && \(await goPoster\(nextIndex, \{ canShow: canAdvance \}\)\)/,
  );
  assert.match(autoplay, /shuffling,\s*posterControlsFocused,/);
  assert.match(
    home,
    /onFocusCapture=\{\(\) => \{\s*posterControlsFocusedRef\.current = true;\s*setPosterControlsFocused\(true\)/,
  );
  assert.match(
    home,
    /if \(event\.currentTarget\.contains\(event\.relatedTarget\)\) return;\s*posterControlsFocusedRef\.current = false;\s*setPosterControlsFocused\(false\)/,
  );
});

test("poster controls are named and automatic rotations do not create live announcements", () => {
  assert.match(home, /aria-label="ポスターをシャッフル（SHUFFLE POSTER）"/);
  assert.match(home, /aria-label="先頭のポスターへ戻る（RESET）"/);
  assert.match(home, /aria-label="表示中のポスター"/);
  assert.match(home, /aria-live=\{locked \|\| posterControlsFocused \? "polite" : "off"\}/);
  assert.match(home, /aria-atomic="true"/);
});

test("shuffle keeps keyboard focus while suppressing intermediate announcements", () => {
  const button = home.slice(
    home.indexOf('className="poster-shuffle dw-control-surface"'),
    home.indexOf("onClick={shufflePoster}"),
  );
  assert.match(button, /aria-disabled=\{shuffling\}/);
  assert.doesNotMatch(button, /\sdisabled=\{/);
  assert.match(home, /if \(ambientPaused \|\| shuffleActive\.current\) return/);
  assert.match(home, /<output[\s\S]*?aria-busy=\{shuffling \|\| posterResetting\}/);
});

test("only the icon of a poster button turns; the button's words stay upright", () => {
  // The words of 「SHUFFLE POSTER」 and 「SHUFFLING...」 are spans too, inside the
  // state label. A descendant selector stood them on their head on keyboard focus
  // and spun them while the posters were being shuffled.
  assert.match(home, /<b className="world-stage-state-label" aria-hidden="true">\s*<span/);
  const css = readFileSync(new URL("../src/styles-world/03.css", import.meta.url), "utf8");
  const moving = [...css.matchAll(/([^{}]*)\{([^{}]*)\}/g)].filter(
    ([, selector, body]) =>
      /\.poster-(?:shuffle|reset|lock)[^,]*(?::focus-visible|\[aria-busy)[^,]*\sspan/.test(selector) &&
      /(?:^|[\s;])(?:transform|rotate|animation)\s*:\s*(?!none)/.test(body),
  );
  assert.ok(moving.length >= 3, "the icon still turns on focus and while busy");
  for (const [, selector] of moving) assert.match(selector, /> span\s*$/);
});
