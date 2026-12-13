import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const gate = read("src/components/load-gate-controller.tsx");
const entry = read("src/components/ex-saga-driver/ex-saga-driver-entry.tsx");
const styles = read("src/components/ex-saga-driver/ex-saga-driver-entry.css");

test("EX-SAGA DRIVER navigation selects its own timed cover and reveal", () => {
  assert.match(gate, /"\/ex-saga-driver": "ex-saga-driver"/);
  assert.match(gate, /"ex-saga-driver":\s*\{\s*cover:\s*960,\s*reveal:\s*320\s*\}/);
  assert.match(
    gate,
    /className=\{`load-gate is-ex-saga-driver-dive is-\$\{phase\}`\}/,
  );
  assert.match(gate, /<ExSagaDriverEntry phase=\{phase\} tier=\{scene\?\.tier \?\? "reduced"\} \/>/);
  assert.match(gate, /aria-busy=\{phase === "covering"\}/);
  assert.match(gate, /aria-label=\{RIDER_DIVE_META\[variant\]\.label\}/);
  assert.match(gate, /callOnly:[\s\S]{0,160}diveVariant === "ex-saga-driver"/);
});

test("EX-SAGA DRIVER entry is decorative and receives the live phase and performance tier", () => {
  assert.match(entry, /export function ExSagaDriverEntry\(/);
  assert.match(entry, /data-phase=\{phase\}/);
  assert.match(entry, /data-tier=\{tier\}/);
  assert.match(entry, /aria-hidden="true"/);
  assert.match(entry, /className="exd-entry-diagram"/);
  assert.doesNotMatch(entry, /setTimeout|setInterval|requestAnimationFrame|addEventListener/);
});

test("EX-SAGA DRIVER motion is limited to the full tier and honors reduced motion", () => {
  assert.match(styles, /\.exd-entry\[data-tier="full"\]/);
  assert.match(styles, /@media\s*\(prefers-reduced-motion:\s*no-preference\)/);
  assert.match(styles, /@media\s*\(prefers-reduced-motion:\s*reduce\)/);
  assert.match(
    styles,
    /\.load-gate\.is-ex-saga-driver-dive\.is-revealing\s*\{\s*animation:\s*none;\s*opacity:\s*0;/,
  );
  const animatedRules = [...styles.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(([, , declarations]) => /\banimation\s*:/i.test(declarations))
    .map(([, selector]) => selector.trim());
  assert.ok(animatedRules.length > 0, "entry has finite transition and assembly motion");
  for (const selector of animatedRules) {
    assert.ok(
      selector.includes('.exd-entry[data-tier="full"]') ||
        selector.includes(".load-gate.is-ex-saga-driver-dive"),
      `animation selector is tier-gated or limited to the gate: ${selector}`,
    );
  }
  assert.doesNotMatch(styles, /animation:\s*[^;]*infinite/i);
});
