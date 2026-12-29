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
import { episodeReadingHistory, watchEpisodeReloadDisclosures } from "@/lib/episode-reading-history";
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
import { episodePlate, episodePlateStyle } from "@/lib/episode-plates";
import { pageGround } from "@/lib/page-grounds";
import type { PeakTone } from "@/lib/page-peak";
import { contrast, fieldOn } from "@/lib/plate";
import { watchRemovedImages } from "@/lib/release-pending-images.js";
import { castTurn, type CastPair } from "@/lib/cast-side-pairs";
import { preserveInitialHashScroll } from "@/lib/route-initial-hash-scroll.js";
import { PagePeak } from "@/components/peak/page-peak";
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

/** The light of an episode's own picture, for the still that builds itself. */
const PEAK_TONES: Record<string, PeakTone> = {
  "01": "violet",
  "02": "gold",
  "03": "violet",
  "04": "ice",
  "05": "ice",
  "06": "violet",
  "07": "gold",
};

/** The two first screens: an upright key visual beside its title, a wide one over it. */
const keyShape = ({ key }: EpisodePageData) => (key.width > key.height ? "wide" : "upright");

/** Beside the story of a wide key visual: one still that is neither the key
    visual nor the one the gallery opens on. An upright one stays there itself. */
const STORY_STILLS: Record<string, string> = {
  "02": "still-02",
  "05": "still-04",
  "06": "still-06",
  "07": "still-01",
};

/** An edge's colour as a ground for words. One as bright as its picture (a
    luminance above 0.05) would look like a sheet of paper, so it is mixed with
    ink, 55 to 45: the picture stays the brightest thing on its field. */
function quietGround(edge: string) {
  if (contrast(edge, "#000000") <= 2) return edge;
  const mixed = [5, 8, 15].map((ink, at) =>
    Math.round(parseInt(edge.slice(2 * at + 1, 2 * at + 3), 16) * 0.55 + ink * 0.45),
  );
  return `#${mixed.map((value) => value.toString(16).padStart(2, "0")).join("")}`;
}

/** The field an episode's words stand on: its key visual's left edge. Words
    under the picture (--ep-under) take its foot's colour where that is quiet. */
function keyField({ key }: EpisodePageData, plate?: CSSProperties) {
  const { l, b } = episodePlate(key.src).edges;
  const ground = quietGround(l);
  const under = quietGround(b) === b ? b : ground;
  return fieldOn(ground, { ...plate, "--ep-under": under } as CSSProperties);
}

// Story stills and cast portraits ship as full JPEGs with a lighter
// "-delivery.webp" copy beside them. Offer that copy as a single-candidate
// srcSet (src stays the JPEG, which the discussion layer reads), and skip the
// hero art whose size list is tuned for the full-width figure.
function lightStill(source: string): { srcSet?: string } {
  const image = dossierImage(source);
  return image.sizes ? {} : { srcSet: image.srcSet };
}

/** --ep-ems is the title's length in its own ems, on one line: with it the
    sheet sizes a title to its column. The widest Latin title averages .71em
    in Parallax, allowing half that for a narrow I, hyphen or space. */
function EpisodeTitle({ page }: { page: EpisodePageData }) {
  const ems = [...page.title].reduce(
    (sum, sign) => sum + (page.titleLang !== "en" ? 1.02 : "I- ".includes(sign) ? 0.36 : 0.71),
    0,
  );
  return (
    <span lang={page.titleLang} style={{ "--ep-ems": ems.toFixed(2) } as CSSProperties}>
      {page.title}
    </span>
  );
}

/** A spoken line ends between its phrases: at a stop, or after a particle or an
    ending where the next word starts in kanji, katakana or an opening quote.
    WebKit has no word-break: auto-phrase and cut words apart (捻 / じ曲げる), or
    left the closing bracket on a line of its own. The text is as written. */
const PHRASE =
  /.+?(?:[、。！？]+|(?:[^こそあど]の|[をにへとがはでもやてたずなくばる.])(?=[ァ-ヺ一-鿿“])|$)/gu;
const spokenLine = (text: string) =>
  text.match(PHRASE)?.map((phrase, index) => (
    <Fragment key={index}>
      {index ? <wbr /> : null}
      {/* A line may otherwise end between a quoted word and its particle, and
          in WebKit within a row of points. */}
      {/[”』]|\.\./u.test(phrase) ? <span>{phrase}</span> : phrase}
    </Fragment>
  ));

/** The height at which the first still of a gallery reaches the largest size it
    is sharp at: taller, its stage would show bands over and under it. */
