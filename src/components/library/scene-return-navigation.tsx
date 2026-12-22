import { useEffect, useState } from "react";
import { Link, useRouter, useRouterState } from "@tanstack/react-router";
import { readEpisodeSceneJourney } from "@/lib/episode-scene-paths";
import { claimEpisodeSceneDocumentVisit } from "@/lib/episode-scene-early-return";
import { getInquiryGuide, getInquiryStop } from "@/lib/inquiry-guides";
import { watchRecordArrival } from "@/lib/record-arrival";
import landingCssUrl from "@/styles-record-landing.css?url";
import cssUrl from "@/styles-record-return.css?url";

export function SceneReturnNavigation() {
  const router = useRouter();
  const location = useRouterState({ select: (state) => state.location });
  const entry = location.state.__TSR_key;
  const [dismissed, setDismissed] = useState<string>();
  const [nativeJourney, setNativeJourney] =
    useState<ReturnType<typeof claimEpisodeSceneDocumentVisit>>();
  useEffect(() => {
    const visit = claimEpisodeSceneDocumentVisit();
    if (visit) setNativeJourney(visit);
  }, []);
  const fromDocument =
    nativeJourney &&
    nativeJourney.entry === entry &&
    nativeJourney.href === new URL(location.href, nativeJourney.href).href
      ? nativeJourney
      : undefined;
  const journey = readEpisodeSceneJourney(location) ?? fromDocument;
  if (!journey || (entry && entry === dismissed)) return null;
  const guide = getInquiryGuide(journey.origin.guide);
  const search = guide && getInquiryStop(guide, journey.origin.pathname) ? { guide: guide.id } : {};
  return (
    <>
      <link rel="stylesheet" href={cssUrl} precedence="default" />
      <nav
        className="record-return-navigation"
        aria-label="読んでいた場面へ戻る"
        data-return-source="scene"
      >
        <Link
          to={journey.origin.pathname}
          hash={journey.origin.hash}
          search={search}
          state={{ episodeSceneFocus: true }}
          onClick={(event) => {
            // Reuse the previous entry when it already names the exact scene.
            // Readers who opened a file from normal scrolling still get an
            // ordinary, copyable link to the scene they were reading.
            if (
              event.defaultPrevented ||
              event.button !== 0 ||
              event.altKey ||
              event.ctrlKey ||
              event.metaKey ||
              event.shiftKey
            )
              return;
            if (event.detail === 0)
              watchRecordArrival(journey.origin.pathname, journey.origin.hash, {
                stylesheet: landingCssUrl,
              });
            if (!journey.sourceHasSceneHash) return;
            event.preventDefault();
            router.history.back();
          }}
        >
          <span className="record-return-glyph" aria-hidden="true">
            ←
          </span>
          場面の本文へ戻る
        </Link>
        <button
          type="button"
          aria-label="本文への戻る案内を閉じる"
          onClick={() => setDismissed(entry)}
        >
          <span aria-hidden="true">×</span>
        </button>
      </nav>
    </>
  );
}
