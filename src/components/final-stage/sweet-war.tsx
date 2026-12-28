import { useLayoutEffect, useRef, useState } from "react";
import { RotateCcw } from "lucide-react";
import { playSweetWarEntrance, watchSweetWarMotion } from "./sweet-war-entrance";
import { GuardedLink } from "@/components/load-gate";
import { SideMenuLayer, SideMenuTrigger } from "@/components/world/world-chrome";
import { useWorldMode } from "@/components/world/use-world-mode";
import { WORLD_ENTER_ASSETS } from "@/lib/asset-loader";
import {
  SWEET_WAR_LOGO,
  SWEET_WAR_SIZES,
  SWEET_WAR_SRCSET,
  SWEET_WAR_STATUS,
  SWEET_WAR_TITLE,
} from "@/lib/sweet-war";

// Both corners share the same etched contour. The two colourways follow
// the red and blue ends of the owner's logo, without painting over the print.
function LightTrails() {
  return (
    <svg className="sw-trails" aria-hidden="true" viewBox="0 0 1600 950" preserveAspectRatio="none">
      <defs>
        <linearGradient id="sw-gold" x1="0" x2="1" y1="0" y2=".3">
          <stop stopColor="#975314" />
          <stop offset=".17" stopColor="#ffd587" />
          <stop offset=".29" stopColor="#fff7cb" />
          <stop offset=".43" stopColor="#c07e2f" />
          <stop offset="1" stopColor="#4a2015" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="sw-ruby" x1="0" x2=".94" y1="0" y2=".54">
          <stop stopColor="#47051a" />
          <stop offset=".1" stopColor="#f0094b" />
          <stop offset=".18" stopColor="#ff98ac" />
          <stop offset=".25" stopColor="#ff3158" />
          <stop offset=".52" stopColor="#741021" />
          <stop offset="1" stopColor="#170007" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="sw-sapphire" x1="0" x2=".94" y1="0" y2=".54">
          <stop stopColor="#1a0a58" />
          <stop offset=".1" stopColor="#2449ff" />
          <stop offset=".18" stopColor="#72dfff" />
          <stop offset=".25" stopColor="#5363ff" />
          <stop offset=".52" stopColor="#7411aa" />
          <stop offset="1" stopColor="#170121" stopOpacity="0" />
        </linearGradient>
        <g id="sw-engraving">
          <path d="M-88 532 Q 182 943 1008 1001 Q 116 979 -88 532" opacity=".38" />
          <path d="M-65 544 Q 205 938 985 987 Q 179 955 -65 544" />
          <path d="M-34 634 Q 240 965 1140 978 Q 260 970 -34 634" fill="url(#sw-gold)" />
          <path d="M-38 676 Q 180 946 890 986 Q 237 958 -38 676" opacity=".42" />
          <g fill="none" stroke="url(#sw-gold)">
            <path d="M-60 486 Q 199 932 962 982" strokeWidth="1.6" />
            <path d="M-45 650 Q 227 964 850 975" strokeWidth="2" />
            <path d="M-62 573 Q 176 936 868 981" strokeWidth="9" strokeDasharray="1 14" />
            <path d="M-26 536 Q 231 953 940 973" opacity=".48" />
          </g>
          <path d="M-36 494 Q 284 970 943 979" stroke="currentColor" strokeWidth="2" fill="none" className="sw-tracer" />
        </g>
      </defs>
      <use href="#sw-engraving" className="sw-ruby" fill="url(#sw-ruby)" />
      <use href="#sw-engraving" className="sw-sapphire" fill="url(#sw-sapphire)" transform="rotate(180 800 475)" />
    </svg>
  );
}

export function SweetWar() {
  useWorldMode();
  const [menuOpen, setMenuOpen] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const stage = useRef<HTMLElement>(null);
  const [replay, setReplay] = useState(0);
  const [canPlay, setCanPlay] = useState(false);
  useLayoutEffect(() => watchSweetWarMotion(setCanPlay), []);
  useLayoutEffect(() => {
    if (stage.current && !unavailable) return playSweetWarEntrance(stage.current);
  }, [replay, unavailable]);

  return (
    <main id="top" className="sw-page dg-focus-scope">
      <header className="sw-header">
        <GuardedLink
          className="sw-home dg-focus"
          to="/world"
          hash="top"
          assets={WORLD_ENTER_ASSETS}
          aria-label="ディセプションワールドへ戻る"
        >
          <svg width="28" height="16" viewBox="0 0 28 16" fill="none" aria-hidden="true">
            <path d="M27 8H2l7-7M2 8l7 7" stroke="currentColor" strokeWidth="1.5" />
          </svg>
          DECEPTION WORLD
        </GuardedLink>
        <SideMenuTrigger
          className="sw-menu dg-control dg-focus"
          open={menuOpen}
          onOpenChange={setMenuOpen}
        />
      </header>
      <SideMenuLayer context="final-stage" sweetWar open={menuOpen} onOpenChange={setMenuOpen} />
      <section ref={stage} className="sw-stage" data-sw-intro="waiting" aria-labelledby="fst-title">
        <LightTrails />
        <div className="sw-print">
          <h1 id="fst-title" aria-label={SWEET_WAR_TITLE} tabIndex={-1} data-skip-native-target="" data-discussion-ignore="">
            {unavailable ? (
              <span className="sw-fallback">{SWEET_WAR_TITLE}</span>
            ) : (
              <button
                type="button"
                className="sw-replay"
                disabled={!canPlay}
                aria-label="ロゴの登場演出をもう一度再生"
                onClick={() => setReplay((take) => take + 1)}
              >
                <img
                  src={SWEET_WAR_LOGO}
                  srcSet={SWEET_WAR_SRCSET}
                  sizes={SWEET_WAR_SIZES}
                  alt={SWEET_WAR_TITLE}
                  width={1536}
                  height={1024}
                  fetchPriority="high"
                  onError={() => setUnavailable(true)}
                />
                <RotateCcw className="sw-replay-mark" aria-hidden="true" />
              </button>
            )}
            <canvas className="sw-ink" aria-hidden="true" />
          </h1>
          <p key={replay} className="sw-status">{SWEET_WAR_STATUS}</p>
        </div>
        <canvas className="sw-light" aria-hidden="true" />
      </section>
    </main>
  );
}
