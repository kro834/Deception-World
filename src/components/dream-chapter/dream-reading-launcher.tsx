import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "@tanstack/react-router";
import { keepRetriedImport } from "@/lib/chunk-retry.js";
import type { DreamReadingRoom } from "./dream-reading-room";
import type { DreamPersonTarget, DreamRoomPosition } from "./dream-reading-room";
import { readDreamDialogReturn } from "./dream-dialog-history";
import { prepareReadingStyle } from "./dream-reading-style";

const loadReadingRoom = keepRetriedImport(() => import("./dream-reading-room"));

/** The room and its styles are fetched only after explicit entry. */
export function DreamReadingLauncher() {
  const router = useRouter();
  const [Room, setRoom] = useState<typeof DreamReadingRoom | null>(null);
  const [open, setOpen] = useState(false);
  const [personTarget, setPersonTarget] = useState<DreamPersonTarget | null>(null);
  const [pending, setPending] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const roomPosition = useRef<DreamRoomPosition | null>(null);
  const generation = useRef(0);
  const returning = useRef<ReturnType<typeof readDreamDialogReturn>>(null);
  const restoreFocus = useRef<HTMLButtonElement | null>(null);
  const busy = pending !== null;
  useEffect(() => {
    setReady(true);
    return () => {
      generation.current += 1;
    };
  }, []);

  useLayoutEffect(() => {
    if (pending === null) {
      if (document.activeElement === document.body && restoreFocus.current?.isConnected)
        restoreFocus.current.focus({ preventScroll: true });
      restoreFocus.current = null;
      return;
    }

    // The story stays interactive during the download. A new reading action
    // can supersede the request before it is safe to show the modal.
    const cancel = () => {
      if (pending !== generation.current) return;
      generation.current += 1;
      setPending(null);
      setOpen(false);
      setFailed(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.isComposing || event.defaultPrevented) return;
      if (event.key === "Escape") {
        event.preventDefault();
        restoreFocus.current = opener.current;
        cancel();
      } else if (event.key === "Tab") cancel();
    };
    const onAction = (event: Event) => {
      const target = event.target;
      if (!(target instanceof Element) || opener.current?.contains(target)) return;
      if (
        target.closest('button, a[href], summary, input, select, textarea, dialog, [role="dialog"]')
      )
        cancel();
    };
    const events = new AbortController();
    const options = { capture: true, signal: events.signal };
    const hash = window.location.hash;
    // Keep small adjustments, but don't cover a reader who has scrolled
    // past the button that requested the room (including a quote opener).
    const source = opener.current;
    if (source) {
      const visible = () => {
        const box = source.getBoundingClientRect();
        return box.bottom > 0 && box.top < window.innerHeight;
      };
      if (visible()) {
        window.addEventListener("scroll", () => {
          if (!visible()) cancel();
        }, { passive: true, signal: events.signal });
      }
    }
    window.addEventListener("keydown", onKey, options);
    window.addEventListener("click", onAction, options);
    window.addEventListener("focusin", onAction, options);
    window.addEventListener("pagehide", cancel, options);
    window.addEventListener(
      "hashchange",
      () => {
        if (window.location.hash !== hash) cancel();
      },
      options,
    );
    const href = router.history.location.href;
    let previousRoom = returning.current;
    const stopHistory = router.history.subscribe(({ action, location }) => {
      if ((action.type === "BACK" || action.type === "GO") && previousRoom?.matches(location)) {
        previousRoom = null;
        return;
      }
      if (action.type !== "REPLACE" || location.href !== href) cancel();
    });
    return () => {
      events.abort();
      stopHistory();
    };
  }, [pending, router]);

  const enter = useCallback(async (target: DreamPersonTarget | null = null, source = trigger.current) => {
    opener.current = source;
    setPersonTarget(target);
    const request = ++generation.current;
    const previousRoom = readDreamDialogReturn(router);
    returning.current = previousRoom;
    const hadFocus = document.activeElement === source;
    setPending(request);
    setFailed(false);
    try {
      const [module] = await Promise.all([
        loadReadingRoom({ isCancelled: () => request !== generation.current }),
        prepareReadingStyle(),
        previousRoom?.ready.then((returned) => {
          if (!returned) throw new Error("Reading room history return unavailable");
        }),
      ]);
      if (request !== generation.current) return;
      setRoom(() => module.DreamReadingRoom);
      setOpen(true);
      setPending(null);
    } catch {
      if (request !== generation.current) return;
      generation.current += 1;
      if (hadFocus) restoreFocus.current = source;
      setFailed(true);
      setPending(null);
    }
  }, [router]);
  useEffect(() => {
    const jump = (event: Event) => {
      const target = (event as CustomEvent<DreamPersonTarget>).detail;
      if (target?.id !== "ciel" || target.paragraphId !== "dream-person-ciel-section-2-paragraph-1")
        return;
      void enter(
        target,
        event.target instanceof HTMLButtonElement ? event.target : trigger.current,
      );
    };
    window.addEventListener("dream-research-open-source", jump);
    return () => {
      window.removeEventListener("dream-research-open-source", jump);
    };
  }, [enter]);
  return (
    <div className="dream-reading-entry" id="dream-reading-room-entry" data-dream-reveal>
      <div>
        <h3>物語だけに、灯りを。</h3>
      </div>
      {/* Join chapter navigation's native Back/Forward focus restoration. */}
      <a className="dream-reading-start dream-reader-related" href="#dream-case-0">
        はじめから読む <span aria-hidden="true">↓</span>
      </a>
      <button
        ref={trigger}
        type="button"
        aria-haspopup="dialog"
        disabled={!ready || busy}
        aria-busy={busy}
        onClick={() => void enter()}
      >
        {busy ? "読書室を準備中" : failed ? "読書室を再読み込み" : "読書室を開く"}
        <span aria-hidden="true"> ↗</span>
      </button>
      {failed ? (
        <p role="status">読み込めませんでした。通常のあらすじは引き続き読めます。</p>
      ) : null}
      {open && Room
        ? createPortal(
            <Room
              trigger={opener.current}
              onClose={(position) => {
                if (position) roomPosition.current = position;
                setOpen(false);
              }}
              personTarget={personTarget}
              resume={roomPosition.current}
            />,
            document.body,
          )
        : null}
    </div>
  );
}
