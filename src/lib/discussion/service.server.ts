import { randomUUID } from "node:crypto";
import { dbSource, getSql, type Sql } from "@/lib/db";
import { auth, authConfigured } from "@/lib/auth/server";
import { isSiteOperator } from "@/lib/site-operator.server";
import type { DiscussionComment, DiscussionMutationResult, DiscussionRead } from "./contract";
import { DISCUSSION_BODY_MAX, DISCUSSION_REASON_MAX, isBlankDiscussionText } from "./contract";
import { discussionCommunityPostId, isRegisteredDiscussionTarget } from "./registry";

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    // Seconds until a refused write may be tried again (Retry-After on a 429).
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
  }
}
function invalid(message: string): never {
  throw new HttpError(400, message);
}
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function id(value: unknown): string {
  if (typeof value !== "string" || !uuidPattern.test(value)) invalid("識別子が正しくありません。");
  return value.toLowerCase();
}
async function targetKey(
  value: unknown,
): Promise<{ target: string; communityPost: string | null }> {
  if (typeof value !== "string") invalid("議論の対象が正しくありません。");
  const communityPost = discussionCommunityPostId(value);
  if (!communityPost && !(await isRegisteredDiscussionTarget(value)))
    invalid("議論の対象が正しくありません。");
  return { target: value, communityPost };
}

async function requirePublicArtwork(id: string | null) {
  if (!id) return;
  const { isPublicCommunityArtwork } = await import("@/lib/gallery.server");
  if (!(await isPublicCommunityArtwork(id)))
    throw new HttpError(404, "議論の対象が見つかりません。");
}
function trimmed(value: unknown, max: number): string {
  if (typeof value !== "string") invalid("入力を確認してください。");
  const result = value.trim();
  // Only zero-width or other invisible characters is as empty as nothing.
  if (isBlankDiscussionText(result) || result.length > max || result.includes("\0"))
    invalid("入力の長さまたは形式を確認してください。");
  return result;
}
async function identity(request: Request) {
  if (!authConfigured) return null;
  const session = await auth.api.getSession({
    headers: request.headers,
    query: { disableCookieCache: true },
  });
  const user = session?.user;
  if (!user) return null;
  return { id: user.id, moderate: await isSiteOperator(user.id) };
}
type Actor = NonNullable<Awaited<ReturnType<typeof identity>>>;

async function publicView(
  sql: Sql,
  target: string,
  cursor: string | null,
): Promise<DiscussionRead> {
  const [page] = await sql.query<{
    comments: DiscussionComment[];
    commentCount: number;
    likeCount: number;
  }>(
    `with visible as not materialized (
      select * from discussion_comments where target=$1 and not hidden and deleted_at is null
    ), page as (
      select c.id, '読者 ' || left(encode(sha256(convert_to('deception-world/discussion/' || c.author_id,'UTF8')),'hex'),4) as "authorName",
        c.body,c.created_at as "createdAt",c.edited_at as "editedAt",
        (select count(*) from discussion_comment_likes l where l.comment_id=c.id) as "likeCount"
      from visible c
      where $2::uuid is null or (c.created_at,c.id) < (select created_at,id from discussion_comments where id=$2 and target=$1)
      order by c.created_at desc,c.id desc limit 21
    )
    select (select count(*) from visible) as "commentCount",
      (select count(*) from discussion_target_likes where target=$1) as "likeCount",
      coalesce((select json_agg(page order by "createdAt" desc,id desc) from page),'[]'::json) as comments`,
    [target, cursor],
  );
  return {
    commentCount: page.commentCount,
    likeCount: page.likeCount,
    comments: page.comments.slice(0, 20),
    nextCursor: page.comments.length > 20 ? page.comments[19].id : null,
  };
}

