import { MessageCircle } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { PlateSheet, PlateSheetAhead } from "@/components/peak/plate-sheet";
import type { DiscussionTarget } from "@/lib/discussion/contract";
import {
  discussionImageTarget,
  discussionPageTarget,
  isRegisteredDiscussionTarget,
} from "@/lib/discussion/registry";
import { pageGround } from "@/lib/page-grounds";
import { ZEUS_SURFACE_EVENT } from "@/lib/zeus-surface";
import { DiscussionDialog, PageDiscussion } from "./discussion-shell";
import discussionStyles from "@/styles-discussion.css?url";
import { mountDiscussionMarks } from "./discussion-marks";

const IMAGE_ANCHOR = "discussion-picture-";
const NO_MARK = [
  "[data-discussion-ignore]",
  "[data-discussion-image-managed]",
  "[data-discussion-gallery-managed]",
  "[aria-hidden='true']",
  "[hidden]",
  "[inert]",
  ".world-stage-image[data-failed]",
  ".world-stage-image:not([data-layer='current'])",
  "nav",
  "[role='tab']",
  "dialog",
].join(", ");
const POSTER_DOCK_READY = "data-poster-discussion-ready";

interface Picture {
  image: HTMLImageElement;
  source: string;
  dock: HTMLElement | null;
  target: DiscussionTarget;
  title: string;
  anchor: string;
}

const sourceOf = (image: HTMLImageElement) => image.getAttribute("src") || image.currentSrc;
const titleOf = (image: HTMLImageElement) =>
  (
    image.dataset.discussionLabel ||
    image.alt ||
    image.closest("figure")?.querySelector("figcaption")?.textContent ||
    ""
  )
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, 120);

/** What a reader hears of a node: ornaments and hidden lines are left out. */
function spokenText(node: Node): string {
  if (node.nodeType === 3) return node.nodeValue ?? "";
  if (node.nodeType !== 1 || (node as Element).matches("[aria-hidden='true'], [hidden]")) return "";
  return Array.from(node.childNodes, spokenText).join("");
}

/** A heading set over several parts, read as one title: the parts are joined
    with one space (EP.01 HIDE-AND-SEEK, a name and its reading in <small>).
    Only a Japanese part that goes on in the next one stays whole, because the
    site writes those names and sentences without a space everywhere else
    (ファーフロム|サーガ, 世界は、|欺瞞でできている。). A part that only says the
    one before it again, or says it with something added, is left out. Bare text
    over a <br> is one part. */
function headingText(head: Element) {
  const latin = /[!-~]/;
  let title = "";
  let last = "";
  let bare = false;
  for (const node of Array.from(head.childNodes)) {
    const element = node.nodeType === 1;
    const spoken = spokenText(node).replace(/\s+/g, " ");
    const line = spoken.trim();
    if (!line) {
      // A written space stays; a <br>, a <wbr> and an ornament add nothing.
      if (spoken && title) title += " ";
      continue;
    }
    if (element && last && line.startsWith(last)) continue;
    const runsOn = bare && !element;
    const apart =
      !runsOn &&
      ((element && (node as Element).matches("small")) ||
        latin.test(title.slice(-1)) ||
        latin.test(line[0]));
    title += (title && apart ? " " : "") + spoken;
    last = runsOn ? last + line : line;
    bare = !element;
  }
  return title.replace(/\s+/g, " ").trim();
}

function pageTitle() {
  const head = document.querySelector("main h1:not([aria-hidden='true'])");
  return (
    (head && headingText(head)) ||
    document.title.split(/\s*[|｜]\s*/)[0] ||
    "ページ"
  ).slice(0, 120);
}

