type UiVectorIconKind =
  | "arrow-down-left"
  | "arrow-left"
  | "arrow-right"
  | "close"
  | "plus"
  | "reset"
  | "shuffle"
  | "zoom";

type UiVectorIconProps = {
  className?: string;
  kind: UiVectorIconKind;
  size?: number;
};

const PATHS: Record<UiVectorIconKind, string> = {
  "arrow-down-left": "M18 6 6 18m0-8v8h8",
  "arrow-left": "M19 12H5m6-6-6 6 6 6",
  "arrow-right": "M5 12h14m-6-6 6 6-6 6",
  close: "M6.5 6.5l11 11m0-11-11 11",
  plus: "M12 5.5v13M5.5 12h13",
  reset: "M5 6v12m14-6H6m6-6-6 6 6 6",
  shuffle: "M3 6h2.5c5 0 8 12 13 12H21m-3-3 3 3-3 3M3 18h2.5c1.7 0 3.2-1.45 4.7-3.4m3.6-5.2C15.3 7.45 16.8 6 18.5 6H21m-3-3 3 3-3 3",
  zoom: "M10.5 4.5a6 6 0 1 0 0 12 6 6 0 0 0 0-12Zm4.3 10.3L19.5 19.5M10.5 8v5M8 10.5h5",
};

export function UiVectorIcon({ className = "", kind, size = 18 }: UiVectorIconProps) {
  return (
    <svg
      className={`ui-vector-icon ${className}`.trim()}
      viewBox="0 0 24 24"
      width={size}
      height={size}
      aria-hidden="true"
      focusable="false"
    >
      <path
        d={PATHS[kind]}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
