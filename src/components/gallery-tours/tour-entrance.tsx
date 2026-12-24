import type { CSSProperties } from "react";
import {
  FIRST_VISIT_TOUR,
  GALLERY_TOURS,
  getTourArtwork,
  getTourStopIndex,
  tourFrameSources,
  tourGround,
  phrases,
} from "./tour-data";
import type { TourProgress } from "./tour-progress";
import { QuoteExhibition } from "./quote-exhibition";

// Keep the regular gallery image as the fallback, including a failed
// server-rendered selection whose error event arrived before hydration.
// First only the choices go, so that both frames ask for the one plain address
// together. WebKit keeps a failure for an address as long as the page lives:
// if the plain one fails as well, it gets a single request of its own.
function restoreGalleryPrint(image: HTMLImageElement | null) {
  if (!image?.isConnected || !image.complete || image.naturalWidth) return;
  if (image.srcset) image.removeAttribute("srcset");
  else if (!image.src.includes("?tour-retry=")) image.src = `${image.src}?tour-retry=1`;
}

type GalleryTourEntranceProps = {
  progress: TourProgress;
  onStart: (tourId: string, workId?: string) => void;
  onReset: (tourId: string) => void;
  storageMessage?: string;
};

export function GalleryTourEntrance({
  progress,
  onStart,
  onReset,
  storageMessage,
}: GalleryTourEntranceProps) {
  const savedTours = GALLERY_TOURS.filter((tour) =>
    tour.stops.some((stop) => stop.artworkId === progress[tour.id]?.workId),
  );
  const recentTour = savedTours.reduce<(typeof GALLERY_TOURS)[number] | undefined>(
    (latest, candidate) =>
      !latest || progress[candidate.id].updatedAt > progress[latest.id].updatedAt
        ? candidate
        : latest,
    undefined,
  );
  const openingTour = recentTour ?? FIRST_VISIT_TOUR;
  const openingWorkId = recentTour ? progress[recentTour.id].workId : openingTour?.coverId;
  const openingArtwork = openingWorkId ? getTourArtwork(openingWorkId) : undefined;
  const openingIndex = openingTour ? getTourStopIndex(openingTour, openingWorkId) : 0;
  const recentReachedEnd = Boolean(recentTour && openingIndex === recentTour.stops.length - 1);

  function startSurprise() {
    const tour = GALLERY_TOURS[Math.floor(Math.random() * GALLERY_TOURS.length)];
    if (tour) onStart(tour.id);
  }

  return (
    <div className="gallery-tour-entrance dg-focus-scope">
      <section
        className="gallery-tour-introduction dg-reveal"
        style={
          openingTour
            ? ({
                "--gallery-tour-course-accent": openingTour.accent,
                ...tourGround(openingArtwork, "r"),
              } as CSSProperties)
            : undefined
        }
        aria-labelledby="gallery-tour-heading"
      >
        <div className="gallery-tour-introduction-copy">
          <h1 id="gallery-tour-heading" tabIndex={-1}>
            光景を、
            <wbr />
            旅する。
          </h1>
          <p className="gallery-tour-introduction-lead">
            {phrases(
              "ひとつの光、ひとつの横顔から、次の一枚へ。色や構図でつながる作品を、小さな鑑賞ツアーで巡ります。",
            )}
          </p>
          {recentTour && (
            <div className="gallery-tour-recent">
              <p className="gallery-tour-recent-label">
                {recentReachedEnd ? "最後に眺めた景色" : "前回の景色から"}
              </p>
              <p className="gallery-tour-recent-title">{recentTour.title}</p>
              <p className="gallery-tour-recent-position">
                {openingIndex + 1} / {recentTour.stops.length} 点目 · {openingArtwork?.title}
              </p>
              <button
                className="pk-primary"
                data-metal="gold"
                type="button"
                onClick={() => onStart(recentTour.id, openingWorkId)}
                aria-label={`鑑賞を再開：${recentTour.title}`}
              >
                {recentReachedEnd ? "最後の一枚に戻る" : "鑑賞を再開する"}
                <span className="pk-arrow" aria-hidden="true">
                  →
                </span>
              </button>
            </div>
          )}
          <div className="gallery-tour-introduction-actions">
            <a
              className={recentTour ? "gallery-tour-action gallery-tour-action-text" : "pk-primary"}
              data-metal={recentTour ? undefined : "gold"}
              href="#gallery-tour-catalogue"
            >
              {recentTour ? "別のコースを選ぶ" : "コースを選ぶ"}{" "}
              <span className={recentTour ? undefined : "pk-arrow"} aria-hidden="true">
                ↓
              </span>
            </a>
            <button
              className="gallery-tour-action gallery-tour-action-text"
              type="button"
              onClick={startSurprise}
            >
              おまかせで選ぶ <span aria-hidden="true">↗</span>
            </button>
            <a className="gallery-tour-action gallery-tour-action-text" href="#quote-exhibition">
              台詞から見る <span aria-hidden="true">↓</span>
            </a>
          </div>
        </div>
        {openingArtwork && (
          <figure
            className="gallery-tour-opening-artwork"
            style={{ "--tour-a": openingArtwork.width / openingArtwork.height } as CSSProperties}
          >
            <i className="gallery-tour-ring-halo ring-halo ring-bounce" aria-hidden="true" />
            <div className="gallery-tour-opening-frame">
              <div className="gallery-tour-opening-mat">
                {/* WebKit can fetch the saved work against the default mat's
                    previous sizes if both responsive sets reuse one image. */}
                <img
                  key={openingArtwork.id}
                  {...tourFrameSources(openingArtwork, openingWorkId)}
                  src={openingArtwork.medium}
                  ref={restoreGalleryPrint}
                  onError={(event) => restoreGalleryPrint(event.currentTarget)}
                  width={openingArtwork.width}
                  height={openingArtwork.height}
                  alt={openingArtwork.alt}
                  decoding="async"
                  fetchPriority="high"
                />
              </div>
            </div>
            <figcaption>
              <span>{openingArtwork.title}</span>
              <span>「{openingTour.title}」より</span>
            </figcaption>
          </figure>
        )}
      </section>

      <section
        id="gallery-tour-catalogue"
        className="gallery-tour-catalogue"
        aria-labelledby="gallery-tour-catalogue-heading"
      >
        {/* Ring system (2026-11-23): the courses are peers, so they sit on one
            orbit around the catalogue's heading. Each node is a wrapper (the
            orbit places it); the link inside keeps its own press and focus. */}
        <div className="gallery-tour-ring">
          <div className="gallery-tour-catalogue-heading">
            <div>
              <h2 id="gallery-tour-catalogue-heading">
                いま惹かれる
                <wbr />
                景色から。
              </h2>
            </div>
            <p>
              {phrases(
                "気になる光や仕草を入口に、全体を眺めながら一枚ずつ。途中の作品からも巡れます。",
              )}
            </p>
          </div>
          <nav
            className="gallery-tour-ring-orbit ring-orbit ring-orbit-keep ring-enter"
            aria-label="鑑賞コース"
            style={{ "--ring-n": GALLERY_TOURS.length } as CSSProperties}
          >
            <span className="ring-orbit-track" aria-hidden="true" />
            {GALLERY_TOURS.map((tour, index) => {
              const cover = getTourArtwork(tour.coverId);
              return (
                <span
                  key={tour.id}
                  className="ring-orbit-item"
                  style={{ "--ring-i": index } as CSSProperties}
                >
                  <a
                    href={`#gallery-tour-course-${tour.id}`}
                    className="gallery-tour-ring-node"
                    style={
                      {
                        "--gallery-tour-course-accent": tour.accent,
                        "--tour-cover": cover && `url("${cover.preview}")`,
                        "--tour-cover-large": cover && `url("${cover.thumb}")`,
                      } as CSSProperties
                    }
                  >
                    <span aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
                    <b>{tour.title}</b>
                  </a>
                </span>
              );
            })}
          </nav>
        </div>
        {storageMessage && (
          <p className="gallery-tour-entrance-message" role="status">
            {storageMessage}
          </p>
        )}
        <div className="gallery-tour-course-grid">
          {GALLERY_TOURS.map((tour, tourIndex) => {
            const artwork = getTourArtwork(tour.coverId);
            const saved = progress[tour.id];
            const hasSavedPosition = Boolean(
              saved && tour.stops.some((stop) => stop.artworkId === saved.workId),
            );
            const stopIndex = hasSavedPosition ? getTourStopIndex(tour, saved.workId) : 0;
            const reachedEnd = hasSavedPosition && stopIndex === tour.stops.length - 1;
            const startLabel = reachedEnd
              ? "最後の作品をもう一度"
              : hasSavedPosition
                ? "続きから巡る"
                : "このコースを巡る";
            const previewIndexes = [
              ...new Set([0, Math.floor(tour.stops.length / 2), tour.stops.length - 1]),
            ];
            const resumeArtwork = hasSavedPosition ? getTourArtwork(saved.workId) : undefined;

            return (
              <article
                className="gallery-tour-course"
                id={`gallery-tour-course-${tour.id}`}
                data-tour-id={tour.id}
                data-has-progress={hasSavedPosition || undefined}
                key={tour.id}
                style={
                  {
                    "--gallery-tour-course-accent": tour.accent,
                    ...tourGround(artwork, tourIndex % 2 ? "l" : "r"),
                  } as CSSProperties
                }
                aria-labelledby={`gallery-tour-title-${tour.id}`}
              >
                <div className="gallery-tour-course-visual">
                  {artwork && (
                    <figure
                      className="gallery-tour-course-mat"
                      style={{ "--tour-a": artwork.width / artwork.height } as CSSProperties}
                    >
                      <img
                        className="gallery-tour-course-cover"
                        {...tourFrameSources(artwork, openingWorkId)}
                        src={artwork.medium}
                        ref={restoreGalleryPrint}
                        onError={(event) => restoreGalleryPrint(event.currentTarget)}
                        width={artwork.width}
                        height={artwork.height}
                        alt={artwork.alt}
                        // Join the opening request while it is in flight. A deferred
                        // copy of the same print can require a second transfer in WebKit.
                        loading={artwork.id === openingWorkId ? "eager" : "lazy"}
                        decoding="async"
                      />
                      <figcaption>{artwork.title}</figcaption>
                    </figure>
                  )}
                </div>
                <div className="gallery-tour-course-body">
                  <span className="gallery-tour-course-number" aria-hidden="true">
                    {String(tourIndex + 1).padStart(2, "0")}
                  </span>
                  <h3 id={`gallery-tour-title-${tour.id}`} tabIndex={-1}>
                    {tour.title}
                  </h3>
                  <p className="gallery-tour-course-description">{tour.description}</p>
                  <div
                    className="gallery-tour-course-previews"
                    role="group"
                    aria-label={`${tour.title}の作品から巡る`}
                  >
                    {previewIndexes.map((index) => {
                      const preview = getTourArtwork(tour.stops[index].artworkId);
                      return preview ? (
                        <button
                          className="gallery-tour-course-preview"
                          type="button"
                          key={preview.id}
                          onClick={() => onStart(tour.id, preview.id)}
                          aria-label={`${tour.title}の${index + 1}点目「${preview.title}」から巡る`}
                        >
                          <span className="gallery-tour-course-preview-image">
                            <img
                              src={preview.preview}
                              width={preview.width}
                              height={preview.height}
                              alt=""
                              loading="lazy"
                              decoding="async"
                            />
                          </span>
                          <span className="gallery-tour-course-preview-caption">
                            <span>{String(index + 1).padStart(2, "0")}</span>
                            <span>{preview.title}</span>
                          </span>
                        </button>
                      ) : null;
                    })}
                  </div>
                  <details className="gallery-tour-course-observation">
                    <summary>最初の一枚の見どころ</summary>
                    <p>{phrases(tour.stops[0]?.note ?? "")}</p>
                  </details>
                  <div className="gallery-tour-course-bottom">
                    <div className="gallery-tour-course-position">
                      {/* The saved place in the course, as a ring (decorative:
                          the words beside it say the same). */}
                      {hasSavedPosition && (
                        <i
                          className="gallery-tour-ring-progress ring-progress"
                          aria-hidden="true"
                          style={
                            {
                              "--ring-p": ((stopIndex + 1) / tour.stops.length).toFixed(4),
                            } as CSSProperties
                          }
                        />
                      )}
                      <span>全{tour.stops.length}点</span>
                      {hasSavedPosition && (
                        <span>
                          {reachedEnd
                            ? "最後の作品まで到達"
                            : `再開位置 ${stopIndex + 1} / ${tour.stops.length}`}
                        </span>
                      )}
                    </div>
                    {resumeArtwork && (
                      <p className="gallery-tour-course-resume-work">
                        再開する作品：{resumeArtwork.title}
                      </p>
                    )}
                    {hasSavedPosition && (
                      <progress
                        className="gallery-tour-course-progress"
                        value={stopIndex + 1}
                        max={tour.stops.length}
                        aria-label={`${tour.title}の再開位置`}
                      />
                    )}
                    <div className="gallery-tour-course-actions">
                      <button
                        className="pk-primary"
                        data-metal="gold"
                        type="button"
                        onClick={() =>
                          onStart(tour.id, hasSavedPosition ? saved.workId : undefined)
                        }
                        aria-label={`${startLabel}：${tour.title}`}
                      >
                        {startLabel}
                        <span className="pk-arrow" aria-hidden="true">
                          →
                        </span>
                      </button>
                      {hasSavedPosition && stopIndex > 0 && (
                        <button
                          className="gallery-tour-action gallery-tour-action-text"
                          type="button"
                          onClick={() => onStart(tour.id)}
                          aria-label={`${tour.title}を最初から巡る`}
                        >
                          最初から巡る
                        </button>
                      )}
                      {hasSavedPosition && (
                        <button
                          className="gallery-tour-reset"
                          type="button"
                          onClick={(event) => {
                            event.currentTarget
                              .closest(".gallery-tour-course-actions")
                              ?.querySelector<HTMLButtonElement>(".pk-primary")
                              ?.focus({ preventScroll: true });
                            onReset(tour.id);
                          }}
                          aria-label={`${tour.title}の記録をリセット`}
                        >
                          記録をリセット
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>
      <QuoteExhibition />
    </div>
  );
}
