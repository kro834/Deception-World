type BootRails = typeof import("./boot.js").bootRails;
let boot: BootRails | undefined;

// Keep rail interactions out of the initial module graph. A caller can cancel
// while the module loads, so it will never initialize a departed surface.
export function scheduleRailBoot(mount: (boot: BootRails) => void) {
  let active = true;
  const frame = window.requestAnimationFrame(() => {
    if (boot) {
      mount(boot);
      return;
    }
    void import("./boot.js").then(
      (module) => {
        boot = module.bootRails;
        if (active) mount(boot);
      },
      () => {
        // The native controls remain available if loading fails.
      },
    );
  });
  return () => {
    active = false;
    window.cancelAnimationFrame(frame);
  };
}

export function bootRailsAfterPaint() {
  let dispose: (() => void) | undefined;
  const cancel = scheduleRailBoot((boot) => {
    dispose = boot(document);
  });
  return () => {
    cancel();
    dispose?.();
  };
}
