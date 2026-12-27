export const DEG = Math.PI / 180;

export function clamp(value: number, min = 0, max = Infinity): number {
  return Math.min(Math.max(value, min), max);
}
