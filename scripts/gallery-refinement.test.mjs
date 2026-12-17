import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { runInNewContext } from "node:vm";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const page = read("src/components/gallery/gallery-page.tsx");
const viewerStyleSource = read("src/components/gallery/gallery-viewer-style.ts");
const search = read("src/components/gallery/gallery-search-controls.tsx");
const route = read("src/routes/gallery.tsx");
const baseCss = read("src/styles-gallery.css");
const searchCss = read("src/styles-gallery-search.css");
const displayCss = read("src/styles-gallery-display.css");
const shuffleCss = read("src/styles-gallery-shuffle.css");
const refinementCss = read("src/styles-gallery-refinement.css");
const stageCss = read("src/styles-gallery-artwork-stage.css");
const foundationCss = read("src/styles-gallery-foundation.css");
const finishCss = read("src/styles-gallery-finish.css");
const stageBundleCss = read("src/styles-gallery-stage.css");
const viewerCss = read("src/styles-gallery-viewer.css");

const searchExports = {};
runInNewContext(
  ts.transpileModule(search, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText,
  { exports: searchExports, require: createRequire(import.meta.url) },
);

function renderSearch(query) {
  return renderToStaticMarkup(
    React.createElement(searchExports.GallerySearchControls, { query, onQueryChange() {} }),
  );
}

function attribute(tag, name) {
  return tag.match(new RegExp(`(?:^|\\s)${name}="([^"]*)"`))?.[1];
}

function rule(css, selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const block = css.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`))?.[1];
  assert.ok(block, `missing CSS rule: ${selector}`);
  return block;
}

test("search label and description point to the rendered input; native hints start closed", () => {
  const html = renderSearch("");
  const input = html.match(/<input\b[^>]*type="search"[^>]*>/)?.[0];
  const label = html.match(/<label\b[^>]*>作品を検索<\/label>/)?.[0];
  const hint = html.match(/<details\b[^>]*class="gallery-search-tips"[^>]*>/)?.[0];
  const description = html.match(/<p\b[^>]*class="gallery-search-description"[^>]*>/)?.[0];
  assert.ok(input);
  assert.ok(label);
  assert.ok(hint);
  assert.ok(description);
  assert.equal(attribute(label, "for"), attribute(input, "id"));
  assert.equal(attribute(input, "aria-describedby"), attribute(description, "id"));
  assert.ok(
    html.indexOf(description) < html.indexOf(hint),
    "description remains outside closed hints",
  );
  assert.match(input, /aria-label="作品を番号、画像の説明、公開タイトルで検索"/);
  assert.equal(attribute(hint, "open"), undefined);
  assert.match(html, /<summary>検索のヒント<\/summary>/);
  assert.doesNotMatch(html, /検索を解除/);
});

test("search clear action only appears for a nonempty query", () => {
  const html = renderSearch("青 金");
  assert.match(html, /value="青 金"/);
  assert.match(
    html,
    /<button\b[^>]*type="button"[^>]*class="gallery-search-clear"[^>]*>検索を解除<\/button>/,
  );
  assert.match(search, /onQueryChange\(""\)/);
  assert.match(search, /inputRef\.current\?\.focus\(\{ preventScroll: true \}\)/);
});

test("browse panel preserves discovery, categories, shuffle, display settings, and then artwork grid", () => {
  const start = page.indexOf('<div className="gallery-browse-panel">');
  const end = page.indexOf('<div\n            className="gallery-grid"', start);
  assert.ok(start >= 0 && end > start);
  const panel = page.slice(start, end);
  const groups = [
    '<div className="gallery-discovery-controls">',
    '<nav className="gallery-filters" aria-label="展示の分類"',
    '<div className="gallery-shuffle-entry">',
    "<GalleryDisplaySettings",
  ];
  let previous = -1;
  for (const group of groups) {
    const position = panel.indexOf(group);
    assert.ok(position > previous, `${group} must remain in browse-panel order`);
    previous = position;
  }
  assert.match(panel, /<GallerySearchControls query=\{query\} onQueryChange=\{setQuery\} \/>/);
  assert.match(panel, /aria-pressed=\{favoritesOnly\}/);
  assert.match(panel, /<button[\s\S]*?className="gallery-shuffle-start"/);
  assert.match(panel, /value=\{display\.preferences\}/);
  assert.match(
    page.slice(end),
    /className="gallery-grid"[\s\S]*?data-gallery-density=\{display\.preferences\.density\}/,
  );
});

test("public-posting warning and compact limits stay visible before the optional details", () => {
  const section = page.slice(
    page.indexOf('<div className="gallery-submission-copy">'),
    page.indexOf(
      '<button\n              type="button"\n              className="gallery-personal-add"',
    ),
  );
  assert.match(section, /id="gallery-community-privacy"[\s\S]*?すべての訪問者に公開/);
  assert.match(
    section,
    /gallery-submission-specs" id="gallery-community-limits"[\s\S]*?1枚19MB（19MiB）まで[\s\S]*?画質を保つ可逆圧縮[\s\S]*?JPEG · PNG · WebP/,
  );
  assert.match(
    section,
    /<details className="gallery-submission-details">[\s\S]*?<summary>投稿前に確認<\/summary>/,
  );
  assert.doesNotMatch(section, /<details[^>]*\bopen\b/);
  assert.match(section, /自分用の設定としてこのブラウザーに保存/);
  assert.match(section, /解像度・色・透過を保つ可逆圧縮/);
  assert.match(section, /EXIF・GPS・XMPの撮影情報は除去/);
  assert.match(section, /ICC色プロファイルは保持/);
  assert.match(section, /ブラウザーのデータを消すと管理できなくなります/);
  assert.match(page, /aria-describedby="gallery-community-privacy gallery-community-limits"/);
});

test("pending selection still requires an explicit public-post confirmation", () => {
  const start = page.indexOf("{pendingImages.length > 0 && (");
  // 2026-12-03 (P2): the notices moved inside the community bar's section.
  const end = page.indexOf("{communityMessage &&", start);
  assert.ok(start >= 0 && end > start);
  const pending = page.slice(start, end);
  assert.match(pending, /すべての訪問者に公開されます/);
  assert.match(pending, /onClick=\{\(\) => \{\s*void addCommunityImages\(pendingImages\)/);
  assert.match(pending, /投稿する/);
  // Cancelling still clears the selection explicitly and now gives keyboard
  // focus back to the chooser before its own button disappears.
  assert.match(
    pending,
    /onClick=\{\(event\) => \{\s*setPendingImages\(\[\]\);\s*if \(event\.currentTarget === document\.activeElement\)\s*focusGalleryPostAction\(chooseImagesRef\.current\)/,
  );
  assert.match(pending, /選択を取り消す/);
});

test("artwork hint moves outside the mat without filtering or transforming original pixels", () => {
  assert.match(
    page,
    /<span className="gallery-work-frame">[\s\S]*?<\/span>\s*<span className="gallery-work-hint" aria-hidden="true">/,
  );
  // Owner (2026-11-26): the visible 拡大して鑑賞 became a magnifier icon; the
  // link's accessible name keeps the words, and the icon stays below the mat
  // in a 44px row (never over the print).
  const hintTag = page.slice(page.indexOf('<span className="gallery-work-hint"'));
  const hintBody = hintTag.slice(0, hintTag.indexOf("</span>"));
  assert.match(hintBody, /<UiVectorIcon kind="zoom"/);
  assert.doesNotMatch(hintBody.replace(/\{\/\*[\s\S]*?\*\/\}/g, ""), /拡大して鑑賞/);
  assert.match(page, /aria-label=\{`\$\{numberFor\(work\)\}、\$\{work\.alt\}。拡大して鑑賞`\}/);
  const ringCss = read("src/styles-ring-gallery.css");
  const iconRow = ringCss.slice(
    ringCss.indexOf(".gallery-page[data-gallery-page] .gallery-work-hint:not(#ring-x#ring-x) {"),
  );
  assert.match(iconRow.slice(0, iconRow.indexOf("}")), /position: static;[\s\S]*min-height: 44px;/);
  const hint = rule(refinementCss, ".gallery-page .gallery-work-hint");
  assert.match(hint, /position:\s*static;/);
  assert.match(hint, /opacity:\s*1;/);
  assert.match(hint, /transform:\s*none;/);
  assert.match(baseCss, /\.gallery-work-frame img\s*\{[^}]*object-fit:\s*contain;/);
  assert.match(
    refinementCss,
    /\.gallery-page \.gallery-work-open:hover \.gallery-work-frame img,\s*\.gallery-page \.gallery-work-open:focus-visible \.gallery-work-frame img\s*\{[^}]*filter:\s*none;[^}]*transform:\s*none;/,
  );
});

test("new controls retain 44px targets and reduced-motion, economy, forced-colors safeguards", () => {
  for (const selector of [
    ".gallery-page .gallery-search-clear",
    ".gallery-page .gallery-submission-details summary,\n.gallery-page .gallery-search-tips summary",
    ".gallery-page .gallery-personal-controls > .gallery-personal-add",
    ".gallery-page .gallery-favorite-toggle",
  ]) {
    assert.match(rule(refinementCss, selector), /min-height:\s*(?:44|48)px;/, selector);
  }
  assert.match(rule(baseCss, ".gallery-search input"), /min-height:\s*46px;/);
  assert.match(rule(baseCss, ".gallery-filters button"), /min-height:\s*44px;/);
  assert.match(rule(displayCss, ".gallery-display-choice"), /min-height:\s*44px;/);
  assert.match(rule(shuffleCss, ".gallery-shuffle-start"), /min-height:\s*44px;/);
  assert.match(rule(viewerCss, ".gallery-shuffle-end button"), /min-height:\s*44px;/);
  assert.match(
    refinementCss,
    /@media \(prefers-reduced-motion: reduce\)[\s\S]*?\.gallery-page \.gallery-work-hint\s*\{\s*transition:\s*none;/,
  );
  assert.match(
    refinementCss,
    /@media \(forced-colors: active\)[\s\S]*?\.gallery-page \.gallery-browse-panel,[\s\S]*?forced-color-adjust:\s*auto;/,
  );
  assert.match(
    refinementCss,
    /html\[data-world-effects="economy"\] \.gallery-page \.gallery-viewer[\s\S]*?box-shadow:\s*none;/,
  );
  assert.match(searchCss, /\.gallery-search-clear:focus-visible\s*\{[^}]*outline:\s*2px/);
});

test("the direct gallery response delivers its complete initial stylesheet before user action", () => {
  const links = route.slice(
    route.indexOf("stylesheetLinks: ["),
    route.indexOf("\n      ],", route.indexOf("stylesheetLinks: [")),
  );
  assert.deepEqual(
    [...links.matchAll(/\{ rel: "stylesheet", href: (\w+) \}/g)].map((match) => match[1]),
    [
      "galleryWorldCssUrl",
      "galleryCssUrl",
      "galleryFoundationCssUrl",
      "galleryFinishCssUrl",
      "artworkStageCss",
      "galleryStageCssUrl",
      "ringGalleryCssUrl",
      "discussionStyles",
    ],
  );
  assert.doesNotMatch(route, /styles-gallery-viewer\.css|styles-exhibition-studio\.css/);
  assert.match(
    route,
    /import galleryFoundationCssUrl from "@\/styles-gallery-foundation\.css\?url"/,
  );
  assert.match(route, /import galleryFinishCssUrl from "@\/styles-gallery-finish\.css\?url"/);
  assert.match(route, /import galleryStageCssUrl from "@\/styles-gallery-stage\.css\?url"/);
  const imports = (stylesheet) =>
    [...stylesheet.matchAll(/@import "\.\/(.+\.css)";/g)].map((match) => match[1]);
  const foundation = imports(foundationCss);
  const finish = imports(finishCss);
  const stage = imports(stageBundleCss);
  assert.deepEqual(foundation, [
    "styles-gallery-search.css",
    "styles-gallery-display.css",
    "styles-gallery-sharing.css",
    "styles-gallery-shuffle.css",
    "styles-gallery-image-fallback.css",
    "styles-gallery-refinement.css",
  ]);
  assert.deepEqual(finish, [
    "styles-gallery-curation.css",
    "styles-gallery-controls-polish.css",
    "styles-gallery-selection-motion.css",
    "styles-gallery-present.css",
  ]);
  // 2026-12-17: the featured stage and the wall in their current form.
  assert.deepEqual(stage, [
    "styles-gallery-artwork-stage.css",
    "styles-command-gallery.css",
    "styles-gallery-wall.css",
  ]);
  const initialCss = [
    "styles-gallery.css",
    ...foundation,
    ...finish,
    "styles-artwork-stage.css",
    ...stage,
    "styles-ring-gallery.css",
  ]
    .map((file) => read(`src/${file}`))
    .join("\n");
  for (const selector of [
    /\.gallery-share-control\s*\{/,
    /\.gallery-shuffle-end\s*\{/,
    /\.gallery-viewer\[data-gallery-background="warm"\] \.gallery-image-viewport\s*\{/,
    /\.gallery-viewer-number\s*\{[^}]*display: inline-flex;/,
    /\.gallery-title-editor\s*\{[^}]*grid;/,
  ]) {
    assert.doesNotMatch(initialCss, selector);
    assert.match(viewerCss, selector);
  }
  assert.match(initialCss, /\.gallery-link-notice\s*\{[^}]*padding: 18px 24px;/);
  assert.match(baseCss, /\.gallery-arrival\s*\{/);
  assert.match(baseCss, /\.gallery-curtain-panel/);
  assert.match(baseCss, /\.gallery-feature-open\s*\{/);
  assert.match(baseCss, /\.gallery-feature-open img\s*\{/);
  assert.match(baseCss, /\.gallery-grid\s*\{/);
  assert.match(shuffleCss, /\.gallery-shuffle-start\s*\{[^}]*min-height:\s*44px;/);
  assert.match(page, /data-gallery-page="true"/);
  assert.match(page, /className="gallery-arrival"/);
  assert.match(page, /className="gallery-browse-panel"/);
  assert.match(
    page,
    /readGalleryArtworkLink\(router\.history\.location\.href\)\.kind === "artwork"[\s\S]*?prepareGalleryViewerStyle\(\)/,
  );
  const openSession = page.slice(
    page.indexOf("const openViewingSession ="),
    page.indexOf("const openWork =", page.indexOf("const openViewingSession =")),
  );
  assert.match(
    openSession,
    /const pendingStyle = prepareGalleryViewerStyle\(\);\s*if \(pendingStyle\) \{[\s\S]*?await pendingStyle;[\s\S]*?router\.history\.location !== location[\s\S]*?\}\n[\s\S]*?setSelectedId\(work\.id\)/,
  );
  assert.match(
    page,
    /const pendingStyle = viewerStylesSettled \? null : prepareGalleryViewerStyle\(\);\s*if \(pendingStyle\) \{[\s\S]*?void pendingStyle\.then\(\(\) => \{[\s\S]*?restore\(replacing, true\)/,
  );
  assert.match(
    viewerStyleSource,
    /import viewerStylesheet from "@\/styles-gallery-viewer\.css\?url&no-inline"/,
  );
  assert.match(
    viewerStyleSource,
    /markLoaded = \(\) => finish\(true\);\s*link\.onload = markLoaded/,
  );
  assert.match(viewerStyleSource, /document\.head\.insertBefore\(link, finishLink \?\? null\)/);
  assert.match(viewerCss, /@import "\.\/styles-tablet-gallery\.css"/);
  assert.match(viewerCss, /\.gallery-shuffle-end button\s*\{/);
  assert.match(refinementCss, /@media \(max-width: 700px\)/);
  assert.match(refinementCss, /@media \(max-width: 390px\)/);
});

test("the viewer stylesheet shares an in-flight load, keeps its cascade on reentry, and retries failures", async () => {
  const nodes = [];
  const finishHref = "/assets/styles-gallery-finish.css";
  const viewerHref = "/assets/styles-gallery-viewer.css";
  function createLink(href) {
    return {
      href,
      getAttribute: () => href,
      get isConnected() {
        return nodes.includes(this);
      },
      get nextElementSibling() {
        return nodes[nodes.indexOf(this) + 1] ?? null;
      },
      remove() {
        const index = nodes.indexOf(this);
        if (index >= 0) nodes.splice(index, 1);
      },
    };
  }
  const finish = createLink(finishHref);
  nodes.push(finish);
  const exports = {};
  runInNewContext(
    ts.transpileModule(viewerStyleSource, {
      compilerOptions: { module: ts.ModuleKind.CommonJS },
    }).outputText,
    {
      exports,
      require: (name) => ({ default: name.includes("-finish.css") ? finishHref : viewerHref }),
      window: { setTimeout, clearTimeout },
      document: {
        createElement: () => createLink(),
        head: {
          querySelectorAll: () => nodes,
          insertBefore(link, reference) {
            link.remove();
            nodes.splice(reference ? nodes.indexOf(reference) : nodes.length, 0, link);
          },
        },
      },
    },
  );
  const prepare = exports.prepareGalleryViewerStyle;
  const failing = prepare();
  assert.equal(prepare(), failing);
  assert.equal(nodes[0].href, viewerHref);
  nodes[0].onerror();
  await failing;
  assert.deepEqual(nodes, [finish]);

  const retrying = prepare();
  assert.notEqual(retrying, failing);
  const loaded = nodes[0];
  loaded.onload();
  await retrying;
  assert.equal(prepare(), null);

  const newFinish = createLink(finishHref);
  const intermediateStylesheet = createLink("/assets/another-route.css");
  finish.remove();
  nodes.push(intermediateStylesheet, newFinish);
  const repositioning = prepare();
  assert.ok(repositioning);
  assert.equal(prepare(), repositioning);
  assert.deepEqual(nodes, [intermediateStylesheet, loaded, newFinish]);
  loaded.onload();
  await repositioning;
  assert.equal(prepare(), null);
});

test("hero entrances share one responsive navigation without changing their destinations", () => {
  const actions = page.match(
    /<nav className="gallery-screening-nav" aria-label="ギャラリーの入口">([\s\S]*?)<\/nav>/,
  )?.[1];
  assert.ok(actions);
  const collectionEntry = actions.match(
    /<a\b(?=[\s\S]*?className="gallery-enter")(?=[\s\S]*?href="#gallery-collection")[^>]*>/,
  )?.[0];
  const toursEntry = actions.match(/<Link\s+to="\/gallery-tours">/)?.[0];
  assert.ok(collectionEntry, "作品一覧はネイティブのcollection anchorを使う");
  assert.ok(toursEntry, "鑑賞ツアーの遷移先を保つ");
  assert.ok(actions.indexOf(collectionEntry) < actions.indexOf(toursEntry));
  assert.doesNotMatch(collectionEntry, /preventDefault/);
  assert.match(actions, /<Link to="\/gallery-tours">/);
  assert.match(rule(stageCss, ".gallery-screening-nav"), /display:\s*flex;/);
  for (const selector of [
    ".gallery-screening-nav a",
    ".gallery-artwork-intro .exhibition-room-entry",
  ]) {
    assert.match(rule(stageCss.replace(/\s+/g, " "), selector), /min-height:\s*44px;/, selector);
  }
  assert.match(
    stageCss,
    /@media \(max-width: 540px\)[\s\S]*?\.gallery-screening-nav \{\s*display: grid;\s*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/,
  );
  // Geometry polish must not crop the user's personally selected top artwork.
  assert.match(page, /width: featured.width/);
  assert.match(page, /height: featured.height/);
  assert.match(page, /renderArtwork=\{\(artwork\) =>/);
  assert.doesNotMatch(refinementCss, /\.gallery-feature(?:-open)?\s+img\s*\{/);
});

test("narrow header keeps the full brand and refresh labels without shrinking touch targets", () => {
  assert.match(
    refinementCss,
    /@media \(max-width: 390px\) \{[\s\S]*?\.gallery-page \.gallery-brand \{\s*font-size: clamp\(12px, 3\.35vw, 13px\);/,
  );
  assert.match(rule(refinementCss, ".gallery-page .gallery-topbar-actions"), /gap: 8px;/);
  assert.match(rule(refinementCss, ".gallery-page .gallery-refresh"), /padding-inline: 6px;/);
  assert.match(page, /DECEPTION WORLD<span>VISUAL COLLECTION<\/span>/);
  assert.match(page, /refreshing \? "更新中" : justRefreshed \? "更新済み" : "更新"/);
  assert.match(rule(baseCss, ".gallery-refresh"), /min-height: 44px;/);
  assert.doesNotMatch(refinementCss, /\.gallery-(?:brand|refresh)\s*\{[^}]*display: none;/);
});
