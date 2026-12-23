import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { useElementScrollRestoration, useRouterState } from "@tanstack/react-router";
import { isKeyboardDossierLink, scheduleDossierFrame } from "@/lib/dossier-anchor-frame";
import { useReadingFit } from "./use-reading-fit";
import { ZEUS_SURFACE_EVENT } from "@/lib/zeus-surface";
import { DOSSIER_ARCHIVE_SOURCE_SELECTOR } from "@/lib/dossier-origin";
import {
  CAST_SIDE_ATTRIBUTE,
  DOSSIER_SIDE_PART_SCRIPT,
  orbitShortWay,
  sideOpensForms,
} from "@/lib/cast-side";
import { sideArtFor } from "@/lib/cast-side-pairs";
import { dossierImage, formPickupImage, riderPortraitImage } from "@/lib/dossier-images";
import { makePlate, plateVariables } from "@/lib/plate";
import { plateStyle } from "@/lib/print-plates";

/* The exploded-view dossier (分解図, owner 2026-11-23: 「m1 d1で。」).
   The file's parts (人物紹介, 関連記録, 人物資料, 変身記録) orbit the figure
   as a tablist. One part is in the layout at a time: styles-ring-dossier.css
   reads this nav's data-part (main:has(> .dossier-orbit[data-part=…])), so
   the first paint, before hydration, already shows 人物紹介 only, and a
   reader without scripts keeps a file whose every section is one click away
   through the same anchors. The sections themselves are the pages' own
   markup, untouched. */

export type DossierPart = { id: string; label: string };

// Where each section of a file belongs. A target inside one of these is
// read in that part; anything else in the hero is 人物紹介.
const PART_CONTAINERS: readonly (readonly [selector: string, part: string])[] = [
  ["#identity-records", "identity-records"],
  ["#dossier-index", "dossier-index"],
  ["#form-records", "form-records"],
  ["#special-site", "form-records"],
  [".rider-partner-forms", "form-records"],
];
const PROFILE_PART = "dossier-profile";
// The split stage (styles-stage-dossier.css, section 7): the figure is
// pinned beside the reading column, so a stage part starts at the top.
const SPLIT_STAGE =
  "(min-width: 1100px) and (min-height: 540px), (min-width: 900px) and (min-height: 600px) and (orientation: landscape)";

function partOf(target: Element, parts: readonly DossierPart[]) {
  for (const [selector, part] of PART_CONTAINERS) {
    if (target.closest(selector) && parts.some((item) => item.id === part)) return part;
  }
  return target.closest(`#${PROFILE_PART}`) ? PROFILE_PART : null;
}

// The form's proportion and grounds, so its box stands before the file lands.
// ダンテ's first record is the one picture the shared table does not hold.
const formPlate = (src: string) =>
  src === "/rider-ruler-polaris.webp"
    ? plateVariables(makePlate(1023, 1537, ["#ebeaeb", "#efefef", "#d0d0d0", "#efefef"]))
    : plateStyle(src);

function focusAnchor(target: HTMLElement) {
  if (target.tabIndex < 0 && !target.hasAttribute("tabindex")) {
    target.tabIndex = -1;
    target.addEventListener("blur", () => target.removeAttribute("tabindex"), { once: true });
  }
  target.focus({ preventScroll: true });
}

const media = (query: string) =>
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  window.matchMedia(query).matches;

// During hydration the streamed, hidden copy can still have the same IDs.
// Keep roles, hash arrivals and keyboard focus in the mounted file.
function dossierElement(nav: HTMLElement | null, id: string) {
  if (!id) return null;
  return nav?.closest("main")?.querySelector<HTMLElement>(`#${CSS.escape(id)}`) ?? null;
}

