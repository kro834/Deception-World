// Native Chromium decode diagnostics. Pass loopback URLs for the matched
// 5 Mbps / 80 ms proxies as BASE_URLS, or use --probe for a two-image control.
import { createServer } from "node:http";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { once } from "node:events";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { GALLERY_CURTAIN_STICKERS } from "../src/components/gallery/gallery-curtain-stickers.ts";

const output =
  process.env.OUTPUT ?? fileURLToPath(new URL("../artifacts/gallery-entry", import.meta.url));
const viewport = { width: 390, height: 844 };
const categories = [
  "devtools.timeline",
  "disabled-by-default-devtools.timeline",
  "disabled-by-default-devtools.timeline.frame",
  "blink.user_timing",
];

async function startTracing(session) {
  await session.send("Tracing.start", {
    categories: categories.join(","),
    transferMode: "ReturnAsStream",
  });
}

async function finishTracing(session) {
  const completed = new Promise((resolve) => session.once("Tracing.tracingComplete", resolve));
  await session.send("Tracing.end");
  const { stream } = await completed;
  const buffers = [];
  try {
    for (;;) {
      const reply = await session.send("IO.read", { handle: stream });
      buffers.push(Buffer.from(reply.data, reply.base64Encoded ? "base64" : "utf8"));
      if (reply.eof) return Buffer.concat(buffers);
    }
  } finally {
    await session.send("IO.close", { handle: stream });
  }
}

