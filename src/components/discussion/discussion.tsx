import { Heart, MessageCircle } from "lucide-react";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "@tanstack/react-router";
import { accountReturnLocation } from "@/lib/auth/account-return";
import { authClient, authEnabled, getBearerToken } from "@/lib/auth/client";
import { acquireViewportScrollLock } from "@/lib/viewport-scroll-lock";
import {
  DISCUSSION_BODY_MAX,
  DISCUSSION_REASON_MAX,
  isBlankDiscussionText,
  type DiscussionModeration,
  type DiscussionMutation,
  type DiscussionMutationResult,
  type DiscussionRead,
  type DiscussionTarget,
  type DiscussionViewer,
} from "@/lib/discussion/contract";

import { discussionAnchor } from "./discussion-anchor";
import { revealDiscussionFeedback, watchDiscussionViewport } from "./discussion-viewport";

type TargetChange<T> = T extends unknown ? Omit<T, "target"> : never;
type Change = TargetChange<DiscussionMutation>;

const POST_CONFIRMED = "コメントを投稿しました。";
const POST_REFRESH_FAILED = "コメント一覧を更新できませんでした。";

const dateFormat = new Intl.DateTimeFormat("ja", { dateStyle: "medium", timeZone: "Asia/Tokyo" });
const moderationTime = new Intl.DateTimeFormat("ja", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Tokyo",
});

class DiscussionApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function api<T>(
  target: DiscussionTarget,
  params: Record<string, string> = {},
  change?: Change,
  signal?: AbortSignal,
): Promise<T> {
  const query = new URLSearchParams({ target, ...params });
  const bearer = getBearerToken();
  const headers = new Headers();
  if (bearer) headers.set("Authorization", `Bearer ${bearer}`);
  if (change) headers.set("Content-Type", "application/json");
  // A stalled read must not leave the comments loading for good. A change is
  // never cut short: it may still land, and a retry would post it twice.
  const request = new AbortController();
  const abort = () => request.abort();
  if (signal?.aborted) abort();
  signal?.addEventListener("abort", abort, { once: true });
  const timer = change ? undefined : window.setTimeout(abort, 20_000);
  try {
    const response = await fetch(`/api/discussion?${query}`, {
      method: change ? "POST" : "GET",
      headers,
      body: change ? JSON.stringify({ target, ...change }) : undefined,
      signal: request.signal,
    });
    if (!response.ok) {
      const messages: Record<number, string> = {
        400: "入力を確認してください。",
        401: "ログインが必要です。",
        403: "この操作を行う権限がありません。",
        404: "対象が見つかりませんでした。",
        409: "内容が更新されています。再読み込みしてください。",
        429: "時間をおいて、もう一度お試しください。",
        503: "コメント欄は現在利用できません。",
      };
      throw new DiscussionApiError(
        response.status,
        messages[response.status] ?? "通信に失敗しました。",
      );
    }
    // Keep the read deadline and caller's abort signal through the response body.
    return (await response.json()) as T;
  } catch (failure) {
    if (request.signal.aborted && !signal?.aborted)
      throw new DiscussionApiError(408, "通信に失敗しました。");
    // An offline fetch or an unreadable body must not show the browser's own
    // English message ("Failed to fetch", a JSON parser error) to the reader.
    if (failure instanceof DiscussionApiError || signal?.aborted) throw failure;
    throw new DiscussionApiError(0, "通信に失敗しました。");
  } finally {
    window.clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
  }
}

function loginHref(anchor: string, returnTo?: string) {
  const route = new URL(
    returnTo ? accountReturnLocation(returnTo) : window.location.href,
    window.location.origin,
  );
  route.hash = anchor;
  return `/login?${new URLSearchParams({ returnTo: route.pathname + route.search + route.hash })}`;
}

// Only the signed-in form needs the shared session subscription. A public
// discussion read must not start a session request for an anonymous reader.
function PostAccountWatcher({ onChange }: { onChange: (signedIn: boolean) => void }) {
  const { data, isPending, isRefetching, error } = authClient.useSession();
  const previous = useRef<string | null | undefined>(undefined);
  const account = error?.status === 401 ? null : data?.user?.id ?? null;
  useLayoutEffect(() => {
    if (isPending || isRefetching || (error && error.status !== 401)) return;
    if (error?.status === 401 || (previous.current !== undefined && previous.current !== account))
      onChange(Boolean(account));
    previous.current = account;
  }, [account, isPending, isRefetching, error, onChange]);
  return null;
}

