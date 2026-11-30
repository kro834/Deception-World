import { useEffect, useRef, useState, type ReactNode } from "react";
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

  const toggleRef = useRef<HTMLButtonElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [current, setCurrent] = useState("");
  const navId = "saga-reading-chapters";

  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const readCurrent = () => {
      setCurrent(
        nav.querySelector<HTMLElement>('[aria-current="location"]')?.textContent?.trim() ?? "",
      );
    };
    const observer = new MutationObserver(readCurrent);
    observer.observe(nav, { subtree: true, attributes: true, attributeFilter: ["aria-current"] });
    readCurrent();
    return () => observer.disconnect();
  }, [site]);

  useEffect(() => {
    if (!expanded) return;
    const compact = window.matchMedia("(max-width: 1099.98px)");
    const outside = (event: PointerEvent) => {
      const target = event.target;
      if (
        target instanceof Node &&
        !navRef.current?.contains(target) &&
        !toggleRef.current?.contains(target)
      )
        setExpanded(false);
    };
    const close = () => setExpanded(false);
    document.addEventListener("pointerdown", outside);
    window.addEventListener("hashchange", close);
    compact.addEventListener("change", close);
    return () => {
      document.removeEventListener("pointerdown", outside);
      window.removeEventListener("hashchange", close);
      compact.removeEventListener("change", close);
    };
  }, [expanded]);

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
    <header
      className="rxs-local-nav"
      ref={headerRef}
      data-chapters-open={expanded}
      onKeyDown={(event) => {
        if (expanded && event.key === "Escape") {
          event.stopPropagation();
          setExpanded(false);
          toggleRef.current?.focus();
        }
      }}
      onBlur={(event) => {
        if (
          expanded &&
          event.relatedTarget &&
          !navRef.current?.contains(event.relatedTarget) &&
          event.relatedTarget !== toggleRef.current
        )
          setExpanded(false);
      }}
    >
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
        <button
          type="button"
          className="saga-chapter-toggle"
          ref={toggleRef}
          aria-controls={navId}
          aria-expanded={expanded}
          aria-label={current ? current + "、章を選ぶ" : "章を選ぶ"}
          onClick={(event) => {
            event.currentTarget.focus({ preventScroll: true });
            setExpanded(!expanded);
          }}
        >
          {current || "目次"}
        </button>
        <nav
          id={navId}
          ref={navRef}
          onClick={(event) => {
            const link = event.target instanceof Element ? event.target.closest("a") : null;
            if (
              !expanded ||
              !link ||
              event.metaKey ||
              event.ctrlKey ||
              event.altKey ||
              event.shiftKey
            )
              return;
            setExpanded(false);
            const section = document.getElementById(link.hash.slice(1));
            const heading = section?.querySelector<HTMLElement>("h2") ?? section;
            if (heading) {
              if (!heading.hasAttribute("tabindex")) heading.tabIndex = -1;
              // Let the native fragment jump land before giving the heading focus.
              window.requestAnimationFrame(() => heading.focus({ preventScroll: true }));
            }
          }}
          aria-label={SPECIAL_SITE_TITLES[site] + " ページ内ナビゲーション"}
        >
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
