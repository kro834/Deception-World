type ThemeVideoProps = {
  theme: "op" | "ed";
  title: string;
  videoId: string;
};

export function ThemeVideo({ theme, title, videoId }: ThemeVideoProps) {
  const label = theme === "op" ? "オープニング" : "エンディング";
  const youtubeHost = theme === "ed" ? "www.youtube.com" : "www.youtube-nocookie.com";

  return (
    <section id={theme} className="theme-video" aria-labelledby={`theme-${theme}-label`}>
      <header>
        <h2 id={`theme-${theme}-label`}>
          <span className="theme-code" aria-label={label}>{theme.toUpperCase()}</span>
          {title}
        </h2>
        <a href={`https://www.youtube.com/watch?v=${videoId}`} target="_blank" rel="noopener noreferrer">
          YouTubeで見る <span aria-hidden="true">↗</span>
        </a>
      </header>
      <iframe
        title={`${label} ${title}`}
        src={`https://${youtubeHost}/embed/${videoId}?playsinline=1`}
        loading="lazy"
        referrerPolicy="strict-origin-when-cross-origin"
        allow="encrypted-media; picture-in-picture"
        allowFullScreen
      />
    </section>
  );
}
