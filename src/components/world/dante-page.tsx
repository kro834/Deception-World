import { useWorldMode } from "./use-world-mode";
import { DossierNav, NameText } from "./dossier-nav";
import { FileEnd } from "./file-end";
import { DossierTopbar } from "./world-chrome";
import { DossierContents, DossierReader, PhrasedText, Quote } from "./dossier-reader";
import { FormPickup } from "./manager-stub";
import { VARG_FACTS, VARG_SECTIONS } from "./varg-data";
import { CharacterChapterTools, CharacterRelatedRecords } from "./character-reading-tools";
import { WordPortalText } from "@/components/portal/word-portal-text";
import { wordPortalDossierFrom } from "@/components/portal/word-portal-from";
import { PagePeak } from "@/components/peak/page-peak";
import { plateStyle } from "@/lib/print-plates";
import { wordPortalDossierPart } from "@/lib/word-portal-dossier";
import {
  DANTE_FACTS,
  DANTE_FORMS,
  DANTE_QUOTES,
  DANTE_SECTIONS,
  UNMANAGED_NAV,
} from "./dante-data";

export function DantePage() {
  useWorldMode();
  return (
    <main
      className="manager-page related-character-page dante-page dg-focus-scope"
      data-plate="light"
      style={{
        ...plateStyle("/character-dante.webp"),
        ["--manager-accent" as string]: "#ed667e",
        ["--manager-accent-soft" as string]: "#ed667e",
        ["--future-hud-primary" as string]: "#ed667e",
      }}
    >
      <div className="dante-entry-glitch" aria-hidden="true">
        <span>DANTE // UNMANAGED</span>
        <i />
        <i />
      </div>
      <div className="manager-ambient" aria-hidden="true">
        <div className="manager-grid" />
        <div className="manager-glow" />
      </div>
      {/* A file shows no file line in its top bar (2026-10-23, the dossier
          sheets); the label names the brand link's way back. */}
      <DossierTopbar
        fileLabel="ダンテ／ヴァルグの資料"
        returnHash="manager-archive-dogs"
        returnLabel="犬の一覧へ戻る"
      />
      <i className="dg-rail" aria-hidden="true" />
      <section className="manager-hero" id="dossier-profile">
        <div className="manager-portrait-column">
          <div className="manager-portrait-frame">
            <img
              src="/character-dante.webp"
              width={1000}
              height={1250}
              alt="ダンテ。上下とも黒い服で、片手を腰に当てて立っている。"
              loading="eager"
              fetchPriority="high"
              decoding="async"
              style={{ objectFit: "contain", objectPosition: "50% 0%" }}
            />
            <i className="dossier-arrive-scan" aria-hidden="true" />
          </div>
        </div>
        <div className="manager-introduction">
          <header className="dossier-identity">
            {/* The file's numeral in outline over the name (decorative). */}
            <span className="dossier-file-numeral" aria-hidden="true">
              01
            </span>
            {/* Sized to its line (the dossier's --name-len rule): set whole,
                it ran past the column's edge at 1440px. */}
            <h1 id="main" tabIndex={-1} data-skip-native-target="">
              <span
                className="manager-display-name"
                style={{ ["--name-len" as string]: [..."ダンテ／ヴァルグ"].length }}
              >
                <NameText value="ダンテ／ヴァルグ" />
              </span>
            </h1>
            <p className="manager-title"># 管理人殺し ／ 第二の犬</p>
          </header>
          <div className="manager-quotes">
            {DANTE_QUOTES.map((quote) => (
              <Quote key={quote} text={quote} />
            ))}
          </div>
          <dl className="manager-facts" aria-label="宿主・ダンテの人物録">
            {DANTE_FACTS.map((fact) => (
              <div key={fact.dt}>
                <dt>{fact.dt}</dt>
                <dd>
                  <NameText value={fact.dd} seams />
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </section>
      <DossierReader name="ダンテ／ヴァルグ" forms />
      <section
        className="manager-dossier"
        id="dossier-index"
        aria-label="ダンテ／ヴァルグの人物資料"
      >
        <DossierContents sections={DANTE_SECTIONS} />
        <div className="manager-sections">
          {DANTE_SECTIONS.map((section) => (
            <article
              className="manager-copy-section dg-reveal"
              id={`character-section-${section.no}`}
              aria-labelledby={`character-section-title-${section.no}`}
              tabIndex={-1}
              key={section.no}
            >
              <div className="manager-copy-heading">
                <span>{section.no}</span>
                <p>{section.kicker}</p>
                <h2 id={`character-section-title-${section.no}`}>
                  <PhrasedText text={section.title} />
                </h2>
              </div>
              <div className="manager-copy-body">
                {section.no === "04" ? (
                  <figure className="varg-portrait">
                    <img
                      src="/character-varg-20261021-720.webp"
                      srcSet="/character-varg-20261021-360.webp 360w, /character-varg-20261021-720.webp 720w, /character-varg-20261021.webp 1088w"
                      sizes="(max-width: 760px) calc(100vw - 40px), 640px"
                      width={1088}
                      height={1445}
                      alt="第二の犬・ヴァルグの本来形態。漆黒の巨躯、深紅の棘と紋様、浮遊する深紅冠。"
                      loading="lazy"
                      decoding="async"
                    />
                    <figcaption>
                      第二の犬・ヴァルグ ／ 本来形態
                      <br />
                      <a href="/character-varg-20261021-original.webp">原寸画像を見る</a>
                      <a href="#character-section-18">満腹のヴァルグを見る</a>
                    </figcaption>
                  </figure>
                ) : null}
                {section.no === "04" ? (
                  <dl className="manager-facts" aria-label="ヴァルグの人物録">
                    {VARG_FACTS.map((fact) => (
                      <div key={fact.dt}>
                        <dt>{fact.dt}</dt>
                        <dd>
                          <NameText value={fact.dd} seams />
                        </dd>
                      </div>
                    ))}
                  </dl>
                ) : null}
                {section.no === "18" ? (
                  <figure className="varg-portrait">
                    <img
                      src="/character-varg-sated-20261205-720.webp"
                      srcSet="/character-varg-sated-20261205-360.webp 360w, /character-varg-sated-20261205-720.webp 720w, /character-varg-sated-20261205.webp 1086w"
                      sizes="(max-width: 760px) calc(100vw - 40px), 640px"
                      width={1086}
                      height={1448}
                      alt="満腹のヴァルグ。漆黒の巨躯から深紅の棘が伸び、頭上に光輪と赤く輝く球体が浮かぶ。"
                      loading="lazy"
                      decoding="async"
                    />
                    <figcaption>
                      第二の“犬” ヴァルグ ／ 満腹時
                      <br />
                      <a href="/character-varg-sated-20261205-original.webp">原寸画像を見る</a>
                    </figcaption>
                  </figure>
                ) : null}
                {section.body.map((body) => (
                  <p key={body}>
                    <WordPortalText
                      parts={wordPortalDossierPart(DANTE_SECTIONS, "/characters/dante", body)}
                      from={wordPortalDossierFrom("/characters/dante", "ダンテ／ヴァルグの資料")}
                    />
                  </p>
                ))}
              </div>
              <CharacterChapterTools
                sections={DANTE_SECTIONS}
                currentNo={section.no}
                continuation={{ href: "#form-records", title: "ルーラーの変身記録" }}
              />
            </article>
          ))}
        </div>
        <CharacterRelatedRecords
          records={[
            {
              href: `#character-section-${VARG_SECTIONS[0].no}`,
              title: VARG_SECTIONS[0].title,
            },
            ...DANTE_FORMS.map((form) => ({
              href: `#${form.id}`,
              title: form.name,
            })),
          ]}
        />
      </section>
      <div id="form-records">
        {DANTE_FORMS.length > 1 ? (
          <nav className="dossier-form-pills" aria-label="フォーム切替">
            {DANTE_FORMS.map((form, index) => (
              <a key={form.id} href={`#${form.id}`}>
                <i aria-hidden="true">{String(index + 1).padStart(2, "0")}</i>
                <b>
                  <NameText value={form.name} seams />
                </b>
              </a>
            ))}
          </nav>
        ) : null}
        {DANTE_FORMS.map((rider) => (
          <div id={rider.id} key={rider.id} className="character-reading-target">
            <FormPickup rider={rider} />
          </div>
        ))}
      </div>
      <FileEnd
        door={{
          src: "/character-varg-20261021.webp",
          srcSet:
            "/character-varg-20261021-360.webp 360w, /character-varg-20261021-720.webp 720w, /character-varg-20261021.webp 1088w",
          sizes: "(max-width: 899px) 100vw, min(40vw, 725px)",
        }}
      >
        <DossierNav
          items={UNMANAGED_NAV}
          currentHref="/characters/dante"
          returnHash="manager-archive-dogs"
        />
      </FileEnd>
      <PagePeak />
    </main>
  );
}
