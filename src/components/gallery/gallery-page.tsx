import {
  readGalleryStagePreview,
  rememberGalleryStagePreview,
  resolveGalleryStageArtwork,
} from "./gallery-stage-state";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
} from "react";
import { useGallerySelectionMotion } from "./gallery-selection-motion";
import { ArtworkStage } from "@/components/artwork-stage/artwork-stage";
import { gallerySelectFocus } from "./gallery-select-focus";
import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { Link, useRouter } from "@tanstack/react-router";
import { SideMenuLayer, SideMenuTrigger } from "@/components/world/world-chrome";
import { UiVectorIcon } from "@/components/world/ui-vector-icon";
import { useWorldMode } from "@/components/world/use-world-mode";
import { acquireViewportScrollLock } from "@/lib/viewport-scroll-lock";
import { GALLERY_ARTWORKS, GALLERY_CATEGORIES, GALLERY_DEFAULT_ARTWORK } from "./gallery-data";
import {
  communityPostToArtwork,
  COMMUNITY_GALLERY_TITLE_LIMIT,
  createGalleryAuthClient,
  deleteCommunityGalleryImage,
  ensureGalleryWriteSession,
  GalleryRequestError,
  galleryNumberFor as numberFor,
  isCommunityGalleryId,
  mergeCommunityGalleryTitles,
  postCommunityGalleryImage,
  prepareCommunityUpload,
  readCommunityGallery,
  readCommunityGalleryConfig,
  restoreCommunityGalleryImage,
  subscribeGallerySession,
  updateCommunityGalleryTitle,
  type CommunityGalleryPost,
  type CommunityGalleryTitle,
  type CommunityGalleryTitles,
  type GalleryCollectionArtwork,
} from "./gallery-community-client";
import { filterGalleryArtworks } from "./gallery-discovery";
import { GalleryCurtain } from "./gallery-curtain";
import { GalleryViewerImage } from "./gallery-viewer-image";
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
  galleryViewerOpenerSelector,
  galleryViewerSequence,
  readGalleryViewerRecord,
  settleGalleryViewerReturn,
  type GalleryViewerMode,
  type GalleryViewerOpener,
} from "./gallery-viewer-state";
import { GALLERY_TITLES_KEY, readGalleryTitles, type GalleryTitles } from "./gallery-titles";
import { galleryStageSizes, rememberGalleryNativeLoad } from "./gallery-image-delivery";
import { galleryGridImage } from "./gallery-grid-image";
import { createGalleryCommunityRefresh } from "./gallery-community-refresh";

function revealGalleryControl(control: HTMLElement | null) {
  const header = control?.closest<HTMLElement>(".gallery-viewer-header");
  if (!header || !control) return;
  const top = galleryRevealDelta(control.getBoundingClientRect(), header.getBoundingClientRect());
  if (top) header.scrollBy({ top, behavior: "instant" });
}

// A visited entry with no temporary selection must still restore the saved artwork.
const visitedGalleryEntries = new Set<string>();

