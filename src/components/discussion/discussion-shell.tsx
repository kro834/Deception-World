import { MessageCircle } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState, type ComponentProps, type CSSProperties, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "@tanstack/react-router";
import { importWithRetry } from "@/lib/chunk-retry.js";
import type { DiscussionTarget } from "@/lib/discussion/contract";
import { pageGround } from "@/lib/page-grounds";
import { acquireViewportScrollLock } from "@/lib/viewport-scroll-lock";
import { clearDiscussionHash, discussionAnchor, retireEpisodePictureReturn } from "./discussion-anchor";
import { watchDiscussionViewport } from "./discussion-viewport";

const loadThread = () => import("./discussion");
const loadAccount = () => import("@/lib/auth/client");
type Thread = typeof import("./discussion").DiscussionContent;
type Account = ComponentProps<Thread>["account"];
type ThreadParts = { Content: Thread; account: Account };

// WebKit remembers failed dependency URLs. Retry each module independently
// and keep only the validated code, never a session, response or draft.
let available: ThreadParts | null = null;
async function threadParts(isCancelled: () => boolean) {
  if (available) return available;
  const options = { attempts: 2, base: import.meta.url, isCancelled };
  const [editor, account] = await Promise.all([
    importWithRetry(loadThread, options),
    importWithRetry(loadAccount, options),
  ]);
  if (typeof editor?.DiscussionContent !== "function" ||
      typeof account?.authClient?.useSession !== "function" ||
      typeof account.getBearerToken !== "function" || typeof account.authEnabled !== "boolean")
    throw new Error("Discussion unavailable");
  return available ??= { Content: editor.DiscussionContent, account };
}

// The anchors, focus trap and close button must work while the comment form
// and its account client are still in flight, even if the connection drops.
function DeferredThread(props: Omit<ComponentProps<Thread>, "account">) {
  const [parts, setParts] = useState(available);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (parts) return;
    let active = true;
    void threadParts(() => !active)
      .then((loaded) => {
        if (active) setParts(loaded);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [attempt, parts]);

  const retry = () => {
    setFailed(false);
    setAttempt((current) => current + 1);
  };
  useEffect(() => {
    if (!failed) return;
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [failed]);

  if (parts) return <parts.Content {...props} account={parts.account} />;
  return (
    <div className="discussion-content" aria-busy={!failed}>
      {failed ? (
        <p role="alert">
          通信に失敗しました。{" "}
          <button type="button" onClick={retry}>
            再読み込み
          </button>
        </p>
      ) : (
        <p className="discussion-status" role="status">コメントを読み込んでいます…</p>
      )}
    </div>
  );
}

// These two set their comments inside their own <main>. Under every other page
// the site's footer around this block names the ground the page ends on.
const OWN_GROUND: Partial<Record<DiscussionTarget, string>> = {
  "page:gallery": "/gallery",
  "page:world-ep-06": "/world/ep/06",
};

export function PageDiscussion({ target, title }: { target: DiscussionTarget; title: string }) {
  const [enabled, setEnabled] = useState(false);
  const sectionRef = useRef<HTMLElement>(null);
  const anchor = discussionAnchor(target);
  const page = OWN_GROUND[target];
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
      style={page ? ({ "--pk-end": pageGround(page).end } as CSSProperties) : undefined}
    >
      <h2 id={`${anchor}-title`}>{title}のコメント</h2>
      {enabled && <DeferredThread key={target} target={target} />}
    </section>
  );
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
    clearDiscussionHash(anchor, window);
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
      <DeferredThread key={target} target={target} anchor={anchor} returnTo={returnTo} />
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
        onClick={() => {
          if (placement === "cover" || placement === "still") retireEpisodePictureReturn(window);
          setOpen(true);
        }}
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
