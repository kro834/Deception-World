const selector = "details[data-dream-section-fold]";
const storageKey = "dw-dream-section-folds-v1";
const entries = new Map();
const limit = 64;

// An annex may move thousands of pixels when an earlier one is folded.
// Restore its history entry's layout before the router restores the offset.
// Keep only section and archive fold keys, never profiles or searches.
function readEntries(environment) {
  if (entries.size) return;
  try {
    const rows = JSON.parse(environment.sessionStorage.getItem(storageKey) ?? "[]");
    if (!Array.isArray(rows)) return;
    for (const row of rows.slice(-limit)) {
      if (!Array.isArray(row) || typeof row[0] !== "string" || !Array.isArray(row[1])) continue;
      if (row[1].every((id) => typeof id === "string")) entries.set(row[0], row[1]);
    }
  } catch {
    // A private tab can still use the in-memory entries.
  }
}

function saveEntries(environment) {
  try {
    environment.sessionStorage.setItem(storageKey, JSON.stringify([...entries]));
  } catch {
    // Storage can be disabled or full.
  }
}

function fragmentId(hash) {
  try {
    const id = decodeURIComponent(hash.replace(/^#/, ""));
    return /^[a-z][\w-]*$/i.test(id) ? id : "";
  } catch {
    return "";
  }
}

export function mountDreamSectionFolds(root, router, environment) {
  const sections = new Map();
  for (const fold of root.querySelectorAll(selector)) {
    if (fold.dataset?.dreamSectionFold) sections.set(fold.dataset.dreamSectionFold, fold);
  }
  if (!sections.size) return;
  const currentKey = () => environment.history?.state?.__TSR_key;
  const folds = () => {
    const all = new Map(sections);
    // Filters can remount these inner details without replacing the annex.
    for (const [id, section] of sections) {
      const inner = section.querySelectorAll("details.dream-archive-fold");
      // The glossary index and the static speaker list have no fragment IDs.
      inner.forEach((fold, index) => all.set(fold.id || `${id}:${index}`, fold));
    }
    return all;
  };
  const remember = (key) => {
    if (!key) return;
    entries.delete(key);
    entries.set(key, [...folds()].filter(([, fold]) => fold.open).map(([id]) => id));
    if (entries.size > limit) entries.delete(entries.keys().next().value);
  };
  const reveal = (id) => {
    if (!id) return;
    const section = sections.get(id);
    const target = section ?? root.querySelector("#" + id);
    const owner = target?.closest(selector);
    if (!owner) return;
    // A term or chronicle event can be inside a second, independent fold.
    owner.open = true;
    for (let node = target; node && node !== owner; node = node.parentElement) {
      if (node.matches("details")) node.open = true;
    }
    return section;
  };
  const restore = (key, id) => {
    const saved = entries.get(key);
    if (!saved) return reveal(id);
    // A reader may have closed even the section named in the address.
    for (const [name, fold] of folds()) fold.open = saved.includes(name);
  };

  let prepared;
  let shown = fragmentId(environment.location.hash);
  readEntries(environment);
  restore(currentKey(), shown);

  const prepare = (hash) => {
    const id = fragmentId(hash);
    if (hash !== environment.location.hash) {
      // Capture the departure before opening anything for a native link.
      prepared = { key: currentKey(), id };
      remember(prepared.key);
    }
    return reveal(id);
  };
  const stop = router?.subscribe("onBeforeNavigate", ({ fromLocation, toLocation }) => {
    const source = fromLocation?.state.__TSR_key;
    const destination = toLocation.state.__TSR_key;
    const id = fragmentId(toLocation.hash);
    const native = prepared && prepared.key === source && prepared.id === id;
    prepared = undefined;
    if (!native && fromLocation?.pathname === "/dream-chapter") remember(source);
    if (toLocation.pathname !== "/dream-chapter") {
      saveEntries(environment);
      return;
    }
    shown = id;
    // Modal copies and guide-only query changes leave the reader in place.
    if (toLocation.state.dreamDialogEntry) return;
    if (fromLocation?.hash === toLocation.hash) {
      if (fromLocation.state.dreamDialogEntry) return;
      if (fromLocation.href !== toLocation.href &&
          fromLocation.state.__TSR_index === toLocation.state.__TSR_index) return;
    }
    if (source === destination) reveal(id);
    else restore(destination, id);
  });
  const hashChanged = () => {
    const id = fragmentId(environment.location.hash);
    if (shown === id) return;
    shown = id;
    reveal(id);
  };
  const pageHidden = () => {
    if (environment.location.pathname !== "/dream-chapter") return;
    remember(currentKey());
    saveEntries(environment);
  };
  environment.addEventListener("hashchange", hashChanged);
  environment.addEventListener("pagehide", pageHidden);
  return {
    prepare,
    isHidden(target) {
      return target?.closest(selector) && target.closest("details:not([open])");
    },
    dispose() {
      stop?.();
      environment.removeEventListener("hashchange", hashChanged);
      environment.removeEventListener("pagehide", pageHidden);
    },
  };
}
