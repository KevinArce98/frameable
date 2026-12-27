import { DEG } from './numeric';
import type { Frame, Point } from './types';

type Skewed = Pick<Frame, 'skewX' | 'skewY'>;

export function isSkewed({ skewX = 0, skewY = 0 }: Skewed): boolean {
  return skewX !== 0 || skewY !== 0;
}

export function shearVector({ skewX = 0, skewY = 0 }: Skewed, { x, y }: Point): Point {
  if (skewX === 0 && skewY === 0) return { x, y };
  return { x: x + Math.tan(skewX * DEG) * y, y: y + Math.tan(skewY * DEG) * x };
}

export function unshearVector({ skewX = 0, skewY = 0 }: Skewed, { x, y }: Point): Point {
  if (skewX === 0 && skewY === 0) return { x, y };
  const slopeX = Math.tan(skewX * DEG);
  const slopeY = Math.tan(skewY * DEG);
  const area = 1 - slopeX * slopeY;
  return { x: (x - slopeX * y) / area, y: (y - slopeY * x) / area };
}
