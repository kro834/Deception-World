import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";
import { chromium, webkit } from "playwright";
import { patchPageErrors } from "./helpers/webkit-outside-script.mjs";

const REFUSED = "Cross-origin script load denied by Cross-Origin Resource Sharing policy.";
const OUTSIDE = "https://grok.com/grok-app-builder/extensions.js";
const OWN = "http://127.0.0.1:4597";

/** What a check hears, and whether the run is failed, for these events in turn. */
async function hear(events, engine = webkit) {
  class Page extends EventEmitter {
    url = () => `${OWN}/world`;
    context = () => ({ browser: () => ({ browserType: () => engine }) });
  }
  const page = new Page();
  const heard = [];
  page.on("pageerror", (error) => heard.push(error.message));
  patchPageErrors(page);
  const before = process.exitCode;
  for (const [event, value, type = "script"] of events) {
    if (event === "pageerror") page.emit(event, new Error(value));
    else page.emit(event, { url: () => value, resourceType: () => type });
  }
  page.emit("close");
  const failed = process.exitCode === 1;
  process.exitCode = before;
  return { heard, failed };
}

test("a script refused by another site is not a fault of the page, in either order", async () => {
  const error = ["pageerror", REFUSED];
  const request = ["requestfailed", OUTSIDE];
  for (const events of [[error, request], [request, error]])
    assert.deepEqual(await hear(events), { heard: [], failed: false });
});

test("every other page error still reaches the check", async () => {
  const error = ["pageerror", REFUSED];
  for (const events of [
    [error],
    [error, ["requestfailed", `${OWN}/assets/index.js`]],
    [error, ["requestfailed", "https://fonts.gstatic.com/a.woff2", "font"]],
    [error, error, ["requestfailed", OUTSIDE]],
  ])
    assert.deepEqual(await hear(events), { heard: [REFUSED], failed: true });
  const own = [["requestfailed", OUTSIDE], ["pageerror", "x is not a function"]];
  assert.deepEqual(await hear(own), { heard: ["x is not a function"], failed: false });
  assert.deepEqual((await hear([error, ["requestfailed", OUTSIDE]], chromium)).heard, [REFUSED]);
});
