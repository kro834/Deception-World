import { useEffect, useRef, useState } from "react";

type ThemeVideoProps = {
  theme: "op" | "ed";
  title: string;
  videoId: string;
};

export function ThemeVideo({ theme, title, videoId }: ThemeVideoProps) {
  const label = theme === "op" ? "オープニング" : "エンディング";
  const youtubeHost = theme === "ed" ? "www.youtube.com" : "www.youtube-nocookie.com";
  const section = useRef<HTMLElement>(null);
  // Native iframe loading started the distant ED on the initial World visit.
  // Render a same-size stand-in on the server instead, then create its player
  // only as the section approaches or is linked directly. OP requires play intent.
  const [nearby, setNearby] = useState(false);
  const [playing, setPlaying] = useState<string | null>(null);
  const player = useRef<HTMLIFrameElement>(null);
  const playOpening = theme === "op" && playing === videoId;
  useEffect(() => {
    if (playOpening) player.current?.focus({ preventScroll: true });
  }, [playOpening]);
  useEffect(() => {
    if (theme !== "ed" || nearby) return;
    const target = section.current;
    if (!target) return;
    // Hash landings can precede (or get no update from) the observer.
    const isTarget = () => {
      try {
        return decodeURIComponent(window.location.hash.slice(1)) === target.id;
      } catch {
        return false;
      }
    };
    if (isTarget() || typeof IntersectionObserver !== "function") {
      setNearby(true);
      return;
    }

    let active = true;
    let observer: IntersectionObserver | undefined;
    const onHashChange = () => {
      if (isTarget()) setNearby(true);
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
        <button
          type="button"
          className="theme-video-placeholder theme-video-play"
          aria-label={`${title}を再生（YouTube）`}
          onClick={() => setPlaying(videoId)}
        >
          <span aria-hidden="true">▶</span>
          OPを再生
        </button>
      ) : playOpening || nearby ? (
        <iframe
          ref={player}
          title={`${label} ${title}`}
          src={`https://${youtubeHost}/embed/${videoId}?playsinline=1${playOpening ? "&autoplay=1" : ""}`}
          loading={playOpening ? "eager" : "lazy"}
          referrerPolicy="strict-origin-when-cross-origin"
          allow={playOpening ? "autoplay; encrypted-media; picture-in-picture" : "encrypted-media; picture-in-picture"}
          allowFullScreen
        />
      ) : (
        <div className="theme-video-placeholder" aria-hidden="true" />
      )}
    </section>
  );
}
