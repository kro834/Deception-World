import {
  galleryVariantPath,
  galleryVariantWidths,
  storeGalleryVariants,
} from "./gallery-variants.server.ts";
import { randomUUID } from "node:crypto";
import { AsyncLocalStorage } from "node:async_hooks";
import type { SupabaseClient } from "@supabase/supabase-js";
import { GALLERY_PUBLIC_POST_LIMIT } from "./gallery-limits.ts";
import {
  GalleryError,
  GALLERY_MAX_IMAGE_BYTES,
  GALLERY_MAX_INPUT_BYTES,
  GALLERY_MAX_PIXELS,
  GALLERY_MAX_REQUEST_BYTES,
  galleryImageFormat,
  galleryImageIsAnimated,
  readGalleryBody,
  requireGalleryOrigin,
  validGalleryPostId,
  validateGalleryTitle,
} from "./gallery-safety.server.ts";

const BUCKET = "gallery-images";
const unavailableMessage =
  "共有ギャラリーの接続準備が完了していません。時間をおいてお試しください。";
const env = (key: string) => process.env[key]?.trim() || undefined;

function jwtRole(key: string): string | undefined {
  try {
    return JSON.parse(Buffer.from(key.split(".")[1], "base64url").toString()).role;
  } catch {
    return undefined;
  }
}

/** Never expose a secret or a legacy service-role JWT through public config. */
export function galleryEnvironment() {
  const url = env("SUPABASE_URL") ?? env("NEXT_PUBLIC_SUPABASE_URL");
  const publishableKey =
    env("SUPABASE_PUBLISHABLE_KEY") ??
    env("SUPABASE_ANON_KEY") ??
    env("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  const serviceKey = env("SUPABASE_SERVICE_ROLE_KEY") ?? env("SUPABASE_SECRET_KEY");
  let validUrl = false;
  try {
    const parsed = new URL(url ?? "");
    validUrl =
      parsed.protocol === "https:" &&
      !parsed.username &&
      !parsed.password &&
      parsed.pathname === "/" &&
      !parsed.search &&
      !parsed.hash;
  } catch {
    /* Unconfigured services fail closed. */
  }
  const publicKeyValid = Boolean(
    publishableKey &&
    (publishableKey.startsWith("sb_publishable_") || jwtRole(publishableKey) === "anon"),
  );
  const serviceKeyValid = Boolean(
    serviceKey && (serviceKey.startsWith("sb_secret_") || jwtRole(serviceKey) === "service_role"),
  );
  if (
    !url ||
    !publishableKey ||
    !serviceKey ||
    !validUrl ||
    !publicKeyValid ||
    !serviceKeyValid ||
    serviceKey === publishableKey
  )
    return null;
  return { url: url.replace(/\/$/, ""), publishableKey, serviceKey };
}

// The Storage SDK has no per-call signal on batch signing. Scope optional
// reads to their request's deadline without changing the shared client's state.
const galleryFetchDeadline = new AsyncLocalStorage<AbortSignal>();
let clientCache: { url: string; key: string; client: SupabaseClient } | undefined;
export async function galleryClient(): Promise<SupabaseClient> {
  if (typeof window !== "undefined")
    throw new Error("Gallery server module cannot run in a browser.");
  const config = galleryEnvironment();
  if (!config) throw new GalleryError(503, unavailableMessage);
  if (clientCache?.url === config.url && clientCache.key === config.serviceKey)
    return clientCache.client;
  const { createClient } = await import("@supabase/supabase-js");
  const client = createClient(config.url, config.serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      fetch: (input, init) => {
        const deadline = galleryFetchDeadline.getStore() ?? AbortSignal.timeout(15_000);
        const signal = init?.signal ? AbortSignal.any([init.signal, deadline]) : deadline;
        return fetch(input, { ...init, signal });
      },
    },
  });
  clientCache = { url: config.url, key: config.serviceKey, client };
  return client;
}

