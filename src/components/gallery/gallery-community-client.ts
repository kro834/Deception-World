import type { GalleryArtwork } from "./gallery-data";
import { validGalleryPostId as isCommunityGalleryId } from "../../lib/gallery-route-search.ts";
import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { keepRetriedImport } from "../../lib/chunk-retry.js";

export const COMMUNITY_GALLERY_MAX_FILE_BYTES = 19 * 1024 * 1024;
export const COMMUNITY_GALLERY_MAX_PIXELS = 40_000_000;
export const COMMUNITY_GALLERY_TITLE_LIMIT = 120;
const imageTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
const galleryClients = new Map<
  "legacy" | "staging",
  { key: string; client: Promise<SupabaseClient> }
>();

export type GalleryCollectionArtwork = Omit<GalleryArtwork, "category"> & {
  category: GalleryArtwork["category"] | "community";
  communitySequence?: number;
  communityVariants?: readonly CommunityGalleryImageVariant[];
};
export type CommunityGalleryTitle = { title: string; version: number };
export type CommunityGalleryTitles = Record<string, CommunityGalleryTitle>;
export type CommunityGalleryImageVariant = { width: number; url: string };
export type CommunityGalleryPost = {
  id: string;
  sequence: number;
  width: number;
  height: number;
  url: string;
  variants?: CommunityGalleryImageVariant[];
  createdAt: string;
  deletedAt?: string | null;
  canDelete?: boolean;
};
export type CommunityGalleryViewer = {
  signedIn: boolean;
  canEditOfficialTitles: boolean;
};
export type CommunityGalleryCollection = {
  posts: CommunityGalleryPost[];
  titles: CommunityGalleryTitles;
  deletedPosts?: CommunityGalleryPost[];
  viewer: CommunityGalleryViewer;
};
export type CommunityGalleryConfig = {
  ready: boolean;
  url?: string;
  publishableKey?: string;
  uploadProtocol?: number;
  maxFileBytes?: number;
};

/** Merge snapshots without allowing an in-flight older read to undo a saved title version. */
export function mergeCommunityGalleryTitles(
  current: CommunityGalleryTitles,
  incoming: CommunityGalleryTitles,
): CommunityGalleryTitles {
  const merged = { ...current };
  for (const [id, entry] of Object.entries(incoming)) {
    const previous = merged[id];
    if (!previous || entry.version >= previous.version) merged[id] = entry;
  }
  return merged;
}

export { isCommunityGalleryId };

export function galleryNumberFor(
  artwork: Pick<GalleryCollectionArtwork, "id" | "communitySequence">,
): string {
  return isCommunityGalleryId(artwork.id)
    ? `U${String(artwork.communitySequence).padStart(3, "0")}`
    : artwork.id.slice(1).padStart(3, "0");
}

export function validateCommunityImageFile(file: Pick<Blob, "size" | "type">): void {
  if (!imageTypes.has(file.type)) throw new Error("JPEG・PNG・WebPの画像を選んでください。");
  if (file.size <= 0) throw new Error("空のファイルは投稿できません。");
  if (file.size > COMMUNITY_GALLERY_MAX_FILE_BYTES) throw new Error("元の画像は1枚19MBまでです。");
}

export function validateCommunityImageDimensions(width: number, height: number): void {
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width <= 0 || height <= 0)
    throw new Error("画像の大きさを確認できませんでした。");
  if (width * height > COMMUNITY_GALLERY_MAX_PIXELS)
    throw new Error("画像は4,000万画素までです。小さくしてから投稿してください。");
}

export function validateCommunityStillImage(bytes: Uint8Array, type: string): void {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const chunkAt = (offset: number, type: string) =>
    [...type].every((character, index) => bytes[offset + index] === character.charCodeAt(0));
  const animated = () => {
    throw new Error("アニメーション画像は投稿できません。静止画像を選んでください。");
  };
  if (type === "image/png") {
    let offset = 8;
    while (offset + 8 <= bytes.length) {
      const size = view.getUint32(offset);
      if (chunkAt(offset + 4, "acTL")) animated();
      if (offset + size + 12 > bytes.length || chunkAt(offset + 4, "IEND")) break;
      offset += size + 12;
    }
  } else if (type === "image/webp") {
    let offset = 12;
    while (offset + 8 <= bytes.length) {
      const size = view.getUint32(offset + 4, true);
      if (chunkAt(offset, "ANIM") || chunkAt(offset, "ANMF")) animated();
      if (chunkAt(offset, "VP8X") && size >= 1 && bytes[offset + 8] & 0x02) animated();
      if (offset + size + 8 > bytes.length) break;
      offset += size + 8 + (size % 2);
    }
  }
}