async function read(request: Request) {
  const params = new URL(request.url).searchParams;
  const { target, communityPost } = await targetKey(params.get("target"));
  await requirePublicArtwork(communityPost);
  const view = params.get("view");
  const sql = await getSql();
  if (view === null) {
    const cursor = params.get("cursor");
    return publicView(sql, target, cursor === null ? null : id(cursor));
  }
  if (view !== "viewer" && view !== "moderation") invalid("表示形式を確認してください。");
  const actor = await identity(request);
  if (view === "moderation") {
    if (!actor?.moderate) throw new HttpError(actor ? 403 : 401, "運営権限が必要です。");
    const reports = await sql`select * from (
      select distinct on (c.id) r.id,c.id as "commentId",c.body,r.reason,r.created_at as "createdAt",c.hidden,
        count(*) over(partition by c.id) as "reportCount"
      from discussion_reports r join discussion_comments c on c.id=r.comment_id
      where c.target=${target} and c.deleted_at is null order by c.id,r.created_at desc,r.id desc
    ) reports order by "createdAt" desc,id desc limit 50`;
    const history =
      await sql`select h.id::text as id,h.comment_id as "commentId",h.hidden,h.created_at as "createdAt"
      from discussion_moderation_history h join discussion_comments c on c.id=h.comment_id
      where c.target=${target} order by h.created_at desc,h.id desc limit 50`;
    return { reports, history };
  }
  const raw = params.get("commentIds") || "";
  const ids = raw ? raw.split(",") : [];
  if (ids.length > 100) invalid("一度に指定できる件数を超えています。");
  const valid = ids.map(id);
  if (!actor)
    return {
      signedIn: false,
      canModerate: false,
      liked: false,
      likedCommentIds: [],
      ownCommentIds: [],
    };
  const [targetLike] =
    await sql`select exists(select 1 from discussion_target_likes where target=${target} and user_id=${actor.id}) as liked`;
  const rows = await sql.query<{ id: string; own: boolean; liked: boolean }>(
    `select c.id,c.author_id=$2 as own,
    exists(select 1 from discussion_comment_likes l where l.comment_id=c.id and l.user_id=$2) as liked
    from discussion_comments c where c.target=$1 and c.id=any($3::uuid[]) and not c.hidden and c.deleted_at is null`,
    [target, actor.id, valid],
  );
  return {
    signedIn: true,
    canModerate: actor.moderate,
    liked: targetLike.liked,
    likedCommentIds: rows.filter((r) => r.liked).map((r) => r.id),
    ownCommentIds: rows.filter((r) => r.own).map((r) => r.id),
  };
}

async function limitWrites(sql: Sql, userId: string) {
  const rows = await sql`insert into discussion_rate_limits as r (user_id,minute_start,attempts)
    values (${userId},now(),1) on conflict(user_id) do update set
    minute_start=case when r.minute_start <= now()-interval '1 minute' then now() else r.minute_start end,
    attempts=case when r.minute_start <= now()-interval '1 minute' then 1 else r.attempts+1 end
    where r.minute_start <= now()-interval '1 minute' or r.attempts<30 returning attempts`;
  if (rows.length) return;
  // Refused: the caller may try again once this user's minute is over.
  const [limit] = await sql<{ retry_after: number }>`select
    ceil(extract(epoch from (minute_start + interval '1 minute' - now())))::int as retry_after
    from discussion_rate_limits where user_id=${userId}`;
  const retryAfter = Math.min(60, Math.max(1, Number(limit?.retry_after) || 60));
  throw new HttpError(429, "少し時間をおいてから再度お試しください。", retryAfter);
}

