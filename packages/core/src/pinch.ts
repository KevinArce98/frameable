import { applyBounds } from './constraints';
import { aabb, center, fitsInside, normalizeAngle, pointerAngle, rotateVector } from './geometry';
import { changeAmongObstacles, placeWithin, smallerSize } from './obstacles';
import { rotateWithin } from './rotate';
import type { Constraints, Frame, Operation, Point } from './types';

export type PointPair = readonly [Point, Point];

const TOUCHING = 1e-9;

function distance([a, b]: PointPair): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function midpoint([a, b]: PointPair): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

function scaleLimit(limit: number | undefined, size: number, unlimited: number): number {
  return limit === undefined || size === 0 ? unlimited : limit / size;
}

function pinchInside(
  frame: Frame,
  start: PointPair,
  current: PointPair,
  constraints: Constraints,
  bounds: Frame | undefined
): Frame {
  const { operations, axis } = constraints;
  const allows = (operation: Operation) => !operations || operations.includes(operation);
  const startDistance = distance(start);
  const currentDistance = distance(current);

  let rotation = frame.rotation;
  if (allows('rotate')) {
    const turn =
      startDistance < TOUCHING || currentDistance < TOUCHING
        ? 0
        : normalizeAngle(pointerAngle(...current) - pointerAngle(...start));
    const rotationBounds = allows('resize') ? undefined : bounds;
    rotation = rotateWithin(
      frame,
      rotation + turn,
      constraints.rotationStep,
      rotationBounds
    ).rotation;
  }

  let scale = 1;
  if (allows('resize')) {
    const smallest = Math.max(
      scaleLimit(constraints.minWidth, frame.width, 0),
      scaleLimit(constraints.minHeight, frame.height, 0)
    );
    let largest = Math.min(
      scaleLimit(constraints.maxWidth, frame.width, Infinity),
      scaleLimit(constraints.maxHeight, frame.height, Infinity)
    );
    if (bounds && fitsInside(frame, bounds)) {
      const area = aabb(bounds);
      const box = aabb({ ...frame, rotation });
      largest = Math.min(
        largest,
        scaleLimit(area.width, box.width, Infinity),
        scaleLimit(area.height, box.height, Infinity)
      );
    }
    if (startDistance >= TOUCHING) scale = currentDistance / startDistance;
    scale = Math.min(Math.max(scale, smallest), largest);
  }

  let origin = center(frame);
  if (allows('move')) {
    const from = midpoint(start);
    const to = midpoint(current);
    const arm = rotateVector(
      { x: (origin.x - from.x) * scale, y: (origin.y - from.y) * scale },
      rotation - frame.rotation
    );
    origin = {
      x: axis === 'y' ? origin.x : to.x + arm.x,
      y: axis === 'x' ? origin.y : to.y + arm.y,
    };
  }
  const width = frame.width * scale;
  const height = frame.height * scale;
  return applyBounds(
    { ...frame, x: origin.x - width / 2, y: origin.y - height / 2, width, height, rotation },
    bounds
  );
}

export function pinch(
  frame: Frame,
  start: PointPair,
  current: PointPair,
  constraints: Constraints = {}
): Frame {
  return changeAmongObstacles(
    constraints,
    room => pinchInside(frame, start, current, constraints, room),
    wanted => {
      const { x, y } = center(wanted);
      const { width, height } = smallerSize(frame, wanted);
      const moved = { ...frame, x: x - width / 2, y: y - height / 2, width, height };
      return placeWithin(moved, constraints, frame, constraints.axis);
    }
  );
}
