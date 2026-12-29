import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  type TouchEvent,
} from "react";
import { useRouter } from "@tanstack/react-router";
import { GuardedLink } from "@/components/load-gate";
import { SideMenuLayer, SideMenuTrigger } from "@/components/world/world-chrome";
import { useWorldMode } from "@/components/world/use-world-mode";
import { WORLD_ENTER_ASSETS } from "@/lib/asset-loader";
import { acquireViewportScrollLock } from "@/lib/viewport-scroll-lock.js";
import { watchRemovedImages } from "@/lib/release-pending-images.js";
import {
  POSTER_DEADLINE_MS,
  SAGA_CINEMA_FILMS,
  SAGA_CINEMA_LOGO,
  SAGA_CINEMA_LOGO_SIZES,
  SAGA_CINEMA_LOGO_SRCSET,
  SAGA_CINEMA_TITLE,
  cinemaDownload,
  cinemaNumber,
  cinemaPosterAlt,
  cinemaViewHash,
  cinemaWrap,
  loadCinemaPoster,
  readCinemaViewHash,
} from "./saga-cinema-data";
import { useCinemaMotion, useCinemaPreferences } from "./use-cinema-motion";
import { PagePeak } from "@/components/peak/page-peak";
import { filmPlate, filmPlateStyle } from "@/lib/film-plates";
import { fieldOn } from "@/lib/plate";
import { noteBackdropPress, pressBeganOnBackdrop } from "@/lib/backdrop-press";

/* The first poster's right edge (#8a5f48), a quarter of it in the site's ink. */
const INTRO_GROUND = "#251d1d";

/* The last poster's left edge (#292f40), the same way. */
const ENDING_GROUND = "#131823";

/* The light each poster is built with: firelight for the first and the third. */
const POSTER_LIGHT = ["gold", "ice", "gold", "ice"] as const;

const POSTER_RETRY_MESSAGE = "画像を読み込めませんでした。もう一度作品を選んでください。";

function syncGalleryThumbnail(image: HTMLImageElement | null) {
  if (image?.complete) image.style.visibility = image.naturalWidth > 0 ? "" : "hidden";
}

function useNativeDialog(ref: RefObject<HTMLDialogElement | null>, open: boolean) {
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  }, [ref, open]);
}

// Alt/Cmd + arrow is the browser's own Back/Forward (and text navigation);
// the film and poster arrows leave it alone.
function hasNavigationModifier(event: KeyboardEvent<HTMLElement>) {
  return event.altKey || event.ctrlKey || event.metaKey;
}

function WorldReturn({
  className,
  beforeNavigate,
  children,
}: {
  className: string;
  beforeNavigate: () => void;
  children: ReactNode;
}) {
  return (
    <GuardedLink
      className={className}
      to="/world"
      hash="top"
      transition="dream"
      assets={WORLD_ENTER_ASSETS}
      beforeNavigate={beforeNavigate}
      aria-label="ディセプションワールドへ戻る"
    >
      {children}
    </GuardedLink>
  );
}

/* A section's label: its number (the header's order) as a mark, and its
   Japanese name as the section's heading (owner, 2026-10-23: 「不要なセカンダリ
   ラベルや説明を避ける」 — the English title that repeated the header's
   navigation went). */
function SectionLabel({ number, children }: { number: string; children: ReactNode }) {
  return (
    <div className="section-label">
      <span aria-hidden="true">{number}</span>
      <h2>{children}</h2>
    </div>
  );
}