export function GalleryPage() {
  useWorldMode();
  const router = useRouter();
  const display = useGalleryDisplayPreferences();
  const stageEntry = useRef(
    String((router.history.location.state as { __TSR_key?: string }).__TSR_key ?? "gallery"),
  );
  const [previewId, setPreviewId] = useState<string | null>(null);
  useEffect(() => {
    setPreviewId(readGalleryStagePreview(stageEntry.current));
  }, []);
  const previewArtwork = (id: string) => {
    rememberGalleryStagePreview(stageEntry.current, id);
    setPreviewId(id);
  };
  // The history entry the open viewer adds, so Back closes it in place.
  const viewerEntryRef = useRef(false);
  const readingAtRef = useRef({ top: 0, left: 0 });
  const openerTopRef = useRef<number | null>(null);
  const finishReturnRef = useRef<(() => void) | null>(null);
  const viewerActiveRef = useRef(false);
  const viewerIdRef = useRef<string | null>(null);
  const preparingLinkRef = useRef(false);
  const backdropPointerRef = useRef(false);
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
  const [sharedTitles, setSharedTitles] = useState<CommunityGalleryTitles>({});
  const [legacyTitles, setLegacyTitles] = useState<GalleryTitles>({});
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [saveMessage, setSaveMessage] = useState("");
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
  const [communityLoadError, setCommunityLoadError] = useState("");
  const [session, setSession] = useState<Session | null>(null);
  const [pendingImages, setPendingImages] = useState<File[]>([]);
  const [editingVersion, setEditingVersion] = useState(0);
  const [titleConflict, setTitleConflict] = useState<CommunityGalleryTitle | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const communityInputRef = useRef<HTMLInputElement>(null);
  const communityPanelRef = useRef<HTMLDetailsElement>(null);
  const communityReloadRef = useRef<(() => Promise<boolean>) | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshedAt, setRefreshedAt] = useState("");
  const [justRefreshed, setJustRefreshed] = useState(false);
  const communityBusyRef = useRef(false);
  const authClientRef = useRef<SupabaseClient | null>(null);
  const deleteButtonRef = useRef<HTMLButtonElement>(null);
  const confirmDeleteRef = useRef<HTMLButtonElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const editButtonRef = useRef<HTMLButtonElement>(null);
  const restoreEditFocusRef = useRef(false);
  const favoritesFilterRef = useRef<HTMLButtonElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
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
  const viewerWorksRef = useRef<GalleryCollectionArtwork[]>([]);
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
    featuredId,
    favoriteStatus,
    favoriteError,
    featureStatus: featureMessage,
    featureError,
    changeFavorite: updateFavorite,
    changeFeature: updateFeature,
  } = useGalleryPersonalPreferences(allArtworkIds);
  // Resolve browser-local selection before issuing the first hero image request.
  const [imageSelectionReady, setImageSelectionReady] = useState(false);
  useEffect(() => setImageSelectionReady(true), []);
  const works = useMemo(() => {
    const filtered = filterGalleryArtworks(allArtworks, {
      category,
      query,
      favoritesOnly,
      favorites,
      titles,
    });
    return order === "newest" ? filtered.reverse() : filtered;
  }, [allArtworks, category, query, favoritesOnly, favorites, titles, order]);
  useGallerySelectionMotion(
    gridRef,
    selectionFiltersRef,
    selectionStageRef,
    `${display.preferences.density}:${works.map((work) => work.id).join(",")}`,
    category,
    selectedId,
    selectionDirectionRef,
  );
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
  const featured = resolveGalleryStageArtwork(
    allArtworks,
    previewId,
    featuredId,
    GALLERY_DEFAULT_ARTWORK,
  );
  const waitingForFeaturedPost =
    !allArtworks.some((work) => work.id === previewId) &&
    isCommunityGalleryId(featuredId ?? "") &&
    !allArtworks.some((work) => work.id === featuredId) &&
    !communityLoaded &&
    !communityLoadError &&
    !(communityConfigChecked && !communityReady);
  const selectedPost = communityPosts.find((post) => post.id === selectedId);
  const canDeleteSelected = Boolean(session && selectedPost?.canDelete);

  useEffect(() => {
    allArtworksRef.current = allArtworks;
  }, [allArtworks]);

  useEffect(() => {
    const revealSubmission = () => {
      if (window.location.hash === "#gallery-account" && communityPanelRef.current) {
        communityPanelRef.current.open = true;
        communityPanelRef.current
          .querySelector("summary")
          ?.scrollIntoView({ block: "start", behavior: "instant" });
      }
    };
    revealSubmission();
    window.addEventListener("hashchange", revealSubmission);
    return () => window.removeEventListener("hashchange", revealSubmission);
  }, []);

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
          setCommunityError(
            "共有ギャラリーの接続準備が完了していないため、投稿とタイトル編集は現在利用できません。",
          );
          return;
        }
        const client = await createGalleryAuthClient(config);
        if (disposed) {
          void client.auth.stopAutoRefresh();
          return;
        }
        authClientRef.current = client;
        void client.auth.startAutoRefresh();
        const subscription = subscribeGallerySession(client, setSession);
        unsubscribe = subscription.unsubscribe;
        await subscription.loaded;
        if (disposed) return;
        setCommunityReady(true);
      } catch {
        if (!disposed)
          setCommunityError(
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
      void authClientRef.current?.auth.stopAutoRefresh();
      authClientRef.current = null;
    };
  }, []);

  useEffect(() => {
    const updates = createGalleryCommunityRefresh({
      read: () => readCommunityGallery(session?.access_token),
      onSuccess: (collection) => {
        setCommunityPosts(collection.posts);
        setDeletedPosts(collection.deletedPosts ?? []);
        setSharedTitles((current) => mergeCommunityGalleryTitles(current, collection.titles));
        setCommunityLoaded(true);
        setCommunityLoadError("");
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
    if (canAutoRefresh()) void updates.refresh("poll");
    return () => {
      updates.dispose();
      communityReloadRef.current = null;
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("online", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [session?.access_token]);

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
      editButtonRef.current?.focus({ preventScroll: true });
      revealGalleryControl(editButtonRef.current);
      restoreEditFocusRef.current = false;
    }
  }, [editing]);

  const resetEditor = () => {
    setEditing(false);
    setSaveMessage("");
    setSaveError("");
    setConfirmDelete(false);
    setTitleConflict(null);
  };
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
          node.getClientRects().length > 0 &&
          getComputedStyle(node).visibility !== "hidden",
      );
      if (!controls.length) return;
      const activeIndex = controls.indexOf(document.activeElement as HTMLElement);
      const nextIndex =
        activeIndex < 0
          ? event.shiftKey
            ? controls.length - 1
            : 0
          : (activeIndex + (event.shiftKey ? -1 : 1) + controls.length) % controls.length;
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
            ? readingAt.top + galleryLayoutTop(opener) - originalTop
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
          const returnTarget = galleryReturnFocusTarget(opener, openerKind, favoritesFilter);
          returnTarget?.focus({ preventScroll: true });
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
          if (
            ownEntry &&
            readGalleryViewerRecord(
              (router.history.location.state as { galleryViewer?: unknown }).galleryViewer,
            )
          )
            router.history.back();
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
          ? Math.max(0, readingAtRef.current.top + galleryLayoutTop(opener) - originalTop)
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
    let previous = router.history.location;
    const restore = (replacing = false) => {
      const from = previous;
      const here = router.history.location;
      previous = here;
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
          const entry = String(here.state.__TSR_key ?? "gallery");
          if (entry !== stageEntry.current) {
            if (
              from !== here &&
              from.pathname === "/gallery" &&
              readGalleryArtworkLink(from.href).kind === "none" &&
              !visitedGalleryEntries.has(entry) &&
              (replacing || from.hash !== here.hash)
            )
              rememberGalleryStagePreview(entry, readGalleryStagePreview(stageEntry.current));
            stageEntry.current = entry;
            setPreviewId(readGalleryStagePreview(entry));
          }
          visitedGalleryEntries.add(entry);
        }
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
      if (plan.kind === "waiting") {
        const activeRecord = readGalleryViewerRecord(
          (here.state as { galleryViewer?: unknown }).galleryViewer,
        );
        // A background refresh must leave an already open finite session intact.
        if (activeRecord?.mode === "shuffle" && keepOpen(activeRecord.id)) return;
        setLinkNotice(plan.failed ? "error" : "waiting");
        return;
      }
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
      const { record } = plan;
      // A restored community artwork may arrive after hydration. Retrying must
      // not reset an already open viewer or its in-progress title editor.
      if (plan.cleanHref === null && keepOpen(record.id)) return;
      restoreFocusRef.current = false;
      const sequence = record.ids
        .map((id) => allArtworksRef.current.find((work) => work.id === id))
        .filter((work): work is GalleryCollectionArtwork => Boolean(work));
      if (!sequence.some((work) => work.id === record.id)) return;
      finishReturnRef.current?.();
      if (plan.cleanHref !== null) {
        // First arrival has no gallery underneath it. Replace that entry first;
        // the normal viewer effect then adds its one, Back-closeable entry.
        preparingLinkRef.current = true;
        try {
          router.history.replace(plan.cleanHref, { ...here.state, galleryViewer: undefined });
          // Browser history batches mutations; commit the base before the next push.
          router.history.flush();
        } finally {
          preparingLinkRef.current = false;
        }
      }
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
      setSaveMessage("");
      setSaveError("");
      setConfirmDelete(false);
      setTitleConflict(null);
      setSelectedId(record.id);
    };
    restore();
    return router.history.subscribe(({ action }) => restore(action.type === "REPLACE"));
  }, [router, communityLoaded, communityLoadError, arriving]);

  useEffect(
    () => () => {
      finishReturnRef.current?.();
    },
    [],
  );

  const openViewingSession = (
    opener: HTMLElement,
    keyboard: boolean,
    sequence: GalleryCollectionArtwork[],
    mode: GalleryViewerMode,
    work = sequence[0],
  ) => {
    if (!work) return;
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
    readingAtRef.current = { top: window.scrollY, left: window.scrollX };
    openerRef.current = opener;
    openerRecordRef.current =
      mode === "shuffle"
        ? { kind: "shuffle" }
        : opener.matches(".gallery-feature-open")
          ? { kind: "feature" }
          : { kind: "grid", artworkId: work.id };
    openerTopRef.current = galleryLayoutTop(opener);
    restoreFocusRef.current = keyboard;
    viewerWorksRef.current = sequence;
    viewerModeRef.current = mode;
    viewerIdRef.current = work.id;
    resetEditor();
    setSelectedId(work.id);
  };
  const openWork = (event: MouseEvent<HTMLAnchorElement>, work: GalleryCollectionArtwork) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return;
    event.preventDefault();
    const sequence = galleryViewerSequence(allArtworks, works, work);
    // Opening a card keeps its position in the ordinary circular sequence.
    openViewingSession(event.currentTarget, event.detail === 0, sequence, "normal", work);
  };
  const refreshNow = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      try {
        setLegacyTitles(readGalleryTitles(window.localStorage));
      } catch {
        // The shared titles below do not need this browser's storage.
      }
      const ok = (await communityReloadRef.current?.()) ?? false;
      const time = new Date().toLocaleTimeString("ja-JP", { hour: "2-digit", minute: "2-digit" });
      setRefreshedAt(ok ? `${time} 更新` : "更新できませんでした");
      if (ok) {
        setJustRefreshed(true);
        window.setTimeout(() => setJustRefreshed(false), 2400);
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
  const revealPersonalFeedback = (ref: { current: HTMLElement | null }) => {
    if (!dialogRef.current?.open) return;
    // Wait for the action result to render. Scroll only the compact viewer
    // header; keep keyboard focus and the underlying collection position intact.
    window.requestAnimationFrame(() => {
      if (dialogRef.current?.open) revealGalleryControl(ref.current);
    });
  };
  const changeFavorite = (id: string) => {
    updateFavorite(id);
    revealPersonalFeedback(favoriteFeedbackRef);
  };
  const changeFeature = (id: string | null) => {
    updateFeature(id);
    setPreviewId(id);
    if (id) rememberGalleryStagePreview(stageEntry.current, id);
    else rememberGalleryStagePreview(stageEntry.current, null);
    revealPersonalFeedback(featureFeedbackRef);
  };
  const resetDiscovery = () => {
    setQuery("");
    setCategory("all");
    setFavoritesOnly(false);
  };

  const accessToken = async () => {
    const client = authClientRef.current;
    if (!client) throw new Error("投稿設定の準備中です。しばらくしてからお試しください。");
    const activeSession = await ensureGalleryWriteSession(client);
    return activeSession.access_token;
  };
  const addCommunityImages = async (files: File[]) => {
    if (!files.length || communityBusyRef.current) return;
    if (files.length > 5) {
      setCommunityError("一度に選べる画像は5枚までです。");
      return;
    }
    communityBusyRef.current = true;
    setCommunityBusy(true);
    setCommunityMessage("");
    setCommunityError("");
    let added = 0;
    const failures: string[] = [];
    try {
      for (const file of files) {
        if (!communityReloadRef.current) break;
        setCommunityMessage(
          `${added + failures.length + 1} / ${files.length}点目の画像を確認して公開しています…`,
        );
        try {
          const token = await accessToken();
          const prepared = await prepareCommunityUpload(file);
          if (!communityReloadRef.current) break;
          await postCommunityGalleryImage(prepared, token, authClientRef.current ?? undefined);
          added++;
        } catch (error) {
          failures.push(
            `${file.name}：${error instanceof Error ? error.message : "投稿できませんでした。"}`,
          );
        }
      }
      if (added) {
        await communityReloadRef.current?.();
        setCategory("community");
        setQuery("");
        setFavoritesOnly(false);
      }
      if (communityReloadRef.current) {
        setPendingImages([]);
        setCommunityMessage(added ? `${added}点を公開しました。すべての訪問者が見られます。` : "");
        setCommunityError(
          failures.slice(0, 3).join("\n") +
            (failures.length > 3 ? `\nほか${failures.length - 3}点を追加できませんでした。` : ""),
        );
      }
    } finally {
      communityBusyRef.current = false;
      if (communityReloadRef.current) setCommunityBusy(false);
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
      await deleteCommunityGalleryImage(work.id, await accessToken());
      closeViewer();
      await communityReloadRef.current?.();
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
    if (communityBusyRef.current) return;
    communityBusyRef.current = true;
    setCommunityBusy(true);
    setCommunityError("");
    try {
      await restoreCommunityGalleryImage(post.id, await accessToken());
      await communityReloadRef.current?.();
      setCommunityMessage(`${numberFor(communityPostToArtwork(post))}を公開展示に戻しました。`);
    } catch (error) {
      setCommunityError(error instanceof Error ? error.message : "投稿を復元できませんでした。");
    } finally {
      communityBusyRef.current = false;
      setCommunityBusy(false);
    }
  };
  const beginTitleEdit = async (initial = selected ? (titles[selected.id] ?? "") : "") => {
    if (!selected || !communityReady || !communityLoaded || communityBusyRef.current) return;
    communityBusyRef.current = true;
    setCommunityBusy(true);
    setSaveError("");
    try {
      await accessToken();
      if (!communityReloadRef.current) return;
      setDraft(initial);
      setEditingVersion(sharedTitles[selected.id]?.version ?? 0);
      setTitleConflict(null);
      setSaveMessage("");
      setEditing(true);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "投稿設定の準備中です。");
    } finally {
      communityBusyRef.current = false;
      setCommunityBusy(false);
    }
  };
  const publishTitle = async () => {
    if (!selected || communityBusyRef.current || titleConflict) return;
    const work = selected;
    communityBusyRef.current = true;
    setCommunityBusy(true);
    setSaveError("");
    try {
      const entry = await updateCommunityGalleryTitle(
        work.id,
        draft,
        editingVersion,
        await accessToken(),
      );
      setSharedTitles((current) => mergeCommunityGalleryTitles(current, { [work.id]: entry }));
      setSaveMessage("タイトルを公開しました。すべての訪問者に表示されます。");
      restoreEditFocusRef.current = true;
      setEditing(false);
    } catch (error) {
      if (error instanceof GalleryRequestError && error.status === 409 && error.current) {
        setTitleConflict(error.current);
        setSharedTitles((current) =>
          mergeCommunityGalleryTitles(current, { [work.id]: error.current! }),
        );
        setSaveError(
          "編集中に別の利用者がタイトルを変更しました。最新のタイトルを確認してから再編集してください。下書きは残しています。",
        );
      } else if (error instanceof GalleryRequestError && error.status === 429) {
        const wait = error.retryAfterSeconds;
        setSaveError(
          wait
            ? `短時間にタイトル更新が続きました。${wait}秒ほど待ってから再度お試しください。下書きは残しています。`
            : "短時間にタイトル更新が続きました。少し待ってから再度お試しください。下書きは残しています。",
        );
      } else
        setSaveError(error instanceof Error ? error.message : "タイトルを公開できませんでした。");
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
    setSaveError("");
    titleInputRef.current?.focus({ preventScroll: true });
    revealGalleryControl(titleInputRef.current);
  };

  const exhibition = (
    <div id="gallery-top" className="world gallery-page" data-gallery-page="true">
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
          <a href="#gallery-collection">作品を見る</a>
          <SideMenuTrigger open={menuOpen} onOpenChange={setMenuOpen} />
        </div>
      </header>
      <main id="gallery-main" className="dg-focus-scope">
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
          // 2026-12-03 (P2): the stage's window takes the shown work's shape,
          // and its small preview is the blurred bleed behind any leftover.
          style={{
            ["--gallery-feature-ratio" as string]: (featured.width / featured.height).toFixed(3),
            ["--gallery-feature-bleed" as string]: `url("${featured.preview}")`,
          }}
        >
          <header className="gallery-screening-heading">
            {/* Ring system (2026-11-23): a halo behind the title; decorative. */}
            <i className="gallery-ring-halo ring-halo ring-bounce" aria-hidden="true" />
            <div className="gallery-intro-copy">
              <h1 id="gallery-title">
                <span className="gallery-title-opening">光と影の、</span>
                <span>展示室。</span>
              </h1>
              <p className="gallery-intro-description">戦いの一瞬から、静かな横顔まで。</p>
            </div>
            <nav className="gallery-screening-nav" aria-label="ギャラリーの入口">
              <a className="gallery-enter" href="#gallery-collection">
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
              src: featured.medium,
              srcSet: featured.fullSrcSet ?? featured.srcSet,
              width: featured.width,
              height: featured.height,
              alt: featured.alt,
            }}
            controls={
              <div className="gallery-stage-controls">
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
                        onClick={() => previewArtwork(item.id)}
                        aria-label={`${numberFor(item)}をプレビュー`}
                      >
                        <img src={item.preview} alt="" width={64} height={64} loading="lazy" />
                        <span>{numberFor(item)}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            }
            renderArtwork={(artwork) => {
              const print = allArtworks.find((work) => work.id === artwork.id) ?? featured;
              const image = (
                <img
                  src={print.medium}
                  srcSet={print.fullSrcSet ?? print.srcSet}
                  sizes={galleryStageSizes(print.width, print.height)}
                  alt={print.alt}
                  width={print.width}
                  height={print.height}
                  fetchPriority={print.id === featured.id ? "high" : "low"}
                  decoding="async"
                  onLoad={(event) =>
                    rememberGalleryNativeLoad(print.full, event.currentTarget.currentSrc)
                  }
                />
              );
              return (
                <a
                  className="gallery-feature-open"
                  href={print.full}
                  onClick={(event) => openWork(event, print)}
                  style={{
                    ["--gallery-feature-ratio" as string]: (print.width / print.height).toFixed(3),
                    ["--gallery-ar" as string]: (print.width / print.height).toFixed(3),
                  }}
                  aria-haspopup="dialog"
                  aria-controls="gallery-viewer"
                  aria-label={`${numberFor(print)}を拡大して鑑賞`}
                >
                  {!imageSelectionReady ? (
                    <noscript>{image}</noscript>
                  ) : waitingForFeaturedPost ? null : (
                    image
                  )}
                </a>
              );
            }}
          >
            <figure
              className="gallery-feature"
              style={{
                ["--gallery-feature-ratio" as string]: (featured.width / featured.height).toFixed(
                  3,
                ),
                ["--gallery-ar" as string]: (featured.width / featured.height).toFixed(3),
              }}
            >
              <figcaption tabIndex={0} aria-label="表示中の作品番号とタイトル">
                {/* The number sits in a ring lit by its place in the collection. */}
                <span
                  className="gallery-ring-number"
                  style={
                    {
                      "--ring-p": (
                        (allArtworks.findIndex((work) => work.id === featured.id) + 1) /
                        Math.max(1, allArtworks.length)
                      ).toFixed(4),
                    } as CSSProperties
                  }
                >
                  {numberFor(featured)}
                </span>
                {titles[featured.id] && <span>{titles[featured.id]}</span>}
              </figcaption>
              <div className="gallery-feature-settings">
                <div className="gallery-feature-personal">
                  <p>自分のブラウザーにトップ作品を保存</p>
                  <button
                    type="button"
                    className="gallery-feature-save"
                    ref={saveFeatureRef}
                    aria-pressed={featuredId === featured.id}
                    aria-disabled={featuredId === featured.id}
                    onClick={() => {
                      if (featuredId !== featured.id) changeFeature(featured.id);
                    }}
                  >
                    {featuredId === featured.id ? "トップに設定済み" : "トップに飾る"}
                  </button>
                  {featuredId && (
                    <button
                      type="button"
                      className="gallery-feature-reset"
                      onClick={() => {
                        changeFeature(null);
                        saveFeatureRef.current?.focus({ preventScroll: true });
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
                className="gallery-favorites-filter"
                aria-pressed={favoritesOnly}
                onClick={() => setFavoritesOnly((current) => !current)}
              >
                お気に入りのみ{" "}
                <span>{allArtworkIds.filter((id) => favorites.includes(id)).length}</span>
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
                  openViewingSession(
                    event.currentTarget,
                    event.detail === 0,
                    shuffleGalleryDeck(works),
                    "shuffle",
                  )
                }
              >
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
            ref={gridRef}
          >
            {works.map((work) => (
              <figure
                className={`gallery-work${work.width > work.height ? " gallery-work-wide" : ""}`}
                style={{ ["--gallery-ar" as string]: (work.width / work.height).toFixed(3) }}
                data-gallery-artwork={work.id}
                key={work.id}
              >
                <a
                  className="gallery-work-open"
                  href={work.full}
                  onClick={(event) => openWork(event, work)}
                  aria-label={`${numberFor(work)}、${work.alt}。拡大して鑑賞`}
                  aria-haspopup="dialog"
                  aria-controls="gallery-viewer"
                >
                  <span className="gallery-work-frame">
                    <img
                      src={work.thumb}
                      srcSet={work.srcSet}
                      {...galleryGridImage(display.preferences.density, work.width, work.height)}
                      alt={work.alt}
                      width={work.width}
                      height={work.height}
                      loading="lazy"
                      decoding="async"
                    />
                  </span>
                  <span className="gallery-work-hint" aria-hidden="true">
                    {/* Owner (2026-11-26): a magnifier replaces the visible 拡大して鑑賞;
                        the link's accessible name still ends with 拡大して鑑賞. */}
                    <UiVectorIcon kind="zoom" size={18} />
                  </span>
                </a>
                <figcaption>
                  <span className="gallery-work-number">{numberFor(work)}</span>
                  {titles[work.id] && <h3>{titles[work.id]}</h3>}
                  <button
                    type="button"
                    className="gallery-favorite-toggle"
                    aria-pressed={favorites.includes(work.id)}
                    aria-label={`${numberFor(work)}を${favorites.includes(work.id) ? "お気に入りから解除" : "お気に入りに追加"}`}
                    onClick={() => changeFavorite(work.id)}
                  >
                    {favorites.includes(work.id) ? "♥ お気に入り" : "♡ お気に入り"}
                  </button>
                </figcaption>
              </figure>
            ))}
          </div>
          {works.length === 0 && (
            <div className="gallery-empty">
              <p>{galleryEmptyMessage(discoverySummary)}</p>
              <button type="button" onClick={resetDiscovery}>
                絞り込みを解除
              </button>
            </div>
          )}
          <section className="gallery-account" aria-labelledby="gallery-account-title">
            <details className="gallery-community-disclosure" ref={communityPanelRef}>
              <summary id="gallery-account">
                <h3 id="gallery-account-title">みんなの展示室</h3>
                <span>画像を投稿・管理する</span>
              </summary>
              <p>
                だれでも画像を投稿し、すべての作品のタイトルを編集できます。登録やログインは不要です。
              </p>
              {!communityReady && (
                <p>
                  {communityConfigChecked
                    ? "投稿設定の準備中です。しばらくしてからお試しください。"
                    : "投稿設定を確認しています。"}
                </p>
              )}
              <div className="gallery-personal-controls" aria-busy={communityBusy}>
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
                        お気に入りとトップ作品の選択は、自分用の設定としてこのブラウザーに保存されます。追加した画像はこのブラウザーから非公開・復元できます。ブラウザーのデータを消すと管理できなくなります。
                      </p>
                      <p>
                        JPEG・PNG・WebPの静止画像、元の画像は1枚19MB（19MiB）・4,000万画素まで。一度に5枚選べます。解像度・色・透過を保つ可逆圧縮で投稿し、縮小や画質を下げる再圧縮は行いません。圧縮で小さくならない場合も、同じ画質のまま保存します。
                      </p>
                      <p>
                        画像の向き情報だけを残し、その他のEXIF・GPS・XMPの撮影情報は除去します。ICC色プロファイルは保持しますが、プロファイル内の説明情報は残る場合があります。HDR補助画像付きJPEGには対応していません。
                      </p>
                      <p>
                        このブラウザーで50枚・合計100MBまで、投稿は1日10回までです。非公開にした投稿も復元用に保存され、枚数と容量に含まれます。
                      </p>
                    </div>
                  </details>
                </div>
                <button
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
                  aria-label="追加する自分の画像を選択"
                  onChange={(event) => {
                    const files = Array.from(event.currentTarget.files ?? []);
                    event.currentTarget.value = "";
                    if (!files.length) return;
                    if (files.length > 5) {
                      setCommunityError("一度に選べる画像は5枚までです。");
                      return;
                    }
                    setPendingImages(files);
                    setCommunityError("");
                    setCommunityMessage("");
                  }}
                />
                {pendingImages.length > 0 && (
                  <div className="gallery-pending-images">
                    <p>
                      {pendingImages.length}
                      点を選択しました。「投稿する」を押すと、すべての訪問者に公開されます。
                    </p>
                    <ul>
                      {pendingImages.map((file, index) => (
                        <li key={`${file.name}-${index}`}>
                          {file.name}（{(file.size / (1024 * 1024)).toFixed(1)}MB）
                        </li>
                      ))}
                    </ul>
                    <div className="gallery-viewer-actions">
                      <button
                        type="button"
                        className="gallery-personal-add"
                        disabled={communityBusy || !communityReady}
                        onClick={() => {
                          void addCommunityImages(pendingImages);
                        }}
                      >
                        投稿する
                      </button>
                      <button
                        type="button"
                        className="gallery-viewer-close"
                        disabled={communityBusy}
                        onClick={() => setPendingImages([])}
                      >
                        選択を取り消す
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </details>
            {/* 2026-12-03 (P2): the notices read as a quiet line inside the bar. */}
            {communityMessage && (
              <p className="gallery-personal-message" role="status">
                {communityMessage}
              </p>
            )}
            {communityError && (
              <p className="gallery-personal-message is-error" role="alert">
                {communityError}
              </p>
            )}
          </section>
          {session && deletedPosts.length > 0 && (
            <details className="gallery-deleted-posts">
              <summary>非公開にした投稿（{deletedPosts.length}点）</summary>
              <ul>
                {deletedPosts.map((post) => (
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
          backdropPointerRef.current =
            event.target === event.currentTarget &&
            (event.clientX < rect.left ||
              event.clientX > rect.right ||
              event.clientY < rect.top ||
              event.clientY > rect.bottom);
        }}
        onPointerUp={(event) => {
          const outside = backdropPointerRef.current;
          backdropPointerRef.current = false;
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
                  作品の設定<span>トップ作品・背景・タイトル・共有リンク</span>
                </summary>
                <p className="gallery-storage-note">
                  トップ作品とお気に入りは自分用に保存。タイトルはすべての訪問者に共有され、だれでも編集できます。
                </p>
                <div className="gallery-viewer-actions">
                  <button
                    type="button"
                    className="gallery-viewer-close"
                    aria-pressed={featuredId === selected.id}
                    disabled={editing || confirmDelete}
                    onClick={() => changeFeature(selected.id)}
                  >
                    {featuredId === selected.id ? "トップに設定済み" : "トップに飾る"}
                  </button>
                  <button
                    type="button"
                    className="gallery-viewer-close"
                    ref={editButtonRef}
                    disabled={
                      !communityReady ||
                      !communityLoaded ||
                      editing ||
                      confirmDelete ||
                      communityBusy
                    }
                    onClick={() => {
                      void beginTitleEdit();
                    }}
                  >
                    タイトルを編集
                  </button>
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
              {editing && (
                <form
                  className="gallery-title-editor"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void publishTitle();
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
                  {titleConflict && (
                    <div className="gallery-title-conflict" role="status">
                      <p>最新の公開タイトル：{titleConflict.title || "（番号のみ）"}</p>
                      <p>
                        入力中の下書きは保持されています。最新の版を使って保存を再試行できます。
                      </p>
                      <button
                        type="button"
                        className="gallery-viewer-close"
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
                legacyTitles[selected.id] &&
                legacyTitles[selected.id] !== titles[selected.id] && (
                  <div className="gallery-legacy-title">
                    <p>以前の個人タイトル：{legacyTitles[selected.id]}</p>
                    <button
                      type="button"
                      className="gallery-viewer-close"
                      disabled={
                        !communityReady || !communityLoaded || communityBusy || confirmDelete
                      }
                      onClick={() => {
                        void beginTitleEdit(legacyTitles[selected.id]);
                      }}
                    >
                      以前の個人タイトルを公開
                    </button>
                  </div>
                )}
              {saveMessage && (
                <p className="gallery-save-message" role="status">
                  {saveMessage}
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
              />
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