async function galleryIdentity(request: Request) {
  if (!request.headers.has("cookie") && !request.headers.has("authorization")) return null;
  if (process.env.VERCEL || process.env.VERCEL_ENV) {
    const { dbSource } = await import("./db");
    if (dbSource === "pglite") return null;
  }
  const { auth, authConfigured } = await import("./auth/server");
  if (!authConfigured) return null;
  const session = await auth.api.getSession({
    headers: request.headers,
    query: { disableCookieCache: true },
  });
  if (!session?.user) return null;
  const { isSiteOperator } = await import("./site-operator.server");
  return { member: session.user.id, official: await isSiteOperator(session.user.id) };
}

/** Map a verified site account to one immutable gallery quota/ownership key. */
export async function galleryMember(request: Request, client: SupabaseClient) {
  const actor = await galleryIdentity(request);
  if (!actor) throw new GalleryError(401, "ログインしてから操作してください。");
  const { data, error } = await client.rpc("gallery_member_principal", { p_member: actor.member });
  if (error || typeof data !== "string") throw new GalleryError(503, unavailableMessage);
  return { id: data, official: actor.official };
}

export async function claimLegacyGallery(request: Request): Promise<Response> {
  requireGalleryOrigin(request);
  const client = await galleryClient();
  const { id } = await galleryMember(request, client);
  const token = request.headers.get("x-gallery-legacy-token");
  if (!token || !/^[A-Za-z0-9._-]{20,8192}$/.test(token))
    throw new GalleryError(401, "以前の投稿に使ったブラウザーで操作してください。");
  const { data, error } = await client.auth.getUser(token);
  if (error && (!error.status || error.status >= 500))
    throw new GalleryError(503, unavailableMessage);
  if (error || !data.user || data.user.is_anonymous !== true)
    throw new GalleryError(401, "以前の投稿者を確認できませんでした。");
  const result = await rpc(client, "gallery_claim_legacy", { p_user: id, p_legacy: data.user.id });
  if (!Number.isSafeInteger(result.claimed) || Number(result.claimed) < 0)
    throw new GalleryError(503, unavailableMessage);
  return galleryResponse({ claimed: result.claimed });
}

export async function isPublicCommunityArtwork(id: string): Promise<boolean> {
  if (!validGalleryPostId(id)) return false;
  const client = await galleryClient();
  const { data, error } = await client
    .from("gallery_posts")
    .select("id")
    .eq("id", id)
    .eq("state", "ready")
    .is("deleted_at", null)
    .maybeSingle();
  if (error) throw new GalleryError(503, unavailableMessage);
  return data?.id === id;
}

export function galleryResponse(body: unknown, status = 200): Response {
  return Response.json(body, {
    status,
    headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" },
  });
}

class GalleryTitleRateError extends GalleryError {
  readonly retryAfterSeconds: number;
  constructor(seconds: number) {
    const wait = Number.isFinite(seconds) ? Math.min(60, Math.max(1, Math.ceil(seconds))) : 3;
    super(429, `作品名を続けて保存しています。${wait}秒ほど待ってから再度保存してください。`);
    this.retryAfterSeconds = wait;
  }
}

export async function galleryRoute(handler: () => Promise<Response>): Promise<Response> {
  try {
    return await handler();
  } catch (error) {
    if (error instanceof GalleryTitleRateError) {
      const response = galleryResponse(
        { error: error.message, retryAfterSeconds: error.retryAfterSeconds },
        error.status,
      );
      response.headers.set("retry-after", String(error.retryAfterSeconds));
      return response;
    }
    if (error instanceof GalleryError)
      return galleryResponse(
        { error: error.message, ...(error.current ? { current: error.current } : {}) },
        error.status,
      );
    // Upstream failures can contain connection details; return a fixed message.
    return galleryResponse(
      { error: "ギャラリーの処理に失敗しました。時間をおいてお試しください。" },
      503,
    );
  }
}

