import { useEffect, useState } from "react";
import { readRenderQuality, saveRenderQuality, type RenderQuality } from "@/lib/render-quality";

/** Standalone control for the World menu; parent owns placement. */
export function RenderQualityControl() {
  const [error, setError] = useState("");
  const [quality, setQuality] = useState<RenderQuality>("high");

  useEffect(() => {
    const saved = readRenderQuality();
    setQuality(saved);
    if (saved === "lightweight")
      document.documentElement.setAttribute("data-world-effects", "economy");
    else document.documentElement.removeAttribute("data-world-effects");
  }, []);

  const choose = (next: RenderQuality) => {
    // The choice already in force (shown and saved) needs no save or reload.
    if (next === quality && readRenderQuality() === next) return;
    if (saveRenderQuality(next)) {
      setQuality(next);
      setError("");
      window.location.reload();
    } else setError("描画品質を保存できませんでした。");
  };

  // The menu's one segmented control (2026-12-17), the same track as
  // ガラスの見え方 (button-style-toggle.tsx): its look lives in
  // src/styles-ring-chrome.css and, while the glass is on, in the glass
  // sheet's variant row.
  return (
    <fieldset aria-label="描画品質" className="side-panel-segmented side-panel-quality">
      <legend>描画品質</legend>
      {error && <span role="status">{error}</span>}
      <div className="side-panel-segments side-panel-glass-segments">
        {(
          [
            ["high", "高品質"],
            ["lightweight", "軽量"],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={quality === value}
            onClick={() => choose(value)}
          >
            {label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
