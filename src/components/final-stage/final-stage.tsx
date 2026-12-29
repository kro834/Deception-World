import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "@tanstack/react-router";
import { GuardedLink } from "@/components/load-gate";
import { RailIndicator } from "@/components/world/liquid-rail";
import { keepOpenerPlace, resetPickupScroll, settlePickupScroll } from "@/components/world/pickup-scroll-reset";
import { scrollDossierPickup } from "@/components/world/dossier-pickup-keyboard";
import { SlideOpenControl } from "@/components/world/slide-open-control";
import { UiVectorIcon } from "@/components/world/ui-vector-icon";
import { SideMenuLayer, SideMenuTrigger } from "@/components/world/world-chrome";
import { useWorldMode } from "@/components/world/use-world-mode";
import { FAR_FROM_SAGA_ENTER_ASSETS, WORLD_ENTER_ASSETS } from "@/lib/asset-loader";
import { initRail } from "@/lib/liquid/boot.js";
import { dossierImage } from "@/lib/dossier-images";
import { DisplayName } from "@/components/name-text";
import { RingCopy } from "@/components/turn-card/ring-copy";
import { rexonanceImage } from "@/lib/rexonance-images";
import { FORM_RECORD_IMAGES } from "@/lib/record-form-images";
import { watchImageRecovery } from "@/lib/image-recovery";
import { watchRemovedImages } from "@/lib/release-pending-images.js";
import {
  readLocalHistoryReturn,
  rememberLocalHistoryReturn,
  retireLocalHistoryReturn,
} from "@/lib/local-history-return";
import { mountLocalNavCurrent } from "@/lib/local-nav-current";
import { warmRexonanceStages } from "@/lib/warm-rexonance-stages";
import { prefetchFarFromEntryWhenIdle } from "@/lib/far-from-entry-gate";
import { useDialogHistoryDismiss } from "@/components/world/use-dialog-history-dismiss";
import {
  CAST,
  FAR_FROM_SAGA,
  FFS_STAGE_ORDER,
  REALM_ROYAL,
  ROYAL_ART_HEIGHT,
  RR_FORM_ORDER,
  STORY,
  type Article,
  type CastEntry,
  type FfsStageKey,
  type RrFormKey,
  type SpecRow,
} from "./final-stage-data";
import { RoyalExhibitLoader } from "./royal-exhibit-loader";
import { noteBackdropPress, pressBeganOnBackdrop } from "@/lib/backdrop-press";
import { PagePeak } from "@/components/peak/page-peak";
import { filmPlate, filmPlateStyle } from "@/lib/film-plates";
import { SagaChapterToggle } from "@/components/special/saga-chapter-header";

const LOGO = "/final-stage-logo.webp";

/* Nagi's map around the logo: twelve strokes, painted and drawn by
   styles-final-stage-kiro.css. Ornament only, no text. */
const MAP_STROKES = Array.from({ length: 12 }, (_, index) => index);

/* The liquid rail owns tap, long-press, drag and keyboard selection; React
   only mirrors the chosen index back into state. One rail per ref. */
function bindRail<K extends string>(
  rail: HTMLDivElement,
  keys: readonly K[],
  select: (key: K) => void,
) {
  const onSelect = (event: Event) => {
    const index = (event as CustomEvent<{ index?: number }>).detail?.index;
    const next = typeof index === "number" ? keys[index] : undefined;
    if (next) select(next);
  };
  rail.addEventListener("railselect", onSelect);
  const dispose = initRail(rail);
  return () => {
    rail.removeEventListener("railselect", onSelect);
    dispose?.();
  };
}

/* A call's shouts: each run up to and with its ！ ("SA-GA！", "DEUS！！！").
   The zenith sheet keeps each whole, so a call wraps only between them,
   never at a shout's hyphen or space. The characters are the data's. */
const callShouts = (call: string) => call.match(/[^！]+！*|！+/g) ?? [call];

/* The calls are an ordered sequence; as a list the label is announced
   (a name on a plain div is ignored) with the count of calls. */
function CallOuts({ calls, label }: { calls: readonly string[]; label: string }) {
  return (
    <div className="fst-calls" role="list" aria-label={label}>
      {calls.map((call, index) => (
        <b key={`${call}-${index}`} role="listitem">
          <span>
            {callShouts(call).map((shout, part) => (
              <span key={part}>{shout}</span>
            ))}
          </span>
        </b>
      ))}
    </div>
  );
}

function SpecList({ rows, label }: { rows: readonly SpecRow[]; label: string }) {
  return (
    <dl className="fst-specs" aria-label={label}>
      {rows.map((row) => (
        <div key={row.dt}>
          <dt>{row.dt}</dt>
          <dd>{row.dd}</dd>
        </div>
      ))}
    </dl>
  );
}

function Prose({ paragraphs, className }: { paragraphs: readonly string[]; className?: string }) {
  return (
    <div className={className ? `fst-copy ${className}` : "fst-copy"}>
      {paragraphs.map((paragraph, index) => (
        <p key={index}>{paragraph}</p>
      ))}
    </div>
  );
}

function ArticleGrid({
  items,
  columns,
  label,
}: {
  items: readonly Article[];
  columns: 2 | 3;
  label: string;
}) {
  return (
    <div className={`fst-articles fst-articles-${columns}`} role="list" aria-label={label}>
      {items.map((item, index) => (
        <article key={item.title} className="rxs-reveal" role="listitem">
          {/* The plate's numeral alone (owner, 2026-10-23: the English code
              that restated it went). */}
          <header aria-hidden="true">
            <span>{String(index + 1).padStart(2, "0")}</span>
          </header>
          <h3>{item.title}</h3>
          {item.body.map((paragraph, paragraphIndex) => (
            <p key={paragraphIndex}>{paragraph}</p>
          ))}
        </article>
      ))}
    </div>
  );
}