async function startImageFixture() {
  const image = await readFile(new URL("../public/gallery/g03-1536.webp", import.meta.url));
  const other = await readFile(new URL("../public/gallery/g02-1024.webp", import.meta.url));
  const server = createServer((req, res) => {
    if (req.url === "/") {
      res.writeHead(200, { "content-type": "text/html" });
      res.end(
        '<meta name="viewport" content="width=device-width"><img width="110" src="/other.webp"><img id="hero" width="240" decoding="async" src="/hero.webp">',
      );
    } else if (req.url === "/hero.webp" || req.url === "/other.webp") {
      res.writeHead(200, { "content-type": "image/webp" });
      res.end(req.url === "/hero.webp" ? image : other);
    } else res.writeHead(404).end();
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return { server, base: `http://127.0.0.1:${server.address().port}` };
}

const heroSelector = ".artwork-stage__image--current a.gallery-feature-open img";
const galleryLink = '#command-atlas-information a[href="/gallery"]';
const entryMark = "dwGalleryTraceEntry";

function roundedMs(microseconds) {
  return Math.round(microseconds) / 1000;
}

function decodeEvents(events, source, nodeId, entryTime) {
  const draws = events.filter((event) => event.name === "Draw LazyPixelRef");
  const paints = events.filter(
    (event) =>
      event.name === "PaintImage" &&
      event.args?.data?.url === source &&
      (nodeId === undefined || event.args.data.nodeId === nodeId),
  );
  // Chromium records the URL and renderer node when it builds the display
  // item. Its nested draw event supplies the ID used by a raster-thread decode.
  const lazyRefs = new Set();
  const entryRefs = new Set();
  for (const paint of paints) {
    for (const draw of draws) {
      if (
        draw.pid === paint.pid &&
        draw.tid === paint.tid &&
        draw.ts >= paint.ts &&
        draw.ts <= paint.ts + paint.dur &&
        draw.args?.LazyPixelRef !== undefined
      ) {
        const reference = `${draw.pid}:${draw.args.LazyPixelRef}`;
        lazyRefs.add(reference);
        if (paint.ts >= entryTime) entryRefs.add(reference);
      }
    }
  }

  const decoded = events
    .filter(
      (event) =>
        event.name === "Decode LazyPixelRef" &&
        event.ph === "X" &&
        event.dur > 0 &&
        lazyRefs.has(`${event.pid}:${event.args?.LazyPixelRef}`),
    )
    .map((event) => ({
      lazyRef: `${event.pid}:${event.args.LazyPixelRef}`,
      startMs: roundedMs(event.ts - entryTime),
      endMs: roundedMs(event.ts + event.dur - entryTime),
      durationMs: roundedMs(event.dur),
    }))
    .sort((a, b) => a.endMs - b.endMs);

  const requests = new Set(
    events
      .filter((event) => event.name === "ResourceSendRequest" && event.args?.data?.url === source)
      .map((event) => `${event.pid}:${event.args.data.requestId}`),
  );
  const finishes = events
    .filter(
      (event) =>
        event.name === "ResourceFinish" &&
        requests.has(`${event.pid}:${event.args?.data?.requestId}`),
    )
    .map((event) => ({
      responseEndMs: roundedMs(event.args.data.finishTime * 1e6 - entryTime),
      bodyBytes: event.args.data.encodedDataLength,
      failed: event.args.data.didFail,
    }));
  const entryPaints = paints.filter((event) => event.ts >= entryTime);
  const entryDecodes = decoded.filter((event) => entryRefs.has(event.lazyRef));
  const firstDecode = entryDecodes[0] ?? null;
  return {
    paintRecords: entryPaints.length,
    firstPaintRecordMs: entryPaints.length
      ? roundedMs(Math.min(...entryPaints.map((event) => event.ts)) - entryTime)
      : null,
    lazyRefs: [...entryRefs],
    firstDecode,
    decodeObserved: firstDecode !== null,
    decoded: entryDecodes,
    preparationDecodes: decoded.filter((event) => event.endMs < 0),
    resourceFinishes: finishes,
  };
}

async function waitForHero(page) {
  await page.waitForFunction(
    (selector) => {
      const image = document.querySelector(selector);
      return Boolean(image?.complete && image.naturalWidth > 0);
    },
    heroSelector,
    { timeout: 90000 },
  );
}

async function resolveTraceNode(page, selector, targetSession) {
  const { root } = await targetSession.send("DOM.getDocument");
  const { nodeId } = await targetSession.send("DOM.querySelector", {
    nodeId: root.nodeId,
    selector,
  });
  const { node } = await targetSession.send("DOM.describeNode", { nodeId });
  return {
    nodeId: node.backendNodeId,
    source: await page.locator(selector).evaluate((image) => image.currentSrc),
  };
}

async function setupEntry(page, base, scenario) {
  if (scenario === "revisit") {
    // Use the shared artwork URL to finish hydration before the save action.
    // Both builds use this same unmeasured preparation and real storage write.
    await page.goto(base + "/gallery?work=g02", { waitUntil: "domcontentloaded" });
    const viewer = page.locator("dialog[open]");
    await viewer.waitFor({ timeout: 45000 });
    const details = viewer.locator(".gallery-viewer-tools");
    if (!(await details.evaluate((element) => element.open)))
      await details.locator("summary").click();
    await viewer.getByRole("button", { name: /^トップに飾る$/ }).click();
    const saved = await page.evaluate(() =>
      localStorage.getItem("deception-world.gallery-feature.v1"),
    );
    if (saved !== "g02") throw new Error(`Expected g02 selection, got ${saved}`);
    await page.goto(base + "/gallery-tours", { waitUntil: "load" });
    await page.waitForTimeout(1500);
  } else if (scenario === "world") {
    await page.goto(base + "/world", { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "メニューを開く" }).first().click();
    await page.locator("#command-atlas-tab-information").click();
    await page.evaluate(
      ({ selector, mark }) => {
        const listener = (event) => {
          if (!event.target.closest(selector)) return;
          performance.mark(mark);
          window.removeEventListener("click", listener, true);
        };
        window.addEventListener("click", listener, true);
      },
      { selector: galleryLink, mark: entryMark },
    );
  }
}

async function traceEntry(browser, base, scenario) {
  const context = await browser.newContext({
    viewport,
    isMobile: true,
    hasTouch: true,
    ignoreHTTPSErrors: true,
  });
  try {
    const page = await context.newPage();
    const target = await context.newCDPSession(page);
    const session = await browser.newBrowserCDPSession();
    const tracePath = join(
      output,
      `chrome-native-decode-${new URL(base).port}-${scenario}-trace.json`,
    );
    await startTracing(session);
    let raw;
    let hero;
    try {
      await setupEntry(page, base, scenario);
      if (scenario === "world") await page.locator(galleryLink).first().click({ timeout: 60000 });
      else await page.goto(base + "/gallery", { waitUntil: "domcontentloaded" });
      await waitForHero(page);
      // Let Chromium paint and naturally raster/decode. No .decode() or pixel readback.
      await page.waitForTimeout(2200);
      hero = await resolveTraceNode(page, heroSelector, target);
    } finally {
      raw = await finishTracing(session);
      await writeFile(tracePath, raw);
    }
    const { traceEvents } = JSON.parse(raw);
    const entry =
      scenario === "world"
        ? traceEvents.find((event) => event.name === entryMark)
        : traceEvents.findLast(
            (event) =>
              event.name === "navigationStart" &&
              event.args?.data?.documentLoaderURL === base + "/gallery",
          );
    if (!entry) throw new Error(`Missing trace clock for ${base} ${scenario}`);
    const expected = scenario === "revisit" ? "g02" : "g03";
    if (!new URL(hero.source).pathname.startsWith(`/gallery/${expected}-`))
      throw new Error(`Expected ${expected}, saw ${hero.source}`);
    return {
      base,
      scenario,
      engine: `Chrome ${browser.version()}`,
      viewport,
      tracePath,
      hero,
      entryClock: entry.name,
      ...decodeEvents(traceEvents, hero.source, hero.nodeId, entry.ts),
      stickers: GALLERY_CURTAIN_STICKERS.map((path) => {
        const source = new URL(path, base).href;
        return { source, ...decodeEvents(traceEvents, source, undefined, entry.ts) };
      }),
    };
  } finally {
    await context.close();
  }
}

function compactTiming(source, result) {
  const firstAfterEntry = result.decoded.find((event) => event.endMs >= 0);
  const firstAfterResponse = result.decoded.find((event) =>
    result.resourceFinishes.some(
      (request) =>
        !request.failed &&
        Number.isFinite(request.responseEndMs) &&
        event.startMs >= request.responseEndMs,
    ),
  );
  return {
    image: new URL(source).pathname,
    responseEndMs: result.resourceFinishes.map((request) => request.responseEndMs),
    firstDecodeStartMs: result.firstDecode?.startMs ?? null,
    firstDecodeEndMs: result.firstDecode?.endMs ?? null,
    firstDecodeDurationMs: result.firstDecode?.durationMs ?? null,
    firstDecodeAfterEntryMs: firstAfterEntry?.endMs ?? null,
    firstDecodeAfterResponseMs: firstAfterResponse?.endMs ?? null,
    decodeCount: result.decoded.length,
    preparationDecodeCount: result.preparationDecodes.length,
  };
}

function compactReport(results) {
  return {
    method: "Chrome native trace: PaintImage → Draw LazyPixelRef → Decode LazyPixelRef",
    networkFixture: "HTTP/2 loopback, 5 Mbps downstream, 80 ms request-to-response delay",
    timing:
      "Milliseconds from navigationStart or captured /world menu link click. Negative values are preparation. Null means no associated native record was observed.",
    runs: results.map((result) =>
      result.error
        ? result
        : {
            base: result.base,
            engine: result.engine,
            scenario: result.scenario,
            viewport: result.viewport,
            entryClock: result.entryClock,
            hero: compactTiming(result.hero.source, result),
            stickers: result.stickers.map((sticker) => compactTiming(sticker.source, sticker)),
          },
    ),
  };
}

if (process.argv.includes("--probe")) {
  await mkdir(output, { recursive: true });
  const { server, base } = await startImageFixture();
  let browser;
  try {
    browser = await chromium.launch({ channel: process.env.PW_BROWSER_CHANNEL || "chrome" });
    const session = await browser.newBrowserCDPSession();
    const context = await browser.newContext({ viewport, isMobile: true, hasTouch: true });
    const page = await context.newPage();
    const target = await context.newCDPSession(page);
    await startTracing(session);
    await page.goto(base);
    await page.waitForTimeout(350);
    const trace = await finishTracing(session);
    await writeFile(join(output, "chrome-native-decode-probe.json"), trace);
    const { traceEvents } = JSON.parse(trace);
    const entry = traceEvents.find(
      (event) =>
        event.name === "navigationStart" && event.args?.data?.documentLoaderURL === base + "/",
    );
    for (const selector of ["#hero", 'img[src="/other.webp"]']) {
      const image = await resolveTraceNode(page, selector, target);
      const timing = decodeEvents(traceEvents, image.source, image.nodeId, entry.ts);
      if (!timing.firstDecode)
        throw new Error(`Fixture decode was not URL-attributed for ${image.source}`);
      console.log(JSON.stringify({ image, ...timing }));
    }
  } finally {
    await browser?.close();
    server.close();
  }
} else {
  const bases = process.env.BASE_URLS?.split(",") ?? [];
  const scenarios = (process.env.SCENARIOS ?? "direct,revisit,world").split(",");
  if (
    !bases.length ||
    bases.some((base) => !/^https?:\/\/127\.0\.0\.1:\d+$/.test(base)) ||
    scenarios.some((scenario) => !["direct", "revisit", "world"].includes(scenario))
  ) {
    throw new Error("Set BASE_URLS to comma-separated localhost URLs, or run --probe");
  }
  await mkdir(output, { recursive: true });
  const browser = await chromium.launch({ channel: process.env.PW_BROWSER_CHANNEL || "chrome" });
  try {
    const results = [];
    for (const base of bases) {
      for (const scenario of scenarios) {
        try {
          results.push(await traceEntry(browser, base, scenario));
        } catch (error) {
          results.push({ base, scenario, error: String(error) });
        }
        const result = results.at(-1);
        console.log(
          JSON.stringify({
            base,
            scenario,
            error: result.error,
            hero: result.hero,
            firstDecode: result.firstDecode,
            stickersWithDecode: result.stickers?.filter((sticker) => sticker.firstDecode).length,
          }),
        );
      }
    }
    const prefix = `chrome-native-decode-${bases.map((base) => new URL(base).port).join("-")}`;
    await writeFile(join(output, `${prefix}-summary.json`), JSON.stringify(results, null, 2));
    await writeFile(
      join(output, `${prefix}-compact.json`),
      JSON.stringify(compactReport(results), null, 2),
    );
    if (results.some((result) => result.error || !result.firstDecode)) process.exitCode = 1;
  } finally {
    await browser.close();
  }
}
