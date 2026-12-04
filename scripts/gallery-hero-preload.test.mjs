import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";
import { createHeadInjector } from "./grok-pwa-shared.mjs";
import { runInNewContext } from "node:vm";
import { GALLERY_ARTWORKS, GALLERY_DEFAULT_ARTWORK } from "../src/components/gallery/gallery-data.ts";
import { GALLERY_HERO_PRELOAD_SCRIPT } from "../src/components/gallery/gallery-hero-preload.ts";
import { galleryStageSizes } from "../src/components/gallery/gallery-image-delivery.ts";

function run({
  choice = null,
  readyState = "loading",
  pathname = "/gallery",
  blocked = false,
  existing = false,
} = {}) {
  const images = [];
  const window = { __galleryEntryPrint: existing ? {} : undefined };
  class Image extends EventTarget {
    constructor(width, height) {
      super();
      this.width = width;
      this.height = height;
      images.push(this);
    }
    decode() { this.decoded = true; return Promise.resolve(); }
  }
  runInNewContext(GALLERY_HERO_PRELOAD_SCRIPT, {
    window, document: { readyState }, Image,
    location: { pathname },
    localStorage: {
      getItem() {
        if (blocked) throw new Error("blocked");
        return choice;
      },
    },
  });
  if (images.length) {
    assert.equal(window.__galleryEntryPrint.image, images[0]);
    assert.equal(window.__galleryEntryPrint.id, choice || GALLERY_DEFAULT_ARTWORK.id);
    assert.ok(images[0].decoded);
  }
  return images;
}

test("first gallery document begins the same responsive request before hydration", () => {
  for (const choice of [null, "", "g03"]) {
    const [link] = run({ choice });
    assert.ok(link);
    assert.equal(link.width, GALLERY_DEFAULT_ARTWORK.width);
    assert.equal(link.height, GALLERY_DEFAULT_ARTWORK.height);
    assert.equal(link.src, GALLERY_DEFAULT_ARTWORK.medium);
    assert.equal(link.srcset, GALLERY_DEFAULT_ARTWORK.fullSrcSet);
    assert.equal(
      link.sizes,
      galleryStageSizes(GALLERY_DEFAULT_ARTWORK.width, GALLERY_DEFAULT_ARTWORK.height),
    );
    assert.equal(link.fetchPriority, "high");
  }
});

test("every saved catalogue work begins its own responsive request", () => {
  for (const work of GALLERY_ARTWORKS) {
    const [link] = run({ choice: work.id });
    assert.equal(link.width, work.width);
    assert.equal(link.height, work.height);
    assert.equal(link.src, work.medium);
    assert.equal(link.srcset, work.fullSrcSet ?? work.srcSet);
    assert.equal(link.sizes, galleryStageSizes(work.width, work.height));
  }
});

test("a saved upload or invalid id does not speculate on any image", () => {
  for (const choice of ["u-12345678-1234-4123-8123-123456789012", "invalid", "__proto__"])
    assert.equal(run({ choice }).length, 0);
});

test("SPA/history entries, other routes, blocked storage and repeated heads do not speculate", () => {
  for (const options of [
    { readyState: "interactive" },
    { readyState: "complete" },
    { pathname: "/world" },
    { blocked: true },
    { existing: true },
  ])
    assert.equal(run(options).length, 0);
});

