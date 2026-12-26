import cinemaArchiveAstraCssUrl from "@/styles-cinema-archive-astra.css?url";
import { createFileRoute, useLocation, useRouter } from "@tanstack/react-router";
import { validateInquirySearch } from "@/lib/inquiry-guides";
import { useCallback, useEffect, useRef, useState } from "react";
import { SideMenuLayer, SideMenuTrigger } from "@/components/world/world-chrome";
import { RailIndicator } from "@/components/world/liquid-rail";
import { useWorldMode } from "@/components/world/use-world-mode";
import { initRail } from "@/lib/liquid/boot.js";
import { createArchiveHistoryBudget } from "@/lib/archive-history-budget";
import { WORLD_STYLESHEET_LINKS } from "@/lib/world-head";
import formArchiveCssUrl from "@/styles-form-archive.css?url";
import commandArchiveCssUrl from "@/styles-command-archive.css?url";
import ringArchiveCssUrl from "@/styles-ring-archive.css?url";

type ArchiveKind = "saga" | "realm";

// The reader's form and compared pair live in this URL (?form=vertex,
// ?compare=multi.vertex), so a shared link, a reload or Back reopens them.
// The sandboxed archive cannot read the page URL: the frame receives them in
// its #fragment and reports each choice (public/archive-state-bridge.js).
const ARCHIVE_STATE_MESSAGE = "deception-world:archive-state";
// WebKit's push/replace quota belongs to the document, not the iframe or
// React mount. The budget leaves headroom even under the older 100/30s limit.
const archiveHistoryBudget = createArchiveHistoryBudget();
// The ring system (2026-11-23): this page does not scroll, the frame does.
// The frame reports its scroll progress (public/archive-ring.js) and the
// topbar's progress ring follows it (--ring-archive-p, mapped onto the
// trigger in styles-ring-archive.css).
const ARCHIVE_PROGRESS_MESSAGE = "deception-world:archive-progress";
const ARCHIVE_FORM_ID = /^[a-z0-9-]{1,40}$/;
const ARCHIVE_COMPARE_PAIR = /^[a-z0-9-]{1,40}\.[a-z0-9-]{1,40}$/;

type ArchiveFrameState = { form?: string; compare?: string };

function archiveFormId(value: unknown) {
  return typeof value === "string" && ARCHIVE_FORM_ID.test(value) ? value : undefined;
}

function archiveComparePair(value: unknown) {
  return typeof value === "string" && ARCHIVE_COMPARE_PAIR.test(value) ? value : undefined;
}

function archiveFrameHash({ form, compare }: ArchiveFrameState) {
  const params = new URLSearchParams();
  if (form) params.set("form", form);
  if (compare) params.set("compare", compare);
  // The sandboxed archive cannot read the page's render quality, so the
  // lightweight renderer is passed along: only it (with Save-Data and frame
  // pressure) picks the archive's balanced motion profile (2026-11-23).
  if (typeof document !== "undefined" && document.documentElement.dataset.worldEffects === "economy")
    params.set("quality", "lightweight");
  const fragment = params.toString();
  return fragment ? `#${fragment}` : "";
}

export const Route = createFileRoute("/form-archive")({
  validateSearch: (search: Record<string, unknown>) => ({
    ...validateInquirySearch(search),
    archive: search.archive === "realm" ? ("realm" as const) : undefined,
    form: archiveFormId(search.form),
    compare: archiveComparePair(search.compare),
  }),
  component: FormArchive,
  head: () => ({
    meta: [
      { title: "仮面ライダーサーガ／レルム｜フォームアーカイブ" },
      {
        name: "description",
        content: "仮面ライダーサーガと仮面ライダーレルムのフォーム一覧・スペック・比較アーカイブ。",
      },
    ],
    // The route chrome sheet goes after the World sheets; the Michroma HUD
    // subset it names is already loaded root-wide.
    links: [
      ...WORLD_STYLESHEET_LINKS,
      { rel: "stylesheet", href: formArchiveCssUrl },
      { rel: "stylesheet", href: cinemaArchiveAstraCssUrl },
      { rel: "stylesheet", href: commandArchiveCssUrl },
      // The ring system on this page (2026-11-23), after every older skin.
      { rel: "stylesheet", href: ringArchiveCssUrl },
    ],
  }),
});

