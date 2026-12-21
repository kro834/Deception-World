import { REXONANCE_PRISM_DRIVER, REXONANCE_PRISM_FIGURE } from "@/lib/rexonance-prism-driver.js";

// A cached image can finish before hydration. A missing or rejected image
// must leave both the assembled suit and its separate buckle in place.
function markReady(image: HTMLImageElement | null) {
  if (image?.complete && image.naturalWidth) image.dataset.ready = "";
}

/** Only the standard suit mounts this pair. At ignition the finished painting
 * takes over the entire silhouette, including its own silver driver. */
export function RexonanceDriver({ hidden }: { hidden?: boolean }) {
  return (
    <>
      <img
        className="rx-prism-driver"
        width={571}
        height={1040}
        src={REXONANCE_PRISM_DRIVER}
        alt=""
        aria-hidden="true"
        draggable={false}
        hidden={hidden}
        onError={(event) => { event.currentTarget.style.visibility = "hidden"; }}
      />
      <img
        ref={markReady}
        className="rx-prism-finish"
        width={1024}
        height={1475}
        src={REXONANCE_PRISM_FIGURE}
        alt=""
        aria-hidden="true"
        draggable={false}
        hidden={hidden}
        decoding="async"
        onLoad={(event) => markReady(event.currentTarget)}
        onError={(event) => { delete event.currentTarget.dataset.ready; }}
      />
    </>
  );
}
