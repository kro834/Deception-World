// /search's pictures stand in windows whose ground is nearly black. On a slow
// line the reader saw that ground until the file arrived. Each picture now
// carries a 12px copy of itself as its own ground, inside the page's script.
//   node scripts/build-search-art-grounds.mjs
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

const root = fileURLToPath(new URL("../", import.meta.url));
const OUTPUT = "src/components/search/search-art-grounds.generated.ts";

/** The frames /search can draw, as the page itself draws them. */
export async function searchFrames(grounds) {
  const server = await createServer({
    root,
    configFile: false,
    envDir: false,
    resolve: { alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) } },
    appType: "custom",
    server: { middlewareMode: true, ws: false, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  try {
    const { SEARCH_DOCUMENTS } = await server.ssrLoadModule("/src/components/search/search-data.ts");
    const { documentArt, pathArt } = await server.ssrLoadModule("/src/lib/record-art.ts");
    const { RecordArtFrame } = await server.ssrLoadModule("/src/components/library/record-art.tsx");
    const frame = (props) => renderToStaticMarkup(createElement(RecordArtFrame, { grounds, ...props }));
    return [
      frame({ art: pathArt("/world-map"), title: "", of: "/world-map" }),
      ...SEARCH_DOCUMENTS.flatMap((document, index) =>
        ["lead", "row", "peek"].map((shape) =>
          frame({
            art: documentArt(document, index + 1),
            title: document.title,
            of: document.to,
            shape,
          }),
        ),
      ),
    ];
  } finally {
    await server.close();
  }
}

export const imagesOf = (frames) => frames.flatMap((html) => html.match(/<img[^>]*>/g) ?? []);
export const sourceOf = (image) => / src="([^"]*)"/.exec(image)[1].replaceAll("&amp;", "&");

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { default: sharp } = await import("sharp");
  const { format, resolveConfig } = await import("prettier");
  const sources = [...new Set(imagesOf(await searchFrames()).map(sourceOf))].sort();
  const entries = [];
  for (const source of sources) {
    const file = `${root}public${decodeURIComponent(source.split("?")[0])}`;
    // The blur keeps the 12 pixels from showing as squares when they are enlarged.
    // Through a picture with holes its ground would show for good.
    if (!(await sharp(file).stats()).isOpaque) throw new Error(`not opaque: ${source}`);
    const small = await sharp(file).resize({ width: 12 }).blur(0.9).webp({ quality: 60, effort: 6 }).toBuffer();
    entries.push([source, small.toString("base64")]);
  }
  const code = `// Drawn by scripts/build-search-art-grounds.mjs. Do not edit by hand.
/** A picture's address on /search -> its 12px copy (WebP, base64). */
export const SEARCH_ART_GROUNDS: Readonly<Record<string, string>> = ${JSON.stringify(Object.fromEntries(entries))};
`;
  const options = (await resolveConfig(root + OUTPUT)) ?? {};
  writeFileSync(root + OUTPUT, await format(code, { ...options, parser: "typescript" }));
  console.log(`[search-art-grounds] ${entries.length} pictures, ${code.length} characters`);
}
