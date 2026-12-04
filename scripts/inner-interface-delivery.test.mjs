import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { compactStylesheetGroups } from "../src/lib/compact-stylesheet-groups.ts";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("every non-opening interface sheet shares one build asset without reordering the cascade", async () => {
  const root = await read("../src/routes/__root.tsx");
  const sheet = await read("../src/styles-inner-interface.css");
  const filenames = [...sheet.matchAll(/^@import "\.(\/styles-[\w-]+\.css)";$/gm)].map((m) => m[1]);
  assert.equal(filenames.length, 14);
  const imports = new Map([...root.matchAll(/import (\w+) from "(?:\.\.|@)(\/styles-[\w-]+\.css)\?url";/g)].map((m) => [m[1], m[2]]));
  const group = root.match(/href: innerInterfaceCss, members: \[([^\]]+)\]/);
  assert.ok(group, "missing non-opening CSS group");
  const members = group[1].match(/\w+/g);
  assert.deepEqual(members.map((key) => imports.get(key)), filenames);
  const source = root.slice(root.indexOf("{ rel: \"manifest\""), root.indexOf("href: matches.some", root.indexOf("{ rel: \"manifest\"")));
  const original = [...source.matchAll(/rel: "stylesheet", href: (\w+)/g)].map((m) => m[1]);
  assert.deepEqual(members, original);
  const links = ["before", ...original, "stageShellCss", "after"].map((href) => ({ rel: "stylesheet", href }));
  assert.deepEqual(compactStylesheetGroups(links, [{ href: "bundle", members }]).map((l) => l.href),
    ["before", "bundle", "stageShellCss", "after"]);
  assert.match(root, /\]\s*:\s*\[\s*\/\/ Continuous run[\s\S]*?href: innerInterfaceCss/);
});
