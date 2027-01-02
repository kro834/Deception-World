import { LAUNCHER_TILE_IMAGES } from "./thumbnail-images.ts";

// 02 RIDERS and its warm-up share these files. On phones the panel is at
// most 470px tall. Portraits cover it with at most 470 × 4/5 = 376px of
// width or the panel width (inside the page gutters). Keep the 720px WebP
// for Lore's square art (it covers the full height) and for Realm's detail.
const riderPanelSets = new Map<string, { small: string; srcSet: string }>();
for (const id of ["saga", "vandal", "leddic", "argenome", "over-zeztz", "cipher"]) {
  const { source, variants } = LAUNCHER_TILE_IMAGES[`/riders/${id}`];
  const small = variants.find((variant) => variant.width === 400);
  if (small) {
    riderPanelSets.set(source, {
      small: small.path,
      srcSet: `${small.path} 400w, ${source} 720w`,
    });
  }
}

const riderWebp = (source: string) => source.replace(/\.jpe?g$/i, ".webp");

export function riderArtCandidates(source: string) {
  const full = riderWebp(source);
  const srcSet = riderPanelSets.get(full)?.srcSet;
  return srcSet ? { srcSet, sizes: "(max-width: 560px) max(380px, 94vw), 100vw" } : { srcSet: full };
}

// Retry only a failed 400w selection on the visible panel. Switching to its
// single WebP prevents a retry loop and preserves the JPEG src for the crop.
export function recoverRiderArt(image: HTMLImageElement) {
  const full = riderWebp(image.getAttribute("src") ?? "");
  const set = riderPanelSets.get(full);
  if (!set || image.srcset !== set.srcSet || image.currentSrc !== new URL(set.small, image.baseURI).href)
    return;
  image.srcset = full;
  image.removeAttribute("sizes");
}
