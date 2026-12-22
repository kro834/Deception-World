/** The first 120 UTF-16 units, without splitting a surrogate pair (a lone
 * half is written back to the URL as U+FFFD and then matches nothing). */
export function clipMapQuery(value: string) {
  const clipped = value.slice(0, 120);
  return /[\uD800-\uDBFF]$/.test(clipped) ? clipped.slice(0, -1) : clipped;
}

export function readMapQuery(value: unknown) {
  // The router parses an unquoted numerical query parameter as a number.
  if (typeof value === "string") return clipMapQuery(value);
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
}
