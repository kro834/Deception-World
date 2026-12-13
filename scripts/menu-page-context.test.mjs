import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import { defaultParseSearch, defaultStringifySearch } from "@tanstack/react-router";
import { readFileSync } from "node:fs";
import { EPISODE_ROUTE_META } from "../src/lib/episode-route-meta.ts";
import { EPISODE_THUMBNAILS } from "../src/lib/thumbnail-images.ts";
import {
  getMenuPageContext,
  markCurrentMenuSection,
  preferredMenuRow,
} from "../src/lib/menu-page-context.ts";

function node(href, top = 0, height = 300, width = 600) {
  const attrs = new Map(href ? [["href", href]] : []);
  return {
    getAttribute: (name) => attrs.get(name) ?? null,
    setAttribute: (name, value) => attrs.set(name, value),
    removeAttribute: (name) => attrs.delete(name),
    getBoundingClientRect: () => ({ top, height, width, bottom: top + height }),
  };
}
function fixture(path = "/rexonance-saga", activeHref = "#assembly", ids = ["top", "assembly", "stages"]) {
  const rows = ids.map((id) => node(`${path}#${id}`));
  const sections = new Map([
    [ids[0], node(null, -1200, 1800)],
    [ids[1], node(null, -200)],
    [ids[2], node(null, 700)],
  ]);
  const active = activeHref ? [node(activeHref)] : [];
  const doc = {
    getElementById: (id) => sections.get(id),
    querySelectorAll: () => active,
    documentElement: { clientHeight: 900 },
  };
  const page = node(path);
  page.setAttribute("aria-current", "page");
  const panel = {
    ownerDocument: doc,
    contains: (item) => rows.includes(item),
    querySelectorAll: () => rows,
    querySelector(selector) {
      if (selector.includes('aria-current="location"'))
        return rows.find((row) => row.getAttribute("aria-current") === "location") ?? null;
      if (selector.includes('aria-current="page"')) return page;
      return null;
    },
  };
  return { panel, rows, sections, active, page };
}

test("search, library, tours and archive resolve their own real local targets", () => {
  for (const [path, expected] of [
    ["/search", ["search-title", "record-results-heading"]],
    ["/library", ["library-main", "library-browser", "my-library", "inquiry"]],
    ["/gallery-tours", ["main", "gallery-tour-catalogue"]],
    ["/gallery", ["gallery-top", "gallery-collection"]],
    ["/form-archive", ["archive-switcher"]],
    // 2026-11-23: owner removed the DOGS archive (「DOGS archiveは消して」)
  ]) {
    const page = getMenuPageContext(path);
    assert.deepEqual(
      page.sections.map(([id]) => id),
      expected,
    );
    assert.ok(page.title && page.image);
    assert.equal(getMenuPageContext(`${path}/`), page);
  }
  assert.equal(getMenuPageContext("/world"), undefined);
});

test("the exhibition menu resolves its own room, selected work and artwork shelf", () => {
  const page = getMenuPageContext("/exhibition");
  assert.equal(page?.title, "原画のある展示室");
  const targets = [
    ["main", "src/routes/exhibition.tsx"],
    ["exhibition-current-work", "src/routes/exhibition.tsx"],
    ["exhibition-shelf-heading", "src/components/exhibition/exhibition-artwork-browser.tsx"],
  ];
  assert.deepEqual(page.sections.map(([id]) => id), targets.map(([id]) => id));
  for (const [id, file] of targets) {
    const source = readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
    assert.match(source, new RegExp(`id="${id}"`));
  }
});

test("only published episodes get local contents, each with its own title and cover", () => {
  const source = readFileSync(
    new URL("../src/components/world/episode-page.tsx", import.meta.url),
    "utf8",
  );
  const headings = [...source.matchAll(/<h2 id="(ep-[a-z]+)-title">([^<]+)<\/h2>/g)].map(
    ([, id, label]) => [id, label],
  );
  assert.equal(headings.length, 4);
  for (const { no, title, src } of EPISODE_ROUTE_META) {
    const path = `/world/ep/${no}`;
    const page = getMenuPageContext(path);
    assert.equal(page?.title, `EP.${no}「${title}」`, path);
    assert.equal(page.image, EPISODE_THUMBNAILS[src].variants[0].path, path);
    assert.deepEqual(page.sections.map(([id, label]) => [id, label]), headings, path);
    assert.equal(getMenuPageContext(`${path}/`), page);
  }
  assert.equal(getMenuPageContext("/world/ep/99"), undefined);
  assert.equal(getMenuPageContext("/riders/saga"), undefined);
});

test("the page's current local chapter wins over the duplicate site launcher", () => {
  const f = fixture();
  markCurrentMenuSection(f.panel, "/rexonance-saga");
  assert.equal(preferredMenuRow(f.panel), f.rows[1]);
  assert.equal(f.rows[1].getAttribute("aria-current"), "location");
  assert.equal(f.rows[0].getAttribute("aria-current"), null);
});

