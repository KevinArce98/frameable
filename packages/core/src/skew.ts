import { DEG, HANDLE_DIRECTION, aabb, corners, rotateVector } from './geometry';
import { stopAtObstacles } from './obstacles';
import type { Frame, Point } from './types';

export type SkewHandle = 'n' | 'e' | 's' | 'w';

export type SkewOptions = {
  handle: SkewHandle;
  delta: Point;
  fromCenter?: boolean;
  step?: number;
  bounds?: Frame;
  obstacles?: readonly Frame[];
};

export const SKEW_HANDLES: readonly SkewHandle[] = ['n', 'e', 's', 'w'];

const MAX_SKEW = 80;
const MIN_AREA = 0.05;

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function slopeOf(angle: number): number {
  return Math.tan(angle * DEG);
}

function angleOf(slope: number): number {
  return Math.atan(slope) / DEG;
}

function clampSlope(slope: number, otherSlope: number): number {
  const steepest = slopeOf(MAX_SKEW);
  const beforeFlat = otherSlope === 0 ? Infinity : (1 - MIN_AREA) / Math.abs(otherSlope);
  const limit = Math.min(steepest, beforeFlat);
  return slope * otherSlope > 0 ? clamp(slope, -limit, limit) : clamp(slope, -steepest, steepest);
}

function shareInside(from: Frame, to: Frame, bounds: Frame): number {
  const targets = corners(to);
  let share = 1;
  const limit = (start: number, end: number, min: number, size: number) => {
    const travel = end - start;
    const room = Math.max(travel > 0 ? min + size - start : start - min, 0);
    if (Math.abs(travel) > room + 1e-9) share = Math.min(share, room / Math.abs(travel));
  };
  corners(from).forEach((start, index) => {
    const end = targets[index] ?? start;
    limit(start.x, end.x, bounds.x, bounds.width);
    limit(start.y, end.y, bounds.y, bounds.height);
  });
  return share;
}

function stepBetween(from: number, to: number, step: number): number {
  const ratio = to / step;
  const stepped = (to > from ? Math.floor(ratio + 1e-9) : Math.ceil(ratio - 1e-9)) * step;
  return (stepped - from) * (to - from) > 0 ? stepped : from;
}

function skewInside(
  frame: Frame,
  { handle, delta, fromCenter = false, step = 0 }: SkewOptions,
  bounds: Frame | undefined
): Frame {
  const [hx, hy] = HANDLE_DIRECTION[handle];
  const isHorizontal = hx === 0;
  const direction = isHorizontal ? hy : hx;
  const size = isHorizontal ? frame.height : frame.width;
  if (size === 0) return frame;

  const { skewX = 0, skewY = 0 } = frame;
  const initial = isHorizontal ? skewX : skewY;
  const initialSlope = slopeOf(initial);
  const otherSlope = slopeOf(isHorizontal ? skewY : skewX);
  const local = rotateVector(delta, -frame.rotation);
  const travel = isHorizontal ? local.x : local.y;

  const place = (angle: number): Frame => {
    const slide = fromCenter ? 0 : (direction * (slopeOf(angle) - initialSlope) * size) / 2;
    const shift = rotateVector(
      isHorizontal ? { x: slide, y: 0 } : { x: 0, y: slide },
      frame.rotation
    );
    return {
      ...frame,
      x: frame.x + shift.x,
      y: frame.y + shift.y,
      ...(isHorizontal ? { skewX: angle } : { skewY: angle }),
    };
  };

  const factor = fromCenter ? 2 : 1;
  const angle = angleOf(initialSlope + (direction * travel * factor) / size);
  const target = step > 0 ? Math.round(angle / step) * step : angle;
  const slope = clampSlope(slopeOf(target), otherSlope);
  const share = bounds ? shareInside(frame, place(angleOf(slope)), aabb(bounds)) : 1;
  const reached = angleOf(initialSlope + (slope - initialSlope) * share);
  if (Math.abs(reached - target) < 1e-9) return place(target);
  return place(step > 0 ? stepBetween(initial, reached, step) : reached);
}

export function skew(frame: Frame, options: SkewOptions): Frame {
  return stopAtObstacles(frame, options, bounds => skewInside(frame, options, bounds));
}