async function mutate(sql: Sql, actor: Actor, input: Record<string, unknown>, target: string) {
  const action = input.action;
  if (typeof action !== "string") invalid("操作を確認してください。");
  if (action === "post") {
    const body = trimmed(input.body, DISCUSSION_BODY_MAX);
    const requestId = id(input.requestId);
    await sql`insert into discussion_comments(id,target,author_id,body,request_id)
      values (${randomUUID()},${target},${actor.id},${body},${requestId}) on conflict(author_id,target,request_id) do nothing`;
    return;
  }
  if (action === "like" && typeof input.liked !== "boolean")
    invalid("いいねの状態を指定してください。");
  if (action === "like" && input.commentId === undefined) {
    if (input.liked)
      await sql`insert into discussion_target_likes values (${target},${actor.id}) on conflict do nothing`;
    else
      await sql`delete from discussion_target_likes where target=${target} and user_id=${actor.id}`;
    const [reaction] = await sql<{
      count: number;
    }>`select count(*) as count from discussion_target_likes where target=${target}`;
    return reaction.count;
  }
  if (!["edit", "delete", "hide", "restore", "like", "report"].includes(action))
    invalid("操作を確認してください。");
  const comment = id(input.commentId);
  const moderation = action === "hide" || action === "restore";
  if (moderation && !actor.moderate) throw new HttpError(403, "運営権限が必要です。");
  const [row] =
    await sql`select author_id,hidden,deleted_at from discussion_comments where id=${comment} and target=${target} for update`;
  if (
    !row ||
    row.deleted_at ||
    (row.hidden && !moderation && !(action === "delete" && row.author_id === actor.id))
  )
    throw new HttpError(404, "コメントが見つかりません。");
  if (action === "edit" || action === "delete") {
    if (row.author_id !== actor.id) throw new HttpError(403, "投稿者のみ操作できます。");
    if (action === "edit")
      await sql`update discussion_comments set body=${trimmed(input.body, DISCUSSION_BODY_MAX)},edited_at=now() where id=${comment}`;
    else await sql`update discussion_comments set deleted_at=now() where id=${comment}`;
  } else if (moderation) {
    const hidden = action === "hide";
    if (row.hidden !== hidden) {
      await sql`update discussion_comments set hidden=${hidden} where id=${comment}`;
      await sql`insert into discussion_moderation_history(comment_id,moderator_id,hidden) values (${comment},${actor.id},${hidden})`;
    }
  } else if (action === "report") {
    await sql`insert into discussion_reports(id,comment_id,reporter_id,reason)
      values (${randomUUID()},${comment},${actor.id},${trimmed(input.reason, DISCUSSION_REASON_MAX)}) on conflict(comment_id,reporter_id) do nothing`;
  } else {
    if (input.liked)
      await sql`insert into discussion_comment_likes values (${comment},${actor.id}) on conflict do nothing`;
    else
      await sql`delete from discussion_comment_likes where comment_id=${comment} and user_id=${actor.id}`;
    const [reaction] = await sql<{
      count: number;
    }>`select count(*) as count from discussion_comment_likes where comment_id=${comment}`;
    return reaction.count;
  }
}

async function readInput(request: Request): Promise<Record<string, unknown>> {
  const reader = request.body?.getReader();
  if (!reader) invalid("入力がありません。");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 16384) {
        await reader.cancel();
        throw new HttpError(413, "入力が大きすぎます。");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  let input;
  try {
    input = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    invalid("JSONの形式を確認してください。");
  }
  if (!input || typeof input !== "object" || Array.isArray(input))
    invalid("入力を確認してください。");
  return input;
}

async function write(request: Request): Promise<DiscussionMutationResult> {
  if (request.headers.get("origin") !== new URL(request.url).origin)
    throw new HttpError(403, "同じサイトから操作してください。");
  if (
    request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json"
  )
    throw new HttpError(415, "JSON形式で送信してください。");
  const input = await readInput(request);
  const { target, communityPost } = await targetKey(input.target);
  const actor = await identity(request);
  if (!actor) throw new HttpError(401, "ログインが必要です。");
  const sql = await getSql();
  await limitWrites(sql, actor.id);
  await requirePublicArtwork(communityPost);
  const likeCount = await sql.transaction((tx) => mutate(tx, actor, input, target));
  return { ok: true, likeCount };
}

export async function discussionResponse(request: Request) {
  const headers = { "Cache-Control": "private, no-store", Vary: "Cookie, Authorization" };
  try {
    if (dbSource === "pglite" && (process.env.VERCEL || process.env.VERCEL_ENV))
      throw new HttpError(503, "議論の保存先を利用できません。");
    // HEAD is a read too (the GET handler answers it).
    const reading = request.method === "GET" || request.method === "HEAD";
    const payload = reading ? await read(request) : await write(request);
    return Response.json(payload, { headers });
  } catch (error) {
    const status = error instanceof HttpError ? error.status : 503;
    const retryAfter = error instanceof HttpError ? error.retryAfterSeconds : undefined;
    return Response.json(
      { error: error instanceof HttpError ? error.message : "議論を読み書きできません。" },
      {
        status,
        headers:
          retryAfter === undefined ? headers : { ...headers, "Retry-After": String(retryAfter) },
      },
    );
  }
}
