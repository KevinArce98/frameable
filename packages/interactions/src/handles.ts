import type { Frame } from 'frameable-core';

const HANDLES_PER_SIDE = 3;

export function roomForHandles({ width, height }: Frame, zoom: number): string {
  return `${(Math.min(width, height) * zoom) / HANDLES_PER_SIDE}px`;
}
