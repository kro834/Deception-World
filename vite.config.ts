import type { Plugin } from "vite";
import { defineConfig } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { nitro } from "nitro/vite";
import { fileURLToPath } from "node:url";
import { FINAL_STAGE_NATIVE_WIDTHS } from "./src/lib/rexonance-images.ts";
// @ts-expect-error JS plugin alongside the TS vite config
import { grokPwaPlugin } from "./scripts/grok-pwa-plugin.mjs";
// @ts-expect-error JS PostCSS step alongside the TS vite config
import { glassSelectorBuckets } from "./scripts/glass-selector-buckets.mjs";
// @ts-expect-error JS plugin alongside the TS vite config
import { homeMenuCssPlugin } from "./scripts/home-menu-css.mjs";
// @ts-expect-error JS plugin alongside the TS vite config
import { startOwnPagePlugin } from "./scripts/start-own-page.mjs";

const legacyImageRedirects = Object.fromEntries(
  [
    ...Object.entries(FINAL_STAGE_NATIVE_WIDTHS).map(([source, width]) => [
      source.replace(/\.webp$/, `-delivery-${width}.webp`),
      source,
    ]),
    ["/app-icon.png", "/__grok/icon-512.png"],
    // Browsers and crawlers ask for /favicon.ico on their own; the site's
    // icon is a PNG (the head links /favicon.png and /favicon-32.png).
    ["/favicon.ico", "/favicon.png"],
    ["/manager-lejas-face.jpeg", "/manager-lejas-portrait.jpeg"],
    ["/poster-card-32.jpeg", "/poster-card-32-20260825.jpeg"],
    ["/rider-cipher-thumbnail.jpeg", "/rider-cipher-thumbnail-20260825.jpeg"],
  ].map(([from, to]) => [from, { redirect: { to, status: 308 } }]),
);

/**
 * Protected phrase units (2026-11-26, owner 「途中改行を根こそぎ直して」): the
 * site's own JSX gets React's runtime through src/lib/phrase-jsx-runtime.js,
 * which keeps proper nouns, terms, bracketed titles and number tokens on one
 * line with a nowrap <dw-u> (src/lib/phrase-children.js). Server and client
 * builds both resolve it, so hydration matches. Dependencies and the phrase
 * modules themselves import React's runtime directly.
 */
function phraseJsxRuntime(): Plugin {
  const local = (path: string) => fileURLToPath(new URL(path, import.meta.url));
  const runtime: Record<string, string> = {
    "react/jsx-runtime": local("./src/lib/phrase-jsx-runtime.js"),
    "react/jsx-dev-runtime": local("./src/lib/phrase-jsx-dev-runtime.js"),
  };
  const src = local("./src/");
  const phraseModules = local("./src/lib/phrase-");
  let serve = false;
  return {
    name: "deception-world:phrase-jsx-runtime",
    enforce: "pre",
    configResolved(config) {
      serve = config.command === "serve";
    },
    transform(code, id) {
      if (!serve) return null;
      const path = id.replace(/^\0/, "").split("?")[0];
      if (!path.startsWith(src) || !/\.[jt]sx$/.test(path)) return null;
      // Vite dev externalizes React runtime imports on the server before
      // resolveId hooks run. Give our JSX its own internal runtime specifier
      // so server-rendered and hydrated text receive the same phrase units.
      return { code: `/* @jsxImportSource virtual:dw-phrase */\n${code}`, map: null };
    },
    resolveId(id, importer) {
      if (id === "virtual:dw-phrase/jsx-runtime") return runtime["react/jsx-runtime"];
      if (id === "virtual:dw-phrase/jsx-dev-runtime") return runtime["react/jsx-dev-runtime"];
      const target = runtime[id];
      if (!target || !importer) return null;
      const from = importer.replace(/^\0/, "").split("?")[0];
      if (!from.startsWith(src) || from.startsWith(phraseModules)) return null;
      return target;
    },
  };
}

/**
 * Finish PGLite bootstrap during dev-server setup (before traffic). Vite awaits
 * async `configureServer` hooks. Production: `src/lib/db` kicks `ensureDbReady`
 * on import.
 */
