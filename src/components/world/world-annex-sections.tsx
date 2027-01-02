import { Suspense, memo, startTransition, use, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useRouter, type ParsedLocation } from "@tanstack/react-router";
import { importWithRetry } from "@/lib/chunk-retry.js";
import { revealWorldEpisode } from "./world-episode-disclosure";

const serverAnnex = import.meta.env.SSR ? await import("./world-annex") : undefined;

const ANNEX_CONTENTS: readonly { href: string; code: string; label: string }[] = [
  { href: "#cast-roster", code: "04", label: "人物一覧" },
  { href: "#world-brief", code: "05", label: "世界と組織" },
  { href: "#episode-notes", code: "06.1", label: "エピソードの記録" },
  { href: "#glossary", code: "06.2", label: "用語集" },
  { href: "#quotes", code: "06.3", label: "名台詞" },
];

export function WorldAnnexRiders() {
  return null;
}

type AnnexModule = typeof import("./world-annex");
type Chapter = keyof AnnexModule;
let cached: AnnexModule | undefined;

function createReader() {
  let resolve!: (module: AnnexModule) => void;
  const promise = new Promise<AnnexModule>((ready) => {
    resolve = ready;
  });
  return { promise, resolve };
}

function ChapterBody({
  name,
  reader,
  onCommit,
}: {
  name: Chapter;
  reader: ReturnType<typeof createReader>;
  onCommit: () => void;
}) {
  // SSR renders the entire document synchronously, including native details and links.
  // During hydration React retains those exact DOM nodes while waiting for the reader.
  const module = serverAnnex ?? cached ?? use(reader.promise);
  useLayoutEffect(onCommit, [onCommit]);
  const Content = module[name];
  return <Content />;
}

const SCROLL_KEYS = new Set([
  "ArrowDown",
  "ArrowUp",
  "PageDown",
  "PageUp",
  "Home",
  "End",
  " ",
]);

// Leaving World can unmount the annex before its import finishes. Remember
// only explicit interruptions, including a reader who went back to y = 0.
// An untouched entry can also have a saved offset from the short fallback.
const interruptedAnchors = new Map<string, string>();

