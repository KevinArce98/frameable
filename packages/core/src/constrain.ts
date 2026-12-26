import { applyBounds } from './constraints';
import { aabb, fitsInside } from './geometry';
import { rotateWithin } from './rotate';
import type { Constraints, Frame, Operation } from './types';

const FIELDS: Record<Operation, readonly (keyof Frame)[]> = {
  move: ['x', 'y'],
  resize: ['width', 'height', 'flipX', 'flipY'],
  rotate: ['rotation'],
  skew: ['skewX', 'skewY'],
};

type Size = { width: number; height: number };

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

function clampWithRatio(size: Size, ratio: number, constraints: Constraints): Size {
  const { minWidth = 0, minHeight = 0, maxWidth = Infinity, maxHeight = Infinity } = constraints;
  const smallest = Math.max(minWidth, minHeight * ratio);
  const largest = Math.min(maxWidth, maxHeight * ratio);
  const width = clamp(size.width, smallest, largest);
  return { width, height: width / ratio };
}

function shareThatFits(frame: Frame, from: Size, to: Size, bounds: Frame): number {
  const start = aabb({ ...frame, ...from });
  const end = aabb({ ...frame, ...to });
  const share = (side: keyof Size) =>
    end[side] > start[side]
      ? clamp((bounds[side] - start[side]) / (end[side] - start[side]), 0, 1)
      : 1;
  return Math.min(share('width'), share('height'));
}

function growInside(frame: Frame, from: Size, to: Size, bounds: Frame): Size {
  const share = shareThatFits(frame, from, to, bounds);
  return {
    width: from.width + (to.width - from.width) * share,
    height: from.height + (to.height - from.height) * share,
  };
}

function sizeInside(frame: Frame, size: Size, ratio: number | null, constraints: Constraints) {
  const { bounds } = constraints;
  if (!bounds || !fitsInside(frame, bounds)) return size;
  if (ratio) {
    const smallest = clampWithRatio({ width: 0, height: 0 }, ratio, constraints);
    return growInside(frame, smallest, size, bounds);
  }
  const current = clampSize(frame, constraints);
  const start = {
    width: Math.min(current.width, size.width),
    height: Math.min(current.height, size.height),
  };
  const wider = growInside(frame, start, { width: size.width, height: start.height }, bounds);
  return growInside(frame, wider, { width: wider.width, height: size.height }, bounds);
}

type Requested<Field extends keyof Frame> = { [Key in Field]: Frame[Key] | undefined };

function resizeTo(
  frame: Frame,
  changes: Requested<'width' | 'height'>,
  constraints: Constraints
): Frame {
  if (changes.width === undefined && changes.height === undefined) return frame;
  const { width = frame.width, height = frame.height } = changes;
  const ratio = ratioOf(frame, constraints);
  if (!ratio) {
    const size = clampSize({ width, height }, constraints);
    return { ...frame, ...sizeInside(frame, size, null, constraints) };
  }
  const requestedWidth = changes.width ?? height * ratio;
  const size = clampWithRatio({ width: requestedWidth, height }, ratio, constraints);
  return { ...frame, ...sizeInside(frame, size, ratio, constraints) };
}

function skewTo(
  frame: Frame,
  { skewX, skewY }: Requested<'skewX' | 'skewY'>,
  bounds: Frame | undefined
): Frame {
  const skewed = {
    ...frame,
    ...(skewX === undefined ? {} : { skewX }),
    ...(skewY === undefined ? {} : { skewY }),
  };
  return bounds && fitsInside(frame, bounds) && !fitsInside(skewed, bounds) ? frame : skewed;
}

export function constrain(
  frame: Frame,
  changes: Partial<Frame>,
  constraints: Constraints = {}
): Frame {
  const { bounds, rotationStep } = constraints;
  const { width, height, rotation, ...others } = allowedChanges(changes, constraints);
  const { x = frame.x, y = frame.y, skewX, skewY, ...flips } = others;
  const resized = resizeTo({ ...frame, ...flips }, { width, height }, constraints);
  const skewed = skewTo(resized, { skewX, skewY }, bounds);
  const rotated =
    rotation === undefined ? skewed : rotateWithin(skewed, rotation, rotationStep, bounds);
  return applyBounds({ ...rotated, x, y }, bounds);
}
