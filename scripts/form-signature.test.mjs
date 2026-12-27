import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { woff2Glyphs } from "./font-subsets/woff2-glyphs.mjs";

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const forms = read("src/components/world/rider-page.tsx");
const pickup = read("src/components/world/manager-stub.tsx");
const signature =
  read("src/components/world/form-signature.tsx") +
  read("src/components/world/form-signature-state.ts");
const css = read("src/styles-form-signature.css");

test("only Explom and Kemonohen opt into their distinct presentation", () => {
  assert.match(forms, /sub: "エクスプロム",\s*theme: "explom"/);
  assert.match(forms, /sub: "犭フォーム",\s*theme: "kemonohen"/);
  assert.equal(forms.match(/theme: "explom"/g)?.length, 1);
  assert.equal(forms.match(/theme: "kemonohen"/g)?.length, 1);
  assert.match(forms.slice(forms.indexOf("partnerForms.map")), /theme: form.theme/);
  assert.equal(pickup.match(/data-form-theme=\{rider.theme\}/g)?.length, 2);
  assert.match(pickup, /data-form-theme=\{f.theme\}/);
  // Owner (2026-10-23): Explom and 犭 open through their own covers too; only ungated forms open at once.
  assert.match(pickup, /if \(!gate\) \{\s*showDialog\(source\);\s*return;/);
  assert.match(pickup, /const gate = formGate\(rider\.theme\)/);
});

test("signature arrivals are local, finite, disposable, and never hide the art", () => {
  assert.match(signature, /if \(!node \|\| !isSignatureForm\(theme\)\) return/);
  assert.match(signature, /threshold: 0/);
  assert.match(signature, /observer.disconnect\(\)/);
  assert.match(signature, /return \(\) => observer.disconnect\(\)/);
  assert.match(signature, /!\("IntersectionObserver" in window\)/);
  assert.match(signature, /aria-hidden="true"/);
  assert.doesNotMatch(signature, /requestAnimationFrame|setInterval|addEventListener\("scroll"/);
  assert.doesNotMatch(css, /\binfinite\b|filter:\s*(?:blur|url)|animation:[^;]*(?:width|height)/);
  assert.match(css, /prefers-reduced-motion: no-preference/);
  assert.match(css, /data-world-effects="economy"/);
  assert.match(css, /forced-colors: active/);
  assert.doesNotMatch(css, /> img\s*\{[^}]*opacity:\s*0/);
});

test("special type is small, local, licensed, and loaded on only the two rider routes", () => {
  let total = 0;
  // Kemonohen Brush was re-cut on 2026-12-04 with 犭 drawn from 狂's radical.
  for (const [face, file] of [
    ["explom-display", "explom-display-20261018"],
    ["kemonohen-brush", "kemonohen-brush-20261204"],
  ]) {
    const bytes = readFileSync(new URL(`../public/fonts/${file}.woff2`, import.meta.url));
    assert.ok(css.includes(`url("/fonts/${file}.woff2")`), `${file} is the linked file`);
    assert.equal(bytes.subarray(0, 4).toString(), "wOF2");
    total += bytes.length;
    assert.match(read(`public/fonts/${face}-OFL.txt`), /SIL OPEN FONT LICENSE/);
  }
  assert.ok(total < 12_000, `local subsets are ${total} bytes`);
  // Yuji Syuku has no 犭 (U+72AD); the re-cut file carries one so the form's
  // name, its calls and the seal stay in the brush face.
  const brush = readFileSync(
    new URL("../public/fonts/kemonohen-brush-20261204.woff2", import.meta.url),
  );
  const glyphs = woff2Glyphs(
    brush,
    [..."犭フォーム"].map((ch) => ch.codePointAt(0)),
  );
  assert.ok(
    glyphs.every((g) => g > 0),
    `Kemonohen Brush glyphs for 犭フォーム: ${glyphs}`,
  );
  assert.equal(woff2Glyphs(brush, [0x4e00])[0], 0, "the cmap reader reports a missing character");
  // オーバーゼッツ カスタム's mechanical face (2026-10-24): two more subsets.
  let custom = 0;
  // The kana and kanji subset was re-cut on 2026-12-04 (ノ and the attribute kanji).
  for (const [face, file] of [
    ["custom-mech-latin", "custom-mech-latin-20261024"],
    ["custom-mech-jp", "custom-mech-jp-20261204"],
  ]) {
    const bytes = readFileSync(new URL(`../public/fonts/${file}.woff2`, import.meta.url));
    assert.ok(css.includes(`url("/fonts/${file}.woff2")`), `${file} is the linked file`);
    assert.equal(bytes.subarray(0, 4).toString(), "wOF2");
    custom += bytes.length;
    assert.match(read(`public/fonts/${face}-OFL.txt`), /SIL OPEN FONT LICENSE/);
  }
  assert.ok(custom < 10_000, `custom subsets are ${custom} bytes`);
  assert.equal(css.match(/font-display: swap/g)?.length, 4);
  assert.doesNotMatch(css, /https?:\/\//);
  const head = read("src/lib/world-head.ts");
  assert.match(
    head,
    /id === "over-zeztz" \|\| id === "leddic"\s*\? \[\.\.\.dossierLinks, \{ rel: "stylesheet", href: formSignatureCssUrl \}\]/,
  );
  const common = head.slice(
    head.indexOf("export const DOSSIER_STYLESHEET_LINKS"),
    head.indexOf("type WorldHeadInput"),
  );
  assert.doesNotMatch(common, /formSignatureCssUrl/);
});

test("a stalled dialog ornament settles at the CSS deadline without affecting a reopened dialog", async () => {
  const { runInNewContext } = await import("node:vm");
  const { default: ts } = await import("typescript");
  const exports = {};
  const timers = new Map();
  const source = read("src/components/world/form-signature.tsx");
  runInNewContext(
    ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
    }).outputText,
    {
      exports,
      require: () => ({}),
      window: {
        setTimeout(callback, ms) {
          assert.equal(ms, 850);
          timers.set(callback, ms);
          return callback;
        },
        clearTimeout: (callback) => timers.delete(callback),
      },
    },
  );
  const finished = [];
  const animation = (animationName, endTime, playState = "running") => ({
    animationName,
    playbackRate: 1,
    playState,
    effect: { getComputedTiming: () => ({ endTime }) },
    finish: () => finished.push(animationName),
  });
  const dialog = {
    open: true,
    isConnected: true,
    querySelector(selector) {
      assert.equal(selector, ".form-pickup-panel > .form-signature");
      return {
        getAnimations: ({ subtree }) => {
          assert.equal(subtree, true);
          return [
            animation("signature-crack", 540),
            animation("signature-pressure", 850),
            animation("signature-paused", 600, "paused"),
            animation("signature-complete", 480, "finished"),
            animation("other", 4000),
          ];
        },
      };
    },
  };
  const cancel = exports.settleSignature(dialog);
  assert.deepEqual(finished, []);
  cancel();
  assert.equal(timers.size, 0);
  exports.settleSignature(dialog);
  assert.equal(timers.size, 1);
  for (const callback of timers.keys()) callback();
  assert.deepEqual(finished, ["signature-crack", "signature-pressure"]);
  dialog.open = false;
  for (const callback of timers.keys()) callback();
  assert.equal(finished.length, 2);
  assert.equal(exports.settleSignature({ querySelector: () => null }), undefined);
});
