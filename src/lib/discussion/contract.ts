export const DISCUSSION_BODY_MAX = 1_000;
export const DISCUSSION_REASON_MAX = 300;

// Text made only of white space and characters that draw nothing (zero-width
// spaces and joiners, the word joiner, a byte-order mark, a soft hyphen,
// variation selectors...) shows as a blank comment: the form and the server
// both take it as empty.
const BLANK_DISCUSSION_TEXT = /^[\s\p{Default_Ignorable_Code_Point}]*$/u;
export function isBlankDiscussionText(value: string) {
  return BLANK_DISCUSSION_TEXT.test(value);
}

export const DISCUSSION_EPISODE_TARGET = "page:world-ep-06";
export const DISCUSSION_GALLERY_TARGET = "image:gallery-g68";
export const DISCUSSION_GALLERY_WORK_ID = "g68";

const episodeImages = {
  "/episode-06-rexonance.webp": { target: "image:ep06-cover", anchor: "discussion-ep06-cover" },
  "/episodes/06/still-01.webp": {
    target: "image:ep06-still-01",
    anchor: "discussion-ep06-still-01",
  },
  "/episodes/06/still-02.webp": {
    target: "image:ep06-still-02",
    anchor: "discussion-ep06-still-02",
  },
  "/episodes/06/still-03.webp": {
    target: "image:ep06-still-03",
    anchor: "discussion-ep06-still-03",
  },
  // Same artwork as the cover, with a different return destination.
  "/episodes/06/still-04.webp": { target: "image:ep06-cover", anchor: "discussion-ep06-still-04" },
  "/episodes/06/still-05.webp": {
    target: "image:ep06-still-05",
    anchor: "discussion-ep06-still-05",
  },
  "/episodes/06/still-06.webp": {
    target: "image:ep06-still-06",
    anchor: "discussion-ep06-still-06",
  },
} as const;

export type DiscussionTarget = `page:${string}` | `image:${string}`;

export function discussionEpisodeImage(source: string) {
  return Object.hasOwn(episodeImages, source)
    ? episodeImages[source as keyof typeof episodeImages]
    : null;
}

export interface DiscussionComment {
  id: string;
  authorName: string;
  body: string;
  createdAt: string;
  editedAt: string | null;
  likeCount: number;
}

export interface DiscussionRead {
  commentCount: number;
  likeCount: number;
  comments: DiscussionComment[];
  nextCursor: string | null;
}

export interface DiscussionViewer {
  signedIn: boolean;
  canModerate: boolean;
  liked: boolean;
  likedCommentIds: string[];
  ownCommentIds: string[];
}

export interface DiscussionReport {
  id: string;
  commentId: string;
  body: string;
  reason: string;
  createdAt: string;
  hidden: boolean;
  reportCount: number;
}

export interface DiscussionModeration {
  reports: DiscussionReport[];
  history: Array<{ id: string; commentId: string; hidden: boolean; createdAt: string }>;
}

export interface DiscussionMutationResult {
  ok: true;
  likeCount?: number;
}

export type DiscussionMutation = {
  target: DiscussionTarget;
} & (
  | { action: "post"; body: string; requestId: string }
  | { action: "edit"; commentId: string; body: string }
  | { action: "delete"; commentId: string }
  | { action: "like"; commentId?: string; liked: boolean }
  | { action: "report"; commentId: string; reason: string }
  | { action: "hide" | "restore"; commentId: string }
);