const galleryHeight = (stills: readonly EpisodeGlimpse[]) =>
  Math.min(...stills.map(({ src, width, height }) => (episodePlate(src).cap * height) / width));

/** Where a gallery opens by itself, for a wide window and for an upright one. */
function galleryStart({ stills = [], galleryStart: names }: EpisodePageData) {
  const place = (name?: string) =>
    Math.max(0, stills.findIndex(({ src }) => src.endsWith(`/${name}.webp`)));
  return { wide: place(names?.wide), upright: place(names?.upright) };
}

/** An upright window's stage, height by width: its tallest still's. Where such
    a window opens on a wide one, no more than a quarter over that one's, or
    the scene would begin with an empty band. */
function galleryTall(page: EpisodePageData) {
  const tall = (page.stills ?? []).map(({ width, height }) => height / width);
  const opening = tall[galleryStart(page).upright];
  return Math.min(Math.max(...tall), opening < 1 ? opening * 1.25 : 9);
}

// A picture comment return can select one of the gallery's stills.
const STILL_HASH = /^#discussion-(?:picture-|ep\d+-still-)/;

/**
 * Switch stills through thumbnail tabs, the arrow keys, or the step buttons.
 * `showLabel={false}` prints no caption text under the picture: the labels stay
 * as the tabs' and the picture's accessible names only.
 *
 * The stage is one strict box (its height is the sheet's, never a picture's):
 * all that a switch changes in the layout stands inside it, so nothing on the
 * page moves and WebKit lays out the stage alone.
 */
function GlimpseSwitcher({
  glimpses,
  label,
  fullFrame = false,
  showLabel = true,
  discussionEnabled = false,
  initialIndex,
  start,
  deferStartOnDiscussionReturn = false,
  peak,
  lit,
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
  /** Keep the server's selection while a picture comment return is restored. */
  deferStartOnDiscussionReturn?: boolean;
  /** The page's one great picture: it stands in its own light and builds itself. */
  peak?: PeakTone;
  /** The one picture whose light the place around this switcher has. */
  lit?: string;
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
    const upright = window.matchMedia("(max-width: 899px) and (orientation: portrait)").matches;
    const first = upright ? start.upright : start.wide;
    rootRef.current.dataset.start = String(first);
    // The shared picture index can restore a linked still after the viewport
    // start. A return to the cover leaves the gallery on its viewport start.
    const restoring = deferStartOnDiscussionReturn && STILL_HASH.test(window.location.hash);
    if (initialIndex === undefined && !restoring) setIndex(first);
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
      stage.dataset.preview = "";
    };
    const clear = () => {
      stage.style.removeProperty("--ep-preview");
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
  // Match the artwork viewer's maximum finger travel on wide touch displays.
  useEffect(
    () => watchArtworkStage(
      stageRef.current,
      count > 1 ? (step) => go(index + step) : null,
      fullFrame ? 96 : undefined,
    ),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- go is rebuilt on every render from these.
    [count, fullFrame, glimpses, index],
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
    <div
      className="ep-glimpse"
      ref={rootRef}
      data-waits={start && start.wide !== start.upright ? "" : undefined}
    >
      {showTabs ? (
        <div
          ref={stripRef}
          className="ep-glimpse-strip"
          role="tablist"
          aria-label={label}
          style={{ "--ep-count": count, "--ep-rows": Math.ceil(count / 2) } as CSSProperties}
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
        className={`ep-glimpse-stage${peak || current.src === lit ? " pk-blend" : ""}`}
        data-ring-chain="off"
        data-shape={current.width > current.height ? "wide" : "upright"}
        style={
          {
            ...(peak ? episodePlateStyle(current.src) : undefined),
            "--ep-ratio": current.width / current.height,
            "--ep-pos": current.pos,
          } as CSSProperties
        }
        data-discussion-image-managed={imageDiscussion ? "true" : undefined}
        role={showTabs ? "tabpanel" : undefined}
        id={showTabs ? `${baseId}-panel` : undefined}
        aria-labelledby={showTabs ? `${baseId}-tab-${index}` : undefined}
      >
        {/* Sync, like the cover: decoded apart, a picture on a layer of its own
            could stay unpainted in Chrome after it had loaded. */}
        <img
          key={current.src}
          ref={pictureRef}
          data-peak={peak}
          src={current.src}
          {...lightStill(current.src)}
          alt={current.alt}
          width={current.width}
          height={current.height}
          loading="lazy"
          decoding="sync"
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
          <p className="ep-visually-hidden" aria-live="polite" aria-atomic="true">
            {announced}
          </p>
        ) : null}
      </div>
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
    if (story.current) return watchEpisodeReloadDisclosures(story.current, path);
  }, [path]);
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
    // Back can restore a position below a story the reader closed after
    // following this fragment. Reopening it would move that passage away.
    if (
      wasFolded && Number.isFinite(savedWindowY) &&
      episodeReadingHistory.read(no, state.__TSR_key)?.closedScene === hash
    ) return;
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
  }, [hash, no, path, savedWindowY, state.__TSR_key, state.episodeSceneFocus]);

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