export async function getGalleryConfig(): Promise<Response> {
  const config = galleryEnvironment();
  if (!config) return galleryResponse({ ready: false });
  const deployed = Boolean(process.env.VERCEL || process.env.VERCEL_ENV);
  const localMembership = env("SITE_AUTH_MODE") === "local";
  const required = [
    "BETTER_AUTH_URL",
    "BETTER_AUTH_SECRET",
    ...(localMembership
      ? ["POSTGRES_URL_NON_POOLING"]
      : [
          "DATABASE_URL",
          "GROK_AUTH_CLIENT_ID",
          "GROK_AUTH_CLIENT_SECRET",
          "DISCUSSION_MODERATOR_USER_IDS",
        ]),
  ];
  if (
    deployed &&
    (process.env.VITE_AUTH_ENABLED === "false" || required.some((key) => !process.env[key]?.trim()))
  )
    return galleryResponse({ ready: false });
  try {
    const client = await galleryClient();
    const [{ error }, protocol] = await Promise.all([
      client.from("gallery_posts").select("id").limit(1),
      client.rpc("gallery_upload_protocol_ready"),
    ]);
    if (error || protocol.error || protocol.data !== true) return galleryResponse({ ready: false });
    if (deployed) {
      const membership = await client.rpc("gallery_membership_ready");
      if (membership.error || membership.data !== true) return galleryResponse({ ready: false });
      const { dbSource, getSql } = await import("./db");
      if (localMembership && dbSource !== "supabase") return galleryResponse({ ready: false });
      const sql = await getSql();
      const [discussion] = await sql<{ ready: boolean }>`
        select to_regclass('discussion_comments') is not null
          and to_regclass('discussion_moderation_history') is not null as ready
      `;
      if (discussion?.ready !== true) return galleryResponse({ ready: false });
      if (localMembership) {
        const { SITE_SCHEMA, SITE_RUNTIME_ROLE } = await import("./site-postgres-config.mjs");
        const [isolation] = await sql<{ ready: boolean }>`
          select current_schema() = ${SITE_SCHEMA} and current_user = ${SITE_RUNTIME_ROLE}
            and not has_schema_privilege('anon', current_schema(), 'USAGE')
            and not has_schema_privilege('authenticated', current_schema(), 'USAGE')
            and to_regclass('"user"') is not null and to_regclass('"session"') is not null as ready
        `;
        if (!isolation?.ready) return galleryResponse({ ready: false });
        const { authConfigured } = await import("./auth/server");
        const { operatorEnrollmentReady } = await import("./site-operator.server");
        if (!authConfigured || !(await operatorEnrollmentReady()))
          return galleryResponse({ ready: false });
      }
    }
    return galleryResponse({
      ready: true,
      url: config.url,
      publishableKey: config.publishableKey,
      uploadProtocol: 2,
      maxFileBytes: 19 * 1024 * 1024,
    });
  } catch {
    return galleryResponse({ ready: false });
  }
}

export type PostRow = {
  id: string;
  sequence: number;
  owner_id: string;
  object_path: string;
  width: number;
  height: number;
  created_at: string;
  deleted_at: string | null;
};
export type RpcResult = {
  error?: string;
  retry_after?: number;
  claimed?: number;
  current?: { title: string; version: number };
  post?: PostRow;
  title?: string;
  version?: number;
  ok?: boolean;
};

