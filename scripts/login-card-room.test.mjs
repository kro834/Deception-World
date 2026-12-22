import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

// The card is centred on the page. While the session was being checked it was
// 66px shorter, so it grew and moved up 33px when the buttons arrived.
test("the login card keeps the room of its sign-in buttons while the session is checked", () => {
  const css = read("src/styles-account-login.css").replace(/\/\*[\s\S]*?\*\//g, "");
  const number = (selector, property) => {
    const rule = new RegExp(`(?:^|\\})\\s*${selector}[^{}]*\\{([^}]*)\\}`).exec(css)?.[1] ?? "";
    return Number(new RegExp(`(?:^|;)\\s*${property}:\\s*(\\d+)px`).exec(rule)?.[1]);
  };
  const gap = number("\\.dw-account-actions ", "gap");
  const button = number("\\.dw-account-actions button\\.is-primary,", "min-height");
  assert.ok(gap > 0 && button > 0);
  const [, step, last] =
    /\.dw-account-checking \{\s*min-height: calc\(var\(--dw-acc-choices, 0\) \* (\d+)px - (\d+)px\);/.exec(
      css,
    );
  assert.equal(Number(step), button + gap);
  assert.equal(Number(last), gap);

  const page = read("src/components/account/login-page.tsx");
  assert.match(page, /loginMode === "broker"\s*\? \(\{ "--dw-acc-choices": GROK_PROVIDERS\.length \}/);
});
