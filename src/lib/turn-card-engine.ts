/* The cast turn's engine (手首で裏返す, owner 2026-12-03: 「案３と案５を実装して」).
   Every person portrait of a mounted group turns over to its rider side,
   one after another like pages, when the visitor draws a finger across a
   card's lit free edge, taps it (click, Enter, Space) or turns the wrist.

   Rest is pure CSS: both faces are in the markup and html[data-side] picks
   one, so nothing here runs while nothing turns (no rAF loop, no observer
   work per frame). A turn is WAAPI on transform and opacity only, built
   from module-level keyframe constants; a drag writes currentTime numbers.
   The 3D layer of a card uses no preserve-3d and no backface culling (which
   face shows is an opacity step at 90°), so WebKit's flattening under the
   panel's clip cannot break it. */
import {
  CAST_SIDE_ATTRIBUTE,
  readCastSide,
  writeCastSide,
  type CastSide,
} from "./cast-side";
import { armWristTurn, setWristWatch } from "./turn-card-motion";

export const TURN_MS = 640;
export const TURN_STAGGER_MS = 120;
export const TURN_THROTTLE_MS = 1000;
export const DRAG_COMMIT = 0.28;
export const DRAG_START_PX = 6;
export const REDUCED_FADE_MS = 180;
export const WARM_WAIT_MS = 250;
/** Sine in-out on the whole turn, so keyframe offset o is the angle 180·o. */
export const TURN_EASING = "cubic-bezier(0.37, 0, 0.63, 1)";

type Frames = Keyframe[];
/* Human → rider plays these forwards; rider → human plays them reversed. */
export const KF_LEAF: Frames = [{ transform: "rotateY(0deg)" }, { transform: "rotateY(-180deg)" }];
export const KF_FACE_FRONT: Frames = [
  { opacity: 1, offset: 0 },
  { opacity: 1, offset: 0.5 },
  { opacity: 0, offset: 0.5 },
  { opacity: 0, offset: 1 },
];
export const KF_FACE_BACK: Frames = [
  { opacity: 0, offset: 0 },
  { opacity: 0, offset: 0.5 },
  { opacity: 1, offset: 0.5 },
  { opacity: 1, offset: 1 },
];
export const KF_SPINE: Frames = [
  { transform: "scaleX(0)", opacity: 0, offset: 0 },
  { transform: "scaleX(1)", opacity: 1, offset: 0.5 },
  { transform: "scaleX(0)", opacity: 0, offset: 1 },
];
/* The page lifting off the rider half, and landing on the person half. */
export const KF_SHADE_UNDER_LIFT: Frames = [
  { opacity: 0, offset: 0 },
  { opacity: 0.72, offset: 0.08 },
  { opacity: 0, offset: 0.5 },
  { opacity: 0, offset: 1 },
];
export const KF_SHADE_UNDER_LAND: Frames = [
  { opacity: 0, offset: 0 },
  { opacity: 0, offset: 0.5 },
  { opacity: 0.72, offset: 0.92 },
  { opacity: 0, offset: 1 },
];
export const KF_SHADE_LEAF: Frames = [
  { opacity: 0, offset: 0 },
  { opacity: 0.5, offset: 0.5 },
  { opacity: 0, offset: 1 },
];
/* The lit free edge leaves the person side at once and finds the rider side
   at the end. */
export const KF_LIT_FROM: Frames = [
  { opacity: 1, offset: 0 },
  { opacity: 0, offset: 0.06 },
  { opacity: 0, offset: 1 },
];
export const KF_LIT_TO: Frames = [
  { opacity: 0, offset: 0 },
  { opacity: 0, offset: 0.94 },
  { opacity: 1, offset: 1 },
];
/* The names share one box: the old one goes before the new one comes, so
   the two never show over each other (either way round). */
export const KF_NAME_FROM: Frames = [
  { opacity: 1, offset: 0 },
  { opacity: 1, offset: 0.42 },
  { opacity: 0, offset: 0.5 },
  { opacity: 0, offset: 1 },
];
export const KF_NAME_TO: Frames = [
  { opacity: 0, offset: 0 },
  { opacity: 0, offset: 0.5 },
  { opacity: 1, offset: 0.58 },
  { opacity: 1, offset: 1 },
];
/* A label that names both sides: the emphasis moves (as in the approved
   picture, the side shown full, the other at 0.62). */
