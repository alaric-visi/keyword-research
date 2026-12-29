// One colour, from pale for the quietest point to strong for the busiest.

const [PALE, STRONG] = [[246, 206, 184], [236, 95, 31]];

/** `level` runs from 0, the quietest point, to 1, the busiest. */
export function rampColour(level: number): string {
  const at = Math.max(0, Math.min(1, level));
  return `rgb(${PALE.map((c, i) => Math.round(c + (STRONG[i] - c) * at)).join(" ")})`;
}
