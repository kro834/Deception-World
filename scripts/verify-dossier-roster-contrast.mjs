import assert from "node:assert/strict";
import { chromium } from "playwright";
import sharp from "sharp";
import { localUrl } from "./harness/runtime.mjs";

const base = new URL(localUrl(process.env.BASE_URL ?? "http://127.0.0.1:8082"));
const selector =
  '.manager-pagination[data-numerals="roman"] .dossier-roster [aria-current="page"] > i';
const browser = await chromium.launch({
  ...(process.env.PW_EXECUTABLE_PATH
    ? { executablePath: process.env.PW_EXECUTABLE_PATH }
    : { channel: process.env.PW_BROWSER_CHANNEL }),
  proxy: { server: "http://127.0.0.1:9", bypass: base.hostname },
});

function luminance(rgb) {
  const [r, g, b] = Array.from(rgb, (channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

async function measure(badge) {
  await badge.evaluate((node) => node.scrollIntoView({ block: "center", behavior: "instant" }));
  await badge.page().evaluate(() => document.fonts.ready.then(() => true));
  const ink = await badge.evaluate((node) => {
    const context = document.createElement("canvas").getContext("2d");
    context.fillStyle = getComputedStyle(node).color;
    context.fillRect(0, 0, 1, 1);
    return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3);
  });
  const pixels = async (style) =>
    sharp(await badge.screenshot({ style: `${selector} { ${style} }` }))
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
  // Measure the real gradient underneath the glyphs. A second capture gives
  // a mask of the numeral so we can ignore the decorative rim and antialiasing.
  const background = await pixels("color: transparent !important; text-shadow: none !important;");
  const mask = await pixels(`color: black !important; background: white !important;
    text-shadow: none !important; box-shadow: none !important;
    border-color: white !important; border-radius: 0 !important;`);
  const { width, height, channels } = mask.info;
  assert.deepEqual(background.info, mask.info, "the badge kept the same screenshot bounds");
  const foreground = luminance(ink);
  const ratios = [];
  // Four device pixels clear the rounded crop and fractional border edges.
  for (let y = 4; y < height - 4; y++) {
    for (let x = 4; x < width - 4; x++) {
      const index = (y * width + x) * channels;
      if (mask.data[index] > 128) continue;
      const ground = luminance(background.data.subarray(index, index + 3));
      ratios.push((Math.max(foreground, ground) + 0.05) / (Math.min(foreground, ground) + 0.05));
    }
  }
  assert.ok(ratios.length > 0, "the badge showed a numeral");
  return Math.min(...ratios);
}

const managers = ["zeus", "rex-loi", "shuza", "lejas", "opus", "reemu"];
try {
  const page = await browser.newPage({
    viewport: { width: 320, height: 640 },
    deviceScaleFactor: 2,
    hasTouch: true,
    reducedMotion: "reduce",
    colorScheme: "dark",
    serviceWorkers: "block",
  });
  const results = [];
  for (const [index, slug] of managers.entries()) {
    const path = `/managers/${slug}`;
    const response = await page.goto(new URL(path, base).href, { waitUntil: "domcontentloaded" });
    assert.equal(response.status(), 200, path);
    await page.waitForFunction(
      () =>
        document.documentElement.dataset.scrollMotionReady === "true" &&
        !document.documentElement.hasAttribute("data-route-scroll-settling"),
    );
    const badge = page.locator(selector);
    assert.equal(
      (await badge.textContent()).trim(),
      ["I", "II", "III", "IV", "V", "VI"][index],
      path,
    );
    const ratio = await measure(badge);
    console.log(`${path} ${ratio.toFixed(2)}:1`);
    if (ratio < 4.5) results.push(`${path} ${ratio.toFixed(2)}:1`);
  }
  assert.deepEqual(results, [], "current rank numerals need at least 4.5:1 contrast");
} finally {
  await browser.close();
}
