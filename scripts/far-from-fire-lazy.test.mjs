import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const root = fileURLToPath(new URL("../", import.meta.url));

function resolveLocal(from, specifier) {
  const bare = specifier.split("?")[0];
  const base = bare.startsWith("@/") ? resolve(root, "src", bare.slice(2)) : resolve(dirname(from), bare);
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, `${base}.js`, `${base}/index.ts`])
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  throw new Error(`${relative(root, from)}: cannot resolve ${specifier}`);
}

/** Static, value-carrying imports only: what a route chunk loads up front.
 * import() calls and type-only imports do not count. */
function staticImports(file) {
  const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
  const found = [];
  for (const statement of source.statements) {
    const declaration = ts.isImportDeclaration(statement) || ts.isExportDeclaration(statement) ? statement : null;
    if (!declaration?.moduleSpecifier || !ts.isStringLiteral(declaration.moduleSpecifier)) continue;
    if (ts.isImportDeclaration(declaration) && declaration.importClause?.isTypeOnly) continue;
    if (ts.isExportDeclaration(declaration) && declaration.isTypeOnly) continue;
    const specifier = declaration.moduleSpecifier.text;
    if (!specifier.startsWith(".") && !specifier.startsWith("@/")) continue;
    if (/\.(css|webp|png|jpe?g|svg|woff2?)(\?|$)/.test(specifier)) continue;
    found.push(resolveLocal(file, specifier));
  }
  return found;
}

function staticClosure(entry) {
  const seen = new Set();
  const stack = [resolve(root, entry)];
  while (stack.length) {
    const file = stack.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    stack.push(...staticImports(file));
  }
  return new Set([...seen].map((file) => relative(root, file).replaceAll("\\", "/")));
}

test("FAR FROM's fire masks stay out of the page's first load", () => {
  const closure = staticClosure("src/routes/far-from-saga.tsx");
  // The walk does reach the form switch and the suit-up loader...
  assert.ok(closure.has("src/lib/far-from-form-ignition.ts"));
  assert.ok(closure.has("src/lib/far-from-assembly.ts"));
  // ...but not the fire, its masks (about 175 KB) or their inflater's caller.
  for (const lazy of [
    "src/lib/far-from-fire-masks.ts",
    "src/lib/far-from-flame-field.ts",
    "src/lib/far-from-form-combustion.ts",
    "src/lib/far-from-assembly-engine.ts",
  ])
    assert.equal(closure.has(lazy), false, `${lazy} is imported statically by /far-from-saga`);
});

test("the form switch still loads the fire before its first frame", () => {
  const ignition = readFileSync(resolve(root, "src/lib/far-from-form-ignition.ts"), "utf8");
  assert.match(ignition, /import\("\.\/far-from-form-combustion\.ts"\)/);
  assert.match(ignition, /import\("\.\/far-from-flame-field\.ts"\)/);
  assert.match(
    ignition,
    /Promise\.all\(\[from\.decode\(\), to\.decode\(\)\]\)\.then\(loadFireModules\)\.then\(\(\[combustion\]\) => \{\s*if \(disposed \|\| animationEnded\) return;\s*drawFarFromFormCombustion = combustion\.drawFarFromFormCombustion;/,
  );
  // The suit-up engine imports the same fire, so its idle prewarm fetches it.
  assert.ok(staticClosure("src/lib/far-from-assembly-engine.ts").has("src/lib/far-from-fire-masks.ts"));
});
