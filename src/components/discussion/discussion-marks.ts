interface Position {
  left: number;
  top: number;
}

interface Mark {
  image: HTMLImageElement;
  button: HTMLButtonElement;
  index: number;
  position: Position | null;
  drawn: Position | null;
  movesOnScroll: boolean;
}

const SIZE = 44;
const INSET = 4;
const GAP = 12;
const SIDE = "--discussion-mark-side";
const BLOCKED = "[data-loading], [data-side-menu-open], [data-dialog-open]";

/** The place beside a picture that stands in a ground of its own, its foot level
    with the picture's: at the right, else at the left. The ground is the outermost
    box that says so in --discussion-mark-side. It is free where nothing in it or
    next to it lies: no words, no step, no thumbnail. */
function placeOnGround(image: HTMLImageElement, picture: DOMRect) {
  let ground: HTMLElement | null = null;
  for (let node = image.parentElement; node; node = node.parentElement) {
    if (getComputedStyle(node).getPropertyValue(SIDE).trim() !== "ground") break;
    ground = node;
  }
  if (!ground) return;
  const { left, right } = ground.getBoundingClientRect();
  const places = [picture.right + GAP, picture.left - GAP - SIZE].filter(
    (x) => x >= left + INSET && x + SIZE <= right - INSET,
  );
  if (!places.length) return;
  const others = [...ground.querySelectorAll("*"), ...(ground.parentElement?.children ?? [])]
    .filter((node) => !node.contains(image))
    .map((node) => node.getBoundingClientRect())
    // One pixel is a rounded edge, or a line that is only spoken.
    .filter(
      ({ top, bottom, width, height }) =>
        width > 1 && height > 1 && top < picture.bottom - 1 && bottom > picture.bottom - SIZE + 1,
    );
  return places.find((x) => !others.some((box) => box.left < x + SIZE && box.right > x));
}

function measure(mark: Mark, origin: DOMRect, ignore: string): Position | null {
  const { image } = mark;
  if (!image.isConnected || image.closest(ignore)) return null;
  const rect = image.getBoundingClientRect();
  if (rect.width < 108 || rect.height < 72) return null;
  const style = getComputedStyle(image);
  if (
    style.visibility !== "visible" ||
    Number(style.opacity) < 0.6 ||
    style.getPropertyValue("--discussion-mark").trim() === "none"
  )
    return null;

  const side = style.getPropertyValue(SIDE).trim();
  // The page moves past a picture that stays: its mark keeps the corner.
  const beside = side === "ground" && !mark.movesOnScroll ? placeOnGround(image, rect) : undefined;
  if (beside !== undefined)
    return {
      left: Math.round(beside - origin.left),
      top: Math.round(rect.bottom - origin.top - SIZE),
    };

  const inlineStart = side === "start";
  const anchorLeft = inlineStart !== (style.direction === "rtl");
  const left = anchorLeft ? rect.left + INSET : rect.right - SIZE - INSET;
  return {
    left: Math.round(left - origin.left),
    top: Math.round(rect.bottom - origin.top - SIZE - INSET),
  };
}

function movesOnScroll(image: HTMLImageElement) {
  for (let node: Element | null = image; node; node = node.parentElement) {
    const style = getComputedStyle(node);
    const timeline = style.getPropertyValue("animation-timeline");
    if (
      style.position === "sticky" ||
      style.position === "fixed" ||
      (timeline && timeline.split(",").some((item) => item.trim() !== "auto"))
    )
      return true;
  }
  return false;
}

function overlaps(first: Position, second: Position) {
  return Math.abs(first.left - second.left) < SIZE && Math.abs(first.top - second.top) < SIZE;
}

