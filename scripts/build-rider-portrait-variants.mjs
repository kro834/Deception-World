import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { RIDER_PORTRAIT_IMAGES } from "../src/lib/dossier-images.ts";

// The existing 360/720 civilian variants have their own build. Create only
// the new 640 variants at a quality chosen for the painted D1 portrait.
const file = (path) => fileURLToPath(new URL(`../public${path}`, import.meta.url));
for (const { source, variants } of Object.values(RIDER_PORTRAIT_IMAGES)) {
  for (const variant of variants.filter(({ width }) => width === 640)) {
    const { size } = await sharp(file(source))
      .resize({ width: variant.width, withoutEnlargement: true, kernel: "lanczos3" })
      .webp({ quality: 90, effort: 6 })
      .toFile(file(variant.path));
    console.log(`${variant.path}: ${size} B`);
  }
}