export const KF_PART_DIM: Frames = [
  { opacity: 1, offset: 0 },
  { opacity: 1, offset: 0.42 },
  { opacity: 0.62, offset: 0.58 },
  { opacity: 0.62, offset: 1 },
];
export const KF_PART_LIT: Frames = [
  { opacity: 0.62, offset: 0 },
  { opacity: 0.62, offset: 0.42 },
  { opacity: 1, offset: 0.58 },
  { opacity: 1, offset: 1 },
];
/* The 六詠 ring's track lights behind the pages: a stretch of it once the
   portrait at its far end has stood up (and goes dark, on the way back,
   just before that portrait stands up again). */
export const KF_TRACK_LIT: Frames = [
  { opacity: 0, offset: 0 },
  { opacity: 0, offset: 0.5 },
  { opacity: 1, offset: 0.62 },
  { opacity: 1, offset: 1 },
];
/* Reduced motion: the two faces cross-fade, no 3D. */
export const KF_FADE_OUT: Frames = [{ opacity: 1 }, { opacity: 0 }];
export const KF_FADE_IN: Frames = [{ opacity: 0 }, { opacity: 1 }];

export const TURN_KEYFRAMES = {
  KF_LEAF,
  KF_FACE_FRONT,
  KF_FACE_BACK,
  KF_SPINE,
  KF_SHADE_UNDER_LIFT,
  KF_SHADE_UNDER_LAND,
  KF_SHADE_LEAF,
  KF_LIT_FROM,
  KF_LIT_TO,
  KF_NAME_FROM,
  KF_NAME_TO,
  KF_PART_DIM,
  KF_PART_LIT,
  KF_TRACK_LIT,
  KF_FADE_OUT,
  KF_FADE_IN,
};

type Mode = "turn" | "fade";

type Card = {
  card: HTMLElement;
  holder: HTMLElement;
  layer: HTMLElement | null;
  restHuman: HTMLImageElement | null;
  restRider: HTMLImageElement | null;
  /** The layer's four half pictures (spans drawn with the rest face's
      picture as a background, so no image element waits without a src). */
  halvesHuman: HTMLElement[];
  halvesRider: HTMLElement[];
  leaf: HTMLElement | null;
  faceFront: HTMLElement | null;
  faceBack: HTMLElement | null;
  spine: HTMLElement | null;
  shadeBaseRider: HTMLElement | null;
  shadeBaseHuman: HTMLElement | null;
  shadeLeaf: HTMLElement | null;
  litHuman: HTMLElement | null;
  litRider: HTMLElement | null;
  /** The rider side's gold rim (the 六詠 ring). */
  rim: HTMLElement | null;
  nameHuman: HTMLElement | null;
  nameRider: HTMLElement | null;
  /** A label naming both sides: [person part, rider part]. */
  parts: [HTMLElement, HTMLElement] | null;
  warm: Promise<void> | null;
  warmKey: string;
};

type Turn = {
  to: CastSide;
  mode: Mode;
  cards: Card[];
  roots: HTMLElement[];
  animations: Animation[];
  total: number;
  progress: number;
  dragging: boolean;
  settling: boolean;
  /** Where a settling turn is heading: true for the other side. */
  committing: boolean;
};

type Group = { root: HTMLElement; visible: boolean; observer: IntersectionObserver | null; detach: () => void };

const groups = new Map<HTMLElement, Group>();
const cardCache = new WeakMap<HTMLElement, Card>();
let current: Turn | null = null;
let lastStart = Number.NEGATIVE_INFINITY;
let drag: {
  id: number;
  x: number;
  y: number;
  edge: HTMLElement;
  from: CastSide;
  /** The drag that turns a card all the way over (px). */
  reach: number;
  started: boolean;
  /** Economy: drawn sideways (no page follows), so the click is not a tap. */
  swiped: boolean;
} | null = null;
let swallowClickUntil = 0;
let finishedTurns = 0;

const other = (side: CastSide): CastSide => (side === "rider" ? "human" : "rider");
const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
const reducedMotion = () =>
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const economy = () => document.documentElement.dataset.worldEffects === "economy";

function holderOf(card: HTMLElement) {
  return card.closest<HTMLElement>("li, .signal") ?? card.parentElement ?? card;
}

