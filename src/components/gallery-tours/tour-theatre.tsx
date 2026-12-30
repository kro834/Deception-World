import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode, Ref } from "react";
import { watchArtworkStage } from "@/lib/artwork-stage-gestures";
import { releasePendingImage } from "@/lib/release-pending-images.js";
import type { GalleryArtwork } from "../gallery/gallery-data";
import { getTourArtwork, phrases } from "./tour-data";
import type { GalleryTour } from "./tour-data";

type ArtworkStatus = "loading" | "ready" | "error";
const ARTWORK_RESPONSE_LIMIT_MS = 30_000;

/** Each frame owns its loading state, including cached loads and manual retries. */
function TourArtwork({
  artwork,
  onStatus,
}: {
  artwork: GalleryArtwork;
  onStatus: (status: ArtworkStatus) => void;
}) {
  const [status, setStatus] = useState<ArtworkStatus>("loading");
  const [attempt, setAttempt] = useState(0);
  const imageRef = useRef<HTMLImageElement>(null);
  const recoveryRef = useRef<HTMLDivElement>(null);
  const deadlineRef = useRef(0);
  const source = attempt
    ? `${artwork.full}${artwork.full.includes("?") ? "&" : "?"}tour-retry=${attempt}`
    : artwork.full;
  const updateStatus = useCallback(
    (next: ArtworkStatus) => {
      if (deadlineRef.current) window.clearTimeout(deadlineRef.current);
      deadlineRef.current = 0;
      const recovery = recoveryRef.current;
      if (next === "ready" && recovery?.contains(recovery.ownerDocument.activeElement)) {
        recovery.closest<HTMLElement>("#gallery-tour-stage")?.focus({ preventScroll: true });
      }
      setStatus(next);
      onStatus(next);
    },
    [onStatus],
  );

  useEffect(() => {
    const image = imageRef.current;
    if (!image) return;
    if (image.complete) {
      updateStatus(image.naturalWidth > 0 ? "ready" : "error");
      return;
    }
    // A new frame must clear readiness from a prior visit to this work.
    updateStatus("loading");
    const deadline = window.setTimeout(() => {
      if (imageRef.current !== image) return;
      // Keep the request alive: a late original can still replace the preview.
      updateStatus(image.complete && image.naturalWidth > 0 ? "ready" : "error");
    }, ARTWORK_RESPONSE_LIMIT_MS);
    deadlineRef.current = deadline;
    return () => {
      window.clearTimeout(deadline);
      if (deadlineRef.current === deadline) deadlineRef.current = 0;
    };
  }, [source, updateStatus]);

  return (
    <div className="gallery-tour-artwork" aria-busy={status === "loading"}>
      {/* Reuse the selected filmstrip image during the full-resolution request.
          Only that request may advance playback or update the saved position. */}
      <img
        className="gallery-tour-preview"
        src={artwork.preview}
        width={artwork.width}
        height={artwork.height}
        alt=""
        aria-hidden="true"
        draggable={false}
        fetchPriority="high"
      />
      <img
        ref={imageRef}
        key={source}
        className="gallery-tour-full-image"
        fetchPriority="high"
        data-ready={status === "ready"}
        src={source}
        alt={artwork.alt}
        width={artwork.width}
        height={artwork.height}
        decoding="async"
        draggable={false}
        onLoad={(event) => {
          if (imageRef.current === event.currentTarget) updateStatus("ready");
        }}
        onError={(event) => {
          if (imageRef.current === event.currentTarget) updateStatus("error");
        }}
      />
      {status === "loading" && (
        <p className="gallery-tour-image-message" role="status">
          作品を読み込んでいます…
        </p>
      )}
      {status === "error" && (
        <div ref={recoveryRef} className="gallery-tour-image-message" role="alert">
          <p>作品を読み込めませんでした。時間をおいて、もう一度お試しください。</p>
          <button
            className="gallery-tour-theatre-button"
            type="button"
            onClick={(event) => {
              const button = event.currentTarget;
              // The error control unmounts during a retry. Keep a keyboard reader on this work.
              if (button.ownerDocument.activeElement === button)
                button.closest<HTMLElement>("#gallery-tour-stage")?.focus({ preventScroll: true });
              updateStatus("loading");
              setAttempt((current) => current + 1);
            }}
          >
            再読み込み
          </button>
          <a href={artwork.medium} target="_blank" rel="noreferrer">
            画像を別のタブで開く
          </a>
        </div>
      )}
    </div>
  );
}