const ARCHIVE_READY_TIMEOUT_MS = 6_000;
// Until the frame's `load`: how long a document that has shown no sign of
// life may take, and how much longer one whose scripts already answered may
// spend on its images. After `load`, ARCHIVE_READY_TIMEOUT_MS takes over.
const ARCHIVE_LOAD_TIMEOUT_MS = 12_000;
const ARCHIVE_SLOW_LOAD_TIMEOUT_MS = 30_000;

type ArchiveTransition = {
  archive: ArchiveKind;
  generation: number;
};

type ArchiveReadyFallback = ArchiveTransition & {
  frame: HTMLIFrameElement;
  timer: number;
  port: MessagePort | null;
};

function disposeArchiveReadyFallback(fallback: ArchiveReadyFallback | null) {
  if (!fallback) return;
  window.clearTimeout(fallback.timer);
  fallback.port?.close();
}

function ArchiveCrest({ kind }: { kind: ArchiveKind }) {
  if (kind === "saga") {
    return (
      <svg
        className="fa-crest fa-crest-saga"
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        focusable="false"
      >
        <path
          d="M12 2.2L20.4 12L12 21.8L3.6 12L12 2.2Z"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinejoin="miter"
        />
        <path
          d="M12 6.4L16.2 12L12 17.6L7.8 12L12 6.4Z"
          fill="currentColor"
          fillOpacity="0.22"
          stroke="currentColor"
          strokeWidth="1.2"
        />
        <path
          d="M1.4 12H6.2M17.8 12H22.6M5.2 7.8L8.6 9.8M15.4 9.8L18.8 7.8"
          stroke="currentColor"
          strokeWidth="1.2"
          strokeLinecap="square"
        />
        <circle cx="12" cy="12" r="1.4" fill="currentColor" />
      </svg>
    );
  }
  return (
    <svg
      className="fa-crest fa-crest-realm"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M12 1.8L13 4.3L15.5 5.3L13 6.3L12 8.8L11 6.3L8.5 5.3L11 4.3L12 1.8Z"
        fill="currentColor"
      />
      <path
        d="M3.6 17.4L5.2 9.8L9.3 13.2L12 8.2L14.7 13.2L18.8 9.8L20.4 17.4H3.6Z"
        fill="currentColor"
        fillOpacity="0.2"
        stroke="currentColor"
        strokeWidth="1.45"
        strokeLinejoin="miter"
      />
      <path
        d="M4.2 20.2H19.8"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="square"
      />
    </svg>
  );
}

