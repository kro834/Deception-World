/** The parser print is only for the initial stage, including its outgoing frame. */
export function createGalleryEntryPrintOwner(entry: Window["__galleryEntryPrint"]) {
  let mounted = false;
  function releaseIfDetached() {
    if (!entry || entry.image.parentElement) return;
    // A detached responsive image can still reselect on viewport changes.
    // Remove the fallback first so dropping srcset cannot trigger it.
    entry.image.removeAttribute("src");
    entry.image.removeAttribute("srcset");
    entry.image.removeAttribute("sizes");
    entry = undefined;
  }
  return {
    get current() {
      return entry;
    },
    mount(host: Pick<Window, "__galleryEntryPrint">) {
      mounted = true;
      if (entry && host.__galleryEntryPrint === entry) delete host.__galleryEntryPrint;
      return () => {
        mounted = false;
        // Strict Mode immediately mounts again, even if selection is still pending.
        queueMicrotask(() => {
          if (!mounted) releaseIfDetached();
        });
      };
    },
    detach() {
      // During a transition the same node moves to another host in this commit.
      queueMicrotask(releaseIfDetached);
    },
  };
}
