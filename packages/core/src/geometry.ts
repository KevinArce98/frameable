import { DEG } from './numeric';
import { isSkewed, shearVector, unshearVector } from './shear';
import type { Axis, Frame, Handle, Point } from './types';

export type Quad = [Point, Point, Point, Point];

export const HANDLES: readonly Handle[] = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'];

export const HANDLE_DIRECTION: Record<Handle, readonly [number, number]> = {
  n: [0, -1],
  ne: [1, -1],
  e: [1, 0],
  se: [1, 1],
  s: [0, 1],
  sw: [-1, 1],
  w: [-1, 0],
  nw: [-1, -1],
};

export function center(frame: Frame): Point {
  return { x: frame.x + frame.width / 2, y: frame.y + frame.height / 2 };
}

export function rotatePoint(point: Point, origin: Point, degrees: number): Point {
  const rad = degrees * DEG;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = point.x - origin.x;
  const dy = point.y - origin.y;
  return { x: origin.x + dx * cos - dy * sin, y: origin.y + dx * sin + dy * cos };
}

export function rotateVector(vector: Point, degrees: number): Point {
  return rotatePoint(vector, { x: 0, y: 0 }, degrees);
}

export function normalizeAngle(degrees: number): number {
  let angle = degrees % 360;
  if (angle > 180) angle -= 360;
  if (angle <= -180) angle += 360;
  return angle;
}

export function localToSurface(frame: Frame, local: Point): Point {
  const c = center(frame);
  const { x, y } = shearVector(frame, local);
  return rotatePoint({ x: c.x + x, y: c.y + y }, c, frame.rotation);
}

export function surfaceToLocal(frame: Frame, point: Point): Point {
  const c = center(frame);
  const unrotated = rotatePoint(point, c, -frame.rotation);
  return unshearVector(frame, { x: unrotated.x - c.x, y: unrotated.y - c.y });
}

export function handlePosition(frame: Frame, handle: Handle): Point {
  const [hx, hy] = HANDLE_DIRECTION[handle];
  return localToSurface(frame, { x: (hx * frame.width) / 2, y: (hy * frame.height) / 2 });
}

export function resizeAround(
  frame: Frame,
  [ax, ay]: readonly [number, number],
  width: number,
  height: number
): Frame {
  const dx = (frame.width - width) / 2;
  const dy = (frame.height - height) / 2;
  const shift = rotateVector(shearVector(frame, { x: ax * dx, y: ay * dy }), frame.rotation);
  return { ...frame, x: frame.x + (dx + shift.x), y: frame.y + (dy + shift.y), width, height };
}

export function flipped(frame: Frame, acrossX: boolean, acrossY: boolean): Frame {
  return {
    ...frame,
    ...(acrossX ? { flipX: !frame.flipX } : {}),
    ...(acrossY ? { flipY: !frame.flipY } : {}),
  };
}

export function isMirrored(a: Frame, b: Frame, axis: Axis): boolean {
  return axis === 'x'
    ? Boolean(a.flipX) !== Boolean(b.flipX)
    : Boolean(a.flipY) !== Boolean(b.flipY);
}

const OPPOSITE_X: Record<Handle, Handle> = {
  n: 'n',
  ne: 'nw',
  e: 'w',
  se: 'sw',
  s: 's',
  sw: 'se',
  w: 'e',
  nw: 'ne',
};

const OPPOSITE_Y: Record<Handle, Handle> = {
  n: 's',
  ne: 'se',
  e: 'e',
  se: 'ne',
  s: 'n',
  sw: 'nw',
  w: 'w',
  nw: 'sw',
};

export function mirroredHandle(handle: Handle, from: Frame, to: Frame): Handle {
  const acrossX = isMirrored(from, to, 'x') ? OPPOSITE_X[handle] : handle;
  return isMirrored(from, to, 'y') ? OPPOSITE_Y[acrossX] : acrossX;
}

export function corners(frame: Frame): Quad {
  return [
    handlePosition(frame, 'nw'),
    handlePosition(frame, 'ne'),
    handlePosition(frame, 'se'),
    handlePosition(frame, 'sw'),
  ];
}

export function boundsOfPoints(points: readonly Point[]): Frame {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const { x, y } of points) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY, rotation: 0 };
}

export function aabb(frame: Frame): Frame {
  if (frame.rotation === 0 && !isSkewed(frame)) return { ...frame };
  return boundsOfPoints(corners(frame));
}

export function fitsInside(frame: Frame, bounds: Frame): boolean {
  const box = aabb({ ...frame, x: 0, y: 0 });
  const area = aabb(bounds);
  return box.width <= area.width + 1e-9 && box.height <= area.height + 1e-9;
}

export function pointerAngle(origin: Point, point: Point): number {
  return normalizeAngle(Math.atan2(point.y - origin.y, point.x - origin.x) / DEG + 90);
}

export function framesEqual(a: Frame, b: Frame, epsilon = 1e-9): boolean {
  return (
    Math.abs(a.x - b.x) < epsilon &&
    Math.abs(a.y - b.y) < epsilon &&
    Math.abs(a.width - b.width) < epsilon &&
    Math.abs(a.height - b.height) < epsilon &&
    Math.abs(normalizeAngle(a.rotation - b.rotation)) < epsilon &&
    Math.abs((a.skewX ?? 0) - (b.skewX ?? 0)) < epsilon &&
    Math.abs((a.skewY ?? 0) - (b.skewY ?? 0)) < epsilon &&
    !isMirrored(a, b, 'x') &&
    !isMirrored(a, b, 'y')
  );
}

export function frameDelta(from: Frame, to: Frame): Partial<Frame> {
  const delta: Partial<Frame> = {};
  if (from.x !== to.x) delta.x = to.x - from.x;
  if (from.y !== to.y) delta.y = to.y - from.y;
  if (from.width !== to.width) delta.width = to.width - from.width;
  if (from.height !== to.height) delta.height = to.height - from.height;
  if (from.rotation !== to.rotation) delta.rotation = normalizeAngle(to.rotation - from.rotation);
  if (isMirrored(from, to, 'x')) delta.flipX = Boolean(to.flipX);
  if (isMirrored(from, to, 'y')) delta.flipY = Boolean(to.flipY);
  const skewX = (to.skewX ?? 0) - (from.skewX ?? 0);
  const skewY = (to.skewY ?? 0) - (from.skewY ?? 0);
  if (skewX !== 0) delta.skewX = skewX;
  if (skewY !== 0) delta.skewY = skewY;
  return delta;
}

export type HandleCursor = 'ns-resize' | 'nesw-resize' | 'ew-resize' | 'nwse-resize';

const HANDLE_CURSORS: readonly HandleCursor[] = [
  'ns-resize',
  'nesw-resize',
  'ew-resize',
  'nwse-resize',
];

export function handleCursor(handle: Handle, rotation = 0): HandleCursor {
  const eighthTurns = HANDLES.indexOf(handle) + Math.round(rotation / 45);
  return HANDLE_CURSORS[((eighthTurns % 4) + 4) % 4] ?? 'ns-resize';
}
