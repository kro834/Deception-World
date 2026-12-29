import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type TouchEvent,
} from "react";
import { useRouter } from "@tanstack/react-router";
import { DREAM_POSTERS } from "./dream-chapter-data";
import { isDreamMotionLimited } from "@/lib/dream-motion";
import { createReadyPosterLoader } from "@/lib/ready-poster-loader";
import { useImageRecovery } from "@/lib/image-recovery";
import { dreamScreeningTab, posterImage, preparePosterImage } from "@/lib/thumbnail-images";
import { acquireViewportScrollLock } from "@/lib/viewport-scroll-lock.js";
import { createScreeningSelection } from "./dream-screening-selection.js";
import { claimDreamDialogEntry } from "./dream-dialog-history";

type DreamScreeningRoomProps = {
  initialIndex: number;
  trigger: HTMLButtonElement | null;
  onClose: (index: number) => void;
};

const wrapPoster = (index: number) =>
  ((index % DREAM_POSTERS.length) + DREAM_POSTERS.length) % DREAM_POSTERS.length;

function centerFrame(strip: HTMLElement, frame: HTMLElement, behavior: ScrollBehavior) {
  // The strip can be inset from the dialog (including the phone safe area).
  const bounds = frame.getBoundingClientRect();
  const offset = bounds.left - strip.getBoundingClientRect().left;
  strip.scrollTo({
    left: strip.scrollLeft + offset - (strip.clientWidth - bounds.width) / 2,
    behavior,
  });
}

function focusControl(control: HTMLElement | null | undefined) {
  if (!control) return;
  control.focus({ preventScroll: true });
  const strip = control.closest<HTMLElement>(".dream-screening-filmstrip");
  if (strip) centerFrame(strip, control, "instant");
}