function readCard(card: HTMLElement): Card {
  const cached = cardCache.get(card);
  if (cached && cached.holder.isConnected && cached.holder.contains(card)) return cached;
  const holder = holderOf(card);
  const one = <T extends Element>(selector: string) => holder.querySelector<T>(selector);
  const layer = one<HTMLElement>(".turn-3d");
  const pick = (selector: string) =>
    layer ? [...layer.querySelectorAll<HTMLElement>(selector)] : [];
  const partHuman = one<HTMLElement>('[data-turn-part="human"]');
  const partRider = one<HTMLElement>('[data-turn-part="rider"]');
  const entry: Card = {
    card,
    holder,
    layer,
    // The 六詠 ring's person face is the link's own picture (its markup is
    // the page's); the EP cards mark theirs.
    restHuman:
      one<HTMLImageElement>('[data-turn-rest="human"]') ??
      one<HTMLImageElement>(":scope > img"),
    restRider: one<HTMLImageElement>('[data-turn-rest="rider"]'),
    halvesHuman: pick(".is-base-l > .turn-art, .is-face-f > .turn-art"),
    halvesRider: pick(".is-base-r > .turn-art, .is-face-b > .turn-art"),
    leaf: one<HTMLElement>(".turn-leaf"),
    faceFront: one<HTMLElement>(".turn-half.is-face-f"),
    faceBack: one<HTMLElement>(".turn-half.is-face-b"),
    spine: one<HTMLElement>(".turn-spine"),
    shadeBaseRider: one<HTMLElement>(".turn-half.is-base-r > .turn-shade"),
    shadeBaseHuman: one<HTMLElement>(".turn-half.is-base-l > .turn-shade"),
    shadeLeaf: one<HTMLElement>(".turn-leaf > .turn-shade"),
    litHuman: one<HTMLElement>(".turn-lit.is-human"),
    litRider: one<HTMLElement>(".turn-lit.is-rider"),
    rim: one<HTMLElement>(".turn-rim"),
    nameHuman:
      one<HTMLElement>('[data-turn-name="human"]') ?? one<HTMLElement>(":scope > b:not(.turn-name)"),
    nameRider: one<HTMLElement>('[data-turn-name="rider"]'),
    parts: partHuman && partRider ? [partHuman, partRider] : null,
    warm: null,
    warmKey: "",
  };
  cardCache.set(card, entry);
  return entry;
}

function decode(image: HTMLImageElement | null) {
  if (!image) return Promise.resolve();
  if (image.loading === "lazy") image.loading = "eager";
  return typeof image.decode === "function" ? image.decode().catch(() => {}) : Promise.resolve();
}

type Crop = { position: string; transform: string; origin: string; filter: string };
const crops = new WeakMap<HTMLImageElement, Crop>();

/** A face's crop as drawn. Only a face that is laid out has its transform
    resolved (display: none has none), so a shown face's crop is kept for
    the turns in which it is the hidden one. */
function cropOf(rest: HTMLImageElement): Crop | null {
  if (!rest.getClientRects().length) return crops.get(rest) ?? null;
  const style = getComputedStyle(rest);
  const crop = {
    position: style.objectPosition,
    transform: style.transform,
    origin: style.transformOrigin,
    filter: style.filter,
  };
  crops.set(rest, crop);
  return crop;
}

/** Give the halves the rest face's picture, crop and zoom: the face's
    object-position is the halves' background-position (cover in both), and
    its transform (a head crop's zoom, IV's 1.06) applies about the same
    point of a box of the same size. Returns false when the face's crop is
    not known yet (hidden since the page opened). */
function copyFace(rest: HTMLImageElement | null, halves: HTMLElement[]) {
  if (!rest || !halves.length) return true;
  // Empty until the face has loaded: never copy that into the halves.
  const source = rest.currentSrc || (rest.complete && rest.naturalWidth ? rest.src : "");
  if (!source) return true;
  const style = cropOf(rest);
  if (!style) return false;
  const image = `url("${source.replace(/["\\]/g, "\\$&")}")`;
  // A face whose crop the stylesheet gives the halves too (the ring's rider
  // heads) lends its picture and grade only.
  const ownCrop = !rest.hasAttribute("data-turn-crop");
  for (const half of halves) {
    if (half.dataset.turnSrc !== source) {
      half.style.backgroundImage = image;
      half.dataset.turnSrc = source;
    }
    half.style.filter = style.filter === "none" ? "" : style.filter;
    if (!ownCrop) continue;
    half.style.backgroundPosition = style.position;
    half.style.transform = style.transform === "none" ? "" : style.transform;
    half.style.transformOrigin = style.origin;
  }
  return true;
}

