import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { GalleryCollectionArtwork } from "./gallery-community-client";
import {
  galleryImagePresentation,
  galleryImageThumbnailVisible,
  type GalleryImageLoadStatus,
} from "./gallery-image-state";
import {
  galleryImagePanPosition,
  galleryImageResizePosition,
  galleryImageRetrySource,
  gallerySwipeStep,
  type GalleryImageViewport,
} from "./gallery-viewer-state";

import { GALLERY_DETAIL } from "./gallery-detail-assets";
import { GalleryDetailTiles } from "./gallery-detail-tiles";
import { attachGalleryViewerImage } from "./gallery-viewer-image-owner";
import {
  galleryCommunityFitSource,
  galleryFitSizes,
  galleryZoomSource,
  galleryNativeIsReady,
  rememberGalleryNativeLoad,
} from "./gallery-image-delivery";

function readViewport(viewport: HTMLDivElement): GalleryImageViewport {
  return {
    width: viewport.clientWidth,
    height: viewport.clientHeight,
    scrollWidth: viewport.scrollWidth,
    scrollHeight: viewport.scrollHeight,
    left: viewport.scrollLeft,
    top: viewport.scrollTop,
  };
}

/** Remounted per artwork: stale loads and zoom state cannot leak into the next work. */
export function GalleryViewerImage({
  work,
  navigationDisabled,
  onMove,
  onRefreshSignedSource,
}: {
  work: GalleryCollectionArtwork;
  navigationDisabled: boolean;
  onMove: (step: number) => void;
  onRefreshSignedSource?: () => Promise<boolean> | undefined;
}) {
  const [fullStatus, setFullStatus] = useState<GalleryImageLoadStatus>("loading");
  const [mediumStatus, setMediumStatus] = useState<GalleryImageLoadStatus>("loading");
  const [thumbnailReady, setThumbnailReady] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [mediumAttempt, setMediumAttempt] = useState(0);
  const [zoomed, setZoomed] = useState(false);
  const [fittedKey, setFittedKey] = useState<string>();
  const [pixelRatio, setPixelRatio] = useState(1);
  const [fitWidth, setFitWidth] = useState<number | null>(null);
  const [detailViewport, setDetailViewport] = useState<GalleryImageViewport | null>(null);
  const [nativeReady, setNativeReady] = useState(() => galleryNativeIsReady(work.full));
  const [detailFull, setDetailFull] = useState(false);
  const [failedCommunityFits, setFailedCommunityFits] = useState<string[]>([]);
  const [previousCommunityFit, setPreviousCommunityFit] = useState<string>();
  const [loadedCommunityFit, setLoadedCommunityFit] = useState<string>();
  const isCommunity = work.category === "community";
  const fitSourceRef = useRef(work.medium);
  const fittedCommunitySource = isCommunity
    ? galleryCommunityFitSource(work, fitWidth, pixelRatio, failedCommunityFits, previousCommunityFit)
    : work.medium;
  if (isCommunity && !zoomed && fittedCommunitySource !== previousCommunityFit)
    setPreviousCommunityFit(fittedCommunitySource);
  const useFullDetail = useCallback(() => setDetailFull(true), []);
  const zoomSource =
    isCommunity || nativeReady
      ? work.full
      : galleryZoomSource(work, fitWidth ?? work.width, pixelRatio);
  const tiled =
    work.id === GALLERY_DETAIL.id && zoomSource === work.full && !nativeReady && !detailFull;
  const imageRef = useRef<HTMLImageElement>(null);
  const mediumRef = useRef<HTMLImageElement>(null);
  const ownImage = useCallback(
    (image: HTMLImageElement | null) => attachGalleryViewerImage(image, imageRef),
    [],
  );
  const ownMedium = useCallback(
    (image: HTMLImageElement | null) => attachGalleryViewerImage(image, mediumRef),
    [],
  );
  const zoomRef = useRef<HTMLButtonElement>(null);
  const retryRef = useRef<HTMLButtonElement>(null);
  const retryFocusRef = useRef(false);
  const refreshedAfterFailureRef = useRef(false);
  const viewportRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const viewingPositionRef = useRef<GalleryImageViewport | null>(null);
  const wasZoomedRef = useRef(false);
  const touchRef = useRef<{ id: number; x: number; y: number; at: number } | null>(null);
  useEffect(() => {
    if (zoomed || navigationDisabled) return;
    // A second finger or a trackpad click can land outside the viewport.
    // Capture runs before a new primary touch starts its own swipe.
    const cancel = () => { touchRef.current = null; };
    window.addEventListener("pointerdown", cancel, { capture: true, passive: true });
    window.addEventListener("blur", cancel);
    return () => {
      window.removeEventListener("pointerdown", cancel, { capture: true });
      window.removeEventListener("blur", cancel);
      cancel();
    };
  }, [zoomed, navigationDisabled]);
  const fallbackSource = fittedCommunitySource ?? work.full;
  const hasSeparateMedium = isCommunity
    ? zoomed && fallbackSource !== work.full
    : fallbackSource !== work.full;
  // Zoom is only enabled after the fitted candidate loaded. Reuse its exact URL
  // while detail loads; reserve the standard image for actual failure/retry.
  const holdFittedFrame =
    zoomed && fittedKey !== undefined && attempt === 0 &&
    (fullStatus === "loading" ||
      (hasSeparateMedium && fullStatus === "error" && mediumStatus === "loading"));
  const { showingMedium, waitingForMedium, imageUnavailable, busy, canZoom } =
    galleryImagePresentation(
      fullStatus,
      holdFittedFrame && fullStatus === "loading" ? "ready" : mediumStatus,
      hasSeparateMedium,
    );
  const showThumbnail =
    (!isCommunity ||
      (fittedCommunitySource && !failedCommunityFits.includes(work.preview))) &&
    galleryImageThumbnailVisible(
      fullStatus,
      mediumStatus,
      zoomed,
      work.preview,
      fittedCommunitySource ?? work.full,
    );
  const zoomTarget = tiled ? fitSourceRef.current : zoomSource;
  const activeSource = zoomed ? zoomTarget : (fittedCommunitySource ?? work.full);
  const source = fitWidth ? galleryImageRetrySource(activeSource, attempt) : undefined;
  const primaryKey = source && `${zoomed && fittedKey ? "detail" : "primary"}:${source}`;
  const responsiveSources = (work.fullSrcSet ?? work.srcSet)
    .split(",")
    .filter(Boolean)
    .map((candidate) => {
      const [path, descriptor] = candidate.trim().split(/\s+/);
      return `${galleryImageRetrySource(path, attempt)} ${descriptor}`;
    })
    .join(", ");
  // A signature rotation need not discard a decoded picture. Only a failed
  // fallback needs the latest signed candidate or a cache-busting retry.
  const mediumSource = loadedCommunityFit ?? galleryImageRetrySource(fallbackSource, mediumAttempt);
  const communityZoomed = isCommunity && zoomed;

  const retry = () => {
    // Both error controls disappear during a retry. Keep keyboard focus inside
    // the image until a useful control returns, unless the reader moves on.
    retryFocusRef.current = true;
    viewportRef.current?.focus({ preventScroll: true });
    setFullStatus("loading");
    if (isCommunity) {
      setFailedCommunityFits([]);
      void onRefreshSignedSource?.();
    }
    setAttempt((current) => current + 1);
    if (mediumStatus === "error") {
      setMediumStatus("loading");
      setMediumAttempt((current) => current + 1);
    }
  };

  useEffect(() => {
    const viewport = viewportRef.current;
    const canvas = isCommunity ? canvasRef.current : null;
    if (!viewport || communityZoomed) return;
    const measure = () => {
      setPixelRatio(window.devicePixelRatio || 1);
      // Measure inside the mat, ignoring temporary scale transforms during
      // entrance and selection. The doubled zoom canvas is never measured here.
      if (canvas && !canvas.clientWidth) return;
      const bounds = canvas && getComputedStyle(canvas);
      const fitted = Math.min(
        bounds ? parseFloat(bounds.width) : viewport.clientWidth,
        ((bounds ? parseFloat(bounds.height) : viewport.clientHeight) * work.width) / work.height,
      );
      if (fitted > 0) setFitWidth(canvas ? fitted : Math.ceil(fitted));
    };
    measure();
    // The parent opens the native dialog in its effect, after this child mounts.
    const frame = requestAnimationFrame(measure);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(canvas ?? viewport);
    window.addEventListener("resize", measure);
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [communityZoomed, isCommunity, work.width, work.height]);

  useEffect(() => {
    if (!source) return;
    const img = imageRef.current;
    if (img?.complete) setFullStatus(img.naturalWidth ? "ready" : "error");
    else setFullStatus("loading");
  }, [source]);

  useEffect(() => {
    const img = mediumRef.current;
    if (img?.complete) setMediumStatus(img.naturalWidth ? "ready" : "error");
    else setMediumStatus("loading");
  }, [mediumSource]);

  useEffect(() => {
    if (
      !retryFocusRef.current ||
      fullStatus === "loading" ||
      (fullStatus === "error" && !imageUnavailable && !showingMedium)
    )
      return;
    retryFocusRef.current = false;
    if (document.activeElement !== viewportRef.current) return;
    (fullStatus === "ready" ? zoomRef.current : retryRef.current)?.focus({ preventScroll: true });
  }, [fullStatus, imageUnavailable, showingMedium]);

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    if (!zoomed) {
      viewport.scrollTo({ top: 0, left: 0, behavior: "instant" });
      viewingPositionRef.current = null;
      setDetailViewport(null);
      if (wasZoomedRef.current) {
        // Leaving a pending zoom temporarily disables its button. Keep arrows
        // working in the viewport until the fitted image or retry is available.
        if (zoomRef.current?.disabled) {
          retryFocusRef.current = true;
          viewport.focus({ preventScroll: true });
        } else zoomRef.current?.focus({ preventScroll: true });
      }
      wasZoomedRef.current = false;
      return;
    }
    const artwork = { width: work.width, height: work.height };
    if (!wasZoomedRef.current) {
      viewport.scrollTo({
        ...galleryImageResizePosition(null, readViewport(viewport), artwork),
        behavior: "instant",
      });
      viewingPositionRef.current = readViewport(viewport);
      viewport.focus({ preventScroll: true });
      wasZoomedRef.current = true;
    }
    if (tiled) setDetailViewport(viewingPositionRef.current);
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      const next = readViewport(viewport);
      const previous = viewingPositionRef.current;
      if (
        previous &&
        previous.width === next.width &&
        previous.height === next.height &&
        previous.scrollWidth === next.scrollWidth &&
        previous.scrollHeight === next.scrollHeight
      )
        return;
      viewport.scrollTo({
        ...galleryImageResizePosition(previous, next, artwork),
        behavior: "instant",
      });
      viewingPositionRef.current = readViewport(viewport);
      if (tiled) setDetailViewport(viewingPositionRef.current);
    });
    observer.observe(viewport);
    // WebKit can expose the enlarged canvas one layout after the viewport.
    // The viewport itself keeps its size, so observe its contents as well.
    const canvas = viewport.querySelector(".gallery-image-canvas");
    if (canvas) observer.observe(canvas);
    return () => observer.disconnect();
  }, [zoomed, tiled, work.width, work.height]);

  return (
    <div
      className="gallery-viewer-image"
      data-zoomed={zoomed}
      data-detail-mode={
        zoomed ? (tiled ? "tiles" : zoomSource === work.full ? "full" : "standard") : "fit"
      }
    >
      <div className="gallery-image-toolbar">
        <span id="gallery-image-help">
          {zoomed ? "スクロール・↑ ↓ ← → キーで鑑賞" : "左右スワイプ・← → キーで作品移動"}
        </span>
        <button
          type="button"
          className="gallery-viewer-close"
          ref={zoomRef}
          disabled={!canZoom && !zoomed}
          aria-pressed={zoomed}
          onClick={() => {
            // src may already name the zoom asset while srcset is showing a
            // smaller candidate. Keep that exact painted node as the preview.
            const fitted = imageRef.current;
            if (!zoomed && fitted && primaryKey &&
                (zoomTarget !== activeSource || fitted.currentSrc !== fitted.src)) {
              fitSourceRef.current = fitted.currentSrc || fitSourceRef.current;
              setFittedKey(primaryKey);
              setFullStatus("loading");
            } else {
              setFittedKey(undefined);
            }
            setZoomed((current) => !current);
          }}
        >
          {zoomed ? "全体を表示" : "2倍で鑑賞"}
        </button>
      </div>
      <div
        className="gallery-image-viewport"
        ref={viewportRef}
        aria-busy={busy}
        aria-describedby="gallery-image-help"
        role="region"
        aria-label={zoomed ? "拡大した作品画像" : "作品画像"}
        tabIndex={zoomed ? 0 : -1}
        onScroll={(event) => {
          if (!zoomed) return;
          const next = readViewport(event.currentTarget);
          const previous = viewingPositionRef.current;
          // A browser can clamp scrolling before ResizeObserver runs. Keep the
          // previous geometry until the observer has restored the artwork point.
          if (
            previous &&
            (previous.width !== next.width ||
              previous.height !== next.height ||
              previous.scrollWidth !== next.scrollWidth ||
              previous.scrollHeight !== next.scrollHeight)
          )
            return;
          // The regular image is panned by the browser. Only the tile
          // renderer needs React state when the visible crop moves.
          viewingPositionRef.current = next;
          if (tiled && (previous?.left !== next.left || previous?.top !== next.top))
            setDetailViewport(next);
        }}
        onKeyDown={(event) => {
          if (!zoomed || event.target !== event.currentTarget) return;
          const position = galleryImagePanPosition(readViewport(event.currentTarget), event.key);
          if (!position) return;
          event.stopPropagation();
          if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
          event.preventDefault();
          event.currentTarget.scrollTo({ ...position, behavior: "instant" });
          viewingPositionRef.current = readViewport(event.currentTarget);
          if (tiled) setDetailViewport(viewingPositionRef.current);
        }}
        onPointerDown={(event) => {
          // A desktop browser may expose a touch pointer without TouchEvents.
          // Use one stream so a single swipe can only advance once.
          if (
            event.defaultPrevented ||
            event.pointerType !== "touch" ||
            !event.isPrimary ||
            event.button !== 0 ||
            zoomed ||
            navigationDisabled ||
            (window.visualViewport?.scale ?? 1) > 1.01 ||
            (event.target instanceof Element && event.target.closest("a, button"))
          )
            return;
          touchRef.current = {
            id: event.pointerId,
            x: event.clientX,
            y: event.clientY,
            at: event.timeStamp,
          };
        }}
        onPointerMove={(event) => {
          const start = touchRef.current;
          if (!start || event.pointerType !== "touch") return;
          if (
            event.pointerId !== start.id ||
            event.defaultPrevented ||
            (window.visualViewport?.scale ?? 1) > 1.01 ||
            Math.abs(event.clientY - start.y) > Math.max(12, Math.abs(event.clientX - start.x))
          )
            touchRef.current = null;
        }}
        onPointerCancel={(event) => {
          if (touchRef.current?.id === event.pointerId) touchRef.current = null;
        }}
        onLostPointerCapture={(event) => {
          if (touchRef.current?.id === event.pointerId) touchRef.current = null;
        }}
        onContextMenu={() => {
          touchRef.current = null;
        }}
        onPointerUp={(event) => {
          const start = touchRef.current;
          if (!start || event.pointerId !== start.id) return;
          touchRef.current = null;
          if (event.defaultPrevented || zoomed || navigationDisabled || (window.visualViewport?.scale ?? 1) > 1.01)
            return;
          // A finger stroke should not grow with the width of a desktop display.
          const step = gallerySwipeStep(
            start,
            { x: event.clientX, y: event.clientY, at: event.timeStamp },
            window.innerWidth,
            96,
          );
          if (step) onMove(step);
        }}
      >
        <div className="gallery-image-canvas" ref={canvasRef}>
          {showThumbnail && (
            <img
              className="gallery-image-preview"
              data-ready={thumbnailReady}
              src={work.preview}
              alt=""
              aria-hidden="true"
              width={work.width}
              height={work.height}
              decoding="async"
              draggable={false}
              ref={attachGalleryViewerImage}
              onLoad={(event) => {
                if (event.currentTarget.isConnected) setThumbnailReady(true);
              }}
              onError={(event) => {
                if (event.currentTarget.isConnected) setThumbnailReady(false);
              }}
            />
          )}
          {holdFittedFrame && (
            <img
              key={fittedKey}
              className="gallery-image-preview"
              data-ready="true"
              src={fitSourceRef.current}
              alt={work.alt}
              width={work.width}
              height={work.height}
              decoding="async"
              draggable={false}
              ref={attachGalleryViewerImage}
            />
          )}
          {hasSeparateMedium &&
            fullStatus !== "ready" &&
            (fullStatus === "error" || (!holdFittedFrame && (zoomed || showingMedium))) && (
              <img
                key={`standard:${mediumSource}`}
                ref={ownMedium}
                className="gallery-image-preview"
                data-ready={mediumStatus === "ready"}
                src={mediumSource}
                alt={showingMedium ? work.alt : ""}
                aria-hidden={!showingMedium}
                width={work.width}
                height={work.height}
                decoding="async"
                draggable={false}
                onLoad={(event) => {
                  if (event.currentTarget !== mediumRef.current) return;
                  if (isCommunity) setLoadedCommunityFit(mediumSource);
                  setMediumStatus("ready");
                }}
                onError={(event) => {
                  if (event.currentTarget !== mediumRef.current) return;
                  if (isCommunity) setLoadedCommunityFit(undefined);
                  setMediumStatus("error");
                }}
              />
            )}
          <img
            key={primaryKey}
            className="gallery-image-full"
            data-ready={fullStatus === "ready"}
            ref={ownImage}
            src={source}
            srcSet={isCommunity || zoomed || !fitWidth ? undefined : responsiveSources}
            sizes={
              zoomed
                ? undefined
                : fitWidth
                  ? `${fitWidth}px`
                  : galleryFitSizes(work.width, work.height)
            }
            fetchPriority="high"
            alt={fullStatus === "ready" ? work.alt : ""}
            aria-hidden={fullStatus !== "ready"}
            width={work.width}
            height={work.height}
            decoding="async"
            draggable={false}
            onLoad={(event) => {
              if (event.currentTarget !== imageRef.current) return;
              setFullStatus("ready");
              const loaded = event.currentTarget.currentSrc;
              if (!zoomed) fitSourceRef.current = loaded || work.medium;
              // The fitted derivative may itself have needed a cache-busting retry.
              if (isCommunity && !zoomed) {
                setLoadedCommunityFit(source);
                setMediumAttempt(attempt);
              }
              if (!isCommunity && rememberGalleryNativeLoad(work.full, loaded))
                setNativeReady(true);
            }}
            onError={(event) => {
              if (event.currentTarget !== imageRef.current) return;
              if (isCommunity && !zoomed && activeSource !== work.full) {
                setFullStatus("loading");
                setFailedCommunityFits((failed) => [...failed, activeSource]);
              } else {
                setFullStatus("error");
                if (isCommunity && !refreshedAfterFailureRef.current) {
                  refreshedAfterFailureRef.current = true;
                  void onRefreshSignedSource?.();
                }
              }
            }}
          />
          {zoomed && tiled && detailViewport && (
            <GalleryDetailTiles viewport={detailViewport} onFallback={useFullDetail} />
          )}
        </div>
      </div>
      {/* Status and retry controls share the viewport row but never pan with the zoomed artwork. */}
      {(fullStatus === "loading" || (fullStatus === "error" && waitingForMedium)) && (
        <p
          className="gallery-image-status"
          data-preview-ready={showingMedium || (showThumbnail && thumbnailReady)}
          role="status"
        >
          {showingMedium
            ? "高画質画像を読み込んでいます…"
            : fullStatus === "error"
              ? "標準画像を読み込んでいます…"
              : "画像を読み込んでいます…"}
        </p>
      )}
      {fullStatus === "error" && showingMedium && (
        <div className="gallery-image-fallback" role="status">
          <p>高画質画像を読み込めませんでした。標準画像を表示しています。</p>
          <button type="button" className="gallery-viewer-close" ref={retryRef} onClick={retry}>
            高画質を再読み込み
          </button>
        </div>
      )}
      {imageUnavailable && (
        <div className="gallery-image-error" role="alert">
          <p>画像を読み込めませんでした。</p>
          <p className="gallery-image-description">{work.alt}</p>
          <button type="button" className="gallery-viewer-close" ref={retryRef} onClick={retry}>
            再読み込み
          </button>
          <a href={isCommunity ? work.full : work.medium} target="_blank" rel="noreferrer">
            画像を別のタブで開く
          </a>
        </div>
      )}
    </div>
  );
}
