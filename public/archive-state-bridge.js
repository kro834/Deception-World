/* Archive state bridge. The /form-archive page keeps the reader's form and
   the compared pair in its own URL (?form=…&compare=a.b), so a shared link,
   a reload or Back opens the same record. The archive runs in a sandboxed
   frame that cannot read that URL, so the page passes the state in the
   frame's fragment (#form=…&compare=a.b).

   This deferred script runs after the document is parsed and before the
   archive controllers start on DOMContentLoaded. It hands the requested form
   to the form controller (html[data-archive-requested-form]) and checks the
   requested pair in the comparison, then reports each later choice to the
   page. Unknown ids are ignored: the archive opens on its defaults and the
   page drops them from its URL. Only the page's own frame is answered. */
(() => {
  "use strict";

  const STATE_MESSAGE = "deception-world:archive-state";
  const ID = /^[a-z0-9-]{1,40}$/;
  const html = document.documentElement;
  const kind = html.dataset.archiveKind || "";

  let params;
  try {
    params = new URLSearchParams(window.location.hash.slice(1));
  } catch {
    params = new URLSearchParams();
  }
  const requestedForm = params.get("form") || "";
  const requestedPair = (params.get("compare") || "").split(".");

  if (ID.test(requestedForm)) html.dataset.archiveRequestedForm = requestedForm;

  const compare = document.querySelector('[id$="saga-form-compare-ios"]');
  const prefix = compare ? compare.id.slice(0, -"saga-form-compare-ios".length) : "";
  const selectFor = (side) => document.getElementById(`${prefix}saga-compare-select-${side}`);
  const options = (select) =>
    select instanceof HTMLSelectElement ? [...select.options].map((option) => option.value) : [];

  const sides = ["a", "b"];
  let restoring = false;

  // Check the radio (the comparison's own state, read by the Saga controller
  // when it starts) and the native select (followed by the Realm controller,
  // which has already started, through its change event).
  const applyPair = (pair) => {
    if (!compare || pair.length !== 2) return false;
    const controls = sides.map(selectFor);
    if (!controls.every((select) => select instanceof HTMLSelectElement)) return false;
    if (!pair.every((id, index) => ID.test(id) && options(controls[index]).includes(id))) {
      return false;
    }
    restoring = true;
    try {
      pair.forEach((id, index) => {
        const side = sides[index];
        const radio = document.getElementById(`${prefix}saga-compare-${side}-${id}`);
        if (radio instanceof HTMLInputElement) radio.checked = true;
        const select = controls[index];
        select.value = id;
        select.dispatchEvent(new Event("change", { bubbles: true }));
      });
    } finally {
      restoring = false;
    }
    return true;
  };

  const restoredPair = applyPair(requestedPair);

  if (window.parent === window) return;

  // Only the first opening belongs to the shared link. A pending settle
  // timer can outlive pagehide if the frame goes into the back-forward cache.
  let revealOnOpen = ID.test(requestedForm);
  if (revealOnOpen) {
    const stop = () => {
      revealOnOpen = false;
    };
    for (const type of ["pagehide", "pointerdown", "touchstart", "wheel", "keydown"]) {
      window.addEventListener(type, stop, { once: true, passive: true, capture: true });
    }
  }
  let lastMove = null;
  const revealChip = (chip) => {
    if (!revealOnOpen || chip.getAttribute("aria-checked") !== "true") return;
    const rail = chip.closest(".progression");
    if (!rail || !rail.clientWidth || !rail.clientHeight) return;
    const ours = lastMove && rail.scrollLeft === lastMove.x && rail.scrollTop === lastMove.y;
    if (rail.scrollTop && !ours) return;
    const style = window.getComputedStyle(rail);
    const box = rail.getBoundingClientRect();
    const left = box.left + rail.clientLeft;
    const top = box.top + rail.clientTop;
    // The phone rail snaps its first tier to the leading edge on load.
    // That consumes the rail's padding and can leave a nonzero scrollLeft.
    // Keep any other position the browser or reader has already chosen.
    if (rail.scrollLeft && !ours) {
      const aligned = (stage) => stage && Math.abs(stage.getBoundingClientRect().left - left) <= 1;
      // A layout pass can re-snap to our tier's start, clipping its last card.
      if (
        !style.scrollSnapType.startsWith("x") ||
        (!aligned(rail.querySelector(".stage")) && !(lastMove && aligned(chip.closest(".stage"))))
      ) {
        return;
      }
    }
    // A tier can be wider than the viewport. Centre the actual selected
    // chip inside the rail alone, even while the rail is below the fold.
    const rect = chip.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const move = (axis, target) => {
      if (ours && lastMove.axis === axis && lastMove.target === target) return;
      rail.scrollTo({ [axis]: target, behavior: "instant" });
      lastMove = { x: rail.scrollLeft, y: rail.scrollTop, axis, target };
    };
    if (
      style.overflowX === "auto" &&
      rail.scrollWidth > rail.clientWidth &&
      (rect.left < left || rect.right > left + rail.clientWidth)
    ) {
      const x = rail.scrollLeft + rect.left - left - (rail.clientWidth - rect.width) / 2;
      move("left", x);
    } else if (
      style.overflowY === "auto" &&
      rail.scrollHeight > rail.clientHeight &&
      (rect.top < top || rect.bottom > top + rail.clientHeight)
    ) {
      const y = rail.scrollTop + rect.top - top - (rail.clientHeight - rect.height) / 2;
      move("top", y);
    }
  };

  // The pair the markup opens with (Multi / Last Multi, Stella / Royal).
  const defaultPair = () =>
    sides
      .map((side) => {
        const select = selectFor(side);
        if (!(select instanceof HTMLSelectElement)) return "";
        return ([...select.options].find((option) => option.defaultSelected) ?? select.options[0])
          ?.value;
      })
      .join(".");
  const currentPair = () => {
    const pair = sides.map((side) => selectFor(side)?.value || "");
    return pair.every((id) => ID.test(id)) ? pair.join(".") : "";
  };

  const state = { form: null, compare: null };
  let reportQueued = false;
  const schedule = () => {
    if (reportQueued) return;
    reportQueued = true;
    // Coalesce changes from this action, not from later actions. The reader
    // can reload or leave immediately after a click, destroying this frame.
    queueMicrotask(() => {
      reportQueued = false;
      window.parent.postMessage({ type: STATE_MESSAGE, kind, ...state }, "*");
    });
  };

  document.addEventListener("archive:formchange", (event) => {
    const detail = event.detail || {};
    if (!ID.test(detail.formId || "")) return;
    revealOnOpen = false;
    const form = detail.isDefault ? null : detail.formId;
    if (form === state.form) return;
    state.form = form;
    schedule();
  });

  const readPair = (event) => {
    if (restoring) return;
    // Both controllers handle their target before the event bubbles here.
    // The Saga slider updates its preview on animation frames but commits
    // synchronously on change. Do not turn every scrub frame into a URL write.
    if (
      event.type === "input" &&
      event.target instanceof HTMLInputElement &&
      event.target.type === "range"
    ) {
      return;
    }
    const pair = currentPair();
    const next = !pair || pair === defaultPair() ? null : pair;
    if (next === state.compare) return;
    state.compare = next;
    schedule();
  };

  // Once the controllers have opened the archive, say what it really shows.
  // An unknown or default request leaves the page URL with nothing to keep.
  const settle = () => {
    // The first chip is the archive's default form (Multi, Stella).
    const chips = [...document.querySelectorAll(".form-chip[data-form-id]")];
    const selected = chips.find((chip) => chip.getAttribute("aria-checked") === "true");
    state.form = selected && selected !== chips[0] ? selected.dataset.formId || null : null;
    const pair = currentPair();
    state.compare = restoredPair && pair && pair !== defaultPair() ? pair : null;
    const requested = { form: requestedForm || null, compare: params.get("compare") || null };
    if (requested.form !== state.form || requested.compare !== state.compare) schedule();
    if (compare) {
      for (const type of ["input", "change", "click"]) {
        compare.addEventListener(type, readPair);
      }
    }
    if (revealOnOpen && state.form === requestedForm) {
      // The name and typography passes run on the next frame. Check the
      // resulting geometry again before leaving the rail to the reader.
      const reveal = () => revealChip(selected);
      reveal();
      if (document.readyState !== "complete") {
        window.addEventListener("load", reveal, { once: true });
      }
      window.requestAnimationFrame(() => {
        reveal();
        window.requestAnimationFrame(() => {
          reveal();
          // A downloaded face can widen an earlier tier even after load.
          // Sample the new rail once; revealChip still yields to any input,
          // an intervening choice, a page departure or a restored offset.
          if (revealOnOpen) document.fonts?.ready?.then(reveal);
        });
      });
    }
  };
  // A deferred script runs while readyState is already "interactive", before
  // DOMContentLoaded: a timer queued now could read the chips before the
  // controllers had opened the requested form, and drop it from the page URL
  // (a shared link, a reload, Back). Settle after DOMContentLoaded's handlers
  // (load is the late net); a document already complete settles next.
  let settled = false;
  const settleOnce = () => {
    if (settled) return;
    settled = true;
    settle();
  };
  if (document.readyState === "complete") {
    window.setTimeout(settleOnce, 0);
  } else {
    document.addEventListener("DOMContentLoaded", () => window.setTimeout(settleOnce, 0), {
      once: true,
    });
    // Load follows the controllers and precedes the parent frame's ready handshake.
    window.addEventListener("load", settleOnce, { once: true });
  }
})();