function useSitePictures(pathname: string) {
  const [pictures, setPictures] = useState<Picture[]>([]);
  useEffect(() => {
    const page = discussionPageTarget(pathname);
    if (!page || page === "page:gallery") {
      // Don't carry the last page's pictures (and its picture index) here.
      setPictures((previous) => (previous.length ? [] : previous));
      return;
    }
    let frame = 0;
    let revision = 0;
    let live = true;
    // A poster change shouldn't parse all the page's unchanged image URLs
    // again. Keep identities only for live elements, never cache a failed read.
    const known = new WeakMap<HTMLImageElement, { source: string; target: DiscussionTarget | null }>();
    const scan = async () => {
      frame = 0;
      const current = ++revision;
      const images = Array.from(document.querySelectorAll<HTMLImageElement>("main img")).filter(
        (image) => !image.closest(NO_MARK) && titleOf(image) && sourceOf(image),
      );
      const pending: Promise<void>[] = [];
      for (const image of images) {
        const source = sourceOf(image);
        if (known.get(image)?.source === source) continue;
        pending.push(
          discussionImageTarget(source).then((target) => {
            if (live && image.isConnected && source === sourceOf(image)) known.set(image, { source, target });
          }).catch(() => {
            // The next image change or online event will retry this source.
          }),
        );
      }
      if (pending.length) await Promise.all(pending);
      if (!live || current !== revision) return;
      const counts = new Map<DiscussionTarget, number>();
      const next = images.flatMap((image) => {
        const record = known.get(image);
        if (!record?.target || record.source !== sourceOf(image) || !image.isConnected || image.closest(NO_MARK)) return [];
        const { source, target } = record;
        const occurrence = (counts.get(target) ?? 0) + 1;
        counts.set(target, occurrence);
        const dock =
          image.closest(".artwork-stage__aperture")
            ?.closest(".artwork-stage__visual")
            ?.querySelector<HTMLElement>("[data-poster-discussion-slot]") ?? null;
        if (dock && !dock.hasAttribute(POSTER_DOCK_READY)) return [];
        return [
          {
            image,
            source,
            dock,
            target,
            title: titleOf(image),
            anchor: `${IMAGE_ANCHOR}${target.slice("image:".length)}~${occurrence}`,
          },
        ];
      });
      setPictures((previous) =>
        previous.length === next.length &&
        previous.every(
          (picture, index) =>
            picture.image === next[index].image &&
            picture.source === next[index].source &&
            picture.anchor === next[index].anchor &&
            picture.dock === next[index].dock &&
            picture.title === next[index].title,
        )
          ? previous
          : next,
      );
    };
    const schedule = () => {
      if (frame) return;
      revision++; // Retire pending work immediately, before the scheduled paint.
      frame = window.requestAnimationFrame(() => void scan());
    };
    // The menu, status layer and dialogs also change images. None belong to
    // this page's index. A whole new <main> can still arrive beneath body.
    const affectsPictures = (record: MutationRecord) => {
      if (record.attributeName === POSTER_DOCK_READY) return true;
      const parent = record.target;
      if (!(parent instanceof Element)) return false;
      if (record.type === "attributes") {
        if (!parent.closest("main")) return !!parent.querySelector("main");
        return parent.matches("img") || !!parent.querySelector("img");
      }
      const selector = parent.closest("main") ? "img, [data-poster-discussion-slot]" : "main";
      for (const nodes of [record.addedNodes, record.removedNodes]) {
        for (const node of nodes) {
          if (node instanceof Element && (node.matches(selector) || node.querySelector(selector))) return true;
        }
      }
      return false;
    };
    const observer = new MutationObserver((records) => {
      if (records.some(affectsPictures)) schedule();
    });
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: [
        "src", "srcset", "alt", "hidden", "aria-hidden", "inert", "data-failed", "data-layer",
        "data-discussion-label", "data-discussion-ignore", "data-discussion-image-managed",
        "data-discussion-gallery-managed", POSTER_DOCK_READY,
      ],
    });
    window.addEventListener("online", schedule);
    schedule();
    return () => {
      window.removeEventListener("online", schedule);
      live = false;
      observer.disconnect();
      window.cancelAnimationFrame(frame);
    };
  }, [pathname]);
  return pictures;
}

function isCurrentPicture({ image, source }: Picture) {
  return image.isConnected && sourceOf(image) === source && !image.closest(NO_MARK);
}

function PictureMarks({
  pictures,
  open,
}: {
  pictures: Picture[];
  open: (picture: Picture, trigger: HTMLButtonElement) => void;
}) {
  const layer = useRef<HTMLDivElement>(null);
  const floating = useMemo(() => pictures.filter((picture) => !picture.dock), [pictures]);
  useEffect(() => {
    const host = layer.current;
    if (!host || !floating.length) return;
    // The round button chose its place before these came: it looks again.
    return mountDiscussionMarks(host, floating.map(({ image }) => image), NO_MARK, () =>
      document.dispatchEvent(new Event(ZEUS_SURFACE_EVENT)),
    );
  }, [floating]);

  function mark(picture: Picture) {
    return (
      <button
        className={`discussion-trigger ${picture.dock ? "discussion-poster-mark" : "discussion-floating-mark"}`}
        key={picture.anchor}
        type="button"
        hidden={!picture.dock}
        aria-haspopup="dialog"
        aria-label={`${picture.title}のコメントを開く`}
        onClick={(event) => {
          if (isCurrentPicture(picture)) {
            open(picture, event.currentTarget);
          }
        }}
      >
        <span>
          <MessageCircle size={18} aria-hidden="true" />
        </span>
      </button>
    );
  }

  return (
    <>
      {floating.length > 0 &&
        createPortal(
          <div className="discussion-mark-layer" ref={layer}>{floating.map(mark)}</div>,
          document.body,
        )}
      {pictures.map((picture) =>
        picture.dock?.hasAttribute(POSTER_DOCK_READY)
          ? createPortal(mark(picture), picture.dock, picture.anchor)
          : null,
      )}
    </>
  );
}