export type GalleryTourTheatreProps = {
  tour: GalleryTour;
  index: number;
  onIndexChange: (index: number) => void;
  onExit: () => void;
  onArtworkReady?: (id: string) => void;
  actions?: ReactNode;
  suspended?: boolean;
  nextTour?: GalleryTour;
  nextTourButtonRef?: Ref<HTMLButtonElement>;
  onNextTour?: () => void;
};

export function GalleryTourTheatre({
  tour,
  index,
  onIndexChange,
  onExit,
  onArtworkReady,
  actions,
  suspended = false,
  nextTour,
  nextTourButtonRef,
  onNextTour,
}: GalleryTourTheatreProps) {
  const stop = tour.stops[index];
  const artwork = stop ? getTourArtwork(stop.artworkId) : undefined;
  const artworkId = artwork?.id ?? "";
  const [imageState, setImageState] = useState<{ id: string; status: ArtworkStatus } | null>(null);
  const [playing, setPlaying] = useState(false);
  const [intervalSeconds, setIntervalSeconds] = useState(12);
  const [finished, setCompleted] = useState(false);
  const [pageVisible, setPageVisible] = useState(true);
  const [playbackNotice, setPlaybackNotice] = useState("");
  const [focused, setFocused] = useState(false);
  const [filmstripOpen, setFilmstripOpen] = useState(true);
  const filmstripRef = useRef<HTMLDivElement>(null);
  const activeThumbnailRef = useRef<HTMLButtonElement>(null);
  const focusToggleRef = useRef<HTMLButtonElement>(null);
  const notifiedArtworkRef = useRef("");
  // The URL can change before the theatre paints. Keep successive inputs in
  // order, including a return to the still-visible work, until the route commits.
  const requestedIndex = useRef(index);
  useEffect(() => {
    requestedIndex.current = index;
  }, [index]);
  const requestStop = useCallback(
    (next: number) => {
      if (requestedIndex.current === next) return;
      requestedIndex.current = next;
      onIndexChange(next);
    },
    [onIndexChange],
  );
  // The keyed image remounts even on A → pending B → A. Retire the old
  // result on departure so the next A must load before playback or the ending.
  if (imageState && imageState.id !== artworkId) setImageState(null);
  const status = imageState?.id === artworkId ? imageState.status : "loading";
  const imageReady = status === "ready";
  const lastStop = index === tour.stops.length - 1;
  // History can move to another stop of this tour without a selection; only the last stop is an ending.
  const completed = finished && lastStop;
  const nextArtwork = !lastStop ? getTourArtwork(tour.stops[index + 1].artworkId) : undefined;
  const nextSource = nextArtwork?.full;
  const nextTourCover = nextTour ? getTourArtwork(nextTour.coverId) : undefined;
  const advancing = playing && imageReady && pageVisible && !suspended;

  const handleImageStatus = useCallback(
    (next: ArtworkStatus) => {
      setImageState({ id: artworkId, status: next });
      if (next === "error") {
        setPlaying(false);
        setPlaybackNotice("画像を読み込めなかったため、自動送りを停止しました。");
      }
    },
    [artworkId],
  );

  useEffect(() => {
    const updateVisibility = () => {
      const visible = document.visibilityState === "visible";
      setPageVisible(visible);
      if (!visible && playing) {
        setPlaying(false);
        setPlaybackNotice("画面を離れたため、自動送りを停止しました。");
      }
    };
    updateVisibility();
    document.addEventListener("visibilitychange", updateVisibility);
    return () => document.removeEventListener("visibilitychange", updateVisibility);
  }, [playing]);

  useEffect(() => {
    if (!suspended || !playing) return;
    setPlaying(false);
    setPlaybackNotice("メニューを開いたため、自動送りを停止しました。");
  }, [suspended, playing]);

  // A run started again from an earlier stop (reached by Back after an ending)
  // has not ended yet: it must not arrive at the last stop already finished.
  useEffect(() => {
    if (playing) setCompleted(false);
  }, [playing]);

  useEffect(() => {
    if (
      !imageReady ||
      !pageVisible ||
      suspended ||
      !artworkId ||
      notifiedArtworkRef.current === artworkId
    )
      return;
    notifiedArtworkRef.current = artworkId;
    onArtworkReady?.(artworkId);
  }, [artworkId, imageReady, pageVisible, suspended, onArtworkReady]);

  useEffect(() => {
    if (!advancing) return;
    const timer = window.setTimeout(() => {
      if (document.visibilityState !== "visible" || requestedIndex.current !== index) return;
      if (lastStop) {
        setPlaying(false);
        setCompleted(true);
        setPlaybackNotice("この巡回はここでおしまいです。気になる作品を、もう一度ゆっくりどうぞ。");
      } else {
        requestStop(index + 1);
      }
    }, intervalSeconds * 1000);
    return () => window.clearTimeout(timer);
  }, [advancing, index, intervalSeconds, lastStop, requestStop]);

  useEffect(() => {
    if (
      !advancing ||
      !nextSource ||
      (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData
    )
      return;
    // Autoplay has committed to the next stop. Manual viewing waits for a selection.
    const next = new Image();
    next.decoding = "async";
    next.fetchPriority = "low";
    next.src = nextSource;
    return () => releasePendingImage(next);
  }, [advancing, nextSource]);

  useEffect(() => {
    const strip = filmstripRef.current;
    if (!strip) return;
    const revealCurrentThumbnail = () => {
      const current = activeThumbnailRef.current;
      if (!current) return;
      const bounds = strip.getBoundingClientRect();
      const item = current.getBoundingClientRect();
      const left =
        item.left < bounds.left
          ? item.left - bounds.left
          : item.right > bounds.right
            ? item.right - bounds.right
            : 0;
      if (left) strip.scrollBy({ left, behavior: "instant" });
    };
    revealCurrentThumbnail();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", revealCurrentThumbnail);
      return () => window.removeEventListener("resize", revealCurrentThumbnail);
    }
    const observer = new ResizeObserver(revealCurrentThumbnail);
    observer.observe(strip);
    return () => observer.disconnect();
  }, [index, tour.id, focused, filmstripOpen]);

  const selectStop = useCallback(
    (nextIndex: number) => {
      setPlaying(false);
      if (nextIndex < 0 || nextIndex >= tour.stops.length) return;
      setCompleted(false);
      setPlaybackNotice("");
      requestStop(nextIndex);
    },
    [requestStop, tour.stops.length],
  );

  const stageRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!suspended)
      return watchArtworkStage(stageRef.current, (step) => selectStop(requestedIndex.current + step));
  }, [selectStop, suspended]);

  if (!artwork || !stop) {
    return (
      <section className="gallery-tour-theatre">
        <h1>{tour.title}</h1>
        <p role="status">この作品を表示できませんでした。巡回一覧から選び直してください。</p>
        <button className="gallery-tour-theatre-button" type="button" onClick={onExit}>
          巡回一覧に戻る
        </button>
      </section>
    );
  }

  return (
    <section
      className="gallery-tour-theatre"
      data-focused={focused || undefined}
      data-advancing={advancing || undefined}
      data-completed={completed || undefined}
      style={
        {
          "--gallery-tour-accent": tour.accent,
          "--gallery-tour-interval": `${intervalSeconds}s`,
        } as CSSProperties
      }
      aria-labelledby="gallery-tour-title"
      onKeyDown={(event) => {
        if (event.key === "Escape" && focused) {
          event.preventDefault();
          setFocused(false);
          focusToggleRef.current?.focus({ preventScroll: true });
        }
      }}
    >
      <div className="gallery-tour-theatre-heading">
        <div>
          <p className="gallery-tour-theatre-kicker">{tour.kicker}</p>
          <h1 id="gallery-tour-title" tabIndex={-1}>
            {tour.title}
          </h1>
        </div>
        <button
          className="gallery-tour-theatre-button gallery-tour-exit"
          type="button"
          onClick={() => {
            setPlaying(false);
            onExit();
          }}
        >
          ← 巡回一覧に戻る
        </button>
      </div>

      <div className="gallery-tour-theatre-layout">
        <div className="gallery-tour-screen-column">
          <div className="gallery-tour-view-controls" role="group" aria-label="鑑賞画面の表示">
            <button
              className="gallery-tour-theatre-button gallery-tour-focus-toggle"
              ref={focusToggleRef}
              type="button"
              aria-pressed={focused}
              aria-controls="gallery-tour-reading"
              onClick={() => setFocused((current) => !current)}
            >
              {focused ? "解説を表示" : "作品に集中"}
            </button>
            {focused && (
              <button
                className="gallery-tour-theatre-button gallery-tour-focused-play"
                type="button"
                disabled={!playing && (!imageReady || !pageVisible || suspended || completed)}
                aria-pressed={playing}
                onClick={() => {
                  setPlaying((current) => !current);
                  setPlaybackNotice(playing ? "自動送りを停止しました。" : "");
                }}
              >
                {playing ? "Ⅱ 自動送りを停止" : "▷ 自動送り"}
              </button>
            )}
          </div>
          <div
            ref={stageRef}
            id="gallery-tour-stage"
            className="gallery-tour-stage"
            data-ready={imageReady || undefined}
            data-advancing={advancing || undefined}
            tabIndex={0}
            role="group"
            aria-label={`作品 ${index + 1}。左右の矢印キーで作品を移動、Homeで最初、Endで最後の作品`}
            onKeyDown={(event) => {
              if (
                event.target !== event.currentTarget ||
                event.altKey ||
                event.ctrlKey ||
                event.metaKey ||
                event.shiftKey
              )
                return;
              if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
                event.preventDefault();
                selectStop(requestedIndex.current + (event.key === "ArrowRight" ? 1 : -1));
              } else if (event.key === "Home" || event.key === "End") {
                event.preventDefault();
                selectStop(event.key === "Home" ? 0 : tour.stops.length - 1);
              }
            }}
          >
            <TourArtwork
              key={`${tour.id}:${artwork.id}`}
              artwork={artwork}
              onStatus={handleImageStatus}
            />
            <span className="gallery-tour-stage-aperture" aria-hidden="true" />
          </div>
          <div className="gallery-tour-transport" role="group" aria-label="作品の移動">
            <button
              className="gallery-tour-theatre-button"
              type="button"
              aria-disabled={index === 0}
              onClick={() => {
                if (requestedIndex.current > 0) selectStop(requestedIndex.current - 1);
              }}
            >
              ← 前の作品
            </button>
            {/* Ring system (2026-11-23): the stops are marks on one ring around
                the position (--ring-n marks, --ring-i each). */}
            <div
              className="gallery-tour-progress gallery-tour-ring-stops"
              style={{ "--ring-n": tour.stops.length } as CSSProperties}
            >
              <p className="gallery-tour-position" aria-live="polite" aria-atomic="true">
                <span>{String(index + 1).padStart(2, "0")}</span>
                <span className="gallery-tour-position-total">
                  {" "}
                  / {String(tour.stops.length).padStart(2, "0")}
                </span>
              </p>
              <div className="gallery-tour-progress-marks" aria-hidden="true">
                {tour.stops.map((item, itemIndex) => (
                  <span
                    key={`${item.artworkId}:${itemIndex}`}
                    data-visited={itemIndex <= index || undefined}
                    data-current={itemIndex === index || undefined}
                    style={{ "--ring-i": itemIndex } as CSSProperties}
                  />
                ))}
              </div>
            </div>
            <button
              className="gallery-tour-theatre-button"
              type="button"
              aria-disabled={lastStop}
              onClick={() => {
                if (requestedIndex.current < tour.stops.length - 1)
                  selectStop(requestedIndex.current + 1);
              }}
            >
              次の作品 →
            </button>
          </div>
          <div className="gallery-tour-work-selection">
            <button
              className="gallery-tour-theatre-button gallery-tour-selection-toggle"
              type="button"
              aria-expanded={!focused && filmstripOpen}
              aria-controls="gallery-tour-filmstrip"
              onClick={() => {
                setPlaying(false);
                if (focused) {
                  setFocused(false);
                  setFilmstripOpen(true);
                } else {
                  setFilmstripOpen((current) => !current);
                }
              }}
            >
              <span aria-hidden="true">▦</span> 作品を選ぶ
              <span aria-hidden="true">{!focused && filmstripOpen ? "−" : "+"}</span>
            </button>
            <div
              id="gallery-tour-filmstrip"
              className="gallery-tour-filmstrip"
              ref={filmstripRef}
              hidden={focused || !filmstripOpen}
              role="group"
              aria-label="巡回する作品"
              onFocusCapture={() => setPlaying(false)}
            >
              {tour.stops.map((item, itemIndex) => {
                const thumbnail = getTourArtwork(item.artworkId);
                if (!thumbnail) return null;
                return (
                  <button
                    key={`${item.artworkId}:${itemIndex}`}
                    ref={itemIndex === index ? activeThumbnailRef : undefined}
                    className="gallery-tour-thumbnail"
                    data-visited={itemIndex <= index || undefined}
                    type="button"
                    tabIndex={itemIndex === index ? 0 : -1}
                    aria-label={`${itemIndex + 1}点目、${thumbnail.alt}`}
                    aria-current={itemIndex === index ? "step" : undefined}
                    onClick={() => selectStop(itemIndex)}
                    onKeyDown={(event) => {
                      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
                      const nextIndex =
                        event.key === "Home"
                          ? 0
                          : event.key === "End"
                            ? tour.stops.length - 1
                            : event.key === "ArrowLeft"
                              ? Math.max(0, itemIndex - 1)
                              : event.key === "ArrowRight"
                                ? Math.min(tour.stops.length - 1, itemIndex + 1)
                                : undefined;
                      if (nextIndex === undefined) return;
                      event.preventDefault();
                      selectStop(nextIndex);
                      filmstripRef.current
                        ?.querySelectorAll<HTMLButtonElement>("button")
                        [nextIndex]?.focus({ preventScroll: true });
                    }}
                  >
                    <img
                      src={thumbnail.preview}
                      alt=""
                      width={thumbnail.width}
                      height={thumbnail.height}
                      loading="lazy"
                      decoding="async"
                    />
                    <span>{String(itemIndex + 1).padStart(2, "0")}</span>
                  </button>
                );
              })}
            </div>
          </div>
          <div className="gallery-tour-focused-caption" hidden={!focused}>
            <p className="gallery-tour-focused-title">{phrases(artwork.alt)}</p>
            <p className="gallery-tour-playback-notice" role="status">
              {phrases(playbackNotice)}
            </p>
          </div>
          {lastStop && imageReady && (
            <div className="gallery-tour-ending">
              <div className="gallery-tour-ending-return">
                <p>{completed ? "巡回を終えて" : "最後の一枚です"}</p>
                <button
                  className="gallery-tour-theatre-button"
                  type="button"
                  onClick={() => {
                    selectStop(0);
                    const stage = document.getElementById("gallery-tour-stage");
                    stage?.focus({ preventScroll: true });
                    // The replay button is below the filmstrip; its stage may be offscreen.
                    stage?.scrollIntoView({ block: "start", behavior: "instant" });
                  }}
                >
                  最初の作品をもう一度
                </button>
              </div>
              {nextTour && onNextTour ? (
                <button
                  className="gallery-tour-next-tour"
                  ref={nextTourButtonRef}
                  type="button"
                  style={{ "--gallery-tour-next-accent": nextTour.accent } as CSSProperties}
                  onClick={() => {
                    setPlaying(false);
                    onNextTour();
                  }}
                >
                  {nextTourCover && (
                    <img
                      src={nextTourCover.preview}
                      alt=""
                      width={nextTourCover.width}
                      height={nextTourCover.height}
                      loading="lazy"
                      decoding="async"
                    />
                  )}
                  <span>
                    <small>次の巡回</small>
                    <strong>{nextTour.title}</strong>
                  </span>
                  <span aria-hidden="true">→</span>
                </button>
              ) : (
                <button
                  className="gallery-tour-theatre-button gallery-tour-ending-exit"
                  type="button"
                  onClick={() => {
                    setPlaying(false);
                    onExit();
                  }}
                >
                  次の巡回を選ぶ →
                </button>
              )}
            </div>
          )}
        </div>

        <div id="gallery-tour-reading" className="gallery-tour-reading-column" hidden={focused}>
          <div className="gallery-tour-stop-caption">
            <h2 tabIndex={-1}>{phrases(artwork.alt)}</h2>
            <p className="gallery-tour-stop-note">{phrases(stop.note)}</p>
          </div>
          <div className="gallery-tour-playback" data-playing={playing || undefined}>
            <div className="gallery-tour-playback-label">
              <label htmlFor="gallery-tour-interval">一枚を眺める時間</label>
              <select
                id="gallery-tour-interval"
                value={intervalSeconds}
                onChange={(event) => {
                  setIntervalSeconds(Number(event.target.value));
                  setPlaying(false);
                  setPlaybackNotice("");
                }}
              >
                <option value={8}>8秒</option>
                <option value={12}>12秒</option>
                <option value={20}>20秒</option>
              </select>
            </div>
            <button
              className="gallery-tour-theatre-button gallery-tour-play-button"
              type="button"
              disabled={!playing && (!imageReady || !pageVisible || suspended || completed)}
              aria-pressed={playing}
              onClick={() => {
                setPlaying((current) => !current);
                setPlaybackNotice(
                  playing ? "自動送りを停止しました。好きな速さで鑑賞できます。" : "",
                );
              }}
            >
              {playing ? "Ⅱ 自動送りを停止" : "▷ 自動で作品を巡る"}
            </button>
            <div
              className="gallery-tour-time-track"
              data-advancing={advancing || undefined}
              aria-hidden="true"
            >
              {advancing && (
                <span
                  key={`${tour.id}:${index}:${intervalSeconds}`}
                  className="gallery-tour-time-fill"
                />
              )}
            </div>
            <p className="gallery-tour-playback-help">
              {phrases(
                playing
                  ? imageReady
                    ? `${intervalSeconds}秒ごとに次の作品へ進み、最後の一枚で止まります。`
                    : "次の作品を読み込んでいます。表示できてから時間を数えます。"
                  : "自動送りはお好みで。作品を選んだり画面を離れたりすると停止します。",
              )}
            </p>
            <p className="gallery-tour-playback-notice" role="status">
              {phrases(playbackNotice)}
            </p>
          </div>
          {actions && (
            <div
              className="gallery-tour-theatre-actions"
              onFocusCapture={() => setPlaying(false)}
              onPointerDownCapture={() => setPlaying(false)}
              onClickCapture={() => setPlaying(false)}
            >
              {actions}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
