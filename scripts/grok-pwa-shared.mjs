/**
 * Single source of truth for platform head chrome (PWA, extensions.js, OG),
 * shared by the Vite plugin and Nitro middleware. Plain ESM so `node --test`
 * and the Nitro bundler can both consume it.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const DEFAULT_APP_NAME = "Grok App";
export const SITE_APP_NAME = "Deception World";
export const OG_SERVICE_URL_DEFAULT = "https://og.grok.me";
export const OG_SITE_REL_PATH = "src/lib/og/site.json";

const SHARE_META_KEYS = new Set([
  "og:title",
  "og:description",
  "og:image",
  "og:image:width",
  "og:image:height",
  "og:type",
  "og:url",
  "og:site_name",
  "twitter:card",
  "twitter:title",
  "twitter:image",
  "twitter:description",
  "x:game:image",
  "x:game:image:width",
  "x:game:image:height",
]);

export function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/** Inverse of escapeHtml. Decode &amp; last so a single pass undoes one encode. */
function unescapeHtml(value) {
  return String(value)
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&amp;", "&");
}

/** 6-digit hex for the og.grok.me placeholder, or "" if site.color is missing/invalid. */
function placeholderCardColor(site = {}) {
  const raw = String(site.color ?? "").trim();
  const hex = raw.startsWith("#") ? raw.slice(1) : raw;
  return /^[0-9a-fA-F]{6}$/.test(hex) ? hex : "";
}

/**
 * "wild-race.grok.me" → "Wild Race". Only published app hosts encode the
 * display name in the first label. Preview / guest hosts are image origins
 * only — slugifying them produced internal names like "Hds Abc 3000 Xy".
 */
export function appNameFromHost(hostHeader) {
  const host = String(hostHeader ?? "")
    .split(",")[0]
    .trim()
    .split(":")[0]
    .toLowerCase();
  if (!host.endsWith(".grok.me")) {
    return DEFAULT_APP_NAME;
  }
  const slug = host.split(".")[0] ?? "";
  if (!slug || slug === "www" || !/^[a-z0-9-]{1,63}$/.test(slug)) {
    return DEFAULT_APP_NAME;
  }
  return (
    slug
      .split("-")
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(" ") || DEFAULT_APP_NAME
  );
}

/** Hostname suitable for absolute og:image URLs. Preview guests (X-Forwarded-Host) are allowed. */
export function publicAppHost(hostHeader) {
  const host = String(hostHeader ?? "")
    .split(",")[0]
    .trim()
    .split(":")[0]
    .toLowerCase();
  if (!host || !/^[a-z0-9.-]+$/.test(host) || !host.includes(".")) return "";
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) return "";
  return host;
}

export function resolvePublicHost(hostHeader) {
  return publicAppHost(hostHeader) || publicAppHost(process.env?.VITE_PUBLIC_HOSTNAME);
}

/** The path and the whole query of a URL (a "?" inside the query stays in it). */
function splitPathAndQuery(url) {
  const value = String(url ?? "");
  const at = value.indexOf("?");
  return at === -1 ? [value, ""] : [value.slice(0, at), value.slice(at + 1)];
}

export function isInstallQuery(url) {
  const query = splitPathAndQuery(url)[1];
  const params = new URLSearchParams(query);
  const install = params.get("install");
  const platform = (params.get("platform") ?? "").toLowerCase();
  return (install === "1" || install === "true") && platform === "ios";
}

/** Paths that can carry an app document (vs assets / API / internals). */
export function isDocumentPath(pathname) {
  const path = String(pathname ?? "");
  return (
    !path.startsWith("/__grok/") &&
    !path.startsWith("/api/") &&
    !path.startsWith("/@") &&
    !path.startsWith("/node_modules") &&
    !/\.[a-z0-9]+$/i.test(path)
  );
}

export function acceptsHtml(accept) {
  const value = String(accept ?? "");
  return value === "" || value.includes("text/html") || value.includes("*/*");
}

/** The same URL without the install-tutorial params (used as the app link). */
export function stripInstallParams(url) {
  const [rawPath, query] = splitPathAndQuery(url ?? "/");
  // A path that starts "//" (or "/\\") would make the app link point at
  // another host; it is kept on this one.
  const path = /^[/\\]{2}/.test(rawPath)
    ? `/${rawPath.replace(/^[/\\]+/, "")}`
    : rawPath || "/";
  const params = new URLSearchParams(query);
  params.delete("install");
  params.delete("platform");
  const rest = params.toString();
  return rest ? `${path}?${rest}` : path;
}