/* A record section's title (owner, 2026-10-23: no English kicker over the
   Japanese title — the hairline and the title's scale open each section). */
function SubHeading({ title }: { title: string }) {
  return (
    <header className="fst-subheading rxs-reveal">
      <h3>{title}</h3>
    </header>
  );
}

/* A rider record behind the same hold-and-slide pickup as the dossier pages.
   The record stays mounted inside the dialog so its rails bind once. */
function RiderPickup({
  id,
  accent,
  image,
  imageWidth,
  imageHeight,
  artHeight = imageHeight / imageWidth,
  imagePos,
  imageSet,
  peak,
  ground,
  onOpenChange,
  name,
  sub,
  quote,
  children,
}: {
  id: string;
  accent: string;
  image: string;
  imageWidth: number;
  imageHeight: number;
  /* The room the picture keeps on a phone, in widths; its own when left out. */
  artHeight?: number;
  imagePos: string;
  /* The picture's candidates when they are not the Rexonance cuts. */
  imageSet?: { srcSet?: string; sizes?: string };
  /* The light the picture is built with, and the ground of the half it stands on. */
  peak: "ice" | "gold";
  ground: string;
  onOpenChange?: (open: boolean) => void;
  name: string;
  sub: string;
  quote: string;
  children: ReactNode;
}) {
  const dlg = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const pointerOpened = useRef(false);
  const cancelScrollReset = useRef<(() => void) | null>(null);
  const returnToPlace = useRef<ReturnType<typeof keepOpenerPlace> | null>(null);
  const dialogId = `${id}-pickup`;
  const resetScroll = () => {
    returnToPlace.current?.();
    returnToPlace.current = null;
    const dialog = dlg.current;
    if (!dialog) return;
    resetPickupScroll(dialog, [".fst-pickup-panel"]);
  };
  const clearPointerFocus = () => {
    if (!pointerOpened.current) return;
    const button = opener.current;
    if (!button) return;
    button.dataset.keyboardFocus = "false";
    button.blur();
  };
  const open = (source: "keyboard" | "pointer") => {
    const dialog = dlg.current;
    if (!dialog) return;
    pointerOpened.current = source === "pointer";
    clearPointerFocus();
    cancelScrollReset.current?.();
    returnToPlace.current ??= keepOpenerPlace(opener.current);
    try {
      dialog.showModal();
      onOpenChange?.(true);
    } catch {
      /* already open */
    }
    cancelScrollReset.current = settlePickupScroll(dialog, [".fst-pickup-panel"], () => {
      dialog.focus({ preventScroll: true });
      clearPointerFocus();
    });
  };
  const close = () => {
    cancelScrollReset.current?.();
    cancelScrollReset.current = null;
    dlg.current?.close();
    clearPointerFocus();
    window.requestAnimationFrame(clearPointerFocus);
    resetScroll();
  };
  useEffect(
    () => () => {
      cancelScrollReset.current?.();
      // A route change can unmount the record before its native close event.
      returnToPlace.current?.(false);
      returnToPlace.current = null;
    },
    [],
  );
  useDialogHistoryDismiss(dlg, () => {
    pointerOpened.current = true;
    returnToPlace.current?.(false);
    returnToPlace.current = null;
    close();
  });
  return (
    <section
      id={id}
      className="fst-pickup"
      aria-label={`仮面ライダー${name}の記録`}
      style={{
        ["--fst-accent" as string]: accent,
        ["--manager-accent" as string]: accent,
        ["--pk-ground" as string]: ground,
        ["--fst-art-h" as string]: artHeight.toFixed(5),
        ...filmPlateStyle(image),
      }}
    >
      <article className="fst-pickup-card">
        <div className="fst-pickup-visual">
          {/* The page's peak: nothing stands on this plate, and the amber
              thread leaves it alone. */}
          <div className="pk-plate fst-peak-plate" data-ring-chain="off">
            <img
              data-peak={peak}
              src={image}
              {...(imageSet ?? rexonanceImage(image))}
              alt={`仮面ライダー${name}のフォームビジュアル`}
              style={{ objectPosition: imagePos }}
              width={imageWidth}
              height={imageHeight}
              loading="lazy"
              decoding="sync"
            />
          </div>
          <SlideOpenControl
            buttonRef={opener}
            cancelPendingOnDismissKey
            className="form-pickup-plus fst-pickup-plus"
            ariaControls={dialogId}
            ariaLabel={`仮面ライダー${name}をピックアップ`}
            label="記録を開く"
            onOpen={open}
          />
        </div>
        {/* Owner (2026-10-23): no secondary labels — the card is the art,
            the rider's name and the record's quote (the RIDER, PICKUP and
            RIDER RECORD 0N codes went). */}
        <div className="fst-pickup-copy pk-words">
          <h3>
            <span>仮面ライダー</span>
            <b>
              <DisplayName value={name} />
            </b>
          </h3>
          <em>
            <DisplayName value={sub} />
          </em>
          <q>
            <RingCopy text={quote} />
          </q>
        </div>
      </article>
      <dialog
        ref={dlg}
        id={dialogId}
        className="form-pickup-dialog fst-pickup-dialog"
        tabIndex={-1}
        aria-label={`仮面ライダー${name}`}
        onKeyDown={(event) => {
          if (!scrollDossierPickup(event, ".fst-pickup-panel")) return;
          cancelScrollReset.current?.();
          cancelScrollReset.current = null;
        }}
        onClose={(event) => {
          // The preceding close may arrive after the reader has opened this record again.
          if (event.currentTarget.open) return;
          onOpenChange?.(false);
          resetScroll();
        }}
        onCancel={(event) => {
          event.preventDefault();
          close();
        }}
        onPointerDown={noteBackdropPress}
        onClick={(event) => {
          if (event.target === dlg.current && pressBeganOnBackdrop(event)) close();
        }}
      >
        {/* The platform doors the record opens through
            (styles-final-stage-lamplight.css). Ornament only. */}
        <i className="fsl-gate" aria-hidden="true" />
        <button
          type="button"
          className="form-pickup-close"
          onClick={close}
          aria-label="閉じる"
        >
          <span>CLOSE</span>
          <i aria-hidden="true">
            <UiVectorIcon kind="close" size={16} />
          </i>
        </button>
        <div className="form-pickup-panel fst-pickup-panel">
          <div className="fst-pickup-heading">
            <h2>
              <span>仮面ライダー</span>
              <b>
                <DisplayName value={name} />
              </b>
            </h2>
            <em>
              <DisplayName value={sub} />
            </em>
          </div>
          <div className="fst-pickup-record">{children}</div>
          {/* The record's own way out at its end (styles-pickup-stability.css),
              named by its visible CLOSE beside the corner's 閉じる. */}
          <button type="button" className="form-pickup-end-close" onClick={close}>
            <span>CLOSE</span>
            <i aria-hidden="true">
              <UiVectorIcon kind="close" size={16} />
            </i>
          </button>
        </div>
      </dialog>
    </section>
  );
}