export async function rpc(
  client: SupabaseClient,
  name: string,
  parameters: Record<string, unknown>,
): Promise<RpcResult> {
  const { data, error } = await client.rpc(name, parameters);
  if (error || !data) throw new GalleryError(503, unavailableMessage);
  const result = data as RpcResult;
  if (result.error) {
    if (result.error === "title_rate") throw new GalleryTitleRateError(result.retry_after ?? 3);
    const errors: Record<string, { status: number; message: string }> = {
      auth: {
        status: 401,
        message: "操作の準備ができませんでした。ページを読み直してお試しください。",
      },
      input: { status: 400, message: "入力を確認してください。" },
      busy: { status: 409, message: "画像を処理しています。少し待ってから再度お試しください。" },
      expired: {
        status: 410,
        message: "画像投稿の有効期限が切れました。画像を選び直してください。",
      },
      upload_conflict: {
        status: 409,
        message: "保存中の画像と一致しません。時間をおいてお試しください。",
      },
      forbidden: {
        status: 403,
        message: "この作品を変更する権限がありません。",
      },
      already_claimed: { status: 409, message: "以前の投稿は別のアカウントに引き継がれています。" },
      not_found: {
        status: 404,
        message: "作品が見つかりませんでした。ギャラリーを読み直してください。",
      },
      conflict: {
        status: 409,
        message: "ほかの人が作品名を更新しました。最新の作品名を確認してから保存してください。",
      },
      rate: { status: 429, message: "操作回数の上限に達しました。時間をおいてお試しください。" },
      user_quota: {
        status: 413,
        message:
          "このアカウントの投稿は50枚・合計100MBまでです。削除した画像も復元用に保持されます。",
      },
      global_quota: { status: 507, message: "共有ギャラリーの保存容量が上限に達しました。" },
      history_quota: {
        status: 503,
        message: "作品名の保存を準備しています。時間をおいてお試しください。",
      },
    };
    const mapped = errors[result.error] ?? { status: 503, message: unavailableMessage };
    throw new GalleryError(mapped.status, mapped.message, result.current);
  }
  return result;
}

const signedUrlCache = new Map<string, { url: string | null; expiresAt: number }>();
const SIGNED_URL_CACHE_MS = 15 * 60 * 1000;
const SIGNED_URL_CACHE_MAX = 10000;
const SIGN_BATCH_SIZE = 1000;

