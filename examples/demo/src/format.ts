import type { Transaction } from 'frameable-core';

export function round(value: number, digits = 1): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

export function formatPoint({ x, y }: { x: number; y: number }): string {
  return `${Math.round(x)}, ${Math.round(y)}`;
}

export function formatMeasurement({ kind, frame }: Transaction): string {
  const size = `${Math.round(frame.width)} × ${Math.round(frame.height)}`;
  const rotation = `${round(frame.rotation)}°`;
  if (kind === 'move') return formatPoint(frame);
  if (kind === 'rotate') return rotation;
  return kind === 'pinch' ? `${size} · ${rotation}` : size;
}