type OpenPicture = Pick<Picture, "target" | "title" | "anchor">;

// A fresh document shows the first still, even when the login link came
// from another tab. Only a thumbnail belonging to this episode can reveal
// the missing picture. The normal scan then opens its actual comment button.
async function episodePictureTab(episode: Element, anchor: string, pictures: readonly Picture[]) {
  const match = /^([\w-]+)~([1-9]\d*)$/.exec(anchor.slice(IMAGE_ANCHOR.length));
  if (!match || !pictures.length) return;
  const target = `image:${match[1]}`;
  for (const strip of episode.querySelectorAll(".ep-glimpse-strip[role=tablist]")) {
    const panel = strip.parentElement?.querySelector(".ep-glimpse-stage");
    if (!panel || panel.closest(NO_MARK)) continue;
    // The cover and a gallery still can refer to the same work. Match its
    // occurrence in document order, just as the picture index does.
    const earlier = pictures.filter((item) =>
      item.target === target && isCurrentPicture(item) &&
      (item.image.compareDocumentPosition(panel) & Node.DOCUMENT_POSITION_FOLLOWING),
    );
    if (earlier.length + 1 !== Number(match[2])) continue;
    for (const tab of strip.querySelectorAll<HTMLButtonElement>('button[role=tab][aria-selected="false"]')) {
      const image = tab.querySelector("img");
      if (image && (await discussionImageTarget(sourceOf(image)).catch(() => null)) === target) return tab;
    }
  }
}

