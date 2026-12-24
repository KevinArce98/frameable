import type { Axis, Frame, Point } from './types';

export type MoveOptions = { axisLock?: boolean; axis?: Axis | undefined };

export function move(frame: Frame, delta: Point, options: MoveOptions = {}): Frame {
  let { x: dx, y: dy } = delta;
  const dominant = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
  const axis = options.axis ?? (options.axisLock ? dominant : undefined);
  if (axis === 'x') dy = 0;
  if (axis === 'y') dx = 0;
  return { ...frame, x: frame.x + dx, y: frame.y + dy };
}
