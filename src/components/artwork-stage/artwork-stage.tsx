import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { POSTER_PROJECTION } from "./poster-projection";

export type StageArtwork = {
  id: string;
  src: string;
  srcSet?: string;
  alternateSrc?: string;
  sizes?: string;
  width?: number;
  height?: number;
  alt: string;
  /** A catalogue print can retry in the same DOM image after a disconnect. */
  retryInPlace?: boolean;
};

export type ArtworkStageProps = {
  artwork: StageArtwork;
  variant: "home" | "world" | "gallery";
  children?: ReactNode;
  controls?: ReactNode;
  renderArtwork?: (artwork: StageArtwork) => ReactNode;
  /** Existing media lifecycle (World loader) can retain ownership of its layers. */
  media?: ReactNode;
  /** Caller-owned layers can report the actual lifetime of the outgoing image. */
  mediaMoving?: boolean;
  className?: string;
  economy?: boolean;
};

// An error before hydration can leave currentSrc empty. In that case try
// the regular file first, then the alternate. A known failure needs only
// the other file. The marker belongs to one DOM image, not its next work.
const unknownCandidates = new WeakSet<HTMLImageElement>();
function tryAlternatePrint(image: HTMLImageElement, artwork: StageArtwork) {
  if (!artwork.alternateSrc || artwork.src === artwork.alternateSrc) return false;
  if (!image.srcset) {
    if (!unknownCandidates.delete(image)) return false;
    image.src = artwork.alternateSrc;
    return true;
  }
  if (!image.currentSrc) unknownCandidates.add(image);
  else if (image.currentSrc === image.src) image.src = artwork.alternateSrc;
  image.removeAttribute("srcset");
  image.removeAttribute("sizes");
  return true;
}

// The outgoing frame is mounted separately. Keep the file that recovered
// instead of selecting the broken responsive candidate again.
function visiblePrint(artwork: StageArtwork, image: HTMLImageElement) {
  return artwork.alternateSrc && artwork.srcSet && !image.srcset
    ? { ...artwork, src: image.src, srcSet: undefined }
    : artwork;
}

