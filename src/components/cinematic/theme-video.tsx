import { useEffect, useRef, useState } from "react";

type ThemeVideoProps = {
  theme: "op" | "ed";
  title: string;
  videoId: string;
  /** The owner's picture under the opening's play button. */
  still?: { src?: string; srcSet?: string; sizes?: string; width: number; height: number };
};

// Before hydration this empty disclosure records a Play request. Repeated
// taps and Enter presses on Play must not toggle that request back off.
const EARLY_OPENING_PLAY = `{
  const opening = document.currentScript?.closest(".theme-video-opening");
  opening?.querySelector("summary")?.addEventListener("click", (event) => {
    if (opening.open) event.preventDefault();
  });
}`;

// A route restored through history can have the right fragment without a
// corresponding CSS :target, notably in WebKit.
function isVideoDestination(target: HTMLElement) {
  try {
    return decodeURIComponent(window.location.hash.slice(1)) === target.id;
  } catch {
    return false;
  }
}

export function ThemeVideo({ theme, title, videoId, still }: ThemeVideoProps) {
  const label = theme === "op" ? "オープニング" : "エンディング";
  const youtubeHost = theme === "ed" ? "www.youtube.com" : "www.youtube-nocookie.com";
  const section = useRef<HTMLElement>(null);
  // Native iframe loading started the distant ED on the initial World visit.
  // Render a same-size stand-in on the server instead, then create its player
  // only as the section approaches or is linked directly. OP requires play intent.
  const [nearby, setNearby] = useState(false);
  const [playing, setPlaying] = useState<string | null>(null);
  const opening = useRef<HTMLDetailsElement>(null);
  const focusOpening = useRef(true);
  const player = useRef<HTMLIFrameElement>(null);
  const playOpening = theme === "op" && playing === videoId;
  useEffect(() => {
    const disclosure = opening.current;
    if (!disclosure?.open) return;
    // Native activation can happen before the application's event handlers are ready.
    focusOpening.current = disclosure.contains(document.activeElement);
    setPlaying(videoId);
  }, [videoId]);
  useEffect(() => {
    if (playOpening && focusOpening.current) player.current?.focus({ preventScroll: true });
  }, [playOpening]);
  useEffect(() => {
    const target = section.current;
    if (theme !== "ed" || !target) return;
    // After a direct #ed landing, WebKit can start its first Tab at the
    // opening disclosure several chapters above. Continue from the visible
    // watch link only if the user hasn't focused anything and no UI covers it.
    const firstTab = (event: KeyboardEvent) => {
      if (
        event.key !== "Tab" ||
        event.defaultPrevented ||
        event.repeat ||
        event.shiftKey ||
        event.metaKey ||
        event.ctrlKey ||
        document.activeElement !== document.body ||
        !isVideoDestination(target)
      )
        return;
      // Once the reader has scrolled off the landing, leave Tab to the browser.
      const margin = Number.parseFloat(getComputedStyle(target).scrollMarginTop);
      if (!Number.isFinite(margin) || Math.abs(target.getBoundingClientRect().top - margin) > 3)
        return;
      const link = target.querySelector<HTMLAnchorElement>("header a");
      if (!link) return;
      const { left, top, width, height } = link.getBoundingClientRect();
      if (!link.contains(document.elementFromPoint(left + width / 2, top + height / 2))) return;
      link.focus({ preventScroll: true });
      if (document.activeElement === link) event.preventDefault();
    };
    window.addEventListener("keydown", firstTab);
    return () => window.removeEventListener("keydown", firstTab);
  }, [theme]);
  useEffect(() => {
    if (theme !== "ed" || nearby) return;
    const target = section.current;
    if (!target) return;
    // Hash landings can precede (or get no update from) the observer.
    if (isVideoDestination(target) || typeof IntersectionObserver !== "function") {
      setNearby(true);
      return;
    }

    let active = true;
    let observer: IntersectionObserver | undefined;
    const onHashChange = () => {
      if (isVideoDestination(target)) setNearby(true);
    };
    try {
      observer = new IntersectionObserver(
        (entries) => {
          // A jump can queue both an exit and an entry for this one section.
          if (active && entries.at(-1)?.isIntersecting) setNearby(true);
        },
        { rootMargin: "1000px 0px" },
      );
      observer.observe(target);
    } catch {
      observer?.disconnect();
      setNearby(true);
      return;
    }
    window.addEventListener("hashchange", onHashChange);
    return () => {
      active = false;
      observer.disconnect();
      window.removeEventListener("hashchange", onHashChange);
    };
  }, [theme, nearby]);

  return (
    <section
      ref={section}
      id={theme}
      className="theme-video"
      aria-labelledby={`theme-${theme}-label`}
    >
      <header>
        <h2 id={`theme-${theme}-label`}>
          <span className="theme-code" aria-label={label}>
            {theme.toUpperCase()}
          </span>
          {title}
        </h2>
        <a
          href={`https://www.youtube.com/watch?v=${videoId}`}
          aria-label={theme === "ed" ? `${title}をYouTubeで見る（別タブ）` : undefined}
          target="_blank"
          rel="noopener noreferrer"
        >
          YouTubeで見る <span aria-hidden="true">↗</span>
        </a>
      </header>
      {theme === "op" && !playOpening ? (
        <details className="theme-video-opening" ref={opening} suppressHydrationWarning>
          <summary
            className="theme-video-placeholder theme-video-play"
            aria-label={`${title}を再生（YouTube）`}
            onClick={(event) => {
              event.preventDefault();
              focusOpening.current = true;
              setPlaying(videoId);
            }}
          >
            {still && <img {...still} alt="" loading="lazy" decoding="async" data-build="ice" />}
            <span aria-hidden="true">▶</span>
            {still ? <b>OPを再生</b> : "OPを再生"}
          </summary>
          <script dangerouslySetInnerHTML={{ __html: EARLY_OPENING_PLAY }} />
        </details>
      ) : playOpening || nearby ? (
        <iframe
          ref={player}
          title={`${label} ${title}`}
          src={`https://${youtubeHost}/embed/${videoId}?playsinline=1${playOpening ? "&autoplay=1" : ""}`}
          loading={playOpening ? "eager" : "lazy"}
          referrerPolicy="strict-origin-when-cross-origin"
          allow={
            playOpening
              ? "autoplay; encrypted-media; picture-in-picture"
              : "encrypted-media; picture-in-picture"
          }
          allowFullScreen
        />
      ) : (
        <div className="theme-video-placeholder" aria-hidden="true" />
      )}
    </section>
  );
}
