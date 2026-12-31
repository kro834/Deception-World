import { noteBackdropPress, pressBeganOnBackdrop } from "@/lib/backdrop-press";
import { discussionAnchor } from "@/components/discussion/discussion-anchor";
import { ImageDiscussion, PageDiscussion } from "@/components/discussion/discussion-shell";
import { getBearerToken } from "@/lib/auth/client";
import { returnAfterTurn } from "@/lib/return-after-turn";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { discussionGalleryTarget } from "@/lib/discussion/registry";
import {
  confirmGalleryStagePreview,
  copyGalleryStagePreview,
  galleryCandidateSizes,
  readGalleryStagePreview,
  rememberGalleryStagePreview,
  resolveGalleryStageArtwork,
} from "./gallery-stage-state";
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent,
} from "react";
import { ChevronLeft, ChevronRight, Heart, Shuffle } from "lucide-react";
import type { GalleryDensity } from "./gallery-display-preferences";
import { PagePeak } from "@/components/peak/page-peak";
import { galleryPlateStyle } from "@/lib/gallery-plates";
import { createGalleryHanger, GALLERY_PEAK, galleryHangAlone, galleryHangGaps } from "./gallery-hang";
import { useGalleryTitleRoom } from "./use-gallery-title-room";
import { useGallerySelectionMotion } from "./gallery-selection-motion";
import { ArtworkStage } from "@/components/artwork-stage/artwork-stage";
import { gallerySelectFocus } from "./gallery-select-focus";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Link, useRouter } from "@tanstack/react-router";
import { SideMenuLayer, SideMenuTrigger } from "@/components/world/world-chrome";
import { UiVectorIcon } from "@/components/world/ui-vector-icon";
import { useWorldMode } from "@/components/world/use-world-mode";
import { recoverGalleryPrint, recoverGalleryThumbnails } from "./gallery-image-recovery";
import { acquireViewportScrollLock } from "@/lib/viewport-scroll-lock";
import { GALLERY_ARTWORKS, GALLERY_CATEGORIES, GALLERY_DEFAULT_ARTWORK } from "./gallery-data";
import {
  claimLegacyGalleryPosts,
  communityPostToArtwork,
  COMMUNITY_GALLERY_TITLE_LIMIT,
  createGalleryAuthClient,
  createGalleryStorageClient,
  deleteCommunityGalleryImage,
  GalleryPostUnconfirmedError,
  GalleryRequestError,
  galleryNumberFor as numberFor,
  isCommunityGalleryId,
  mergeCommunityGalleryTitles,
  postCommunityGalleryImage,
  prepareCommunityUpload,
  readCommunityGallery,
  readCommunityGalleryConfig,
  readLegacyGalleryToken,
  restoreCommunityGalleryImage,
  subscribeGallerySession,
  updateCommunityGalleryTitle,
  type CommunityGalleryConfig,
  type CommunityGalleryPost,
  type CommunityGalleryTitle,
  type CommunityGalleryTitles,
  type CommunityGalleryViewer,
  type GalleryCollectionArtwork,
} from "./gallery-community-client";
import { filterGalleryArtworks } from "./gallery-discovery";
import { GalleryCurtain } from "./gallery-curtain";
import { GalleryViewerImage } from "./gallery-viewer-image";
import { GalleryCommunityImage } from "./gallery-community-image";
import { prepareGalleryViewerStyle } from "./gallery-viewer-style";
import { availableGalleryDeck, shuffleGalleryDeck } from "./gallery-shuffle";
import { GalleryShareControl } from "./gallery-share-control";
import { GallerySearchControls } from "./gallery-search-controls";
import { GalleryFilterSummary } from "./gallery-filter-summary";
import { galleryEmptyMessage } from "./gallery-filter-summary-state";
import { GalleryBackgroundControl, GalleryDisplaySettings } from "./gallery-display-settings";
import { useGalleryDisplayPreferences } from "./use-gallery-display-preferences";
import { useGalleryPersonalPreferences } from "./use-gallery-personal-preferences";
import {
  galleryArtworkHref,
  galleryWithoutArtwork,
  planGalleryArtworkEntry,
  readGalleryArtworkLink,
} from "./gallery-artwork-link";
import {
  galleryAdjacentId,
  galleryLayoutTop,
  galleryReturnFocusTarget,
  galleryRevealDelta,
  galleryTurnedReturnTop,
  galleryViewerOpenerSelector,
  galleryViewerSequence,
  holdGalleryKeyboardAnchor,
  readGalleryViewerRecord,
  settleGalleryViewerReturn,
  type GalleryViewerMode,
  type GalleryViewerOpener,
} from "./gallery-viewer-state";
import { GALLERY_TITLES_KEY, readGalleryTitles, type GalleryTitles } from "./gallery-titles";
import { galleryWallSources } from "./gallery-wall-print";
import { GalleryEntryPrint } from "./gallery-entry-print";
import { createGalleryEntryPrintOwner } from "./gallery-entry-print-owner";
import { galleryStageSizes, rememberGalleryNativeLoad } from "./gallery-image-delivery";
import {
  disposeGalleryFirstRowPriorityController,
  galleryGridImage,
  galleryPeakImage,
  handoffGalleryFirstRowPriorityBridge,
  prioritizeGalleryFirstRow,
} from "./gallery-grid-image";
import { createGalleryCommunityRefresh } from "./gallery-community-refresh";

/** The page's place for a closed viewer: the same as before, unless the window was turned. */
function galleryTopFor(opener: HTMLElement, top: number, openedWidth: number) {
  if (window.innerWidth === openedWidth) return top;
  const bar = opener.closest(".gallery-page")?.querySelector<HTMLElement>(".gallery-topbar");
  return galleryTurnedReturnTop(
    top,
    { top: galleryLayoutTop(opener), height: opener.offsetHeight },
    { height: window.innerHeight, bar: bar?.offsetHeight ?? 0 },
  );
}

function revealGalleryControl(control: HTMLElement | null, action?: HTMLElement | null) {
  const header = control?.closest<HTMLElement>(".gallery-viewer-header");
  if (!header || !control) return;
  const bounds = control.getBoundingClientRect();
  const actionBounds = action?.getBoundingClientRect() ?? bounds;
  const combined = {
    top: Math.min(bounds.top, actionBounds.top),
    bottom: Math.max(bounds.bottom, actionBounds.bottom),
  };
  const headerBounds = header.getBoundingClientRect();
  const focusRing = action ? 5 : 0;
  const viewport = { top: headerBounds.top + focusRing, bottom: headerBounds.bottom - focusRing };
  const top = galleryRevealDelta(
    combined.bottom - combined.top <= viewport.bottom - viewport.top ? combined : actionBounds,
    viewport,
  );
  if (top) header.scrollBy({ top, behavior: "instant" });
}

function focusGalleryPostAction(button?: HTMLElement | null, showResult = false) {
  if (!button) return;
  button.focus({ preventScroll: true });
  if (document.activeElement !== button) return;
  // Removing several filenames can leave the focused picker behind the sticky bar.
  const bar = button.closest(".gallery-page")?.querySelector(".gallery-topbar");
  const viewport = {
    top: Math.max(0, bar?.getBoundingClientRect().bottom ?? 0) + 5,
    bottom: window.innerHeight - 5,
  };
  const bounds = button.getBoundingClientRect();
  const result = showResult && button.closest(".gallery-account")?.querySelector(
    ":scope > .gallery-personal-message:last-of-type",
  );
  // Keep the action in view and expose as much of the result as fits below it.
  const bottom = result
    ? Math.min(result.getBoundingClientRect().bottom, bounds.top + viewport.bottom - viewport.top)
    : bounds.bottom;
  const top = galleryRevealDelta({ top: bounds.top, bottom: Math.max(bottom, bounds.bottom) }, viewport);
  if (top) window.scrollBy({ top, behavior: "instant" });
}

// A visited entry with no temporary selection must still restore the saved artwork.
const visitedGalleryEntries = new Set<string>();
const galleryLoginHref = `/login?${new URLSearchParams({ returnTo: "/gallery#gallery-account" })}`;

// The browser's session cache may already have resolved while React is
// hydrating this route. Keep account UI in the server's neutral state for
// that render, then read the real session without re-creating the gallery.
const subscribeToHydration = () => () => {};
const isClientSnapshot = () => true;
const isServerSnapshot = () => false;

// A viewer navigation does not change the cards behind it. A single favorite
// or title change should still update the affected card immediately.
// Removing a favorite or resetting the top work can move focus before
// Enter is released. Do not activate the newly focused control on repeat.
function preventRepeatedPreference(event: ReactKeyboardEvent<HTMLButtonElement>) {
  if (event.key === "Enter" && event.repeat) event.preventDefault();
}

const GalleryGridCard = memo(function GalleryGridCard({
  work, hang, firstThumbnail, density, title, favorite, returnTarget, openWork, changeFavorite,
}: {
  work: GalleryCollectionArtwork;
  hang: CSSProperties;
  firstThumbnail: boolean;
  density: GalleryDensity;
  title: string | undefined;
  favorite: boolean;
  returnTarget: boolean;
  openWork: (event: MouseEvent<HTMLAnchorElement>, work: GalleryCollectionArtwork) => void;
  changeFavorite: (id: string, event: MouseEvent<HTMLButtonElement>) => void;
}) {
  const discussionTarget = discussionGalleryTarget(work.id);
  // The peak breaks out of the wall's measure wherever its row is its own.
  const alone = work.id === GALLERY_PEAK ? galleryHangAlone(hang) : [];
  const peak = alone.length === 3;
  const peakImage = alone.length > 0 && {
    ...galleryPeakImage(peak),
    srcSet: work.fullSrcSet,
    "data-peak": peak ? "ice" : undefined,
  };
  const wallImage = work.category !== "community" && {
    srcSet: galleryWallSources(work),
    ...peakImage,
  };
  const artwork = (
    <a
      className="gallery-work-open"
      data-ring-chain={peak ? "off" : undefined}
      href={work.full}
      onClick={(event) => openWork(event, work)}
      aria-label={`${numberFor(work)}、${work.alt}。拡大して鑑賞`}
      aria-haspopup="dialog"
      aria-controls="gallery-viewer"
    >
      <span className="gallery-work-frame">
        {work.category === "community" ? (
          <GalleryCommunityImage
            work={work}
            responsive
            {...galleryGridImage(density, work.width, work.height)}
            alt={work.alt}
            width={work.width}
            height={work.height}
            loading="lazy"
            fetchPriority={firstThumbnail && work.communityVariants?.length ? "high" : undefined}
            decoding="async"
          />
        ) : (
          <img
            data-gallery-thumbnail=""
            src={work.thumb}
            srcSet={work.srcSet}
            {...galleryGridImage(density, work.width, work.height)}
            {...wallImage}
            alt={work.alt}
            width={work.width}
            height={work.height}
            loading="lazy"
            fetchPriority={firstThumbnail ? "high" : undefined}
            // Chrome 158 may leave an async picture with its own layer undrawn.
            decoding={peak ? "sync" : "async"}
          />
        )}
      </span>
      <span className="gallery-work-hint" aria-hidden="true">
        {/* Owner (2026-11-26): a magnifier replaces the visible 拡大して鑑賞;
            the link's accessible name still ends with 拡大して鑑賞. */}
        <UiVectorIcon kind="zoom" size={18} />
      </span>
    </a>
  );
  return (
    <figure
      className={`gallery-work${work.width > work.height ? " gallery-work-wide" : ""}`}
      style={{
        ["--gallery-ar" as string]: (work.width / work.height).toFixed(3),
        ...(alone.length ? galleryPlateStyle(work) : undefined),
        ...hang,
      }}
      data-gallery-artwork={work.id}
      data-gallery-alone={alone.length ? alone.join(" ") : undefined}
      data-gallery-post={work.category === "community" ? "" : undefined}
    >
      {discussionTarget ? (
        <div className="discussion-gallery-card">
          {artwork}
          <ImageDiscussion
            target={discussionTarget}
            title={numberFor(work)}
            placement="gallery-card"
            returnTo={galleryArtworkHref("/gallery", work.id)}
            returnTarget={returnTarget}
          />
        </div>
      ) : (
        artwork
      )}
      <figcaption>
        <span className="gallery-work-number">{numberFor(work)}</span>
        {title && <h3>{title}</h3>}
        <button
          type="button"
          className="gallery-favorite-toggle"
          aria-pressed={favorite}
          aria-label={`${numberFor(work)}を${favorite ? "お気に入りから解除" : "お気に入りに追加"}`}
          onKeyDown={preventRepeatedPreference}
          onClick={(event) => changeFavorite(work.id, event)}
        >
          {/* 2026-12-17: the heart alone; the button's name above keeps the words. */}
          <Heart size={20} strokeWidth={1.8} aria-hidden="true" />
        </button>
      </figcaption>
    </figure>
  );
});

