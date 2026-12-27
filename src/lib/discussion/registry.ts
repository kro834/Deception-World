import { isFinalStageRecord } from "../sweet-war.ts";
import { importWithRetry } from "../chunk-retry.js";
import { GALLERY_WORK_IDS, validGalleryPostId } from "../gallery-route-search.ts";
import { discussionEpisodeImage, type DiscussionTarget } from "./contract.ts";
import { EPISODE_ROUTE_META } from "../episode-route-meta.ts";

// Actual public route entries only. Index redirects share their destination's
// discussion, and unpublished episode numbers / unknown rider IDs have no key.
const pages = {
  "/": "page:home",
  "/world": "page:world",
  "/world-map": "page:world-map",
  "/dream-chapter": "page:dream-chapter",
  "/download": "page:download",
  "/exhibition": "page:exhibition",
  "/gallery": "page:gallery",
  "/gallery-tours": "page:gallery-tours",
  "/library": "page:library",
  "/search": "page:search",
  "/form-archive": "page:form-archive",
  "/transformation-lab": "page:transformation-lab",
  "/ex-saga-driver": "page:ex-saga-driver",
  "/saga-cinema": "page:saga-cinema",
  "/extreme-saga": "page:extreme-saga",
  "/far-from-saga": "page:far-from-saga",
  "/illusionculum-saga": "page:illusionculum-saga",
  "/meta-unitas-saga": "page:meta-unitas-saga",
  "/rexonance-saga": "page:rexonance-saga",
  "/rexonance-saga-s-quasar": "page:rexonance-saga-s-quasar",
  "/final-stage": "page:sweet-war",
  "/characters/dante": "page:characters-dante",
  "/characters/luna": "page:characters-luna",
  "/characters/terra": "page:characters-terra",
  "/characters/yoake-mamori": "page:characters-yoake-mamori",
  "/managers/lejas": "page:managers-lejas",
  "/managers/opus": "page:managers-opus",
  "/managers/reemu": "page:managers-reemu",
  "/managers/rex-loi": "page:managers-rex-loi",
  "/managers/shuza": "page:managers-shuza",
  "/managers/zeus": "page:managers-zeus",
  "/riders/argenome": "page:riders-argenome",
  "/riders/cipher": "page:riders-cipher",
  "/riders/leddic": "page:riders-leddic",
  "/riders/lore": "page:riders-lore",
  "/riders/over-zeztz": "page:riders-over-zeztz",
  "/riders/realm": "page:riders-realm",
  "/riders/saga": "page:riders-saga",
  "/riders/vandal": "page:riders-vandal",
} as const satisfies Record<string, DiscussionTarget>;

const episodePages = new Map<string, DiscussionTarget>(
  EPISODE_ROUTE_META.map(({ no }) => [`/world/ep/${no}`, `page:world-ep-${no}`]),
);

const pageAliases: Readonly<Record<string, keyof typeof pages>> = {
  "/characters": "/world",
  "/managers": "/world",
  "/riders": "/world",
  "/teloboros-saga": "/rexonance-saga-s-quasar",
};

const pageTargets = new Set<string>([...Object.values(pages), ...episodePages.values(), "page:final-stage"]);
const galleryWorkIds = new Set(GALLERY_WORK_IDS);
// The later gallery entries are larger encodings of the earlier works. Both
// catalog URLs remain valid and lead to the existing discussion identity.
const galleryAliases: Readonly<Record<string, string>> = { g97: "g62", g106: "g56" };
const galleryTargets = new Set<string>(GALLERY_WORK_IDS.map((id) => galleryAliases[id] ?? id));

export function discussionPageTarget(pathname: string): DiscussionTarget | null {
  if (!pathname.startsWith("/") || pathname.startsWith("//")) return null;
  const path = decodePublicPath(pathname.split(/[?#]/, 1)[0]);
  if (path === null) return null;
  const normalized = path.replace(/\/$/, "") || "/";
  const canonical = Object.hasOwn(pageAliases, normalized) ? pageAliases[normalized] : normalized;
  // The same address serves a new film and the old record bookmarks.
  if (canonical === "/final-stage" && isFinalStageRecord(pathname.split("#")[1] ?? ""))
    return "page:final-stage";
  return episodePages.get(canonical) ?? (Object.hasOwn(pages, canonical) ? pages[canonical as keyof typeof pages] : null);
}

export function discussionGalleryTarget(workId: string): DiscussionTarget | null {
  if (galleryWorkIds.has(workId)) return `image:gallery-${galleryAliases[workId] ?? workId}`;
  const id = workId.toLowerCase();
  return validGalleryPostId(id) ? `image:gallery-${id}` : null;
}

/** UUID syntax alone carries no permission. The API verifies current public visibility. */
export function discussionCommunityPostId(target: unknown): string | null {
  if (typeof target !== "string" || !target.startsWith("image:gallery-")) return null;
  const id = target.slice("image:gallery-".length);
  return id === id.toLowerCase() && validGalleryPostId(id) ? id : null;
}

async function loadImages() {
  const load = () => import("./image-assets.generated.ts");
  const { default: paths } =
    typeof window === "undefined"
      ? await load()
      : await importWithRetry(load, { attempts: 2, base: import.meta.url });
  return {
    byPath: new Map(Object.entries(paths)),
    targets: new Set<string>(Object.values(paths)),
  };
}

let images: ReturnType<typeof loadImages> | undefined;
function imageRegistry() {
  return (images ??= loadImages().catch((error: unknown) => {
    images = undefined;
    throw error;
  }));
}

function decodePublicPath(path: string) {
  // URL-encoded letters resolve to the same published path. Encoded path
  // delimiters are not equivalent to the original route or asset URL.
  if (/%(?:2f|5c)/i.test(path)) return null;
  try {
    return decodeURIComponent(path);
  } catch {
    return null;
  }
}

/** Use the original same-origin source, or the browser's current responsive candidate. */
export async function discussionImageTarget(
  source: string,
  origin = typeof window === "undefined" ? undefined : window.location.origin,
): Promise<DiscussionTarget | null> {
  if (!source || /[\\\s]/.test(source) || source.includes("\0") || source.startsWith("//"))
    return null;
  let pathname: string | null;
  try {
    const site = origin ?? "https://discussion.invalid";
    const url = new URL(source, site);
    if (url.origin !== site || url.username || url.password) return null;
    if (!source.startsWith("/") && !origin) return null;
    pathname = decodePublicPath(url.pathname);
  } catch {
    return null;
  }
  if (pathname === null) return null;
  const episode = discussionEpisodeImage(pathname);
  if (episode) return episode.target;
  return (await imageRegistry()).byPath.get(pathname) ?? null;
}

export async function isRegisteredDiscussionTarget(value: unknown): Promise<boolean> {
  if (typeof value !== "string") return false;
  if (value.startsWith("page:")) return pageTargets.has(value);
  if (value.startsWith("image:gallery-"))
    return galleryTargets.has(value.slice("image:gallery-".length));
  if (value.startsWith("image:")) return (await imageRegistry()).targets.has(value);
  return false;
}
