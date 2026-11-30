import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "@tanstack/react-router";
import { UiVectorIcon } from "./ui-vector-icon";

// Only names and artwork have been supplied; do not invent profile information.
export const OTHER_ARTWORK = [
  {
    id: "haiku",
    name: "ハイク",
    code: "03",
    image: "/character-haiku-20260923.webp",
    thumb: "/character-haiku-20260923-thumb.webp",
    width: 1052,
    height: 1495,
    position: "50% 18%",
  },
  {
    id: "fable",
    name: "フェイブル",
    code: "04",
    image: "/character-fable-20261017.webp",
    thumb: "/character-fable-20261017-thumb.webp",
    width: 720,
    height: 1280,
    position: "50% 16%",
  },
] as const;

/* The fifth Dog (owner, 2026-11-30: 「第五の"犬"シエルを追加して」, then his
   former page removed). His card in the Dogs tab shows the owner's landscape
   key art, cropped to the foreground figure; it opens his original form
   enlarged. Only his name, his number and the two pictures were supplied. */
export const DOG_ARTWORK = {
  id: "ciel-dog",
  name: "シエル",
  codeLabel: "FIFTH DOG / 05",
  kicker: "第五の犬・シエル",
  title: "第五の犬・シエル ／ 本来形態",
  image: "/character-ciel-dog-20261130.webp",
  imageSrcSet:
    "/character-ciel-dog-20261130-720.webp 720w, /character-ciel-dog-20261130.webp 1088w, /character-ciel-dog-20261130-original.webp 2048w",
  imageSizes: "(max-width: 760px) 100vw, 720px",
  imageAlt: "第五の犬・シエルの本来形態",
  // The supplied sheet's 「正面」 caption is cropped off (owner, 2026-11-30:
  // 「正面」という文字がありますが写さないでください): 2048 x 2846 of 3072.
  width: 1088,
  height: 1512,
  thumb: "/character-ciel-dog-card-20261130-960.webp",
  thumbSrcSet:
    "/character-ciel-dog-card-20261130-960.webp 960w, /character-ciel-dog-card-20261130.webp 1672w",
  thumbSizes: "(max-width: 760px) 107vw, 860px",
  thumbWidth: 1672,
  thumbHeight: 941,
  position: "84% 22%",
} as const;

type Artwork =
  | (typeof OTHER_ARTWORK)[number]
  | typeof DOG_ARTWORK;

export function OtherArtworkCard({ artwork }: { artwork: Artwork }) {
  const dog = "codeLabel" in artwork ? artwork : null;
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [keyboardFocus, setKeyboardFocus] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const keyboardOpened = useRef(false);
  const backdropPress = useRef<{
    pointerId: number;
    x: number;
    y: number;
    moved: boolean;
  } | null>(null);
  const dialogId = `other-artwork-${artwork.id}`;

  useEffect(() => {
    if (!open || !dialog.current) return;
    if (!dialog.current.open) dialog.current.showModal();
    // WebKit can show a focus ring on the first button even after a touch opening.
    // Start on the labelled dialog; Tab still reaches its close control normally.
    dialog.current.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    // Hash history keeps the World mounted. Dismiss its old image before the
    // restored section appears, without returning focus to the departed card.
    return router.history.subscribe(({ action }) => {
      if (action.type !== "BACK" && action.type !== "FORWARD" && action.type !== "GO") return;
      keyboardOpened.current = false;
      backdropPress.current = null;
      dialog.current?.close();
    });
  }, [open, router]);

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className="other-archive-card other-artwork-card"
        aria-label={`${artwork.name}の画像を拡大`}
        aria-haspopup="dialog"
        aria-controls={open ? dialogId : undefined}
        onClick={(event) => {
          keyboardOpened.current = event.detail === 0;
          setKeyboardFocus(keyboardOpened.current);
          setOpen(true);
        }}
      >
        <img
          src={artwork.thumb}
          srcSet={dog?.thumbSrcSet}
          sizes={dog?.thumbSizes}
          alt={`${artwork.name}のキャラクタービジュアル`}
          width={dog?.thumbWidth ?? artwork.width}
          height={dog?.thumbHeight ?? artwork.height}
          style={{ objectPosition: artwork.position }}
          loading="lazy"
          decoding="async"
        />
        <span className="other-card-shade" aria-hidden="true" />
        {/* The archive's running number (01-06 with the World page's own
            cards): kept while the set keeps it. A Dog keeps his own number. */}
        <span className="other-card-code">
          {dog ? dog.codeLabel : `RELATED / ${"code" in artwork ? artwork.code : ""}`}
        </span>
        <span className="other-card-copy">
          {dog ? <small>{dog.kicker}</small> : null}
          <b>{artwork.name}</b>
          <i>画像を拡大</i>
        </span>
      </button>
      {open &&
        createPortal(
          <dialog
            ref={dialog}
            id={dialogId}
            className="other-artwork-dialog"
            tabIndex={-1}
            autoFocus
            data-input-mode={keyboardFocus ? "keyboard" : "pointer"}
            aria-labelledby={`${dialogId}-title`}
            onKeyDownCapture={(event) => {
              if (["Tab", "Enter", " ", "Escape"].includes(event.key)) {
                keyboardOpened.current = true;
                setKeyboardFocus(true);
              }
            }}
            onPointerDownCapture={(event) => {
              keyboardOpened.current = false;
              setKeyboardFocus(false);
              backdropPress.current =
                event.isPrimary && event.button === 0 && event.target === event.currentTarget
                  ? { pointerId: event.pointerId, x: event.clientX, y: event.clientY, moved: false }
                  : null;
            }}
            onPointerMoveCapture={(event) => {
              const press = backdropPress.current;
              if (press?.pointerId !== event.pointerId) return;
              if (Math.hypot(event.clientX - press.x, event.clientY - press.y) > 8) {
                press.moved = true;
              }
            }}
            onPointerCancelCapture={() => {
              backdropPress.current = null;
            }}
            onClose={() => {
              setOpen(false);
              if (keyboardOpened.current) trigger.current?.focus({ preventScroll: true });
              else trigger.current?.blur();
            }}
            onClick={(event) => {
              // A drag starting on the artwork and ending in the gutter also
              // targets the dialog. Only a stationary gutter press dismisses it.
              const press = backdropPress.current;
              backdropPress.current = null;
              if (
                event.target === event.currentTarget &&
                press &&
                !press.moved &&
                Math.hypot(event.clientX - press.x, event.clientY - press.y) <= 8
              ) {
                dialog.current?.close();
              }
            }}
          >
            <div className="other-artwork-viewer">
              <header>
                <h2 id={`${dialogId}-title`}>{dog ? dog.title : artwork.name}</h2>
                <button
                  type="button"
                  aria-label={`${artwork.name}の画像を閉じる`}
                  onClick={(event) => {
                    keyboardOpened.current = event.detail === 0;
                    dialog.current?.close();
                  }}
                >
                  <span>閉じる</span>
                  <UiVectorIcon kind="close" size={18} />
                </button>
              </header>
              {dog ? (
                <img
                  src={dog.image}
                  srcSet={dog.imageSrcSet}
                  sizes={dog.imageSizes}
                  alt={dog.imageAlt}
                  width={dog.width}
                  height={dog.height}
                  decoding="async"
                />
              ) : (
                <img
                  src={artwork.image}
                  alt={`${artwork.name}のキャラクタービジュアル全体`}
                  width={artwork.width}
                  height={artwork.height}
                  decoding="async"
                />
              )}
            </div>
          </dialog>,
          document.body,
        )}
    </>
  );
}
