/** Restore the saved UTF-16 offsets even after the typography pass has split
 * a paragraph across nested inline elements. Never select from changed copy. */
export function selectDreamQuoteRange(
  target: HTMLElement,
  original: string,
  start: number,
  end: number,
) {
  if (
    target.textContent !== original ||
    !Number.isInteger(start) ||
    !Number.isInteger(end) ||
    start < 0 ||
    end <= start ||
    end > original.length
  )
    return false;
  const doc = target.ownerDocument;
  const selection = doc.getSelection();
  if (!selection) return false;
  const walker = doc.createTreeWalker(target, NodeFilter.SHOW_TEXT);
  const range = doc.createRange();
  let offset = 0;
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    const next = offset + node.length;
    if (start >= offset && start < next) range.setStart(node, start - offset);
    if (end > offset && end <= next) {
      range.setEnd(node, end - offset);
      selection.removeAllRanges();
      selection.addRange(range);
      return true;
    }
    offset = next;
  }
  return false;
}
