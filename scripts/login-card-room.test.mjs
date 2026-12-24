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
  assert.match(
    page,
    /loginMode === "broker"\s*\? \(\{ "--dw-acc-choices": GROK_PROVIDERS\.length \}/,
  );
});

// Production signs in with a form. On a wide window, and on a phone on its
// side, the title rose by 133px (50px) when the two fields arrived.
test("the login card keeps the room of its form as well", () => {
  const css = read("src/styles-account-login.css").replace(/\/\*[\s\S]*?\*\//g, "");
  const rule = (selector) => {
    const start = css.indexOf(`${selector} {`);
    assert.ok(start >= 0, selector);
    return css.slice(start, css.indexOf("}", start));
  };
  const px = (text, property) => Number(new RegExp(`${property}:\\s*(\\d+)px`).exec(text)?.[1]);
  const label = rule(".dw-account-form label");
  const words = 16 * 0.9375 * 1.5;
  assert.match(label, /font-size: 0\.9375rem;[\s\S]*line-height: 1\.5;/);
  const field = words + px(label, "gap") + px(rule(".dw-account-form input"), "min-height");
  const submit = 50 + px(rule('.dw-account-form button[type="submit"]'), "margin-top");
  const mode = px(rule(".dw-account-form .dw-account-mode"), "min-height");
  const gap = px(rule(".dw-account-actions"), "gap");
  assert.equal(
    px(rule('.dw-account-checking[data-login-mode="local"]'), "min-height"),
    2 * field + submit + mode + 3 * gap,
  );
  assert.match(read("src/components/account/login-page.tsx"), /data-login-mode=\{loginMode\}/);
});
