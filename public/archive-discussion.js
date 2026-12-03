(() => {
  if (window.parent === window || document.documentElement.dataset.embeddedArchive !== "true")
    return;

  const layer = document.createElement("div");
  layer.className = "archive-discussion-marks";
  document.body.append(layer);
  const controls = new Map();
  let frame = 0;
  let scanNeeded = true;
  let images = [];
  const excluded = '[aria-hidden="true"], [hidden], [inert], [role="tab"], nav';

  function paint() {
    frame = 0;
    if (scanNeeded) {
      images = Array.from(document.images).filter((image) =>
        image.getAttribute("src")?.startsWith("/archive-media/"),
      );
      scanNeeded = false;
    }
    const visible = new Map();
    for (const image of images) {
      if (!image.isConnected || image.closest(excluded)) continue;
      const box = image.getBoundingClientRect();
      if (box.width < 108 || box.height < 72) continue;
      const x = Math.floor(box.right - 48);
      const y = Math.floor(box.bottom - 48);
      if (x < 0 || y < 0 || x + 44 > window.innerWidth || y + 44 > window.innerHeight) continue;
      const top = document.elementsFromPoint(x + 22, y + 22).find((node) => !layer.contains(node));
      if (!top || (top !== image && !top.contains(image))) continue;
      visible.set(image, { x, y });
    }
    for (const [image, button] of controls) {
      if (visible.has(image)) continue;
      button.remove();
      controls.delete(image);
    }
    for (const [image, { x, y }] of visible) {
      let button = controls.get(image);
      if (!button) {
        button = document.createElement("button");
        button.type = "button";
        button.className = "archive-discussion-mark";
        button.setAttribute("aria-haspopup", "dialog");
        button.addEventListener("click", () => {
          window.parent.postMessage(
            {
              type: "saga-archive:discussion",
              source: image.getAttribute("src"),
              title: image.alt || "フォーム画像",
            },
            "*",
          );
        });
        const icon = document.createElement("span");
        icon.setAttribute("aria-hidden", "true");
        button.append(icon);
        layer.append(button);
        controls.set(image, button);
      }
      button.setAttribute("aria-label", `${image.alt || "フォーム画像"}のコメントを開く`);
      button.style.transform = `translate(${x}px, ${y}px)`;
    }
  }

  function schedule() {
    if (!frame) frame = window.requestAnimationFrame(paint);
  }
  const carriesImage = (node) =>
    node instanceof Element && (node.matches("img") || node.querySelector("img") !== null);
  const observer = new MutationObserver((records) => {
    if (
      !records.some((record) =>
        record.type === "attributes"
          ? carriesImage(record.target)
          : Array.from(record.addedNodes).some(carriesImage) ||
            Array.from(record.removedNodes).some(carriesImage),
      )
    )
      return;
    scanNeeded = true;
    schedule();
  });
  const events = ["scroll", "resize", "load", "transitionend"];
  function connect() {
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["src", "hidden", "aria-hidden", "inert"],
    });
    for (const event of events)
      window.addEventListener(event, schedule, { capture: true, passive: true });
    scanNeeded = true;
    schedule();
  }
  window.addEventListener("pageshow", connect);
  window.addEventListener("pagehide", () => {
    observer.disconnect();
    window.cancelAnimationFrame(frame);
    frame = 0;
    for (const event of events) window.removeEventListener(event, schedule, true);
  });
  connect();
})();