export function GalleryPage() {
  useWorldMode();
  const router = useRouter();
  const display = useGalleryDisplayPreferences();
  const { user, isPending } = useCurrentUserState();
  const accountLoading =
    !useSyncExternalStore(subscribeToHydration, isClientSnapshot, isServerSnapshot) || isPending;
  const accountId = !accountLoading && user && !user.isDevFallback ? user.id : null;
  const accountIdRef = useRef(accountId);
  useLayoutEffect(() => {
    accountIdRef.current = accountId;
  }, [accountId]);
  const stageEntry = useRef(
    String((router.history.location.state as { __TSR_key?: string }).__TSR_key ?? "gallery"),
  );
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [entryPrint] = useState(() =>
    createGalleryEntryPrintOwner(typeof window === "undefined" ? undefined : window.__galleryEntryPrint),
  );
  useLayoutEffect(() => entryPrint.mount(window), [entryPrint]);
  useEffect(() => returnAfterTurn(document.getElementById("gallery-main")), []);
  const [firstPrintSettled, setFirstPrintSettled] = useState(false);
  useLayoutEffect(() => {
    setPreviewId(readGalleryStagePreview(stageEntry.current));
  }, []);
  const previewArtwork = (id: string | null, awaitingSave?: string | null) => {
    rememberGalleryStagePreview(stageEntry.current, id, awaitingSave);
    setPreviewId(id);
  };
  const keyboardPreviewRef = useRef<HTMLButtonElement | null>(null);
  useLayoutEffect(() => {
    const button = keyboardPreviewRef.current;
    keyboardPreviewRef.current = null;
    // A portrait can change the stage height when the strip is below it.
    if (button && document.activeElement === button)
      button.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
  }, [previewId]);
  const moveStagePreview = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (
      event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.defaultPrevented ||
      event.nativeEvent.isComposing
    ) return;
    const previous = event.key === "ArrowLeft" || event.key === "ArrowUp";
    const forward = event.key === "ArrowRight" || event.key === "ArrowDown";
    if (!previous && !forward) return;
    const next = previous
      ? event.currentTarget.previousElementSibling
      : event.currentTarget.nextElementSibling;
    if (!(next instanceof HTMLButtonElement)) return;
    event.preventDefault();
    const alreadyShown = next.getAttribute("aria-pressed") === "true";
    next.focus({ preventScroll: !alreadyShown });
    if (alreadyShown) return;
    keyboardPreviewRef.current = next;
    next.click();
  };
  // The history entry the open viewer adds, so Back closes it in place.
  const viewerEntryRef = useRef(false);
  const readingAtRef = useRef({ top: 0, left: 0 });
  const openerTopRef = useRef<number | null>(null);
  const openedWidthRef = useRef(0);
  const finishReturnRef = useRef<(() => void) | null>(null);
  const viewerActiveRef = useRef(false);
  const viewerIdRef = useRef<string | null>(null);
  const preparingLinkRef = useRef(false);
  const cancelLinkedWorkRef = useRef<((expected?: number) => boolean) | null>(null);
  const [linkNotice, setLinkNotice] = useState<"waiting" | "error" | "missing" | "invalid" | null>(
    null,
  );
  const [menuOpen, setMenuOpen] = useState(false);
  const [category, setCategory] = useState<(typeof GALLERY_CATEGORIES)[number]["id"] | "community">(
    "all",
  );
  const [query, setQuery] = useState("");
  const [order, setOrder] = useState<"number" | "newest">("number");
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const viewerIntentRef = useRef(0);
  const closingViewerEntryRef = useRef<string | typeof router.history.location | null>(null);
  useEffect(() => {
    // Use the entrance curtain to fetch a directly linked viewer's styles.
    if (readGalleryArtworkLink(router.history.location.href).kind === "artwork") {
      void prepareGalleryViewerStyle();
    }
  }, [router]);
  const [resumeDiscussion, setResumeDiscussion] = useState<string | null>(null);
  const [discussionHash, setDiscussionHash] = useState("");
  useEffect(() => {
    const syncHash = () => setDiscussionHash(window.location.hash);
    syncHash();
    window.addEventListener("hashchange", syncHash);
    return () => window.removeEventListener("hashchange", syncHash);
  }, []);
  const clearDiscussionResume = useCallback(() => setResumeDiscussion(null), []);
  const [sharedTitles, setSharedTitles] = useState<CommunityGalleryTitles>({});
  const [legacyTitles, setLegacyTitles] = useState<GalleryTitles>({});
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [titleSaveFeedback, setTitleSaveFeedback] = useState<{
    kind: "success" | "error";
    message: string;
  } | null>(null);
  const [saveError, setSaveError] = useState("");
  const [arriving, setArriving] = useState(true);
  const [communityPosts, setCommunityPosts] = useState<CommunityGalleryPost[]>([]);
  const [deletedPosts, setDeletedPosts] = useState<CommunityGalleryPost[]>([]);
  const [communityReady, setCommunityReady] = useState(false);
  const [communityConfigChecked, setCommunityConfigChecked] = useState(false);
  const [communityLoaded, setCommunityLoaded] = useState(false);
  const [communityBusy, setCommunityBusy] = useState(false);
  const [communityMessage, setCommunityMessage] = useState("");
  const [communityError, setCommunityError] = useState("");
  const [communityConfigError, setCommunityConfigError] = useState("");
  const [communityLoadError, setCommunityLoadError] = useState("");
  const [postRefreshFailed, setPostRefreshFailed] = useState(false);
  const showPostRefreshError = postRefreshFailed && Boolean(communityLoadError);
  const [accountPermissions, setAccountPermissions] = useState<{
    accountId: string | null;
    viewer: CommunityGalleryViewer;
  } | null>(null);
  const [legacyAvailable, setLegacyAvailable] = useState(false);
  const [claimedAccountId, setClaimedAccountId] = useState<string | null>(null);
  const [pendingImages, setPendingImages] = useState<File[]>([]);
  const [editingVersion, setEditingVersion] = useState(0);
  const [titleConflict, setTitleConflict] = useState<CommunityGalleryTitle | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const communityInputRef = useRef<HTMLInputElement>(null);
  const communityPanelRef = useRef<HTMLDetailsElement>(null);
  const communityControlsRef = useRef<HTMLDivElement>(null);
  const chooseImagesRef = useRef<HTMLButtonElement>(null);
  const postImagesRef = useRef<HTMLButtonElement>(null);
  const uploadRequest = useRef<AbortController | null>(null);
  const publicationToCheck = useRef<string | null>(null);
  const communityReloadRef = useRef<(() => Promise<boolean>) | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshedAt, setRefreshedAt] = useState("");
  const [justRefreshed, setJustRefreshed] = useState(false);
  const justRefreshedTimerRef = useRef(0);
  const communityBusyRef = useRef(false);
  const legacyClientRef = useRef<SupabaseClient | null>(null);
  const communityConfigRef = useRef<CommunityGalleryConfig | null>(null);
  const deleteButtonRef = useRef<HTMLButtonElement>(null);
  const confirmDeleteRef = useRef<HTMLButtonElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const editButtonRef = useRef<HTMLButtonElement>(null);
  const legacyEditButtonRef = useRef<HTMLButtonElement>(null);
  const titleEditorOpenerRef = useRef(editButtonRef);
  const restoreEditFocusRef = useRef(false);
  const titleFeedbackRef = useRef<HTMLParagraphElement>(null);
  const titleRecoveryRef = useRef<HTMLButtonElement>(null);
  const favoritesFilterRef = useRef<HTMLButtonElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const earlyCardRef = useRef<ReturnType<typeof handoffGalleryFirstRowPriorityBridge>>(undefined);
  useLayoutEffect(() => {
    const card = handoffGalleryFirstRowPriorityBridge();
    if (card) earlyCardRef.current = card;
    const prioritizeLinkedCollection = () => {
      if (window.location.hash === "#gallery-collection")
        prioritizeGalleryFirstRow(gridRef.current, false);
    };
    prioritizeLinkedCollection();
    window.addEventListener("hashchange", prioritizeLinkedCollection);
    return () => {
      window.removeEventListener("hashchange", prioritizeLinkedCollection);
      disposeGalleryFirstRowPriorityController();
    };
  }, []);
  const selectionFiltersRef = useRef<HTMLElement>(null);
  const selectionStageRef = useRef<HTMLDivElement>(null);
  const selectionDirectionRef = useRef(1);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const favoriteFeedbackRef = useRef<HTMLParagraphElement>(null);
  const featureFeedbackRef = useRef<HTMLParagraphElement>(null);
  const saveFeatureRef = useRef<HTMLButtonElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const openerRecordRef = useRef<GalleryViewerOpener | null>(null);
  const restoreFocusRef = useRef(false);
  const viewerWorksRef = useRef<{ id: string }[]>([]);
  const viewerModeRef = useRef<GalleryViewerMode>("normal");
  const allArtworksRef = useRef<GalleryCollectionArtwork[]>([]);
  const communityWorks = useMemo(
    () => communityPosts.map(communityPostToArtwork),
    [communityPosts],
  );
  const allArtworks = useMemo(() => [...GALLERY_ARTWORKS, ...communityWorks], [communityWorks]);
  const titles = useMemo(
    () => Object.fromEntries(Object.entries(sharedTitles).map(([id, entry]) => [id, entry.title])),
    [sharedTitles],
  );
  const allArtworkIds = useMemo(() => allArtworks.map((work) => work.id), [allArtworks]);
  const {
    favorites,
    featureResolved,
    featuredId,
    featurePending,
    favoriteStatus,
    favoriteError,
    featureStatus: featureMessage,
    featureError,
    changeFavorite: updateFavorite,
    changeFeature: updateFeature,
  } = useGalleryPersonalPreferences(allArtworkIds);
  // Outside the favorites filter, toggling a heart leaves the viewing order intact.
  const filterFavorites = favoritesOnly ? favorites : null;
  const works = useMemo(() => {
    const filtered = filterGalleryArtworks(allArtworks, {
      category,
      query,
      favoritesOnly,
      favorites: filterFavorites ?? [],
      titles,
    });
    return order === "newest" ? filtered.reverse() : filtered;
  }, [allArtworks, category, query, favoritesOnly, filterFavorites, titles, order]);
  useGallerySelectionMotion(
    gridRef,
    selectionFiltersRef,
    selectionStageRef,
    `${display.preferences.density}:${works.map((work) => work.id).join(",")}`,
    category,
    selectedId,
    selectionDirectionRef,
  );
  const discoveryFocus = useRef<{ button: HTMLButtonElement; index?: number } | null>(null);
  const rememberDiscoveryFocus = useCallback((event: MouseEvent<HTMLButtonElement>, id?: string) => {
    if (event.detail !== 0 || document.activeElement !== event.currentTarget) return;
    discoveryFocus.current = {
      button: event.currentTarget,
      index: id === undefined ? undefined : works.findIndex((work) => work.id === id),
    };
  }, [works]);
  const restoreDiscoveryFocus = () => {
    // Consume the request on this commit only. A newly focused control takes precedence.
    const pending = discoveryFocus.current;
    discoveryFocus.current = null;
    if (!pending || pending.button.isConnected || document.activeElement !== document.body) return;
    if (pending.index === undefined) {
      const controls = favoritesFilterRef.current?.closest(".gallery-discovery-controls");
      focusGalleryPostAction(controls?.querySelector<HTMLInputElement>(".gallery-search input"));
      return;
    }
    // The next heart takes the removed one's index, or the preceding heart is now last.
    const hearts = gridRef.current?.querySelectorAll<HTMLButtonElement>(".gallery-favorite-toggle");
    focusGalleryPostAction(
      hearts?.[Math.min(pending.index, hearts.length - 1)] ?? favoritesFilterRef.current,
    );
  };
  const discoverySummary = {
    query,
    categoryLabel:
      category === "all"
        ? undefined
        : category === "community"
          ? "みんなの投稿"
          : GALLERY_CATEGORIES.find((item) => item.id === category)?.label,
    favoritesOnly,
    resultCount: works.length,
    totalCount: allArtworks.length,
  };
  const selected =
    GALLERY_ARTWORKS.find((work) => work.id === selectedId) ??
    communityWorks.find((work) => work.id === selectedId) ??
    null;
  const navigationSnapshot = availableGalleryDeck(viewerWorksRef.current, allArtworks);
  const viewerWorks =
    viewerModeRef.current === "shuffle"
      ? navigationSnapshot
      : navigationSnapshot.length
        ? navigationSnapshot
        : works;
  const selectedIndex = viewerWorks.findIndex((work) => work.id === selectedId);
  const previousId = galleryAdjacentId(
    viewerWorks.map((work) => work.id),
    selectedId ?? "",
    -1,
    viewerModeRef.current,
  );
  const nextId = galleryAdjacentId(
    viewerWorks.map((work) => work.id),
    selectedId ?? "",
    1,
    viewerModeRef.current,
  );
  const viewerOpen = selected !== null;
  // A failed write is visible in this tab but must still be retryable.
  const savedFeaturedId = featurePending ? null : featuredId;
  useLayoutEffect(() => {
    if (featureResolved && !featurePending && !featureError &&
        confirmGalleryStagePreview(stageEntry.current, featuredId)) setPreviewId(null);
  }, [featureResolved, featurePending, featureError, featuredId, previewId]);
  const featured = resolveGalleryStageArtwork(
    allArtworks,
    previewId,
    featuredId,
    GALLERY_DEFAULT_ARTWORK,
  );
  const previewStep = (step: number) => {
    const index = allArtworks.findIndex((work) => work.id === featured.id);
    const item = allArtworks[(index + step + allArtworks.length) % allArtworks.length];
    if (item) previewArtwork(item.id);
  };
  const waitingForFeaturedPost =
    !allArtworks.some((work) => work.id === previewId) &&
    isCommunityGalleryId(featuredId ?? "") &&
    !allArtworks.some((work) => work.id === featuredId) &&
    !communityLoaded &&
    !communityLoadError;
  const featureReady = featureResolved && !waitingForFeaturedPost;
  useLayoutEffect(() => {
    // A restored preview can win before the parser-started print was ever mounted.
    if (featureReady && entryPrint.current && entryPrint.current.id !== featured.id)
      entryPrint.detach();
  }, [entryPrint, featureReady, featured.id]);
  const selectedPost = communityPosts.find((post) => post.id === selectedId);
  const galleryViewer =
    accountId && accountPermissions?.accountId === accountId ? accountPermissions.viewer : null;
  const canDeleteSelected = Boolean(galleryViewer?.signedIn && selectedPost?.canDelete);
  const canEditSelectedTitle = selectedPost
    ? canDeleteSelected
    : Boolean(galleryViewer?.canEditOfficialTitles);
  const selectedDiscussionTarget = selected ? discussionGalleryTarget(selected.id) : null;
  const discussionHashPrefix = "#discussion-gallery-";
  const cardDiscussionWorkId =
    !arriving &&
    !selected &&
    discussionHash.startsWith(discussionHashPrefix) &&
    readGalleryArtworkLink(router.history.location.href).kind === "none"
      ? discussionHash.slice(discussionHashPrefix.length)
      : null;
  const cardDiscussionTarget = cardDiscussionWorkId
    ? discussionGalleryTarget(cardDiscussionWorkId)
    : null;
  // A recompressed edition can share a discussion with its original. Only one
  // visible card handles a bare fragment, preferring the canonical artwork.
  const discussionReturnCard =
    cardDiscussionTarget && discussionHash === `#${discussionAnchor(cardDiscussionTarget)}`
      ? (works.find((work) => work.id === cardDiscussionWorkId) ??
        works.find((work) => discussionGalleryTarget(work.id) === cardDiscussionTarget))
      : undefined;
  const ownedDeletedPosts = galleryViewer?.signedIn
    ? deletedPosts.filter((post) => post.canDelete)
    : [];

  useEffect(() => {
    allArtworksRef.current = allArtworks;
  }, [allArtworks]);

  useEffect(() => {
    const revealSubmission = (focus: boolean) => {
      if (!arriving && window.location.hash === "#gallery-account" && communityPanelRef.current) {
        communityPanelRef.current.open = true;
        const summary = communityPanelRef.current.querySelector("summary");
        summary?.scrollIntoView({ block: "start", behavior: "instant" });
        if (focus) summary?.focus({ preventScroll: true });
      }
    };
    const onHashChange = () => revealSubmission(false);
    revealSubmission(true);
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, [arriving]);

  useEffect(() => {
    const load = () => {
      try {
        setLegacyTitles(readGalleryTitles(window.localStorage));
      } catch {
        setSaveError("このブラウザーでは保存領域を利用できません。");
      }
    };
    load();
    if (document.documentElement.dataset.routeCover) setArriving(false);
    const onStorage = (event: StorageEvent) => {
      if (event.key === GALLERY_TITLES_KEY || event.key === null) load();
    };
    window.addEventListener("storage", onStorage);
    // A direct visit opens the cloth too; a managed route entry already owns its curtain.
    const timer = window.setTimeout(() => setArriving(false), 1400);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    let disposed = false;
    let unsubscribe: (() => void) | undefined;
    const connect = async () => {
      try {
        const config = await readCommunityGalleryConfig();
        if (disposed) return;
        if (!config.ready) {
          setCommunityConfigError(
            "共有ギャラリーの接続準備が完了していないため、投稿とタイトル編集は現在利用できません。",
          );
          return;
        }
        communityConfigRef.current = config;
        setCommunityReady(true);
        setCommunityConfigChecked(true);
        const client = await createGalleryAuthClient(config);
        if (disposed) return;
        legacyClientRef.current = client;
        const subscription = subscribeGallerySession(client, (legacySession) =>
          setLegacyAvailable(legacySession?.user.is_anonymous === true),
        );
        unsubscribe = subscription.unsubscribe;
        await subscription.loaded;
      } catch {
        if (!disposed && !communityConfigRef.current)
          setCommunityConfigError(
            "共有ギャラリーの接続に失敗しました。ページを再読み込みしてお試しください。",
          );
      } finally {
        if (!disposed) setCommunityConfigChecked(true);
      }
    };
    void connect();
    return () => {
      disposed = true;
      unsubscribe?.();
      legacyClientRef.current = null;
      communityConfigRef.current = null;
    };
  }, []);

  // A session may expire in the gallery even before the site account changes.
  // Nothing from a previous selection (including filenames) belongs to a new one.
  const submissionOwner = galleryViewer?.signedIn ? accountId : null;
  useLayoutEffect(() => {
    setPendingImages([]);
    setPostRefreshFailed(false);
    setCommunityMessage("");
    setCommunityError(
      accountId && publicationToCheck.current === accountId && !submissionOwner
        ? "ログインし直し、再投稿する前に「みんなの投稿」で公開結果をご確認ください。"
        : "",
    );
    publicationToCheck.current = null;
    if (uploadRequest.current) {
      uploadRequest.current = null;
      communityBusyRef.current = false;
      setCommunityBusy(false);
    }
    return () => uploadRequest.current?.abort();
  }, [submissionOwner, accountId]);

  useLayoutEffect(() => {
    if (communityBusy || !communityPanelRef.current?.open || document.hidden) return;
    // Keep a reader who moved to the summary there when the grid changes height.
    const summary = communityPanelRef.current.querySelector("summary");
    if (document.activeElement === summary) focusGalleryPostAction(summary);
    else if (document.activeElement === communityControlsRef.current)
      focusGalleryPostAction(postImagesRef.current ?? chooseImagesRef.current, true);
  }, [communityBusy]);

  useEffect(() => {
    setEditing(false);
    setConfirmDelete(false);
    setTitleSaveFeedback(null);
  }, [accountId]);

  useEffect(() => {
    const updates = createGalleryCommunityRefresh({
      read: () => readCommunityGallery(getBearerToken() ?? undefined, Boolean(accountId)),
      onSuccess: (collection) => {
        if (collection.viewer.signedIn) publicationToCheck.current = null;
        else if (publicationToCheck.current && document.activeElement === communityControlsRef.current)
          focusGalleryPostAction(communityPanelRef.current?.querySelector("summary"));
        setCommunityPosts(collection.posts);
        setDeletedPosts(collection.deletedPosts ?? []);
        setAccountPermissions({ accountId, viewer: collection.viewer });
        setSharedTitles((current) => mergeCommunityGalleryTitles(current, collection.titles));
        setCommunityLoaded(true);
        setCommunityLoadError("");
        setPostRefreshFailed(false);
      },
      onError: (error) =>
        setCommunityLoadError(
          error instanceof Error ? error.message : "共有作品を読み込めませんでした。",
        ),
    });
    communityReloadRef.current = () => updates.refresh("reload");
    const canAutoRefresh = () =>
      !document.hidden &&
      navigator.onLine !== false &&
      !communityBusyRef.current &&
      !viewerActiveRef.current;
    const onFocus = () => {
      if (canAutoRefresh()) void updates.refresh("event");
    };
    const onVisibility = () => {
      if (canAutoRefresh()) void updates.refresh("event");
    };
    const timer = window.setInterval(() => {
      if (canAutoRefresh()) void updates.refresh("poll");
    }, 30_000);
    window.addEventListener("focus", onFocus);
    window.addEventListener("online", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    // An identity change must refresh even while a directly linked viewer is open.
    if (navigator.onLine === false) {
      setCommunityLoadError("ギャラリーの通信に失敗しました。時間をおいてお試しください。");
    } else if (!document.hidden) {
      void updates.refresh("poll");
    }
    return () => {
      updates.dispose();
      communityReloadRef.current = null;
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("online", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [accountId]);

  useEffect(() => {
    if (confirmDelete) {
      confirmDeleteRef.current?.focus({ preventScroll: true });
      revealGalleryControl(confirmDeleteRef.current);
    }
  }, [confirmDelete]);

  useEffect(() => {
    if (editing) {
      titleInputRef.current?.focus({ preventScroll: true });
      revealGalleryControl(titleInputRef.current);
    } else if (restoreEditFocusRef.current) {
      const opener = titleEditorOpenerRef.current.current;
      const target =
        opener?.closest("details:not([open])")?.querySelector("summary") ??
        opener ??
        dialogRef.current;
      target?.focus({ preventScroll: true });
      revealGalleryControl(target);
      restoreEditFocusRef.current = false;
    }
  }, [editing]);

  useLayoutEffect(() => {
    if (!titleSaveFeedback) return;
    const dialog = dialogRef.current;
    const feedback = titleFeedbackRef.current;
    if (!dialog?.open || !feedback) return;
    const active = document.activeElement;
    // The dialog held focus while the submit control was disabled. If the
    // reader has already moved to an active control, respect their position.
    if (active !== dialog && dialog.contains(active) && !active?.matches(":disabled")) return;
    const action = titleSaveFeedback.kind === "error" ? titleRecoveryRef.current : feedback;
    action?.focus({ preventScroll: true });
    revealGalleryControl(feedback, action);
  }, [titleSaveFeedback]);

  const resetEditor = useCallback(() => {
    setEditing(false);
    setTitleSaveFeedback(null);
    setSaveError("");
    setConfirmDelete(false);
    setTitleConflict(null);
  }, []);
  const cancelEditor = () => {
    restoreEditFocusRef.current = true;
    resetEditor();
  };

  useEffect(() => {
    const grid = gridRef.current;
    if (!grid || typeof IntersectionObserver === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // The server-rendered exhibition is always visible. Animation starts only
    // on entry; an unavailable observer never leaves an artwork hidden.
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting || !(entry.target instanceof HTMLElement)) continue;
          if (!entry.target.hasAttribute("data-gallery-enter"))
            entry.target.dataset.galleryEnter = "true";
          observer.unobserve(entry.target);
        }
      },
      { rootMargin: "0px 0px -8%", threshold: 0 },
    );
    grid
      .querySelectorAll("[data-gallery-artwork]:not([data-gallery-enter])")
      .forEach((work) => observer.observe(work));
    return () => observer.disconnect();
  }, [works]);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!viewerOpen || !dialog) return;
    // Capture before native modal focus can scroll Safari's page.
    const readingAt = readingAtRef.current;
    const favoritesFilter = favoritesFilterRef.current;
    finishReturnRef.current?.();
    finishReturnRef.current = null;
    viewerActiveRef.current = true;
    openedWidthRef.current = window.innerWidth;
    document.body.dataset.galleryViewerLock = "true";
    const release = acquireViewportScrollLock({ freezeBody: true });
    try {
      if (!dialog.open) dialog.showModal();
    } catch {
      release();
      delete document.body.dataset.galleryViewerLock;
      viewerActiveRef.current = false;
      setSelectedId(null);
      return;
    }
    dialog.focus({ preventScroll: true });
    const cycleFocus = (event: KeyboardEvent) => {
      if (event.key !== "Tab") return;
      // Tab while the IME is converting (the title field) picks a candidate.
      if (event.isComposing || event.keyCode === 229) return;
      restoreFocusRef.current = true;
      // Listen on the DOM dialog: the shared world button is portalled here
      // from a different React tree, so its events do not bubble through JSX.
      // Explicit cycling also respects button focus on WebKit installations
      // whose native Tab preference skips buttons.
      const controls = Array.from(
        dialog.querySelectorAll<HTMLElement>(
          'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), summary, a[href], [tabindex]:not([tabindex="-1"])',
        ),
      ).filter(
        (node) =>
          node.tabIndex >= 0 &&
          // Closed details can still report rectangles for their controls in
          // Chromium. Focusing one fails, trapping every Tab on the summary.
          !node.matches(
            "details:not([open]) > :not(summary), details:not([open]) > :not(summary) *",
          ) &&
          !node.closest("[inert]") &&
          node.getClientRects().length > 0 &&
          getComputedStyle(node).visibility !== "hidden",
      );
      if (!controls.length) return;
      const focused = document.activeElement;
      const activeIndex = controls.indexOf(focused as HTMLElement);
      // On retry the button disappears and the viewport receives focus.
      // Continue from that position in the dialog, including in reverse.
      let nextIndex = activeIndex < 0 ? 0 : activeIndex + (event.shiftKey ? -1 : 1);
      if (activeIndex < 0 && focused && focused !== dialog && dialog.contains(focused)) {
        const after = controls.findIndex(
          (control) => focused.compareDocumentPosition(control) & Node.DOCUMENT_POSITION_FOLLOWING,
        );
        nextIndex = after < 0 ? controls.length : after;
      }
      if (activeIndex < 0 && event.shiftKey) nextIndex--;
      nextIndex = (nextIndex + controls.length) % controls.length;
      event.preventDefault();
      controls[nextIndex].focus({ preventScroll: true });
      revealGalleryControl(controls[nextIndex]);
    };
    dialog.addEventListener("keydown", cycleFocus);
    // Freeze the page where the reader left it and put it back exactly on
    // close: an unfrozen page could come back at the top (iOS Safari), and
    // the router's reset for the entry below lands on the frozen body.
    // One history entry per open viewer: a Back gesture closes the artwork
    // and stays in the gallery instead of leaving it (and returning later at
    // the top). Moving between works adds none.
    const viewerId = viewerIdRef.current;
    if (!viewerEntryRef.current && viewerId) {
      const here = router.history.location;
      router.history.push(galleryArtworkHref(here.href, viewerId), {
        ...here.state,
        galleryViewer: {
          id: viewerIdRef.current,
          ids: viewerWorksRef.current.map((work) => work.id),
          position: readingAt,
          mode: viewerModeRef.current,
          opener: openerRecordRef.current ?? undefined,
        },
      });
      viewerEntryRef.current = true;
    }
    return () => {
      dialog.removeEventListener("keydown", cycleFocus);
      if (dialog.open) dialog.close();
      const ownEntry = viewerEntryRef.current;
      viewerEntryRef.current = false;
      const opener = openerRef.current;
      const openerKind = openerRecordRef.current?.kind;
      const restoreFocus = restoreFocusRef.current;
      const originalTop = openerTopRef.current;
      restoreFocusRef.current = false;
      const finish = () => {
        // Hero aspect changes and favorite filtering can move the originating card.
        const shiftedTop =
          opener?.isConnected && originalTop !== null
            ? galleryTopFor(
                opener,
                readingAt.top + galleryLayoutTop(opener) - originalTop,
                openedWidthRef.current,
              )
            : readingAt.top;
        release();
        delete document.body.dataset.galleryViewerLock;
        viewerActiveRef.current = false;
        finishReturnRef.current = null;
        if (router.history.location.pathname !== "/gallery") return;
        if (Math.abs(window.scrollY - shiftedTop) > 2)
          window.scrollTo({
            top: Math.max(0, shiftedTop),
            left: readingAt.left,
            behavior: "instant",
          });
        if (restoreFocus) {
          // The native close can restore focus before the router releases the
          // frozen page. Keep any control the reader has reached in that gap.
          const active = document.activeElement;
          if (
            !active?.isConnected ||
            active === document.body ||
            active === document.documentElement ||
            dialog.contains(active) ||
            active.closest("[inert], :disabled")
          ) {
            const returnTarget = galleryReturnFocusTarget(opener, openerKind, favoritesFilter);
            returnTarget?.focus({ preventScroll: true });
          }
        } else if (document.activeElement === opener) {
          opener?.blur();
        }
      };
      if (router.history.location.pathname !== "/gallery") {
        finish();
        return;
      }
      finishReturnRef.current = settleGalleryViewerReturn({
        subscribeRendered: (done) => router.subscribe("onRendered", done),
        schedule: (done) => {
          const timer = window.setTimeout(done, 800);
          return () => window.clearTimeout(timer);
        },
        leaveEntry: () => {
          const here = router.history.location;
          if (
            ownEntry &&
            readGalleryViewerRecord(
              (here.state as { galleryViewer?: unknown }).galleryViewer,
            )
          ) {
            // A listing update can resubscribe before the asynchronous Back arrives.
            closingViewerEntryRef.current = here.state.__TSR_key ?? here;
            router.history.back();
          }
        },
        finish,
      });
    };
    // Changing artworks must not release/reacquire the session's page lock.
  }, [viewerOpen, router]);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!selectedId || !dialog?.open) return;
    // An artwork change can replace a focused control or disable a navigation button.
    const active = document.activeElement;
    if (!dialog.contains(active) || active?.matches(":disabled")) {
      dialog.focus({ preventScroll: true });
    }
  }, [selectedId]);

  useEffect(() => {
    if (!viewerOpen) return;
    const synchronizePosition = () => {
      const here = router.history.location;
      const record = readGalleryViewerRecord(
        (here.state as { galleryViewer?: unknown }).galleryViewer,
      );
      if (!viewerActiveRef.current || !viewerEntryRef.current || !record) return;
      const opener = openerRef.current;
      const originalTop = openerTopRef.current;
      const top =
        opener?.isConnected && originalTop !== null
          ? Math.max(
              0,
              galleryTopFor(
                opener,
                readingAtRef.current.top + galleryLayoutTop(opener) - originalTop,
                openedWidthRef.current,
              ),
            )
          : readingAtRef.current.top;
      // Keep Forward's saved position aligned with the same layout correction
      // used on close, including late shared titles and a different hero ratio.
      if (Math.abs(record.position.top - top) > 2)
        router.history.replace(here.href, {
          ...here.state,
          galleryViewer: { ...record, position: { ...record.position, top } },
        });
    };
    synchronizePosition();
    window.addEventListener("resize", synchronizePosition);
    return () => window.removeEventListener("resize", synchronizePosition);
  }, [
    viewerOpen,
    router,
    featuredId,
    works,
    titles,
    display.preferences.density,
    display.status,
    display.error,
  ]);

  useEffect(() => {
    let active = true;
    let previous = router.history.location;
    let stopWaiting: (() => void) | undefined;
    const restore = (replacing = false, viewerStylesSettled = false, resubscribed = false) => {
      stopWaiting?.();
      stopWaiting = undefined;
      const from = previous;
      const here = router.history.location;
      previous = here;
      // The post listing can settle and resubscribe before Back arrives. Keep
      // this entry cancelled across those effects, but allow a later Forward.
      const entryIdentity = here.state.__TSR_key ?? here;
      if (closingViewerEntryRef.current === entryIdentity) return;
      closingViewerEntryRef.current = null;
      if (preparingLinkRef.current || arriving) return;
      const plan = planGalleryArtworkEntry({
        href: here.href,
        viewerState: (here.state as { galleryViewer?: unknown }).galleryViewer,
        availableIds: allArtworksRef.current.map((work) => work.id),
        communityLoaded,
        communityFailed: Boolean(communityLoadError),
      });
      if (plan.kind === "none") {
        if (here.pathname === "/gallery") {
          // Browser Back bypasses the pending link's cancel button. A missing
          // or invalid link, however, still explains why its URL was cleaned.
          setLinkNotice((notice) => notice === "waiting" || notice === "error" ? null : notice);
          const entry = String(here.state.__TSR_key ?? "gallery");
          if (entry !== stageEntry.current) {
            if (
              from !== here &&
              from.pathname === "/gallery" &&
              readGalleryArtworkLink(from.href).kind === "none" &&
              !visitedGalleryEntries.has(entry) &&
              (replacing || from.hash !== here.hash)
            )
              copyGalleryStagePreview(stageEntry.current, entry);
            stageEntry.current = entry;
            setPreviewId(readGalleryStagePreview(entry));
          }
          visitedGalleryEntries.add(entry);
        }
        // The entrance ending or the listing loading runs this again without
        // any navigation. A card pressed at that moment is selected but not yet
        // shown, with no entry of its own: there is nothing to close.
        if (resubscribed && !viewerEntryRef.current && !dialogRef.current?.open) return;
        // Back closes the viewer; its cleanup still needs the opener's focus policy.
        viewerEntryRef.current = false;
        setSelectedId(null);
        return;
      }
      // Back can have queued a close without committing it. Forward must
      // supersede that state update even when the very same dialog is still open.
      const keepOpen = (id: string) => {
        if (!dialogRef.current?.open || viewerIdRef.current !== id) return false;
        viewerEntryRef.current = true;
        setSelectedId(id);
        return true;
      };
      if (plan.kind === "invalid" || plan.kind === "missing") {
        setLinkNotice(plan.kind);
        preparingLinkRef.current = true;
        try {
          router.history.replace(plan.cleanHref, { ...here.state, galleryViewer: undefined });
          // Browser history batches mutations; commit the base before the next push.
          router.history.flush();
        } finally {
          preparingLinkRef.current = false;
        }
        setSelectedId(null);
        return;
      }
      const prepareBase = (id: string, opening: boolean) => {
        const cleanHref = new URL(galleryWithoutArtwork(here.href), window.location.origin);
        const target = discussionGalleryTarget(id);
        if (target && cleanHref.hash === `#${discussionAnchor(target)}`) {
          if (opening) setResumeDiscussion(id);
          else setDiscussionHash("");
          cleanHref.hash = "";
        }
        // A fresh link has no gallery underneath it. Only a viewer that
        // actually opens will add its own Back-closeable history entry.
        preparingLinkRef.current = true;
        try {
          router.history.replace(cleanHref.pathname + cleanHref.search + cleanHref.hash, {
            ...here.state,
            galleryViewer: undefined,
          });
          // Browser history batches mutations; commit the base before the next push.
          router.history.flush();
        } finally {
          preparingLinkRef.current = false;
        }
      };
      // Only the request to open this linked work is cancelled. The gallery
      // can finish loading the public listing for everyone else on the page.
      const watchPendingLink = (id: string, restored: boolean) => {
        const intent = viewerIntentRef.current;
        const current = (expected = intent) =>
          active && router.history.location === here && viewerIntentRef.current === expected;
        const cancel = (expected = intent) => {
          // A restored post can still be waiting behind the newly chosen card.
          const restoredPost = restored && (plan.kind === "waiting" || isCommunityGalleryId(id));
          if (expected !== intent && !restoredPost) return false;
          if (!current(expected) || document.querySelector('dialog[open], .side-panel[data-open="true"]'))
            return false;
          viewerIntentRef.current++;
          stopWaiting?.();
          setLinkNotice(null);
          const link = readGalleryArtworkLink(here.href);
          if (restored && here.state.__TSR_index > 0 && link.kind === "artwork" && link.id === id) {
            // Back can arrive after the public listing. Keep this entry
            // cancelled across subscriptions until the traversal completes.
            closingViewerEntryRef.current = entryIdentity;
            router.history.back();
          } else prepareBase(id, false);
          return true;
        };
        const escape = (event: KeyboardEvent) => {
          if (event.key === "Escape" && !event.defaultPrevented && !event.repeat &&
              !event.isComposing && event.keyCode !== 229 && cancel())
            event.preventDefault();
        };
        const stop = () => {
          window.removeEventListener("keydown", escape);
          if (cancelLinkedWorkRef.current === cancel) cancelLinkedWorkRef.current = null;
        };
        window.addEventListener("keydown", escape);
        cancelLinkedWorkRef.current = cancel;
        stopWaiting = stop;
        return { current, stop };
      };
      if (plan.kind === "waiting") {
        const activeRecord = readGalleryViewerRecord(
          (here.state as { galleryViewer?: unknown }).galleryViewer,
        );
        // A background refresh must leave an already open finite session intact.
        if (activeRecord?.mode === "shuffle" && keepOpen(activeRecord.id)) return;
        const link = readGalleryArtworkLink(here.href);
        const id = activeRecord?.id ?? (link.kind === "artwork" ? link.id : null);
        if (id) watchPendingLink(id, Boolean(activeRecord));
        setLinkNotice(plan.failed ? "error" : "waiting");
        return;
      }
      const { record } = plan;
      // A restored community artwork may arrive after hydration. Retrying must
      // not reset an already open viewer or its in-progress title editor.
      if (plan.cleanHref === null && keepOpen(record.id)) return;
      const pendingStyle = viewerStylesSettled ? null : prepareGalleryViewerStyle();
      if (pendingStyle) {
        const { current, stop } = watchPendingLink(record.id, plan.cleanHref === null);
        void pendingStyle.then(() => {
          stop();
          if (current()) restore(replacing, true);
        });
        return;
      }
      restoreFocusRef.current = false;
      // Availability is checked during navigation, so late posts can rejoin this
      // saved order without reopening the current artwork.
      const sequence = record.ids.map((id) => ({ id }));
      finishReturnRef.current?.();
      if (plan.cleanHref !== null) prepareBase(record.id, true);
      readingAtRef.current = record.position;
      // The viewed artwork can change without changing the place we opened it from.
      openerRef.current =
        plan.cleanHref === null
          ? document.querySelector<HTMLElement>(galleryViewerOpenerSelector(record))
          : null;
      openerRecordRef.current = record.opener ?? null;
      window.scrollTo({ ...record.position, behavior: "instant" });
      openerTopRef.current = openerRef.current ? galleryLayoutTop(openerRef.current) : null;
      viewerWorksRef.current = sequence;
      viewerModeRef.current = record.mode ?? "normal";
      viewerIdRef.current = record.id;
      viewerEntryRef.current = plan.cleanHref === null;
      setLinkNotice(null);
      setEditing(false);
      setTitleSaveFeedback(null);
      setSaveError("");
      setConfirmDelete(false);
      setTitleConflict(null);
      setSelectedId(record.id);
    };
    restore(false, false, true);
    const unsubscribe = router.history.subscribe(({ action }) => restore(action.type === "REPLACE"));
    return () => {
      active = false;
      stopWaiting?.();
      unsubscribe();
    };
  }, [router, communityLoaded, communityLoadError, arriving]);

  useEffect(
    () => () => {
      finishReturnRef.current?.();
      window.clearTimeout(justRefreshedTimerRef.current);
    },
    [],
  );

  const openViewingSession = useCallback(async (
    opener: HTMLElement,
    keyboard: boolean,
    sequence: GalleryCollectionArtwork[],
    mode: GalleryViewerMode,
    work = sequence[0],
  ) => {
    if (!work) return;
    let anchor;
    const pendingStyle = prepareGalleryViewerStyle();
    if (pendingStyle) {
      // A direct link can give way before CSS arrives. Cancelling a restored
      // viewer would start a competing Back and lose the new card selection.
      if (
        cancelLinkedWorkRef.current &&
        !(router.history.location.state as { galleryViewer?: unknown }).galleryViewer
      ) cancelLinkedWorkRef.current();
      const intent = ++viewerIntentRef.current;
      const location = router.history.location;
      // A pending close still owns a frozen viewport; sample after it releases.
      const finishAnchor =
        keyboard && !finishReturnRef.current ? holdGalleryKeyboardAnchor(opener) : undefined;
      // Until showModal runs there is no native dialog to handle Escape.
      // A cached document can also return with the same opener and location.
      let cancelled = false;
      const cancel = () => { cancelled = true; };
      const escape = (event: KeyboardEvent) => {
        if (event.key !== "Escape" || event.defaultPrevented || event.isComposing || event.keyCode === 229)
          return;
        // Only this card's own Escape can also dismiss the restored post
        // beneath it. A later choice or an unrelated focus change wins.
        if (
          !cancelled && !event.repeat && opener.isConnected &&
          router.history.location === location && cancelLinkedWorkRef.current?.(intent)
        ) event.preventDefault();
        cancel();
      };
      // A different control can take focus or be tapped without changing the
      // URL or removing the opener. Ignore its own image and other descendants.
      const otherAction = (event: Event) => {
        if (event.target instanceof Element && !opener.contains(event.target)) cancel();
      };
      const inputs = ["pointerdown", "touchstart", "focusin", "click"] as const;
      for (const type of inputs)
        window.addEventListener(type, otherAction, { capture: true, passive: true });
      window.addEventListener("keydown", escape);
      window.addEventListener("pagehide", cancel);
      try {
        await pendingStyle;
      } finally {
        for (const type of inputs)
          window.removeEventListener(type, otherAction, { capture: true });
        window.removeEventListener("keydown", escape);
        window.removeEventListener("pagehide", cancel);
        anchor = finishAnchor?.();
      }
      if (
        cancelled ||
        viewerIntentRef.current !== intent ||
        router.history.location !== location ||
        !opener.isConnected
      ) return;
    } else {
      // Even a ready card supersedes an earlier request that was still waiting.
      viewerIntentRef.current++;
    }
    finishReturnRef.current?.();
    const here = router.history.location;
    if (readGalleryArtworkLink(here.href).kind !== "none") {
      preparingLinkRef.current = true;
      try {
        router.history.replace(galleryWithoutArtwork(here.href), {
          ...here.state,
          galleryViewer: undefined,
        });
        router.history.flush();
      } finally {
        preparingLinkRef.current = false;
      }
    }
    setLinkNotice(null);
    if (anchor) {
      readingAtRef.current = anchor.position;
      openerTopRef.current = anchor.openerTop;
    } else {
      readingAtRef.current = { top: window.scrollY, left: window.scrollX };
      openerTopRef.current = galleryLayoutTop(opener);
    }
    openerRef.current = opener;
    openerRecordRef.current =
      mode === "shuffle"
        ? { kind: "shuffle" }
        : opener.matches(".gallery-feature-open")
          ? { kind: "feature" }
          : { kind: "grid", artworkId: work.id };
    restoreFocusRef.current = keyboard;
    viewerWorksRef.current = sequence;
    viewerModeRef.current = mode;
    viewerIdRef.current = work.id;
    resetEditor();
    setSelectedId(work.id);
  }, [resetEditor, router]);
  const openWork = useCallback((event: MouseEvent<HTMLAnchorElement>, work: GalleryCollectionArtwork) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return;
    event.preventDefault();
    const sequence = galleryViewerSequence(allArtworks, works, work);
    // Opening a card keeps its position in the ordinary circular sequence.
    void openViewingSession(event.currentTarget, event.detail === 0, sequence, "normal", work);
  }, [allArtworks, works, openViewingSession]);
  // Consume a pre-hydration grid choice only once, through the very same
  // viewer and Back entry as a normal click. The card may have disappeared
  // or been replaced when local display preferences were restored.
  useEffect(() => {
    const card = earlyCardRef.current;
    if (!card) return;
    earlyCardRef.current = undefined;
    const { opener, id, page, source, keyboard } = card;
    if (
      document.hidden || viewerIntentRef.current || window.location.href !== page ||
      !opener.isConnected || !gridRef.current?.contains(opener) || opener.href !== source ||
      opener.closest<HTMLElement>("[data-gallery-artwork]")?.dataset.galleryArtwork !== id
    ) return;
    const work = works.find((entry) => entry.id === id);
    if (!work || new URL(work.full, window.location.href).href !== source) return;
    void openViewingSession(opener, keyboard, galleryViewerSequence(allArtworks, works, work), "normal", work);
  }, [allArtworks, works, openViewingSession]);
  const refreshNow = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      try {
        setLegacyTitles(readGalleryTitles(window.localStorage));
      } catch {
        // The shared titles below do not need this browser's storage.
      }
      const reload = communityReloadRef.current;
      let ok = (await communityReloadRef.current?.()) ?? false;
      // A sign-in or sign-out during the read replaced the reader and dropped
      // this read: report the new reader's read, not a failure (and nothing
      // once the page has gone).
      const current = communityReloadRef.current;
      if (!current) return;
      if (!ok && current !== reload) ok = await current();
      const time = new Date().toLocaleTimeString("ja-JP", { hour: "2-digit", minute: "2-digit" });
      setRefreshedAt(ok ? `${time} 更新` : "更新できませんでした");
      if (ok) {
        setJustRefreshed(true);
        // A newer refresh keeps its full confirmation time.
        window.clearTimeout(justRefreshedTimerRef.current);
        justRefreshedTimerRef.current = window.setTimeout(() => setJustRefreshed(false), 2400);
      }
    } finally {
      setRefreshing(false);
    }
  };
  const closeViewer = () => {
    resetEditor();
    dialogRef.current?.close();
    setSelectedId(null);
    viewerWorksRef.current = [];
    viewerIdRef.current = null;
    viewerModeRef.current = "normal";
  };
  const moveWork = (step: number) => {
    if (editing || confirmDelete || communityBusy) return;
    const next = galleryAdjacentId(
      availableGalleryDeck(viewerWorksRef.current, allArtworksRef.current).map((work) => work.id),
      viewerIdRef.current ?? "",
      step,
      viewerModeRef.current,
    );
    if (next) {
      selectionDirectionRef.current = step < 0 ? -1 : 1;
      resetEditor();
      viewerIdRef.current = next;
      setSelectedId(next);
      const here = router.history.location;
      const record = readGalleryViewerRecord(
        (here.state as { galleryViewer?: unknown }).galleryViewer,
      );
      if (record)
        router.history.replace(galleryArtworkHref(here.href, next), {
          ...here.state,
          galleryViewer: { ...record, id: next },
        });
    }
  };
  const remixViewingSession = () => {
    if (editing || confirmDelete || communityBusy || viewerModeRef.current !== "shuffle") return;
    const deck = shuffleGalleryDeck(
      availableGalleryDeck(viewerWorksRef.current, allArtworksRef.current),
      viewerIdRef.current,
    );
    if (deck.length < 2) return;
    // The end-of-deck action disappears after mixing; retain focus in the modal.
    dialogRef.current?.focus({ preventScroll: true });
    viewerWorksRef.current = deck;
    viewerIdRef.current = deck[0].id;
    resetEditor();
    setSelectedId(deck[0].id);
    const here = router.history.location;
    const record = readGalleryViewerRecord(
      (here.state as { galleryViewer?: unknown }).galleryViewer,
    );
    if (record)
      router.history.replace(galleryArtworkHref(here.href, deck[0].id), {
        ...here.state,
        galleryViewer: {
          ...record,
          id: deck[0].id,
          ids: deck.map((work) => work.id),
          mode: "shuffle",
        },
      });
  };
  const revealPersonalFeedback = useCallback((ref: { current: HTMLElement | null }) => {
    if (!dialogRef.current?.open) return;
    // Wait for the action result to render. Scroll only the compact viewer
    // header; keep keyboard focus and the underlying collection position intact.
    window.requestAnimationFrame(() => {
      if (dialogRef.current?.open) revealGalleryControl(ref.current);
    });
  }, []);
  const changeFavorite = useCallback((id: string, event?: MouseEvent<HTMLButtonElement>) => {
    if (favoritesOnly && event) rememberDiscoveryFocus(event, id);
    updateFavorite(id);
    revealPersonalFeedback(favoriteFeedbackRef);
  }, [favoritesOnly, rememberDiscoveryFocus, revealPersonalFeedback, updateFavorite]);
  const changeFeature = (id: string | null) => {
    const next = updateFeature(id);
    // On failure keep the unsaved print across a trip to the exhibition.
    // On success the saved value owns the display, including cross-tab updates.
    if (next.featurePending) previewArtwork(id ?? GALLERY_DEFAULT_ARTWORK.id, id);
    else previewArtwork(null);
    revealPersonalFeedback(featureFeedbackRef);
    return !next.featurePending;
  };
  const resetDiscovery = (event: MouseEvent<HTMLButtonElement>) => {
    rememberDiscoveryFocus(event);
    setQuery("");
    setCategory("all");
    setFavoritesOnly(false);
  };

  const writeToken = () => {
    if (!galleryViewer?.signedIn || accountIdRef.current !== accountId)
      throw new Error("会員としてログインしてください。");
    return getBearerToken() ?? undefined;
  };
  const claimPreviousPosts = async () => {
    const client = legacyClientRef.current;
    const reload = communityReloadRef.current;
    if (!accountId || !galleryViewer?.signedIn || !client || !reload || communityBusyRef.current)
      return;
    communityBusyRef.current = true;
    setCommunityBusy(true);
    setCommunityMessage("");
    setCommunityError("");
    try {
      const token = await readLegacyGalleryToken(client);
      if (communityReloadRef.current !== reload) return;
      const count = await claimLegacyGalleryPosts(token ?? "", writeToken());
      if (communityReloadRef.current !== reload) return;
      await reload();
      if (communityReloadRef.current !== reload) return;
      setClaimedAccountId(accountId);
      setCommunityMessage(
        count
          ? `以前の投稿${count}点を引き継ぎました。`
          : "このブラウザーから新たに引き継げる投稿はありません。",
      );
    } catch (error) {
      if (communityReloadRef.current === reload)
        setCommunityError(
          error instanceof Error ? error.message : "以前の投稿を引き継げませんでした。",
        );
    } finally {
      communityBusyRef.current = false;
      if (communityReloadRef.current) setCommunityBusy(false);
    }
  };
  const addCommunityImages = async (files: File[]) => {
    const reload = communityReloadRef.current;
    if (!files.length || !submissionOwner || !communityReady || !reload || communityBusyRef.current)
      return;
    setPostRefreshFailed(false);
    if (files.length > 5) {
      setPendingImages([]);
      setCommunityMessage("");
      setCommunityError("一度に選べる画像は5枚までです。");
      return;
    }
    const request = new AbortController();
    uploadRequest.current = request;
    communityBusyRef.current = true;
    if (postImagesRef.current === document.activeElement)
      communityControlsRef.current?.focus({ preventScroll: true });
    setCommunityBusy(true);
    setCommunityMessage("処理しています…");
    setCommunityError("");
    let added = 0;
    let unconfirmed = false;
    let expired = false;
    const retryFiles: File[] = [];
    const failures: string[] = [];
    try {
      const storageClient = await createGalleryStorageClient(communityConfigRef.current);
      for (const [index, file] of files.entries()) {
        if (request.signal.aborted) return;
        setCommunityMessage(
          `${index + 1} / ${files.length}点目の画像を確認して公開しています…`,
        );
        let prepared: File | undefined;
        try {
          prepared = await prepareCommunityUpload(file);
          if (request.signal.aborted) return;
          await postCommunityGalleryImage(prepared, writeToken(), storageClient, request.signal);
          added++;
        } catch (error) {
          if (request.signal.aborted) return;
          failures.push(
            `${file.name}：${error instanceof Error ? error.message : "投稿できませんでした。"}`,
          );
          if (error instanceof GalleryPostUnconfirmedError) {
            unconfirmed = true;
          } else if (error instanceof GalleryRequestError && error.status === 401) {
            expired = true;
            if (index + 1 < files.length) failures.push("残りの画像は送信していません。");
            break;
          } else if (
            prepared &&
            (!(error instanceof GalleryRequestError) ||
              [0, 408, 409, 429, 500, 502, 503, 504].includes(error.status))
          ) {
            // Keep only files that can be retried safely with explicit confirmation.
            retryFiles.push(file);
          }
        }
      }
      if (request.signal.aborted) return;
      // The upload result is already known even if the list takes time to load.
      setPendingImages(expired ? [] : retryFiles);
      setCommunityMessage(added ? `${added}点を公開しました。すべての訪問者が見られます。` : "");
      setCommunityError(failures.join("\n"));
      // Even when the write succeeds, the following list read may be the
      // first request to discover that the session has expired.
      publicationToCheck.current = added || unconfirmed ? submissionOwner : null;
      if (expired && document.activeElement === communityControlsRef.current)
        focusGalleryPostAction(communityPanelRef.current?.querySelector("summary"));
      if (added || unconfirmed || expired) {
        const refreshed = await reload();
        if (request.signal.aborted) return;
        setPostRefreshFailed(!refreshed);
      }
      if (added || unconfirmed) {
        // Leave filters the reader changed during the upload alone.
        setCategory((current) => (current === category ? "community" : current));
        setQuery((current) => (current === query ? "" : current));
        setFavoritesOnly((current) => (current === favoritesOnly ? false : current));
      }
    } catch (error) {
      if (!request.signal.aborted) {
        setCommunityMessage("");
        setCommunityError(error instanceof Error ? error.message : "投稿できませんでした。");
      }
    } finally {
      if (!request.signal.aborted) {
        uploadRequest.current = null;
        communityBusyRef.current = false;
        setCommunityBusy(false);
      }
    }
  };
  const cancelDelete = () => {
    setConfirmDelete(false);
    deleteButtonRef.current?.focus({ preventScroll: true });
  };
  const removeCommunityImage = async () => {
    if (!selected || !canDeleteSelected || communityBusyRef.current) return;
    const work = selected;
    communityBusyRef.current = true;
    setCommunityBusy(true);
    setSaveError("");
    try {
      await deleteCommunityGalleryImage(work.id, writeToken());
      closeViewer();
      // A failed reload must not leave the hidden work on show until the next one.
      if (!(await communityReloadRef.current?.()))
        setCommunityPosts((current) => current.filter((post) => post.id !== work.id));
      if (communityReloadRef.current)
        setCommunityMessage(
          `${numberFor(work)}を非公開にしました。「非公開にした投稿」から復元できます。`,
        );
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "投稿を非公開にできませんでした。");
    } finally {
      communityBusyRef.current = false;
      if (communityReloadRef.current) setCommunityBusy(false);
    }
  };
  const restoreCommunityImage = async (post: CommunityGalleryPost) => {
    if (!galleryViewer?.signedIn || !post.canDelete || communityBusyRef.current) return;
    communityBusyRef.current = true;
    setCommunityBusy(true);
    setCommunityError("");
    try {
      await restoreCommunityGalleryImage(post.id, writeToken());
      // A failed reload must not keep offering a restore that is already done.
      if (!(await communityReloadRef.current?.()))
        setDeletedPosts((current) => current.filter((item) => item.id !== post.id));
      setCommunityMessage(`${numberFor(communityPostToArtwork(post))}を公開展示に戻しました。`);
    } catch (error) {
      setCommunityError(error instanceof Error ? error.message : "投稿を復元できませんでした。");
    } finally {
      communityBusyRef.current = false;
      setCommunityBusy(false);
    }
  };
  const beginTitleEdit = (legacyTitle?: string) => {
    if (!selected || !canEditSelectedTitle || communityBusyRef.current) return;
    titleEditorOpenerRef.current = legacyTitle === undefined ? editButtonRef : legacyEditButtonRef;
    setSaveError("");
    setDraft(legacyTitle ?? titles[selected.id] ?? "");
    setEditingVersion(sharedTitles[selected.id]?.version ?? 0);
    setTitleConflict(null);
    setTitleSaveFeedback(null);
    setEditing(true);
  };
  const publishTitle = async (form: HTMLFormElement) => {
    if (!selected || !canEditSelectedTitle || communityBusyRef.current || titleConflict) return;
    const work = selected;
    const replyBelongsToEditor = () =>
      accountIdRef.current === accountId &&
      viewerIdRef.current === work.id &&
      dialogRef.current?.open &&
      form.isConnected;
    if (form.contains(document.activeElement)) dialogRef.current?.focus({ preventScroll: true });
    communityBusyRef.current = true;
    setCommunityBusy(true);
    setTitleSaveFeedback(null);
    try {
      const entry = await updateCommunityGalleryTitle(work.id, draft, editingVersion, writeToken());
      setSharedTitles((current) => mergeCommunityGalleryTitles(current, { [work.id]: entry }));
      if (!replyBelongsToEditor()) return;
      setTitleSaveFeedback({
        kind: "success",
        message: "タイトルを公開しました。すべての訪問者に表示されます。",
      });
      setEditing(false);
    } catch (error) {
      if (!replyBelongsToEditor()) return;
      let message: string;
      if (error instanceof GalleryRequestError && error.status === 409 && error.current) {
        setTitleConflict(error.current);
        setSharedTitles((current) =>
          mergeCommunityGalleryTitles(current, { [work.id]: error.current! }),
        );
        message =
          "編集中に別の利用者がタイトルを変更しました。最新のタイトルを確認してから再編集してください。下書きは残しています。";
      } else if (error instanceof GalleryRequestError && error.status === 429) {
        const wait = error.retryAfterSeconds;
        message = wait
          ? `短時間にタイトル更新が続きました。${wait}秒ほど待ってから再度お試しください。下書きは残しています。`
          : "短時間にタイトル更新が続きました。少し待ってから再度お試しください。下書きは残しています。";
      } else
        message = error instanceof Error ? error.message : "タイトルを公開できませんでした。";
      setTitleSaveFeedback({ kind: "error", message });
    } finally {
      communityBusyRef.current = false;
      setCommunityBusy(false);
    }
  };

  const resolveTitleConflict = (useLatestTitle: boolean) => {
    if (!titleConflict) return;
    if (useLatestTitle) setDraft(titleConflict.title);
    setEditingVersion(titleConflict.version);
    setTitleConflict(null);
    setTitleSaveFeedback(null);
    titleInputRef.current?.focus({ preventScroll: true });
    revealGalleryControl(titleInputRef.current);
  };

  // The wall ends on the ground of its last print.
  const lastWork = works.at(-1);
  const favoriteIds = useMemo(() => new Set(favorites), [favorites]);
  // The wall is planned from the aspect ratios alone; titles only take room.
  const [hangWorks] = useState(createGalleryHanger);
  const hangs = useMemo(
    () => hangWorks(works, display.preferences.density),
    [hangWorks, works, display.preferences.density],
  );
  useGalleryTitleRoom(gridRef, works, titles);
  // Reveal the remaining heart only after the captions have sized the new rows.
  useLayoutEffect(restoreDiscoveryFocus);
  const cards = useMemo(() => works.map((work, index) => (
    <GalleryGridCard
      key={work.id}
      work={work}
      hang={hangs[index]}
      firstThumbnail={index === 0}
      density={display.preferences.density}
      title={titles[work.id]}
      favorite={favoriteIds.has(work.id)}
      returnTarget={discussionReturnCard?.id === work.id}
      openWork={openWork}
      changeFavorite={changeFavorite}
    />
  )), [works, hangs, display.preferences.density, titles, favoriteIds, discussionReturnCard, openWork, changeFavorite]);

  const exhibition = (
    <div
      id="gallery-top"
      className="world gallery-page"
      data-gallery-page="true"
      data-discussion-gallery-managed
    >
      {arriving && (
        <div className="gallery-arrival">
          <GalleryCurtain phase="revealing" />
        </div>
      )}
      <header className="gallery-topbar">
        <Link className="gallery-brand" to="/world">
          DECEPTION WORLD<span>VISUAL COLLECTION</span>
        </Link>
        <div className="gallery-topbar-actions">
          {/* Pull everyone's latest titles and posts now, rather than at the
              next 30-second refresh. */}
          <button
            type="button"
            className="gallery-refresh"
            onClick={refreshNow}
            // Busy, not disabled: a disabled control drops its focus to the
            // body, which sent a pointer press back to the top of the page.
            aria-disabled={refreshing}
            data-busy={refreshing ? "true" : undefined}
            aria-describedby="gallery-refresh-status"
          >
            <span aria-hidden="true">↻</span>
            {refreshing ? "更新中" : justRefreshed ? "更新済み" : "更新"}
          </button>
          <span id="gallery-refresh-status" className="gallery-refresh-status" aria-live="polite">
            {refreshedAt}
          </span>
          <a href="#gallery-collection" onClick={() => prioritizeGalleryFirstRow(gridRef.current)}>
            作品を見る
          </a>
          <SideMenuTrigger open={menuOpen} onOpenChange={setMenuOpen} />
        </div>
      </header>
      <main id="gallery-main" className="dg-focus-scope" ref={recoverGalleryThumbnails}>
        {linkNotice && (
          <div className="gallery-link-notice">
            <p role="status">
              {linkNotice === "waiting"
                ? "リンク先の投稿作品を読み込んでいます。"
                : linkNotice === "error"
                  ? "リンク先の投稿作品を読み込めませんでした。更新して、もう一度確認できます。"
                  : linkNotice === "missing"
                    ? "リンク先の作品は公開されていないか、見つかりません。ほかの作品は引き続き鑑賞できます。"
                    : "この作品リンクは読み取れませんでした。ギャラリーから作品を選んでください。"}
            </p>
            {linkNotice === "waiting" && (
              <button
                type="button"
                className="gallery-viewer-close"
                onClick={() => {
                  if (cancelLinkedWorkRef.current?.(viewerIntentRef.current))
                    document.getElementById("gallery-title")?.focus({ preventScroll: true });
                }}
              >
                表示をキャンセル
              </button>
            )}
            {linkNotice === "error" && (
              <button
                type="button"
                className="gallery-viewer-close"
                aria-disabled={refreshing}
                onClick={refreshNow}
              >
                {refreshing ? "更新中…" : "もう一度読み込む"}
              </button>
            )}
          </div>
        )}
        <section
          className="gallery-intro gallery-artwork-intro"
          aria-labelledby="gallery-title"
          // Match the stage to the selected print without cropping it.
          style={{
            ["--gallery-feature-ratio" as string]: (featured.width / featured.height).toFixed(3),
            ...galleryPlateStyle(featured),
            // Until a saved choice is known, no other print's ground shows.
            ...(featureReady ? undefined : { ["--pl-l" as string]: undefined, ["--pl-r" as string]: undefined }),
            ["--gallery-feature-bleed" as string]: featureReady && firstPrintSettled
              ? `url("${featured.preview}")`
              : undefined,
          }}
        >
          <header className="gallery-screening-heading">
            <div className="gallery-intro-copy">
              <p className="gallery-horizon-title" aria-hidden="true">DECEPTION WORLD</p>
              <h1 id="gallery-title" tabIndex={-1} data-skip-native-target="">
                <span className="gallery-title-opening">光と影の、</span>
                <span>展示室。</span>
              </h1>
              <p className="gallery-intro-description">戦いの一瞬から、静かな横顔まで。</p>
            </div>
            <nav className="gallery-screening-nav" aria-label="ギャラリーの入口">
              <a
                className="gallery-enter"
                href="#gallery-collection"
                onClick={() => prioritizeGalleryFirstRow(gridRef.current)}
              >
                作品一覧 <span aria-hidden="true">↓</span>
              </a>
              <Link to="/gallery-tours">
                鑑賞ツアー <span aria-hidden="true">↗</span>
              </Link>
            </nav>
          </header>
          <ArtworkStage
            variant="gallery"
            artwork={{
              id: featured.id,
              retryInPlace: featured.category !== "community",
              // Track both signed addresses. The renderer below still tries derivatives first.
              src: featured.category === "community" ? featured.full : featured.medium,
              srcSet: featured.fullSrcSet ?? featured.srcSet,
              alternateSrc: featured.category === "community" ? undefined : featured.thumb,
              width: featured.width,
              height: featured.height,
              alt: featured.alt,
            }}
            controls={
              <div
                className="gallery-stage-controls"
                inert={!featureReady}
                style={{ visibility: featureReady ? undefined : "hidden" }}
              >
                <div
                  className="gallery-stage-candidates"
                  role="group"
                  aria-label="原画をプレビュー"
                >
                  {[-2, -1, 0, 1, 2].map((step) => {
                    const index = Math.max(
                      0,
                      allArtworks.findIndex((work) => work.id === featured.id),
                    );
                    const item =
                      allArtworks[(index + step + allArtworks.length) % allArtworks.length];
                    return (
                      <button
                        key={item.id}
                        type="button"
                        aria-pressed={item.id === featured.id}
                        onKeyDown={moveStagePreview}
                        onClick={() => previewArtwork(item.id)}
                        aria-label={`${numberFor(item)}をプレビュー`}
                      >
                        {firstPrintSettled && item.category === "community" ? (
                          <GalleryCommunityImage
                            work={item}
                            alt=""
                            width={64}
                            height={64}
                            loading="lazy"
                            decoding="async"
                          />
                        ) : (
                          <img
                            data-gallery-thumbnail=""
                            sizes={
                              firstPrintSettled ? galleryCandidateSizes(item.width, item.height) : undefined
                            }
                            srcSet={firstPrintSettled ? item.srcSet : undefined}
                            src={firstPrintSettled ? item.preview : undefined}
                            onError={({ currentTarget }) => {
                              if (
                                currentTarget.currentSrc !== currentTarget.src &&
                                !currentTarget.currentSrc.includes("?retry=")
                              )
                                currentTarget.removeAttribute("srcset");
                            }}
                            alt=""
                            width={64}
                            height={64}
                            loading="lazy"
                            decoding="async"
                          />
                        )}
                        <span>{numberFor(item)}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            }
            renderArtwork={(artwork) => {
              const print = allArtworks.find((work) => work.id === artwork.id);
              if (!print) return null;
              const target =
                print.id === featured.id && featureReady ? discussionGalleryTarget(print.id) : null;
              const image = featureReady && entryPrint.current?.id === print.id ? (
                <GalleryEntryPrint
                  image={entryPrint.current.image}
                  onDetach={entryPrint.detach}
                  alt={print.alt}
                  full={print.full}
                  onSettled={setFirstPrintSettled}
                />
              ) : print.category === "community" ? (
                <GalleryCommunityImage
                  work={print}
                  responsive
                  sizes={galleryStageSizes(print.width, print.height)}
                  alt={print.alt}
                  width={print.width}
                  height={print.height}
                  fetchPriority={print.id === featured.id ? "high" : "low"}
                  decoding="async"
                  onSettled={setFirstPrintSettled}
                />
              ) : (
                <img
                  src={artwork.src}
                  srcSet={artwork.srcSet}
                  sizes={galleryStageSizes(print.width, print.height)}
                  alt={print.alt}
                  width={print.width}
                  height={print.height}
                  fetchPriority={print.id === featured.id ? "high" : "low"}
                  decoding="async"
                  onLoad={(event) => {
                    rememberGalleryNativeLoad(print.full, event.currentTarget.currentSrc);
                    setFirstPrintSettled(true);
                  }}
                  onError={() => setFirstPrintSettled(true)}
                />
              );
              const link = (
                <a
                  className="gallery-feature-open"
                  ref={print.category === "community" ? undefined : recoverGalleryPrint}
                  data-gallery-feature-id={print.id}
                  href={print.full}
                  onClick={(event) => openWork(event, print)}
                  style={{
                    ["--gallery-feature-ratio" as string]: (print.width / print.height).toFixed(
                      3,
                    ),
                    ["--gallery-ar" as string]: (print.width / print.height).toFixed(3),
                  }}
                  aria-haspopup="dialog"
                  aria-controls="gallery-viewer"
                  aria-label={`${numberFor(print)}を拡大して鑑賞`}
                >
                  {image}
                  <span className="gallery-print-index" aria-hidden="true">{numberFor(print)} / {allArtworks.length}</span>
                  <span className="gallery-feature-zoom" aria-hidden="true">
                    <UiVectorIcon kind="zoom" size={22} />
                  </span>
                </a>
              );
              if (!featureReady) return featureResolved ? null : <noscript>{link}</noscript>;
              return (
                <>
                  {link}
                  {target && (
                    <ImageDiscussion
                      target={target}
                      title={numberFor(print)}
                      placement="viewer"
                      returnTo={galleryArtworkHref("/gallery", print.id)}
                      returnTarget={false}
                    />
                  )}
                </>
              );
            }}
          >
            <figure
              className="gallery-feature"
              inert={!featureReady}
              style={{
                visibility: featureReady ? undefined : "hidden",
                ["--gallery-feature-ratio" as string]: (featured.width / featured.height).toFixed(
                  3,
                ),
                ["--gallery-ar" as string]: (featured.width / featured.height).toFixed(3),
              }}
            >
              {/* A long title scrolls inside its own 84px slot. Do not inherit
                  the previous work's last line when the preview changes. */}
              <figcaption key={featured.id} tabIndex={0} aria-label="表示中の作品番号とタイトル">
                <span className="gallery-ring-number">{numberFor(featured)}</span>
                {titles[featured.id] && <span>{titles[featured.id]}</span>}
              </figcaption>
              <div className="gallery-feature-settings">
                <div className="gallery-print-arrows">
                  <button type="button" aria-label="前のトップ作品をプレビュー" onClick={() => previewStep(-1)}>
                    <ChevronLeft size={18} aria-hidden="true" />
                  </button>
                  <button type="button" aria-label="次のトップ作品をプレビュー" onClick={() => previewStep(1)}>
                    <ChevronRight size={18} aria-hidden="true" />
                  </button>
                </div>
                <div className="gallery-feature-personal">
                  <p>自分のブラウザーにトップ作品を保存</p>
                  <button
                    type="button"
                    className="gallery-feature-save"
                    ref={saveFeatureRef}
                    onKeyDown={preventRepeatedPreference}
                    aria-pressed={savedFeaturedId === featured.id}
                    aria-disabled={savedFeaturedId === featured.id}
                    onClick={() => {
                      if (savedFeaturedId !== featured.id) changeFeature(featured.id);
                    }}
                  >
                    {savedFeaturedId === featured.id ? "トップに設定済み" : "トップに飾る"}
                  </button>
                  {(featuredId || featurePending) && (
                    <button
                      type="button"
                      className="gallery-feature-reset"
                      onKeyDown={preventRepeatedPreference}
                      onClick={() => {
                        // Only a successful reset removes this button.
                        if (changeFeature(null)) saveFeatureRef.current?.focus({ preventScroll: true });
                      }}
                    >
                      初期設定に戻す
                    </button>
                  )}
                </div>
                {!isCommunityGalleryId(featured.id) && (
                  <Link
                    className="exhibition-room-entry"
                    to="/exhibition"
                    search={{ work: featured.id }}
                  >
                    立体展示室で見る <span aria-hidden="true">↗</span>
                  </Link>
                )}
              </div>
              <div
                className="gallery-stage-feedback"
                tabIndex={0}
                aria-label="トップ作品の保存結果"
              >
                {featureMessage && (
                  <p className="gallery-feature-feedback" role="status">
                    {featureMessage}
                  </p>
                )}
                {featureError && (
                  <p className="gallery-feature-feedback is-error" role="alert">
                    {featureError}
                  </p>
                )}
              </div>
            </figure>
          </ArtworkStage>
        </section>
        <section
          id="gallery-collection"
          className="gallery-collection"
          aria-labelledby="gallery-collection-title"
        >
          <i className="ring-divider ring-enter" aria-hidden="true" />
          <div className="gallery-collection-heading">
            <div>
              <h2 id="gallery-collection-title">作品を巡る</h2>
            </div>
            <div className="gallery-collection-meta">
              <p className="gallery-count">
                {works.length} / {allArtworks.length}点を表示
              </p>
              <a
                href="#gallery-account"
                onClick={(event) => {
                  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                  if (communityPanelRef.current) communityPanelRef.current.open = true;
                }}
              >
                画像を投稿 <span aria-hidden="true">↘</span>
              </a>
            </div>
          </div>
          <div className="gallery-browse-panel">
            <div className="gallery-discovery-controls">
              <GallerySearchControls query={query} onQueryChange={setQuery} />
              <button
                type="button"
                ref={favoritesFilterRef}
                onKeyDown={preventRepeatedPreference}
                className="gallery-favorites-filter"
                aria-pressed={favoritesOnly}
                onClick={() => setFavoritesOnly((current) => !current)}
              >
                お気に入りのみ{" "}
                <span>{allArtworkIds.filter((id) => favoriteIds.has(id)).length}</span>
              </button>
              <label className="gallery-order">
                <span>並び順</span>
                <select
                  {...gallerySelectFocus}
                  value={order}
                  onChange={(event) => setOrder(event.target.value as "number" | "newest")}
                >
                  <option value="number">番号順</option>
                  <option value="newest">新しい作品から</option>
                </select>
              </label>
              {(query || category !== "all" || favoritesOnly) && (
                <button type="button" className="gallery-reset-filter" onClick={resetDiscovery}>
                  絞り込みを解除
                </button>
              )}
            </div>
            <nav className="gallery-filters" aria-label="展示の分類" ref={selectionFiltersRef}>
              <span className="gallery-selection-marker" aria-hidden="true" />
              {GALLERY_CATEGORIES.map((item) => (
                <button
                  type="button"
                  key={item.id}
                  aria-pressed={category === item.id}
                  onClick={() => setCategory(item.id)}
                >
                  {item.label}
                  <span>
                    {item.id === "all"
                      ? allArtworks.length
                      : allArtworks.filter((work) => work.category === item.id).length}
                  </span>
                </button>
              ))}
              <button
                type="button"
                aria-pressed={category === "community"}
                onClick={() => setCategory("community")}
              >
                みんなの投稿<span>{communityWorks.length}</span>
              </button>
            </nav>
            <GalleryFilterSummary {...discoverySummary} />
            {!communityLoaded && !communityLoadError && (
              <p className="gallery-save-message" role="status">
                共有作品を読み込んでいます。
              </p>
            )}
            {communityLoadError && (
              <p className="gallery-personal-message is-error" role="alert">
                {communityLoadError}
              </p>
            )}
            {favoriteStatus && (
              <p
                className="gallery-save-message gallery-personal-feedback"
                role="status"
                data-gallery-favorite-feedback
              >
                {favoriteStatus}
              </p>
            )}
            {favoriteError && (
              <p
                className="gallery-save-message gallery-personal-feedback is-error"
                role="alert"
                data-gallery-favorite-feedback
              >
                {favoriteError}
              </p>
            )}
            <div className="gallery-shuffle-entry">
              <button
                type="button"
                className="gallery-shuffle-start"
                disabled={works.length === 0}
                onClick={(event) =>
                  void openViewingSession(
                    event.currentTarget,
                    event.detail === 0,
                    shuffleGalleryDeck(works),
                    "shuffle",
                  )
                }
              >
                <Shuffle aria-hidden="true" size={18} />
                この{works.length}作品から、おまかせで鑑賞
              </button>
              <p>一枚から気軽に、好きなところまで。</p>
            </div>
            <GalleryDisplaySettings
              value={display.preferences}
              onChange={display.update}
              onReset={display.reset}
              status={display.status}
              error={display.error}
            />
          </div>
          <div
            className="gallery-grid"
            data-gallery-density={display.preferences.density}
            style={galleryHangGaps(display.preferences.density)}
            ref={gridRef}
            onFocusCapture={(event) => {
              // A heart can receive focus before its card first intersects.
              // Measure at its resting position and don't animate it offscreen.
              const card = event.target.closest<HTMLElement>("[data-gallery-artwork]");
              if (card) card.dataset.galleryEnter = "settled";
            }}
          >
            {cards}
          </div>
          {works.length === 0 && (
            <div className="gallery-empty">
              <p>{galleryEmptyMessage(discoverySummary)}</p>
              <button type="button" onClick={resetDiscovery}>
                絞り込みを解除
              </button>
            </div>
          )}
          <section
            className="gallery-account"
            aria-labelledby="gallery-account-title"
            style={lastWork && galleryPlateStyle(lastWork)}
          >
            <details className="gallery-community-disclosure" ref={communityPanelRef}>
              <summary id="gallery-account">
                <h3 id="gallery-account-title">みんなの展示室</h3>
                <span>画像を投稿・管理する</span>
              </summary>
              <p>作品はだれでも閲覧できます。会員は画像を投稿し、自分の作品を管理できます。</p>
              {!accountLoading && !galleryViewer?.signedIn && (!accountId || galleryViewer) && (
                <p>
                  <a className="gallery-personal-add" href={galleryLoginHref}>
                    ログインして投稿・管理する
                  </a>
                </p>
              )}
              {!communityReady && (
                <p>
                  {communityConfigChecked
                    ? "投稿設定の準備中です。しばらくしてからお試しください。"
                    : "投稿設定を確認しています。"}
                </p>
              )}
              {galleryViewer?.signedIn && (
                <div
                  ref={communityControlsRef}
                  className="gallery-personal-controls"
                  role="group"
                  aria-labelledby="gallery-account-title"
                  tabIndex={-1}
                  aria-busy={communityBusy}
                >
                  <div className="gallery-submission-copy">
                    <p id="gallery-community-privacy">
                      投稿した画像はすべての訪問者に公開されます。公開してよい画像を選んでください。
                    </p>
                    <div className="gallery-submission-specs" id="gallery-community-limits">
                      <span>1枚19MB（19MiB）まで</span>
                      <span>画質を保つ可逆圧縮</span>
                      <span>JPEG · PNG · WebP</span>
                    </div>
                    <details className="gallery-submission-details">
                      <summary>投稿前に確認</summary>
                      <div>
                        <p>
                          お気に入りとトップ作品の選択は、自分用の設定としてこのブラウザーに保存します。自分の投稿はログインしたアカウントでタイトル編集・非公開・復元ができます。以前の匿名投稿は、引き継ぐ前にブラウザーのデータを消すと管理できなくなります。
                        </p>
                        <p>
                          JPEG・PNG・WebPの静止画像、元の画像は1枚19MB（19MiB）・4,000万画素まで。一度に5枚選べます。解像度・色・透過を保つ可逆圧縮で投稿し、縮小や画質を下げる再圧縮は行いません。圧縮で小さくならない場合も、同じ画質のまま保存します。
                        </p>
                        <p>
                          画像の向き情報だけを残し、その他のEXIF・GPS・XMPの撮影情報は除去します。ICC色プロファイルは保持しますが、プロファイル内の説明情報は残る場合があります。HDR補助画像付きJPEGには対応していません。
                        </p>
                        <p>
                          1アカウントにつき50枚・合計100MBまで、投稿は1日10回までです。非公開にした投稿も復元用に保存され、枚数と容量に含まれます。
                        </p>
                      </div>
                    </details>
                  </div>
                  <button
                    ref={chooseImagesRef}
                    type="button"
                    className="gallery-personal-add"
                    disabled={!communityReady || communityBusy}
                    aria-describedby="gallery-community-privacy gallery-community-limits"
                    onClick={() => communityInputRef.current?.click()}
                  >
                    {communityBusy ? "処理しています…" : "自分の画像を追加"}
                  </button>
                  <input
                    ref={communityInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    multiple
                    hidden
                    disabled={!communityReady || communityBusy}
                    aria-label="追加する自分の画像を選択"
                    onChange={(event) => {
                      const files = Array.from(event.currentTarget.files ?? []);
                      event.currentTarget.value = "";
                      if (!files.length || communityBusyRef.current) return;
                      publicationToCheck.current = null;
                      setPostRefreshFailed(false);
                      setCommunityMessage("");
                      if (files.length > 5) {
                        setPendingImages([]);
                        setCommunityError("一度に選べる画像は5枚までです。");
                        return;
                      }
                      setPendingImages(files);
                      setCommunityError("");
                    }}
                  />
                  {pendingImages.length > 0 && (
                    <div className="gallery-pending-images">
                      <p id="gallery-post-confirmation" role="status">
                        {pendingImages.length}
                        点を選択しました。「投稿する」を押すと、すべての訪問者に公開されます。
                      </p>
                      <ul id="gallery-post-files">
                        {pendingImages.map((file, index) => (
                          <li key={`${file.name}-${index}`}>
                            {file.name}（{(file.size / (1024 * 1024)).toFixed(1)}MB）
                          </li>
                        ))}
                      </ul>
                      <div className="gallery-viewer-actions">
                        <button
                          ref={postImagesRef}
                          type="button"
                          className="gallery-personal-add"
                          aria-describedby="gallery-post-confirmation gallery-post-files"
                          disabled={communityBusy || !communityReady}
                          onClick={() => {
                            void addCommunityImages(pendingImages);
                          }}
                        >
                          {communityBusy ? "処理しています…" : "投稿する"}
                        </button>
                        <button
                          type="button"
                          className="gallery-viewer-close"
                          disabled={communityBusy}
                          onClick={(event) => {
                            setPendingImages([]);
                            if (event.currentTarget === document.activeElement)
                              focusGalleryPostAction(chooseImagesRef.current);
                          }}
                        >
                          選択を取り消す
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
              {legacyAvailable && (!accountId || claimedAccountId !== accountId) && (
                <details className="gallery-submission-details">
                  <summary>このブラウザーの以前の投稿を引き継ぐ</summary>
                  <div>
                    <p>以前の投稿を、現在ログインしているアカウントで管理できるようにします。</p>
                    {galleryViewer?.signedIn ? (
                      <button
                        type="button"
                        className="gallery-viewer-close"
                        disabled={communityBusy}
                        onClick={() => void claimPreviousPosts()}
                      >
                        以前の投稿を引き継ぐ
                      </button>
                    ) : (
                      <a className="gallery-viewer-close" href={galleryLoginHref}>
                        ログインして引き継ぐ
                      </a>
                    )}
                  </div>
                </details>
              )}
            </details>
            {/* 2026-12-03 (P2): the notices read as a quiet line inside the bar. */}
            {communityMessage && (
              <p className="gallery-personal-message" role="status">
                {communityMessage}
              </p>
            )}
            {(communityError || communityConfigError || showPostRefreshError) && (
              <p className="gallery-personal-message is-error" role="alert">
                {communityError || communityConfigError}
                {showPostRefreshError && " 一覧を更新できませんでした。「更新」で再読み込みしてください。"}
              </p>
            )}
          </section>
          {ownedDeletedPosts.length > 0 && (
            <details className="gallery-deleted-posts">
              <summary>非公開にした投稿（{ownedDeletedPosts.length}点）</summary>
              <ul>
                {ownedDeletedPosts.map((post) => (
                  <li key={post.id}>
                    <span>{numberFor(communityPostToArtwork(post))}</span>
                    <button
                      type="button"
                      className="gallery-viewer-close"
                      disabled={communityBusy}
                      onClick={() => {
                        void restoreCommunityImage(post);
                      }}
                    >
                      公開展示に戻す
                    </button>
                  </li>
                ))}
              </ul>
            </details>
          )}
          {saveError && (
            <p className="gallery-save-message is-error" role="alert">
              {saveError}
            </p>
          )}
        </section>
        <PageDiscussion target="page:gallery" title="ギャラリー" />
        <PagePeak />
      </main>
      <footer className="gallery-footer">
        <p>
          DECEPTION WORLD<span>GALLERY / VISUAL COLLECTION</span>
        </p>
        <Link to="/world">
          ワールドへ戻る <span aria-hidden="true">↗</span>
        </Link>
      </footer>
      <SideMenuLayer context="gallery" open={menuOpen} onOpenChange={setMenuOpen} />
      <dialog
        id="gallery-viewer"
        className="gallery-viewer"
        data-gallery-background={display.preferences.background}
        ref={dialogRef}
        tabIndex={-1}
        aria-labelledby={selected ? "gallery-viewer-title" : undefined}
        onClose={(event) => {
          // A close event can arrive after Forward has requested a fresh modal.
          if (!event.currentTarget.open && viewerActiveRef.current && !finishReturnRef.current)
            setSelectedId(null);
        }}
        onCancel={(event) => {
          event.preventDefault();
          if (communityBusy) {
            event.preventDefault();
            return;
          }
          if (confirmDelete) {
            event.preventDefault();
            cancelDelete();
            return;
          }
          if (editing) {
            event.preventDefault();
            cancelEditor();
            return;
          }
          restoreFocusRef.current = true;
          closeViewer();
        }}
        onKeyDown={(event) => {
          if (editing || confirmDelete || communityBusy || event.target instanceof HTMLInputElement)
            return;
          if (event.key === "Escape") restoreFocusRef.current = true;
          if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
            if (
              event.defaultPrevented ||
              event.altKey ||
              event.ctrlKey ||
              event.metaKey ||
              event.shiftKey
            )
              return;
            event.preventDefault();
            if (event.repeat) return;
            restoreFocusRef.current = true;
            moveWork(event.key === "ArrowLeft" ? -1 : 1);
          }
        }}
        onPointerDown={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          noteBackdropPress(event,
            event.clientX < rect.left ||
              event.clientX > rect.right ||
              event.clientY < rect.top ||
              event.clientY > rect.bottom);
        }}
        onPointerUp={(event) => {
          const outside = pressBeganOnBackdrop(event);
          const rect = event.currentTarget.getBoundingClientRect();
          const endedOutside =
            event.clientX < rect.left ||
            event.clientX > rect.right ||
            event.clientY < rect.top ||
            event.clientY > rect.bottom;
          if (
            outside &&
            endedOutside &&
            event.target === event.currentTarget &&
            !editing &&
            !confirmDelete &&
            !communityBusy
          )
            closeViewer();
        }}
      >
        {selected && (
          <div className="gallery-viewer-shell">
            <header className="gallery-viewer-header">
              <div>
                <h2 id="gallery-viewer-title">
                  <span className="gallery-viewer-number">{numberFor(selected)}</span>
                  {titles[selected.id] && (
                    <span className="gallery-personal-title">{titles[selected.id]}</span>
                  )}
                </h2>
                {isCommunityGalleryId(selected.id) && (
                  <p className="gallery-storage-note">みんなの投稿・公開展示</p>
                )}
              </div>
              <button
                type="button"
                className="gallery-viewer-close gallery-close-primary"
                disabled={communityBusy}
                onClick={closeViewer}
              >
                閉じる <span aria-hidden="true">×</span>
              </button>
              <details className="gallery-viewer-tools">
                <summary>
                  作品の設定
                  <span>
                    {canEditSelectedTitle
                      ? "トップ作品・背景・タイトル・共有リンク"
                      : "トップ作品・背景・共有リンク"}
                  </span>
                </summary>
                <p className="gallery-storage-note">
                  トップ作品とお気に入りは、このブラウザーに保存されます。
                </p>
                <div className="gallery-viewer-actions">
                  <button
                    type="button"
                    className="gallery-viewer-close"
                    aria-pressed={savedFeaturedId === selected.id}
                    disabled={editing || confirmDelete}
                    onClick={() => changeFeature(selected.id)}
                  >
                    {savedFeaturedId === selected.id ? "トップに設定済み" : "トップに飾る"}
                  </button>
                  {canEditSelectedTitle && (
                    <button
                      type="button"
                      className="gallery-viewer-close"
                      ref={editButtonRef}
                      disabled={editing || confirmDelete || communityBusy}
                      onClick={() => beginTitleEdit()}
                    >
                      タイトルを編集
                    </button>
                  )}
                  <button
                    type="button"
                    className="gallery-viewer-close"
                    aria-pressed={favorites.includes(selected.id)}
                    disabled={editing || confirmDelete}
                    onClick={() => changeFavorite(selected.id)}
                  >
                    {favorites.includes(selected.id) ? "♥ お気に入り" : "♡ お気に入り"}
                  </button>
                  {canDeleteSelected && (
                    <button
                      type="button"
                      className="gallery-viewer-close"
                      ref={deleteButtonRef}
                      disabled={editing || communityBusy || confirmDelete}
                      onClick={() => {
                        setSaveError("");
                        setConfirmDelete(true);
                      }}
                    >
                      非公開にする
                    </button>
                  )}
                </div>
                <GalleryShareControl
                  key={selected.id}
                  id={selected.id}
                  disabled={editing || confirmDelete || communityBusy}
                />
                <GalleryBackgroundControl
                  value={display.preferences.background}
                  onChange={(background) => display.update({ background })}
                  status={display.status}
                  error={display.error}
                />
              </details>
              {favoriteStatus && (
                <p
                  className="gallery-storage-note"
                  role="status"
                  data-gallery-favorite-feedback
                  ref={favoriteFeedbackRef}
                >
                  {favoriteStatus}
                </p>
              )}
              {favoriteError && (
                <p
                  className="gallery-storage-note"
                  role="alert"
                  data-gallery-favorite-feedback
                  ref={favoriteFeedbackRef}
                >
                  {favoriteError}
                </p>
              )}
              {featureMessage && (
                <p className="gallery-storage-note" role="status" ref={featureFeedbackRef}>
                  {featureMessage}
                </p>
              )}
              {featureError && (
                <p className="gallery-storage-note" role="alert" ref={featureFeedbackRef}>
                  {featureError}
                </p>
              )}
              {confirmDelete && (
                <div
                  className="gallery-delete-confirm"
                  role="group"
                  aria-labelledby="gallery-delete-question"
                >
                  <p id="gallery-delete-question">
                    {numberFor(selected)}を公開展示から外しますか？
                    投稿は削除されず、「非公開にした投稿」から公開展示に戻せます。
                  </p>
                  <div className="gallery-viewer-actions">
                    <button
                      type="button"
                      className="gallery-viewer-close"
                      disabled={communityBusy}
                      onClick={cancelDelete}
                    >
                      キャンセル
                    </button>
                    <button
                      type="button"
                      className="gallery-viewer-close"
                      ref={confirmDeleteRef}
                      disabled={communityBusy}
                      onClick={() => {
                        void removeCommunityImage();
                      }}
                    >
                      {communityBusy ? "処理しています…" : "非公開にする"}
                    </button>
                  </div>
                </div>
              )}
              {editing && canEditSelectedTitle && (
                <form
                  className="gallery-title-editor"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void publishTitle(event.currentTarget);
                  }}
                >
                  <label htmlFor="gallery-title-input">タイトル</label>
                  <input
                    id="gallery-title-input"
                    ref={titleInputRef}
                    value={draft}
                    disabled={communityBusy}
                    maxLength={COMMUNITY_GALLERY_TITLE_LIMIT}
                    onChange={(event) => setDraft(event.target.value)}
                    placeholder="空欄で保存すると番号だけに戻ります"
                    aria-describedby="gallery-title-help"
                  />
                  <p id="gallery-title-help">
                    120文字まで。公開するとすべての訪問者に表示されます。
                  </p>
                  {titleSaveFeedback?.kind === "error" && (
                    <p
                      className="gallery-save-message is-error"
                      role="alert"
                      ref={titleFeedbackRef}
                    >
                      {titleSaveFeedback.message}
                    </p>
                  )}
                  {titleConflict && (
                    <div className="gallery-title-conflict" role="status">
                      <p>最新の公開タイトル：{titleConflict.title || "（番号のみ）"}</p>
                      <p>
                        入力中の下書きは保持されています。最新の版を使って保存を再試行できます。
                      </p>
                      <button
                        type="button"
                        className="gallery-viewer-close"
                        ref={titleRecoveryRef}
                        onClick={() => resolveTitleConflict(false)}
                      >
                        下書きを最新versionで再試行
                      </button>
                      <button
                        type="button"
                        className="gallery-viewer-close"
                        onClick={() => resolveTitleConflict(true)}
                      >
                        最新タイトルを使う
                      </button>
                    </div>
                  )}
                  <div className="gallery-viewer-actions">
                    <button
                      type="submit"
                      className="gallery-viewer-close"
                      disabled={communityBusy || Boolean(titleConflict)}
                      ref={titleConflict ? undefined : titleRecoveryRef}
                    >
                      {communityBusy ? "公開しています…" : "タイトルを公開"}
                    </button>
                    <button
                      type="button"
                      className="gallery-viewer-close"
                      disabled={communityBusy}
                      onClick={cancelEditor}
                    >
                      キャンセル
                    </button>
                  </div>
                </form>
              )}
              {!editing &&
                canEditSelectedTitle &&
                legacyTitles[selected.id] &&
                legacyTitles[selected.id] !== titles[selected.id] && (
                  <div className="gallery-legacy-title">
                    <p>以前の個人タイトル：{legacyTitles[selected.id]}</p>
                    <button
                      type="button"
                      className="gallery-viewer-close"
                      ref={legacyEditButtonRef}
                      disabled={communityBusy || confirmDelete}
                      onClick={() => beginTitleEdit(legacyTitles[selected.id])}
                    >
                      以前の個人タイトルを公開
                    </button>
                  </div>
                )}
              {titleSaveFeedback?.kind === "success" && (
                <p
                  className="gallery-save-message"
                  role="status"
                  tabIndex={-1}
                  ref={titleFeedbackRef}
                >
                  {titleSaveFeedback.message}
                </p>
              )}
              {saveError && (
                <p className="gallery-save-message is-error" role="alert">
                  {saveError}
                </p>
              )}
            </header>
            <div className="gallery-viewer-stage" ref={selectionStageRef}>
              <GalleryViewerImage
                key={selected.id}
                work={selected}
                navigationDisabled={
                  editing || confirmDelete || communityBusy || viewerWorks.length < 2
                }
                onMove={moveWork}
                onRefreshSignedSource={() => communityReloadRef.current?.()}
              />
              {selectedDiscussionTarget && !editing && !confirmDelete && !communityBusy && (
                <ImageDiscussion
                  key={`discussion:${selected.id}`}
                  target={selectedDiscussionTarget}
                  title={numberFor(selected)}
                  placement="viewer"
                  returnTo={galleryArtworkHref("/gallery", selected.id)}
                  resume={resumeDiscussion === selected.id ? clearDiscussionResume : undefined}
                />
              )}
            </div>
            <footer className="gallery-viewer-footer">
              <button
                type="button"
                disabled={editing || confirmDelete || communityBusy || !previousId}
                onClick={() => moveWork(-1)}
              >
                ← 前の作品
              </button>
              <p
                aria-live="polite"
                className="gallery-ring-position"
                style={
                  {
                    "--ring-p": ((selectedIndex + 1) / Math.max(1, viewerWorks.length)).toFixed(4),
                  } as CSSProperties
                }
              >
                {selectedIndex + 1} / {viewerWorks.length}
              </p>
              <button
                type="button"
                disabled={editing || confirmDelete || communityBusy || !nextId}
                onClick={() => moveWork(1)}
              >
                次の作品 →
              </button>
            </footer>
            {viewerModeRef.current === "shuffle" && selectedIndex >= 0 && !nextId && (
              <div className="gallery-shuffle-end" role="status">
                <p>この順番の最後の作品です</p>
                {viewerWorks.length > 1 && (
                  <button
                    type="button"
                    disabled={editing || confirmDelete || communityBusy}
                    onClick={remixViewingSession}
                  >
                    もう一度混ぜる
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </dialog>
    </div>
  );
  return exhibition;
}
