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
  // only as the section approaches. The OP keeps its existing path.
  const [nearby, setNearby] = useState(theme !== "ed");
  useEffect(() => {
    if (theme !== "ed" || nearby) return;
    const target = section.current;
    if (!target) return;
    if (!("IntersectionObserver" in window)) {
      setNearby(true);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setNearby(true);
          observer.disconnect();
        }
      },
      { rootMargin: "1000px 0px" },
    );
    observer.observe(target);
    return () => observer.disconnect();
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
          target="_blank"
          rel="noopener noreferrer"
        >
          YouTubeで見る <span aria-hidden="true">↗</span>
        </a>
      </header>
      {nearby ? (
        <iframe
          title={`${label} ${title}`}
          src={`https://${youtubeHost}/embed/${videoId}?playsinline=1`}
          loading="lazy"
          referrerPolicy="strict-origin-when-cross-origin"
          allow="encrypted-media; picture-in-picture"
          allowFullScreen
        />
      ) : (
        <div className="theme-video-placeholder" aria-hidden="true" />
      )}
    </section>
  );
}