function DiscussionContent({
  target,
  anchor = discussionAnchor(target),
  returnTo,
}: {
  target: DiscussionTarget;
  anchor?: string;
  returnTo?: string;
}) {
  const [discussion, setDiscussion] = useState<DiscussionRead | null>(null);
  const [viewer, setViewer] = useState<DiscussionViewer | null>(null);
  const [viewerFailedFor, setViewerFailedFor] = useState<DiscussionRead | null>(null);
  const [viewerRetry, setViewerRetry] = useState(0);
  const [viewerRetrying, setViewerRetrying] = useState(false);
  const [moderation, setModeration] = useState<DiscussionModeration | null>(null);
  const reports = moderation?.reports;
  const [moderating, setModerating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [moreIssue, setMoreIssue] = useState<{ cursor: string; message: string } | null>(null);
  const [draft, setDraft] = useState("");
  const [editor, setEditor] = useState<{
    id: string;
    action: "edit" | "report" | "delete";
    value: string;
  } | null>(null);
  const [posting, setPosting] = useState(false);
  const [postListStale, setPostListStale] = useState(false);
  const pendingPosts = useRef(new Map<string, string>());
  const postSignal = useRef<AbortSignal | null>(null);
  const viewerRequest = useRef<AbortController | null>(null);
  const operation = useRef<AbortController | null>(null);
  const moreButton = useRef<HTMLButtonElement>(null);
  const commentsList = useRef<HTMLOListElement>(null);
  const finalPageFocus = useRef<number | null>(null);
  const editorFocus = useRef<{ id: string; index: number } | null>(null);
  const viewerRetryButton = useRef<HTMLButtonElement>(null);
  const accountLink = useRef<HTMLAnchorElement>(null);
  const restoreAccountFocus = useRef(false);
  const content = useRef<HTMLDivElement>(null);
  const errorRetryButton = useRef<HTMLButtonElement>(null);
  const status = useRef<HTMLParagraphElement>(null);
  const busyFocus = useRef<{
    element: HTMLElement;
    retry: boolean;
    keyboard: boolean;
    followedReceipt?: boolean;
  } | null>(null);
  const fieldId = useId();

  const clearPost = useCallback((clearFeedback = true) => {
    pendingPosts.current.clear();
    setDraft("");
    if (!postSignal.current) return;
    if (operation.current?.signal === postSignal.current) {
      // A sent post may still land. Detach it from the new member's form
      // without cancelling the network operation or letting it unlock a new one.
      operation.current = null;
      busyFocus.current = null;
      setBusy(false);
      setPosting(false);
    }
    postSignal.current = null;
    if (clearFeedback) {
      setNotice("");
      setError("");
    }
  }, []);
  useLayoutEffect(() => {
    if (viewer?.signedIn === false) clearPost(false);
  }, [viewer?.signedIn, clearPost]);

  const endParticipation = useCallback(() => {
    // An older viewer read can still say signed in after the session ends.
    viewerRequest.current?.abort();
    setViewerRetrying(false);
    setViewerFailedFor(null);
    restoreAccountFocus.current = true;
    setViewer({
      signedIn: false,
      canModerate: false,
      liked: false,
      likedCommentIds: [],
      ownCommentIds: [],
    });
    setEditor(null);
    setModeration(null);
    setModerating(false);
  }, []);

  const changePostAccount = useCallback((signedIn: boolean) => {
    clearPost();
    if (!signedIn) return endParticipation();
    // Do not let the previous member's viewer request hide the new draft.
    viewerRequest.current?.abort();
    setViewer(null);
    setViewerRetry((attempt) => attempt + 1);
  }, [clearPost, endParticipation]);

  useEffect(() => () => operation.current?.abort(), []);

  useEffect(() => {
    const firstAdded = finalPageFocus.current;
    const list = commentsList.current;
    if (firstAdded === null || discussion?.nextCursor || !list) return;
    finalPageFocus.current = null;
    // Only recover focus lost by removing More, not focus a reader moved elsewhere.
    const active = document.activeElement;
    if (active !== document.body && active !== list.closest("dialog")) return;
    const next = list.children.item(firstAdded) ?? list.lastElementChild;
    if (next instanceof HTMLElement) next.focus({ preventScroll: true });
  }, [discussion]);

  useEffect(() => {
    const closed = editorFocus.current;
    const list = commentsList.current;
    if (!closed || editor || busy) return;
    editorFocus.current = null;
    // The closed editor took its focused control with it (or the comment
    // itself went): land on that comment, or the one now in its place.
    const active = document.activeElement;
    if (!list || (active !== document.body && active !== list.closest("dialog"))) return;
    const at = discussion?.comments.findIndex(({ id }) => id === closed.id) ?? -1;
    const next = list.children.item(at >= 0 ? at : closed.index) ?? list.lastElementChild;
    if (next instanceof HTMLElement) next.focus({ preventScroll: true });
  }, [editor, busy, discussion]);

  useEffect(() => {
    if (!viewer || !restoreAccountFocus.current) return;
    restoreAccountFocus.current = false;
    const link = accountLink.current;
    const active = document.activeElement;
    if (link && (active === document.body || active === link.closest("dialog"))) {
      link.focus({ preventScroll: true });
    }
  }, [viewer]);

  useEffect(() => {
    if (!busy || !postSignal.current) return;
    const root = content.current;
    const dialog = root?.closest("dialog");
    const section = root?.closest(".discussion-page");
    const leaveThread = () => {
      busyFocus.current = null;
    };
    const onFocus = (event: FocusEvent) => {
      const next = event.target;
      if (next !== document.body && next !== dialog && next !== section &&
        next !== busyFocus.current?.element) leaveThread();
    };
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey ||
        !busyFocus.current || !postSignal.current) return;
      if (event.key === "Tab") {
        leaveThread();
        return;
      }
      if (event.altKey || event.shiftKey) return;
      const active = document.activeElement;
      if (active !== document.body && active !== section && active !== dialog) return;
      if (!["Home", "End", "PageUp", "PageDown", "ArrowUp", "ArrowDown", " "].includes(event.key)) return;
      leaveThread();
      if (event.key === "Home" && !dialog && event.target === document.body &&
        active === document.body && !document.querySelector("dialog[open]")) {
        // The disabled control can otherwise draw native Home back to the form.
        event.preventDefault();
        window.scrollTo({ top: 0, behavior: "instant" });
      }
    };
    window.addEventListener("focusin", onFocus);
    window.addEventListener("wheel", leaveThread, { passive: true });
    window.addEventListener("touchmove", leaveThread, { passive: true });
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("focusin", onFocus);
      window.removeEventListener("wheel", leaveThread);
      window.removeEventListener("touchmove", leaveThread);
      window.removeEventListener("keydown", onKey);
    };
  }, [busy]);

  useEffect(() => {
    const previous = busyFocus.current;
    const root = content.current;
    // Acknowledging the post and refreshing its list are separate steps.
    if (!previous || (busy && (previous.retry || notice !== POST_CONFIRMED))) return;
    if (!busy) busyFocus.current = null;
    if (!root) return;
    const active = document.activeElement;
    const dialog = root.closest("dialog");
    const section = root.closest(".discussion-page");
    const lostFocus = active === document.body || (dialog !== null && active === dialog);
    const { element, retry, keyboard } = previous;
    const receipt = notice === POST_CONFIRMED ? status.current : null;
    let feedback:
      | (NonNullable<ReturnType<typeof revealDiscussionFeedback>> & { element: HTMLElement })
      | undefined;
    if (postSignal.current) {
      // WebKit can fall back to the focused hash target when a tapped control
      // is disabled. Reveal the result without moving that section's focus.
      if (!lostFocus && active !== section && active !== element) return;
      const result = errorRetryButton.current?.closest("p") ?? receipt;
      const origin = (retry || previous.followedReceipt)
        ? receipt ?? element
        : element.closest("form") ?? element;
      const viewport = result && revealDiscussionFeedback(root, origin, result, receipt);
      if (!result || !viewport) return;
      if (busy) {
        if (!viewport.isVisible) previous.followedReceipt = true;
        return;
      }
      if (!keyboard) return;
      feedback = { element: result, ...viewport };
    }
    // Preserve a control that kept focus, and never move focus back from
    // another part of the thread (including a closed editor or pagination).
    if (busy || (!lostFocus && !(feedback && active === section))) return;
    const field = keyboard ? element.closest("form")?.querySelector("textarea") : null;
    const canFocus = (candidate: HTMLElement | null | undefined): candidate is HTMLElement =>
      candidate instanceof HTMLElement &&
      candidate.isConnected &&
      !(candidate as HTMLButtonElement | HTMLTextAreaElement).disabled;
    if (feedback?.isVisible) {
      const isVisible = feedback.isVisible;
      const next = [element, field, errorRetryButton.current, receipt, feedback.element].find(
        (candidate) => canFocus(candidate) && isVisible(candidate),
      );
      next?.focus({ preventScroll: true });
      return;
    }
    const next = [
      element, field, retry ? errorRetryButton.current : null, retry && keyboard ? receipt : null,
    ].find(canFocus);
    const bounds = feedback ? next?.getBoundingClientRect() : undefined;
    if (feedback && (!bounds || bounds.top < feedback.top || bounds.bottom > feedback.bottom)) {
      feedback.element.focus({ preventScroll: true });
    } else {
      next?.focus({ preventScroll: true });
    }
  }, [busy, notice]);

  useEffect(() => {
    const request = new AbortController();
    void api<DiscussionRead>(target, {}, undefined, request.signal)
      .then((result) => {
        if (!request.signal.aborted) setDiscussion(result);
      })
      .catch((failure: Error) => {
        if (!request.signal.aborted) setError(failure.message);
      });
    return () => request.abort();
  }, [target]);

  useEffect(() => {
    if (!discussion) return;
    const request = new AbortController();
    viewerRequest.current = request;
    const ids = discussion.comments.map(({ id }) => id);
    const batches = [ids.slice(0, 100)];
    for (let start = 100; start < ids.length; start += 100) {
      batches.push(ids.slice(start, start + 100));
    }
    void Promise.all(
      batches.map((batch) =>
        api<DiscussionViewer>(
          target,
          { view: "viewer", commentIds: batch.join(",") },
          undefined,
          request.signal,
        ),
      ),
    )
      .then(([first, ...rest]) => {
        if (request.signal.aborted || !first) return;
        if (viewerRetryButton.current && document.activeElement === viewerRetryButton.current) {
          restoreAccountFocus.current = true;
        }
        setViewerFailedFor(null);
        setViewer({
          ...first,
          likedCommentIds: [
            ...first.likedCommentIds,
            ...rest.flatMap((item) => item.likedCommentIds),
          ],
          ownCommentIds: [...first.ownCommentIds, ...rest.flatMap((item) => item.ownCommentIds)],
        });
      })
      .catch(() => {
        // Participation details can fail without invalidating the public list.
        if (!request.signal.aborted) setViewerFailedFor(discussion);
      })
      .finally(() => {
        if (!request.signal.aborted) setViewerRetrying(false);
      });
    return () => {
      request.abort();
      viewerRequest.current = null;
    };
  }, [target, discussion, viewerRetry]);

  const closeEditorFocus = (id: string) => {
    editorFocus.current = {
      id,
      index: discussion?.comments.findIndex((comment) => comment.id === id) ?? -1,
    };
  };

  const retryViewer = () => {
    if (viewerRetrying) return;
    setViewerRetrying(true);
    setViewerRetry((attempt) => attempt + 1);
  };

  // Re-read from the top as far as the reader had paged, so a refresh after a
  // change or a failure does not drop the pages they had opened.
  async function readLoaded(signal: AbortSignal, loaded: number) {
    // Keep the previous list until every page can be rendered. A malformed
    // success response must not take the receipt and its reload button with it.
    const cursors = new Set<string>();
    const isCount = (value: number) => Number.isSafeInteger(value) && value >= 0;
    const readPage = async (cursor?: string) => {
      const page = await api<DiscussionRead>(target, cursor ? { cursor } : {}, undefined, signal);
      if (
        !Array.isArray(page?.comments) ||
        !isCount(page.commentCount) ||
        !isCount(page.likeCount) ||
        !page.comments.every(
          (row) =>
            typeof row?.id === "string" &&
            row.id.length > 0 &&
            typeof row.authorName === "string" &&
            typeof row.body === "string" &&
            typeof row.createdAt === "string" &&
            Number.isFinite(Date.parse(row.createdAt)) &&
            isCount(row.likeCount),
        ) ||
        (page.nextCursor !== null &&
          (typeof page.nextCursor !== "string" ||
            !page.nextCursor ||
            !page.comments.length ||
            cursors.has(page.nextCursor)))
      )
        throw new Error("コメント一覧を読み込めませんでした。");
      if (page.nextCursor) cursors.add(page.nextCursor);
      return page;
    };
    let fresh = await readPage();
    while (fresh.nextCursor && fresh.comments.length < loaded) {
      const page = await readPage(fresh.nextCursor);
      const seen = new Set(fresh.comments.map(({ id }) => id));
      const added = page.comments.filter(({ id }) => !seen.has(id));
      if (page.nextCursor && !added.length) throw new Error("コメント一覧を読み込めませんでした。");
      fresh = { ...page, comments: [...fresh.comments, ...added] };
    }
    return fresh;
  }

  // A second draft can fail before the first post is visible in the list.
  // Only a successful read from the first page confirms the new count.
  function replaceDiscussion(next: DiscussionRead) {
    setDiscussion(next);
    setPostListStale(false);
  }

  const retry = () => {
    setMoreIssue(null);
    const loaded = discussion?.comments.length ?? 0;
    const receipt = notice === POST_CONFIRMED ? notice : "";
    void run(
      async (signal) => {
        const next = await readLoaded(signal, loaded);
        if (operation.current?.signal === signal) replaceDiscussion(next);
      },
      receipt ? () => setError(POST_REFRESH_FAILED) : setError,
      receipt,
      receipt ? errorRetryButton.current ?? undefined : undefined,
    );
  };

  async function run(
    task: (signal: AbortSignal) => Promise<void>,
    showError: (message: string) => void = setError,
    pendingNotice = "",
    initiator?: HTMLElement,
  ) {
    if (operation.current) return;
    const request = new AbortController();
    operation.current = request;
    postSignal.current = pendingNotice === POST_CONFIRMED ? request.signal : null;
    const focused = document.activeElement;
    let keyboard = false;
    try {
      // (An engine without :focus-visible throws on the selector: thrown here,
      // it would leave this operation claimed and every control dead.)
      keyboard = Boolean(focused?.matches(":focus-visible"));
    } catch {
      keyboard = false;
    }
    const element =
      initiator ?? (focused instanceof HTMLElement && content.current?.contains(focused) ? focused : null);
    busyFocus.current = element
      ? { element, retry: element === errorRetryButton.current, keyboard: element === focused && keyboard }
      : null;
    setBusy(true);
    setError("");
    setNotice(pendingNotice);
    try {
      await task(request.signal);
    } catch (failure) {
      if (!request.signal.aborted && operation.current === request) {
        if (failure instanceof DiscussionApiError && failure.status === 401) endParticipation();
        showError(failure instanceof Error ? failure.message : "通信に失敗しました。");
      }
    } finally {
      if (operation.current === request) {
        operation.current = null;
        if (!request.signal.aborted) setBusy(false);
      }
    }
  }

  function loadMore() {
    if (!discussion?.nextCursor || operation.current) return;
    const cursor = discussion.nextCursor;
    setMoreIssue(null);
    void run(async (signal) => {
      const more = await api<DiscussionRead>(target, { cursor }, undefined, signal);
      if (signal.aborted) return;
      if (!more.nextCursor && moreButton.current && document.activeElement === moreButton.current) {
        finalPageFocus.current = discussion.comments.length;
      }
      setDiscussion((current) => {
        if (!current || current.nextCursor !== cursor) return current;
        const loadedIds = new Set(current.comments.map(({ id }) => id));
        return {
          ...more,
          comments: [...current.comments, ...more.comments.filter(({ id }) => !loadedIds.has(id))],
        };
      });
    }, (message) => setMoreIssue({ cursor, message }));
  }

  function loadReports() {
    void run(async (signal) => {
      const result = await api<DiscussionModeration>(
        target,
        { view: "moderation" },
        undefined,
        signal,
      );
      setModeration(result);
      setModerating(true);
    });
  }

  function update(change: Exclude<Change, { action: "post" }>, message: string) {
    void run(async (signal) => {
      const result = await api<DiscussionMutationResult>(target, {}, change, signal);
      setNotice(message);
      if (change.action === "edit" || change.action === "delete" || change.action === "report")
        closeEditorFocus(change.commentId);
      // Only the change made from an editor (or one that took its comment
      // away) closes it: a like or a new post keeps another unsaved edit.
      if (change.action !== "like") {
        const { commentId } = change;
        setEditor((current) => (current?.id === commentId ? null : current));
      }
      if (change.action === "hide" || change.action === "restore") {
        const [updatedModeration, updatedDiscussion] = await Promise.all([
          api<DiscussionModeration>(target, { view: "moderation" }, undefined, signal),
          readLoaded(signal, discussion?.comments.length ?? 0),
        ]);
        setModeration(updatedModeration);
        replaceDiscussion(updatedDiscussion);
        return;
      }
      if (change.action === "like") {
        const { commentId, liked } = change;
        if (result.likeCount !== undefined) {
          const count = result.likeCount;
          setDiscussion((current) => {
            if (!current) return current;
            if (!commentId) return { ...current, likeCount: count };
            return {
              ...current,
              comments: current.comments.map((comment) =>
                comment.id === commentId ? { ...comment, likeCount: count } : comment,
              ),
            };
          });
        }
        setViewer((current) => {
          if (!current) return current;
          if (!commentId) return { ...current, liked };
          return {
            ...current,
            likedCommentIds: liked
              ? [...new Set([...current.likedCommentIds, commentId])]
              : current.likedCommentIds.filter((id) => id !== commentId),
          };
        });
      }
      replaceDiscussion(await readLoaded(signal, discussion?.comments.length ?? 0));
    });
  }

  function post(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // A second submit before the first re-render must not replace the
    // request id the pending post went out with (a retry would post twice).
    if (isBlankDiscussionText(draft) || operation.current) return;
    const body = draft.trim();
    const { submitter } = event.nativeEvent as SubmitEvent;
    const initiator = submitter instanceof HTMLElement ? submitter : event.currentTarget;
    let confirmed = false;
    void run(
      async (signal) => {
        postSignal.current = signal;
        // A lost response can hide a successful post. Keep its ID for this form
        // even if the reader submits a different draft before retrying the first.
        const requestId = pendingPosts.current.get(body) ?? globalThis.crypto?.randomUUID?.();
        if (!requestId) throw new Error("投稿を開始できませんでした。");
        pendingPosts.current.set(body, requestId);
        setPosting(true);
        const result = await api<DiscussionMutationResult>(
          target,
          {},
          { action: "post", body, requestId },
          signal,
        );
        if (signal.aborted || postSignal.current !== signal) return;
        if (result?.ok !== true) throw new Error("投稿結果を確認できませんでした。");
        confirmed = true;
        pendingPosts.current.delete(body);
        setPosting(false);
        setDraft("");
        setNotice(POST_CONFIRMED);
        setPostListStale(true);
        const next = await readLoaded(signal, discussion?.comments.length ?? 0);
        if (!signal.aborted && postSignal.current === signal) replaceDiscussion(next);
      },
      (message) => {
        setPosting(false);
        setError(confirmed ? POST_REFRESH_FAILED : message);
      },
      "",
      initiator,
    );
  }

  function submitEditor(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor) return;
    const { id, action, value } = editor;
    if (action === "delete") update({ action, commentId: id }, "コメントを削除しました。");
    if (action === "edit" && !isBlankDiscussionText(value)) {
      update({ action, commentId: id, body: value.trim() }, "コメントを編集しました。");
    }
    if (action === "report" && !isBlankDiscussionText(value)) {
      update({ action, commentId: id, reason: value.trim() }, "運営に通報しました。");
    }
  }

  const pageError = moreIssue?.cursor === discussion?.nextCursor ? moreIssue?.message : undefined;
  const showViewerError = Boolean(viewerFailedFor && viewerFailedFor === discussion && !error && !pageError && !busy);

  return (
    <div ref={content} className="discussion-content" aria-busy={busy}>
      {error && (
        <p role="alert" tabIndex={-1}>
          {error}{" "}
          <button ref={errorRetryButton} type="button" disabled={busy} onClick={retry}>
            再読み込み
          </button>
        </p>
      )}
      {showViewerError && (
        <p role="alert">
          参加状態を確認できませんでした。{" "}
          <button
            ref={viewerRetryButton}
            type="button"
            aria-disabled={viewerRetrying}
            onClick={retryViewer}
          >
            参加状態を再確認
          </button>
        </p>
      )}
      <p ref={status} tabIndex={-1} role="status" className="discussion-status">
        {notice || (!discussion && !error ? "コメントを読み込んでいます。" : "")}
      </p>
      {discussion && (
        <>
          <div className="discussion-actions">
            <span>
              {busy && notice === POST_CONFIRMED
                ? "一覧を更新中…"
                : `${postListStale ? "更新前" : "コメント"} ${discussion.commentCount}件`}
            </span>
            {viewer?.signedIn ? (
              <button
                type="button"
                disabled={busy}
                aria-pressed={viewer.liked}
                onClick={() =>
                  update({ action: "like", liked: !viewer.liked }, "いいねを更新しました。")
                }
              >
                <Heart size={16} aria-hidden="true" /> いいね {discussion.likeCount}
              </button>
            ) : (
              <span>いいね {discussion.likeCount}</span>
            )}
          </div>
          {viewer && (
            <p className="discussion-account">
              <a ref={accountLink} href={loginHref(anchor, returnTo)}>
                {viewer.signedIn ? "アカウント" : "ログインして参加"}
              </a>
            </p>
          )}
          {viewer?.signedIn && (
            <form className="discussion-form" onSubmit={post}>
              {authEnabled && <PostAccountWatcher onChange={changePostAccount} />}
              <label htmlFor={fieldId}>コメントを書く</label>
              <textarea
                id={fieldId}
                maxLength={DISCUSSION_BODY_MAX}
                required
                value={draft}
                disabled={busy}
                onChange={(event) => setDraft(event.target.value)}
              />
              <button type="submit" disabled={busy || isBlankDiscussionText(draft)}>
                {posting ? "投稿しています…" : "投稿する"}
              </button>
            </form>
          )}
          {!!discussion.comments.length && (
            <ol ref={commentsList} className="discussion-comments">
              {discussion.comments.map((comment) => {
                const own = viewer?.ownCommentIds.includes(comment.id);
                const liked = viewer?.likedCommentIds.includes(comment.id) ?? false;
                return (
                  <li key={comment.id} tabIndex={-1}>
                    <header>
                      <strong>{comment.authorName}</strong>{" "}
                      <time dateTime={comment.createdAt}>
                        {dateFormat.format(new Date(comment.createdAt))}
                      </time>
                      {comment.editedAt && "（編集済み）"}
                    </header>
                    <p className="discussion-body">{comment.body}</p>
                    <div className="discussion-actions">
                      {viewer?.signedIn ? (
                        <button
                          type="button"
                          disabled={busy}
                          aria-pressed={liked}
                          onClick={() =>
                            update(
                              { action: "like", commentId: comment.id, liked: !liked },
                              "いいねを更新しました。",
                            )
                          }
                        >
                          <Heart size={16} aria-hidden="true" /> いいね {comment.likeCount}
                        </button>
                      ) : (
                        <span>いいね {comment.likeCount}</span>
                      )}
                      {own && (
                        <>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              setEditor({ id: comment.id, action: "edit", value: comment.body })
                            }
                          >
                            編集
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              setEditor({ id: comment.id, action: "delete", value: "" })
                            }
                          >
                            削除
                          </button>
                        </>
                      )}
                      {viewer?.signedIn && !own && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setEditor({ id: comment.id, action: "report", value: "" })}
                        >
                          通報
                        </button>
                      )}
                    </div>
                    {editor?.id === comment.id && (
                      <form className="discussion-form" onSubmit={submitEditor}>
                        {editor.action === "delete" ? (
                          <p>このコメントを削除しますか？</p>
                        ) : (
                          <>
                            <label htmlFor={`${fieldId}-edit`}>
                              {editor.action === "edit" ? "コメントを編集" : "通報の理由"}
                            </label>
                            <textarea
                              id={`${fieldId}-edit`}
                              maxLength={
                                editor.action === "edit"
                                  ? DISCUSSION_BODY_MAX
                                  : DISCUSSION_REASON_MAX
                              }
                              required
                              value={editor.value}
                              disabled={busy}
                              onChange={(event) =>
                                setEditor({ ...editor, value: event.target.value })
                              }
                            />
                          </>
                        )}
                        <div className="discussion-actions">
                          <button
                            type="submit"
                            disabled={busy || (editor.action !== "delete" && isBlankDiscussionText(editor.value))}
                          >
                            {
                              { edit: "保存する", delete: "削除する", report: "通報する" }[
                                editor.action
                              ]
                            }
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              closeEditorFocus(comment.id);
                              setEditor(null);
                            }}
                          >
                            キャンセル
                          </button>
                        </div>
                      </form>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
          {discussion.nextCursor && (
            <div>
              {pageError && <p role="alert">{pageError}</p>}
              <button ref={moreButton} type="button" aria-disabled={busy} onClick={loadMore}>
                {pageError ? "再読み込み" : "コメントをさらに表示"}
              </button>
            </div>
          )}
          {viewer?.canModerate && (
            <div className="discussion-moderation">
              <button
                type="button"
                disabled={busy}
                aria-expanded={moderating}
                onClick={() => (moderating ? setModerating(false) : loadReports())}
              >
                {moderating ? "通報一覧を閉じる" : "通報一覧を開く"}
              </button>
              {moderating &&
                reports &&
                (reports.length ? (
                  <ul className="discussion-comments">
                    {reports.map((report) => (
                      <li key={report.id}>
                        <p className="discussion-body">{report.body}</p>
                        <p className="discussion-body">通報理由 {report.reason}</p>
                        <p>
                          通報 {report.reportCount}件 · {report.hidden ? "非表示" : "公開中"}
                        </p>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            update(
                              {
                                action: report.hidden ? "restore" : "hide",
                                commentId: report.commentId,
                              },
                              report.hidden
                                ? "コメントを再表示しました。"
                                : "コメントを非表示にしました。",
                            )
                          }
                        >
                          {report.hidden ? "再表示する" : "非表示にする"}
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>通報はありません。</p>
                ))}
              {moderating && moderation && moderation.history.length > 0 && (
                <details className="discussion-history">
                  <summary>運営の操作履歴</summary>
                  <ul>
                    {moderation.history.map((entry) => (
                      <li key={entry.id}>
                        <time dateTime={entry.createdAt}>
                          {moderationTime.format(new Date(entry.createdAt))}
                        </time>
                        <span>{entry.hidden ? "非表示" : "再表示"}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

export function PageDiscussion({ target, title }: { target: DiscussionTarget; title: string }) {
  const [enabled, setEnabled] = useState(false);
  const sectionRef = useRef<HTMLElement>(null);
  const anchor = discussionAnchor(target);
  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;
    const restore = () => {
      if (window.location.hash === `#${anchor}`) {
        setEnabled(true);
        section.scrollIntoView({ block: "start" });
        section.focus({ preventScroll: true });
      }
    };
    restore();
    window.addEventListener("hashchange", restore);
    const observer =
      typeof IntersectionObserver === "undefined"
        ? null
        : new IntersectionObserver(([entry]) => {
            if (!entry?.isIntersecting) return;
            setEnabled(true);
            observer?.disconnect();
          });
    if (observer) observer.observe(section);
    else setEnabled(true);
    return () => {
      observer?.disconnect();
      window.removeEventListener("hashchange", restore);
    };
  }, [anchor]);

  return (
    <section
      ref={sectionRef}
      tabIndex={-1}
      className="ep-section discussion-page"
      data-discussion-page={target}
      id={anchor}
      aria-labelledby={`${anchor}-title`}
    >
      <h2 id={`${anchor}-title`}>{title}のコメント</h2>
      {enabled && <DiscussionContent key={target} target={target} />}
    </section>
  );
}

function clearDiscussionHash(anchor: string) {
  if (window.location.hash !== `#${anchor}`) return;
  const url = new URL(window.location.href);
  url.hash = "";
  window.history.replaceState(window.history.state, "", url);
}

export function DiscussionDialog({
  target,
  title,
  anchor,
  returnTo,
  onClose,
}: {
  target: DiscussionTarget;
  title: string;
  anchor: string;
  returnTo?: string;
  /** restoreFocus is false when browser history (Back/Forward) closed it. */
  onClose: (restoreFocus?: boolean) => void;
}) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const releaseViewportRef = useRef<(() => void) | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const titleId = useId();

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const release = acquireViewportScrollLock({ freezeBody: true });
    try {
      dialog.showModal();
    } catch {
      release();
      onCloseRef.current();
      return;
    }
    const stopFollowingViewport = watchDiscussionViewport(dialog);
    releaseViewportRef.current = release;
    closeRef.current?.focus({ preventScroll: true });
    // The root and an episode page stay mounted across Back/Forward, which
    // would leave this dialog (and its frozen page offset) over the restored
    // page. History owns the destination: release the old offset first, keep
    // its hash, and return no focus to the departed opener.
    const stopHistory = router.history.subscribe(({ action }) => {
      if (action.type !== "BACK" && action.type !== "FORWARD" && action.type !== "GO") return;
      if (!dialog.open) return;
      const focused = document.activeElement;
      const hadFocus = focused instanceof Node && dialog.contains(focused);
      dialog.close();
      release();
      if (hadFocus && document.activeElement instanceof HTMLElement) document.activeElement.blur();
      onCloseRef.current(false);
    });
    return () => {
      stopHistory();
      stopFollowingViewport();
      if (dialog.open) dialog.close();
      releaseViewportRef.current = null;
      release();
    };
  }, [router]);

  const close = () => {
    dialogRef.current?.close();
    // The opener can take focus during onClose. Restore the page first.
    releaseViewportRef.current?.();
    clearDiscussionHash(anchor);
    onClose();
  };

  const onDialogKey = (event: KeyboardEvent<HTMLDialogElement>) => {
    // A portal is outside the viewer's native key listener, but React still
    // propagates events through the viewer's component tree.
    event.stopPropagation();
    if (event.key !== "Tab") return;
    // Tab while the IME is converting picks a candidate; it must not move focus.
    if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
    const controls = Array.from(
      event.currentTarget.querySelectorAll<HTMLElement>(
        "a[href], button:not(:disabled), textarea:not(:disabled), summary",
      ),
    ).filter((control) => control.getClientRects().length > 0 && !control.closest("[inert]"));
    if (!controls.length) return;
    const focused = document.activeElement;
    const active = controls.indexOf(focused as HTMLElement);
    let next =
      active < 0
        ? event.shiftKey
          ? controls.at(-1)
          : controls[0]
        : controls[(active + (event.shiftKey ? -1 : 1) + controls.length) % controls.length];
    // Focus inside the dialog on something that is not one of the controls
    // (a comment, which takes focus after an edit) moves on from where it
    // is, as the browser's own order would: the next control after it, or
    // the last one before it (wrapping round).
    if (active < 0 && focused && focused !== event.currentTarget && event.currentTarget.contains(focused)) {
      const after = controls.findIndex(
        (control) => focused.compareDocumentPosition(control) & Node.DOCUMENT_POSITION_FOLLOWING,
      );
      const at = after < 0 ? controls.length : after;
      next = event.shiftKey ? (controls[at - 1] ?? controls.at(-1)) : (controls[at] ?? controls[0]);
    }
    event.preventDefault();
    next?.focus();
  };

  return createPortal(
    <dialog
      ref={dialogRef}
      className="discussion-dialog"
      data-ciel-portal="off"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        close();
      }}
      onKeyDown={onDialogKey}
    >
      <header className="discussion-dialog-head">
        <h2 id={titleId}>{title}のコメント</h2>
        <button type="button" ref={closeRef} onClick={close}>
          閉じる
        </button>
      </header>
      <DiscussionContent key={target} target={target} anchor={anchor} returnTo={returnTo} />
    </dialog>,
    document.body,
  );
}

export function ImageDiscussion({
  target,
  title,
  anchor = discussionAnchor(target),
  returnTarget = true,
  returnTo,
  resume,
  placement,
}: {
  target: DiscussionTarget;
  title: string;
  anchor?: string;
  returnTarget?: boolean;
  returnTo?: string;
  resume?: () => void;
  placement: "cover" | "still" | "gallery-card" | "viewer";
}) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const showLabel = placement === "cover" || placement === "viewer";

  useEffect(() => {
    if (!returnTarget && !resume) return;
    let frame = 0;
    const restore = () => {
      window.cancelAnimationFrame(frame);
      if (!resume && (!returnTarget || window.location.hash !== `#${anchor}`)) return;
      // The gallery viewer opens its own native dialog in a parent effect first.
      frame = window.requestAnimationFrame(() => {
        if (!resume && !triggerRef.current?.closest("dialog")) {
          triggerRef.current?.scrollIntoView({ block: "center", behavior: "instant" });
        }
        setOpen(true);
        resume?.();
      });
    };
    const onHashChange = () => {
      if (window.location.hash !== `#${anchor}`) setOpen(false);
      restore();
    };
    restore();
    window.addEventListener("hashchange", onHashChange);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("hashchange", onHashChange);
    };
  }, [anchor, resume, returnTarget]);

  return (
    <>
      <button
        type="button"
        ref={triggerRef}
        className={`discussion-trigger discussion-trigger--${placement}`}
        aria-haspopup="dialog"
        data-discussion-labeled={showLabel ? "" : undefined}
        aria-label={`${title}のコメントを開く`}
        title={`${title}のコメントを開く`}
        onClick={() => setOpen(true)}
      >
        <span>
          <MessageCircle size={18} aria-hidden="true" />
          {showLabel && <strong className="discussion-trigger-label" aria-hidden="true">コメント</strong>}
        </span>
      </button>
      {open && (
        <DiscussionDialog
          target={target}
          title={title}
          anchor={anchor}
          returnTo={returnTo}
          onClose={(restoreFocus = true) => {
            setOpen(false);
            if (restoreFocus) triggerRef.current?.focus({ preventScroll: true });
          }}
        />
      )}
    </>
  );
}