function SiteDiscussion({ pathname }: { pathname: string }) {
  const target = discussionPageTarget(pathname);
  const pictures = useSitePictures(pathname);
  const [active, setActive] = useState<OpenPicture | null>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const index = useRef<HTMLDetailsElement>(null);
  const restoredHash = useRef("");
  const focusFrame = useRef<number | null>(null);

  const cancelFocusReturn = useCallback(() => {
    if (focusFrame.current !== null) window.cancelAnimationFrame(focusFrame.current);
    focusFrame.current = null;
  }, []);
  useEffect(() => cancelFocusReturn, [pathname, cancelFocusReturn]);

  const nativePage = target === "page:gallery" || target === "page:world-ep-06";

  const open = useCallback((picture: OpenPicture, button: HTMLElement | null) => {
    cancelFocusReturn();
    trigger.current = button;
    const { target, title, anchor } = picture;
    setActive({ target, title, anchor });
  }, [cancelFocusReturn]);

  useEffect(() => {
    let live = true;
    let pending: AbortController | undefined;
    const restore = async () => {
      pending?.abort();
      const anchor = window.location.hash.slice(1);
      if (anchor === restoredHash.current) return;
      if (!anchor.startsWith(IMAGE_ANCHOR)) {
        restoredHash.current = anchor;
        setActive(null);
        return;
      }
      const picture = pictures.find(
        (item) => item.anchor === anchor && isCurrentPicture(item),
      );
      // A manager dossier renders its commentable artwork in the page. Wait
      // for its scan instead of opening an unrelated globally registered image.
      if (!picture && document.querySelector("main.manager-page")) {
        restoredHash.current = "";
        setActive(null);
        const episode = document.querySelector("main.episode-page");
        if (episode) {
          // A new selection wins even when the registry is still loading.
          const request = new AbortController();
          pending = request;
          const cancel = () => {
            if (window.location.hash === `#${anchor}`) restoredHash.current = anchor;
            request.abort();
          };
          const options = { signal: request.signal, capture: true };
          window.addEventListener("pointerdown", cancel, options);
          window.addEventListener("keydown", (event) => {
            // A modifier by itself or text composition isn't a new choice.
            if (event.isComposing || event.keyCode === 229 ||
              /^(Shift|Control|Alt|AltGraph|Meta|CapsLock|NumLock|ScrollLock|Fn|Process|Dead)$/.test(event.key))
              return;
            cancel();
          }, options);
          window.addEventListener("wheel", cancel, { ...options, passive: true });
          const tab = await episodePictureTab(episode, anchor, pictures);
          if (live && !request.signal.aborted && window.location.hash === `#${anchor}` &&
              tab?.isConnected && tab.getAttribute("aria-selected") === "false") tab.click();
        }
        return;
      }
      const id = anchor.slice(IMAGE_ANCHOR.length).replace(/~\d+$/, "");
      const imageTarget = `image:${id}` as const;
      if (!picture && !(await isRegisteredDiscussionTarget(imageTarget).catch(() => false))) return;
      if (!live || window.location.hash !== `#${anchor}`) return;
      restoredHash.current = anchor;
      picture?.image.scrollIntoView({ block: "center", behavior: "instant" });
      const selected = picture?.image.closest(".ep-glimpse")
        ?.querySelector<HTMLElement>('.ep-glimpse-strip [role=tab][aria-selected="true"]');
      open(picture ?? { target: imageTarget, title: "画像", anchor }, selected ?? null);
    };
    // Hash return needs the current page's image snapshot when one exists.
    const frame = window.requestAnimationFrame(() => void restore());
    const onHashChange = () => void restore();
    window.addEventListener("hashchange", onHashChange);
    return () => {
      live = false;
      pending?.abort();
      window.cancelAnimationFrame(frame);
      window.removeEventListener("hashchange", onHashChange);
    };
  }, [pictures, open]);

  useEffect(() => {
    const onMessage = async (event: MessageEvent) => {
      if (event.origin !== "null" || event.data?.type !== "saga-archive:discussion") return;
      const frame = document.querySelector<HTMLIFrameElement>("iframe[data-discussion-archive]");
      if (!frame?.contentWindow || event.source !== frame.contentWindow) return;
      const { source, title } = event.data;
      if (typeof source !== "string" || !/^\/archive-media\/[a-z0-9.-]+$/i.test(source)) return;
      const registered = await discussionImageTarget(source).catch(() => null);
      if (!registered || !frame.isConnected) return;
      open(
        {
          target: registered,
          title: typeof title === "string" ? title.trim().slice(0, 120) || "画像" : "画像",
          anchor: `${IMAGE_ANCHOR}${registered.slice("image:".length)}~1`,
        },
        frame,
      );
    };
    if (pathname !== "/form-archive") return;
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [pathname, open]);

  // This part follows every page, a moment after its first paint: with it the
  // shared sheet is in the document before a link leads on to a page that needs it.
  const sheet = pathname === "/" ? <PlateSheetAhead /> : <PlateSheet />;
  if (!target) return sheet;
  return (
    <>
      {sheet}
      {!nativePage && <link rel="stylesheet" href={discussionStyles} precedence="discussion" />}
      <PictureMarks pictures={pictures} open={open} />
      {(!nativePage || pictures.length > 0) && (
        <footer
          className="site-discussion"
          style={{ "--pk-end": pageGround(pathname).end } as CSSProperties}
        >
          {/* Keyed: this footer stays mounted from page to page, and the comments
              of the next page must again wait until they are scrolled near. */}
          {!nativePage && <PageDiscussion key={target} target={target} title={pageTitle()} />}
          {pictures.length > 0 && (
            <details className="discussion-picture-index" ref={index}>
              <summary>画像のコメント</summary>
              <ul>
                {pictures.map((picture) => (
                  <li key={picture.anchor}>
                    <button type="button" onClick={(event) => {
                      if (isCurrentPicture(picture)) open(picture, event.currentTarget);
                    }}>
                      {picture.title}
                    </button>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </footer>
      )}
      {active && (
        <DiscussionDialog
          key={active.anchor}
          {...active}
          onClose={(restoreFocus = true) => {
            // A normal close clears its URL without a hashchange. Closing a
            // different thread must not re-arm a return the reader cancelled.
            if (restoredHash.current === active.anchor) restoredHash.current = "";
            setActive(null);
            const previous = trigger.current;
            trigger.current = null;
            if (!restoreFocus) return;
            // Let the image marks reappear after the dialog unlocks. Never
            // move focus back if the reader has already reached another control.
            focusFrame.current = window.requestAnimationFrame(() => {
              focusFrame.current = window.requestAnimationFrame(() => {
                focusFrame.current = null;
                const focused = document.activeElement;
                if (focused && focused !== document.body && focused !== document.documentElement) return;
                if (previous?.isConnected && !previous.hidden)
                  previous.focus({ preventScroll: true });
                else index.current?.querySelector("summary")?.focus({ preventScroll: true });
              });
            });
          }}
        />
      )}
    </>
  );
}

export { SiteDiscussion };
