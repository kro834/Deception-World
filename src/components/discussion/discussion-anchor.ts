import type { DiscussionTarget } from "@/lib/discussion/contract";

export function discussionAnchor(target: DiscussionTarget) {
  return `discussion-${target.split(":")[1]}`;
}
