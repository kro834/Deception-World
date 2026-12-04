import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import type { TeloborosForm } from "@/lib/teloboros-artwork";
import { TeloborosFormPlayhead } from "@/lib/teloboros-form-playhead";
import { PORTRAIT, type PortraitSources } from "./use-teloboros-portrait-armor";

const ARMOR_SECTIONS = ["chest", "left-shoulder", "right-shoulder", "helmet", "lower"] as const;
const FORMS = ["max", "ultra"] as const;

export function PortraitArmor({ form, from, sources, onSettle }: {
  form: TeloborosForm;
  from: TeloborosForm;
  sources: PortraitSources;
  onSettle: (form: TeloborosForm) => void;
}) {
  const overlay = useRef<HTMLSpanElement>(null);
  const playhead = useRef<TeloborosFormPlayhead | null>(null);
  if (playhead.current === null) {
    playhead.current = new TeloborosFormPlayhead();
    playhead.current.snap(from === "ultra" ? 1 : 0);
  }
  const [readiness, setReadiness] = useState<"loading" | "ready" | "failed">("loading");

  useEffect(() => {
    const images = overlay.current?.querySelectorAll<HTMLImageElement>(".tb-portrait-armor__anchor");
    if (!images?.length) return;
    let stale = false;
    void Promise.all(Array.from(images, (image) => image.decode())).then(
      () => { if (!stale) setReadiness("ready"); },
      () => { if (!stale) setReadiness("failed"); },
    );
    return () => { stale = true; };
  }, [sources]);

  useLayoutEffect(() => {
    const node = overlay.current;
    if (!node || readiness === "loading") return;
    if (readiness === "failed") {
      onSettle(form);
      return;
    }
    const motion = playhead.current;
    if (!motion) return;
    const end = form === "ultra" ? 1 : 0;
    let previous: number | undefined;
    let frame = 0;
    const paint = (now: number) => {
      const progress = motion.follow(end, previous === undefined ? 0 : now - previous);
      previous = now;
      node.style.setProperty("--tb-armor-progress", String(progress));
      if (motion.settled) onSettle(form);
      else frame = requestAnimationFrame(paint);
    };
    frame = requestAnimationFrame(paint);
    return () => cancelAnimationFrame(frame);
  }, [form, onSettle, readiness]);

  return (
    <span className="tb-portrait-armor" ref={overlay} data-target={form} data-ready={readiness === "ready" ? "" : undefined}
      style={{ "--tb-armor-progress": playhead.current.progress } as CSSProperties} aria-hidden="true">
      <span className="tb-portrait-armor__cover">
        {FORMS.map((shape) => (
          <img
            key={shape}
            className="tb-portrait-armor__anchor"
            data-shape={shape}
            src={sources[shape]}
            width={PORTRAIT.width}
            height={PORTRAIT.height}
            alt=""
          />
        ))}
        {ARMOR_SECTIONS.map((part) => (
          <span key={part} className="tb-portrait-armor__region" data-part={part}>
            {FORMS.map((shape) => (
              <img
                key={shape}
                className="tb-portrait-armor__piece"
                data-part={part}
                data-shape={shape}
                src={sources[shape]}
                width={PORTRAIT.width}
                height={PORTRAIT.height}
                alt=""
              />
            ))}
          </span>
        ))}
      </span>
    </span>
  );
}