/** The poster console's explicit, full-picture viewing room. */
export function DreamScreeningRoom({ initialIndex, trigger, onClose }: DreamScreeningRoomProps) {
  const router = useRouter();
  const firstIndex = wrapPoster(initialIndex);
  const [index, setIndex] = useState(firstIndex);
  const [requestedIndex, setRequestedIndex] = useState<number | null>(firstIndex);
  const [failedIndex, setFailedIndex] = useState<number | null>(null);
  const [imageReady, setImageReady] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const [ambience, setAmbience] = useState<"theatre" | "darkroom">("theatre");
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const zoomRef = useRef<HTMLButtonElement>(null);
  const zoomReturnFocusRef = useRef<HTMLElement | null>(null);
  const imageViewportRef = useRef<HTMLDivElement>(null);
  const filmstripRef = useRef<HTMLDivElement>(null);
  const loaderRef = useRef<ReturnType<typeof createReadyPosterLoader> | null>(null);
  const selectionRef = useRef<ReturnType<typeof createScreeningSelection> | null>(null);
  const currentIndexRef = useRef(firstIndex);
  const pendingIndexRef = useRef<number | null>(null);
  const onCloseRef = useRef(onClose);
  const closingRef = useRef(false);
  const swipeRef = useRef<{
    id: number;
    startX: number;
    startY: number;
    blocked: boolean;
  } | null>(null);
  onCloseRef.current = onClose;

  // Full pictures already have their own explicit retry and decode gate.
  useImageRecovery(filmstripRef);

  if (!selectionRef.current) {
    selectionRef.current = createScreeningSelection(
      (next: number) => {
        loaderRef.current ??= createReadyPosterLoader(preparePosterImage);
        return loaderRef.current.load(DREAM_POSTERS[next].src, "high");
      },
      (next: number) => {
        currentIndexRef.current = next;
        setIndex(next);
        setImageReady(true);
        setZoomed(false);
        imageViewportRef.current?.scrollTo({ top: 0, left: 0, behavior: "instant" });
      },
      (state: "loading" | "ready" | "error", next: number) => {
        pendingIndexRef.current = state === "loading" ? next : null;
        setRequestedIndex(pendingIndexRef.current);
        setFailedIndex(state === "error" ? next : null);
      },
      DREAM_POSTERS.length,
    );
  }

  const close = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    onCloseRef.current(currentIndexRef.current);
  }, []);

  const cancelSelection = useCallback(() => {
    selectionRef.current?.invalidate();
    loaderRef.current?.dispose();
    loaderRef.current = null;
  }, []);

  // A request for the currently shown picture is still a new choice. It must
  // supersede any pending request for a different picture (or retry the first).
  const select = useCallback(
    (next: number) => {
      const target = wrapPoster(next);
      const pending = pendingIndexRef.current;
      if (pending != null && pending !== target) cancelSelection();
      void selectionRef.current?.select(target);
    },
    [cancelSelection],
  );
  const focusFrame = (next: number) =>
    focusControl(
      filmstripRef.current?.querySelector<HTMLElement>(`[data-poster-index="${wrapPoster(next)}"]`),
    );
  const step = (delta: number, source?: HTMLElement) => {
    // Enter retries a failed thumbnail. Arrows can still move past it.
    const from =
      failedIndex != null && source?.dataset.posterIndex === String(failedIndex)
        ? failedIndex
        : currentIndexRef.current;
    const next = (pendingIndexRef.current ?? from) + delta;
    if (source) focusFrame(next);
    select(next);
  };

  const handleTouchStart = (event: TouchEvent<HTMLDivElement>) => {
    if (zoomed || event.touches.length !== 1) {
      swipeRef.current = null;
      return;
    }
    const touch = event.touches[0];
    swipeRef.current = {
      id: touch.identifier,
      startX: touch.clientX,
      startY: touch.clientY,
      blocked: false,
    };
  };

  const handleTouchMove = (event: TouchEvent<HTMLDivElement>) => {
    const state = swipeRef.current;
    if (!state || zoomed || event.touches.length !== 1) {
      swipeRef.current = null;
      return;
    }
    const touch = event.touches[0];
    if (touch.identifier !== state.id) return;
    const dx = touch.clientX - state.startX;
    const dy = touch.clientY - state.startY;
    if (Math.abs(dy) > 28 && Math.abs(dy) > Math.abs(dx)) {
      state.blocked = true;
    }
  };

  const handleTouchEnd = (event: TouchEvent<HTMLDivElement>) => {
    const state = swipeRef.current;
    swipeRef.current = null;
    if (!state || state.blocked || zoomed) return;
    const touch = Array.from(event.changedTouches).find((item) => item.identifier === state.id);
    if (!touch) return;
    const dx = touch.clientX - state.startX;
    const dy = touch.clientY - state.startY;
    if (Math.abs(dx) >= 44 && Math.abs(dx) > Math.abs(dy) * 1.25) {
      step(dx < 0 ? 1 : -1);
    }
  };

  const handleTouchCancel = () => {
    swipeRef.current = null;
  };

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const root = document.documentElement;
    const oldDialogFlag = root.dataset.dreamDialogOpen;
    const oldMinHeight = root.style.minHeight;
    const oldPriority = root.style.getPropertyPriority("min-height");
    const { innerWidth, innerHeight } = window;
    // showModal's native autofocus may scroll the document. Capture the
    // departure position before it (and before any style-affecting flag).
    const pageHeight = root.scrollHeight;
    // Back closes only the room (owner, 2026-12-12); claimed before the lock.
    const releaseEntry = claimDreamDialogEntry(router, trigger);
    const releaseScroll = acquireViewportScrollLock({ freezeBody: true });
    // A reload or a different document can save the page on pagehide before
    // our listener runs. Keep the scroll range while the body is fixed.
    root.style.minHeight = `${pageHeight}px`;
    root.dataset.dreamDialogOpen = "true";
    dialog.showModal();
    let released = false;
    const releaseViewport = () => {
      if (released) return;
      released = true;
      if (dialog.open) dialog.close();
      root.style.setProperty("min-height", oldMinHeight, oldPriority);
      releaseScroll();
      if (oldDialogFlag === undefined) delete root.dataset.dreamDialogOpen;
      else root.dataset.dreamDialogOpen = oldDialogFlag;
    };
    closeRef.current?.focus({ preventScroll: true });
    // The initial picture gets the same decoded-image and retry guarantee as
    // every later choice. Until ready, the stage shows an explicit placeholder.
    void selectionRef.current?.select(firstIndex);
    let historyDismissed = false;
    const dismissForNavigation = () => {
      historyDismissed = true;
      releaseViewport();
      close();
    };
    // The router snapshots scrollY at onBeforeLoad. Restore the real offset
    // first, including when two different history entries share a fragment.
    const stopHistory = router.subscribe("onBeforeNavigate", ({ fromLocation, toLocation }) => {
      if (
        fromLocation &&
        (fromLocation.href !== toLocation.href ||
          fromLocation.state.__TSR_key !== toLocation.state.__TSR_key)
      )
        dismissForNavigation();
    });
    window.addEventListener("pagehide", dismissForNavigation, true);
    return () => {
      stopHistory();
      window.removeEventListener("pagehide", dismissForNavigation, true);
      cancelSelection();
      releaseViewport();
      releaseEntry();
      if (closingRef.current && !historyDismissed && trigger?.isConnected) {
        // Preserve the exact departure offset unless reflow after a rotation
        // left the opener outside the usable area beneath the fixed act bar.
        if (innerWidth !== window.innerWidth || innerHeight !== window.innerHeight) {
          const bounds = trigger.getBoundingClientRect();
          const navBottom =
            document.querySelector(".dream-chapter-nav")?.getBoundingClientRect().bottom ?? 0;
          if (bounds.top < navBottom || bounds.bottom > window.innerHeight) {
            window.scrollBy({
              top: bounds.top - (navBottom + window.innerHeight - bounds.height) / 2,
              behavior: "instant",
            });
          }
        }
        trigger.focus({ preventScroll: true });
      }
    };
  }, [cancelSelection, close, firstIndex, router, trigger]);

  useEffect(() => {
    const filmstrip = filmstripRef.current;
    const active = filmstrip?.querySelector<HTMLElement>(`[data-poster-index="${index}"]`);
    if (!filmstrip || !active) return;
    // A delayed decode must not scroll a newer Tab destination out of sight.
    const focused = document.activeElement;
    if (filmstrip.contains(focused) && focused !== active) return;
    const still =
      window.matchMedia("(prefers-reduced-motion: reduce)").matches || isDreamMotionLimited();
    centerFrame(filmstrip, active, still ? "instant" : "smooth");
  }, [index]);

  useLayoutEffect(() => {
    const viewport = imageViewportRef.current;
    if (zoomed && viewport) {
      // At 100%, the offset from the artwork centre is in CSS pixels. A
      // rotation can clamp scrollLeft before ResizeObserver runs, so keep
      // the last inspected point and apply it to the new scroll range.
      let centreX = 0;
      let centreY = 0;
      let panX = 0;
      let panY = 0;
      let lastLeft = viewport.scrollLeft;
      let lastTop = viewport.scrollTop;
      const syncView = () => {
        const x = (viewport.scrollWidth - viewport.clientWidth) / 2;
        const y = (viewport.scrollHeight - viewport.clientHeight) / 2;
        const { scrollLeft, scrollTop } = viewport;
        const resizedX = x !== centreX;
        const resizedY = y !== centreY;
        // An automatic clamp is only temporary. Record a new inspection
        // point on an axis when it scrolls within the same range.
        if (!resizedX && scrollLeft !== lastLeft) panX = scrollLeft - x;
        if (!resizedY && scrollTop !== lastTop) panY = scrollTop - y;
        if (resizedX || resizedY) {
          centreX = x;
          centreY = y;
          viewport.scrollTo({
            left: resizedX ? x + panX : scrollLeft,
            top: resizedY ? y + panY : scrollTop,
            behavior: "instant",
          });
        }
        lastLeft = viewport.scrollLeft;
        lastTop = viewport.scrollTop;
      };
      syncView();
      viewport.focus({ preventScroll: true });
      viewport.addEventListener("scroll", syncView, { passive: true });
      const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(syncView);
      if (resize) resize.observe(viewport);
      else window.addEventListener("resize", syncView);
      return () => {
        viewport.removeEventListener("scroll", syncView);
        if (resize) resize.disconnect();
        else window.removeEventListener("resize", syncView);
      };
    } else if (document.activeElement === viewport) {
      const previous = zoomReturnFocusRef.current;
      focusControl(previous?.isConnected ? previous : zoomRef.current);
    }
  }, [zoomed]);

  const toggleZoom = () => {
    if (!imageReady) return;
    if (!zoomed) {
      // Zoom inspects the visible poster. A previously requested picture
      // must not interrupt that inspection when it finishes decoding.
      if (pendingIndexRef.current != null) {
        cancelSelection();
        pendingIndexRef.current = null;
        setRequestedIndex(null);
      }
      const active = document.activeElement;
      zoomReturnFocusRef.current =
        active instanceof HTMLButtonElement && dialogRef.current?.contains(active)
          ? active
          : zoomRef.current;
    }
    setZoomed((value) => !value);
    imageViewportRef.current?.scrollTo({ top: 0, left: 0, behavior: "instant" });
  };

  const handleKeys = (event: KeyboardEvent<HTMLDialogElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    // Enter can follow focus from the launcher to Close. Only the step
    // buttons should keep activating while it is held.
    if (
      event.key === "Enter" &&
      event.repeat &&
      event.target instanceof HTMLButtonElement &&
      !event.target.classList.contains("dream-screening-arrow")
    ) {
      event.preventDefault();
      return;
    }
    if (event.key === "Tab") {
      // WebKit can skip native buttons according to the system's keyboard
      // preference. Keep every viewing control reachable within this modal.
      const controls = Array.from(
        event.currentTarget.querySelectorAll<HTMLElement>("button:not(:disabled), [tabindex='0']"),
      ).filter((control) => control.getClientRects().length > 0);
      if (!controls.length) return;
      event.preventDefault();
      const current = controls.indexOf(document.activeElement as HTMLElement);
      const nextIndex =
        current < 0
          ? event.shiftKey
            ? controls.length - 1
            : 0
          : current + (event.shiftKey ? -1 : 1);
      focusControl(controls[(nextIndex + controls.length) % controls.length]);
      return;
    }
    if ((event.key === "z" || event.key === "Z") && imageReady) {
      event.preventDefault();
      if (!event.repeat) toggleZoom();
      return;
    }
    if (zoomed) {
      const viewport = imageViewportRef.current;
      if (event.target !== viewport || !event.key.startsWith("Arrow")) return;
      // Keep keyboard inspection inside the image, including at its edges;
      // native arrow scrolling is not consistently available in WebKit dialogs.
      event.preventDefault();
      viewport?.scrollBy({
        left: event.key === "ArrowRight" ? 80 : event.key === "ArrowLeft" ? -80 : 0,
        top: event.key === "ArrowDown" ? 80 : event.key === "ArrowUp" ? -80 : 0,
        behavior: "instant",
      });
      return;
    }
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      // Keep Enter on the requested frame, including when retry disappears.
      // Other controls (e.g. Close) keep their normal keyboard focus.
      const source =
        event.target instanceof HTMLElement &&
        event.target.matches("[data-poster-index], .dream-screening-retry")
          ? event.target
          : undefined;
      step(event.key === "ArrowRight" ? 1 : -1, source);
    }
  };

  const poster = DREAM_POSTERS[index];
  return (
    <dialog
      ref={dialogRef}
      className="dream-screening-dialog"
      data-ambience={ambience}
      aria-label="ドリームチャプター 映写室"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onKeyDown={handleKeys}
      onTouchStartCapture={(event) => {
        // A second finger can start outside the picture, e.g. on the header.
        if (event.touches.length > 1) handleTouchCancel();
      }}
    >
      <div className="dream-screening-shell">
        <header className="dream-screening-header">
          <div className="dream-screening-title">
            <h2>映写室</h2>
          </div>
          {/* The reel bar shows the place in the reel; the figures are for assistive tech. */}
          <span className="dream-screening-count">
            <span className="dream-visually-hidden" aria-live="polite">
              {String(index + 1).padStart(2, "0")} / {String(DREAM_POSTERS.length).padStart(2, "0")}
            </span>
            <i className="dream-screening-reel-bar" aria-hidden="true">
              <b style={{ width: `${((index + 1) / DREAM_POSTERS.length) * 100}%` }} />
            </i>
          </span>
          <button
            ref={closeRef}
            type="button"
            className="dream-screening-close"
            onClick={close}
            aria-label="映写室を閉じる"
          >
            <span aria-hidden="true">×</span>
            <span>閉じる</span>
          </button>
        </header>

        <div className="dream-screening-stage" data-zoomed={zoomed ? "true" : undefined}>
          <button
            type="button"
            className="dream-screening-arrow"
            aria-label="前のポスター"
            disabled={zoomed}
            onClick={() => step(-1)}
          >
            <span aria-hidden="true">←</span>
          </button>
          <div
            ref={imageViewportRef}
            className={`dream-screening-picture${zoomed ? " is-zoomed" : ""}`}
            tabIndex={zoomed ? 0 : -1}
            role={zoomed ? "region" : undefined}
            aria-label={zoomed ? "拡大ポスター" : undefined}
            aria-description={
              zoomed ? "矢印キーやスクロールで画像を移動し、Zキーで全体表示に戻ります。" : undefined
            }
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            onTouchCancel={handleTouchCancel}
          >
            {imageReady ? (
              <img
                key={poster.src}
                src={poster.src}
                {...posterImage(poster.src)}
                width={poster.width}
                height={poster.height}
                alt={poster.alt}
                decoding="async"
                draggable={false}
              />
            ) : (
              <p className="dream-screening-placeholder">
                {failedIndex != null ? "画像を読み込めませんでした" : "画像を読み込み中"}
              </p>
            )}
          </div>
          <button
            type="button"
            className="dream-screening-arrow"
            aria-label="次のポスター"
            disabled={zoomed}
            onClick={() => step(1)}
          >
            <span aria-hidden="true">→</span>
          </button>
        </div>

        <div className="dream-screening-controls">
          <p className="dream-screening-caption" aria-live="polite">
            <span>{poster.alt}</span>
          </p>
          <div className="dream-screening-actions">
            {/* One switch, one name: pressed, the house lights go down. */}
            <button
              type="button"
              className="dream-screening-ambience"
              aria-pressed={ambience === "darkroom"}
              onClick={() =>
                setAmbience((current) => (current === "theatre" ? "darkroom" : "theatre"))
              }
            >
              暗室
            </button>
            <button
              ref={zoomRef}
              type="button"
              className="dream-screening-zoom"
              aria-pressed={zoomed}
              aria-keyshortcuts="Z"
              title="Zキーで拡大と全体表示を切り替えます。拡大中は矢印キーで画像を移動できます。"
              disabled={!imageReady}
              onClick={toggleZoom}
            >
              {zoomed ? "全体表示" : "100% / 拡大"}
            </button>
          </div>
        </div>
        <div className="dream-screening-message">
          <p className="dream-screening-status" role="status" aria-live="polite">
            {requestedIndex != null
              ? `其ノ${requestedIndex + 1}を読み込み中`
              : failedIndex != null
                ? "画像を読み込めませんでした。再試行できます。"
                : ""}
          </p>
          {failedIndex != null ? (
            <button
              type="button"
              className="dream-screening-retry"
              onClick={(event) => {
                // This button gives way to the loading note: keyboard focus
                // continues on the picture's own entry in the list.
                if (document.activeElement === event.currentTarget) focusFrame(failedIndex);
                select(failedIndex);
              }}
            >
              再試行
            </button>
          ) : null}
        </div>
        <div
          ref={filmstripRef}
          className="dream-screening-filmstrip"
          role="group"
          aria-label="ポスター一覧"
        >
          {DREAM_POSTERS.map((item, itemIndex) => (
            <button
              key={item.src}
              type="button"
              data-poster-index={itemIndex}
              aria-label={`${itemIndex + 1}番: ${item.alt}`}
              aria-current={index === itemIndex ? "true" : undefined}
              onClick={() => select(itemIndex)}
            >
              <img
                {...dreamScreeningTab(itemIndex, item.width / item.height)}
                alt=""
                loading="lazy"
                decoding="async"
              />
            </button>
          ))}
        </div>
      </div>
    </dialog>
  );
}
