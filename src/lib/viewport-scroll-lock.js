import { noteOpenedPlace } from "./opened-place.js";

// A modal and a rail can overlap. Only the final owner may restore the viewport;
// per-component snapshots otherwise restore another component's `hidden` value.
const owners = new Set();
let snapshot = null;
let frozenPosition = null;
let returnToPlace = null;
let railCount = 0;

const blockRailScroll = (event) => event.preventDefault();

// An iPhone that turns while the body is fixed keeps some of the page's rows as
// tall as they were the other way round: gaps, lines over each other, and a lost
// place once the modal closes. Only a changed style lays them out again, so
// change one that every line inherits and no page sets on its own root (as
// /saga-cinema does with line-height), and take it back at once. In the capture
// phase, so a page that measures itself after the turn finds it repaired.
let frozenWidth = 0;
const layOutTurnedPage = () => {
  if (window.innerWidth === frozenWidth) return;
  frozenWidth = window.innerWidth;
  const { body } = document;
  const { wordSpacing } = body.style;
  body.style.wordSpacing = "1em";
  void body.offsetHeight;
  body.style.wordSpacing = wordSpacing;
  void body.offsetHeight;
};

/** @param {{ freezeBody?: boolean, rail?: boolean }} options */
export function acquireViewportScrollLock({ freezeBody = false, rail = false } = {}) {
  if (typeof document === "undefined") return () => {};
  const root = document.documentElement;
  const body = document.body;
  const owner = {};
  // Read the scroll position before the first style write below, so opening a
  // modal does not force a second page-wide style recalculation.
  const scrollPosition =
    freezeBody && !frozenPosition ? { top: window.scrollY, left: window.scrollX } : null;
  if (scrollPosition) returnToPlace = noteOpenedPlace();
  if (!owners.size) {
    snapshot = {
      rootOverflow: root.style.overflow,
      rootOverscroll: root.style.overscrollBehavior,
      bodyOverflow: body.style.overflow,
      bodyPosition: body.style.position,
      bodyTop: body.style.top,
      bodyWidth: body.style.width,
    };
    root.style.overflow = "hidden";
    root.style.overscrollBehavior = "none";
    body.style.overflow = "hidden";
  }
  owners.add(owner);
  if (scrollPosition) {
    frozenPosition = scrollPosition;
    body.style.position = "fixed";
    body.style.top = `-${frozenPosition.top}px`;
    body.style.width = "100%";
    if (window.CSS?.supports?.("-webkit-touch-callout", "none")) {
      frozenWidth = window.innerWidth;
      window.addEventListener("resize", layOutTurnedPage, true);
    }
  }
  if (rail && railCount++ === 0) {
    root.dataset.railLock = "true";
    window.addEventListener("touchmove", blockRailScroll, { passive: false, capture: true });
    window.addEventListener("wheel", blockRailScroll, { passive: false, capture: true });
  }

  return () => {
    if (!owners.delete(owner)) return;
    if (rail && --railCount === 0) {
      delete root.dataset.railLock;
      window.removeEventListener("touchmove", blockRailScroll, { capture: true });
      window.removeEventListener("wheel", blockRailScroll, { capture: true });
    }
    if (owners.size || !snapshot) return;
    root.style.overflow = snapshot.rootOverflow;
    root.style.overscrollBehavior = snapshot.rootOverscroll;
    body.style.overflow = snapshot.bodyOverflow;
    body.style.position = snapshot.bodyPosition;
    body.style.top = snapshot.bodyTop;
    body.style.width = snapshot.bodyWidth;
    if (frozenPosition) {
      window.removeEventListener("resize", layOutTurnedPage, true);
      // Restore once, synchronously. No delayed correction may fight a new swipe.
      const rootBehavior = root.style.scrollBehavior;
      const bodyBehavior = body.style.scrollBehavior;
      root.style.scrollBehavior = "auto";
      body.style.scrollBehavior = "auto";
      returnToPlace(frozenPosition);
      root.style.scrollBehavior = rootBehavior;
      body.style.scrollBehavior = bodyBehavior;
    }
    frozenPosition = null;
    snapshot = null;
  };
}
