import { createFileRoute, notFound } from "@tanstack/react-router";
import { EpisodePage } from "@/components/world/episode-page";
import { episodePage, isEpisodePageNo } from "@/components/world/episode-pages-data";
import { DOSSIER_STYLESHEET_LINKS, createWorldHead } from "@/lib/world-head";
import episodePageCssUrl from "@/styles-episode-page.css?url";
import discussionStyles from "@/styles-discussion.css?url";
import turnCardCssUrl from "@/styles-turn-card.css?url";

// One feature page per published episode, outside the World's own layout
// (`world_` keeps /world/ep/… from nesting under the World home route).
export const Route = createFileRoute("/world_/ep/$no")({
  beforeLoad: ({ params }) => {
    if (!isEpisodePageNo(params.no)) throw notFound();
  },
  component: EpisodeRoute,
  head: ({ params }) => {
    const page = episodePage(params.no);
    const stylesheetLinks = [
      ...DOSSIER_STYLESHEET_LINKS,
      { rel: "stylesheet" as const, href: episodePageCssUrl },
      // The cast turn (owner 2026-12-03, 手首で裏返す): the cast cards' second side.
      { rel: "stylesheet" as const, href: turnCardCssUrl },
      ...(params.no === "06" ? [{ rel: "stylesheet" as const, href: discussionStyles }] : []),
    ];
    if (!page) {
      return createWorldHead({
        title: "記録が見つかりません｜Deception World",
        description: "Deception Worldのエピソード特設ページ。",
        stylesheetLinks,
      });
    }
    return createWorldHead({
      title: `EP.${page.no}「${page.title}」｜Deception World`,
      description: `Deception World EP.${page.no}「${page.title}」のあらすじ、解説、次回予告。`,
      image: page.key.src,
      stylesheetLinks,
    });
  },
});

function EpisodeRoute() {
  const { no } = Route.useParams();
  return <EpisodePage no={no} />;
}