/* A portrait's candidates, exactly as CastVisual spreads them, so a warm-up
   fetches and decodes the file the keyed figure will paint. */
const castImage = (source: string) => ({ ...dossierImage(source), ...rexonanceImage(source) });

/* A cast tab is a quarter of the rail on phones and tablets and a 1/8 slot
   beyond: its face asks for that width, so the smallest candidate serves. */
const CAST_FACE_SIZES = "(max-width: 1099.98px) 25vw, 150px";

/* The Realm Royal form visuals' candidates: the record-art cuts (480, 960)
   of the same 1200px files (scripts/build-record-art.mjs), then the file
   itself. The card, the closing pair and the record's figure list the same
   set and sizes, so the figure paints the candidate the card already fetched. */
const ROYAL_ART = new Map(Object.values(FORM_RECORD_IMAGES).map((art) => [art.source, art]));
const royalVisualImage = (source: string, width: number) => {
  const art = ROYAL_ART.get(source);
  if (!art) return rexonanceImage(source);
  return {
    srcSet: art.variants
      .filter((variant) => variant.width < width)
      .map((variant) => `${variant.path} ${variant.width}w`)
      .concat(`${source} ${width}w`)
      .join(", "),
    // Stacked at full width on phones, half the window beyond, never past
    // two thirds of the file's 1200px.
    sizes: "(max-width: 719.98px) 100vw, min(50vw, 800px)",
  };
};

function CastVisual({ person }: { person: CastEntry }) {
  if (person.image) {
    return (
      <img
        src={person.image}
        {...castImage(person.image)}
        alt={`${person.name}のビジュアル`}
        style={{ objectPosition: person.pos }}
        width={person.width}
        height={person.height}
        loading="lazy"
        decoding="async"
      />
    );
  }
  return (
    <div className="fst-cast-monogram" aria-hidden="true">
      <i />
      <b>{person.monogram}</b>
      <small>VISUAL PENDING</small>
    </div>
  );
}