export function renderInstallPageHtml(template, { host: _host, url } = {}) {
  return String(template)
    .replaceAll("{{APP_NAME}}", escapeHtml(SITE_APP_NAME))
    .replaceAll("{{APP_URL}}", escapeHtml(stripInstallParams(url)));
}

export function renderWebManifest(hostHeader) {
  // The publishing host is an opaque deployment slug, not the product name.
  // Keep appNameFromHost() available for platform utilities, but never expose
  // that slug as this site's iOS/Android Home Screen identity.
  void hostHeader;
  const name = SITE_APP_NAME;
  return JSON.stringify(
    {
      name,
      short_name: name,
      id: "/",
      start_url: "/",
      scope: "/",
      display: "standalone",
      background_color: "#000000",
      theme_color: "#000000",
      icons: [
        {
          src: "/__grok/icon-180.png",
          sizes: "180x180",
          type: "image/png",
        },
        {
          src: "/__grok/icon-192.png",
          sizes: "192x192",
          type: "image/png",
        },
        {
          src: "/__grok/icon-512.png",
          sizes: "512x512",
          type: "image/png",
        },
      ],
    },
    null,
    2,
  );
}

export function grokPwaHeadTags(appName = DEFAULT_APP_NAME) {
  return [
    // The app owns these tags in its initial router head. Keep the same
    // native Home Screen contract for documents using this fallback injector;
    // the manifest's display setting does not replace Apple's status-bar pair.
    ["manifest", '<link rel="manifest" href="/__grok/manifest.webmanifest">'],
    ["apple-touch-icon", '<link rel="apple-touch-icon" href="/__grok/icon-180.png">'],
    ["mobile-web-app-capable", '<meta name="mobile-web-app-capable" content="yes">'],
    ["apple-mobile-web-app-capable", '<meta name="apple-mobile-web-app-capable" content="yes">'],
    [
      "apple-mobile-web-app-title",
      `<meta name="apple-mobile-web-app-title" content="${escapeHtml(appName)}">`,
    ],
    [
      "apple-mobile-web-app-status-bar-style",
      '<meta name="apple-mobile-web-app-status-bar-style" content="black">',
    ],
    ["theme-color", '<meta name="theme-color" content="#000000">'],
  ];
}

export const GROK_EXTENSIONS_SCRIPT_SRC = "https://grok.com/grok-app-builder/extensions.js";

export function readGrokProjectId() {
  const fromProcess = typeof process !== "undefined" ? process.env?.VITE_PROJECT_ID : "";
  return String(fromProcess ?? "").trim();
}

export function readXCreator() {
  const fromProcess = typeof process !== "undefined" ? process.env?.X_CREATOR : "";
  return String(fromProcess ?? "").trim();
}

export function readXCreatorId() {
  const fromProcess = typeof process !== "undefined" ? process.env?.X_CREATOR_ID : "";
  return String(fromProcess ?? "").trim();
}

export function grokXCreatorHeadTags(creator = readXCreator(), creatorId = readXCreatorId()) {
  const name = String(creator ?? "").trim();
  const id = String(creatorId ?? "").trim();
  if (!name || !id) return [];
  return [
    `<meta property="x:creator" content="${escapeHtml(name)}">`,
    `<meta property="x:creator:id" content="${escapeHtml(id)}">`,
  ];
}

/** Platform "Created with Grok" banner — injected into every HTML document. */
export function grokExtensionsHeadTags(projectId = readGrokProjectId()) {
  const id = escapeHtml(projectId);
  const tags = [];
  if (projectId) {
    tags.push(`<meta name="grok-project-id" content="${id}">`);
  }
  tags.push(
    `<script src="${GROK_EXTENSIONS_SCRIPT_SRC}"${
      projectId ? ` data-project-id="${id}"` : ""
    } defer></script>`,
  );
  return tags;
}

