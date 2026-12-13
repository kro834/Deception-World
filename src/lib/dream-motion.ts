/** The Dream page's rendering policy, independent of the visitor's own motion choice. */
export function isDreamMotionLimited() {
  const { worldEffects, motionEnabled } = document.documentElement.dataset;
  return (
    worldEffects === "economy" ||
    worldEffects === "saver" ||
    worldEffects === "static" ||
    motionEnabled === "false"
  );
}
