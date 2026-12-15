import { createFileRoute } from "@tanstack/react-router";
import { DreamChapter } from "@/components/dream-chapter/dream-chapter";
import { DREAM_COVER_IMAGE, DREAM_COVER_LOGO } from "@/lib/thumbnail-images";
import { DREAM_CHAPTER_HERO_ART, DREAM_CHAPTER_LOGO } from "@/lib/entry-artwork";
import {
  WORLD_CORE_STYLESHEET_LINKS as WORLD_STYLESHEET_LINKS,
  CINEMATIC_STYLESHEET_LINK,
} from "@/lib/world-head";
import dreamRouteCssUrl from "@/styles-dream-route.css?url";
import dreamRouteFinishCssUrl from "@/styles-dream-route-finish.css?url";

export const Route = createFileRoute("/dream-chapter")({
  component: DreamChapter,
  // Let the largest render-blocking sheet start with the document, before
  // module preloads compete for the connection. Its cascade order stays put.
  headers: () => ({ Link: `<${dreamRouteCssUrl}>; rel=preload; as=style; fetchpriority=high` }),
  head: () => ({
    meta: [
      { title: "DREAM CHAPTER｜Deception World" },
      {
        name: "description",
        content:
          "本編1年前の正史を描く映画第一作『ドリームチャプター』公式サイト。シエル・東風谷慶弥・怪作と幻想郷の住人が交わるCase 0〜Case 5『Take back the SAKU.』のあらすじ、夢境×現実の時系列記録、人物資料、ドルミネンス機密記録を収録。",
      },
      { property: "og:title", content: "DREAM CHAPTER｜Deception World" },
      {
        property: "og:description",
        content:
          "本編1年前の正史を描く映画第一作『ドリームチャプター』公式サイト。Case 0〜Case 5『Take back the SAKU.』の記録と人物・機密資料を収録。",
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
