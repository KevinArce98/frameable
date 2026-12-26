import {
  center,
  localToSurface,
  mirroredHandle,
  move,
  pointerAngle,
  resize,
  rotate,
  skew,
} from 'frameable-core';
import { placeWithin } from 'frameable-core/internal';
import type {
  Axis,
  Constraints,
  Frame,
  Handle,
  Matrix,
  Modifiers,
  Operation,
  Point,
  SkewHandle,
  SnapResult,
} from 'frameable-core';
import { NO_MODIFIERS } from './events';
import type { FrameOptions } from './frameOptions';
import { crossAxisOf, snapWithin, thresholdIn } from './snapping';

export type Grip = {
  kind: Operation;
  handle?: Handle;
  initial: Frame;
  modifiers: Modifiers;
  start: Point;
  startAngle: number;
  matrix: Matrix;
};

export const EMPTY_FRAME: Frame = { x: 0, y: 0, width: 0, height: 0, rotation: 0 };

const ALL_OPERATIONS: readonly Operation[] = ['move', 'resize', 'rotate', 'skew'];

const UNSKEWED = { skewX: 0, skewY: 0 };
const UNFLIPPED = { flipX: false, flipY: false };

const SHIFT_ANGLE = 15;

export function withOptionalFieldsOf(source: Frame, frame: Frame): Frame {
  const { skewX, skewY, flipX, flipY } = source;
  return {
    ...(skewX === undefined && skewY === undefined ? {} : UNSKEWED),
    ...(flipX === undefined && flipY === undefined ? {} : UNFLIPPED),
    ...frame,
  };
}

export function startingFrame(
  kind: Operation,
  frame: Frame,
  constraints: Constraints | undefined
): Frame {
  if (kind === 'skew') return { ...UNSKEWED, ...frame };
  return kind === 'resize' && constraints?.flip ? { ...UNFLIPPED, ...frame } : frame;
}

const RESIZED_FIELDS = ['width', 'height', 'flipX', 'flipY'];

export function kindOfChange(delta: Partial<Frame>): Operation {
  if (RESIZED_FIELDS.some(field => field in delta)) return 'resize';
  if ('rotation' in delta) return 'rotate';
  return 'skewX' in delta || 'skewY' in delta ? 'skew' : 'move';
}

export function allowed(constraints: Constraints | undefined, operation: Operation): boolean {
  return !constraints?.operations || constraints.operations.includes(operation);
}

export function allowedOperations(
  operations: readonly Operation[] | undefined
): readonly Operation[] {
  return operations === undefined
    ? ALL_OPERATIONS
    : ALL_OPERATIONS.filter(operation => operations.includes(operation));
}

function lockedRatioFor(
  { width, height }: Frame,
  constraints: Constraints | undefined,
  modifiers: Modifiers
): number | undefined {
  const { aspectRatio } = constraints ?? {};
  const current = width === 0 && height === 0 ? 1 : width / height;
  const preserved = modifiers.shift || aspectRatio === 'preserve' ? current : 0;
  const ratio = typeof aspectRatio === 'number' ? aspectRatio : preserved;
  return ratio > 0 && ratio < Infinity ? ratio : undefined;
}

export function resizeWithin(
  frame: Frame,
  handle: Handle,
  delta: Point,
  constraints: Constraints | undefined,
  modifiers: Modifiers
): Frame {
  return resize(frame, {
    ...constraints,
    handle,
    delta,
    aspectRatio: lockedRatioFor(frame, constraints, modifiers),
    fromCenter: modifiers.alt,
  });
}

export function rotateWithin(
  frame: Frame,
  to: number,
  constraints: Constraints | undefined,
  step?: number
): Frame {
  return rotate(frame, { ...constraints, to, ...(step === undefined ? {} : { step }) });
}

export function alongSides(frame: Frame, local: Point): Point {
  const origin = center(frame);
  const { x, y } = localToSurface(frame, local);
  return { x: x - origin.x, y: y - origin.y };
}

const deltaOf = ({ start }: Grip, point: Point): Point => ({
  x: point.x - start.x,
  y: point.y - start.y,
});

function moveAxisOf(grip: Grip, point: Point, constraints?: Constraints): Axis | undefined {
  if (constraints?.axis || !grip.modifiers.shift) return constraints?.axis;
  const { x, y } = deltaOf(grip, point);
  return Math.abs(x) >= Math.abs(y) ? 'x' : 'y';
}

function pulledFrame(grip: Grip, point: Point, constraints?: Constraints): Frame {
  const { kind, handle, initial, modifiers, startAngle } = grip;
  const delta = deltaOf(grip, point);
  if (kind === 'move') {
    const axis = moveAxisOf(grip, point, constraints);
    return placeWithin(move(initial, delta, { axis }), constraints ?? {}, initial, axis);
  }
  if (kind === 'resize' && handle)
    return resizeWithin(initial, handle, delta, constraints, modifiers);
  if (kind === 'skew')
    return skew(initial, {
      ...constraints,
      handle: handle as SkewHandle,
      delta,
      fromCenter: modifiers.alt,
      ...(modifiers.shift ? { step: SHIFT_ANGLE } : {}),
    });
  const to = initial.rotation + pointerAngle(center(initial), point) - startAngle;
  const step = modifiers.shift ? SHIFT_ANGLE : constraints?.rotationStep;
  return rotateWithin(initial, to, constraints, step);
}

type ResultOptions = Pick<FrameOptions, 'constraints' | 'snap' | 'snapThreshold' | 'modifiers'>;

export function resultAt(session: Grip, point: Point, options: ResultOptions): SnapResult {
  const { constraints, snap, snapThreshold, modifiers: modifiersEnabled = true } = options;
  const { kind, handle, initial, matrix } = session;
  const modifiers = modifiersEnabled ? session.modifiers : NO_MODIFIERS;
  const grip = { ...session, modifiers };
  const frame = pulledFrame(grip, point, constraints);
  const aspectRatio =
    kind === 'resize' ? lockedRatioFor(initial, constraints, modifiers) : undefined;
  return snapWithin(frame, {
    snap,
    constraints,
    lockedAxis: kind === 'move' ? crossAxisOf(moveAxisOf(grip, point, constraints)) : undefined,
    ctx: {
      kind,
      ...(handle ? { handle: mirroredHandle(handle, initial, frame) } : {}),
      threshold: thresholdIn(matrix, snapThreshold),
      source: 'pointer',
      modifiers,
      initial,
      ...(aspectRatio === undefined ? {} : { aspectRatio }),
    },
  });
}
