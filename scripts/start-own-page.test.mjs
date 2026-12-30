import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { keepStartToOwnPage } from "./start-own-page.mjs";

const installed = readFileSync(
  new URL("../node_modules/@tanstack/react-start-client/dist/esm/hydrateStart.js", import.meta.url),
  "utf8",
);
const page = (name) => ({ name, ended: 0, h() { this.ended++; } });

/** Runs a version of the file with a start the test ends itself. */
function startWith(code, window) {
  const gate = Promise.withResolvers();
  const body = code
    .replace(/^import .*$/m, "")
    .replace(/^export .*$/m, "return hydrateStart$1;");
  const start = new Function("window", "hydrateStart", body)(window, () => gate.promise);
  return { done: start(), gate };
}

test("a start that ends late leaves the next page's start data alone", async () => {
  for (const [code, ended] of [[installed, 1], [keepStartToOwnPage(installed), 0]]) {
    const window = { $_TSR: page("left") };
    const { done, gate } = startWith(code, window);
    const next = page("next");
    window.$_TSR = next;
    gate.reject(new Error("import cancelled"));
    await assert.rejects(done, /import cancelled/);
    assert.equal(next.ended, ended);
  }
});

test("a page still ends its own start, also after a failure, and may have none", async () => {
  for (const settle of ["resolve", "reject"]) {
    const own = page("own");
    const { done, gate } = startWith(keepStartToOwnPage(installed), { $_TSR: own });
    gate[settle](settle === "reject" ? new Error("no") : "router");
    await done.catch(() => {});
    assert.equal(own.ended, 1, settle);
  }
  const { done, gate } = startWith(keepStartToOwnPage(installed), {});
  gate.resolve("router");
  assert.equal(await done, "router");
});

test("an update that ends the start in another way stops the build", () => {
  assert.throws(() => keepStartToOwnPage("export {}"), /ends its start in another way/);
  const config = readFileSync(new URL("../vite.config.ts", import.meta.url), "utf8");
  assert.match(config, /startOwnPagePlugin\(\),/);
});
