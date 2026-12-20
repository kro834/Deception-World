import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

const source = (path) => new URL(`../src/${path}`, import.meta.url);
const read = (path) => readFileSync(source(path), "utf8");

test("controls do not mount a pointer tracker or a pointer-light layer", () => {
  assert.equal(existsSync(source("components/world/use-liquid-pointer-light.ts")), false);
  for (const path of [
    "components/world/use-world-mode.ts",
    "components/world/liquid-rail.tsx",
    "components/world/world-home.tsx",
    "components/world/world-chrome.tsx",
    "components/world/manager-stub.tsx",
    "components/world/rider-page.tsx",
    "components/command-deck/home-side-menu.tsx",
    "components/dream-chapter/dream-chapter.tsx",
    "components/final-stage/final-stage.tsx",
    "routes/form-archive.tsx",
  ]) {
    assert.doesNotMatch(
      read(path),
      /useLiquidPointerLight|LiquidPointerGlow|data-liquid-pointer|--liquid-pointer-|liquid-pointer-glow/,
      path,
    );
  }
});

test("the rail indicator and its lazy boot are independent of optical rendering", () => {
  for (const path of ["lib/liquid/vert.glsl", "lib/liquid/frag.glsl"]) {
    assert.equal(existsSync(source(path)), false, path);
  }
  const indicator = read("components/world/liquid-rail.tsx");
  assert.match(indicator, /className="rail-indicator-fill"/);
  assert.doesNotMatch(indicator, /lg-lens-target|liquid-contact-|liquid-lens-reflection|<canvas/);
  const runtime = read("lib/liquid/boot.js") + read("lib/liquid/boot-after-paint.ts");
  assert.doesNotMatch(
    runtime,
    /\.glsl|WebGL|GlassRenderer|bootLiquidGlass|railTexture|getContext\(|--liquid-lens-|data-button-style|liquid-glass-action/i,
  );
});