export function mountDiscussionMarks(
  host: HTMLDivElement,
  images: readonly HTMLImageElement[],
  ignore: string,
  onArrival?: () => void,
) {
  const buttons = host.querySelectorAll<HTMLButtonElement>("button");
  const marks = images.map(
    (image, index): Mark => ({
      image,
      button: buttons[index],
      index,
      position: null,
      drawn: null,
      movesOnScroll: false,
    }),
  );
  const marksByImage = new Map<Element, Mark>(marks.map((mark) => [mark.image, mark]));
  const nearby = new Set<Mark>();
  let shown = new Set(marks.filter(({ button }) => !button.hidden));
  const viewport = window.visualViewport;
  let frame = 0;
  let layoutChanged = true;

  function update() {
    frame = 0;
    const refresh = layoutChanged;
    layoutChanged = false;
    const origin = host.getBoundingClientRect();
    const left = viewport?.offsetLeft ?? 0;
    const top = viewport?.offsetTop ?? 0;
    const right = left + (viewport?.width ?? window.innerWidth);
    const bottom = top + (viewport?.height ?? window.innerHeight);
    const blocked = document.documentElement.matches(BLOCKED);
    const occupied: Position[] = [];
    const visible = new Set<Mark>();

    // Paint-front siblings get first claim on an overlapping corner.
    for (const mark of [...nearby].sort((first, second) => second.index - first.index)) {
      if (refresh) mark.movesOnScroll = movesOnScroll(mark.image);
      if (refresh || mark.movesOnScroll) mark.position = measure(mark, origin, ignore);
      const position = mark.position;
      if (blocked || !position) continue;
      const x = origin.left + position.left;
      const y = origin.top + position.top;
      if (x < left || y < top || x + SIZE > right || y + SIZE > bottom) continue;
      if (occupied.some((entry) => overlaps(entry, position))) continue;
      // The cast turn's edge belongs to its portrait. Ignore that strip for
      // this paint check while respecting fixed chrome and other overlays.
      // The round button makes room for every mark that it sees: a mark hidden
      // under it would stay hidden for as long as the button rests there.
      const foreground = document
        .elementsFromPoint(x + SIZE / 2, y + SIZE / 2)
        .find(
          (node) =>
            !host.contains(node) &&
            !node.matches("[data-turn-edge]") &&
            !node.matches(".zeus-button, .zeus-button *"),
        );
      if (!foreground || (foreground !== mark.image && !foreground.contains(mark.image))) continue;
      visible.add(mark);
      occupied.push(position);
    }

    // Normal document scrolling carries the absolute marks with their artwork.
    // Repaint coordinates only when the artwork really moved in the document.
    for (const mark of shown) {
      if (!visible.has(mark)) mark.button.hidden = true;
    }
    let arrived = false;
    for (const mark of visible) {
      const { button, position } = mark;
      if (!position) continue;
      if (mark.drawn?.left !== position.left) button.style.left = `${position.left}px`;
      if (mark.drawn?.top !== position.top) button.style.top = `${position.top}px`;
      mark.drawn = position;
      if (button.hidden) {
        button.hidden = false;
        arrived = true;
      }
    }
    shown = visible;
    if (arrived) onArrival?.();
  }

  function schedule() {
    if (!frame) frame = window.requestAnimationFrame(update);
  }
  function invalidateLayout() {
    layoutChanged = true;
    schedule();
  }
  function onScroll(event: Event) {
    if (
      event.target === document ||
      event.target === window ||
      event.target === document.scrollingElement
    )
      schedule();
    else invalidateLayout();
  }

  const intersection =
    typeof IntersectionObserver === "undefined"
      ? null
      : new IntersectionObserver((entries) => {
          for (const entry of entries) {
            const mark = marksByImage.get(entry.target);
            if (!mark) continue;
            if (entry.isIntersecting) nearby.add(mark);
            else nearby.delete(mark);
          }
          invalidateLayout();
        }, { rootMargin: "48px" });
  const resize =
    typeof ResizeObserver === "undefined" ? null : new ResizeObserver(invalidateLayout);
  resize?.observe(document.body);
  const content = new MutationObserver(invalidateLayout);
  document.querySelectorAll("main").forEach((main) => {
    resize?.observe(main);
    // Reordering equally sized cards can change position without a resize.
    // Ignore animated inline styles, which may be written each scroll frame.
    // The last name: a picture that builds itself (page-peak.ts) is clear when
    // it comes near, and gets its mark when it stands.
    content.observe(main, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: [
        "class",
        "open",
        "hidden",
        "aria-hidden",
        "inert",
        "data-layer",
        "data-peak-building",
      ],
    });
  });
  for (const mark of marks) {
    if (intersection) intersection.observe(mark.image);
    else nearby.add(mark);
    resize?.observe(mark.image);
  }
  const chrome = new MutationObserver(invalidateLayout);
  chrome.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-loading", "data-side-menu-open", "data-dialog-open", "data-side"],
  });
  const layoutEvents = ["resize", "load", "transitionend", "animationend", "toggle"] as const;
  for (const event of layoutEvents) window.addEventListener(event, invalidateLayout, true);
  window.addEventListener("scroll", onScroll, { capture: true, passive: true });
  document.fonts?.addEventListener("loadingdone", invalidateLayout);
  viewport?.addEventListener("resize", invalidateLayout);
  viewport?.addEventListener("scroll", schedule);
  schedule();

  return () => {
    window.cancelAnimationFrame(frame);
    intersection?.disconnect();
    resize?.disconnect();
    chrome.disconnect();
    content.disconnect();
    for (const event of layoutEvents) window.removeEventListener(event, invalidateLayout, true);
    window.removeEventListener("scroll", onScroll, true);
    document.fonts?.removeEventListener("loadingdone", invalidateLayout);
    viewport?.removeEventListener("resize", invalidateLayout);
    viewport?.removeEventListener("scroll", schedule);
  };
}