test("preload is gallery-only and shares the rendered default, sizes, and no-JS fallback", () => {
  const route = readFileSync(new URL("../src/routes/gallery.tsx", import.meta.url), "utf8");
  const page = readFileSync(
    new URL("../src/components/gallery/gallery-page.tsx", import.meta.url),
    "utf8",
  );
  assert.match(route, /scripts: import\.meta\.env\.SSR\s*\?\s*\[\s*\{ id: "gallery-early-artwork", children: GALLERY_HERO_PRELOAD_SCRIPT \},[\s\S]*?\]\s*:\s*\[\]/);
  assert.match(page, /resolveGalleryStageArtwork\([\s\S]*?GALLERY_DEFAULT_ARTWORK/);
  assert.match(page, /sizes=\{galleryStageSizes\(print.width, print.height\)\}/);
  assert.match(page, /<noscript>\{link\}<\/noscript>/);
  const css = readFileSync(
    new URL("../src/styles-gallery-image-fallback.css", import.meta.url),
    "utf8",
  );
  assert.match(css, /@layer base/);
  assert.match(css, /@media \(scripting: none\)/);
  assert.match(css, /div\[hidden\]\[id\^="S:"\]:has\(\.gallery-page\[data-gallery-page\]\)/);
  assert.match(css, /\.gallery-page \.gallery-arrival \{\s*display: none !important;/);
});

test("SSR streams the gallery selection after viewport and before blocking CSS", () => {
  const viewport = '<meta name="viewport" content="width=device-width"/>';
  const sheet = '<link rel="stylesheet" href="/app.css"/>';
  const hint = `<script id="gallery-early-artwork">${GALLERY_HERO_PRELOAD_SCRIPT}</script>`;
  const curtain = '<script>prepareCurtain()</script>';
  const body = '<body>画廊</body></html>';
  for (const includeHint of [true, false]) {
    const injector = createHeadInjector({ site: {} });
    const chunks = [
      '<!doctype html><html><head><meta charSet="utf-8"/>',
      viewport + sheet,
      includeHint ? hint.slice(0, 97) : '',
      (includeHint ? hint.slice(97) : '') + curtain + '</hea',
      'd>' + body,
    ];
    const html = Buffer.concat(chunks.flatMap((chunk) => injector.push(chunk)).concat(injector.flush())).toString();
    assert.ok(html.endsWith(body));
    assert.equal(html.includes(hint), includeHint);
    if (includeHint) {
      assert.ok(html.indexOf(viewport) < html.indexOf(hint));
      assert.ok(html.indexOf(hint) < html.indexOf(sheet));
      assert.equal(html.indexOf(hint), html.lastIndexOf(hint));
    }
    assert.ok(html.indexOf(sheet) < html.indexOf(curtain));
  }
});

test("stage adopts the exact parser-decoded image without changing its responsive request", () => {
  const [image] = run({ choice: "g01" });
  const source = image.src;
  const srcset = image.srcset;
  for (const prop of ["src", "srcset", "sizes"]) {
    Object.defineProperty(image, prop, { value: image[prop], writable: false });
  }
  const container = {
    appendChild(child) {
      assert.equal(child, image);
      child.parentElement = this;
    },
    removeChild(child) {
      assert.equal(child, image);
      child.parentElement = null;
    },
  };
  const hooks = {};
  const sourceFile = new URL("../src/components/gallery/gallery-entry-print.tsx", import.meta.url);
  const code = ts.transpileModule(readFileSync(sourceFile, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const exports = {};
  const nativeLoads = [];
  runInNewContext(code, {
    exports,
    require(module) {
      if (module === "react") return {
        useRef: () => ({ current: container }),
        useLayoutEffect: (effect) => { hooks.mount = effect; },
      };
      if (module === "react/jsx-runtime") return { jsx: () => null };
      assert.equal(module, "./gallery-image-delivery");
      return { rememberGalleryNativeLoad: (...args) => nativeLoads.push(args) };
    },
  });
  for (const alreadyLoaded of [true, false]) {
    image.complete = alreadyLoaded;
    image.currentSrc = source;
    image.naturalWidth = alreadyLoaded ? 900 : 0;
    let settled = 0;
    exports.GalleryEntryPrint({
      image, alt: "原画", full: "/gallery/full.webp",
      onSettled: () => { settled++; },
    });
    const cleanup = hooks.mount();
    assert.equal(image.parentElement, container);
    assert.equal(settled, Number(alreadyLoaded));
    if (!alreadyLoaded) {
      image.naturalWidth = 900;
      image.dispatchEvent(new Event("load"));
    }
    assert.equal(settled, 1);
    assert.equal(image.srcset, srcset);
    assert.deepEqual(nativeLoads.at(-1), ["/gallery/full.webp", source]);
    cleanup();
    assert.equal(image.parentElement, null);
    image.dispatchEvent(new Event("load"));
    assert.equal(settled, 1);
  }
});
