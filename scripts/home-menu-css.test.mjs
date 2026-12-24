// "/" carries the site's side menu (owner 2026-12-17, O3: 「全てやって」). Its
// sheet is generated from the shared menu cascade (scripts/home-menu-css.mjs);
// these checks pin what that sheet may and may not do, and that the bar's
// trigger on "/" stays SideMenuTrigger's markup.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import postcss from "postcss";
import {
  asMenuPage,
  buildHomeMenuCss,
  HOME_MENU_CASCADE,
  HOME_MENU_INHERIT_LAYER,
} from "./home-menu-css.mjs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const menu = postcss.parse(buildHomeMenuCss("menu"));
const trigger = postcss.parse(buildHomeMenuCss("trigger"));
const MENU = /#site-side-panel|#site-announcement-dialog|\.side-panel[\w-]*|\.site-announcement[\w-]*/;
const SCOPE = ":where(#site-side-panel, #site-side-panel *, .side-panel-scrim, .side-panel-scrim *, #site-announcement-dialog, #site-announcement-dialog *, .side-panel-trigger, .side-panel-trigger *)";

function styleRules(root) {
  const rules = [];
  root.walkRules((rule) => {
    for (let parent = rule.parent; parent && parent.type !== "root"; parent = parent.parent)
      if (parent.type === "atrule" && (/keyframes$/i.test(parent.name) || parent.name === "layer"))
        return;
    if (rule.parent?.type === "rule") return; // nested under a menu rule
    rules.push(rule);
  });
  return rules;
}

test("the menu sheet reads the shared cascade in the order the menu pages link it", () => {
  const root = read("src/routes/__root.tsx");
  const worldHead = read("src/lib/world-head.ts");
  // The shared interface, the stage shell, the chrome, the optics…
  for (const sheet of ["styles-inner-interface", "styles-stage-shell", "styles-site-chrome", "styles-control-optics"])
    assert.ok(root.includes(`${sheet}.css?url`), `${sheet} is a root sheet`);
  // …then the World core every menu page links.
  assert.match(worldHead, /WORLD_CORE_STYLESHEET_LINKS[\s\S]*WORLD_BASE_STYLESHEET_LINK,\s*WORLD_ADDON_STYLESHEET_LINK,\s*\{ rel: "stylesheet", href: filmDirectionCssUrl \},\s*\{ rel: "stylesheet", href: dossierReaderCssUrl \}/);
  assert.deepEqual(HOME_MENU_CASCADE, [
    "src/styles-inner-interface.css",
    "src/styles-stage-shell.css",
    "src/styles-site-chrome.css",
    "src/styles-control-optics.css",
    "src/styles-world-common.css",
    "src/styles-world-addon.css",
    "src/styles-film-direction.css",
    "src/styles-dossier-reader.css",
  ]);
});

test("every rule of the menu sheet can only match the menu", () => {
  const rules = styleRules(menu);
  assert.ok(rules.length > 1000, "the shared menu rules are carried");
  for (const rule of rules)
    for (const selector of rule.selectors)
      assert.ok(
        MENU.test(selector.replace(/:not\((?:[^()]|\([^()]*\))*\)/g, "")) || selector.includes(SCOPE),
        `unscoped selector in the menu sheet: ${selector}`,
      );
});

test("the trigger's rules in the dashboard sheet only match the trigger", () => {
  const scope = ":where(.side-panel-trigger, .side-panel-trigger *)";
  for (const rule of styleRules(trigger))
    for (const selector of rule.selectors)
      assert.ok(
        /\.side-panel-trigger/.test(selector.replace(/:not\((?:[^()]|\([^()]*\))*\)/g, "")) || selector.includes(scope),
        `unscoped selector in the trigger's rules: ${selector}`,
      );
});

test("html/body values reach the menu as inheritance does: in a layer, on its roots", () => {
  for (const root of [menu, trigger]) {
    const layers = root.nodes.filter(
      (node) => node.type === "atrule" && node.name === "layer" && node.params === HOME_MENU_INHERIT_LAYER,
    );
    assert.equal(layers.length, 1);
    layers[0].walkRules((rule) => {
      for (const selector of rule.selectors) assert.match(selector, / :where\([^)]*\)$/);
    });
    layers[0].walkDecls((decl) => {
      assert.ok(
        decl.prop.startsWith("--") || /^(?:color|font|letter|line|text|word|white|-webkit|cursor|visibility|direction|writing|tab|hyphens|quotes|list|caret|accent|color-scheme|pointer|paint|image|orphans|widows|overflow-wrap)/.test(decl.prop),
        `a non-inherited property is re-targeted: ${decl.prop}`,
      );
    });
  }
});

