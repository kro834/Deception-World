import { useCallback, useRef, useState, type CSSProperties } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { GALLERY_ARTWORKS, type GalleryArtwork } from "@/components/gallery/gallery-data";
import { ExhibitionBar } from "@/components/exhibition/exhibition-bar";
import { ExhibitionStudio } from "@/components/exhibition/exhibition-studio";
import { ExhibitionArtworkBrowser } from "@/components/exhibition/exhibition-artwork-browser";
import { useExhibitionArtworkReady } from "@/lib/use-exhibition-artwork-ready";
import { normalizeExhibitionSearch } from "@/lib/gallery-route-search";
import { createWorldHead, WORLD_CORE_STYLESHEET_LINKS } from "@/lib/world-head";
import studioCssUrl from "@/styles-exhibition-studio.css?url";
import roomCssUrl from "@/styles-exhibition-room.css?url";
import ringGalleryCssUrl from "@/styles-ring-gallery.css?url";
import barCssUrl from "@/styles-exhibition-bar.css?url";

export const Route = createFileRoute("/exhibition")({
  validateSearch: normalizeExhibitionSearch,
  component: ExhibitionRoom,
  head: () =>
    createWorldHead({
      title: "原画のある展示室｜Deception World",
      description: "原画をそのまま飾り、額縁・ガラス・漆喰の壁・石床・照明を立体で鑑賞する展示室。",
      stylesheetLinks: [
        ...WORLD_CORE_STYLESHEET_LINKS,
        { rel: "stylesheet", href: studioCssUrl },
        { rel: "stylesheet", href: roomCssUrl },
        // The ring system on this page (2026-11-23), after every older skin.
        { rel: "stylesheet", href: ringGalleryCssUrl },
        // The unified header's box and gold paint (2026-11-26), after the ring sheet.
        { rel: "stylesheet", href: barCssUrl },
      ],
    }),
});

/** Keep original-image recovery available even when reduced motion disables the studio.
 * A failed HTML image and a failed 3D texture are independent requests. */
function ExhibitionArtworkView({
  artwork,
  number,
  ready,
}: {
  artwork: GalleryArtwork;
  number: string;
  ready: boolean;
}) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<"normal" | "error" | "retrying">("normal");
  const retryRef = useRef<HTMLButtonElement>(null);
  const settleOriginal = useCallback((loaded: boolean) => {
    const retry = retryRef.current;
    if (loaded && retry && document.activeElement === retry) {
      retry.closest<HTMLElement>("#exhibition-current-work")?.focus({ preventScroll: true });
    }
    setState(loaded ? "normal" : "error");
  }, []);
  const inspectOriginal = useCallback(
    (image: HTMLImageElement | null) => {
      // A deep-linked SSR image can finish (including a failure) before hydration.
      if (image?.complete) settleOriginal(image.naturalWidth > 0);
    },
    [settleOriginal],
  );
  const source = attempt ? `${artwork.full}?exhibition-retry=${attempt}` : artwork.full;
  return (
    <div className="exhibition-room-view" aria-label={`${number}の立体展示`}>
      <ExhibitionStudio
        immersive
        initialView="front"
        showEnlargeHint={false}
        artworkUrl={artwork.full}
        artworkWidth={artwork.width}
        artworkHeight={artwork.height}
        artworkReady={ready}
      >
        <img
          key={attempt}
          ref={inspectOriginal}
          className="exhibition-room-source"
          src={source}
          width={artwork.width}
          height={artwork.height}
          alt={artwork.alt}
          decoding="async"
          onLoad={() => settleOriginal(true)}
          onError={() => settleOriginal(false)}
        />
      </ExhibitionStudio>
      {state !== "normal" && (
        <p className="exhibition-studio-notice" role="status">
          {state === "retrying" ? "原画を再読み込みしています。" : "原画を読み込めませんでした。"}
          <button
            ref={retryRef}
            type="button"
            aria-disabled={state === "retrying"}
            onClick={() => {
              if (state !== "error") return;
              setState("retrying");
              setAttempt((current) => current + 1);
            }}
          >
            原画を再読み込み
          </button>
        </p>
      )}
    </div>
  );
}