export function readOgSite(cwd = process.cwd()) {
  try {
    const raw = readFileSync(join(cwd, OG_SITE_REL_PATH), "utf8");
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function detectCustomOgCard(cwd = process.cwd(), site = {}) {
  if (siteHasCustomCard(site)) return true;
  return existsSync(join(cwd, "public/og.jpg")) || existsSync(join(cwd, "public/og.png"));
}

/** Snapshot for Vite/Nitro to bake into the server bundle (Vercel has no workspace FS). */
export function snapshotOgIdentity(cwd = process.cwd()) {
  const site = { ...readOgSite(cwd) };
  if (detectCustomOgCard(cwd, site)) {
    site.card = "custom";
    site.image = site.image || customOgAssetPath(cwd);
  }
  if (existsSync(join(cwd, "public/x-banner.jpg"))) {
    site.banner = site.banner || "/x-banner.jpg";
  }
  return { site };
}

export function customOgAssetPath(cwd = process.cwd()) {
  if (existsSync(join(cwd, "public/og.png")) && !existsSync(join(cwd, "public/og.jpg"))) {
    return "/og.png";
  }
  return "/og.jpg";
}

export function ogServiceUrl() {
  const fromEnv = String(process.env?.VITE_OG_SERVICE_URL ?? "").trim();
  return (fromEnv || OG_SERVICE_URL_DEFAULT).replace(/\/+$/, "");
}

export function titleFromDocument(html) {
  const match = String(html ?? "").match(/<title\b[^>]*>([^<]*)<\/title>/i);
  return match ? unescapeHtml(match[1]).trim() : "";
}

/** The document head's <meta> tags as { key, content }, keyed by property or name. */
function documentMetaTags(html) {
  const head = String(html ?? "").split(/<\/head>/i)[0];
  const tags = [];
  for (const [tag] of head.matchAll(/<meta\b[^>]*>/gi)) {
    const key = tag.match(/\b(?:property|name)\s*=\s*(["'])(.*?)\1/i)?.[2];
    const content = tag.match(/\bcontent\s*=\s*(["'])(.*?)\1/is)?.[2];
    if (key && content != null) {
      tags.push({ key: key.toLowerCase(), content: unescapeHtml(content).trim() });
    }
  }
  return tags;
}

/**
 * The page's own share description: its og:description, else its meta
 * description. Read before the share tags are stripped, so a route that
 * describes itself keeps that description on its card.
 */
export function descriptionFromDocument(html) {
  const tags = documentMetaTags(html);
  return (
    tags.find(({ key, content }) => key === "og:description" && content)?.content ??
    tags.find(({ key, content }) => key === "description" && content)?.content ??
    ""
  );
}

/**
 * A route's own share card: a root-relative JPEG or PNG declared with its
 * og:image:width and og:image:height. Anything else (a relative or remote
 * URL, a WebP, a card without its size) leaves the site card in place.
 */
export function imageFromDocument(html) {
  const tags = documentMetaTags(html);
  const read = (key) => tags.find((tag) => tag.key === key)?.content ?? "";
  const path = read("og:image");
  const width = Number.parseInt(read("og:image:width"), 10);
  const height = Number.parseInt(read("og:image:height"), 10);
  if (!/^\/(?!\/)[\w./-]+\.(?:jpe?g|png)$/i.test(path) || path.includes("..")) return null;
  if (!(width > 0 && height > 0)) return null;
  return { path, width, height };
}

export function resolveOgTitle(
  site = {},
  appName = DEFAULT_APP_NAME,
  host = "",
  documentTitle = "",
) {
  const fromSite = String(site.title ?? "").trim();
  if (fromSite) return fromSite;
  const fromDoc = String(documentTitle ?? "").trim();
  if (fromDoc) return fromDoc;
  const fromHost = appNameFromHost(host);
  if (fromHost && fromHost !== DEFAULT_APP_NAME) return fromHost;
  const fromArg = String(appName ?? "").trim();
  return fromArg || DEFAULT_APP_NAME;
}

export function siteHasCustomCard(site = {}) {
  return String(site.card ?? "").toLowerCase() === "custom";
}

export function grokOgHeadTags({
  host = "",
  appName = DEFAULT_APP_NAME,
  site = {},
  documentTitle = "",
  documentDescription = "",
  documentImage = null,
} = {}) {
  const title = resolveOgTitle(site, appName, host, documentTitle);
  const publicHost = resolvePublicHost(host);
  const tags = [
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta property="og:title" content="${escapeHtml(title)}">`,
    `<meta name="twitter:title" content="${escapeHtml(title)}">`,
  ];
  // The site's description wins; otherwise the page's own (its route head).
  const description =
    String(site.description ?? "").trim() || String(documentDescription ?? "").trim();
  if (description) {
    tags.push(`<meta property="og:description" content="${escapeHtml(description)}">`);
    tags.push(`<meta name="twitter:description" content="${escapeHtml(description)}">`);
  }
  const type = String(site.type ?? "").toLowerCase() === "x:game" ? "x:game" : "website";
  tags.push(`<meta property="og:type" content="${type}">`);
  if (publicHost) {
    const custom = siteHasCustomCard(site);
    // A route's own card (a root-relative JPEG/PNG declared with its size)
    // stands in for the site card; the placeholder service never does.
    const own = custom && documentImage ? documentImage : null;
    const asset = own?.path ?? (String(site.image ?? "").trim() || "/og.jpg");
    let image = custom
      ? `https://${publicHost}${asset.startsWith("/") ? asset : `/${asset}`}`
      : `${ogServiceUrl()}/v1/card.png?host=${encodeURIComponent(publicHost)}&title=${encodeURIComponent(title)}`;
    const color = !custom ? placeholderCardColor(site) : "";
    if (color) image += `&color=${encodeURIComponent(color)}`;
    tags.push(`<meta property="og:image" content="${escapeHtml(image)}">`);
    tags.push(`<meta property="og:image:width" content="${own?.width ?? 1200}">`);
    tags.push(`<meta property="og:image:height" content="${own?.height ?? 630}">`);
    const banner = String(site.banner ?? "").trim();
    if (banner) {
      const bannerUrl = `https://${publicHost}${banner.startsWith("/") ? banner : `/${banner}`}`;
      tags.push(`<meta property="x:game:image" content="${escapeHtml(bannerUrl)}">`);
      tags.push(`<meta property="x:game:image:width" content="1200">`);
      tags.push(`<meta property="x:game:image:height" content="264">`);
    }
  }
  return tags;
}

export function stripShareMetaTags(html) {
  return String(html).replace(/<meta\b[^>]*>/gi, (tag) => {
    const attrs = [...tag.matchAll(/\b(?:property|name)\s*=\s*["']([^"']+)["']/gi)];
    for (const match of attrs) {
      if (SHARE_META_KEYS.has(String(match[1]).toLowerCase())) return "";
    }
    return tag;
  });
}

function insertAfterHeadOpen(html, snippet) {
  if (/<head\b[^>]*>/i.test(html)) {
    return html.replace(/<head\b[^>]*>/i, (open) => `${open}${snippet}`);
  }
  if (/<html\b[^>]*>/i.test(html)) {
    return html.replace(/<html\b[^>]*>/i, (open) => `${open}<head>${snippet}</head>`);
  }
  return `<!doctype html><html><head>${snippet}</head>${html}`;
}

function insertBeforeHeadClose(html, snippet) {
  if (/<\/head>/i.test(html)) return html.replace(/<\/head>/i, `${snippet}</head>`);
  return insertAfterHeadOpen(html, snippet);
}

// React hoists stylesheets ahead of route head scripts. A parser-blocking
// script there waits for those styles before it can select the gallery image,
// or notice that one of the styles never arrives. Keep charset and viewport
// first so mobile responsive preload picks the same candidate as the eventual
// img. Only these two SSR-only scripts carry an id for this.
function promoteEarlyScripts(head) {
  for (const id of ["stylesheet-recovery", "gallery-early-artwork"]) {
    if (!head.includes(`id="${id}"`)) continue;
    const viewport = /<meta\b[^>]*\bname="viewport"[^>]*>/i.exec(head);
    const script = new RegExp(`<script\\b[^>]*\\bid="${id}"[^>]*>[\\s\\S]*?</script>`, "i").exec(head);
    if (!viewport || !script) continue;
    const afterViewport = viewport.index + viewport[0].length;
    if (script.index <= afterViewport) continue;
    head = head.slice(0, afterViewport) + script[0] + head.slice(afterViewport, script.index) +
      head.slice(script.index + script[0].length);
  }
  return head;
}

export function normalizeHeadContext(ctx = {}) {
  if (typeof ctx === "string") ctx = { appName: ctx };
  const cwd = ctx.cwd ?? process.cwd();
  const site = ctx.site !== undefined ? ctx.site : snapshotOgIdentity(cwd).site;
  const appName = resolveOgTitle(site, ctx.appName ?? DEFAULT_APP_NAME, ctx.host ?? "");
  return {
    appName,
    projectId: ctx.projectId ?? readGrokProjectId(),
    creator: ctx.creator ?? readXCreator(),
    creatorId: ctx.creatorId ?? readXCreatorId(),
    host: ctx.host ?? "",
    cwd,
    site,
  };
}

export function injectGrokPwaHead(html, ctx = {}, legacyProjectId, legacyCreator, legacyCreatorId) {
  if (typeof html !== "string") return html;
  const context =
    typeof ctx === "string"
      ? {
          appName: ctx,
          projectId: legacyProjectId,
          creator: legacyCreator,
          creatorId: legacyCreatorId,
        }
      : ctx;
  const { site, projectId, creator, creatorId, host } = normalizeHeadContext(context);
  const documentTitle = titleFromDocument(html);
  // Read the page's own description and card before its share tags go.
  const documentDescription = descriptionFromDocument(html);
  const documentImage = imageFromDocument(html);
  const appName = resolveOgTitle(site, context.appName ?? DEFAULT_APP_NAME, host, documentTitle);
  // A production caller opts into canonical share metadata by supplying its
  // request host or a baked site identity. Legacy positional calls only ask
  // for platform/PWA chrome and must preserve author-provided social tags.
  const hasExplicitShareIdentity =
    typeof ctx !== "string" &&
    Boolean(context.host || context.site !== undefined || context.cwd !== undefined);
  let next = hasExplicitShareIdentity ? stripShareMetaTags(html) : html;

  const missing = grokPwaHeadTags(appName)
    .filter(([key]) => {
      if (key === "manifest") return !next.includes('href="/__grok/manifest.webmanifest"');
      if (key === "apple-touch-icon") return !next.includes('href="/__grok/icon-180.png"');
      return !next.includes(`name="${key}"`);
    })
    .map(([, tag]) => tag);

  if (hasExplicitShareIdentity) {
    next = insertAfterHeadOpen(
      next,
      grokOgHeadTags({
        host,
        appName,
        site,
        documentTitle,
        documentDescription,
        documentImage,
      }).join(""),
    );
  } else if (!next.includes('name="twitter:card"') && !next.includes("name='twitter:card'")) {
    next = insertAfterHeadOpen(next, '<meta name="twitter:card" content="summary_large_image">');
  }

  if (!next.includes("/grok-app-builder/extensions.js")) {
    missing.push(...grokExtensionsHeadTags(projectId));
  } else if (projectId && !next.includes('name="grok-project-id"')) {
    missing.push(`<meta name="grok-project-id" content="${escapeHtml(projectId)}">`);
  }
  if (
    projectId &&
    !next.includes('property="grok:app_id"') &&
    !next.includes("property='grok:app_id'")
  ) {
    missing.push(`<meta property="grok:app_id" content="${escapeHtml(projectId)}">`);
  }
  const creatorTags = grokXCreatorHeadTags(creator, creatorId);
  if (creatorTags.length > 0) {
    const hasCreator =
      next.includes('property="x:creator" content=') ||
      next.includes("property='x:creator' content=");
    if (!hasCreator) missing.push(creatorTags[0]);
    if (!next.includes('property="x:creator:id"')) missing.push(creatorTags[1]);
  }

  return promoteEarlyScripts(missing.length ? insertBeforeHeadClose(next, missing.join("")) : next);
}

function findHeadClose(buf) {
  const at = buf.toString("latin1").search(/<\/head>/i);
  return at;
}

/**
 * Streaming head injector: buffers only until `</head>` (ASCII marker; never
 * appears inside a UTF-8 continuation byte), overwrites share-card metas,
 * then passes later chunks through so streaming SSR keeps streaming.
 */
export function createHeadInjector(ctx = {}) {
  const normalized = normalizeHeadContext(ctx);

  /** @type {Buffer[]} */
  let pending = [];
  let done = false;

  const apply = (html) =>
    injectGrokPwaHead(html, {
      appName: normalized.appName,
      projectId: normalized.projectId,
      creator: normalized.creator,
      creatorId: normalized.creatorId,
      host: normalized.host,
      cwd: normalized.cwd,
      site: normalized.site,
    });

  return {
    /** @param {Uint8Array | string} chunk @returns {Buffer[]} chunks ready to emit */
    push(chunk) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      if (done) return [buf];
      pending.push(buf);
      const joined = Buffer.concat(pending);
      const at = findHeadClose(joined);
      if (at === -1) return [];
      done = true;
      pending = [];
      const closeLen = joined.toString("latin1", at).match(/^<\/head>/i)[0].length;
      const head = apply(joined.subarray(0, at + closeLen).toString("utf8"));
      return [Buffer.concat([Buffer.from(head, "utf8"), joined.subarray(at + closeLen)])];
    },
    /** @returns {Buffer[]} whatever is still buffered (no `</head>` seen) */
    flush() {
      if (done || pending.length === 0) return [];
      const rest = Buffer.concat(pending);
      pending = [];
      done = true;
      return [Buffer.from(apply(rest.toString("utf8")), "utf8")];
    },
  };
}