function pgliteBootstrapPlugin(): Plugin {
  return {
    name: "app-builder:pglite-bootstrap",
    apply: "serve",
    async configureServer(server) {
      try {
        const mod = (await server.ssrLoadModule("/src/lib/db.ts")) as {
          ensureDbReady?: () => Promise<void>;
        };
        if (typeof mod.ensureDbReady === "function") {
          await mod.ensureDbReady();
        }
      } catch (err) {
        console.error("[app-builder] DB bootstrap failed:", err);
        throw err;
      }
    },
  };
}

/**
 * Live-preview OAuth popup — handled HERE so the agent never has to create a
 * `/auth/popup` route (and cannot break it by scaffolding a React page that
 * paints the full app shell in the popup).
 *
 * `signIn` (client.ts) opens `/auth/popup?providerId=…` in a top-level window.
 * This middleware runs before TanStack Start, calls `handleAuthPopupRequest`,
 * and returns the 302 / completion HTML. Deployed apps do not use the popup
 * (full-page OAuth redirect), so `apply: "serve"` is enough.
 */
function authPopupPlugin(): Plugin {
  return {
    name: "app-builder:auth-popup",
    apply: "serve",
    configureServer(server) {
      // Register immediately (not in a returned post-hook) so we run BEFORE
      // TanStack Start / the SPA HTML fallback. A model-authored
      // `src/routes/auth/popup.tsx` React page must never win this path.
      server.middlewares.use(async (req, res, next) => {
        try {
          const rawUrl = req.url ?? "";
          const pathOnly = rawUrl.split("?", 1)[0] ?? "";
          if (pathOnly !== "/auth/popup") {
            next();
            return;
          }
          if ((req.method ?? "GET").toUpperCase() !== "GET") {
            res.statusCode = 405;
            res.setHeader("content-type", "text/plain; charset=utf-8");
            res.end("Method Not Allowed");
            return;
          }

          const host = String(
            req.headers["x-forwarded-host"] ?? req.headers.host ?? "localhost:8080",
          );
          const proto = String(
            req.headers["x-forwarded-proto"] ??
              ((req.socket as { encrypted?: boolean } | undefined)?.encrypted ? "https" : "http"),
          );
          const requestHeaders = new Headers();
          for (const [key, value] of Object.entries(req.headers)) {
            if (value === undefined) continue;
            if (Array.isArray(value)) {
              for (const v of value) requestHeaders.append(key, v);
            } else {
              requestHeaders.set(key, value);
            }
          }
          // Ensure Host is the public preview host so Better Auth's dynamic
          // baseURL / redirect_uri match the popup origin.
          if (!requestHeaders.has("host")) requestHeaders.set("host", host);

          const request = new Request(`${proto}://${host}${rawUrl}`, {
            method: "GET",
            headers: requestHeaders,
          });

          const mod = (await server.ssrLoadModule("/src/lib/auth/popup.server.ts")) as {
            handleAuthPopupRequest: (req: Request) => Promise<Response>;
          };
          const response = await mod.handleAuthPopupRequest(request);

          res.statusCode = response.status;
          // Preserve multiple Set-Cookie headers (OAuth state + session).
          const setCookies =
            typeof response.headers.getSetCookie === "function"
              ? response.headers.getSetCookie()
              : [];
          response.headers.forEach((value, key) => {
            if (key.toLowerCase() === "set-cookie") return;
            res.setHeader(key, value);
          });
          for (const cookie of setCookies) {
            res.appendHeader("set-cookie", cookie);
          }
          const body = Buffer.from(await response.arrayBuffer());
          res.end(body);
        } catch (err) {
          console.error("[app-builder] /auth/popup handler failed:", err);
          if (!res.headersSent) {
            res.statusCode = 500;
            res.setHeader("content-type", "text/plain; charset=utf-8");
            res.end("auth popup failed");
          }
        }
      });
    },
  };
}

