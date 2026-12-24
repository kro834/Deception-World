import { createFileRoute } from "@tanstack/react-router";
import { ExSagaDriverPage } from "@/components/ex-saga-driver/ex-saga-driver";
import {
  EX_SAGA_DRIVER_HERO_IMAGE,
  EX_SAGA_DRIVER_HERO_SIZES,
  EX_SAGA_DRIVER_HERO_SRCSET,
} from "@/components/ex-saga-driver/ex-saga-driver-meta";
import exSagaDriverCssUrl from "@/styles-ex-saga-driver.css?url";
import ringArchiveCssUrl from "@/styles-ring-archive.css?url";
import { WORLD_CORE_STYLESHEET_LINKS } from "@/lib/world-head";

export const Route = createFileRoute("/ex-saga-driver")({
  component: ExSagaDriverPage,
  head: () => ({
    meta: [
      { title: "エクスサーガドライバー｜EX-SAGA DRIVER — Deception World" },
      {
        name: "description",
        content:
          "素の展開状態・デュアルエクスコア装填・レクソナンスコア自己共鳴までの三段階機構とSA-GA OS 5.5仕様を収めた特設記録。",
      },
      {
        property: "og:title",
        content: "エクスサーガドライバー｜EX-SAGA DRIVER — Deception World",
      },
      { property: "og:image", content: EX_SAGA_DRIVER_HERO_IMAGE },
    ],
    links: [
      ...WORLD_CORE_STYLESHEET_LINKS,
      { rel: "stylesheet", href: exSagaDriverCssUrl },
      { rel: "stylesheet", href: ringArchiveCssUrl },
      {
        rel: "preload",
        as: "image",
        href: EX_SAGA_DRIVER_HERO_IMAGE,
        imageSrcSet: EX_SAGA_DRIVER_HERO_SRCSET,
        imageSizes: EX_SAGA_DRIVER_HERO_SIZES,
        fetchPriority: "high",
      },
    ],
  }),
});
