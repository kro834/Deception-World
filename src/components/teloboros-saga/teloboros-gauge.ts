// The instrument's scale (2026-12-03): a pair of the owner's values as two
// lengths, the larger the full run. A time over a distance (走力, s／100m) is
// read as its speed. Values that are not numbers (測定不能, 無制限) run off
// the scale ("open"). Decoration only: the values themselves are shown as
// written.
const leadingNumber = (text: string) => {
  const match = text.match(/^\d+(?:\.\d+)?/);
  return match ? Number(match[0]) : null;
};

export function gauges(normal: string, ultra: string): readonly [number | "open", number | "open"] {
  const a = leadingNumber(normal);
  const b = leadingNumber(ultra);
  if (a === null || b === null || a <= 0 || b <= 0) return ["open", "open"];
  const pace = /s／/.test(normal);
  const [x, y] = pace ? [1 / a, 1 / b] : [a, b];
  const top = Math.max(x, y);
  return [Number((x / top).toFixed(4)), Number((y / top).toFixed(4))];
}
