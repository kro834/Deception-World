export const SWEET_WAR_TITLE = "10th 仮面ライダーサーガ スイートウォー";
export const SWEET_WAR_STATUS = "公開準備中";
export const SWEET_WAR_LOGO = "/sweet-war-logo-640.webp";
export const SWEET_WAR_SRCSET =
  `${SWEET_WAR_LOGO} 640w, /sweet-war-logo-960.webp 960w, /sweet-war-logo.webp 1536w`;
export const SWEET_WAR_SIZES = "min(96vw, 106svh, 1240px)";

// The public entrance has changed films. Only existing record fragments and
// the explicit archive bookmark should open the old cast and rider records.
const recordAnchors = new Set([
  "archive", "story", "characters", "riders", "far-from-saga", "realm-royal",
  "discussion-final-stage", "fst-royal-armour", "fst-chapters", "fst-cast-panel", "fst-ffs-stage-panel",
  "fst-rr-form-panel", "fst-cast-hint", "fst-ffs-stage-hint", "fst-rr-form-hint",
]);
export function isFinalStageRecord(hash: string) {
  const id = hash.replace(/^#/, "");
  return recordAnchors.has(id) || /^discussion-picture-[\w-]+~[1-9]\d*$/.test(id) || /^fst-(?:cast|ffs-stage|rr-form)-tab-[a-z0-9-]+$/.test(id);
}
