import entryCss from "./ex-saga-driver-entry.css?inline";

function DriverRail() {
  return (
    <g className="exd-entry-rail">
      <path
        className="exd-entry-shell"
        d="M-16-39h-50l-21-11h-46l-40 34v32l40 34h46l21-11h50V25h-57l-17 9h-35l-32-26V-8l32-26h35l17 9h57Z"
      />
      <path className="exd-entry-guide" d="M-164-10v20l34 31h37m-71-51 34-31h37" />
      <path className="exd-entry-contact" d="M-164-8v16m20-33 12-10m-12 60 12 10" />
    </g>
  );
}

export function ExSagaDriverEntry({
  phase,
  tier = "reduced",
}: {
  phase: "covering" | "revealing";
  tier?: string;
}) {
  return (
    <div className="exd-entry" data-phase={phase} data-tier={tier} aria-hidden="true">
      <style>{entryCss}</style>
      <div className="exd-entry-light" />
      <svg className="exd-entry-diagram" viewBox="0 0 480 254" focusable="false">
        <path className="exd-entry-axis" d="M24 127H456M240 12V242M126 195H354M126 59H354" />
        <g className="exd-entry-ring exd-entry-ring-outer">
          <circle cx="240" cy="127" r="93" />
          <path d="M240 24v20m103 83h-20m-83 103v-20m-103-83h20" />
          <path d="m184 71-5-5m117 5 5-5m-5 117 5 5m-117-5-5 5" />
        </g>
        <g className="exd-entry-ring exd-entry-ring-inner">
          <circle cx="240" cy="127" r="75" />
          <circle cx="240" cy="127" r="66" />
        </g>
        <g transform="translate(240 127)">
          <DriverRail />
          <g transform="scale(-1 1)">
            <DriverRail />
          </g>
          <g className="exd-entry-cartridge">
            <path className="exd-entry-core" d="M-29-25h58L48-9V9L29 25h-58L-48 9V-9Z" />
            <path className="exd-entry-core-face" d="M-25-16h50L36-6V6L25 16h-50L-36 6V-6Z" />
            <path className="exd-entry-contact" d="M-52 0h15m74 0h15" />
            <circle className="exd-entry-reactor" r="5" />
          </g>
        </g>
      </svg>
    </div>
  );
}
