import { applyBounds } from './constraints';
import { sizeThatFits } from './fit';
import type { Size } from './fit';
import { aabb, fitsInside } from './geometry';
import { changeAmongObstacles, placeWithin, smallerSize } from './obstacles';
import { rotateWithin } from './rotate';
import type { Constraints, Frame, Operation } from './types';

const FIELDS: Record<Operation, readonly (keyof Frame)[]> = {
  move: ['x', 'y'],
  resize: ['width', 'height', 'flipX', 'flipY'],
  rotate: ['rotation'],
  skew: ['skewX', 'skewY'],
};

function allowedChanges(
  changes: Partial<Frame>,
  { operations, axis }: Constraints
): Partial<Frame> {
  const allowed = { ...changes };
  for (const [operation, fields] of Object.entries(FIELDS)) {
    if (!operations || operations.includes(operation as Operation)) continue;
    for (const field of fields) delete allowed[field];
  }
  if (axis === 'x') delete allowed.y;
  if (axis === 'y') delete allowed.x;
  return allowed;
}

function clamp(value: number, min = 0, max = Infinity): number {
  return Math.min(Math.max(value, min), max);
}

function clampSize({ width, height }: Size, constraints: Constraints): Size {
  return {
    width: clamp(width, constraints.minWidth, constraints.maxWidth),
    height: clamp(height, constraints.minHeight, constraints.maxHeight),
  };
}

function ratioOf({ width, height }: Size, { aspectRatio }: Constraints): number | null {
  const ratio = aspectRatio === 'preserve' ? width / height : (aspectRatio ?? 0);
  return ratio > 0 && ratio < Infinity ? ratio : null;
}

function clampWithRatio(wantedWidth: number, ratio: number, constraints: Constraints): Size {
  const { minWidth = 0, minHeight = 0, maxWidth = Infinity, maxHeight = Infinity } = constraints;
  const smallest = Math.max(minWidth, minHeight * ratio);
  const largest = Math.min(maxWidth, maxHeight * ratio);
  const width = clamp(wantedWidth, smallest, largest);
  return { width, height: width / ratio };
}

type Requested<Field extends keyof Frame> = { [Key in Field]: Frame[Key] | undefined };

function requestedSize(
  frame: Frame,
  { width, height }: Requested<'width' | 'height'>,
  constraints: Constraints
): Size {
  if (width === undefined && height === undefined) return frame;
  const wanted = { width: width ?? frame.width, height: height ?? frame.height };
  const ratio = ratioOf(frame, constraints);
  if (!ratio) return clampSize(wanted, constraints);
  return clampWithRatio(width ?? wanted.height * ratio, ratio, constraints);
}

function sizeInside(frame: Frame, wanted: Size, bounds: Frame, constraints: Constraints): Size {
  const { minWidth = 0, minHeight = 0 } = constraints;
  const ratio = ratioOf(frame, constraints);
  const smallest = {
    width: wanted.width === frame.width ? frame.width : Math.min(minWidth, wanted.width),
    height: wanted.height === frame.height ? frame.height : Math.min(minHeight, wanted.height),
  };
  const area = aabb(bounds);
  return sizeThatFits({
    wanted,
    smallest: ratio ? clampWithRatio(0, ratio, constraints) : smallest,
    keepRatio: ratio !== null,
    room: [0, 0, area.width, area.height],
    edgesAt: ({ width, height }) => {
      const box = aabb({ ...frame, x: 0, y: 0, width, height });
      return [0, 0, box.width, box.height];
    },
  });
}

function skewTo(frame: Frame, { skewX, skewY }: Requested<'skewX' | 'skewY'>): Frame {
  return {
    ...frame,
    ...(skewX === undefined ? {} : { skewX }),
    ...(skewY === undefined ? {} : { skewY }),
  };
}

function constrainInside(
  frame: Frame,
  changes: Partial<Frame>,
  constraints: Constraints,
  bounds: Frame | undefined
): Frame {
  const { rotationStep } = constraints;
  const { width, height, rotation, ...others } = changes;
  const { x = frame.x, y = frame.y, skewX, skewY, ...flips } = others;
  const start = { ...frame, ...flips };
  const place = (shape: Frame) => applyBounds({ ...shape, x, y }, bounds);
  const size = requestedSize(start, { width, height }, constraints);
  const turn = (shape: Frame, area?: Frame) =>
    rotation === undefined ? shape : rotateWithin(shape, rotation, rotationStep, area);
  const sized = { ...start, width: size.width, height: size.height };
  const requested = turn(skewTo(sized, { skewX, skewY }));
  if (!bounds || !fitsInside(frame, bounds) || fitsInside(requested, bounds))
    return place(requested);

  const fitted = { ...start, ...sizeInside(start, size, bounds, constraints) };
  const skewed = skewTo(fitted, { skewX, skewY });
  const turned = turn(fitsInside(skewed, bounds) ? skewed : fitted, bounds);
  return place(turned);
}

export function constrain(
  frame: Frame,
  changes: Partial<Frame>,
  constraints: Constraints = {}
): Frame {
  const allowed = allowedChanges(changes, constraints);
  const isMoved = allowed.x !== undefined || allowed.y !== undefined;
  return changeAmongObstacles(
    constraints,
    room => constrainInside(frame, allowed, constraints, room),
    wanted => {
      if (!isMoved) return frame;
      const { x, y } = wanted;
      const moved = { ...frame, ...smallerSize(frame, wanted), x, y };
      return placeWithin(moved, constraints, frame, constraints.axis);
    }
  );
}
