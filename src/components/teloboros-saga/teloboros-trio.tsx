import { Fragment } from "react";
import { GuardedLink } from "@/components/load-gate";
import { TELOBOROS_TRIO, TELOBOROS_TRIO_LINE, TELOBOROS_TRIO_SIZE } from "@/lib/teloboros-artwork";

// The form is not the page's rider's alone (owner, 2026-12-04): the owner's
// sentence and the two pictures that came with it, after the chapter of the
// form's stages. Each picture is the way to its rider's file, and the rider's
// name is that link's label. This is not a chapter: the bar, the picker, the
// suit-up, the tables and the record are the page's rider's, as before.
//
// The sentence may wrap only after one of its three particles (U+3068,
// U+3082, U+306B); every character stays, in order.
const PARTICLES = String.fromCharCode(0x3068, 0x3082, 0x306b);
const LINE_PHRASES = TELOBOROS_TRIO_LINE.match(new RegExp(`[^${PARTICLES}]+[${PARTICLES}]?`, "g")) ?? [TELOBOROS_TRIO_LINE];
// A rider's name as the page sets names: the series over the name.
const SERIES = "仮面ライダー";

export function TeloborosTrio() {
  return (
    <section className="tb-trio" aria-labelledby="tb-trio-line">
      <div className="tb-trio__layout tb-inner">
        <p className="tb-trio__line" id="tb-trio-line">
          {LINE_PHRASES.map((phrase, index) => (
            <Fragment key={phrase}>
              {index > 0 && <wbr />}
              <span>{phrase}</span>
            </Fragment>
          ))}
        </p>
        <ul className="tb-trio__pair">
          {TELOBOROS_TRIO.map((rider) => (
            <li key={rider.id}>
              <GuardedLink to={rider.to} assets={[]} className="tb-trio__rider">
                <span className="tb-trio__art">
                  <img
                    src={rider.portrait}
                    srcSet={rider.srcSet}
                    sizes="(max-width: 860px) 46vw, 300px"
                    width={TELOBOROS_TRIO_SIZE.width}
                    height={TELOBOROS_TRIO_SIZE.height}
                    alt={rider.alt}
                    loading="lazy"
                    decoding="async"
                  />
                </span>
                <span className="tb-trio__name">
                  <span>{SERIES}</span>
                  <b>
                    {rider.name.slice(SERIES.length)} <i aria-hidden="true">↗</i>
                  </b>
                </span>
              </GuardedLink>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
