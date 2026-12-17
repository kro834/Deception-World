import { useEffect, useId, useSyncExternalStore } from "react";
import { useRouterState } from "@tanstack/react-router";
import {
  getIpadMenuServerSnapshot,
  getIpadMenuSnapshot,
  refreshIpadMenuMode,
  setIpadMenuMode,
  subscribeIpadMenuMode,
  watchIpadMenuMode,
} from "@/lib/ipad-menu-mode.js";

/** One controller for route changes, modal locks and personal preferences. */
export function IpadMenuMode() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  useEffect(() => watchIpadMenuMode(), []);
  useEffect(() => refreshIpadMenuMode(), [pathname]);
  return null;
}

/** iPad defaults to compact navigation; an explicit personal OFF is retained. */
export function IpadMenuToggle() {
  const descriptionId = useId();
  const mode = useSyncExternalStore(
    subscribeIpadMenuMode,
    getIpadMenuSnapshot,
    getIpadMenuServerSnapshot,
  );
  if (mode === "unavailable") return null;
  const enabled = mode === "on";
  // One switch row for every setting (2026-12-17): the button is a row of
  // the settings list itself, wearing the shared switch (the same track and
  // knob as シエルボタン and the glass), and its description follows it.
  return (
    <>
      <button
        type="button"
        className="side-panel-zeus-toggle ipad-menu-toggle"
        aria-pressed={enabled}
        aria-describedby={descriptionId}
        onClick={() => setIpadMenuMode(!enabled)}
      >
        <span>
          <b>iPad省スペースメニュー</b>
        </span>
        <i aria-hidden="true">
          <em>{enabled ? "ON" : "OFF"}</em>
          <u />
        </i>
      </button>
      <p id={descriptionId} className="ipad-menu-description">
        iPadでは自動でオンになります。上部のバーが画面外に出ると、小さなメニューボタンに変わります。設定はこのiPadに保存されます。
      </p>
    </>
  );
}
