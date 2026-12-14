import { MessageCircle } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { DiscussionTarget } from "@/lib/discussion/contract";
import {
  discussionImageTarget,
  discussionPageTarget,
  isRegisteredDiscussionTarget,
} from "@/lib/discussion/registry";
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

function pageTitle() {
  const head = document.querySelector("main h1:not([aria-hidden='true'])");
  return (
    head?.textContent?.trim().replace(/\s+/g, " ") ||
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
    const scan = async () => {
      frame = 0;
      const current = ++revision;
      const images = Array.from(document.querySelectorAll<HTMLImageElement>("main img")).filter(
        (image) => !image.closest(NO_MARK) && titleOf(image) && sourceOf(image),
      );
      const targets = await Promise.all(
        images.map((image) => discussionImageTarget(sourceOf(image)).catch(() => null)),
      );
      if (!live || current !== revision) return;
      const counts = new Map<DiscussionTarget, number>();
      const next = images.flatMap((image, index) => {
        const target = targets[index];
        if (!target || !image.isConnected || image.closest(NO_MARK)) return [];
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
            picture.anchor === next[index].anchor &&
            picture.dock === next[index].dock &&
            picture.title === next[index].title,
        )
          ? previous
          : next,
      );
    };
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(() => void scan());
    };
    const containsImage = (node: Node) =>
      node instanceof Element && (node.matches("img, main") || node.querySelector("img") !== null);
    const observer = new MutationObserver((records) => {
      if (
        records.some((record) =>
          record.type === "attributes"
            ? record.attributeName === POSTER_DOCK_READY || containsImage(record.target)
            : Array.from(record.addedNodes).some(containsImage) ||
              Array.from(record.removedNodes).some(containsImage),
        )
      )
        schedule();
    });
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: [
        "src", "srcset", "alt", "hidden", "aria-hidden", "inert", "data-failed", POSTER_DOCK_READY,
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
    return mountDiscussionMarks(host, floating.map(({ image }) => image), NO_MARK);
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
          if (picture.image.isConnected && !picture.image.closest(NO_MARK)) {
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

type OpenPicture = Omit<Picture, "image" | "dock">;

function SiteDiscussion({ pathname }: { pathname: string }) {
  const target = discussionPageTarget(pathname);
  const pictures = useSitePictures(pathname);
  const [active, setActive] = useState<OpenPicture | null>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const index = useRef<HTMLDetailsElement>(null);
  const restoredHash = useRef("");
  const nativePage = target === "page:gallery" || target === "page:world-ep-06";

  function open(picture: OpenPicture, button: HTMLElement | null) {
    trigger.current = button;
    setActive(picture);
  }

  useEffect(() => {
    let live = true;
    const restore = async () => {
      const anchor = window.location.hash.slice(1);
      if (anchor === restoredHash.current) return;
      if (!anchor.startsWith(IMAGE_ANCHOR)) {
        restoredHash.current = anchor;
        setActive(null);
        return;
      }
      const picture = pictures.find(
        (item) => item.anchor === anchor && item.image.isConnected && !item.image.closest(NO_MARK),
      );
      // A manager dossier renders its commentable artwork in the page. Wait
      // for its scan instead of opening an unrelated globally registered image.
      if (!picture && document.querySelector("main.manager-page")) {
        restoredHash.current = "";
        setActive(null);
        return;
      }
      const id = anchor.slice(IMAGE_ANCHOR.length).replace(/~\d+$/, "");
      const imageTarget = `image:${id}` as const;
      if (!picture && !(await isRegisteredDiscussionTarget(imageTarget).catch(() => false))) return;
      if (!live || window.location.hash !== `#${anchor}`) return;
      restoredHash.current = anchor;
      picture?.image.scrollIntoView({ block: "center", behavior: "instant" });
      open(picture ?? { target: imageTarget, title: "画像", anchor }, null);
    };
    // Hash return needs the current page's image snapshot when one exists.
    const frame = window.requestAnimationFrame(() => void restore());
    const onHashChange = () => void restore();
    window.addEventListener("hashchange", onHashChange);
    return () => {
      live = false;
      window.cancelAnimationFrame(frame);
      window.removeEventListener("hashchange", onHashChange);
    };
  }, [pictures]);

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
  }, [pathname]);

  if (!target) return null;
  return (
    <>
      {!nativePage && <link rel="stylesheet" href={discussionStyles} precedence="discussion" />}
      <PictureMarks pictures={pictures} open={open} />
      {(!nativePage || pictures.length > 0) && (
        <footer className="site-discussion">
          {/* Keyed: this footer stays mounted from page to page, and the comments
              of the next page must again wait until they are scrolled near. */}
          {!nativePage && <PageDiscussion key={target} target={target} title={pageTitle()} />}
          {pictures.length > 0 && (
            <details className="discussion-picture-index" ref={index}>
              <summary>画像のコメント</summary>
              <ul>
                {pictures.map((picture) => (
                  <li key={picture.anchor}>
                    <button type="button" onClick={(event) => open(picture, event.currentTarget)}>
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
            // Closing replaces the URL without a hashchange. The same return
            // link must be usable again after that replacement.
            restoredHash.current = "";
            setActive(null);
            if (!restoreFocus) return;
            window.requestAnimationFrame(() => {
              window.requestAnimationFrame(() => {
                const previous = trigger.current;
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
