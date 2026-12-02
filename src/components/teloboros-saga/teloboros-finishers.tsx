import type { CSSProperties } from "react";

const network = [
  [18, 29],
  [31, 60],
  [47, 17],
  [57, 51],
  [70, 22],
  [77, 64],
  [91, 42],
] as const;
const edges = [
  [0, 1],
  [0, 2],
  [1, 3],
  [2, 3],
  [2, 4],
  [3, 4],
  [3, 5],
  [4, 6],
  [5, 6],
] as const;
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

function BitDiagram({ speed }: { speed: boolean }) {
  return (
    <div className={"tb-diagram" + (speed ? " tb-lineup" : "")} aria-hidden="true">
      <div className="tb-diagram-field">
        {speed ? (
          <>
            <i className="tb-beam" style={connection([8, 69], [94, 31])} />
            {rings.map(([x, y], idx) => (
              <i
                key={x}
                className="tb-accelerator"
                style={{ left: x + "%", top: y + "%", "--ring-index": idx } as CSSProperties}
              />
            ))}
          </>
        ) : (
          <>
            {edges.map(([a, b]) => (
              <i
                className="tb-signal"
                key={a + "-" + b}
                style={connection(network[a], network[b])}
              />
            ))}
            {network.map(([x, y], idx) => (
              <img
                className="tb-bit"
                key={x}
                src="/teloboros-saga/bit.webp"
                alt=""
                loading="lazy"
                width="70"
                height="70"
                style={{ left: x + "%", top: y + "%", "--ring-index": idx } as CSSProperties}
              />
            ))}
          </>
        )}
        <i className="tb-escape-line" />
      </div>
    </div>
  );
}

export function TeloborosFinishers() {
  return (
    <section className="tb-finishers" id="finishers" aria-labelledby="tb-finishers-title">
      <div className="tb-inner">
        <h2 id="tb-finishers-title">必殺技</h2>
        <fieldset className="tb-maneuver">
          <legend className="tb-sr-only">必殺技の展開図を選ぶ</legend>
          <input type="radio" name="tb-finisher" id="tb-finale" defaultChecked />
          <label htmlFor="tb-finale">テロボロス・フィナーレ</label>
          <input type="radio" name="tb-finisher" id="tb-speed" />
          <label htmlFor="tb-speed">ファイナルスピード</label>
          <figure className="tb-tactic tb-finale-scene">
            <BitDiagram speed={false} />
            <figcaption>
              <strong>広域に分散した敵性作用をまとめて終わらせる。</strong>
              <span>
                各地のビットがすべての接続先へ一斉に『終焉』を作用させる。救出のために維持している『ヴィンクルム』の避難経路は対象から厳密に除外される。
              </span>
            </figcaption>
          </figure>
          <figure className="tb-tactic tb-speed-scene">
            <BitDiagram speed />
            <figcaption>
              <strong>相手の防御や回避が完了するよりも圧倒的に速く蹴りを届ける。</strong>
              <span>
                全ビットが進行方向へ超高速先行し、敵へ至る空間に複数の光輪を一列に形成する。サーガはそこを連続通過するたびに多段加速して相手との距離を一瞬でゼロにする。
              </span>
            </figcaption>
          </figure>
        </fieldset>
      </div>
    </section>
  );
}
