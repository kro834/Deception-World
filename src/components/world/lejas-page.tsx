import { useEffect, useRef, useState } from "react";
import { useWorldMode } from "./use-world-mode";
import { DossierNav, NameText, RIKUEI_NAV } from "./dossier-nav";
import { FileEnd } from "./file-end";
import { FormPickup } from "./manager-stub";
import { DossierTopbar } from "./world-chrome";
import { DossierContents, DossierReader, PhrasedText, Quote } from "./dossier-reader";
import { CharacterChapterTools } from "./character-reading-tools";
import { PagePeak } from "@/components/peak/page-peak";
import { plateStyle } from "@/lib/print-plates";

// The close-up is a straight cut between two stacked layers. The layer at
// rest under opacity 0 is never painted, so it is not decoded: cutting to it
// showed the plate's empty ground for a frame. Each cut now waits for the
// layer it lands on to decode (about 12 ms on a phone), and commits anyway if
// that takes longer, as on a slow first fetch.
const CUT_DECODE_LIMIT_MS = 200;

const LEJAS_SECTIONS = [
  { no: "01", kicker: "盤面と勝敗の管轄", title: "世界を、勝負の盤面へ。" },
  { no: "02", kicker: "人物と情報の提示", title: "正しい情報だけで、相手自身に間違わせる。" },
  { no: "03", kicker: "戦い方", title: "逃走も必殺技も、使い切らせる。" },
] as const;

