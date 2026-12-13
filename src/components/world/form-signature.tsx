import { isSignatureForm, type FormTheme } from "./form-signature-state";

/** Code-native ornament: the supplied artwork and all reading text stay intact. */
export function FormSignature({ theme }: { theme?: FormTheme }) {
  if (!isSignatureForm(theme)) return null;
  return (
    <div className="form-signature" aria-hidden="true">
      <span className="form-signature-seal">{theme === "explom" ? "EXPLOM" : "犭"}</span>
      <i className="form-signature-trace is-first" />
      <i className="form-signature-trace is-second" />
      <i className="form-signature-trace is-third" />
      <i className="form-signature-flare" />
    </div>
  );
}

// A costly first paint can leave the document timeline behind wall time.
// Keep the ornament within its authored duration, even after a stalled frame.
export function settleSignature(dialog: HTMLDialogElement) {
  const ornament = dialog.querySelector(".form-pickup-panel > .form-signature");
  const animations = ornament
    ?.getAnimations?.({ subtree: true })
    .filter((a) => "animationName" in a && String(a.animationName).startsWith("signature-"));
  if (!animations?.length) return;
  const duration = Math.max(
    ...animations.map((a) => Number(a.effect?.getComputedTiming().endTime)),
  );
  if (!Number.isFinite(duration)) return;
  const timer = window.setTimeout(() => {
    if (!dialog.open || !dialog.isConnected) return;
    for (const animation of animations) {
      if (animation.playState === "running" && animation.playbackRate > 0) animation.finish();
    }
  }, Math.ceil(duration));
  return () => window.clearTimeout(timer);
}
