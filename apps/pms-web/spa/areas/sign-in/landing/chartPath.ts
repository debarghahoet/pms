// The preview chart's geometry: the plot is a 0..WIDTH by 0..HEIGHT box with the origin at the top left, and the SVG
// stretches it to the card, so the drawing is a smooth line through the points and an area under it. Pure functions.
export const WIDTH = 240;
export const HEIGHT = 120;

export interface Point {
  x: number;
  y: number;
}

/** Weekly values in percent (0 to 100) as points in the box. `length` weeks span its full width. */
export function pointsOf(values: readonly number[], length: number): Point[] {
  return values.map((value, index) => ({
    x: (index / (length - 1)) * WIDTH,
    y: HEIGHT - (value / 100) * HEIGHT,
  }));
}

const fixed = (n: number): string => String(Math.round(n * 100) / 100);

/** A smooth path through the points: a Catmull-Rom spline written as cubic Béziers. */
export function linePath(points: readonly Point[]): string {
  const [first] = points;
  if (!first) return '';
  let path = `M${fixed(first.x)} ${fixed(first.y)}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[i - 1] ?? points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] ?? p2;
    if (!p0 || !p1 || !p2 || !p3) continue;
    const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 };
    const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
    path += `C${fixed(c1.x)} ${fixed(c1.y)} ${fixed(c2.x)} ${fixed(c2.y)} ${fixed(p2.x)} ${fixed(p2.y)}`;
  }
  return path;
}

/** The area under that line, closed along the bottom edge. */
export function areaPath(points: readonly Point[]): string {
  const first = points[0];
  const last = points[points.length - 1];
  if (!first || !last) return '';
  return `${linePath(points)}L${fixed(last.x)} ${HEIGHT}L${fixed(first.x)} ${HEIGHT}Z`;
}
