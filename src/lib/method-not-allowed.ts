/** A plain 405 for a GET on a write-only API route, in place of the page shell. */
export function methodNotAllowed(allow: string) {
  return new Response(null, {
    status: 405,
    headers: { Allow: allow, "Cache-Control": "no-store" },
  });
}
