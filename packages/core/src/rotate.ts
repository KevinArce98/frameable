import { applyBounds } from './constraints';
import { aabb, center, corners, fitsInside, normalizeAngle, pointerAngle } from './geometry';
import { DEG } from './numeric';
import { stopAtObstacles } from './obstacles';
import type { Frame, Point } from './types';

export type RotateOptions = {
  to: number;
  step?: number | undefined;
  bounds?: Frame | undefined;
  obstacles?: readonly Frame[] | undefined;
};

const SAME_ANGLE = 1e-9;

function anglesTouchingBounds(frame: Frame, bounds: Frame): number[] {
  const [nw, ne, se, sw] = corners({ ...frame, rotation: 0 });
  const diagonals = [
    { x: se.x - nw.x, y: se.y - nw.y },
    { x: ne.x - sw.x, y: ne.y - sw.y },
  ];
  return diagonals.flatMap(({ x, y }) => {
    const length = Math.hypot(x, y);
    const slant = Math.atan2(y, x) / DEG;
    const widthSwing = Math.acos(bounds.width / length) / DEG;
    const heightSwing = Math.acos(bounds.height / length) / DEG;
    return [widthSwing, -widthSwing, 90 + heightSwing, 90 - heightSwing].flatMap(angle => [
      angle - slant,
      angle - slant + 180,
    ]);
  });
}

function closestFittingRotation(frame: Frame, to: number, step: number, bounds: Frame): number {
  const turnFromInitial = (angle: number) => Math.abs(normalizeAngle(angle - frame.rotation));
  let closest = frame.rotation;
  let distance = step > 0 ? Infinity : Math.abs(normalizeAngle(closest - to));
  for (const angle of anglesTouchingBounds(frame, bounds)) {
    const limit = to + normalizeAngle(angle - to);
    const candidates =
      step > 0 ? [Math.floor(limit / step) * step, Math.ceil(limit / step) * step] : [limit];
    for (const candidate of candidates) {
      const candidateDistance = Math.abs(candidate - to);
      const isCloser =
        candidateDistance < distance - SAME_ANGLE ||
        (candidateDistance < distance + SAME_ANGLE &&
          turnFromInitial(candidate) < turnFromInitial(closest));
      if (isCloser && fitsInside({ ...frame, rotation: candidate }, bounds)) {
        closest = candidate;
        distance = candidateDistance;
      }
    }
  }
  return normalizeAngle(closest);
}

export function rotateWithin(frame: Frame, to: number, step = 0, bounds?: Frame): Frame {
  const rotation = normalizeAngle(step > 0 ? Math.round(to / step) * step : to);
  const rotated = { ...frame, rotation };
  if (!bounds) return rotated;
  if (fitsInside(frame, bounds) && !fitsInside(rotated, bounds))
    rotated.rotation = closestFittingRotation(frame, to, step, aabb(bounds));
  return applyBounds(rotated, bounds);
}

export function rotate(frame: Frame, options: RotateOptions): Frame {
  return stopAtObstacles(frame, options, bounds =>
    rotateWithin(frame, options.to, options.step, bounds)
  );
}

export function rotationFromPointer(
  initial: Frame,
  start: Point,
  current: Point,
  step?: number,
  bounds?: Frame
): Frame {
  const origin = center(initial);
  const to = initial.rotation + pointerAngle(origin, current) - pointerAngle(origin, start);
  return rotateWithin(initial, to, step, bounds);
}
