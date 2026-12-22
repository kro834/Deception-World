// Keep the supplied poses and colours. Remove the black backdrop from
// the two native-size paintings and register their buckles to High's y=579.
import { readFile, writeFile } from "node:fs/promises";
import sharp from "sharp";
import { PRISM_FORMS } from "../src/lib/rexonance-prism-driver.js";

const width = 1024, height = 1475;
const check = process.argv.includes("--check");
const top = { max: 6, ultra: 8 };

function matte(data) {
  const count = width * height;
  const levels = new Uint8Array(count);
  for (let n = 0; n < count; n++) {
    const i = n * 4;
    // ULTRA's black chin shadow reaches the background at both jaw corners.
    const neck = Math.abs(n % width - 511) <= 39 && n >= 232 * width && n < 300 * width;
    levels[n] = neck ? 255 : Math.max(data[i], data[i + 1], data[i + 2]);
  }
  // A black line inside a scale must stay opaque. Only substantial connected
  // backdrops, including those enclosed by a ribbon, are punched out.
  const seen = new Uint8Array(count);
  const queue = new Int32Array(count);
  let end;
  function add(n) {
    if (seen[n] || levels[n] > 10) return;
    queue[end++] = n;
    seen[n] = 1;
  }
  for (let seed = 0; seed < count; seed++) {
    if (seen[seed] || levels[seed] > 10) continue;
    end = 0;
    add(seed);
    for (let i = 0; i < end; i++) {
      const n = queue[i];
      if (n % width) add(n - 1);
      if ((n + 1) % width) add(n + 1);
      if (n >= width) add(n - width);
      if (n < count - width) add(n + width);
    }
    if (end >= 400) for (let i = 0; i < end; i++) seen[queue[i]] = 2;
  }
  // Unpremultiply only the fringe. On black it reconstructs the original
  // line, while a light stage no longer shows a hard black rectangle.
  for (let n = 0; n < count; n++) {
    const i = n * 4;
    if (seen[n] === 2) {
      data[i + 3] = 0;
      continue;
    }
    if (levels[n] >= 160) continue;
    let distance = 3;
    for (let y = -2; y <= 2; y++) {
      for (let x = -2; x <= 2; x++) {
        if (seen[n + y * width + x] === 2) distance = Math.min(distance, Math.max(Math.abs(x), Math.abs(y)));
      }
    }
    if (distance > 2) continue;
    const alpha = Math.min(1, levels[n] / (distance === 1 ? 160 : 65));
    if (alpha === 0) continue;
    data[i + 3] = Math.round(255 * alpha);
    for (let k = 0; k < 3; k++) data[i + k] = Math.round(data[i + k] / alpha);
  }
  return data;
}

for (const [form, path] of Object.entries(PRISM_FORMS)) {
  const source = new URL(`../design/rexonance-portraits-20261221/${form}-standing.webp`, import.meta.url);
  const target = new URL("../public" + path, import.meta.url);
  const input = sharp(await readFile(source));
  const meta = await input.metadata();
  if (meta.width !== width || meta.height !== 1536) throw new Error("Unexpected standing artwork dimensions");
  const rgba = await input.extract({ left: 0, top: top[form], width, height }).ensureAlpha().raw().toBuffer();
  const result = await sharp(matte(rgba), { raw: { width, height, channels: 4 } })
    .webp({ lossless: true, effort: 6 }).toBuffer();
  if (check) {
    if (!result.equals(await readFile(target))) throw new Error(`${path} is stale`);
  } else await writeFile(target, result);
  console.log(check ? "Verified" : "Wrote", path, result.length);
}