export function SagaCinema() {
  useWorldMode();
  const router = useRouter();
  const pageRef = useRef<HTMLDivElement>(null);
  const heroRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const detailRef = useRef<HTMLDialogElement>(null);
  const galleryRef = useRef<HTMLDialogElement>(null);
  const galleryPosterRef = useRef<HTMLImageElement>(null);
  const detailPosterRef = useRef<HTMLButtonElement>(null);
  const mountedRef = useRef(true);
  const selectionRef = useRef(0);
  const requestedHeroRef = useRef(3);
  const committedHeroRef = useRef(3);
  const autoSelectionRef = useRef(-1);
  const galleryFromDetailRef = useRef(false);
  const viewOriginRef = useRef({ hash: "", fromLink: false });
  const releaseScrollLockRef = useRef<(() => void) | null>(null);
  const timersRef = useRef(new Set<ReturnType<typeof setTimeout>>());
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const touchRef = useRef<{ id: number; x: number; y: number } | null>(null);
  const [heroIndex, setHeroIndex] = useState(3);
  const [heroChanging, setHeroChanging] = useState(false);
  const [detailIndex, setDetailIndex] = useState(0);
  const [galleryIndex, setGalleryIndex] = useState(0);
  const [galleryRetry, setGalleryRetry] = useState<{ index: number; attempt: number } | null>(null);
  const [galleryPosterFailed, setGalleryPosterFailed] = useState(false);
  const [automatic, setAutomatic] = useState(false);
  const [manualPending, setManualPending] = useState(false);
  const [heroVisible, setHeroVisible] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [toast, setToast] = useState("");
  const { calm, ready, visible } = useCinemaPreferences();
  const modalOpen = detailOpen || galleryOpen;
  // If rotation is enabled during a manual load, start its clock and progress
  // bar from the chosen poster, even when that load takes longer than a turn.
  const autoRunning =
    automatic && !manualPending && heroVisible && visible && !modalOpen && !menuOpen && !calm;
  const hero = SAGA_CINEMA_FILMS[heroIndex];
  const detail = SAGA_CINEMA_FILMS[detailIndex];
  const gallery = SAGA_CINEMA_FILMS[galleryIndex];
  const galleryPosterSource =
    galleryRetry?.index === galleryIndex
      ? `${gallery.image}?poster-retry=${galleryRetry.attempt}`
      : gallery.image;

  useLayoutEffect(() => {
    if (!modalOpen) return;
    const release = acquireViewportScrollLock({ freezeBody: true });
    releaseScrollLockRef.current = release;
    return () => {
      release();
      if (releaseScrollLockRef.current === release) releaseScrollLockRef.current = null;
    };
  }, [modalOpen]);
  useNativeDialog(detailRef, detailOpen);
  useNativeDialog(galleryRef, galleryOpen);
  useLayoutEffect(() => {
    if (!galleryOpen) return;
    // A second finger can land on a caption or the portalled Zeus button
    // and lift before the finger on the poster moves.
    const cancelMultiTouch = (event: globalThis.TouchEvent) => {
      if (event.touches.length > 1) touchRef.current = null;
    };
    const options = { capture: true, passive: true };
    window.addEventListener("touchstart", cancelMultiTouch, options);
    return () => {
      window.removeEventListener("touchstart", cancelMultiTouch, options);
      touchRef.current = null;
    };
  }, [galleryOpen]);
  useEffect(() => watchRemovedImages(galleryRef.current), []);
  useLayoutEffect(() => {
    const image = galleryPosterRef.current;
    if (!galleryOpen || !image) {
      setGalleryPosterFailed(false);
      return;
    }
    const complete = image.complete;
    setGalleryPosterFailed(complete && image.naturalWidth === 0);
    if (complete) return;

    const deadline = setTimeout(() => {
      setGalleryPosterFailed(!image.complete || image.naturalWidth === 0);
    }, POSTER_DEADLINE_MS);
    const settle = (event: Event) => {
      clearTimeout(deadline);
      setGalleryPosterFailed(event.type === "error");
    };
    image.addEventListener("load", settle);
    image.addEventListener("error", settle);
    return () => {
      clearTimeout(deadline);
      image.removeEventListener("load", settle);
      image.removeEventListener("error", settle);
    };
  }, [galleryOpen, galleryPosterSource]);
  useCinemaMotion(
    pageRef,
    canvasRef,
    heroIndex,
    calm,
    ready,
    modalOpen || menuOpen || !visible || !heroVisible,
  );

  const showToast = useCallback((message: string) => {
    if (!mountedRef.current) return;
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast(message);
    toastTimerRef.current = setTimeout(() => {
      if (mountedRef.current) setToast("");
    }, 3500);
  }, []);

  const setCinemaFragment = (hash: string, landAtSection = false) => {
    if (window.location.hash === hash) return;
    void router.navigate({
      to: "/saga-cinema",
      search: true,
      hash: hash.slice(1),
      replace: true,
      resetScroll: false,
      hashScrollIntoView: landAtSection,
    });
  };

  const closeAll = useCallback(() => {
    selectionRef.current += 1;
    requestedHeroRef.current = committedHeroRef.current;
    setManualPending(false);
    setHeroChanging(false);
    galleryFromDetailRef.current = false;
    [galleryRef, detailRef].forEach((ref) => {
      if (ref.current?.open) ref.current.close();
    });
    releaseScrollLockRef.current?.();
    releaseScrollLockRef.current = null;
    setGalleryOpen(false);
    setDetailOpen(false);
    setMenuOpen(false);
  }, []);

  useEffect(() => {
    const applyFragment = () => {
      const target =
        window.location.pathname === "/saga-cinema"
          ? readCinemaViewHash(window.location.hash)
          : null;
      if (!target) {
        closeAll();
        return;
      }
      galleryFromDetailRef.current = false;
      setMenuOpen(false);
      viewOriginRef.current = {
        hash: target.view === "film" ? "#films" : "#visuals",
        fromLink: true,
      };
      if (target.view === "film") {
        setGalleryOpen(false);
        setDetailIndex(target.index);
        setDetailOpen(true);
      } else {
        setDetailOpen(false);
        setGalleryIndex(target.index);
        setGalleryOpen(true);
      }
    };
    const stopHistory = router.history.subscribe(({ action }) => {
      if (!["BACK", "FORWARD", "GO"].includes(action.type)) return;
      applyFragment();
    });
    applyFragment();
    return stopHistory;
  }, [router, closeAll]);

  useEffect(() => {
    mountedRef.current = true;
    const timers = timersRef.current;
    return () => {
      mountedRef.current = false;
      selectionRef.current += 1;
      timers.forEach((timer) => clearTimeout(timer));
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      [galleryRef, detailRef].forEach((ref) => {
        if (ref.current?.open) ref.current.close();
      });
    };
  }, []);

  useEffect(() => {
    if (!heroRef.current || !("IntersectionObserver" in window)) return;
    let active = true;
    const observer = new IntersectionObserver(
      (entries) => {
        // A single delivery may contain both the entry and the exit of this hero.
        const last = entries.at(-1);
        if (active && last) setHeroVisible(last.isIntersecting);
      },
      { rootMargin: "0px 0px -8%", threshold: 0 },
    );
    observer.observe(heroRef.current);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, []);

  useEffect(() => {
    if (!calm) return;
    setAutomatic(false);
  }, [calm]);

  const selectHero = useCallback(
    async (value: number, manual = false) => {
      const index = cinemaWrap(value);
      const selection = ++selectionRef.current;
      requestedHeroRef.current = index;
      // A superseded fade must not hide the current artwork while the next one loads.
      setHeroChanging(false);
      if (manual) {
        setManualPending(true);
        setAutomatic(false);
      } else autoSelectionRef.current = selection;
      try {
        await loadCinemaPoster(index);
      } catch {
        if (!mountedRef.current || selection !== selectionRef.current) return;
        requestedHeroRef.current = committedHeroRef.current;
        setManualPending(false);
        setHeroChanging(false);
        setAutomatic(false);
        showToast(POSTER_RETRY_MESSAGE);
        return;
      }
      if (!mountedRef.current || selection !== selectionRef.current) return;
      if (!calm) {
        setHeroChanging(true);
        await new Promise<void>((resolve) => {
          const timer = setTimeout(() => {
            timersRef.current.delete(timer);
            resolve();
          }, 170);
          timersRef.current.add(timer);
        });
      }
      if (!mountedRef.current || selection !== selectionRef.current) return;
      committedHeroRef.current = index;
      setHeroIndex(index);
      setManualPending(false);
      setHeroChanging(false);
    },
    [calm, showToast],
  );

  // Pausing (a dialog or the menu opens, the page hides, the hero scrolls away,
  // or the rotation is switched off) also drops an automatic change that is
  // still loading; otherwise it would land unseen behind the pause.
  useLayoutEffect(() => {
    if (autoRunning) return;
    if (autoSelectionRef.current !== selectionRef.current) return;
    if (requestedHeroRef.current === committedHeroRef.current) return;
    selectionRef.current += 1;
    requestedHeroRef.current = committedHeroRef.current;
    setHeroChanging(false);
  }, [autoRunning]);

  useEffect(() => {
    if (!autoRunning) return;
    const timer = setTimeout(() => {
      void selectHero(heroIndex + 1);
    }, 6500);
    return () => clearTimeout(timer);
  }, [autoRunning, heroIndex, selectHero]);

  const chapterKeyboard = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    if (hasNavigationModifier(event)) return;
    event.preventDefault();
    const index = cinemaWrap(requestedHeroRef.current + (event.key === "ArrowRight" ? 1 : -1));
    void selectHero(index, true);
    event.currentTarget
      .querySelector<HTMLButtonElement>(`button[data-chapter="${index}"]`)
      ?.focus({ preventScroll: true });
  };

  const openDetail = (index: number) => {
    viewOriginRef.current = { hash: window.location.hash, fromLink: false };
    const next = cinemaWrap(index);
    setDetailIndex(next);
    setDetailOpen(true);
    setCinemaFragment(cinemaViewHash("film", next));
  };
  const changeDetail = (index: number) => {
    const next = cinemaWrap(index);
    setDetailIndex(next);
    setCinemaFragment(cinemaViewHash("film", next));
    if (detailRef.current) detailRef.current.scrollTop = 0;
  };
  const dismissDetail = () => {
    setDetailOpen(false);
    setCinemaFragment(viewOriginRef.current.hash, viewOriginRef.current.fromLink);
  };
  const selectGallery = (index: number) => {
    const next = cinemaWrap(index);
    if (galleryOpen && next === galleryIndex && galleryPosterFailed) {
      setGalleryRetry((previous) => ({ index: next, attempt: (previous?.attempt ?? 0) + 1 }));
    }
    setGalleryIndex(next);
    setCinemaFragment(cinemaViewHash("poster", next));
  };
  const openGallery = (index: number, fromDetail = false) => {
    if (!fromDetail) viewOriginRef.current = { hash: window.location.hash, fromLink: false };
    galleryFromDetailRef.current = fromDetail;
    selectGallery(index);
    setGalleryOpen(true);
  };
  const dismissGallery = () => {
    setGalleryOpen(false);
    if (galleryFromDetailRef.current) setCinemaFragment(cinemaViewHash("film", detailIndex));
    else setCinemaFragment(viewOriginRef.current.hash, viewOriginRef.current.fromLink);
  };
  const galleryClosed = () => {
    if (galleryRef.current?.open) return;
    if (galleryFromDetailRef.current && detailRef.current?.open)
      detailPosterRef.current?.focus({ preventScroll: true });
    galleryFromDetailRef.current = false;
  };
  const galleryTouchEnd = (event: TouchEvent<HTMLDivElement>) => {
    const start = touchRef.current;
    touchRef.current = null;
    const touch = event.changedTouches[0];
    if (
      !start ||
      event.touches.length !== 0 ||
      event.changedTouches.length !== 1 ||
      touch.identifier !== start.id
    )
      return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.5)
      selectGallery(galleryIndex + (dx < 0 ? 1 : -1));
  };
  const shareSite = async () => {
    const data = {
      title: SAGA_CINEMA_TITLE,
      url: new URL("/saga-cinema", window.location.origin).href,
    };
    try {
      if (navigator.share) await navigator.share(data);
      else {
        await navigator.clipboard.writeText(data.url);
        showToast("サイトのURLをコピーしました");
      }
    } catch (error) {
      // A second press while the share sheet is open rejects with
      // InvalidStateError: that sheet is the answer, not a failure. (No lock
      // here: a share promise that never settles would leave the button dead.)
      if (
        !(error instanceof Error) ||
        (error.name !== "AbortError" && error.name !== "InvalidStateError")
      )
        showToast("アドレスバーからURLをコピーできます");
    }
  };

  return (
    <>
      <div
        ref={pageRef}
        className="saga-cinema"
        data-chapter={heroIndex + 1}
        data-motion={calm ? "calm" : "full"}
      >
        <canvas ref={canvasRef} id="atmosphere" aria-hidden="true" />
        <div id="site-shell">
          <header className="site-header">
            <a className="site-brand" href="#top" aria-label="仮面ライダーサーガ トップ">
              <span className="brand-mark" aria-hidden="true">
                DW
              </span>
              <span>
                <span className="brand-name">KAMEN RIDER SAGA</span>
              </span>
            </a>
            <nav className="desktop-nav" aria-label="メインナビゲーション">
              <a href="#introduction">
                <span>01</span> INTRODUCTION
              </a>
              <a href="#films">
                <span>02</span> FILMS
              </a>
              <a href="#visuals">
                <span>03</span> VISUALS
              </a>
            </nav>
            <WorldReturn className="world-return-link" beforeNavigate={closeAll}>
              <span>← WORLD</span>
              <span>本編へ</span>
            </WorldReturn>
            <SideMenuTrigger className="menu-button" open={menuOpen} onOpenChange={setMenuOpen} />
          </header>
          <main id="main" className="dg-focus-scope" tabIndex={-1} data-skip-native-target="">
            <i className="dg-rail" aria-hidden="true" />
            <section
              ref={heroRef}
              className="hero"
              id="top"
              aria-label="映画4部作 メインビジュアル"
            >
              <div className="hero-backdrop" aria-hidden="true">
                <img
                  id="hero-backdrop"
                  className={heroChanging ? "changing" : undefined}
                  src={hero.image}
                  alt=""
                  width="853"
                  height="1280"
                />
              </div>
              <div className="hero-proscenium" aria-hidden="true" />
              <div className="hero-rings" aria-hidden="true" />
              <div className="hero-layout">
                <div className="hero-copy">
                  <p className="hero-project">本編リメイク 映画4部作</p>
                  <h1 className="logo-crop">
                    <img
                      src={SAGA_CINEMA_LOGO}
                      srcSet={SAGA_CINEMA_LOGO_SRCSET}
                      sizes={SAGA_CINEMA_LOGO_SIZES}
                      width="1536"
                      height="1024"
                      alt="仮面ライダーサーガ"
                      fetchPriority="high"
                    />
                  </h1>
                  <p className="hero-catch">
                    四つの映画で、
                    <br />
                    サーガは新たな姿へ。
                  </p>
                  <p className="hero-description">
                    「邂逅」「覚醒」「激情」「終末」。
                    <br />
                    本編を映画4部作として、新たに描く。
                  </p>
                  <div className="hero-actions">
                    <a className="frame-button" href="#films">
                      4部作を見る <span>↗</span>
                    </a>
                    <button
                      className="text-button"
                      id="hero-gallery"
                      onClick={() => openGallery(heroIndex)}
                    >
                      ポスターを見る <span>＋</span>
                    </button>
                  </div>
                </div>
                <div className="hero-poster-area">
                  <button
                    className="hero-poster frame"
                    id="hero-poster"
                    aria-label={`${hero.part} ${hero.title}のポスターを拡大`}
                    onClick={() => openGallery(heroIndex)}
                  >
                    <img
                      id="hero-image"
                      className={heroChanging ? "changing" : undefined}
                      src={hero.image}
                      width="853"
                      height="1280"
                      alt={cinemaPosterAlt(heroIndex)}
                      fetchPriority="high"
                    />
                    <span className="poster-zoom" aria-hidden="true">
                      ＋
                    </span>
                  </button>
                  {/* Automatic changes stay silent; a reader's own choice is announced. */}
                  <div
                    className="poster-caption"
                    aria-live={automatic ? "off" : "polite"}
                    aria-atomic="true"
                  >
                    <span id="hero-chapter">{hero.part}</span>
                    <span id="hero-title">{hero.title}</span>
                  </div>
                  <div className="poster-controls" onKeyDown={chapterKeyboard}>
                    <button
                      id="hero-prev"
                      aria-label="前の作品"
                      onClick={() => {
                        void selectHero(requestedHeroRef.current - 1, true);
                      }}
                    >
                      ←
                    </button>
                    <div className="chapter-switch" aria-label="作品を選ぶ">
                      {SAGA_CINEMA_FILMS.map((film, index) => (
                        <button
                          key={film.slug}
                          data-chapter={index}
                          aria-label={`${film.part} ${film.title}`}
                          aria-pressed={heroIndex === index}
                          onClick={() => {
                            void selectHero(index, true);
                          }}
                        >
                          {cinemaNumber(index)}
                        </button>
                      ))}
                    </div>
                    <button
                      id="hero-next"
                      aria-label="次の作品"
                      onClick={() => {
                        void selectHero(requestedHeroRef.current + 1, true);
                      }}
                    >
                      →
                    </button>
                  </div>
                  <button
                    id="auto-play"
                    className="auto-play"
                    aria-pressed={automatic}
                    onClick={() => {
                      if (calm) showToast("動きを減らす設定が有効です。番号から作品を選べます。");
                      else setAutomatic((value) => !value);
                    }}
                  >
                    <span className="play-icon" aria-hidden="true">
                      {automatic ? "Ⅱ" : "▷"}
                    </span>{" "}
                    自動切替 <span id="auto-label">{automatic ? "ON" : "OFF"}</span>
                  </button>
                </div>
              </div>
              <div className="chapter-reel" aria-label="四部作をめぐる" onKeyDown={chapterKeyboard}>
                {SAGA_CINEMA_FILMS.map((film, index) => (
                  <button
                    key={film.slug}
                    data-chapter={index}
                    aria-label={`${film.part} ${film.title}`}
                    aria-pressed={heroIndex === index}
                    onClick={() => {
                      void selectHero(index, true);
                    }}
                  >
                    <img src={film.image} width="853" height="1280" alt="" loading="lazy" />
                    <span>{film.part}</span>
                    <strong>{film.title}</strong>
                  </button>
                ))}
              </div>
              <div
                className="chapter-reel-timeline"
                data-running={autoRunning ? "true" : "false"}
                data-active-chapter={heroIndex + 1}
                aria-hidden="true"
              >
                <span className="chapter-reel-ticks" />
                <i
                  key={`${heroIndex}-${autoRunning ? "run" : "hold"}`}
                  className="chapter-reel-progress"
                />
              </div>
              <div className="hero-floor">
                <a href="#introduction" aria-label="作品について">
                  <span aria-hidden="true">↓</span>
                </a>
                <span>
                  邂逅 <i>/</i> 覚醒 <i>/</i> 激情 <i>/</i> 終末
                </span>
              </div>
            </section>
            <section
              className="intro section pk-field"
              id="introduction"
              {...fieldOn(INTRO_GROUND)}
            >
              <SectionLabel number="01">作品について</SectionLabel>
              <div className="intro-layout" data-reveal>
                <div className="intro-art">
                  <div className="intro-art-image">
                    <img
                      src={SAGA_CINEMA_FILMS[0].image}
                      alt="桜と街並みを背景に立つサーガ"
                      width="853"
                      height="1280"
                      loading="lazy"
                    />
                  </div>
                </div>
                <div className="intro-copy">
                  <h3>
                    あの物語を、
                    <br />
                    新たな映画体験へ。
                  </h3>
                  <div className="intro-paragraphs">
                    <p>
                      『仮面ライダーサーガ』の本編を、
                      <br />
                      映画4部作としてリメイク。
                    </p>
                    <p>
                      第一部「邂逅」。
                      <br />
                      第二部「覚醒」。
                      <br />
                      第三部「激情」。
                      <br />
                      そして、第四部「終末」。
                    </p>
                    <p>
                      四つの作品からなる、
                      <br />
                      新たなサーガをここから。
                    </p>
                  </div>
                  <a className="text-button" href="#films">
                    作品ラインナップ <span>↓</span>
                  </a>
                  <span className="intro-numeral" aria-hidden="true">
                    I—IV
                  </span>
                </div>
              </div>
            </section>
            <section className="films section" id="films">
              <SectionLabel number="02">映画4部作</SectionLabel>
              <div className="film-programme">
                <div className="section-heading" data-reveal>
                  <h3>邂逅から、終末へ。</h3>
                </div>
                <div className="film-grid">
                  {SAGA_CINEMA_FILMS.map((film, index) => (
                    <button
                      key={film.slug}
                      className="film-card"
                      data-detail={index}
                      data-reveal
                      aria-haspopup="dialog"
                      onClick={() => openDetail(index)}
                    >
                      <div
                        className="film-poster pk-plate"
                        style={filmPlateStyle(film.image)}
                        data-ring-chain="off"
                      >
                        <img
                          data-peak={POSTER_LIGHT[index]}
                          src={film.image}
                          width="853"
                          height="1280"
                          loading="lazy"
                          alt={cinemaPosterAlt(index)}
                        />
                      </div>
                      <div className="film-card-top pk-words">
                        <span>{film.part}</span>
                        <span className="film-open" aria-hidden="true">
                          ↗
                        </span>
                      </div>
                      <div className="film-name pk-words">
                        <h4>{film.title}</h4>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </section>
            <section
              className="visuals section pk-field"
              id="visuals"
              {...fieldOn(filmPlate(SAGA_CINEMA_FILMS[1].image).edges.l)}
            >
              <SectionLabel number="03">ビジュアル</SectionLabel>
              <div className="visual-layout" data-reveal>
                <div className="visual-copy">
                  <h3>
                    一枚から、
                    <br />
                    世界は広がる。
                  </h3>
                  <p>
                    4部作のメインビジュアルを、
                    <br />
                    大きな画面で。
                  </p>
                  <button className="frame-button" id="open-gallery" onClick={() => openGallery(0)}>
                    ギャラリーを開く <span>↗</span>
                  </button>
                </div>
                <button
                  className="visual-feature"
                  id="visual-feature"
                  aria-label="第二部 覚醒のビジュアルを拡大"
                  onClick={() => openGallery(1)}
                >
                  <img
                    src={SAGA_CINEMA_FILMS[1].image}
                    width="853"
                    height="1280"
                    alt="第二部『覚醒』、水面と宙に浮かぶ遺跡のビジュアル"
                    loading="lazy"
                  />
                  <div className="visual-feature-caption">
                    <span>II / 覚醒</span>
                    <span aria-hidden="true">＋</span>
                  </div>
                </button>
              </div>
            </section>
            <section className="information section" id="information">
              <SectionLabel number="04">公開情報</SectionLabel>
              <div className="information-content" data-reveal>
                <h3>
                  映画『仮面ライダーサーガ』
                  <br />
                  本編リメイク 全4部作
                </h3>
                <div className="information-rows">
                  <div>
                    <span>公開日</span>
                    <p>未発表</p>
                  </div>
                  <div>
                    <span>ラインナップ</span>
                    <p>邂逅 ／ 覚醒 ／ 激情 ／ 終末</p>
                  </div>
                </div>
              </div>
            </section>
            <PagePeak />
          </main>
          <footer
            className="site-footer pk-field"
            {...fieldOn(ENDING_GROUND)}
          >
            {/* The last film's sky closes the page. */}
            <img
              className="footer-sky"
              src={SAGA_CINEMA_FILMS[3].image}
              width="853"
              height="1280"
              alt=""
              loading="lazy"
              decoding="async"
            />
            <div className="footer-top">
              <a href="#top" className="footer-brand">
                KAMEN RIDER SAGA
              </a>
              <div className="footer-actions">
                <WorldReturn className="text-button" beforeNavigate={closeAll}>
                  ディセプションへ戻る <span>↗</span>
                </WorldReturn>
                <button
                  className="text-button"
                  id="share-site"
                  onClick={() => {
                    void shareSite();
                  }}
                >
                  SHARE <span>↗</span>
                </button>
                <a className="text-button" href="#top">
                  TOP <span>↑</span>
                </a>
              </div>
            </div>
            <div className="footer-bottom">
              <p>{SAGA_CINEMA_TITLE}</p>
              <span>邂逅・覚醒・激情・終末</span>
            </div>
          </footer>
        </div>
        <dialog
          ref={detailRef}
          id="film-dialog"
          className="film-dialog dg-dialog"
          aria-labelledby="dialog-title"
          onCancel={(event) => {
            event.preventDefault();
            dismissDetail();
          }}
          onKeyDown={(event) => {
            if (hasNavigationModifier(event)) return;
            if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
              event.preventDefault();
              changeDetail(detailIndex + (event.key === "ArrowRight" ? 1 : -1));
            }
          }}
          onPointerDown={noteBackdropPress}
          onClick={(event) => {
            if (event.target !== event.currentTarget || !pressBeganOnBackdrop(event)) return;
            const bounds = event.currentTarget.getBoundingClientRect();
            if (
              event.clientX < bounds.left ||
              event.clientX > bounds.right ||
              event.clientY < bounds.top ||
              event.clientY > bounds.bottom
            )
              dismissDetail();
          }}
        >
          <button
            className="close-button"
            data-close
            aria-label="作品情報を閉じる"
            onClick={dismissDetail}
          >
            ×
          </button>
          <div className="dialog-layout">
            <button
              ref={detailPosterRef}
              id="detail-poster-button"
              className="detail-poster-button"
              aria-label="ポスターを拡大"
              onClick={() => openGallery(detailIndex, true)}
            >
              <img
                id="dialog-image"
                src={detail.image}
                loading={detailOpen ? "eager" : "lazy"}
                width="853"
                height="1280"
                alt={cinemaPosterAlt(detailIndex)}
              />
              <span>ポスターを拡大 ＋</span>
            </button>
            <div className="dialog-copy">
              <p id="dialog-part" className="dialog-part">
                {detail.part}
              </p>
              <h2 id="dialog-title">{detail.title}</h2>
              <p className="dialog-project">
                仮面ライダーサーガ
                <br />
                本編リメイク 映画4部作
              </p>
              <dl className="detail-data">
                <div>
                  <dt>作品</dt>
                  <dd id="dialog-fulltitle">仮面ライダーサーガ {detail.title}</dd>
                </div>
                <div>
                  <dt>公開日</dt>
                  <dd>未発表</dd>
                </div>
              </dl>
              <a
                id="detail-download"
                className="text-button"
                href={detail.image}
                download={cinemaDownload(detailIndex)}
              >
                ポスターを保存 <span>↓</span>
              </a>
              <div className="detail-navigation">
                <button
                  id="previous-film"
                  aria-label="前の作品"
                  onClick={() => changeDetail(detailIndex - 1)}
                >
                  ←
                </button>
                <span
                  id="detail-counter"
                  aria-live="polite"
                  aria-atomic="true"
                  aria-label={`${detail.part}『${detail.title}』`}
                >
                  {cinemaNumber(detailIndex)} / 04
                </span>
                <button
                  id="next-film"
                  aria-label="次の作品"
                  onClick={() => changeDetail(detailIndex + 1)}
                >
                  →
                </button>
              </div>
            </div>
          </div>
        </dialog>
        <dialog
          ref={galleryRef}
          id="gallery-dialog"
          className="gallery-dialog"
          aria-label="メインビジュアル ギャラリー"
          onClose={galleryClosed}
          onCancel={(event) => {
            event.preventDefault();
            dismissGallery();
          }}
          onKeyDown={(event) => {
            if (hasNavigationModifier(event)) return;
            if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
              event.preventDefault();
              event.stopPropagation();
              selectGallery(galleryIndex + (event.key === "ArrowRight" ? 1 : -1));
            }
          }}
        >
          <div className="gallery-top">
            <p id="gallery-caption" aria-live="polite" aria-atomic="true">
              {gallery.part}『{gallery.title}』
            </p>
            <button
              className="close-button"
              data-close
              aria-label="ギャラリーを閉じる"
              onClick={dismissGallery}
            >
              ×
            </button>
          </div>
          <div
            className="gallery-stage"
            id="gallery-stage"
            onTouchStart={(event) => {
              // A pinch-zoomed page is panned, not swiped: a one-finger move
              // there must not switch to another visual.
              const touch = event.touches[0];
              touchRef.current =
                event.touches.length === 1 && (window.visualViewport?.scale ?? 1) <= 1.01
                  ? { id: touch.identifier, x: touch.clientX, y: touch.clientY }
                  : null;
            }}
            onTouchEnd={galleryTouchEnd}
            onTouchCancel={() => {
              touchRef.current = null;
            }}
          >
            <button
              id="gallery-prev"
              className="gallery-arrow previous"
              aria-label="前のビジュアル"
              onClick={() => selectGallery(galleryIndex - 1)}
            >
              ←
            </button>
            <img
              id="gallery-image"
              ref={galleryPosterRef}
              key={galleryPosterSource}
              src={galleryPosterSource}
              loading={galleryOpen ? "eager" : "lazy"}
              width="853"
              height="1280"
              alt={cinemaPosterAlt(galleryIndex)}
              data-failed={galleryPosterFailed || undefined}
            />
            {galleryOpen && galleryPosterFailed && (
              <p className="gallery-poster-error" role="status">{POSTER_RETRY_MESSAGE}</p>
            )}
            <button
              id="gallery-next"
              className="gallery-arrow next"
              aria-label="次のビジュアル"
              onClick={() => selectGallery(galleryIndex + 1)}
            >
              →
            </button>
          </div>
          <div className="gallery-bottom">
            <div className="gallery-dots" role="group" aria-label="ビジュアルを選ぶ">
              {SAGA_CINEMA_FILMS.map((film, index) => (
                <button
                  key={film.slug}
                  data-gallery={index}
                  aria-label={film.title}
                  aria-pressed={galleryIndex === index}
                  onClick={() => selectGallery(index)}
                  onKeyDown={(event) => {
                    if (
                      event.key === "Enter" && event.repeat &&
                      galleryIndex === index && galleryPosterFailed
                    ) event.preventDefault();
                  }}
                >
                  <img
                    ref={syncGalleryThumbnail}
                    src={film.image}
                    width="853"
                    height="1280"
                    alt=""
                    loading="lazy"
                    onError={(event) => syncGalleryThumbnail(event.currentTarget)}
                    onLoad={(event) => syncGalleryThumbnail(event.currentTarget)}
                  />
                  <span>{film.title}</span>
                </button>
              ))}
            </div>
            <a
              id="gallery-download"
              className="text-button"
              href={gallery.image}
              download={cinemaDownload(galleryIndex)}
            >
              保存 <span>↓</span>
            </a>
          </div>
        </dialog>
        <div className={`toast${toast ? " visible" : ""}`} id="toast" role="status">
          {toast}
        </div>
      </div>
      <SideMenuLayer context="cinema" open={menuOpen} onOpenChange={setMenuOpen} />
    </>
  );
}
