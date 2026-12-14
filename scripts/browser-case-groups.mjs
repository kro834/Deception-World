// CI partitions the same cases that run together in each standalone check.
import { chromium, webkit } from "playwright";

export const dreamStageProfiles = [
  ["chrome-desktop", chromium, 1440, 1000, false],
  ["webkit-desktop", webkit, 1440, 1000, false],
  ["webkit-phone", webkit, 390, 844, true],
  ["webkit-small", webkit, 320, 740, true],
  ["webkit-ipad", webkit, 1024, 768, true],
  ["webkit-portrait", webkit, 768, 1024, true],
  ["webkit-landscape", webkit, 667, 375, true],
];

export const metaEntryCases = [
  "slow",
  "chunk",
  "card",
  "skip",
  "back",
  "failure",
  "reduced",
  "preference",
  "warm",
];
