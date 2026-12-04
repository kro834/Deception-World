// The global discussion layer can hydrate while this local route is still
// suspended. A portal may use the slot only after React has claimed it.
function registerPosterDiscussionSlot(slot: HTMLDivElement | null) {
  if (!slot) return;
  slot.setAttribute("data-poster-discussion-ready", "");
  return () => slot.removeAttribute("data-poster-discussion-ready");
}

export function PosterDiscussionSlot() {
  return (
    <div
      ref={registerPosterDiscussionSlot}
      className="poster-discussion-slot"
      data-poster-discussion-slot
    />
  );
}