function ExhibitionRoom() {
  const { work } = Route.useSearch();
  const navigate = Route.useNavigate();
  const shelfReturnRef = useRef<{ button: HTMLButtonElement; top: number } | null>(null);
  const previousRef = useRef<HTMLButtonElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const ready = useExhibitionArtworkReady();
  const index = Math.max(
    0,
    GALLERY_ARTWORKS.findIndex((art) => art.id === work),
  );
  const artwork = GALLERY_ARTWORKS[index];
  const number = String(index + 1).padStart(3, "0");
  const select = (id: string) =>
    void navigate({ search: { work: id }, replace: true, resetScroll: false });

  return (
    <div className="gallery-page exhibition-page">
      <ExhibitionBar />
      <main
        className="exhibition-room exhibition-room-curated dg-focus-scope"
        id="main"
        data-ring-chain="off"
        tabIndex={-1}
        data-skip-native-target=""
      >
        <header className="exhibition-room-heading dg-reveal">
          <i className="exhibition-ring-halo ring-halo ring-bounce" aria-hidden="true" />
          <div className="exhibition-room-heading-copy">
            <h1>原画のある、展示室。</h1>
            <p className="exhibition-room-lead">光と素材に囲まれて、一枚と向き合う。</p>
          </div>
          <div className="exhibition-room-entrances">
            <Link className="dg-control" to="/gallery">
              ギャラリーに戻る ↗
            </Link>
            <Link className="pk-primary" data-metal="gold" to="/gallery-tours">
              展示を巡る ↗
            </Link>
          </div>
        </header>
        <section
          className="exhibition-room-current"
          id="exhibition-current-work"
          tabIndex={-1}
          aria-labelledby="exhibition-current-title"
        >
          <ExhibitionArtworkView key={artwork.id} artwork={artwork} number={number} ready={ready} />
          <nav className="exhibition-room-adjacent" aria-label="展示する作品">
            <button
              type="button"
              ref={previousRef}
              className="dg-control"
              disabled={index === 0}
              onClick={(event) => {
                // The first work disables this button; keep keyboard focus on
                // the pair instead of letting it fall to the document.
                if (index === 1 && event.currentTarget === document.activeElement)
                  nextRef.current?.focus();
                select(GALLERY_ARTWORKS[index - 1].id);
              }}
            >
              <span>← 前の作品</span>
              <span>{GALLERY_ARTWORKS[index - 1]?.title ?? "最初の作品です"}</span>
            </button>
            <span className="exhibition-room-adjacent-number" aria-hidden="true">
              {number}
            </span>
            <button
              type="button"
              ref={nextRef}
              className="dg-control"
              disabled={index === GALLERY_ARTWORKS.length - 1}
              onClick={(event) => {
                if (
                  index === GALLERY_ARTWORKS.length - 2 &&
                  event.currentTarget === document.activeElement
                )
                  previousRef.current?.focus();
                select(GALLERY_ARTWORKS[index + 1].id);
              }}
            >
              <span>次の作品 →</span>
              <span>{GALLERY_ARTWORKS[index + 1]?.title ?? "最後の作品です"}</span>
            </button>
          </nav>
          <div className="exhibition-room-work-heading">
            <div className="exhibition-room-work-title" aria-live="polite" aria-atomic="true">
              {/* Ring system (2026-11-23): the number's ring is lit by its place
                among the works. */}
              <p
                className="exhibition-room-work-number exhibition-ring-number"
                style={
                  {
                    "--ring-p": ((index + 1) / GALLERY_ARTWORKS.length).toFixed(4),
                  } as CSSProperties
                }
              >
                <span>{number}</span> / {GALLERY_ARTWORKS.length}
              </p>
              <h2 id="exhibition-current-title">{artwork.title}</h2>
            </div>
            <div className="exhibition-room-caption">
              <p>{artwork.alt}</p>
              <a href={artwork.full} target="_blank" rel="noreferrer">
                原画を別のタブで開く ↗
              </a>
            </div>
            <div className="exhibition-room-choose">
              <label>
                <span>展示する原画</span>
                <select value={artwork.id} onChange={(event) => select(event.currentTarget.value)}>
                  {GALLERY_ARTWORKS.map((art, position) => (
                    <option key={art.id} value={art.id}>
                      {String(position + 1).padStart(3, "0")} — {art.title}
                    </option>
                  ))}
                </select>
              </label>
              <a
                className="dg-control"
                href="#exhibition-shelf-heading"
                onClick={(event) => {
                  const origin = shelfReturnRef.current;
                  if (
                    !origin?.button.isConnected ||
                    event.metaKey ||
                    event.ctrlKey ||
                    event.shiftKey ||
                    event.altKey
                  )
                    return;
                  event.preventDefault();
                  origin.button.focus({ preventScroll: true });
                  // The exhibit can resize above the shelf when a new work comes in.
                  // Return to the same thumbnail at its previous viewport position.
                  const bounds = origin.button.getBoundingClientRect();
                  const bar = origin.button
                    .closest(".exhibition-page")
                    ?.querySelector(".gallery-topbar");
                  const top = Math.max(0, bar?.getBoundingClientRect().bottom ?? 0);
                  const visible =
                    Math.min(innerHeight, origin.top + bounds.height) - Math.max(top, origin.top);
                  // A rotated or resized viewport may no longer contain the old position.
                  const target =
                    visible >= Math.min(44, bounds.height, innerHeight - top)
                      ? origin.top
                      : Math.max(top, Math.min(origin.top, innerHeight - bounds.height));
                  window.scrollBy({
                    top: bounds.top - target,
                    behavior: "instant",
                  });
                }}
              >
                画像から選ぶ ↓
              </a>
            </div>
          </div>
        </section>
        <ExhibitionArtworkBrowser
          currentIndex={index}
          onSelect={(id, button) => {
            shelfReturnRef.current = { button, top: button.getBoundingClientRect().top };
            select(id);
          }}
        />
        <p className="exhibition-room-ending">
          <Link className="pk-primary" data-metal="gold" to="/gallery">
            ギャラリーへ
            <span className="pk-arrow" aria-hidden="true">
              →
            </span>
          </Link>
        </p>
      </main>
    </div>
  );
}