// `0.0.0.0:8080` is the live-preview contract — don't change host/port.
// Keep `nitro` gated to `build` (the Vercel deploy target): enabled in dev it
// opens a second dev-server port, which breaks the single-port preview.
// The dev server starts once `src/router.tsx` and `src/routes/` exist — see
// AGENTS.md § "First scaffold".
/** Dated pictures of the saga pages that never change under their name. */
const SAGA_DATED_PICTURES = [
  "/extreme-suitup-20261111/**",
  "/far-from-exhibit-20261119/**",
  "/far-from-fire-20261118/**",
  "/illusionculum-nanites-20261027/**",
  "/nanite-forge-20261118/**",
  "/rexonance-flame-natural-20261019/**",
  "/rexonance-nanites-20261023/**",
  "/rexonance-suit-base-20261023/**",
  "/rexonance-zenith-20261023/**",
  "/rexonance-prism-arrival-20261221.png",
  "/rexonance-prism-driver-20261221.webp",
  "/rexonance-prism-figure-20261221.webp",
  "/rexonance-prism-max-standing-20261222.webp",
  "/rexonance-prism-ultra-standing-20261222.webp",
  "/rider-rexonance-saga-pickup-20261221-delivery-640.webp",
  "/rider-rexonance-saga-pickup-20261221-delivery-960.webp",
  "/rider-rexonance-saga-pickup-20261221-delivery-1086.webp",
  "/rider-rexonance-max-20261221-delivery-640.webp",
  "/rider-rexonance-max-20261221-delivery-960.webp",
  "/rider-rexonance-max-20261221-delivery-1086.webp",
  "/rider-rexonance-ultra-20261221-delivery-640.webp",
  "/rider-rexonance-ultra-20261221-delivery-960.webp",
  "/rider-rexonance-ultra-20261221-delivery-1086.webp",
  "/saga-extreme-middle-20261006.webp",
  "/saga-extreme-middle-20261006-640.webp",
  "/saga-extreme-ultra-20261006-delivery.webp",
  "/far-from-p16-core-20261023.webp",
  "/far-from-p16-core-20261023-720.webp",
];