/** Fill a card's halves; false if a face still needs to be laid out. */
function fill(entry: Card) {
  const human = copyFace(entry.restHuman, entry.halvesHuman);
  const rider = copyFace(entry.restRider, entry.halvesRider);
  return human && rider;
}

/** Load and decode both faces of a card and give its halves the same
    picture and crop (cache hits). Cached until a face's source changes. */
function warmCard(entry: Card): Promise<void> {
  const key = `${entry.restHuman?.currentSrc ?? ""}|${entry.restRider?.currentSrc ?? ""}`;
  if (entry.warm && entry.warmKey === key && key !== "|") return entry.warm;
  entry.warmKey = key;
  entry.warm = Promise.all([decode(entry.restHuman), decode(entry.restRider)])
    .then(() => fill(entry))
    .then(() => {
      entry.warmKey = `${entry.restHuman?.currentSrc ?? ""}|${entry.restRider?.currentSrc ?? ""}`;
    });
  return entry.warm;
}

function orderedRoots() {
  return [...groups.keys()]
    .filter((root) => root.isConnected)
    .sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
}

function cardsOf(root: HTMLElement) {
  return [...root.querySelectorAll<HTMLElement>("[data-turn-card]")].map(readCard);
}

/** Cards on screen at the start of a turn, in DOM order. */
function liveCards() {
  const height = window.innerHeight;
  const width = window.innerWidth;
  const out: Card[] = [];
  for (const root of orderedRoots()) {
    for (const entry of cardsOf(root)) {
      const box = entry.holder.getBoundingClientRect();
      if (box.bottom > 0 && box.top < height && box.right > 0 && box.left < width && box.width > 0) {
        out.push(entry);
      }
    }
  }
  return out;
}

/** Warm every card of the mounted groups that is near the screen. */
export function warmTurnCards() {
  const margin = window.innerHeight;
  for (const root of orderedRoots()) {
    for (const entry of cardsOf(root)) {
      const box = entry.holder.getBoundingClientRect();
      if (box.bottom > -margin && box.top < window.innerHeight + margin) void warmCard(entry);
    }
  }
}

/** The lit track's stretches in a turn's groups, each with the place in the
    turn of the portrait it follows. A stretch whose portrait is not in the
    turn (off screen) is left out: like that portrait, it changes with the
    side, at the end. */
function trackSegments(turn: Turn) {
  const out: [HTMLElement, number][] = [];
  for (const root of turn.roots) {
    for (const segment of root.querySelectorAll<HTMLElement>("[data-turn-seg]")) {
      const key = segment.dataset.turnSeg;
      const index = turn.cards.findIndex(
        (entry) => entry.card.dataset.turnCard === key && root.contains(entry.holder),
      );
      if (index >= 0) out.push([segment, index]);
    }
  }
  return out;
}

function animate(
  list: Animation[],
  element: Element | null,
  frames: Frames,
  timing: KeyframeAnimationOptions,
) {
  if (!element || typeof element.animate !== "function") return;
  list.push(element.animate(frames, timing));
}

