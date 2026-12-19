import type { DiscussionTarget } from "@/lib/discussion/contract";

export function discussionAnchor(target: DiscussionTarget) {
  return `discussion-${target.split(":")[1]}`;
}

export function clearDiscussionHash(anchor: string, view: Window) {
  if (view.location.hash !== `#${anchor}`) return;
  const url = new URL(view.location.href);
  url.hash = "";
  view.history.replaceState(view.history.state, "", url);
}

// The picture index may still be loading when another still or the
// episode's own comment button is selected. Keep story and gallery URLs.
export function retireEpisodePictureReturn(view: Window) {
  const hash = view.location.hash;
  if (hash.startsWith("#discussion-picture-")) clearDiscussionHash(hash.slice(1), view);
}
