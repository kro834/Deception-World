import { useCallback, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import {
  getButtonStyleServerSnapshot,
  getButtonStyleStatusSnapshot,
  getGlassVariantServerSnapshot,
  getGlassVariantSnapshot,
  setButtonStyle,
  setGlassVariant,
  subscribeButtonStyle,
} from "@/lib/button-style.js";

const VARIANTS = [
  ["clear", "クリア"],
  ["tinted", "ティント"],
] as const;

function revealSetting(control: HTMLElement, restoreFocus = false) {
  const panel = control.closest<HTMLElement>("#site-side-panel");
  if (panel?.dataset.open !== "true" || panel.dataset.orbitRegion !== "system") return;
  if (restoreFocus) control.focus({ preventScroll: true });
  if (control.ownerDocument.activeElement !== control) return;

  // Only move the menu. The compact layout draws the title and dial on
  // the sticky head even on tablets without explicit scroll padding.
  const bounds = panel.getBoundingClientRect();
  const rect = control.getBoundingClientRect();
  const padding = getComputedStyle(panel);
  const head = panel.querySelector(".side-panel-head");
  const inset = (edge: string, pseudo: string) => {
    const plate = head && getComputedStyle(head, pseudo);
    const gap = parseFloat(edge) || 0;
    if (!plate || plate.content === "none" || plate.display === "none") return gap;
    return Math.max(gap, parseFloat(plate.height) || 0);
  };
  const top = bounds.top + inset(padding.scrollPaddingTop, "::before");
  const bottom = bounds.bottom - inset(padding.scrollPaddingBottom, "::after");
  if (rect.top < top) panel.scrollTop += rect.top - top;
  else if (rect.bottom > bottom) panel.scrollTop += rect.bottom - bottom;
}

/**
 * Side-menu switch: the buttons' material. The state lives on <html>.
 * While the glass is on, its variant follows: Clear (the default, the
 * original look) or Tinted (more opaque, higher contrast), as the
 * platform's own Liquid Glass setting offers. The variant is a pair of
 * pressed buttons in a fieldset, so it wears the side menu's glass pill
 * (its look: src/styles-liquid-glass.css, "The variant row").
 */
export function ButtonStyleToggle() {
  const style = useSyncExternalStore(
    subscribeButtonStyle,
    getButtonStyleStatusSnapshot,
    getButtonStyleServerSnapshot,
  );
  const variant = useSyncExternalStore(
    subscribeButtonStyle,
    getGlassVariantSnapshot,
    getGlassVariantServerSnapshot,
  );
  const on = style === "liquid";
  const switchRef = useRef<HTMLButtonElement>(null);
  // New controls can push a focused setting below the short landscape menu.
  useLayoutEffect(() => {
    if (!on && style !== "error") return;
    const active = switchRef.current?.ownerDocument.activeElement;
    if (active && active !== switchRef.current && active.closest?.("#command-atlas-system")) {
      revealSetting(active as HTMLElement);
    }
  }, [on, style]);
  const lostFocus = useRef<HTMLButtonElement | null>(null);
  // A storage update can remove a variant just as dismissing a load error
  // removes the fallback button. Ref cleanup still sees the focused node.
  const actionRef = useCallback((button: HTMLButtonElement | null) => {
    if (!button) return;
    return () => {
      if (button.ownerDocument.activeElement === button) lostFocus.current = button;
    };
  }, []);
  useLayoutEffect(() => {
    const removed = lostFocus.current;
    lostFocus.current = null;
    if (!removed || removed.isConnected || !switchRef.current) return;
    const doc = removed.ownerDocument;
    if (doc.activeElement === doc.body) revealSetting(switchRef.current, true);
  });

  return (
    <>
      <button
        ref={switchRef}
        type="button"
        role="switch"
        aria-checked={on}
        className="side-panel-zeus-toggle side-panel-glass-toggle"
        onClick={() => setButtonStyle(on || style === "pending" ? "default" : "liquid")}
      >
        <span>
          <b>ボタン：リキッドグラス</b>
          <small aria-live="polite">
            {style === "pending" ? "読み込み中 · タップで取消" :
              style === "error" ? "読み込めませんでした · タップで再試行" : "ガラス風の質感"}
          </small>
        </span>
        <i aria-hidden="true">
          <em>{on ? "ON" : "OFF"}</em>
          <u />
        </i>
      </button>
      {style === "error" && (
        <button ref={actionRef} type="button" onClick={() => setButtonStyle("default")}>
          通常表示のままにする
        </button>
      )}
      {on && (
        <fieldset aria-label="ガラスの見え方" className="side-panel-glass-variant side-panel-segmented">
          <legend>ガラスの見え方</legend>
          <div className="side-panel-glass-segments side-panel-segments">
            {VARIANTS.map(([value, label]) => (
              <button
                key={value}
                ref={actionRef}
                type="button"
                aria-pressed={variant === value}
                onClick={() => setGlassVariant(value)}
              >
                {label}
              </button>
            ))}
          </div>
        </fieldset>
      )}
    </>
  );
}
