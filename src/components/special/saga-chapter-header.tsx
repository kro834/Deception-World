import { useEffect, useRef, type ReactNode } from "react";
import { GuardedLink } from "@/components/load-gate";
import { SideMenuTrigger } from "@/components/world/world-chrome";
import { WORLD_ENTER_ASSETS } from "@/lib/asset-loader";
import { mountLocalNavCurrent } from "@/lib/local-nav-current";

import { sagaReadingChapters, type SagaReadingSite } from "@/lib/saga-reading-chapters";
import { SPECIAL_SITE_TITLES } from "@/lib/special-site-sections";

interface Props {
  site: SagaReadingSite;
  brand: ReactNode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function SagaChapterHeader({ site, brand, open, onOpenChange }: Props) {
  const headerRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const header = headerRef.current;
    const page = header?.closest("main");
    if (!header || !page) return;
    const dispose = mountLocalNavCurrent(header.querySelector("nav"));
    const sync = () => {
      const height = Math.ceil(header.getBoundingClientRect().height) + "px";
      if (page.style.getPropertyValue("--rxs-local-nav-reserve") !== height)
        page.style.setProperty("--rxs-local-nav-reserve", height);
    };
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(sync);
    observer?.observe(header);
    window.addEventListener("resize", sync);
    window.visualViewport?.addEventListener("resize", sync);
    document.fonts?.addEventListener("loadingdone", sync);
    sync();
    return () => {
      dispose();
      observer?.disconnect();
      window.removeEventListener("resize", sync);
      window.visualViewport?.removeEventListener("resize", sync);
      document.fonts?.removeEventListener("loadingdone", sync);
      page.style.removeProperty("--rxs-local-nav-reserve");
    };
  }, [site]);

  return (
    <header className="rxs-local-nav" ref={headerRef}>
      <div className="rxs-local-nav-inner">
        <GuardedLink
          className="rxs-brand"
          to="/world"
          hash="top"
          assets={WORLD_ENTER_ASSETS}
          aria-label="ディセプションワールドへ戻る"
        >
          {brand}
        </GuardedLink>
        <nav aria-label={SPECIAL_SITE_TITLES[site] + " ページ内ナビゲーション"}>
          {sagaReadingChapters(site).map(({ hash, number, label, through }) => (
            <a key={hash} href={`#${hash}`} data-local-nav-through={through} className="dg-control">
              <span aria-hidden="true">{number}</span> {label}
            </a>
          ))}
        </nav>
        <SideMenuTrigger className="rxs-menu-trigger" open={open} onOpenChange={onOpenChange} />
      </div>
    </header>
  );
}
