import { useId, useState, type CSSProperties, type KeyboardEvent } from "react";
import { GuardedLink } from "@/components/load-gate";
import { useWorldMode } from "./use-world-mode";
import { DossierTopbar } from "./world-chrome";
import { UiVectorIcon } from "./ui-vector-icon";
import {
  EPISODE_PAGES,
  EPISODE_PLACEHOLDER_GLIMPSES,
  episodeGlimpses,
  episodeNeighbours,
  episodePage,
  episodePagePath,
  type EpisodeGlimpse,
  type EpisodePage as EpisodePageData,
} from "./episode-pages-data";

function EpisodeTitle({ page }: { page: EpisodePageData }) {
  return <span lang={page.titleLang}>{page.title}</span>;
}

/**
 * The next episode's stills: one large frame and a strip of thumbnails that
 * switch it. Arrow keys on the strip move between stills (a tablist), the side
 * buttons step through them, and the count says where the viewer is.
 */
function GlimpseSwitcher({ glimpses, label }: { glimpses: readonly EpisodeGlimpse[]; label: string }) {
  const [index, setIndex] = useState(0);
  const baseId = useId();
  const current = glimpses[index];
  const count = glimpses.length;
  const go = (next: number) => setIndex((next + count) % count);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    let next: number | null = null;
    if (event.key === "ArrowRight") next = index + 1;
    else if (event.key === "ArrowLeft") next = index - 1;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = count - 1;
    if (next == null) return;
    event.preventDefault();
    const target = (next + count) % count;
    setIndex(target);
    event.currentTarget
      .querySelectorAll<HTMLButtonElement>('[role="tab"]')
      [target]?.focus();
  };

  return (
    <div className="ep-glimpse">
      <div
        className="ep-glimpse-stage"
        role="tabpanel"
        id={`${baseId}-panel`}
        aria-labelledby={`${baseId}-tab-${index}`}
      >
        <img
          key={current.src}
          src={current.src}
          alt={current.alt}
          width={current.width}
          height={current.height}
          style={{ objectPosition: current.pos }}
          decoding="async"
        />
        <p className="ep-glimpse-caption">
          <span>
            {String(index + 1).padStart(2, "0")} / {String(count).padStart(2, "0")}
          </span>
          {current.label}
        </p>
        {count > 1 ? (
          <>
            <button
              type="button"
              className="ep-glimpse-step is-previous"
              onClick={() => go(index - 1)}
              aria-label="前の画像"
            >
              <UiVectorIcon kind="arrow-left" size={18} />
            </button>
            <button
              type="button"
              className="ep-glimpse-step is-next"
              onClick={() => go(index + 1)}
              aria-label="次の画像"
            >
              <UiVectorIcon kind="arrow-right" size={18} />
            </button>
          </>
        ) : null}
      </div>
      <div className="ep-glimpse-strip" role="tablist" aria-label={label} onKeyDown={onKeyDown}>
        {glimpses.map((glimpse, i) => (
          <button
            key={`${glimpse.src}-${glimpse.label}`}
            type="button"
            role="tab"
            id={`${baseId}-tab-${i}`}
            aria-selected={i === index}
            aria-controls={`${baseId}-panel`}
            tabIndex={i === index ? 0 : -1}
            className={i === index ? "is-active" : undefined}
            onClick={() => setIndex(i)}
          >
            <img
              src={glimpse.src}
              alt=""
              width={glimpse.width}
              height={glimpse.height}
              style={{ objectPosition: glimpse.pos }}
              loading="lazy"
              decoding="async"
            />
            <span className="ep-visually-hidden">{glimpse.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Empty frames held for an episode whose stills are not published yet. */
function GlimpsePlaceholder({ no }: { no: string }) {
  return (
    <div className="ep-glimpse is-placeholder">
      <div className="ep-glimpse-stage" role="img" aria-label={`EP.${no}の画像は準備中です`}>
        <span className="ep-placeholder-mark" aria-hidden="true">
          NO SIGNAL
        </span>
      </div>
      <div className="ep-glimpse-strip" aria-hidden="true">
        {Array.from({ length: EPISODE_PLACEHOLDER_GLIMPSES }, (_, i) => (
          <span key={i} className="ep-placeholder-thumb">
            {String(i + 1).padStart(2, "0")}
          </span>
        ))}
      </div>
    </div>
  );
}

function EpisodeNav({ no }: { no: string }) {
  return (
    <nav className="ep-index" aria-label="エピソード特設ページ">
      <ol>
        {EPISODE_PAGES.map((page) => (
          <li key={page.no}>
            <GuardedLink
              to={episodePagePath(page.no)}
              assets={[page.key.src]}
              className={page.no === no ? "is-current" : undefined}
              aria-current={page.no === no ? "page" : undefined}
              aria-label={`EP.${page.no} ${page.title}`}
            >
              <span>EP.{page.no}</span>
            </GuardedLink>
          </li>
        ))}
      </ol>
    </nav>
  );
}

export function EpisodePage({ no }: { no: string }) {
  useWorldMode();
  const page = episodePage(no);
  if (!page) return null;
  const { previous, next, upcomingNo } = episodeNeighbours(no);
  const style = { "--ep-tone": page.tone } as CSSProperties;

  return (
    <main className="manager-page episode-page" style={style}>
      <div className="manager-ambient" aria-hidden="true">
        <div className="manager-grid" />
        <div className="manager-glow" />
      </div>
      <DossierTopbar
        fileLabel={`EP.${page.no}の特設ページ`}
        returnHash="records"
        returnLabel="エピソード一覧へ戻る"
      />

      <header className="ep-hero">
        <figure className="ep-hero-art">
          <img
            src={page.key.src}
            alt={page.key.alt}
            width={page.key.width}
            height={page.key.height}
            style={{ objectPosition: page.key.pos }}
            loading="eager"
            decoding="async"
            fetchPriority="high"
          />
        </figure>
        <div className="ep-hero-copy">
          <p className="ep-kicker">
            DECEPTION WORLD <span aria-hidden="true">/</span> EPISODE {page.no}
          </p>
          <h1>
            <span className="ep-hero-no">EP.{page.no}</span>
            <span className="ep-hero-title">
              <EpisodeTitle page={page} />
            </span>
          </h1>
          {page.stage ? (
            <p className="ep-stage">
              <span>舞台</span>
              {page.stage}
            </p>
          ) : null}
          <div className="ep-hero-steps">
            {previous ? (
              <GuardedLink
                to={episodePagePath(previous.no)}
                assets={[previous.key.src]}
                className="ep-step-link"
                aria-label={`前の話 EP.${previous.no} ${previous.title}`}
              >
                <UiVectorIcon kind="arrow-left" size={14} />
                <span>EP.{previous.no}</span>
              </GuardedLink>
            ) : null}
            {next ? (
              <GuardedLink
                to={episodePagePath(next.no)}
                assets={[next.key.src]}
                className="ep-step-link is-next"
                aria-label={`次の話 EP.${next.no} ${next.title}`}
              >
                <span>EP.{next.no}</span>
                <UiVectorIcon kind="arrow-right" size={14} />
              </GuardedLink>
            ) : null}
          </div>
        </div>
      </header>

      <section className="ep-section" id="ep-story" aria-labelledby="ep-story-title">
        <div className="ep-section-heading">
          <span>STORY</span>
          <h2 id="ep-story-title">あらすじ</h2>
        </div>
        {page.synopsis.length ? (
          <div className="ep-prose">
            {page.synopsis.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
          </div>
        ) : (
          <p className="ep-pending">このエピソードのあらすじは準備中です。</p>
        )}
      </section>

      <section className="ep-section" id="ep-guide" aria-labelledby="ep-guide-title">
        <div className="ep-section-heading">
          <span>GUIDE</span>
          <h2 id="ep-guide-title">解説</h2>
        </div>
        <div className="ep-guide">
          {page.lines.length ? (
            <div className="ep-guide-block">
              <h3>この回の言葉</h3>
              <ul className="ep-lines">
                {page.lines.map((line) => (
                  <li key={`${line.by}-${line.text}`}>
                    <q>{line.text}</q>
                    <span>{line.by}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <div className="ep-guide-block">
            <h3>この回の姿</h3>
            <ul className="ep-cast">
              {page.cast.map((member) => (
                <li key={`${member.label}-${member.src}`}>
                  {member.to ? (
                    <GuardedLink
                      to={member.to}
                      hash={member.hash}
                      assets={member.assets ?? [member.src]}
                      aria-label={`${member.label}の資料を開く`}
                    >
                      <CastCard member={member} />
                    </GuardedLink>
                  ) : (
                    <CastCard member={member} />
                  )}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section className="ep-section ep-next" id="ep-next" aria-labelledby="ep-next-title">
        <div className="ep-section-heading">
          <span>NEXT EPISODE</span>
          <h2 id="ep-next-title">次回予告</h2>
        </div>
        {next ? (
          <div className="ep-next-body">
            <div className="ep-next-copy">
              <p className="ep-next-no">EP.{next.no}</p>
              <h3>
                <EpisodeTitle page={next} />
              </h3>
              {next.synopsis.length ? (
                <p className="ep-next-teaser">{next.synopsis[0]}</p>
              ) : (
                <p className="ep-pending">次回のあらすじは準備中です。</p>
              )}
              <GuardedLink
                to={episodePagePath(next.no)}
                assets={[next.key.src]}
                className="ep-next-link ios26-glass"
              >
                <span>EP.{next.no}の特設ページへ</span>
                <UiVectorIcon kind="arrow-right" size={14} />
              </GuardedLink>
            </div>
            <GlimpseSwitcher glimpses={episodeGlimpses(next)} label={`EP.${next.no}のチラ見せ画像`} />
          </div>
        ) : upcomingNo ? (
          <div className="ep-next-body">
            <div className="ep-next-copy">
              <p className="ep-next-no">EP.{upcomingNo}</p>
              <p className="ep-pending">次回の情報は準備中です。</p>
            </div>
            <GlimpsePlaceholder no={upcomingNo} />
          </div>
        ) : null}
      </section>

      <footer className="ep-footer">
        <EpisodeNav no={page.no} />
        <GuardedLink to="/world" hash="records" assets={[]} className="ep-back-link">
          <UiVectorIcon kind="arrow-left" size={14} />
          <span>エピソード一覧へ戻る</span>
        </GuardedLink>
      </footer>
    </main>
  );
}

function CastCard({ member }: { member: EpisodeGlimpse }) {
  return (
    <>
      <span className="ep-cast-art">
        <img
          src={member.src}
          alt=""
          width={member.width}
          height={member.height}
          style={{ objectPosition: member.pos }}
          loading="lazy"
          decoding="async"
        />
      </span>
      <span className="ep-cast-name">{member.label}</span>
    </>
  );
}
