import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "@tanstack/react-router";
import type { DreamReadingRoom } from "./dream-reading-room";
import type { DreamPersonTarget, DreamRoomPosition } from "./dream-reading-room";
import { prepareReadingStyle } from "./dream-reading-style";

/** The room and its styles are fetched only after explicit entry. */
export function DreamReadingLauncher() {
  const router = useRouter();
  const [Room, setRoom] = useState<typeof DreamReadingRoom | null>(null);
  const [open, setOpen] = useState(false);
  const [personTarget, setPersonTarget] = useState<DreamPersonTarget | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const roomPosition = useRef<DreamRoomPosition | null>(null);
  const generation = useRef(0);
  const pending = useRef(false);
  useEffect(() => {
    setReady(true);
    return () => {
      generation.current += 1;
    };
  }, []);
  useEffect(
    () =>
      router.history.subscribe(({ action }) => {
        if (!pending.current || !["BACK", "FORWARD", "GO"].includes(action.type)) return;
        pending.current = false;
        generation.current += 1;
        setBusy(false);
        setFailed(false);
      }),
    [router],
  );
  const enter = async (target: DreamPersonTarget | null = null, source = trigger.current) => {
    opener.current = source;
    setPersonTarget(target);
    const request = ++generation.current;
    pending.current = true;
    setBusy(true);
    setFailed(false);
    try {
      const [module] = await Promise.all([import("./dream-reading-room"), prepareReadingStyle()]);
      if (request !== generation.current) return;
      setRoom(() => module.DreamReadingRoom);
      setOpen(true);
    } catch {
      if (request === generation.current) setFailed(true);
    } finally {
      if (request === generation.current) {
        pending.current = false;
        setBusy(false);
      }
    }
  };
  useEffect(() => {
    const jump = (event: Event) => {
      const target = (event as CustomEvent<DreamPersonTarget>).detail;
      if (target?.id !== "ciel" || target.paragraphId !== "dream-person-ciel-section-2-paragraph-1")
        return;
      void enter(
        target,
        event.target instanceof HTMLButtonElement ? event.target : trigger.current,
      );
    };
    window.addEventListener("dream-research-open-source", jump);
    return () => {
      window.removeEventListener("dream-research-open-source", jump);
    };
  }, []);
  return (
    <div className="dream-reading-entry" id="dream-reading-room-entry" data-dream-reveal>
      <div>
        <h3>物語だけに、灯りを。</h3>
      </div>
      <button
        ref={trigger}
        type="button"
        aria-haspopup="dialog"
        disabled={!ready || busy}
        aria-busy={busy}
        onClick={() => void enter()}
      >
        {busy ? "読書室を準備中" : failed ? "読書室を再読み込み" : "読書室を開く"}
        <span aria-hidden="true"> ↗</span>
      </button>
      {failed ? (
        <p role="status">読み込めませんでした。通常のあらすじは引き続き読めます。</p>
      ) : null}
      {open && Room
        ? createPortal(
            <Room
              trigger={opener.current}
              onClose={(position) => {
                if (position) roomPosition.current = position;
                setOpen(false);
              }}
              personTarget={personTarget}
              resume={roomPosition.current}
            />,
            document.body,
          )
        : null}
    </div>
  );
}
