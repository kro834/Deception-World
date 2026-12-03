const FALLBACK = "/world";
const LOCAL_BASE = "https://deception-world.invalid";

/** Canonicalize a return destination before passing it to the auth provider. */
export function accountReturnLocation(value: unknown): string {
  if (
    typeof value !== "string" ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    value.includes("\\") ||
    Array.from(value).some((character) => {
      const code = character.charCodeAt(0);
      return code < 32 || code === 127;
    })
  ) {
    return FALLBACK;
  }
  try {
    const url = new URL(value, LOCAL_BASE);
    const path = decodeURIComponent(url.pathname);
    if (
      url.origin !== LOCAL_BASE ||
      path.startsWith("//") ||
      path.includes("\\") ||
      /^\/(login|auth|api)(\/|$)/i.test(path)
    ) {
      return FALLBACK;
    }
    return url.pathname + url.search + url.hash;
  } catch {
    return FALLBACK;
  }
}