export function LejasPage() {
  useWorldMode();
  const [closeUp, setCloseUp] = useState(false);
  const wideRef = useRef<HTMLImageElement>(null);
  const faceRef = useRef<HTMLImageElement>(null);
  const cutRun = useRef(0);
  const cutTimer = useRef<number | null>(null);

  useEffect(
    () => () => {
      cutRun.current += 1;
      if (cutTimer.current !== null) window.clearTimeout(cutTimer.current);
    },
    [],
  );

  const cut = () => {
    const next = !closeUp;
    const layer = next ? faceRef.current : wideRef.current;
    const run = ++cutRun.current;
    if (cutTimer.current !== null) window.clearTimeout(cutTimer.current);
    cutTimer.current = null;
    let committed = false;
    const commit = () => {
      if (committed || cutRun.current !== run) return;
      committed = true;
      if (cutTimer.current !== null) window.clearTimeout(cutTimer.current);
      cutTimer.current = null;
      setCloseUp(next);
    };
    if (!layer || typeof layer.decode !== "function") {
      commit();
      return;
    }
    // The face layer is lazy: a cut asks for it now if it is still waiting.
    if (layer.loading === "lazy") layer.loading = "eager";
    cutTimer.current = window.setTimeout(commit, CUT_DECODE_LIMIT_MS);
    layer.decode().then(commit, commit);
  };

  return (
    <main
      className="manager-page dg-focus-scope"
      id="top"
      data-plate="black"
      style={{
        ...plateStyle("/manager-lejas.jpeg"),
        ["--manager-accent" as string]: "#78b69b",
        ["--manager-accent-soft" as string]: "#d7ab51",
        ["--future-hud-primary" as string]: "#78b69b",
      }}
    >
      <div className="manager-ambient" aria-hidden="true">
        <div className="manager-grid" />
        <div className="manager-glow" />
      </div>
      {/* A file shows no file line in its top bar (2026-10-23, the dossier
          sheets); the label names the brand link's way back. */}
      <DossierTopbar
        fileLabel="レジャスの資料"
        returnHash="manager-archive"
        returnLabel="六詠一覧へ戻る"
      />

      <i className="dg-rail" aria-hidden="true" />

      <section className="manager-hero" id="dossier-profile">
        <div className="manager-portrait-column">
          <button
            type="button"
            className={closeUp ? "manager-portrait-frame is-closeup" : "manager-portrait-frame"}
            onClick={cut}
            aria-pressed={closeUp}
            aria-label={closeUp ? "全身ショットに戻す" : "顔アップを表示"}
          >
            <img
              ref={wideRef}
              className="lejas-wide"
              src="/manager-lejas.jpeg"
              srcSet="/manager-lejas.webp"
              sizes="(max-width: 760px) calc(100vw - 36px), (max-width: 1120px) 42vw, 520px"
              alt=""
              width={1122}
              height={1402}
              style={{ objectFit: "cover", objectPosition: "50% 8%" }}
              loading="eager"
              decoding="async"
              fetchPriority="high"
            />
            <img
              ref={faceRef}
              className="lejas-face"
              src="/manager-lejas-portrait.jpeg"
              srcSet="/manager-lejas-portrait.webp"
              sizes="(max-width: 760px) calc(100vw - 36px), (max-width: 1120px) 42vw, 520px"
              alt=""
              width={1500}
              height={1872}
              style={{ objectFit: "cover", objectPosition: "50% 8%" }}
              loading="lazy"
              decoding="async"
              fetchPriority="low"
            />
            <i className="dossier-arrive-scan" aria-hidden="true" />
            <span className="manager-portrait-shade" aria-hidden="true" />
            <i className="manager-scanline" aria-hidden="true" />
            {/* The other shot, small in the plate's corner: the picture says
                a press changes the shot (2026-10-23: no タップで… hint). The
                button keeps its name and its pressed state. */}
            <span className="lejas-shot-inset" aria-hidden="true">
              <img
                className="lejas-shot-face"
                src="/manager-lejas-portrait-thumb-480.webp"
                alt=""
                width={480}
                height={599}
                loading="lazy"
                decoding="async"
              />
              <img
                className="lejas-shot-wide"
                src="/manager-lejas-240.webp"
                alt=""
                width={240}
                height={300}
                loading="lazy"
                decoding="async"
              />
            </span>
          </button>
        </div>
        <div className="manager-introduction">
          <header className="dossier-identity">
            {/* The file's numeral in outline over the name, as on the end
                card (decorative). */}
            <span className="dossier-file-numeral" data-numerals="roman" aria-hidden="true">
              IV
            </span>
            <h1 id="main" tabIndex={-1} data-skip-native-target="">
              <span className="manager-display-name">レジャス</span>
            </h1>
            <p className="manager-title"># 真実だけで破滅を組み上げる盤面の管理人</p>
          </header>
          <div className="manager-quotes" aria-label="レジャスの台詞">
            <Quote text="私は一度も嘘を吐いていない" />
            <Quote text="選んだのは君だ。私が並べた選択肢の中から" />
            <Quote text="希望は本物だったよ。君の望んだ結末へ続いていなかっただけで" />
          </div>
          <dl className="manager-facts">
            <div>
              <dt>NAME</dt>
              <dd>
                <NameText value="レジャス" seams />
              </dd>
            </div>
            <div>
              <dt>AGE</dt>
              <dd>
                <NameText value="不明" seams />
              </dd>
            </div>
            <div>
              <dt>GENDER</dt>
              <dd>
                <NameText value="男性" seams />
              </dd>
            </div>
            <div>
              <dt>HEIGHT</dt>
              <dd>
                <NameText value="186.4cm" seams />
              </dd>
            </div>
            <div>
              <dt>WEIGHT</dt>
              <dd>
                <NameText value="76.4kg" seams />
              </dd>
            </div>
            <div>
              <dt>RANK</dt>
              <dd>
                <NameText value="六詠・第四位" seams />
              </dd>
            </div>
          </dl>
        </div>
      </section>

      <DossierReader name="レジャス" forms />
      <section className="manager-dossier" id="dossier-index" aria-label="レジャスの人物資料">
        <DossierContents sections={LEJAS_SECTIONS} />
        <div className="manager-sections">
          <article
            className="manager-copy-section dg-reveal"
            id="character-section-01"
            aria-labelledby="character-section-title-01"
            tabIndex={-1}
          >
            <div className="manager-copy-heading">
              <span>01</span>
              <p>盤面と勝敗の管轄</p>
              <h2 id="character-section-title-01">
                <PhrasedText text="世界を、勝負の盤面へ。" />
              </h2>
            </div>
            <div className="manager-copy-body">
              <p>
                『盤面』『役割』『選択肢』『勝敗条件』を管轄する六詠第四位の管理人。一位とレックスには明確な隔たりがあるが、残る四名の中では戦闘能力、管理権限、策略の全てにおいて最強であり、同時に最も悪趣味とされる。
              </p>
              <p>
                意志や感情の直接操作、命令、虚偽の提示を使わず、真実の一部だけを適切な順序で見せる。選択可能な行動を配置し、相手自身に望ましい一手を選ばせる。
              </p>
            </div>
            <CharacterChapterTools
              sections={LEJAS_SECTIONS}
              currentNo="01"
              continuation={{ href: "#form-records", title: "変身記録" }}
            />
          </article>
          <article
            className="manager-copy-section dg-reveal"
            id="character-section-02"
            aria-labelledby="character-section-title-02"
            tabIndex={-1}
          >
            <div className="manager-copy-heading">
              <span>02</span>
              <p>人物と情報の提示</p>
              <h2 id="character-section-title-02">
                <PhrasedText text="正しい情報だけで、相手自身に間違わせる。" />
              </h2>
            </div>
            <div className="manager-copy-body">
              <p>
                常に穏やかで、冗談を交えて話す紳士的な人物。侮辱されても笑顔を崩さず、明確な嘘をほとんど口にしない。情報の順番、主語、前提、時系列を調整し、正しい情報だけを受け取った相手が自分の思考で誤るよう導く。
              </p>
            </div>
            <CharacterChapterTools
              sections={LEJAS_SECTIONS}
              currentNo="02"
              continuation={{ href: "#form-records", title: "変身記録" }}
            />
          </article>
          <article
            className="manager-copy-section dg-reveal"
            id="character-section-03"
            aria-labelledby="character-section-title-03"
            tabIndex={-1}
          >
            <div className="manager-copy-heading">
              <span>03</span>
              <p>戦い方</p>
              <h2 id="character-section-title-03">
                <PhrasedText text="逃走も必殺技も、使い切らせる。" />
              </h2>
            </div>
            <div className="manager-copy-body">
              <p>
                策略に加えて純粋な戦闘力も数多の管理人の中で頭一つ以上抜け、シュザに肉薄する。相手がどの攻撃を選ぶかを観察し、局所的な攻防では敗北しているように見せながら、逃走経路、必殺技、連携を順番に使わせて、戦闘全体の選択肢を奪っていく。
              </p>
            </div>
            <CharacterChapterTools
              sections={LEJAS_SECTIONS}
              currentNo="03"
              continuation={{ href: "#form-records", title: "変身記録" }}
            />
          </article>
        </div>
      </section>

      <div id="form-records">
        <FormPickup
          rider={{
            img: "/manager-lejas-rider.jpeg",
            pos: "50% 8%",
            system: "ゲーマドライバー × グランドマスターガシャット／ゲームマスターガシャット",
            name: "ファルス",
            calls: [
              "GAME MASTER SYSTEM!",
              "ガシャット!",
              "ガッチャーン!",
              "レベルアップ!!",
              "TRUE! FALSE! CHECKMATE!",
              "KAMEN RIDER FALS!",
            ],
            quote: "選んだのは君だ。私が並べた選択肢の中から",
            stats: [
              { dt: "HEIGHT", dd: "214.4cm" },
              { dt: "WEIGHT", dd: "104.4kg" },
              { dt: "PUNCH", dd: "244.4t" },
              { dt: "KICK", dd: "444.4t" },
              { dt: "JUMP", dd: "1444.4m" },
              { dt: "100m", dd: "0.0014sec" },
            ],
            abilities: [
              {
                name: "FALSE BOARD",
                body: "異なる目的を持つ二名以上がいる時だけ盤面を成立させ、人物、武器、建造物、能力、関係性までを駒や地形として登録する。",
              },
              {
                name: "RULE INSTALL",
                body: "敵味方と自身へ適用されるルールを最大四つ設定する。完全に解読した者はそのルールを逆用できる。",
              },
              {
                name: "ROLE ASSIGN",
                body: "現実の能力、立場、関係性を基に、キング、クイーン、ルーク、ビショップ、ナイト、ポーンなどの役割を与える。",
              },
              {
                name: "TRUE DISPLAY",
                body: "虚偽を含まない盤面情報を提示する一方、順番、範囲、主語、時間軸を選び、その先に生じる別の結果を伏せる。",
              },
              {
                name: "SAVE / RETRY",
                body: "配置、損傷、能力使用状況を一度だけ保存・復元する。全員の記憶は維持される。",
              },
              {
                name: "CHECKMATE PROCESS",
                body: "重要な選択を四手記録し、勝利へ至る合法手を閉鎖する。",
              },
            ],
            arsenal: [
              {
                name: "ノー・リーガムーブ",
                body: "対象の合法手を斬る大剣。直前に選んだ回避、防御、反撃、能力発動を一時的に再使用不能とする。",
              },
              {
                name: "チェックメイト・バスティオン",
                body: "受けた攻撃を一手として記録し、同系統の攻撃を自動減衰する盾。",
              },
            ],
            finishers: [
              {
                name: "FALS CRITICAL STRIKE",
                body: "白黒区画を跳躍して連続蹴撃を放ち、最も損害の大きい一撃だけを現実へ確定する。",
              },
              {
                name: "CHECKMATE CRITICAL END",
                body: "盤面を一枚の白黒区画へ圧縮し、一点へ収束したライダーキックで終局へ導く。",
              },
            ],
          }}
        />
      </div>
      <FileEnd door={{ src: "/manager-lejas-rider.jpeg" }}>
        <DossierNav items={RIKUEI_NAV} currentHref="/managers/lejas" />
      </FileEnd>
      <PagePeak />
    </main>
  );
}
