import { defaultParseSearch, useRouter } from "@tanstack/react-router";
import type { MouseEvent } from "react";
import { makeEpisodeSceneOrigin } from "@/lib/episode-scene-paths";
import { guardedHref } from "@/lib/guarded-href";
import { watchRecordArrival } from "@/lib/record-arrival";
import landingCssUrl from "@/styles-record-landing.css?url";
import { episodeSceneExcerpt, type episodeScene } from "./episode-scenes";

type Scene = ReturnType<typeof episodeScene>;

function isPlainActivation(event: MouseEvent<HTMLAnchorElement>) {
  return (
    !event.defaultPrevented &&
    event.button === 0 &&
    !event.altKey &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.shiftKey
  );
}

export function EpisodeSceneIndex({
  scenes,
  initiallyOpen,
}: {
  scenes: readonly Scene[];
  initiallyOpen: boolean;
}) {
  return (
    <details className="ep-scene-index" open={initiallyOpen || undefined} suppressHydrationWarning>
      <summary>場面から読む</summary>
      <ol>
        {scenes.map((scene) => (
          <li key={scene.id}>
            <a
              href={`#${scene.id}`}
              onClick={(event) => {
                if (!isPlainActivation(event)) return;
                const sceneTarget = document.getElementById(scene.id);
                if (!sceneTarget) return;
                const fold = sceneTarget.closest("details");
                if (fold) fold.open = true;
                if (window.location.hash === event.currentTarget.hash) {
                  event.preventDefault();
                  sceneTarget.scrollIntoView({ block: "start", behavior: "instant" });
                }
                if (event.detail === 0) sceneTarget.focus({ preventScroll: true });
              }}
            >
              <span className="ep-visually-hidden">場面 </span>
              <span className="ep-scene-number">{String(scene.number).padStart(2, "0")}</span>
              <span>{episodeSceneExcerpt(scene.text)}</span>
            </a>
          </li>
        ))}
      </ol>
    </details>
  );
}

export function EpisodeSceneReferences({
  path,
  scene,
  initiallyOpen,
}: {
  path: string;
  scene: Scene;
  initiallyOpen: boolean;
}) {
  const router = useRouter();
  const destinations = [
    ...scene.dossiers,
    {
      name: "関係図で見る",
      to: "/world-map",
      hash: "wm-selected-record",
      node: scene.mapNode,
    },
  ];
  return (
    <details
      className="ep-scene-references"
      data-episode-scene-references={scene.id}
      open={initiallyOpen || undefined}
      suppressHydrationWarning
    >
      <summary aria-label={`この場面の資料（場面 ${scene.number}）`}>この場面の資料</summary>
      <ul>
        {destinations.map(({ name, to, hash, ...destination }) => {
          const node = "node" in destination ? destination.node : undefined;
          const search = node ? { node } : undefined;
          return (
            <li key={`${to}#${hash}`}>
              <a
                href={guardedHref(to, hash, search)}
                data-episode-scene-link=""
                onClick={(event) => {
                  if (!isPlainActivation(event)) return;
                  event.preventDefault();
                  const source = router.history.location;
                  // The address changes before a slow destination replaces
                  // this page. A second tap must not capture that destination
                  // as its own origin or push a duplicate history entry.
                  // The router also serves mixed-case episode links. Keep the
                  // return address canonical without rejecting that first tap.
                  if (source.pathname.toLowerCase().replace(/\/$/, "") !== path) return;
                  const origin = makeEpisodeSceneOrigin(path, scene.id, defaultParseSearch(source.search));
                  if (event.detail === 0)
                    watchRecordArrival(to, hash, { stylesheet: landingCssUrl });
                  void router.navigate({
                    to,
                    hash,
                    search,
                    state: {
                      episodeSceneJourney: {
                        origin,
                        destination: { pathname: to, hash, node },
                        sourceIndex: source.state.__TSR_index,
                        sourceHasSceneHash: source.hash === `#${scene.id}`,
                      },
                    },
                  });
                }}
              >
                <span>{name}</span>
                <span aria-hidden="true">↗</span>
              </a>
            </li>
          );
        })}
      </ul>
    </details>
  );
}
