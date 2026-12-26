import type { Point } from 'frameable-core';

export const DRAG_THRESHOLD = 3;

export const SNAP_THRESHOLD = 4;

export const ARROWS: Record<string, Point> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};
