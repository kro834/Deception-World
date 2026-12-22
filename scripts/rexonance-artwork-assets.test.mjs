import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import test from "node:test";
import { archiveForms, REXONANCE_REPLACEMENTS } from "./build-archive-thumbs.mjs";

const readSource = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

const artworks = [
  "rider-rexonance-saga-pickup-20260922",
  "rider-rexonance-max-20260922",
  "rider-rexonance-ultra-20260922",
];

test("the dated Rexonance artwork set ships canonical and responsive WebP files", () => {
  const imageMap = readSource("../src/lib/rexonance-images.ts");
  const buildScript = readSource("./build-rexonance-images.mjs");

  for (const stem of artworks) {
    assert.match(imageMap, new RegExp(`/${stem}\\.webp\\": 1086`));
    assert.match(buildScript, new RegExp(`\\"${stem}\\.webp\\"`));

    for (const file of [
      `${stem}.webp`,
      `${stem}-delivery-640.webp`,
      `${stem}-delivery-960.webp`,
      `${stem}-delivery-1086.webp`,
    ]) {
      const asset = new URL(`../public/${file}`, import.meta.url);
      const bytes = readFileSync(asset);
      assert.equal(bytes.subarray(0, 4).toString("ascii"), "RIFF", file);
      assert.equal(bytes.subarray(8, 12).toString("ascii"), "WEBP", file);
      assert.ok(statSync(asset).size < 1_200_000, `${file} should stay below 1.2 MB`);
    }
  }
});

test("both archive detail and comparison cards use the replacement for all three forms", () => {
  const script = readSource("../public/rexonance-archive-update.js");
  const css = readSource("../public/rexonance-archive-update.css");

  for (const html of [
    readSource("../archives/saga-form-archive-standalone.html"),
    readSource("../public/saga-form-archive-embedded.html"),
  ]) {
    assert.ok(html.includes("/rexonance-archive-update.css?v=20261221-portraits"));
    assert.ok(html.includes("/rexonance-archive-update.js?v=20261221-portraits"));
  }

  const forms = archiveForms();
  for (const [id, stem] of [
    ["rexonance", "rider-rexonance-saga-pickup"],
    ["rexonance-max", "rider-rexonance-max"],
    ["rexonance-ultra", "rider-rexonance-ultra"],
  ]) {
    const source = `/${stem}-20261221.webp`;
    const form = forms.find((entry) => entry.archive === "saga" && entry.id === id);
    assert.equal(REXONANCE_REPLACEMENTS[`saga:${id}`], source);
    assert.equal(form?.thumb, `/archive-media/thumbs/saga-${id}-20261221.webp`);
    assert.ok(script.includes(`formId === "${id}") {\n      image.src = "${source}"`), source);
    assert.ok(css.includes(
      `#saga-detail-${id} .form-art,\n` +
      `#saga-form-compare-ios .compare-form-card[data-form-id="${id}"] .form-art {\n` +
      `  content: url("${source}")`,
    ), source);
    for (const path of [source, form.thumb]) {
      const bytes = readFileSync(new URL(`../public${path}`, import.meta.url));
      assert.equal(bytes.subarray(8, 12).toString("ascii"), "WEBP", path);
    }
  }
});
