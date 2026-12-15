import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { build, loadConfigFromFile } from "vite";

test("the browser shares one initial chunk and keeps lazy-only dependencies out of it", async () => {
  const file = fileURLToPath(new URL("../vite.config.ts", import.meta.url));
  const { config } = await loadConfigFromFile({ command: "build", mode: "production" }, file);
  const client = config.environments.client.build;
  // Each startup helper has a different set of importers. Only the two
  // dynamic entries need optional.js, so sharing alone must not pull it in.
  const modules = {
    "entry.js": `import { a } from "a.js"; import { b } from "b.js"; console.log(a, b);
      window.openLeft = () => import("left.js");
      window.openRight = () => import("right.js");`,
    "first.js": 'import { a } from "a.js"; console.log(a);',
    "second.js": 'import { b } from "b.js"; console.log(b);',
    "a.js": "export const a = Math.random();",
    "b.js": "export const b = Math.random();",
    "left.js": 'import { a } from "a.js"; import "optional.js"; console.log("left", a);',
    "right.js": 'import { b } from "b.js"; import "optional.js"; console.log("right", b);',
    "optional.js": 'console.log("lazy only");',
  };
  const { output } = await build({
    configFile: false,
    logLevel: "silent",
    plugins: [
      {
        name: "startup-fixture",
        resolveId: (id) => (Object.hasOwn(modules, id) ? id : null),
        load: (id) => modules[id],
      },
    ],
    build: {
      ...client,
      write: false,
      rolldownOptions: {
        ...client.rolldownOptions,
        input: ["entry.js", "first.js", "second.js"],
      },
    },
  });
  const chunks = output.filter((item) => item.type === "chunk");
  const entry = chunks.find((chunk) => chunk.facadeModuleId === "entry.js");
  const shared = chunks.find((chunk) => chunk.moduleIds.includes("a.js"));
  assert.ok(shared.moduleIds.includes("b.js"), "initial helpers need one request");
  assert.deepEqual(entry.imports, [shared.fileName]);
  assert.deepEqual(shared.imports, []);
  assert.equal(entry.dynamicImports.length, 2);
  for (const id of ["left.js", "right.js", "optional.js"]) {
    const chunk = chunks.find((item) => item.moduleIds.includes(id));
    assert.ok(chunk && chunk !== entry && chunk !== shared, `${id} stays lazy`);
  }
});
