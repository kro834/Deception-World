import { useEffect, useRef, useState, type ReactNode } from "react";
import { GuardedLink, useLoadGate } from "@/components/load-gate";
import { SideMenuTrigger } from "@/components/world/world-chrome";
import { WORLD_ENTER_ASSETS } from "@/lib/asset-loader";
import { mountLocalNavCurrent } from "@/lib/local-nav-current";

import { sagaReadingChapters, type SagaReadingSite } from "@/lib/saga-reading-chapters";
import { SPECIAL_SITE_PATHS, SPECIAL_SITE_TITLES } from "@/lib/special-site-sections";

interface Props {
  site: SagaReadingSite;
  brand: ReactNode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** The bars the opener may sit in: the shared local bar, and S-Quasar's own. */
const CHAPTER_BAR = ".rxs-local-nav, .tb-nav-shell";

/** The chapter list's opener beside a bar's own current-chapter link (the
 * Extreme, Far From and Final Stage bars). On a phone the bar shows the
 * chapter in view as a chip, and this button beside it opens every chapter
 * of the same nav below the bar. It renders no text of its own; its name is
 * the shared "章を選ぶ". `compact` is the media query under which the list is
 * collapsed; leaving it closes the list. */
export function SagaChapterToggle({ navId, compact }: { navId: string; compact: string }) {
  const toggleRef = useRef<HTMLButtonElement>(null);
  const keyboardOpening = useRef(false);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    const toggle = toggleRef.current;
    const header = toggle?.closest<HTMLElement>(CHAPTER_BAR);
    if (!header) return;
    header.dataset.chaptersOpen = String(expanded);
    const shouldFocus = keyboardOpening.current;
    keyboardOpening.current = false;
    if (expanded && shouldFocus && document.activeElement === toggle && window.matchMedia(compact).matches) {
      // The list precedes its opener in the DOM; otherwise Tab leaves the list before entering it.
      header.querySelector<HTMLAnchorElement>("nav a[href]")?.focus({ preventScroll: true });
    }
  }, [compact, expanded]);

  // The bar's own nav (its sibling) carries the id the button controls.
  useEffect(() => {
    const header = toggleRef.current?.closest<HTMLElement>(CHAPTER_BAR);
    const nav = header?.querySelector("nav");
    if (nav && !nav.id) nav.id = navId;
    return () => {
      if (header) delete header.dataset.chaptersOpen;
    };
  }, [navId]);

  useEffect(() => {
    if (!expanded) return;
    const header = toggleRef.current?.closest<HTMLElement>(CHAPTER_BAR);
    const nav = header?.querySelector("nav");
    const query = window.matchMedia(compact);
    const inside = (target: EventTarget | null) =>
      target instanceof Node &&
      (Boolean(nav?.contains(target)) || Boolean(toggleRef.current?.contains(target)));
    const close = () => setExpanded(false);
    const outside = (event: PointerEvent) => {
      if (!inside(event.target)) close();
    };
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      close();
      toggleRef.current?.focus();
    };
    const leave = (event: FocusEvent) => {
      if (event.relatedTarget && !inside(event.relatedTarget)) close();
    };
    const pick = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest("a") : null;
      if (link) close();
    };
    document.addEventListener("pointerdown", outside);
    window.addEventListener("hashchange", close);
    query.addEventListener("change", close);
    header?.addEventListener("keydown", key);
    header?.addEventListener("focusout", leave);
    nav?.addEventListener("click", pick);
    return () => {
      document.removeEventListener("pointerdown", outside);
      window.removeEventListener("hashchange", close);
      query.removeEventListener("change", close);
      header?.removeEventListener("keydown", key);
      header?.removeEventListener("focusout", leave);
      nav?.removeEventListener("click", pick);
    };
  }, [expanded, navId, compact]);

  return (
    <button
      type="button"
      className="saga-chapter-opener dg-control dg-focus"
      ref={toggleRef}
      aria-controls={navId}
      aria-expanded={expanded}
      aria-label="章を選ぶ"
      onClick={(event) => {
        keyboardOpening.current = !expanded && event.detail === 0;
        event.currentTarget.focus({ preventScroll: true });
        setExpanded(!expanded);
      }}
    />
  );
}

export function SagaChapterHeader({ site, brand, open, onOpenChange }: Props) {
  const headerRef = useRef<HTMLElement>(null);
  const { go } = useLoadGate();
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
              event.defaultPrevented ||
              event.button !== 0 ||
              event.metaKey ||
              event.ctrlKey ||
              event.altKey ||
              event.shiftKey
            )
              return;
            event.preventDefault();
            setExpanded(false);
            // Use the side menu's keyed history approach for the collapsed bar too.
            void go({
              to: SPECIAL_SITE_PATHS[site],
              hash: link.hash.slice(1),
              focusDestination: true,
            });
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
