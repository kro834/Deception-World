import { useWorldMode } from "./use-world-mode";
import { DossierContents, DossierReader, PhrasedText } from "./dossier-reader";
import { DossierTopbar } from "./world-chrome";
import { YOAKE_MAMORI_SECTIONS } from "./yoake-mamori-data";
import { dossierImage } from "@/lib/dossier-images";
import { plateTone } from "@/lib/plate-tone";
import { plateStyle } from "@/lib/print-plates";
import { CharacterChapterTools, CharacterRelatedRecords } from "./character-reading-tools";
import { WordPortalText } from "@/components/portal/word-portal-text";
import { wordPortalDossierFrom } from "@/components/portal/word-portal-from";
import { wordPortalDossierPart } from "@/lib/word-portal-dossier";

const facts = [
  ["名前", "▢▢▢　▢▢"],
  ["名前の読み", "▢▢▢　▢▢▢"],
  ["神名", "夜明護尊"],
  ["神名の読み", "よあけまもりのみこと"],
  ["年齢", "不詳"],
  ["能力", "▢▢▢▢▢▢▢▢▢"],
  ["種族", "神"],
  ["身長", "186.4cm"],
  ["体重", "78.7kg"],
  ["好き", "シュザ"],
  ["嫌い", "その他全て"],
  ["一人称", "俺"],
  ["二人称", "お前"],
];

const sections = YOAKE_MAMORI_SECTIONS;

export function YoakeMamoriPage() {
  useWorldMode();
  return (
    <main
      className="manager-page dg-focus-scope"
      data-plate={plateTone("/character-yoake-mamori.jpeg")}
      style={{
        ...plateStyle("/character-yoake-mamori.jpeg"),
        ["--manager-accent" as string]: "#a8c7ff",
      }}
    >
      <div className="manager-ambient" aria-hidden="true">
        <div className="manager-grid" />
        <div className="manager-glow" />
      </div>
      {/* A file shows no file line in its top bar (2026-10-23, the dossier
          sheets); the label names the brand link's way back. */}
      <DossierTopbar
        fileLabel="夜明護尊の資料"
        returnHash="manager-archive-other"
        returnLabel="その他の人物一覧へ戻る"
      />
      <section className="manager-hero" id="dossier-profile">
        <div className="manager-portrait-column">
          <div className="manager-portrait-frame">
            {/* The delivery WebP its warm-ups (dossier-nav, the World's cards)
                already fetch, not the 170 KB JPEG a second time. */}
            <img
              src="/character-yoake-mamori.jpeg"
              {...dossierImage("/character-yoake-mamori.jpeg")}
              alt="夜明護尊のキャラクタービジュアル"
              width={736}
              height={976}
              style={{ objectFit: "contain" }}
              loading="eager"
              decoding="async"
              fetchPriority="high"
            />
            <i className="dossier-arrive-scan" aria-hidden="true" />
          </div>
        </div>
        <div className="manager-introduction">
          <header className="dossier-identity">
            {/* The file's numeral in outline over the name (decorative). */}
            <span className="dossier-file-numeral" aria-hidden="true">
              05
            </span>
            {/* Read the name and its pronunciation in the same order as the two visible lines. */}
            <h1 id="main" tabIndex={-1} data-skip-native-target="" style={{ flexDirection: "column" }}>
              <span className="manager-display-name">夜明護尊</span>
              <small>よあけまもりのみこと</small>
            </h1>
            <p className="manager-title">武、風、理解の神</p>
          </header>
          <dl className="manager-facts">
            {facts.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd className={value.includes("▢") ? "is-redacted" : undefined}>{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>
      <DossierReader name="夜明護尊" />
      <section className="manager-dossier" id="dossier-index" aria-label="夜明護尊の人物資料">
        <DossierContents sections={sections} />
        <div className="manager-sections">
          {sections.map((section) => (
            <article
              className="manager-copy-section"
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
                {section.body.map((paragraph) => (
                  <p key={paragraph}>
                    <WordPortalText
                      parts={wordPortalDossierPart(sections, "/characters/yoake-mamori", paragraph)}
                      from={wordPortalDossierFrom("/characters/yoake-mamori", "夜明護尊の資料")}
                    />
                  </p>
                ))}
              </div>
              <CharacterChapterTools
                sections={sections}
                currentNo={section.no}
                continuation={{ href: "#character-related-records", title: "関連する記録" }}
              />
            </article>
          ))}
        </div>
        <CharacterRelatedRecords
          records={[
            {
              to: "/managers/shuza",
              assets: ["/manager-shuza.jpeg"],
              title: "シュザ",
            },
            {
              to: "/dream-chapter",
              hash: "dream-character-keiya",
              assets: [],
              title: "東風谷 慶弥（ドリームチャプター）",
              context: "完全神化以前の記録を見る",
            },
          ]}
        />
      </section>
    </main>
  );
}