test("'/' reads as a World page for the menu without changing a rule's weight", () => {
  assert.equal(
    asMenuPage('html[data-family="world"] body .side-panel'),
    'html:is([data-family="world"], [data-family="opening"]) body .side-panel',
  );
  assert.equal(
    asMenuPage('html[data-mode="world"] :is(.side-panel-trigger, .side-panel-close)'),
    'html:is([data-mode="world"], [data-family="opening"]) :is(.side-panel-trigger, .side-panel-close)',
  );
  assert.equal(asMenuPage('html[data-family="dream"] .x'), 'html[data-family="dream"] .x');
});

test("the generated sheets carry no page selector and no glass sheet", () => {
  const text = menu.toString();
  assert.doesNotMatch(text, /\.command-deck/);
  assert.doesNotMatch(text, /@import/);
  assert.doesNotMatch(trigger.toString(), /#site-side-panel/);
});

test("the dashboard sheet takes the bar grammar and the trigger's rules last", () => {
  const sheet = read("src/styles-command-deck-route.css");
  assert.ok(sheet.trimEnd().endsWith("/* dw-home-menu-trigger */"));
  // Owner 2026-11-20: one full-width bar, 64/76px, the trigger one gutter in.
  assert.match(sheet, /min-height: var\(--dw-header-h, 64px\)/);
  assert.match(sheet, /--home-bar-gutter: max\(clamp\(16px, 4vw, 72px\), env\(safe-area-inset-right, 0px\)\)/);
  assert.match(sheet, /height: calc\(var\(--dw-header-h, 64px\) - 1px\)/);
  const own = sheet.slice(sheet.indexOf("@import \"./styles-home-directory.css\";"));
  assert.doesNotMatch(own, /animation|transition|backdrop-filter/);
});

test("the trigger on '/' is SideMenuTrigger's markup and input contract", () => {
  const chrome = read("src/components/world/world-chrome.tsx");
  const home = read("src/components/command-deck/home-side-menu.tsx");
  const event = /SIDE_MENU_OPEN_INPUT_EVENT = "([^"]+)"/.exec(chrome)?.[1];
  assert.ok(event);
  assert.ok(home.includes(`const HOME_SIDE_MENU_OPEN_INPUT_EVENT = "${event}"`));
  const markup = (source, from) => {
    const start = source.indexOf("<button", source.indexOf(from));
    return source
      .slice(start, source.indexOf("</button>", start))
      // Compare the normal-state fallback with the shared button. The slow
      // and retry labels are separately exercised in a real browser.
      .replace(/aria-label=\{feedback\?\.label \?\? ("[^"]+")\}/, "aria-label=$1")
      .replace(/\{\s*`side-panel-trigger dw-control-surface\$\{[^}]*\}[^`]*`\s*\}/, '"side-panel-trigger dw-control-surface"')
      .match(/className=[^\s>]+|aria-[\w-]+=[^\s>]+|data-[\w-]+=[^\s>]+|type=[^\s>]+|<\w+/g)
      .map((part) => part.replace(/^className=[{`"]*/, "className=").replace(/["`}]+$/, ""));
  };
  assert.match(home, /className="side-panel-trigger dw-control-surface"/);
  assert.match(chrome, /className=\{`side-panel-trigger dw-control-surface\$\{/);
  assert.deepEqual(
    markup(home, "function HomeMenuTrigger(").filter((part) => !/aria-expanded/.test(part)),
    markup(chrome, "export function SideMenuTrigger").filter((part) => !/aria-expanded/.test(part)),
  );
  // The early press before hydration is claimed and delivered once.
  assert.match(home, /claimSideMenuEarlyInput\(opener\)/);
  assert.match(home, /isSideMenuEarlyInputValid\(input\)/);
  // トップ is the current page in the menu on "/".
  assert.match(chrome, /const topCurrent = pathname === "\/" \? \("page" as const\) : undefined;/);
  assert.match(chrome, /<GuardedLink to="\/" assets=\{\[\]\} beforeNavigate=\{close\} aria-current=\{topCurrent\}>/);
});

test("the menu loads after the dashboard paints, never with the opening", () => {
  const index = read("src/routes/index.tsx");
  const home = read("src/components/command-deck/home-side-menu.tsx");
  assert.match(index, /opensWith\(search\) \? \(\s*<TitleSequence \/>\s*\) : \(\s*<Dashboard/);
  assert.match(home, /requestIdleCallback/);
  assert.match(home, /import\("@\/components\/world\/world-chrome"\)/);
  assert.doesNotMatch(index, /from "@\/components\/world\/world-chrome"/);
  assert.match(home, /styles-home-menu\.css\?url/);
});
