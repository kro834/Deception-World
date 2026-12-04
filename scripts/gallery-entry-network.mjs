// Loopback HTTP/2 network fixture for verify-gallery-entry-performance.mjs.
// node scripts/gallery-entry-network.mjs UPSTREAM_PORT HTTPS_PORT KEY_PEM CERT_PEM
// One shared 5 Mbps downstream, an 80 ms request-to-response delay, CDN-like
// text compression and real browser caching for the production build's assets.
import { readFileSync } from "node:fs";
import { request } from "node:http";
import { createSecureServer } from "node:http2";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import { brotliCompress, constants } from "node:zlib";

const [upstream, port, key, cert] = process.argv.slice(2);
if (
  ![upstream, port].every((v) => /^\d+$/.test(v ?? "") && Number(v) > 0 && Number(v) < 65536) ||
  !key ||
  !cert
) {
  throw new Error("Expected upstream port, HTTPS port, local key and certificate");
}
const bytesPerSecond = 5_000_000 / 8;
const latency = 80;
const compress = promisify(brotliCompress);
const compressed = new Map();
const active = [];
let timer;
let lastTick = 0;

// 2 KiB round-robin slices let images, scripts and CSS share one link.
function drain() {
  const now = performance.now();
  let credit = Math.floor((bytesPerSecond * Math.min(now - lastTick, 40)) / 1000);
  lastTick = now;
  while (credit > 0 && active.length) {
    const item = active.shift();
    if (item.res.destroyed || item.res.writableEnded) continue;
    const amount = Math.min(credit, 2048, item.body.length - item.offset);
    const end = item.offset + amount;
    item.res.write(item.body.subarray(item.offset, end));
    item.offset = end;
    credit -= amount;
    if (end < item.body.length) active.push(item);
    else item.res.end();
  }
  if (!active.length) {
    clearInterval(timer);
    timer = undefined;
  }
}

function getLocal(path, headers, method) {
  return new Promise((resolve, reject) => {
    const upstreamRequest = request(
      {
        host: "127.0.0.1",
        port: Number(upstream),
        path,
        headers,
        method,
      },
      (response) => {
        const chunks = [];
        response.on("data", (part) => chunks.push(part));
        response.on("error", reject);
        response.on("end", () =>
          resolve({
            status: response.statusCode,
            headers: response.headers,
            body: Buffer.concat(chunks),
          }),
        );
      },
    );
    upstreamRequest.on("error", reject);
    upstreamRequest.end();
  });
}

function staticPolicy(path) {
  if (path.startsWith("/assets/") || path.startsWith("/fonts/subsets/"))
    return "public, max-age=31536000, immutable";
  if (path.startsWith("/gallery/") || path.startsWith("/fonts/"))
    return "public, max-age=604800, stale-while-revalidate=2592000";
}

const blocked = new Set([
  "connection",
  "keep-alive",
  "transfer-encoding",
  "upgrade",
  "proxy-connection",
]);
const server = createSecureServer(
  { key: readFileSync(key), cert: readFileSync(cert), allowHTTP1: true },
  async (req, res) => {
    const start = performance.now();
    try {
      if (
        !["GET", "HEAD"].includes(req.method) ||
        !req.url?.startsWith("/") ||
        req.url.startsWith("//")
      ) {
        res.writeHead(405).end();
        return;
      }
      const headers = Object.fromEntries(
        Object.entries(req.headers).filter(
          ([name]) =>
            !name.startsWith(":") &&
            !blocked.has(name) &&
            !["host", "accept-encoding"].includes(name),
        ),
      );
      const reply = await getLocal(req.url, headers, req.method);
      const path = req.url.split("?")[0];
      const output = Object.fromEntries(
        Object.entries(reply.headers).filter(([name]) => !blocked.has(name)),
      );
      let body = reply.body;
      const type = output["content-type"] ?? "";
      if (
        reply.status === 200 &&
        body.length &&
        !output["content-encoding"] &&
        /text\/|javascript|json|svg/.test(type) &&
        /\bbr\b/.test(req.headers["accept-encoding"] ?? "")
      ) {
        const reuse = path.startsWith("/assets/");
        let encoded = reuse && compressed.get(req.url);
        if (!encoded) {
          encoded = compress(body, { params: { [constants.BROTLI_PARAM_QUALITY]: 4 } });
          if (reuse) compressed.set(req.url, encoded);
        }
        body = await encoded;
        output["content-encoding"] = "br";
        output.vary = [output.vary, "Accept-Encoding"].filter(Boolean).join(", ");
      }
      if (req.method !== "HEAD") output["content-length"] = body.length;
      if (!output["cache-control"] && reply.status === 200) {
        const policy = staticPolicy(path);
        if (policy) output["cache-control"] = policy;
      }
      // Keep off-origin fonts from escaping the shaped link without disabling
      // the browser's HTTP cache (Playwright request interception would).
      if (type.includes("text/html")) {
        const localFonts = "style-src 'self' 'unsafe-inline'; font-src 'self' data:";
        output["content-security-policy"] = [output["content-security-policy"], localFonts]
          .filter(Boolean)
          .join(", ");
      }
      await delay(Math.max(0, latency - (performance.now() - start)));
      if (res.destroyed) return;
      res.writeHead(reply.status, output);
      res.flushHeaders();
      if (!body.length || req.method === "HEAD") return res.end();
      active.push({ body, offset: 0, res });
      if (!timer) {
        lastTick = performance.now();
        timer = setInterval(drain, 10);
      }
    } catch (error) {
      if (!res.destroyed && !res.headersSent) res.writeHead(502).end();
      console.error("Preview request failed", req.url?.split("?")[0], error.message);
    }
  },
);
server.listen(Number(port), "127.0.0.1", () =>
  console.log(`https://127.0.0.1:${port} -> :${upstream}, 5 Mbps / 80 ms`),
);
