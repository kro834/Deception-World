// Run against two production previews. Compress their real responses before
// Chrome sees them; the stock local static preview serves identity encoding.
import http from "node:http";
import { brotliCompressSync, constants } from "node:zlib";
import { writeFile } from "node:fs/promises";
import { chromium } from "playwright";

const [before, after, target] = process.argv.slice(2);
if (!before || !after || !target) {
  throw new Error("Usage: node scripts/measure-gallery-css.mjs BEFORE_URL AFTER_URL OUT.json");
}
const rounds = Number(process.env.ROUNDS || 7);
const compression = { params: { [constants.BROTLI_PARAM_QUALITY]: 6 } };
async function compressedPreview(upstream) {
  const origin = new URL(upstream);
  if (
    origin.protocol !== "http:" ||
    !["127.0.0.1", "localhost", "[::1]"].includes(origin.hostname)
  ) {
    throw new Error("Expected the HTTP URL of a local production preview");
  }
  const assets = new Map();
  const server = http.createServer((request, response) => {
    const url = new URL(request.url, origin);
    if (request.method !== "GET" || url.origin !== origin.origin) {
      response.writeHead(403);
      response.end();
      return;
    }
    const onError = () => {
      if (!response.headersSent) response.writeHead(502);
      response.end();
    };
    const headers = { ...request.headers, host: url.host, "accept-encoding": "identity" };
    const send = ({ status, headers: head, body }) => {
      response.writeHead(status, head);
      response.end(body);
    };
    if (assets.has(url.href)) return send(assets.get(url.href));
    http
      .get(url, { headers }, (incoming) => {
        const head = { ...incoming.headers };
        delete head["transfer-encoding"];
        delete head.connection;
        if (!/text\/|javascript|json|svg/.test(head["content-type"] || "")) {
          response.writeHead(incoming.statusCode, head);
          incoming.pipe(response);
          return;
        }
        const chunks = [];
        incoming.on("data", (chunk) => chunks.push(chunk));
        incoming.on("end", () => {
          const body = brotliCompressSync(Buffer.concat(chunks), compression);
          head["content-encoding"] = "br";
          head["content-length"] = body.length;
          const result = { status: incoming.statusCode, headers: head, body };
          if (incoming.statusCode === 200 && url.pathname.startsWith("/assets/"))
            assets.set(url.href, result);
          send(result);
        });
        incoming.on("error", onError);
      })
      .on("error", onError);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { url: "http://127.0.0.1:" + server.address().port, server };
}
const modes = [await compressedPreview(before), await compressedPreview(after)];
const browser = await chromium.launch({ channel: "chrome" });
const runs = [];
async function measure(index, width) {
  const mobile = width === 390;
  const context = await browser.newContext({
    viewport: { width, height: mobile ? 844 : 900 },
    deviceScaleFactor: mobile ? 3 : 1,
    isMobile: mobile,
    hasTouch: mobile,
    serviceWorkers: "block",
  });
  try {
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    const events = [];
    cdp.on("Tracing.dataCollected", ({ value }) => events.push(...value));
    await cdp.send("Network.enable");
    await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
    await cdp.send("Network.emulateNetworkConditions", {
      offline: false,
      latency: 40,
      downloadThroughput: 1_000_000,
      uploadThroughput: 500_000,
    });
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 2 });
    // Both builds have the same remote origins. Keep third-party variability
    // out of this comparison while exercising the real first-party network.
    await cdp.send("Network.setBlockedURLs", { urls: ["https://*"] });
    await cdp.send("Tracing.start", {
      categories: "devtools.timeline,blink.user_timing,loading",
      transferMode: "ReportEvents",
    });
    await page.goto(modes[index].url + "/gallery", { waitUntil: "commit" });
    await page.waitForFunction(
      () => performance.getEntriesByName("first-contentful-paint").length > 0,
    );
    const timing = await page.evaluate(() => {
      const fcp = performance.getEntriesByName("first-contentful-paint")[0].startTime;
      const styles = performance
        .getEntriesByType("resource")
        .filter((r) => new URL(r.name).pathname.endsWith(".css") && r.responseEnd <= fcp)
        .map((r) => ({
          file: new URL(r.name).pathname.split("/").pop(),
          start: r.startTime,
          end: r.responseEnd,
          bytes: r.encodedBodySize,
          wire: r.transferSize,
          decoded: r.decodedBodySize,
          blocking: r.renderBlockingStatus,
          encoding: r.contentEncoding,
        }));
      return { fcp, styles, firstPaint: performance.getEntriesByName("first-paint")[0]?.startTime };
    });
    const finished = new Promise((resolve) => cdp.once("Tracing.tracingComplete", resolve));
    await cdp.send("Tracing.end");
    await finished;
    const paint = events.find((e) => e.name === "firstContentfulPaint" && e.args?.data);
    if (!paint) throw new Error("Main-frame firstContentfulPaint missing from the trace");
    const onThread = events.filter(
      (e) => e.pid === paint.pid && e.tid === paint.tid && e.ts <= paint.ts,
    );
    const nav = onThread.find(
      (e) =>
        e.name === "navigationStart" &&
        e.args?.frame === paint.args.frame &&
        e.args?.data?.documentLoaderURL?.endsWith("/gallery"),
    );
    if (!nav) throw new Error("navigationStart missing from the Chrome renderer trace");
    // Union intersecting intervals (including nested style updates). Never
    // interpret all style recalculation time as attributable to CSS delivery.
    function elapsed(names) {
      const spans = onThread
        .filter((e) => names.includes(e.name) && e.ph === "X" && e.dur && e.ts >= nav.ts)
        .sort((a, b) => a.ts - b.ts);
      let end = nav.ts,
        total = 0;
      for (const e of spans) {
        const stop = Math.min(paint.ts, e.ts + e.dur);
        total += Math.max(0, stop - Math.max(e.ts, end));
        end = Math.max(stop, end);
      }
      return { count: spans.length, ms: Math.round(total / 10) / 100 };
    }
    const result = {
      build: index ? "after" : "before",
      width,
      ...timing,
      styleRecalc: elapsed(["UpdateLayoutTree"]),
      parseCSS: elapsed(["ParseAuthorStyleSheet"]),
      layout: elapsed(["Layout"]),
    };
    if (
      !result.styleRecalc.count ||
      !result.parseCSS.count ||
      !timing.styles.length ||
      timing.styles.some((s) => !s.bytes || (s.encoding && s.encoding !== "br"))
    ) {
      throw new Error(
        "Missing style recalc, resource or encoded-transfer samples: " + JSON.stringify(result),
      );
    }
    return result;
  } finally {
    await context.close();
  }
}
try {
  for (let iteration = -1; iteration < rounds; iteration++) {
    // Prime the servers' compression caches once, then alternate build order.
    for (const width of iteration % 2 ? [390, 1440] : [1440, 390]) {
      for (const index of iteration % 2 ? [1, 0] : [0, 1]) {
        const row = await measure(index, width);
        if (iteration >= 0) runs.push({ iteration, ...row });
        console.log(iteration, row.build, width, row.fcp, row.styles.length, row.styleRecalc.ms);
      }
    }
    if (runs.length)
      await writeFile(
        target,
        JSON.stringify({ chrome: browser.version(), rounds, runs }, null, 2) + "\n",
      );
  }
} finally {
  await browser.close();
  for (const { server } of modes) {
    server.closeAllConnections();
    server.close();
  }
}
