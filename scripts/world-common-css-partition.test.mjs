import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import postcss from "postcss";
import ts from "typescript";
import { compactStylesheetGroups } from "../src/lib/compact-stylesheet-groups.ts";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const imports = (css) => [...css.matchAll(/@import\s+"([^"]+)"\s*;/g)].map((match) => match[1]);
const source = read("src/lib/world-head.ts");
const compiled = ts.transpileModule(
  source.replace(
    /import (\w+) from "([^"]+)";/g,
    (_, name, path) => `const ${name} = ${JSON.stringify(path)};`,
  ),
  { compilerOptions: { module: ts.ModuleKind.CommonJS } },
).outputText;
const head = {};
new Function("exports", compiled)(head);

function declarations(css) {
  const result = [];
  postcss.parse(css).walkDecls((decl) => {
    const context = [];
    for (let node = decl.parent; node.type !== "root"; node = node.parent) {
      context.unshift(
        node.type === "rule" ? node.selector.replace(/\s+/g, " ") : `@${node.name} ${node.params}`,
      );
    }
    result.push(
      JSON.stringify([context, decl.prop, decl.value.replace(/\s+/g, ""), Boolean(decl.important)]),
    );
  });
  return result.sort();
}

test("the reusable World cascade keeps all original imports in place except isolated sovereign and partner rules", () => {
  const full = imports(read("src/styles-world.css"));
  const common = imports(read("src/styles-world-common.css"));
  assert.equal(full.filter((path) => path === "./styles-world/26.css").length, 1);
  assert.deepEqual(
    common,
    full
      .filter((path) => path !== "./styles-world/26.css")
      .map((path) => path.replace("/20.css", "/20-shared.css")),
  );
  assert.ok(
    common.includes("./styles-world/10.css"),
    "manager base rules retain their original cascade position",
  );
  assert.deepEqual(
    declarations(read("src/styles-world/20.css")),
    declarations(read("src/styles-world/20-shared.css") + read("src/styles-world/20-dossier.css")),
    "no sovereign selector, declaration, media condition or keyframe is lost or added",
  );
});

test("World signals and cascade-sensitive sovereign subjects stay in the shared sheet", () => {
  const shared = read("src/styles-world/20-shared.css");
  const dedicated = read("src/styles-world/20-dossier.css");
  assert.doesNotMatch(dedicated, /\.(?:signal|signal-apex|manager-[\w-]+)\b/);
  for (const subject of [
    ".signal.zeus-signal",
    ".signal-apex",
    ".is-sovereign .manager-topbar",
    ".is-sovereign .manager-portrait-frame",
    ".is-sovereign .manager-portrait-column::before",
    ".sovereign-status-copy p",
    ".sovereign-status::after",
    ".sovereign-emblem > i",
  ]) {
    assert.ok(shared.includes(subject), subject);
  }
  assert.match(dedicated, /\.sovereign-apex-seal/);
  assert.match(dedicated, /@keyframes sovereign/);
});

test("dossiers and every rider reuse the same common URL, while only the matching private route adds artwork", () => {
  const common = head.WORLD_BASE_STYLESHEET_LINK;
  assert.equal(common.href, "@/styles-world-common.css?url");
  assert.equal(head.WORLD_CORE_STYLESHEET_LINKS[0], common);
  assert.equal(head.DOSSIER_STYLESHEET_LINKS[0], common);
  assert.deepEqual(head.DOSSIER_STYLESHEET_LINKS.slice(0, 4), head.WORLD_CORE_STYLESHEET_LINKS);
  assert.ok(
    !head.createRiderHead("missing").links.some(({ rel }) => rel === "stylesheet"),
    "an unknown rider is a 404 and loads no dossier sheets",
  );
  for (const id of Object.keys(head.RIDER_ROUTE_META)) {
    const links = head.createRiderHead(id).links;
    assert.equal(links[0], common, id);
    assert.equal(
      links.some(({ href }) => href === "@/styles-world/26.css?url"),
      id === "leddic",
      id,
    );
    assert.ok(!links.some(({ href }) => href === "@/styles-world/20-dossier.css?url"), id);
    assert.equal(links.filter(({ href }) => href === common.href).length, 1, id);
    assert.ok(!links.some(({ href }) => href === "@/styles-world.css?url"), id);
  }
  assert.equal(head.SOVEREIGN_STYLESHEET_LINKS[0], common);
  assert.equal(head.SOVEREIGN_STYLESHEET_LINKS[1].href, "@/styles-world/20-dossier.css?url");
  assert.deepEqual(
    head.SOVEREIGN_STYLESHEET_LINKS.slice(2, 5),
    head.WORLD_CORE_STYLESHEET_LINKS.slice(1),
  );
  assert.match(read("src/routes/managers/zeus.tsx"), /\.\.\.SOVEREIGN_STYLESHEET_LINKS/);
});

