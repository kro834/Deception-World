import { useWorldMode } from "./use-world-mode";
import { DossierNav, RELATED_NAV, NameText } from "./dossier-nav";
import { FileEnd } from "./file-end";
import { FormPickup, type RiderForm } from "./manager-stub";
import { DossierContents, DossierReader, PhrasedText, Quote } from "./dossier-reader";
import { DossierTopbar } from "./world-chrome";
import { dossierImage } from "@/lib/dossier-images";
import { PagePeak } from "@/components/peak/page-peak";
import { plateTone } from "@/lib/plate-tone";
import { plateStyle } from "@/lib/print-plates";
import { RELATED_SECTIONS } from "./related-data";
import { CharacterChapterTools, CharacterRelatedRecords } from "./character-reading-tools";

type Related = {
  id: string;
  code: string;
  name: string;
  en: string;
  form: string;
  image: string;
  imageWebp: string;
  portraitDescription: string;
  imageWidth: number;
  imageHeight: number;
  thumb: string;
  pos: string;
  accent: string;
  title: string;
  quotes: string[];
  facts: { dt: string; dd: string }[];
  sections: { no: string; kicker: string; title: string; body: string[] }[];
  rider: RiderForm;
};

const RELATED: Related[] = [
  {
    id: "terra",
    code: "01",
    name: "テラ・アレイン",
    en: "TERRA ALAIN",
    form: "EARTH FORM",
    image: "/character-terra.jpeg",
    imageWebp: "/character-terra.webp",
    portraitDescription: "金髪で、肩に金色の房飾りが付いた上着を着ている。",
    imageWidth: 1470,
    imageHeight: 1948,
    thumb: "/character-terra-thumb.jpeg",
    pos: "50% 12%",
    accent: "#69df74",
    title: "世界の物質的基盤を支える、アレイン家共同当主",
    quotes: [
      "家名とは、誇るための冠ではない。守れなかったものを忘れぬための重石だ",
      "地は逃げない。ならば私も、ここから退く理由はない",
    ],
    facts: [
      { dt: "NAME", dd: "テラ・アレイン" },
      { dt: "AGE", dd: "32歳" },
      { dt: "GENDER", dd: "男性" },
      { dt: "NATIONALITY", dd: "フランス" },
      { dt: "HEIGHT", dd: "190.8cm" },
      { dt: "WEIGHT", dd: "84.6kg" },
    ],
    rider: {
      img: "/rider-realm-earth.jpeg",
      pos: "50% 12%",
      system: "レルムズドライバー × アースコア",
      name: "レルム",
      sub: "アースフォーム",
      calls: ["REALMS!", "EARTH!", "Rollout!", "STABILIZE! REALMS SYSTEM!", "EARTH!"],
      quote: "地は逃げない。ならば私も、ここから退く理由はない",
      stats: [
        { dt: "HEIGHT", dd: "223.8cm" },
        { dt: "WEIGHT", dd: "186.8kg" },
        { dt: "PUNCH", dd: "166.4t" },
        { dt: "KICK", dd: "188.6t" },
        { dt: "JUMP", dd: "72.0m" },
        { dt: "100m", dd: "0.24sec" },
      ],
      abilities: [
        {
          name: "EARTH",
          body: "位置、速度、質量、重力方向、構造状態の基準値を設定する。幻覚や座標偽装では変更前後を比較して検出し、根拠のない位置改変を著しく不安定化させる。",
        },
      ],
      arsenal: [
        {
          name: "アストラルエッジ",
          body: "ルナと共用するライズコア二基対応の剣銃複合武装。斬撃と量子射撃を変形なしで連続使用する。",
        },
      ],
      finishers: [
        {
          name: "アースモディフィカーレ",
          body: "足場、重心、回避方向を一つの基準座標へ収束させ、保存した慣性エネルギーを脚部へ集中するライダーキック。",
        },
      ],
    },
    sections: RELATED_SECTIONS.terra,
  },
  {
    id: "luna",
    code: "02",
    name: "ルナ・アレイン",
    en: "LUNA ALAIN",
    form: "MOON FORM",
    image: "/character-luna.jpeg",
    imageWebp: "/character-luna.webp",
    portraitDescription: "長い銀髪で、黒いマントをまとっている。",
    imageWidth: 1028,
    imageHeight: 1800,
    thumb: "/character-luna-thumb.jpeg",
    pos: "50% 12%",
    accent: "#c9d4ff",
    title: "関係と軌道を守る、アレイン家共同当主",
    quotes: [
      "月は太陽の光を借りる。けれど、どこへ返すかまでは太陽に決めさせぬ",
      "礼節とは、相手を遠ざける壁ではない。傷付けずに近付くための距離である",
    ],
    facts: [
      { dt: "NAME", dd: "ルナ・アレイン" },
      { dt: "AGE", dd: "30歳" },
      { dt: "GENDER", dd: "女性" },
      { dt: "NATIONALITY", dd: "フランス" },
      { dt: "HEIGHT", dd: "178.4cm" },
      { dt: "WEIGHT", dd: "64.8kg" },
    ],
    rider: {
      img: "/rider-realm-moon.jpeg",
      pos: "50% 10%",
      system: "レルムズドライバー × ムーンコア",
      name: "レルム",
      sub: "ムーンフォーム",
      calls: ["REALMS!", "MOON!", "Rollout!", "SYNCHRONIZE! REALMS SYSTEM!", "MOON!"],
      quote: "月は太陽の光を借りる。けれど、どこへ返すかまでは太陽に決めさせぬ",
      stats: [
        { dt: "HEIGHT", dd: "216.4cm" },
        { dt: "WEIGHT", dd: "79.2kg" },
        { dt: "PUNCH", dd: "96.4t" },
        { dt: "KICK", dd: "176.8t" },
        { dt: "JUMP", dd: "488.8m" },
        { dt: "100m", dd: "0.09sec" },
      ],
      abilities: [
        {
          name: "LUNAR",
          body: "回転運動へ補正を加える。盾を正面へ残したまま側面へ回り込み、視線を一方向へ固定して死角を作るなど、相手の防御姿勢そのものを弱点へ変換する。",
        },
      ],
      arsenal: [
        {
          name: "アストラルエッジ",
          body: "テラと共用するライズコア二基対応の剣銃複合武装。斬撃と量子射撃を同一動作体系として繋ぐ。",
        },
      ],
      finishers: [
        {
          name: "ムーンモディフィカーレ",
          body: "対象の移動、回避、反撃を一つの周回軌道として演算し、ムーンフォームへ最接近する近地点で放つライダーキック。",
        },
      ],
    },
    sections: RELATED_SECTIONS.luna,
  },
];

