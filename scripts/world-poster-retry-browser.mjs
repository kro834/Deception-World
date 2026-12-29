import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer, get as httpGet } from "node:http";
import { get as httpsGet } from "node:https";

export async function checkWorldPosterRetry(browser, upstream) {
  const get = upstream.startsWith("https:") ? httpsGet : httpGet;
  const failures = [];
  for (const { target, index } of [
    { target: /^\/deception-world-poster-delivery(?:-\d+)?\.webp$/, index: 1 },
    { target: /^\/poster-card-03-delivery\.webp$/, index: 2 },
  ]) {
    const requests = [];
    let recovered = false;
    // Playwright routing disables the HTTP cache. Serve a cacheable 404 from
    // a loopback proxy so a remount of the original URL can really re-use it.
    const server = createServer((incoming, outgoing) => {
      if (incoming.method !== "GET" || !/^\/(?!\/)/.test(incoming.url)) {
        outgoing.writeHead(405).end();
        return;
      }
      const { pathname } = new URL(incoming.url, upstream);
      if (target.test(pathname)) {
        requests.push(incoming.url);
        if (!recovered) {
          outgoing.writeHead(404, { "cache-control": "public, max-age=120" }).end();
          return;
        }
      }
      // Fixed anonymous upstream. No cookies or authorization are forwarded.
      get(upstream, { path: incoming.url }, (response) => {
        if (response.headers["content-type"]?.startsWith("text/html")) {
          response.headers["content-security-policy"] =
            "default-src 'self' data: blob:; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'";
        }
        outgoing.writeHead(response.statusCode, response.headers);
        response.pipe(outgoing);
      }).on("error", () => outgoing.destroy());
    });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    let page;
    try {
      page = await browser.newPage({
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 3,
        reducedMotion: "reduce",
        serviceWorkers: "block",
      });
      page.setDefaultTimeout(30000);
      const response = await page.goto(`http://127.0.0.1:${server.address().port}/world`, {
        waitUntil: "domcontentloaded",
      });
      assert.equal(response?.status(), 200);
      await page.waitForFunction(
        () => document.documentElement.dataset.worldPageVisible === "true",
      );
      const current = page.locator(".world-stage-image-current");
      const recovery = page.locator(".world-poster-recovery");
      const status = recovery.getByRole("status");
      const retry = recovery.getByRole("button", { name: "再試行", exact: true });
      const selection = page.locator('.world-print-reel [aria-current="true"]');
      const counter = page.locator(".world-stage-readout output");
      const readyPrint = () =>
        current.evaluate((image) => image.complete && image.naturalWidth > 0);
      const counterValue = async () => Number.parseInt(await counter.textContent(), 10);
      const responsive = await current.evaluate((image) => ({
        srcSet: image.srcset,
        sizes: image.sizes,
      }));
      if (index === 2) {
        await current.evaluate((image) => image.decode());
        await selection.press("ArrowRight");
      }
      await status.waitFor({ state: "visible" });
      assert.ok(requests.length > 0, `poster ${index} received the injected 404`);
      assert.equal(await counterValue(), 1);
      if (index === 2) {
        assert.ok(await readyPrint(), "a failed selection leaves the previous print decoded");
        await retry.press("Enter");
        await retry.waitFor({ state: "visible" });
        assert.ok(await readyPrint(), "a failed retry also leaves the previous print decoded");
        assert.equal(await counterValue(), 1);
      }
      const failedRequests = requests.length;
      recovered = true;
      await retry.press("Enter");
      await page.waitForFunction(
        () =>
          document.querySelector(".world-stage-readout output")?.getAttribute("aria-busy") ===
          "false",
      );
      assert.ok(
        requests.length > failedRequests,
        `poster ${index}: retry reached the recovered server`,
      );
      await status.waitFor({ state: "hidden" });
      assert.equal(await counterValue(), index);
      assert.ok(await readyPrint(), `poster ${index} is decoded`);
      assert.match(await selection.getAttribute("aria-label"), new RegExp(`^${index} / `));
      assert.match(await current.evaluate((image) => new URL(image.currentSrc).pathname), target);
      if (index === 1) {
        assert.deepEqual(
          await current.evaluate((image) => ({
            srcSet: image.srcset.replace(/\?retry=\d+/g, ""),
            sizes: image.sizes,
          })),
          responsive,
          "retry preserves all responsive candidates and sizes",
        );
      }
      const shuffle = page.locator(".poster-shuffle");
      assert.ok(await shuffle.evaluate((button) => button === document.activeElement));
      console.log(
        `PASS ${browser.browserType().name()} /world poster ${index}: cached failure and keyboard retry`,
      );
    } catch (error) {
      failures.push(
        new Error(`Poster ${index}, requests ${requests.join(", ")}`, { cause: error }),
      );
    } finally {
      await page?.close();
      server.closeAllConnections();
      server.close();
    }
  }
  if (failures.length) throw new AggregateError(failures, "World poster retry regression");
}