/** Wide windows only (styles-episode-page.css): the gallery shows the same
    picture with its name, so here it says nothing, and no other window asks
    for it. */
function StoryStill({ page }: { page: EpisodePageData }) {
  const still = page.stills?.find(({ src }) => src.endsWith(`/${STORY_STILLS[page.no]}.webp`));
  if (!still) return null;
  return (
    <picture className="ep-beside" aria-hidden="true">
      <source
        media="(min-width: 1101px) and (min-height: 600px) and (orientation: landscape)"
        srcSet={still.src}
      />
      <img
        src={still.thumbnail}
        alt=""
        width={still.width}
        height={still.height}
        loading="lazy"
        decoding="sync"
        style={{ "--ep-ratio": still.width / still.height, "--pl-cap": `${episodePlate(still.src).cap}px` } as CSSProperties}
      />
    </picture>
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
      aria-label={`${direction === "next" ? "次の話" : "前の話"} EP.${page.no} ${page.title}`}
    >
      <span className="ep-neighbour-art">
        <img
          src={page.key.src}
          {...episodeThumbnail(page.key.src)}
          sizes="48px"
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
              aria-current={page.no === no ? "page" : undefined}
              aria-label={`EP.${page.no} ${page.title}`}
            >
              EP.{page.no}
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
    if (!root || fromLocation?.pathname.toLowerCase().replace(/\/$/, "") !== episodePagePath(no))
      return;
    const fold = root.querySelector<HTMLDetailsElement>(".ep-story-more");
    const { hash } = fromLocation;
    const sceneInFold = isWorldEpisodeSceneId(hash) && fold?.querySelector(`#${hash}`);
    // A chapter link within this episode also leaves the scene's history entry.
    if (toLocation.pathname === fromLocation.pathname &&
        (toLocation.hash === hash || !sceneInFold)) return;
    const currentStill = (id: string) => {
      const tabs = root.querySelectorAll(`#${id} [role="tab"]`);
      return Math.max(0, [...tabs].findIndex((tab) => tab.getAttribute("aria-selected") === "true"));
    };
    const openReferences = [...root.querySelectorAll<HTMLElement>("[data-episode-scene-references][open]")]
      .map((reference) => reference.dataset.episodeSceneReferences!);
    const sceneIndexOpen = root.querySelector<HTMLDetailsElement>(".ep-scene-index")?.open === true;
    episodeReadingHistory.save(no, fromLocation.state.__TSR_key, {
      storyOpen: fold?.open === true,
      ...(sceneInFold && !fold?.open ? { closedScene: hash } : {}),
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
  const coverDiscussion = no === "06" ? discussionEpisodeImage(page.key.src) : null;

  return (
    <main
      ref={mainRef}
      className="manager-page episode-page"
      data-key={keyShape(page)}
      style={{ "--pk-end": pageGround(episodePagePath(no)).end } as CSSProperties}
    >
      <DossierTopbar
        fileLabel={`EP.${page.no}の特設ページ`}
        returnHash="records"
        returnLabel="エピソード一覧へ戻る"
      />

      {/* The key visual and the story share a box: in a wide window an upright
          picture stays beside the words until the story ends. */}
      <div className="ep-opening" style={episodePlateStyle(page.key.src)}>
        <header className="ep-hero pk-field pk-blend" {...keyField(page)}>
          <figure
            className="ep-hero-art"
            data-discussion-image-managed={coverDiscussion ? "true" : undefined}
          >
            <div className="pk-plate" data-ring-chain="off">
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
                style={{ "--pl-pos": page.key.pos } as CSSProperties}
                loading="eager"
                decoding="sync"
                fetchPriority="high"
              />
            </div>
          </figure>
          <div className="ep-hero-copy pk-words">
            <h1 id="episode-title" tabIndex={-1} data-skip-native-target="">
              <span className="ep-hero-no">EP.{page.no}</span>
              <span className="ep-hero-title">
                <EpisodeTitle page={page} />
              </span>
            </h1>
            <div className="ep-hero-facts">
              {page.stage ? (
                <p className="ep-stage">
                  <span className="ep-stage-label">舞台</span>
                  <span className="ep-stage-names">{withWordBreaks(page.stage)}</span>
                </p>
              ) : null}
              <dl className="ep-hero-specs" aria-label="エピソードの構成情報">
                <div>
                  <dt>注目</dt>
                  <dd>{page.cast.length}</dd>
                </div>
              </dl>
            </div>
            <nav className="ep-hero-steps" aria-label="このエピソードの目次">
              {EPISODE_CHAPTERS.filter(([id]) => id !== "ep-gallery" || page.stills?.length).map(
                ([id, label]) => (
                  <a key={id} className="ep-step-link pk-text" href={`#${id}`}>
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
          <h2 id="ep-story-title">あらすじ</h2>
          {page.synopsis.length ? (
            <div className="ep-story-layout">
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
          <StoryStill key={page.no} page={page} />
        </section>
      </div>

      <section
        className="ep-section ep-guide-section"
        id="ep-guide"
        tabIndex={-1}
        aria-labelledby="ep-guide-title"
      >
        <h2 id="ep-guide-title">解説</h2>
        <div className="ep-guide">
          {page.lines.length ? (
            <div className="ep-guide-block">
              <h3>名台詞</h3>
              <ul className="ep-lines" data-count={page.lines.length}>
                {page.lines.map((line) => (
                  <li key={`${line.by}-${line.text}`}>
                    <q>{spokenLine(line.text)}</q>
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
                  <li
                    key={`${member.label}-${member.src}`}
                    style={{ "--ep-ratio": member.width / member.height } as CSSProperties}
                  >
                    {member.to ? (
                      <GuardedLink
                        to={member.to}
                        hash={member.hash}
                        assets={member.assets ?? [member.src]}
                        aria-label={`${member.label}の資料を開く`}
                      >
                        <CastCard
                          member={member}
                          pair={pair}
                          nameId={nameId}
                          alone={page.cast.length === 1}
                        />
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
          data-flush={page.stills.some(({ width, height }) => width > height) ? "end" : "start"}
          style={
            {
              "--ep-tall": galleryTall(page),
              "--ep-wide": Math.max(...page.stills.map(({ width, height }) => width / height)),
              "--ep-most": `${Math.round(galleryHeight(page.stills))}px`,
            } as CSSProperties
          }
          aria-labelledby="ep-gallery-title"
        >
          <h2 id="ep-gallery-title">画像集</h2>
          <GlimpseSwitcher
            key={page.no}
            glimpses={page.stills}
            initialIndex={saved?.galleryIndex}
            start={galleryStart(page)}
            deferStartOnDiscussionReturn={no >= "06"}
            label={`EP.${page.no}の画像集`}
            fullFrame
            showLabel={false}
            discussionEnabled={no === "06"}
            peak={PEAK_TONES[no]}
          />
        </section>
      ) : null}

      {/* The last scene stands on the next episode's own ground, its key visual
          as large as on its own page. */}
      <section
        className="ep-section ep-next pk-field pk-blend"
        id="ep-next"
        tabIndex={-1}
        data-key={next && keyShape(next)}
        {...(next ? keyField(next, episodePlateStyle(next.key.src)) : fieldOn("#000000"))}
        aria-labelledby="ep-next-title"
      >
        <h2 id="ep-next-title">次回予告</h2>
        {next ? (
          <div className="ep-next-body">
            <div className="ep-next-copy pk-words">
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
                className="ep-next-link pk-primary"
              >
                <span>EP.{next.no}を見る</span>
                <UiVectorIcon kind="arrow-right" size={14} className="pk-arrow" />
              </GuardedLink>
            </div>
            <GlimpseSwitcher
              key={next.no}
              glimpses={episodeGlimpses(next)}
              initialIndex={saved?.previewIndex}
              label={`EP.${next.no}のチラ見せ画像`}
              lit={next.key.src}
            />
          </div>
        ) : upcomingNo ? (
          <div className="ep-next-body">
            <div className="ep-next-copy pk-words">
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
        <GuardedLink to="/world" hash="records" assets={[]} className="ep-back-link pk-text">
          <UiVectorIcon kind="arrow-left" size={14} />
          <span>エピソード一覧へ戻る</span>
        </GuardedLink>
      </footer>
      <PagePeak />
    </main>
  );
}

function CastCard({
  member,
  pair,
  nameId,
  alone,
}: {
  member: EpisodeGlimpse;
  pair?: CastPair | null;
  nameId?: string;
  alone?: boolean;
}) {
  if (pair && nameId) {
    return (
      <CastTurnCard
        member={member}
        pair={pair}
        nameId={nameId}
        alone={alone}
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
