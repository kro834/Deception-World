import assert from "node:assert/strict";
import { DREAM_POSTERS } from "../src/components/dream-chapter/dream-chapter-data.ts";
import { DREAM_PROGRAMME_PRINTS } from "../src/lib/thumbnail-images.ts";

export const tabId = (index) => `dream-poster-tab-${index}`;
export const posterForPath = new Map(
  DREAM_POSTERS.flatMap(({ src }, index) =>
    [src, ...DREAM_PROGRAMME_PRINTS[src].variants.map(({ path }) => path)].map((path) => [
      path,
      index,
    ]),
  ),
);

export function assertPosterSelection({ selected, labelledBy, path, loaded }, scenario) {
  assert.ok(loaded, `${scenario}: current poster must be loaded`);
  assert.equal(labelledBy, selected, `${scenario}: poster panel must name the selected tab`);
  const index = posterForPath.get(path);
  assert.ok(index !== undefined, `${scenario}: unrecognized current poster ${path}`);
  assert.equal(
    tabId(index),
    selected,
    `${scenario}: current poster ${path} must match the selected tab`,
  );
}
