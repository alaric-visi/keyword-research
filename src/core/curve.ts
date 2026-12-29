export interface Point {
  x: number;
  y: number;
}

const n = (value: number) => value.toFixed(1);

/**
 * A smooth path through every point that never swings above or below its
 * neighbours, so the curve can't suggest a peak that isn't in the data.
 * (Monotone cubic, Fritsch–Carlson.)
 */
export function smoothPath(points: Point[]): string {
  if (!points.length) return "";
  const slopes = points.slice(1).map((p, i) => (p.y - points[i].y) / (p.x - points[i].x));
  const tangents = points.map((_, i) => {
    const [before, after] = [slopes[i - 1], slopes[i]];
    if (before === undefined || after === undefined) return before ?? after ?? 0;
    return before * after <= 0 ? 0 : (2 * before * after) / (before + after);
  });
  const curves = points.slice(1).map((p, i) => {
    const from = points[i];
    const third = (p.x - from.x) / 3;
    return `C${n(from.x + third)},${n(from.y + tangents[i] * third)} ${n(p.x - third)},${n(p.y - tangents[i + 1] * third)} ${n(p.x)},${n(p.y)}`;
  });
  return `M${n(points[0].x)},${n(points[0].y)}${curves.join("")}`;
}
