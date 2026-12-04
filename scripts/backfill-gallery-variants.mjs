// With server credentials configured, preview or populate an explicitly bounded page.
// node scripts/backfill-gallery-variants.mjs [--after=0] [--limit=25] [--apply]
import { parseArgs } from "node:util";
import { galleryClient } from "../src/lib/gallery.server.ts";
import {
  galleryVariantWidths,
  galleryVariantPath,
  storeGalleryVariants,
} from "../src/lib/gallery-variants.server.ts";
import { GALLERY_MAX_IMAGE_BYTES } from "../src/lib/gallery-safety.server.ts";

export async function backfillGalleryVariants(client, { after, limit, apply }) {
  const { data, error } = await client
    .from("gallery_posts")
    .select("sequence,object_path,width,height")
    .eq("state", "ready")
    .gt("sequence", after)
    .order("sequence")
    .limit(limit);
  if (error || !data) throw new Error("Could not read gallery posts.");
  const bucket = client.storage.from("gallery-images");
  const report = {
    examined: data.length,
    complete: 0,
    pending: 0,
    processed: 0,
    failedSequences: [],
    budgetLimited: [],
    nextAfter: after,
  };
  for (const row of data) {
    report.nextAfter = row.sequence;
    try {
      const targets = galleryVariantWidths(row.width, row.height);
      const paths = targets.map((width) => galleryVariantPath(row.object_path, width));
      const signed = await bucket.createSignedUrls(paths, 60);
      if (signed.error || !signed.data) throw new Error("Could not check variants.");
      const found = new Set(
        signed.data.filter((item) => !item.error && item.signedUrl).map((item) => item.path),
      );
      const existing = new Set(targets.filter((width, index) => found.has(paths[index])));
      if (existing.size === targets.length) {
        report.complete++;
        continue;
      }
      report.pending++;
      if (!apply) continue;
      const source = await bucket.download(row.object_path);
      if (source.error || !source.data || source.data.size > GALLERY_MAX_IMAGE_BYTES)
        throw new Error("Could not read stored image.");
      const result = await storeGalleryVariants(
        client,
        row,
        new Uint8Array(await source.data.arrayBuffer()),
        existing,
      );
      if (result.failed) throw new Error("Incomplete variant upload.");
      if (result.generated < targets.length)
        report.budgetLimited.push({
          sequence: row.sequence,
          available: result.generated,
          expected: targets.length,
        });
      report.processed++;
    } catch {
      report.failedSequences.push(row.sequence);
    }
  }
  return report;
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: {
      after: { type: "string", default: "0" },
      limit: { type: "string", default: "25" },
      apply: { type: "boolean", default: false },
    },
  });
  const after = Number(values.after),
    limit = Number(values.limit);
  if (
    !Number.isSafeInteger(after) ||
    after < 0 ||
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 100
  )
    throw new Error("--after must be nonnegative; --limit must be between 1 and 100.");
  const report = await backfillGalleryVariants(await galleryClient(), {
    after,
    limit,
    apply: values.apply,
  });
  console.log(JSON.stringify(report));
  if (report.failedSequences.length) process.exitCode = 1;
}
