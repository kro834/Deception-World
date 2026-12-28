// A drag across the panel boundary can produce a click on the dialog
// itself. Remember only an uninterrupted press on the backdrop.
type Press = {
  target: EventTarget | null;
  currentTarget: EventTarget;
  type?: string;
  pointerId?: number;
  isPrimary?: boolean;
  button?: number;
  clientX?: number;
  clientY?: number;
};

const pending = new WeakMap<EventTarget, { controller: AbortController; start: Press }>();

function cancel(dialog: EventTarget) {
  pending.get(dialog)?.controller.abort();
  pending.delete(dialog);
}

function moved(start: Press, end: Pick<Press, "clientX" | "clientY">) {
  return Math.hypot(
    (end.clientX ?? 0) - (start.clientX ?? 0),
    (end.clientY ?? 0) - (start.clientY ?? 0),
  ) > 8;
}

export function noteBackdropPress(event: Press, outside = true) {
  const dialog = event.currentTarget;
  cancel(dialog);
  if (!outside || event.target !== dialog || event.isPrimary === false || (event.button ?? 0) !== 0)
    return;

  // Do not retain React's event. A second contact can land on a child
  // that stops propagation, so observe it during capture.
  const { pointerId, clientX, clientY } = event;
  const start = { currentTarget: dialog, target: dialog, pointerId, clientX, clientY };
  const controller = new AbortController();
  pending.set(dialog, { controller, start });
  if (pointerId == null) return;
  const options = { signal: controller.signal, capture: true, passive: true };
  const interrupt = () => cancel(dialog);
  const track = (raw: Event) => {
    const point = raw as PointerEvent;
    if (point.pointerId !== pointerId) return;
    if (moved(start, point)) interrupt();
    else if (point.type === "pointerup") controller.abort();
  };
  dialog.addEventListener("pointerdown", interrupt, options);
  dialog.addEventListener("pointermove", track, options);
  dialog.addEventListener("pointerup", track, options);
  dialog.addEventListener("pointercancel", interrupt, options);
  dialog.addEventListener("contextmenu", interrupt, options);
}

// Gallery consumes pointerup; the other dialogs consume click. Safari
// can deliver the latter as a MouseEvent without the original pointer ID.
export function pressBeganOnBackdrop(event: Press) {
  const press = pending.get(event.currentTarget);
  cancel(event.currentTarget);
  return !!press && event.target === event.currentTarget &&
    (event.type !== "pointerup" || event.pointerId === press.start.pointerId) &&
    !moved(press.start, event);
}
