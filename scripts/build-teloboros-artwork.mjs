import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const source = fileURLToPath(new URL("../design/teloboros-saga/", import.meta.url));
const output = fileURLToPath(new URL("../public/teloboros-saga/", import.meta.url));
await mkdir(output, { recursive: true });

// The owner supplied RGB full-length portraits on black. Only remove connected
// fields of near-black backdrop; preserve small dark details inside the armour.
async function silhouette(file) {
  const { data, info } = await sharp(file)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  const pixels = width * height;
  const state = new Uint8Array(pixels);
  const queue = new Int32Array(pixels);
  for (let i = 0; i < pixels; i++) {
    const at = i * 3;
    if (Math.max(data[at], data[at + 1], data[at + 2]) <= 19) state[i] = 1;
  }
  const alpha = Buffer.alloc(pixels, 255);
  const minimum = Math.round(pixels * 0.0015);
  for (let i = 0; i < pixels; i++) {
    if (state[i] !== 1) continue;
    let end = 1;
    queue[0] = i;
    state[i] = 2;
    for (let head = 0; head < end; head++) {
      const p = queue[head];
      const x = p % width;
      visit(x > 0 ? p - 1 : -1);
      visit(x + 1 < width ? p + 1 : -1);
      visit(p - width);
      visit(p + width);
    }
    if (end >= minimum) {
      for (let j = 0; j < end; j++) alpha[queue[j]] = 0;
    }
    function visit(p) {
      if (p < 0 || p >= pixels || state[p] !== 1) return;
      state[p] = 2;
      queue[end++] = p;
    }
  }
  return sharp(data, { raw: { width, height, channels: 3 } })
    .joinChannel(alpha, { raw: { width, height, channels: 1 } })
    .png()
    .toBuffer();
}

for (const form of ["max", "ultra"]) {
  const portrait = source + form + "-portrait.png";
  const art = await silhouette(source + form + "-suit.png");
  if (form === "max") {
    // The large detached bit at the top-left of the supplied full figure.
    await sharp(art)
      .extract({ left: 119, top: 20, width: 190, height: 190 })
      .resize(112)
      .webp({ quality: 90 })
      .toFile(output + "bit.webp");
  }
  const armor = form === "max" ? "armor" : "ultra-armor";
  await Promise.all([
    sharp(portrait)
      .webp({ quality: 91 })
      .toFile(output + form + "-portrait.webp"),
    sharp(portrait)
      .resize(640)
      .webp({ quality: 87 })
      .toFile(output + form + "-portrait-640.webp"),
    sharp(art)
      .webp({ quality: 92, alphaQuality: 100 })
      .toFile(output + armor + ".webp"),
    sharp(art)
      .resize(480)
      .webp({ quality: 87, alphaQuality: 100 })
      .toFile(output + armor + "-small.webp"),
  ]);
}
await sharp(source + "max-portrait.png")
  .extract({ left: 62, top: 32, width: 990, height: 610 })
  .resize(480)
  .webp({ quality: 85 })
  .toFile(output + "menu.webp");