/** Check dimensions before decoding to bound memory allocation. The server checks again. */
export function readCommunityImageDimensions(
  bytes: Uint8Array,
  type: string,
): { width: number; height: number } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const at = (offset: number, expected: readonly number[]) =>
    expected.every((value, index) => bytes[offset + index] === value);
  let width = 0;
  let height = 0;
  if (
    type === "image/png" &&
    bytes.length >= 24 &&
    at(0, [137, 80, 78, 71, 13, 10, 26, 10]) &&
    at(12, [73, 72, 68, 82])
  ) {
    width = view.getUint32(16);
    height = view.getUint32(20);
  } else if (type === "image/jpeg" && at(0, [255, 216])) {
    let offset = 2;
    while (offset + 4 <= bytes.length) {
      if (bytes[offset++] !== 255) break;
      while (bytes[offset] === 255) offset++;
      const marker = bytes[offset++];
      if (marker === 0xd9 || marker === 0xda) break;
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
      if (offset + 2 > bytes.length) break;
      const size = view.getUint16(offset);
      if (size < 2 || offset + size > bytes.length) break;
      if (
        [0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(
          marker,
        ) &&
        size >= 8
      ) {
        height = view.getUint16(offset + 3);
        width = view.getUint16(offset + 5);
        break;
      }
      offset += size;
    }
  } else if (type === "image/webp" && at(0, [82, 73, 70, 70]) && at(8, [87, 69, 66, 80])) {
    let offset = 12;
    while (offset + 8 <= bytes.length) {
      const size = view.getUint32(offset + 4, true);
      const payload = offset + 8;
      if (payload + size > bytes.length) break;
      if (at(offset, [86, 80, 56, 88]) && size >= 10) {
        width = 1 + bytes[payload + 4] + (bytes[payload + 5] << 8) + (bytes[payload + 6] << 16);
        height = 1 + bytes[payload + 7] + (bytes[payload + 8] << 8) + (bytes[payload + 9] << 16);
        break;
      }
      if (at(offset, [86, 80, 56, 76]) && size >= 5 && bytes[payload] === 0x2f) {
        const bits = view.getUint32(payload + 1, true);
        width = (bits & 0x3fff) + 1;
        height = ((bits >>> 14) & 0x3fff) + 1;
        break;
      }
      if (at(offset, [86, 80, 56, 32]) && size >= 10 && at(payload + 3, [157, 1, 42])) {
        width = view.getUint16(payload + 6, true) & 0x3fff;
        height = view.getUint16(payload + 8, true) & 0x3fff;
        break;
      }
      offset = payload + size + (size % 2);
    }
  }
  validateCommunityImageDimensions(width, height);
  validateCommunityStillImage(bytes, type);
  return { width, height };
}

/** Preserve original bytes; decoding and reversible optimization happen on the server. */
export async function prepareCommunityUpload(file: File): Promise<File> {
  validateCommunityImageFile(file);
  let bytes: ArrayBuffer;
  try {
    bytes = await file.arrayBuffer();
  } catch {
    // The chosen file was moved, deleted or changed after it was selected.
    throw new Error("画像を読み込めませんでした。もう一度選び直してください。");
  }
  readCommunityImageDimensions(new Uint8Array(bytes), file.type);
  const extension = file.type === "image/jpeg" ? "jpg" : file.type.slice(6);
  return new File([file], `gallery-upload.${extension}`, { type: file.type });
}

