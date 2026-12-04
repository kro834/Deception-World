// A click whose press began inside a dialog's panel and ended on its backdrop
// (a text selection dragged out of the copy) is dispatched on the dialog
// itself, the nearest common ancestor. Only a press that began on the dialog
// surface may dismiss it, as in the quick search and the gallery viewer.
type Press = { target: EventTarget | null; currentTarget: EventTarget };

const pressedOnBackdrop = new WeakSet<EventTarget>();

/** onPointerDown of the <dialog>: remember whether the press began on it. */
export function noteBackdropPress(event: Press) {
  if (event.target === event.currentTarget) pressedOnBackdrop.add(event.currentTarget);
  else pressedOnBackdrop.delete(event.currentTarget);
}

/** onClick of the <dialog>: true once, when the press began on its backdrop. */
export function pressBeganOnBackdrop(event: Press) {
  const began = pressedOnBackdrop.has(event.currentTarget);
  pressedOnBackdrop.delete(event.currentTarget);
  return began;
}
