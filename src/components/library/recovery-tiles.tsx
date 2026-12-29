import { useCallback, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useLoadGate } from "@/components/shared-navigation-context";
import { LIBRARY_ENTRIES, type LibraryEntry } from "@/lib/library-data";
import { pathArt } from "@/lib/record-art";
import { recordImage } from "@/lib/record-images";
import { useLibraryStore } from "./library-store";
import recoveryCss from "@/styles-recovery-tiles.css?url";

export function RecoveryTiles() {
  const { saved } = useLibraryStore();
  const { go } = useLoadGate();
  // Keep the selected link's name and destination while local history changes.
  const [focusedRecent, setFocusedRecent] = useState<LibraryEntry | null>();
  const recent =
    focusedRecent === undefined
      ? saved.recent
          .map((visit) => LIBRARY_ENTRIES.find((entry) => entry.id === visit.id))
          .find((entry) => entry && entry.path !== "/world")
      : focusedRecent;
  // Before hydration this link always points to the library. It can already
  // have focus by the time React attaches its event handlers.
  const keepServerFocus = useCallback((link: HTMLAnchorElement | null) => {
    if (link && link.ownerDocument.activeElement === link) {
      setFocusedRecent((current) => (current === undefined ? null : current));
    }
  }, []);
  const tiles = [
    {
      key: "world",
      to: "/world",
      title: "ワールド",
      kicker: "物語の拠点",
      art: "/poster-card-03-delivery.webp",
    },
    {
      key: "library",
      to: recent?.path ?? "/library",
      hash: recent?.hash,
      title: recent?.title ?? "資料室・しおり",
      kicker: "一覧・しおり",
      context: recent ? "最近読んだ資料" : undefined,
      art: recent
        ? pathArt(recent.path, recent.hash).src
        : "/rider-saga-rexonance-thumbnail-20260827-400.webp",
      // An upright iPad draws a door 341px wide.
      srcSet: recent
        ? undefined
        : "/rider-saga-rexonance-thumbnail-20260827-400.webp 400w, /rider-saga-rexonance-thumbnail-20260827.webp 680w",
    },
    {
      key: "search",
      to: "/search",
      title: "全文検索",
      kicker: "語句から探す",
      art: "/episode-03-deception-world-delivery-600.webp",
    },
  ];
  return (
    <nav className="recovery-tiles" aria-label="次に開く資料">
      <link rel="stylesheet" href={recoveryCss} precedence="default" />
      {tiles.map((tile) => (
        <Link
          key={tile.key}
          to={tile.to}
          hash={tile.hash}
          ref={tile.key === "library" ? keepServerFocus : undefined}
          onFocus={tile.key === "library" ? () => setFocusedRecent(recent ?? null) : undefined}
          onBlur={tile.key === "library" ? () => setFocusedRecent(undefined) : undefined}
          onClick={(event) => {
            if (
              event.detail !== 0 ||
              event.defaultPrevented ||
              event.button !== 0 ||
              event.metaKey ||
              event.ctrlKey ||
              event.shiftKey ||
              event.altKey
            ) {
              return;
            }
            event.preventDefault();
            void go({ to: tile.to, hash: tile.hash, focusDestination: true });
          }}
          data-recent={tile.context ? "true" : undefined}
          aria-label={tile.context ? `${tile.context}：${tile.title}` : undefined}
        >
          {tile.art ? (
            <img
              {...recordImage(tile.art)}
              {...(tile.srcSet ? { srcSet: tile.srcSet } : null)}
              sizes="(orientation: portrait) 34vw, 266px"
              loading="lazy"
              decoding="async"
              alt=""
            />
          ) : null}
          <small>{tile.context ?? tile.kicker}</small>
          <b>{tile.title}</b>
        </Link>
      ))}
    </nav>
  );
}