/** Presentation only. Selection, links and history stay with the caller. */
export function ArtworkStage({
  artwork,
  variant,
  children,
  controls,
  renderArtwork,
  media,
  mediaMoving,
  className = "",
  economy = false,
}: ArtworkStageProps) {
  const [frames, setFrames] = useState<{ current: StageArtwork; previous: StageArtwork | null }>({
    current: artwork,
    previous: null,
  });
  const currentImage = useRef<HTMLDivElement>(null);
  const loadedArtwork = useRef<StageArtwork | null>(null);
  const [readyId, setReadyId] = useState<string | null>(null);
  const [failedId, setFailedId] = useState<string | null>(null);
  const keepFailedPrint = variant === "gallery" && artwork.retryInPlace;
  useEffect(() => {
    if (media) return;
    if (keepFailedPrint && failedId === artwork.id) {
      // The alert replaced the outgoing work. Do not resurrect it when the
      // next selection is pending, even if it has that same catalogue ID.
      loadedArtwork.current = null;
      setReadyId(null);
      return;
    }
    const image = currentImage.current?.querySelector("img");
    if (image?.complete && image.naturalWidth > 0) {
      loadedArtwork.current = visiblePrint(artwork, image);
      setReadyId(artwork.id);
    } else if (
      image?.complete &&
      (image.currentSrc || (artwork.alternateSrc && image.src)) &&
      failedId !== artwork.id
    ) {
      // A child with another source handles its own pre-hydration error.
      if (image.dataset.artworkFallback || tryAlternatePrint(image, artwork)) return;
      setFailedId(artwork.id);
    }
  }, [artwork, media, failedId, keepFailedPrint]);
  const information = useRef<HTMLDivElement>(null);
  const [reduced, setReduced] = useState(false);
  if (frames.current.id !== artwork.id) {
    // Resolving a document's initial print has no outgoing image. Don't
    // move the adjacent links until the deck actually switches posters.
    const outgoing = mediaMoving === false ? null : frames.current;
    setFrames({ current: artwork, previous: media ? outgoing : loadedArtwork.current });
    if (variant === "gallery") setFailedId(null);
  } else if (
    variant === "gallery" &&
    (frames.current.src !== artwork.src || frames.current.srcSet !== artwork.srcSet)
  ) {
    // The same post can receive fresh signed URLs after its last request failed.
    setFrames({ ...frames, current: artwork });
    setReadyId(null);
    setFailedId(null);
  } else if (keepFailedPrint && failedId === artwork.id && frames.previous) {
    // An offline selection can wait indefinitely. Retire the old picture
    // instead of pairing it with the new number or fading it back on recovery.
    setFrames({ current: artwork, previous: null });
  }
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => {
      setReduced(query.matches);
    };
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  // A parent can rebuild its JSX while the same poster is leaving.
  // Only a change of delivery mode should restart this effect.
  const hasMedia = Boolean(media);
  useEffect(() => {
    if (!frames.previous || (!hasMedia && (readyId !== artwork.id || failedId === artwork.id))) return;
    if (reduced) {
      setFrames((value) => ({ ...value, previous: null }));
      return;
    }
    const short = economy || document.documentElement.dataset.worldEffects === "economy";
    const animation =
      !reduced &&
      information.current?.animate(
        [
          { opacity: 0.65, transform: short ? "none" : "translateY(12px)" },
          { opacity: 1, transform: "none" },
        ],
        { duration: short ? 180 : 480, easing: "cubic-bezier(.2,.8,.2,1)" },
      );
    const timer = window.setTimeout(
      () =>
        setFrames((value) => (value === frames ? { ...value, previous: null } : value)),
      short ? 180 : 560,
    );
    return () => {
      window.clearTimeout(timer);
      if (animation) animation.cancel();
    };
  }, [frames, economy, reduced, readyId, artwork.id, hasMedia, failedId]);
  const draw = (item: StageArtwork) =>
    renderArtwork ? (
      renderArtwork(item)
    ) : (
      <img
        src={item.src}
        srcSet={item.srcSet}
        sizes={item.sizes ?? "(min-width: 960px) 65vw, 100vw"}
        width={item.width}
        height={item.height}
        alt={item.alt}
        decoding="async"
      />
    );
  const projection = variant !== "gallery" && POSTER_PROJECTION[artwork.src];
  const landscape = (artwork.width ?? 1) > (artwork.height ?? 1);
  const details = children && (
    <div ref={information} className="artwork-stage__information">
      {children}
    </div>
  );
  return (
    <section
      className={`artwork-stage artwork-stage--${variant} ${className}`}
      style={projection ? ({
        "--print-left": projection[0],
        "--print-right": projection[1],
      } as CSSProperties) : undefined}
      data-artwork-id={artwork.id}
      data-format={landscape ? "landscape" : "portrait"}
      data-moving={mediaMoving ?? !!frames.previous}
      data-waiting={
        !media && !!frames.previous && (readyId !== artwork.id || failedId === artwork.id)
      }
      data-failed={failedId === artwork.id}
      data-economy={economy}
    >
      {variant !== "gallery" && details}
      <div className="artwork-stage__visual">
        <div className="artwork-stage__halo" aria-hidden="true" />
        <div key={`plane-${artwork.id}`} className="artwork-stage__plane" aria-hidden="true" />
        {variant !== "home" && (
          <div className="artwork-stage__frame-bevel" aria-hidden="true">
            <span className="artwork-stage__reticle is-tl" />
            <span className="artwork-stage__reticle is-tr" />
            <span className="artwork-stage__reticle is-bl" />
            <span className="artwork-stage__reticle is-br" />
          </div>
        )}
        <div className="artwork-stage__aperture">
          {variant === "home" && (
            <div className="artwork-stage__frame-bevel" aria-hidden="true">
              <span className="artwork-stage__reticle is-tl" />
              <span className="artwork-stage__reticle is-tr" />
              <span className="artwork-stage__reticle is-bl" />
              <span className="artwork-stage__reticle is-br" />
            </div>
          )}
          <span className="artwork-stage__sheen" aria-hidden="true" />
          {!media && frames.previous && (
            <div
              key={`out-${frames.previous.id}`}
              className="artwork-stage__image artwork-stage__image--out"
              aria-hidden="true"
              inert
            >
              {draw(frames.previous)}
            </div>
          )}
          {media ?? (
            <div
              key={artwork.id}
              ref={currentImage}
              className="artwork-stage__image artwork-stage__image--current"
              inert={!!frames.previous && readyId !== artwork.id && failedId !== artwork.id}
              onLoadCapture={(event) => {
                if (event.currentTarget !== currentImage.current) return;
                loadedArtwork.current = visiblePrint(artwork, event.target as HTMLImageElement);
                setFailedId(null);
                setReadyId(artwork.id);
              }}
              onErrorCapture={(event) => {
                if (event.currentTarget !== currentImage.current) return;
                // Capture runs before a responsive child can drop a failed URL.
                // Keep it mounted while it owns another source to try.
                const image = event.target as HTMLImageElement;
                if (image?.dataset?.artworkFallback || (image && tryAlternatePrint(image, artwork))) return;
                setFailedId(artwork.id);
              }}
            >
              {(failedId !== artwork.id || keepFailedPrint) && draw(artwork)}
              {failedId === artwork.id && (
                <p className="artwork-stage__error" role="alert">
                  画像を読み込めませんでした。
                </p>
              )}
            </div>
          )}
        </div>
        {controls && <div className="artwork-stage__controls">{controls}</div>}
      </div>
      {variant === "gallery" && details}
    </section>
  );
}
