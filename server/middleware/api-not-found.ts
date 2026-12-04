interface ApiNotFoundEvent {
  url: URL;
  req: { method: string; headers: Headers };
}

/**
 * An address under /api/ that no API route answers fell through to the page
 * router and came back as the site's 404 page (some 19 KB of HTML), for any
 * method. A caller of the API reads JSON, so it gets a small JSON 404 there
 * instead, never kept by a cache. The API routes' own answers, a 404 of
 * theirs included (a JSON body, or none), are not HTML and pass as they are;
 * a page's 404 outside /api/ is untouched.
 */
export default async function apiNotFoundMiddleware(
  event: ApiNotFoundEvent,
  next: () => unknown | Promise<unknown>,
): Promise<unknown> {
  const result = await next();
  if (!event.url.pathname.startsWith("/api/")) return result;
  if (!(result instanceof Response) || result.status !== 404) return result;
  if (!(result.headers.get("content-type") ?? "").toLowerCase().includes("text/html")) {
    return result;
  }
  await result.body?.cancel().catch(() => undefined);
  const head = event.req.method.toUpperCase() === "HEAD";
  const body = JSON.stringify({ error: "not_found" });
  return new Response(head ? null : body, {
    status: 404,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...(head ? {} : { "content-length": String(new TextEncoder().encode(body).length) }),
    },
  });
}