function build(turn: Turn, paused: boolean) {
  const forward = turn.to === "rider";
  turn.animations = [];
  const list = turn.animations;
  for (const root of turn.roots) root.setAttribute("data-dragging", "");
  if (turn.mode === "fade") {
    turn.total = REDUCED_FADE_MS;
    const timing: KeyframeAnimationOptions = { duration: REDUCED_FADE_MS, fill: "both", easing: "linear" };
    for (const entry of turn.cards) {
      entry.holder.setAttribute("data-turn-live", "fade");
      const fromFace = forward ? entry.restHuman : entry.restRider;
      const toFace = forward ? entry.restRider : entry.restHuman;
      animate(list, fromFace, KF_FADE_OUT, timing);
      animate(list, toFace, KF_FADE_IN, timing);
      animate(list, forward ? entry.litHuman : entry.litRider, KF_FADE_OUT, timing);
      animate(list, forward ? entry.litRider : entry.litHuman, KF_FADE_IN, timing);
      animate(list, entry.rim, forward ? KF_FADE_IN : KF_FADE_OUT, timing);
      if (entry.parts) {
        animate(list, entry.parts[forward ? 0 : 1], [{ opacity: 1 }, { opacity: 0.62 }], timing);
        animate(list, entry.parts[forward ? 1 : 0], [{ opacity: 0.62 }, { opacity: 1 }], timing);
      } else {
        animate(list, forward ? entry.nameHuman : entry.nameRider, KF_FADE_OUT, timing);
        animate(list, forward ? entry.nameRider : entry.nameHuman, KF_FADE_IN, timing);
      }
    }
    for (const [segment] of trackSegments(turn)) {
      animate(list, segment, forward ? KF_FADE_IN : KF_FADE_OUT, timing);
    }
  } else {
    turn.total = TURN_MS + Math.max(0, turn.cards.length - 1) * TURN_STAGGER_MS;
    // Read every crop while the page's style is still clean (one cheap
    // pass), then go live; a face hidden since the page opened is read once
    // it is laid out.
    const pending = turn.cards.filter((entry) => !fill(entry));
    for (const entry of turn.cards) entry.holder.setAttribute("data-turn-live", "turn");
    for (const entry of pending) fill(entry);
    const timingAt = (index: number): KeyframeAnimationOptions => ({
      duration: TURN_MS,
      delay: index * TURN_STAGGER_MS,
      endDelay: (turn.cards.length - 1 - index) * TURN_STAGGER_MS,
      easing: TURN_EASING,
      fill: "both",
      direction: forward ? "normal" : "reverse",
    });
    turn.cards.forEach((entry, index) => {
      const timing = timingAt(index);
      animate(list, entry.leaf, KF_LEAF, timing);
      animate(list, entry.faceFront, KF_FACE_FRONT, timing);
      animate(list, entry.faceBack, KF_FACE_BACK, timing);
      animate(list, entry.spine, KF_SPINE, timing);
      animate(list, entry.shadeBaseRider, KF_SHADE_UNDER_LIFT, timing);
      animate(list, entry.shadeBaseHuman, KF_SHADE_UNDER_LAND, timing);
      animate(list, entry.shadeLeaf, KF_SHADE_LEAF, timing);
      animate(list, entry.litHuman, KF_LIT_FROM, timing);
      animate(list, entry.litRider, KF_LIT_TO, timing);
      animate(list, entry.rim, KF_LIT_TO, timing);
      if (entry.parts) {
        animate(list, entry.parts[0], KF_PART_DIM, timing);
        animate(list, entry.parts[1], KF_PART_LIT, timing);
      } else {
        animate(list, entry.nameHuman, KF_NAME_FROM, timing);
        animate(list, entry.nameRider, KF_NAME_TO, timing);
      }
    });
    for (const [segment, index] of trackSegments(turn)) {
      animate(list, segment, KF_TRACK_LIT, timingAt(index));
    }
  }
  if (paused) for (const animation of list) animation.pause();
}

function release(turn: Turn) {
  for (const entry of turn.cards) entry.holder.removeAttribute("data-turn-live");
  for (const root of turn.roots) root.removeAttribute("data-dragging");
}

/** End a turn in one task: the attribute flips, the live layers go and the
    finished animations are cancelled together, so the next frame is the
    still of the side chosen (the 3D layer at 180° is that still). */
function finish(turn: Turn, commit: boolean) {
  if (current !== turn) return;
  current = null;
  if (commit) writeCastSide(turn.to);
  release(turn);
  for (const animation of turn.animations) animation.cancel();
  turn.animations = [];
  finishedTurns += 1;
}

function settle(turn: Turn, commit: boolean) {
  if (turn.settling) return;
  turn.settling = true;
  turn.committing = commit;
  turn.dragging = false;
  // A drag carried all the way (or all the way back) has nothing left to
  // play: play() on an animation resting at its end starts it over.
  if (!turn.animations.length || (commit ? turn.progress >= 1 : turn.progress <= 0)) {
    finish(turn, commit);
    return;
  }
  for (const animation of turn.animations) {
    animation.playbackRate = commit ? 1 : -1;
    animation.play();
  }
  Promise.all(turn.animations.map((animation) => animation.finished)).then(
    () => finish(turn, commit),
    () => {},
  );
}