function annexHash(hash: string) {
  try {
    const id = decodeURIComponent(hash.replace(/^#/, ""));
    // The ED immediately follows these chapters and moves when they expand.
    if (id === "ed") return id;
    return /^(?:wa-|re-dive(?:$|-)|world-(?:transcript|quotes)-|(?:cast-roster|world-brief|episode-notes|glossary|quotes)(?:$|-))/.test(
      id,
    )
      ? id
      : null;
  } catch {
    return null;
  }
}

// Memoised on purpose: it takes no props and nothing in it depends on its parent, but World's
// own state (opening a dialog, say) re-rendered it while the chunk was still loading, which made
// React swap the server-rendered chapters for their one-line fallbacks and shortened the page by
// about 19,000 px under the reader (the saved scroll of a modal then restored to the wrong place).
export const WorldAnnexRecords = memo(function WorldAnnexRecords() {
  const router = useRouter();
  const [reader] = useState(createReader);
  const [failed, setFailed] = useState(false);
  const pendingAnchor = useRef<{ id: string; edFocusMoved?: boolean } | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => () => {
    if (location.pathname !== "/world") window.__dwWorldAnnexControls?.dispose();
  }, []);
  useEffect(() => {
    if (cached) return;
    let active = true;
    let started = false;
    const load = () => {
      if (!active || started) return;
      started = true;
      observer?.disconnect();
      void importWithRetry(() => import("./world-annex"), { isCancelled: () => !active }).then(
        (module) => {
          // Kept even when the reader has already left (a tap right after a jump):
          // Back then renders the whole annex at once, not its headings.
          cached = module;
          if (!active) return;
          reader.resolve(module);
          // An urgent render here replaces the server nodes before React can
          // hydrate them. A reader may already be tabbing through the quotes.
          startTransition(() => setReady(true));
        },
        () => {
          if (!active) return;
          // The server's native links and details still work. The deferred
          // buttons have no handler until a reload, so release pending input.
          window.__dwWorldAnnexControls?.dispose();
          setFailed(true);
        },
      );
    };
    const observer =
      typeof IntersectionObserver === "function"
        ? new IntersectionObserver(
            (entries) => {
              if (entries.some((entry) => entry.isIntersecting)) load();
            },
            { rootMargin: "900px 0px" },
          )
        : null;
    const followHash = (raw: string, state: ParsedLocation["state"] | null, repeat = false) => {
      const id = annexHash(raw);
      const key = state?.__TSR_key;
      // Selecting the same search hit again can reuse the current entry.
      if (repeat && key) interruptedAnchors.delete(key);
      const keepPlace =
        !repeat &&
        (state?.__hashScrollIntoViewOptions === false ||
          (key && interruptedAnchors.get(key) === id));
      // Only an SPA fallback needs a second landing. SSR and cached entries
      // already have the full text, even while hydration is pending.
      pendingAnchor.current =
        id && !keepPlace && document.querySelector("[data-annex-pending]") ? { id } : null;
      // ED already has a native landing. Keep its annex load proximity-based.
      if (id && id !== "ed") load();
    };
    const routeIntent = () =>
      followHash(location.pathname === "/world" ? location.hash : "", window.history.state);
    const unsubscribe = router.subscribe("onBeforeNavigate", ({ fromLocation, toLocation }) => {
      const repeat =
        fromLocation?.href === toLocation.href &&
        fromLocation.state.__TSR_key === toLocation.state.__TSR_key;
      followHash(toLocation.pathname === "/world" ? toLocation.hash : "", toLocation.state, repeat);
    });
    const cancelAnchor = () => {
      if (!pendingAnchor.current) return;
      const key = window.history.state?.__TSR_key;
      if (key) {
        interruptedAnchors.set(key, pendingAnchor.current.id);
        if (interruptedAnchors.size > 64)
          interruptedAnchors.delete(interruptedAnchors.keys().next().value!);
      }
      pendingAnchor.current = null;
    };
    const cancelOutsidePlayer = (event: PointerEvent) => {
      if (pendingAnchor.current?.id === "ed" && event.target instanceof Element && event.target.closest("#ed")) return;
      cancelAnchor();
    };
    // Tab can leave the player without a keydown in the parent. Check the
    // actual focus at expansion time, since it can also return to the iframe.
    const trackEdFocus = () => {
      const pending = pendingAnchor.current;
      if (pending?.id === "ed") pending.edFocusMoved = true;
    };
    // A reader who scrolls on with the keyboard while the chunk loads has left
    // the anchor too, like a wheel or a swipe.
    const cancelAnchorByKey = (event: KeyboardEvent) => {
      // For ED, a Tab can move out of the iframe and back. At commit
      // keep the actual focus visible, even when it is no longer in ED.
      if (event.key === "Tab" && !event.altKey && !event.ctrlKey && !event.metaKey) {
        if (pendingAnchor.current?.id !== "ed") cancelAnchor();
        return;
      }
      if (event.altKey || !SCROLL_KEYS.has(event.key)) return;
      const edPageJump =
        pendingAnchor.current?.id === "ed" &&
        (event.key === "Home" || event.key === "End" ||
          (event.metaKey && (event.key === "ArrowUp" || event.key === "ArrowDown")));
      if (!edPageJump && (event.ctrlKey || event.metaKey)) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest("input, textarea, select, [contenteditable]")) return;
      cancelAnchor();
    };
    // The finale, the RISING gate and the footer are watched too: a reader who
    // arrives at the foot of the page without passing the annex (a jump, or the
    // End key) would otherwise leave with the chunk never requested, and Back
    // would then render the annex as its headings alone, shortening the page by
    // ~27,000 px under the saved scroll (it restored to the middle of the page,
    // ~9,400px). The footer is the last block, so it is in view at the very end
    // of the page whatever the window's height.
    if (!observer) load();
    else
      document
        .querySelectorAll(
          ".wa-contents, section.world-annex, section.finale-section, main > section.rw-gate, main > footer",
        )
        .forEach((section) => observer.observe(section));
    routeIntent();
    window.addEventListener("hashchange", routeIntent);
    window.addEventListener("popstate", routeIntent);
    window.addEventListener("pointerdown", cancelOutsidePlayer, true);
    window.addEventListener("wheel", cancelAnchor, { passive: true });
    window.addEventListener("touchmove", cancelAnchor, { passive: true });
    window.addEventListener("keydown", cancelAnchorByKey, true);
    window.addEventListener("focusin", trackEdFocus, true);
    return () => {
      active = false;
      observer?.disconnect();
      unsubscribe();
      window.removeEventListener("hashchange", routeIntent);
      window.removeEventListener("popstate", routeIntent);
      window.removeEventListener("pointerdown", cancelOutsidePlayer, true);
      window.removeEventListener("wheel", cancelAnchor);
      window.removeEventListener("touchmove", cancelAnchor);
      window.removeEventListener("keydown", cancelAnchorByKey, true);
      window.removeEventListener("focusin", trackEdFocus, true);
    };
  }, [reader, router]);
  // Suspense can commit chapters separately, after the module resolves.
  // Only the last fallback's removal gives even a chapter heading its final position.
  const onChapterCommit = useCallback(() => {
    const pending = pendingAnchor.current;
    if (!pending || document.querySelector("[data-annex-pending]")) return;
    pendingAnchor.current = null;
    if (location.pathname !== "/world" || annexHash(location.hash) !== pending.id) return;
    const focus = pending.edFocusMoved ? document.activeElement : null;
    if (focus && !focus.closest("#ed")) {
      // A skip or tab out can keep #ed in the URL. Keep the new destination
      // in view even if the chapters above it have grown.
      if (focus !== document.body) {
        focus.scrollIntoView({ block: "nearest", behavior: "instant" });
      }
      return;
    }
    revealWorldEpisode(pending.id);
    const target = document.getElementById(pending.id);
    target?.scrollIntoView({ behavior: "instant" });
    // A keyboard arrival found only the headings here, so the gate gave it the
    // page's own heading, far above. The next Tab belongs to this entry.
    if (target && document.activeElement?.matches("h1, main")) {
      if (!target.matches("a[href],button,summary,[tabindex]")) {
        // Marked as the gate marks it: a reading position, not a control.
        target.tabIndex = -1;
        target.dataset.routeFocus = "true";
        const release = () => {
          target.removeAttribute("tabindex");
          target.removeAttribute("data-route-focus");
        };
        target.addEventListener("blur", release, { once: true });
      }
      target.focus({ preventScroll: true });
    }
  }, []);
  const body = (name: Chapter, id: string, title: string) => (
    <Suspense
      fallback={
        <div className="wa-inner" data-annex-pending="">
          <header className="wa-heading">
            <h2 id={id}>{title}</h2>
          </header>
          {/* Without the stream placement script the synopses stay after
              the footer. The original episode links are already in 03. */}
          {name === "EpisodeNotes" && (
            <noscript>
              <a href="#records" style={{ textDecoration: "underline" }}>
                判明済みエピソード
              </a>
            </noscript>
          )}
        </div>
      }
    >
      <ChapterBody name={name} reader={reader} onCommit={onChapterCommit} />
    </Suspense>
  );
  // The chapters keep their element identity when only `failed` changes: an
  // update reaching a boundary still dehydrated (server HTML waiting for the
  // chunk) switches it to client rendering, so a failed load would swap the
  // server-rendered chapters for their one-line fallbacks under the reader.
  // `ready` still re-renders them as soon as the module is available.
  const chapters = useMemo(
    () => (
      <>
        <section
          id="cast-roster"
          className="world-annex is-chapter"
          aria-labelledby="cast-roster-title"
        >
          {body("CastFiles", "cast-roster-title", "人物一覧")}
        </section>
        <section
          id="world-brief"
          className="world-annex is-chapter"
          aria-labelledby="world-brief-title"
        >
          {body("WorldFiles", "world-brief-title", "世界と組織")}
        </section>
        <section
          id="episode-notes"
          className="world-annex is-chapter"
          aria-labelledby="episode-notes-title"
          tabIndex={-1}
        >
          {body("EpisodeNotes", "episode-notes-title", "エピソードの記録")}
        </section>
        <section id="glossary" className="world-annex" aria-labelledby="glossary-title">
          {body("Glossary", "glossary-title", "用語集")}
        </section>
        <section id="quotes" className="world-annex wa-quotes" aria-labelledby="quotes-title">
          {body("Quotes", "quotes-title", "名台詞")}
        </section>
      </>
    ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [reader, ready, onChapterCommit],
  );
  return (
    <>
      <nav className="wa-contents" aria-labelledby="wa-contents-title">
        <div className="wa-contents-inner">
          <h2 id="wa-contents-title" className="visually-hidden">
            資料目次
          </h2>
          <ol>
            {ANNEX_CONTENTS.map(({ href, code, label }) => (
              <li key={href}>
                <a href={href}>
                  <small aria-hidden="true">{code}</small>
                  {label}
                </a>
              </li>
            ))}
          </ol>
        </div>
      </nav>
      {failed && (
        <p role="alert">
          資料の読み込みに失敗しました。{" "}
          <button type="button" onClick={() => window.location.reload()}>
            再読み込み
          </button>
        </p>
      )}
      {chapters}
    </>
  );
});
