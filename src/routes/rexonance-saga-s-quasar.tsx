import { createFileRoute } from "@tanstack/react-router";
import { TeloborosSaga } from "@/components/teloboros-saga/teloboros-saga";
import { TELOBOROS_FORMS, TELOBOROS_PORTRAIT_SIZES } from "@/lib/teloboros-artwork";
import { WORLD_STYLESHEET_LINKS } from "@/lib/world-head";
import teloborosCss from "@/styles-teloboros-saga.css?url";
import assemblyCss from "@/styles-teloboros-assembly.css?url";
import assemblyPhoneCss from "@/styles-teloboros-assembly-phone.css?url";
import archiveCss from "@/styles-teloboros-archive.css?url";
import finishersCss from "@/styles-teloboros-finishers.css?url";
import editionCss from "@/styles-teloboros-edition.css?url";
import stageCss from "@/styles-teloboros-stage.css?url";

const title = "レクソナンスサーガ　エスクエーサー｜REXONANCE SAGA S-QUASAR — Deception World";
const description =
  "月城悠真がまとう高速機動形態。マックスとウルトラの原画、ナノマシン装着、テロボロスビットの機構と必殺技を収録。";

export const Route = createFileRoute("/rexonance-saga-s-quasar")({
  component: TeloborosSaga,
  head: () => ({
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:image", content: TELOBOROS_FORMS.max.portrait },
    ],
    links: [
      ...WORLD_STYLESHEET_LINKS,
      { rel: "stylesheet", href: teloborosCss },
      { rel: "stylesheet", href: assemblyCss },
      // The suit-up on phones and tablets (2026-12-04): layout and type
      // around the engine, scoped to #assembly and to touch-size queries.
      { rel: "stylesheet", href: assemblyPhoneCss },
      { rel: "stylesheet", href: finishersCss },
      { rel: "stylesheet", href: archiveCss },
      // The edition (2026-12-02): the Rexonance type system and materials in
      // Teloboros' colours. Last of the page's sheets; it wins by order.
      { rel: "stylesheet", href: editionCss },
      // The suit-up stage's own accretion disk (2026-12-04).
      { rel: "stylesheet", href: stageCss },
      {
        rel: "preload",
        as: "image",
        type: "image/webp",
        fetchPriority: "high",
        href: TELOBOROS_FORMS.max.portrait,
        imageSrcSet: TELOBOROS_FORMS.max.srcSet,
        imageSizes: TELOBOROS_PORTRAIT_SIZES,
      },
    ],
  }),
});