function begin(mode: Mode, to: CastSide, cards: Card[]) {
  const roots = orderedRoots().filter((root) => cards.some((entry) => root.contains(entry.holder)));
  const turn: Turn = {
    to,
    mode,
    cards,
    roots,
    animations: [],
    total: 0,
    progress: 0,
    dragging: false,
    settling: false,
    committing: true,
  };
  current = turn;
  lastStart = now();
  return turn;
}

function throttled() {
  return current !== null || now() - lastStart < TURN_THROTTLE_MS;
}

/** Turn every mounted group over to the other side (tap, click, Enter,
    Space, wrist). At most once a second. */
export function playTurn(): boolean {
  if (typeof document === "undefined" || throttled()) return false;
  const to = other(readCastSide());
  if (economy()) {
    lastStart = now();
    writeCastSide(to);
    finishedTurns += 1;
    return true;
  }
  const cards = liveCards();
  if (!cards.length) {
    lastStart = now();
    writeCastSide(to);
    finishedTurns += 1;
    return true;
  }
  const turn = begin(reducedMotion() ? "fade" : "turn", to, cards);
  const ready = Promise.race([
    Promise.all(cards.map(warmCard)),
    new Promise((resolve) => window.setTimeout(resolve, WARM_WAIT_MS)),
  ]);
  void ready.then(() => {
    if (current !== turn) return;
    build(turn, false);
    turn.settling = true;
    Promise.all(turn.animations.map((animation) => animation.finished)).then(
      () => finish(turn, true),
      () => {},
    );
  });
  return true;
}

function startDrag(from: CastSide) {
  if (throttled()) return null;
  const cards = liveCards();
  if (!cards.length) return null;
  const turn = begin(reducedMotion() ? "fade" : "turn", other(from), cards);
  // A face that was still loading joins the drag once it has.
  for (const entry of cards) void warmCard(entry).then(() => current === turn && fill(entry));
  turn.dragging = true;
  build(turn, true);
  return turn;
}

function scrub(turn: Turn, progress: number) {
  const p = progress < 0 ? 0 : progress > 1 ? 1 : progress;
  turn.progress = p;
  const time = p * turn.total;
  for (const animation of turn.animations) animation.currentTime = time;
}

const edgeOf = (target: EventTarget | null) =>
  target instanceof Element ? target.closest<HTMLElement>("[data-turn-edge]") : null;

/** A drag the size of two cards turns them all the way over (a third of the
    screen at most, 120 px at least), so the page follows the finger on a
    desktop's small cards as on a phone's. Measured once, at the press. */
function reachFor(edge: HTMLElement) {
  let width = 0;
  for (const root of groups.keys()) {
    if (!root.contains(edge)) continue;
    const card = root.querySelector<HTMLElement>("[data-turn-card]");
    if (card) width = holderOf(card).getBoundingClientRect().width;
  }
  const most = window.innerWidth * 0.34;
  return Math.max(120, width > 0 ? Math.min(2 * width, most) : most);
}

function onPointerDown(event: PointerEvent) {
  const edge = edgeOf(event.target);
  // A press whose release was never seen (it left the group before the drag
  // began) gives way to the next one.
  if (!edge || (event.pointerType === "mouse" && event.button !== 0) || drag?.started || current)
    return;
  warmTurnCards();
  drag = {
    id: event.pointerId,
    x: event.clientX,
    y: event.clientY,
    edge,
    from: readCastSide(),
    reach: reachFor(edge),
    started: false,
    swiped: false,
  };
}

