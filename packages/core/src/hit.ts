import { surfaceToLocal } from './geometry';
import type { Frame, Point } from './types';

export type HitTestOptions = { margin?: number | undefined };

export function containsPoint(
  frame: Frame,
  point: Point,
  { margin = 0 }: HitTestOptions = {}
): boolean {
  const local = surfaceToLocal(frame, point);
  return (
    Math.abs(local.x) <= frame.width / 2 + margin && Math.abs(local.y) <= frame.height / 2 + margin
  );
}

export function hitTest<T>(
  items: readonly T[],
  point: Point,
  getFrame: (item: T) => Frame,
  options?: HitTestOptions
): T[] {
  return items.filter(item => containsPoint(getFrame(item), point, options)).reverse();
}