export default defineConfig(({ command }) => ({
  server: {
    host: "0.0.0.0",
    port: 8080,
    strictPort: true,
  },
  resolve: { tsconfigPaths: true },
  // Group only modules that the initial client graph already needs. Dynamic
  // route entries and optional features keep their own on-demand boundaries.
  environments: {
    client: {
      build: {
        rolldownOptions: {
          output: {
            codeSplitting: {
              groups: [{ name: "startup-shared", tags: ["$initial"], minShareCount: 2 }],
            },
          },
        },
      },
    },
  },
  // Every site sheet's `:is(…)`-ended selectors get a key each, so the style
  // engine stops trying them on every element (QA 2026-10-31 for the liquid
  // glass; owner 2026-11-06 for the whole site).
  css: { postcss: { plugins: [glassSelectorBuckets()] } },
  plugins: [
    phraseJsxRuntime(),
    pgliteBootstrapPlugin(),
    // Before tanstackStart so /auth/popup never falls through to the SPA.
    authPopupPlugin(),
    // PWA head + ?install=1 tutorial page; runs before Start/Nitro.
    grokPwaPlugin(),
    // "/": the side menu's sheet and the bar trigger's rules, generated from
    // the shared menu cascade (owner 2026-12-17, O3).
    homeMenuCssPlugin(),
    // A page left early must not end the start of the page after it.
    startOwnPagePlugin(),
    tailwindcss(),
    tanstackStart(),
    ...(command === "build"
      ? [
          nitro({
            preset: "vercel",
            // Keep the embedded database's runtime next to its .data/.wasm files.
            // Bundling it into _libs loses these assets on an unconfigured host.
            traceDeps: ["@electric-sql/pglite*"],
            vercel: {
              functions: {
                // waitUntil collectors need enough time to survive mobile
                // backgrounding and slow Pro responses.
                maxDuration: 300,
              },
            },
            // Auto-registers server/middleware/* (the PWA install page +
            // manifest + head-tag middleware). Nitro v3 defaults serverDir to
            // false, so removing this silently unwires /?install=1 on deploys.
            serverDir: "./server",
            // The font subsets carry a content hash in their names
            // (scripts/build-font-subsets.mjs), like /assets/.
            routeRules: {
              ...legacyImageRedirects,
              // 2026-11-23: owner removed the DOGS archive (「DOGS archiveは消して」);
              // the old URL moves to the home page for good.
              "/dogs-archive": { redirect: { to: "/", status: 308 } },
              // 2026-12-03: テロボロスサーガ was renamed 仮面ライダーレクソナンスサーガ
              // エスクエーサー and moved to a new address (owner); the old one
              // forwards for good. The browser keeps the #hash across it.
              "/teloboros-saga": { redirect: { to: "/rexonance-saga-s-quasar", status: 308 } },
              // Tier 1: Date-stamped immutable static asset directories.
              "/illusionculum-saga-20261023/**": {
                headers: { "cache-control": "public, max-age=31536000, immutable" },
              },
              "/far-from-saga-20261022/**": {
                headers: { "cache-control": "public, max-age=31536000, immutable" },
              },
              "/far-from-ultra-20261022/**": {
                headers: { "cache-control": "public, max-age=31536000, immutable" },
              },
              "/meta-unitas-saga-20261023/**": {
                headers: { "cache-control": "public, max-age=31536000, immutable" },
              },
              "/illusionculum-suit-20261023/**": {
                headers: { "cache-control": "public, max-age=31536000, immutable" },
              },
              "/far-from-suit-20261023/**": {
                headers: { "cache-control": "public, max-age=31536000, immutable" },
              },
              "/meta-unitas-rx-suit-20261023/**": {
                headers: { "cache-control": "public, max-age=31536000, immutable" },
              },
              "/ciel-inferno-20261019/**": {
                headers: { "cache-control": "public, max-age=31536000, immutable" },
              },
              "/far-from-entry-20261022/**": {
                headers: { "cache-control": "public, max-age=31536000, immutable" },
              },
              "/teloboros-rx-suit-20261203/**": {
                headers: { "cache-control": "public, max-age=31536000, immutable" },
              },
              "/teloboros-skin-20261204/**": {
                headers: { "cache-control": "public, max-age=31536000, immutable" },
              },
              "/ex-saga-driver-20261204/**": {
                headers: { "cache-control": "public, max-age=31536000, immutable" },
              },
              "/rexonance-forms-20261011/**": {
                headers: { "cache-control": "public, max-age=31536000, immutable" },
              },
              "/rexonance-suit-20261023/**": {
                headers: { "cache-control": "public, max-age=31536000, immutable" },
              },
              "/ring-glass-20261123/**": {
                headers: { "cache-control": "public, max-age=31536000, immutable" },
              },
              // The saga pages' other dated pictures: without a rule the host
              // answers "max-age=0, must-revalidate", so a phone asked again
              // for each of them on every visit. New art takes a new name.
              ...Object.fromEntries(
                SAGA_DATED_PICTURES.map((path) => [
                  path,
                  { headers: { "cache-control": "public, max-age=31536000, immutable" } },
                ]),
              ),
              // Tier 2: Long-lived static media directories with SWR.
              // "/gallery/**" also matches the /gallery page itself, which must
              // be fetched fresh after a release (and is never shared-cached).
              "/gallery": {
                headers: { "cache-control": "private, no-cache" },
              },
              "/gallery/**": {
                headers: { "cache-control": "public, max-age=604800, stale-while-revalidate=2592000" },
              },
              "/episodes/**": {
                headers: { "cache-control": "public, max-age=604800, stale-while-revalidate=2592000" },
              },
              "/archive-media/**": {
                headers: { "cache-control": "public, max-age=604800, stale-while-revalidate=2592000" },
              },
              "/fonts/**": {
                headers: { "cache-control": "public, max-age=604800, stale-while-revalidate=2592000" },
              },
              "/record-art/**": {
                headers: { "cache-control": "public, max-age=604800, stale-while-revalidate=2592000" },
              },
              "/exhibition-studio/**": {
                headers: { "cache-control": "public, max-age=604800, stale-while-revalidate=2592000" },
              },
              "/teloboros-saga/**": {
                headers: { "cache-control": "public, max-age=604800, stale-while-revalidate=2592000" },
              },
              "/saga-cinema-assets/**": {
                headers: { "cache-control": "public, max-age=604800, stale-while-revalidate=2592000" },
              },
              // Dated, but each was once corrected under its own name.
              "/rexonance-skin-20261111/**": {
                headers: { "cache-control": "public, max-age=604800, stale-while-revalidate=2592000" },
              },
              "/far-from-nanites-20261022/**": {
                headers: { "cache-control": "public, max-age=604800, stale-while-revalidate=2592000" },
              },
              "/rain-city-materials/**": {
                headers: { "cache-control": "public, max-age=604800, stale-while-revalidate=2592000" },
              },
              "/fonts/subsets/**": {
                headers: { "cache-control": "public, max-age=31536000, immutable" },
              },
            },
          }),
        ]
      : []),
    viteReact(),
  ],
}));
