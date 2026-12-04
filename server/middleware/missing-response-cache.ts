import { PUBLIC_DOCUMENT_BROWSER_CONTROL } from "../lib/public-document-cache.ts";

interface MissingResponseEvent {
  url: URL;
  req: { method: string; headers: Headers };
}

/**
 * A 404 from this function keeps its own "revalidate" Cache-Control. The CDN's
 * path rules (/assets/** immutable for a year, /gallery/**, /episodes/**,
 * /fonts/** for a week; see vite.config.ts) are meant for the files that
 * exist; they also match a missing file's path, and they only stand back for
 * a header the function sets itself. Without this, a browser that asked for a
 * chunk or picture the live release does not have (a rollback, a file that
 * arrives with a later release) kept the 404 page under that address.
 */
export default async function missingResponseCacheMiddleware(
  _event: MissingResponseEvent,
  next: () => unknown | Promise<unknown>,
): Promise<unknown> {
  const result = await next();
  if (!(result instanceof Response) || result.status !== 404) return result;
  if (result.headers.has("cache-control")) return result;
  const headers = new Headers(result.headers);
  headers.set("cache-control", PUBLIC_DOCUMENT_BROWSER_CONTROL);
  return new Response(result.body, {
    status: result.status,
    statusText: result.statusText,
    headers,
  });
}