export function RelatedPage({ id }: { id: "terra" | "luna" }) {
  useWorldMode();
  const person = RELATED.find((p) => p.id === id) ?? RELATED[0];
  return (
    <main
      className="manager-page related-character-page dg-focus-scope"
      data-plate={plateTone(person.image)}
      style={{
        ...plateStyle(person.image),
        ["--manager-accent" as string]: person.accent,
        ["--manager-accent-soft" as string]: person.accent,
        ["--future-hud-primary" as string]: person.accent,
      }}
    >
      <div className="manager-ambient" aria-hidden="true">
        <div className="manager-grid" />
        <div className="manager-glow" />
      </div>
      {/* A file shows no file line in its top bar (2026-10-23, the dossier
          sheets); the label names the brand link's way back. */}
      <DossierTopbar
        fileLabel={`${person.name}の資料`}
        returnHash="manager-archive-other"
        returnLabel="その他の人物一覧へ戻る"
      />
      <i className="dg-rail" aria-hidden="true" />
      <section className="manager-hero" id="dossier-profile">
        <div className="manager-portrait-column">
          <div className="manager-portrait-frame">
            <img
              src={person.image}
              {...dossierImage(person.image)}
              alt={`${person.name}。${person.portraitDescription}`}
              width={person.imageWidth}
              height={person.imageHeight}
              style={{ objectPosition: person.pos, objectFit: "cover" }}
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
              {person.code}
            </span>
            <h1 id="main" tabIndex={-1} data-skip-native-target="">
              <span
                className="manager-display-name"
                style={{ ["--name-len" as string]: [...person.name].length }}
              >
                <NameText value={person.name} />
              </span>
            </h1>
            <p className="manager-title"># {person.title}</p>
          </header>
          <div className="manager-quotes">
            {person.quotes.map((q) => (
              <Quote key={q} text={q} />
            ))}
          </div>
          <dl className="manager-facts">
            {person.facts.map((f) => (
              <div key={f.dt}>
                <dt>{f.dt}</dt>
                <dd>
                  <NameText value={f.dd} seams />
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </section>
      <DossierReader name={person.name} forms />
      <section
        className="manager-dossier"
        id="dossier-index"
        aria-label={`${person.name}の人物資料`}
      >
        <DossierContents sections={person.sections} />
        <div className="manager-sections">
          {person.sections.map((s) => (
            <article
              className="manager-copy-section dg-reveal"
              id={`character-section-${s.no}`}
              aria-labelledby={`character-section-title-${s.no}`}
              tabIndex={-1}
              key={s.no}
            >
              <div className="manager-copy-heading">
                <span>{s.no}</span>
                <p>{s.kicker}</p>
                <h2 id={`character-section-title-${s.no}`}>
                  <PhrasedText text={s.title} />
                </h2>
              </div>
              <div className="manager-copy-body">
                {s.body.map((p) => (
                  <p key={p.slice(0, 24)}>{p}</p>
                ))}
              </div>
              <CharacterChapterTools
                sections={person.sections}
                currentNo={s.no}
                continuation={{
                  href: "#form-records",
                  title: `${person.rider.name} ${person.rider.sub}`,
                }}
              />
            </article>
          ))}
        </div>
        <CharacterRelatedRecords
          records={RELATED.filter((related) => related.id !== person.id).map((related) => ({
            to: `/characters/${related.id}`,
            assets: [related.image],
            title: related.name,
            context: related.title,
          }))}
        />
      </section>
      <div id="form-records">
        <FormPickup rider={person.rider} />
      </div>
      <FileEnd door={{ src: person.rider.img }}>
        <DossierNav items={RELATED_NAV} currentHref={`/characters/${person.id}`} />
      </FileEnd>
      <PagePeak />
    </main>
  );
}
