/** Deterministic per-person color (golden-angle hue, stable per id). */

export function personHue(id: number): number {
  const n = Math.abs(Number(id) || 0);
  return Math.round((n * 137.508) % 360);
}

export function personColor(id: number): string {
  return `hsl(${personHue(id)}, 55%, 42%)`;
}