function FormArchive() {
  useWorldMode();
  const {
    archive: requestedArchive = "saga",
    form: requestedForm,
    compare: requestedCompare,
  } = Route.useSearch();
  const router = useRouter();
  const navigate = Route.useNavigate();
  const entryIndex = useLocation({ select: (location) => location.state.__TSR_index });
  const [archive, setArchive] = useState<ArchiveKind>(requestedArchive);
  // Fixed for each frame: a new src would reload the archive and add a frame
  // history entry, so later choices travel up by message, not down by src.
  const [frameState, setFrameState] = useState<ArchiveFrameState>(() => ({
    form: requestedForm,
    compare: requestedCompare,
  }));
  const knownStateRef = useRef<ArchiveFrameState>(frameState);
  const frameEntryIndexRef = useRef(entryIndex);
  const pendingFrameStateRef = useRef<(ArchiveFrameState & { entryIndex?: number }) | null>(null);
  const [reportsInFlight, setReportsInFlight] = useState(0);
  const [transitionGeneration, setTransitionGeneration] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [archiveLoadFailed, setArchiveLoadFailed] = useState(false);
  const [clientReady, setClientReady] = useState(false);
  const switcherRef = useRef<HTMLDivElement | null>(null);
  const toolbarRef = useRef<HTMLElement | null>(null);
  const frameRef = useRef<HTMLIFrameElement | null>(null);
  const transitionGenerationRef = useRef(0);
  const activeTransitionRef = useRef<ArchiveTransition>({
    archive: requestedArchive,
    generation: 0,
  });
  const loadedFrameTransitionRef = useRef<ArchiveTransition | null>(null);
  const readyFallbackRef = useRef<ArchiveReadyFallback | null>(null);
  const readyTransitionRef = useRef<ArchiveTransition | null>(null);
  const loadWatchdogRef = useRef<number | null>(null);
  const restoreSwitcherFocusRef = useRef<ArchiveTransition | null>(null);
  const selectArchiveRef = useRef<
    (next: ArchiveKind, nextState?: ArchiveFrameState, reopen?: boolean) => void
  >(() => {});
  const isSaga = archive === "saga";
  const archiveDocument = isSaga
    ? "/saga-form-archive-embedded.html?v=20261224-stage"
    : "/realm-form-archive-embedded.html?v=20261224-stage";

  // An SSR iframe can finish before hydration and lose its one-shot load
  // event. Mount it only after React can own that event and its ready fallback.
  useEffect(() => {
    setClientReady(true);
  }, []);

  const releaseArchive = useCallback((frame: HTMLIFrameElement, expected: ArchiveTransition) => {
    const active = activeTransitionRef.current;
    const loaded = loadedFrameTransitionRef.current;
    if (
      active.archive !== expected.archive ||
      active.generation !== expected.generation ||
      loaded?.archive !== expected.archive ||
      loaded.generation !== expected.generation ||
      frameRef.current !== frame ||
      frame.dataset.archiveKind !== expected.archive ||
      frame.dataset.archiveGeneration !== String(expected.generation)
    ) {
      return;
    }
    readyTransitionRef.current = expected;
    const fallback = readyFallbackRef.current;
    if (fallback?.frame === frame && fallback.generation === expected.generation) {
      disposeArchiveReadyFallback(fallback);
      readyFallbackRef.current = null;
    }
    setArchiveLoadFailed(false);
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (!clientReady) return;
    const expectedArchive = archive;
    const expectedGeneration = transitionGeneration;
    const expectedFrame = frameRef.current;

    // This watchdog only covers a document that never reaches `load`. The
    // frame's onLoad clears it: from there the ready handshake has its own
    // timer, so a slow document is not reported failed while it still loads.
    const watchLoad = (allowance: number) => {
      if (loadWatchdogRef.current !== null) window.clearTimeout(loadWatchdogRef.current);
      loadWatchdogRef.current = window.setTimeout(() => {
        loadWatchdogRef.current = null;
        const active = activeTransitionRef.current;
        if (
          active.archive === expectedArchive &&
          active.generation === expectedGeneration &&
          loadedFrameTransitionRef.current?.generation !== expectedGeneration &&
          readyTransitionRef.current?.generation !== expectedGeneration &&
          frameRef.current === expectedFrame
        ) {
          setArchiveLoadFailed(true);
        }
      }, allowance);
    };
    watchLoad(ARCHIVE_LOAD_TIMEOUT_MS);
    let answeredBeforeLoad = false;
    const markArchiveReady = (event: MessageEvent) => {
      if (event.data?.type !== "saga-archive:ready" || event.data?.kind !== expectedArchive) {
        return;
      }

      // Some opaque WebKit frames report source=null. Do not accept those
      // global messages: the current iframe can answer on its private port.
      const expectedWindow = expectedFrame?.contentWindow ?? null;
      if (!expectedFrame || expectedWindow === null || event.source !== expectedWindow) return;
      // The archive's scripts answered before `load`: the document arrived
      // and is still fetching its images. Allow that longer, once.
      if (
        !answeredBeforeLoad &&
        loadWatchdogRef.current !== null &&
        loadedFrameTransitionRef.current?.generation !== expectedGeneration
      ) {
        answeredBeforeLoad = true;
        watchLoad(ARCHIVE_SLOW_LOAD_TIMEOUT_MS);
      }
      releaseArchive(expectedFrame, { archive: expectedArchive, generation: expectedGeneration });
    };
    window.addEventListener("message", markArchiveReady);
    return () => {
      window.removeEventListener("message", markArchiveReady);
      if (loadWatchdogRef.current !== null) window.clearTimeout(loadWatchdogRef.current);
      loadWatchdogRef.current = null;
      const fallback = readyFallbackRef.current;
      if (
        fallback?.archive === expectedArchive &&
        fallback.generation === expectedGeneration &&
        fallback.frame === expectedFrame
      ) {
        disposeArchiveReadyFallback(fallback);
        readyFallbackRef.current = null;
      }
    };
  }, [archive, clientReady, releaseArchive, transitionGeneration]);

  const selectArchive = useCallback(
    (next: ArchiveKind, nextState: ArchiveFrameState = {}, reopen = false) => {
      // Let WebKit release the current iframe document before another archive is
      // requested. Rapid Saga/Realm toggles during onLoad can otherwise overlap
      // two image-heavy document constructions on iPhone and iPad.
      if (
        (!loaded && !archiveLoadFailed) ||
        (next === activeTransitionRef.current.archive && !reopen)
      ) {
        return;
      }
      archiveHistoryBudget.cancel();
      frameEntryIndexRef.current = window.history.state?.__TSR_index;
      pendingFrameStateRef.current = null;
      const generation = transitionGenerationRef.current + 1;
      transitionGenerationRef.current = generation;
      activeTransitionRef.current = { archive: next, generation };
      const activeElement = document.activeElement;
      restoreSwitcherFocusRef.current =
        switcherRef.current?.contains(activeElement) ||
        activeElement?.matches(".form-archive-retry")
          ? activeTransitionRef.current
          : null;
      loadedFrameTransitionRef.current = null;
      disposeArchiveReadyFallback(readyFallbackRef.current);
      readyFallbackRef.current = null;
      readyTransitionRef.current = null;
      setLoaded(false);
      setArchiveLoadFailed(false);
      knownStateRef.current = nextState;
      setFrameState(nextState);
      setTransitionGeneration(generation);
      setArchive(next);
      // Keep this history entry tied to the document being read. Replacing
      // it preserves Back's meaning while reloads and shared URLs retain Realm.
      // The other archive's forms are not this one's, so its record starts over.
      if (next !== requestedArchive) {
        void navigate({
          search: (previous) => ({
            ...previous,
            archive: next === "realm" ? next : undefined,
            form: undefined,
            compare: undefined,
          }),
          hash: true,
          replace: true,
          resetScroll: false,
        });
      }
    },
    [archiveLoadFailed, loaded, navigate, requestedArchive],
  );

  useEffect(() => {
    selectArchiveRef.current = selectArchive;
  }, [selectArchive]);

  // A same-page history traversal may request another archive, form or pair
  // while a frame is loading. Let that frame settle before replacing it, just
  // as for taps. The frame's own reports are already known and change nothing.
  // After the failure notice there is no frame to wait for: the new target
  // is opened at once, as the retry button would.
  useEffect(() => {
    if ((!loaded && !archiveLoadFailed) || reportsInFlight > 0) return;
    const known = knownStateRef.current;
    const archiveChanged = requestedArchive !== activeTransitionRef.current.archive;
    const recordChanged = requestedForm !== known.form || requestedCompare !== known.compare;
    // A queued choice is already visible in the old frame even though both
    // entries can still have the same URL search. Back must restore its record.
    const pending = pendingFrameStateRef.current;
    const previousEntryChoice = pending && pending.entryIndex !== entryIndex &&
      (requestedForm !== pending.form || requestedCompare !== pending.compare);
    if (archiveChanged || recordChanged || previousEntryChoice) {
      selectArchiveRef.current(
        requestedArchive,
        { form: requestedForm, compare: requestedCompare },
        !archiveChanged,
      );
    }
    frameEntryIndexRef.current = entryIndex;
  }, [archiveLoadFailed, entryIndex, loaded, reportsInFlight, requestedArchive, requestedForm, requestedCompare]);

  // The current frame reports the reader's form and pair; this entry's URL
  // keeps them (replaced, like the archive switch, so Back keeps its meaning).
  useEffect(() => {
    const keepArchiveState = (event: MessageEvent) => {
      const data = event.data as {
        type?: unknown;
        kind?: unknown;
        form?: unknown;
        compare?: unknown;
      };
      if (data?.type !== ARCHIVE_STATE_MESSAGE) return;
      const frame = frameRef.current;
      if (!frame || event.source === null || event.source !== frame.contentWindow) return;
      if (data.kind !== activeTransitionRef.current.archive) return;
      const generation = activeTransitionRef.current.generation;
      if (frame.dataset.archiveGeneration !== String(generation)) return;
      const entryIndex = frameEntryIndexRef.current;
      const form = archiveFormId(data.form);
      const compare = archiveComparePair(data.compare);
      pendingFrameStateRef.current = { entryIndex, form, compare };
      archiveHistoryBudget.schedule(() => {
        // A delayed repeat must never replace a newer frame's history entry.
        if (
          frameRef.current !== frame ||
          activeTransitionRef.current.generation !== generation ||
          window.history.state?.__TSR_index !== entryIndex ||
          !/^\/form-archive\/?$/.test(window.location.pathname)
        ) {
          return;
        }
        // Back can reach a different record while this frame is still loading.
        // Compare the address now: the message may have arrived after Back.
        const search = router.options.parseSearch(window.location.search);
        const urlArchive = search.archive === "realm" ? "realm" : "saga";
        const known = knownStateRef.current;
        if (
          urlArchive !== data.kind ||
          archiveFormId(search.form) !== known.form ||
          archiveComparePair(search.compare) !== known.compare
        ) {
          return;
        }
        pendingFrameStateRef.current = null;
        knownStateRef.current = { form, compare };
        setReportsInFlight((count) => count + 1);
        void navigate({
          search: (previous) => ({ ...previous, form, compare }),
          hash: true,
          replace: true,
          resetScroll: false,
        }).finally(() => {
          setReportsInFlight((count) => count - 1);
        });
      });
    };
    window.addEventListener("message", keepArchiveState);
    return () => {
      window.removeEventListener("message", keepArchiveState);
      archiveHistoryBudget.cancel();
    };
  }, [navigate, router]);

  // The current frame's scroll progress lights the topbar's ring. Written on
  // the toolbar (the trigger's parent), so only the toolbar restyles; a new
  // archive starts again from its own first report.
  useEffect(() => {
    const toolbar = toolbarRef.current;
    if (!toolbar) return;
    const keepArchiveProgress = (event: MessageEvent) => {
      const data = event.data as { type?: unknown; kind?: unknown; progress?: unknown };
      if (data?.type !== ARCHIVE_PROGRESS_MESSAGE) return;
      const frame = frameRef.current;
      if (!frame || event.source === null || event.source !== frame.contentWindow) return;
      if (data.kind !== activeTransitionRef.current.archive) return;
      const progress = Number(data.progress);
      if (!Number.isFinite(progress)) return;
      toolbar.style.setProperty(
        "--ring-archive-p",
        Math.min(1, Math.max(0, progress)).toFixed(2),
      );
    };
    window.addEventListener("message", keepArchiveProgress);
    return () => {
      window.removeEventListener("message", keepArchiveProgress);
      toolbar.style.removeProperty("--ring-archive-p");
    };
  }, []);

  useEffect(() => {
    if (!loaded) return;
    const pending = restoreSwitcherFocusRef.current;
    restoreSwitcherFocusRef.current = null;
    const current = activeTransitionRef.current;
    const switcher = switcherRef.current;
    if (
      !pending ||
      pending.archive !== current.archive ||
      pending.generation !== current.generation ||
      !switcher
    ) {
      return;
    }
    // Making the loading rail inert drops keyboard focus to the body. Restore
    // the selected tab so the next arrow key still works, unless the visitor
    // has moved to another control while this document was loading.
    if (document.activeElement === document.body || switcher.contains(document.activeElement)) {
      switcher
        .querySelector<HTMLButtonElement>(`button[data-archive="${current.archive}"]`)
        ?.focus({ preventScroll: true });
    }
  }, [loaded]);

  useEffect(() => {
    const switcher = switcherRef.current;
    if (!switcher) return;

    const handleRailSelect = (event: Event) => {
      const index = (event as CustomEvent<{ index?: number }>).detail?.index;
      selectArchiveRef.current(index === 1 ? "realm" : "saga");
    };

    switcher.addEventListener("railselect", handleRailSelect);
    const disposeRail = initRail(switcher);
    return () => {
      switcher.removeEventListener("railselect", handleRailSelect);
      disposeRail?.();
    };
  }, []);

  return (
    // data-archive-ready lets the toolbar's status lamp say LINKING until the
    // frame reports ready, then LINKED (styles-form-archive.css).
    <main
      className="form-archive-page command-archive dg-focus-scope"
      id="form-archive-main"
      aria-label="フォームアーカイブ"
      tabIndex={-1}
      data-skip-native-target=""
      data-archive-kind={archive}
      data-archive-ready={loaded ? "true" : "false"}
      data-archive-error={archiveLoadFailed ? "true" : undefined}
    >
      <header className="form-archive-toolbar" aria-label="フォームアーカイブ操作" ref={toolbarRef}>
        <div
          ref={switcherRef}
          id="archive-switcher"
          className="form-archive-switcher liquid-swipe-tabs dw-control-surface"
          role="tablist"
          aria-busy={!loaded && !archiveLoadFailed}
          inert={!loaded && !archiveLoadFailed ? true : undefined}
          aria-label="フォームアーカイブを切り替え。タップ、長押し、または左右へのスライドで選択できます"
          style={{
            ["--liquid-current-accent" as string]: isSaga
              ? "var(--archive-cyan)"
              : "var(--archive-violet)",
          }}
        >
          <RailIndicator />
          <button
            type="button"
            role="tab"
            className={`dg-control${isSaga ? " is-active" : ""}`}
            tabIndex={isSaga ? 0 : -1}
            aria-selected={isSaga}
            aria-controls="form-archive-frame"
            data-archive="saga"
            style={{ ["--liquid-accent" as string]: "var(--archive-cyan)" }}
            title="タップ、長押し、または左右へスライド"
            onClick={() => selectArchive("saga")}
          >
            <ArchiveCrest kind="saga" />
            <b>サーガ</b>
          </button>
          <button
            type="button"
            role="tab"
            className={`dg-control${!isSaga ? " is-active" : ""}`}
            tabIndex={!isSaga ? 0 : -1}
            aria-selected={!isSaga}
            aria-controls="form-archive-frame"
            data-archive="realm"
            style={{ ["--liquid-accent" as string]: "var(--archive-violet)" }}
            title="タップ、長押し、または左右へスライド"
            onClick={() => selectArchive("realm")}
          >
            <ArchiveCrest kind="realm" />
            <b>レルム</b>
          </button>
        </div>
        <SideMenuTrigger
          open={menuOpen}
          onOpenChange={setMenuOpen}
          className="form-archive-menu-trigger"
        />
      </header>
      <SideMenuLayer context="archive" open={menuOpen} onOpenChange={setMenuOpen} />
      <div
        className={`form-archive-frame-status${loaded ? " is-loaded" : ""}`}
        aria-hidden={loaded}
      >
        <i aria-hidden="true">
          <ArchiveCrest kind={archive} />
        </i>
        <span role="status">
          {archiveLoadFailed
            ? "フォームアーカイブを読み込めませんでした"
            : `${isSaga ? "サーガ" : "レルム"}のフォームを読み込み中…`}
        </span>
        {archiveLoadFailed ? (
          <button
            type="button"
            className="form-archive-retry dg-control"
            onClick={() => selectArchive(archive, knownStateRef.current, true)}
          >
            アーカイブを再読み込み
          </button>
        ) : null}
      </div>
      {clientReady ? (
        <iframe
          ref={frameRef}
          key={`${archive}:${transitionGeneration}`}
          id="form-archive-frame"
          data-discussion-archive
          data-archive-kind={archive}
          data-archive-generation={transitionGeneration}
          title={`仮面ライダー${isSaga ? "サーガ" : "レルム"} フォームアーカイブ`}
          src={`${archiveDocument}${archiveFrameHash(frameState)}`}
          sandbox="allow-scripts allow-downloads"
          referrerPolicy="no-referrer"
          loading="eager"
          scrolling="yes"
          inert={!loaded ? true : undefined}
          onLoad={(event) => {
            const frame = event.currentTarget;
            const activeTransition = activeTransitionRef.current;
            if (
              frameRef.current !== frame ||
              frame.dataset.archiveKind !== activeTransition.archive ||
              frame.dataset.archiveGeneration !== String(activeTransition.generation)
            ) {
              return;
            }

            loadedFrameTransitionRef.current = activeTransition;
            if (loadWatchdogRef.current !== null) window.clearTimeout(loadWatchdogRef.current);
            loadWatchdogRef.current = null;
            disposeArchiveReadyFallback(readyFallbackRef.current);
            const channel = typeof MessageChannel === "function" ? new MessageChannel() : null;
            const timer = window.setTimeout(() => {
              const fallback = readyFallbackRef.current;
              const currentTransition = activeTransitionRef.current;
              if (
                fallback?.timer !== timer ||
                fallback.archive !== activeTransition.archive ||
                fallback.generation !== activeTransition.generation ||
                fallback.frame !== frame ||
                currentTransition.archive !== activeTransition.archive ||
                currentTransition.generation !== activeTransition.generation ||
                frameRef.current !== frame
              ) {
                return;
              }

              // An iframe's load event also fires for 404/503 and offline
              // error documents. It can never prove the archive is usable.
              disposeArchiveReadyFallback(fallback);
              readyFallbackRef.current = null;
              if (readyTransitionRef.current?.generation !== activeTransition.generation) {
                setArchiveLoadFailed(true);
              }
            }, ARCHIVE_READY_TIMEOUT_MS);
            readyFallbackRef.current = {
              ...activeTransition,
              frame,
              timer,
              port: channel?.port1 ?? null,
            };
            if (channel) {
              channel.port1.onmessage = (event: MessageEvent) => {
                if (
                  event.data?.type === "saga-archive:ready" &&
                  event.data?.kind === activeTransition.archive
                ) {
                  releaseArchive(frame, activeTransition);
                }
              };
            }

            // A newly created WebKit iframe can restore an inline scroll lock
            // from the archive controller before its first paint. Ask the loaded
            // document to clear transient UI, then request a fresh child-owned
            // ready signal. Loading the document alone is not archive readiness.
            frame.contentWindow?.postMessage({ type: "saga-archive:close-transients" }, "*");
            frame.contentWindow?.postMessage(
              { type: "saga-archive:status-request" },
              "*",
              channel ? [channel.port2] : [],
            );
          }}
        />
      ) : null}
    </main>
  );
}