export async function prepareGalleryPostVariants(
  client: SupabaseClient,
  row: PostRow,
  bytes: Uint8Array,
) {
  const namespace = galleryEnvironment()?.url ?? "";
  const work = storeGalleryVariants(client, row, bytes)
    .then(() => {
      for (const width of galleryVariantWidths(row.width, row.height))
        signedUrlCache.delete(`${namespace}/${galleryVariantPath(row.object_path, width)}`);
    })
    .catch(() => undefined);
  if (process.env.VERCEL === "1") {
    // The original already committed. Keep the encoder alive after the response;
    // a fast conversion can still supply candidates with the upload confirmation.
    try {
      const { waitUntil } = await import("@vercel/functions");
      waitUntil(work);
    } catch {
      return;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        work,
        new Promise<void>((resolve) => {
          timer = setTimeout(resolve, 350);
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  } else {
    await work;
  }
}

async function signedGalleryPaths(client: SupabaseClient, paths: string[], optional: boolean) {
  const now = Date.now();
  const namespace = galleryEnvironment()?.url ?? "";
  const key = (path: string) => `${namespace}/${path}`;
  const urls = new Map<string, string>();
  const missing: string[] = [];
  for (const path of paths) {
    const cached = signedUrlCache.get(key(path));
    if (cached && cached.expiresAt > now) {
      if (cached.url) urls.set(path, cached.url);
    } else missing.push(path);
  }
  const deadline = optional && missing.length ? AbortSignal.timeout(3000) : undefined;
  // The 1000-post quota and five variant widths bound this to five parallel
  // optional batches. An upstream outage costs one deadline across all batches.
  async function signBatch(batch: string[]) {
    try {
      const sign = () => client.storage.from(BUCKET).createSignedUrls(batch, 3600);
      const { data, error } = await (deadline ? galleryFetchDeadline.run(deadline, sign) : sign());
      if (error || !data) throw new Error("signing failed");
      for (const item of data) {
        if (!item.path) continue;
        const url = !item.error && item.signedUrl ? item.signedUrl : null;
        if (url) urls.set(item.path, url);
        // A missing optional object may appear shortly through upload completion or backfill.
        if (!url && !optional) continue;
        const cacheKey = key(item.path);
        signedUrlCache.delete(cacheKey);
        if (signedUrlCache.size >= SIGNED_URL_CACHE_MAX)
          signedUrlCache.delete(signedUrlCache.keys().next().value!);
        signedUrlCache.set(cacheKey, {
          url,
          expiresAt: now + (url ? SIGNED_URL_CACHE_MS : 60_000),
        });
      }
    } catch {
      if (!optional) throw new GalleryError(503, unavailableMessage);
    }
  }
  const batches = [];
  for (let offset = 0; offset < missing.length; offset += SIGN_BATCH_SIZE)
    batches.push(signBatch(missing.slice(offset, offset + SIGN_BATCH_SIZE)));
  await Promise.all(batches);
  if (!optional && paths.some((path) => !urls.has(path)))
    throw new GalleryError(503, "投稿画像を読み込めませんでした。時間をおいてお試しください。");
  return urls;
}

export async function galleryPosts(client: SupabaseClient, rows: PostRow[], userId: string | null) {
  const candidates = rows.map((row) =>
    galleryVariantWidths(row.width, row.height).map((width) => ({
      width,
      path: galleryVariantPath(row.object_path, width),
    })),
  );
  const [urls, variantUrls] = await Promise.all([
    signedGalleryPaths(
      client,
      rows.map((row) => row.object_path),
      false,
    ),
    signedGalleryPaths(
      client,
      candidates.flat().map((item) => item.path),
      true,
    ),
  ]);
  return rows.map((row, index) => ({
    variants: candidates[index].flatMap(({ width, path }) => {
      const url = variantUrls.get(path);
      return url ? [{ width, url }] : [];
    }),
    id: row.id,
    sequence: Number(row.sequence),
    width: row.width,
    height: row.height,
    url: urls.get(row.object_path),
    createdAt: row.created_at,
    deletedAt: row.deleted_at,
    canDelete: userId === row.owner_id,
  }));
}

type TitleRow = { artwork_id: string; title: string; version: number };
async function galleryTitles(client: SupabaseClient): Promise<TitleRow[]> {
  const rows: TitleRow[] = [];
  const maximum = 1113; // Every static image plus the gallery's 1000 post quota.
  let after: string | undefined;
  while (rows.length < maximum) {
    // Supabase normally caps one response at 1000 rows. Keyset pages also avoid
    // shifting offsets when another viewer creates a title during this read.
    const size = Math.min(500, maximum - rows.length);
    let query = client
      .from("gallery_titles")
      .select("artwork_id,title,version")
      .order("artwork_id", { ascending: true })
      .limit(size);
    if (after) query = query.gt("artwork_id", after);
    const { data, error } = await query;
    if (error) throw new GalleryError(503, unavailableMessage);
    const page = (data ?? []) as TitleRow[];
    rows.push(...page);
    if (page.length < size) break;
    const next = page.at(-1)?.artwork_id;
    if (!next || next === after) throw new GalleryError(503, unavailableMessage);
    after = next;
  }
  return rows;
}

export async function getGallery(request: Request): Promise<Response> {
  const client = await galleryClient();
  const actor = await galleryIdentity(request);
  let userId: string | null = null;
  if (actor) {
    const { data, error } = await client
      .from("gallery_principals")
      .select("id")
      .eq("member_id", actor.member)
      .maybeSingle();
    if (error) throw new GalleryError(503, unavailableMessage);
    userId = data?.id ?? null;
  }
  const includeDeleted = new URL(request.url).searchParams.get("includeDeleted") === "1";
  if (includeDeleted && !actor)
    throw new GalleryError(401, "削除した自分の投稿を見るにはログインしてください。");
  const columns = "id,sequence,owner_id,object_path,width,height,created_at,deleted_at";
  const results = await Promise.all([
    client
      .from("gallery_posts")
      .select(columns)
      .eq("state", "ready")
      .is("deleted_at", null)
      .order("sequence", { ascending: true })
      .limit(GALLERY_PUBLIC_POST_LIMIT),
    galleryTitles(client),
    includeDeleted && userId
      ? client
          .from("gallery_posts")
          .select(columns)
          .eq("state", "ready")
          .eq("owner_id", userId)
          .not("deleted_at", "is", null)
          .order("sequence", { ascending: true })
          .limit(1000)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (results[0].error || results[2].error) throw new GalleryError(503, unavailableMessage);
  const [posts, deletedPosts] = await Promise.all([
    galleryPosts(client, (results[0].data ?? []) as PostRow[], userId),
    galleryPosts(client, (results[2].data ?? []) as PostRow[], userId),
  ]);
  const visibleIds = new Set([...posts, ...deletedPosts].map((post) => post.id));
  const titles: Record<string, { title: string; version: number }> = {};
  for (const row of results[1]) {
    if (row.artwork_id.startsWith("g") || visibleIds.has(row.artwork_id))
      titles[row.artwork_id] = { title: row.title, version: row.version };
  }
  return galleryResponse({
    posts,
    titles,
    viewer: { signedIn: !!actor, canEditOfficialTitles: actor?.official ?? false },
    ...(includeDeleted ? { deletedPosts } : {}),
  });
}

export async function sanitizeGalleryImage(bytes: Uint8Array, type: string) {
  if (!bytes.length || bytes.length > GALLERY_MAX_INPUT_BYTES)
    throw new GalleryError(413, "元の画像は1枚19MBまでです。");
  const format = galleryImageFormat(bytes, type);
  if (galleryImageIsAnimated(bytes, format))
    throw new GalleryError(400, "アニメーション画像は投稿できません。静止画像を選んでください。");
  const { default: sharp } = await import("sharp");
  try {
    const image = sharp(bytes, {
      limitInputPixels: GALLERY_MAX_PIXELS,
      failOn: "error",
      animated: true,
      sequentialRead: true,
    });
    const metadata = await image.metadata();
    if (
      metadata.format !== format ||
      !metadata.width ||
      !metadata.height ||
      metadata.width * metadata.height > GALLERY_MAX_PIXELS
    )
      throw new GalleryError(400, "画像は4,000万画素までです。ファイルを確認してください。");
    if ((metadata.pages ?? 1) > 1)
      throw new GalleryError(400, "アニメーション画像は投稿できません。静止画像を選んでください。");
    // Gain maps use cross-container offsets and rendering XMP. Do not silently
    // discard HDR or expose its original private metadata via an unsafe fallback.
    if (metadata.gainMap)
      throw new GalleryError(
        400,
        "HDR補助画像付きJPEGは画質を保って処理できません。通常のJPEG・PNG・WebPで投稿してください。",
      );
    // stats forces a full decode (metadata alone does not reject truncated files).
    // No raster buffer, resize, colour transform or lossy encoder is used.
    await image.timeout({ seconds: 25 }).stats();
    const { optimizeGalleryLosslessly } = await import("./gallery-lossless.server.ts");
    const optimized = await optimizeGalleryLosslessly(
      bytes,
      format,
      metadata.orientation ?? 1,
      metadata.width,
      metadata.height,
    );
    if (optimized.byteLength > GALLERY_MAX_IMAGE_BYTES)
      throw new GalleryError(
        413,
        "画質を保った投稿画像が19MBを超えました。別の画像でお試しください。",
      );
    const swapped = (metadata.orientation ?? 1) >= 5 && (metadata.orientation ?? 1) <= 8;
    return {
      bytes: optimized,
      width: swapped ? metadata.height : metadata.width,
      height: swapped ? metadata.width : metadata.height,
      format,
      contentType: format === "jpeg" ? "image/jpeg" : `image/${format}`,
    };
  } catch (error) {
    if (error instanceof GalleryError) throw error;
    throw new GalleryError(
      400,
      "画像を読み込めませんでした。JPEG・PNG・WebPの静止画像を確認してください。",
    );
  }
}

export async function postGallery(request: Request): Promise<Response> {
  requireGalleryOrigin(request);
  const client = await galleryClient();
  const { id: userId } = await galleryMember(request, client);
  const contentType = request.headers.get("content-type");
  // Another kind of body is 415, as the discussion and staff registration
  // answer it; a multipart body without its boundary is malformed (400).
  if (contentType?.split(";")[0].trim().toLowerCase() !== "multipart/form-data")
    throw new GalleryError(415, "投稿する画像を選んでください。");
  if (!contentType.toLowerCase().startsWith("multipart/form-data;"))
    throw new GalleryError(400, "投稿する画像を選んでください。");
  await rpc(client, "gallery_begin_upload", { p_user: userId });
  const body = await readGalleryBody(request, GALLERY_MAX_REQUEST_BYTES);
  let form: FormData;
  try {
    form = await new Response(new Uint8Array(body).buffer, {
      headers: { "content-type": contentType },
    }).formData();
  } catch {
    throw new GalleryError(400, "投稿する画像を確認してください。");
  }
  const entries = [...form.entries()];
  const file = form.get("file");
  if (entries.length !== 1 || !(file instanceof Blob))
    throw new GalleryError(400, "画像は1枚ずつ投稿してください。");
  const image = await sanitizeGalleryImage(new Uint8Array(await file.arrayBuffer()), file.type);
  const id = `u-${randomUUID()}`;
  const reservation = await rpc(client, "gallery_reserve_upload", {
    p_user: userId,
    p_id: id,
    p_width: image.width,
    p_height: image.height,
    p_bytes: image.bytes.byteLength,
    p_format: image.format,
  });
  if (!reservation.post) throw new GalleryError(503, unavailableMessage);
  const path = reservation.post.object_path;
  const { error: uploadError } = await client.storage.from(BUCKET).upload(path, image.bytes, {
    contentType: image.contentType,
    cacheControl: "3600",
    upsert: false,
  });
  if (uploadError) {
    // A failed network response may still have saved an object. Keep its quota
    // reservation unless storage confirms removal, preventing orphan bypass.
    const { error: removeError } = await client.storage.from(BUCKET).remove([path]);
    if (!removeError)
      await rpc(client, "gallery_complete_upload", { p_user: userId, p_id: id, p_abort: true });
    throw new GalleryError(503, "画像の保存に失敗しました。時間をおいてお試しください。");
  }
  const completed = await rpc(client, "gallery_complete_upload", {
    p_user: userId,
    p_id: id,
    p_abort: false,
  });
  if (!completed.post) throw new GalleryError(503, unavailableMessage);
  await prepareGalleryPostVariants(client, completed.post, image.bytes);
  const [post] = await galleryPosts(client, [completed.post], userId);
  return galleryResponse({ post }, 201);
}

export async function patchGalleryTitle(request: Request): Promise<Response> {
  requireGalleryOrigin(request);
  const client = await galleryClient();
  const { id: userId, official } = await galleryMember(request, client);
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json"))
    throw new GalleryError(415, "作品名の入力を確認してください。");
  const bytes = await readGalleryBody(request, 4096);
  let body: unknown;
  try {
    body = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new GalleryError(400, "作品名の入力を確認してください。");
  }
  const { artworkId, title, expectedVersion } = validateGalleryTitle(body);
  const result = await rpc(client, "gallery_member_set_title", {
    p_official: official,
    p_user: userId,
    p_artwork: artworkId,
    p_title: title,
    p_expected: expectedVersion,
  });
  return galleryResponse({ title: result.title, version: result.version });
}

export async function setGalleryDeleted(
  request: Request,
  id: string,
  deleted: boolean,
): Promise<Response> {
  requireGalleryOrigin(request);
  if (!validGalleryPostId(id)) throw new GalleryError(400, "投稿を確認できませんでした。");
  const client = await galleryClient();
  const { id: userId } = await galleryMember(request, client);
  await rpc(client, "gallery_set_deleted", { p_user: userId, p_id: id, p_deleted: deleted });
  return galleryResponse({ ok: true });
}
