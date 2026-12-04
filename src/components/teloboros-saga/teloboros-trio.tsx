import { Fragment } from "react";
import { GuardedLink } from "@/components/load-gate";
import { TELOBOROS_TRIO, TELOBOROS_TRIO_ID, TELOBOROS_TRIO_LINE, TELOBOROS_TRIO_SIZE } from "@/lib/teloboros-artwork";

// The form is not the page's rider's alone (owner, 2026-12-04): the owner's
// sentence and the two pictures that came with it, after the chapter of the
// form's stages. Each picture is the way to its rider's file, and the rider's
// name is that link's label. This is not a chapter: the bar, the picker, the
// suit-up, the tables and the record are the page's rider's, as before. The
// block has an anchor of its own, for the card on each of the two files.
//
// The sentence may wrap only after one of its three particles (U+3068,
// U+3082, U+306B), and first at its hinge, the "too" (U+3082): each half
// stays whole while it fits. Every character stays, in order.
const [AND, TOO, INTO] = [0x3068, 0x3082, 0x306b].map((code) => String.fromCharCode(code));
const HINGE = TELOBOROS_TRIO_LINE.indexOf(TOO) + 1;
const phrases = (text: string) => text.match(new RegExp(`[^${AND}${INTO}]+[${AND}${INTO}]?`, "g")) ?? [text];
const LINE_HALVES = [TELOBOROS_TRIO_LINE.slice(0, HINGE), TELOBOROS_TRIO_LINE.slice(HINGE)].filter(Boolean).map(phrases);
// A rider's name as the page sets names: the series over the name.
const SERIES = "仮面ライダー";

export function TeloborosTrio() {
  return (
    <section className="tb-trio" id={TELOBOROS_TRIO_ID} aria-labelledby="tb-trio-line">
      <div className="tb-trio__layout tb-inner">
        <p className="tb-trio__line" id="tb-trio-line">
          {LINE_HALVES.map((half, at) => (
            <Fragment key={half[0]}>
              {at > 0 && <wbr />}
              <span>
                {half.map((phrase, index) => (
                  <Fragment key={phrase}>
                    {index > 0 && <wbr />}
                    <span>{phrase}</span>
                  </Fragment>
                ))}
              </span>
            </Fragment>
          ))}
        </p>
        {/* The page's tilted disk behind the two pictures. Decoration. */}
        <div className="tb-trio__stage">
          <i className="tb-trio__disk" aria-hidden="true" />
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
      </div>
    </section>
  );
}
