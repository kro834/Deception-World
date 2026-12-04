import type { SupabaseClient } from "@supabase/supabase-js";
import { GALLERY_MAX_PIXELS } from "./gallery-safety.server.ts";

const widths = [288, 480, 900, 1200, 1800];
const maxHeight = 2400;
const bucketName = "gallery-images";

export function galleryVariantWidths(width: number, height: number): number[] {
  const maxWidth = Math.max(1, Math.min(width, Math.round((width * maxHeight) / height)));
  return [...new Set(widths.map((target) => Math.min(target, maxWidth)))];
}

export function galleryVariantPath(objectPath: string, width: number) {
  return `delivery-v1/${objectPath}/${width}.webp`;
}

export async function encodeGalleryVariants(bytes: Uint8Array, width: number, height: number) {
  const { default: sharp } = await import("sharp");
  const targets = galleryVariantWidths(width, height);
  // Decode and orient the stored image once; each size starts from uncompressed pixels.
  const { data, info } = await sharp(bytes, { limitInputPixels: GALLERY_MAX_PIXELS })
    .rotate()
    .resize({ width: targets.at(-1), height: maxHeight, fit: "inside", withoutEnlargement: true })
    .toColourspace("srgb")
    .ensureAlpha()
    .raw()
    .timeout({ seconds: 10 })
    .toBuffer({ resolveWithObject: true });
  const variants = [];
  let remaining = Math.min(2 * 1024 * 1024, Math.max(4096, bytes.byteLength));
  for (const target of targets) {
    const result = await sharp(data, {
      raw: { width: info.width, height: info.height, channels: info.channels },
    })
      .resize({ width: target, withoutEnlargement: true })
      .webp({ quality: target > 480 ? 82 : 77, effort: 3 })
      .timeout({ seconds: 5 })
      .toBuffer({ resolveWithObject: true });
    if (result.info.width !== target || result.data.length > remaining) continue;
    variants.push({ width: target, bytes: result.data });
    remaining -= result.data.length;
  }
  return variants;
}

type VariantRow = { object_path: string; width: number; height: number };

/** Only run after the immutable original's ready state is confirmed. */
export async function storeGalleryVariants(
  client: SupabaseClient,
  row: VariantRow,
  bytes: Uint8Array,
  existing = new Set<number>(),
) {
  const variants = await encodeGalleryVariants(bytes, row.width, row.height);
  const bucket = client.storage.from(bucketName);
  const statuses = await Promise.allSettled(
    variants
      .filter(({ width }) => !existing.has(width))
      .map(async (variant) => {
        const path = galleryVariantPath(row.object_path, variant.width);
        const { error } = await bucket.upload(path, variant.bytes, {
          contentType: "image/webp",
          cacheControl: "3600",
          upsert: false,
        });
        if (error) {
          // A simultaneous writer or a lost successful reply may have left
          // the immutable object in place. Verify its existence before counting it.
          const result = await bucket.createSignedUrls([path], 60);
          if (
            result.error ||
            !result.data?.some((item) => item.path === path && !item.error && item.signedUrl)
          )
            throw error;
        }
      }),
  );
  return {
    generated: variants.length,
    failed: statuses.filter((item) => item.status === "rejected").length,
  };
}