test("local mark supports complete same-page URLs but ignores another page's current link", () => {
  const f = fixture("/final-stage", "/final-stage#stages");
  markCurrentMenuSection(f.panel, "/final-stage");
  assert.equal(preferredMenuRow(f.panel), f.rows[2]);
  f.active[0] = node("/world#stages");
  markCurrentMenuSection(f.panel, "/final-stage");
  assert.equal(preferredMenuRow(f.panel), f.rows[1]);
});

test("without an observed mark, the nearest visible section at the reading line wins", () => {
  const f = fixture("/rexonance-saga", null);
  // Outer #top also spans the viewport; it must not swallow the inner chapter.
  markCurrentMenuSection(f.panel, "/rexonance-saga");
  assert.equal(preferredMenuRow(f.panel), f.rows[1]);
  f.sections.set("stages", node(null, 200));
  markCurrentMenuSection(f.panel, "/rexonance-saga");
  assert.equal(preferredMenuRow(f.panel), f.rows[2]);
  assert.equal(f.rows[1].getAttribute("aria-current"), null);
});

test("missing or hidden sections cannot become the current chapter", () => {
  const f = fixture("/gallery-tours", null);
  f.sections.delete("assembly");
  f.sections.set("stages", node(null, 200, 0));
  markCurrentMenuSection(f.panel, "/gallery-tours");
  assert.equal(preferredMenuRow(f.panel), f.rows[0]);
  f.sections.set("top", node(null, 0, 0));
  markCurrentMenuSection(f.panel, "/gallery-tours");
  assert.equal(preferredMenuRow(f.panel), f.page);
  f.sections.clear();
  markCurrentMenuSection(f.panel, "/gallery-tours");
  assert.equal(preferredMenuRow(f.panel), f.page);
});

test("opening the menu never rewrites hashes or scrolls the page to mark a chapter", () => {
  const f = fixture();
  const before = f.rows.map((row) => row.getAttribute("href"));
  markCurrentMenuSection(f.panel, "/rexonance-saga");
  assert.deepEqual(
    f.rows.map((row) => row.getAttribute("href")),
    before,
  );
});

test("archive is a single research destination, and same-page links preserve active query state", () => {
  const source = readFileSync(
    new URL("../src/components/world/world-chrome.tsx", import.meta.url),
    "utf8",
  );
  const find = source.slice(
    source.indexOf("<p>FIND A RECORD</p>"),
    source.indexOf("<LibraryCurrentButton"),
  );
  const system = source.slice(source.indexOf("<p>SYSTEM</p>"), source.indexOf("<ZeusButtonToggle"));
  assert.match(find, /to="\/form-archive"/);
  assert.doesNotMatch(system, /to="\/form-archive"/);
  assert.match(source, /search=\{\(previous\) => previous\}/);
});

const currentHref = "https://deception.invalid/search?q=zeus#record-results-heading";

function menuLinkFixture(href = currentHref, destination = currentHref) {
  const source = readFileSync(
    new URL("../src/components/world/world-chrome.tsx", import.meta.url),
    "utf8",
  );
  const tree = ts.createSourceFile(
    "menu.tsx",
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const declaration = tree.statements.find(
    (node) => ts.isFunctionDeclaration(node) && node.name?.text === "MenuSectionLink",
  );
  const compiled = ts.transpileModule(
    `${declaration.getText(tree)}; globalThis.render = MenuSectionLink;`,
    {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.None,
        jsx: ts.JsxEmit.React,
      },
    },
  ).outputText;
  const pending = [];
  const context = {
    Link: "router-link",
    URL,
    window: { location: { href } },
    useRouter: () => ({}),
    useRef: (current) => ({ current }),
    useEffect: () => {},
    focusMenuSectionAfterNavigation(options) {
      pending.push(options);
      return () => {};
    },
    React: { createElement: (type, props) => ({ type, props }) },
  };
  vm.runInNewContext(compiled, context);
  let closes = 0;
  const target = new URL(destination);
  const link = context.render({
    pathname: target.pathname,
    id: target.hash.slice(1),
    label: "検索結果",
    code: "RESULTS",
    onNavigate: () => closes++,
  });
  return { ...link, pending, closes: () => closes };
}

test("real local-link query callback preserves numeric, symbolic and literally quoted search strings", () => {
  const { props } = menuLinkFixture();
  for (const q of ["123", "true", "null", '"Saga"', "サーガ & 光+影#1", "001"]) {
    const state = { q, category: "all", shown: 48 };
    const next = props.search(state);
    assert.equal(next, state);
    assert.deepEqual({ ...defaultParseSearch(defaultStringifySearch(next)) }, state);
  }
  const tour = { tour: "starlight", work: "g113" };
  assert.equal(props.search(tour), tour);
});