function onPointerMove(event: PointerEvent) {
  if (!drag || event.pointerId !== drag.id) return;
  if (!drag.started && event.pointerType === "mouse" && !(event.buttons & 1)) {
    // The button came up outside the group: no drag without a button.
    drag = null;
    return;
  }
  const dx = event.clientX - drag.x;
  const dy = event.clientY - drag.y;
  // The person side's free edge is on the right (drawn leftwards), the
  // rider side's on the left (drawn rightwards).
  const toward = drag.from === "rider" ? dx : -dx;
  if (!drag.started) {
    const ax = Math.abs(dx);
    const ay = Math.abs(dy);
    if (ay > DRAG_START_PX && ay >= ax) {
      // A vertical move: the page scrolls (touch-action: pan-y).
      drag = null;
      return;
    }
    if (ax <= DRAG_START_PX || ax <= ay) return;
    if (economy()) {
      // Economy: no page follows the finger; far enough, the cast swaps.
      drag.swiped = true;
      if (toward / drag.reach > DRAG_COMMIT) {
        drag = null;
        swallowClickUntil = now() + 600;
        playTurn();
      }
      return;
    }
    if (!startDrag(drag.from)) {
      drag = null;
      return;
    }
    drag.started = true;
    try {
      drag.edge.setPointerCapture(event.pointerId);
    } catch {
      // capture is a nicety
    }
  }
  if (!current || !current.dragging) return;
  event.preventDefault();
  scrub(current, toward / drag.reach);
}

function onPointerEnd(event: PointerEvent) {
  if (!drag || event.pointerId !== drag.id) return;
  const { started, swiped } = drag;
  drag = null;
  if (swiped) swallowClickUntil = now() + 600;
  if (!started) return;
  swallowClickUntil = now() + 600;
  const turn = current;
  if (!turn || !turn.dragging) return;
  const commit = event.type === "pointerup" && turn.progress > DRAG_COMMIT;
  settle(turn, commit);
}

function onClick(event: MouseEvent) {
  const edge = edgeOf(event.target);
  if (!edge) return;
  event.preventDefault();
  if (now() < swallowClickUntil) {
    swallowClickUntil = 0;
    return;
  }
  // The visitor's first edge use is the gesture iOS needs for its prompt.
  armWristTurn(onWrist);
  playTurn();
}

function onWarm(event: Event) {
  if (edgeOf(event.target)) warmTurnCards();
}

function onWrist() {
  playTurn();
}

function syncWrist() {
  let visible = false;
  for (const group of groups.values()) if (group.visible && group.root.isConnected) visible = true;
  setWristWatch(visible);
}

/** A group of turning cards (the 六詠 ring, an EP cast list). Returns its
    unregister. The edges inside it are handled by delegation. */
export function registerTurnGroup(root: HTMLElement) {
  if (groups.has(root)) return () => {};
  const listeners: [string, EventListener, AddEventListenerOptions?][] = [
    ["pointerdown", onPointerDown as EventListener],
    ["pointermove", onPointerMove as EventListener, { passive: false }],
    ["pointerup", onPointerEnd as EventListener],
    ["pointercancel", onPointerEnd as EventListener],
    ["lostpointercapture", onPointerEnd as EventListener],
    ["click", onClick as EventListener],
    ["pointerover", onWarm],
    ["focusin", onWarm],
  ];
  for (const [type, listener, options] of listeners) root.addEventListener(type, listener, options);
  const group: Group = {
    root,
    visible: false,
    observer: null,
    detach: () => {
      for (const [type, listener, options] of listeners)
        root.removeEventListener(type, listener, options);
    },
  };
  if (typeof IntersectionObserver === "function") {
    group.observer = new IntersectionObserver((entries) => {
      for (const entry of entries) group.visible = entry.isIntersecting;
      syncWrist();
    });
    group.observer.observe(root);
  }
  groups.set(root, group);
  return () => {
    group.observer?.disconnect();
    group.detach();
    groups.delete(root);
    syncWrist();
    // Unmounted mid-turn (a route change, another tab of the archive):
    // finish at once, on the side the turn was heading for if it was past
    // half way or playing to its end.
    const turn = current;
    if (turn && turn.roots.includes(root)) {
      const commit = turn.dragging ? turn.progress > 0.5 : turn.committing;
      if (turn.dragging) drag = null;
      finish(turn, commit);
    }
  };
}

/** For the verify script: the engine's state, read-only. */
export function turnEngineState() {
  return {
    turning: current !== null,
    mode: current?.mode ?? null,
    cards: current?.cards.length ?? 0,
    animations: current?.animations.length ?? 0,
    finishedTurns,
    side: typeof document === "undefined" ? "human" : document.documentElement.getAttribute(CAST_SIDE_ATTRIBUTE),
  };
}