export class GalleryRequestError extends Error {
  status: number;
  current?: CommunityGalleryTitle;
  retryAfterSeconds?: number;
  constructor(
    message: string,
    status: number,
    current?: CommunityGalleryTitle,
    retryAfterSeconds?: number,
  ) {
    super(message);
    this.status = status;
    this.current = current;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

// Retrying the whole upload allocates a new ID. A lost completion response can
// mean the image was published already, so it must not go back in the picker.
export class GalleryPostUnconfirmedError extends Error {
  constructor() {
    super("投稿の応答を確認できませんでした。再投稿する前に「みんなの投稿」で公開結果をご確認ください。");
  }
}

function isCommunityGalleryTitle(value: unknown): value is CommunityGalleryTitle {
  if (!value || typeof value !== "object") return false;
  const entry = value as Partial<CommunityGalleryTitle>;
  return (
    typeof entry.title === "string" &&
    entry.title.length <= COMMUNITY_GALLERY_TITLE_LIMIT &&
    Number.isSafeInteger(entry.version) &&
    (entry.version ?? -1) >= 0
  );
}

export function isCommunityGalleryPost(value: unknown): value is CommunityGalleryPost {
  if (!value || typeof value !== "object") return false;
  const post = value as Partial<CommunityGalleryPost>;
  return (
    typeof post.id === "string" &&
    isCommunityGalleryId(post.id) &&
    Number.isSafeInteger(post.sequence) &&
    (post.sequence ?? 0) > 0 &&
    Number.isSafeInteger(post.width) &&
    (post.width ?? 0) > 0 &&
    Number.isSafeInteger(post.height) &&
    (post.height ?? 0) > 0 &&
    (post.width ?? 0) * (post.height ?? 0) <= COMMUNITY_GALLERY_MAX_PIXELS &&
    typeof post.url === "string" &&
    /^(?:https?:\/\/|\/(?!\/))/.test(post.url) &&
    typeof post.createdAt === "string" &&
    (post.canDelete === undefined || typeof post.canDelete === "boolean") &&
    (post.deletedAt === undefined || post.deletedAt === null || typeof post.deletedAt === "string")
  );
}

function normalizeCommunityGalleryVariants(
  post: CommunityGalleryPost,
): CommunityGalleryImageVariant[] {
  if (!Array.isArray(post.variants)) return [];
  const variants = new Map<number, CommunityGalleryImageVariant>();
  for (const variant of post.variants) {
    if (
      variant &&
      Number.isSafeInteger(variant.width) &&
      variant.width > 0 &&
      variant.width <= post.width &&
      typeof variant.url === "string" &&
      /^(?:https?:\/\/|\/(?!\/))[^,\s]+$/.test(variant.url) &&
      variant.url !== post.url
    )
      variants.set(variant.width, { width: variant.width, url: variant.url });
  }
  return [...variants.values()].sort((a, b) => a.width - b.width);
}

export function normalizeCommunityGalleryCollection(value: unknown): CommunityGalleryCollection {
  if (!value || typeof value !== "object")
    throw new Error("共有ギャラリーの応答を確認できませんでした。");
  const collection = value as Partial<CommunityGalleryCollection>;
  if (
    !Array.isArray(collection.posts) ||
    !collection.posts.every(isCommunityGalleryPost) ||
    !collection.titles ||
    typeof collection.titles !== "object" ||
    Array.isArray(collection.titles) ||
    (collection.deletedPosts !== undefined &&
      (!Array.isArray(collection.deletedPosts) ||
        !collection.deletedPosts.every(isCommunityGalleryPost)))
  )
    throw new Error("共有ギャラリーの応答を確認できませんでした。");
  const titles = Object.fromEntries(
    Object.entries(collection.titles).filter(
      ([id, title]) =>
        (/^g(?:0[1-9]|[1-9][0-9]|10[0-9]|11[0-3])$/.test(id) || isCommunityGalleryId(id)) &&
        isCommunityGalleryTitle(title),
    ),
  );
  const signedIn = collection.viewer?.signedIn === true;
  return {
    posts: collection.posts.filter((post) => !post.deletedAt),
    titles,
    deletedPosts: collection.deletedPosts?.filter((post) => Boolean(post.deletedAt)),
    viewer: {
      signedIn,
      canEditOfficialTitles: signedIn && collection.viewer?.canEditOfficialTitles === true,
    },
  };
}

async function galleryRequest<T>(
  path: string,
  options: RequestInit = {},
  token?: string,
  timeoutMs = 35_000,
): Promise<T> {
  const headers = new Headers(options.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(path, {
      ...options,
      headers,
      cache: "no-store",
      credentials: "same-origin",
      signal: controller.signal,
    });
    const parsed: unknown = await response.json().catch(() => ({}));
    const body = parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
    if (!response.ok) {
      const retryHeader = Number(response.headers.get("Retry-After"));
      const retryBody = Number(body.retryAfterSeconds);
      const retryAfterSeconds =
        Number.isFinite(retryBody) && retryBody > 0
          ? Math.min(3600, Math.ceil(retryBody))
          : Number.isFinite(retryHeader) && retryHeader > 0
            ? Math.min(3600, Math.ceil(retryHeader))
            : undefined;
      throw new GalleryRequestError(
        typeof body.error === "string"
          ? body.error
          : "ギャラリーの通信に失敗しました。時間をおいてお試しください。",
        response.status,
        isCommunityGalleryTitle(body.current) ? body.current : undefined,
        retryAfterSeconds,
      );
    }
    return body as T;
  } catch (error) {
    if (controller.signal.aborted)
      throw new GalleryRequestError(
        "通信がタイムアウトしました。投稿・編集の結果をページの再読み込みで確認してください。",
        408,
      );
    if (error instanceof GalleryRequestError) throw error;
    // Offline: not the browser's own English "Failed to fetch" / "Load failed".
    throw new GalleryRequestError(
      "ギャラリーの通信に失敗しました。時間をおいてお試しください。",
      0,
    );
  } finally {
    globalThis.clearTimeout(timer);
  }
}

export function readCommunityGalleryConfig(): Promise<CommunityGalleryConfig> {
  return galleryRequest("/api/gallery/config");
}
// A failed chunk stays failed under its URL in the browser's module map: the
// next attempt (the failed client is dropped below) only loads it through
// chunk-retry, under a fresh URL. One quick retry, no deadline.
const loadSupabase = keepRetriedImport(() => import("@supabase/supabase-js"));
const SUPABASE_RETRY = { attempts: 2, delays: [400], timeoutMs: 0 } as const;
async function createGalleryClient(
  config: CommunityGalleryConfig | null,
  kind: "legacy" | "staging",
) {
  if (!config?.ready || !config.url || !config.publishableKey)
    throw new Error("共有ギャラリーの接続準備が完了していません。");
  const { url, publishableKey } = config;
  const key = `${url}\n${publishableKey}`;
  const existing = galleryClients.get(kind);
  if (existing?.key === key) return existing.client;
  const client = loadSupabase(SUPABASE_RETRY)
    .then(({ createClient }) =>
      createClient(url, publishableKey, {
        auth: {
          ...(kind === "staging" ? { storageKey: "dw-gallery-staging-session" } : {}),
          persistSession: kind === "legacy",
          autoRefreshToken: kind === "legacy",
          detectSessionInUrl: false,
        },
      }),
    )
    .catch(() => {
      if (galleryClients.get(kind)?.client === client) galleryClients.delete(kind);
      // A failed chunk load reports the browser's own English message.
      throw new Error("共有ギャラリーの接続に失敗しました。ページを再読み込みしてお試しください。");
    });
  galleryClients.set(kind, { key, client });
  return client;
}

export function createGalleryAuthClient(config: CommunityGalleryConfig): Promise<SupabaseClient> {
  return createGalleryClient(config, "legacy");
}

/** Signed uploads use a storage client independent of the old anonymous identity. */
export function createGalleryStorageClient(
  config: CommunityGalleryConfig | null,
): Promise<SupabaseClient> {
  return createGalleryClient(config, "staging");
}

/** Auth events win over an earlier, slower getSession result. */
export function subscribeGallerySession(
  client: SupabaseClient,
  onSession: (session: Session | null) => void,
) {
  let disposed = false;
  let revision = 0;
  const { data: listener } = client.auth.onAuthStateChange((_event, session) => {
    revision++;
    if (!disposed) onSession(session);
  });
  const currentRevision = revision;
  const loaded = client.auth.getSession().then(({ data, error }) => {
    if (disposed) return;
    if (error) throw error;
    if (revision === currentRevision) onSession(data.session);
  });
  return {
    loaded,
    unsubscribe: () => {
      disposed = true;
      listener.subscription.unsubscribe();
    },
  };
}

/** Only an already stored anonymous identity can supply a legacy claim token. */
export async function readLegacyGalleryToken(client: SupabaseClient): Promise<string | null> {
  const { data, error } = await client.auth.getSession();
  if (error) throw new Error("以前の投稿を確認できませんでした。時間をおいてお試しください。");
  return data.session?.user.is_anonymous === true ? data.session.access_token : null;
}

export async function claimLegacyGalleryPosts(
  legacyToken: string,
  token?: string,
): Promise<number> {
  if (!legacyToken) throw new Error("このブラウザーに以前の投稿の管理情報が見つかりません。");
  const result = await galleryRequest<{ claimed: number }>(
    "/api/gallery/claim",
    { method: "POST", headers: { "X-Gallery-Legacy-Token": legacyToken } },
    token,
  );
  if (!Number.isSafeInteger(result.claimed) || result.claimed < 0)
    throw new Error("引き継ぎの結果を確認できませんでした。もう一度お試しください。");
  return result.claimed;
}

// A server instance reuses its one-hour signatures for 15 minutes. Keeping
// the whole set of addresses for 30 minutes avoids redownloading shown images
// on every collection refresh, with at least 15 minutes before expiry.
const COMMUNITY_GALLERY_URL_REUSE_MS = 30 * 60 * 1000;
export function createCommunityGalleryUrlKeeper(now: () => number = Date.now) {
  type ImageUrls = Pick<CommunityGalleryPost, "url" | "variants">;
  let kept = new Map<string, { images: ImageUrls; at: number }>();
  const file = (url: string) => url.split(/[?#]/)[0];
  const files = ({ url, variants }: ImageUrls) =>
    JSON.stringify([file(url), variants?.map((item) => [item.width, file(item.url)])]);
  return (posts: CommunityGalleryPost[]): CommunityGalleryPost[] => {
    const time = now();
    const next = new Map<string, { images: ImageUrls; at: number }>();
    const result = posts.map((post) => {
      const previous = kept.get(post.id);
      const variants = normalizeCommunityGalleryVariants(post);
      const images = { url: post.url, variants: variants.length ? variants : undefined };
      const entry =
        previous &&
        time >= previous.at &&
        time - previous.at < COMMUNITY_GALLERY_URL_REUSE_MS &&
        files(previous.images) === files(images)
          ? previous
          : { images, at: time };
      next.set(post.id, entry);
      return entry.images.url === post.url && !post.variants && !entry.images.variants
        ? post
        : { ...post, ...entry.images };
    });
    kept = next;
    return result;
  };
}
const keepCommunityGalleryUrls = createCommunityGalleryUrlKeeper();

export async function readCommunityGallery(
  token?: string,
  includeDeleted = Boolean(token),
): Promise<CommunityGalleryCollection> {
  const read = (deleted: boolean) =>
    galleryRequest(`/api/gallery${deleted ? "?includeDeleted=1" : ""}`, {}, token);
  let body: unknown;
  try {
    body = await read(includeDeleted);
  } catch (error) {
    // The session ended (another tab, expiry) before this page noticed. The
    // public works must still load; the answer then reports a signed-out viewer.
    if (!includeDeleted || !(error instanceof GalleryRequestError) || error.status !== 401)
      throw error;
    body = await read(false);
  }
  const collection = normalizeCommunityGalleryCollection(body);
  return { ...collection, posts: keepCommunityGalleryUrls(collection.posts) };
}
export async function postCommunityGalleryImage(
  file: File,
  token?: string,
  client?: SupabaseClient,
  signal?: AbortSignal,
): Promise<{ post: CommunityGalleryPost }> {
  signal?.throwIfAborted();
  validateCommunityImageFile(file);
  const reservation = await galleryRequest<{ uploadId: string; path: string; token: string }>(
    "/api/gallery/upload",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ size: file.size, type: file.type }),
    },
    token,
  );
  if (
    !isCommunityGalleryId(reservation.uploadId) ||
    reservation.path !== `${reservation.uploadId}/source` ||
    typeof reservation.token !== "string" ||
    !reservation.token ||
    reservation.token.length > 8192
  )
    throw new Error("画像の送信先を確認できませんでした。ページを読み直してください。");
  const storageClient =
    client ?? (await createGalleryStorageClient(await readCommunityGalleryConfig()));
  // A different member can take over the page while a step is pending. Don't
  // launch the next step in that session, or interrupt an issued completion.
  signal?.throwIfAborted();
  // The storage client takes no signal: a stalled upload is given up on here.
  let stalled: ReturnType<typeof setTimeout> | undefined;
  const { error } = await Promise.race([
    storageClient.storage
      .from("gallery-upload-staging")
      .uploadToSignedUrl(reservation.path, reservation.token, file, {
        contentType: file.type,
        upsert: false,
      }),
    new Promise<{ error: Error }>((resolve) => {
      // 120 s plus the time the file needs at about 256 kbit/s (32 bytes per ms).
      stalled = globalThis.setTimeout(
        () => resolve({ error: new Error("stalled") }),
        120_000 + file.size / 32,
      );
    }),
  ]).finally(() => globalThis.clearTimeout(stalled));
  if (error) throw new Error("画像の送信に失敗しました。接続を確認してお試しください。");
  signal?.throwIfAborted();
  let result: { post: CommunityGalleryPost };
  try {
    result = await galleryRequest(
      "/api/gallery/upload/complete",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uploadId: reservation.uploadId }),
      },
      token,
      90_000,
    );
  } catch (failure) {
    // The API can fail while constructing a receipt after publication. Keep
    // explicit refusals (including quota) distinct from that unknown outcome.
    if (
      failure instanceof GalleryRequestError &&
      [400, 401, 403, 404, 410, 413, 415, 429, 507].includes(failure.status)
    )
      throw failure;
    throw new GalleryPostUnconfirmedError();
  }
  if (
    !isCommunityGalleryPost(result.post) ||
    result.post.id !== reservation.uploadId ||
    result.post.deletedAt
  )
    throw new GalleryPostUnconfirmedError();
  return result;
}
export async function updateCommunityGalleryTitle(
  artworkId: string,
  title: string,
  expectedVersion: number,
  token?: string,
): Promise<CommunityGalleryTitle> {
  if (
    (!/^g(?:0[1-9]|[1-9][0-9]|10[0-9]|11[0-3])$/.test(artworkId) &&
      !isCommunityGalleryId(artworkId)) ||
    title.trim().length > COMMUNITY_GALLERY_TITLE_LIMIT ||
    !Number.isSafeInteger(expectedVersion) ||
    expectedVersion < 0
  )
    throw new Error(
      `タイトルまたは作品番号を確認してください。タイトルは${COMMUNITY_GALLERY_TITLE_LIMIT}文字までです。`,
    );
  const entry = await galleryRequest(
    "/api/gallery/title",
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ artworkId, title: title.trim(), expectedVersion }),
    },
    token,
  );
  if (!isCommunityGalleryTitle(entry))
    throw new Error(
      "公開タイトルの応答を確認できませんでした。更新して現在のタイトルをご確認ください。",
    );
  return entry;
}
export function deleteCommunityGalleryImage(id: string, token?: string): Promise<void> {
  if (!isCommunityGalleryId(id))
    return Promise.reject(new Error("投稿画像だけを非公開にできます。"));
  return galleryRequest(`/api/gallery/${encodeURIComponent(id)}`, { method: "DELETE" }, token);
}
export function restoreCommunityGalleryImage(id: string, token?: string): Promise<void> {
  if (!isCommunityGalleryId(id)) return Promise.reject(new Error("投稿画像だけを復元できます。"));
  return galleryRequest(
    `/api/gallery/${encodeURIComponent(id)}/restore`,
    { method: "POST" },
    token,
  );
}
export function communityPostToArtwork(post: CommunityGalleryPost): GalleryCollectionArtwork {
  const variants = normalizeCommunityGalleryVariants(post);
  const thumb = variants[0]?.url ?? post.url;
  return {
    id: post.id,
    communitySequence: post.sequence,
    title: "",
    alt: `投稿画像 ${galleryNumberFor({ id: post.id, communitySequence: post.sequence })}`,
    category: "community",
    width: post.width,
    height: post.height,
    preview: thumb,
    thumb,
    medium: variants.at(-1)?.url ?? post.url,
    full: post.url,
    srcSet: variants.map(({ url, width }) => `${url} ${width}w`).join(", "),
    communityVariants: variants,
  };
}
