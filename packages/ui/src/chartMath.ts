// The small geometry the kit's charts share: a smooth monotone curve through points, "nice" axis ticks, and a rounded-top
// column. Pure functions; no DOM. The charts are SVG, so every figure here is in the chart's own pixels.

export interface Pt {
  readonly x: number;
  readonly y: number;
}

const f = (n: number): string => (Math.round(n * 100) / 100).toString();

/**
 * A smooth curve through the points that never overshoots them (monotone cubic, the curve a line chart should be: it rises
 * where the data rises and never dips between two equal values). Points must be in increasing x order.
 */
export function monotonePath(points: readonly Pt[]): string {
  const n = points.length;
  const first = points[0];
  if (first === undefined) return '';
  if (n === 1) return `M${f(first.x)} ${f(first.y)}`;
  const dx: number[] = [];
  const slope: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const a = points[i] as Pt;
    const b = points[i + 1] as Pt;
    dx.push(b.x - a.x);
    slope.push(b.x === a.x ? 0 : (b.y - a.y) / (b.x - a.x));
  }
  const tangent: number[] = [slope[0] ?? 0];
  for (let i = 1; i < n - 1; i++) {
    const s0 = slope[i - 1] as number;
    const s1 = slope[i] as number;
    if (s0 * s1 <= 0) tangent.push(0);
    else {
      const w0 = 2 * (dx[i] as number) + (dx[i - 1] as number);
      const w1 = (dx[i] as number) + 2 * (dx[i - 1] as number);
      tangent.push((w0 + w1) / (w0 / s0 + w1 / s1));
    }
  }
  tangent.push(slope[n - 2] ?? 0);
  let d = `M${f(first.x)} ${f(first.y)}`;
  for (let i = 0; i < n - 1; i++) {
    const a = points[i] as Pt;
    const b = points[i + 1] as Pt;
    const h = (dx[i] as number) / 3;
    d += `C${f(a.x + h)} ${f(a.y + h * (tangent[i] as number))} ${f(b.x - h)} ${f(b.y - h * (tangent[i + 1] as number))} ${f(b.x)} ${f(b.y)}`;
  }
  return d;
}

/** Ticks from 0 to a rounded top at or above `max`, about `count` of them: 0, 25, 50, 75, 100 for a max of 92. */
export function niceTicks(max: number, count = 4): number[] {
  const top = Number.isFinite(max) && max > 0 ? max : 1;
  const rough = top / count;
  const power = 10 ** Math.floor(Math.log10(rough));
  const unit = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= rough) ?? 10 * power;
  const ticks: number[] = [];
  for (let v = 0; v < top + unit * 0.999; v += unit) ticks.push(Math.round(v * 1000) / 1000);
  return ticks;
}

/** A column with its top corners rounded to `r` and its bottom square, as an SVG path. A column too short for `r` rounds less. */
export function columnPath(x: number, y: number, w: number, h: number, r: number): string {
  const rr = Math.max(0, Math.min(r, w / 2, h));
  return `M${f(x)} ${f(y + h)}V${f(y + rr)}Q${f(x)} ${f(y)} ${f(x + rr)} ${f(y)}H${f(x + w - rr)}Q${f(x + w)} ${f(y)} ${f(x + w)} ${f(y + rr)}V${f(y + h)}Z`;
}

/**
 * Where a callout of about `width` px sits so it stays inside the span from `start` to `frame` px (the plot, not the axis labels beside it): its centre, kept `edge` px from either side, and
 * how far the pointer must shift (px, signed) to still point at `x`, the bar it calls out. A bar at the first or last place gets a callout
 * that leans in, with its pointer left or right of centre.
 */
export function clampCallout(x: number, width: number, frame: number, edge = 4, start = 0): { centre: number; shift: number } {
  const half = width / 2;
  const centre = Math.min(Math.max(x, start + half + edge), Math.max(start + half + edge, frame - half - edge));
  return { centre, shift: x - centre };
}

/** Whole-number percent of a part in a whole; 0 for an empty whole. */
export const shareOf = (part: number, whole: number): number => (whole > 0 ? Math.round((part / whole) * 100) : 0);
