import assert from "node:assert/strict";

// Enlarge text at a fixed viewport. A clipped chapter can pass a page-wide
// scrollWidth check, so compare each painted text run with its reading column.
export async function verifyWorldTextZoom(page, selectors, fixedType) {
  if (page.viewportSize().width !== 320) return;
  const issues = await page.evaluate(
    async ({ selectors, fixedType }) => {
      await document.fonts.ready;
      const root = document.documentElement;
      const fontSize = (node) => parseFloat(getComputedStyle(node).fontSize);
      const blocks = selectors.flatMap((selector) => {
        const nodes = [...document.querySelectorAll(selector)];
        if (!nodes.length) throw new Error(`Missing reading text: ${selector}`);
        return nodes.map((node, i) => ({
          node,
          size: fontSize(node),
          label: `${selector} [${i + 1}]`,
        }));
      });
      const edges = (node) => {
        // The episode wrappers use display: contents on phones.
        while (getComputedStyle(node).display === "contents") node = node.parentElement;
        const box = node.getBoundingClientRect();
        const css = getComputedStyle(node);
        return {
          left: box.left + parseFloat(css.borderLeftWidth) + parseFloat(css.paddingLeft),
          right: box.right - parseFloat(css.borderRightWidth) - parseFloat(css.paddingRight),
        };
      };
      const problems = [];
      const range = document.createRange();
      const screenReaderOnly = ".visually-hidden, .ep-visually-hidden";
      // A native text-only zoom magnifies fixed-size type as well. Capture
      // the fitted names before changing their parent's size.
      const fixed = fixedType ? [...document.querySelectorAll(fixedType)] : [];
      const zoom = [root, ...fixed].map((node) => ({
        node,
        size: fontSize(node),
        original: node.style.getPropertyValue("font-size"),
        priority: node.style.getPropertyPriority("font-size"),
        hadStyle: node.hasAttribute("style"),
      }));
      const [x, y] = [scrollX, scrollY];
      try {
        // Measure and restore in one task so a pending click/resize handler
        // cannot mask overflow by rerunning the initial phrase-fitting pass.
        for (const { node, size } of zoom)
          node.style.setProperty("font-size", `${size * 2}px`, "important");
        // Force a synchronous root layout before reading descendant styles.
        // Keep the entire check in the same task, including the exact 2x gate.
        root.getBoundingClientRect();
        const rootSize = fontSize(root);
        if (Math.abs(rootSize - zoom[0].size * 2) > 0.25)
          problems.push(`root: expected ${zoom[0].size * 2}px, got ${rootSize}px`);
        for (const { node, size, label } of blocks) {
          const enlarged = fontSize(node);
          if (Math.abs(enlarged - size * 2) > 0.25)
            problems.push(`${label}: expected ${size * 2}px, got ${enlarged}px`);
          const box = edges(node);
          const parent = edges(node.parentElement);
          const left = Math.max(0, parent.left, box.left);
          const right = Math.min(innerWidth, root.clientWidth, parent.right, box.right);
          const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
          let spill = -Infinity;
          for (let text = walker.nextNode(); text; text = walker.nextNode()) {
            // RevealText's aria-hidden characters are the visible copy.
            if (!text.data.trim() || text.parentElement.closest(screenReaderOnly)) continue;
            range.selectNodeContents(text);
            for (const rect of range.getClientRects()) {
              if (rect.width && rect.height)
                spill = Math.max(spill, left - rect.left, rect.right - right);
            }
          }
          if (!Number.isFinite(spill)) problems.push(`${label}: no text boxes`);
          else if (spill > 1.5) problems.push(`${label}: overflow by ${spill.toFixed(2)}px`);
        }
      } finally {
        for (const { node, original, priority, hadStyle } of zoom) {
          if (original) node.style.setProperty("font-size", original, priority);
          else node.style.removeProperty("font-size");
          if (!hadStyle && !node.style.length) node.removeAttribute("style");
        }
        if (scrollX !== x || scrollY !== y)
          window.scrollTo({ left: x, top: y, behavior: "instant" });
      }
      return problems;
    },
    { selectors, fixedType },
  );
  assert.deepEqual(issues, [], `${page.url()} at 320px and 200% text size`);
}
