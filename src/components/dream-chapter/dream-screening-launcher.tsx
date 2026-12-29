import { useEffect, useLayoutEffect, useRef, useState, type ComponentType } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "@tanstack/react-router";
import type { DreamScreeningRoom } from "./dream-screening-room";
import { prepareScreeningStyle } from "./dream-screening-style";
import { readDreamDialogReturn } from "./dream-dialog-history";
import { keepRetriedImport } from "@/lib/chunk-retry.js";

type ScreeningRoom = typeof DreamScreeningRoom;
const loadScreeningRoom = keepRetriedImport(() => import("./dream-screening-room"));

/** Do not fetch the viewing room or its stylesheet before someone opens it. */
export function DreamScreeningLauncher({
  index,
  stageVisible,
  selecting,
  interrupted,
  onActiveChange,
  onSelection,
}: {
  index: number;
  stageVisible: boolean;
  selecting: boolean;
  interrupted: boolean;
  onActiveChange: (active: boolean) => void;
  onSelection: (index: number) => void;
}) {
  const router = useRouter();
  const [Room, setRoom] = useState<ScreeningRoom | null>(null);
  const [initialIndex, setInitialIndex] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const generation = useRef(0);
  const returning = useRef<ReturnType<typeof readDreamDialogReturn>>(null);
  const restoreFocus = useRef(false);
  const seenGallery = useRef(false);

  useEffect(() => {
    setHydrated(true);
    return () => {
      generation.current += 1;
    };
  }, []);

  useLayoutEffect(() => {
    if (!loading) {
      returning.current = null;
      seenGallery.current = false;
      // The pending button was disabled. Wait until it can receive focus again.
      if (restoreFocus.current && document.activeElement === document.body)
        triggerRef.current?.focus({ preventScroll: true });
      restoreFocus.current = false;
      return;
    }
    // The programme stays usable while the room downloads. A later choice
    // must not be covered by the old room or overwritten when it closes.
    const request = generation.current;
    const cancel = () => {
      if (request !== generation.current) return;
      generation.current += 1;
      setLoading(false);
      setInitialIndex(null);
      setFailed(false);
      onActiveChange(false);
    };
    // A slow download must not cover the next act after the visitor has
    // scrolled away. The first intersection report can lag the opening tap.
    if (interrupted || (seenGallery.current && !stageVisible)) {
      cancel();
      return;
    }
    seenGallery.current = stageVisible;
    // A choice made before Open may still be decoding. Wait for both the
    // chosen image and the room. A subsequent action cancels this visit.
    if (Room && !selecting) {
      setInitialIndex(index);
      setLoading(false);
      return;
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.isComposing || event.defaultPrevented) return;
      if (event.key === "Escape") {
        event.preventDefault();
        restoreFocus.current = true;
        cancel();
      } else if (event.key === "Tab") cancel();
    };
    const onAction = (event: Event) => {
      const target = event.target;
      if (!(target instanceof Element) || triggerRef.current?.contains(target)) return;
      if (
        target.closest('button, a[href], summary, input, select, textarea, dialog, [role="dialog"]')
      )
        cancel();
    };
    const events = new AbortController();
    const options = { capture: true, signal: events.signal };
    // The poster preloader sees an extra 80px on either side and its
    // first observation can arrive after the reader has already left.
    // While the room is pending only, let a real viewport exit cancel it.
    const stage = triggerRef.current?.closest(".dream-poster-stage");
    if (stage) {
      window.addEventListener("scroll", () => {
        const box = stage.getBoundingClientRect();
        if (box.height > 0 && (box.bottom <= 0 || box.top >= window.innerHeight)) cancel();
      }, { passive: true, signal: events.signal });
    }
    window.addEventListener("keydown", onKey, options);
    window.addEventListener("click", onAction, options);
    window.addEventListener("focusin", onAction, options);
    window.addEventListener("pagehide", cancel, options);
    const href = router.history.location.href;
    const stopHistory = router.history.subscribe(({ action, location }) => {
      // Only the previous dialog's own Back belongs to this opening.
      // Image changes can re-subscribe before the return has rendered.
      if ((action.type === "BACK" || action.type === "GO") && returning.current?.matches(location)) {
        returning.current = null;
        return;
      }
      if (action.type !== "REPLACE" || location.href !== href) cancel();
    });
    return () => {
      events.abort();
      stopHistory();
    };
  }, [Room, index, interrupted, loading, onActiveChange, router, selecting, stageVisible]);

  const open = async () => {
    const request = ++generation.current;
    const previousRoom = readDreamDialogReturn(router);
    returning.current = previousRoom?.matches(router.history.location) ? null : previousRoom;
    const hadFocus = document.activeElement === triggerRef.current;
    onActiveChange(true);
    seenGallery.current = stageVisible;
    setRoom(null);
    setLoading(true);
    setFailed(false);
    try {
      // Keep a recovered chunk for later visits, even if its original URL
      // remains failed in the browser's module map.
      const [module] = await Promise.all([
        loadScreeningRoom({ isCancelled: () => request !== generation.current }),
        prepareScreeningStyle(),
        previousRoom?.ready.then((returned) => {
          if (!returned) throw new Error("Screening room history return unavailable");
        }),
      ]);
      if (request !== generation.current) return;
      setRoom(() => module.DreamScreeningRoom);
    } catch {
      if (request !== generation.current) return;
      restoreFocus.current = hadFocus;
      setFailed(true);
      onActiveChange(false);
      setLoading(false);
    }
  };

  // ComponentType ensures JSX never treats the stored component as a state updater.
  const Viewer: ComponentType<Parameters<ScreeningRoom>[0]> | null = Room;
  return (
    <>
      <button
        ref={triggerRef}
        className="dream-screening-trigger"
        type="button"
        aria-haspopup="dialog"
        aria-busy={!hydrated || loading}
        disabled={!hydrated || loading}
        onKeyDown={(event) => {
          // The same Enter can still be held when Close returns focus here.
          if (event.key === "Enter" && event.repeat) event.preventDefault();
        }}
        onClick={() => void open()}
      >
        <span aria-hidden="true">⛶</span>
        {!hydrated || loading ? "映写室を準備中" : failed ? "映写室を再読み込み" : "映写室で見る"}
      </button>
      {failed ? (
        <span className="dream-screening-load-error" role="status">
          読み込めませんでした。もう一度お試しください。
        </span>
      ) : null}
      {Viewer && initialIndex != null
        ? createPortal(
            <Viewer
              initialIndex={initialIndex}
              trigger={triggerRef.current}
              onClose={(selected) => {
                setInitialIndex(null);
                onSelection(selected);
                onActiveChange(false);
              }}
            />,
            document.body,
          )
        : null}
    </>
  );
}