export function DossierOrbit({
  name,
  parts,
  part,
  onPart,
}: {
  name: string;
  parts: readonly DossierPart[];
  part: string;
  onPart: (part: string) => void;
}) {
  const count = parts.length;
  const label = `${name}の資料`;
  const index = Math.max(
    0,
    parts.findIndex((item) => item.id === part),
  );
  // Unbounded, so the orbit always turns the short way round.
  const [turn, setTurn] = useState(index);
  // The cast turn (owner 2026-12-03, 手首で裏返す): on the rider side a 六詠
  // file opens on 変身記録, its figure the file's own rider record. The art
  // is known from the address, so it is in the server's markup.
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  useReadingFit("dossier", pathname);
  const sideArt = sideArtFor(pathname);
  const navRef = useRef<HTMLElement | null>(null);
  const quietPart = useRef<string | null>(null);
  // The part this page opened on without an anchor (人物紹介, or 変身記録 on
  // the rider side): Back to the page's first entry returns there.
  const openingPart = useRef(PROFILE_PART);
  // The form art the figure changes to for 変身記録 (the first record's own
  // picture, read from the page once it is there).
  // The first form record's picture, with the candidates the card itself
  // offers, so the orbit reuses the card's lighter file instead of the JPEG.
  // A 六詠 file's side art starts with the same candidates as that card
  // (manager-stub.tsx), so the server's markup does not ask for the JPEG.
  const [formArt, setFormArt] = useState<{
    src: string;
    srcSet?: string;
    sizes?: string;
  } | null>(() =>
    sideArt ? { src: sideArt, ...dossierImage(sideArt), ...formPickupImage(sideArt) } : null,
  );
  const pendingTarget = useRef<{ id: string; focus: boolean } | null>(null);
  const pendingKeyboardTab = useRef<string | null>(null);
  const pendingRestore = useRef<string | undefined>(undefined);
  const savedWindow = useElementScrollRestoration({
    getElement: () => (typeof window === "undefined" ? undefined : window),
  });
  const live = useRef({ part, parts, onPart, savedWindow });
  live.current = { part, parts, onPart, savedWindow };

  useEffect(() => {
    setTurn((value) => {
      let delta = (((index - value) % count) + count) % count;
      if (delta > count / 2) delta -= count;
      return value + delta;
    });
  }, [index, count]);

  // The tabs pattern: each part's own section is the tab's panel (2026-11-23).
  // The sections are the pages' markup; only the role and its name are added.
  const partIds = parts.map((item) => item.id).join(" ");
  const profileOpen = part === PROFILE_PART;
  useLayoutEffect(() => {
    const marked: HTMLElement[] = [];
    for (const id of partIds.split(" ")) {
      const panel = dossierElement(navRef.current, id);
      if (!panel || panel.hasAttribute("role")) continue;
      // The profile also owns the file's persistent h1. While another part
      // is open the name stays readable, outside the selected tabpanel.
      if (id !== PROFILE_PART || profileOpen) {
        panel.setAttribute("role", "tabpanel");
        panel.setAttribute("aria-labelledby", `dossier-orbit-tab-${id}`);
      }
      panel.setAttribute("tabindex", "-1");
      marked.push(panel);
    }
    return () => {
      for (const panel of marked) {
        panel.removeAttribute("role");
        panel.removeAttribute("aria-labelledby");
        panel.removeAttribute("tabindex");
      }
    };
  }, [partIds, profileOpen]);

  useEffect(() => {
    const art = navRef.current?.closest("main")?.querySelector<HTMLImageElement>(
      "#form-records .form-pickup-visual img, #form-records img",
    );
    const src = art?.getAttribute("src");
    setFormArt(
      src
        ? {
            src,
            srcSet: art?.getAttribute("srcset") ?? undefined,
            sizes: art?.getAttribute("sizes") ?? undefined,
            ...riderPortraitImage(src),
          }
        : null,
    );
  }, []);

  const dockedKey = useRef<((event: globalThis.KeyboardEvent) => void) | null>(null);

  // A part change puts its reading at the top: the stage parts begin at the
  // page's top; the form records (full width, under the stage) begin at
  // their own first row. An anchor inside the part is then met exactly.
  useLayoutEffect(() => {
    if (typeof window === "undefined") return;
    const target = pendingTarget.current;
    pendingTarget.current = null;
    const restoreKey = pendingRestore.current;
    pendingRestore.current = undefined;
    const returning = window.history.state?.dossierArchiveReturn;
    if (
      part === "form-records" &&
      document.documentElement.dataset.routeRestoring === "true" &&
      typeof returning === "boolean"
    ) {
      const state = { ...window.history.state };
      delete state.dossierArchiveReturn;
      History.prototype.replaceState.call(window.history, state, "");
      if (returning && document.activeElement === document.body) {
        document
          .querySelector<HTMLElement>(DOSSIER_ARCHIVE_SOURCE_SELECTOR)
          ?.focus({ preventScroll: true });
      }
      return;
    }
    // The archive link's marker outlives a cancelled or failed opening. Once
    // the reader turns to another part it no longer says where they left.
    if (didMount.current && part !== "form-records" && typeof returning === "boolean") {
      const state = { ...window.history.state };
      delete state.dossierArchiveReturn;
      try {
        History.prototype.replaceState.call(window.history, state, "");
      } catch {
        // The marker then stays, as before.
      }
    }
    // The part the side opened on stays where the file begins.
    if (quietPart.current === part) {
      quietPart.current = null;
      return;
    }
    const keyboardTab = pendingKeyboardTab.current;
    pendingKeyboardTab.current = null;
    if (keyboardTab) {
      // On compact layouts the orbit docks away as soon as a record opens.
      // Keep focus in the matching visible control instead of losing it to <body>.
      const tab = dossierElement(navRef.current, `dossier-orbit-tab-${keyboardTab}`);
      if (tab?.getClientRects().length) {
        // At the split stage the full-width records start below the whole orbit.
        // A hash jump while the records are still hidden can miss that row, or
        // leave the focused tab behind the header. Keep the keys on the visible
        // copy of this control until the reader moves focus elsewhere.
        if (keyboardTab === "form-records" && media(SPLIT_STAGE)) {
          const link = dossierElement(navRef.current, "dossier-reader-link-form-records");
          if (link?.getClientRects().length) {
            dossierElement(navRef.current, keyboardTab)
              ?.scrollIntoView({ block: "start", behavior: "instant" });
            link.focus({ preventScroll: true });
            const handleKey = (event: globalThis.KeyboardEvent) => dockedKey.current?.(event);
            const detach = () => link.removeEventListener("keydown", handleKey);
            link.addEventListener("keydown", handleKey);
            link.addEventListener("blur", detach, { once: true });
            return () => {
              detach();
              link.removeEventListener("blur", detach);
            };
          }
        }
        if (media(SPLIT_STAGE)) window.scrollTo({ top: 0, behavior: "instant" });
        tab.focus({ preventScroll: true });
        return;
      }
      window.scrollTo({ top: 0, behavior: "instant" });
      dossierElement(navRef.current, `dossier-reader-link-${keyboardTab}`)?.focus();
      return;
    }
    // The router restored while only the outgoing part (on a new mount,
    // the short profile) was visible. Retry once with the right part in
    // layout. A fresh link or a history entry without a saved offset still
    // lands at its named section.
    const saved = live.current.savedWindow;
    if (restoreKey && restoreKey === window.history.state?.__TSR_key && saved) {
      // The saved offset belongs to the full-size panel. At the spring's
      // initial scale even a correct offset can miss a chapter by a screen.
      // Keep this visit still until another part replaces it.
      const panel = dossierElement(navRef.current, part);
      panel?.setAttribute("data-dossier-restored", "");
      window.scrollTo({ top: saved.scrollY, left: saved.scrollX, behavior: "instant" });
      // A reader can have scrolled beyond the chapter in the URL. Reveal
      // just the chapters in the restored viewport, before the observer
      // starts their own 14px rise. Batch the reads before writing markers.
      const chapters = Array.from(panel?.querySelectorAll(".manager-copy-section.dg-reveal") ?? [])
        .filter((chapter) => {
          const box = chapter.getBoundingClientRect();
          return box.bottom > 0 && box.top < window.innerHeight;
        });
      for (const chapter of chapters) chapter.setAttribute("data-dossier-restored", "");
      return () => {
        panel?.removeAttribute("data-dossier-restored");
        for (const chapter of chapters) chapter.removeAttribute("data-dossier-restored");
      };
    }
    if (target) {
      const anchor = dossierElement(navRef.current, target.id);
      if (anchor) {
        if (target.id === part && !media(SPLIT_STAGE)) {
          window.scrollTo({ top: 0, behavior: "instant" });
        } else {
          anchor.scrollIntoView({ block: "start", behavior: "instant" });
        }
        if (target.focus) focusAnchor(anchor);
      }
      return;
    }
    if (!didMount.current) return;
    if (part === "form-records" && media(SPLIT_STAGE)) {
      const calm =
        media("(prefers-reduced-motion: reduce)") ||
        document.documentElement.dataset.worldEffects === "economy";
      dossierElement(navRef.current, "form-records")
        ?.scrollIntoView({ block: "start", behavior: calm ? "instant" : "smooth" });
      return;
    }
    window.scrollTo({ top: 0, behavior: "auto" });
  }, [part]);
  const didMount = useRef(false);
  useEffect(() => {
    didMount.current = true;
  }, []);

  // Tab changes can swap the entire reading surface without scrolling.
  // Notify after the commit and the existing focus/history restoration effect.
  const placedPart = useRef(part);
  useLayoutEffect(() => {
    const changed = placedPart.current !== part;
    placedPart.current = part;
    const notify = () => document.dispatchEvent(new Event(ZEUS_SURFACE_EVENT));
    if (changed) notify();

    const panel = part === "dossier-index" ? dossierElement(navRef.current, part) : null;
    if (!panel) return;
    // A visible chapter can start its reveal after the first placement pass.
    // Reuse the coordinator's debounce once its actual glyphs have landed.
    const onRevealEnd = (event: AnimationEvent) => {
      const target = event.target;
      if (
        (target === panel &&
          (event.animationName === "ring-d1-part" ||
            event.animationName === "ring-d1-part-rise")) ||
        ((event.animationName === "dg-reveal" ||
          event.animationName === "fx-rise-arrive" ||
          event.animationName === "fx-scan-arrive") &&
          target instanceof Element &&
          target.matches(".manager-copy-section"))
      ) {
        notify();
      }
    };
    panel.addEventListener("animationend", onRevealEnd);
    panel.addEventListener("animationcancel", onRevealEnd);
    return () => {
      panel.removeEventListener("animationend", onRevealEnd);
      panel.removeEventListener("animationcancel", onRevealEnd);
    };
  }, [part]);

  // The side's first part (after the effect above, before the first paint
  // of a client navigation). The parse-time script may already have opened
  // 変身記録 on the server's markup: adopt what it did; otherwise decide with
  // the same predicate. Anchors and the archive's return always win.
  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav || !sideArt) return;
    const formsAt = parts.findIndex((item) => item.id === "form-records");
    if (formsAt < 0 || part !== PROFILE_PART) return;
    const root = document.documentElement;
    const returning =
      root.dataset.routeRestoring === "true" &&
      typeof window.history.state?.dossierArchiveReturn === "boolean";
    const opened =
      nav.getAttribute("data-part") === "form-records" ||
      sideOpensForms(
        root.getAttribute(CAST_SIDE_ATTRIBUTE),
        window.location.hash,
        part,
        true,
        returning,
      );
    if (!opened) return;
    quietPart.current = "form-records";
    openingPart.current = "form-records";
    setTurn(orbitShortWay(formsAt, count));
    onPart("form-records");
    // Once, on mount: later choices are the visitor's.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Anchors keep working: a hash inside a part that is out of the layout
  // brings that part in first (deep links, the menu's page sections, the
  // chapter list, the form pills, the reading bar).
  useEffect(() => {
    let cancelClick: (() => void) | undefined;
    // Back/Forward to another page fires popstate here before the router
    // unmounts this file (a rider's own key, or another route): that hash is
    // the next page's, so this file must not change part or scroll for it.
    const pagePath = () => window.location.pathname.replace(/\/+$/, "");
    const path = pagePath();
    const follow = (hash: string, focus = false, restoreKey?: string) => {
      if (pagePath() !== path) return;
      const { part: now, parts: list, onPart: choose } = live.current;
      let id: string;
      try {
        id = decodeURIComponent(hash.slice(1)) || openingPart.current;
      } catch {
        return;
      }
      const target = dossierElement(navRef.current, id);
      if (!target) return;
      const next = partOf(target, list);
      if (!next) return;
      const isPart = list.some((item) => item.id === id);
      if (next === now) {
        // Both popstate and its later hashchange can run after the router
        // restored this part. Neither should send the reader back to its top.
        if (!restoreKey && isPart && !media(SPLIT_STAGE)) {
          window.scrollTo({ top: 0, behavior: "instant" });
        }
        if (focus) focusAnchor(target);
        return;
      }
      pendingRestore.current = restoreKey;
      pendingTarget.current = !isPart || focus ? { id, focus } : null;
      choose(next);
    };
    const onHash = () => {
      const restoreKey =
        document.documentElement.dataset.routeRestoring === "true"
          ? window.history.state?.__TSR_key
          : undefined;
      follow(window.location.hash, false, restoreKey);
    };
    // Router links change the hash via pushState, which emits no hashchange.
    // Native links and the side-menu links both keep their normal history.
    const onClick = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
        return;
      const origin = event.target instanceof Element ? event.target : null;
      const link = origin?.closest<HTMLAnchorElement>("a[href*='#']");
      if (!link || (link.target && link.target !== "_self") || link.hasAttribute("download"))
        return;
      // 本文へスキップ focuses the shared heading while keeping the selected part.
      if (link.classList.contains("dw-skip-link")) return;
      const url = new URL(link.href, window.location.href);
      if (
        url.origin !== window.location.origin ||
        url.pathname !== window.location.pathname ||
        !url.hash
      )
        return;
      cancelClick?.();
      const focus = isKeyboardDossierLink(event, link);
      cancelClick = scheduleDossierFrame(() => follow(url.hash, focus));
    };
    if (
      document.documentElement.dataset.routeRestoring === "true" &&
      typeof window.history.state?.dossierArchiveReturn === "boolean"
    ) {
      follow("#form-records");
    } else if (window.location.hash) {
      onHash();
    }
    window.addEventListener("hashchange", onHash);
    window.addEventListener("popstate", onHash);
    document.addEventListener("click", onClick);
    return () => {
      cancelClick?.();
      window.removeEventListener("hashchange", onHash);
      window.removeEventListener("popstate", onHash);
      document.removeEventListener("click", onClick);
    };
  }, []);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement> | globalThis.KeyboardEvent) => {
    // Alt+Arrow is the browser's Back/Forward and Ctrl/Cmd/Shift+Arrow or
    // Home/End belong to the browser or assistive tech: leave them alone.
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
      return;
    const next =
      event.key === "ArrowRight" || event.key === "ArrowDown"
        ? (index + 1) % count
        : event.key === "ArrowLeft" || event.key === "ArrowUp"
          ? (index + count - 1) % count
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? count - 1
              : -1;
    if (next < 0) return;
    event.preventDefault();
    if (next === index) return;
    openPart(parts[next].id, true);
  };

  useLayoutEffect(() => {
    dockedKey.current = onKeyDown;
  });

  const openPart = (id: string, keyboard: boolean) => {
    if (id === part) {
      if (keyboard) {
        const panel = dossierElement(navRef.current, id);
        panel?.scrollIntoView({ block: "start" });
        if (panel) focusAnchor(panel);
      }
      return;
    }
    if (keyboard) pendingKeyboardTab.current = id;
    if (window.location.hash !== `#${id}`) window.location.hash = id;
    onPart(id);
  };

  const nav = (
    <nav
      ref={navRef}
      className="dossier-orbit"
      data-part={part}
      data-count={count}
      aria-label={label}
      style={{
        ["--d1-turn" as string]: turn,
        ["--d1-step" as string]: `${360 / count}deg`,
      }}
      suppressHydrationWarning={sideArt ? true : undefined}
    >
      <div className="dossier-orbit-stage">
        <i className="dossier-orbit-track" aria-hidden="true" />
        {formArt ? (
          <img
            className="dossier-orbit-art"
            src={formArt.src}
            srcSet={formArt.srcSet}
            sizes={formArt.sizes}
            style={formPlate(formArt.src)}
            alt=""
            loading="lazy"
            decoding="async"
            fetchPriority="low"
          />
        ) : null}
        <div
          className="dossier-orbit-ring"
          role="tablist"
          aria-label={label}
          aria-orientation="horizontal"
          onKeyDown={onKeyDown}
        >
          {parts.map((item, itemIndex) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              id={`dossier-orbit-tab-${item.id}`}
              aria-selected={item.id === part}
              aria-controls={item.id}
              tabIndex={item.id === part ? 0 : -1}
              style={{ ["--d1-i" as string]: itemIndex }}
              onClick={(event) => openPart(item.id, event.detail === 0)}
            >
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      </div>
    </nav>
  );
  return sideArt ? (
    <>
      {nav}
      <script dangerouslySetInnerHTML={{ __html: DOSSIER_SIDE_PART_SCRIPT }} />
    </>
  ) : (
    nav
  );
}
