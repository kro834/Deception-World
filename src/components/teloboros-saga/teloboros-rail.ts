export type PortraitPoint = readonly [number, number];

function interpolate(a: number, b: number, c: number, d: number, t: number) {
  return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * b - a - 3 * c + d)));
}

/** Sample a Catmull-Rom centreline by distance, so units keep their speed
 * through a turn. Normalized 2:3 artwork requires a Y scale of 1.5; artwork
 * already specified in pixels uses 1. Run only when laying out the scene. */
export function sampleTeloborosRail(knots: readonly PortraitPoint[], steps: number, yScale = 1): PortraitPoint[] {
  const vertices: PortraitPoint[] = [knots[0]];
  const distance = [0];
  for (let i = 1; i < knots.length; i++) {
    const a = knots[Math.max(0, i - 2)];
    const b = knots[i - 1], c = knots[i];
    const d = knots[Math.min(i + 1, knots.length - 1)];
    for (let j = 1; j <= 12; j++) {
      const prev = vertices[vertices.length - 1];
      const x = interpolate(a[0], b[0], c[0], d[0], j / 12);
      const y = interpolate(a[1], b[1], c[1], d[1], j / 12);
      distance.push(distance[distance.length - 1] + Math.hypot(x - prev[0], (y - prev[1]) * yScale));
      vertices.push([x, y]);
    }
  }
  const total = distance[distance.length - 1];
  let cursor = 1;
  return Array.from({ length: steps + 1 }, (_, index) => {
    if (index === 0 || total === 0) return knots[0];
    if (index === steps) return knots[knots.length - 1];
    const target = total * index / steps;
    while (cursor < distance.length - 1 && target > distance[cursor]) cursor++;
    const t = (target - distance[cursor - 1]) / (distance[cursor] - distance[cursor - 1] || 1);
    const start = vertices[cursor - 1], end = vertices[cursor];
    return [start[0] + (end[0] - start[0]) * t, start[1] + (end[1] - start[1]) * t];
  });
}