export function FinalStage() {
  useWorldMode();
  const [menuOpen, setMenuOpen] = useState(false);
  const [stage, setStage] = useState<FfsStageKey>("middle");
  const [royalOpen, setRoyalOpen] = useState(false);
  const [form, setForm] = useState<RrFormKey>("royal");
  const [returningCastIndex] = useState(() => {
    const id = readLocalHistoryReturn()?.value;
    return CAST.findIndex((person) => person.id === id && person.to);
  });
  const [castIndex, setCastIndex] = useState(Math.max(0, returningCastIndex));
  // The cast ring's turn, in eighths, by the short way round: stepping from
  // the eighth person to the first turns one place on, not seven back.
  const [castTurn, setCastTurn] = useState({ index: 0, turn: 0 });
  if (castTurn.index !== castIndex) {
    const step = (castIndex - castTurn.index + CAST.length) % CAST.length;
    setCastTurn({
      index: castIndex,
      turn: castTurn.turn + (step > CAST.length / 2 ? step - CAST.length : step),
    });
  }
  const [motionReady, setMotionReady] = useState(false);
  const pageRef = useRef<HTMLElement | null>(null);
  const royalArmourRef = useRef<HTMLDivElement>(null);
  // The loading plate, exhibit portrait and lenses all live inside this region.
  useLayoutEffect(() => {
    const region = royalArmourRef.current;
    if (!royalOpen || !region) return;
    return watchImageRecovery(region, "img", window);
  }, [royalOpen]);
  // Release removed requests after the dialog's contents have left the DOM.
  useEffect(() => {
    if (!royalOpen) return;
    return watchRemovedImages(royalArmourRef.current);
  }, [royalOpen]);

  // FAR FROM SAGA is this page's door (2026-10-24): once the page has
  // settled, its entry's chunk and images warm at low priority when idle,
  // so the door's tap starts the call from its first frame (never on a
  // still tier or a slow connection).
  useEffect(() => prefetchFarFromEntryWhenIdle(2500), []);
  const stageTabsRef = useRef<HTMLDivElement | null>(null);
  const formTabsRef = useRef<HTMLDivElement | null>(null);
  const castTabsRef = useRef<HTMLDivElement | null>(null);
  const activeCast = CAST[castIndex];
  const activeStage = FAR_FROM_SAGA.stages[stage];
  const activeForm = REALM_ROYAL.forms[form];
  const activeVisual = REALM_ROYAL.visuals[RR_FORM_ORDER.indexOf(form)];

  // The remembered person is for the return from their file only. Leaving
  // this entry any other way (or after a cancelled opening) retires it, so a
  // later Back keeps the place the reader really left.
  const router = useRouter();
  useEffect(
    () =>
      router.subscribe("onBeforeNavigate", ({ fromLocation, toLocation }) => {
        if (fromLocation?.pathname.replace(/\/+$/, "") !== "/final-stage") return;
        retireLocalHistoryReturn(fromLocation.state.__TSR_key, (id) =>
          CAST.some((person) => person.id === id && person.to === toLocation.pathname),
        );
      }),
    [router],
  );

  useLayoutEffect(() => {
    if (returningCastIndex < 0) return;
    // The router restores the scroll position after the page mounts. On a
    // repeated Back it can belong to a later stop, below the dossier link.
    const frame = requestAnimationFrame(() => {
      const page = pageRef.current;
      const link = page?.querySelector<HTMLAnchorElement>("#fst-cast-panel .fst-cast-copy > a");
      if (!link) return;
      const rect = link.getBoundingClientRect();
      const headerBottom = page?.querySelector(".rxs-local-nav")?.getBoundingClientRect().bottom ?? 0;
      if (rect.top < headerBottom || rect.bottom > window.innerHeight) {
        link.scrollIntoView({ block: "center", behavior: "instant" });
      }
      link.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [returningCastIndex]);

  useLayoutEffect(() => {
    // The native dialog makes the underlying navigation inert. Keep its last
    // reserve while the portrait mounts, then measure again before the first
    // paint after closing (including rotation while the reader was inside).
    if (royalOpen) return;
    const page = pageRef.current;
    const nav = page?.querySelector<HTMLElement>(".rxs-local-nav");
    if (!page || !nav) return;
    let frame = 0;
    const syncNavReserve = () => {
      frame = 0;
      const reserve = `${Math.ceil(nav.getBoundingClientRect().height)}px`;
      if (page.style.getPropertyValue("--rxs-local-nav-reserve") !== reserve) {
        page.style.setProperty("--rxs-local-nav-reserve", reserve);
      }
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(syncNavReserve);
    };
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
    observer?.observe(nav);
    window.addEventListener("resize", schedule, { passive: true });
    window.visualViewport?.addEventListener("resize", schedule, { passive: true });
    syncNavReserve();
    return () => {
      observer?.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", schedule);
      window.visualViewport?.removeEventListener("resize", schedule);
    };
  }, [royalOpen]);

  // The chapter in view is marked in the bar (aria-current="location").
  useEffect(
    () => mountLocalNavCurrent(pageRef.current?.querySelector(".rxs-local-nav nav")),
    [],
  );

  const releaseControlFocus = (control: HTMLElement) => {
    window.requestAnimationFrame(() => {
      if (document.activeElement === control) control.blur();
    });
  };

  useEffect(() => {
    const rail = stageTabsRef.current;
    if (!rail) return;
    return bindRail(rail, FFS_STAGE_ORDER, setStage);
  }, []);

  useEffect(() => {
    const rail = castTabsRef.current;
    if (!rail) return;
    return bindRail(
      rail,
      CAST.map((_, index) => String(index)),
      (key) => setCastIndex(Number(key)),
    );
  }, []);

  useEffect(() => {
    const rail = formTabsRef.current;
    if (!rail) return;
    return bindRail(rail, RR_FORM_ORDER, setForm);
  }, []);

  // The ring's portraits choose a person without touching the rail: move the
  // rail's lens after React commits aria-selected (the Rexonance page's F57).
  useEffect(() => {
    castTabsRef.current?.dispatchEvent(new Event("liquidrelayout"));
  }, [castIndex]);

  // A swap is opaque from its first frame (styles-final-stage-lamplight.css),
  // so the next portrait or stage art must already be decoded when a tab is
  // chosen, or the figure's ground shows for a frame and reads as a flash.
  // As Rexonance does for its forms: warm the alternates one at a time, at
  // low priority, once the rail is near (the stages once their record opens).
  useEffect(() => {
    const rail = castTabsRef.current;
    if (!rail) return;
    return warmRexonanceStages(
      rail,
      CAST.slice(1).flatMap((person) => (person.image ? [person.image] : [])),
      castImage,
    );
  }, []);

  useEffect(() => {
    const rail = stageTabsRef.current;
    if (!rail) return;
    return warmRexonanceStages(
      rail.closest("dialog") ?? rail,
      FFS_STAGE_ORDER.filter((key) => key !== "middle").map(
        (key) => FAR_FROM_SAGA.stages[key].image,
      ),
    );
  }, []);

  useEffect(() => {
    const page = pageRef.current;
    if (!page) return;
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    // Economy rendering keeps the page still, as reduced motion does.
    const economy = document.documentElement.dataset.worldEffects === "economy";
    const allowMotion = !media.matches && !economy;
    setMotionReady(allowMotion);

    const reveals = [...page.querySelectorAll<HTMLElement>(".rxs-reveal")];
    if (!allowMotion || !("IntersectionObserver" in window)) {
      reveals.forEach((element) => element.classList.add("is-visible"));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          (entry.target as HTMLElement).classList.add("is-visible");
          observer.unobserve(entry.target);
        });
      },
      // The top crossing the line reveals a block whatever its height (a
      // ratio never fired for a block taller than the screen over it).
      { rootMargin: "0px 0px -8%", threshold: 0 },
    );
    reveals.forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!motionReady || window.matchMedia("(pointer: coarse)").matches) return;
    const page = pageRef.current;
    if (!page) return;
    let frame = 0;
    let lastProgress = -1;
    let pastHero = Infinity;
    const update = () => {
      frame = 0;
      const visualHeight = window.visualViewport?.height;
      const viewportHeight = visualHeight || window.innerHeight || 1;
      const progress = Math.min(1, Math.max(0, window.scrollY / viewportHeight));
      // Cache the end even if the last fraction is too small to repaint.
      // Without a viewport resize signal keep measuring on each frame.
      pastHero = visualHeight && progress === 1 ? visualHeight : Infinity;
      if (Math.abs(progress - lastProgress) < 0.002) return;
      lastProgress = progress;
      page.style.setProperty("--rxs-hero-progress", progress.toFixed(3));
    };
    const onScroll = () => {
      if (!frame && document.visibilityState === "visible") {
        if (pastHero !== Infinity && window.scrollY >= pastHero) return;
        frame = window.requestAnimationFrame(update);
      }
    };
    const onViewportChange = () => {
      pastHero = Infinity;
      if (frame && document.visibilityState !== "visible") {
        window.cancelAnimationFrame(frame);
        frame = 0;
      }
      onScroll();
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.visualViewport?.addEventListener("resize", onViewportChange, { passive: true });
    document.addEventListener("visibilitychange", onViewportChange);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.visualViewport?.removeEventListener("resize", onViewportChange);
      document.removeEventListener("visibilitychange", onViewportChange);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [motionReady]);

  return (
    <main
      ref={pageRef}
      id="top"
      data-command-special=""
      className="rxs-page fst-page dg-focus-scope"
      data-motion-ready={motionReady ? "true" : "false"}
    >
      <header className="rxs-local-nav">
        <div className="rxs-local-nav-inner">
          <GuardedLink
            className="rxs-brand"
            to="/world"
            hash="top"
            assets={WORLD_ENTER_ASSETS}
            aria-label="ディセプションワールドへ戻る"
          >
            <span>FINAL STAGE</span>
            <b>ファイナル<wbr />ステージ</b>
          </GuardedLink>
          <nav id="fst-chapters" aria-label="ファイナルステージ ページ内ナビゲーション">
            <a href="#story" className="dg-control dg-focus">あらすじ</a>
            <a href="#characters" className="dg-control dg-focus">人物</a>
            <a href="#riders" className="dg-control dg-focus">ライダー</a>
          </nav>
          <SagaChapterToggle navId="fst-chapters" compact="(max-width: 680px)" />
          <SideMenuTrigger
            className="rxs-menu-trigger dg-control dg-focus"
            open={menuOpen}
            onOpenChange={setMenuOpen}
          />
        </div>
      </header>

      <SideMenuLayer context="final-stage" open={menuOpen} onOpenChange={setMenuOpen} />

      <section id="archive" className="rxs-hero fst-hero" aria-labelledby="fst-title">
        <div className="rxs-hero-ambient" aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
        <div className="fsk-map" aria-hidden="true">
          {MAP_STROKES.map((stroke) => (
            <i key={stroke} />
          ))}
        </div>
        <div className="rxs-hero-visual fst-hero-logo" aria-hidden="true">
          <span className="rxs-orbit rxs-orbit-a" />
          <span className="rxs-orbit rxs-orbit-b" />
          <img
            src={LOGO}
            {...rexonanceImage(LOGO)}
            alt=""
            width="1536"
            height="1024"
            decoding="async"
            fetchPriority="high"
          />
        </div>
        {/* Owner (2026-10-23): 「不要なセカンダリラベルや説明を避ける。」 The
            supplied logo is the Latin mark; the title and the lead are the
            copy (no eyebrow, no Latin duplicate in the title). */}
        <div className="rxs-hero-copy">
          <h1 id="fst-title" tabIndex={-1} data-skip-native-target="">
            ファイナル
            <br />
            ステージ
          </h1>
          <p className="rxs-hero-lede">{STORY.lead}</p>
        </div>
        <a className="rxs-scroll-cue" href="#story">
          <span>あらすじを読む</span>
          <i aria-hidden="true" />
        </a>
      </section>

      <section id="story" className="rxs-section fst-story">
        <header className="rxs-section-heading rxs-reveal">
          <h2>
            仲間と共に、
            <br />
            帰り道を切り拓く。
          </h2>
          <span>{STORY.title}</span>
          <i className="rb-ring ring-enter ring-enter-spin ring-bounce" aria-hidden="true">
            <b />
          </i>
        </header>
        <div className="fst-story-layout rxs-reveal">
          <div className="fst-story-index" aria-hidden="true">
            <span>FINAL</span>
            <span>STAGE</span>
            <i />
            {/* The read's route: one station per paragraph, lit as it is
                passed (styles-final-stage-lamplight.css). Ornament only. */}
            <div className="fsl-route">
              {STORY.paragraphs.map((_, index) => (
                <b key={index} />
              ))}
            </div>
          </div>
          <Prose paragraphs={STORY.paragraphs} className="fst-story-copy" />
        </div>
      </section>

      <section id="characters" className="rxs-section fst-cast-section">
        {/* The ring update (2026-11-23): the eight stand on one orbit around
            the chapter's heading, and the ring turns on the bounce spring
            until the chosen person rests at its top
            (styles-ring-special.css). The orbit is a pointer shortcut and an
            ornament: the rail below stays the tablist, so nothing in the
            ring takes focus or speaks. */}
        <div className="fst-cast-ring">
          <div
            className="fst-cast-orbit ring-orbit ring-orbit-keep ring-enter"
            aria-hidden="true"
            style={{ ["--ring-n" as string]: CAST.length, ["--fst-turn" as string]: castTurn.turn }}
          >
            <span className="ring-orbit-track" />
            {CAST.map((person, index) => (
              <span
                key={person.id}
                className={`ring-orbit-item fst-cast-node${castIndex === index ? " is-on" : ""}`}
                style={{ ["--ring-i" as string]: index, ["--fst-accent" as string]: person.accent }}
                onClick={() => setCastIndex(index)}
              >
                <span className="ring-frame">
                  {person.image ? (
                    <span className="ring-frame-media">
                      <img
                        src={person.image}
                        {...castImage(person.image)}
                        sizes={CAST_FACE_SIZES}
                        alt=""
                        draggable={false}
                        style={{
                          objectPosition: person.face ?? person.pos,
                          transformOrigin: person.face ?? person.pos,
                        }}
                        width={person.width}
                        height={person.height}
                        loading="lazy"
                        decoding="async"
                      />
                    </span>
                  ) : (
                    <b className="ring-frame-media">{person.monogram}</b>
                  )}
                </span>
              </span>
            ))}
          </div>
          <header className="rxs-section-heading rxs-reveal">
            <h2>
              悠真の帰還を巡る、
              <br />
              八人の登場人物。
            </h2>
            <span>悠真と仲間たちが、案内係ナギとともにアーカイヴの異変に立ち向かう。</span>
          </header>
        </div>
        <div className="fst-cast-console rxs-reveal">
          <div
            ref={castTabsRef}
            className="rxs-stage-tabs liquid-swipe-tabs fst-cast-tabs"
            role="tablist"
            aria-label="登場人物"
            aria-describedby="fst-cast-hint"
            data-stage={activeCast.id}
          >
            <RailIndicator />
            {CAST.map((person, index) => (
              <button
                key={person.id}
                id={`fst-cast-tab-${person.id}`}
                type="button"
                role="tab"
                aria-selected={castIndex === index}
                aria-controls="fst-cast-panel"
                tabIndex={castIndex === index ? 0 : -1}
                className={castIndex === index ? "is-active" : ""}
                style={{ ["--liquid-accent" as string]: person.accent }}
                onClick={() => setCastIndex(index)}
                onPointerUp={(event) => releaseControlFocus(event.currentTarget)}
              >
                {/* The person's face at the chapter's door (site audit,
                    2026-11-20): the portrait the panel shows, small, behind
                    the number and the name. Ornament only: no text, silent,
                    lazy, never a drag or tap target of its own. */}
                {person.image ? (
                  <img
                    className="fst-cast-face"
                    src={person.image}
                    {...castImage(person.image)}
                    sizes={CAST_FACE_SIZES}
                    alt=""
                    aria-hidden="true"
                    draggable={false}
                    style={{
                      objectPosition: person.face ?? person.pos,
                      transformOrigin: person.face ?? person.pos,
                    }}
                    width={person.width}
                    height={person.height}
                    loading="lazy"
                    decoding="async"
                  />
                ) : null}
                <span>{person.no}</span>
                <small>{person.name}</small>
              </button>
            ))}
          </div>
          <p id="fst-cast-hint" className="rxs-stage-hint visually-hidden">
            タップ、長押し、またはスライドで切り替え
          </p>
          <div
            id="fst-cast-panel"
            className="fst-cast-detail"
            role="tabpanel"
            aria-labelledby={`fst-cast-tab-${activeCast.id}`}
            aria-live="polite"
            style={{ ["--fst-accent" as string]: activeCast.accent }}
          >
            <figure
              key={`${activeCast.id}-visual`}
              className={activeCast.image ? "pk-blend" : undefined}
              style={activeCast.image ? filmPlateStyle(activeCast.image) : undefined}
            >
              <CastVisual person={activeCast} />
            </figure>
            {/* The pass's tear line and its punched ends, between the photo
                and the record (styles-final-stage-lamplight.css). Ornament
                only, unkeyed, so it stays put while a tab prints the pass. */}
            <i className="fsl-tear" aria-hidden="true" />
            <div key={`${activeCast.id}-copy`} className="fst-cast-copy">
              <small>{activeCast.kicker}</small>
              <h3>{activeCast.name}</h3>
              <strong>
                <RingCopy text={activeCast.role} />
              </strong>
              {activeCast.body.map((paragraph, index) => (
                <p key={index}>{paragraph}</p>
              ))}
              {activeCast.to ? (
                <GuardedLink
                  to={activeCast.to}
                  assets={activeCast.assets ?? []}
                  beforeNavigate={() => rememberLocalHistoryReturn({ value: activeCast.id })}
                  aria-label={`${activeCast.name}の人物資料を開く`}
                >
                  <span>人物資料</span>
                  <i aria-hidden="true">↗</i>
                </GuardedLink>
              ) : null}
            </div>
          </div>
        </div>
      </section>

      <section id="riders" className="rxs-section fst-riders-section" aria-label="ライダー記録">
        <header className="rxs-section-heading rxs-reveal">
          <h2>二つの究極形態。</h2>
          <i className="rb-ring ring-enter ring-enter-spin ring-bounce" aria-hidden="true">
            <b />
          </i>
        </header>

        <RiderPickup
          id="far-from-saga"
          accent="#7fe6ff"
          peak="ice"
          ground={filmPlate(FAR_FROM_SAGA.stages.middle.image).edges.l}
          image={FAR_FROM_SAGA.stages.middle.image}
          imageWidth={FAR_FROM_SAGA.stages.middle.width}
          imageHeight={FAR_FROM_SAGA.stages.middle.height}
          imagePos="50% 0"
          name={FAR_FROM_SAGA.name}
          sub={FAR_FROM_SAGA.stagesLine}
          quote="レクソナンスの《自己共鳴》と、ヴィンクルムの接続能力を一つにした、ファイナルステージ限定の超究極フォーム。"
        >
          <CallOuts calls={FAR_FROM_SAGA.calls} label="ファーフロムサーガ 変身音声" />

          <div className="fst-spec-block">
            <SpecList rows={FAR_FROM_SAGA.specs} label="ファーフロムサーガ スペック" />
          </div>

          <SubHeading title="概要" />
          <Prose paragraphs={FAR_FROM_SAGA.overview} className="fst-plain" />
          {/* The form's own special site (provisional, 2026-10-22). */}
          <p className="fst-site-door">
            <GuardedLink
              to="/far-from-saga"
              hash="top"
              assets={FAR_FROM_SAGA_ENTER_ASSETS}
              // The modal record sits in the top layer, over the load cover
              // and the door's call: close it first, as the World's pickups do.
              beforeNavigate={() => {
                const record = document.getElementById("far-from-saga-pickup");
                if (record instanceof HTMLDialogElement && record.open) record.close();
              }}
              aria-label="ファーフロムサーガの特設サイトを開く"
            >
              <span>特設サイトを開く</span>
              <i aria-hidden="true">↗</i>
            </GuardedLink>
          </p>

          <SubHeading title="形態段階" />
          <div className="rxs-stage-switcher">
            <div
              ref={stageTabsRef}
              className="rxs-stage-tabs liquid-swipe-tabs fst-ffs-stage-tabs"
              role="tablist"
              aria-label="ファーフロムサーガの形態段階"
              aria-describedby="fst-ffs-stage-hint"
              data-stage={stage}
            >
              <RailIndicator />
              {FFS_STAGE_ORDER.map((key) => (
                <button
                  key={key}
                  id={`fst-ffs-stage-tab-${key}`}
                  type="button"
                  role="tab"
                  aria-selected={stage === key}
                  aria-controls="fst-ffs-stage-panel"
                  tabIndex={stage === key ? 0 : -1}
                  className={stage === key ? "is-active" : ""}
                  style={{ ["--liquid-accent" as string]: FAR_FROM_SAGA.stages[key].accent }}
                  onClick={() => setStage(key)}
                  onPointerUp={(event) => releaseControlFocus(event.currentTarget)}
                >
                  <span>{FAR_FROM_SAGA.stages[key].label}</span>
                </button>
              ))}
            </div>
            <p id="fst-ffs-stage-hint" className="rxs-stage-hint visually-hidden">
              タップ、長押し、または左右へのスライドで切り替え
            </p>

            <div
              id="fst-ffs-stage-panel"
              className="rxs-stage-panel fst-stage-panel"
              role="tabpanel"
              aria-labelledby={`fst-ffs-stage-tab-${stage}`}
              aria-live="polite"
              style={{ ["--fst-accent" as string]: activeStage.accent }}
            >
              <figure key={stage}>
                <span aria-hidden="true" />
                <img
                  src={activeStage.image}
                  {...rexonanceImage(activeStage.image)}
                  alt={activeStage.alt}
                  width={activeStage.width}
                  height={activeStage.height}
                  // Lazy for every stage: the record opens from its card,
                  // whose picture is this same file, already loaded by then.
                  loading="lazy"
                  decoding="async"
                />
              </figure>
              <div key={`${stage}-copy`}>
                <h3>{activeStage.label}</h3>
                {activeStage.body.map((paragraph, index) => (
                  <p key={index}>{paragraph}</p>
                ))}
              </div>
            </div>
          </div>

          <SubHeading title="新規理論・中核機構" />
          <ArticleGrid items={FAR_FROM_SAGA.theories} columns={2} label="新規理論・中核機構" />

          <SubHeading title="装甲・浮遊ユニットと統合OS" />
          <ArticleGrid
            items={[FAR_FROM_SAGA.bits, FAR_FROM_SAGA.os]}
            columns={2}
            label="装甲とOS"
          />

          <SubHeading title="神属権限・継承能力" />
          <ArticleGrid items={FAR_FROM_SAGA.powers} columns={2} label="神属権限・継承能力" />

          <SubHeading title="追加武装" />
          <div className="fst-arsenal">
            <ul aria-label="ファーフロムサーガ 追加武装">
              {FAR_FROM_SAGA.arsenal.map((weapon) => (
                <li key={weapon}>{weapon}</li>
              ))}
            </ul>
            <p>{FAR_FROM_SAGA.arsenalNote}</p>
          </div>

          <SubHeading title="必殺技" />
          <div className="fst-finishers">
            {FAR_FROM_SAGA.finishers.map((finisher) => (
              <article key={finisher.name} className="fst-plain">
                <h4>{finisher.name}</h4>
                <CallOuts calls={finisher.calls} label={`${finisher.name} 発動音声`} />
                {finisher.body.map((paragraph, index) => (
                  <p key={index}>{paragraph}</p>
                ))}
              </article>
            ))}
          </div>
        </RiderPickup>

        <RiderPickup
          id="realm-royal"
          onOpenChange={setRoyalOpen}
          accent="#ff6f8d"
          peak="gold"
          ground={filmPlate(activeVisual.image).edges.r}
          image={activeVisual.image}
          imageWidth={activeVisual.width}
          imageHeight={activeVisual.height}
          artHeight={ROYAL_ART_HEIGHT}
          imagePos="50% 0"
          imageSet={royalVisualImage(activeVisual.image, activeVisual.width)}
          name={REALM_ROYAL.name}
          sub={REALM_ROYAL.formsLine}
          quote="武器と盾を生み出して操り、受け止めた攻撃のエネルギーを自分と仲間の力へ変える。仮面ライダーレルムの究極形態。"
        >
          <button
            className="fst-royal-exhibit-jump"
            type="button"
            onClick={() => {
              const exhibit = document.getElementById("fst-royal-armour");
              exhibit?.focus({ preventScroll: true });
              exhibit?.scrollIntoView({ block: "start", behavior: "instant" });
            }}
          >
            装甲部位展示へ <span aria-hidden="true">↓</span>
          </button>
          <SubHeading title="形態とスペック" />
          <div className="rxs-stage-switcher">
            <div
              ref={formTabsRef}
              className="rxs-stage-tabs liquid-swipe-tabs fst-rr-form-tabs"
              role="tablist"
              aria-label="レルムロイヤルの形態"
              aria-describedby="fst-rr-form-hint"
              data-stage={form}
            >
              <RailIndicator />
              {RR_FORM_ORDER.map((key) => (
                <button
                  key={key}
                  id={`fst-rr-form-tab-${key}`}
                  type="button"
                  role="tab"
                  aria-selected={form === key}
                  aria-controls="fst-rr-form-panel"
                  tabIndex={form === key ? 0 : -1}
                  className={form === key ? "is-active" : ""}
                  style={{ ["--liquid-accent" as string]: REALM_ROYAL.forms[key].accent }}
                  onClick={() => setForm(key)}
                  onPointerUp={(event) => releaseControlFocus(event.currentTarget)}
                >
                  <span>{REALM_ROYAL.forms[key].label}</span>
                </button>
              ))}
            </div>
            <p id="fst-rr-form-hint" className="rxs-stage-hint visually-hidden">
              タップ、長押し、または左右へのスライドで切り替え
            </p>

            <div
              id="fst-rr-form-panel"
              className="fst-form-panel"
              role="tabpanel"
              aria-labelledby={`fst-rr-form-tab-${form}`}
              aria-live="polite"
              style={{ ["--fst-accent" as string]: activeForm.accent }}
            >
              <div key={`${form}-copy`} className="fst-form-copy">
                <h3>{activeForm.name}</h3>
                <CallOuts calls={activeForm.calls} label={`${activeForm.name} 変身音声`} />
                <Prose paragraphs={activeForm.body} className="fst-plain" />
              </div>
              <div key={`${form}-specs`} className="fst-form-specs">
                <SpecList rows={activeForm.specs} label={`${activeForm.name} スペック`} />
              </div>
            </div>
          </div>

          <div
            ref={royalArmourRef}
            id="fst-royal-armour"
            role="region"
            aria-label="装甲部位展示"
            tabIndex={-1}
          >
            <SubHeading title="装甲部位展示" />
            {royalOpen && (
              <RoyalExhibitLoader
                form={form}
                imageSet={royalVisualImage}
                onFormChange={(key) => {
                  // Use the existing rail so its lens, keyboard position and specs follow.
                  formTabsRef.current
                    ?.querySelector<HTMLButtonElement>(`#fst-rr-form-tab-${key}`)
                    ?.click();
                }}
              >
                <img
                  src={activeVisual.image}
                  {...royalVisualImage(activeVisual.image, activeVisual.width)}
                  alt={activeVisual.alt}
                  width={activeVisual.width}
                  height={activeVisual.height}
                  loading="lazy"
                  decoding="async"
                />
              </RoyalExhibitLoader>
            )}
          </div>

          <SubHeading title="概要" />
          <Prose paragraphs={REALM_ROYAL.overview} className="fst-plain" />

          <SubHeading title="変身システム" />
          <ArticleGrid
            items={REALM_ROYAL.systems}
            columns={3}
            label="レルムロイヤルの変身システム"
          />
          <SubHeading title="統合演算機構" />
          <ArticleGrid
            items={REALM_ROYAL.computing}
            columns={2}
            label="レルムロイヤルの統合演算機構"
          />
          <SubHeading title="ナノマシン装甲" />
          <ArticleGrid
            items={REALM_ROYAL.armor}
            columns={2}
            label="レルムロイヤルのナノマシン装甲"
          />

          <SubHeading title="能力" />
          <ArticleGrid items={REALM_ROYAL.abilities} columns={3} label="レルムロイヤルの能力" />

          <SubHeading title={REALM_ROYAL.multiType.title} />
          <Prose paragraphs={REALM_ROYAL.multiType.body} className="fst-plain" />

          <SubHeading title="追加武装" />
          <ArticleGrid items={REALM_ROYAL.arsenal} columns={3} label="レルムロイヤル 追加武装" />

          <SubHeading title="必殺技" />
          <div className="fst-finishers">
            {REALM_ROYAL.finishers.map((finisher) => (
              <article key={finisher.name} className="fst-plain">
                <h4>{finisher.name}</h4>
                <CallOuts calls={finisher.calls} label={`${finisher.name} 発動音声`} />
                {finisher.body.map((paragraph, index) => (
                  <p key={index}>{paragraph}</p>
                ))}
              </article>
            ))}
          </div>
        </RiderPickup>
      </section>

      <footer className="rxs-footer fst-footer">
        {/* The finale: the page's two ultimate forms stand either side of
            the closing line, lit from the gold thread (decorative, lazy). */}
        <img
          className="fst-finale-form fst-finale-form-a"
          src={FAR_FROM_SAGA.stages.middle.image}
          {...rexonanceImage(FAR_FROM_SAGA.stages.middle.image)}
          alt=""
          aria-hidden="true"
          width={FAR_FROM_SAGA.stages.middle.width}
          height={FAR_FROM_SAGA.stages.middle.height}
          loading="lazy"
          decoding="async"
        />
        <img
          className="fst-finale-form fst-finale-form-b"
          src={REALM_ROYAL.visuals[0].image}
          {...royalVisualImage(REALM_ROYAL.visuals[0].image, REALM_ROYAL.visuals[0].width)}
          alt=""
          aria-hidden="true"
          width={REALM_ROYAL.visuals[0].width}
          height={REALM_ROYAL.visuals[0].height}
          loading="lazy"
          decoding="async"
        />
        <div>
          <h2>ファイナルステージ、開幕。</h2>
        </div>
        <GuardedLink to="/riders/saga" assets={[]}>
          <span>サーガの人物・能力を見る</span>
          <i aria-hidden="true">↗</i>
        </GuardedLink>
        <GuardedLink to="/riders/realm" assets={[]}>
          <span>レルムの人物・能力を見る</span>
          <i aria-hidden="true">↗</i>
        </GuardedLink>
        <GuardedLink
          to="/world"
          hash="top"
          assets={WORLD_ENTER_ASSETS}
          className="rxs-footer-return dg-control dg-focus"
        >
          <span>メインサイトへ戻る</span>
          <i aria-hidden="true">←</i>
        </GuardedLink>
      </footer>
      <PagePeak />
    </main>
  );
}
