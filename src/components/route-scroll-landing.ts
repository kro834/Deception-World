import { readRiderReturn } from "./world/rider-return-state";

const wait = (duration: number) => new Promise((resolve) => window.setTimeout(resolve, duration));
const nextFrame = () => new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));

const DETAIL_ROUTE = /^\/(?:riders|managers|characters)\//;
// The dossier reader's and contents' in-page links.
const DOSSIER_SECTION_LINK =
  /^#(?:character-section-[\w-]+|character-related-records|dossier-profile|dossier-index|identity-records|form-records|form-record-(?:\d+|sealed)|partner-form-\d+|ruler-enigma|ruler-polaris)$/;
const SCROLL_KEYS = new Set([
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "End",
  "Home",
  "PageDown",
  "PageUp",
  // Tab can scroll to the next focusable control. A delayed route landing
  // must not pull that control back off-screen after keyboard navigation.
  "Tab",
  " ",
]);
let routeScrollMotionLocks = 0;
// Only the latest hash landing keeps aligning: a second jump made while the
// first is settling must not be pulled back to the first section.
let routeHashSettle = 0;

function cancelRouteHashSettle() {
  routeHashSettle += 1;
}

function holdRouteScrollMotion() {
  routeScrollMotionLocks += 1;
  document.documentElement.dataset.routeScrollSettling = "true";
  let released = false;
  return () => {
    if (released) return;
    released = true;
    routeScrollMotionLocks = Math.max(0, routeScrollMotionLocks - 1);
    if (routeScrollMotionLocks === 0) {
      document.documentElement.removeAttribute("data-route-scroll-settling");
    }
  };
}

// The dossier button is a more precise landmark than the top of the roster.
function returningToRiderControl(hash?: string) {
  return (
    (hash === "riders" || hash === "riders-return") && readRiderReturn()?.viewportFraction != null
  );
}

async function settleRouteHash(hash: string) {
  // TanStack restores the previous document position after the destination
  // route commits, and mobile WebKit can repeat that restoration after layout.
  // Keep aligning briefly, but stop the moment the user starts scrolling.
  const settle = ++routeHashSettle;
  if (returningToRiderControl(hash)) return;
  const arrivalHref = window.location.href;
  let userInteracted = false;
  let stopWaiting: () => void = () => undefined;
  const userScrollIntent = new Promise<void>((resolve) => {
    stopWaiting = resolve;
  });
  const noteInteraction = (event: Event) => {
    if (event instanceof KeyboardEvent && !SCROLL_KEYS.has(event.key)) return;
    if (event instanceof PointerEvent && event.pointerType === "mouse" && event.buttons === 0)
      return;
    if (userInteracted) return;
    userInteracted = true;
    stopWaiting();
  };
  const align = () => {
    if (settle !== routeHashSettle || window.location.href !== arrivalHref) userInteracted = true;
    if (!userInteracted) {
      document.getElementById(hash)?.scrollIntoView({ block: "start", behavior: "auto" });
    }
  };
  const waitUntilNextAlignment = async (duration: number) => {
    await Promise.race([wait(duration), userScrollIntent]);
    return !userInteracted;
  };
  document.addEventListener("pointerdown", noteInteraction, true);
  document.addEventListener("pointermove", noteInteraction, true);
  document.addEventListener("touchmove", noteInteraction, { capture: true, passive: true });
  document.addEventListener("wheel", noteInteraction, { capture: true, passive: true });
  document.addEventListener("keydown", noteInteraction, true);
  try {
    align();
    await nextFrame();
    if (userInteracted) return;
    align();
    await nextFrame();
    if (userInteracted) return;
    align();
    if (!(await waitUntilNextAlignment(90))) return;
    align();
    if (!(await waitUntilNextAlignment(150))) return;
    align();
    if (!(await waitUntilNextAlignment(240))) return;
    align();
    if (!(await waitUntilNextAlignment(420))) return;
    align();
  } finally {
    document.removeEventListener("pointerdown", noteInteraction, true);
    document.removeEventListener("pointermove", noteInteraction, true);
    document.removeEventListener("touchmove", noteInteraction, true);
    document.removeEventListener("wheel", noteInteraction, true);
    document.removeEventListener("keydown", noteInteraction, true);
  }
}

export {
  cancelRouteHashSettle,
  DETAIL_ROUTE,
  DOSSIER_SECTION_LINK,
  SCROLL_KEYS,
  holdRouteScrollMotion,
  returningToRiderControl,
  settleRouteHash,
};
