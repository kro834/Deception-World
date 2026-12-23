import { ImageDiscussion, PageDiscussion } from "@/components/discussion/discussion-shell";
import { retireEpisodePictureReturn } from "@/components/discussion/discussion-anchor";
import { DISCUSSION_EPISODE_TARGET, discussionEpisodeImage } from "@/lib/discussion/contract";
import {
  Fragment,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from "react";
import { useElementScrollRestoration, useRouter, useRouterState } from "@tanstack/react-router";
import { episodeReadingHistory } from "@/lib/episode-reading-history";
import { EPISODE_CHAPTERS } from "@/lib/menu-page-context";
import { withWordBreaks } from "@/lib/name-breaks";
import { isWorldEpisodeSceneId } from "@/lib/episode-scene-paths";
import {
  EARLY_EPISODE_SCENE_LINK_SCRIPT,
  openEpisodeSceneReferences,
  releaseEpisodeSceneEarlyLink,
  restoreEpisodeSceneEarlyOpen,
} from "@/lib/episode-scene-early-link.js";
import { episodeScene } from "./episode-scenes";
import { EpisodeSceneIndex, EpisodeSceneReferences } from "./episode-scene-navigation";
import { GuardedLink } from "@/components/load-gate";
import { episodeHeroImage, episodeThumbnail } from "@/lib/thumbnail-images";
import { dossierImage } from "@/lib/dossier-images";
import { watchArtworkStage } from "@/lib/artwork-stage-gestures";
import { useImageRecovery } from "@/lib/image-recovery";
import { watchRemovedImages } from "@/lib/release-pending-images.js";
import { castTurn, type CastPair } from "@/lib/cast-side-pairs";
import { preserveInitialHashScroll } from "@/lib/route-initial-hash-scroll.js";
import { CastTurnCard } from "@/components/turn-card/turn-face";
import { CastTurnEdge } from "@/components/turn-card/turn-edges";
import { useTurnGroup } from "@/components/turn-card/use-turn-group";
import { useWorldMode } from "./use-world-mode";
import { useReadingFit } from "./use-reading-fit";
import { DossierTopbar } from "./world-chrome";
import { UiVectorIcon } from "./ui-vector-icon";
import { WordPortalText } from "@/components/portal/word-portal-text";
import { wordPortalEpisodeFrom, type WordPortalFrom } from "@/components/portal/word-portal-from";
import { wordPortalRecord } from "@/lib/word-portal-text";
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

const EPISODE_BRAND = "DECEPTION WORLD";

// Story stills and cast portraits ship as full JPEGs with a lighter
// "-delivery.webp" copy beside them. Offer that copy as a single-candidate
// srcSet (src stays the JPEG, which the discussion layer reads), and skip the
// hero art whose size list is tuned for the full-width figure.
function lightStill(source: string): { srcSet?: string } {
  const image = dossierImage(source);
  return image.sizes ? {} : { srcSet: image.srcSet };
}

function EpisodeTitle({ page }: { page: EpisodePageData }) {
  return <span lang={page.titleLang}>{page.title}</span>;
}

/** Where a gallery opens by itself, for a wide window and for an upright one. */
function galleryStart({ stills = [], galleryStart: names }: EpisodePageData) {
  const place = (name?: string) =>
    Math.max(0, stills.findIndex(({ src }) => src.endsWith(`/${name}.webp`)));
  return { wide: place(names?.wide), upright: place(names?.upright) };
}

// A discussion link that names one of the gallery's stills brings that still.
const STILL_HASH = /^#discussion-(?:picture-|ep\d+-still-)/;

/**
 * Switch stills through thumbnail tabs, the arrow keys, or the side buttons.
 * `showLabel={false}` prints no caption text under the picture: the labels stay
 * as the tabs' and the picture's accessible names only.
 */
function GlimpseSwitcher({
  glimpses,
  label,
  fullFrame = false,
  showLabel = true,
  discussionEnabled = false,
  initialIndex,
  start,
}: {
  glimpses: readonly EpisodeGlimpse[];
  label: string;
  fullFrame?: boolean;
  showLabel?: boolean;
  discussionEnabled?: boolean;
  /** The still a returning reader left here. */
  initialIndex?: number;
  /** The still a new reader finds, by the window; the first if left out. */
  start?: { wide: number; upright: number };
}) {
  const [index, setIndex] = useState(() =>
    initialIndex !== undefined && glimpses[initialIndex] ? initialIndex : (start?.wide ?? 0),
  );
  const rootRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!start || !rootRef.current) return;
    // The server cannot see the window and sends the wide one's still. The
    // place is kept as it was on arrival (a tablet turns): a leaving reader's
    // still is compared with it (EpisodePage, episodeReadingHistory.save).
    const first = window.matchMedia("(max-width: 899px)").matches ? start.upright : start.wide;
    rootRef.current.dataset.start = String(first);
    if (initialIndex === undefined && !STILL_HASH.test(window.location.hash)) setIndex(first);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on arrival: a later run would undo the reader's choice.
  }, []);
  const baseId = useId();
  const stripRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const strip = stripRef.current;
    const selected = strip?.children[index];
    if (!strip || !selected) return;
    // Scroll only the rail, including when the landscape grid turns back into
    // a horizontal strip. Keep the active ring clear of the clipping edge.
    const reveal = () => {
      if (strip.scrollWidth <= strip.clientWidth && strip.scrollHeight <= strip.clientHeight) return;
      const frame = strip.getBoundingClientRect();
      const thumb = selected.getBoundingClientRect();
      if (thumb.right > frame.right - 4) strip.scrollLeft += thumb.right - frame.right + 4;
      else if (thumb.left < frame.left + 4) strip.scrollLeft -= frame.left + 4 - thumb.left;
      if (thumb.bottom > frame.bottom - 4) strip.scrollTop += thumb.bottom - frame.bottom + 4;
      else if (thumb.top < frame.top + 4) strip.scrollTop -= frame.top + 4 - thumb.top;
    };
    reveal();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(reveal);
    observer.observe(strip);
    observer.observe(selected);
    return () => observer.disconnect();
  }, [index]);
  const current = glimpses[index];
  const pictureRef = useRef<HTMLImageElement>(null);
  useLayoutEffect(() => {
    // Use the selected thumbnail only if the rail has already fetched it.
    // A slow picture can never show the previous still under the new title.
    const picture = pictureRef.current;
    const stage = picture?.parentElement;
    const thumb = stripRef.current?.children[index]?.querySelector("img");
    if (!current.thumbnail || !picture || !stage || !thumb || picture.naturalWidth) return;
    const preview = () => {
      if (!thumb.naturalWidth || picture.naturalWidth) return;
      stage.style.setProperty("--ep-preview", 'url("' + thumb.currentSrc + '")');
      stage.style.setProperty("--ep-preview-position", picture.style.objectPosition);
      stage.dataset.preview = "";
    };
    const clear = () => {
      stage.style.removeProperty("--ep-preview");
      stage.style.removeProperty("--ep-preview-position");
      delete stage.dataset.preview;
    };
    preview();
    thumb.addEventListener("load", preview);
    picture.addEventListener("load", clear);
    return () => {
      thumb.removeEventListener("load", preview);
      picture.removeEventListener("load", clear);
      clear();
    };
  }, [current.thumbnail, index]);
  const imageDiscussion = discussionEnabled ? discussionEpisodeImage(current.src) : null;
  useEffect(() => {
    if (!discussionEnabled) return;
    const restore = () => {
      const targetIndex = glimpses.findIndex(({ src }) => {
        const discussion = discussionEpisodeImage(src);
        return discussion && window.location.hash === `#${discussion.anchor}`;
      });
      if (targetIndex >= 0) setIndex(targetIndex);
    };
    restore();
    window.addEventListener("hashchange", restore);
    return () => window.removeEventListener("hashchange", restore);
  }, [discussionEnabled, glimpses]);
  const count = glimpses.length;
  const showTabs = count > 1 || !fullFrame;
  const chooseStill = (next: number) => {
    retireEpisodePictureReturn(window);
    setIndex(next);
  };
  // The step buttons and a swipe change the picture while focus stays where
  // it was, so the new picture is announced: its label and its place.
  // Tabs announce themselves and write nothing here.
  const [announced, setAnnounced] = useState("");
  const go = (next: number) => {
    const target = (next + count) % count;
    chooseStill(target);
    setAnnounced(`${glimpses[target].label} ${target + 1} / ${count}`);
  };
  const stageRef = useRef<HTMLDivElement>(null);
  useEffect(
    () => watchArtworkStage(stageRef.current, count > 1 ? (step) => go(index + step) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- go is rebuilt on every render from these.
    [count, glimpses, index],
  );

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    // Alt+Arrow is the browser's Back/Forward and Ctrl/Cmd/Shift+Arrow or
    // Home/End belong to the browser or assistive tech: leave them alone.
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
      return;
    let next: number | null = null;
    if (event.key === "ArrowRight") next = index + 1;
    else if (event.key === "ArrowLeft") next = index - 1;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = count - 1;
    if (next == null) return;
    event.preventDefault();
    const target = (next + count) % count;
    chooseStill(target);
    event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')[target]?.focus();
  };

  return (
    <div className="ep-glimpse" ref={rootRef}>
      {showTabs ? (
        <div
          ref={stripRef}
          className="ep-glimpse-strip"
          role="tablist"
          aria-label={label}
          onKeyDown={onKeyDown}
        >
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
              onClick={(event) => event.isTrusted ? chooseStill(i) : setIndex(i)}
            >
              <img
                src={glimpse.thumbnail ?? glimpse.src}
                {...(glimpse.thumbnail ? {} : lightStill(glimpse.src))}
                onError={!fullFrame && glimpse.thumbnail ? (event) => {
                  const tab = event.currentTarget;
                  if (tab.isConnected && navigator.onLine !== false &&
                      tab.getAttribute("src")?.split("?")[0] === glimpse.thumbnail)
                    tab.src = lightStill(glimpse.src).srcSet ?? glimpse.src;
                } : undefined}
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
      ) : null}
      <div
        ref={stageRef}
        className="ep-glimpse-stage"
        data-discussion-image-managed={imageDiscussion ? "true" : undefined}
        role={showTabs ? "tabpanel" : undefined}
        id={showTabs ? `${baseId}-panel` : undefined}
        aria-labelledby={showTabs ? `${baseId}-tab-${index}` : undefined}
      >
        <img
          key={current.src}
          ref={pictureRef}
          src={current.src}
          {...lightStill(current.src)}
          alt={current.alt}
          width={current.width}
          height={current.height}
          style={{ objectPosition: current.pos }}
          loading="lazy"
          decoding="async"
        />
        {showTabs || showLabel ? (
          <p className={`ep-glimpse-caption${imageDiscussion ? " discussion-still-caption" : ""}`}>
            {showTabs ? (
              <span>
                {String(index + 1).padStart(2, "0")} / {String(count).padStart(2, "0")}
              </span>
            ) : null}
            {showLabel ? current.label : null}
          </p>
        ) : null}
        {imageDiscussion && (
          <ImageDiscussion
            key={imageDiscussion.anchor}
            {...imageDiscussion}
            title={current.label}
            placement="still"
          />
        )}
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
      {count > 1 ? (
        <p className="ep-visually-hidden" aria-live="polite" aria-atomic="true">
          {announced}
        </p>
      ) : null}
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

/** Stories longer than this show their opening and fold the rest. */
const STORY_OPENING = 3;

function EpisodeStory({
  no,
  paragraphs,
  from,
  initiallyOpen,
  openReferences,
  sceneIndexOpen,
}: {
  no: string;
  paragraphs: readonly string[];
  from: WordPortalFrom;
  initiallyOpen: boolean;
  openReferences?: readonly string[];
  sceneIndexOpen?: boolean;
}) {
  const [openAtArrival] = useState(initiallyOpen);
  const story = useRef<HTMLDivElement>(null);
  const location = useRouterState({ select: (state) => state.location });
  const savedWindowY = useElementScrollRestoration({
    getElement: () => (typeof window === "undefined" ? undefined : window),
  })?.scrollY;
  const scenes = useMemo(
    () => paragraphs.map((text, index) => episodeScene(no, index, text)),
    [no, paragraphs],
  );
  const portal = wordPortalRecord(paragraphs);
  const path = episodePagePath(no);
  const { hash, state } = location;

  useLayoutEffect(() => {
    releaseEpisodeSceneEarlyLink();
    return restoreEpisodeSceneEarlyOpen(story.current);
  }, []);
  useLayoutEffect(() => {
    if (!isWorldEpisodeSceneId(hash)) return;
    const target = document.getElementById(hash);
    if (!target || !story.current?.contains(target)) return;
    const fold = target.closest("details");
    const wasFolded = fold?.open === false;
    // The router already lands visible fragments. Only a closed fold or an
    // explicit return from a scene's record needs help from the story.
    if (!wasFolded && !state.episodeSceneFocus) return;
    if (preserveInitialHashScroll()) return;
    if (wasFolded) fold.open = true;
    // Keep the router's window offset even when the story was left in its
    // default layout and there is no disclosure snapshot for the entry.
    if (Number.isFinite(savedWindowY)) return;
    if (state.episodeSceneFocus) openEpisodeSceneReferences(story.current, hash);
    // The browser may have measured this fragment while its story fold was
    // closed. Recheck after the current router commit applies its scroll.
    const frame = requestAnimationFrame(() => {
      if (window.location.pathname !== path || window.location.hash !== `#${hash}`) return;
      if (state.__TSR_key && window.history.state?.__TSR_key !== state.__TSR_key) return;
      target.scrollIntoView({ block: "start", behavior: "instant" });
      if (state.episodeSceneFocus) target.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [hash, path, savedWindowY, state.__TSR_key, state.episodeSceneFocus]);

  const renderScene = (scene: (typeof scenes)[number]) => (
    <Fragment key={scene.id}>
      <p className={scene.number === 1 ? "ep-lead" : undefined} id={scene.id} tabIndex={-1}>
        <WordPortalText parts={portal[scene.number - 1]} from={from} />
      </p>
      <EpisodeSceneReferences
        path={path}
        scene={scene}
        initiallyOpen={openReferences?.includes(scene.id) ?? false}
      />
    </Fragment>
  );

  return (
    <div className="ep-prose" ref={story}>
      <script dangerouslySetInnerHTML={{ __html: EARLY_EPISODE_SCENE_LINK_SCRIPT }} />
      {renderScene(scenes[0])}
      {scenes.length > 1 ? (
        <EpisodeSceneIndex scenes={scenes} initiallyOpen={sceneIndexOpen ?? false} />
      ) : null}
      {scenes.slice(1, STORY_OPENING).map(renderScene)}
      {scenes.length > STORY_OPENING ? (
        <details className="ep-story-more" open={openAtArrival || undefined}>
          <summary>
            <span className="ep-story-more-open">続きを読む</span>
            <span className="ep-story-more-close">閉じる</span>
            <span className="ep-story-more-count" aria-hidden="true">
              +{scenes.length - STORY_OPENING}
            </span>
            <UiVectorIcon kind="plus" size={14} />
          </summary>
          <div className="ep-prose">{scenes.slice(STORY_OPENING).map(renderScene)}</div>
        </details>
      ) : null}
    </div>
  );
}

function NeighbourCard({
  page,
  direction,
}: {
  page: EpisodePageData;
  direction: "previous" | "next";
}) {
  return (
    <GuardedLink
      to={episodePagePath(page.no)}
      assets={[page.key.src]}
      className={`ep-neighbour is-${direction}`}
      style={{ "--ep-neighbour-tone": page.tone } as CSSProperties}
      aria-label={`${direction === "next" ? "次の話" : "前の話"} EP.${page.no} ${page.title}`}
    >
      <span className="ep-neighbour-art">
        <img
          src={page.key.src}
          {...episodeThumbnail(page.key.src)}
          sizes="(max-width: 1200px) 50vw, 600px"
          alt=""
          width={page.key.width}
          height={page.key.height}
          style={{ objectPosition: page.key.pos }}
          loading="lazy"
          decoding="async"
        />
      </span>
      <span className="ep-neighbour-copy">
        <span className="ep-neighbour-label">
          {direction === "previous" ? <UiVectorIcon kind="arrow-left" size={12} /> : null}
          {direction === "next" ? "NEXT" : "PREV"}
          {direction === "next" ? <UiVectorIcon kind="arrow-right" size={12} /> : null}
        </span>
        <span className="ep-neighbour-no">EP.{page.no}</span>
        <span className="ep-neighbour-title">
          <EpisodeTitle page={page} />
        </span>
      </span>
    </GuardedLink>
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
              style={{ "--ep-pill-tone": page.tone } as CSSProperties}
              aria-current={page.no === no ? "page" : undefined}
              aria-label={`EP.${page.no} ${page.title}`}
            >
              <i className="ep-index-dot" aria-hidden="true" />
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
  useReadingFit("episode", no);
  const castId = useId();
  const castGroup = useTurnGroup<HTMLUListElement>();
  const mainRef = useRef<HTMLElement>(null);
  // A switch removes the previous still immediately, including while offline.
  // The page itself also survives navigation to the following episode.
  useEffect(() => watchRemovedImages(mainRef.current), []);
  // The current still and its rail can fail independently of the covers.
  useImageRecovery(mainRef, ".ep-hero-art img, .ep-neighbour-art img, .ep-glimpse img");
  const router = useRouter();
  const saved = episodeReadingHistory.read(no, router.history.location.state.__TSR_key);
  useEffect(() => router.subscribe("onBeforeNavigate", ({ fromLocation, toLocation }) => {
    const root = mainRef.current;
    if (!root || fromLocation?.pathname !== episodePagePath(no) ||
        toLocation.pathname === fromLocation.pathname) return;
    const currentStill = (id: string) => {
      const tabs = root.querySelectorAll(`#${id} [role="tab"]`);
      return Math.max(0, [...tabs].findIndex((tab) => tab.getAttribute("aria-selected") === "true"));
    };
    const openReferences = [...root.querySelectorAll<HTMLElement>("[data-episode-scene-references][open]")]
      .map((reference) => reference.dataset.episodeSceneReferences!);
    const sceneIndexOpen = root.querySelector<HTMLDetailsElement>(".ep-scene-index")?.open === true;
    episodeReadingHistory.save(no, fromLocation.state.__TSR_key, {
      storyOpen: root.querySelector<HTMLDetailsElement>(".ep-story-more")?.open === true,
      galleryIndex: currentStill("ep-gallery"),
      galleryStart: Number(root.querySelector<HTMLElement>("#ep-gallery .ep-glimpse")?.dataset.start ?? 0),
      previewIndex: currentStill("ep-next"),
      ...(openReferences.length ? { openReferences } : {}),
      ...(sceneIndexOpen ? { sceneIndexOpen } : {}),
    });
  }), [no, router]);
  const page = episodePage(no);
  if (!page) return null;
  const { previous, next, upcomingNo, upcomingTitle } = episodeNeighbours(no);
  const castTurns = page.cast.some((member) => member.to && castTurn(member));
  const style = { "--ep-tone": page.tone } as CSSProperties;
  const coverDiscussion = no === "06" ? discussionEpisodeImage(page.key.src) : null;

  return (
    <main ref={mainRef} className="manager-page episode-page" style={style}>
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
        <div className="ep-hero-atmosphere" aria-hidden="true" />
        <span className="ep-hero-watermark" aria-hidden="true">
          {page.no}
        </span>
        <figure
          className="ep-hero-art"
          data-discussion-image-managed={coverDiscussion ? "true" : undefined}
        >
          {/* Keyed: the page stays mounted from one episode to the next, and
              an <img> keeps painting its old picture until the new one loads,
              so the last episode's cover sat under the new title meanwhile. */}
          <img
            key={page.key.src}
            src={page.key.src}
            {...episodeHeroImage(page.key.src)}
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
          <h1 id="episode-title" tabIndex={-1} data-skip-native-target="">
            <span className="ep-hero-ident">
              {page.title !== EPISODE_BRAND && (
                <span className="ep-kicker" lang="en" aria-hidden="true">{EPISODE_BRAND}</span>
              )}
              <span className="ep-hero-no">EP.{page.no}</span>
            </span>
            <span className="ep-hero-title">
              <EpisodeTitle page={page} />
            </span>
          </h1>
          {page.stage ? (
            <p className="ep-stage">
              <span className="ep-stage-label">舞台</span>
              <span className="ep-stage-names">{withWordBreaks(page.stage)}</span>
            </p>
          ) : null}
          <dl className="ep-hero-specs" aria-label="エピソードの構成情報">
            {page.synopsis.length ? (
              <div>
                <dt lang="en">STORY</dt>
                <dd>{page.synopsis.length}節</dd>
              </div>
            ) : null}
            {page.lines.length ? (
              <div>
                <dt lang="en">LINES</dt>
                <dd>{page.lines.length}</dd>
              </div>
            ) : null}
            <div>
              <dt>注目</dt>
              <dd>{page.cast.length}</dd>
            </div>
            {page.stills?.length ? (
              <div>
                <dt lang="en">STILLS</dt>
                <dd>{page.stills.length}</dd>
              </div>
            ) : null}
          </dl>
          <nav className="ep-hero-steps" aria-label="このエピソードの目次">
            {EPISODE_CHAPTERS.filter(([id]) => id !== "ep-gallery" || page.stills?.length).map(
              ([id, label]) => (
                <a key={id} className="ep-step-link" href={`#${id}`}>
                  {label}
                </a>
              ),
            )}
          </nav>
          {coverDiscussion && (
            <ImageDiscussion
              {...coverDiscussion}
              title={`EP.${page.no}「${page.title}」の表紙`}
              placement="cover"
            />
          )}
        </div>
      </header>

      <section
        className="ep-section ep-story"
        id="ep-story"
        tabIndex={-1}
        aria-labelledby="ep-story-title"
      >
        <div className="ep-section-heading">
          <span aria-hidden="true">STORY</span>
          <h2 id="ep-story-title">あらすじ</h2>
        </div>
        {page.synopsis.length ? (
          <div className="ep-story-layout">
            <aside className="ep-story-aside" aria-hidden="true">
              <div className="ep-monograph-card">
                <span className="ep-monograph-tag">CHRONICLE FILE</span>
                <strong className="ep-monograph-no">EP.{page.no}</strong>
                <p className="ep-monograph-title">
                  <EpisodeTitle page={page} />
                </p>
                {page.stage ? <p className="ep-monograph-stage">{page.stage}</p> : null}
                <div className="ep-monograph-meta">
                  <span>{String(page.synopsis.length).padStart(2, "0")} SECTIONS</span>
                  <div className="ep-monograph-track">
                    {EPISODE_PAGES.map((ep) => (
                      <i
                        key={ep.no}
                        className={ep.no === page.no ? "is-current" : undefined}
                      />
                    ))}
                  </div>
                </div>
              </div>
            </aside>
            <EpisodeStory
              key={page.no}
              no={page.no}
              paragraphs={page.synopsis}
              openReferences={saved?.openReferences}
              sceneIndexOpen={saved?.sceneIndexOpen}
              initiallyOpen={saved?.storyOpen ?? false}
              from={wordPortalEpisodeFrom(page.no)}
            />
          </div>
        ) : (
          <p className="ep-pending">あらすじは公開準備中です。</p>
        )}
      </section>

      <section
        className="ep-section ep-guide-section"
        id="ep-guide"
        tabIndex={-1}
        aria-labelledby="ep-guide-title"
      >
        <div className="ep-section-heading">
          <span aria-hidden="true">GUIDE</span>
          <h2 id="ep-guide-title">解説</h2>
        </div>
        <div className="ep-guide">
          {page.lines.length ? (
            <div className="ep-guide-block">
              <h3>名台詞</h3>
              <ul className="ep-lines" data-count={page.lines.length}>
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
            <h3>注目の人物・形態</h3>
            {/* The cast turn (owner 2026-12-03, 手首で裏返す): a card whose
                label names both sides turns over to the rider on its lit
                edge; the list is the turning group. */}
            <ul
              className="ep-cast"
              data-count={page.cast.length}
              ref={castTurns ? castGroup : undefined}
            >
              {page.cast.map((member, index) => {
                const pair = member.to ? castTurn(member) : null;
                const nameId = `${castId}-${index}`;
                return (
                  <li key={`${member.label}-${member.src}`}>
                    {member.to ? (
                      <GuardedLink
                        to={member.to}
                        hash={member.hash}
                        assets={member.assets ?? [member.src]}
                        aria-label={`${member.label}の資料を開く`}
                      >
                        <CastCard member={member} pair={pair} nameId={nameId} />
                      </GuardedLink>
                    ) : (
                      <CastCard member={member} />
                    )}
                    {pair ? <CastTurnEdge labelledBy={nameId} shape="rect" /> : null}
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </section>

      {page.stills?.length ? (
        <section
          className="ep-section ep-gallery"
          id="ep-gallery"
          tabIndex={-1}
          aria-labelledby="ep-gallery-title"
        >
          <div className="ep-section-heading">
            <span aria-hidden="true">GALLERY</span>
            <h2 id="ep-gallery-title">画像集</h2>
          </div>
          <GlimpseSwitcher
            key={page.no}
            glimpses={page.stills}
            initialIndex={saved?.galleryIndex}
            start={galleryStart(page)}
            label={`EP.${page.no}の画像集`}
            fullFrame
            showLabel={false}
            discussionEnabled={no === "06"}
          />
        </section>
      ) : null}

      <section
        className="ep-section ep-next"
        id="ep-next"
        tabIndex={-1}
        style={next ? ({ "--ep-next-tone": next.tone } as CSSProperties) : undefined}
        aria-labelledby="ep-next-title"
      >
        <div className="ep-section-heading">
          <span aria-hidden="true">NEXT EPISODE</span>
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
                <p className="ep-next-teaser">
                  <WordPortalText
                    parts={wordPortalRecord(next.synopsis)[0]}
                    from={wordPortalEpisodeFrom(page.no)}
                  />
                </p>
              ) : (
                <p className="ep-pending">あらすじは公開準備中です。</p>
              )}
              <GuardedLink
                to={episodePagePath(next.no)}
                assets={[next.key.src]}
                className="ep-next-link dw-control-surface"
              >
                <span>EP.{next.no}を見る</span>
                <UiVectorIcon kind="arrow-right" size={14} />
              </GuardedLink>
            </div>
            <GlimpseSwitcher
              key={next.no}
              glimpses={episodeGlimpses(next)}
              initialIndex={saved?.previewIndex}
              label={`EP.${next.no}のチラ見せ画像`}
            />
          </div>
        ) : upcomingNo ? (
          <div className="ep-next-body">
            <div className="ep-next-copy">
              <p className="ep-next-no">EP.{upcomingNo}</p>
              {upcomingTitle ? (
                <h3>
                  <span lang="en">{upcomingTitle}</span>
                </h3>
              ) : null}
              <p className="ep-pending">情報解禁まで、今しばらくお待ちください。</p>
            </div>
            <GlimpsePlaceholder no={upcomingNo} />
          </div>
        ) : null}
      </section>

      {no === "06" && (
        <PageDiscussion
          target={DISCUSSION_EPISODE_TARGET}
          title={`EP.${page.no}「${page.title}」`}
        />
      )}

      <footer className="ep-footer">
        {previous || next ? (
          <nav className="ep-neighbours" aria-label="前後のエピソード">
            {previous ? (
              <NeighbourCard key={previous.no} page={previous} direction="previous" />
            ) : (
              <span />
            )}
            {next ? <NeighbourCard key={next.no} page={next} direction="next" /> : <span />}
          </nav>
        ) : null}
        <EpisodeNav no={page.no} />
        <GuardedLink to="/world" hash="records" assets={[]} className="ep-back-link">
          <UiVectorIcon kind="arrow-left" size={14} />
          <span>エピソード一覧へ戻る</span>
        </GuardedLink>
      </footer>
    </main>
  );
}

function CastCard({
  member,
  pair,
  nameId,
}: {
  member: EpisodeGlimpse;
  pair?: CastPair | null;
  nameId?: string;
}) {
  if (pair && nameId) {
    return (
      <CastTurnCard
        member={member}
        pair={pair}
        nameId={nameId}
        rider={
          <img
            data-turn-rest="rider"
            src={member.src}
            {...lightStill(member.src)}
            alt=""
            width={member.width}
            height={member.height}
            style={{ objectPosition: member.pos }}
            loading="lazy"
            decoding="async"
          />
        }
      />
    );
  }
  return (
    <>
      <span className="ep-cast-art">
        <img
          src={member.src}
          {...lightStill(member.src)}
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
