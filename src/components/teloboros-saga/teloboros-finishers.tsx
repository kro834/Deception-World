import type { CSSProperties } from "react";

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

function BitDiagram() {
  return (
    <div className="tb-diagram tb-lineup" aria-hidden="true">
      <div className="tb-diagram-field">
        <i className="tb-beam" style={connection([8, 69], [94, 31])} />
        {rings.map(([x, y], idx) => (
          <i
            key={x}
            className="tb-accelerator"
            style={{ left: x + "%", top: y + "%", "--ring-index": idx } as CSSProperties}
          />
        ))}
      </div>
    </div>
  );
}

export function TeloborosFinishers() {
  return (
    <section className="tb-finishers" id="finishers" aria-labelledby="tb-finishers-title">
      <div className="tb-inner">
        <h2 id="tb-finishers-title">必殺技</h2>
        {/* 2026-12-03: the owner's record keeps one finisher, ⬛︎ファイナルスピード. */}
        <div className="tb-maneuver">
          <h3 className="tb-maneuver-name">ファイナルスピード</h3>
          <figure className="tb-tactic tb-speed-scene">
            <BitDiagram />
            <figcaption>
              <strong>相手の防御や回避が完了するよりも圧倒的に速く蹴りを届ける。</strong>
              <span>
                全ビットが進行方向へ超高速先行し、敵へ至る空間に複数の光輪を一列に形成する。サーガはそこを連続通過するたびに多段加速して相手との距離を一瞬でゼロにする。
              </span>
            </figcaption>
          </figure>
        </div>
      </div>
    </section>
  );
}
