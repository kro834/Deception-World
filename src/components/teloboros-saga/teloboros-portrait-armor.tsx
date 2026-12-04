import { type TeloborosForm } from "@/lib/teloboros-artwork";
import { PORTRAIT } from "./use-teloboros-portrait-armor";

const ARMOR_SECTIONS = ["chest", "left-shoulder", "right-shoulder", "helmet", "lower"] as const;

export function PortraitArmor({ form, src, onSettle }: {
  form: TeloborosForm;
  src: string;
  onSettle: (form: TeloborosForm) => void;
}) {
  return (
    <span className="tb-portrait-armor" data-target={form} aria-hidden="true">
      <span className="tb-portrait-armor__cover">
        {ARMOR_SECTIONS.map((part) => (
          <img
            key={part}
            className="tb-portrait-armor__piece"
            data-part={part}
            src={src}
            width={PORTRAIT.width}
            height={PORTRAIT.height}
            alt=""
          />
        ))}
      </span>
      <img
        className="tb-portrait-armor__finish"
        src={src}
        width={PORTRAIT.width}
        height={PORTRAIT.height}
        alt=""
        onAnimationEnd={() => onSettle(form)}
      />
    </span>
  );
}
