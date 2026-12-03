import { createFileRoute } from "@tanstack/react-router";
import { DreamChapter } from "@/components/dream-chapter/dream-chapter";
import { DREAM_COVER_IMAGE, DREAM_COVER_LOGO } from "@/lib/thumbnail-images";
import { DREAM_CHAPTER_HERO_ART, DREAM_CHAPTER_LOGO } from "@/lib/asset-loader";
import {
  WORLD_CORE_STYLESHEET_LINKS as WORLD_STYLESHEET_LINKS,
  CINEMATIC_STYLESHEET_LINK,
} from "@/lib/world-head";
import dreamRouteCssUrl from "@/styles-dream-route.css?url";
import dreamRouteFinishCssUrl from "@/styles-dream-route-finish.css?url";

export const Route = createFileRoute("/dream-chapter")({
  component: DreamChapter,
  head: () => ({
    meta: [
      { title: "DREAM CHAPTER｜Deception World" },
      {
        name: "description",
        content:
          "映画第一作『ドリームチャプター』の人物資料、ドルミネンスの機密記録と、Case 0〜5の中盤までのあらすじを収録。シエルたちと幻想郷の住人が交わる物語を紹介します。",
      },
      { property: "og:title", content: "DREAM CHAPTER｜Deception World" },
      {
        property: "og:description",
        content: "夢と現実の境界を記録する、映画第一作『ドリームチャプター』公式サイト。",
      },
      { property: "og:image", content: "/dream-chapter-poster-03.jpeg" },
    ],
    links: [
      ...WORLD_STYLESHEET_LINKS,
      // Keep the shared cinematic URL in its original cascade position.
      { rel: "stylesheet", href: dreamRouteCssUrl },
      CINEMATIC_STYLESHEET_LINK,
      { rel: "stylesheet", href: dreamRouteFinishCssUrl },
      // The same files the dive warms and the hero shows.
      {
        rel: "preload",
        as: "image",
        href: DREAM_CHAPTER_HERO_ART,
        imageSrcSet: DREAM_COVER_IMAGE.srcSet,
        imageSizes: DREAM_COVER_IMAGE.sizes,
      },
      {
        rel: "preload",
        as: "image",
        href: DREAM_CHAPTER_LOGO,
        imageSrcSet: DREAM_COVER_LOGO.srcSet,
        imageSizes: DREAM_COVER_LOGO.sizes,
      },
    ],
  }),
});
