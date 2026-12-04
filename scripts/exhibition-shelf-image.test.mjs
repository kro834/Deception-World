import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import React from "react";
import * as jsx from "react/jsx-runtime";
import { renderToStaticMarkup } from "react-dom/server";
import sharp from "sharp";
import ts from "typescript";
import * as data from "../src/components/gallery/gallery-data.ts";
import * as browse from "../src/components/exhibition/exhibition-artwork-browse.ts";
import * as sizing from "../src/lib/auto-sized-image.ts";
import * as recovery from "../src/lib/image-recovery.ts";

const source = readFileSync(
  new URL("../src/components/exhibition/exhibition-artwork-browser.tsx", import.meta.url),
  "utf8",
);
const compiled = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText;
const modules = {
  react: React,
  "react/jsx-runtime": jsx,
  "@/components/gallery/gallery-data": data,
  "./exhibition-artwork-browse": browse,
  "@/lib/auto-sized-image": sizing,
  "@/lib/image-recovery": recovery,
};
const exports = {};
runInNewContext(compiled, { exports, require: (name) => modules[name] });
const file = (path) => new URL(`../public${path}`, import.meta.url);

test("each rendered shelf card offers real 288/480 copies of its work and keeps the former ceiling", async () => {
  const seen = [];
  for (let start = 0; start < data.GALLERY_ARTWORKS.length; start += 12) {
    const html = renderToStaticMarkup(React.createElement(exports.ExhibitionArtworkBrowser, {
      currentIndex: start, onSelect() {},
    }));
    const images = html.match(/<img\b[^>]*>/gi) ?? [];
    assert.equal(images.length, Math.min(12, data.GALLERY_ARTWORKS.length - start));
    for (const [index, img] of images.entries()) {
      const work = data.GALLERY_ARTWORKS[start + index];
      assert.equal(img.match(/\bsrc="([^"]+)"/i)?.[1], work.thumb);
      assert.equal(img.match(/\bsrcset="([^"]+)"/i)?.[1], `${work.preview} 288w, ${work.thumb} 480w`);
      assert.match(img, /sizes="auto, /);
      assert.match(img, /loading="lazy"/);
      for (const [width, url] of [[288, work.preview], [480, work.thumb]]) {
        const candidate = await sharp(readFileSync(file(url))).metadata();
        assert.equal(candidate.width, width, url);
        assert.ok(Math.abs(candidate.height - width * work.height / work.width) <= 1, url);
      }
      seen.push(work.id);
    }
  }
  assert.equal(new Set(seen).size, data.GALLERY_ARTWORKS.length);
});
