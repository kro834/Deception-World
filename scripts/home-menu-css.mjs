// The side menu's stylesheet for "/" (owner 2026-12-17, O3: 「全てやって」).
//
// Every other page links the shared menu cascade (the interface, the stage
// shell, the chrome and the World core sheets). "/" links its own dashboard
// sheets instead: they carry the same html/body/button rules and tokens
// under other values, so linking the shared sheets there would restyle the
// dashboard. This step reads the shared cascade at build time, in the order
// the menu pages link it, and keeps only what the menu can use:
//
//   - every rule whose selector can match an element of the menu (the
//     trigger, the scrim, the panel, the announcements dialog) without a
//     page around it: a selector that needs a class or an id the menu's own
//     markup never carries (a page's bar, a page's shell) is left out, and
//     one that names no menu element at all (a bare `button`, `a`, `*`) is
//     scoped to the menu with a `:where()`, which weighs nothing;
//   - from the html/body/:root rules, the custom properties and inherited
//     values, re-targeted to the menu's roots in a cascade layer, so they
//     stand where inheritance stands on the other pages: below every rule
//     that styles a menu element itself;
//   - the @keyframes, @property and @counter-style that those rules use.
//
// The rules keep their order, their weight and their @media/@supports
// wrappers, so the menu resolves on "/" as it does on the other pages. The
// result is served by the Vite plugin below: the whole menu in place of the
// stub src/styles-home-menu.css (linked once the dashboard has painted or at
// the first press), and the bar's trigger inside the dashboard's own sheet
// (src/styles-command-deck-route.css), so it always follows the sheets it is
// read from. scripts/home-menu-css.test.mjs pins the contract.
import { readFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import postcss from "postcss";
import { simples, splitList } from "./glass-selector-buckets.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** The shared menu cascade, in the order every menu page links it
 * (src/routes/__root.tsx, then WORLD_CORE_STYLESHEET_LINKS in
 * src/lib/world-head.ts). styles.css (Tailwind) comes before it on every
 * route, "/" included, so it is not repeated. */
export const HOME_MENU_CASCADE = [
  "src/styles-inner-interface.css",
  "src/styles-stage-shell.css",
  "src/styles-site-chrome.css",
  "src/styles-control-optics.css",
  "src/styles-world-common.css",
  "src/styles-world-addon.css",
  "src/styles-film-direction.css",
  "src/styles-dossier-reader.css",
];

/** What "/" links itself: a name defined here and, differently, in the
 * cascade (an animation, a registered property) would change the dashboard
 * once the menu sheet arrives, so the build stops on it. */
export const HOME_ROUTE_SHEETS = [
  "src/styles-opening-platform.css",
  "src/styles-opening-interface.css",
  "src/styles-name-words.css",
  "src/styles-font-subsets-display.css",
  "src/styles-artwork-stage.css",
  "src/styles-command-deck-route.css",
];

/** The menu's markup: SideMenuLayer and SideMenuTrigger, the parts they
 * render, and the scripts that add classes or ids to them. Every word in
 * these files counts as a class or id the menu may carry (more than it
 * does, never fewer); `prefix-${…}` counts as a prefix. */
export const HOME_MENU_MARKUP = [
  "src/components/world/world-chrome.tsx",
  "src/components/command-deck/home-side-menu.tsx",
  "src/components/world/liquid-rail.tsx",
  "src/components/world/ui-vector-icon.tsx",
  "src/components/world/render-quality-control.tsx",
  "src/components/world/external-cinema-link.tsx",
  "src/components/world/world-chapter-marker.ts",
  "src/components/name-text.tsx",
  "src/components/screening-ended.tsx",
  "src/components/zeus-button-toggle.tsx",
  "src/components/button-style-toggle.tsx",
  "src/components/ipad-menu-mode.tsx",
  "src/components/library/library-controls.tsx",
  "src/components/load-gate.tsx",
  "src/lib/menu-page-context.ts",
  "src/lib/menu-section-focus.ts",
  "src/lib/atlas-scene-image.ts",
  "src/lib/phrase-children.js",
  "src/lib/phrase-fit.js",
  "src/lib/press-feedback.js",
  "src/lib/glass-chrome.js",
  "src/lib/ring-motion.js",
  "src/lib/dynamic-gui.js",
  "src/lib/fx-motion.js",
];

/** The trigger's own markup (SideMenuTrigger / HomeMenuTrigger). */
export const HOME_TRIGGER_CLASSES = [
  "side-panel-trigger",
  "ios26-glass",
  "liquid-pointer-glow",
  "side-panel-trigger-convergence",
  "side-panel-trigger-ring",
  "side-panel-trigger-glyph",
];

const PARTS = {
  menu: {
    roots: "#site-side-panel, .side-panel-scrim, #site-announcement-dialog, .side-panel-trigger",
    scope:
      "#site-side-panel, #site-side-panel *, .side-panel-scrim, .side-panel-scrim *, " +
      "#site-announcement-dialog, #site-announcement-dialog *, .side-panel-trigger, .side-panel-trigger *",
  },
  trigger: {
    roots: ".side-panel-trigger",
    scope: ".side-panel-trigger, .side-panel-trigger *",
  },
};

/** The cascade layer that stands in for inheritance from html and body. */
export const HOME_MENU_INHERIT_LAYER = "dw-home-menu-inherit";

// Properties that inherit by default (CSS specs, plus the WebKit ones the
// site sets on html/body). Custom properties inherit unless registered with
// `inherits: false`, which @property below keeps.
const INHERITED = new Set(
  `azimuth border-collapse border-spacing caption-side caret-color color color-scheme cursor
  direction dominant-baseline empty-cells fill fill-opacity fill-rule font font-family
  font-feature-settings font-kerning font-language-override font-optical-sizing font-palette
  font-size font-size-adjust font-stretch font-style font-synthesis font-synthesis-position
  font-synthesis-small-caps font-synthesis-style font-synthesis-weight font-variant
  font-variant-alternates font-variant-caps font-variant-east-asian font-variant-emoji
  font-variant-ligatures font-variant-numeric font-variant-position font-variation-settings
  font-weight forced-color-adjust hanging-punctuation hyphenate-character hyphenate-limit-chars
  hyphens image-orientation image-rendering letter-spacing line-break line-height list-style
  list-style-image list-style-position list-style-type math-depth math-shift math-style
  orphans overflow-wrap paint-order pointer-events print-color-adjust quotes ruby-align
  ruby-position shape-rendering speak stroke stroke-dasharray stroke-dashoffset
  stroke-linecap stroke-linejoin stroke-miterlimit stroke-opacity stroke-width tab-size
  text-align text-align-last text-anchor text-autospace text-combine-upright
  text-decoration-skip-ink text-emphasis text-emphasis-color text-emphasis-position
  text-emphasis-style text-indent text-justify text-orientation text-rendering text-shadow
  text-size-adjust text-spacing-trim text-transform text-underline-offset
  text-underline-position text-wrap text-wrap-mode text-wrap-style visibility white-space
  white-space-collapse widows word-break word-spacing word-wrap writing-mode
  -webkit-font-smoothing -moz-osx-font-smoothing -webkit-text-size-adjust
  -webkit-tap-highlight-color -webkit-text-fill-color -webkit-text-stroke
  -webkit-text-stroke-color -webkit-text-stroke-width -webkit-touch-callout
  -webkit-line-break -webkit-locale -webkit-hyphens -webkit-text-security
  -webkit-print-color-adjust -webkit-ruby-position -webkit-text-emphasis
  -webkit-text-emphasis-color -webkit-text-emphasis-position -webkit-text-emphasis-style
  -webkit-text-orientation -webkit-writing-mode -webkit-user-modify`.split(/\s+/),
);

function load(file, seen = []) {
  const absolute = resolve(root, file);
  if (seen.includes(absolute)) throw new Error(`home menu css: @import cycle at ${file}`);
  const sheet = postcss.parse(readFileSync(absolute, "utf8"), { from: absolute });
  sheet.walkAtRules("import", (rule) => {
    const match = /^["'](\.{1,2}\/[^"']+\.css)["']$/.exec(rule.params.trim());
    // A layered, conditional or remote @import would need its own wrapper.
    if (!match) throw new Error(`home menu css: unsupported @import ${rule.params} in ${file}`);
    const inner = load(relative(root, resolve(dirname(absolute), match[1])), [...seen, absolute]);
    rule.replaceWith(inner.nodes);
  });
  return sheet;
}

/** Top-level compounds of a complex selector (combinators dropped). */
function compounds(complex) {
  const parts = [];
  let depth = 0;
  let quote = "";
  let start = 0;
  for (let i = 0; i < complex.length; i++) {
    const c = complex[i];
    if (quote) {
      if (c === quote) quote = "";
      continue;
    }
    if (c === '"' || c === "'") quote = c;
    else if (c === "(" || c === "[") depth++;
    else if (c === ")" || c === "]") depth--;
    else if (depth === 0 && /[\s>+~]/.test(c)) {
      if (i > start) parts.push(complex.slice(start, i));
      start = i + 1;
    }
  }
  if (start < complex.length) parts.push(complex.slice(start));
  return parts.filter(Boolean);
}

/** The simple selectors of a compound (`*` and `&` included), or null. */
function parts(compound) {
  const lead = /^[*&]+/.exec(compound)?.[0] ?? "";
  const rest = compound.slice(lead.length);
  const list = rest ? simples(rest) : [];
  return list ? [...lead, ...list] : null;
}

const pseudoName = (simple) => /^::?([\w-]+)/.exec(simple)?.[1].toLowerCase() ?? "";
const inner = (simple) => simple.slice(simple.indexOf("(") + 1, -1);
const LIST_PSEUDOS = new Set(["is", "where", "matches", "-webkit-any"]);
const LEGACY_PSEUDO_ELEMENTS = new Set(["before", "after", "first-line", "first-letter"]);
const isPseudoElement = (simple) =>
  simple.startsWith("::") ||
  (simple[0] === ":" && LEGACY_PSEUDO_ELEMENTS.has(pseudoName(simple)));

function vocabulary(files) {
  const words = new Set();
  const prefixes = new Set();
  const tags = new Set(["a", "dw-u", "wbr"]);
  for (const file of files) {
    const text = readFileSync(resolve(root, file), "utf8");
    for (const [word] of text.matchAll(/-{0,2}[A-Za-z_][\w-]*/g)) words.add(word);
    for (const [, prefix] of text.matchAll(/([A-Za-z_][\w-]*-)\$\{/g)) prefixes.add(prefix);
    for (const [, tag] of text.matchAll(/<([a-z][a-z0-9-]*)[\s>/]/g)) tags.add(tag);
  }
  return {
    name: (name) => words.has(name) || [...prefixes].some((prefix) => name.startsWith(prefix)),
    tag: (tag) => tags.has(tag.toLowerCase()),
    word: (word) => words.has(word),
  };
}

/** Could some element matching this compound belong to the menu (or be the
 * html/body around it)? Only a class or an id outside the menu's markup
 * says no; `:not()` and `:has()` never require one. */
function compoundPossible(compound, known) {
  const list = parts(compound);
  if (!list) return true;
  const type = list.find((simple) => /^[a-z]/i.test(simple))?.toLowerCase();
  // html and body carry the site's state (family, effects, open dialogs…).
  if (type === "html" || type === "body" || list.some((simple) => pseudoName(simple) === "root"))
    return true;
  if (type && !known.tag(type)) return false;
  for (const simple of list) {
    if (simple[0] === "." || simple[0] === "#") {
      if (!known.name(simple.slice(1))) return false;
    } else if (simple[0] === "[") {
      // data-* and aria-* are written as they are named in the markup.
      const attribute = /^\[\s*((?:data|aria)-[\w-]+)/i.exec(simple)?.[1];
      if (attribute && !known.word(attribute.toLowerCase())) return false;
    } else if (simple[0] === ":" && LIST_PSEUDOS.has(pseudoName(simple)) && simple.includes("(")) {
      if (!splitList(inner(simple)).some((arg) => complexPossible(arg, known))) return false;
    }
  }
  return true;
}

function complexPossible(complex, known) {
  return compounds(complex).every((compound) => compoundPossible(compound, known));
}

const ANCHOR = /^(?:#site-side-panel|#site-announcement-dialog|\.side-panel[\w-]*|\.site-announcement[\w-]*)$/;

/** Does every match of this complex selector sit in the menu already? */
function anchored(complex) {
  return compounds(complex).some((compound) =>
    (parts(compound) ?? []).some(
      (simple) =>
        ANCHOR.test(simple) ||
        (simple[0] === ":" &&
          LIST_PSEUDOS.has(pseudoName(simple)) &&
          simple.includes("(") &&
          splitList(inner(simple)).every(anchored)),
    ),
  );
}

/** html, body or :root as the subject: the page around the menu. */
function rootSubject(complex) {
  const list = parts(compounds(complex).at(-1) ?? "");
  if (!list) return false;
  const type = list.find((simple) => /^[a-z]/i.test(simple))?.toLowerCase();
  return (
    (type === "html" || type === "body" || list.some((simple) => pseudoName(simple) === "root")) &&
    !list.some((simple) => simple[0] === "." || simple[0] === "#" || isPseudoElement(simple))
  );
}

/** html or body (with a pseudo-element) as the subject. */
function pageSubject(complex) {
  const list = parts(compounds(complex).at(-1) ?? "") ?? [];
  const type = list.find((simple) => /^[a-z]/i.test(simple))?.toLowerCase();
  return type === "html" || type === "body" || list.some((simple) => pseudoName(simple) === "root");
}

/** Every menu page is a World-mode page (useWorldMode sets
 * html[data-mode="world"]) of a family the shared chrome lists; "/" is
 * neither (html[data-family="opening"], no data-mode), so its menu reads
 * "/" as a World page. `:is(A, B)` weighs what A weighs, so the order of
 * the cascade is kept. */
export function asMenuPage(selector) {
  return selector.replace(
    /\[\s*data-(family|mode)\s*=\s*(["']?)world\2\s*\]/g,
    (_, name) => `:is([data-${name}="world"], [data-family="opening"])`,
  );
}

/** The selector with `:where(scope)` on its subject, before any pseudo-element. */
function scoped(complex, scope) {
  const subject = compounds(complex).at(-1);
  const at = complex.lastIndexOf(subject);
  const list = parts(subject);
  if (!list) throw new Error(`home menu css: cannot scope ${complex}`);
  const cut = list.findIndex(isPseudoElement);
  const head = cut < 0 ? list.join("") : list.slice(0, cut).join("");
  const tail = cut < 0 ? "" : list.slice(cut).join("");
  return `${complex.slice(0, at)}${head}:where(${scope})${tail}`;
}

function wrap(node, children) {
  const copy = node.clone({ nodes: [] });
  copy.append(children);
  return copy;
}

/** Walk a container, sorting its rules into the menu's and the inherited ones. */
function sortRules(container, known, part, names) {
  const menu = [];
  const inherit = [];
  for (const node of container.nodes ?? []) {
    if (node.type === "rule") {
      const kept = [];
      const rooted = [];
      for (const written of node.selectors) {
        const complex = asMenuPage(written);
        if (rootSubject(complex)) {
          if (complexPossible(complex, known)) rooted.push(complex);
        } else if (pageSubject(complex)) {
          // html::before, body::-webkit-scrollbar…: never a menu element.
        } else if (complexPossible(complex, known)) {
          kept.push(anchored(complex) ? complex : scoped(complex, PARTS[part].scope));
        }
      }
      if (kept.length) menu.push(node.clone({ selectors: kept }));
      if (rooted.length) {
        const declarations = (node.nodes ?? []).filter(
          (child) =>
            child.type === "decl" &&
            (child.prop.startsWith("--") || INHERITED.has(child.prop.toLowerCase())),
        );
        if (declarations.length)
          inherit.push(
            postcss.rule({
              selectors: rooted.map((complex) => `${complex} :where(${PARTS[part].roots})`),
              nodes: declarations.map((child) => child.clone()),
            }),
          );
      }
    } else if (node.type === "atrule") {
      const name = node.name.toLowerCase();
      if (/keyframes$/.test(name)) names.keyframes.set(node.params.trim(), node);
      else if (name === "property") names.properties.set(node.params.trim(), node);
      else if (name === "counter-style") names.counters.set(node.params.trim(), node);
      else if (["media", "supports", "container", "layer", "starting-style", "scope", "document"].includes(name) && node.nodes) {
        const sorted = sortRules(node, known, part, names);
        if (sorted.menu.length) menu.push(wrap(node, sorted.menu));
        if (sorted.inherit.length) inherit.push(wrap(node, sorted.inherit));
      }
      // @font-face, @import (inlined), @charset, @page: not the menu's.
    }
  }
  return { menu, inherit };
}

function definitions(files) {
  const names = { keyframes: new Map(), properties: new Map(), counters: new Map() };
  for (const file of files) {
    load(file).walkAtRules((node) => {
      const name = node.name.toLowerCase();
      const key = node.params.trim();
      if (/keyframes$/.test(name)) names.keyframes.set(key, node);
      else if (name === "property") names.properties.set(key, node);
      else if (name === "counter-style") names.counters.set(key, node);
    });
  }
  return names;
}

const normal = (node) => node.toString().replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s+/g, " ").trim();

/** Build the menu's ("menu") or the bar trigger's ("trigger") sheet for "/". */
export function buildHomeMenuCss(part = "menu") {
  if (!PARTS[part]) throw new Error(`home menu css: unknown part ${part}`);
  const markup = vocabulary(HOME_MENU_MARKUP);
  const trigger = new Set(HOME_TRIGGER_CLASSES);
  const known =
    part === "menu"
      ? markup
      : { ...markup, name: (name) => trigger.has(name), tag: (tag) => /^(?:button|span|i)$/i.test(tag) };
  const names = { keyframes: new Map(), properties: new Map(), counters: new Map() };
  const menu = [];
  const inherit = [];
  for (const file of HOME_MENU_CASCADE) {
    const sorted = sortRules(load(file), known, part, names);
    menu.push(...sorted.menu);
    inherit.push(...sorted.inherit);
  }

  // Custom properties from html/body that the menu uses, directly or
  // through another one (and any the menu's scripts read).
  const references = (value) => [...value.matchAll(/var\(\s*(--[\w-]+)/g)].map((m) => m[1]);
  const wanted = new Set();
  const take = (value) => references(value).forEach((name) => wanted.add(name));
  for (const node of menu) node.walkDecls((decl) => take(`${decl.prop.startsWith("--") ? "" : ""}${decl.value}`));
  for (const node of [...names.keyframes.values()]) node.walkDecls((decl) => take(decl.value));
  for (;;) {
    const before = wanted.size;
    for (const node of inherit)
      node.walkDecls((decl) => {
        if (decl.prop.startsWith("--") && (wanted.has(decl.prop) || markup.word(decl.prop)))
          take(decl.value);
      });
    if (wanted.size === before) break;
  }
  for (const node of inherit)
    node.walkDecls((decl) => {
      if (decl.prop.startsWith("--") && !wanted.has(decl.prop) && !markup.word(decl.prop))
        decl.remove();
    });
  const prune = (container) => {
    container.walk((node) => {
      if ((node.type === "rule" || node.type === "atrule") && node.nodes && !node.nodes.length)
        node.remove();
    });
  };
  for (let pass = 0; pass < 4; pass++) inherit.forEach(prune);
  inherit.splice(
    0,
    inherit.length,
    ...inherit.filter((node) => !node.nodes || node.nodes.length),
  );

  // The names the kept rules use.
  const used = postcss.root();
  used.append([...inherit, ...menu].map((node) => node.clone()));
  const text = used.toString();
  const words = new Set(text.match(/-{0,2}[A-Za-z_][\w-]*/g));
  const home = definitions(HOME_ROUTE_SHEETS);
  const needed = (kind) =>
    [...names[kind]].filter(([key]) => words.has(key)).map(([key, node]) => {
      const there = home[kind].get(key);
      if (there && normal(there) !== normal(node))
        throw new Error(
          `home menu css: @${node.name} ${key} differs between the menu cascade and "/"; ` +
            "the menu sheet would change the dashboard",
        );
      return node.clone();
    });

  const out = postcss.root();
  out.append(
    postcss.comment({
      text: ` Generated at build time by scripts/home-menu-css.mjs (${part}) from ${HOME_MENU_CASCADE.join(", ")}. Do not edit. `,
    }),
  );
  if (inherit.length)
    out.append(postcss.atRule({ name: "layer", params: HOME_MENU_INHERIT_LAYER, nodes: inherit }));
  out.append(needed("properties"), needed("counters"), needed("keyframes"), menu);
  out.walkComments((comment) => {
    if (comment.parent !== out) comment.remove();
  });
  return out.toString();
}

/** The source sheets a build of the menu sheets reads (for the dev watcher). */
export function homeMenuCssSources() {
  const files = new Set();
  const visit = (file) => {
    const absolute = resolve(root, file);
    if (files.has(absolute)) return;
    files.add(absolute);
    const text = readFileSync(absolute, "utf8");
    for (const [, path] of text.matchAll(/@import\s+["'](\.{1,2}\/[^"']+\.css)["']/g))
      visit(relative(root, resolve(dirname(absolute), path)));
  };
  [...HOME_MENU_CASCADE, ...HOME_ROUTE_SHEETS].forEach(visit);
  for (const file of HOME_MENU_MARKUP) files.add(resolve(root, file));
  return [...files];
}

const MENU_SHEET = resolve(root, "src/styles-home-menu.css");
const DASHBOARD_SHEET = resolve(root, "src/styles-command-deck-route.css");
const TRIGGER_MARK = "/* dw-home-menu-trigger */";

/** Vite: the menu sheet is served in place of its stub, and the trigger's
 * rules are appended to the dashboard's own sheet (after its @imports, so
 * they follow the dashboard's rules), in dev and in the build. A sheet
 * reached through @import is read from disk, not through this hook, so the
 * trigger is added to the importing sheet instead. */
export function homeMenuCssPlugin() {
  const watch = (context) => {
    for (const file of homeMenuCssSources()) context.addWatchFile(file);
  };
  return {
    name: "deception-world:home-menu-css",
    enforce: "pre",
    load(id) {
      const [path, query = ""] = id.split("?");
      // `?url` is Vite's own wrapper; it re-imports the sheet, which lands here.
      if (path !== MENU_SHEET || /(?:^|&)url(?:&|=|$)/.test(query)) return null;
      watch(this);
      return buildHomeMenuCss("menu");
    },
    transform(code, id) {
      const [path, query = ""] = id.split("?");
      if (path !== DASHBOARD_SHEET || /(?:^|&)url(?:&|=|$)/.test(query)) return null;
      if (!code.includes(TRIGGER_MARK))
        throw new Error(`home menu css: ${TRIGGER_MARK} missing from the dashboard sheet`);
      watch(this);
      return { code: code.replace(TRIGGER_MARK, buildHomeMenuCss("trigger")), map: null };
    },
    handleHotUpdate({ file, server }) {
      if (!homeMenuCssSources().includes(file)) return;
      for (const sheet of [MENU_SHEET, DASHBOARD_SHEET])
        for (const module of server.moduleGraph.getModulesByFile(sheet) ?? [])
          server.moduleGraph.invalidateModule(module);
    },
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const part = process.argv[2] ?? "menu";
  process.stdout.write(buildHomeMenuCss(part));
}