test("World bundles only its contiguous programme and scene sheets around the shared motion and pickup URLs", () => {
  const route = {};
  const code = ts.transpileModule(read("src/routes/world.tsx"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  new Function("require", "exports", code)((name) => {
    if (name.endsWith(".css?url")) return { default: name };
    if (name === "@tanstack/react-router") return { createFileRoute: () => (config) => config };
    if (name === "@/lib/world-head") return head;
    if (name === "@/lib/compact-stylesheet-groups") return { compactStylesheetGroups };
    if (name === "@/lib/entry-artwork") return { WORLD_ENTER_ASSETS: ["poster"] };
    if (name === "@/lib/thumbnail-images") return { posterImage: (src) => ({ src }) };
    return {};
  }, route);

  const styles = route.Route.head().links.filter((link) => link.rel === "stylesheet");
  const url = (name) => `@/styles-${name}.css?url`;
  assert.deepEqual(styles.map(({ href }) => href), [
    ...head.WORLD_STYLESHEET_LINKS.map(({ href }) => href),
    url("world-programme-route"),
    url("motion-edition"),
    url("world-scenes"),
    head.PICKUP_CINEMA_STYLESHEET_LINK.href,
    url("world-chapters"),
    url("stage-world"),
    url("world-reading-chrome"),
    url("world-section-chrome"),
    url("world-mirage"),
    url("artwork-stage"),
    url("world-artwork-stage"),
    url("world-wall"),
  ]);
  const bundle = (name) => imports(read(`src/styles-${name}.css`));
  assert.deepEqual(bundle("world-programme-route"), [
    "./styles-world-programme.css",
    "./styles-world-programme-sections.css",
    "./styles-world-neo.css",
  ]);
  assert.deepEqual(bundle("world-scenes"), [
    "./styles-other-artwork.css",
    "./styles-world-reveal.css",
    "./styles-world-rising.css",
    "./styles-world-re-dive.css",
    "./styles-world-annex.css",
  ]);
});

test("Gallery keeps the World shell, menu and transition sheets in canonical order", () => {
  const common = imports(read("src/styles-world-common.css"));
  const gallery = imports(read("src/styles-world-gallery.css"));
  const sceneOnly = new Set(
    ["04", "05", "07", "10", "15", "16", "17", "20-shared", "32", "33"].map(
      (part) => `./styles-world/${part}.css`,
    ),
  );
  assert.deepEqual(
    gallery,
    common.filter((part) => !sceneOnly.has(part)),
  );
  assert.deepEqual(head.WORLD_SHARED_FINISH_LINKS, head.WORLD_CORE_STYLESHEET_LINKS.slice(1));
});

test("a foundation arriving after the shared finish sheets takes its direct-load place", () => {
  const common = head.WORLD_BASE_STYLESHEET_LINK.href;
  const subset = "@/styles-world-gallery.css?url";
  const finish = head.WORLD_SHARED_FINISH_LINKS.map(({ href }) => href);
  const galleryLinks = [{ rel: "stylesheet", href: subset }, ...head.WORLD_SHARED_FINISH_LINKS];
  const linksOf = (stylesheetLinks) =>
    head.createWorldHead({ title: "", description: "", stylesheetLinks }).links;
  assert.equal(linksOf(galleryLinks), galleryLinks, "the server response keeps the written list");

  const documentWith = (hrefs) => {
    const parent = { nodes: [] };
    const node = (href) => {
      const attributes = { href };
      return {
        parentNode: null,
        getAttribute: (name) => attributes[name] ?? null,
        setAttribute: (name, value) => (attributes[name] = value),
        addEventListener() {},
      };
    };
    parent.insertBefore = (child, before) => {
      child.parentNode = parent;
      parent.nodes.splice(parent.nodes.indexOf(before), 0, child);
    };
    parent.nodes = hrefs.map((href) => Object.assign(node(href), { parentNode: parent }));
    return {
      querySelectorAll: () => [...parent.nodes],
      createElement: () => node(null),
      order: () => parent.nodes.map((link) => link.getAttribute("href")),
    };
  };
  const within = (document, run) => {
    globalThis.document = document;
    try {
      return run();
    } finally {
      delete globalThis.document;
    }
  };

  // The Gallery after a World page reuses the World sheet where it stands.
  const afterWorld = documentWith(["root", common, ...finish, "world"]);
  assert.deepEqual(
    within(afterWorld, () => linksOf(galleryLinks)).map(({ href }) => href),
    [common, ...finish],
  );
  assert.deepEqual(afterWorld.order(), ["root", common, ...finish, "world"]);

  // A World page after a direct Gallery visit: the World sheet goes ahead of
  // the finish sheets, after the Gallery subset it completes.
  const afterGallery = documentWith(["root", subset, ...finish, "gallery"]);
  assert.equal(
    within(afterGallery, () => linksOf(head.WORLD_STYLESHEET_LINKS)),
    head.WORLD_STYLESHEET_LINKS,
  );
  assert.deepEqual(afterGallery.order(), ["root", subset, common, ...finish, "gallery"]);
  const placed = afterGallery.querySelectorAll()[2];
  assert.equal(placed.getAttribute("data-precedence"), "default");
  assert.equal(typeof placed._p?.then, "function", "the page still waits for the sheet");

  // Direct loads and arrivals from other pages are left to React's own order.
  for (const hrefs of [["root", common, ...finish], ["root", "library"]]) {
    const untouched = documentWith(hrefs);
    within(untouched, () => linksOf(head.WORLD_STYLESHEET_LINKS));
    assert.deepEqual(untouched.order(), hrefs);
  }
});
