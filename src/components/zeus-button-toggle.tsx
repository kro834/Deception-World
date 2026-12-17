import { createContext, useContext, useSyncExternalStore } from "react";
import { sharedZeusButtonContext, type ZeusButtonSettings } from "@/lib/zeus-button-context";

const ZeusButtonContext = sharedZeusButtonContext ?? createContext<ZeusButtonSettings | null>(null);
const unchanging = () => () => {};

export function ZeusButtonToggle() {
  const shared = useContext(ZeusButtonContext);
  const enabled = useSyncExternalStore(
    shared?.subscribe ?? unchanging,
    () => shared?.enabled ?? true,
    () => true,
  );
  if (!shared) return null;
  const settings = { enabled, setEnabled: shared.setEnabled };
  return (
    <button
      type="button"
      className="side-panel-zeus-toggle"
      aria-pressed={settings.enabled}
      onClick={() => settings.setEnabled(!settings.enabled)}
    >
      <span>
        <b>シエルボタン</b>
        <small>常駐ナビゲーション</small>
      </span>
      <i aria-hidden="true">
        <em>{settings.enabled ? "ON" : "OFF"}</em>
        <u />
      </i>
    </button>
  );
}