test("local menu lookup follows router casing without changing the URL or selected artwork", () => {
  for (const path of ["/Exhibition", "/Gallery-Tours", "/EX-SAGA-DRIVER", "/World/EP/01"]) {
    const page = getMenuPageContext(path.toLowerCase());
    assert.ok(page, path);
    assert.equal(getMenuPageContext(path), page, path);
    assert.equal(getMenuPageContext(`${path}/`), page, path);
  }
  assert.equal(getMenuPageContext("/World/EP/99"), undefined);
  for (const pathname of ["/exhibition", "/Exhibition"]) {
    const destination = new URL(`${pathname}?work=g113#exhibition-shelf-heading`, currentHref);
    const { props } = menuLinkFixture(destination.href, destination.href);
    const selected = { work: "g113" };
    assert.equal(props.to, pathname);
    assert.equal(props.hash, "exhibition-shelf-heading");
    assert.equal(props.search(selected), selected);
  }
});

test("local menu activation closes once; modified clicks preserve native behavior and the open menu", () => {
  const link = menuLinkFixture();
  for (const variant of [
    { ctrlKey: true },
    { metaKey: true },
    { shiftKey: true },
    { altKey: true },
    { button: 1 },
    { defaultPrevented: true },
  ]) {
    link.props.onClick({ button: 0, currentTarget: { href: currentHref }, ...variant });
  }
  assert.equal(link.closes(), 0);
  assert.equal(link.pending.length, 0);
  const currentTarget = { href: currentHref.replace("zeus", "saga") };
  link.props.onClick({ button: 0, detail: 1, currentTarget });
  assert.equal(link.closes(), 1);
  assert.equal(link.pending.length, 0, "a different URL keeps ordinary link navigation");
  link.props.onClick({ button: 0, detail: 0, currentTarget, preventDefault() {} });
  assert.equal(link.closes(), 2);
  assert.equal(typeof link.pending[0].navigate, "function");
  assert.equal(link.props.hash, "record-results-heading");
});

test("reselecting the same menu URL skips history and moves focus only for keyboard activation", () => {
  for (const detail of [0, 1]) {
    const link = menuLinkFixture();
    let prevented = false;
    link.props.onClick({
      button: 0,
      detail,
      currentTarget: { href: currentHref },
      preventDefault() {
        prevented = true;
      },
    });
    assert.equal(prevented, true);
    assert.equal(link.closes(), 1);
    assert.equal(link.pending.length, 1);
    assert.equal(link.pending[0].navigate, undefined);
    assert.equal(link.pending[0].moveFocus, detail === 0);
  }
});

for (const detail of [0, 1]) {
  const input = detail === 0 ? "keyboard" : "tap";
  test(`library ${input} recognizes a chapter revisit across space encodings only`, () => {
    const page = "https://deception.invalid/library";
    const entry = `${page}?kind=chapter&q=CASE%202#my-library`;
    const canonical = `${page}${defaultStringifySearch(defaultParseSearch(new URL(entry).search))}#my-library`;
    assert.equal(canonical, `${page}?kind=chapter&q=CASE+2#my-library`);
    for (const [href, revisit] of [
      [entry, true],
      [entry.replace("%20", "%2B"), false],
      [entry.replace("kind=chapter&q=CASE%202", "q=CASE%202&kind=chapter"), false],
      [entry.replace("#my-library", "#library-browser"), false],
    ]) {
      const link = menuLinkFixture(href, canonical);
      let prevented = false;
      link.props.onClick({
        button: 0,
        detail,
        currentTarget: { href: canonical },
        preventDefault() {
          prevented = true;
        },
      });
      assert.equal(link.closes(), 1);
      assert.equal(prevented, revisit || detail === 0, href);
      if (revisit || detail === 0) {
        assert.equal(link.pending.length, 1, href);
        assert.equal(link.pending[0].moveFocus, detail === 0, href);
        assert.equal(typeof link.pending[0].navigate, revisit ? "undefined" : "function", href);
      } else {
        assert.equal(link.pending.length, 0, "a new tap destination uses ordinary link navigation");
      }
    }
  });
}

test("dossier current-file priority remains intact outside page-local menu contexts", () => {
  const f = fixture();
  markCurrentMenuSection(f.panel, "/rexonance-saga");
  assert.equal(preferredMenuRow(f.panel, false), f.page);
  assert.equal(preferredMenuRow(f.panel, true), f.rows[1]);
});


test("the story link is selected on the cover and the chapter after a scroll or deep link", () => {
  const f = fixture("/world/ep/06", "#ep-guide", ["ep-story", "ep-guide", "ep-gallery"]);
  const doc = f.panel.ownerDocument;
  doc.defaultView = { scrollY: 0 };
  doc.location = { hash: "" };
  markCurrentMenuSection(f.panel, "/world/ep/06");
  assert.equal(preferredMenuRow(f.panel), f.page);
  doc.location.hash = "#ep-guide";
  assert.equal(preferredMenuRow(f.panel), f.rows[1]);
  doc.location.hash = "";
  doc.defaultView.scrollY = 830;
  assert.equal(preferredMenuRow(f.panel), f.rows[1]);
});
