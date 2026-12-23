import type { CSSProperties } from "react";
import type { TeloborosForm } from "@/lib/teloboros-artwork";
import { QuasarLimb } from "./teloboros-quasar";

const rings = [
  [21, 63],
  [37, 56],
  [53, 49],
  [69, 42],
  [85, 35],
] as const;

// The drawing is 250 × 100 units. A line joins the same coordinates at any width.
function connection(a: readonly number[], b: readonly number[]): CSSProperties {
  const dx = (b[0] - a[0]) * 2.5;
  const dy = b[1] - a[1];
  return {
    left: a[0] + "%",
    top: a[1] + "%",
    width: Math.hypot(dx, dy) / 2.5 + "%",
    transform: "rotate(" + Math.atan2(dy, dx) + "rad)",
  };
}

// 水色と深紅の二重螺旋の軌跡: two strands wound round the thrust axis, wider toward the far end.
const AXIS = [[8 * 2.5, 69], [94 * 2.5, 31]] as const;
function strand(sign: 1 | -1) {
  const [[x0, y0], [x1, y1]] = AXIS;
  const length = Math.hypot(x1 - x0, y1 - y0);
  const nx = -(y1 - y0) / length, ny = (x1 - x0) / length;
  let path = "";
  for (let step = 0; step <= 160; step++) {
    const t = step / 160;
    const swing = sign * Math.sin(t * Math.PI * 13) * (1.2 + t * 4.6);
    path += `${step ? "L" : "M"}${(x0 + (x1 - x0) * t + nx * swing).toFixed(2)} ${(y0 + (y1 - y0) * t + ny * swing).toFixed(2)}`;
  }
  return path;
}
const STRANDS = [strand(1), strand(-1)] as const;

// The two forms, whole and cut out: the page's end shows the same large files.
const FIGURE = {
  max: {
    src: "/teloboros-saga/armor.webp?v=20261205",
    srcSet: "/teloboros-saga/armor-small.webp?v=20261205 480w, /teloboros-saga/armor.webp?v=20261205 1024w",
  },
  ultra: {
    src: "/teloboros-saga/ultra-armor.webp",
    srcSet: "/teloboros-saga/ultra-armor-small.webp 480w, /teloboros-saga/ultra-armor.webp 1024w",
  },
} as const satisfies Record<TeloborosForm, { src: string; srcSet: string }>;

function BitDiagram({ form }: { form: TeloborosForm }) {
  return (
    <div className="tb-diagram tb-lineup" aria-hidden="true">
      {/* The climax: the chosen form stands whole where the ring line ends, the
          impact's light behind it and nothing in front of it. Static; only the
          light breathes with the sweep. */}
      <i className="tb-final-impact" />
      <div className="tb-diagram-field">
        <svg className="tb-helix" viewBox="0 0 250 100" preserveAspectRatio="none" focusable="false">
          <defs>
            <linearGradient id="tb-helix-water" gradientUnits="userSpaceOnUse" x1="20" y1="0" x2="235" y2="0">
              <stop offset="0" stopColor="#6fcff2" stopOpacity="0" />
              <stop offset=".18" stopColor="#6fcff2" />
              <stop offset="1" stopColor="#dff6ff" />
            </linearGradient>
            <linearGradient id="tb-helix-crimson" gradientUnits="userSpaceOnUse" x1="20" y1="0" x2="235" y2="0">
              <stop offset="0" stopColor="#e03a66" stopOpacity="0" />
              <stop offset=".18" stopColor="#e03a66" />
              <stop offset="1" stopColor="#ff7f9c" />
            </linearGradient>
          </defs>
          <path d={STRANDS[0]} stroke="url(#tb-helix-water)" />
          <path d={STRANDS[1]} stroke="url(#tb-helix-crimson)" />
        </svg>
        <i className="tb-beam" style={connection([8, 69], [94, 31])}><i className="tb-runner" /></i>
        {rings.map(([x, y], idx) => (
          <i
            key={x}
            className="tb-accelerator"
            style={{ left: x + "%", top: y + "%", "--ring-index": idx } as CSSProperties}
          />
        ))}
      </div>
      <img className="tb-final-figure" {...FIGURE[form]} sizes="(min-width: 600px) 512px, 88vw" width={1024} height={1536} alt="" loading="lazy" decoding="async" />
    </div>
  );
}

export function TeloborosFinishers({ form }: { form: TeloborosForm }) {
  return (
    <section className="tb-finishers" id="finishers" data-form={form} aria-labelledby="tb-finishers-title">
      <QuasarLimb dip="down" tone="line" />
      <div className="tb-inner">
        <h2 id="tb-finishers-title">必殺技</h2>
        {/* 2026-12-03: the owner's record keeps one finisher, ⬛︎ファイナルスピード. */}
        <div className="tb-maneuver">
          <h3 className="tb-maneuver-name">ファイナルスピード</h3>
          <figure className="tb-tactic tb-speed-scene">
            <div className="tb-diagram-wrap">
              <BitDiagram form={form} />
              <ul className="tb-diagram-legend" aria-label="戦術図の凡例">
                <li>
                  <i className="tb-legend-dot tb-legend-dot--ring" aria-hidden="true" />
                  光輪加速器 ×5
                </li>
                <li>
                  <i className="tb-legend-dot tb-legend-dot--helix" aria-hidden="true" />
                  水色×深紅の二重螺旋軌跡
                </li>
                <li>
                  <i className="tb-legend-dot tb-legend-dot--beam" aria-hidden="true" />
                  直列多段加速突進軸
                </li>
              </ul>
            </div>
            <figcaption>
              {/* <wbr> marks the phrases: WebKit has no word-break: auto-phrase and
                  broke inside 完了 and 加速. The text itself is unchanged. */}
              <strong>相手の<wbr />防御や<wbr />回避が<wbr />完了するよりも<wbr />圧倒的に<wbr />速く<wbr />蹴りを<wbr /><span className="tb-keep">届ける。</span></strong>
              <span>
                全ビットが<wbr />進行方向へ<wbr />超高速先行し、<wbr />敵へ至る<wbr />空間に<wbr />複数の<wbr />光輪を<wbr />一列に<wbr /><span className="tb-keep">形成する。</span><wbr />サーガは<wbr />そこを<wbr />連続通過する<wbr />たびに<wbr />多段加速して<wbr />相手との<wbr />距離を<wbr />一瞬で<wbr /><span className="tb-keep">ゼロにする。</span>
              </span>
            </figcaption>
          </figure>
        </div>
      </div>
    </section>
  );
}
